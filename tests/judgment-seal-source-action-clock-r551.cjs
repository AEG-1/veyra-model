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

// Exercise the real combat resolver, not only the clock helper. A Judgment Seal
// cast installs its source-owned one-action modifier after consuming the
// applier's prior effects. Recipient and unrelated actions preserve it; the
// applier's next exchange uses it for damage and then consumes it.
{
  function resolverCombatant(id, side) {
    return effects.makeCombatant({
      id,
      side,
      class: side === 'ally' ? 'Inquisitor' : 'Paladin',
      maxHP: 100000,
      hp: 100000,
      shield: 0,
      resource: 0,
      resourceMax: 100,
      advancedResourceName: side === 'ally' ? 'Zeal' : 'Oath',
      attackCore: 1400,
      attackEquipment: 280,
      defenseCore: 600,
      defenseEquipment: 120,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0,
      tokens: 40,
      tokensMax: 40,
      chaosMarks: 0
    });
  }
  function resolve(attacker, defender, roster, skillName, seed) {
    return api.engine.resolveAttack({
      attacker,
      defender,
      skill: { name: skillName },
      eventKey: 'r551-judgment-seal-resolver-' + seed,
      rng: new api.triggers.RandomStream(seed),
      resourceTransition: {
        gain: 25,
        max: 100,
        consumeAtMax: false,
        gainOnlyIfAlive: true
      },
      riderOutcomes: {},
      procConfig: [],
      combatants: roster
    });
  }

  const applier = resolverCombatant('r551-resolver-applier', 'ally');
  const recipient = resolverCombatant('r551-resolver-recipient', 'enemy');
  const unrelated = resolverCombatant('r551-resolver-unrelated', 'ally');
  const roster = [applier, recipient, unrelated];
  const cast = resolve(applier, recipient, roster, 'Judgment Seal', 551103);
  assert.ok(cast.riderEvents.some(event => event.effect === 'damage_taken'
    || (event.effect === 'timed_modifier_applied' && event.source === 'Judgment Seal'))
    || recipient.effects.some(effect => effect.source === 'Judgment Seal'),
  'the connected Judgment Seal resolver path must install the recipient modifier');
  const seal = recipient.effects.find(effect => effect.source === 'Judgment Seal'
    && effect.key === 'damage_taken');
  assert.ok(seal);
  assert.deepEqual({
    multiplier: seal.multiplier,
    turns: seal.turns,
    applierId: seal.applierId
  }, { multiplier: 1.32, turns: 1, applierId: applier.id });
  assert.equal(effects.activeDamageTakenModifier(recipient), 1.32);

  resolve(unrelated, recipient, roster, 'Slash', 551104);
  assert.equal(seal.turns, 1,
    'an unrelated actor action must not consume the source-owned Judgment Seal clock');
  assert.equal(effects.activeDamageTakenModifier(recipient), 1.32);

  resolve(recipient, applier, roster, 'Slash', 551105);
  assert.equal(seal.turns, 1,
    'the recipient action must not consume the applier-owned Judgment Seal clock');
  assert.equal(effects.activeDamageTakenModifier(recipient), 1.32);

  // Match every input state after the cast except the hypothesized seal. The
  // same applier action and RNG isolate the modifier's actual damage effect.
  const controlApplier = structuredClone(applier);
  const controlRecipient = structuredClone(recipient);
  controlRecipient.effects = controlRecipient.effects.filter(effect => effect.source !== 'Judgment Seal');
  const controlRoster = [controlApplier, controlRecipient, structuredClone(unrelated)];
  const sealedExchange = resolve(applier, recipient, roster, 'Slash', 551106);
  const unsealedExchange = resolve(controlApplier, controlRecipient, controlRoster, 'Slash', 551106);
  assert.ok(sealedExchange.damage.target.dealt > unsealedExchange.damage.target.dealt,
    'the applier next exchange must receive the Judgment Seal damage-taken multiplier');
  assert.ok(sealedExchange.expiredSourceEffects.some(effect =>
    effect.targetId === recipient.id && effect.source === 'Judgment Seal'
      && effect.key === 'damage_taken'),
  'resolveAttack must report expiration of the source-owned modifier after the applier exchange');
  assert.equal(recipient.effects.some(effect => effect.source === 'Judgment Seal'), false,
    'the source-owned one-action clock expires after that applier exchange');
  assert.equal(effects.activeDamageTakenModifier(recipient), 1);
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

// Native non-attack resolvers share the same applier-owned clock as attacks.
// A captured Heal consumes only the acting source's pre-existing modifiers.
{
  function makeUnit(id, side, className, hp = 1000) {
    return effects.makeCombatant({
      id, side, class: className, maxHP: 1000, hp, shield: 0,
      tokens: 20, tokensMax: 40
    });
  }

  const applier = makeUnit('r553-native-heal-applier', 'ally', 'Cleric');
  const healedAlly = makeUnit('r553-native-heal-recipient', 'ally', 'Paladin', 500);
  const sealedEnemy = makeUnit('r553-native-heal-sealed-enemy', 'enemy', 'Warrior');
  const unrelatedApplier = makeUnit('r553-native-heal-unrelated-applier', 'ally', 'Saint');

  effects.applyTimedModifier(
    sealedEnemy, 'damage_taken', 1.32, 1, 'Judgment Seal', applier.id
  );
  effects.applyTimedModifier(
    sealedEnemy, 'outgoing_damage', 0.85, 2, 'long source modifier', applier.id
  );
  effects.applyTimedModifier(
    sealedEnemy, 'crit_damage_add', -0.20, 2, 'unrelated source modifier', unrelatedApplier.id
  );

  let observedExpired = null;
  const transition = api.nativeTransition.createNativeActionTransition({
    publicEventProjector: ({ result }) => {
      observedExpired = result.expiredSourceEffects;
      return [];
    }
  });
  const actionResult = transition(
    [applier, healedAlly, sealedEnemy, unrelatedApplier],
    {
      actorId: applier.id,
      skill: { name: 'Heal', kind: 'heal', cost: 5, ultimate: false },
      targetId: healedAlly.id,
      targetIds: [],
      turnBonus: 1,
      resourceTransition: null,
      tokenTransition: {
        cost: 5,
        gain: 0,
        max: 40,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      },
      healMultiplier: 1,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison'
    },
    { rng: new api.triggers.RandomStream(553101) }
  );

  const after = new Map(actionResult.afterState.map(unit => [unit.id, unit]));
  assert.equal(after.get(healedAlly.id).hp, 550,
    'the built-in Native Heal resolver still performs its captured heal');
  assert.equal(after.get(applier.id).tokens, 15);
  assert.equal(after.get(sealedEnemy.id).effects.length, 2);
  assert.equal(after.get(sealedEnemy.id).effects[0].source, 'long source modifier');
  assert.equal(after.get(sealedEnemy.id).effects[0].turns, 1,
    'a second applier-owned modifier decrements once after the same non-attack action');
  assert.equal(after.get(sealedEnemy.id).effects[1].source, 'unrelated source modifier');
  assert.equal(after.get(sealedEnemy.id).effects[1].turns, 2,
    'an unrelated applier clock remains unchanged');
  assert.equal(effects.activeDamageTakenModifier(after.get(sealedEnemy.id)), 1,
    'the one-action Judgment Seal modifier expires after the applier Heal action');
  assert.deepEqual(observedExpired, [{
    targetId: sealedEnemy.id,
    source: 'Judgment Seal',
    key: 'damage_taken'
  }], 'Native non-attack results expose the exact modifier expirations to the event projector');

  assert.equal(sealedEnemy.effects[0].turns, 1,
    'Native transition operates on a detached state and does not mutate the caller roster');
}

// A non-attack resolver may grant a timed modifier. The source action clock
// must consume only rows that predate the action, not a newly granted effect.
{
  const applier = effects.makeCombatant({
    id: 'r553-native-support-applier', side: 'ally', class: 'Cleric',
    maxHP: 1000, hp: 1000, tokens: 20, tokensMax: 40
  });
  const recipient = effects.makeCombatant({
    id: 'r553-native-support-recipient', side: 'ally', class: 'Paladin',
    maxHP: 1000, hp: 1000, tokens: 20, tokensMax: 40
  });
  const enemy = effects.makeCombatant({
    id: 'r553-native-support-enemy', side: 'enemy', class: 'Warrior',
    maxHP: 1000, hp: 1000, tokens: 20, tokensMax: 40
  });
  effects.applyTimedModifier(
    recipient, 'damage_taken', 1.32, 1, 'pre-existing source modifier', applier.id
  );

  let observedExpired = null;
  const transition = api.nativeTransition.createNativeActionTransition({
    actionResolvers: {
      'Synthetic Support': ({ state, actor, target }) => {
        effects.applyTimedModifier(
          target, 'outgoing_damage', 1.10, 1, 'fresh support modifier', actor.id
        );
        return {
          afterState: state,
          uncertainty: [],
          mutations: [{ unitId: target.id, fields: ['effects'] }]
        };
      }
    },
    publicEventProjector: ({ result }) => {
      observedExpired = result.expiredSourceEffects;
      return [];
    }
  });

  const result = transition(
    [applier, recipient, enemy],
    {
      actorId: applier.id,
      skill: { name: 'Synthetic Support', kind: 'support', cost: 0, ultimate: false },
      targetId: recipient.id,
      targetIds: [],
      turnBonus: 1,
      resourceTransition: null,
      tokenTransition: {
        cost: 0,
        gain: 0,
        max: 40,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      }
    },
    { rng: new api.triggers.RandomStream(553102) }
  );

  const afterRecipient = result.afterState.find(unit => unit.id === recipient.id);
  assert.equal(afterRecipient.effects.length, 1);
  assert.equal(afterRecipient.effects[0].source, 'fresh support modifier');
  assert.equal(afterRecipient.effects[0].turns, 1,
    'a timed modifier created by this support action retains its full first-action duration');
  assert.deepEqual(observedExpired, [{
    targetId: recipient.id,
    source: 'pre-existing source modifier',
    key: 'damage_taken'
  }], 'only the pre-action modifier is consumed');
}

// A resolver may return a detached copy of its working state. Exact
// unchanged source-owned records still retain their clock through that copy.
{
  const applier = effects.makeCombatant({
    id: 'r553-native-cloned-applier', side: 'ally', class: 'Cleric',
    maxHP: 1000, hp: 1000, tokens: 20, tokensMax: 40
  });
  const recipient = effects.makeCombatant({
    id: 'r553-native-cloned-recipient', side: 'ally', class: 'Paladin',
    maxHP: 1000, hp: 1000, tokens: 20, tokensMax: 40
  });
  const enemy = effects.makeCombatant({
    id: 'r553-native-cloned-enemy', side: 'enemy', class: 'Warrior',
    maxHP: 1000, hp: 1000, tokens: 20, tokensMax: 40
  });
  effects.applyTimedModifier(
    recipient, 'damage_taken', 1.32, 1, 'cloned source modifier', applier.id
  );

  let observedExpired = null;
  const transition = api.nativeTransition.createNativeActionTransition({
    actionResolvers: {
      'Synthetic Clone Support': ({ state }) => ({
        afterState: structuredClone(state),
        uncertainty: [],
        mutations: []
      })
    },
    publicEventProjector: ({ result }) => {
      observedExpired = result.expiredSourceEffects;
      return [];
    }
  });
  const result = transition(
    [applier, recipient, enemy],
    {
      actorId: applier.id,
      skill: { name: 'Synthetic Clone Support', kind: 'support', cost: 0, ultimate: false },
      targetId: recipient.id,
      targetIds: [],
      turnBonus: 1,
      resourceTransition: null,
      tokenTransition: {
        cost: 0,
        gain: 0,
        max: 40,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      }
    },
    { rng: new api.triggers.RandomStream(553103) }
  );

  const afterRecipient = result.afterState.find(unit => unit.id === recipient.id);
  assert.deepEqual(afterRecipient.effects, [],
    'an exact pre-action source row consumes its clock even when the resolver returns cloned unit records');
  assert.deepEqual(observedExpired, [{
    targetId: recipient.id,
    source: 'cloned source modifier',
    key: 'damage_taken'
  }]);
}

// The Native non-attack transition must leave Aegis to its dedicated
// commit path: an existing two-action link is consumed once, not twice.
{
  const applier = effects.makeCombatant({
    id: 'r553-native-aegis-applier', side: 'ally', class: 'Cleric',
    maxHP: 1000, hp: 1000, tokens: 20, tokensMax: 40
  });
  const recipient = effects.makeCombatant({
    id: 'r553-native-aegis-recipient', side: 'ally', class: 'Paladin',
    maxHP: 1000, hp: 1000, tokens: 20, tokensMax: 40
  });
  const enemy = effects.makeCombatant({
    id: 'r553-native-aegis-enemy', side: 'enemy', class: 'Warrior',
    maxHP: 1000, hp: 1000, tokens: 20, tokensMax: 40
  });
  recipient.aegisProtections = [{
    protectorId: applier.id,
    actionsRemaining: 2,
    sacredOathExtended: true,
    source: 'Aegis Intervention'
  }];

  const transition = api.nativeTransition.createNativeActionTransition({
    actionResolvers: {
      'Synthetic Aegis Support': ({ state }) => ({
        afterState: state,
        uncertainty: [],
        mutations: []
      })
    }
  });
  const result = transition(
    [applier, recipient, enemy],
    {
      actorId: applier.id,
      skill: { name: 'Synthetic Aegis Support', kind: 'support', cost: 0, ultimate: false },
      targetId: recipient.id,
      targetIds: [],
      turnBonus: 1,
      resourceTransition: null,
      tokenTransition: {
        cost: 0,
        gain: 0,
        max: 40,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      }
    },
    { rng: new api.triggers.RandomStream(553104) }
  );
  const afterRecipient = result.afterState.find(unit => unit.id === recipient.id);
  assert.deepEqual(afterRecipient.aegisProtections, [{
    protectorId: applier.id,
    actionsRemaining: 1,
    sacredOathExtended: true,
    source: 'Aegis Intervention'
  }], 'Native non-attack support consumes the dedicated Aegis protector clock exactly once');
}

console.log(
  'Judgment Seal Engine clock contract passed: recipient and unrelated turns do not consume source-owned duration; Native non-attack actions consume only pre-existing source effects across in-place/cloned resolver outputs; new grants retain their first-action duration; applier-death retention remains unresolved and is quarantined by R173'
);
