'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const effects = require('../src/core/effects.js');
const {
  buildLiveMechanicsHypothesisSet,
  createLiveMechanicsHypothesisSession
} = require('../src/strategy/live_mechanics_hypothesis_provider.js');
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
  attackObservations: [],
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

// Every emitted Aegis world must satisfy the Engine-owned link validator.
// The two-action alternative is explicitly a simulator assumption for an
// unobserved Sacred Oath extension, and one observed protector action reduces
// it to one action while retaining the extension marker.
for (const scenario of set.scenarios) {
  const recipient = scenario.initialState.find(unit => unit.id === 'warrior-2');
  assert.doesNotThrow(() => effects.validateAegisProtectionState(recipient));
}
assert.equal(set.scenarios[1].initialState.find(unit => unit.id === 'warrior-2')
  .aegisProtections[0].sacredOathExtended, false,
'ordinary one-action hypothesis does not invent the extension');
assert.equal(set.scenarios[2].initialState.find(unit => unit.id === 'warrior-2')
  .aegisProtections[0].sacredOathExtended, true,
'two-action hypothesis explicitly carries the unobserved Sacred Oath extension');
{
  const extendedWorld = structuredClone(set.scenarios[2].initialState);
  const recipient = extendedWorld.find(unit => unit.id === 'warrior-2');
  const protector = extendedWorld.find(unit => unit.id === 'paladin-1');
  assert.deepEqual(effects.advanceAegisProtectionAction(extendedWorld, protector.id), [],
    'the first protector-owned action does not expire the extended two-action world');
  assert.deepEqual(recipient.aegisProtections, [{
    protectorId: 'paladin-1',
    actionsRemaining: 1,
    sacredOathExtended: true,
    source: 'Aegis Intervention'
  }]);
  assert.doesNotThrow(() => effects.validateAegisProtectionState(recipient),
    'the one-action remainder keeps valid extension provenance after the first protector action');
}

// A same-response foreign protector cast is unresolved replacement priority.
// Refuse the complete hypothesis set rather than keeping only the latest row.
{
  const foreignRoster = [
    ...structuredClone(roster),
    { id: 'cleric-3', side: 'ally', position: 3, hp: 90, alive: true }
  ];
  const foreignMap = { ...nativeIdToBattleKey, 'cleric-3': 'ally:3' };
  const foreignEvidence = {
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 42 },
    logRows: [41, 42].map(logId => ({
      logId, kind: 'support', hasDetails: true, hasFormula: true
    })),
    supportObservations: [
      eventEvidence.supportObservations[0],
      {
        logId: 42,
        actor: { key: 'ally:3', side: 'ally' },
        target: { key: 'ally:2', side: 'ally' },
        skill: { name: 'Aegis Intervention' }
      }
    ]
  };
  let builderCalls = 0;
  const conflictSet = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: foreignRoster,
    nativeIdToBattleKey: foreignMap,
    eventEvidence: foreignEvidence,
    decisionModule: {
      buildLiveHypothesisSet(options) {
        builderCalls += 1;
        return LiveHypothesisDecision.buildLiveHypothesisSet(options);
      }
    }
  });
  assert.equal(conflictSet, null);
  assert.equal(builderCalls, 0,
    'a same-response foreign-protector conflict is refused before hypothesis generation');
}

// Same-protector refresh remains supported and uses the later event cursor.
{
  const refreshEvidence = {
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 42 },
    logRows: [41, 42].map(logId => ({
      logId, kind: 'support', hasDetails: true, hasFormula: true
    })),
    supportObservations: [
      eventEvidence.supportObservations[0],
      { ...eventEvidence.supportObservations[0], logId: 42 }
    ]
  };
  const refreshed = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: refreshEvidence
  });
  assert.ok(refreshed);
  assert.deepEqual(refreshed.hiddenStateSet.evidenceRefs, ['live-response:7001:log:42'],
    'same-protector refresh replaces only that pair’s event cursor');
}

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

// Match-scoped session memory retains a logged Aegis relation across
// subsequent cursor batches, consumes only later actions by that protector,
// and clears after the bounded one/two-action duration alternatives expire.
{
  const session = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  const first = session(input);
  assert.equal(first.coverage.generatedScenarioCount, 3);
  assert.equal(session.getStatus().activeRecipientCount, 1);

  const otherActorBatch = structuredClone(eventEvidence);
  otherActorBatch.turnNo = 5;
  otherActorBatch.cursor = {
    sinceLogId: 41, lastLogId: 42, status: 'contiguous_response_batch_only'
  };
  otherActorBatch.logRows = [{ logId: 42, kind: 'attack', hasDetails: true, hasFormula: true }];
  otherActorBatch.supportObservations = [];
  otherActorBatch.attackObservations = [{
    logId: 42, actor: { key: 'ally:2', side: 'ally' },
    skill: { name: 'Slash' }
  }];
  const unchanged = session({
    ...input,
    turnNo: 5,
    eventEvidence: otherActorBatch
  });
  assert.equal(unchanged.coverage.generatedScenarioCount, 3,
    'another ally acting does not consume the logged protector-owned action clock');

  const ambiguousSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  ambiguousSession(input);
  const conflictingBatch = structuredClone(otherActorBatch);
  conflictingBatch.attackObservations = [{
    logId: 42, actor: { key: 'ally:1', side: 'ally' }, skill: { name: 'Slash' }
  }];
  conflictingBatch.supportObservations = [{
    logId: 42, actor: { key: 'ally:2', side: 'ally' }, target: { key: 'ally:1', side: 'ally' },
    skill: { name: 'Blessed Recovery' }
  }];
  const ambiguousResult = ambiguousSession({
    ...input, turnNo: 5, eventEvidence: conflictingBatch
  });
  assert.equal(ambiguousResult.coverage.generatedScenarioCount, 3,
    'conflicting actor/skill rows for one log ID are not attributed to the protector');

  const protectorActionBatch = structuredClone(otherActorBatch);
  protectorActionBatch.turnNo = 6;
  protectorActionBatch.cursor = {
    sinceLogId: 42, lastLogId: 43, status: 'contiguous_response_batch_only'
  };
  protectorActionBatch.logRows = [{ logId: 43, kind: 'attack', hasDetails: true, hasFormula: true }];
  protectorActionBatch.attackObservations = [{
    logId: 43, actor: { key: 'ally:1', side: 'ally' },
    skill: { name: 'Slash' }
  }];
  const afterProtectorAction = session({
    ...input,
    turnNo: 6,
    eventEvidence: protectorActionBatch
  });
  assert.equal(afterProtectorAction.coverage.generatedScenarioCount, 2,
    'the first subsequent protector action reduces [0,1,2] to [0,1] remaining alternatives');
  assert.equal(afterProtectorAction.scenarios.some(row =>
    row.initialState.find(unit => unit.id === 'warrior-2').aegisProtections
      .some(link => link.actionsRemaining === 2)), false);

  const secondProtectorActionBatch = structuredClone(protectorActionBatch);
  secondProtectorActionBatch.turnNo = 7;
  secondProtectorActionBatch.cursor = {
    sinceLogId: 43, lastLogId: 44, status: 'contiguous_response_batch_only'
  };
  secondProtectorActionBatch.logRows = [{ logId: 44, kind: 'support', hasDetails: true, hasFormula: true }];
  secondProtectorActionBatch.attackObservations = [];
  secondProtectorActionBatch.supportObservations = [{
    logId: 44, actor: { key: 'ally:1', side: 'ally' }, target: { key: 'ally:2', side: 'ally' },
    skill: { name: 'Blessed Recovery' }
  }];
  assert.equal(session({
    ...input,
    turnNo: 7,
    eventEvidence: secondProtectorActionBatch
  }), null, 'after two observed protector-owned actions all modeled duration worlds have expired');
  assert.equal(session.getStatus().activeRecipientCount, 0);

  // A multi-poll foreign-protector cast cannot replace the retained pair.
  {
    const foreignRoster = [
      ...structuredClone(roster),
      { id: 'cleric-3', side: 'ally', position: 3, hp: 90, alive: true }
    ];
    const foreignMap = { ...nativeIdToBattleKey, 'cleric-3': 'ally:3' };
    let builderCalls = 0;
    const foreignSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          builderCalls += 1;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.equal(foreignSession({
      ...input, currentRoster: foreignRoster, nativeIdToBattleKey: foreignMap
    }).coverage.generatedScenarioCount, 3);
    const foreignBatch = {
      ...eventEvidence,
      turnNo: 5,
      cursor: { sinceLogId: 41, lastLogId: 42, status: 'contiguous_response_batch_only' },
      logRows: [{ logId: 42, kind: 'support', hasDetails: true, hasFormula: true }],
      attackObservations: [],
      supportObservations: [{
        logId: 42,
        actor: { key: 'ally:3', side: 'ally' },
        target: { key: 'ally:2', side: 'ally' },
        skill: { name: 'Aegis Intervention' }
      }]
    };
    assert.throws(() => foreignSession({
      ...input, currentRoster: foreignRoster, nativeIdToBattleKey: foreignMap,
      turnNo: 5, eventEvidence: foreignBatch
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_foreign_protector_conflict');
    assert.equal(foreignSession.getStatus().activeRecipientCount, 1,
      'the original protector-A relation remains retained');
    assert.equal(foreignSession.getStatus().coverageComplete, false);
    assert.equal(foreignSession.getStatus().coverageFailure, 'aegis_foreign_protector_conflict');
    assert.equal(builderCalls, 1,
      'the foreign protector sequence must fail before a partial hypothesis build');
    assert.throws(() => foreignSession({
      ...input, currentRoster: foreignRoster, nativeIdToBattleKey: foreignMap,
      turnNo: 6, eventEvidence: {
        ...foreignBatch,
        turnNo: 6,
        cursor: { sinceLogId: 42, lastLogId: 43, status: 'contiguous_response_batch_only' },
        logRows: [{ logId: 43, kind: 'attack', hasDetails: true, hasFormula: true }],
        supportObservations: [],
        attackObservations: [{
          logId: 43, actor: { key: 'ally:2', side: 'ally' }, skill: { name: 'Slash' }
        }]
      }
    }), error => error?.coverageFailure === 'aegis_foreign_protector_conflict',
    'coverage failure remains sticky across subsequent same-owner batches');
    assert.equal(builderCalls, 1);
    foreignSession.reset();
    assert.equal(foreignSession.getStatus().coverageComplete, true,
      'explicit reset is the clean recovery boundary');
  }

  // A later same-protector cast refreshes, instead of conflicts with, the
  // retained relation and restarts its observed protector-action clock.
  {
    const refreshSession = createLiveMechanicsHypothesisSession({
      decisionModule: LiveHypothesisDecision
    });
    refreshSession(input);
    const refreshBatch = {
      ...eventEvidence,
      turnNo: 5,
      cursor: { sinceLogId: 41, lastLogId: 42, status: 'contiguous_response_batch_only' },
      logRows: [{ logId: 42, kind: 'support', hasDetails: true, hasFormula: true }],
      attackObservations: [],
      supportObservations: [{ ...eventEvidence.supportObservations[0], logId: 42 }]
    };
    const refreshed = refreshSession({
      ...input, turnNo: 5, eventEvidence: refreshBatch
    });
    assert.equal(refreshed.coverage.generatedScenarioCount, 3);
    assert.deepEqual(refreshed.hiddenStateSet.evidenceRefs, ['live-response:7001:log:42']);
    assert.equal(refreshSession.getStatus().activeRecipientCount, 1);
  }

  const restart = session(input);
  assert.equal(restart.coverage.generatedScenarioCount, 3);
  session.reset();
  assert.equal(session.getStatus().matchId, null);
  assert.equal(session.getStatus().activeRecipientCount, 0);

  const observedLedgerSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  observedLedgerSession(input);
  const observedRoster = structuredClone(roster);
  observedRoster[1].aegisProtections = [];
  const noLongerHypothesized = observedLedgerSession({
    ...input,
    turnNo: 5,
    currentRoster: observedRoster,
    eventEvidence: {
      ...eventEvidence,
      turnNo: 5,
      cursor: { sinceLogId: 41, lastLogId: 42, status: 'contiguous_response_batch_only' },
      attackObservations: [],
      supportObservations: []
    }
  });
  assert.equal(noLongerHypothesized, null,
    'an explicit current-state ledger supersedes and removes the retained hypothesis');
  assert.equal(observedLedgerSession.getStatus().activeRecipientCount, 0);

  const gapSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  gapSession(input);
  const gapBatch = structuredClone(otherActorBatch);
  gapBatch.cursor = { sinceLogId: 99, lastLogId: 100, status: 'contiguous_response_batch_only' };
  gapBatch.attackObservations = [];
  assert.equal(gapSession({ ...input, turnNo: 5, eventEvidence: gapBatch }), null,
    'a cursor discontinuity clears retained live evidence instead of carrying it across a missing batch');
  assert.equal(gapSession.getStatus().activeRecipientCount, 0);

  const mismatchedTurnSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  mismatchedTurnSession(input);
  const mismatchedTurnEvidence = structuredClone(otherActorBatch);
  mismatchedTurnEvidence.turnNo = 6;
  assert.equal(mismatchedTurnSession({
    ...input, turnNo: 5, eventEvidence: mismatchedTurnEvidence
  }), null, 'a turn/evidence mismatch clears retained hypotheses');
  assert.equal(mismatchedTurnSession.getStatus().activeRecipientCount, 0);

  const actorChangeSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  actorChangeSession(input);
  assert.equal(actorChangeSession({
    ...input, actorId: 'warrior-2', turnNo: 5, eventEvidence: otherActorBatch
  }), null, 'retained evidence is scoped to the actor that started the session');
  assert.equal(actorChangeSession.getStatus().activeRecipientCount, 0);

  const remappedSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  remappedSession(input);
  const swappedBattleKeys = {
    'paladin-1': 'ally:2',
    'warrior-2': 'ally:1',
    'rogue-1': 'enemy:1'
  };
  assert.equal(remappedSession({
    ...input, turnNo: 5, eventEvidence: otherActorBatch,
    nativeIdToBattleKey: swappedBattleKeys
  }), null, 'retained actor and recipient keys must still resolve to the same native units');
  assert.equal(remappedSession.getStatus().activeRecipientCount, 0);
}

console.log('Live mechanics hypothesis provider contract passed: ordered Aegis log creates scoped recipient/clock worlds without overwriting explicit source state.');
