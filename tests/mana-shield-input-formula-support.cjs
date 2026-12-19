'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Engine = global.__require('src/core/engine.js');
const { createNativeActionTransition } = global.__require('src/core/native_transition.js');
const { createNativeTurnLifecycle } = global.__require('src/core/native_turn_preparation.js');
const { RandomStream: NativeRandomStream } = global.__require('src/core/random_triggers.js');
const R246 = require('../runtime/adapters/live_combat_stat_observation.js');

const FIELDS = ['attack_core_used', 'rate', 'flat_bonus'];

// The shared Engine contract accepts only an explicit resolved status or an
// explicit non-triggered boolean. Missing, null, numeric and accessor-backed
// status evidence cannot silently turn an unmodeled proc into a zero effect.
{
  const collect = Engine.collectProcResolutionUncertainty;
  assert.deepEqual(collect([
    { name: 'known-no-trigger', triggered: false },
    { name: 'known-applied', triggered: true, applied: { status: 'applied' } },
    { name: 'known-activated', triggered: true, applied: { status: 'activated' } },
    { name: 'known-refreshed', triggered: true, applied: { status: 'refreshed' } },
    { name: 'known-resolved', triggered: true, applied: { status: 'resolved' } },
    { name: 'known-no-frostfire-damage', triggered: true, applied: { status: 'no_frostfire_damage' } }
  ]), [], 'explicit non-triggered and enumerated resolved outcomes remain scoreable');

  const malformed = [
    { name: 'absent-applied', triggered: true },
    { name: 'absent-status', triggered: true, applied: {} },
    { name: 'null-status', triggered: true, applied: { status: null } },
    { name: 'numeric-status', triggered: true, applied: { status: 17 } }
  ];
  assert.deepEqual(collect(malformed), [
    'proc resolution status missing:absent-applied:applied',
    'proc resolution status missing:absent-status:status',
    'proc resolution status invalid:null-status:status',
    'proc resolution status invalid:numeric-status:status'
  ], 'incomplete applied outcome evidence must receive explicit typed uncertainty');

  let getterCalls = 0;
  const accessorStatus = { name: 'accessor-status', triggered: true, applied: {} };
  Object.defineProperty(accessorStatus.applied, 'status', {
    enumerable: true,
    get() { getterCalls += 1; return 'applied'; }
  });
  assert.deepEqual(collect([accessorStatus]), [
    'proc resolution status invalid:accessor-status:status'
  ]);
  assert.equal(getterCalls, 0, 'malformed status inspection must not execute caller getters');
}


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
        skill: { name: 'Synthetic Mana Shield input probe' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

for (const field of FIELDS) {
  for (const projection of [
    R246.ACTOR_ATTACK_FIELDS,
    R246.ACTOR_DEFENSE_FIELDS,
    R246.TARGET_ATTACK_FIELDS,
    R246.TARGET_DEFENSE_FIELDS,
    R246.EXCHANGE_FIELDS,
    R246.RESOLUTION_FIELDS
  ]) {
    assert.equal(Object.values(projection).includes(field), false,
      field + ' must remain outside typed R246 projections');
  }
}

// The currently exported helper is explicit, deterministic arithmetic. This
// tests the helper's own contract only, not historical event integration.
assert.equal(typeof api.effects.manaShieldAmount, 'function');
assert.equal(api.effects.manaShieldAmount(120, 0.25, 7.5), 37.5);
assert.equal(api.effects.manaShieldAmount(120, 0.25), 31,
  'current helper default flatBonus is 1');
assert.equal(api.effects.manaShieldAmount(0, 0, 0), 0);
assert.throws(() => api.effects.manaShieldAmount(-1, 0.25, 1), /Invalid Mana Shield inputs/);
assert.throws(() => api.effects.manaShieldAmount(120, -0.25, 1), /Invalid Mana Shield inputs/);
assert.throws(() => api.effects.manaShieldAmount(120, 0.25, -1), /Invalid Mana Shield inputs/);

// Each amount parameter is strictly numeric and finite. Relational coercion
// must not turn booleans or numeric strings into shield amounts.
const invalidManaShieldValues = [
  true, false, '0', '0.25', null, -1, NaN, Infinity, -Infinity
];
// Required operands cannot be omitted. The optional flatBonus's
// documented undefined/default behavior is intentionally different.
for (const field of ['coreAttackUsed', 'rate']) {
  const args = { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 };
  args[field] = undefined;
  assert.throws(
    () => api.effects.manaShieldAmount(args.coreAttackUsed, args.rate, args.flatBonus),
    error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
  );
}
assert.equal(api.effects.manaShieldAmount(120, 0.25, undefined), 31,
  'an undefined optional flatBonus retains the default value of 1');

const defaultActivationOwner = api.effects.makeCombatant({
  id: 'mana-shield-default-flat-bonus',
  side: 'ally',
  maxHP: 100,
  hp: 100,
  shield: 0,
  class: 'Warrior'
});
const defaultActivation = api.effects.activateManaShield(
  defaultActivationOwner, 120, 0.25, undefined
);
assert.equal(defaultActivation.status, 'activated');
assert.equal(defaultActivation.grantAmount, 31);
assert.equal(defaultActivationOwner.shield, 31);
assert.deepEqual(defaultActivationOwner.manaShieldLayer, {
  remaining: 31, grantedTotal: 31, turnsRemaining: 5
});

// Exercise the real Engine proc consumer. The recipient's general attackCore
// is not a substitute for the required event-time coreAttackUsed operand.
function runManaShieldEngineProc(proc) {
  const attacker = api.effects.makeCombatant({
    id: 'mana-shield-proc-attacker',
    side: 'ally',
    maxHP: 1000,
    hp: 1000,
    shield: 0,
    resource: 0,
    resourceMax: 100,
    class: 'Warrior',
    attackCore: 120,
    attackEquipment: 0,
    defenseCore: 20,
    defenseEquipment: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    tokens: 100,
    tokensMax: 100
  });
  const defender = api.effects.makeCombatant({
    id: 'mana-shield-proc-defender',
    side: 'enemy',
    maxHP: 100000,
    hp: 100000,
    shield: 0,
    resource: 0,
    resourceMax: 100,
    class: 'Paladin',
    attackCore: 20,
    attackEquipment: 0,
    defenseCore: 20,
    defenseEquipment: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    tokens: 100,
    tokensMax: 100
  });
  const result = api.engine.resolveAttack({
    attacker,
    defender,
    skill: { name: 'Fireball' },
    eventKey: 'mana-shield-explicit-proc-input',
    rng: new api.triggers.RandomStream(70201),
    procConfig: [proc],
    combatants: [attacker, defender]
  });
  const procResult = result.procs.find(row => row.effect === 'mana_shield');
  return { attacker, defender, applied: procResult?.applied, procResult };
}
function manaShieldProc(extra = {}) {
  return {
    name: 'mana-shield-required-input-contract',
    chance: 1,
    effect: 'mana_shield',
    recipient: 'attacker',
    rate: 0.25,
    ...extra
  };
}
{
  const missing = runManaShieldEngineProc(manaShieldProc());
  assert.equal(missing.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(missing.attacker.shield, 0);
  assert.equal(missing.attacker.manaShieldLayer, null,
    'missing event-time core input must not synthesize the flat-bonus shield grant');

  const explicit = runManaShieldEngineProc(manaShieldProc({
    coreAttackUsed: 120, rate: 0.25, flatBonus: 1
  }));
  assert.equal(explicit.procResult.status, 'unknown_probability');
  assert.equal(explicit.procResult.triggered, null);
  assert.equal(explicit.procResult.reason, 'actor_trigger_profile_required_no_sample');
  assert.equal(explicit.procResult.recipientId, null);
  assert.equal(Object.hasOwn(explicit.procResult, 'probability'), false);
  assert.deepEqual(explicit.applied, {
    status: 'trigger_eligibility_unknown_no_sample',
    reason: 'actor_trigger_profile_required_no_sample',
    sampled: false
  }, 'complete amount fields and a caller-supplied chance do not prove an actor trigger');
  assert.equal(explicit.attacker.shield, 0);
  assert.equal(explicit.attacker.manaShieldLayer, null);

  const inheritedProc = Object.assign(Object.create({ coreAttackUsed: 120 }), manaShieldProc());
  const inherited = runManaShieldEngineProc(inheritedProc);
  assert.equal(inherited.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(inherited.attacker.shield, 0);

  let coreGetterCalls = 0;
  const accessorProc = manaShieldProc();
  Object.defineProperty(accessorProc, 'coreAttackUsed', {
    get() { coreGetterCalls += 1; return 120; }
  });
  const accessor = runManaShieldEngineProc(accessorProc);
  assert.equal(accessor.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(coreGetterCalls, 0, 'accessor-backed event inputs must not be invoked');
  assert.equal(accessor.attacker.shield, 0);

  const missingRate = runManaShieldEngineProc(manaShieldProc({ coreAttackUsed: 120, rate: undefined }));
  assert.equal(missingRate.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(missingRate.attacker.shield, 0);

  let rateGetterCalls = 0;
  const accessorRateProc = manaShieldProc({ coreAttackUsed: 120 });
  Object.defineProperty(accessorRateProc, 'rate', {
    get() { rateGetterCalls += 1; return 0.25; }
  });
  const accessorRate = runManaShieldEngineProc(accessorRateProc);
  assert.equal(accessorRate.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(rateGetterCalls, 0);
  assert.equal(accessorRate.attacker.shield, 0);

  let flatBonusGetterCalls = 0;
  const accessorBonusProc = manaShieldProc({ coreAttackUsed: 120 });
  Object.defineProperty(accessorBonusProc, 'flatBonus', {
    get() { flatBonusGetterCalls += 1; return 7.5; }
  });
  const accessorBonus = runManaShieldEngineProc(accessorBonusProc);
  assert.equal(accessorBonus.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(flatBonusGetterCalls, 0);
  assert.equal(accessorBonus.attacker.shield, 0);

  const inheritedRateProc = Object.assign(
    Object.create({ rate: 0.25 }),
    manaShieldProc({ coreAttackUsed: 120 })
  );
  delete inheritedRateProc.rate;
  const inheritedRate = runManaShieldEngineProc(inheritedRateProc);
  assert.equal(inheritedRate.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(inheritedRate.attacker.shield, 0);

  const inheritedBonusProc = Object.assign(
    Object.create({ flatBonus: 7.5 }),
    manaShieldProc({ coreAttackUsed: 120 })
  );
  const inheritedBonus = runManaShieldEngineProc(inheritedBonusProc);
  assert.equal(inheritedBonus.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(inheritedBonus.attacker.shield, 0);

  const malformedCore = runManaShieldEngineProc(manaShieldProc({ coreAttackUsed: '120' }));
  assert.equal(malformedCore.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(malformedCore.attacker.shield, 0);

  const negativeRate = runManaShieldEngineProc(manaShieldProc({ coreAttackUsed: 120, rate: -0.25 }));
  assert.equal(negativeRate.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(negativeRate.attacker.shield, 0);

  const malformedBonus = runManaShieldEngineProc(manaShieldProc({ coreAttackUsed: 120, flatBonus: '7.5' }));
  assert.equal(malformedBonus.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(malformedBonus.attacker.shield, 0);

  const nullBonus = runManaShieldEngineProc(manaShieldProc({ coreAttackUsed: 120, flatBonus: null }));
  assert.equal(nullBonus.applied.status, 'trigger_eligibility_unknown_no_sample');
  assert.equal(nullBonus.attacker.shield, 0);
}

for (const field of ['coreAttackUsed', 'rate', 'flatBonus']) {
  for (const value of invalidManaShieldValues) {
    const args = { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 };
    args[field] = value;
    assert.throws(
      () => api.effects.manaShieldAmount(args.coreAttackUsed, args.rate, args.flatBonus),
      error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
    );
  }
}

// Finite operands can still overflow during multiplication or addition.
assert.throws(
  () => api.effects.manaShieldAmount(Number.MAX_VALUE, 2, 0),
  error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
);
assert.throws(
  () => api.effects.manaShieldAmount(Number.MAX_VALUE, 1, Number.MAX_VALUE),
  error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
);

// The activation path calls the same validator before touching aggregate
// shield, Mana Shield layer state, or duration counters.
for (const field of ['coreAttackUsed', 'rate']) {
  const owner = api.effects.makeCombatant({
    id: 'mana-shield-missing-' + field,
    side: 'ally',
    maxHP: 100,
    hp: 100,
    shield: 0,
    class: 'Warrior'
  });
  const before = structuredClone(owner);
  const args = { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 };
  args[field] = undefined;
  assert.throws(
    () => api.effects.activateManaShield(owner, args.coreAttackUsed, args.rate, args.flatBonus),
    error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
  );
  assert.deepEqual(owner, before,
    'missing required Mana Shield operands must fail before owner mutation');
}

for (const field of ['coreAttackUsed', 'rate', 'flatBonus']) {
  for (const value of invalidManaShieldValues) {
    const owner = api.effects.makeCombatant({
      id: 'mana-shield-invalid-' + field,
      side: 'ally',
      maxHP: 100,
      hp: 100,
      shield: 0,
      class: 'Warrior'
    });
    const before = structuredClone(owner);
    const args = { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 };
    args[field] = value;
    assert.throws(
      () => api.effects.activateManaShield(
        owner, args.coreAttackUsed, args.rate, args.flatBonus
      ),
      error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
    );
    assert.deepEqual(owner, before,
      'invalid Mana Shield amount must fail before aggregate/layer mutation');
  }
}

for (const [coreAttackUsed, rate, flatBonus] of [
  [Number.MAX_VALUE, 2, 0],
  [Number.MAX_VALUE, 1, Number.MAX_VALUE]
]) {
  const owner = api.effects.makeCombatant({
    id: 'mana-shield-overflow-owner',
    side: 'ally',
    maxHP: 100,
    hp: 100,
    shield: 0,
    class: 'Warrior'
  });
  const before = structuredClone(owner);
  assert.throws(
    () => api.effects.activateManaShield(owner, coreAttackUsed, rate, flatBonus),
    error => error.code === 'STRATEGY_MANA_SHIELD_INPUT_INVALID'
  );
  assert.deepEqual(owner, before,
    'overflowed Mana Shield grant must fail before aggregate/layer mutation');
}


// The Native transition must retain each unresolved Mana Shield disposition
// as decision uncertainty. These are not harmless "no shield applied" outcomes:
// an unknown trigger amount, source overlap or lower refresh can change rankings.
function nativeManaShieldFighter(id, side, shield = 0) {
  const unit = api.effects.makeCombatant({
    id, side, class: 'Warrior', maxHP: 100000, hp: 100000, shield,
    resource: 0, resourceMax: 100,
    attackCore: 100, attackEquipment: 20, petAttackContribution: 0,
    defenseCore: 50, defenseEquipment: 10, petDefenseContribution: 0, petDefenseRaw: 0,
    critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1,
    evadeChance: 0, chaosMarks: 0, tokens: 10, tokensMax: 10
  });
  Object.assign(unit, {
    reviveShieldAmount: 0, reviveShieldTurns: 0,
    oathShieldLayer: null, manaShieldLayer: null, manaShieldTurns: 0,
    divineBarrierLayer: null, runicMomentumLayer: null, runeboundSlashLayer: null,
    coGrantShieldBundle: null, radiantGuardShieldLayer: null,
    sacredOathShieldLayer: null, radiantGuardSacredOathBundle: null
  });
  return unit;
}

function runNativeManaShieldDisposition({
  name, shield = 0, existingManaShield = null, procFields = {}
}) {
  const actor = nativeManaShieldFighter('mana-native-' + name + '-actor', 'ally', shield);
  const target = nativeManaShieldFighter('mana-native-' + name + '-target', 'enemy');
  if (existingManaShield) {
    const initial = api.effects.activateManaShield(
      actor, existingManaShield.coreAttackUsed, existingManaShield.rate, existingManaShield.flatBonus
    );
    assert.equal(initial.status, 'activated');
  }
  const action = {
    actionId: 'mana-native-' + name,
    actorId: actor.id,
    targetId: target.id,
    targetIds: [],
    skill: { name: 'Slash', kind: 'atk', cost: 0, ultimate: false },
    tokenTransition: {
      cost: 0, gain: 0, max: 10,
      costPhase: 'before_action', gainPhase: 'after_action',
      gainOnlyIfActorAlive: false
    },
    resourceTransition: null,
    resourceTransitionDeclared: true,
    turnBonus: 1,
    turnBonusDeclared: true,
    procCatalogComplete: true,
    procConfig: [{
      name: 'Mana Shield ' + name,
      effect: 'mana_shield',
      chance: 1,
      recipient: 'attacker',
      ...procFields
    }],
    riderOutcomes: {}
  };
  const beforeManaShieldState = {
    shield: actor.shield,
    manaShieldLayer: structuredClone(actor.manaShieldLayer),
    manaShieldTurns: actor.manaShieldTurns
  };
  const transition = createNativeActionTransition({
    publicEventProjector: ({ result }) => [{ procResults: structuredClone(result.procs) }]
  });
  const result = transition([actor, target], action, {
    rng: new NativeRandomStream(81101),
    eventKey: action.actionId
  });
  const procResult = result.events[0].procResults[0];
  return { actor, target, action, result, procResult, beforeManaShieldState };
}

const nativeManaShieldCases = [
  {
    name: 'missing-rate',
    procFields: { coreAttackUsed: 120 },
    expected: 'trigger_eligibility_unknown_no_sample'
  },
  {
    name: 'missing-core-attack-used',
    procFields: { rate: 0.25 },
    expected: 'trigger_eligibility_unknown_no_sample'
  },
  {
    name: 'missing-flat-bonus',
    procFields: { coreAttackUsed: 120, rate: 0.25, flatBonus: null },
    expected: 'trigger_eligibility_unknown_no_sample'
  },
  {
    name: 'generic-overlap',
    shield: 25,
    procFields: { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 },
    expected: 'trigger_eligibility_unknown_no_sample'
  },
  {
    name: 'lower-refresh',
    existingManaShield: { coreAttackUsed: 400, rate: 0.25, flatBonus: 1 },
    procFields: { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 },
    expected: 'trigger_eligibility_unknown_no_sample'
  }
];

const nativeManaShieldRuns = [];
nativeManaShieldCases.push({
  name: 'fully-specified-but-unbound-trigger',
  procFields: { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 },
  expected: 'trigger_eligibility_unknown_no_sample'
});

for (const row of nativeManaShieldCases) {
  const actual = runNativeManaShieldDisposition(row);
  assert.equal(actual.procResult.status, 'unknown_probability');
  assert.equal(actual.procResult.triggered, null);
  assert.equal(actual.procResult.reason, 'actor_trigger_profile_required_no_sample');
  assert.equal(actual.procResult.recipientId, null);
  assert.equal(Object.hasOwn(actual.procResult, 'probability'), false);
  assert.deepEqual(actual.procResult.applied, {
    status: row.expected,
    reason: 'actor_trigger_profile_required_no_sample',
    sampled: false
  });
  assert.equal(actual.actor.shield, actual.beforeManaShieldState.shield,
    row.name + ' must not change aggregate shield without a same-event trigger');
  assert.deepEqual(actual.actor.manaShieldLayer, actual.beforeManaShieldState.manaShieldLayer,
    row.name + ' must preserve any pre-existing Mana Shield layer');
  assert.equal(actual.actor.manaShieldTurns, actual.beforeManaShieldState.manaShieldTurns,
    row.name + ' must preserve the owner-turn clock');
  assert.ok(actual.result.uncertainty.some(item =>
    item.includes('proc resolution unresolved:') && item.includes(row.expected)),
  row.name + ' must remain in Native uncertainty rather than being priced as no shield');
  nativeManaShieldRuns.push({ ...actual, name: row.name, expected: row.expected });
}

// Native owner-turn finalization must preserve the Engine's positive-residual
// expiry boundary. The turn is otherwise well-formed; the only unresolved input
// is the Mana Shield residual when its five-turn clock reaches zero.
{
  const actor = nativeManaShieldFighter('mana-native-residual-expiry-actor', 'ally');
  const grant = api.effects.activateManaShield(actor, 120, 0.25, 1);
  assert.equal(grant.status, 'activated');
  assert.equal(actor.manaShieldLayer.remaining, 31);
  actor.manaShieldLayer.turnsRemaining = 1;
  actor.manaShieldTurns = 1;
  actor.dotOwnerStartTicksApplied = true;
  const before = structuredClone(actor);
  const lifecycle = createNativeTurnLifecycle();
  assert.throws(() => lifecycle.finalizeActorTurn([actor], actor.id), error =>
    error.code === 'STRATEGY_MANA_SHIELD_RESIDUAL_EXPIRY_UNRESOLVED'
      && error.manaShieldRemaining === 31,
  'Native turn finalization must not delete or reclassify a positive Mana Shield residual at expiry');
  assert.deepEqual(actor, before,
    'unresolved Mana Shield residual expiry must reject before any owner-turn field mutates');
}

// Residual Mana Shield expiry remains unresolved by default, but the
// maintained Engine can now carry either bounded lifecycle hypothesis through
// the same atomic owner-turn shield transaction.
function freshManaResidualExpiryOwner(id) {
  const actor = nativeManaShieldFighter(id, 'ally');
  const grant = api.effects.activateManaShield(actor, 120, 0.25, 1);
  assert.equal(grant.status, 'activated');
  assert.equal(actor.shield, 31);
  actor.manaShieldLayer.turnsRemaining = 1;
  actor.manaShieldTurns = 1;
  return actor;
}

{
  const discarded = freshManaResidualExpiryOwner('mana-residual-discard-world');
  const discardedReceipt = api.effects.advanceOwnerTurn(discarded, 'discard_residual');
  assert.equal(discarded.shield, 0,
    'discard-residual world removes the shield amount owned by the expiring Mana layer');
  assert.equal(discarded.manaShieldTurns, 0);
  assert.equal(discarded.manaShieldLayer, null);
  assert.equal(discardedReceipt.manaShieldResidualExpiryPolicy, 'discard_residual');
  assert.equal(discardedReceipt.manaShieldResidualExpired, 31);
  assert.equal(discardedReceipt.manaShieldResidualRetainedAsGeneric, 0);

  const retained = freshManaResidualExpiryOwner('mana-residual-retain-world');
  const retainedReceipt = api.effects.advanceOwnerTurn(retained, 'retain_as_generic_shield');
  assert.equal(retained.shield, 31,
    'retain-residual world preserves the aggregate as generic shield after dropping Mana ownership');
  assert.equal(retained.manaShieldTurns, 0);
  assert.equal(retained.manaShieldLayer, null);
  assert.equal(retainedReceipt.manaShieldResidualExpiryPolicy, 'retain_as_generic_shield');
  assert.equal(retainedReceipt.manaShieldResidualExpired, 0);
  assert.equal(retainedReceipt.manaShieldResidualRetainedAsGeneric, 31);
  assert.equal(api.effects.inspectShieldLedger(retained).genericRemaining, 31,
    'the retained amount is consumed later as generic shield, not as a hidden Mana layer');

  // A generic shield may be added after Mana Shield activation. Expiry
  // must reconcile only the source-owned Mana residual and preserve the
  // independent generic portion under both synthetic interpretations.
  const mixedDiscard = freshManaResidualExpiryOwner('mana-residual-discard-with-generic');
  api.effects.addShield(mixedDiscard, 17, { source: 'independent generic shield' });
  assert.equal(api.effects.inspectShieldLedger(mixedDiscard).genericRemaining, 17);
  const mixedDiscardReceipt = api.effects.advanceOwnerTurn(mixedDiscard, 'discard_residual');
  assert.equal(mixedDiscard.shield, 17,
    'discard-residual removes the 31 Mana-owned amount but preserves 17 generic shield');
  assert.equal(mixedDiscard.manaShieldLayer, null);
  assert.equal(api.effects.inspectShieldLedger(mixedDiscard).genericRemaining, 17);
  assert.equal(mixedDiscardReceipt.manaShieldResidualExpired, 31);
  assert.equal(mixedDiscardReceipt.manaShieldResidualRetainedAsGeneric, 0);

  const mixedRetain = freshManaResidualExpiryOwner('mana-residual-retain-with-generic');
  api.effects.addShield(mixedRetain, 17, { source: 'independent generic shield' });
  assert.equal(api.effects.inspectShieldLedger(mixedRetain).genericRemaining, 17);
  const mixedRetainReceipt = api.effects.advanceOwnerTurn(mixedRetain, 'retain_as_generic_shield');
  assert.equal(mixedRetain.shield, 48,
    'retain-residual preserves both the 17 generic and 31 Mana residual');
  assert.equal(mixedRetain.manaShieldLayer, null);
  assert.equal(api.effects.inspectShieldLedger(mixedRetain).genericRemaining, 48,
    'both residual amounts become generic only after the Mana-owned clock expires');
  assert.equal(mixedRetainReceipt.manaShieldResidualExpired, 0);
  assert.equal(mixedRetainReceipt.manaShieldResidualRetainedAsGeneric, 31);

  const invalid = freshManaResidualExpiryOwner('mana-residual-invalid-policy');
  const invalidBefore = structuredClone(invalid);
  assert.throws(() => api.effects.advanceOwnerTurn(invalid, 'refresh_forever'),
    /Mana Shield residual-expiry policy must be/);
  assert.deepEqual(invalid, invalidBefore,
    'an unsupported lifecycle assumption rejects before any owner-turn mutation');
}

// The same policy reaches the Native turn lifecycle, not only the direct
// Effects helper. A simulated world can therefore carry this one unresolved
// mechanic without changing the default behavior of other Engine worlds.
{
  const actor = freshManaResidualExpiryOwner('mana-residual-native-retain-world');
  const lifecycle = createNativeTurnLifecycle({
    manaShieldResidualExpiryPolicy: 'retain_as_generic_shield'
  });
  const prepared = lifecycle.prepareActorTurn([actor], actor.id);
  assert.equal(prepared.skip, false);
  assert.equal(actor.dotOwnerStartTicksApplied, true);
  const finalized = lifecycle.finalizeActorTurn([actor], actor.id);
  assert.equal(finalized.ownerTurnEnd.manaShieldResidualExpiryPolicy, 'retain_as_generic_shield');
  assert.equal(finalized.ownerTurnEnd.manaShieldResidualRetainedAsGeneric, 31);
  assert.equal(actor.shield, 31);
  assert.equal(actor.manaShieldLayer, null);
  assert.equal(api.effects.inspectShieldLedger(actor).genericRemaining, 31);
}

// With the default unresolved residual policy, a Native Stun skip must
// reject before owner-start DoT damage, phase marking or Stun consumption.
// Otherwise prepareActorTurn() would partially mutate the actor and only then
// fail inside its immediate advanceOwnerTurn() call.
{
  const actor = freshManaResidualExpiryOwner('mana-residual-native-stun-unresolved');
  api.effects.addPoison(actor, 1);
  actor.stunTurns = 1;
  const before = structuredClone(actor);
  const lifecycle = createNativeTurnLifecycle();
  assert.throws(() => lifecycle.prepareActorTurn([actor], actor.id), error =>
    error.code === 'STRATEGY_MANA_SHIELD_RESIDUAL_EXPIRY_UNRESOLVED'
      && error.unitId === actor.id
      && error.manaShieldRemaining === 31,
  'Native must preflight the unresolved positive Mana residual before entering an immediate Stun finalization');
  assert.deepEqual(actor, before,
    'rejected Stun skip must not tick Poison against the Mana shield, set the owner-start marker, or consume Stun');
}

// The default-policy Stun preflight must use the descriptor-only shield
// ledger snapshot. Neither the root shield fields nor the nested Mana layer may
// be read through caller-owned Proxy getters before the residual rejection.
{
  const actor = freshManaResidualExpiryOwner('mana-residual-native-stun-proxy');
  const actorId = actor.id;
  api.effects.addPoison(actor, 1);
  actor.stunTurns = 1;
  const before = structuredClone(actor);
  const originalLayer = Object.getOwnPropertyDescriptor(actor, 'manaShieldLayer');
  let shieldGetCalls = 0;
  const hostileLayer = new Proxy(originalLayer.value, {
    get(target, key, receiver) {
      if (key === 'remaining' || key === 'grantedTotal' || key === 'turnsRemaining') {
        shieldGetCalls += 1;
        throw new Error('Mana Shield nested values must be read through own descriptors');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  Object.defineProperty(actor, 'manaShieldLayer', { ...originalLayer, value: hostileLayer });
  const hostileActor = new Proxy(actor, {
    get(target, key, receiver) {
      if (key === 'id' || key === 'shield'
          || key === 'manaShieldLayer' || key === 'manaShieldTurns') {
        shieldGetCalls += 1;
        throw new Error('Native owner-turn shield preflight must not use caller-owned [[Get]]');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  let failure = null;
  try {
    createNativeTurnLifecycle().prepareActorTurn([hostileActor], actorId);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(actor, 'manaShieldLayer', originalLayer);
  }
  assert.equal(shieldGetCalls, 0,
    'descriptor-only Native Stun preflight must not dispatch root or nested Mana Shield getters');
  assert.ok(failure && failure.code === 'STRATEGY_MANA_SHIELD_RESIDUAL_EXPIRY_UNRESOLVED');
  assert.equal(failure.manaShieldRemaining, 31);
  assert.deepEqual(actor, before,
    'Proxy-backed unresolved residual rejection must leave Poison, Stun, shield and phase state unchanged');
}


 // A changing descriptor Proxy must not splice a later aggregate shield
 // value into the already-captured source snapshot. The shield-ledger validator
 // rechecks its original own-data read set before the Native turn proceeds.
 {
   const actor = freshManaResidualExpiryOwner('mana-residual-native-stun-descriptor-drift');
   const actorId = actor.id;
   api.effects.addPoison(actor, 1);
   actor.stunTurns = 1;
   const before = structuredClone(actor);
   let shieldDescriptorReads = 0;
   let shieldGetCalls = 0;
   const driftingActor = new Proxy(actor, {
     get(target, key, receiver) {
       if (key === 'id' || key === 'shield'
           || key === 'manaShieldLayer' || key === 'manaShieldTurns') {
         shieldGetCalls += 1;
         throw new Error('Native owner-turn shield preflight must not use caller-owned [[Get]]');
       }
       return Reflect.get(target, key, receiver);
     },
     getOwnPropertyDescriptor(target, key) {
       const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
       if (key !== 'shield' || !descriptor
           || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return descriptor;
       shieldDescriptorReads += 1;
       return shieldDescriptorReads === 1
         ? descriptor : { ...descriptor, value: descriptor.value + 1000 };
     }
   });
   let failure = null;
   try {
     createNativeTurnLifecycle().prepareActorTurn([driftingActor], actorId);
   } catch (error) {
     failure = error;
   }
   assert.equal(shieldGetCalls, 0,
     'descriptor drift rejection must not fall back to caller-owned shield getters');
   assert.ok(shieldDescriptorReads >= 5,
     'the Native Stun boundary must recheck the complete source read set after owner-start preflights');
   assert.ok(failure && failure.code === 'NATIVE_TURN_STATUS_STATE_INVALID'
       && failure.field === 'shield',
     'a changing aggregate shield descriptor must be rejected as an inconsistent source snapshot');
   assert.deepEqual(actor, before,
     'changing shield descriptors must reject before Poison, Stun or owner-start state mutates');
 }

// A stable root descriptor must not hide a changing nested Mana row.
// Snapshot and final revalidation both use own descriptors, so this Proxy
// changes only the second own-data observation and must fail before any
// owner-start damage, phase marker or Stun consumption.
{
  const actor = freshManaResidualExpiryOwner('mana-residual-native-stun-nested-drift');
  const actorId = actor.id;
  api.effects.addPoison(actor, 1);
  actor.stunTurns = 1;
  const before = structuredClone(actor);
  const originalLayer = Object.getOwnPropertyDescriptor(actor, 'manaShieldLayer');
  let nestedRemainingDescriptorReads = 0;
  let shieldGetCalls = 0;
  const driftingLayer = new Proxy(originalLayer.value, {
    get(target, key, receiver) {
      if (key === 'remaining' || key === 'grantedTotal' || key === 'turnsRemaining') {
        shieldGetCalls += 1;
        throw new Error('Native Mana row values must be consumed from descriptor snapshots');
      }
      return Reflect.get(target, key, receiver);
    },
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key !== 'remaining' || !descriptor
          || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return descriptor;
      nestedRemainingDescriptorReads += 1;
      return nestedRemainingDescriptorReads === 1
        ? descriptor : { ...descriptor, value: descriptor.value + 1 };
    }
  });
  Object.defineProperty(actor, 'manaShieldLayer', { ...originalLayer, value: driftingLayer });
  const hostileActor = new Proxy(actor, {
    get(target, key, receiver) {
      if (key === 'id' || key === 'shield'
          || key === 'manaShieldLayer' || key === 'manaShieldTurns') {
        shieldGetCalls += 1;
        throw new Error('Native owner-turn shield snapshot must not dispatch root [[Get]]');
      }
      return Reflect.get(target, key, receiver);
    }
  });
  let failure = null;
  try {
    createNativeTurnLifecycle().prepareActorTurn([hostileActor], actorId);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(actor, 'manaShieldLayer', originalLayer);
  }
  assert.equal(shieldGetCalls, 0,
    'nested descriptor drift rejection must not fall back to root/nested caller getters');
  assert.ok(nestedRemainingDescriptorReads >= 2,
    'the shield read-set must reconfirm the nested Mana remaining descriptor');
  assert.ok(failure && failure.code === 'NATIVE_TURN_STATUS_STATE_INVALID'
      && failure.field === 'manaShieldLayer.remaining',
    'a changed nested Mana descriptor must reject as a typed source-snapshot failure');
  assert.deepEqual(actor, before,
    'nested Mana source drift must reject before Poison, Stun or owner-start state mutates');
}


 // A later root descriptor callback must not invalidate a nested Mana row
 // that was already snapshotted. The root's divineBarrierLayer descriptor is
 // observed after manaShieldLayer; that callback arms a nested Proxy which
 // reports a different remaining value during source-read-set confirmation.
 {
   const actor = freshManaResidualExpiryOwner('mana-residual-native-stun-cross-target-drift');
   const actorId = actor.id;
   api.effects.addPoison(actor, 1);
   actor.stunTurns = 1;
   const before = structuredClone(actor);
   const originalLayerDescriptor = Object.getOwnPropertyDescriptor(actor, 'manaShieldLayer');
   let laterRootCallbackCount = 0;
   let nestedDriftArmed = false;
   let nestedRemainingRechecks = 0;
   let getterCalls = 0;
   const driftingLayer = new Proxy(originalLayerDescriptor.value, {
     get(target, key, receiver) {
       if (key === 'remaining' || key === 'grantedTotal' || key === 'turnsRemaining') {
         getterCalls += 1;
         throw new Error('nested Mana fields must stay descriptor-only');
       }
       return Reflect.get(target, key, receiver);
     },
     getOwnPropertyDescriptor(target, key) {
       const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
       if (key === 'remaining' && descriptor
           && Object.prototype.hasOwnProperty.call(descriptor, 'value')
           && nestedDriftArmed) {
         nestedRemainingRechecks += 1;
         return { ...descriptor, value: descriptor.value + 1 };
       }
       return descriptor;
     }
   });
   Object.defineProperty(actor, 'manaShieldLayer', {
     ...originalLayerDescriptor, value: driftingLayer
   });
   const hostileActor = new Proxy(actor, {
     get(target, key, receiver) {
       if (key === 'id' || key === 'shield'
           || key === 'manaShieldLayer' || key === 'manaShieldTurns') {
         getterCalls += 1;
         throw new Error('root shield fields must stay descriptor-only');
       }
       return Reflect.get(target, key, receiver);
     },
     getOwnPropertyDescriptor(target, key) {
       if (key === 'divineBarrierLayer') {
         laterRootCallbackCount += 1;
         // This callback runs after the Mana row has been copied, but before
         // validateCompleteShieldLedgerState begins its final read-set passes.
         nestedDriftArmed = true;
       }
       return Reflect.getOwnPropertyDescriptor(target, key);
     }
   });
   let failure = null;
   try {
     createNativeTurnLifecycle().prepareActorTurn([hostileActor], actorId);
   } catch (error) {
     failure = error;
   } finally {
     Object.defineProperty(actor, 'manaShieldLayer', originalLayerDescriptor);
   }
   assert.ok(laterRootCallbackCount >= 1,
     'the later root descriptor callback must run after the Mana row snapshot');
   assert.ok(nestedRemainingRechecks >= 1,
     'nested Mana source descriptors must be rechecked after later root callbacks');
   assert.equal(getterCalls, 0,
     'cross-field descriptor drift must not fall back to root or nested getters');
   assert.ok(failure && failure.code === 'NATIVE_TURN_STATUS_STATE_INVALID'
       && failure.field === 'manaShieldLayer.remaining'
       && failure.reason === 'source_changed_during_snapshot',
     'a later root callback that changes an earlier nested row must fail with a typed source-snapshot error');
   assert.deepEqual(actor, before,
     'cross-field source drift must reject before Poison, Stun or owner-start state mutates');
 }

// The Native Stun-skip path finalizes the owner turn inside prepareActorTurn.
// Exercise discard semantics there, not only through the ordinary public
// finalizeActorTurn() callback.
{
  const actor = freshManaResidualExpiryOwner('mana-residual-native-stun-skip');
  actor.stunTurns = 1;
  const lifecycle = createNativeTurnLifecycle({
    manaShieldResidualExpiryPolicy: 'discard_residual'
  });
  const prepared = lifecycle.prepareActorTurn([actor], actor.id);
  assert.equal(prepared.skip, true);
  assert.equal(prepared.skipReason, 'stunned');
  assert.equal(prepared.ownerTurnFinalized, true);
  assert.equal(prepared.ownerTurnEnd.manaShieldResidualExpiryPolicy, 'discard_residual');
  assert.equal(prepared.ownerTurnEnd.manaShieldResidualExpired, 31);
  assert.equal(prepared.ownerTurnEnd.manaShieldResidualRetainedAsGeneric, 0);
  assert.equal(actor.shield, 0);
  assert.equal(actor.manaShieldLayer, null);
  assert.equal(actor.manaShieldTurns, 0);
  assert.equal(actor.stunTurns, 0);
}

// Isolate the Native immediate-finalization branch used after a lethal
// owner-start effect. The Effects seam is deliberately stubbed *after* its
// real owner-start tick so this test checks policy propagation/commit receipt,
// not whether any captured DoT can bypass an active shield or leave residual.
// That damage interaction remains unresolved and is not inferred here.
{
  const actor = freshManaResidualExpiryOwner('mana-residual-native-lethal-dot-skip');
  const nativeEffects = global.__require('src/core/effects.js');
  const originalTickStartOfOwnerTurn = nativeEffects.tickStartOfOwnerTurn;
  let tickCalls = 0;
  nativeEffects.tickStartOfOwnerTurn = function tickAndPublishLethalFixture(unit, options) {
    const events = originalTickStartOfOwnerTurn(unit, options);
    if (unit === actor) {
      tickCalls += 1;
      unit.hp = 0;
      unit.alive = false;
    }
    return events;
  };
  try {
    const lifecycle = createNativeTurnLifecycle({
      manaShieldResidualExpiryPolicy: 'retain_as_generic_shield'
    });
    const prepared = lifecycle.prepareActorTurn([actor], actor.id);
    assert.equal(tickCalls, 1);
    assert.equal(prepared.skip, true);
    assert.equal(prepared.skipReason, 'killed_by_owner_turn_dot');
    assert.equal(prepared.ownerTurnFinalized, true);
    assert.equal(prepared.ownerTurnEnd.manaShieldResidualExpiryPolicy, 'retain_as_generic_shield');
    assert.equal(prepared.ownerTurnEnd.manaShieldResidualExpired, 0);
    assert.equal(prepared.ownerTurnEnd.manaShieldResidualRetainedAsGeneric, 31);
    assert.equal(actor.hp, 0);
    assert.equal(actor.alive, false);
    assert.equal(actor.shield, 31);
    assert.equal(actor.manaShieldLayer, null);
    assert.equal(actor.manaShieldTurns, 0);
    assert.equal(api.effects.inspectShieldLedger(actor).genericRemaining, 31);
  } finally {
    nativeEffects.tickStartOfOwnerTurn = originalTickStartOfOwnerTurn;
  }
}

// The real Strategic Move consumer must abstain before ranking a legal action
// whose otherwise-resolved proc carries an unresolved Mana Shield outcome. Test
// each disposition, not only a missing core input: amount, source overlap and
// lower-regrant alternatives all affect the candidate's simulated continuation.
(async () => {
  const policy = global.__require('src/strategy/strategic_policy.js');
  for (const row of nativeManaShieldRuns) {
    await assert.rejects(policy.chooseStrategicMoveStochastic({
      state: { combatants: [row.actor, row.target] },
      actorId: row.actor.id,
      legalActions: [row.action],
      transitionAction: createNativeActionTransition(),
      maxPlies: 1,
      maxScenarios: 2,
      minimumInfoSetScenarios: 2,
      informationMode: 'full_information',
      nodeBudget: 4,
      randomSeed: 81102
    }), error => error.code === 'STRATEGY_UNRESOLVED_MECHANICS'
      && error.uncertainty.some(item => item.includes(row.expected)),
    'Strategic Move must not rank Mana Shield ' + row.name + ' disposition');
  }

  // The deterministic one-ply selector uses the Engine preview directly,
  // not Native transition. It must not turn an omitted Mana Shield outcome
  // into a ranked zero-shield candidate either.
  for (const row of nativeManaShieldRuns) {
    const decision = policy.chooseStrategicMove({
      state: { combatants: [row.actor, row.target] },
      actorId: row.actor.id,
      legalActions: [row.action],
      luckSamples: 0,
      randomSeed: 81103
    });
    assert.equal(decision.selectionStatus, 'abstained_unresolved_proc_outcomes',
      'deterministic Strategic Move must abstain for ' + row.name);
    assert.equal(decision.chosenAction, null,
      'no action may be chosen when every candidate has an unresolved proc outcome');
    assert.equal(decision.rankedActions.length, 1);
    assert.equal(decision.rankedActions[0].rankingEligible, false);
    assert.equal(decision.rankedActions[0].decisionScore, null);
    assert.ok(decision.rankedActions[0].procResolutionUncertainty.some(item => item.includes(row.expected)),
      row.name + ' must remain inspectable in deterministic candidate diagnostics');
  }

  // A rejected candidate does not make independently resolved siblings
  // disappear from diagnostics, but the unresolved member can still change
  // the winner. Keep the full exact set and abstain globally until every
  // candidate outcome is scoreable (or complete bounded worlds are supplied).
  {
    const row = nativeManaShieldRuns.find(item => item.name === 'missing-core-attack-used');
    const resolvedSibling = structuredClone(row.action);
    resolvedSibling.actionId = 'mana-shield-resolved-sibling';
    resolvedSibling.procConfig = [];
    const decision = policy.chooseStrategicMove({
      state: { combatants: [row.actor, row.target] },
      actorId: row.actor.id,
      legalActions: [row.action, resolvedSibling],
      luckSamples: 0,
      randomSeed: 81104
    });
    assert.equal(decision.selectionStatus, 'abstained_unresolved_proc_outcomes');
    assert.equal(decision.chosenAction, null,
      'an unresolved legal candidate may change the ranking, so a resolved sibling is not selected from an incomplete comparison set');
    assert.equal(decision.chosenScore, null);
    assert.equal(decision.rankedActions.length, 2);
    assert.equal(decision.rankedActions[0].rankingEligible, true);
    assert.notEqual(decision.rankedActions[0].decisionScore, null,
      'the independently resolved sibling remains scored for diagnostics');
    assert.equal(decision.rankedActions[1].rankingEligible, false);
    assert.equal(decision.rankedActions[1].decisionScore, null);
  }

  console.log('Mana Shield input support passed: amount validation, raw R246 preservation, Native and deterministic unresolved dispositions, sibling preservation, and Strategic Move abstention');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

// Each historical leaf remains in the complete raw formula and presence list;
// matching marginals do not make them typed inputs or prove same-row linkage.
const historicalFormula = {
  attack_core_used: 120,
  rate: 0.25,
  flat_bonus: 7.5
};
const payload = makePayload(historicalFormula);
const before = structuredClone(payload);
const batch = R246.extractLiveCombatStatObservationsResearch246(payload);
assert.equal(batch.attackObservations.length, 1);
const observation = batch.attackObservations[0];
assert.deepEqual(observation.rawFormula, historicalFormula);
assert.deepEqual(observation.formulaFieldsPresent, FIELDS);
assert.deepEqual(observation.actorCombatStats, { attack: {}, defense: {} });
assert.deepEqual(observation.targetCombatStats, { attack: {}, defense: {} });
assert.deepEqual(observation.exchange, {});
assert.deepEqual(observation.resolution, {});
assert.deepEqual(payload, before, 'R246 must not mutate source formula fields');

// Zero values remain present even though the pinned manifest's observed
// present-value state for these paths is nonzero numeric.
const zeroFormula = { attack_core_used: 0, rate: 0, flat_bonus: 0 };
const zero = R246.extractLiveCombatStatObservationsResearch246(makePayload(zeroFormula)).attackObservations[0];
assert.deepEqual(zero.rawFormula, zeroFormula);
assert.deepEqual(zero.formulaFieldsPresent, FIELDS);
for (const field of FIELDS) {
  assert.equal(typeof zero.rawFormula[field], 'number');
  assert.equal(zero.rawFormula[field], 0);
}

// The three fields remain generic formula metadata for non-attack rows.
const nonAttackPayload = makePayload(historicalFormula, 'status');
const nonAttackBefore = structuredClone(nonAttackPayload);
const nonAttack = R246.extractLiveCombatStatObservationsResearch246(nonAttackPayload);
assert.equal(nonAttack.attackObservations.length, 0);
assert.equal(nonAttack.logRows.length, 1);
assert.equal(nonAttack.logRows[0].hasFormula, true);
assert.deepEqual(nonAttack.logRows[0].rawDetailsSnapshot.formula, historicalFormula);
assert.deepEqual(nonAttackPayload, nonAttackBefore,
  'non-attack extraction must not mutate source formula fields');

console.log('Mana Shield input support passed: helper arithmetic/defaults/validation and three historical paths raw-preserved outside typed R246 projections');
