'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');

global.__nativeRequire = require;
global.nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const SelfPlay = require('../training/pipeline/engine_selfplay_runner_research273.js');
const Pipeline = require('../training/pipeline/engine_learning_pipeline.js');
const GameAI = require('../training/opponents/game_ai_behavior_policy_r376.js');
const Hybrid = require('../training/opponents/engine_hybrid_policy_r377.js');

const digest = value => crypto.createHash('sha256').update(String(value)).digest('hex');

function selectorInput(actorRef = 'self:1') {
  return {
    schema: 'r266_actor_observable_selector_input_v1',
    observation: {
      schema: 'veyra_decision_observation_v1',
      perspective: { actorRef },
      units: [{ ref: actorRef, side: 'self', public: { alive: true, hp: 100, maxHP: 100, shield: 0 } }]
    },
    candidates: [
      { handle: 'candidate:0', skill: 'Slash', kind: 'skill' },
      { handle: 'candidate:1', skill: 'Judgment Bash', kind: 'skill' }
    ]
  };
}
const actionIdByHandle = new Map([
  ['candidate:0', 'oracle-action-slash'],
  ['candidate:1', 'oracle-action-judgment-bash']
]);
function gameAiFactory({ id, skill }) {
  return () => GameAI.createGameAiBehaviorPolicy({
    id, version: 'r376-baseline-test-v1', seed: 376,
    defaultProfile: { rotationSlots: [skill] }
  });
}
function descriptorFor(factory) {
  const sample = factory();
  return { id: sample.id, version: sample.version, configSha256: sample.configSha256, createPolicy: factory };
}
function stubDescriptor(id, selectAction) {
  const version = 'baseline-stub-v1', configSha256 = digest(id + ':' + version);
  return { id, version, configSha256, createPolicy: () => ({ id, version, configSha256, selectAction }) };
}

// Validate the R273 baseline argument before any simulator execution. This
// regression also protects the generator's public parameter binding.
assert.throws(() => SelfPlay.generateActionValueRows({
  scenarios: [
    { scenarioId: 'parameter-binding-a', initialState: [], initialStateCluster: 'parameter-binding-root' },
    { scenarioId: 'parameter-binding-b', initialState: [], initialStateCluster: 'parameter-binding-root' }
  ],
  actionFeatureProvider: () => ({ feature: 1 }),
  continuationPolicy: 'actor_observable_policy',
  actorObservablePolicy: () => 'candidate:0',
  actorObservablePolicyId: 'parameter-binding-policy',
  actorObservablePolicyVersion: 'v1',
  actorObservablePolicyConfigHash: digest('parameter-binding-policy-config'),
  decisionBaselinePolicies: 'not-an-array'
}), /decisionBaselinePolicies must be an array/);

const gameAiCreate = gameAiFactory({ id: 'r376-baseline-test', skill: 'Judgment Bash' });
const gameAiDescriptor = descriptorFor(gameAiCreate);
let gameAiFactoryCalls = 0;
const trackedGameAiDescriptor = {
  ...gameAiDescriptor,
  createPolicy: () => { gameAiFactoryCalls++; return gameAiCreate(); }
};
{
  const input = selectorInput(), before = structuredClone(input);
  const selected = SelfPlay.selectDecisionBaselineActions({
    policies: [trackedGameAiDescriptor], selectorInput: input, actionIdByHandle
  });
  assert.equal(selected.length, 1);
  assert.equal(selected[0].status, 'selected');
  assert.equal(selected[0].selectedActionId, 'oracle-action-judgment-bash');
  assert.deepEqual(input, before, 'a selector receives a deep clone, not the shared oracle observation');
  assert.equal(gameAiFactoryCalls, 1);
  const again = SelfPlay.selectDecisionBaselineActions({
    policies: [trackedGameAiDescriptor], selectorInput: input, actionIdByHandle
  });
  assert.equal(again[0].status, 'selected');
  assert.equal(gameAiFactoryCalls, 2, 'stateful R376 is recreated for every decision root');
}
{
  const enginePolicy = GameAI.createGameAiBehaviorPolicy({
    id: 'r377-engine-actor-r376', version: 'r376-engine-component-test-v1',
    seed: 377, defaultProfile: { rotationSlots: ['Judgment Bash'] }
  });
  const gameManagedPolicy = GameAI.createGameAiBehaviorPolicy({
    id: 'r377-teammate-r376', version: 'r376-teammate-component-test-v1',
    seed: 378, defaultProfile: { rotationSlots: ['Slash'] }
  });
  const hybridFactory = () => Hybrid.createEnginePlusGameManagedSidePolicy({
    id: 'r377-hybrid-baseline-test', version: Hybrid.POLICY_VERSION,
    engineActorRef: 'self:1', rosterSize: 5,
    enginePolicy: GameAI.createGameAiBehaviorPolicy({
      id: enginePolicy.id, version: enginePolicy.version, seed: 377,
      defaultProfile: { rotationSlots: ['Judgment Bash'] }
    }),
    gameManagedPolicy: GameAI.createGameAiBehaviorPolicy({
      id: gameManagedPolicy.id, version: gameManagedPolicy.version, seed: 378,
      defaultProfile: { rotationSlots: ['Slash'] }
    })
  });
  const descriptor = descriptorFor(hybridFactory);
  const rootSelection = SelfPlay.selectDecisionBaselineActions({
    policies: [descriptor], selectorInput: selectorInput('self:1'), actionIdByHandle
  });
  assert.equal(rootSelection[0].status, 'selected');
  assert.equal(rootSelection[0].selectedActionId, 'oracle-action-judgment-bash',
    'the designated Engine actor is evaluated on the same action root');
  const hybrid = hybridFactory();
  assert.equal(hybrid.selectAction(selectorInput('self:2')), 'candidate:0',
    'the R377 hybrid routes other same-side actors to its independent R376 game-managed teammate policy');
}
{
  const outside = stubDescriptor('outside-baseline', () => 'candidate:99');
  const asyncPolicy = stubDescriptor('async-baseline', () => Promise.resolve('candidate:0'));
  const throwing = stubDescriptor('throwing-baseline', () => {
    const error = new Error('synthetic selector failure'); error.code = 'BASELINE_FIXTURE_FAILURE'; throw error;
  });
  const malformed = stubDescriptor('malformed-baseline', () => null);
  const results = SelfPlay.selectDecisionBaselineActions({
    policies: [outside, asyncPolicy, throwing, malformed],
    selectorInput: selectorInput(), actionIdByHandle
  });
  assert.deepEqual(results.map(row => row.status), ['out_of_set', 'async_not_supported', 'selection_failed', 'invalid_selection']);
  assert.equal(results[0].selectedActionId, null);
  assert.equal(results[0].failureCode, 'BASELINE_SELECTOR_OUTSIDE_CURRENT_CANDIDATES');
  assert.equal(results[1].failureCode, 'BASELINE_ASYNC_SELECTOR_NOT_SUPPORTED');
  assert.equal(results[2].failureCode, 'BASELINE_FIXTURE_FAILURE');
  assert.equal(results[3].failureCode, 'BASELINE_SELECTOR_HANDLE_INVALID');
  const mismatch = {
    ...outside,
    createPolicy: () => ({
      id: 'different-policy-id', version: outside.version, configSha256: outside.configSha256,
      selectAction: () => 'candidate:0'
    })
  };
  assert.throws(() => SelfPlay.selectDecisionBaselineActions({
    policies: [mismatch], selectorInput: selectorInput(), actionIdByHandle
  }), error => error && error.code === 'SELFPLAY_BASELINE_POLICY_IDENTITY_MISMATCH');
}
{
  const identity = {
    policyId: gameAiDescriptor.id, policyVersion: gameAiDescriptor.version,
    policyConfigSha256: gameAiDescriptor.configSha256
  };
  const selection = (status, selectedActionId = null) => ({
    ...identity, status, selectedActionId, failureCode: null
  });
  const row = (candidateSetComplete, actions, result) => ({
    candidateSetComplete, globalOptimalActionLabelEligible: candidateSetComplete,
    actions, decisionBaselineSelections: [result]
  });
  const rows = [
    row(true, [{ actionId: 'best', meanUtility: 10 }, { actionId: 'worst', meanUtility: 5 }], selection('selected', 'best')),
    row(true, [{ actionId: 'best', meanUtility: 5 }, { actionId: 'worst', meanUtility: -5 }], selection('selected', 'worst')),
    row(true, [{ actionId: 'tie-a', meanUtility: 2 }, { actionId: 'tie-b', meanUtility: 2 }], selection('selected', 'tie-b')),
    row(false, [{ actionId: 'partial', meanUtility: 99 }], selection('selected', 'partial')),
    row(true, [{ actionId: 'best', meanUtility: 1 }, { actionId: 'worst', meanUtility: 0 }], selection('out_of_set')),
    row(true, [{ actionId: 'best', meanUtility: 1 }, { actionId: 'worst', meanUtility: 0 }], selection('async_not_supported')),
    row(true, [{ actionId: 'best', meanUtility: 1 }, { actionId: 'worst', meanUtility: 0 }], selection('selection_failed'))
  ];
  const report = Pipeline.evaluateDecisionBaselines(rows, [gameAiDescriptor]);
  assert.equal(report.length, 1);
  const summary = report[0];
  assert.equal(summary.rootCount, 7);
  assert.equal(summary.candidateSetCoverage.completeRootCount, 6);
  assert.equal(summary.candidateSetCoverage.incompleteRootCount, 1);
  assert.equal(summary.candidateSetCoverage.completeRate, 6 / 7);
  assert.equal(summary.selection.attemptCount, 7);
  assert.equal(summary.selection.completeCandidateSetAttemptCount, 6);
  assert.equal(summary.selection.selectedCount, 4);
  assert.equal(summary.selection.asyncCount, 1);
  assert.equal(summary.selection.failureCount, 1);
  assert.equal(summary.selection.outOfSetCount, 1);
  assert.equal(summary.selection.illegalSelectionCount, 1);
  assert.equal(summary.selection.illegalSelectionDenominator, 4);
  assert.equal(summary.selection.illegalSelectionRate, 0.25);
  assert.equal(summary.top1.optimalCount, 2, 'utility ties count as optimal');
  assert.equal(summary.top1.sampleCount, 3);
  assert.equal(summary.top1.rate, 2 / 3);
  assert.equal(summary.absoluteRegret.sampleCount, 3);
  assert.equal(summary.absoluteRegret.mean, 10 / 3);
  assert.equal(summary.absoluteRegret.worst, 10);
  assert.equal(summary.normalizedRegret.sampleCount, 2);
  assert.equal(summary.normalizedRegret.eligibleDenominator, 2);
  assert.equal(summary.normalizedRegret.mean, 0.5);
  assert.equal(summary.normalizedRegret.p95, 0.95);
  assert.equal(summary.normalizedRegret.p99, 0.99);
  assert.equal(summary.normalizedRegret.worst, 1);
  assert.equal(summary.normalizedRegret.excludedZeroUtilityRangeRootCount, 1);
  assert.equal(summary.normalizedRegret.disposition, 'measured');

  const allFlat = Pipeline.evaluateDecisionBaselines([
    row(true, [{ actionId: 'flat-a', meanUtility: 3 }, { actionId: 'flat-b', meanUtility: 3 }], selection('selected', 'flat-a'))
  ], [gameAiDescriptor])[0];
  assert.equal(allFlat.normalizedRegret.mean, null);
  assert.equal(allFlat.normalizedRegret.p95, null);
  assert.equal(allFlat.normalizedRegret.p99, null);
  assert.equal(allFlat.normalizedRegret.worst, null);
  assert.equal(allFlat.normalizedRegret.sampleCount, 0);
  assert.equal(allFlat.normalizedRegret.excludedZeroUtilityRangeRootCount, 1);
  assert.equal(allFlat.normalizedRegret.disposition, 'non_discriminating_all_eligible_roots_have_zero_utility_range');
}
assert.deepEqual(Pipeline.evaluateDecisionBaselines([], []), []);
assert.throws(() => Pipeline.evaluateDecisionBaselines([
  {
  candidateSetComplete: true,
  globalOptimalActionLabelEligible: true,
  actions: [],
  decisionBaselineSelections: [{
    policyId: gameAiDescriptor.id,
    policyVersion: gameAiDescriptor.version,
    policyConfigSha256: gameAiDescriptor.configSha256,
    status: 'selected',
    selectedActionId: 'not-in-actions',
    failureCode: null
  }]
}
], [gameAiDescriptor]), error => error && error.code === 'SELFPLAY_BASELINE_CANDIDATE_SET_INVALID');
console.log('Plan 07 named action baselines passed: R376/R377 matched-root selection, identity isolation, out-of-set/async/failure handling, complete-set denominators, illegal-selection accounting, regret and flat-root disposition');
