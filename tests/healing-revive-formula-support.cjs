'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const path = require('node:path');

// The maintained action-envelope/catalog modules use the repository loader
// bridge. Keep the test fixture on the same CommonJS path used by the Engine.
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
global.__nativeRequire = require;
global.nativeRequire = require;

const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R246 = require('../runtime/adapters/live_combat_stat_observation.js');
const NativeActionCatalog = require('../src/actions/native_action_catalog.js');
const ActionEnvelope = require('../src/actions/current_viewer_action_envelope_provider.js');
const SkillRules = require('../src/core/skill_rules.js');
const NativeTurnPreparation = require('../src/core/native_turn_preparation.js');
const LiveHypothesis = require('../src/strategy/live_hypothesis_decision.js');
const StrategicHypothesisPolicyConsumer = require('../src/strategy/strategic_hypothesis_policy_consumer.js');

const HISTORICAL_HEAL_REVIVE_FIELDS = [
  'actor_cleric_passive_heal',
  'actual_healed',
  'heal_amount',
  'heal_rate',
  'healed',
  'healing_reduction',
  'max_hp_rate',
  'raw_heal',
  'recipient_max_hp',
  'revive_hp',
  'revive_rate',
  'source_max_hp',
  'target_hp_max'
];

function makePayload(formula, kind = 'attack') {
  return {
    ok: true,
    season_match: { id: 90210 },
    match: { turn_no: 17, ended: false },
    last_log_id: 1,
    new_logs: [{
      id: 1,
      datetime: 'synthetic-clock-unverified',
      details: {
        kind,
        formula,
        actor: { key: 'synthetic-actor', side: 'ally', name: 'actor' },
        target: { key: 'synthetic-target', side: 'enemy', name: 'target' },
        skill: { name: 'Synthetic healing/revive probe' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' }, '2': { key: 'synthetic-enemy' } } }
    }
  };
}

function makeCombatant(id, side, {
  hp = 1000, maxHP = 1000, tokens = 100, shield = 0, className = 'Cleric', ...additionalFields
} = {}) {
  return api.effects.makeCombatant({
    id,
    side,
    class: className,
    hp,
    maxHP,
    tokens,
    tokensMax: 100,
    shield,
    ...additionalFields
  });
}

function tokenTransition(cost) {
  return {
    cost,
    gain: 25,
    max: 100,
    costPhase: 'before_action',
    gainPhase: 'after_action',
    gainOnlyIfActorAlive: true
  };
}

function baseAction({ actorId, targetId, name, kind, cost }) {
  return {
    actorId,
    targetId,
    skill: { name, kind, cost, ultimate: false },
    tokenTransition: tokenTransition(cost),
    resourceTransition: null,
    resourceTransitionDeclared: true,
    turnBonus: 1,
    turnBonusDeclared: true
  };
}

function execute(roster, action, seed) {
  const transition = api.nativeTransition.createNativeActionTransition();
  return transition(roster, action, {
    rng: new api.triggers.RandomStream(seed),
    eventKey: 'heal-revive-support-contract:' + seed
  });
}

async function main() {
  // All 13 candidate fields stay in the R246 raw formula snapshot. None is
  // promoted into attack/defense/exchange/resolution semantics by name alone.
  const formula = {
    actor_cleric_passive_heal: 0,
    actual_healed: 55,
    heal_amount: 65,
    heal_rate: 0.05,
    healed: 45,
    healing_reduction: 0.5,
    max_hp_rate: 0.10,
    raw_heal: 50,
    recipient_max_hp: 1000,
    revive_hp: 100,
    revive_rate: 0.10,
    source_max_hp: 800,
    target_hp_max: 900
  };
  assert.deepEqual(Object.keys(formula), HISTORICAL_HEAL_REVIVE_FIELDS);
  const payload = makePayload(formula);
  const before = structuredClone(payload);
  const batch = R246.extractLiveCombatStatObservationsResearch246(payload);
  assert.equal(batch.attackObservations.length, 1);
  const observation = batch.attackObservations[0];
  assert.deepEqual(observation.rawFormula, formula);
  assert.deepEqual(observation.formulaFieldsPresent, HISTORICAL_HEAL_REVIVE_FIELDS);
  assert.deepEqual(observation.actorCombatStats, { attack: {}, defense: {} });
  assert.deepEqual(observation.targetCombatStats, { attack: {}, defense: {} });
  assert.deepEqual(observation.exchange, {});
  assert.deepEqual(observation.resolution, {});
  assert.deepEqual(payload, before, 'R246 observation must not mutate the source formula');

  // Missing fields stay absent; supplied zero and null remain distinct.
  const partialFormula = {
    actor_cleric_passive_heal: 0,
    actual_healed: null,
    healed: 0,
    revive_rate: 0
  };
  const partial = R246.extractLiveCombatStatObservationsResearch246(
    makePayload(partialFormula)
  ).attackObservations[0];
  assert.deepEqual(partial.rawFormula, partialFormula);
  assert.deepEqual(partial.formulaFieldsPresent, Object.keys(partialFormula));
  assert.equal(Object.prototype.hasOwnProperty.call(partial.rawFormula, 'heal_rate'), false);
  assert.equal(partial.rawFormula.actual_healed, null);
  assert.equal(partial.rawFormula.healed, 0);

  const nonAttack = R246.extractLiveCombatStatObservationsResearch246(
    makePayload(formula, 'status')
  );
  assert.equal(nonAttack.attackObservations.length, 0);
  assert.equal(nonAttack.logRows[0].hasFormula, true);
  assert.equal(nonAttack.logRows[0].rawDetailsSnapshot.formula.heal_rate, 0.05);

  // Current native Heal resolver consumes the canonical 5% skill rate and a
  // caller-supplied complete pre-Poison multiplier. This is a model contract,
  // not proof that any historical row used the same source fields.
  const healActor = makeCombatant('heal-actor', 'ally', { className: 'Cleric' });
  const healTarget = makeCombatant('heal-target', 'ally', { hp: 200, className: 'Paladin' });
  const healRoster = [healActor, healTarget];
  const healAction = baseAction({
    actorId: healActor.id, targetId: healTarget.id, name: 'Heal', kind: 'heal', cost: 5
  });
  healAction.skill.healRate = 0.05;
  healAction.healMultiplier = 1.3;
  healAction.healMultiplierComplete = true;
  healAction.healMultiplierStage = 'pre_poison';
  const healed = execute(healRoster, healAction, 61001);
  const healedTarget = healed.afterState.find(unit => unit.id === 'heal-target');
  assert.equal(healedTarget.hp, 265);
  assert.equal(healedTarget.alive, true);
  assert.equal(healed.uncertainty.length, 0);
  assert.equal(healed.afterState.find(unit => unit.id === 'heal-actor').tokens, 100);

  // Recipient-side Poison is applied after the complete pre-Poison multiplier.
  const poisonedActor = makeCombatant('poisoned-heal-actor', 'ally', { className: 'Cleric' });
  const poisonedTarget = makeCombatant('poisoned-heal-target', 'ally', { hp: 200, className: 'Paladin' });
  poisonedTarget.poisonTurns = 1;
  poisonedTarget.poisoned = true;
  const poisonedAction = baseAction({
    actorId: poisonedActor.id, targetId: poisonedTarget.id, name: 'Heal', kind: 'heal', cost: 5
  });
  Object.assign(poisonedAction.skill, { healRate: 0.05 });
  Object.assign(poisonedAction, {
    healMultiplier: 1.3,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison'
  });
  const poisonedResult = execute([poisonedActor, poisonedTarget], poisonedAction, 61002);
  assert.equal(poisonedResult.afterState.find(unit => unit.id === poisonedTarget.id).hp, 233,
    'Math.round(Math.round(1000 * 0.05 * 1.3) * 0.5) is 33');

  // Both explicitly supplied Poison representations must agree. Test both
  // conflict directions and prove rejection leaves the complete input roster
  // unchanged.
  for (const [index, poisonTurns, poisoned] of [[0, 0, true], [1, 1, false]]) {
    const actor = makeCombatant('conflicting-poison-actor-' + index, 'ally', { className: 'Cleric' });
    const target = makeCombatant('conflicting-poison-target-' + index, 'ally', {
      hp: 200, className: 'Paladin'
    });
    target.poisonTurns = poisonTurns;
    target.poisoned = poisoned;
    const roster = [actor, target];
    const before = structuredClone(roster);
    const action = baseAction({
      actorId: actor.id, targetId: target.id, name: 'Heal', kind: 'heal', cost: 5
    });
    action.skill.healRate = 0.05;
    Object.assign(action, {
      healMultiplier: 1.3,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison'
    });
    assert.throws(
      () => execute(roster, action, 61010 + index),
      error => error.code === 'STRATEGY_HEAL_STATUS_STATE_CONFLICT'
    );
    assert.deepEqual(roster, before,
      'conflicting Poison status inputs must reject before any roster mutation');
  }

  // Matching dual representations remain valid. The explicit boolean remains
  // a supported fallback only when the turn counter is genuinely absent.
  const matchingDualActor = makeCombatant('matching-dual-poison-actor', 'ally', { className: 'Cleric' });
  const matchingDualTarget = makeCombatant('matching-dual-poison-target', 'ally', {
    hp: 200, className: 'Paladin'
  });
  matchingDualTarget.poisonTurns = 1;
  matchingDualTarget.poisoned = true;
  const matchingDualAction = baseAction({
    actorId: matchingDualActor.id, targetId: matchingDualTarget.id, name: 'Heal', kind: 'heal', cost: 5
  });
  matchingDualAction.skill.healRate = 0.05;
  Object.assign(matchingDualAction, {
    healMultiplier: 1.3,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison'
  });
  const matchingDualResult = execute(
    [matchingDualActor, matchingDualTarget], matchingDualAction, 61012
  );
  assert.equal(matchingDualResult.afterState.find(unit => unit.id === matchingDualTarget.id).hp, 233);

  const matchingDualUnpoisonedActor = makeCombatant('matching-dual-unpoisoned-actor', 'ally', {
    className: 'Cleric'
  });
  const matchingDualUnpoisonedTarget = makeCombatant('matching-dual-unpoisoned-target', 'ally', {
    hp: 200, className: 'Paladin'
  });
  matchingDualUnpoisonedTarget.poisonTurns = 0;
  matchingDualUnpoisonedTarget.poisoned = false;
  const matchingDualUnpoisonedAction = baseAction({
    actorId: matchingDualUnpoisonedActor.id,
    targetId: matchingDualUnpoisonedTarget.id,
    name: 'Heal',
    kind: 'heal',
    cost: 5
  });
  matchingDualUnpoisonedAction.skill.healRate = 0.05;
  Object.assign(matchingDualUnpoisonedAction, {
    healMultiplier: 1.3,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison'
  });
  const matchingDualUnpoisonedResult = execute(
    [matchingDualUnpoisonedActor, matchingDualUnpoisonedTarget],
    matchingDualUnpoisonedAction,
    61014
  );
  assert.equal(
    matchingDualUnpoisonedResult.afterState.find(unit => unit.id === matchingDualUnpoisonedTarget.id).hp,
    265,
    'matching dual explicit unpoisoned state retains full amplified Heal'
  );

  // Exercise the real makeCombatant() compatibility path: supplying only
  // the legacy boolean must not inherit a fabricated zero-turn counter.
  for (const [index, poisoned] of [false, true].entries()) {
    const actor = makeCombatant('boolean-only-poison-actor-' + index, 'ally', { className: 'Cleric' });
    const target = makeCombatant('boolean-only-poison-target-' + index, 'ally', {
      hp: 200, className: 'Paladin', poisoned
    });
    assert.equal(Object.hasOwn(target, 'poisonTurns'), false,
      'boolean-only constructor input must preserve the single supplied representation');
    assert.equal(target.poisoned, poisoned);
    const action = baseAction({
      actorId: actor.id, targetId: target.id, name: 'Heal', kind: 'heal', cost: 5
    });
    action.skill.healRate = 0.05;
    Object.assign(action, {
      healMultiplier: 1.3,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison'
    });
    const result = execute([actor, target], action, 61013 + index);
    assert.equal(result.afterState.find(unit => unit.id === target.id).hp, poisoned ? 233 : 265,
      'boolean-only Poison fallback must retain its existing active/inactive behavior');
  }

  // The legacy boolean-only source is active status, but it carries no
  // duration clock. It affects status-gated mechanics without inventing DOT
  // ticks or an owner-turn expiry.
  const booleanOnlyActive = makeCombatant('boolean-only-active-generic-heal', 'ally', {
    hp: 200, className: 'Paladin', poisoned: true
  });
  const booleanOnlyGenericHeal = api.effects.applyHeal(booleanOnlyActive, 100);
  assert.equal(booleanOnlyGenericHeal.healed, 50,
    'generic healing honors an explicit boolean-only active Poison status');
  const booleanOnlyFinalWishTarget = makeCombatant('boolean-only-final-wish', 'enemy', {
    hp: 1000, maxHP: 1000, className: 'Paladin', poisoned: true
  });
  const booleanOnlyFinalWish = api.effects.finalWishBurst(booleanOnlyFinalWishTarget);
  assert.equal(booleanOnlyFinalWish.triggered, true,
    'Final Wish recognizes active boolean-only Poison without requiring an invented duration');
  assert.equal(booleanOnlyFinalWish.input, 20);

  const unknownDurationPoison = makeCombatant('boolean-only-unknown-duration', 'enemy', {
    hp: 1000, maxHP: 1000, className: 'Paladin', poisoned: true
  });
  const unknownDurationHP = unknownDurationPoison.hp;
  assert.deepEqual(api.effects.tickStartOfOwnerTurn(unknownDurationPoison), [],
    'boolean-only Poison cannot create a DOT tick without a source-backed turn counter');
  assert.equal(unknownDurationPoison.hp, unknownDurationHP);
  assert.equal(Object.hasOwn(unknownDurationPoison, 'poisonTurns'), false);
  api.effects.advanceOwnerTurn(unknownDurationPoison);
  assert.equal(unknownDurationPoison.poisoned, true,
    'owner-turn advancement cannot expire a boolean-only status without a modeled clock');

  // When the Engine applies an explicit duration to a boolean-only combatant,
  // it creates the counter and synchronizes the compatibility flag through
  // the recipient's tick and owner-end lifecycle.
  const legacyLifecycle = makeCombatant('boolean-only-poison-lifecycle', 'enemy', {
    hp: 1000, maxHP: 1000, className: 'Paladin', poisoned: false
  });
  api.effects.addPoison(legacyLifecycle, 1);
  assert.equal(legacyLifecycle.poisonTurns, 1);
  assert.equal(legacyLifecycle.poisoned, true);
  const legacyLifecycleTicks = api.effects.tickStartOfOwnerTurn(legacyLifecycle);
  assert.equal(legacyLifecycleTicks.some(event => event.tag === 'poison_tick'), true);
  assert.equal(legacyLifecycle.hp, 990);
  api.effects.advanceOwnerTurn(legacyLifecycle);
  assert.equal(legacyLifecycle.poisonTurns, 0);
  assert.equal(legacyLifecycle.poisoned, false,
    'a counter expiry must clear the compatibility boolean in the same state transition');
  legacyLifecycle.hp = 500;
  const legacyHealAfterExpiry = api.effects.applyHeal(legacyLifecycle, 100);
  assert.equal(legacyHealAfterExpiry.healed, 100);
  const skillHealAfterExpiry = api.effects.applySkillHeal(legacyLifecycle, {
    healMultiplier: 1, healMultiplierComplete: true, healMultiplierStage: 'pre_poison'
  });
  assert.equal(skillHealAfterExpiry.poisonReduced, false);

  // Extending Poison retains the longer Engine duration and keeps both
  // explicit representations consistent; an existing contradiction is never
  // silently repaired by a new application.
  api.effects.addPoison(legacyLifecycle, 3);
  api.effects.addPoison(legacyLifecycle, 1);
  assert.equal(legacyLifecycle.poisonTurns, 3);
  assert.equal(legacyLifecycle.poisoned, true);
  const conflictingAddPoison = makeCombatant('conflicting-add-poison', 'enemy', {
    className: 'Paladin', poisoned: false
  });
  conflictingAddPoison.poisonTurns = 1;
  const conflictingAddBefore = structuredClone(conflictingAddPoison);
  assert.throws(() => api.effects.addPoison(conflictingAddPoison, 2),
    error => error.code === 'STRATEGY_POISON_STATUS_STATE_CONFLICT');
  assert.deepEqual(conflictingAddPoison, conflictingAddBefore,
    'a new Poison application must not hide conflicting pre-existing status state');
  const malformedLegacyPoison = makeCombatant('malformed-legacy-poison', 'enemy', {
    className: 'Paladin', poisoned: 'true'
  });
  assert.throws(() => api.effects.addPoison(malformedLegacyPoison, 2),
    error => error.code === 'STRATEGY_POISON_STATUS_STATE_INVALID');
  assert.equal(Object.hasOwn(malformedLegacyPoison, 'poisonTurns'), false);
  assert.equal(malformedLegacyPoison.poisoned, 'true');

  // Poison clocks must remain safely decrementable. Number.isInteger accepts
  // values above MAX_SAFE_INTEGER that can round back to themselves after -1.
  const unsafePoisonClock = makeCombatant('unsafe-poison-clock', 'enemy', {
    className: 'Paladin', poisonTurns: 2 ** 54, poisoned: true
  });
  const unsafePoisonBefore = structuredClone(unsafePoisonClock);
  assert.equal(Number.isInteger(unsafePoisonClock.poisonTurns), true);
  assert.equal(Number.isSafeInteger(unsafePoisonClock.poisonTurns), false);
  assert.throws(() => api.effects.isPoisonActive(unsafePoisonClock),
    error => error.code === 'STRATEGY_POISON_STATUS_STATE_INVALID',
    'an unsafe Poison clock must not be accepted as an active/inactive status');
  assert.deepEqual(unsafePoisonClock, unsafePoisonBefore,
    'status inspection must not mutate an unsafe Poison clock');
  assert.throws(() => api.effects.advanceOwnerTurn(unsafePoisonClock),
    error => error.code === 'STRATEGY_POISON_STATUS_STATE_INVALID',
    'owner-turn decrement must reject an unsafe Poison clock before mutation');
  assert.deepEqual(unsafePoisonClock, unsafePoisonBefore,
    'an unsafe Poison clock must remain unchanged after a rejected owner-turn transition');

  const safePoisonApplicationTarget = makeCombatant('unsafe-poison-application-target', 'enemy', {
    className: 'Paladin'
  });
  const safePoisonApplicationBefore = structuredClone(safePoisonApplicationTarget);
  assert.throws(() => api.effects.addPoison(safePoisonApplicationTarget, 2 ** 54),
    TypeError,
    'Poison applications require a safely decrementable positive owner-turn duration');
  assert.deepEqual(safePoisonApplicationTarget, safePoisonApplicationBefore,
    'an unsafe requested Poison duration must reject before target mutation');
  const inheritedPoisonStatus = Object.create({ poisoned: true });
  inheritedPoisonStatus.poisonTurns = 0;
  assert.throws(() => api.effects.isPoisonActive(inheritedPoisonStatus),
    error => error.code === 'STRATEGY_POISON_STATUS_STATE_INVALID',
    'an inherited Poison flag is not accepted as a source-backed observation');
  let poisonGetterCalls = 0;
  const accessorPoisonStatus = { poisonTurns: 0 };
  Object.defineProperty(accessorPoisonStatus, 'poisoned', {
    configurable: true,
    get() { poisonGetterCalls += 1; return false; }
  });
  assert.throws(() => api.effects.isPoisonActive(accessorPoisonStatus),
    error => error.code === 'STRATEGY_POISON_STATUS_STATE_INVALID',
    'an accessor-backed Poison flag is rejected before it can execute');
  assert.equal(poisonGetterCalls, 0);

  const skillHealAccessorTarget = makeCombatant('skill-heal-accessor-poison-target', 'ally', {
    hp: 200, className: 'Paladin'
  });
  let skillHealPoisonGetterCalls = 0;
  Object.defineProperty(skillHealAccessorTarget, 'poisoned', {
    configurable: true,
    get() { skillHealPoisonGetterCalls += 1; return false; }
  });
  const skillHealAccessorHpBefore = skillHealAccessorTarget.hp;
  assert.throws(() => api.effects.applySkillHeal(skillHealAccessorTarget, {
    healMultiplier: 1.3, healMultiplierComplete: true, healMultiplierStage: 'pre_poison'
  }), error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INVALID');
  assert.equal(skillHealAccessorTarget.hp, skillHealAccessorHpBefore,
    'an accessor-backed Poison field rejects Heal before HP mutation');
  assert.equal(skillHealPoisonGetterCalls, 0,
    'Heal validates the Poison property descriptor without invoking its getter');

  // Miracle Thread's owner-turn counter is detached once as an own safe integer
  // before generic/skill Heal consumes it. Unsafe values and accessors must not
  // execute getters or mutate HP.
  {
    const unsafe = makeCombatant('skill-heal-unsafe-miracle-thread', 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0, miracleThreadHealCut: 2 ** 54
    });
    const before = structuredClone(unsafe);
    assert.equal(Number.isInteger(unsafe.miracleThreadHealCut), true);
    assert.equal(Number.isSafeInteger(unsafe.miracleThreadHealCut), false);
    assert.throws(() => api.effects.applySkillHeal(unsafe, {
      healMultiplier: 1.3, healMultiplierComplete: true, healMultiplierStage: 'pre_poison'
    }), error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INVALID'
      && error.field === 'miracleThreadHealCut' && error.reason === 'invalid_value');
    assert.deepEqual(unsafe, before, 'unsafe Miracle Thread counter rejects before HP mutation');
  }
  {
    const target = makeCombatant('skill-heal-miracle-thread-accessor', 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    let getterCalls = 0;
    Object.defineProperty(target, 'miracleThreadHealCut', {
      configurable: true,
      get() { getterCalls += 1; return 1; }
    });
    const hpBefore = target.hp;
    assert.throws(() => api.effects.applySkillHeal(target, {
      healMultiplier: 1.3, healMultiplierComplete: true, healMultiplierStage: 'pre_poison'
    }), error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INVALID'
      && error.field === 'miracleThreadHealCut' && error.reason === 'accessor');
    assert.equal(getterCalls, 0, 'Skill Heal does not invoke the Miracle Thread getter');
    assert.equal(target.hp, hpBefore, 'accessor-backed Miracle Thread state rejects before healing');
  }
  {
    const target = makeCombatant('skill-heal-miracle-thread-proxy', 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    let descriptorCalls = 0;
    const proxy = new Proxy(target, {
      getOwnPropertyDescriptor(inner, key) {
        if (key === 'miracleThreadHealCut') {
          descriptorCalls += 1;
          throw new Error('private Miracle Thread descriptor trap');
        }
        return Reflect.getOwnPropertyDescriptor(inner, key);
      }
    });
    const hpBefore = target.hp;
    assert.throws(() => api.effects.applySkillHeal(proxy, {
      healMultiplier: 1.3, healMultiplierComplete: true, healMultiplierStage: 'pre_poison'
    }), error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INVALID'
      && error.field === 'miracleThreadHealCut' && error.reason === 'reflection_failure');
    assert.equal(descriptorCalls, 1, 'Skill Heal normalizes one descriptor reflection failure');
    assert.equal(target.hp, hpBefore, 'Proxy reflection failure rejects before healing');
  }
  {
    const target = makeCombatant('skill-heal-inherited-miracle-thread', 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    delete target.miracleThreadHealCut;
    let getterCalls = 0;
    const prototype = Object.create(Object.getPrototypeOf(target));
    Object.defineProperty(prototype, 'miracleThreadHealCut', {
      get() { getterCalls += 1; return 1; }
    });
    Object.setPrototypeOf(target, prototype);
    const hpBefore = target.hp;
    assert.throws(() => api.effects.applySkillHeal(target, {
      healMultiplier: 1.3, healMultiplierComplete: true, healMultiplierStage: 'pre_poison'
    }), error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INVALID'
      && error.field === 'miracleThreadHealCut' && error.reason === 'inherited_value');
    assert.equal(getterCalls, 0, 'inherited Miracle Thread accessor is not invoked');
    assert.equal(target.hp, hpBefore, 'inherited Miracle Thread state rejects before healing');
  }
  {
    const target = makeCombatant('generic-heal-miracle-thread-accessor', 'ally', { hp: 200 });
    let getterCalls = 0;
    Object.defineProperty(target, 'miracleThreadHealCut', {
      configurable: true,
      get() { getterCalls += 1; return 1; }
    });
    const hpBefore = target.hp;
    assert.throws(() => api.effects.applyHeal(target, 100, { poisoned: false }),
      error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INVALID'
        && error.field === 'miracleThreadHealCut' && error.reason === 'accessor');
    assert.equal(getterCalls, 0, 'generic Heal never invokes the Miracle Thread accessor');
    assert.equal(target.hp, hpBefore, 'generic Heal fails before HP mutation');
  }
  {
    const target = makeCombatant('chaos-recovery-miracle-thread-accessor', 'ally', {
      hp: 200, miracleThreadHealCut: 0
    });
    target.chaosRecoveryChains = [{ turns: 2, rate: 0.05 }];
    let getterCalls = 0;
    Object.defineProperty(target, 'miracleThreadHealCut', {
      configurable: true,
      get() { getterCalls += 1; return 1; }
    });
    const hpBefore = target.hp;
    assert.throws(() => api.effects.chaosRecoveryTicks(target, null, { healMultipliers: [1.3] }),
      error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INVALID'
        && error.field === 'miracleThreadHealCut' && error.reason === 'accessor');
    assert.equal(getterCalls, 0, 'Chaos Recovery never invokes the Miracle Thread accessor');
    assert.equal(target.hp, hpBefore, 'Chaos Recovery fails before HP mutation');
    assert.equal(target.chaosRecoveryChains[0].turns, 2, 'rejected status leaves the chain clock unchanged');
  }

  // Generic Heal preserves the historical absent-as-zero neutral default,
  // while inherited data cannot substitute for an absent own counter.
  {
    const target = makeCombatant('generic-heal-absent-miracle-thread', 'ally', { hp: 200 });
    delete target.miracleThreadHealCut;
    const result = api.effects.applyHeal(target, 100, { poisoned: false });
    assert.equal(result.healed, 100, 'absent Miracle Thread state remains neutral for generic Heal');
    assert.equal(Object.prototype.hasOwnProperty.call(target, 'miracleThreadHealCut'), false);
  }
  {
    const target = makeCombatant('generic-heal-inherited-miracle-thread-data', 'ally', { hp: 200 });
    delete target.miracleThreadHealCut;
    const prototype = Object.create(Object.getPrototypeOf(target));
    Object.defineProperty(prototype, 'miracleThreadHealCut', { value: 1, configurable: true });
    Object.setPrototypeOf(target, prototype);
    const hpBefore = target.hp;
    assert.throws(() => api.effects.applyHeal(target, 100, { poisoned: false }),
      error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INVALID'
        && error.field === 'miracleThreadHealCut' && error.reason === 'inherited_value');
    assert.equal(target.hp, hpBefore, 'inherited data cannot affect generic Heal');
  }
  {
    const target = makeCombatant('generic-heal-unsafe-miracle-thread', 'ally', {
      hp: 200, miracleThreadHealCut: 2 ** 54
    });
    const hpBefore = target.hp;
    assert.throws(() => api.effects.applyHeal(target, 100, { poisoned: false }),
      error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INVALID'
        && error.field === 'miracleThreadHealCut' && error.reason === 'invalid_value');
    assert.equal(target.hp, hpBefore, 'unsafe counter rejects before generic Heal');
  }
  {
    const target = makeCombatant('generic-heal-readonly-miracle-thread', 'ally', {
      hp: 200, miracleThreadHealCut: 1
    });
    Object.defineProperty(target, 'miracleThreadHealCut', {
      configurable: true, enumerable: true, writable: false, value: 1
    });
    const result = api.effects.applyHeal(target, 100, { poisoned: false });
    assert.equal(result.healed, 50, 'read-only counter is valid for a read-only Heal consumer');
    assert.equal(target.miracleThreadHealCut, 1, 'Heal does not mutate the owner-turn counter');
  }
  // Skill Heal retains its explicit-state error; a read-only valid counter is acceptable.
  {
    const target = makeCombatant('skill-heal-missing-miracle-thread', 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    delete target.miracleThreadHealCut;
    const before = structuredClone(target);
    assert.throws(() => api.effects.applySkillHeal(target, {
      healMultiplier: 1.3, healMultiplierComplete: true, healMultiplierStage: 'pre_poison'
    }), error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INCOMPLETE'
      && error.field === 'miracleThreadHealCut' && error.reason === 'missing_own_data');
    assert.deepEqual(target, before, 'missing Skill Heal counter rejects without HP mutation');
  }
  {
    const target = makeCombatant('skill-heal-readonly-miracle-thread', 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0, miracleThreadHealCut: 1
    });
    Object.defineProperty(target, 'miracleThreadHealCut', {
      configurable: true, enumerable: true, writable: false, value: 1
    });
    const result = api.effects.applySkillHeal(target, {
      healMultiplier: 1.3, healMultiplierComplete: true, healMultiplierStage: 'pre_poison'
    });
    assert.equal(result.miracleThreadReduced, true);
    assert.equal(target.miracleThreadHealCut, 1);
  }
  // Chaos Recovery rejects before HP/recovery-chain mutation and snapshots once.
  {
    const target = makeCombatant('chaos-recovery-unsafe-miracle-thread', 'ally', {
      hp: 200, miracleThreadHealCut: 2 ** 54
    });
    target.chaosRecoveryChains = [{ turns: 2, rate: 0.05 }];
    const hpBefore = target.hp;
    assert.throws(() => api.effects.chaosRecoveryTicks(target, null, { healMultipliers: [1.3] }),
      error => error.code === 'STRATEGY_HEAL_STATUS_STATE_INVALID'
        && error.field === 'miracleThreadHealCut' && error.reason === 'invalid_value');
    assert.equal(target.hp, hpBefore, 'unsafe status rejects before Chaos Recovery HP mutation');
    assert.equal(target.chaosRecoveryChains[0].turns, 2, 'unsafe status rejects before chain decrement');
  }
  {
    const target = makeCombatant('chaos-recovery-snapshot-once', 'ally', {
      hp: 200, miracleThreadHealCut: 1
    });
    target.chaosRecoveryChains = [{ turns: 2, rate: 0.05 }, { turns: 2, rate: 0.05 }];
    let descriptorReads = 0;
    const proxy = new Proxy(target, {
      getOwnPropertyDescriptor(inner, key) {
        if (key === 'miracleThreadHealCut') descriptorReads += 1;
        return Reflect.getOwnPropertyDescriptor(inner, key);
      }
    });
    const events = api.effects.chaosRecoveryTicks(proxy, null, { healMultipliers: [1.3, 1.3] });
    assert.equal(descriptorReads, 1, 'one detached counter snapshot is reused across all eligible recovery chains');
    assert.equal(events.length, 2);
    assert.equal(events.every(event => event.miracleThreadReduced === true), true);
  }

  // The Heal option record itself is also an own-data boundary. The full
  // pre-Poison multiplier must be a supplied own data value; inherited and
  // accessor-backed alternatives are unavailable and cannot execute getters.
  for (const [field, code] of [
    ['healMultiplier', 'STRATEGY_HEAL_OPTIONS_INVALID'],
    ['rate', 'STRATEGY_HEAL_OPTIONS_INVALID'],
    ['source', 'STRATEGY_HEAL_OPTIONS_INVALID']
  ]) {
    const target = makeCombatant('skill-heal-option-accessor-' + field, 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    let getterCalls = 0;
    const options = {
      healMultiplier: 1.3,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison'
    };
    Object.defineProperty(options, field, {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return field === 'rate' ? 0.05 : 'synthetic'; }
    });
    const before = structuredClone(target);
    assert.throws(() => api.effects.applySkillHeal(target, options),
      error => error.code === code && error.field === field);
    assert.equal(getterCalls, 0, field + ' option accessor is never invoked');
    assert.deepEqual(target, before, field + ' option accessor rejects before target mutation');
  }

  {
    const target = makeCombatant('skill-heal-option-inherited', 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    let inheritedGetterCalls = 0;
    const prototype = Object.create(Object.prototype);
    Object.defineProperty(prototype, 'healMultiplier', {
      get() { inheritedGetterCalls += 1; return 1.3; }
    });
    const options = Object.assign(Object.create(prototype), {
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison'
    });
    const before = structuredClone(target);
    assert.throws(() => api.effects.applySkillHeal(target, options),
      error => error.code === 'STRATEGY_HEAL_OPTIONS_INVALID' && error.field === 'healMultiplier');
    assert.equal(inheritedGetterCalls, 0, 'inherited multiplier getter is never invoked');
    assert.deepEqual(target, before, 'inherited multiplier rejects before target mutation');
  }

  {
    const target = makeCombatant('skill-heal-option-proxy', 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    let trapCalls = 0;
    const options = new Proxy({
      healMultiplier: 1.3,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison'
    }, {
      getOwnPropertyDescriptor(object, key) {
        if (key === 'healMultiplier') {
          trapCalls += 1;
          throw new Error('private Heal options reflection trap');
        }
        return Reflect.getOwnPropertyDescriptor(object, key);
      }
    });
    const before = structuredClone(target);
    assert.throws(() => api.effects.applySkillHeal(target, options),
      error => error.code === 'STRATEGY_HEAL_OPTIONS_INVALID' && error.field === 'healMultiplier');
    assert.equal(trapCalls, 1, 'Proxy descriptor exceptions are normalized without leaking thrown values');
    assert.deepEqual(target, before, 'Proxy reflection failure rejects before target mutation');
  }

  {
    const target = makeCombatant('skill-heal-rate-coercion', 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    let coercionCalls = 0;
    const hostileRate = {
      [Symbol.toPrimitive]() { coercionCalls += 1; throw new Error('Heal rate must not be coerced'); }
    };
    const before = structuredClone(target);
    assert.throws(() => api.effects.applySkillHeal(target, {
      rate: hostileRate,
      healMultiplier: 1.3,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison'
    }), error => error instanceof TypeError && /Skill Heal rate must be in \(0,1\]/.test(error.message));
    assert.equal(coercionCalls, 0, 'non-numeric rate values are rejected without coercion');
    assert.deepEqual(target, before, 'invalid coercion-capable rate rejects before HP mutation');
  }

  {
    // Legacy destructuring accepted boxed primitives/functions/arrays as
    // option containers; fields remain subject to own-data rules.
    const target = makeCombatant('skill-heal-default-rate', 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    const result = api.effects.applySkillHeal(target, Object.assign([], {
      healMultiplier: 1,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison'
    }));
    assert.equal(result.rate, 0.05, 'the default Skill Heal rate is unchanged for object-like option containers');
  }

  // A named cleanse clears both clock and compatibility projection.
  const poisonCleanseOwner = makeCombatant('poison-cleanse-owner', 'ally', {
    className: 'Saint'
  });
  const timedPoisonCleanseTarget = makeCombatant('timed-poison-cleanse-target', 'ally', {
    className: 'Paladin', poisoned: false
  });
  api.effects.addPoison(timedPoisonCleanseTarget, 2);
  const poisonCleanse = api.effects.applyBlessedRecoveryCleanseOutcome(
    poisonCleanseOwner, timedPoisonCleanseTarget, 'Poison'
  );
  assert.equal(poisonCleanse.removed.turns, 2);
  assert.equal(timedPoisonCleanseTarget.poisonTurns, 0);
  assert.equal(timedPoisonCleanseTarget.poisoned, false);
  
  // A direct boolean-only cleanse removes the observed active status without
  // manufacturing a remaining duration or claiming a number of turns removed.
  const booleanOnlyCleanseTarget = makeCombatant('boolean-only-poison-cleanse-target', 'ally', {
    className: 'Paladin', poisoned: true
  });
  delete booleanOnlyCleanseTarget.poisonTurns;
  const booleanCleanse = api.effects.applyBlessedRecoveryCleanseOutcome(
    poisonCleanseOwner, booleanOnlyCleanseTarget, 'Poison'
  );
  assert.deepEqual(booleanCleanse.removed, { turns: null, durationKnown: false });
  assert.deepEqual(booleanCleanse.stateAfter, {
    poisoned: false, poisonTurns: null, durationKnown: false
  });
  assert.equal(booleanOnlyCleanseTarget.poisoned, false);
  assert.equal(Object.hasOwn(booleanOnlyCleanseTarget, 'poisonTurns'), false);

  const inactiveBooleanPoison = makeCombatant('inactive-boolean-poison', 'ally', {
    className: 'Paladin', poisoned: false
  });
  assert.throws(
    () => api.effects.applyBlessedRecoveryCleanseOutcome(poisonCleanseOwner, inactiveBooleanPoison, 'Poison'),
    error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATUS_INACTIVE'
  );
  assert.equal(inactiveBooleanPoison.poisoned, false);
  assert.equal(Object.hasOwn(inactiveBooleanPoison, 'poisonTurns'), false);

  const missingPoisonStatus = makeCombatant('missing-poison-status', 'ally', { className: 'Paladin' });
  delete missingPoisonStatus.poisonTurns;
  delete missingPoisonStatus.poisoned;
  assert.throws(
    () => api.effects.applyBlessedRecoveryCleanseOutcome(poisonCleanseOwner, missingPoisonStatus, 'Poison'),
    error => error.code === 'STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID'
  );
  assert.equal(Object.hasOwn(missingPoisonStatus, 'poisonTurns'), false);
  assert.equal(Object.hasOwn(missingPoisonStatus, 'poisoned'), false);

  const malformedPoisonStatus = makeCombatant('malformed-poison-status', 'ally', {
    className: 'Paladin', poisoned: 'true'
  });
  assert.throws(
    () => api.effects.applyBlessedRecoveryCleanseOutcome(poisonCleanseOwner, malformedPoisonStatus, 'Poison'),
    error => error.code === 'STRATEGY_POISON_STATUS_STATE_INVALID'
  );
  assert.equal(malformedPoisonStatus.poisoned, 'true');
  assert.equal(Object.hasOwn(malformedPoisonStatus, 'poisonTurns'), false);

  const conflictingPoisonStatus = makeCombatant('conflicting-poison-status', 'ally', {
    className: 'Paladin', poisoned: false
  });
  conflictingPoisonStatus.poisonTurns = 2;
  assert.throws(
    () => api.effects.applyBlessedRecoveryCleanseOutcome(poisonCleanseOwner, conflictingPoisonStatus, 'Poison'),
    error => error.code === 'STRATEGY_POISON_STATUS_STATE_CONFLICT'
  );
  assert.equal(conflictingPoisonStatus.poisoned, false);
  assert.equal(conflictingPoisonStatus.poisonTurns, 2);

  // Black Sky Volley reads the same compatibility status for its Poison rider.
  const rainOwner = makeCombatant('boolean-only-rain-owner', 'ally', { className: 'Archer' });
  const rainTarget = makeCombatant('boolean-only-rain-target', 'enemy', {
    hp: 1000, maxHP: 1000, className: 'Paladin', poisoned: true
  });
  const rainCast = api.effects.addRain(rainOwner, rainTarget, 100, {
    turns: 1, poisonedMultiplier: 1.5, applyImmediately: true
  });
  assert.equal(rainCast.immediate.input, 150);
  const rainTick = api.effects.tickBlackSkyRainWhenDue(rainOwner, [rainOwner, rainTarget]);
  assert.equal(rainTick[0].input, 150);
  const malformedRainOwner = makeCombatant('malformed-rain-owner', 'ally', { className: 'Archer' });
  const malformedRainTarget = makeCombatant('malformed-rain-target', 'enemy', {
    className: 'Paladin', poisoned: false
  });
  malformedRainTarget.poisonTurns = 1;
  malformedRainOwner.blackSkyRainQueue = [{
    targetId: 'preexisting-rain', damage: 40, turnsRemaining: 1, poisonedMultiplier: 1.5
  }];
  const queuedRainBefore = structuredClone(malformedRainOwner.blackSkyRainQueue);
  assert.throws(
    () => api.effects.addRain(malformedRainOwner, malformedRainTarget, 100),
    error => error.code === 'STRATEGY_POISON_STATUS_STATE_CONFLICT'
  );
  assert.deepEqual(malformedRainOwner.blackSkyRainQueue, queuedRainBefore,
    'invalid target Poison state must reject before mutating the caster rain queue');

  // Blood Frenzy's event-time Poison multiplier uses explicit status
  // without inventing a duration clock for the legacy boolean representation.
  function bloodFrenzyScenario({ poisoned, missingPoison = false, malformed = false,
    conflicting = false, miracleThreadHealCut = 0, seed = 61100 }) {
    const actor = makeCombatant('blood-frenzy-attacker-' + seed, 'enemy', {
      hp: 100000, maxHP: 100000, className: 'Warrior',
      attackCore: 5000, attackEquipment: 500, defenseCore: 0, defenseEquipment: 0,
      critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
      retaliationCritMultiplier: 1, evadeChance: 0
    });
    const recipientOptions = {
      hp: 9000, maxHP: 10000, className: 'Warrior',
      attackCore: 500, attackEquipment: 0, defenseCore: 1000, defenseEquipment: 0,
      critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
      retaliationCritMultiplier: 1, evadeChance: 0, miracleThreadHealCut
    };
    if (poisoned !== undefined) recipientOptions.poisoned = poisoned;
    const recipient = makeCombatant('blood-frenzy-recipient-' + seed, 'ally', recipientOptions);
    if (missingPoison) {
      delete recipient.poisonTurns;
      delete recipient.poisoned;
    }
    if (malformed) recipient.poisoned = 'true';
    if (conflicting) {
      recipient.poisonTurns = 1;
      recipient.poisoned = false;
    }
    const protector = makeCombatant('blood-frenzy-protector-' + seed, 'ally', {
      hp: 100000, maxHP: 100000, className: 'Paladin',
      attackCore: 100, attackEquipment: 0, defenseCore: 100, defenseEquipment: 0,
      critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
      retaliationCritMultiplier: 1, evadeChance: 0
    });
    api.effects.applyAegisProtection(recipient, protector, { sacredOathExtended: false });
    const roster = [actor, recipient, protector];
    const before = structuredClone(roster);
    const action = () => api.engine.resolveAttack({
      attacker: actor,
      defender: recipient,
      skill: { name: 'Slash' },
      rng: new api.triggers.RandomStream(seed),
      eventKey: 'blood-frenzy-poison-status-' + seed,
      combatants: roster,
      riderOutcomes: { bloodFrenzyRetaliation: { rate: 0.25 } }
    });
    return { actor, recipient, protector, roster, before, action };
  }

  for (const [index, poisoned] of [true, false].entries()) {
    const scenario = bloodFrenzyScenario({ poisoned, seed: 61110 + index });
    const result = scenario.action();
    const event = result.riderEvents.find(row => row.effect === 'blood_frenzy_retaliation_heal');
    assert.ok(event, 'Blood Frenzy must emit its resolved retaliation-heal event');
    assert.equal(event.poisonedBeforeExchange, poisoned);
    assert.equal(event.poisonMultiplier, poisoned ? 0.5 : 1);
    assert.equal(event.calculatedHeal, poisoned
      ? Math.round(event.baseHealRoundedBeforePoison * 0.5)
      : event.baseHealRoundedBeforePoison);
    assert.equal(Object.hasOwn(scenario.recipient, 'poisonTurns'), false,
      'boolean-only Blood Frenzy status must not synthesize a duration counter');
    assert.equal(scenario.recipient.poisoned, poisoned);
  }

  for (const [label, options, expectedCode] of [
    ['missing-both', { missingPoison: true, seed: 61120 },
      'STRATEGY_BLOOD_FRENZY_HEAL_MODIFIER_OVERLAP_UNRESOLVED'],
    ['malformed-boolean', { poisoned: false, malformed: true, seed: 61121 },
      'STRATEGY_POISON_STATUS_STATE_INVALID'],
    ['conflicting-dual-state', { poisoned: true, conflicting: true, seed: 61122 },
      'STRATEGY_POISON_STATUS_STATE_CONFLICT'],
    ['miracle-thread-overlap', { poisoned: true, miracleThreadHealCut: 1, seed: 61123 },
      'STRATEGY_BLOOD_FRENZY_HEAL_MODIFIER_OVERLAP_UNRESOLVED']
  ]) {
    const scenario = bloodFrenzyScenario(options);
    assert.throws(scenario.action, error => error.code === expectedCode,
      'Blood Frenzy must fail closed for ' + label);
    assert.deepEqual(scenario.roster, scenario.before,
      'rejected Blood Frenzy preflight must not mutate any participant: ' + label);
  }

  // Missing state-derived multiplier fails closed before the caller's roster
  // is committed; no neutral multiplier is silently substituted.
  const blockedActor = makeCombatant('blocked-heal-actor', 'ally', { className: 'Cleric' });
  const blockedTarget = makeCombatant('blocked-heal-target', 'ally', { hp: 200, className: 'Paladin' });
  const blockedRoster = [blockedActor, blockedTarget];
  const blockedAction = baseAction({
    actorId: blockedActor.id, targetId: blockedTarget.id, name: 'Heal', kind: 'heal', cost: 5
  });
  blockedAction.skill.healRate = 0.05;
  assert.throws(
    () => execute(blockedRoster, blockedAction, 61003),
    error => error.code === 'STRATEGY_HEAL_MULTIPLIER_INCOMPLETE'
  );
  assert.equal(blockedTarget.hp, 200);
  assert.equal(blockedActor.tokens, 100);

  // Generic healing and event-time applied healing are distinct entry points:
  // the former applies current status reductions; the latter takes an explicit
  // already-applied amount and must not multiply it a second time.
  const genericTarget = makeCombatant('generic-heal-target', 'ally', { hp: 200 });
  genericTarget.poisonTurns = 1;
  genericTarget.poisoned = true;
  genericTarget.miracleThreadHealCut = 1;
  const genericHeal = api.effects.applyHeal(genericTarget, 100, { source: 'synthetic-generic-heal' });
  assert.equal(genericHeal.input, 100);
  assert.equal(genericHeal.healed, 25);
  const loggedTarget = makeCombatant('logged-heal-target', 'ally', { hp: 200 });
  loggedTarget.poisonTurns = 1;
  loggedTarget.poisoned = true;
  const loggedHeal = api.effects.applyLoggedHeal(loggedTarget, {
    healed: 40,
    source: 'synthetic-applied-heal'
  });
  assert.equal(loggedHeal.input, 40);
  assert.equal(loggedHeal.healed, 40);
  assert.equal(loggedHeal.observedAppliedAmount, true);

  // The logged adapter has exactly one of two distinct representations:
  // raw input re-applies current status reductions, while healed is already
  // applied and must not be reduced a second time.
  const loggedRawInputTarget = makeCombatant('logged-heal-raw-input', 'ally', { hp: 200 });
  loggedRawInputTarget.poisonTurns = 1;
  loggedRawInputTarget.poisoned = true;
  loggedRawInputTarget.miracleThreadHealCut = 1;
  const loggedRawInput = api.effects.applyLoggedHeal(loggedRawInputTarget, {
    input: 40,
    source: 'synthetic-raw-logged-input'
  });
  assert.equal(loggedRawInput.input, 40);
  assert.equal(loggedRawInput.healed, 10,
    'raw input applies both current Poison and Miracle Thread reductions');
  assert.equal(loggedRawInputTarget.hp, 210);

  // With little remaining HP, the same raw-input reductions occur once before
  // the HP cap; the result reports only the amount actually applied.
  const cappedLoggedRawInputTarget = makeCombatant('logged-heal-raw-input-capped', 'ally', {
    hp: 995,
    maxHP: 1000
  });
  cappedLoggedRawInputTarget.poisonTurns = 1;
  cappedLoggedRawInputTarget.poisoned = true;
  cappedLoggedRawInputTarget.miracleThreadHealCut = 1;
  const cappedLoggedRawInput = api.effects.applyLoggedHeal(cappedLoggedRawInputTarget, {
    input: 40,
    source: 'synthetic-raw-logged-input-capped'
  });
  assert.equal(cappedLoggedRawInput.input, 40);
  assert.equal(cappedLoggedRawInput.healed, 5,
    'Poison and Miracle Thread reductions run once before the remaining HP cap');
  assert.equal(cappedLoggedRawInput.hpBefore, 995);
  assert.equal(cappedLoggedRawInput.hpAfter, 1000);
  assert.equal(cappedLoggedRawInputTarget.hp, 1000);

  const explicitZeroInputTarget = makeCombatant('logged-heal-zero-input', 'ally', { hp: 200 });
  const explicitZeroInput = api.effects.applyLoggedHeal(explicitZeroInputTarget, { input: 0 });
  assert.equal(explicitZeroInput.input, 0);
  assert.equal(explicitZeroInput.healed, 0);
  assert.equal(explicitZeroInputTarget.hp, 200);

  const explicitZeroAppliedTarget = makeCombatant('logged-heal-zero-applied', 'ally', { hp: 200 });
  const explicitZeroApplied = api.effects.applyLoggedHeal(explicitZeroAppliedTarget, { healed: 0 });
  assert.equal(explicitZeroApplied.input, 0);
  assert.equal(explicitZeroApplied.healed, 0);
  assert.equal(explicitZeroApplied.observedAppliedAmount, true);
  assert.equal(explicitZeroAppliedTarget.hp, 200);

  const invalidLoggedHealInputs = [
    [{}, 'STRATEGY_LOGGED_HEAL_INPUT_INCOMPLETE'],
    [{ source: 'no-representation' }, 'STRATEGY_LOGGED_HEAL_INPUT_INCOMPLETE'],
    [{ input: null }, 'STRATEGY_LOGGED_HEAL_INPUT_INVALID'],
    [{ input: undefined }, 'STRATEGY_LOGGED_HEAL_INPUT_INVALID'],
    [{ healed: null }, 'STRATEGY_LOGGED_HEAL_INPUT_INVALID'],
    [{ healed: undefined }, 'STRATEGY_LOGGED_HEAL_INPUT_INVALID'],
    [{ input: 20, healed: 10 }, 'STRATEGY_LOGGED_HEAL_INPUT_AMBIGUOUS'],
    [{ input: 0, healed: 10 }, 'STRATEGY_LOGGED_HEAL_INPUT_AMBIGUOUS'],
    [{ input: null, healed: 10 }, 'STRATEGY_LOGGED_HEAL_INPUT_AMBIGUOUS'],
    [{ input: undefined, healed: 10 }, 'STRATEGY_LOGGED_HEAL_INPUT_AMBIGUOUS'],
    [{ input: 20, healed: null }, 'STRATEGY_LOGGED_HEAL_INPUT_AMBIGUOUS'],
    [{ input: 20, healed: undefined }, 'STRATEGY_LOGGED_HEAL_INPUT_AMBIGUOUS']
  ];
  for (const field of ['input', 'healed']) {
    for (const value of [true, false, '20', -1, NaN, Infinity, -Infinity]) {
      invalidLoggedHealInputs.push([{ [field]: value }, 'STRATEGY_LOGGED_HEAL_INPUT_INVALID']);
    }
  }
  for (const invalidOptions of [null, [], 'not-an-options-object', 7]) {
    const target = makeCombatant('invalid-logged-heal-options-' + String(invalidOptions), 'ally', { hp: 200 });
    const before = structuredClone(target);
    assert.throws(
      () => api.effects.applyLoggedHeal(target, invalidOptions),
      error => error.code === 'STRATEGY_LOGGED_HEAL_INPUT_INCOMPLETE'
    );
    assert.deepEqual(target, before, 'malformed option containers must fail before target mutation');
  }
  const inheritedOnlyTarget = makeCombatant('logged-heal-inherited-only', 'ally', { hp: 200 });
  const inheritedOnlyBefore = structuredClone(inheritedOnlyTarget);
  const inheritedOnlyOptions = Object.create({ input: 20 });
  assert.throws(
    () => api.effects.applyLoggedHeal(inheritedOnlyTarget, inheritedOnlyOptions),
    error => error.code === 'STRATEGY_LOGGED_HEAL_INPUT_INCOMPLETE'
  );
  assert.deepEqual(inheritedOnlyTarget, inheritedOnlyBefore,
    'inherited fields do not satisfy the own-input contract');

  // Own amount/source accessors and inherited values must not execute during
  // the already-applied/raw logged-heal boundary.
  for (const field of ['input', 'source']) {
    const target = makeCombatant('logged-heal-option-accessor-' + field, 'ally', { hp: 200 });
    let getterCalls = 0;
    const options = { input: 20 };
    Object.defineProperty(options, field, {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return field === 'input' ? 20 : 'synthetic'; }
    });
    const before = structuredClone(target);
    assert.throws(() => api.effects.applyLoggedHeal(target, options),
      error => error.code === 'STRATEGY_LOGGED_HEAL_INPUT_INVALID' && error.field === field);
    assert.equal(getterCalls, 0, field + ' getter is never invoked');
    assert.deepEqual(target, before, field + ' accessor rejects before target mutation');
  }

  {
    const target = makeCombatant('logged-heal-applied-accessor', 'ally', { hp: 200 });
    let getterCalls = 0;
    const options = {};
    Object.defineProperty(options, 'healed', {
      configurable: true, enumerable: true,
      get() { getterCalls += 1; return 20; }
    });
    assert.throws(() => api.effects.applyLoggedHeal(target, options),
      error => error.code === 'STRATEGY_LOGGED_HEAL_INPUT_INVALID' && error.field === 'healed');
    assert.equal(getterCalls, 0, 'already-applied healed getter is never invoked');
    assert.equal(target.hp, 200);
  }

  {
    const target = makeCombatant('logged-heal-inherited-unused', 'ally', { hp: 200 });
    let getterCalls = 0;
    const prototype = Object.create(Object.prototype);
    Object.defineProperty(prototype, 'input', {
      get() { getterCalls += 1; return 20; }
    });
    const options = Object.assign(Object.create(prototype), { healed: 20 });
    const before = structuredClone(target);
    assert.throws(() => api.effects.applyLoggedHeal(target, options),
      error => error.code === 'STRATEGY_LOGGED_HEAL_INPUT_INVALID' && error.field === 'input');
    assert.equal(getterCalls, 0, 'inherited unused input getter is never invoked');
    assert.deepEqual(target, before, 'inherited unused input rejects before target mutation');
  }

  {
    const target = makeCombatant('logged-heal-proxy-options', 'ally', { hp: 200 });
    let trapCalls = 0;
    const options = new Proxy({ input: 20 }, {
      getOwnPropertyDescriptor(object, key) {
        if (key === 'input') {
          trapCalls += 1;
          throw new Error('private logged Heal reflection trap');
        }
        return Reflect.getOwnPropertyDescriptor(object, key);
      }
    });
    const before = structuredClone(target);
    assert.throws(() => api.effects.applyLoggedHeal(target, options),
      error => error.code === 'STRATEGY_LOGGED_HEAL_INPUT_INVALID' && error.field === 'input|healed');
    assert.equal(trapCalls, 1, 'logged Heal Proxy descriptor exception is normalized');
    assert.deepEqual(target, before, 'Proxy reflection failure rejects before target mutation');
  }

  for (const [input, code] of invalidLoggedHealInputs) {
    const target = makeCombatant('invalid-logged-heal-' + code + '-' + Object.keys(input).join('-'), 'ally', {
      hp: 200
    });
    target.poisonTurns = 1;
    target.poisoned = true;
    target.miracleThreadHealCut = 1;
    const before = structuredClone(target);
    assert.throws(
      () => api.effects.applyLoggedHeal(target, input),
      error => error.code === code
    );
    assert.deepEqual(target, before,
      'incomplete/ambiguous/invalid logged heal representations must fail before target mutation');
  }

  // The native Revive resolver uses a fixed 10% max-HP restoration and 10%
  // shield, with one recipient-owner-turn shield clock. Historical field names
  // remain candidates, not proven aliases to these outputs.
  const reviveActor = makeCombatant('revive-actor', 'ally', { className: 'Cleric' });
  const reviveTarget = makeCombatant('revive-target', 'ally', { hp: 0, className: 'Paladin' });
  const reviveAction = baseAction({
    actorId: reviveActor.id, targetId: reviveTarget.id, name: 'Revive', kind: 'revive', cost: 10
  });
  Object.assign(reviveAction, {
    expiryClock: 'recipient_owner_turn',
    hpRate: 0.10,
    shieldRate: 0.10,
    durationFullTurns: 1
  });
  const revived = execute([reviveActor, reviveTarget], reviveAction, 61004);
  const revivedTarget = revived.afterState.find(unit => unit.id === reviveTarget.id);
  assert.equal(revivedTarget.hp, 100);
  assert.equal(revivedTarget.shield, 100);
  assert.equal(revivedTarget.alive, true);
  assert.equal(revivedTarget.reviveShieldTurns, 1);
  assert.equal(revived.uncertainty.length, 0);

  // Exercise the captured one-full-recipient-owner-turn Revive shield clock
  // through the maintained native turn preparation/finalization lifecycle.
  // Partial absorption must preserve the remaining Revive layer throughout
  // the owner's turn and expire only that exact residual at owner-turn end.
  const reviveClockLifecycle = NativeTurnPreparation.createNativeTurnLifecycle();
  const reviveClockTarget = makeCombatant('revive-clock-owner', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  const reviveClockApplied = api.effects.reviveUnit(reviveClockTarget);
  assert.equal(reviveClockApplied.shieldAdded, 100);
  assert.equal(reviveClockTarget.reviveShieldTurns, 1);
  const reviveClockRoster = [reviveClockTarget];
  const reviveClockPreparation = reviveClockLifecycle.prepareActorTurn(
    reviveClockRoster, reviveClockTarget.id
  );
  assert.equal(reviveClockPreparation.skip, false);
  assert.equal(reviveClockTarget.dotOwnerStartTicksApplied, true);
  const reviveClockAbsorption = api.effects.applyDamage(
    reviveClockTarget, 25, { source: 'revive-clock-test', tag: 'incoming_damage' }
  );
  assert.equal(reviveClockAbsorption.blocked, 25);
  assert.equal(reviveClockTarget.shield, 75);
  assert.equal(reviveClockTarget.reviveShieldAmount, 75);
  assert.equal(reviveClockTarget.reviveShieldTurns, 1,
    'partial shield absorption does not consume the recipient owner-turn clock early');
  const reviveClockFinalized = reviveClockLifecycle.finalizeActorTurn(
    reviveClockRoster, reviveClockTarget.id
  );
  assert.equal(reviveClockFinalized.finalized, true);
  assert.equal(reviveClockFinalized.ownerTurnEnd.reviveShieldExpired, 75,
    'the remaining Revive shield expires only after the recipient completes the full owner turn');
  assert.equal(reviveClockTarget.shield, 0);
  assert.equal(reviveClockTarget.reviveShieldAmount, 0);
  assert.equal(reviveClockTarget.reviveShieldTurns, 0);

  // Revive is cast during the Cleric's turn, but its one-full-turn shield
  // belongs to the recipient. Ending the caster's turn must not consume the
  // recipient's duration; only the recipient's own completed turn may expire it.
  const casterTurnLifecycle = NativeTurnPreparation.createNativeTurnLifecycle();
  const reviveCaster = makeCombatant('revive-clock-caster', 'ally', {
    hp: 1000, maxHP: 1000, className: 'Cleric'
  });
  const castRecipient = makeCombatant('revive-clock-cast-recipient', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  const castRoster = [reviveCaster, castRecipient];
  const casterPreparation = casterTurnLifecycle.prepareActorTurn(castRoster, reviveCaster.id);
  assert.equal(casterPreparation.skip, false);
  const castResult = api.effects.reviveUnit(castRecipient);
  assert.equal(castResult.revived, true);
  assert.equal(castRecipient.reviveShieldTurns, 1);
  const casterFinalized = casterTurnLifecycle.finalizeActorTurn(castRoster, reviveCaster.id);
  assert.equal(casterFinalized.finalized, true);
  assert.equal(casterFinalized.ownerTurnEnd.reviveShieldExpired, 0);
  assert.equal(castRecipient.shield, 100,
    'ending the Revive caster turn must not expire the recipient-owned shield');
  assert.equal(castRecipient.reviveShieldAmount, 100);
  assert.equal(castRecipient.reviveShieldTurns, 1);
  assert.equal(castRecipient.dotOwnerStartTicksApplied, false,
    'the recipient owner-turn clock has not started merely because the caster ended a turn');

  const recipientPreparation = casterTurnLifecycle.prepareActorTurn(castRoster, castRecipient.id);
  assert.equal(recipientPreparation.skip, false);
  assert.equal(castRecipient.dotOwnerStartTicksApplied, true);
  const recipientAbsorption = api.effects.applyDamage(
    castRecipient, 25, { source: 'revive-clock-test', tag: 'incoming_damage' }
  );
  assert.equal(recipientAbsorption.blocked, 25);
  assert.equal(castRecipient.shield, 75);
  assert.equal(castRecipient.reviveShieldAmount, 75);
  assert.equal(castRecipient.reviveShieldTurns, 1);
  const recipientFinalized = casterTurnLifecycle.finalizeActorTurn(castRoster, castRecipient.id);
  assert.equal(recipientFinalized.ownerTurnEnd.reviveShieldExpired, 75);
  assert.equal(castRecipient.shield, 0);
  assert.equal(castRecipient.reviveShieldAmount, 0);
  assert.equal(castRecipient.reviveShieldTurns, 0);

  // A fully depleted Revive shield still owns its duration clock. A later
  // independent shield can be granted after depletion; when the recipient
  // finishes the turn, Revive expiry must remove zero and preserve that grant.
  const depletedReviveTarget = makeCombatant('depleted-revive-clock-owner', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  api.effects.reviveUnit(depletedReviveTarget);
  const depletedReviveRoster = [depletedReviveTarget];
  const depletedPreparation = reviveClockLifecycle.prepareActorTurn(
    depletedReviveRoster, depletedReviveTarget.id
  );
  assert.equal(depletedPreparation.skip, false);
  const depletedReviveDamage = api.effects.applyDamage(
    depletedReviveTarget, 100, { source: 'revive-clock-test', tag: 'incoming_damage' }
  );
  assert.equal(depletedReviveDamage.blocked, 100);
  assert.equal(depletedReviveTarget.shield, 0);
  assert.equal(depletedReviveTarget.reviveShieldAmount, 0);
  assert.equal(depletedReviveTarget.reviveShieldTurns, 1);
  api.effects.addShield(depletedReviveTarget, 25, { source: 'independent_post_depletion_grant' });
  assert.equal(depletedReviveTarget.shield, 25);
  const depletedFinalized = reviveClockLifecycle.finalizeActorTurn(
    depletedReviveRoster, depletedReviveTarget.id
  );
  assert.equal(depletedFinalized.ownerTurnEnd.reviveShieldExpired, 0);
  assert.equal(depletedReviveTarget.reviveShieldTurns, 0);
  assert.equal(depletedReviveTarget.reviveShieldAmount, 0);
  assert.equal(depletedReviveTarget.shield, 25,
    'Revive clock expiry never removes a later independent generic shield');

  // A positive Revive residual plus an unclassified aggregate shield cannot
  // be allocated safely at expiry. The finalizer must reject before mutating
  // either the shield balance or any owner-turn duration field.
  const overlappingReviveTarget = makeCombatant('overlapping-revive-clock-owner', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  api.effects.reviveUnit(overlappingReviveTarget);
  const overlappingReviveRoster = [overlappingReviveTarget];
  reviveClockLifecycle.prepareActorTurn(overlappingReviveRoster, overlappingReviveTarget.id);
  overlappingReviveTarget.shield += 25;
  const overlappingReviveBefore = structuredClone(overlappingReviveTarget);
  assert.throws(
    () => reviveClockLifecycle.finalizeActorTurn(overlappingReviveRoster, overlappingReviveTarget.id),
    error => error.code === 'STRATEGY_REVIVE_SHIELD_LAYER_OVERLAP_UNRESOLVED'
  );
  assert.deepEqual(overlappingReviveTarget, overlappingReviveBefore,
    'ambiguous overlapping Revive expiry must fail before target or clock mutation');


  // R400 death cleanup: a shield-bypassing lethal hit retires a positive
  // Revive residual only when the shield ledger proves that Revive is the
  // isolated source. The dead recipient can then be revived again before
  // taking another owner turn.
  const isolatedReviveDeathTarget = makeCombatant('isolated-revive-death-cleanup', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  const isolatedReviveGrant = api.effects.reviveUnit(isolatedReviveDeathTarget);
  assert.equal(isolatedReviveGrant.revived, true);
  assert.equal(isolatedReviveDeathTarget.hp, 100);
  assert.equal(isolatedReviveDeathTarget.shield, 100);
  assert.equal(isolatedReviveDeathTarget.reviveShieldAmount, 100);
  assert.equal(isolatedReviveDeathTarget.reviveShieldTurns, 1);
  const isolatedReviveLethal = api.effects.applyDamage(isolatedReviveDeathTarget, 100, {
    ignoreShield: true,
    source: 'r400-isolated-revive-shield-piercing-lethal',
    tag: 'death_test'
  });
  assert.equal(isolatedReviveLethal.killed, true);
  assert.equal(isolatedReviveDeathTarget.alive, false);
  assert.equal(isolatedReviveLethal.reviveShieldClockClearedOnDeath, true);
  assert.equal(isolatedReviveLethal.reviveShieldLayerClearedOnDeath, true);
  assert.equal(isolatedReviveLethal.reviveShieldAmountClearedOnDeath, 100);
  assert.equal(isolatedReviveLethal.reviveShieldDeathCleanupUnresolved, false);
  assert.equal(isolatedReviveDeathTarget.shield, 0);
  assert.equal(isolatedReviveDeathTarget.reviveShieldAmount, 0);
  assert.equal(isolatedReviveDeathTarget.reviveShieldTurns, 0);
  const isolatedFreshRevive = api.effects.reviveUnit(isolatedReviveDeathTarget);
  assert.equal(isolatedFreshRevive.revived, true,
    'an isolated positive residual is cleared on death, permitting a fresh Revive before another owner turn');
  assert.equal(isolatedReviveDeathTarget.hp, 100);
  assert.equal(isolatedReviveDeathTarget.shield, 100);
  assert.equal(isolatedReviveDeathTarget.reviveShieldTurns, 1);

  // A shield-bypassing lethal hit cannot assign an extra generic residual to
  // the Revive layer. Preserve the mixed aggregate and refuse owner-turn
  // expiry before changing any target or clock field.
  const overlappingReviveDeathTarget = makeCombatant('overlapping-revive-death-cleanup', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  assert.equal(api.effects.reviveUnit(overlappingReviveDeathTarget).revived, true);
  overlappingReviveDeathTarget.shield += 25;
  const overlappingReviveLethal = api.effects.applyDamage(overlappingReviveDeathTarget, 100, {
    ignoreShield: true,
    source: 'r400-overlapping-revive-shield-piercing-lethal',
    tag: 'death_test'
  });
  assert.equal(overlappingReviveLethal.killed, true);
  assert.equal(overlappingReviveDeathTarget.alive, false);
  assert.equal(overlappingReviveLethal.reviveShieldClockClearedOnDeath, false);
  assert.equal(overlappingReviveLethal.reviveShieldLayerClearedOnDeath, false);
  assert.equal(overlappingReviveLethal.reviveShieldDeathCleanupUnresolved, true);
  assert.equal(overlappingReviveDeathTarget.shield, 125);
  assert.equal(overlappingReviveDeathTarget.reviveShieldAmount, 100);
  assert.equal(overlappingReviveDeathTarget.reviveShieldTurns, 1);
  const overlappingReviveDeathBeforeOwnerEnd = structuredClone(overlappingReviveDeathTarget);
  assert.throws(
    () => api.effects.advanceOwnerTurn(overlappingReviveDeathTarget),
    error => error.code === 'STRATEGY_REVIVE_SHIELD_LAYER_OVERLAP_UNRESOLVED'
  );
  assert.deepEqual(overlappingReviveDeathTarget, overlappingReviveDeathBeforeOwnerEnd,
    'unclassified aggregate residual must survive the lethal path and fail expiry atomically');

  // R401: death cleanup must not discover an accessor-backed Revive clock
  // after the lethal HP/alive writes. Descriptor-only preflight rejects the
  // malformed clock without invoking its getter or changing any combat state.
  const accessorReviveDeathTarget = makeCombatant('accessor-revive-death-cleanup', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  assert.equal(api.effects.reviveUnit(accessorReviveDeathTarget).revived, true);
  const r401AccessorReviveBefore = {
    hp: accessorReviveDeathTarget.hp,
    alive: accessorReviveDeathTarget.alive,
    shield: accessorReviveDeathTarget.shield,
    reviveShieldAmount: accessorReviveDeathTarget.reviveShieldAmount
  };
  let reviveClockGetterCalls = 0;
  Object.defineProperty(accessorReviveDeathTarget, 'reviveShieldTurns', {
    enumerable: true,
    configurable: true,
    get() {
      reviveClockGetterCalls += 1;
      throw new Error('Revive clock getter must not run during damage preflight');
    }
  });
  const accessorClockDescriptor = Object.getOwnPropertyDescriptor(
    accessorReviveDeathTarget, 'reviveShieldTurns'
  );
  assert.throws(
    () => api.effects.applyDamage(accessorReviveDeathTarget, 100, {
      ignoreShield: true,
      source: 'r401-accessor-revive-clock-preflight',
      tag: 'death_test'
    }),
    error => error.code === 'STRATEGY_REVIVE_SHIELD_DAMAGE_STATE_INVALID'
      && error.field === 'reviveShieldTurns'
      && error.reason === 'accessor_or_non_enumerable'
  );
  assert.deepEqual({
    hp: accessorReviveDeathTarget.hp,
    alive: accessorReviveDeathTarget.alive,
    shield: accessorReviveDeathTarget.shield,
    reviveShieldAmount: accessorReviveDeathTarget.reviveShieldAmount
  }, r401AccessorReviveBefore,
  'malformed Revive clock must reject before HP, alive, or shield mutation');
  assert.equal(Object.getOwnPropertyDescriptor(
    accessorReviveDeathTarget, 'reviveShieldTurns'
  ).get, accessorClockDescriptor.get);
  assert.equal(reviveClockGetterCalls, 0,
    'descriptor preflight must never invoke an imported Revive clock accessor');

  // HP/alive are part of the same incoming-damage transaction as shield
  // absorption. Reject non-writable destinations before either the generic
  // shield aggregate or the active Revive layer can be consumed.
  for (const field of ['hp', 'alive']) {
    const target = makeCombatant('r402-damage-destination-' + field, 'ally', {
      hp: 0, maxHP: 1000, className: 'Paladin'
    });
    assert.equal(api.effects.reviveUnit(target).revived, true);
    assert.equal(target.hp, 100);
    assert.equal(target.shield, 100);
    assert.equal(target.reviveShieldAmount, 100);
    assert.equal(target.reviveShieldTurns, 1);

    const original = Object.getOwnPropertyDescriptor(target, field);
    Object.defineProperty(target, field, { ...original, writable: false });
    const descriptorsBefore = Object.getOwnPropertyDescriptors(target);
    const stateBefore = {
      hp: target.hp, alive: target.alive, shield: target.shield,
      reviveShieldAmount: target.reviveShieldAmount,
      reviveShieldTurns: target.reviveShieldTurns
    };
    assert.throws(
      () => api.effects.applyDamage(target, 125, {
        source: 'r402-damage-destination-preflight',
        tag: 'death_test'
      }),
      error => error.code === 'STRATEGY_DAMAGE_COMMIT_STATE_INVALID'
        && error.field === field && error.reason === 'not_writable',
      field + ' must be rejected before partial shield/HP damage'
    );
    assert.deepEqual(Object.getOwnPropertyDescriptors(target), descriptorsBefore,
      field + ' destination rejection must preserve the complete own descriptor graph');
    assert.deepEqual({
      hp: target.hp, alive: target.alive, shield: target.shield,
      reviveShieldAmount: target.reviveShieldAmount,
      reviveShieldTurns: target.reviveShieldTurns
    }, stateBefore,
    field + ' destination rejection must preserve HP, alive, aggregate shield and Revive ledger');
  }

  // Descriptor-preflight also rejects a target HP accessor before its
  // callback can mutate a separately preflighted caller transaction (for
  // example, Black Sky Rain's caster queue) after the damage has committed.
  {
    const target = makeCombatant('r402-damage-hp-accessor', 'ally', {
      hp: 0, maxHP: 1000, className: 'Paladin'
    });
    assert.equal(api.effects.reviveUnit(target).revived, true);
    const beforeDescriptors = Object.getOwnPropertyDescriptors(target);
    const beforeState = {
      alive: target.alive,
      shield: target.shield,
      reviveShieldAmount: target.reviveShieldAmount,
      reviveShieldTurns: target.reviveShieldTurns
    };
    let hpGetterCalls = 0;
    Object.defineProperty(target, 'hp', {
      enumerable: true,
      configurable: true,
      get() {
        hpGetterCalls += 1;
        return 100;
      }
    });
    const accessorDescriptors = Object.getOwnPropertyDescriptors(target);
    assert.throws(
      () => api.effects.applyDamage(target, 125, {
        source: 'r402-damage-hp-accessor-preflight',
        tag: 'death_test'
      }),
      error => error.code === 'STRATEGY_DAMAGE_COMMIT_STATE_INVALID'
        && error.field === 'hp' && error.reason === 'accessor',
      'HP accessors must reject before shield absorption or caller-owned callbacks'
    );
    assert.equal(hpGetterCalls, 0,
      'damage preflight must never invoke a target HP getter');
    assert.deepEqual(Object.getOwnPropertyDescriptors(target), accessorDescriptors,
      'rejected HP accessor must preserve the complete own descriptor graph');
    assert.deepEqual({
      alive: target.alive,
      shield: target.shield,
      reviveShieldAmount: target.reviveShieldAmount,
      reviveShieldTurns: target.reviveShieldTurns
    }, beforeState,
    'HP accessor rejection must preserve alive, shield and Revive ledger state');
    assert.equal(beforeDescriptors.hp.value, 100,
      'the fixture starts with a plain data HP value before installing its accessor');
  }

  // Every destination in the lethal Saint/Miracle Thread reset set must be
  // writable own-data state before HP changes. ignoreShield deliberately
  // bypasses the ordinary shield-ledger preflight, so the Miracle branch must
  // validate its whole independent write set itself.
  for (const field of [
    'shield', 'reviveShieldAmount', 'reviveShieldTurns',
    'oathShieldLayer', 'manaShieldLayer', 'manaShieldTurns', 'divineBarrierLayer',
    'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
    'radiantGuardShieldLayer', 'sacredOathShieldLayer',
    'radiantGuardSacredOathBundle', 'miracleThreadHealCut'
  ]) {
    const target = makeCombatant('r403-miracle-destination-' + field, 'ally', {
      hp: 100, maxHP: 1000, className: 'Saint'
    });
    const original = Object.getOwnPropertyDescriptor(target, field);
    assert.ok(original, 'the Engine factory must provide the Miracle reset field: ' + field);
    Object.defineProperty(target, field, { ...original, writable: false });
    const descriptorsBefore = Object.getOwnPropertyDescriptors(target);
    const stateBefore = {
      hp: target.hp, alive: target.alive, miracleThreadUsed: target.miracleThreadUsed,
      shield: target.shield, reviveShieldAmount: target.reviveShieldAmount,
      reviveShieldTurns: target.reviveShieldTurns,
      manaShieldLayer: target.manaShieldLayer
    };
    assert.throws(
      () => api.effects.applyDamage(target, 200, {
        ignoreShield: true,
        source: 'r403-miracle-reset-destination-preflight',
        tag: 'death_test'
      }),
      error => error.code === 'STRATEGY_DAMAGE_COMMIT_STATE_INVALID'
        && error.field === field && error.reason === 'not_writable',
      field + ' must reject before a shield-ignored lethal Saint hit can partially commit'
    );
    assert.deepEqual(Object.getOwnPropertyDescriptors(target), descriptorsBefore,
      field + ' preflight must preserve the entire own-data descriptor graph');
    assert.deepEqual({
      hp: target.hp, alive: target.alive, miracleThreadUsed: target.miracleThreadUsed,
      shield: target.shield, reviveShieldAmount: target.reviveShieldAmount,
      reviveShieldTurns: target.reviveShieldTurns,
      manaShieldLayer: target.manaShieldLayer
    }, stateBefore,
    field + ' preflight must preserve HP/alive, Miracle state and all shield ledgers');
  }

  // An active Revive tuple on a Proxy wrapper is not Engine-owned identity.
  // Reject it before any property get trap can run or damage can be applied.
  const proxiedReviveDeathTarget = makeCombatant('proxied-revive-death-cleanup', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  assert.equal(api.effects.reviveUnit(proxiedReviveDeathTarget).revived, true);
  const proxiedReviveBefore = {
    hp: proxiedReviveDeathTarget.hp,
    alive: proxiedReviveDeathTarget.alive,
    shield: proxiedReviveDeathTarget.shield,
    reviveShieldAmount: proxiedReviveDeathTarget.reviveShieldAmount,
    reviveShieldTurns: proxiedReviveDeathTarget.reviveShieldTurns
  };
  let proxiedReviveGetterCalls = 0;
  const proxiedReviveTarget = new Proxy(proxiedReviveDeathTarget, {
    get(target, key, receiver) {
      if (key === 'reviveShieldAmount' || key === 'reviveShieldTurns') {
        proxiedReviveGetterCalls += 1;
        throw new Error('Revive clock Proxy get trap must not run');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  assert.throws(
    () => api.effects.applyDamage(proxiedReviveTarget, 100, {
      ignoreShield: true,
      source: 'r401-proxy-revive-clock-preflight',
      tag: 'death_test'
    }),
    error => error.code === 'STRATEGY_REVIVE_SHIELD_DAMAGE_STATE_INVALID'
      && error.reason === 'active_state_untrusted'
  );
  assert.deepEqual({
    hp: proxiedReviveDeathTarget.hp,
    alive: proxiedReviveDeathTarget.alive,
    shield: proxiedReviveDeathTarget.shield,
    reviveShieldAmount: proxiedReviveDeathTarget.reviveShieldAmount,
    reviveShieldTurns: proxiedReviveDeathTarget.reviveShieldTurns
  }, proxiedReviveBefore,
  'an untrusted active Revive tuple must reject without target mutation');
  assert.equal(proxiedReviveGetterCalls, 0,
    'active Revive proxy rejection must be identity-only and trap-free');

  // Miracle Thread is a lethal-after-shield rule. The raw input may
  // reach current HP while shield absorption leaves a positive HP residual;
  // descriptor capture must not invoke or require Miracle Thread fields then.
  const shieldedSaintWithAccessor = makeCombatant('r401-nonlethal-shielded-saint', 'ally', {
    hp: 100, maxHP: 1000, shield: 50, className: 'Saint'
  });
  let nonlethalMiracleGetterCalls = 0;
  Object.defineProperty(shieldedSaintWithAccessor, 'miracleThreadUsed', {
    enumerable: true,
    configurable: true,
    get() {
      nonlethalMiracleGetterCalls += 1;
      throw new Error('nonlethal shielded Saint must not read Miracle Thread');
    }
  });
  const shieldedSaintDamage = api.effects.applyDamage(shieldedSaintWithAccessor, 100, {
    source: 'r401-nonlethal-shielded-saint',
    tag: 'incoming_damage'
  });
  assert.equal(shieldedSaintDamage.blocked, 50);
  assert.equal(shieldedSaintDamage.dealt, 50);
  assert.equal(shieldedSaintWithAccessor.hp, 50);
  assert.equal(shieldedSaintWithAccessor.shield, 0);
  assert.equal(nonlethalMiracleGetterCalls, 0,
    'a post-shield nonlethal Saint hit must not invoke Miracle Thread accessors');

  // When the post-shield result is lethal, the same accessor is rejected
  // before shield/HP mutation by the descriptor-only preflight.
  const lethalShieldedSaintWithAccessor = makeCombatant('r401-lethal-shielded-saint', 'ally', {
    hp: 100, maxHP: 1000, shield: 25, className: 'Saint'
  });
  let lethalMiracleGetterCalls = 0;
  Object.defineProperty(lethalShieldedSaintWithAccessor, 'miracleThreadUsed', {
    enumerable: true,
    configurable: true,
    get() {
      lethalMiracleGetterCalls += 1;
      throw new Error('lethal Saint Miracle Thread getter must not run');
    }
  });
  assert.throws(
    () => api.effects.applyDamage(lethalShieldedSaintWithAccessor, 150, {
      source: 'r401-lethal-shielded-saint',
      tag: 'incoming_damage'
    }),
    error => error.code === 'STRATEGY_MIRACLE_THREAD_DAMAGE_STATE_INVALID'
      && error.field === 'miracleThreadUsed'
      && error.reason === 'accessor'
  );
  assert.equal(lethalShieldedSaintWithAccessor.hp, 100);
  assert.equal(lethalShieldedSaintWithAccessor.shield, 25,
    'lethal Miracle Thread preflight must precede shield commit');
  assert.equal(lethalMiracleGetterCalls, 0,
    'lethal Saint preflight rejects by descriptor without invoking Miracle Thread getters');

  // An imported dead state with a depleted-but-active Revive clock cannot be
  // treated as a fresh grant: regrant would silently reset an unresolved
  // recipient-owner-turn duration.
  const depletedPriorReviveClockTarget = makeCombatant('depleted-prior-revive-clock', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin',
    reviveShieldAmount: 0, reviveShieldTurns: 1
  });
  const depletedPriorReviveClockBefore = structuredClone(depletedPriorReviveClockTarget);
  assert.throws(
    () => api.effects.reviveUnit(depletedPriorReviveClockTarget),
    error => error.code === 'STRATEGY_REVIVE_REGRANT_UNRESOLVED'
  );
  assert.deepEqual(depletedPriorReviveClockTarget, depletedPriorReviveClockBefore,
    'a depleted active Revive clock must reject regrant without mutation');


  // Direct public-helper rate contract: the 10% defaults apply only when
  // properties are absent. Own finite numeric rates are accepted, while
  // booleans, coercible strings, null/undefined, range errors and inherited
  // or accessor options fail before any HP/shield/revive-clock mutation.
  const directDefaultReviveTarget = makeCombatant('direct-default-revive-target', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  const directDefaultRevive = api.effects.reviveUnit(directDefaultReviveTarget);
  assert.equal(directDefaultRevive.revived, true);
  assert.equal(directDefaultRevive.hpRate, 0.10);
  assert.equal(directDefaultRevive.shieldRate, 0.10);
  assert.equal(directDefaultReviveTarget.hp, 100);
  assert.equal(directDefaultReviveTarget.shield, 100);
  assert.equal(directDefaultReviveTarget.reviveShieldTurns, 1);

  const directCustomReviveTarget = makeCombatant('direct-custom-revive-target', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  const directCustomRevive = api.effects.reviveUnit(directCustomReviveTarget, {
    hpRate: 0.25, shieldRate: 0.20
  });
  assert.equal(directCustomRevive.revived, true);
  assert.equal(directCustomReviveTarget.hp, 250);
  assert.equal(directCustomReviveTarget.shield, 200);

  const directZeroShieldReviveTarget = makeCombatant('direct-zero-shield-revive-target', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  const directZeroShieldRevive = api.effects.reviveUnit(directZeroShieldReviveTarget, {
    hpRate: 0.10, shieldRate: 0
  });
  assert.equal(directZeroShieldRevive.revived, true);
  assert.equal(directZeroShieldReviveTarget.hp, 100);
  assert.equal(directZeroShieldReviveTarget.shield, 0);
  assert.equal(directZeroShieldReviveTarget.reviveShieldAmount, 0);
  assert.equal(directZeroShieldReviveTarget.reviveShieldTurns, 1,
    'explicit zero shield rate remains valid and preserves the established recipient clock');

  const invalidReviveRateValues = [
    true, false, '0.10', '0', null, undefined, -1, NaN, Infinity, -Infinity
  ];
  for (const field of ['hpRate', 'shieldRate']) {
    const invalidValues = field === 'hpRate'
      ? [...invalidReviveRateValues, 0, 1.01]
      : [...invalidReviveRateValues, 1.01];
    for (const [index, value] of invalidValues.entries()) {
      const target = makeCombatant('invalid-revive-' + field + '-' + index, 'ally', {
        hp: 0, maxHP: 1000, className: 'Paladin'
      });
      const before = structuredClone(target);
      const result = api.effects.reviveUnit(target, { [field]: value });
      assert.equal(result.revived, false,
        field + ' malformed/range value must not produce a revive');
      assert.equal(result.reason, 'target_not_dead_or_invalid_rates');
      assert.deepEqual(target, before,
        field + ' malformed/range value must leave the complete target unchanged');
    }
  }

  const inheritedReviveTarget = makeCombatant('inherited-revive-rate', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  const inheritedReviveBefore = structuredClone(inheritedReviveTarget);
  const inheritedReviveOptions = Object.create({ hpRate: 0.25 });
  const inheritedRevive = api.effects.reviveUnit(inheritedReviveTarget, inheritedReviveOptions);
  assert.equal(inheritedRevive.revived, false,
    'an inherited-only rate must not override the absent-option default');
  assert.deepEqual(inheritedReviveTarget, inheritedReviveBefore);

  let reviveRateGetterCalls = 0;
  const accessorReviveOptions = {};
  Object.defineProperty(accessorReviveOptions, 'shieldRate', {
    enumerable: true,
    get() {
      reviveRateGetterCalls += 1;
      return 0.20;
    }
  });
  const accessorReviveTarget = makeCombatant('accessor-revive-rate', 'ally', {
    hp: 0, maxHP: 1000, className: 'Paladin'
  });
  const accessorReviveBefore = structuredClone(accessorReviveTarget);
  const accessorRevive = api.effects.reviveUnit(accessorReviveTarget, accessorReviveOptions);
  assert.equal(accessorRevive.revived, false,
    'an accessor rate must not be evaluated or used for a revive');
  assert.equal(reviveRateGetterCalls, 0);
  assert.deepEqual(accessorReviveTarget, accessorReviveBefore);

  const shieldedActor = makeCombatant('shielded-revive-actor', 'ally', { className: 'Cleric' });
  const shieldedTarget = makeCombatant('shielded-revive-target', 'ally', { hp: 0, shield: 10 });
  const shieldedRoster = [shieldedActor, shieldedTarget];
  const shieldedAction = baseAction({
    actorId: shieldedActor.id, targetId: shieldedTarget.id, name: 'Revive', kind: 'revive', cost: 10
  });
  Object.assign(shieldedAction, {
    expiryClock: 'recipient_owner_turn',
    hpRate: 0.10,
    shieldRate: 0.10,
    durationFullTurns: 1
  });
  assert.throws(
    () => execute(shieldedRoster, shieldedAction, 61005),
    error => error.code === 'STRATEGY_REVIVE_PREEXISTING_SHIELD_UNRESOLVED'
  );
  assert.equal(shieldedTarget.hp, 0);
  assert.equal(shieldedTarget.shield, 10);
  assert.equal(shieldedActor.tokens, 100);

  // The maintained current-viewer R447 action-envelope path (implemented
  // in the R445 source module) must never turn an absent/partial event-time
  // Heal modifier into a neutral 1.0. The modifier is a synthetic fixture;
  // historical formula leaves above remain raw-only and have no event join.
  const nativeHealEnvelopeProvider = ActionEnvelope.createCurrentViewerActionEnvelopeProvider();
  const callbackBinding = { callbackKind: 'actionEnvelopeProvider', decisionKey: 'synthetic-heal-envelope' };
  const canonicalHeal = SkillRules.getSkill('Heal');
  const completeHealActor = {
    id: 'synthetic-healer',
    side: 'ally',
    class: 'Cleric',
    tokens: 10,
    tokensMax: 100,
    sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
    healMultiplier: 1.25,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison',
    healMultiplierEvidence: 'synthetic complete event-time pre_poison modifier'
  };
  const callHealEnvelope = actor => nativeHealEnvelopeProvider({
    actor,
    skill: canonicalHeal,
    context: { runtimeProviderCallbackBinding: callbackBinding }
  });

  const positiveHealEnvelope = callHealEnvelope(completeHealActor);
  assert.equal(positiveHealEnvelope.healMultiplier, 1.25);
  assert.equal(positiveHealEnvelope.healMultiplierComplete, true);
  assert.equal(positiveHealEnvelope.healMultiplierStage, 'pre_poison');
  assert.equal(positiveHealEnvelope.evidence.healMultiplier,
    completeHealActor.healMultiplierEvidence);
  assert.equal(positiveHealEnvelope.resourceTransition, null);
  assert.equal(positiveHealEnvelope.tokenTransition.cost, 5);

  const missingHealMultiplierActor = { ...completeHealActor };
  delete missingHealMultiplierActor.healMultiplier;
  const missingHealEnvelope = callHealEnvelope(missingHealMultiplierActor);
  assert.equal(missingHealEnvelope.outcomeStatus, 'unresolved');
  assert.equal(missingHealEnvelope.outcomeReasonCode, 'heal_multiplier_incomplete');
  assert.ok(missingHealEnvelope.outcomeUnresolvedInputs.includes('eventTimeHealMultiplier'));
  assert.equal(missingHealEnvelope.turnBonus, 1);
  assert.equal(missingHealEnvelope.resourceTransition, null);
  assert.equal(missingHealEnvelope.tokenTransition.cost, 5);
  assert.equal(Object.hasOwn(missingHealEnvelope, 'healMultiplier'), false,
    'an absent event-time modifier remains outcome-unresolved, not defaulted to 1.0');

  const malformedHealActors = [
    { ...completeHealActor, healMultiplier: null },
    { ...completeHealActor, healMultiplier: 0 },
    { ...completeHealActor, healMultiplier: -0.01 },
    { ...completeHealActor, healMultiplier: Number.NaN },
    { ...completeHealActor, healMultiplier: Number.POSITIVE_INFINITY },
    { ...completeHealActor, healMultiplier: '1.25' },
    { ...completeHealActor, healMultiplierComplete: false },
    { ...completeHealActor, healMultiplierStage: 'post_poison' },
    { ...completeHealActor, healMultiplierEvidence: '   ' }
  ];
  for (const malformedActor of malformedHealActors) {
    const unresolved = callHealEnvelope(malformedActor);
    assert.equal(unresolved.outcomeStatus, 'unresolved');
    assert.equal(unresolved.outcomeReasonCode, 'heal_multiplier_incomplete');
    assert.ok(unresolved.outcomeUnresolvedInputs.length > 0);
    assert.equal(unresolved.turnBonus, 1);
    assert.equal(unresolved.resourceTransition, null);
    assert.equal(unresolved.tokenTransition.cost, 5);
    assert.equal(Object.hasOwn(unresolved, 'healMultiplier'), false);
  }

  // The native catalog now retains every target-validated Heal candidate when
  // only its effect multiplier is unknown. The candidate set remains complete,
  // while outcome metadata prevents HP simulation and strategy selection.
  const catalogSnapshot = structuredClone(SkillRules.skillBook());
  catalogSnapshot.kits.Cleric = ['Heal', 'Slash'];
  const catalogRoster = [
    {
      id: 'catalog-healer', side: 'ally', alive: true, hp: 900, maxHP: 1000,
      class: 'Cleric', tokens: 20, tokensMax: 100, stunTurns: 0,
      sourceFieldStates: { tokens: 'number_positive', tokens_max: 'number_positive' },
      healMultiplier: 1.25, healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison',
      healMultiplierEvidence: 'synthetic complete event-time pre_poison modifier'
    },
    { id: 'ally-2', side: 'ally', alive: true, hp: 250, maxHP: 1000 },
    { id: 'ally-3', side: 'ally', alive: true, hp: 400, maxHP: 1000 },
    { id: 'enemy-1', side: 'enemy', alive: true, hp: 1000, maxHP: 1000 }
  ];
  const completeCatalogHealer = structuredClone(catalogRoster[0]);
  const gateNames = [
    'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
    'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
  ];
  const availabilityProvider = ({ skill }) => ({
    status: 'available',
    evidence: 'synthetic seven-gate availability fixture; not server legality',
    gates: Object.fromEntries(gateNames.map(name => [name, {
      status: name === 'ultimateReadiness' ? 'not_applicable' : 'satisfied',
      evidence: `synthetic ${skill.name} ${name} disposition`
    }]))
  });
  const targetProvider = ({ roster, actor, skill }) => {
    const eligibleUnitIds = skill.name === 'Heal'
      ? ['ally-2', 'ally-3']
      : ['enemy-1'];
    const eligible = new Set(eligibleUnitIds);
    return {
      complete: true,
      evidence: `synthetic exhaustive ${skill.name} target partition; not current-client evidence`,
      targets: eligibleUnitIds.map(targetId => ({ targetId })),
      coverage: {
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleUnitIds,
        excludedUnits: roster.filter(unit => !eligible.has(String(unit.id))).map(unit => ({
          unitId: String(unit.id),
          reason: String(unit.side) === String(actor.side) ? 'not_selected_by_synthetic_target_fixture' : 'opposing_or_irrelevant_side',
          evidence: 'synthetic complete roster partition'
        }))
      }
    };
  };
  const observedHealTargets = [];
  let mixedHealOutcomeForTest = false;
  let injectNonDataHealEvidenceForTest = false;
  let healEvidenceGetterCalls = 0;
  const actionEnvelopeProvider = args => {
    if (args.skill.name === 'Heal') {
      const targetId = String(args.target?.id);
      observedHealTargets.push(targetId);
      const envelopeActor = mixedHealOutcomeForTest && targetId === 'ally-2'
        ? completeCatalogHealer : args.actor;
      const nativeEnvelope = callHealEnvelope(envelopeActor);
      const { decisionBinding: _binding, ...envelope } = nativeEnvelope;
      if (injectNonDataHealEvidenceForTest && !mixedHealOutcomeForTest) {
        const evidence = { ...envelope.evidence };
        Object.defineProperty(evidence, 'healMultiplier', {
          enumerable: true,
          configurable: true,
          get() {
            healEvidenceGetterCalls += 1;
            return 'synthetic but accessor-backed Heal evidence must not be accepted';
          }
        });
        envelope.evidence = evidence;
      }
      return envelope;
    }
    assert.equal(args.skill.name, 'Slash');
    return {
      turnBonus: 1,
      resourceTransition: null,
      tokenTransition: {
        cost: 0, gain: 0, max: 100,
        costPhase: 'before_action', gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      },
      procCatalogComplete: true,
      procConfig: [],
      evidence: {
        turnBonus: 'synthetic sibling-action cadence',
        resourceTransition: 'synthetic no-resource-transition fixture',
        tokenTransition: 'synthetic canonical zero-token Slash cost fixture'
      }
    };
  };
  const legalActionsProvider = NativeActionCatalog.createNativeLegalActionProvider({
    catalog: catalogSnapshot,
    availabilityProvider,
    targetProvider,
    actionEnvelopeProvider,
    unresolvedAvailabilityPolicy: 'exclude_skill'
  });
  const completeLegalActions = legalActionsProvider(catalogRoster, 'catalog-healer', { mode: 'synthetic-test' });
  const completeHealDisposition = completeLegalActions._nativeDecisionMetadata.skillDispositionReport
    .find(row => row.skillName === 'Heal');
  assert.deepEqual(observedHealTargets, ['ally-2', 'ally-3']);
  assert.equal(completeHealDisposition.status, 'legal_candidates');
  assert.equal(completeHealDisposition.legalActionCount, 2);
  assert.deepEqual(
    completeLegalActions.filter(action => action.skill.name === 'Heal').map(action => action.targetId),
    ['ally-2', 'ally-3'],
    'all living same-side recipients remain selectable when every Heal envelope is complete'
  );
  assert.deepEqual(
    completeLegalActions.filter(action => action.skill.name === 'Slash').map(action => action.targetId),
    ['enemy-1']
  );

  for (const field of [
    'healMultiplier', 'healMultiplierComplete', 'healMultiplierStage', 'healMultiplierEvidence'
  ]) delete catalogRoster[0][field];
  observedHealTargets.length = 0;
  const legalActions = legalActionsProvider(catalogRoster, 'catalog-healer', { mode: 'synthetic-test' });
  const healDisposition = legalActions._nativeDecisionMetadata.skillDispositionReport
    .find(row => row.skillName === 'Heal');
  const retainedHealActions = legalActions.filter(action => action.skill.name === 'Heal');
  assert.deepEqual(observedHealTargets, ['ally-2', 'ally-3']);
  assert.equal(healDisposition.status, 'legal_candidates_outcome_unresolved');
  assert.equal(healDisposition.reasonCode, 'heal_multiplier_incomplete');
  assert.deepEqual(healDisposition.outcomeUnresolvedInputs, [
    'eventTimeHealMultiplier',
    'healMultiplierCompleteness',
    'healMultiplierSourceEvidence',
    'healMultiplierStagePrePoison'
  ]);
  assert.equal(healDisposition.legalActionCount, 2);
  assert.equal(healDisposition.targetCandidateCount, 2);
  assert.deepEqual(healDisposition.envelopeRejections, []);
  assert.deepEqual(retainedHealActions.map(action => action.targetId), ['ally-2', 'ally-3']);
  assert.ok(retainedHealActions.every(action =>
    action.outcomeStatus === 'unresolved'
      && action.outcomeReasonCode === 'heal_multiplier_incomplete'
      && !Object.hasOwn(action, 'healMultiplier')),
    'every legally retained Heal candidate must carry the same unresolved outcome without a default multiplier');
  assert.deepEqual(
    legalActions.filter(action => action.skill.name === 'Slash').map(action => action.targetId),
    ['enemy-1'],
    'Heal outcome unknownness must preserve independently validated sibling legality'
  );
  // An otherwise complete Heal amount remains outcome-unresolved when
  // its source-evidence string alone is blank. The Native catalog must retain
  // the exhaustive legal recipient set and independent Slash sibling.
  Object.assign(catalogRoster[0], {
    healMultiplier: 1.25,
    healMultiplierComplete: true,
    healMultiplierStage: 'pre_poison',
    healMultiplierEvidence: '   '
  });
  observedHealTargets.length = 0;
  const evidenceOnlyLegalActions = legalActionsProvider(catalogRoster, 'catalog-healer', { mode: 'synthetic-test' });
  const evidenceOnlyHealDisposition = evidenceOnlyLegalActions._nativeDecisionMetadata.skillDispositionReport
    .find(row => row.skillName === 'Heal');
  const evidenceOnlyHealActions = evidenceOnlyLegalActions.filter(action => action.skill.name === 'Heal');
  assert.deepEqual(observedHealTargets, ['ally-2', 'ally-3']);
  assert.equal(evidenceOnlyHealDisposition.status, 'legal_candidates_outcome_unresolved');
  assert.deepEqual(evidenceOnlyHealDisposition.outcomeUnresolvedInputs, ['healMultiplierSourceEvidence']);
  assert.equal(evidenceOnlyHealDisposition.legalActionCount, 2);
  assert.equal(evidenceOnlyHealDisposition.targetCandidateCount, 2);
  assert.deepEqual(evidenceOnlyHealDisposition.envelopeRejections, []);
  assert.deepEqual(evidenceOnlyHealActions.map(action => action.targetId), ['ally-2', 'ally-3']);
  assert.ok(evidenceOnlyHealActions.every(action =>
    action.outcomeStatus === 'unresolved'
      && action.outcomeUnresolvedInputs.length === 1
      && action.outcomeUnresolvedInputs[0] === 'healMultiplierSourceEvidence'
      && !Object.hasOwn(action, 'healMultiplier')),
  'only missing source evidence is unresolved; no numeric Heal outcome is inserted');
  assert.deepEqual(
    evidenceOnlyLegalActions.filter(action => action.skill.name === 'Slash').map(action => action.targetId),
    ['enemy-1'],
    'evidence-only Heal unknownness must preserve independently validated Slash legality'
  );

  // The same metadata field must be inspected through an own data descriptor.
  // A caller-supplied accessor is treated as missing without invoking it.
  injectNonDataHealEvidenceForTest = true;
  observedHealTargets.length = 0;
  const accessorEvidenceLegalActions = legalActionsProvider(catalogRoster, 'catalog-healer', { mode: 'synthetic-test' });
  const accessorEvidenceHealDisposition = accessorEvidenceLegalActions._nativeDecisionMetadata.skillDispositionReport
    .find(row => row.skillName === 'Heal');
  assert.equal(accessorEvidenceHealDisposition.status, 'legal_candidates_outcome_unresolved');
  assert.deepEqual(accessorEvidenceHealDisposition.outcomeUnresolvedInputs, ['healMultiplierSourceEvidence']);
  assert.deepEqual(accessorEvidenceLegalActions.filter(action => action.skill.name === 'Heal')
    .map(action => action.targetId), ['ally-2', 'ally-3']);
  assert.equal(healEvidenceGetterCalls, 0,
    'accessor-backed evidence must not be read while retaining the legal Heal recipient set');
  injectNonDataHealEvidenceForTest = false;
  Object.assign(catalogRoster[0], {
    healMultiplier: completeCatalogHealer.healMultiplier,
    healMultiplierComplete: completeCatalogHealer.healMultiplierComplete,
    healMultiplierStage: completeCatalogHealer.healMultiplierStage,
    healMultiplierEvidence: completeCatalogHealer.healMultiplierEvidence
  });

  // Outcome completeness is decision/actor scoped, not recipient scoped.
  // A provider that reports a complete multiplier for one target and an
  // unresolved multiplier for another must fail before exposing a partial or
  // internally inconsistent Heal action set. Restore the unresolved actor
  // baseline before the provider overrides only the first target as complete.
  for (const field of [
    'healMultiplier', 'healMultiplierComplete', 'healMultiplierStage', 'healMultiplierEvidence'
  ]) delete catalogRoster[0][field];
  mixedHealOutcomeForTest = true;
  assert.throws(
    () => legalActionsProvider(catalogRoster, 'catalog-healer', { mode: 'synthetic-test' }),
    error => error?.code === 'STRATEGY_HEAL_OUTCOME_SCOPE_INCONSISTENT'
  );
  mixedHealOutcomeForTest = false;

  // Complete the option matrix for the two fields not covered by the
  // existing own-accessor loop, plus inherited rate/completion/stage/source.
  const remainingSkillHealOptionFields = ['healMultiplierComplete', 'healMultiplierStage'];
  for (const field of remainingSkillHealOptionFields) {
    const target = makeCombatant('skill-heal-option-own-' + field, 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    const options = {
      rate: 0.05,
      healMultiplier: 1.3,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison',
      source: 'synthetic-option-coverage'
    };
    delete options[field];
    let getterCalls = 0;
    Object.defineProperty(options, field, {
      configurable: true,
      enumerable: true,
      get() {
        getterCalls += 1;
        return field === 'healMultiplierComplete' ? true : 'pre_poison';
      }
    });
    const before = structuredClone(target);
    assert.throws(() => api.effects.applySkillHeal(target, options),
      error => error.code === 'STRATEGY_HEAL_OPTIONS_INVALID' && error.field === field);
    assert.equal(getterCalls, 0, field + ' own accessor must not execute');
    assert.deepEqual(target, before, field + ' own accessor rejects before HP mutation');
  }

  for (const field of ['rate', 'healMultiplierComplete', 'healMultiplierStage', 'source']) {
    const target = makeCombatant('skill-heal-option-inherited-' + field, 'ally', {
      hp: 200, className: 'Paladin', poisonTurns: 0
    });
    let getterCalls = 0;
    const prototype = {};
    Object.defineProperty(prototype, field, {
      get() {
        getterCalls += 1;
        return field === 'rate' ? 0.05
          : field === 'healMultiplierComplete' ? true
            : field === 'healMultiplierStage' ? 'pre_poison' : 'synthetic-inherited-source';
      }
    });
    const options = {
      rate: 0.05,
      healMultiplier: 1.3,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison',
      source: 'synthetic-own-source'
    };
    delete options[field];
    Object.setPrototypeOf(options, prototype);
    const before = structuredClone(target);
    assert.throws(() => api.effects.applySkillHeal(target, options),
      error => error.code === 'STRATEGY_HEAL_OPTIONS_INVALID' && error.field === field);
    assert.equal(getterCalls, 0, field + ' inherited accessor must not execute');
    assert.deepEqual(target, before, field + ' inherited accessor rejects before HP mutation');
  }

  // The public mechanics-hypothesis policy consumer must use the maintained
  // capture-backed Native support resolvers when callers omit custom resolvers.
  // Heal's pre-Poison multiplier remains an explicit decision-time input; this
  // fixture supplies one rather than exercising any neutral/default inference.
  {
    const supportActor = makeCombatant('policy-default-heal-actor', 'ally', {
      hp: 900, maxHP: 1000, tokens: 40, className: 'Cleric',
      poisonTurns: 0, poisoned: false, miracleThreadHealCut: 0
    });
    const supportTarget = makeCombatant('policy-default-heal-target', 'ally', {
      hp: 200, maxHP: 1000, tokens: 40, className: 'Paladin',
      poisonTurns: 0, poisoned: false, miracleThreadHealCut: 0
    });
    const supportEnemy = makeCombatant('policy-default-heal-enemy', 'enemy', {
      hp: 950, maxHP: 1000, tokens: 40, className: 'Paladin',
      poisonTurns: 0, poisoned: false, miracleThreadHealCut: 0
    });
    // The observed source root must not already contain Poison fields: the two
    // world patches below are explicit simulator alternatives, not rewrites of
    // known source-present state.
    delete supportEnemy.poisonTurns;
    delete supportEnemy.poisoned;
    const supportRoster = [supportActor, supportTarget, supportEnemy];
    const supportRosterBefore = structuredClone(supportRoster);
    const healSkill = SkillRules.getSkill('Heal');
    const supportHealAction = {
      actionId: 'policy-default-heal-target-action',
      actorId: supportActor.id,
      targetId: supportTarget.id,
      targetIds: [],
      skill: healSkill,
      kind: 'heal',
      tokenTransition: {
        cost: 5,
        gain: 0,
        max: supportActor.tokensMax,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      },
      resourceTransition: null,
      turnBonus: 1,
      healMultiplier: 1.3,
      healMultiplierComplete: true,
      healMultiplierStage: 'pre_poison'
    };
    const supportHypotheses = LiveHypothesis.buildLiveHypothesisSet({
      matchId: 825492,
      turnNo: 6,
      actorId: supportActor.id,
      baselineState: supportRoster,
      sourceCursor: {
        sinceLogId: 140,
        lastLogId: 141,
        status: 'contiguous_response_batch_only'
      },
      hypothesisGroups: [{
        id: 'policy-default-heal-opponent-poison',
        rationale: 'The source root omits the Poison fields, so the two worlds explicitly model the bounded 0-vs-1 Poison state without overwriting captured source.',
        evidenceRefs: ['fixture://veyra/policy-default-heal/response-141'],
        options: [
          {
            id: 'unpoisoned',
            assumption: 'This simulator alternative has no remaining Poison turn.',
            evidenceClass: 'simulator_assumption',
            patches: [{
              unitId: supportEnemy.id, path: ['poisonTurns'], op: 'set', value: 0
            }]
          },
          {
            id: 'poisoned',
            assumption: 'This independent simulator alternative has one remaining Poison turn.',
            evidenceClass: 'simulator_assumption',
            patches: [{
              unitId: supportEnemy.id, path: ['poisonTurns'], op: 'set', value: 1
            }]
          }
        ]
      }]
    });
    const defaultResolverDecision =
      StrategicHypothesisPolicyConsumer.scoreStrategicMovesAcrossMechanicsHypotheses({
        hypothesisSet: supportHypotheses,
        actorId: supportActor.id,
        legalActions: [supportHealAction]
      });
    assert.equal(defaultResolverDecision.worldPolicyEvaluations.length, 2);
    assert.ok(defaultResolverDecision.worldPolicyEvaluations.every(row =>
      row.status === 'scored'
        && row.scoreableCandidateCount === 1
        && row.rankingEligibleCandidateCount === 1),
    'omitted caller resolvers still score Heal through the maintained Native resolver');
    assert.equal(defaultResolverDecision.policy.actionResolverCount, 0,
      'legacy resolver count continues to describe only explicit caller overrides');
    assert.equal(defaultResolverDecision.policy.actionResolverProvenance, 'none',
      'the adapter does not misrepresent its own defaults as caller supplied');
    assert.equal(defaultResolverDecision.policy.effectiveActionResolverCount, 3,
      'the effective table contains the maintained Heal, Revive and Sanctified Breach resolvers');
    assert.equal(defaultResolverDecision.policy.effectiveActionResolverProvenance,
      'maintained_capture_backed_defaults');
    assert.equal(defaultResolverDecision.probabilitiesAssigned, false);
    assert.equal(defaultResolverDecision.liveSubmissionAuthorized, false);
    assert.deepEqual(supportRoster, supportRosterBefore,
      'policy scoring uses detached per-world state and leaves the caller roster unchanged');

    let overrideCalls = 0;
    const explicitHealOverride = ({ state, action }) => {
      overrideCalls += 1;
      const afterState = structuredClone(state);
      const target = afterState.find(unit => String(unit.id) === String(action.targetId));
      assert.ok(target);
      target.hp = Math.min(target.maxHP, target.hp + 7);
      target.alive = target.hp > 0;
      return { afterState };
    };
    const overrideDecision =
      StrategicHypothesisPolicyConsumer.scoreStrategicMovesAcrossMechanicsHypotheses({
        hypothesisSet: supportHypotheses,
        actorId: supportActor.id,
        legalActions: [supportHealAction],
        policyOptions: { actionResolvers: { Heal: explicitHealOverride } }
      });
    assert.equal(overrideCalls, 2,
      'an explicit caller Heal resolver overrides the maintained default once in each world');
    assert.equal(overrideDecision.policy.actionResolverCount, 1);
    assert.equal(overrideDecision.policy.actionResolverProvenance,
      'caller_supplied_not_authenticated_by_adapter');
    assert.equal(overrideDecision.policy.effectiveActionResolverCount, 3);
    assert.equal(overrideDecision.policy.effectiveActionResolverProvenance,
      'maintained_capture_backed_defaults_with_caller_overrides_not_authenticated_by_adapter');
    assert.ok(overrideDecision.worldPolicyEvaluations.every(row => row.status === 'scored'));
    assert.deepEqual(supportRoster, supportRosterBefore,
      'custom resolver scoring also leaves the observed root state unchanged');
  }

  console.log('Healing/revive formula support contract passed: R447 multiplier evidence and whole-set Heal quarantine verified;  13 raw-only fields preserved; native Heal/Revive resolver boundaries, status reductions, explicit multiplier and shield fail-closed behavior verified');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
