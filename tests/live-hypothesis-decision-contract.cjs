'use strict';

const assert = require('node:assert/strict');
const LiveHypothesis = require('../src/strategy/live_hypothesis_decision.js');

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
assert.equal(ranking.probabilitiesAssigned, false);
assert.deepEqual(ranking.rankedCandidates.find(row => row.candidateHandle === 'candidate:0').scoreRange,
  { min: 0.2, max: 1 });
assert.deepEqual(ranking.rankedCandidates.find(row => row.candidateHandle === 'candidate:1').scoreRange,
  { min: 0.4, max: 0.8 });

assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
  matchId: 7001, turnNo: 4, actorId: 'actor', baselineState, sourceCursor,
  hypothesisGroups: [{ ...groups[0], options: groups[0].options.map(row => ({
    ...row, patches: [{ unitId: 'recipient', path: ['hp'], op: 'set', value: 1 }]
  })) }]
}), /only permits the explicitly modeled aegisProtections ledger/);

assert.throws(() => LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet: set, actorId: 'actor', legalActions,
  scoreScenario({ scenario, legalActions: candidates }) {
    return { rankedActions: candidates.slice(0, scenario.hypothesisTrace[0].optionId === 'inactive' ? 2 : 1)
      .map((action, index) => ({ action, decisionScore: 1 - index })) };
  }
}), /complete current candidate set/);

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

console.log('Live hypothesis decision contract passed: same verified candidates scored across incomplete live worlds; robust conditional ranking and no authorization.');
