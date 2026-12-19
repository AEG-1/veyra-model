'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const resourceTransition = {
  gain: 25,
  max: 100,
  consumeAtMax: false,
  gainOnlyIfAlive: true
};
const AEGIS = 'Aegis Intervention';

function fighter({
  id,
  side,
  className = 'Paladin',
  hp = 1000000,
  attackCore = 1800,
  attackEquipment = 360,
  defenseCore = 500,
  defenseEquipment = 100
}) {
  return api.effects.makeCombatant({
    id,
    side,
    class: className,
    maxHP: 1000000,
    hp,
    shield: 0,
    resource: 0,
    resourceMax: 100,
    advancedResourceName: 'Oath',
    attackCore,
    attackEquipment,
    defenseCore,
    defenseEquipment,
    critChance: 0,
    critMultiplier: 1.5,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    tokens: 100,
    tokensMax: 100,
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

// A known, present but defeated protector is dormant for interception. The
// recipient receives the incoming hit; the dead protector is not mutated;
// the link remains visible and the Engine surfaces the unresolved post-Revive
// lifecycle rather than guessing whether the link should be deleted.
{
  const deadProtector = fighter({
    id: 'r560-dead-protector',
    side: 'ally'
  });
  const recipient = fighter({
    id: 'r560-dormant-recipient',
    side: 'ally',
    className: 'Warrior'
  });
  const protection = api.effects.applyAegisProtection(recipient, deadProtector, {
    sacredOathExtended: false
  });
  assert.equal(protection.actionsRemaining, 1);
  const defeat = api.effects.applyDamage(deadProtector, deadProtector.hp, {
    source: 'r560-protector-defeat',
    tag: 'protector_defeat'
  });
  assert.equal(defeat.killed, true);
  assert.equal(deadProtector.alive, false);
  assert.equal(deadProtector.hp, 0);
  const hostile = fighter({
    id: 'r560-hostile-attacker',
    side: 'enemy',
    className: 'Warrior'
  });
  const combatants = [deadProtector, recipient, hostile];
  const linkBefore = structuredClone(recipient.aegisProtections);
  const deadProtectorBefore = structuredClone(deadProtector);
  const recipientBefore = structuredClone(recipient);
  const recipientHPBefore = recipient.hp;

  const result = api.engine.resolveAttack({
    attacker: hostile,
    defender: recipient,
    skill: { name: 'Slash' },
    eventKey: 'r560-known-dead-protector-dormant',
    rng: new api.triggers.RandomStream(56001),
    resourceTransition,
    riderOutcomes: {},
    procConfig: [],
    combatants
  });

  assert.equal(result.damage.aegisRedirect, null,
    'a known defeated protector does not intercept the incoming hit');
  assert.ok(recipient.hp < recipientHPBefore,
    'the protected recipient receives the incoming hit while its protector is dead');
  assert.deepEqual(deadProtector, deadProtectorBefore,
    'the defeated protector is not mutated by the recipient-owned incoming hit');
  const expectedRecipientAfter = structuredClone(recipientBefore);
  expectedRecipientAfter.hp = recipient.hp;
  assert.deepEqual(recipient, expectedRecipientAfter,
    'only the recipient HP changes; its shield, resources, statuses and link remain intact');
  assert.deepEqual(recipient.aegisProtections, linkBefore,
    'the Engine preserves the recorded link instead of inventing death cleanup');
  assert.deepEqual(result.lifecycleUncertainty, [
    'aegis_dead_protector_link_lifecycle_unresolved:' + deadProtector.id
  ]);
}

// Two distinct active protectors have no supported priority. Reject the
// incoming attack before any participant's HP, shield, token, resource or
// Aegis ledger can change; do not choose whichever link happens to be first.
{
  const guardianOne = fighter({ id: 'r560-guardian-one', side: 'ally' });
  const guardianTwo = fighter({ id: 'r560-guardian-two', side: 'ally' });
  const recipient = fighter({
    id: 'r560-multiply-protected',
    side: 'ally',
    className: 'Warrior'
  });
  const firstProtection = api.effects.applyAegisProtection(recipient, guardianOne, {
    sacredOathExtended: false
  });
  assert.equal(firstProtection.actionsRemaining, 1);
  // Preserve the Engine-owned ledger identity while adding the second
  // adversarial active row; assigning a caller-created array is not a valid
  // Engine-owned Aegis ledger.
  recipient.aegisProtections.push(activeLink(guardianTwo.id));
  const hostile = fighter({
    id: 'r560-multiple-protector-hostile',
    side: 'enemy',
    className: 'Warrior'
  });
  const combatants = [guardianOne, guardianTwo, recipient, hostile];
  const before = structuredClone(combatants);

  assert.throws(() => api.engine.resolveAttack({
    attacker: hostile,
    defender: recipient,
    skill: { name: 'Slash' },
    eventKey: 'r560-multiple-active-protectors',
    rng: new api.triggers.RandomStream(56003),
    resourceTransition,
    riderOutcomes: {},
    procConfig: [],
    combatants
  }), error => error?.code === 'STRATEGY_AEGIS_MULTIPLE_PROTECTORS_UNRESOLVED'
      && error.recipientId === recipient.id
      && Array.isArray(error.protectorIds)
      && error.protectorIds.slice().sort().join('|')
        === [guardianOne.id, guardianTwo.id].sort().join('|'));

  assert.deepEqual(combatants, before,
    'ambiguous protection rejects the entire combat exchange and preserves all participants/ledgers');
}

console.log(
  'R560 Aegis mechanics contract passed: defeated protectors are dormant with explicit lifecycle uncertainty; multiple active protectors reject before any participant state mutates.'
);
