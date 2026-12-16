'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const path = require('node:path');
const repositoryRoot = path.resolve(__dirname, '..');
global.__require = id => require(path.join(repositoryRoot, id));
global.__nativeRequire = require;
global.nativeRequire = require;

const LiveHypothesis = require('../src/strategy/live_hypothesis_decision.js');
const StrategicPolicy = require('../src/strategy/strategic_policy.js');
const PolicyRuntime = require('../src/strategy/policy_runtime.js');
const Effects = require('../src/core/effects.js');

const baselineState = [
  { id: 'actor', side: 'ally', position: 1, hp: 100, alive: true },
  { id: 'recipient', side: 'ally', position: 2, hp: 70, alive: true },
  { id: 'enemy', side: 'enemy', position: 1, hp: 80, alive: true }
];
const sourceCursor = {
  sinceLogId: 40,
  lastLogId: 41,
  status: 'contiguous_response_batch_only'
};
const groups = [{
  id: 'aegis-recipient-clock',
  rationale: 'A same-response cast is observed; active relation/clock is not exposed in the current roster.',
  evidenceRefs: ['live-response:7001:log:41'],
  options: [
    {
      id: 'inactive',
      assumption: 'No active protection remains at the current cursor.',
      evidenceClass: 'simulator_assumption',
      patches: [{ unitId: 'recipient', path: ['aegisProtections'], op: 'set', value: [] }]
    },
    {
      id: 'one-action',
      assumption: 'One protector-owned action remains.',
      evidenceClass: 'cross_source_inference',
      patches: [{ unitId: 'recipient', path: ['aegisProtections'], op: 'set', value: [{
        protectorId: 'actor', actionsRemaining: 1, sacredOathExtended: false, source: 'Aegis Intervention'
      }]}]
    },
    {
      id: 'two-actions',
      assumption: 'Two protector-owned actions remain.',
      evidenceClass: 'simulator_assumption',
      patches: [{ unitId: 'recipient', path: ['aegisProtections'], op: 'set', value: [{
        protectorId: 'actor', actionsRemaining: 2, sacredOathExtended: false, source: 'Aegis Intervention'
      }]}]
    }
  ]
}];

const set = LiveHypothesis.buildLiveHypothesisSet({
  matchId: 7001,
  turnNo: 4,
  actorId: 'actor',
  baselineState,
  sourceCursor,
  hypothesisGroups: groups
});
assert.equal(set.schema, 'veyra.live_mechanics_hypothesis_set.v1');
assert.equal(set.hiddenStateSet.complete, false);
assert.equal(set.hiddenStateSet.probabilitiesAssigned, false);
assert.equal(set.coverage.generatedScenarioCount, 3);
assert.equal(set.coverage.truncated, false);
assert.equal(set.scenarios.every(row => row.syntheticOnly === false && row.hypothesisOnly === true), true);
assert.equal(Object.hasOwn(baselineState[1], 'aegisProtections'), false,
  'hypothesis generation must not mutate the observed live baseline');
assert.deepEqual(set.scenarios.map(row => row.initialState.find(unit => unit.id === 'recipient').aegisProtections),
  [[], [{ protectorId: 'actor', actionsRemaining: 1, sacredOathExtended: false, source: 'Aegis Intervention' }],
    [{ protectorId: 'actor', actionsRemaining: 2, sacredOathExtended: false, source: 'Aegis Intervention' }]]);

// A custom-prototype Aegis ledger is still observed source state. It must
// not disappear during structuredClone() and then be shadowed by a hypothesis.
for (const inheritedKind of ['data', 'accessor']) {
  const sourceRoster = structuredClone(baselineState);
  const recipient = sourceRoster.find(unit => unit.id === 'recipient');
  const originalPrototype = Object.getPrototypeOf(recipient);
  const inheritedPrototype = Object.create(originalPrototype);
  let inheritedGetterCalls = 0;
  const inheritedLedger = [{
    protectorId:'actor', actionsRemaining:2, sacredOathExtended:false,
    source:'Observed inherited Aegis ledger'
  }];
  if (inheritedKind === 'data') {
    Object.defineProperty(inheritedPrototype,'aegisProtections',{
      configurable:true, enumerable:true, writable:true, value:inheritedLedger
    });
  } else {
    Object.defineProperty(inheritedPrototype,'aegisProtections',{
      configurable:true, enumerable:true,
      get() {
        inheritedGetterCalls += 1;
        return inheritedLedger;
      }
    });
  }
  Object.setPrototypeOf(recipient,inheritedPrototype);
  const originalDescriptors = Object.getOwnPropertyDescriptors(recipient);
  const originalKeys = Reflect.ownKeys(recipient);
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId:7001, turnNo:4, actorId:'actor',
    baselineState:sourceRoster, sourceCursor,
    hypothesisGroups:groups
  }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
  inheritedKind + ' custom-prototype Aegis ledger must block a synthetic replacement');
  assert.equal(inheritedGetterCalls,0,
    inheritedKind + ' inherited Aegis accessor must never execute');
  assert.strictEqual(Object.getPrototypeOf(recipient),inheritedPrototype,
    inheritedKind + ' rejection must preserve the original custom prototype');
  assert.deepEqual(Object.getOwnPropertyDescriptors(recipient),originalDescriptors,
    inheritedKind + ' rejection must preserve every own recipient descriptor');
  assert.deepEqual(Reflect.ownKeys(recipient),originalKeys,
    inheritedKind + ' rejection must preserve original recipient keys');
  assert.equal(Object.hasOwn(recipient,'aegisProtections'),false,
    inheritedKind + ' rejection must not materialize an own synthetic ledger');
}

for (const explicitLedger of [[], null]) {
  const sourceRoster = structuredClone(baselineState);
  sourceRoster.find(unit => unit.id === 'recipient').aegisProtections = explicitLedger;
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState: sourceRoster,
    sourceCursor,
    hypothesisGroups: groups
  }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
  'even an explicit empty or null source ledger must never be overwritten by a hypothesis');
}

const legalActions = [
  { actionId: 'slash', actorId: 'actor', skill: { name: 'Slash' }, kind: 'atk', targetId: 'enemy' },
  { actionId: 'power-slash', actorId: 'actor', skill: { name: 'Power Slash' }, kind: 'atk', targetId: 'enemy' }
];

// Only two explicitly supported Engine allocation policies may cross a live
// hypothesis boundary. The scorer receives the validated policy object and can
// feed it to the maintained Aegis redirect helper; this remains a conditional,
// probability-free simulator comparison, not evidence for live overkill rules.
{
  const allocationGroup = [{
    id: 'aegis-redirect-overkill-allocation',
    rationale: 'The active Aegis ledger is known; simultaneous-lethal allocation remains unresolved.',
    evidenceRefs: ['live-response:7001:log:41'],
    options: [
      {
        id: 'cap-at-each-participant-hp',
        assumption: 'Cap each participant share at its HP.',
        evidenceClass: 'simulator_assumption',
        confidenceBand: 'unrated',
        evidenceRefs: ['live-response:7001:log:41'],
        patches: [],
        simulationPolicies: { aegisOverkillPolicy: 'cap_at_each_participant_hp' }
      },
      {
        id: 'redistribute-overflow-to-other-participant',
        assumption: 'Redistribute overkill to the other participant.',
        evidenceClass: 'simulator_assumption',
        confidenceBand: 'unrated',
        evidenceRefs: ['live-response:7001:log:41'],
        patches: [],
        simulationPolicies: { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' }
      }
    ]
  }];
  const allocationSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState,
    sourceCursor,
    hypothesisGroups: allocationGroup
  });
  assert.equal(allocationSet.coverage.hypothesisGroupCount, 1);
  assert.equal(allocationSet.coverage.generatedScenarioCount, 2);
  assert.deepEqual(allocationSet.scenarios.map(row =>
    row.simulationPolicies.aegisOverkillPolicy), [
    'cap_at_each_participant_hp',
    'redistribute_overflow_to_other_participant'
  ]);
  let scoredAllocationWorlds = 0;
  const allocationOutcomes = [];
  const allocationRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: allocationSet,
    actorId: 'actor',
    legalActions,
    scoreScenario({ scenario, simulationPolicies, legalActions: candidates }) {
      scoredAllocationWorlds += 1;
      assert.deepEqual(simulationPolicies, scenario.simulationPolicies);
      assert.deepEqual(candidates, legalActions,
        'allocation-policy comparison must preserve the same verified own candidate set');
      const pair = {
        recipient: Effects.makeCombatant({
          id: 'recipient', side: 'ally', maxHP: 100,
          hp: 4, shield: 0, resource: 0, resourceMax: 100
        }),
        protector: Effects.makeCombatant({
          id: 'actor', side: 'ally', maxHP: 100,
          hp: 100, shield: 0, resource: 0, resourceMax: 100
        })
      };
      const result = Effects.applyAegisInterventionRedirect(
        pair.recipient, pair.protector, 11,
        { overkillPolicy: simulationPolicies.aegisOverkillPolicy }
      );
      allocationOutcomes.push({
        policy: simulationPolicies.aegisOverkillPolicy,
        protectorHp: pair.protector.hp,
        wastedDamage: result.wastedDamage,
        reconciled: result.reconciled,
        conserved: result.blockedTotal + result.dealtTotal + result.wastedDamage
      });
      return {
        rankedActions: candidates.map((action, index) => ({
          action, decisionScore: index === 0 ? 0.6 : 0.4
        }))
      };
    }
  });
  assert.equal(scoredAllocationWorlds, 2);
  assert.deepEqual(allocationOutcomes, [
    {
      policy: 'cap_at_each_participant_hp',
      protectorHp: 94,
      wastedDamage: 1,
      reconciled: true,
      conserved: 11
    },
    {
      policy: 'redistribute_overflow_to_other_participant',
      protectorHp: 93,
      wastedDamage: 0,
      reconciled: true,
      conserved: 11
    }
  ]);
  assert.equal(allocationRanking.candidateSetUnchangedAcrossWorlds, true);
  assert.equal(allocationRanking.probabilitiesAssigned, false);
  assert.equal(allocationRanking.recommendation.liveSubmissionAuthorized, false);

  const invalidPolicyGroup = allocationGroup.map(group => ({
    ...group,
    options: group.options.map(option => ({
      ...option,
      simulationPolicies: { aegisOverkillPolicy: 'sample_a_proc_or_invent_a_rule' }
    }))
  }));
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor', baselineState, sourceCursor,
    hypothesisGroups: invalidPolicyGroup
  }), error => error?.code === 'LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID',
  'unsupported Engine simulation policies must fail closed');

  let accessorPolicyReads = 0;
  const accessorPolicyOption = {
    id: 'accessor-policy',
    assumption: 'must reject',
    evidenceClass: 'simulator_assumption',
    evidenceRefs: ['live-response:7001:log:41'],
    patches: []
  };
  Object.defineProperty(accessorPolicyOption, 'simulationPolicies', {
    enumerable: true,
    get() {
      accessorPolicyReads += 1;
      return { aegisOverkillPolicy: 'cap_at_each_participant_hp' };
    }
  });
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState,
    sourceCursor,
    hypothesisGroups: [{ ...allocationGroup[0], options: [accessorPolicyOption, allocationGroup[0].options[1]] }]
  }), error => error?.code === 'LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID');
  assert.equal(accessorPolicyReads, 0,
    'accessor-backed simulation policies must be rejected without executing their getter');

  let forgedScenarioScorerCalls = 0;
  const forgedAllocationSet = {
    ...allocationSet,
    scenarios: allocationSet.scenarios.map(scenario => ({
      ...scenario,
      simulationPolicies: { aegisOverkillPolicy: 'unsupported_override' }
    }))
  };
  assert.throws(() => LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: forgedAllocationSet,
    actorId: 'actor',
    legalActions,
    scoreScenario() {
      forgedScenarioScorerCalls += 1;
      return { rankedActions: [] };
    }
  }), error => error?.code === 'LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID');
  assert.equal(forgedScenarioScorerCalls, 0,
    'a caller-forged scenario policy must be rejected before scorer invocation');
}

let scoredWorlds = 0;
const ranking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet: set,
  actorId: 'actor',
  legalActions,
  scoreScenario({ scenario, initialState, legalActions: candidates }) {
    scoredWorlds += 1;
    assert.deepEqual(candidates, legalActions,
      'each cloned world must receive the same current-viewer legal candidate set');
    assert.equal(initialState.find(unit => unit.id === 'actor').side, 'ally');
    const option = scenario.hypothesisTrace[0].optionId;
    const scores = option === 'inactive' ? [0.2, 0.5]
      : option === 'one-action' ? [1, 0.4] : [0.2, 0.8];
    return { rankedActions: candidates.map((action, index) => ({ action, decisionScore: scores[index] })) };
  }
});
assert.equal(scoredWorlds, 3);
assert.equal(ranking.status, 'conditional_live_analysis');
assert.equal(ranking.candidateSetUnchangedAcrossWorlds, true);
assert.equal(ranking.worldCount, 3);
assert.equal(ranking.recommendation.status, 'conditional_live_candidate_in_incomplete_hypothesis_set');
assert.equal(ranking.recommendation.candidateHandle, 'candidate:1',
  'the live robust recommendation may change when the mechanic clock hypothesis changes');
assert.equal(ranking.recommendation.liveSubmissionAuthorized, false);
assert.equal(ranking.liveSubmissionAuthorized, false);

// Direct-consumer boundary: unresolved legal candidates remain in the
// published identity set, but never cross the policy scorer callback.
{
  const healAction = {
    actionId: 'heal-unknown-outcome',
    actorId: 'actor',
    skill: { name: 'Heal' },
    kind: 'heal',
    targetId: 'recipient',
    outcomeStatus: 'unresolved',
    outcomeReasonCode: 'heal_multiplier_incomplete',
    outcomeUnresolvedInputs: ['eventTimeHealMultiplier']
  };
  const mixedActions = [...legalActions, healAction];
  let mixedWorldCalls = 0;
  const mixedRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions: mixedActions,
    scoreScenario({ legalActions: candidates }) {
      mixedWorldCalls += 1;
      assert.deepEqual(candidates, legalActions,
        'the direct scorer receives only outcome-resolvable actions, excluding Heal');
      assert.equal(candidates.some(action => action.kind === 'heal'), false);
      return {
        rankedActions: candidates.map((action, index) => ({
          action,
          decisionScore: index === 0 ? 0.6 : 0.3
        }))
      };
    }
  });
  assert.equal(mixedWorldCalls, set.scenarios.length);
  assert.equal(mixedRanking.candidateSetUnchangedAcrossWorlds, true);
  assert.equal(mixedRanking.rankedCandidates.length, mixedActions.length,
    'the result retains every original candidate identity despite scoreable filtering');
  assert.deepEqual(
    mixedRanking.rankedCandidates.map(row => row.candidateHandle).sort(),
    ['candidate:0', 'candidate:1', 'candidate:2'],
    'the direct consumer keeps a stable opaque handle for every original legal candidate');
  const unresolvedHeal = mixedRanking.rankedCandidates.find(row => row.status === 'outcome_unresolved');
  assert.equal(unresolvedHeal.candidateHandle, 'candidate:2');
  assert.equal(unresolvedHeal.scoreRange, null);
  assert.equal(unresolvedHeal.rankRange, null);
  assert.equal(unresolvedHeal.worldCount, 0);
  assert.equal(mixedRanking.recommendation.status, 'withheld_unresolved_action_outcomes');
  assert.equal(mixedRanking.recommendation.candidateHandle, null);
  assert.equal(mixedRanking.recommendation.liveSubmissionAuthorized, false);
}

{
  const allUnresolvedActions = legalActions.map((action, index) => ({
    ...action,
    outcomeStatus: 'unresolved',
    outcomeReasonCode: 'fixture_outcome_unresolved',
    outcomeUnresolvedInputs: ['fixtureUnknownInput' + String(index)]
  }));
  let allUnresolvedScorerCalls = 0;
  const allUnresolvedRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions: allUnresolvedActions,
    scoreScenario() {
      allUnresolvedScorerCalls += 1;
      throw new Error('the scorer must not run for an all-unresolved legal set');
    }
  });
  assert.equal(allUnresolvedScorerCalls, 0,
    'all-unresolved actions do not cross the generic score/simulation boundary');
  assert.equal(allUnresolvedRanking.rankedCandidates.length, allUnresolvedActions.length);
  assert.ok(allUnresolvedRanking.rankedCandidates.every(row =>
    row.status === 'outcome_unresolved' && row.scoreRange === null
      && row.rankRange === null && row.worldCount === 0));
  assert.equal(allUnresolvedRanking.recommendation.status, 'withheld_unresolved_action_outcomes');
  assert.equal(allUnresolvedRanking.recommendation.candidateHandle, null);
  assert.equal(allUnresolvedRanking.liveSubmissionAuthorized, false);
}

{
  let unsupportedStatusScorerCalls = 0;
  assert.throws(() => LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions: [
      { ...legalActions[0], outcomeStatus: 'partially_resolved' },
      legalActions[1]
    ],
    scoreScenario() {
      unsupportedStatusScorerCalls += 1;
      throw new Error('unsupported outcome status must fail before scoring');
    }
  }), /legal action has an unsupported outcome status/);
  assert.equal(unsupportedStatusScorerCalls, 0,
    'unsupported non-null outcome states fail closed before entering the scorer');
}

// A complete Cartesian product of the currently modeled groups is not a
// worst case when a known status mechanic remains unmodeled.
{
  const unmodeledSet = {
    ...set,
    coverage: {
      ...set.coverage,
      mechanicCoverageComplete: false,
      unmodeledMechanics: [{
        mechanic: 'Bleed',
        recipientId: 'recipient',
        disposition: 'unbounded_application_or_refresh_clock',
        rationale: 'A refresh may preserve a longer prior clock.',
        eventLogIds: [41],
        evidenceRefs: ['live-response:7001:log:41']
      }]
    }
  };
  const result = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: unmodeledSet,
    actorId: 'actor',
    legalActions,
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map((action, index) => ({
        action, decisionScore: index === 0 ? 0.7 : 0.3
      })) };
    }
  });
  assert.equal(result.hypothesisSet.scenarioCoverage.complete, true);
  assert.equal(result.hypothesisSet.mechanicCoverage.complete, false);
  assert.equal(result.recommendation.status, 'conditional_candidate_with_unmodeled_mechanics');
  assert.equal(result.recommendation.candidateHandle, 'candidate:0');
  assert.equal(result.recommendation.conditionalModeledScore, 0.7);
  assert.equal(result.recommendation.liveSubmissionAuthorized, false);
  assert.equal(result.rankedCandidates.every(row => row.worstCaseScore === null), true);
  assert.equal(result.rankedCandidates.every(row => Number.isFinite(row.evaluatedMinimumScore)), true);
  assert.equal(result.liveSubmissionAuthorized, false);

 
// Status-only observations retain an unchanged baseline diagnostic when no
// other hypothesis group exists. One world is not a comparison and cannot
// produce a conditional candidate or worst-case score.
{
  const diagnosticSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState,
    sourceCursor,
    hypothesisGroups: [],
    unmodeledMechanics: [{
      mechanic: 'Poison',
      recipientId: 'recipient',
      disposition: 'unbounded_application_or_refresh_clock',
      rationale: 'A refresh may preserve a longer prior clock.',
      eventLogIds: [41],
      evidenceRefs: ['live-response:7001:log:41']
    }]
  });
  assert.equal(diagnosticSet.coverage.hypothesisGroupCount, 0);
  assert.equal(diagnosticSet.coverage.generatedScenarioCount, 1);
  assert.equal(diagnosticSet.coverage.mechanicCoverageComplete, false);
  assert.equal(diagnosticSet.scenarios[0].hypothesisTrace.length, 0);
  const result = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: diagnosticSet,
    actorId: 'actor',
    legalActions,
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map((action, index) => ({
        action, decisionScore: index === 0 ? 0.8 : 0.2
      })) };
    }
  });
  assert.equal(result.worldCount, 1);
  assert.equal(result.hypothesisSet.scenarioCoverage.complete, true);
  assert.equal(result.hypothesisSet.mechanicCoverage.complete, false);
  assert.equal(result.recommendation.status, 'baseline_diagnostic_only_unmodeled_mechanics');
  assert.equal(result.recommendation.candidateHandle, null);
  assert.equal(result.rankedCandidates.every(row => row.worstCaseScore === null), true);
  assert.equal(result.liveSubmissionAuthorized, false);
}
}

assert.equal(ranking.probabilitiesAssigned, false);
assert.deepEqual(ranking.rankedCandidates.find(row => row.candidateHandle === 'candidate:0').scoreRange,
  { min: 0.2, max: 1 });

// Hypothesis alternatives are not probabilities. Two candidates can have
// equal worst-case scores but different arithmetic means across the enumerated
// worlds; that unweighted mean must not promote one candidate ahead of the
// already-verified input order or appear as a pseudo-probabilistic summary.
{
  const tiedMaximinRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions,
    scoreScenario({ scenario, legalActions: candidates }) {
      const option = scenario.hypothesisTrace[0].optionId;
      const scores = option === 'inactive' ? [0.1, 0.9]
        : option === 'one-action' ? [0.1, 0.1] : [0.1, 0.2];
      return { rankedActions: candidates.map((action, index) => ({
        action, decisionScore: scores[index]
      })) };
    }
  });
  assert.equal(tiedMaximinRanking.recommendation.status, 'withheld_maximin_tie');
  assert.equal(tiedMaximinRanking.recommendation.candidateHandle, null);
  assert.deepEqual(tiedMaximinRanking.rankedCandidates.map(row => row.candidateHandle),
    ['candidate:0', 'candidate:1'],
    'equal maximin candidates retain verified input order instead of an unweighted-mean preference');
  assert.equal(Object.hasOwn(tiedMaximinRanking.rankedCandidates[0], 'meanScore'), false);
  assert.equal(Object.hasOwn(tiedMaximinRanking.rankedCandidates[1], 'meanScore'), false);
  assert.deepEqual(tiedMaximinRanking.rankedCandidates.map(row => row.scoreRange), [
    { min: 0.1, max: 0.1 },
    { min: 0.1, max: 0.9 }
  ]);
}
assert.deepEqual(ranking.rankedCandidates.find(row => row.candidateHandle === 'candidate:1').scoreRange,
  { min: 0.4, max: 0.8 });

// Complete Cartesian coverage is mandatory for worst-case labels. A
// deterministic prefix of a larger mechanic product is not a worst-case set.
{
  const overBudgetGroups = Array.from({ length: 4 }, (_, index) => ({
    ...groups[0],
    id: 'budget-group-' + String(index)
  }));
  assert.equal(LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState,
    sourceCursor,
    hypothesisGroups: overBudgetGroups,
    maxScenarioCount: 64
  }), null, 'an 81-world product must be refused rather than truncated at 64');
  const truncatedSet = {
    ...set,
    coverage: {
      ...set.coverage,
      theoreticalScenarioCount: 4,
      truncated: true
    }
  };
  assert.throws(() => LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: truncatedSet,
    actorId: 'actor',
    legalActions,
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 1 })) };
    }
  }), error => error && error.code === 'LIVE_HYPOTHESIS_SCENARIO_COVERAGE_INCOMPLETE',
  'a caller cannot relabel a truncated prefix as worst-case coverage');
}

assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
  matchId: 7001, turnNo: 4, actorId: 'actor', baselineState, sourceCursor,
  hypothesisGroups: [{ ...groups[0], options: groups[0].options.map(row => ({
    ...row, patches: [{ unitId: 'recipient', path: ['hp'], op: 'set', value: 1 }]
  })) }]
}), error => error && error.code === 'LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED');

assert.throws(() => LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet: set, actorId: 'actor', legalActions,
  scoreScenario({ scenario, legalActions: candidates }) {
    return { rankedActions: candidates.slice(0, scenario.hypothesisTrace[0].optionId === 'inactive' ? 2 : 1)
      .map((action, index) => ({ action, decisionScore: 1 - index })) };
  }
}), /complete outcome-resolvable candidate set/);

assert.throws(() => LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet: {
    ...set,
    scenarios: set.scenarios.map((scenario, index) => ({
      ...scenario,
      initialState: scenario.initialState.map(unit => unit.id === 'actor'
        ? { ...unit, side: index === 0 ? 'ally' : 'enemy' } : unit)
    }))
  },
  actorId: 'actor',
  legalActions,
  scoreScenario({ legalActions: candidates }) {
    return { rankedActions: candidates.map(action => ({ action, decisionScore: 1 })) };
  }
}), /cannot change actor identity/);

assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
  matchId: 7001, turnNo: 4, actorId: 'actor', baselineState, sourceCursor,
  hypothesisGroups: [{ ...groups[0], options: groups[0].options.slice(0, 1) }]
}), /at least two options/);


// Poison hypotheses may set only a missing poisonTurns counter. The unchanged
// baseline remains a first-class option because an application duration is
// not evidence of the current remaining lifecycle clock.
{
  const poisonBaseline = structuredClone(baselineState);
  const poisonGroups = [{
    id: 'poison-recipient-duration',
    rationale: 'A contiguous same-response status event records the application duration, but not the current remaining Poison clock.',
    evidenceRefs: ['live-response:7001:log:41'],
    options: [
      {
        id: 'baseline-unresolved',
        assumption: 'Preserve the observed baseline unchanged while the current Poison counter is unknown.',
        evidenceClass: 'observed_context',
        patches: []
      },
      {
        id: 'expired',
        assumption: 'Simulator alternative: the event duration has elapsed before the current cursor.',
        evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'recipient', path: ['poisonTurns'], op: 'set', value: 0 }]
      },
      {
        id: 'active-at-event-duration',
        assumption: 'Simulator alternative: the event full-turn duration remains as the current counter; this is not a proven remaining clock.',
        evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'recipient', path: ['poisonTurns'], op: 'set', value: 3 }]
      }
    ]
  }];
  const poisonSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState: poisonBaseline,
    sourceCursor,
    hypothesisGroups: poisonGroups
  });
  assert.equal(poisonSet.coverage.generatedScenarioCount, 3);
  assert.equal(poisonSet.hiddenStateSet.complete, false);
  assert.equal(poisonSet.hiddenStateSet.probabilitiesAssigned, false);
  assert.deepEqual(poisonSet.scenarios.map(row => {
    const recipient = row.initialState.find(unit => unit.id === 'recipient');
    return Object.hasOwn(recipient, 'poisonTurns') ? recipient.poisonTurns : 'source-baseline-unchanged';
  }), ['source-baseline-unchanged', 0, 3]);
  assert.equal(Object.hasOwn(poisonBaseline[1], 'poisonTurns'), false,
    'Poison scenario generation must not mutate the observed baseline roster');

  for (const sourceField of [
    ['poisonTurns', 0],
    ['poisonTurns', null],
    ['poisonTurns', 'malformed'],
    ['poisoned', false],
    ['poisoned', true],
    ['poisoned', null],
    ['poisoned', 'malformed']
  ]) {
    const sourceRoster = structuredClone(baselineState);
    sourceRoster.find(unit => unit.id === 'recipient')[sourceField[0]] = sourceField[1];
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001,
      turnNo: 4,
      actorId: 'actor',
      baselineState: sourceRoster,
      sourceCursor,
      hypothesisGroups: poisonGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'source-present ' + sourceField[0] + ' must never be overwritten, including ' + String(sourceField[1]));
  }

  {
    const sourceRoster = structuredClone(baselineState);
    sourceRoster.find(unit => unit.id === 'recipient').poisoned = false;
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001,
      turnNo: 4,
      actorId: 'actor',
      baselineState: sourceRoster,
      sourceCursor,
      hypothesisGroups: [{
        ...poisonGroups[0],
        options: [{
          ...poisonGroups[0].options[0],
          patches: [{
            unitId: 'recipient',
            path: ['poisonTurns'],
            op: 'set',
            value: 0,
            roster: structuredClone(baselineState)
          }]
        }, poisonGroups[0].options[1]]
      }]
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'patch metadata cannot replace the observed baseline roster during source-field validation');
  }

  // Inherited status/provenance descriptors are checked on the original
  // recipient, before any clone or counterfactual patch can hide or shadow them.
  for (const inheritedField of ['sourceFieldStates', 'poisonTurns', 'poisoned']) {
    const sourceRoster = structuredClone(baselineState);
    let getterReads = 0;
    Object.defineProperty(Object.prototype, inheritedField, {
      configurable: true,
      get() {
        getterReads += 1;
        return inheritedField === 'sourceFieldStates' ? {} : 0;
      }
    });
    try {
      assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
        matchId: 7001, turnNo: 4, actorId: 'actor',
        baselineState: sourceRoster, sourceCursor, hypothesisGroups: poisonGroups
      }), error => error && [
        'LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
        'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT'
      ].includes(error.code));
    } finally {
      delete Object.prototype[inheritedField];
    }
    assert.equal(getterReads, 0,
      'Poison source validation never invokes inherited ' + inheritedField + ' getters');
  }

  for (const invalidValue of [-1, 1.5, '3', null, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001,
      turnNo: 4,
      actorId: 'actor',
      baselineState: poisonBaseline,
      sourceCursor,
      hypothesisGroups: [{
        ...poisonGroups[0],
        options: [{
          ...poisonGroups[0].options[0],
          patches: [{ unitId: 'recipient', path: ['poisonTurns'], op: 'set', value: invalidValue }]
        }, poisonGroups[0].options[1]]
      }]
    }), TypeError, 'Poison counters must be nonnegative safe integers');
  }
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState: poisonBaseline,
    sourceCursor,
    hypothesisGroups: [{
      ...poisonGroups[0],
      options: [{
        ...poisonGroups[0].options[0],
        patches: [{ unitId: 'recipient', path: ['poisoned'], op: 'set', value: true }]
      }, poisonGroups[0].options[1]]
    }]
  }), error => error && error.code === 'LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
  'hypotheses may set only the missing poisonTurns counter, never the legacy boolean');
}

// Generic, future-facing paired-state validator contract. Current R246
// application/refresh rows do not generate a finite Bleed counterfactual.
{
  const bleedBaseline = structuredClone(baselineState);
  const bleedGroups = [{
    id: 'bleed-recipient-state',
    rationale: 'A same-response Bleed event has no exposed current stack/clock pair.',
    evidenceRefs: ['live-response:7001:log:41'],
    options: [
      {
        id: 'baseline-unresolved',
        assumption: 'Preserve both source fields as missing because current state is not observed.',
        evidenceClass: 'observed_context',
        patches: []
      },
      {
        id: 'expired',
        assumption: 'Simulator alternative: the Bleed state is expired.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'recipient', path: ['bleedStacks', 'bleedTurns'], op: 'set',
          value: { bleedStacks: 0, bleedTurns: 0 }
        }]
      },
      {
        id: 'active',
        assumption: 'Simulator alternative: two stacks with one owner turn remain.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'recipient', path: ['bleedStacks', 'bleedTurns'], op: 'set',
          value: { bleedStacks: 2, bleedTurns: 1 }
        }]
      }
    ]
  }];
  const bleedSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor', baselineState: bleedBaseline,
    sourceCursor, hypothesisGroups: bleedGroups
  });
  assert.equal(bleedSet.coverage.generatedScenarioCount, 3);
  assert.equal(bleedSet.hiddenStateSet.complete, false);
  assert.equal(bleedSet.hiddenStateSet.probabilitiesAssigned, false);
  assert.deepEqual(bleedSet.scenarios.map(row => {
    const recipient = row.initialState.find(unit => unit.id === 'recipient');
    return Object.hasOwn(recipient, 'bleedStacks')
      ? [recipient.bleedStacks, recipient.bleedTurns] : 'source-baseline-unchanged';
  }), ['source-baseline-unchanged', [0, 0], [2, 1]]);
  assert.equal(Object.hasOwn(bleedBaseline[1], 'bleedStacks'), false);
  assert.equal(Object.hasOwn(bleedBaseline[1], 'bleedTurns'), false,
    'atomic Bleed patching never mutates the source baseline');

  for (const [field, value] of [
    ['bleedStacks', 0], ['bleedStacks', null], ['bleedStacks', 'bad'],
    ['bleedTurns', 0], ['bleedTurns', null], ['bleedTurns', 'bad']
  ]) {
    const sourceRoster = structuredClone(baselineState);
    sourceRoster.find(unit => unit.id === 'recipient')[field] = value;
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor', baselineState: sourceRoster,
      sourceCursor, hypothesisGroups: bleedGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT');
  }

  for (const field of ['bleedStacks', 'bleedTurns']) {
    const sourceRoster = structuredClone(baselineState);
    sourceRoster.find(unit => unit.id === 'recipient').sourceFieldStates = { [field]: 'number_zero' };
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor', baselineState: sourceRoster,
      sourceCursor, hypothesisGroups: bleedGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'a non-absent sourceFieldStates entry also blocks the entire paired patch');
  }

  // Bleed's paired source state also rejects inherited fields/provenance
  // on the original recipient without executing inherited getters.
  for (const inheritedField of ['sourceFieldStates', 'bleedStacks', 'bleedTurns']) {
    const sourceRoster = structuredClone(baselineState);
    let getterReads = 0;
    Object.defineProperty(Object.prototype, inheritedField, {
      configurable: true,
      get() {
        getterReads += 1;
        return inheritedField === 'sourceFieldStates' ? {} : 1;
      }
    });
    try {
      assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
        matchId: 7001, turnNo: 4, actorId: 'actor',
        baselineState: sourceRoster, sourceCursor, hypothesisGroups: bleedGroups
      }), error => error && [
        'LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
        'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT'
      ].includes(error.code));
    } finally {
      delete Object.prototype[inheritedField];
    }
    assert.equal(getterReads, 0,
      'Bleed source validation never invokes inherited ' + inheritedField + ' getters');
  }

  const invalidPairs = [
    null, [], { bleedStacks: -1, bleedTurns: 1 },
    { bleedStacks: 4, bleedTurns: 1 }, { bleedStacks: 1.5, bleedTurns: 1 },
    { bleedStacks: 1, bleedTurns: -1 }, { bleedStacks: 1, bleedTurns: 1.5 },
    { bleedStacks: 1, bleedTurns: 21 }, { bleedStacks: 1, bleedTurns: 0 },
    { bleedStacks: 0, bleedTurns: 1 }, { bleedStacks: 1 },
    { bleedStacks: 0, bleedTurns: 0, extra: true }
  ];
  for (const pair of invalidPairs) {
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor', baselineState: bleedBaseline,
      sourceCursor, hypothesisGroups: [{
        ...bleedGroups[0],
        options: [{
          ...bleedGroups[0].options[0],
          patches: [{
            unitId: 'recipient', path: ['bleedStacks', 'bleedTurns'], op: 'set', value: pair
          }]
        }, bleedGroups[0].options[1]]
      }]
    }), TypeError, 'malformed or incoherent Bleed pairs must be refused');
  }

  const accessorPair = {};
  Object.defineProperty(accessorPair, 'bleedStacks', { enumerable: true, get() { throw new Error('must not run'); } });
  Object.defineProperty(accessorPair, 'bleedTurns', { enumerable: true, value: 1 });
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor', baselineState: bleedBaseline,
    sourceCursor, hypothesisGroups: [{
      ...bleedGroups[0],
      options: [{
        ...bleedGroups[0].options[0],
        patches: [{
          unitId: 'recipient', path: ['bleedStacks', 'bleedTurns'], op: 'set', value: accessorPair
        }]
      }, bleedGroups[0].options[1]]
    }]
  }), TypeError, 'paired patch validation must not execute caller accessors');

  const revokedPair = Proxy.revocable({}, {});
  revokedPair.revoke();
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor', baselineState: bleedBaseline,
    sourceCursor, hypothesisGroups: [{
      ...bleedGroups[0],
      options: [{
        ...bleedGroups[0].options[0],
        patches: [{
          unitId: 'recipient', path: ['bleedStacks', 'bleedTurns'], op: 'set', value: revokedPair.proxy
        }]
      }, bleedGroups[0].options[1]]
    }]
  }), TypeError, 'revoked Proxy state pairs fail with a fixed type error');

  const symbolPair = { bleedStacks: 1, bleedTurns: 1, [Symbol('extra')]: true };
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor', baselineState: bleedBaseline,
    sourceCursor, hypothesisGroups: [{
      ...bleedGroups[0],
      options: [{
        ...bleedGroups[0].options[0],
        patches: [{
          unitId: 'recipient', path: ['bleedStacks', 'bleedTurns'], op: 'set', value: symbolPair
        }]
      }, bleedGroups[0].options[1]]
    }]
  }), TypeError, 'symbol-keyed extension fields are not accepted in the paired state');

  for (const path of [['bleedStacks'], ['bleedTurns'], ['bleedTurns', 'bleedStacks'], ['bleedStacks', 'bleedTurns', 'extra']]) {
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor', baselineState: bleedBaseline,
      sourceCursor, hypothesisGroups: [{
        ...bleedGroups[0],
        options: [{
          ...bleedGroups[0].options[0],
          patches: [{
            unitId: 'recipient', path, op: 'set',
            value: { bleedStacks: 0, bleedTurns: 0 }
          }]
        }, bleedGroups[0].options[1]]
      }]
    }), error => error && error.code === 'LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
    'a single-field or differently ordered Bleed patch is never allowed');
  }
}


// Descriptor validation must happen on the original roster, not after
// structuredClone has erased custom recipient/provenance prototypes. These
// cases reproduce inherited source fields that the clone would otherwise hide.
function makePatchGroup(id, path, value) {
  return [{
    id,
    rationale: 'A source-present or inherited field cannot be shadowed by a simulated status patch.',
    evidenceRefs: ['live-response:7001:log:41'],
    options: [
      {
        id: 'baseline',
        assumption: 'Preserve the observed baseline unchanged.',
        evidenceClass: 'observed_context',
        patches: []
      },
      {
        id: 'counterfactual',
        assumption: 'A bounded simulator-only alternative.',
        evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'recipient', path, op: 'set', value }]
      }
    ]
  }];
}

function makeRosterWithRecipientPrototype(configure) {
  const sourceRoster = structuredClone(baselineState);
  const recipient = sourceRoster.find(unit => unit.id === 'recipient');
  const prototype = Object.create(Object.getPrototypeOf(recipient));
  configure({ recipient, prototype });
  Object.setPrototypeOf(recipient, prototype);
  return sourceRoster;
}

function snapshotSourceRosterBoundary(roster) {
  const recipient = roster.find(unit => unit.id === 'recipient');
  const mapDescriptor = Object.getOwnPropertyDescriptor(recipient, 'sourceFieldStates');
  const sourceMap = mapDescriptor && Object.prototype.hasOwnProperty.call(mapDescriptor, 'value')
    ? mapDescriptor.value : null;
  return {
    rosterPrototype: Object.getPrototypeOf(roster),
    rosterKeys: Reflect.ownKeys(roster),
    recipientPrototype: Object.getPrototypeOf(recipient),
    recipientDescriptors: Object.getOwnPropertyDescriptors(recipient),
    sourceMap,
    sourceMapPrototype: sourceMap ? Object.getPrototypeOf(sourceMap) : null,
    sourceMapDescriptors: sourceMap ? Object.getOwnPropertyDescriptors(sourceMap) : null
  };
}

function assertSourceRosterBoundaryUnchanged(roster, before, label) {
  const recipient = roster.find(unit => unit.id === 'recipient');
  assert.equal(Object.getPrototypeOf(roster), before.rosterPrototype, label + ': roster prototype');
  assert.deepEqual(Reflect.ownKeys(roster), before.rosterKeys, label + ': roster keys');
  assert.equal(Object.getPrototypeOf(recipient), before.recipientPrototype, label + ': recipient prototype');
  assert.deepEqual(Object.getOwnPropertyDescriptors(recipient), before.recipientDescriptors,
    label + ': recipient own descriptors');
  if (before.sourceMap) {
    assert.equal(Object.getOwnPropertyDescriptor(recipient, 'sourceFieldStates').value, before.sourceMap,
      label + ': source map identity');
    assert.equal(Object.getPrototypeOf(before.sourceMap), before.sourceMapPrototype,
      label + ': source map prototype');
    assert.deepEqual(Object.getOwnPropertyDescriptors(before.sourceMap), before.sourceMapDescriptors,
      label + ': source map own descriptors');
  }
}

for (const field of ['poisonTurns', 'bleedStacks', 'bleedTurns']) {
  let getterReads = 0;
  const isPoison = field === 'poisonTurns';
  const roster = makeRosterWithRecipientPrototype(({ recipient, prototype }) => {
    // Own "absent" provenance must not authorize shadowing an inherited field.
    recipient.sourceFieldStates = isPoison
      ? { poisonTurns: 'absent' }
      : { bleedStacks: 'absent', bleedTurns: 'absent' };
    Object.defineProperty(prototype, field, {
      configurable: true,
      get() {
        getterReads += 1;
        return isPoison ? 0 : 1;
      }
    });
  });
  const path = isPoison ? ['poisonTurns'] : ['bleedStacks', 'bleedTurns'];
  const value = isPoison ? 0 : { bleedStacks: 0, bleedTurns: 0 };
  const before = snapshotSourceRosterBoundary(roster);
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: roster, sourceCursor,
    hypothesisGroups: makePatchGroup('inherited-' + field, path, value)
  }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
  'custom-prototype inherited ' + field + ' must block a counterfactual patch');
  assert.equal(getterReads, 0,
    'custom-prototype inherited ' + field + ' getter must never execute');
  assertSourceRosterBoundaryUnchanged(roster, before, 'inherited ' + field);
}

// An inherited sourceFieldStates descriptor is invalid even when it would
// claim that the candidate status field was absent.
for (const [path, value, field] of [
  [['poisonTurns'], 0, 'poisonTurns'],
  [['bleedStacks', 'bleedTurns'], { bleedStacks: 0, bleedTurns: 0 }, 'bleedStacks']
]) {
  let getterReads = 0;
  const roster = makeRosterWithRecipientPrototype(({ prototype }) => {
    Object.defineProperty(prototype, 'sourceFieldStates', {
      configurable: true,
      get() {
        getterReads += 1;
        return { [field]: 'absent' };
      }
    });
  });
  const before = snapshotSourceRosterBoundary(roster);
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: roster, sourceCursor,
    hypothesisGroups: makePatchGroup('inherited-source-map-' + field, path, value)
  }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
  'inherited sourceFieldStates must fail closed for ' + field);
  assert.equal(getterReads, 0, 'inherited sourceFieldStates getter must never execute');
  assertSourceRosterBoundaryUnchanged(roster, before, 'inherited sourceFieldStates');
}

// The provenance map itself is own data, but its field-state entry must also
// be own data. An inherited map entry cannot certify that a status was absent.
for (const [path, value, field] of [
  [['poisonTurns'], 0, 'poisonTurns'],
  [['bleedStacks', 'bleedTurns'], { bleedStacks: 0, bleedTurns: 0 }, 'bleedTurns']
]) {
  let getterReads = 0;
  const roster = makeRosterWithRecipientPrototype(({ recipient }) => {
    const mapPrototype = {};
    Object.defineProperty(mapPrototype, field, {
      configurable: true,
      get() {
        getterReads += 1;
        return 'absent';
      }
    });
    const sourceFieldStates = Object.create(mapPrototype);
    Object.defineProperty(recipient, 'sourceFieldStates', {
      configurable: true, enumerable: true, writable: true, value: sourceFieldStates
    });
  });
  const before = snapshotSourceRosterBoundary(roster);
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: roster, sourceCursor,
    hypothesisGroups: makePatchGroup('inherited-map-entry-' + field, path, value)
  }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
  'inherited sourceFieldStates entry must fail closed for ' + field);
  assert.equal(getterReads, 0, 'inherited source-field map entry getter must never execute');
  assertSourceRosterBoundaryUnchanged(roster, before, 'inherited map entry ' + field);
}

// Proxy prototype chains are caller-controlled reflection surfaces. A hostile
// chain that manufactures a new Proxy at every step must fail closed at the
// fixed ancestry bound instead of stalling a live decision.
for (const chainKind of ['fresh', 'cycle']) {
  const roster = structuredClone(baselineState);
  const recipientIndex = roster.findIndex(unit => unit.id === 'recipient');
  const originalRecipient = roster[recipientIndex];
  let prototypeSteps = 0;
  let cyclePrototype;
  if (chainKind === 'cycle') {
    cyclePrototype = new Proxy({}, {
      getPrototypeOf() {
        prototypeSteps += 1;
        return cyclePrototype;
      }
    });
  }
  const makeFreshPrototype = () => new Proxy({}, {
    getPrototypeOf() {
      prototypeSteps += 1;
      return makeFreshPrototype();
    }
  });
  const hostilePrototype = chainKind === 'cycle'
    ? cyclePrototype : makeFreshPrototype();
  roster[recipientIndex] = new Proxy(originalRecipient, {
    getPrototypeOf() {
      prototypeSteps += 1;
      return hostilePrototype;
    }
  });
  const beforeDescriptors = Object.getOwnPropertyDescriptors(originalRecipient);
  const beforeKeys = Reflect.ownKeys(originalRecipient);
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: roster, sourceCursor,
    hypothesisGroups: makePatchGroup('bounded-prototype-' + chainKind, ['poisonTurns'], 0)
  }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
  chainKind + ' Proxy prototype ancestry must fail closed with the source-state diagnostic');
  assert.ok(prototypeSteps >= 1 && prototypeSteps <= 34,
    chainKind + ' Proxy prototype inspection must terminate within the fixed bound');
  assert.deepEqual(Object.getOwnPropertyDescriptors(originalRecipient), beforeDescriptors,
    chainKind + ' Proxy rejection must not mutate the original recipient');
  assert.deepEqual(Reflect.ownKeys(originalRecipient), beforeKeys,
    chainKind + ' Proxy rejection must preserve original recipient keys');
}


// The stochastic mechanics entry point must reject unresolved legal outcomes
// before invoking value-context, action-transition, or cooperative-yield code.
async function verifyStochasticUnresolvedOutcomeBoundary() {
  const stochasticState = {
    combatants: [
      { id: 'actor', side: 'ally', position: 1, hp: 100, maxHP: 100, alive: true },
      { id: 'recipient', side: 'ally', position: 2, hp: 70, maxHP: 100, alive: true },
      { id: 'enemy', side: 'enemy', position: 1, hp: 80, maxHP: 100, alive: true }
    ]
  };
  let valueContextCalls = 0;
  let transitionCalls = 0;
  let yieldCalls = 0;
  await assert.rejects(StrategicPolicy.chooseStrategicMoveStochastic({
    state: stochasticState,
    actorId: 'actor',
    legalActions: [{
      actorId: 'actor',
      skill: { name: 'Heal' },
      kind: 'heal',
      targetId: 'recipient',
      outcomeStatus: 'unresolved',
      outcomeReasonCode: 'heal_multiplier_incomplete',
      outcomeUnresolvedInputs: ['eventTimeHealMultiplier'],
      outcomeEvidence: 'event_time_heal_multiplier_unavailable'
    }],
    transitionAction() {
      transitionCalls += 1;
      throw new Error('unresolved Heal must never reach stochastic transition');
    },
    valueContextProvider() {
      valueContextCalls += 1;
      throw new Error('unresolved Heal must be rejected before value-context evaluation');
    },
    informationMode: 'full_information',
    maxPlies: 1,
    maxScenarios: 2,
    minimumInfoSetScenarios: 2,
    nodeBudget: 100,
    yieldControl() {
      yieldCalls += 1;
    }
  }), error => error && error.code === 'STRATEGY_ACTION_OUTCOME_UNRESOLVED');
  assert.equal(valueContextCalls, 0,
    'stochastic unresolved-outcome rejection precedes root value evaluation');
  assert.equal(transitionCalls, 0,
    'unresolved Heal never enters a stochastic action-transition callback');
  assert.equal(yieldCalls, 0,
    'unresolved Heal is rejected before stochastic scenario execution yields');
}

verifyStochasticUnresolvedOutcomeBoundary().then(() => {
  

// End-to-end Engine consumer: the R267 scenario's own-data allocation policy
// reaches the maintained Strategic Move attack preview. The caller's verified
// candidate is unchanged, and the two explicit simulator worlds produce
// different Engine state utilities without probabilities or submission rights.
{
  const policyRoster = [
    Effects.makeCombatant({
      id: 'policy-attacker', side: 'ally', maxHP: 100, hp: 100,
      class: 'Warrior', position: 1, attack: 10, chaosMarks: 0,
      attackCore: 10, attackEquipment: 0, petAttackContribution: 0,
      defenseCore: 0, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
      tokens: 20, tokensMax: 20, resource: 0, resourceMax: 100,
      critChance: 0, critMultiplier: 1, retaliationCritChance: 0, evadeChance: 0
    }),
    Effects.makeCombatant({
      id: 'policy-recipient', side: 'enemy', maxHP: 100, hp: 1,
      class: 'Warrior', position: 1, attack: 10, chaosMarks: 0,
      attackCore: 10, attackEquipment: 0, petAttackContribution: 0,
      defenseCore: 0, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
      tokens: 20, tokensMax: 20, resource: 0, resourceMax: 100,
      aegisProtections: [{
        protectorId: 'policy-protector',
        actionsRemaining: 1,
        sacredOathExtended: false,
        source: 'Aegis Intervention'
      }]
    }),
    Effects.makeCombatant({
      id: 'policy-protector', side: 'enemy', maxHP: 100000, hp: 100000,
      class: 'Warrior', position: 2, attack: 10, chaosMarks: 0,
      attackCore: 10, attackEquipment: 0, petAttackContribution: 0,
      defenseCore: 0, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
      tokens: 20, tokensMax: 20, resource: 0, resourceMax: 100
    })
  ];
  const policyAction = {
    actionId: 'policy-power-slash',
    actorId: 'policy-attacker',
    skill: { name: 'Power Slash' },
    kind: 'atk',
    targetId: 'policy-recipient'
  };
  const policyEvidenceRefs = ['live-response:7001:log:41'];
  const policySet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'policy-attacker',
    baselineState: policyRoster,
    sourceCursor,
    hypothesisGroups: [{
      id: 'aegis-redirect-overkill-allocation',
      rationale: 'The active Aegis ledger is present; only the Engine overkill allocation remains a simulator assumption.',
      evidenceRefs: policyEvidenceRefs,
      options: [{
        id: 'cap-at-each-participant-hp',
        assumption: 'Cap each participant share at its HP.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: policyEvidenceRefs,
        patches: [],
        simulationPolicies: { aegisOverkillPolicy: 'cap_at_each_participant_hp' }
      }, {
        id: 'redistribute-overflow-to-other-participant',
        assumption: 'Redistribute overflow to the other participant where HP capacity remains.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: policyEvidenceRefs,
        patches: [],
        simulationPolicies: { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' }
      }]
    }]
  });
  assert.equal(policySet.scenarios.length, 2);
  const engineWorldScores = [];
  const policyRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: policySet,
    actorId: 'policy-attacker',
    legalActions: [policyAction],
    scoreScenario({ initialState, legalActions: candidates, scenario }) {
      const selected = PolicyRuntime.chooseMechanicsMove({
        state: { combatants: initialState },
        actorId: 'policy-attacker',
        legalActions: candidates,
        hypothesisScenario: scenario,
        luckSamples: 0
      });
      assert.equal(selected.rankedActions.length, candidates.length);
      assert.strictEqual(selected.rankedActions[0].action, candidates[0],
        'Strategic Move must return the exact candidate supplied by the independent legal-action set');
      engineWorldScores.push(selected.rankedActions[0].decisionScore);
      return {
        rankedActions: selected.rankedActions.map(row => ({
          action: row.action,
          decisionScore: row.decisionScore
        }))
      };
    }
  });
  assert.equal(engineWorldScores.length, 2);
  assert.ok(engineWorldScores.every(Number.isFinite));
  assert.notEqual(engineWorldScores[0], engineWorldScores[1],
    'the two policy worlds must produce different Engine-resolved state utilities');
  assert.equal(policyRanking.candidateSetUnchangedAcrossWorlds, true);
  assert.equal(policyRanking.probabilitiesAssigned, false);
  assert.equal(policyRanking.recommendation.liveSubmissionAuthorized, false);

  // A forged/accessor-backed policy cannot be smuggled through the runtime
  // scenario envelope, and its getter must not execute.
  let policyGetterCalls = 0;
  const forgedScenario = {};
  Object.defineProperty(forgedScenario, 'simulationPolicies', {
    enumerable: true,
    get() {
      policyGetterCalls += 1;
      return { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' };
    }
  });
  assert.throws(() => PolicyRuntime.chooseMechanicsMove({
    state: { combatants: policyRoster },
    actorId: 'policy-attacker',
    legalActions: [policyAction],
    hypothesisScenario: forgedScenario,
    luckSamples: 0
  }), error => error?.code === 'LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID');
  assert.equal(policyGetterCalls, 0);

  // Absence of an Engine simulation policy is also determined by own
  // descriptors only. Do not invoke a caller Proxy's has trap while checking
  // whether the R267 scenario carries an optional policy envelope.
  let scenarioHasCalls = 0;
  const noPolicyScenario = new Proxy({}, {
    has(target, key) {
      if (key === 'simulationPolicies') {
        scenarioHasCalls += 1;
        throw new Error('scenario policy lookup must not invoke Proxy [[HasProperty]]');
      }
      return Reflect.has(target, key);
    }
  });
  const noAegisRoster = structuredClone(policyRoster);
  delete noAegisRoster.find(unit => unit.id === 'policy-recipient').aegisProtections;
  const noPolicyResult = PolicyRuntime.chooseMechanicsMove({
    state: { combatants: noAegisRoster },
    actorId: 'policy-attacker',
    legalActions: [policyAction],
    hypothesisScenario: noPolicyScenario,
    luckSamples: 0
  });
  assert.equal(noPolicyResult.rankedActions.length, 1);
  assert.equal(scenarioHasCalls, 0,
    'optional scenario-policy absence must not invoke caller Proxy has trap');
}

console.log('Live hypothesis decision contract passed: conditional candidate safety, unresolved-outcome scorer isolation, and stochastic fail-closed boundary.');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
