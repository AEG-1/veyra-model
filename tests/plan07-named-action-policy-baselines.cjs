'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');

global.__nativeRequire = require;
global.nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const SelfPlay = require('../training/pipeline/engine_selfplay_runner.js');
const Pipeline = require('../training/pipeline/engine_learning_pipeline.js');
const GameAI = require('../training/opponents/game_ai_behavior_policy_r376.js');
const Hybrid = require('../training/opponents/engine_hybrid_policy_r377.js');

const digest = value => crypto.createHash('sha256').update(String(value)).digest('hex');

{
  // Exercise the actual producer-side branch trace validator. A foreign
  // terminal event ID must be rejected even when the branch ID and final-state
  // digest are otherwise valid; otherwise candidate-local exclusion could be
  // authorized by a different branch's terminal receipt.
  const finalState = [
    { id: 'terminal-trace-ally', side: 'ally', alive: true, hp: 100 },
    { id: 'terminal-trace-enemy', side: 'enemy', alive: false, hp: 0 }
  ];
  const branchId = 'terminal-trace-producer-contract';
  const finalStateHash = SelfPlay.sha256(finalState);
  const row = {
    branchId,
    terminalEventId: branchId + ':terminal',
    finalStateHash
  };
  const validTrace = {
    branchId,
    finalState,
    events: [{
      eventId: branchId + ':terminal',
      branchId,
      type: 'terminal',
      finalStateHash,
      outcomeKnown: false,
      winnerSide: null,
      draw: null
    }]
  };
  assert.equal(
    SelfPlay.validatePrimaryActionTerminalTrace(row, validTrace).eventId,
    branchId + ':terminal'
  );
  assert.throws(() => SelfPlay.validatePrimaryActionTerminalTrace(row, {
    ...validTrace,
    events: [{
      ...validTrace.events[0],
      eventId: 'foreign-branch:terminal'
    }]
  }), error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
  'a foreign terminal event ID is rejected despite matching branch and final-state digest');
  assert.throws(() => SelfPlay.validatePrimaryActionTerminalTrace(row, {
    ...validTrace,
    events: [{ ...validTrace.events[0], type: 'status' }]
  }), error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
  'a non-terminal final event cannot authorize candidate-local exclusion');
  assert.throws(() => SelfPlay.validatePrimaryActionTerminalTrace(row, {
    ...validTrace,
    events: []
  }), error => error?.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
  'a missing final event remains a malformed branch receipt');
}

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
  const rejectedAsyncPolicy = stubDescriptor('rejected-async-baseline', () =>
    Promise.reject(new Error('synthetic rejected async selector')));
  const throwing = stubDescriptor('throwing-baseline', () => {
    const error = new Error('synthetic selector failure'); error.code = 'BASELINE_FIXTURE_FAILURE'; throw error;
  });
  const malformed = stubDescriptor('malformed-baseline', () => null);
  const results = SelfPlay.selectDecisionBaselineActions({
    policies: [outside, asyncPolicy, rejectedAsyncPolicy, throwing, malformed],
    selectorInput: selectorInput(), actionIdByHandle
  });
  assert.deepEqual(results.map(row => row.status), [
    'out_of_set', 'async_not_supported', 'async_not_supported', 'selection_failed', 'invalid_selection'
  ]);
  assert.equal(results[0].selectedActionId, null);
  assert.equal(results[0].failureCode, 'BASELINE_SELECTOR_OUTSIDE_CURRENT_CANDIDATES');
  assert.equal(results[1].failureCode, 'BASELINE_ASYNC_SELECTOR_NOT_SUPPORTED');
  assert.equal(results[2].failureCode, 'BASELINE_ASYNC_SELECTOR_NOT_SUPPORTED');
  assert.equal(results[3].failureCode, 'BASELINE_FIXTURE_FAILURE');
  assert.equal(results[4].failureCode, 'BASELINE_SELECTOR_HANDLE_INVALID');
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

// Exercise the R273 generator itself with a deterministic counterfactual
// boundary double. This verifies the independent final-roster utility audit,
// exact trace binding, and fail-closed handling of unknown/mismatched outcomes.
{
  const EngineLearning = require('../training/pipeline/engine_selfplay_learning.js');
  const fixtureState = [
    { id: 'native-ally', side: 'ally', alive: true, hp: 100, maxHP: 100 },
    { id: 'native-enemy', side: 'enemy', alive: true, hp: 100, maxHP: 100 }
  ];
  const fixtureLegalActions = [
    { actionId: 'native-slash', skill: { name: 'Slash' } },
    { actionId: 'native-judgment-bash', skill: { name: 'Judgment Bash' } }
  ];
  const fixtureCoverage = {
    actionSetCompleteness: 'complete',
    unresolvedAvailabilityGateCount: 0,
    unresolvedSkills: [],
    unresolvedNativeActions: [],
    partiallyRestrictedSkills: []
  };
  const fixtureSelectorInput = selectorInput();
  let fixtureOutcomeMode = 'normal';
  const finalRosterFor = (winnerSide, candidateIndex) => {
    const unresolvedBranch = fixtureOutcomeMode === 'simultaneous'
      || (fixtureOutcomeMode === 'one_unresolved_candidate' && candidateIndex === 1);
    if (unresolvedBranch) {
      return [
        { id: 'native-ally', side: 'ally', alive: false, hp: 0, maxHP: 100 },
        { id: 'native-enemy', side: 'enemy', alive: false, hp: 0, maxHP: 100 }
      ];
    }
    return winnerSide === 'ally'
      ? [
        { id: 'native-ally', side: 'ally', alive: true, hp: 1, maxHP: 100 },
        { id: 'native-enemy', side: 'enemy', alive: false, hp: 0, maxHP: 100 }
      ]
      : [
        { id: 'native-ally', side: 'ally', alive: false, hp: 0, maxHP: 100 },
        { id: 'native-enemy', side: 'enemy', alive: true, hp: 1, maxHP: 100 }
      ];
  };
  const fixtureCounterfactual = {
    SIMULATION_VERSION: 'r273-named-baseline-fixture-simulator-v1',
    hashJson: value => EngineLearning.digest(value),
    buildActorObservableSelectorInput({ roster, actorId, legalActions }) {
      assert.equal(String(roster[0].id), String(actorId));
      assert.equal(legalActions.length, 2);
      return structuredClone(fixtureSelectorInput);
    },
    runCounterfactualActionComparison({ scenarios, actorObservablePolicyId, actorObservablePolicyVersion,
      actorObservablePolicyConfigHash }) {
      const traces = [];
      const rows = [];
      const decisions = scenarios.map(scenario => {
        const rankedActions = [
          { actionKey: 'r273-oracle-slash', candidateIndex: 0 },
          { actionKey: 'r273-oracle-judgment-bash', candidateIndex: 1 }
        ].map(candidate => {
          const expectedWinner = candidate.candidateIndex === 0 ? 'ally' : 'enemy';
          const finalState = finalRosterFor(expectedWinner, candidate.candidateIndex);
          const branchId = `fixture:${scenario.scenarioId}:${candidate.actionKey}`;
          const finalStateHash = EngineLearning.digest(finalState);
          const unresolved = fixtureOutcomeMode === 'simultaneous'
            || (fixtureOutcomeMode === 'one_unresolved_candidate' && candidate.candidateIndex === 1);
          const primaryWinnerSide = unresolved ? null
            : (fixtureOutcomeMode === 'mismatch' && candidate.candidateIndex === 0 ? 'enemy' : expectedWinner);
          const primaryDraw = unresolved ? null : false;
          const rowOutcomeKnown = fixtureOutcomeMode === 'row_undefined_outcome_known' ? undefined
            : fixtureOutcomeMode === 'row_null_outcome_known' ? null : !unresolved;
          const rowDraw = fixtureOutcomeMode === 'row_undefined_draw' ? undefined
            : fixtureOutcomeMode === 'row_null_draw' ? null
              : fixtureOutcomeMode === 'row_non_boolean_draw' ? 0
                : fixtureOutcomeMode === 'row_contradictory_draw' ? true : primaryDraw;
          const eventOutcomeKnown = fixtureOutcomeMode === 'trace_missing_outcome_known' ? undefined : !unresolved;
          const eventDraw = fixtureOutcomeMode === 'trace_non_boolean_draw' ? 0
            : fixtureOutcomeMode === 'trace_draw_mismatch' ? true : primaryDraw;
          const traceIndex = fixtureOutcomeMode === 'missing_trace' ? 999 : traces.length;
          traces.push({
            branchId,
            finalState: structuredClone(finalState),
            events: [{
              eventId: branchId + ':terminal',
              type: 'terminal',
              finalStateHash: fixtureOutcomeMode === 'trace_hash_mismatch' && candidate.candidateIndex === 0
                ? 'f'.repeat(64) : finalStateHash,
              winnerSide: primaryWinnerSide,
              draw: eventDraw,
              outcomeKnown: eventOutcomeKnown
            }]
          });
          rows.push({
            branchId,
            terminalEventId: branchId + ':terminal',
            finalStateHash
          });
          const rankedRow = {
            ...candidate,
            branchId,
            traceIndex,
            finalStateHash,
            initialStateHash: 'r273-prepared-decision-state',
            branchTraceComplete: true,
            terminalReason: unresolved ? 'simultaneous_elimination' : 'elimination',
            winnerSide: primaryWinnerSide,
            ...(fixtureOutcomeMode === 'row_missing_draw' ? {} : { draw: rowDraw }),
            ...(fixtureOutcomeMode === 'row_missing_outcome_known' ? {} : { outcomeKnown: rowOutcomeKnown }),
            terminalUtility: unresolved ? null : (primaryWinnerSide === 'ally' ? 1 : 0)
          };
          // These fixtures model genuinely omitted summary properties, not
          // own properties whose value is undefined. R273 preserves the
          // missing-versus-malformed distinction when validating the trace.
          if (fixtureOutcomeMode === 'row_missing_draw') delete rankedRow.draw;
          if (fixtureOutcomeMode === 'row_missing_outcome_known') delete rankedRow.outcomeKnown;
          return rankedRow;
        });
        return {
          scenarioId: String(scenario.scenarioId),
          actorId: 'native-ally',
          initialStateHash: 'r273-prepared-decision-state',
          rootDecisionState: structuredClone(fixtureState),
          rootLegalActions: structuredClone(fixtureLegalActions),
          rootActionSet: {
            legalActionCount: fixtureLegalActions.length,
            completeUnderProviderContract: true,
            coverage: structuredClone(fixtureCoverage)
          },
          rankedActions
        };
      });
      return {
        metadata: {
          continuationPolicy: {
            id: actorObservablePolicyId,
            version: actorObservablePolicyVersion,
            configSha256: actorObservablePolicyConfigHash
          },
          simulationVersion: 'r273-named-baseline-fixture-simulator-v1',
          terminalUtilityEvaluator: {
            id: fixtureOutcomeMode === 'unbound_primary' ? 'unknown-evaluator' : 'r173-terminal-predicate-winner-map',
            version: '1',
            method: 'fixture terminal outcome mapping'
          }
        },
        decisions,
        traces,
        rows
      };
    }
  };
  const runnerPath = require.resolve('../training/pipeline/engine_selfplay_runner.js');
  const cachedRunner = require.cache[runnerPath];
  const originalLoader = global.__require;
  let fixtureRunner;
  let generated;
  const scenarios = [1, 2].map(seed => ({
    scenarioId: 'r273-baseline-seed-' + seed,
    sourceMatchId: 'r273-baseline-match',
    initialState: structuredClone(fixtureState),
    initialStateCluster: 'r273-baseline-root-cluster',
    initialActorId: 'native-ally',
    randomSeed: seed,
    syntheticOnly: true
  }));
  const runFixture = () => fixtureRunner.generateActionValueRows({
    scenarios,
    legalActionsProvider: () => [],
    legalActionProviderId: 'r273-fixture-legal-provider',
    legalActionProviderConfigHash: digest('r273-fixture-legal-provider'),
    opponentPolicy: () => 'candidate:0',
    opponentPolicyId: 'r273-fixture-opponent',
    opponentPolicyVersion: 'v1',
    opponentPolicyConfigHash: digest('r273-fixture-opponent'),
    continuationPolicy: 'actor_observable_policy',
    actorObservablePolicy: () => 'candidate:0',
    actorObservablePolicyId: 'r273-fixture-continuation',
    actorObservablePolicyVersion: 'v1',
    actorObservablePolicyConfigHash: digest('r273-fixture-continuation'),
    actionFeatureProvider: (_observation, candidate) => ({
      candidateIndex: candidate.handle === 'candidate:1' ? 1 : 0
    }),
    decisionBaselinePolicies: [trackedGameAiDescriptor]
  });
  const beforeFactoryCalls = gameAiFactoryCalls;
  try {
    delete require.cache[runnerPath];
    global.__require = moduleId => moduleId === 'src/strategy/strategic_counterfactual_runner.js'
      ? fixtureCounterfactual : originalLoader(moduleId);
    fixtureRunner = require(runnerPath);
    generated = runFixture();
    assert.deepEqual(generated.blocked, []);
    assert.equal(generated.rows.length, 1);
    const row = generated.rows[0];
    assert.equal(row.candidateSetComplete, true);
    assert.equal(row.globalOptimalActionLabelEligible, true);
    assert.deepEqual(row.actions.map(action => action.actionId), [
      'r273-oracle-slash', 'r273-oracle-judgment-bash'
    ]);
    assert.equal(row.decisionBaselineSelections.length, 1);
    assert.equal(row.decisionBaselineSelections[0].status, 'selected');
    assert.equal(row.decisionBaselineSelections[0].selectedActionId, 'r273-oracle-judgment-bash');
    const audit = row.terminalUtilityEvaluatorAgreement;
    assert.equal(generated.metadata.schema, 'veyra.engine_selfplay_action_oracle_research274.v2');
    assert.equal(audit.schema, 'veyra.action_terminal_utility_agreement.r390.v1');
    assert.equal(audit.primaryEvaluator.id, 'r173-terminal-predicate-winner-map');
    assert.equal(audit.independentEvaluator.id, 'r273-final-roster-survivor-recount');
    assert.equal(audit.expectedComparisonCount, 4);
    assert.equal(audit.comparisonsAttempted, 4);
    assert.equal(audit.matchedCount, 4);
    assert.equal(audit.rejectedCount, 0);
    assert.equal(audit.unresolvedCount, 0);
    assert.equal(audit.comparedBranchCount, 4);
    assert.equal(audit.allBranchesAgree, true);
    assert.equal(audit.disposition, 'all_candidate_seed_branches_matched');
    assert.equal(audit.branchAudits.length, 4);
    assert.deepEqual(generated.metadata.terminalUtilityAuditSummary, {
      schema: 'veyra.action_terminal_utility_audit_summary.r390.v1',
      comparisonUnit: 'one_terminal_counterfactual_per_candidate_per_paired_scenario',
      expectedComparisonCount: 4,
      comparisonsAttempted: 4,
      matchedCount: 4,
      rejectedCount: 0,
      unresolvedCount: 0,
      rootsAccepted: 1,
      rootsRejected: 0,
      disposition: 'all_roots_terminal_utility_verified'
    });
    assert.ok(audit.branchAudits.every(branch => branch.agreement === true));
    assert.ok(audit.branchAudits.every(branch => branch.primaryUtility === branch.independentUtility));
    assert.equal(gameAiFactoryCalls, beforeFactoryCalls + 1,
      'the R273 generated root creates its own exact-identity baseline instance');

    fixtureOutcomeMode = 'simultaneous';
    const simultaneous = runFixture();
    assert.equal(simultaneous.rows.length, 0,
      'simultaneous elimination is not silently accepted as a draw');
    assert.equal(simultaneous.blocked.length, 1);
    // The initial fixture has living combatants and a real candidate root;
    // the simultaneous-elimination tuple is produced at the end of each
    // candidate/paired-seed branch. Keep those comparisons visible as
    // unresolved outcomes and exclude candidates when none remain scoreable.
    assert.equal(simultaneous.blocked[0].code, 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN');
    assert.deepEqual(simultaneous.blocked[0].terminalUtilityAudit, {
      primaryEvaluator: { id: 'r173-terminal-predicate-winner-map', version: '1' },
      independentEvaluator: { id: 'r273-final-roster-survivor-recount', version: '1' },
      expectedComparisonCount: 4,
      comparisonsAttempted: 4,
      matchedCount: 0,
      rejectedCount: 0,
      unresolvedCount: 4,
      disposition: 'root_quarantined_unresolved_outcome'
    });
    assert.equal(simultaneous.metadata.terminalUtilityAuditSummary.rootsAccepted, 0);
    assert.equal(simultaneous.metadata.terminalUtilityAuditSummary.rootsRejected, 1);
    assert.equal(simultaneous.metadata.terminalUtilityAuditSummary.unresolvedCount, 4,
      'the run summary counts unresolved candidate/scenario comparisons, not just unresolved candidates');

    // Candidate-local unknownness is allowed only when one specific
    // candidate reaches a structurally valid terminal event with the explicit
    // unknown tuple. Its scoreable sibling remains available across both
    // paired scenarios and the excluded branch receipt remains auditable.
    fixtureOutcomeMode = 'one_unresolved_candidate';
    const partial = runFixture();
    assert.equal(partial.blocked.length, 0);
    assert.equal(partial.rows.length, 1);
    const partialRow = partial.rows[0];
    assert.deepEqual(partialRow.actions.map(action => action.actionId), [
      'r273-oracle-slash'
    ]);
    assert.equal(partialRow.candidateOutcomesComplete, true);
    assert.deepEqual(partialRow.enumeratedCandidateIdentities, [
      { actionId: 'r273-oracle-slash', skillName: 'Slash' },
      { actionId: 'r273-oracle-judgment-bash', skillName: 'Judgment Bash' }
    ], 'the generator preserves exact skill/action identities for scored and excluded candidates');
    assert.equal(partialRow.candidateOutcomeScope,
      'complete_terminal_pairs_for_emitted_candidates_only');
    assert.deepEqual(partialRow.candidateOutcomeCoverage, {
      schema: 'veyra.action_candidate_outcome_coverage.r390.v1',
      enumeratedCandidateCount: 2,
      scoredCandidateCount: 1,
      excludedUnresolvedCandidateCount: 1,
      pairedScenarioCount: 2,
      emittedCandidateOutcomesComplete: true,
      allEnumeratedCandidateOutcomesComplete: false,
      globalOptimalActionLabelEligible: false,
      qualificationEligible: false
    });
    assert.equal(partialRow.globalOptimalActionLabelEligible, false);
    assert.equal(partialRow.excludedCandidateOutcomes.length, 1);
    const excluded = partialRow.excludedCandidateOutcomes[0];
    assert.equal(excluded.actionId, 'r273-oracle-judgment-bash');
    assert.equal(excluded.skillName, 'Judgment Bash');
    assert.equal(excluded.status, 'excluded_unresolved_terminal_outcome');
    assert.equal(excluded.reasonCode, 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN');
    assert.equal(excluded.unresolvedScenarioIds.length, 2);
    assert.ok(excluded.unresolvedScenarioIds.every(entry =>
      entry.terminalEventType === 'terminal'
      && entry.terminalEventId === entry.branchId + ':terminal'
      && /^[a-f0-9]{64}$/.test(entry.finalStateSha256)
      && entry.outcomeKnown === false
      && entry.winnerSide === null
      && entry.draw === null));
    assert.equal(partialRow.terminalUtilityEvaluatorAgreement.expectedComparisonCount, 4);
    assert.equal(partialRow.terminalUtilityEvaluatorAgreement.comparisonsAttempted, 4);
    assert.equal(partialRow.terminalUtilityEvaluatorAgreement.matchedCount, 2);
    assert.equal(partialRow.terminalUtilityEvaluatorAgreement.rejectedCount, 0);
    assert.equal(partialRow.terminalUtilityEvaluatorAgreement.unresolvedCount, 2);
    assert.equal(partialRow.terminalUtilityEvaluatorAgreement.allBranchesAgree, false);
    assert.equal(partialRow.terminalUtilityEvaluatorAgreement.disposition,
      'scoreable_candidate_subset_only_unresolved_candidates_excluded');
    assert.equal(partial.metadata.terminalUtilityAuditSummary.rootsAccepted, 1);
    assert.equal(partial.metadata.terminalUtilityAuditSummary.rootsRejected, 0);

    fixtureOutcomeMode = 'mismatch';
    const mismatch = runFixture();
    assert.equal(mismatch.rows.length, 0,
      'primary and independent utility evaluators must agree for every candidate/seed branch');
    assert.equal(mismatch.blocked.length, 1);
    assert.equal(mismatch.blocked[0].code, 'ACTION_ORACLE_TERMINAL_UTILITY_DISAGREEMENT');
    assert.deepEqual(mismatch.blocked[0].terminalUtilityAudit, {
      primaryEvaluator: { id: 'r173-terminal-predicate-winner-map', version: '1' },
      independentEvaluator: { id: 'r273-final-roster-survivor-recount', version: '1' },
      expectedComparisonCount: 4,
      comparisonsAttempted: 1,
      matchedCount: 0,
      rejectedCount: 1,
      unresolvedCount: 0,
      disposition: 'root_quarantined_rejected_comparison'
    });
    assert.equal(mismatch.metadata.terminalUtilityAuditSummary.rejectedCount, 1);

    fixtureOutcomeMode = 'missing_trace';
    const missingTrace = runFixture();
    assert.equal(missingTrace.rows.length, 0);
    assert.equal(missingTrace.blocked.length, 1);
    assert.equal(missingTrace.blocked[0].code, 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH');
    assert.equal(missingTrace.blocked[0].terminalUtilityAudit.expectedComparisonCount, 4);
    assert.equal(missingTrace.blocked[0].terminalUtilityAudit.comparisonsAttempted, 1);
    assert.equal(missingTrace.blocked[0].terminalUtilityAudit.rejectedCount, 1);

    fixtureOutcomeMode = 'trace_hash_mismatch';
    const traceHashMismatch = runFixture();
    assert.equal(traceHashMismatch.rows.length, 0);
    assert.equal(traceHashMismatch.blocked.length, 1);
    assert.equal(traceHashMismatch.blocked[0].code, 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH');
    assert.equal(traceHashMismatch.blocked[0].terminalUtilityAudit.expectedComparisonCount, 4);
    assert.equal(traceHashMismatch.blocked[0].terminalUtilityAudit.comparisonsAttempted, 1);
    assert.equal(traceHashMismatch.blocked[0].terminalUtilityAudit.rejectedCount, 1);

    // R173 rankedActions is a compact ranking summary. The complete primary
    // outcome tuple belongs to the bound terminal trace event; omitted duplicate
    // flags on the summary are valid, but any supplied contradictory value is not.
    for (const omittedSummaryFlagMode of [
      'row_missing_outcome_known',
      'row_missing_draw'
    ]) {
      fixtureOutcomeMode = omittedSummaryFlagMode;
      const omittedSummaryFlags = runFixture();
      assert.equal(omittedSummaryFlags.rows.length, 1, omittedSummaryFlagMode);
      assert.equal(omittedSummaryFlags.blocked.length, 0, omittedSummaryFlagMode);
      assert.equal(omittedSummaryFlags.rows[0].terminalUtilityEvaluatorAgreement.matchedCount, 4,
        'a complete primary terminal event supplies omitted duplicate summary flags');
    }

    // Malformed primary trace tuples and contradictory summary flags still
    // quarantine the root; the trace is authoritative, not a normalization
    // source for conflicting or incomplete evidence.
    for (const malformedMode of [
      'row_undefined_draw',
      'row_undefined_outcome_known',
      'row_null_draw',
      'row_null_outcome_known',
      'row_non_boolean_draw',
      'row_contradictory_draw',
      'trace_missing_outcome_known',
      'trace_non_boolean_draw',
      'trace_draw_mismatch'
    ]) {
      fixtureOutcomeMode = malformedMode;
      const malformed = runFixture();
      assert.equal(malformed.rows.length, 0, malformedMode);
      assert.equal(malformed.blocked.length, 1, malformedMode);
      assert.equal(malformed.blocked[0].code, 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH', malformedMode);
      assert.equal(malformed.blocked[0].terminalUtilityAudit.rejectedCount, 1, malformedMode);
      assert.equal(malformed.blocked[0].terminalUtilityAudit.unresolvedCount, 0, malformedMode);
    }

    fixtureOutcomeMode = 'unbound_primary';
    const unboundPrimary = runFixture();
    assert.equal(unboundPrimary.rows.length, 0);
    assert.equal(unboundPrimary.blocked.length, 1);
    assert.equal(unboundPrimary.blocked[0].code, 'ACTION_ORACLE_PRIMARY_UTILITY_EVALUATOR_UNBOUND');
    assert.equal(unboundPrimary.blocked[0].terminalUtilityAudit.expectedComparisonCount, 0);
    assert.equal(unboundPrimary.blocked[0].terminalUtilityAudit.comparisonsAttempted, 0);
    assert.equal(unboundPrimary.blocked[0].terminalUtilityAudit.rejectedCount, 0);
    assert.equal(unboundPrimary.metadata.terminalUtilityAuditSummary.rootsRejected, 1);
  } finally {
    global.__require = originalLoader;
    delete require.cache[runnerPath];
    if (cachedRunner) require.cache[runnerPath] = cachedRunner;
  }
}

// The primary terminal outcome mapper rejects unresolved/contradictory
// terminal states. A confirmed draw is only accepted when explicitly marked.
{
  const PrimaryCounterfactual = require('../src/strategy/strategic_counterfactual_runner.js');
  assert.deepEqual(PrimaryCounterfactual.resolveKnownTerminalOutcome({
    terminal: true, outcomeKnown: true, winnerSide: 'ally', draw: false, reason: 'elimination'
  }, { branchId: 'known-ally-win', actionCount: 3 }), {
    winnerSide: 'ally', draw: false, outcomeKnown: true, reason: 'elimination'
  });
  assert.deepEqual(PrimaryCounterfactual.resolveKnownTerminalOutcome({
    terminal: true, outcomeKnown: true, winnerSide: 'enemy', draw: false, reason: 'elimination'
  }, { branchId: 'known-enemy-win', actionCount: 4 }), {
    winnerSide: 'enemy', draw: false, outcomeKnown: true, reason: 'elimination'
  });
  assert.deepEqual(PrimaryCounterfactual.resolveKnownTerminalOutcome({
    terminal: true, outcomeKnown: true, winnerSide: null, draw: true, reason: 'captured_match_draw'
  }, { branchId: 'confirmed-draw', actionCount: 10 }), {
    winnerSide: 'draw', draw: true, outcomeKnown: true, reason: 'captured_match_draw'
  });
  const capturedDrawMissingWinner = {
    terminal: true, outcomeKnown: true, winnerSide: null, draw: true, reason: 'captured_match_draw'
  };
  delete capturedDrawMissingWinner.winnerSide;
  assert.throws(() => PrimaryCounterfactual.resolveKnownTerminalOutcome(
    capturedDrawMissingWinner, { branchId: 'captured-draw-missing-winner', actionCount: 10 }
  ), error => error && error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN',
  'a captured draw without an explicitly present null winnerSide must remain unknown');
  assert.throws(() => PrimaryCounterfactual.resolveKnownTerminalOutcome({
    terminal: true, outcomeKnown: false, winnerSide: null, draw: null, reason: 'simultaneous_elimination'
  }, { branchId: 'simultaneous-elimination', actionCount: 7 }),
  error => error && error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN');
  assert.throws(() => PrimaryCounterfactual.resolveKnownTerminalOutcome({
    terminal: true, outcomeKnown: true, winnerSide: null, draw: false, reason: 'unknown'
  }, { branchId: 'unknown-terminal', actionCount: 7 }),
  error => error && error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN');
  assert.throws(() => PrimaryCounterfactual.resolveKnownTerminalOutcome({
    terminal: true, outcomeKnown: true, winnerSide: 'ally', draw: true, reason: 'contradictory'
  }, { branchId: 'contradictory-terminal', actionCount: 7 }),
  error => error && error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN');
  assert.throws(() => PrimaryCounterfactual.resolveKnownTerminalOutcome({
    terminal: true, outcomeKnown: true, winnerSide: 'draw', draw: true, reason: 'simultaneous_elimination'
  }, { branchId: 'unsupported-draw-reason', actionCount: 7 }),
  error => error && error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN');
  assert.throws(() => PrimaryCounterfactual.resolveKnownTerminalOutcome({
    terminal: true, outcomeKnown: true, winnerSide: 'ally', reason: 'elimination'
  }, { branchId: 'winner-draw-flag-omitted', actionCount: 7 }),
  error => error && error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN');
  for (const draw of [undefined, null, 0, 'false']) {
    assert.throws(() => PrimaryCounterfactual.resolveKnownTerminalOutcome({
      terminal: true, outcomeKnown: true, winnerSide: 'ally', draw, reason: 'elimination'
    }, { branchId: 'winner-draw-flag-malformed', actionCount: 7 }),
    error => error && error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN');
  }

  const Effects = require('../src/core/effects.js');
  const deadCombatant = (id, side) => Effects.makeCombatant({
    id, side, class: 'Warrior', maxHP: 100, hp: 0, shield: 0, resource: 0, resourceMax: 100,
    attackCore: 1, attackEquipment: 0, petAttackContribution: 0,
    defenseCore: 0, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
    critChance: 0, critMultiplier: 1, retaliationCritChance: 0,
    retaliationCritMultiplier: 1, evadeChance: 0, armorPenBuff: 0
  });
  const simultaneousScenario = {
    scenarioId: 'r173-simultaneous-elimination-match',
    sourceMatchId: 'r173-simultaneous-elimination-source',
    sourceMatchStartedAtMs: 1000,
    sourceMatchFinalAtMs: 1000,
    scenarioStartedAtMs: 1000,
    randomSeed: 0,
    syntheticOnly: true,
    initialActorId: 'ally-dead',
    initiativeOrder: ['ally-dead', 'enemy-dead'],
    initialState: [
      deadCombatant('ally-dead', 'ally'),
      deadCombatant('enemy-dead', 'enemy')
    ]
  };
  assert.throws(() => PrimaryCounterfactual.runEngineSelfPlayMatch({
    scenario: simultaneousScenario,
    policies: {
      ally: { id: 'r173-simultaneous-ally', version: 'v1', configSha256: 'a'.repeat(64), selectAction: () => 'candidate:0' },
      enemy: { id: 'r173-simultaneous-enemy', version: 'v1', configSha256: 'b'.repeat(64), selectAction: () => 'candidate:0' }
    },
    legalActionsProvider: () => [],
    legalActionProviderId: 'r173-simultaneous-legal-provider',
    legalActionProviderConfigHash: 'c'.repeat(64)
  }), error => error && error.code === 'COUNTERFACTUAL_TERMINAL_OUTCOME_UNKNOWN');
}

// Exercise the maintained R390 scheduled action-oracle validator and result
// row. The deterministic callback supplies the same observation/candidates
// for two branch seeds and records every exact native-provider root audit.
{
  const EngineLearning = require('../training/pipeline/engine_selfplay_learning.js');
  const initialState = [
    { id: 'native-ally', side: 'ally', alive: true, hp: 100, maxHP: 100, position: 1, slot: 1 },
    { id: 'native-enemy', side: 'enemy', alive: true, hp: 100, maxHP: 100, position: 1, slot: 1 }
  ];
  const nativeActions = [
    { actionId: 'native-slash', actorId: 'native-ally', skill: { name: 'Slash' } },
    { actionId: 'native-judgment-bash', actorId: 'native-ally', skill: { name: 'Judgment Bash' } }
  ];
  const nativeCoverage = {
    actionSetCompleteness: 'complete',
    unresolvedAvailabilityGateCount: 0,
    unresolvedSkills: [],
    unresolvedNativeActions: [],
    partiallyRestrictedSkills: [],
    excludedSkills: []
  };
  const providerId = 'r390-fixture-native-provider';
  const providerConfigSha256 = digest(providerId);
  let nativeProviderCallCount = 0;
  let nativeActionsForCall = () => nativeActions;
  const nativeProvider = () => ({
    complete: true,
    actions: structuredClone(nativeActionsForCall(nativeProviderCallCount++)),
    coverage: structuredClone(nativeCoverage)
  });
  nativeProvider.describe = () => ({
    source: 'native_catalog_provider_to_r351_scheduled_provider_adapter',
    id: providerId,
    configSha256: providerConfigSha256
  });
  const baselineContinuation = {
    id: 'r390-fixture-continuation',
    version: 'v1',
    configSha256: digest('r390-fixture-continuation'),
    selectAction: () => 'candidate:0'
  };
  const baselineOpponent = {
    id: 'r390-fixture-opponent',
    version: 'v1',
    configSha256: digest('r390-fixture-opponent'),
    selectAction: () => 'candidate:0'
  };
  const candidates = selectorInput().candidates;
  const observation = {
    ...selectorInput().observation,
    turn: {
      scheduler: {
        schema: 'veyra_cycle_frozen_scheduler_observation_v1',
        phase: 'action_decision',
        cycle: 1
      }
    }
  };
  const scheduler = observation.turn.scheduler;
  const observationSha256 = EngineLearning.digest(observation);
  const candidateSetSha256 = EngineLearning.digest(candidates);
  const scheduledCounterfactualRunner = ({ scenario, legalActionsProvider }) => {
    for (let index = 0; index < candidates.length + 1; index++) {
      legalActionsProvider(initialState, scenario.initialActorId, {
        branchId: String(scenario.scenarioId) + ':root-audit-' + index
      });
    }
    return {
      metadata: {
        schedulerMode: 'cycle_frozen',
        deterministicNoLuck: true,
        syntheticOnly: true,
        preparedRootObservationSha256: observationSha256,
        preparedRootCandidateSetSha256: candidateSetSha256,
        schedulerContextSha256: EngineLearning.digest(scheduler)
      },
      root: {
        observation: structuredClone(observation),
        candidates: structuredClone(candidates),
        observationSha256,
        candidateSetSha256
      },
      outcomes: candidates.map((candidate, candidateIndex) => ({
        candidateIndex,
        candidateHandle: candidate.handle,
        complete: true,
        terminal: true,
        forcedAtRoot: true,
        terminalUtility: candidateIndex === 0 ? 10 : 5,
        branchId: String(scenario.scenarioId) + ':forced:' + candidateIndex,
        finalStateSha256: EngineLearning.digest({
          scenarioId: scenario.scenarioId,
          candidateIndex,
          terminal: true
        })
      }))
    };
  };
  const scenarios = [1001, 1002].map(randomSeed => ({
    scenarioId: 'r390-baseline-seed-' + randomSeed,
    sourceMatchId: 'r390-baseline-match',
    initialState: structuredClone(initialState),
    initialStateCluster: 'r390-baseline-root-cluster',
    initialActorId: 'native-ally',
    initiativeOrder: ['native-ally', 'native-enemy'],
    randomSeed,
    syntheticOnly: true
  }));
  const beforeFactoryCalls = gameAiFactoryCalls;
  const runScheduledBaseline = actionFactory => {
    nativeProviderCallCount = 0;
    nativeActionsForCall = actionFactory || (() => nativeActions);
    return Pipeline.runScheduledActionOracleR390({
      scenarios,
      legalActionsProvider: nativeProvider,
      legalActionProviderId: providerId,
      legalActionProviderConfigHash: providerConfigSha256,
      continuation: baselineContinuation,
      gameManaged: baselineOpponent,
      actionFeatureProvider: (_rootObservation, candidate) => ({
        candidateIndex: candidate.handle === 'candidate:1' ? 1 : 0
      }),
      options: {},
      scheduledCounterfactualRunner,
      decisionBaselinePolicies: [trackedGameAiDescriptor]
    });
  };
  const generated = runScheduledBaseline();
  assert.deepEqual(generated.blocked, []);
  assert.equal(generated.rows.length, 1);
  const row = generated.rows[0];
  assert.equal(row.candidateSetComplete, true);
  assert.equal(row.globalOptimalActionLabelEligible, true);
  assert.deepEqual(row.actions.map(action => action.actionId), ['native-slash', 'native-judgment-bash']);
  assert.equal(row.decisionBaselineSelections.length, 1);
  assert.equal(row.decisionBaselineSelections[0].status, 'selected');
  assert.equal(row.decisionBaselineSelections[0].selectedActionId, 'native-judgment-bash');
  const report = Pipeline.evaluateDecisionBaselines(generated.rows, [trackedGameAiDescriptor]);
  assert.equal(report.length, 1);
  assert.equal(report[0].rootCount, 1);
  assert.equal(report[0].top1.rate, 0);
  assert.equal(report[0].normalizedRegret.mean, 1);
  assert.equal(gameAiFactoryCalls, beforeFactoryCalls + 1,
    'the R390 generated root creates its own exact-identity baseline instance');

  assert.equal(runScheduledBaseline(() => [
    { ...nativeActions[0], actionId: '' }, nativeActions[1]
  ]).blocked[0]?.code, 'R390_NATIVE_ACTION_ID_INVALID',
  'missing native IDs fail closed rather than using selector-local handles');
  assert.equal(runScheduledBaseline(() => [
    nativeActions[0], { ...nativeActions[1], actionId: 'native-slash' }
  ]).blocked[0]?.code, 'R390_NATIVE_ACTION_ID_DUPLICATE',
  'duplicate native IDs cannot create an ambiguous selector mapping');
  assert.equal(runScheduledBaseline(callIndex => callIndex === 1
    ? [{ ...nativeActions[0], actionId: 'native-slash-forced' }, nativeActions[1]]
    : nativeActions).blocked[0]?.code, 'R390_NATIVE_ACTION_ID_MAPPING_MISMATCH',
  'native IDs remain stable and ordered across capture and forced-action root audits');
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
