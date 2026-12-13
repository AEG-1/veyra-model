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


 
// Bleed hypotheses are one atomic pair in the simulator world. Valid worlds
// add both maintained Engine counters together; source-present or malformed
// pairs refuse before any baseline or partial scenario can be exposed.
{
  const bleedBaseline = structuredClone(baselineState);
  const buildBleedSet = (sourceRoster, value) => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState: sourceRoster,
    sourceCursor,
    hypothesisGroups: [{
      id: 'bleed-recipient-clock',
      rationale: 'A same-response Bleed event exposes application duration but not current stacks or remaining turns.',
      evidenceRefs: ['live-response:7001:log:41'],
      options: [
        {
          id: 'baseline-unresolved',
          assumption: 'Preserve the source baseline until current Bleed state is observed.',
          evidenceClass: 'observed_context',
          patches: []
        },
        {
          id: 'bleed-pair',
          assumption: 'Simulator alternative: both Engine Bleed counters take this bounded paired value.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'recipient',
            path: ['bleedState'],
            op: 'set',
            value
          }]
        }
      ]
    }]
  });

  for (const value of [
    { stacks: 0, turns: 0 },
    { stacks: 1, turns: 1 },
    { stacks: 2, turns: 7 },
    { stacks: 3, turns: 20 }
  ]) {
    const set = buildBleedSet(bleedBaseline, value);
    assert.equal(set.coverage.generatedScenarioCount, 2);
    assert.equal(set.hiddenStateSet.complete, false);
    assert.equal(set.hiddenStateSet.probabilitiesAssigned, false);
    assert.deepEqual(set.scenarios.map(scenario => {
      const recipient = scenario.initialState.find(unit => unit.id === 'recipient');
      return [
        Object.hasOwn(recipient, 'bleedStacks') ? recipient.bleedStacks : 'source-baseline-unchanged',
        Object.hasOwn(recipient, 'bleedTurns') ? recipient.bleedTurns : 'source-baseline-unchanged'
      ];
    }), [
      ['source-baseline-unchanged', 'source-baseline-unchanged'],
      [value.stacks, value.turns]
    ], 'Bleed patches must map both paired values into each simulator scenario');
  }
  assert.equal(Object.hasOwn(bleedBaseline[1], 'bleedStacks'), false);
  assert.equal(Object.hasOwn(bleedBaseline[1], 'bleedTurns'), false,
    'generating paired Bleed worlds never mutates the observed baseline');

  // Either observed source field suppresses a synthetic pair, even when its
  // value is explicit zero, null or otherwise malformed.
  for (const [field, sourceValue] of [
    ['bleedStacks', 0],
    ['bleedStacks', null],
    ['bleedStacks', 'malformed'],
    ['bleedTurns', 0],
    ['bleedTurns', null],
    ['bleedTurns', 'malformed']
  ]) {
    const sourceRoster = structuredClone(baselineState);
    sourceRoster.find(unit => unit.id === 'recipient')[field] = sourceValue;
    assert.throws(() => buildBleedSet(sourceRoster, { stacks: 1, turns: 1 }),
      error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'own ' + field + ' must not be replaced when its source value is ' + String(sourceValue));
  }
  for (const field of ['bleedStacks', 'bleedTurns']) {
    const sourceRoster = structuredClone(baselineState);
    sourceRoster.find(unit => unit.id === 'recipient').sourceFieldStates = {
      [field]: 'number_zero'
    };
    assert.throws(() => buildBleedSet(sourceRoster, { stacks: 1, turns: 1 }),
      error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'non-absent sourceFieldStates.' + field + ' must not be replaced');
  }

  // The pair is bounded and internally consistent: expiry is exactly 0/0;
  // active Bleed requires 1-3 stacks and 1-20 turns, with no coercion or
  // extra fields accepted.
  for (const invalidValue of [
    { stacks: 0, turns: 1 },
    { stacks: 1, turns: 0 },
    { stacks: -1, turns: 1 },
    { stacks: 4, turns: 1 },
    { stacks: 1, turns: -1 },
    { stacks: 1, turns: 21 },
    { stacks: 1.5, turns: 1 },
    { stacks: 1, turns: 1.5 },
    { stacks: '1', turns: 1 },
    { stacks: 1, turns: '1' },
    { stacks: 1, turns: null },
    { stacks: 1, turns: 1, source: 'unexpected' },
    { stacks: 1 }
  ]) {
    assert.throws(() => buildBleedSet(bleedBaseline, invalidValue), TypeError,
      'invalid Bleed pair must reject atomically: ' + JSON.stringify(invalidValue));
  }
  for (const unsupportedPath of [['bleedStacks'], ['bleedTurns']]) {
    const sourceRoster = structuredClone(bleedBaseline);
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001,
      turnNo: 4,
      actorId: 'actor',
      baselineState: sourceRoster,
      sourceCursor,
      hypothesisGroups: [{
        id: 'partial-bleed-patch',
        rationale: 'A partial pair is never allowed.',
        options: [
          { id: 'baseline', assumption: 'Baseline.', evidenceClass: 'observed_context', patches: [] },
          {
            id: 'partial',
            assumption: 'Invalid partial Bleed counter.',
            evidenceClass: 'simulator_assumption',
            patches: [{ unitId: 'recipient', path: unsupportedPath, op: 'set', value: 1 }]
          }
        ]
      }]
    }), error => error && error.code === 'LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
    'only the atomic bleedState pair may be set');
    assert.equal(Object.hasOwn(sourceRoster[1], 'bleedStacks'), false);
    assert.equal(Object.hasOwn(sourceRoster[1], 'bleedTurns'), false,
      'a rejected partial patch cannot mutate either side of the pair');
  }
}
console.log('Live hypothesis decision contract passed: same verified candidates scored across incomplete live worlds; robust conditional ranking and no authorization.');
