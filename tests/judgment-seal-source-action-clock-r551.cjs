'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const effects = api.effects;

assert.ok(effects, 'the maintained headless runtime must expose Engine effects');
assert.equal(typeof effects.makeCombatant, 'function');
assert.equal(typeof effects.applyTimedModifier, 'function');
assert.equal(typeof effects.advanceOwnerTurn, 'function');
assert.equal(typeof effects.advanceApplierAction, 'function');
assert.equal(typeof effects.activeDamageTakenModifier, 'function');

function combatant(id, side) {
  return effects.makeCombatant({
    id,
    side,
    class: side === 'ally' ? 'Inquisitor' : 'Paladin',
    maxHP: 100,
    hp: 100,
    resource: 0,
    resourceMax: 100,
    advancedResourceName: side === 'ally' ? 'Zeal' : 'Oath',
    tokens: 40,
    tokensMax: 40
  });
}

// The current Engine model represents Judgment Seal as one source-owned
// damage_taken effect. This is an Engine clock regression only; it is not a
// claim that the live game uses this expiry rule.
{
  const applier = combatant('judgment-seal-applier', 'ally');
  const recipient = combatant('judgment-seal-recipient', 'enemy');
  const unrelatedActor = combatant('unrelated-actor', 'ally');
  const roster = [applier, recipient, unrelatedActor];

  effects.applyTimedModifier(
    recipient,
    'damage_taken',
    1.32,
    1,
    'Judgment Seal',
    applier.id
  );

  assert.equal(effects.activeDamageTakenModifier(recipient), 1.32);
  assert.equal(recipient.effects[0].applierId, applier.id);

  // A recipient owner-turn does not consume an applier-owned effect.
  effects.advanceOwnerTurn(recipient);
  assert.equal(recipient.effects.length, 1);
  assert.equal(recipient.effects[0].turns, 1);
  assert.equal(effects.activeDamageTakenModifier(recipient), 1.32);

  // An unrelated combatant's action does not consume this source's clock.
  assert.deepEqual(effects.advanceApplierAction(roster, unrelatedActor.id), []);
  assert.equal(recipient.effects.length, 1);
  assert.equal(recipient.effects[0].turns, 1);

  // The source's next action is the only implemented decrement event.
  assert.deepEqual(
    effects.advanceApplierAction(roster, applier.id),
    [{
      targetId: recipient.id,
      source: 'Judgment Seal',
      key: 'damage_taken'
    }]
  );
  assert.equal(recipient.effects.length, 0);
  assert.equal(effects.activeDamageTakenModifier(recipient), 1);
}

// The unresolved root-010 case is deliberately not "fixed" by inventing a
// death cleanup or transferring the clock to the recipient. Current Engine
// state retains the effect; R173 separately quarantines this cross-unit
// source-death state as owner-expiry unresolved. No live-game rule is asserted.
{
  const defeatedApplier = combatant('defeated-seal-applier', 'ally');
  const recipient = combatant('post-death-seal-recipient', 'enemy');

  effects.applyTimedModifier(
    recipient,
    'damage_taken',
    1.32,
    1,
    'Judgment Seal',
    defeatedApplier.id
  );
  defeatedApplier.hp = 0;
  defeatedApplier.alive = false;

  effects.advanceOwnerTurn(recipient);
  assert.equal(defeatedApplier.alive, false);
  assert.equal(recipient.effects.length, 1);
  assert.equal(recipient.effects[0].applierId, defeatedApplier.id);
  assert.equal(recipient.effects[0].turns, 1);
  assert.equal(effects.activeDamageTakenModifier(recipient), 1.32);
}

// Pin the R173 admission boundary independently of the multi-root Stage D
// integration. A source-owned cross-unit effect is valid while its applier is
// alive; if that applier is defeated before the next source action, R173 must
// quarantine the unresolved owner-expiry state. This does not assert live-game
// expiry semantics or clear/transfer the Engine effect.
{
  const runner = api.strategicCounterfactualRunnerResearch173;
  assert.ok(runner, 'the maintained headless runtime must expose R173');
  assert.equal(typeof runner.validateScenario, 'function');

  function sourceDeathScenario(applierAlive) {
    const applier = combatant('r551-inquisitor-applier', 'ally');
    const recipient = combatant('r551-judgment-seal-recipient', 'enemy');
    Object.assign(applier, {
      attackCore: 100,
      attackEquipment: 0,
      petAttackContribution: 0,
      defenseCore: 10,
      defenseEquipment: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      armorPenBuff: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0
    });
    Object.assign(recipient, {
      attackCore: 100,
      attackEquipment: 0,
      petAttackContribution: 0,
      defenseCore: 10,
      defenseEquipment: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      armorPenBuff: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0
    });
    effects.applyTimedModifier(
      recipient, 'damage_taken', 1.32, 1, 'Judgment Seal', applier.id
    );
    if (!applierAlive) {
      applier.hp = 0;
      applier.alive = false;
    }
    return {
      scenarioId: applierAlive ? 'r551-owner-expiry-live-source' : 'r551-owner-expiry-dead-source',
      sourceMatchId: 'r551-synthetic-source',
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 200,
      scenarioStartedAtMs: 100,
      randomSeed: applierAlive ? 551101 : 551102,
      syntheticOnly: true,
      initialState: [applier, recipient],
      initiativeOrder: [applier.id, recipient.id],
      initialActorId: recipient.id
    };
  }

  const liveApplierScenario = sourceDeathScenario(true);
  assert.equal(
    runner.validateScenario(liveApplierScenario, 0),
    liveApplierScenario,
    'R173 admits a well-formed Judgment Seal effect while its source is alive'
  );

  const deadApplierScenario = sourceDeathScenario(false);
  assert.throws(
    () => runner.validateScenario(deadApplierScenario, 0),
    /timed effect Judgment Seal remains on another unit after its applier is defeated; owner-expiry is unresolved/
  );
  assert.equal(deadApplierScenario.initialState[1].effects[0].turns, 1,
    'R173 quarantines rather than silently deleting or transferring the unresolved effect');
  assert.equal(deadApplierScenario.initialState[1].effects[0].applierId, 'r551-inquisitor-applier');
}

console.log(
  'Judgment Seal Engine clock contract passed: recipient and unrelated turns do not consume source-owned duration; the applier action does; applier-death retention remains unresolved and is quarantined by R173'
);
