'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const skillBook = require('../data/skill_book.json');

const AEGIS = 'Aegis Intervention';
const transition = { gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true };

assert.equal(skillBook.skills[AEGIS].kind, 'atk');
assert.equal(skillBook.skills[AEGIS].cost, 6);
assert.deepEqual(R182.skills[AEGIS].resourceNames, ['Oath']);
assert.equal(R182.skills[AEGIS].fiveV5ActionPairs, 30);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0,
  consumedBeforeGain: 0,
  after: 25,
  max: 100,
  actionKind: 'attack'
});

function fighter({
  id, side, className = 'Paladin', resourceName = 'Oath', resource = 0,
  hp = 1000000, shield = 0,
  attackCore = 1800, attackEquipment = 360,
  defenseCore = 500, defenseEquipment = 100
}) {
  return api.effects.makeCombatant({
    id, side, maxHP: 1000000, hp, shield,
    resource, resourceMax: 100, advancedResourceName: resourceName,
    class: className,
    attackCore, attackEquipment, defenseCore, defenseEquipment,
    critChance: 0, critMultiplier: 1.5,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, tokens: 100, tokensMax: 100, chaosMarks: 0,
    aegisProtections: []
  });
}

const protector = fighter({ id: 'r559-paladin-protector', side: 'ally' });
const protectedOne = fighter({ id: 'r559-protected-one', side: 'ally', className: 'Warrior' });
const protectedTwo = fighter({ id: 'r559-protected-two', side: 'ally', className: 'Cleric' });
const enemyTarget = fighter({ id: 'r559-aegis-cast-target', side: 'enemy', className: 'Warrior' });
const enemyAttacker = fighter({ id: 'r559-incoming-enemy', side: 'enemy', className: 'Paladin' });
const combatants = [protector, protectedOne, protectedTwo, enemyTarget, enemyAttacker];

const cast = api.engine.resolveAttack({
  attacker: protector,
  defender: enemyTarget,
  skill: { name: AEGIS },
  eventKey: 'r559-aegis-activation',
  rng: new api.triggers.RandomStream(55901),
  resourceTransition: transition,
  riderOutcomes: { aegisProtection: { recipientIds: [protectedOne.id, protectedTwo.id] } },
  procConfig: [],
  combatants
});
assert.equal(protector.alive, true);
assert.equal(protector.resource, 25);
for (const recipient of [protectedOne, protectedTwo]) {
  assert.deepEqual(recipient.aegisProtections, [{
    protectorId: protector.id,
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: AEGIS
  }]);
}
const grants = cast.riderEvents.filter(row => row.effect === 'aegis_intervention_protection');
assert.equal(grants.length, 2);
assert.deepEqual(grants.map(row => row.recipientId).sort(), [protectedOne.id, protectedTwo.id].sort());
assert.equal(grants.every(row => row.protectorId === protector.id
  && row.actionsRemaining === 1 && row.sacredOathExtended === false), true);

// A later enemy action against a protected ally is split across the protected
// ally and the named protector. The hostile action does not consume the
// protector-owned duration clock.
const beforeProtectedHP = protectedOne.hp;
const beforeProtectorHP = protector.hp;
const incoming = api.engine.resolveAttack({
  attacker: enemyAttacker,
  defender: protectedOne,
  skill: { name: 'Slash' },
  eventKey: 'r559-aegis-incoming-hit',
  rng: new api.triggers.RandomStream(55902),
  resourceTransition: transition,
  riderOutcomes: {},
  procConfig: [],
  combatants
});
const redirect = incoming.damage.aegisRedirect;
assert.ok(redirect);
assert.equal(redirect.type, 'aegis_intervention_redirect');
assert.equal(redirect.recipientId, protectedOne.id);
assert.equal(redirect.protectorId, protector.id);
assert.equal(redirect.reconciled, true);
assert.equal(redirect.recipientShare + redirect.protectorShare, redirect.incomingDamage);
assert.equal(redirect.recipientShare, Math.floor(redirect.incomingDamage / 2));
assert.equal(redirect.protectorShare, redirect.incomingDamage - redirect.recipientShare);
assert.equal(beforeProtectedHP - protectedOne.hp, redirect.recipientResult.dealt);
assert.equal(beforeProtectorHP - protector.hp, redirect.protectorResult.dealt);
assert.equal(protectedOne.aegisProtections[0].actionsRemaining, 1,
  'an intervening non-protector action must not consume the link');
assert.equal(incoming.lifecycleUncertainty.length, 0);

// The link is protector-action-owned: it expires after that protector's next
// completed action, not after an opposing action or a protected recipient turn.
const protectorAction = api.engine.resolveAttack({
  attacker: protector,
  defender: enemyTarget,
  skill: { name: 'Slash' },
  eventKey: 'r559-protector-next-action',
  rng: new api.triggers.RandomStream(55903),
  resourceTransition: transition,
  riderOutcomes: {},
  procConfig: [],
  combatants
});
assert.equal(protectedOne.aegisProtections.length, 0);
assert.equal(protectedTwo.aegisProtections.length, 0);
assert.equal(protectorAction.expiredSourceEffects.filter(row =>
  row.key === 'aegis_protection' && row.protectorId === protector.id).length, 2);

// Once the applier-owned link expires, the same recipient receives a normal
// hit and the former protector takes no redirected damage.
const afterExpiryProtectorHP = protector.hp;
const afterExpiryRecipientHP = protectedOne.hp;
const unprotectedHit = api.engine.resolveAttack({
  attacker: enemyAttacker,
  defender: protectedOne,
  skill: { name: 'Slash' },
  eventKey: 'r559-after-expiry-hit',
  rng: new api.triggers.RandomStream(55904),
  resourceTransition: transition,
  riderOutcomes: {},
  procConfig: [],
  combatants
});
assert.equal(unprotectedHit.damage.aegisRedirect, null);
assert.equal(afterExpiryProtectorHP - protector.hp, 0);
assert.ok(afterExpiryRecipientHP > protectedOne.hp);

// Missing event-time recipient outcome must not infer activation or choose a
// recipient. The check happens before any exchange mutation.
const unresolvedProtector = fighter({ id: 'r559-unresolved-protector', side: 'ally' });
const unresolvedRecipient = fighter({ id: 'r559-unresolved-recipient', side: 'ally' });
const unresolvedEnemy = fighter({ id: 'r559-unresolved-enemy', side: 'enemy' });
const unresolvedCombatants = [unresolvedProtector, unresolvedRecipient, unresolvedEnemy];
const beforeUnresolved = {
  protectorHP: unresolvedProtector.hp,
  enemyHP: unresolvedEnemy.hp,
  protectorTokens: unresolvedProtector.tokens,
  protectorResource: unresolvedProtector.resource
};
assert.throws(() => api.engine.resolveAttack({
  attacker: unresolvedProtector,
  defender: unresolvedEnemy,
  skill: { name: AEGIS },
  eventKey: 'r559-aegis-without-observed-recipient-outcome',
  rng: new api.triggers.RandomStream(55905),
  resourceTransition: transition,
  riderOutcomes: {},
  procConfig: [],
  combatants: unresolvedCombatants
}), error => error?.code === 'STRATEGY_AEGIS_ACTIVATION_OUTCOME_UNRESOLVED');
assert.deepEqual({
  protectorHP: unresolvedProtector.hp,
  enemyHP: unresolvedEnemy.hp,
  protectorTokens: unresolvedProtector.tokens,
  protectorResource: unresolvedProtector.resource
}, beforeUnresolved);
assert.deepEqual(unresolvedRecipient.aegisProtections, []);

// A caller-supplied recipient cannot point across teams. Reject the request
// atomically rather than attaching a foreign-team protection relation.
assert.throws(() => api.engine.resolveAttack({
  attacker: unresolvedProtector,
  defender: unresolvedEnemy,
  skill: { name: AEGIS },
  eventKey: 'r559-aegis-cross-side-recipient',
  rng: new api.triggers.RandomStream(55906),
  resourceTransition: transition,
  riderOutcomes: { aegisProtection: { recipientIds: [unresolvedEnemy.id] } },
  procConfig: [],
  combatants: unresolvedCombatants
}), error => error?.code === 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID');

console.log('R559 Aegis lifecycle passed: explicit 1–2 recipient event outcome applies applier-owned links, unrelated enemy action preserves them, next protector action expires them, subsequent hit is not redirected, and missing/cross-side recipient outcomes fail closed; no activation trigger or recipient-selection policy inferred; Tier 1 only');
