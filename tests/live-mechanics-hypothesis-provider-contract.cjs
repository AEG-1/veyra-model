'use strict';

const assert = require('node:assert/strict');
const { buildLiveMechanicsHypothesisSet } = require('../src/strategy/live_mechanics_hypothesis_provider.js');
const LiveHypothesisDecision = require('../src/strategy/live_hypothesis_decision.js');

const roster = [
  { id: 'paladin-1', side: 'ally', position: 1, hp: 100, alive: true },
  { id: 'warrior-2', side: 'ally', position: 2, hp: 70, alive: true },
  { id: 'rogue-1', side: 'enemy', position: 1, hp: 90, alive: true }
];
const nativeIdToBattleKey = {
  'paladin-1': 'ally:1',
  'warrior-2': 'ally:2',
  'rogue-1': 'enemy:1'
};
const eventEvidence = {
  matchId: '7001',
  turnNo: 4,
  cursor: {
    sinceLogId: 40,
    lastLogId: 41,
    status: 'contiguous_response_batch_only'
  },
  logRows: [{ logId: 41, kind: 'support', hasDetails: true, hasFormula: true }],
  supportObservations: [{
    logId: 41,
    actor: { key: 'ally:1', side: 'ally' },
    target: { key: 'ally:2', side: 'ally' },
    skill: { name: 'Aegis Intervention' },
    temporalScope: 'event_outcome_raw_detail_requires_type_specific_projection',
    formulaFieldsPresent: ['applied', 'effect']
  }]
};
const input = {
  matchId: 7001,
  turnNo: 4,
  actorId: 'paladin-1',
  currentRoster: structuredClone(roster),
  nativeIdToBattleKey,
  eventEvidence: structuredClone(eventEvidence),
  decisionModule: LiveHypothesisDecision
};
const set = buildLiveMechanicsHypothesisSet(input);
assert.equal(set.schema, 'veyra.live_mechanics_hypothesis_set.v1');
assert.equal(set.hiddenStateSet.complete, false);
assert.equal(set.coverage.hypothesisGroupCount, 1);
assert.equal(set.coverage.generatedScenarioCount, 3);
assert.equal(set.scenarios.every(row => row.syntheticOnly === false && row.hypothesisOnly), true);
assert.deepEqual(set.scenarios.map(row => row.initialState.find(unit => unit.id === 'warrior-2').aegisProtections
  .map(link => link.actionsRemaining)),
[[], [1], [2]]);
assert.equal(set.scenarios.every(row => row.initialState.find(unit => unit.id === 'warrior-2')
  .aegisProtections.every(link => link.protectorId === 'paladin-1')), true);
assert.equal(Object.hasOwn(roster[1], 'aegisProtections'), false,
  'same-response hypothesis construction must not mutate the live baseline roster');

const explicitEmpty = structuredClone(roster);
explicitEmpty[1].aegisProtections = [];
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: explicitEmpty
}), null, 'an explicitly observed empty ledger is not overwritten');

const differentSkill = structuredClone(eventEvidence);
differentSkill.supportObservations[0].skill.name = 'Blessed Recovery';
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: differentSkill
}), null, 'unrelated support skills do not produce Aegis worlds');

const gapped = structuredClone(eventEvidence);
gapped.cursor.status = 'response_batch_has_cursor_gaps';
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: gapped
}), null, 'gapped live log batches never update the hypothesis set');

const unmappedTarget = structuredClone(eventEvidence);
unmappedTarget.supportObservations[0].target.key = 'ally:5';
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: unmappedTarget
}), null, 'unmapped target keys cannot be completed by a guessed native id');

console.log('Live mechanics hypothesis provider contract passed: ordered Aegis log creates scoped recipient/clock worlds without overwriting explicit source state.');
