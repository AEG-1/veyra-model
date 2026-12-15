'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Engine = global.__require('src/core/engine.js');
const { createNativeActionTransition } = global.__require('src/core/native_transition.js');
const { RandomStream: NativeRandomStream } = global.__require('src/core/random_triggers.js');
const RuntimeRandomStream = api.triggers.RandomStream;

function fighter(id, side) {
  const unit = api.effects.makeCombatant({
    id, side, class: 'Warrior', maxHP: 100000, hp: 100000,
    shield: 0, resource: 0, resourceMax: 100,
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

const unknownTriggerCases = [
  {
    name: 'Keraunion thunder chain estimate',
    effect: 'keraunion_thunder_chain',
    chance: 0.3,
    reason: 'estimate_only_do_not_sample'
  },
  {
    name: 'Palladion reflection',
    effect: 'palladion_reflection',
    chance: 0.3,
    reason: 'trigger_eligibility_unknown'
  },
  {
    name: 'Mirror Aegis counter',
    effect: 'mirror_aegis_counter',
    chance: 0.3,
    reason: 'trigger_eligibility_unknown'
  },
  {
    name: 'Varkhoryn crit curse',
    effect: 'varkhoryn_crit_curse',
    chance: 0.3,
    reason: 'trigger_eligibility_unknown'
  },
  {
    name: 'Mana Shield actor trigger profile required',
    effect: 'mana_shield',
    chance: 1,
    reason: 'actor_trigger_profile_required_no_sample',
    payload: { coreAttackUsed: 120, rate: 0.25, flatBonus: 1 }
  }
];

function runDirect(procConfig, eventKey, prepare = null) {
  const attacker = fighter('no-sample-attacker', 'ally');
  const defender = fighter('no-sample-defender', 'enemy');
  if (typeof prepare === 'function') prepare(attacker, defender);
  const result = api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Slash' }, eventKey,
    rng: new RuntimeRandomStream(81014),
    procConfig, combatants: [attacker, defender],
    resourceTransition: null, riderOutcomes: {}
  });
  return { attacker, defender, result };
}

// The actual Engine entry point must not call RandomStream.next for any of the
// unknown/estimate-only/profile-required effects, even when a numeric chance is
// supplied. Their trigger, amount and recipient all remain unresolved.
for (const row of unknownTriggerCases) {
  const baseline = runDirect([], 'no-sample:' + row.effect);
  let draws = 0;
  const originalNext = RuntimeRandomStream.prototype.next;
  RuntimeRandomStream.prototype.next = function countedNext() {
    draws += 1;
    return originalNext.call(this);
  };
  let actual;
  try {
    actual = runDirect([{
      name: row.name,
      effect: row.effect,
      chance: row.chance,
      ...(row.payload || {})
    }], 'no-sample:' + row.effect);
  } finally {
    RuntimeRandomStream.prototype.next = originalNext;
  }

  assert.equal(draws, 0, row.effect + ' must not consume a trigger draw');
  assert.deepEqual([actual.attacker, actual.defender], [baseline.attacker, baseline.defender],
    row.effect + ' must not mutate combatants without an event-bound trigger');
  assert.equal(actual.result.procs.length, 1);
  const proc = actual.result.procs[0];
  assert.equal(proc.status, 'unknown_probability');
  assert.equal(proc.triggered, null);
  assert.equal(proc.reason, row.reason);
  assert.equal(Object.hasOwn(proc, 'probability'), false,
    row.effect + ' must not echo a caller chance as an accepted probability');
  assert.equal(proc.recipientId, null,
    row.effect + ' must not invent a proc recipient');
  assert.deepEqual(proc.applied, {
    status: 'trigger_eligibility_unknown_no_sample',
    reason: row.reason,
    sampled: false
  });
  assert.ok(actual.result.uncertainty.includes(row.name),
    row.effect + ' must remain visible in Engine uncertainty');
}

// A normal source-configured proc retains the existing deterministic path.
{
  const { defender, result } = runDirect([{
    name: 'explicit Poison',
    effect: 'poison',
    chance: 1,
    duration: 2
  }], 'no-sample:ordinary-poison');
  assert.equal(result.procs[0].triggered, true);
  assert.equal(result.procs[0].applied.status, 'applied',
    'the maintained Engine marks a successful Poison application with an explicit resolved status');
  assert.equal(result.procs[0].applied.turns, 2);
  assert.deepEqual(Engine.collectProcResolutionUncertainty(result.procs), [],
    'an explicitly applied Poison proc remains scoreable under the fail-closed shared status contract');
  assert.equal(defender.poisonTurns, 2);
}

// Confirmed triggers can also be known not to apply for two exact Engine
// reasons: the attack was evaded, or the selected recipient is no longer alive
// after the exchange. These are explicit outcomes, not missing applied payloads.
const knownNoApplicationCases = [
  {
    name: 'evaded',
    expected: 'not_applied_evaded',
    prepare(_attacker, defender) {
      defender.class = 'Assassin';
      defender.evadeChance = 1;
    },
    verify(result, defender) {
      assert.equal(result.damage.evasion.triggered, true);
      assert.equal(defender.alive, true);
    }
  },
  {
    name: 'recipient-unavailable',
    expected: 'not_applied_recipient_unavailable',
    prepare(attacker, defender) {
      attacker.attackCore = 100000;
      defender.hp = 1;
      defender.alive = true;
    },
    verify(result, defender) {
      assert.equal(result.damage.target.killed, true);
      assert.equal(defender.alive, false);
    }
  }
];

function createKnownNoApplicationAction(actor, target, name) {
  return {
    actionId: 'known-no-application-' + name,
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
      name: 'Poison ' + name,
      effect: 'poison',
      chance: 1,
      duration: 2
    }],
    riderOutcomes: {}
  };
}

for (const row of knownNoApplicationCases) {
  const direct = runDirect([{
    name: 'Poison ' + row.name,
    effect: 'poison',
    chance: 1,
    duration: 2
  }], 'known-no-application-direct:' + row.name, row.prepare);
  row.verify(direct.result, direct.defender);
  assert.equal(direct.result.procs[0].triggered, true);
  assert.equal(direct.result.procs[0].applied.status, row.expected);
  assert.equal(direct.defender.poisonTurns, 0);
  assert.deepEqual(Engine.collectProcResolutionUncertainty(direct.result.procs), [],
    row.name + ' is a typed, known non-application rather than unresolved mechanics');

  // Exercise the same Engine outcome through Native's public event projection.
  const nativeActor = fighter('known-no-application-native-actor-' + row.name, 'ally');
  const nativeTarget = fighter('known-no-application-native-target-' + row.name, 'enemy');
  row.prepare(nativeActor, nativeTarget);
  const nativeAction = createKnownNoApplicationAction(nativeActor, nativeTarget, row.name);
  const transition = createNativeActionTransition({
    publicEventProjector: ({ result }) => [{ procResults: structuredClone(result.procs) }]
  });
  const nativeResult = transition([nativeActor, nativeTarget], nativeAction, {
    rng: new NativeRandomStream(81017),
    eventKey: nativeAction.actionId
  });
  const nativeProc = nativeResult.events[0].procResults[0];
  assert.equal(nativeProc.triggered, true);
  assert.equal(nativeProc.applied.status, row.expected);
  assert.equal(nativeResult.uncertainty.some(item => item.includes('proc resolution')), false,
    row.name + ' must not create false Native proc uncertainty');

  // Deterministic one-ply Strategic Move uses the direct Engine preview and
  // must keep this completely resolved action rankable as well.
  const policyActor = fighter('known-no-application-policy-actor-' + row.name, 'ally');
  const policyTarget = fighter('known-no-application-policy-target-' + row.name, 'enemy');
  row.prepare(policyActor, policyTarget);
  const policyAction = createKnownNoApplicationAction(policyActor, policyTarget, row.name);
  const policy = global.__require('src/strategy/strategic_policy.js');
  const decision = policy.chooseStrategicMove({
    state: { combatants: [policyActor, policyTarget] },
    actorId: policyActor.id,
    legalActions: [policyAction],
    luckSamples: 0,
    randomSeed: 81018
  });
  assert.ok(decision.chosenAction,
    row.name + ' remains eligible for deterministic Strategic Move ranking');
  assert.equal(decision.selectionStatus, 'ranked');
  assert.equal(decision.rankedActions[0].rankingEligible, true);
  assert.equal(decision.rankedActions[0].procResolutionUncertainty.length, 0);
}

// The native strategy transition must carry the unresolved result into its
// decision uncertainty ledger rather than price it as a harmless no-op.
{
  const actor = fighter('native-no-sample-actor', 'ally');
  const target = fighter('native-no-sample-target', 'enemy');
  const transition = createNativeActionTransition({
    publicEventProjector: ({ result }) => [{ procResults: structuredClone(result.procs) }]
  });
  const action = {
    actionId: 'native-no-sample-keraunion',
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
      name: 'Keraunion estimate-only',
      effect: 'keraunion_thunder_chain',
      chance: 0.3
    }],
    riderOutcomes: {}
  };
  const result = transition([actor, target], action, {
    rng: new NativeRandomStream(81015),
    eventKey: action.actionId
  });
  assert.ok(result.uncertainty.some(item =>
    item === 'Keraunion estimate-only'),
  'native transition must preserve the Engine trigger label in decision uncertainty');
  assert.ok(result.uncertainty.some(item =>
    item.includes('keraunion_thunder_chain')
    && item.includes('trigger_eligibility_unknown_no_sample')),
  'native transition must preserve the explicit non-sampled disposition keyed by effect');
  assert.equal(result.events[0].procResults[0].recipientId, null);
}

(async () => {
  // The exported strategy consumer rejects native unresolved mechanics before
  // it scores or ranks even a single candidate.
  const policy = global.__require('src/strategy/strategic_policy.js');
  const actor = fighter('policy-no-sample-actor', 'ally');
  const target = fighter('policy-no-sample-target', 'enemy');
  const action = {
    actionId: 'policy-no-sample-keraunion',
    actorId: actor.id,
    targetId: target.id,
    targetIds: [],
    skill: { name: 'Slash', kind: 'atk', cost: 0, ultimate: false },
    turnBonus: 1,
    tokenTransition: {
      cost: 0, gain: 0, max: 10,
      costPhase: 'before_action', gainPhase: 'after_action',
      gainOnlyIfActorAlive: false
    },
    resourceTransition: null,
    procCatalogComplete: true,
    procConfig: [{
      name: 'Keraunion estimate-only',
      effect: 'keraunion_thunder_chain',
      chance: 0.3
    }],
    riderOutcomes: {}
  };
  await assert.rejects(policy.chooseStrategicMoveStochastic({
    state: { combatants: [actor, target] },
    actorId: actor.id,
    legalActions: [action],
    transitionAction: createNativeActionTransition(),
    maxPlies: 1,
    maxScenarios: 2,
    minimumInfoSetScenarios: 2,
    informationMode: 'full_information',
    nodeBudget: 4,
    randomSeed: 81016
  }), error => error.code === 'STRATEGY_UNRESOLVED_MECHANICS'
    && error.uncertainty.some(item => item === 'Keraunion estimate-only')
    && error.uncertainty.some(item => item.includes('trigger_eligibility_unknown_no_sample')),
  'strategic move policy must abstain rather than rank an action with an unknown trigger');
  console.log('Unknown-trigger proc policy passed: Keraunion, Palladion, Mirror Aegis, Varkhoryn and profile-required Mana Shield never sample caller chances, mutate combatants or invent recipients; Native carries unresolved state and Strategic Move refuses to rank it.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
