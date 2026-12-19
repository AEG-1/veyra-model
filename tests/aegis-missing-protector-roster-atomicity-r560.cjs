'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const resourceTransition = {
  gain: 25,
  max: 100,
  consumeAtMax: false,
  gainOnlyIfAlive: true
};

function fighter({
  id,
  side,
  className = 'Paladin',
  hp = 100,
  shield = 0,
  resource = 0,
  aegisProtections = []
}) {
  return api.effects.makeCombatant({
    id,
    side,
    class: className,
    maxHP: 100,
    hp,
    shield,
    resource,
    resourceMax: 100,
    advancedResourceName: 'Oath',
    tokens: 100,
    tokensMax: 100,
    attackCore: 180,
    attackEquipment: 0,
    defenseCore: 50,
    defenseEquipment: 0,
    petAttackContribution: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0,
    critChance: 0,
    critMultiplier: 1.5,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    aegisProtections
  });
}

// An active recipient-owned link whose named protector is absent from the
// supplied complete combatant roster is not treated as inactive, redirected
// to another unit, or silently discarded. The Engine must reject the attack
// before either participant's HP, shield, token/resource or ledger changes.
{
  const recipient = fighter({
    id: 'r560-missing-protector-recipient',
    side: 'ally',
    className: 'Warrior',
    aegisProtections: [{
      protectorId: 'r560-protector-not-in-roster',
      actionsRemaining: 1,
      sacredOathExtended: false,
      source: 'Aegis Intervention'
    }]
  });
  const hostile = fighter({
    id: 'r560-missing-protector-hostile',
    side: 'enemy',
    className: 'Paladin',
    resource: 25
  });
  const combatants = [recipient, hostile];
  const before = {
    recipient: {
      hp: recipient.hp,
      alive: recipient.alive,
      shield: recipient.shield,
      tokens: recipient.tokens,
      resource: recipient.resource,
      aegisProtections: structuredClone(recipient.aegisProtections)
    },
    hostile: {
      hp: hostile.hp,
      alive: hostile.alive,
      shield: hostile.shield,
      tokens: hostile.tokens,
      resource: hostile.resource,
      aegisProtections: structuredClone(hostile.aegisProtections)
    },
    rosterIds: combatants.map(unit => unit.id)
  };

  assert.throws(() => api.engine.resolveAttack({
    attacker: hostile,
    defender: recipient,
    skill: { name: 'Slash' },
    eventKey: 'r560-protector-missing-from-complete-roster',
    rng: new api.triggers.RandomStream(56002),
    resourceTransition,
    riderOutcomes: {},
    procConfig: [],
    combatants
  }), error => error?.code === 'STRATEGY_AEGIS_PROTECTOR_MISSING'
      && error.recipientId === recipient.id);

  assert.deepEqual({
    recipient: {
      hp: recipient.hp,
      alive: recipient.alive,
      shield: recipient.shield,
      tokens: recipient.tokens,
      resource: recipient.resource,
      aegisProtections: structuredClone(recipient.aegisProtections)
    },
    hostile: {
      hp: hostile.hp,
      alive: hostile.alive,
      shield: hostile.shield,
      tokens: hostile.tokens,
      resource: hostile.resource,
      aegisProtections: structuredClone(hostile.aegisProtections)
    },
    rosterIds: combatants.map(unit => unit.id)
  }, before);
  assert.equal(recipient.aegisProtections[0].protectorId, 'r560-protector-not-in-roster');
}

console.log('R560 missing Aegis protector contract passed: unknown roster reference rejects before participant or ledger mutation.');
