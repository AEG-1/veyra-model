'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const transition = { gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true };
const AEGIS = 'Aegis Intervention';

function fighter({
  id, side, className = 'Paladin', hp = 1000000,
  attackCore = 1800, attackEquipment = 360,
  defenseCore = 500, defenseEquipment = 100
}) {
  return api.effects.makeCombatant({
    id, side, maxHP: 1000000, hp,
    resource: 0, resourceMax: 100, advancedResourceName: 'Oath',
    class: className,
    attackCore, attackEquipment, defenseCore, defenseEquipment,
    critChance: 0, critMultiplier: 1.5,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, tokens: 100, tokensMax: 100, chaosMarks: 0,
    aegisProtections: []
  });
}

function activeLink(protectorId) {
  return {
    protectorId,
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: AEGIS
  };
}

// A known defeated protector is dormant: it does not intercept, and the
// exact post-revive link lifetime remains surfaced as lifecycle uncertainty.
const deadProtector = fighter({
  id: 'r560-dead-protector', side: 'ally', hp: 0
});
deadProtector.alive = false;
const dormantRecipient = fighter({
  id: 'r560-dormant-recipient', side: 'ally', className: 'Warrior'
});
dormantRecipient.aegisProtections = [activeLink(deadProtector.id)];
const hostile = fighter({
  id: 'r560-hostile-attacker', side: 'enemy', className: 'Warrior'
});
const dormantCombatants = [deadProtector, dormantRecipient, hostile];
const beforeDormantRecipientHP = dormantRecipient.hp;
const beforeDeadProtectorHP = deadProtector.hp;
const dormantHit = api.engine.resolveAttack({
  attacker: hostile,
  defender: dormantRecipient,
  skill: { name: 'Slash' },
  eventKey: 'r560-known-dead-protector-dormant',
  rng: new api.triggers.RandomStream(56001),
  resourceTransition: transition,
  riderOutcomes: {},
  procConfig: [],
  combatants: dormantCombatants
});
assert.equal(dormantHit.damage.aegisRedirect, null);
assert.ok(dormantRecipient.hp < beforeDormantRecipientHP);
assert.equal(deadProtector.hp, beforeDeadProtectorHP);
assert.deepEqual(dormantRecipient.aegisProtections, [activeLink(deadProtector.id)]);
assert.deepEqual(dormantHit.lifecycleUncertainty, [
  'aegis_dead_protector_link_lifecycle_unresolved:' + deadProtector.id
]);

// A link whose named protector is absent from the supplied complete combatant
// roster is not silently treated as inactive; resolution fails before HP,
/// shield, token or resource state can mutate.
const missingRecipient = fighter({
  id: 'r560-missing-protector-recipient', side: 'ally'
});
missingRecipient.aegisProtections = [activeLink('r560-protector-not-in-roster')];
const missingHostile = fighter({
  id: 'r560-missing-protector-hostile', side: 'enemy', className: 'Warrior'
});
const missingCombatants = [missingRecipient, missingHostile];
const beforeMissing = {
  recipientHP: missingRecipient.hp,
  hostileHP: missingHostile.hp,
  hostileTokens: missingHostile.tokens,
  hostileResource: missingHostile.resource
};
assert.throws(() => api.engine.resolveAttack({
  attacker: missingHostile,
  defender: missingRecipient,
  skill: { name: 'Slash' },
  eventKey: 'r560-protector-missing-from-roster',
  rng: new api.triggers.RandomStream(56002),
  resourceTransition: transition,
  riderOutcomes: {},
  procConfig: [],
  combatants: missingCombatants
}), error => error?.code === 'STRATEGY_AEGIS_PROTECTOR_MISSING');
assert.deepEqual({
  recipientHP: missingRecipient.hp,
  hostileHP: missingHostile.hp,
  hostileTokens: missingHostile.tokens,
  hostileResource: missingHostile.resource
}, beforeMissing);

// Multiple distinct active protectors have no source-resolved priority. The
// entire incoming attack is rejected atomically rather than picking one.
const guardianOne = fighter({ id: 'r560-guardian-one', side: 'ally' });
const guardianTwo = fighter({ id: 'r560-guardian-two', side: 'ally' });
const multiplyProtected = fighter({
  id: 'r560-multiply-protected', side: 'ally', className: 'Warrior'
});
multiplyProtected.aegisProtections = [activeLink(guardianOne.id), activeLink(guardianTwo.id)];
const multipleHostile = fighter({
  id: 'r560-multiple-protector-hostile', side: 'enemy', className: 'Warrior'
});
const multipleCombatants = [guardianOne, guardianTwo, multiplyProtected, multipleHostile];
const beforeMultiple = {
  recipientHP: multiplyProtected.hp,
  guardianOneHP: guardianOne.hp,
  guardianTwoHP: guardianTwo.hp,
  hostileHP: multipleHostile.hp,
  hostileResource: multipleHostile.resource
};
assert.throws(() => api.engine.resolveAttack({
  attacker: multipleHostile,
  defender: multiplyProtected,
  skill: { name: 'Slash' },
  eventKey: 'r560-multiple-active-protectors',
  rng: new api.triggers.RandomStream(56003),
  resourceTransition: transition,
  riderOutcomes: {},
  procConfig: [],
  combatants: multipleCombatants
}), error => error?.code === 'STRATEGY_AEGIS_MULTIPLE_PROTECTORS_UNRESOLVED');
assert.deepEqual({
  recipientHP: multiplyProtected.hp,
  guardianOneHP: guardianOne.hp,
  guardianTwoHP: guardianTwo.hp,
  hostileHP: multipleHostile.hp,
  hostileResource: multipleHostile.resource
}, beforeMultiple);

console.log('R560 dormant Aegis boundary passed: known-dead protector does not redirect and preserves explicit post-Revive lifecycle uncertainty; missing protector and multiple active protectors fail closed atomically; Tier 1 only');
