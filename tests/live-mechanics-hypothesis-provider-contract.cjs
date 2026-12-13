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

// Every emitted world must satisfy the maintained Engine's Aegis ledger
// validator. The two-action alternative is an explicit unobserved Sacred Oath
// extension, and its flag/protector-owned clock must remain valid after one
// action and expire after the second.
const aegisLedgers = set.scenarios.map(scenario => {
  const recipient = scenario.initialState.find(unit => unit.id === 'warrior-2');
  return effects.validateAegisProtectionState(recipient)
    .map(link => [link.actionsRemaining, link.sacredOathExtended]);
});
assert.deepEqual(aegisLedgers, [[], [[1, false]], [[2, true]]]);
const extendedAegisWorld = structuredClone(set.scenarios[2].initialState);
effects.advanceAegisProtectionAction(extendedAegisWorld, 'paladin-1');
const afterOneExtendedAction = extendedAegisWorld.find(unit => unit.id === 'warrior-2');
assert.deepEqual(effects.validateAegisProtectionState(afterOneExtendedAction)
  .map(link => [link.actionsRemaining, link.sacredOathExtended]), [[1, true]],
  'the extended-origin link remains Engine-valid after one protector-owned action');
effects.advanceAegisProtectionAction(extendedAegisWorld, 'paladin-1');
assert.deepEqual(effects.validateAegisProtectionState(
  extendedAegisWorld.find(unit => unit.id === 'warrior-2')), [],
  'the extended link expires after the second action by its own protector');

// Same-protector refresh is supported by the Engine pair contract. A later
// foreign protector is not: the provider must refuse the complete same-response
// set rather than silently choosing the latest protector for that recipient.
const secondProtectorRoster = [
  ...structuredClone(roster),
  { id: 'warrior-3', side: 'ally', position: 3, hp: 80, alive: true }
];
const secondProtectorMap = {
  ...nativeIdToBattleKey,
  'warrior-3': 'ally:3'
};
const sameProtectorRefreshEvidence = {
  ...structuredClone(eventEvidence),
  cursor: { sinceLogId: 40, lastLogId: 42, status: 'contiguous_response_batch_only' },
  logRows: [41, 42].map(logId => ({
    logId, kind: 'support', hasDetails: true, hasFormula: true
  })),
  supportObservations: [41, 42].map(logId => ({
    ...structuredClone(eventEvidence.supportObservations[0]), logId
  }))
};
const sameProtectorRefresh = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: secondProtectorRoster,
  nativeIdToBattleKey: secondProtectorMap,
  eventEvidence: sameProtectorRefreshEvidence
});
assert.equal(sameProtectorRefresh.coverage.hypothesisGroupCount, 1,
  'a same-protector refresh retains one recipient group');
assert.equal(sameProtectorRefresh.coverage.generatedScenarioCount, 3,
  'a same-protector refresh does not create a replacement ambiguity');

const twoProtectorSameResponseEvidence = {
  ...sameProtectorRefreshEvidence,
  supportObservations: [
    structuredClone(eventEvidence.supportObservations[0]),
    {
      ...structuredClone(eventEvidence.supportObservations[0]),
      logId: 42,
      actor: { key: 'ally:3', side: 'ally' }
    }
  ]
};
let sameResponseBuilderCalls = 0;
const twoProtectorSameResponse = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: secondProtectorRoster,
  nativeIdToBattleKey: secondProtectorMap,
  eventEvidence: twoProtectorSameResponseEvidence,
  decisionModule: {
    buildLiveHypothesisSet(options) {
      sameResponseBuilderCalls += 1;
      return LiveHypothesisDecision.buildLiveHypothesisSet(options);
    }
  }
});
assert.equal(twoProtectorSameResponse, null,
  'two different protectors targeting one unresolved recipient make same-response coverage incomplete');
assert.equal(sameResponseBuilderCalls, 0,
  'the decision builder must not receive a latest-protector subset');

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

// A foreign protector on a later poll cannot replace a retained unresolved
// relation. The first protector remains in the session and no second builder
// call or partial recommendation is allowed.
{
  let builderCalls = 0;
  const foreignProtectorSession = createLiveMechanicsHypothesisSession({
    decisionModule: {
      buildLiveHypothesisSet(options) {
        builderCalls += 1;
        return LiveHypothesisDecision.buildLiveHypothesisSet(options);
      }
    }
  });
  assert.equal(foreignProtectorSession(input).coverage.generatedScenarioCount, 3);
  assert.equal(builderCalls, 1);
  const foreignProtectorBatch = {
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
  assert.throws(() => foreignProtectorSession({
    ...input,
    turnNo: 5,
    currentRoster: secondProtectorRoster,
    nativeIdToBattleKey: secondProtectorMap,
    eventEvidence: foreignProtectorBatch
  }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
    && error.coverageFailure === 'aegis_multiple_protectors_unresolved',
  'a later different-protector cast must latch the Engine unresolved-replacement boundary');
  assert.equal(foreignProtectorSession.getStatus().activeRecipientCount, 1,
    'the original protector relation must remain retained after the foreign cast');
  assert.equal(foreignProtectorSession.getStatus().coverageComplete, false);
  assert.equal(foreignProtectorSession.getStatus().coverageFailure, 'aegis_multiple_protectors_unresolved');
  assert.equal(builderCalls, 1,
    'the later foreign-protector batch must fail before the hypothesis builder');

  assert.throws(() => foreignProtectorSession({
    ...input,
    turnNo: 6,
    currentRoster: secondProtectorRoster,
    nativeIdToBattleKey: secondProtectorMap,
    eventEvidence: {
      ...foreignProtectorBatch,
      turnNo: 6,
      cursor: { sinceLogId: 42, lastLogId: 43, status: 'contiguous_response_batch_only' },
      logRows: [{ logId: 43, kind: 'attack', hasDetails: true, hasFormula: true }],
      supportObservations: [],
      attackObservations: [{
        logId: 43, actor: { key: 'ally:2', side: 'ally' }, skill: { name: 'Slash' }
      }]
    }
  }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
    && error.coverageFailure === 'aegis_multiple_protectors_unresolved',
  'a later valid poll cannot clear a sticky foreign-protector ambiguity');
  assert.equal(foreignProtectorSession.getStatus().activeRecipientCount, 1);
  assert.equal(builderCalls, 1,
    'subsequent events remain blocked until an explicit reset or proven Engine ledger');
}

// Same-protector refresh is the opposite case: it restarts only that pair's
// clock and remains eligible for a complete one-recipient hypothesis set.
{
  const refreshSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  assert.equal(refreshSession(input).coverage.generatedScenarioCount, 3);
  const refreshBatch = {
    ...eventEvidence,
    turnNo: 5,
    cursor: { sinceLogId: 41, lastLogId: 42, status: 'contiguous_response_batch_only' },
    logRows: [{ logId: 42, kind: 'support', hasDetails: true, hasFormula: true }],
    supportObservations: [{
      ...eventEvidence.supportObservations[0],
      logId: 42
    }]
  };
  assert.equal(refreshSession({
    ...input, turnNo: 5, eventEvidence: refreshBatch
  }).coverage.generatedScenarioCount, 3);
  assert.equal(refreshSession.getStatus().coverageComplete, true,
    'a valid same-protector refresh does not latch an incomplete-coverage error');
  const afterRefreshProtectorAction = {
    ...refreshBatch,
    turnNo: 6,
    cursor: { sinceLogId: 42, lastLogId: 43, status: 'contiguous_response_batch_only' },
    logRows: [{ logId: 43, kind: 'attack', hasDetails: true, hasFormula: true }],
    supportObservations: [],
    attackObservations: [{
      logId: 43, actor: { key: 'ally:1', side: 'ally' }, skill: { name: 'Slash' }
    }]
  };
  assert.equal(refreshSession({
    ...input, turnNo: 6, eventEvidence: afterRefreshProtectorAction
  }).coverage.generatedScenarioCount, 2,
  "the refreshed pair's clock starts from the same-protector refresh event");
}

// Match-scoped session memory retains a logged Aegis relation across
// subsequent cursor batches, consumes only later actions by that protector,// Match-scoped session memory retains a logged Aegis relation across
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

  // Crossing the retention span after only one protector-owned action is
  // not proof of expiry. Preserve the relation and withhold every world.
  {
    let builderCalls = 0;
    const spanSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          builderCalls += 1;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      },
      maxLogSpan: 2
    });
    assert.equal(spanSession(input).coverage.generatedScenarioCount, 3);
    assert.equal(spanSession({
      ...input, turnNo: 5, eventEvidence: otherActorBatch
    }).coverage.generatedScenarioCount, 3,
    'another actor-owned action does not advance the protector clock');
    assert.equal(spanSession({
      ...input, turnNo: 6, eventEvidence: protectorActionBatch
    }).coverage.generatedScenarioCount, 2,
    'one observed protector-owned action narrows the retained alternatives to two');
    const beyondSpanBatch = structuredClone(otherActorBatch);
    beyondSpanBatch.turnNo = 7;
    beyondSpanBatch.cursor = {
      sinceLogId: 43, lastLogId: 44, status: 'contiguous_response_batch_only'
    };
    beyondSpanBatch.logRows = [{ logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }];
    beyondSpanBatch.attackObservations = [{
      logId: 44, actor: { key: 'ally:2', side: 'ally' }, skill: { name: 'Slash' }
    }];
    assert.throws(() => spanSession({
      ...input, turnNo: 7, eventEvidence: beyondSpanBatch
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_relation_retention_span_exceeded',
    'a relation beyond the retention span with fewer than two protector actions must fail closed');
    assert.equal(spanSession.getStatus().activeRecipientCount, 1,
      'the unresolved relation is not silently deleted at the retention bound');
    assert.equal(spanSession.getStatus().coverageComplete, false);
    assert.equal(spanSession.getStatus().coverageFailure, 'aegis_relation_retention_span_exceeded');
    assert.equal(builderCalls, 3, 'no hypothesis builder or partial ranking runs after coverage is incomplete');
  }

  session.reset();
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
  assert.throws(() => gapSession({ ...input, turnNo: 5, eventEvidence: gapBatch }),
    error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_session_cursor_discontinuity',
    'a cursor discontinuity must disclose incomplete retained relation coverage');
  assert.equal(gapSession.getStatus().activeRecipientCount, 0);
  assert.equal(gapSession.getStatus().coverageComplete, false);

  const mismatchedTurnSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  mismatchedTurnSession(input);
  const mismatchedTurnEvidence = structuredClone(otherActorBatch);
  mismatchedTurnEvidence.turnNo = 6;
  assert.throws(() => mismatchedTurnSession({
    ...input, turnNo: 5, eventEvidence: mismatchedTurnEvidence
  }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
    && error.coverageFailure === 'aegis_session_evidence_unverifiable',
  'a same-owner turn/evidence mismatch must retain history and disclose unverifiable session coverage');
  assert.equal(mismatchedTurnSession.getStatus().activeRecipientCount, 1);
  assert.equal(mismatchedTurnSession.getStatus().lastCursor, 41);
  assert.equal(mismatchedTurnSession.getStatus().coverageComplete, false);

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
  assert.throws(() => remappedSession({
    ...input, turnNo: 5, eventEvidence: otherActorBatch,
    nativeIdToBattleKey: swappedBattleKeys
  }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
    && error.coverageFailure === 'aegis_relation_identity_lost',
  'a remapped protector/recipient identity must withhold the unresolved group, not delete it');
  assert.equal(remappedSession.getStatus().activeRecipientCount, 1);
  assert.equal(remappedSession.getStatus().coverageComplete, false);

  // Invalid same-owner evidence must not reset an active session and discard
  // unresolved Aegis history. The failure remains sticky across a later valid
  // batch; only an explicit reset or a verified owner change may clear it.
  {
    let builderCalls = 0;
    const evidenceSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          builderCalls += 1;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.equal(evidenceSession(input).coverage.generatedScenarioCount, 3);
    assert.equal(builderCalls, 1);
    const invalidSameOwnerBatch = structuredClone(otherActorBatch);
    invalidSameOwnerBatch.cursor.status = 'response_batch_has_cursor_gaps';
    assert.throws(() => evidenceSession({
      ...input, turnNo: 5, eventEvidence: invalidSameOwnerBatch
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_session_evidence_unverifiable',
    'a malformed same-owner evidence batch must latch incomplete session coverage');
    assert.equal(evidenceSession.getStatus().activeRecipientCount, 1,
      'unverifiable input must retain the unresolved relation rather than resetting history');
    assert.equal(evidenceSession.getStatus().lastCursor, 41,
      'unverifiable input must not advance or erase the last verified cursor');
    assert.equal(evidenceSession.getStatus().coverageComplete, false);
    assert.equal(builderCalls, 1,
      'the invalid batch must not call the hypothesis builder');

    assert.throws(() => evidenceSession({
      ...input, turnNo: 5, eventEvidence: otherActorBatch
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_session_evidence_unverifiable',
    'a later valid same-owner event cannot silently restart an incomplete session');
    assert.equal(evidenceSession.getStatus().activeRecipientCount, 1);
    assert.equal(builderCalls, 1,
      'the subsequent valid batch must remain blocked before hypothesis generation');

    evidenceSession.reset();
    assert.equal(evidenceSession.getStatus().activeRecipientCount, 0);
    assert.equal(evidenceSession.getStatus().coverageComplete, true);
    assert.equal(evidenceSession(input).coverage.generatedScenarioCount, 3,
      'an explicit reset is the intentional recovery boundary');
    assert.equal(builderCalls, 2);
  }

  // A malformed native-ID bridge is equally unverifiable for an active
  // session. Do not erase existing relation history and then rank a later
  // batch against only newly observed groups.
  {
    let builderCalls = 0;
    const mappingSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          builderCalls += 1;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.equal(mappingSession(input).coverage.generatedScenarioCount, 3);
    assert.equal(builderCalls, 1);
    const duplicateBattleKeyMap = {
      'paladin-1': 'ally:1',
      'warrior-2': 'ally:1',
      'rogue-1': 'enemy:1'
    };
    assert.throws(() => mappingSession({
      ...input,
      turnNo: 5,
      eventEvidence: otherActorBatch,
      nativeIdToBattleKey: duplicateBattleKeyMap
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_session_mapping_unverifiable',
    'a duplicate battle-key mapping must fail closed without resetting an active Aegis session');
    assert.equal(mappingSession.getStatus().activeRecipientCount, 1);
    assert.equal(mappingSession.getStatus().lastCursor, 41);
    assert.equal(mappingSession.getStatus().coverageComplete, false);
    assert.equal(builderCalls, 1);

    assert.throws(() => mappingSession({
      ...input, turnNo: 5, eventEvidence: otherActorBatch
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_session_mapping_unverifiable',
    'a later valid batch cannot erase the sticky native-ID mapping coverage failure');
    assert.equal(mappingSession.getStatus().activeRecipientCount, 1);
    assert.equal(builderCalls, 1,
      'neither the malformed map nor a later valid batch may score an incomplete session');

    mappingSession.reset();
    assert.equal(mappingSession.getStatus().coverageComplete, true);
    assert.equal(mappingSession(input).coverage.generatedScenarioCount, 3);
    assert.equal(builderCalls, 2);
  }

  // A new owner is the other legitimate history boundary. Even an invalid
  // first batch for that verified new match cannot retain the prior match's
  // relations or sticky coverage failure.
  {
    const ownerChangeSession = createLiveMechanicsHypothesisSession({
      decisionModule: LiveHypothesisDecision
    });
    ownerChangeSession(input);
    const invalidNewOwnerEvidence = structuredClone(otherActorBatch);
    invalidNewOwnerEvidence.matchId = '7002';
    invalidNewOwnerEvidence.cursor.status = 'response_batch_has_cursor_gaps';
    assert.equal(ownerChangeSession({
      ...input,
      matchId: 7002,
      turnNo: 5,
      eventEvidence: invalidNewOwnerEvidence
    }), null);
    assert.equal(ownerChangeSession.getStatus().matchId, null);
    assert.equal(ownerChangeSession.getStatus().activeRecipientCount, 0);
    assert.equal(ownerChangeSession.getStatus().coverageComplete, true,
      'a verified match change cleanly retires the previous session history');
  }
}


// Only a typed R246 Poison event in this contiguous response batch may create
// missing-field-only, probability-free duration alternatives.
{
  const poisonObservation = {
    matchId: 7001,
    logId: 41,
    kind: 'status',
    source: 'pvp_battle_state.php',
    actor: { key: 'enemy:1', side: 'enemy' },
    target: { key: 'ally:2', side: 'ally' },
    effect: 'Poison',
    effectSource: {
      status: 'single_field', field: 'effect', fieldState: 'nonempty_string',
      fieldStates: { effect: 'nonempty_string', curse: 'absent', status: 'absent' }
    },
    durationFullTurns: 3,
    durationFullTurnsSource: {
      status: 'single_field', field: 'duration_full_turns', fieldState: 'number_positive',
      fieldStates: { duration_full_turns: 'number_positive', duration_turns: 'absent' }
    },
    temporalScope: 'event_application_or_refresh_requires_lifecycle_reducer'
  };
  const poisonEvidence = {
    ...eventEvidence,
    logRows: [{ logId: 41, kind: 'status', hasDetails: true, hasFormula: true }],
    supportObservations: [],
    effectObservations: [poisonObservation]
  };
  const poisonInput = { ...input, eventEvidence: poisonEvidence };
  const poisonSet = buildLiveMechanicsHypothesisSet(poisonInput);
  assert.equal(poisonSet.coverage.hypothesisGroupCount, 1);
  assert.equal(poisonSet.coverage.generatedScenarioCount, 5);
  assert.equal(poisonSet.hiddenStateSet.complete, false);
  assert.equal(poisonSet.hiddenStateSet.probabilitiesAssigned, false);
  assert.deepEqual(poisonSet.scenarios.map(scenario => {
    const recipient = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return Object.hasOwn(recipient, 'poisonTurns') ? recipient.poisonTurns : 'baseline-unchanged';
  }), ['baseline-unchanged', 0, 1, 2, 3],
  'the event-time duration supplies the upper bound; all intermediate remaining clocks stay explicit');
  assert.equal(poisonSet.scenarios.every(scenario => scenario.hypothesisOnly && !scenario.syntheticOnly), true);
  assert.equal(poisonSet.hiddenStateSet.evidenceRefs.includes('live-response:7001:log:41'), true);
  assert.equal(Object.hasOwn(poisonInput.currentRoster[1], 'poisonTurns'), false,
    'same-response Poison hypotheses must not mutate the observed baseline');

  // Four mapped recipients with a duration-one event each create 3^4 = 81
  // complete worlds (baseline plus remaining counters 0 and 1). The provider
  // must pass all four groups to the global 64-world guard and refuse the set;
  // truncating to the last three groups would incorrectly yield 27 worlds.
  {
    const fourRecipientRoster = [
      ...structuredClone(roster),
      { id: 'warrior-3', side: 'ally', position: 3, hp: 80, alive: true },
      { id: 'warrior-4', side: 'ally', position: 4, hp: 75, alive: true },
      { id: 'cleric-5', side: 'ally', position: 5, hp: 75, alive: true }
    ];
    const fourRecipientMap = {
      ...nativeIdToBattleKey,
      'warrior-3': 'ally:3',
      'warrior-4': 'ally:4',
      'cleric-5': 'ally:5'
    };
    const fourRecipients = [
      { id: 'warrior-2', key: 'ally:2' },
      { id: 'warrior-3', key: 'ally:3' },
      { id: 'warrior-4', key: 'ally:4' },
      { id: 'cleric-5', key: 'ally:5' }
    ];
    const fourRecipientEvidence = {
      ...poisonEvidence,
      cursor: { ...poisonEvidence.cursor, lastLogId: 44 },
      logRows: [41, 42, 43, 44].map(logId => ({
        logId, kind: 'status', hasDetails: true, hasFormula: true
      })),
      effectObservations: fourRecipients.map((recipient, index) => ({
        ...poisonObservation,
        logId: 41 + index,
        target: { key: recipient.key, side: 'ally' },
        durationFullTurns: 1
      }))
    };
    let observedRecipientGroupCount = 0;
    const refusedFourRecipientSet = buildLiveMechanicsHypothesisSet({
      ...poisonInput,
      currentRoster: fourRecipientRoster,
      nativeIdToBattleKey: fourRecipientMap,
      eventEvidence: fourRecipientEvidence,
      decisionModule: {
        buildLiveHypothesisSet(options) {
          observedRecipientGroupCount = options.hypothesisGroups.length;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.equal(observedRecipientGroupCount, 4,
      'all four eligible recipients must reach the global world-count guard');
    assert.equal(refusedFourRecipientSet, null,
      'the full 81-world Poison set must be refused instead of ranking a truncated subset');
  }

  // Two same-response applications to one recipient cannot be collapsed to
  // the latest event: an earlier longer application may still bound the
  // remaining clock, and stack/refresh ordering has no verified reducer.
  const repeatedPoisonApplication = buildLiveMechanicsHypothesisSet({
    ...poisonInput,
    eventEvidence: {
      ...poisonEvidence,
      cursor: { ...poisonEvidence.cursor, lastLogId: 42 },
      logRows: [41, 42].map(logId => ({
        logId, kind: 'status', hasDetails: true, hasFormula: true
      })),
      effectObservations: [
        poisonObservation,
        { ...poisonObservation, logId: 42, durationFullTurns: 1 }
      ]
    }
  });
  assert.equal(repeatedPoisonApplication, null,
    'multiple same-response Poison applications to one recipient require a lifecycle reducer and must not select only the latest duration');

  // A valid Poison event plus a second status row with ambiguous effect
  // aliases cannot be treated as a complete one-recipient world set: the
  // privacy projection withholds raw alias values, so the second row may
  // represent another Poison application.
  const mixedAmbiguousEffect = buildLiveMechanicsHypothesisSet({
    ...poisonInput,
    eventEvidence: {
      ...poisonEvidence,
      cursor: { ...poisonEvidence.cursor, lastLogId: 42 },
      logRows: [41, 42].map(logId => ({
        logId, kind: 'status', hasDetails: true, hasFormula: true
      })),
      effectObservations: [
        poisonObservation,
        {
          ...poisonObservation,
          logId: 42,
          effect: null,
          effectSource: {
            status: 'ambiguous_multiple_fields',
            field: null,
            fieldState: null,
            fieldStates: {
              effect: 'nonempty_string',
              curse: 'nonempty_string',
              status: 'absent'
            }
          }
        }
      ]
    }
  });
  assert.equal(mixedAmbiguousEffect, null,
    'a same-response ambiguous effect identity must refuse a partial Poison world set');

  // A second exact Poison application with ambiguous duration aliases is
  // likewise not ignorable when another valid Poison event exists.
  const mixedAmbiguousDuration = buildLiveMechanicsHypothesisSet({
    ...poisonInput,
    eventEvidence: {
      ...poisonEvidence,
      cursor: { ...poisonEvidence.cursor, lastLogId: 42 },
      logRows: [41, 42].map(logId => ({
        logId, kind: 'status', hasDetails: true, hasFormula: true
      })),
      effectObservations: [
        poisonObservation,
        {
          ...poisonObservation,
          logId: 42,
          durationFullTurns: null,
          durationFullTurnsSource: {
            status: 'ambiguous_multiple_fields',
            field: null,
            fieldState: null,
            fieldStates: {
              duration_full_turns: 'number_positive',
              duration_turns: 'number_positive'
            }
          }
        }
      ]
    }
  });
  assert.equal(mixedAmbiguousDuration, null,
    'a recognized Poison event with ambiguous duration must not be skipped beside another valid Poison event');

  // A recognized Poison observation without its exact matching source log row
  // is not a complete same-response event. Do not silently drop it when a
  // different well-bound Poison row could otherwise produce a partial set.
  const mixedUnboundPoisonLog = buildLiveMechanicsHypothesisSet({
    ...poisonInput,
    eventEvidence: {
      ...poisonEvidence,
      cursor: { ...poisonEvidence.cursor, lastLogId: 42 },
      logRows: [{
        logId: 41, kind: 'status', hasDetails: true, hasFormula: true
      }],
      effectObservations: [
        poisonObservation,
        { ...poisonObservation, logId: 42, durationFullTurns: 1 }
      ]
    }
  });
  assert.equal(mixedUnboundPoisonLog, null,
    'a second recognized Poison row without an exact source log binding must refuse a partial set');

  // Exercise each emitted world through the maintained Engine's actual
  // recipient-owner-start Poison tick and recipient-owner-end clock decrement.
  // The unchanged no-field baseline keeps the Engine's default inactive clock;
  // the separately patched zero world records an explicit expired counter.
  // Every positive remaining-counter alternative produces exactly that many
  // owner-start ticks before expiring.
  for (const scenario of poisonSet.scenarios) {
    const recipient = scenario.initialState.find(unit => unit.id === 'warrior-2');
    const expectedTurns = Object.prototype.hasOwnProperty.call(recipient, 'poisonTurns')
      ? recipient.poisonTurns : 0;
    const engineRecipient = effects.makeCombatant({
      id: recipient.id,
      side: recipient.side,
      maxHP: 1000,
      hp: 1000,
      poisonTurns: expectedTurns
    });
    let poisonTicks = 0;
    for (let ownerTurn = 0; ownerTurn < 4 && engineRecipient.poisonTurns > 0; ownerTurn += 1) {
      const startEvents = effects.tickStartOfOwnerTurn(engineRecipient);
      poisonTicks += startEvents.filter(event => event.tag === 'poison_tick').length;
      effects.advanceOwnerTurn(engineRecipient);
    }
    assert.equal(poisonTicks, expectedTurns,
      'the ' + expectedTurns + '-turn world must produce exactly ' + expectedTurns + ' owner-start Poison ticks');
    assert.equal(engineRecipient.poisonTurns, 0,
      'the Engine must consume each explicit Poison counter at recipient owner-end');
    assert.equal(engineRecipient.hp, 1000 - expectedTurns * 10,
      'each world must produce its exact 1%-maxHP Poison tick total');
  }

  // Full discrete duration coverage is accepted only while the complete
  // baseline + remaining-counter world set fits the global 64-world ceiling.
  const atScenarioCap = buildLiveMechanicsHypothesisSet({
    ...poisonInput,
    eventEvidence: {
      ...poisonEvidence,
      effectObservations: [{ ...poisonObservation, durationFullTurns: 62 }]
    }
  });
  assert.equal(atScenarioCap.coverage.generatedScenarioCount, 64);
  assert.deepEqual(
    atScenarioCap.scenarios.map(scenario => {
      const recipient = scenario.initialState.find(unit => unit.id === 'warrior-2');
      return Object.hasOwn(recipient, 'poisonTurns') ? recipient.poisonTurns : 'baseline-unchanged';
    }).slice(0, 4),
    ['baseline-unchanged', 0, 1, 2]
  );
  assert.equal(
    atScenarioCap.scenarios.at(-1).initialState.find(unit => unit.id === 'warrior-2').poisonTurns,
    62
  );
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...poisonInput,
    eventEvidence: {
      ...poisonEvidence,
      effectObservations: [{ ...poisonObservation, durationFullTurns: 63 }]
    }
  }), null, 'an event duration that would exceed the 64-world cap is refused, not sampled');

  const poisonLegalActions = [
    { actionId: 'slash', actorId: 'paladin-1', skill: { name: 'Slash' }, targetId: 'rogue-1' },
    { actionId: 'guard', actorId: 'paladin-1', skill: { name: 'Guard' }, targetId: 'paladin-1' }
  ];
  let poisonScoredWorlds = 0;
  const poisonRanking = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: poisonSet,
    actorId: 'paladin-1',
    legalActions: poisonLegalActions,
    scoreScenario({ legalActions: candidates }) {
      poisonScoredWorlds += 1;
      assert.deepEqual(candidates, poisonLegalActions,
        'every Poison world must receive the same verified current legal-action array');
      return { rankedActions: candidates.map((action, index) => ({
        action, decisionScore: index === 0 ? 0.6 : 0.4
      })) };
    }
  });
  assert.equal(poisonScoredWorlds, 5);
  assert.equal(poisonRanking.worldCount, 5);
  assert.equal(poisonRanking.candidateSetUnchangedAcrossWorlds, true);
  assert.equal(poisonRanking.probabilitiesAssigned, false);
  assert.equal(poisonRanking.liveSubmissionAuthorized, false);

  for (const [field, value] of [
    ['poisonTurns', 0], ['poisonTurns', null], ['poisonTurns', 'malformed'],
    ['poisoned', false], ['poisoned', true], ['poisoned', null], ['poisoned', 'malformed']
  ]) {
    const sourceRoster = structuredClone(roster);
    sourceRoster[1][field] = value;
    assert.equal(buildLiveMechanicsHypothesisSet({
      ...poisonInput, currentRoster: sourceRoster
    }), null,
    'source-present ' + field + ' must suppress Poison hypotheses even when its value is ' + String(value));
  }

  const invalidObservations = [
    { ...poisonObservation, effect: 'poison' },
    { ...poisonObservation, effect: 'Burn' },
    { ...poisonObservation, effectSource: { status: 'ambiguous_multiple_fields', field: null, fieldState: null } },
    { ...poisonObservation, durationFullTurnsSource: { status: 'ambiguous_multiple_fields', field: null, fieldState: null } },
    { ...poisonObservation, kind: 'attack' },
    { ...poisonObservation, source: 'unverified-source' },
    { ...poisonObservation, temporalScope: 'current_remaining_status' },
    { ...poisonObservation, durationFullTurns: '3' },
    { ...poisonObservation, durationFullTurns: 0 },
    { ...poisonObservation, durationFullTurns: -1 },
    { ...poisonObservation, durationFullTurns: 1.5 },
    { ...poisonObservation, durationFullTurns: Number.MAX_SAFE_INTEGER + 1 },
    { ...poisonObservation, logId: 40 },
    { ...poisonObservation, logId: 42 },
    { ...poisonObservation, matchId: 999 },
    { ...poisonObservation, actor: { key: 'unmapped:actor', side: 'enemy' } },
    { ...poisonObservation, target: { key: 'unmapped:target', side: 'ally' } },
    { ...poisonObservation, target: { key: 'ally:2', side: 'enemy' } },
    { ...poisonObservation, actor: { key: 'enemy:1' } },
    { ...poisonObservation, target: { key: 'ally:2' } },
    { ...poisonObservation, kind: 'passive' }
  ];
  for (const observation of invalidObservations) {
    assert.equal(buildLiveMechanicsHypothesisSet({
      ...poisonInput,
      eventEvidence: { ...poisonEvidence, effectObservations: [observation] }
    }), null, 'malformed or unbound Poison observation must not create a hypothesis');
  }
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...poisonInput,
    eventEvidence: {
      ...poisonEvidence,
      cursor: { ...poisonEvidence.cursor, status: 'response_batch_has_cursor_gaps' }
    }
  }), null, 'gapped response batches cannot create Poison worlds');


  assert.equal(buildLiveMechanicsHypothesisSet({
    ...poisonInput,
    eventEvidence: {
      ...poisonEvidence,
      logRows: [{ logId: 41, kind: 'support', hasDetails: true, hasFormula: true }]
    }
  }), null, 'a typed Poison observation must match the exact R246 source log row kind');

  // Four eligible duration-one Poison recipients create 3^4=81 worlds.
  // The provider must pass all four recipient groups to the complete-product
  // guard; it must not keep only the three latest log rows and return a
  // seemingly complete 27-world ranking.
  {
    const manyPoisonRoster = [
      ...structuredClone(roster),
      { id: 'warrior-3', side: 'ally', position: 3, hp: 80, alive: true },
      { id: 'warrior-4', side: 'ally', position: 4, hp: 75, alive: true },
      { id: 'warrior-5', side: 'ally', position: 5, hp: 70, alive: true }
    ];
    const manyPoisonNativeMap = {
      ...nativeIdToBattleKey,
      'warrior-3': 'ally:3',
      'warrior-4': 'ally:4',
      'warrior-5': 'ally:5'
    };
    const manyPoisonEvidence = {
      ...poisonEvidence,
      cursor: { sinceLogId: 40, lastLogId: 44, status: 'contiguous_response_batch_only' },
      logRows: [41, 42, 43, 44].map(logId => ({
        logId, kind: 'status', hasDetails: true, hasFormula: true
      })),
      effectObservations: [
        ['ally:2', 41], ['ally:3', 42], ['ally:4', 43], ['ally:5', 44]
      ].map(([target, logId]) => ({
        ...poisonObservation,
        logId,
        target: { key: target, side: 'ally' },
        durationFullTurns: 1
      }))
    };
    const builderCalls = [];
    const oversizedPoisonSet = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: manyPoisonRoster,
      nativeIdToBattleKey: manyPoisonNativeMap,
      eventEvidence: manyPoisonEvidence,
      decisionModule: {
        buildLiveHypothesisSet(options) {
          builderCalls.push(options.hypothesisGroups.length);
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.deepEqual(builderCalls, [4],
      'the complete four-recipient set reaches the global scenario-count guard');
    assert.equal(oversizedPoisonSet, null,
      '81 complete worlds are refused rather than truncating one eligible recipient');
  }

  // The same no-truncation rule applies to the existing Aegis groups:
  // four eligible recipients each have three clock alternatives (81 worlds).
  {
    const manyAegisRoster = [
      ...structuredClone(roster),
      { id: 'warrior-3', side: 'ally', position: 3, hp: 80, alive: true },
      { id: 'warrior-4', side: 'ally', position: 4, hp: 75, alive: true },
      { id: 'warrior-5', side: 'ally', position: 5, hp: 70, alive: true }
    ];
    const manyAegisNativeMap = {
      ...nativeIdToBattleKey,
      'warrior-3': 'ally:3',
      'warrior-4': 'ally:4',
      'warrior-5': 'ally:5'
    };
    const manyAegisEvidence = {
      ...eventEvidence,
      cursor: { sinceLogId: 40, lastLogId: 44, status: 'contiguous_response_batch_only' },
      logRows: [41, 42, 43, 44].map(logId => ({
        logId, kind: 'support', hasDetails: true, hasFormula: true
      })),
      supportObservations: [
        ['ally:2', 41], ['ally:3', 42], ['ally:4', 43], ['ally:5', 44]
      ].map(([target, logId]) => ({
        logId,
        actor: { key: 'ally:1', side: 'ally' },
        target: { key: target, side: 'ally' },
        skill: { name: 'Aegis Intervention' }
      })),
      effectObservations: []
    };
    const builderCalls = [];
    const oversizedAegisSet = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: manyAegisRoster,
      nativeIdToBattleKey: manyAegisNativeMap,
      eventEvidence: manyAegisEvidence,
      decisionModule: {
        buildLiveHypothesisSet(options) {
          builderCalls.push(options.hypothesisGroups.length);
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.deepEqual(builderCalls, [4],
      'the complete four-recipient Aegis set reaches the global scenario-count guard');
    assert.equal(oversizedAegisSet, null,
      '81 complete worlds are refused rather than truncating one eligible Aegis recipient');
  }

  // Six unresolved Aegis recipients (three on each side) each have two
  // remaining-clock alternatives after one protector-owned action. The full
  // set is exactly 64 worlds; the default five-recipient session bound must
  // withhold ranking rather than evicting one recipient and scoring 32.
  {
    const sixRecipientRoster = [
      { id: 'paladin-1', side: 'ally', position: 1, hp: 100, alive: true },
      { id: 'warrior-2', side: 'ally', position: 2, hp: 70, alive: true },
      { id: 'warrior-3', side: 'ally', position: 3, hp: 80, alive: true },
      { id: 'warrior-4', side: 'ally', position: 4, hp: 75, alive: true },
      { id: 'cleric-5', side: 'ally', position: 5, hp: 75, alive: true },
      { id: 'rogue-1', side: 'enemy', position: 1, hp: 90, alive: true },
      { id: 'rogue-2', side: 'enemy', position: 2, hp: 85, alive: true },
      { id: 'rogue-3', side: 'enemy', position: 3, hp: 80, alive: true },
      { id: 'rogue-4', side: 'enemy', position: 4, hp: 75, alive: true },
      { id: 'rogue-5', side: 'enemy', position: 5, hp: 70, alive: true }
    ];
    const sixRecipientMap = {
      'paladin-1': 'ally:1', 'warrior-2': 'ally:2', 'warrior-3': 'ally:3',
      'warrior-4': 'ally:4', 'cleric-5': 'ally:5',
      'rogue-1': 'enemy:1', 'rogue-2': 'enemy:2', 'rogue-3': 'enemy:3',
      'rogue-4': 'enemy:4', 'rogue-5': 'enemy:5'
    };
    const sixRecipientRows = [
      { logId: 41, actorKey: 'ally:1', targetKey: 'ally:2' },
      { logId: 42, actorKey: 'ally:1', targetKey: 'ally:3' },
      { logId: 43, actorKey: 'ally:1', targetKey: 'ally:4' },
      { logId: 45, actorKey: 'enemy:1', targetKey: 'enemy:2' },
      { logId: 46, actorKey: 'enemy:1', targetKey: 'enemy:3' },
      { logId: 47, actorKey: 'enemy:1', targetKey: 'enemy:4' }
    ];
    const sixRecipientEvidence = {
      ...eventEvidence,
      cursor: { sinceLogId: 40, lastLogId: 48, status: 'contiguous_response_batch_only' },
      logRows: Array.from({ length: 8 }, (_, index) => ({
        logId: 41 + index, kind: 'support', hasDetails: true, hasFormula: true
      })),
      supportObservations: [
        ...sixRecipientRows.map(row => ({
          logId: row.logId,
          actor: { key: row.actorKey, side: row.actorKey.startsWith('ally:') ? 'ally' : 'enemy' },
          target: { key: row.targetKey, side: row.targetKey.startsWith('ally:') ? 'ally' : 'enemy' },
          skill: { name: 'Aegis Intervention' },
          observedProtectorActions: 1
        })),
        {
          logId: 44, actor: { key: 'ally:1', side: 'ally' },
          target: { key: 'ally:2', side: 'ally' }, skill: { name: 'Blessed Recovery' }
        },
        {
          logId: 48, actor: { key: 'enemy:1', side: 'enemy' },
          target: { key: 'enemy:2', side: 'enemy' }, skill: { name: 'Blessed Recovery' }
        }
      ],
      attackObservations: [],
      effectObservations: []
    };
    const fullSixRecipientSet = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: sixRecipientRoster,
      nativeIdToBattleKey: sixRecipientMap,
      eventEvidence: sixRecipientEvidence,
      decisionModule: LiveHypothesisDecision
    });
    assert.equal(fullSixRecipientSet.coverage.hypothesisGroupCount, 6);
    assert.equal(fullSixRecipientSet.coverage.generatedScenarioCount, 64,
      'six recipients with two alternatives each form the complete 64-world boundary');
    let builderCalls = 0;
    const sixRecipientSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          builderCalls += 1;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.throws(() => sixRecipientSession({
      ...input,
      currentRoster: sixRecipientRoster,
      nativeIdToBattleKey: sixRecipientMap,
      eventEvidence: sixRecipientEvidence
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_recipient_tracking_limit_exceeded',
    'six two-option recipient groups must fail closed at the five-recipient state bound');
    assert.equal(sixRecipientSession.getStatus().activeRecipientCount, 5);
    assert.equal(sixRecipientSession.getStatus().coverageComplete, false);
    assert.equal(sixRecipientSession.getStatus().coverageFailure, 'aegis_recipient_tracking_limit_exceeded');
    assert.equal(builderCalls, 0, 'the session may not ask the decision builder to score an incomplete recipient subset');
  }

  // Three Aegis recipients plus three Poison recipients would create a
  // 3^6=729-world Cartesian product. The provider/decision boundary must
  // refuse it before scoring; it must not pass an order-biased 64-world
  // prefix to the current worst-case ranker.
  {
    const combinedRoster = [
      ...structuredClone(roster),
      { id: 'warrior-3', side: 'ally', position: 3, hp: 80, alive: true },
      { id: 'warrior-4', side: 'ally', position: 4, hp: 75, alive: true },
      { id: 'rogue-2', side: 'enemy', position: 2, hp: 85, alive: true },
      { id: 'rogue-3', side: 'enemy', position: 3, hp: 80, alive: true }
    ];
    const combinedNativeMap = {
      ...nativeIdToBattleKey,
      'warrior-3': 'ally:3',
      'warrior-4': 'ally:4',
      'rogue-2': 'enemy:2',
      'rogue-3': 'enemy:3'
    };
    const combinedEvidence = {
      ...poisonEvidence,
      cursor: { sinceLogId: 40, lastLogId: 46, status: 'contiguous_response_batch_only' },
      logRows: [
        ...[41, 42, 43].map(logId => ({ logId, kind: 'support', hasDetails: true, hasFormula: true })),
        ...[44, 45, 46].map(logId => ({ logId, kind: 'status', hasDetails: true, hasFormula: true }))
      ],
      supportObservations: ['ally:2', 'ally:3', 'ally:4'].map((target, index) => ({
        logId: 41 + index,
        actor: { key: 'ally:1', side: 'ally' },
        target: { key: target, side: 'ally' },
        skill: { name: 'Aegis Intervention' },
        temporalScope: 'event_outcome_raw_detail_requires_type_specific_projection'
      })),
      effectObservations: [
        ['enemy:1', 44], ['enemy:2', 45], ['enemy:3', 46]
      ].map(([target, logId]) => ({
        ...poisonObservation,
        logId,
        actor: { key: 'ally:1', side: 'ally' },
        target: { key: target, side: 'enemy' },
        matchId: 7001
      }))
    };
    const builderCalls = [];
    const combined = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: combinedRoster,
      nativeIdToBattleKey: combinedNativeMap,
      eventEvidence: combinedEvidence,
      decisionModule: {
        buildLiveHypothesisSet(options) {
          builderCalls.push(options.hypothesisGroups.length);
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.deepEqual(builderCalls, [6],
      'all three Aegis and all three Poison groups are considered before the global scenario cap');
    assert.equal(combined, null,
      'the six-group 729-world product is refused, not reduced to a biased 64-world prefix');
  }

  // Poison alternatives are one-response only: unlike retained Aegis clocks,
  // they are not carried across a later poll without a new typed effect row.
  const poisonSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  assert.equal(poisonSession(poisonInput).coverage.generatedScenarioCount, 5);
  assert.equal(poisonSession.getStatus().activeRecipientCount, 0,
    'Poison worlds do not create a retained Aegis relation');
  const nextBatch = {
    ...poisonEvidence,
    turnNo: 5,
    cursor: { sinceLogId: 41, lastLogId: 42, status: 'contiguous_response_batch_only' },
    logRows: [{ logId: 42, kind: 'attack', hasDetails: true, hasFormula: true }],
    attackObservations: [],
    supportObservations: [],
    effectObservations: []
  };
  assert.equal(poisonSession({ ...poisonInput, turnNo: 5, eventEvidence: nextBatch }), null,
    'event-time Poison duration is not silently retained as a current remaining clock');
  assert.equal(poisonSession.getStatus().lastCursor, 42);
}


 
// R246 Bleed event projections have an explicit same-response contract. The
// event duration is not a remaining clock and no stack count is exposed, so
// enumerate the unchanged baseline, expiry, and every Engine-valid pair.
{
  const bleedObservation = {
    matchId: 7001,
    logId: 41,
    kind: 'status',
    source: 'pvp_battle_state.php',
    actor: { key: 'enemy:1', side: 'enemy' },
    target: { key: 'ally:2', side: 'ally' },
    effect: 'Bleed',
    effectSource: {
      status: 'single_field', field: 'effect', fieldState: 'nonempty_string',
      fieldStates: { effect: 'nonempty_string', curse: 'absent', status: 'absent' }
    },
    durationFullTurns: 2,
    durationFullTurnsSource: {
      status: 'single_field', field: 'duration_full_turns', fieldState: 'number_positive',
      fieldStates: { duration_full_turns: 'number_positive', duration_turns: 'absent' }
    },
    temporalScope: 'event_application_or_refresh_requires_lifecycle_reducer'
  };
  const bleedEvidence = {
    ...eventEvidence,
    cursor: { sinceLogId: 40, lastLogId: 41, status: 'contiguous_response_batch_only' },
    logRows: [{ logId: 41, kind: 'status', hasDetails: true, hasFormula: true }],
    supportObservations: [],
    effectObservations: [bleedObservation]
  };
  const bleedInput = {
    ...input,
    currentRoster: structuredClone(roster),
    eventEvidence: bleedEvidence
  };
  const builderCalls = [];
  const bleedSet = buildLiveMechanicsHypothesisSet({
    ...bleedInput,
    decisionModule: {
      buildLiveHypothesisSet(options) {
        builderCalls.push(options.hypothesisGroups.length);
        return LiveHypothesisDecision.buildLiveHypothesisSet(options);
      }
    }
  });
  assert.deepEqual(builderCalls, [1], 'one uniquely joined Bleed event creates one recipient group');
  assert.equal(bleedSet.coverage.hypothesisGroupCount, 1);
  assert.equal(bleedSet.coverage.generatedScenarioCount, 8,
    'duration two yields baseline + expiry + all six stack/remaining-clock pairs');
  assert.equal(bleedSet.hiddenStateSet.complete, false);
  assert.equal(bleedSet.hiddenStateSet.probabilitiesAssigned, false);
  assert.deepEqual(bleedSet.scenarios.map(scenario => {
    const recipient = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return [
      Object.hasOwn(recipient, 'bleedStacks') ? recipient.bleedStacks : 'baseline',
      Object.hasOwn(recipient, 'bleedTurns') ? recipient.bleedTurns : 'baseline'
    ];
  }), [
    ['baseline', 'baseline'],
    [0, 0],
    [1, 1], [2, 1], [3, 1],
    [1, 2], [2, 2], [3, 2]
  ], 'all bounded pairs are enumerated and the unchanged baseline remains explicit');
  assert.equal(bleedSet.scenarios.every(row => row.syntheticOnly === false && row.hypothesisOnly), true);
  assert.equal(Object.hasOwn(bleedInput.currentRoster[1], 'bleedStacks'), false);
  assert.equal(Object.hasOwn(bleedInput.currentRoster[1], 'bleedTurns'), false,
    'Bleed hypothesis expansion must not mutate either source baseline field');

  // A typed status observation from the wrong match/turn, outside this cursor,
  // or without its exact same-response source-log join cannot create worlds.
  for (const alteredEvidence of [
    { ...bleedEvidence, matchId: '7002' },
    { ...bleedEvidence, turnNo: 5 },
    {
      ...bleedEvidence,
      cursor: { sinceLogId: 40, lastLogId: 41, status: 'contiguous_response_batch_only' },
      effectObservations: [{ ...bleedObservation, logId: 42 }],
      logRows: [{ logId: 42, kind: 'status', hasDetails: true, hasFormula: true }]
    },
    {
      ...bleedEvidence,
      logRows: [{ logId: 41, kind: 'support', hasDetails: true, hasFormula: true }]
    },
    {
      ...bleedEvidence,
      effectObservations: [{ ...bleedObservation, target: { key: 'ally:5', side: 'ally' } }]
    }
  ]) {
    assert.equal(buildLiveMechanicsHypothesisSet({
      ...bleedInput, eventEvidence: alteredEvidence
    }), null, 'cross-response or incomplete log/actor/recipient joins refuse Bleed hypotheses');
  }

  // An already-observed counter (including explicit zero, null and malformed
  // source values) is never overwritten by a hidden-state hypothesis.
  for (const [field, value] of [
    ['bleedStacks', 0],
    ['bleedStacks', null],
    ['bleedStacks', 'malformed'],
    ['bleedTurns', 0],
    ['bleedTurns', null],
    ['bleedTurns', 'malformed']
  ]) {
    const currentRoster = structuredClone(roster);
    currentRoster[1][field] = value;
    assert.equal(buildLiveMechanicsHypothesisSet({
      ...bleedInput, currentRoster
    }), null, 'own source field ' + field + ' must not be replaced');
  }
  for (const field of ['bleedStacks', 'bleedTurns']) {
    const currentRoster = structuredClone(roster);
    currentRoster[1].sourceFieldStates = { [field]: 'number_zero' };
    assert.equal(buildLiveMechanicsHypothesisSet({
      ...bleedInput, currentRoster
    }), null, 'non-absent sourceFieldStates.' + field + ' must not be replaced');
  }

  // Multiple applications to the same recipient need a lifecycle reducer;
  // alias/duration ambiguity and out-of-domain durations refuse the whole set.
  const repeatedBleed = buildLiveMechanicsHypothesisSet({
    ...bleedInput,
    eventEvidence: {
      ...bleedEvidence,
      cursor: { sinceLogId: 40, lastLogId: 42, status: 'contiguous_response_batch_only' },
      logRows: [41, 42].map(logId => ({
        logId, kind: 'status', hasDetails: true, hasFormula: true
      })),
      effectObservations: [
        bleedObservation,
        { ...bleedObservation, logId: 42, durationFullTurns: 1 }
      ]
    }
  });
  assert.equal(repeatedBleed, null,
    'two same-recipient Bleed applications cannot be collapsed to one event');
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...bleedInput,
    eventEvidence: {
      ...bleedEvidence,
      effectObservations: [{
        ...bleedObservation,
        effectSource: {
          status: 'ambiguous_multiple_fields',
          field: null,
          fieldState: null,
          fieldStates: { effect: 'nonempty_string', curse: 'nonempty_string', status: 'absent' }
        }
      }]
    }
  }), null, 'ambiguous effect aliases cannot produce a partial Bleed group');
  for (const duration of [0, 21]) {
    assert.equal(buildLiveMechanicsHypothesisSet({
      ...bleedInput,
      eventEvidence: {
        ...bleedEvidence,
        effectObservations: [{ ...bleedObservation, durationFullTurns: duration }]
      }
    }), null, 'invalid or over-cap event duration ' + duration + ' refuses Bleed worlds');
  }
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...bleedInput,
    eventEvidence: {
      ...bleedEvidence,
      effectObservations: [{
        ...bleedObservation,
        durationFullTurns: null,
        durationFullTurnsSource: {
          status: 'ambiguous_multiple_fields',
          field: null,
          fieldState: null,
          fieldStates: { duration_full_turns: 'number_positive', duration_turns: 'number_positive' }
        }
      }]
    }
  }), null, 'ambiguous duration aliases refuse a partial Bleed group');

  // Three distinct duration-two recipients form 8^3 = 512 worlds; the
  // provider passes the complete group set to the global 64-world guard.
  const expandedRoster = [
    ...structuredClone(roster),
    { id: 'warrior-3', side: 'ally', position: 3, hp: 80, alive: true },
    { id: 'warrior-4', side: 'ally', position: 4, hp: 75, alive: true }
  ];
  const expandedMap = {
    ...nativeIdToBattleKey,
    'warrior-3': 'ally:3',
    'warrior-4': 'ally:4'
  };
  const expandedEvidence = {
    ...bleedEvidence,
    cursor: { sinceLogId: 40, lastLogId: 43, status: 'contiguous_response_batch_only' },
    logRows: [41, 42, 43].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [
      ['ally:2', 41], ['ally:3', 42], ['ally:4', 43]
    ].map(([key, logId]) => ({
      ...bleedObservation,
      logId,
      target: { key, side: 'ally' }
    }))
  };
  let completeBleedGroups = 0;
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...bleedInput,
    currentRoster: expandedRoster,
    nativeIdToBattleKey: expandedMap,
    eventEvidence: expandedEvidence,
    decisionModule: {
      buildLiveHypothesisSet(options) {
        completeBleedGroups = options.hypothesisGroups.length;
        return LiveHypothesisDecision.buildLiveHypothesisSet(options);
      }
    }
  }), null, 'the full 512-world Bleed product is refused rather than truncated');
  assert.equal(completeBleedGroups, 3,
    'all eligible Bleed recipients reach the global scenario-count guard');
}

console.log('Live mechanics hypothesis provider contract passed: Aegis clocks and one-response Poison worlds preserve source state and the current candidate set.');
