'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const effects = require('../src/core/effects.js');
const {
  buildLiveMechanicsHypothesisSet,
  createLiveMechanicsHypothesisSession
} = require('../src/strategy/live_mechanics_hypothesis_provider.js');
const LiveHypothesisDecision = require('../src/strategy/live_hypothesis_decision.js');
const { skillBook } = require('../src/core/skill_rules.js');
const AegisRecipientSets = require('../src/actions/aegis_recipient_sets_shared.js');

const roster = [
  { id: 'paladin-1', side: 'ally', position: 1, hp: 100, alive: true },
  {
    id: 'warrior-2', side: 'ally', position: 2, hp: 70, alive: true,
    sourceFieldStates: {
      poisonTurns: 'absent', poisoned: 'absent',
      bleedStacks: 'absent', bleedTurns: 'absent',
      burnTurns: 'absent', burnDamagePenaltyActive: 'absent', burnActionPending: 'absent'
    },
    frostfireEffectsFieldState: 'absent',
    effects: [], effectsFieldPresent: false, effectsFieldState: 'missing'
  },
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

// Exercise the materializer with multiple independent option groups, multiple
// state patches, and deduplicated unmodeled-event evidence. This is deliberately
// separate from the provider-derived baseline above so the iterator-poison test
// reaches every bounded materialization branch deterministically.
const expandedMaterializerInput = {
  matchId: 7001,
  turnNo: 4,
  actorId: 'paladin-1',
  baselineState: structuredClone(roster),
  sourceCursor: structuredClone(eventEvidence.cursor),
  hypothesisGroups: [
    {
      id: 'poison-clock-sensitivity',
      rationale: 'Compare the only two bounded Poison clock states while source fields are explicitly absent.',
      evidenceRefs: ['fixture://status/poison/clock'],
      options: [
        {
          id: 'poison-inactive',
          assumption: 'No active Poison clock is present in this simulator alternative.',
          evidenceClass: 'simulator_assumption',
          evidenceRefs: ['fixture://status/poison/inactive'],
          patches: [{ unitId: 'warrior-2', path: ['poisonTurns'], op: 'set', value: 0 }]
        },
        {
          id: 'poison-active-two-turns',
          assumption: 'A two-turn Poison clock is active in this simulator alternative.',
          evidenceClass: 'simulator_assumption',
          evidenceRefs: ['fixture://status/poison/active'],
          patches: [{ unitId: 'warrior-2', path: ['poisonTurns'], op: 'set', value: 2 }]
        }
      ]
    },
    {
      id: 'bleed-stack-sensitivity',
      rationale: 'Compare an expired Bleed tuple with one bounded active stack tuple while source fields are absent.',
      evidenceRefs: ['fixture://status/bleed/clock'],
      options: [
        {
          id: 'bleed-expired',
          assumption: 'Bleed is expired in this simulator alternative.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'warrior-2',
            path: ['bleedStacks', 'bleedTurns'],
            op: 'set',
            value: { bleedStacks: 0, bleedTurns: 0 }
          }]
        },
        {
          id: 'bleed-active-one-stack',
          assumption: 'Bleed has one active stack and two owner turns in this simulator alternative.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'warrior-2',
            path: ['bleedStacks', 'bleedTurns'],
            op: 'set',
            value: { bleedStacks: 1, bleedTurns: 2 }
          }]
        }
      ]
    }
  ],
  unmodeledMechanics: [{
    mechanic: 'Frostfire',
    recipientId: 'rogue-1',
    sourceActorId: 'paladin-1',
    disposition: 'application_total_damage_and_current_loadout_unresolved',
    rationale: 'The response records a candidate Frostfire event but does not establish total damage or current-loadout rate.',
    eventLogIds: [42, 41, 42],
    evidenceRefs: ['fixture://status/frostfire/z', 'fixture://status/frostfire/a', 'fixture://status/frostfire/z']
  }],
  maxScenarioCount: 8
};
const expandedSet = LiveHypothesisDecision.buildLiveHypothesisSet(expandedMaterializerInput);
assert.equal(expandedSet.coverage.hypothesisGroupCount, 2);
assert.equal(expandedSet.coverage.generatedScenarioCount, 4);
assert.equal(expandedSet.coverage.optionCoverageComplete, true);
assert.equal(expandedSet.coverage.mechanicCoverageComplete, false);
assert.deepEqual(expandedSet.coverage.unmodeledMechanics[0].eventLogIds, [41, 42]);
assert.deepEqual(expandedSet.coverage.unmodeledMechanics[0].evidenceRefs,
  ['fixture://status/frostfire/a', 'fixture://status/frostfire/z']);
assert.deepEqual(expandedSet.hiddenStateSet.evidenceRefs, [
  'fixture://status/bleed/clock',
  'fixture://status/frostfire/a',
  'fixture://status/frostfire/z',
  'fixture://status/poison/clock',
  'fixture://status/poison/active',
  'fixture://status/poison/inactive'
].sort());

// Live mechanics are evaluated after userscript installation. A page that
// poisons its Array iterator must not interrupt the maintained hypothesis path.
{
  const originalIteratorDescriptor = Object.getOwnPropertyDescriptor(
    Array.prototype, Symbol.iterator);
  let iteratorCalls = 0;
  let poisonedResult;
  let poisonedExpandedResult;
  let failure = null;
  Object.defineProperty(Array.prototype, Symbol.iterator, {
    configurable: true, enumerable: false, writable: true,
    value() {
      iteratorCalls += 1;
      throw new Error('live mechanics provider invoked the page Array iterator');
    }
  });
  try {
    poisonedResult = buildLiveMechanicsHypothesisSet(input);
    poisonedExpandedResult = LiveHypothesisDecision.buildLiveHypothesisSet(expandedMaterializerInput);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Array.prototype, Symbol.iterator, originalIteratorDescriptor);
  }
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    originalIteratorDescriptor,
    'the poisoned Array iterator is restored with its exact original descriptor'
  );
  assert.equal(failure, null,
    'live mechanics hypothesis construction completes with the page iterator poisoned');
  assert.equal(iteratorCalls, 0,
    'live mechanics hypothesis construction does not dispatch Array.prototype[Symbol.iterator]');
  assert.deepEqual(poisonedResult, set,
    'iterator-independent execution preserves the provider hypothesis result');
  assert.deepEqual(poisonedExpandedResult, expandedSet,
    'the multi-group, multi-patch, unmodeled-evidence materializer remains identical under iterator poisoning');
}
// A caller-owned source-row Proxy cannot replace the descriptor membership
// check after reflection, nor make an accessor-backed log identity disappear
// from the contiguous source batch.
{
  const savedHasOwnDescriptor = Object.getOwnPropertyDescriptor(
    Object.prototype, 'hasOwnProperty'
  );
  const savedGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const savedDefineProperty = Object.defineProperty;
  let accessorCalls = 0;
  let poisonedHasOwnCalls = 0;
  const sourceRow = {};
  savedDefineProperty(sourceRow, 'logId', {
    get() {
      accessorCalls += 1;
      return 41;
    },
    enumerable: true,
    configurable: true
  });
  const hostileRow = new Proxy(sourceRow, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'logId') {
        savedDefineProperty(Object.prototype, 'hasOwnProperty', {
          ...savedHasOwnDescriptor,
          value() {
            poisonedHasOwnCalls += 1;
            return true;
          }
        });
      }
      return savedGetOwnPropertyDescriptor(target, key);
    }
  });
  let result = 'not-run';
  let thrown = null;
  try {
    result = buildLiveMechanicsHypothesisSet({
      ...input,
      eventEvidence: {
        ...input.eventEvidence,
        logRows: [hostileRow]
      }
    });
  } catch (error) {
    thrown = error;
  } finally {
    savedDefineProperty(Object.prototype, 'hasOwnProperty', savedHasOwnDescriptor);
  }
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty'),
    savedHasOwnDescriptor,
    'the poisoned hasOwnProperty descriptor is restored exactly'
  );
  assert.equal(thrown, null,
    'an unreadable source row is withheld rather than leaking an implementation error');
  assert.equal(result, null,
    'an accessor-backed source log identity invalidates the batch instead of being silently dropped');
  assert.equal(accessorCalls, 0,
    'the accessor-backed log identity is never invoked');
  assert.equal(poisonedHasOwnCalls, 0,
    'the provider never dispatches through the Proxy-poisoned hasOwnProperty replacement');
}

assert.equal(set.schema, 'veyra.live_mechanics_hypothesis_set.v1');
assert.equal(set.hiddenStateSet.complete, false);
assert.equal(set.coverage.hypothesisGroupCount, 2);
assert.equal(set.coverage.generatedScenarioCount, 6);
assert.equal(set.scenarios.every(row => row.syntheticOnly === false && row.hypothesisOnly), true);
assert.deepEqual(set.scenarios.map(row => row.initialState.find(unit => unit.id === 'warrior-2').aegisProtections
  .map(link => link.actionsRemaining)),
[[], [], [1], [1], [2], [2]]);
assert.equal(set.scenarios.every(row => row.initialState.find(unit => unit.id === 'warrior-2')
  .aegisProtections.every(link => link.protectorId === 'paladin-1')), true);

assert.equal(set.coverage.mechanicCoverageComplete, true,
  'the event actor has no distinct living Paladin who could protect another unprojected recipient, so actor/enemy scaffolds do not create a false whole-roster uncertainty');
assert.equal(set.coverage.unmodeledMechanics.some(row =>
  row.mechanic === 'Aegis Intervention'
    && row.targetScope === 'global'
    && row.disposition === 'whole_roster_aegis_ledgers_not_projected'), false,
'no global recipient uncertainty is recorded when no distinct living same-side Paladin can protect an unprojected recipient');
assert.equal(set.scenarios.every(scenario =>
  scenario.initialState.every(unit => Array.isArray(unit.aegisProtections))),
true,
'every emitted Aegis event world must contain a structurally explicit full-roster ledger');
assert.equal(roster.every(unit =>
  !Object.prototype.hasOwnProperty.call(unit, 'aegisProtections')), true,
'scenario scaffolding must never mutate the live R244 baseline');

// The observed Aegis event anchors the match, but ledgers for other allies are
// still unknown. The provider now enumerates a bounded candidate-domain
// alternative for a second living ally protected by another known Paladin.
// This is not a source claim: all emitted worlds remain simulator assumptions
// and whole-roster ledger/duration/overlap coverage remains incomplete.
{
  const expandedRoster = [
    {
      id: 'paladin-1', side: 'ally', position: 1, hp: 100, alive: true,
      slotVacant: false, class: 'Paladin'
    },
    {
      id: 'warrior-2', side: 'ally', position: 2, hp: 70, alive: true,
      slotVacant: false, class: 'Warrior'
    },
    {
      id: 'paladin-3', side: 'ally', position: 3, hp: 95, alive: true,
      slotVacant: false, class: 'Paladin'
    },
    {
      id: 'warrior-4', side: 'ally', position: 4, hp: 80, alive: true,
      slotVacant: false, class: 'Warrior'
    },
    {
      id: 'rogue-1', side: 'enemy', position: 1, hp: 90, alive: true,
      slotVacant: false, class: 'Assassin'
    }
  ];
  const expandedMap = {
    'paladin-1': 'ally:1',
    'warrior-2': 'ally:2',
    'paladin-3': 'ally:3',
    'warrior-4': 'ally:4',
    'rogue-1': 'enemy:1'
  };
  const expandedInput = {
    ...input,
    currentRoster: expandedRoster,
    nativeIdToBattleKey: expandedMap
  };
  const expandedAegis = buildLiveMechanicsHypothesisSet(expandedInput);
  assert.equal(expandedAegis.coverage.hypothesisGroupCount, 3,
    'observed duration, other-recipient ledger and overkill policy remain distinct coherent groups');
  assert.equal(expandedAegis.coverage.generatedScenarioCount, 12,
    'the complete 3×2×2 product is enumerated without truncation');
  assert.equal(expandedAegis.coverage.optionCoverageComplete, true);
  assert.equal(expandedAegis.coverage.mechanicCoverageComplete, false);
  const recipientSets = expandedAegis.scenarios.map(scenario => {
    const actor = scenario.initialState.find(unit => unit.id === 'paladin-1');
    const sets = AegisRecipientSets.listAegisRecipientSets(scenario.initialState, actor);
    assert.equal(scenario.initialState.every(unit =>
      Object.prototype.hasOwnProperty.call(unit, 'aegisProtections')
        && Array.isArray(unit.aegisProtections)), true,
    'the strict R423 enumerator receives an own-data ledger for every non-vacant row');
    return sets.map(ids => ids.slice().sort().join('|'));
  });
  assert.ok(recipientSets.some(sets => sets.includes('paladin-3|warrior-2')
      && sets.includes('paladin-3|warrior-4')),
    'the no-foreign-protection alternative retains both eligible allies in pair candidates');
  assert.ok(recipientSets.some(sets => !sets.some(ids => ids.split('|').includes('warrior-4'))),
    'a foreign-protector alternative removes only the protected recipient from the candidate domain');
  assert.ok(expandedAegis.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Aegis Intervention'
      && row.disposition === 'whole_roster_aegis_ledgers_not_projected'),
  'the candidate domain is not promoted to source-complete or fully modeled');
  assert.equal(expandedRoster.every(unit =>
    !Object.prototype.hasOwnProperty.call(unit, 'aegisProtections')), true,
  'hypothesis ledger patches never mutate the current-response roster');
}

// observedProtectorActions is derived only by the stateful session across
// contiguous cursors; it is not an R246 source field. A caller-supplied value
// on an ordinary recognized row must not collapse the duration alternatives.
const forgedObservedActionsEvidence = structuredClone(eventEvidence);
forgedObservedActionsEvidence.supportObservations =
  eventEvidence.supportObservations.map(row => ({
    ...row,
    observedProtectorActions: 2
  }));
const forgedObservedActionsSet = buildLiveMechanicsHypothesisSet({
  ...input,
  eventEvidence: forgedObservedActionsEvidence
});
assert.equal(forgedObservedActionsSet.coverage.hypothesisGroupCount, 2);
assert.equal(forgedObservedActionsSet.coverage.generatedScenarioCount, 6,
  'an ordinary R246 row cannot use a forged action count to erase the Aegis duration or independent allocation group');
const forgedObservedDurations = [...new Set(forgedObservedActionsSet.scenarios.map(scenario =>
  scenario.initialState.find(unit => unit.id === 'warrior-2').aegisProtections
    .map(link => link.actionsRemaining).join(',')
))].sort();
assert.deepEqual(forgedObservedDurations, ['', '1', '2'],
  'ordinary source rows retain all unconsumed, one-action and two-action duration alternatives');

// A session must persist only the descriptor-validated identity snapshot. The
// caller's nested Proxies report valid own-data descriptors but return a
// different cursor, participant pair and skill through ordinary [[Get]].
{
  let rowGetCalls = 0;
  let actorGetCalls = 0;
  let targetGetCalls = 0;
  let skillGetCalls = 0;
  const actor = new Proxy({ key: 'ally:1', side: 'ally' }, {
    get(target, property, receiver) {
      if (property === 'key') {
        actorGetCalls += 1;
        return 'ally:3';
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const target = new Proxy({ key: 'ally:2', side: 'ally' }, {
    get(target, property, receiver) {
      if (property === 'key') {
        targetGetCalls += 1;
        return 'ally:3';
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const skill = new Proxy({ name: 'Aegis Intervention' }, {
    get(target, property, receiver) {
      if (property === 'name') {
        skillGetCalls += 1;
        return 'Blessed Recovery';
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const observedRow = new Proxy({
    logId: 41, actor, target, skill,
    temporalScope: 'event_outcome_raw_detail_requires_type_specific_projection',
    formulaFieldsPresent: ['applied', 'effect']
  }, {
    get(target, property, receiver) {
      if (['logId', 'actor', 'target', 'skill'].includes(property)) {
        rowGetCalls += 1;
        if (property === 'logId') return 42;
        if (property === 'actor') return new Proxy({ key: 'ally:3', side: 'ally' }, {});
        if (property === 'target') return new Proxy({ key: 'ally:3', side: 'ally' }, {});
        if (property === 'skill') return { name: 'Blessed Recovery' };
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const captured = [];
  const session = createLiveMechanicsHypothesisSession({
    decisionModule: {
      buildLiveHypothesisSet(options) {
        captured.push(options);
        return LiveHypothesisDecision.buildLiveHypothesisSet(options);
      }
    }
  });
  const result = session({
    ...input,
    eventEvidence: { ...eventEvidence, supportObservations: [observedRow] }
  });
  assert.equal(result.coverage.generatedScenarioCount, 6,
    'the validated Aegis observation still produces the complete conditional world set');
  assert.equal(session.getStatus().activeRecipientCount, 1);
  assert.equal(rowGetCalls + actorGetCalls + targetGetCalls + skillGetCalls, 0,
    'the original observation and nested fields must never be read through ordinary [[Get]]');
  assert.equal(captured.length, 1);
  const persistedGroup = captured[0].hypothesisGroups.find(group =>
    group.id === 'aegis-recipient-warrior-2-41');
  assert.ok(persistedGroup,
    'the session must retain the descriptor-validated protector/recipient pair');
  assert.deepEqual(persistedGroup.evidenceRefs, ['live-response:7001:log:41'],
    'the session must retain the log cursor accepted by descriptor validation');
  assert.equal(persistedGroup.options.every(option =>
    option.patches.filter(patch => patch.unitId === 'warrior-2').length === 1), true,
  'each duration option must retain exactly one event-specific patch for the recipient mapped from the validated target key');
  assert.equal(persistedGroup.options.every(option =>
    option.patches.filter(patch => patch.unitId !== 'warrior-2').every(patch =>
      patch.path.length === 1 && patch.path[0] === 'aegisProtections'
        && patch.op === 'set' && Array.isArray(patch.value) && patch.value.length === 0)), true,
  'the complete-world scaffolding may add only empty own-data ledgers to non-recipient rows');
  const retainedProtection = persistedGroup.options.find(option =>
    option.id === 'protector-action-duration-1').patches[0].value[0];
  assert.equal(retainedProtection.protectorId, 'paladin-1',
    'the session must retain the protector mapped from the validated actor key');

  // A second contiguous response must consume the retained relation, not
  // revisit the original caller-owned proxy graph or silently replace its
  // protector, recipient or event cursor.
  const nextResponse = session({
    ...input,
    eventEvidence: {
      ...eventEvidence,
      cursor: {
        sinceLogId: 41,
        lastLogId: 42,
        status: 'contiguous_response_batch_only'
      },
      logRows: [],
      attackObservations: [],
      supportObservations: [],
      effectObservations: []
    }
  });
  assert.equal(nextResponse.coverage.generatedScenarioCount, 6,
    'the next contiguous response retains both allocation and lifecycle alternatives');
  assert.equal(session.getStatus().activeRecipientCount, 1,
    'the session retains the validated Aegis protector/recipient relation across responses');
  assert.equal(captured.length, 2,
    'the next response reaches the decision builder with the retained validated relation');
  const nextGroup = captured[1].hypothesisGroups.find(group =>
    group.id === 'aegis-recipient-warrior-2-41');
  assert.ok(nextGroup,
    'the next response must retain the exact validated recipient/event identity');
  assert.deepEqual(nextGroup.evidenceRefs, ['live-response:7001:log:41'],
    'the retained event cursor must remain the originally validated log ID');
  assert.equal(nextGroup.options.every(option =>
    option.patches.filter(patch => patch.unitId === 'warrior-2').length === 1), true,
  'each retained duration option must keep exactly one event-specific patch for the validated recipient');
  assert.equal(nextGroup.options.every(option =>
    option.patches.filter(patch => patch.unitId !== 'warrior-2').every(patch =>
      patch.path.length === 1 && patch.path[0] === 'aegisProtections'
        && patch.op === 'set' && Array.isArray(patch.value) && patch.value.length === 0)), true,
  'the retained whole-roster scaffolding may add only empty own-data ledgers to non-recipient rows');
  const nextProtection = nextGroup.options.find(option =>
    option.id === 'protector-action-duration-1').patches[0].value[0];
  assert.equal(nextProtection.protectorId, 'paladin-1',
    'the retained protector must remain the descriptor-validated actor');
  assert.equal(rowGetCalls + actorGetCalls + targetGetCalls + skillGetCalls, 0,
    'neither response may execute ordinary getters on the original observation graph');

}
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
assert.deepEqual(aegisLedgers, [[], [], [[1, false]], [[1, false]], [[2, true]], [[2, true]]]);
const extendedAegisRecipient = effects.makeCombatant({
  ...set.scenarios[4].initialState.find(unit => unit.id === 'warrior-2'),
  maxHP: 100
});
const extendedAegisWorld = [extendedAegisRecipient];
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
assert.equal(sameProtectorRefresh.coverage.hypothesisGroupCount, 2,
  'a same-protector refresh retains one recipient group');
assert.equal(sameProtectorRefresh.coverage.generatedScenarioCount, 6,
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

// Once a support row is recognized as Aegis Intervention, invalid identity
// must invalidate the whole event set. A valid first event cannot hide a later
// row with an unresolved participant while other hypotheses remain available.
{
  const invalidIdentityCases = [
    { name: 'coerced string log id', mutate: row => { row.logId = '42'; } },
    { name: 'missing actor key', mutate: row => { delete row.actor.key; } },
    { name: 'missing target key', mutate: row => { delete row.target.key; } },
    { name: 'unmapped actor key', mutate: row => { row.actor.key = 'ally:5'; } },
    { name: 'unmapped target key', mutate: row => { row.target.key = 'ally:5'; } },
    {
      name: 'mapped protector missing from roster',
      mapping: map => { map['absent-protector'] = 'ally:5'; },
      mutate: row => { row.actor.key = 'ally:5'; }
    },
    {
      name: 'mapped recipient missing from roster',
      mapping: map => { map['absent-recipient'] = 'ally:6'; },
      mutate: row => { row.target.key = 'ally:6'; }
    },
    {
      name: 'mapped opposite-side protector',
      addRoster: [{ id: 'enemy-protector', side: 'enemy', hp: 90, alive: true }],
      mapping: map => { map['enemy-protector'] = 'ally:5'; },
      mutate: row => { row.actor.key = 'ally:5'; }
    },
    {
      name: 'mapped opposite-side recipient',
      addRoster: [{ id: 'enemy-recipient', side: 'enemy', hp: 90, alive: true }],
      mapping: map => { map['enemy-recipient'] = 'ally:5'; },
      mutate: row => { row.target.key = 'ally:5'; }
    },
    {
      name: 'nonliving mapped protector',
      addRoster: [{ id: 'dead-protector', side: 'ally', hp: 0, alive: false }],
      mapping: map => { map['dead-protector'] = 'ally:5'; },
      mutate: row => { row.actor.key = 'ally:5'; }
    },
    {
      name: 'nonliving mapped recipient',
      addRoster: [{ id: 'dead-recipient', side: 'ally', hp: 0, alive: false }],
      mapping: map => { map['dead-recipient'] = 'ally:5'; },
      mutate: row => { row.target.key = 'ally:5'; }
    },
    { name: 'same actor and recipient', mutate: row => { row.target.key = 'ally:1'; } },
    { name: 'invalid actor side', mutate: row => { row.actor.side = 'neutral'; } },
    { name: 'invalid target side', mutate: row => { row.target.side = 'neutral'; } },
    { name: 'missing actor side', mutate: row => { delete row.actor.side; } },
    { name: 'missing target side', mutate: row => { delete row.target.side; } },
    {
      name: 'inherited actor side',
      mutate: row => {
        delete row.actor.side;
        Object.setPrototypeOf(row.actor, { side: 'ally' });
      }
    },
    { name: 'opposite-side target label', mutate: row => { row.target.side = 'enemy'; } },
    {
      name: 'non-finite mapped protector HP',
      addRoster: [{ id: 'invalid-hp-protector', side: 'ally', hp: NaN, alive: true }],
      mapping: map => { map['invalid-hp-protector'] = 'ally:5'; },
      mutate: row => { row.actor.key = 'ally:5'; }
    },
    {
      name: 'non-positive mapped recipient HP',
      addRoster: [{ id: 'zero-hp-recipient', side: 'ally', hp: 0, alive: true }],
      mapping: map => { map['zero-hp-recipient'] = 'ally:6'; },
      mutate: row => { row.target.key = 'ally:6'; }
    },
    { name: 'missing source log row', removeLog: true },
    { name: 'non-support source log row', sourceKind: 'status' },
    { name: 'missing support details', sourceDetails: false },
    { name: 'missing support formula', sourceFormula: false },
    { name: 'duplicate support log identity', mutate: row => { row.logId = 41; } },
    { name: 'log outside current cursor', mutate: row => { row.logId = 43; } }
  ];

  for (const testCase of invalidIdentityCases) {
    const evidence = structuredClone(eventEvidence);
    const currentRoster = structuredClone(input.currentRoster);
    const mapping = { ...nativeIdToBattleKey, ...(testCase.mapEntries || {}) };
    if (testCase.addRoster) currentRoster.push(...structuredClone(testCase.addRoster));
    if (testCase.mapping) testCase.mapping(mapping);
    evidence.cursor.lastLogId = 42;
    evidence.logRows.push({
      logId: 42,
      kind: testCase.sourceKind || 'support',
      hasDetails: testCase.sourceDetails !== false,
      hasFormula: testCase.sourceFormula !== false
    });
    if (testCase.removeLog) evidence.logRows.pop();

    const validRow = structuredClone(eventEvidence.supportObservations[0]);
    const invalidRow = structuredClone(eventEvidence.supportObservations[0]);
    invalidRow.logId = 42;
    if (testCase.mutate) testCase.mutate(invalidRow);
    evidence.supportObservations = [validRow, invalidRow];

    let builderCalls = 0;
    const decisionModule = {
      buildLiveHypothesisSet(options) {
        builderCalls += 1;
        return LiveHypothesisDecision.buildLiveHypothesisSet(options);
      }
    };
    const result = buildLiveMechanicsHypothesisSet({
      ...input, currentRoster, nativeIdToBattleKey: mapping,
      eventEvidence: evidence, decisionModule
    });
    assert.equal(result, null,
      testCase.name + ': no partial Aegis/Party AP world set may escape');
    assert.equal(builderCalls, 0,
      testCase.name + ': the decision builder must not be called');

    let sessionBuilderCalls = 0;
    const session = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          sessionBuilderCalls += 1;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.throws(() => session({
      ...input, currentRoster, nativeIdToBattleKey: mapping, eventEvidence: evidence
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_event_identity_unresolved',
    testCase.name + ': the stateful session must fail closed on the same invalid event');
    assert.equal(sessionBuilderCalls, 0,
      testCase.name + ': the stateful consumer must not score a partial row set');
  }
}

// An active, source-present link is not overwritten or converted into duration
// alternatives, but its independently unresolved allocation rule still receives
// the two probability-free overkill policies.
const explicitActive = structuredClone(roster);
explicitActive[1].aegisProtections = [{
  protectorId: 'paladin-1',
  actionsRemaining: 1,
  sacredOathExtended: false,
  source: 'Aegis Intervention'
}];
const activeLedgerSet = buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: explicitActive
});
assert.equal(activeLedgerSet.coverage.hypothesisGroupCount, 1,
  'a source-present active matching Aegis link emits only the allocation group');
assert.equal(activeLedgerSet.coverage.generatedScenarioCount, 2);
assert.deepEqual(activeLedgerSet.scenarios.map(scenario =>
  scenario.hypothesisTrace.map(row => row.groupId)),
[['aegis-redirect-overkill-allocation'], ['aegis-redirect-overkill-allocation']],
'no lifecycle duration hypothesis is added when the current ledger is already known');
assert.deepEqual(activeLedgerSet.scenarios.map(scenario =>
  scenario.initialState.find(unit => unit.id === 'warrior-2').aegisProtections),
[explicitActive[1].aegisProtections, explicitActive[1].aegisProtections],
'the exact active source-present ledger is preserved in both allocation worlds');
assert.deepEqual(activeLedgerSet.scenarios.map(scenario =>
  scenario.hypothesisTrace[0].optionId).sort(),
['cap_each_participant_at_available_hp', 'redistribute_overflow_to_other_participant'].sort());
assert.equal(activeLedgerSet.scenarios.every(scenario =>
  scenario.hypothesisTrace[0].evidenceClass === 'simulator_assumption'), true);

const malformedActive = structuredClone(roster);
malformedActive[1].aegisProtections = [{
  protectorId: 'paladin-1',
  actionsRemaining: 3,
  sacredOathExtended: false,
  source: 'Aegis Intervention'
}];
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: malformedActive
}), null, 'malformed source-present Aegis links fail closed');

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
  assert.equal(foreignProtectorSession(input).coverage.generatedScenarioCount, 6);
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
  assert.equal(refreshSession(input).coverage.generatedScenarioCount, 6);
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
  }).coverage.generatedScenarioCount, 6);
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
  }).coverage.generatedScenarioCount, 4,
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
  assert.equal(first.coverage.generatedScenarioCount, 6);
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
  assert.equal(unchanged.coverage.generatedScenarioCount, 6,
    'another ally acting does not consume the logged protector-owned action clock');

  function assertRetainedActionCoverageFailure(batch, label) {
    let builderCalls = 0;
    const guardedSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          builderCalls += 1;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    guardedSession(input);
    assert.throws(() => guardedSession({
      ...input, turnNo: 5, eventEvidence: batch
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_action_observation_unresolved',
    label + ': incomplete/ambiguous action rows must fail the retained Aegis session closed');
    assert.equal(guardedSession.getStatus().activeRecipientCount, 1,
      label + ': the unresolved relation must remain retained');
    assert.equal(guardedSession.getStatus().lastCursor, 41,
      label + ': the last verified cursor must not advance');
    assert.equal(guardedSession.getStatus().coverageComplete, false);
    assert.equal(guardedSession.getStatus().coverageFailure, 'aegis_action_observation_unresolved');
    assert.equal(builderCalls, 1,
      label + ': no hypothesis builder may run after an unattributed action row');
  }

  // A new Aegis event starts its own action interval. An action before
  // that event cannot consume its clock, and an incomplete pre-event action
  // projection must not make the later relation look unresolved.
  {
    let capturedOptions = null;
    const laterRelationSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          capturedOptions = options;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    const laterAegisBatch = {
      ...structuredClone(eventEvidence),
      turnNo: 4,
      cursor: {
        sinceLogId: 41, lastLogId: 44,
        status: 'contiguous_response_batch_only'
      },
      logRows: [
        { logId: 42, kind: 'attack', hasDetails: true, hasFormula: true },
        { logId: 43, kind: 'attack', hasDetails: true, hasFormula: false },
        { logId: 44, kind: 'support', hasDetails: true, hasFormula: true }
      ],
      attackObservations: [{
        logId: 42,
        actor: { key: 'ally:1', side: 'ally' },
        skill: { name: 'Slash' }
      }],
      supportObservations: [{
        ...eventEvidence.supportObservations[0],
        logId: 44
      }]
    };
    const laterRelation = laterRelationSession({
      ...input,
      eventEvidence: laterAegisBatch
    });
    assert.equal(laterRelation.coverage.generatedScenarioCount, 6,
      'pre-cast action evidence, including an unprojected attack, cannot reduce or invalidate the later Aegis relation');
    assert.equal(laterRelationSession.getStatus().lastCursor, 44,
      'the verified cursor advances after the new relation interval reconciles');
    const laterDurationGroup = capturedOptions.hypothesisGroups.find(group =>
      group.id === 'aegis-recipient-warrior-2-44');
    assert.ok(laterDurationGroup, 'the later Aegis event must retain its own event cursor');
    assert.deepEqual(laterDurationGroup.options.map(option => option.id), [
      'no-active-protection-at-current-cursor',
      'protector-action-duration-1',
      'protector-action-duration-2'
    ], 'an action before this Aegis event must not consume its duration clock');
  }

  // Two recognized Aegis casts can share a batch with an unattributed
  // attack between them. The first recipient's source-present empty ledger
  // supersedes its lifecycle clock; the pre-second-cast attack is outside the
  // later recipient's interval and must not suppress that later relation.
  {
    const twoCastRoster = structuredClone(roster);
    twoCastRoster[1].aegisProtections = [];
    twoCastRoster.push({
      id: 'warrior-3', side: 'ally', position: 3, hp: 80, alive: true
    });
    const twoCastMapping = {
      ...nativeIdToBattleKey,
      'warrior-3': 'ally:3'
    };
    let twoCastBuilderCalls = 0;
    let twoCastOptions = null;
    const twoCastSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          twoCastBuilderCalls += 1;
          twoCastOptions = options;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    const firstCast = {
      ...eventEvidence.supportObservations[0],
      logId: 41
    };
    const secondCast = {
      ...eventEvidence.supportObservations[0],
      logId: 43,
      target: { key: 'ally:3', side: 'ally' }
    };
    const twoCastEvidence = {
      ...eventEvidence,
      cursor: {
        sinceLogId: 40, lastLogId: 43,
        status: 'contiguous_response_batch_only'
      },
      logRows: [
        { logId: 41, kind: 'support', hasDetails: true, hasFormula: true },
        { logId: 42, kind: 'attack', hasDetails: true, hasFormula: false },
        { logId: 43, kind: 'support', hasDetails: true, hasFormula: true }
      ],
      attackObservations: [],
      supportObservations: [firstCast, secondCast]
    };
    const twoCastSet = twoCastSession({
      ...input,
      currentRoster: twoCastRoster,
      nativeIdToBattleKey: twoCastMapping,
      eventEvidence: twoCastEvidence
    });
    assert.equal(twoCastBuilderCalls, 1);
    assert.equal(twoCastSet.coverage.hypothesisGroupCount, 2);
    assert.equal(twoCastSet.coverage.generatedScenarioCount, 6,
      'the pre-second-cast unattributed attack must not suppress the later recipient interval');
    const groupIds = twoCastOptions.hypothesisGroups.map(group => group.id);
    assert.ok(groupIds.includes('aegis-recipient-warrior-3-43'),
      'the second cast creates the later recipient relation');
    assert.equal(groupIds.includes('aegis-recipient-warrior-2-41'), false,
      'the first cast is superseded by its source-present empty protection ledger');
    assert.equal(twoCastSet.scenarios.every(scenario =>
      scenario.initialState.find(unit => unit.id === 'warrior-2').aegisProtections.length === 0), true,
    'an explicit empty ledger stays empty and does not create an active relation');
  }

  const conflictingBatch = structuredClone(otherActorBatch);
  conflictingBatch.attackObservations = [{
    logId: 42, actor: { key: 'ally:1', side: 'ally' }, skill: { name: 'Slash' }
  }];
  conflictingBatch.supportObservations = [{
    logId: 42, actor: { key: 'ally:2', side: 'ally' }, target: { key: 'ally:1', side: 'ally' },
    skill: { name: 'Blessed Recovery' }
  }];
  assertRetainedActionCoverageFailure(conflictingBatch,
    'two different actor/skill observations for one action log ID');

  const formulaLessAttackBatch = {
    ...otherActorBatch,
    logRows: [{ logId: 42, kind: 'attack', hasDetails: true, hasFormula: false }],
    attackObservations: [],
    supportObservations: []
  };
  assertRetainedActionCoverageFailure(formulaLessAttackBatch,
    'an attack log with details but no formula/attack observation');

  const contradictoryAttackProjection = {
    ...formulaLessAttackBatch,
    attackObservations: [{
      logId: 42,
      actor: { key: 'ally:1', side: 'ally' },
      skill: { name: 'Slash' }
    }]
  };
  assertRetainedActionCoverageFailure(contradictoryAttackProjection,
    'a synthesized attack observation contradicting the source hasFormula=false flag');

  // R246 groups support-family subtypes under one typed support-observation
  // collection; the source log retains the original subtype. A formula-less
  // heal with an attributable actor and skill is still countable.
  const healActionSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  healActionSession(input);
  const attributedHealBatch = {
    ...otherActorBatch,
    logRows: [{ logId: 42, kind: 'heal', hasDetails: true, hasFormula: false }],
    attackObservations: [],
    supportObservations: [{
      logId: 42,
      actor: { key: 'ally:1', side: 'ally' },
      target: { key: 'ally:2', side: 'ally' },
      skill: { name: 'Blessed Recovery' }
    }]
  };
  const afterAttributedHeal = healActionSession({
    ...input, turnNo: 5, eventEvidence: attributedHealBatch
  });
  assert.equal(afterAttributedHeal.coverage.generatedScenarioCount, 4,
    'an attributed R246 heal subkind counts as a protector action even when its formula is absent');

  const noDetailsSupportBatch = {
    ...otherActorBatch,
    logRows: [{ logId: 42, kind: 'support', hasDetails: false, hasFormula: false }],
    attackObservations: [],
    supportObservations: [{
      logId: 42, actor: { key: 'ally:1', side: 'ally' },
      target: { key: 'ally:2', side: 'ally' }, skill: { name: 'Blessed Recovery' }
    }]
  };
  assertRetainedActionCoverageFailure(noDetailsSupportBatch,
    'a synthetic support projection without source details');

  const incompleteSupportBatch = {
    ...otherActorBatch,
    logRows: [{ logId: 42, kind: 'support', hasDetails: true, hasFormula: true }],
    attackObservations: [],
    supportObservations: [{
      logId: 42, actor: null, target: null, skill: { name: null }
    }]
  };
  assertRetainedActionCoverageFailure(incompleteSupportBatch,
    'a support observation with nullable actor and skill identity');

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
  assert.equal(afterProtectorAction.coverage.generatedScenarioCount, 4,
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
    assert.equal(spanSession(input).coverage.generatedScenarioCount, 6);
    assert.equal(spanSession({
      ...input, turnNo: 5, eventEvidence: otherActorBatch
    }).coverage.generatedScenarioCount, 6,
    'another actor-owned action does not advance the protector clock');
    assert.equal(spanSession({
      ...input, turnNo: 6, eventEvidence: protectorActionBatch
    }).coverage.generatedScenarioCount, 4,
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
  assert.equal(restart.coverage.generatedScenarioCount, 6);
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
    assert.equal(evidenceSession(input).coverage.generatedScenarioCount, 6);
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
    assert.equal(evidenceSession(input).coverage.generatedScenarioCount, 6,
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
    assert.equal(mappingSession(input).coverage.generatedScenarioCount, 6);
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
    assert.equal(mappingSession(input).coverage.generatedScenarioCount, 6);
    assert.equal(builderCalls, 2);
  }

  // A new owner is the other legitimate history boundary. The descriptor
  // callback poisons the late Map/WeakSet/String operations before the session
  // has to retire its previous relation. Both the retained relation and its
  // public count must still be cleared by the module-captured operations.
  {
    const savedGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
    const savedDefineProperty = Object.defineProperty;
    const originalMapClear = savedGetOwnPropertyDescriptor(Map.prototype, 'clear');
    const originalMapDelete = savedGetOwnPropertyDescriptor(Map.prototype, 'delete');
    const originalMapSize = savedGetOwnPropertyDescriptor(Map.prototype, 'size');
    const originalWeakSetAdd = savedGetOwnPropertyDescriptor(WeakSet.prototype, 'add');
    const originalWeakSetHas = savedGetOwnPropertyDescriptor(WeakSet.prototype, 'has');
    const originalTrim = savedGetOwnPropertyDescriptor(String.prototype, 'trim');
    const originalFreeze = savedGetOwnPropertyDescriptor(Object, 'freeze');
    const poisonCalls = { mapClear: 0, mapDelete: 0, mapSize: 0, weakAdd: 0, weakHas: 0, trim: 0, freeze: 0 };
    let poisonInstalled = false;
    let firstFailure = null;
    let changedOwnerResult = 'not-run';
    const installPoison = () => {
      if (poisonInstalled) return;
      poisonInstalled = true;
      savedDefineProperty(Map.prototype, 'clear', {
        ...originalMapClear,
        value() {
          poisonCalls.mapClear += 1;
          return undefined;
        }
      });
      savedDefineProperty(Map.prototype, 'delete', {
        ...originalMapDelete,
        value() {
          poisonCalls.mapDelete += 1;
          throw new Error('page-owned Map#delete must not run after source callbacks');
        }
      });
      savedDefineProperty(Map.prototype, 'size', {
        ...originalMapSize,
        get() {
          poisonCalls.mapSize += 1;
          return 999;
        }
      });
      savedDefineProperty(WeakSet.prototype, 'add', {
        ...originalWeakSetAdd,
        value() {
          poisonCalls.weakAdd += 1;
          return this;
        }
      });
      savedDefineProperty(WeakSet.prototype, 'has', {
        ...originalWeakSetHas,
        value() {
          poisonCalls.weakHas += 1;
          return true;
        }
      });
      savedDefineProperty(String.prototype, 'trim', {
        ...originalTrim,
        value() {
          poisonCalls.trim += 1;
          return '';
        }
      });
      savedDefineProperty(Object, 'freeze', {
        ...originalFreeze,
        value(value) {
          poisonCalls.freeze += 1;
          return value;
        }
      });
    };
    const hostileSupportRow = new Proxy(eventEvidence.supportObservations[0], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'skill') installPoison();
        return savedGetOwnPropertyDescriptor(target, key);
      }
    });
    const ownerChangeSession = createLiveMechanicsHypothesisSession({
      decisionModule: { buildLiveHypothesisSet(options) { return options; } }
    });
    try {
      const firstResult = ownerChangeSession({
        ...input,
        eventEvidence: {
          ...eventEvidence,
          supportObservations: [hostileSupportRow]
        }
      });
      assert.ok(firstResult,
        'the descriptor-backed Aegis row still creates the original session relation');
      assert.equal(ownerChangeSession.getStatus().activeRecipientCount, 1,
        'the captured Map size getter reports the retained recipient accurately');
      const observedRoster = structuredClone(roster);
      observedRoster[1].aegisProtections = [];
      const supersededResult = ownerChangeSession({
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
      assert.equal(supersededResult, null,
        'an exact source-owned Aegis ledger retires the retained hypothesis relation');
      assert.equal(ownerChangeSession.getStatus().activeRecipientCount, 0,
        'source-ledger supersession removes the relation through captured Map#delete');
      const invalidNewOwnerEvidence = structuredClone(otherActorBatch);
      invalidNewOwnerEvidence.matchId = '7002';
      invalidNewOwnerEvidence.cursor.status = 'response_batch_has_cursor_gaps';
      changedOwnerResult = ownerChangeSession({
        ...input,
        matchId: 7002,
        turnNo: 5,
        eventEvidence: invalidNewOwnerEvidence
      });
      assert.equal(changedOwnerResult, null);
      assert.equal(ownerChangeSession.getStatus().matchId, null);
      assert.equal(ownerChangeSession.getStatus().activeRecipientCount, 0,
        'the verified match switch retires the previous Aegis relation despite poisoned Map.clear/size');
      assert.equal(ownerChangeSession.getStatus().coverageComplete, true,
        'a verified match change cleanly retires sticky coverage failure');
    } catch (error) {
      firstFailure = error;
    } finally {
      if (poisonInstalled) {
        savedDefineProperty(Map.prototype, 'clear', originalMapClear);
        savedDefineProperty(Map.prototype, 'delete', originalMapDelete);
        savedDefineProperty(Map.prototype, 'size', originalMapSize);
        savedDefineProperty(WeakSet.prototype, 'add', originalWeakSetAdd);
        savedDefineProperty(WeakSet.prototype, 'has', originalWeakSetHas);
        savedDefineProperty(String.prototype, 'trim', originalTrim);
        savedDefineProperty(Object, 'freeze', originalFreeze);
      }
    }
    assert.equal(poisonInstalled, true,
      'the Aegis row descriptor callback must install the collection/string poisons');
    assert.equal(firstFailure, null,
      'session classification and match-boundary cleanup must complete under hostile collection methods');
    assert.deepEqual(poisonCalls,
      { mapClear: 0, mapDelete: 0, mapSize: 0, weakAdd: 0, weakHas: 0, trim: 0, freeze: 0 },
      'all Aegis session operations after the caller Proxy trap use their captured implementations');
    assert.deepEqual(savedGetOwnPropertyDescriptor(Map.prototype, 'clear'), originalMapClear);
    assert.deepEqual(savedGetOwnPropertyDescriptor(Map.prototype, 'delete'), originalMapDelete);
    assert.deepEqual(savedGetOwnPropertyDescriptor(Map.prototype, 'size'), originalMapSize);
    assert.deepEqual(savedGetOwnPropertyDescriptor(WeakSet.prototype, 'add'), originalWeakSetAdd);
    assert.deepEqual(savedGetOwnPropertyDescriptor(WeakSet.prototype, 'has'), originalWeakSetHas);
    assert.deepEqual(savedGetOwnPropertyDescriptor(String.prototype, 'trim'), originalTrim);
    assert.deepEqual(savedGetOwnPropertyDescriptor(Object, 'freeze'), originalFreeze);
  }
}


// The current event projection proves Poison/Bleed/Burn status rows were
// applied or refreshed. A Judgment Seal attack/skill row is weaker evidence:
// it is only a candidate application event and does not prove the modifier landed
// or establish its source-owned clock / applier-death expiry behavior.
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
  durationFullTurns: 2,
  durationFullTurnsSource: {
    status: 'single_field', field: 'duration_full_turns', fieldState: 'number_positive',
    fieldStates: { duration_full_turns: 'number_positive', duration_turns: 'absent' }
  },
  temporalScope: 'event_application_or_refresh_requires_lifecycle_reducer'
};
const bleedObservation = {
  ...poisonObservation,
  logId: 42,
  effect: 'Bleed'
};
const burnObservation = {
  ...poisonObservation,
  logId: 43,
  effect: 'Burn'
};
const judgmentSealAttackObservation = {
  matchId: 7001,
  logId: 44,
  source: 'pvp_battle_state.php',
  observationKind: 'attack_exchange_formula_snapshot',
  actor: { unitKey: 'enemy:1', side: 'enemy' },
  target: { unitKey: 'ally:2', side: 'ally' },
  skill: { name: 'Judgment Seal' },
  formulaFieldsPresent: ['damage', 'skill'],
  temporalScope: 'this_exchange_only'
};
const poisonEvidence = {
  ...eventEvidence,
  logRows: [{ logId: 41, kind: 'status', hasDetails: true, hasFormula: true }],
  supportObservations: [],
  effectObservations: [poisonObservation]
};
const bleedEvidence = {
  ...eventEvidence,
  cursor: { ...eventEvidence.cursor, lastLogId: 42 },
  logRows: [{ logId: 42, kind: 'status', hasDetails: true, hasFormula: true }],
  supportObservations: [],
  effectObservations: [bleedObservation]
};
const burnEvidence = {
  ...eventEvidence,
  cursor: { ...eventEvidence.cursor, lastLogId: 43 },
  logRows: [{ logId: 43, kind: 'status', hasDetails: true, hasFormula: true }],
  supportObservations: [],
  effectObservations: [burnObservation]
};
const judgmentSealEvidence = {
  ...eventEvidence,
  cursor: { ...eventEvidence.cursor, lastLogId: 45 },
  logRows: [44, 45].map(logId => ({
    logId, kind: 'attack', hasDetails: true, hasFormula: true
  })),
  supportObservations: [],
  effectObservations: [],
  attackObservations: [
    judgmentSealAttackObservation,
    { ...judgmentSealAttackObservation, logId: 45 }
  ]
};
// Bound status-event source actors can be confirmed defeated at the current
// response cursor. Keep death cleanup distinct from natural expiry and active
// persistence, and only specialize a group when its complete event set has one
// unique, verified-dead applier.
{
  const defeatedApplierRoster = structuredClone(input.currentRoster);
  const defeatedApplier = defeatedApplierRoster.find(unit => unit.id === 'rogue-1');
  defeatedApplier.alive = false;
  defeatedApplier.hp = 0;
  defeatedApplier.sourceFieldStates = {
    alive: 'boolean_false',
    hp: 'number_zero'
  };

  const cases = [
    {
      mechanic: 'Poison',
      evidence: poisonEvidence,
      options: [
        'inactive-or-cleared-after-applier-death',
        'active-persists-after-applier-death'
      ]
    },
    {
      mechanic: 'Bleed',
      evidence: bleedEvidence,
      options: [
        'inactive-or-cleared-after-applier-death',
        'active-1-stack-persists-after-applier-death',
        'active-2-stack-persists-after-applier-death',
        'active-3-stack-persists-after-applier-death'
      ]
    },
    {
      mechanic: 'Burn',
      evidence: burnEvidence,
      options: [
        'inactive-or-cleared-after-applier-death',
        'active-persists-after-applier-death',
        'one-recipient-owner-turn-consumed-and-persists-after-applier-death',
        'final-action-penalty-pending-after-applier-death',
        'outgoing-penalty-cleansed-clock-persists-after-applier-death'
      ]
    }
  ];

  for (const entry of cases) {
    const result = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: structuredClone(defeatedApplierRoster),
      eventEvidence: entry.evidence
    });
    assert.equal(result.coverage.hypothesisGroupCount, 1,
      entry.mechanic + ' keeps one lifecycle group for a unique defeated applier');
    assert.deepEqual(result.scenarios.map(scenario => scenario.hypothesisTrace[0].optionId),
      entry.options,
      entry.mechanic + ' distinguishes inactive/death-cleanup from active persistence after applier defeat');
    assert.equal(result.hiddenStateSet.probabilitiesAssigned, false,
      entry.mechanic + ' death alternatives remain unweighted');
    assert.equal(result.coverage.mechanicCoverageComplete, false,
      entry.mechanic + ' death alternatives do not promote source or lifecycle coverage');
    assert.ok(result.coverage.unmodeledMechanics.some(row =>
      row.mechanic === entry.mechanic
      && row.sourceActorId === 'rogue-1'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'applier_death_cleanup_unresolved'),
    entry.mechanic + ' retains the defeated-applier cleanup gap as unmodeled evidence');
    assert.match(result.scenarios[0].hypothesisTrace[0].assumption,
      /defeated|defeat|applier/i,
      entry.mechanic + ' scenario trace identifies the applier-death assumption');
    assert.match(result.scenarios[0].hypothesisTrace[0].assumption,
      /sole source applier|source applier.*defeated/i,
      entry.mechanic + ' scenario assumption identifies its single defeated applier');
  }
  assert.equal(input.currentRoster.find(unit => unit.id === 'rogue-1').alive, true,
    'defeated-applier status worlds must not mutate the source roster');

  const incompleteDeathRoster = structuredClone(defeatedApplierRoster);
  incompleteDeathRoster.find(unit => unit.id === 'rogue-1').sourceFieldStates = {
    alive: 'boolean_false',
    hp: 'number_positive'
  };
  const unverifiedDeath = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: incompleteDeathRoster,
    eventEvidence: poisonEvidence
  });
  assert.deepEqual(unverifiedDeath.scenarios.map(scenario => scenario.hypothesisTrace[0].optionId), [
    'expired-before-decision-cursor',
    'active-at-applied-duration'
  ], 'contradictory applier life provenance must not create a death-cleanup interpretation');

  const mixedApplierRoster = structuredClone(defeatedApplierRoster);
  mixedApplierRoster.push({
    id: 'rogue-2', side: 'enemy', position: 2, hp: 80, alive: true,
    sourceFieldStates: { alive: 'boolean_true', hp: 'number_positive' }
  });
  const mixedEvidence = {
    ...poisonEvidence,
    cursor: { ...poisonEvidence.cursor, lastLogId: 42 },
    logRows: [41, 42].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [
      poisonObservation,
      { ...poisonObservation, logId: 42, actor: { key: 'enemy:2', side: 'enemy' } }
    ]
  };
  const mixedAppliers = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: mixedApplierRoster,
    nativeIdToBattleKey: {
      ...input.nativeIdToBattleKey,
      'rogue-2': 'enemy:2'
    },
    eventEvidence: mixedEvidence
  });
  assert.deepEqual(mixedAppliers.scenarios.map(scenario => scenario.hypothesisTrace[0].optionId), [
    'expired-before-decision-cursor',
    'active-at-max-observed-application-duration'
  ], 'mixed source actors must not be collapsed into one defeated-applier lifecycle rule');
}

// The maintained Effects/Engine owner-end transition consumes the fresh
// skip latch during the caster's own action, leaving one active action for
// the opposing response; the next caster owner-end expires the aura;
{
  const caster = effects.makeCombatant({
    id: 'taunt-engine-caster',
    side: 'enemy',
    hp: 90,
    maxHP: 100
  });
  effects.applyTaunt(caster, { source: 'Taunt', turns: 1 });
  assert.deepEqual([
    caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
  ], [1, true, 'Taunt'], 'casting Taunt begins with the protected fresh-action latch');
  effects.advanceOwnerTurn(caster);
  assert.deepEqual([
    caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
  ], [1, false, 'Taunt'], 'the caster owner-end consumes the latch but preserves the opposing response');
  effects.advanceOwnerTurn(caster);
  assert.deepEqual([
    caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
  ], [0, false, null], 'the next caster owner-end expires the one-action aura');
}

// Rampage Howl shares the caster-owned Taunt lifecycle. Its resource phase
// selects one or two actions, but the fresh latch and subsequent owner-end
// transitions are the same Engine transition in either form.
for (const turns of [1, 2]) {
  const caster = effects.makeCombatant({
    id: 'rampage-howl-engine-caster-' + turns,
    side: 'enemy',
    hp: 90,
    maxHP: 100
  });
  effects.applyTaunt(caster, { source: 'Rampage Howl', turns });
  assert.deepEqual([
    caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
  ], [turns, true, 'Rampage Howl'],
  'Rampage Howl application records the requested Engine-owned duration and fresh latch');
  effects.advanceOwnerTurn(caster);
  assert.deepEqual([
    caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
  ], [turns, false, 'Rampage Howl'],
  'the casting owner-end consumes the fresh latch without shortening the opposing response');
  let remaining = turns;
  while (remaining > 0) {
    effects.advanceOwnerTurn(caster);
    remaining -= 1;
    assert.deepEqual([
      caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
    ], [remaining, false, remaining > 0 ? 'Rampage Howl' : null],
    'Rampage Howl expires only after the selected number of subsequent caster owner-end transitions');
  }
}

const tauntObservation = {
  ...poisonObservation,
  logId: 47,
  kind: 'passive',
  effect: 'Taunt',
  skill: { id: 'taunt', name: 'Taunt', cost: 0 },
  durationFullTurns: null,
  durationFullTurnsSource: {
    status: 'absent', field: null, fieldState: null,
    fieldStates: { duration_full_turns: 'absent', duration_turns: 'absent' }
  }
};
const tauntEvidence = {
  ...eventEvidence,
  cursor: { ...eventEvidence.cursor, lastLogId: 47 },
  logRows: [{ logId: 47, kind: 'passive', hasDetails: true, hasFormula: true }],
  supportObservations: [],
  effectObservations: [tauntObservation]
};
// When the R246 status/passive source row itself names Rampage Howl,
// preserve that exact skill identity and produce both Engine duration worlds.
// The R246 contract is nested own-data skill { id, name, cost }, not a
// synthetic top-level boolean discriminator.
const rampageHowlStatusObservation = {
  ...tauntObservation,
  skill: { id: 'rampage_howl', name: 'Rampage Howl', cost: 50 },
  logId: 48
};
const rampageHowlStatusEvidence = {
  ...tauntEvidence,
  cursor: { ...tauntEvidence.cursor, lastLogId: 48 },
  logRows: [{ logId: 48, kind: 'passive', hasDetails: true, hasFormula: true }],
  effectObservations: [rampageHowlStatusObservation]
};
const tauntCasterRoster = structuredClone(roster);
const tauntCaster = tauntCasterRoster.find(unit => unit.id === 'rogue-1');
tauntCaster.sourceFieldStates = {
  alive: 'boolean_true',
  hp: 'number_positive',
  tauntTurnsRemaining: 'absent',
  tauntSkipNextOwnerEnd: 'absent',
  tauntSource: 'absent'
};
const tauntInput = { ...input, currentRoster: tauntCasterRoster };

// R246 can project a passive/status Taunt effect without an identified
// skill. Missing/null or well-formed but unrecognized identity remains
// unmodeled evidence; malformed and accessor-backed records invalidate input.
function assertUnidentifiedTauntSkillRemainsUnmodeled(label, mutateObservation) {
  const observation = { ...tauntObservation };
  mutateObservation(observation);
  const result = buildLiveMechanicsHypothesisSet({
    ...tauntInput,
    eventEvidence: {
      ...tauntEvidence,
      effectObservations: [observation]
    }
  });
  assert.ok(result, label + ' remains retained as unmodeled event evidence');
  assert.equal(result.coverage.hypothesisGroupCount, 0,
    label + ' cannot contribute a Taunt lifecycle hypothesis group');
  assert.equal(result.coverage.generatedScenarioCount, 1,
    label + ' contributes no Taunt state patch');
  assert.ok(result.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Taunt'
      && row.sourceActorId === 'rogue-1'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'taunt_skill_identity_unestablished'
      && row.eventLogIds.includes(47)
      && row.evidenceRefs.includes('live-response:7001:log:47')),
  label + ' retains the original actor/target/log evidence reference');
  const caster = result.scenarios[0].initialState.find(unit => unit.id === 'rogue-1');
  const recipient = result.scenarios[0].initialState.find(unit => unit.id === 'warrior-2');
  for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
    assert.equal(Object.hasOwn(caster, field), false,
      label + ' does not fabricate caster-owned state: ' + field);
    assert.equal(Object.hasOwn(recipient, field), false,
      label + ' does not transfer state to the logged target: ' + field);
  }
}

assertUnidentifiedTauntSkillRemainsUnmodeled('missing skill', observation => {
  delete observation.skill;
});
assertUnidentifiedTauntSkillRemainsUnmodeled('null skill', observation => {
  observation.skill = null;
});
assert.equal(buildLiveMechanicsHypothesisSet({
  ...tauntInput,
  eventEvidence: {
    ...tauntEvidence,
    effectObservations: [{ ...tauntObservation, skill: 'Taunt' }]
  }
}), null, 'a malformed non-record skill is not a typed Taunt event');

assertUnidentifiedTauntSkillRemainsUnmodeled('unrelated named skill', observation => {
  observation.skill = { id: 'curse', name: 'Curse', cost: 0 };
});
{
  let nameGetterCalls = 0;
  const malformedSkill = {};
  Object.defineProperty(malformedSkill, 'name', {
    enumerable: true,
    get() {
      nameGetterCalls += 1;
      return 'Taunt';
    }
  });
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...tauntInput,
    eventEvidence: {
      ...tauntEvidence,
      effectObservations: [{ ...tauntObservation, skill: malformedSkill }]
    }
  }), null, 'an accessor-backed nested skill name is invalid input, not an unmodeled typed event');
  assert.equal(nameGetterCalls, 0,
    'an accessor-backed nested skill name must be rejected without invoking the getter');
}
const projectedTauntObservation = { ...tauntObservation };
delete projectedTauntObservation.skill;
projectedTauntObservation.tauntSkill = 'Taunt';
const projectedTauntResult = buildLiveMechanicsHypothesisSet({
  ...tauntInput,
  eventEvidence: { ...tauntEvidence, effectObservations: [projectedTauntObservation] }
});
assert.equal(projectedTauntResult.coverage.hypothesisGroupCount, 1,
  'the minimized R246/R250 Taunt discriminator preserves the identified skill family');
assert.equal(projectedTauntResult.coverage.generatedScenarioCount, 3);
assert.deepEqual(projectedTauntResult.scenarios.map(scenario => ({
  option: scenario.hypothesisTrace[0].optionId,
  casterTuple: [
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
  ]
})), [
  {
    option: 'not-applied-or-expired-before-decision',
    casterTuple: [0, false, null]
  },
  {
    option: 'active-caster-owned-one-action-taunt-fresh-latch',
    casterTuple: [1, true, 'Taunt']
  },
  {
    option: 'active-caster-owned-one-action-taunt-after-first-owner-end',
    casterTuple: [1, false, 'Taunt']
  }
], 'the minimized R246/R250 Taunt discriminator retains inactive and active lifecycle alternatives');

const privateProjectedTaunt = { ...projectedTauntObservation, tauntSkill: 'PRIVATE_TAUNT_SKILL' };
const privateProjectedTauntResult = buildLiveMechanicsHypothesisSet({
  ...tauntInput,
  eventEvidence: { ...tauntEvidence, effectObservations: [privateProjectedTaunt] }
});
assert.equal(privateProjectedTauntResult.coverage.hypothesisGroupCount, 0,
  'an unallowlisted private skill string cannot create Taunt lifecycle alternatives');
assert.ok(privateProjectedTauntResult.coverage.unmodeledMechanics.some(row =>
  row.disposition === 'taunt_skill_identity_unestablished'));
assert.equal(JSON.stringify(privateProjectedTauntResult).includes('PRIVATE_TAUNT_SKILL'), false,
  'a well-formed unallowlisted skill identity is not retained in policy diagnostics or scenarios');

const rampageHowlStatusOnly = buildLiveMechanicsHypothesisSet({
  ...tauntInput, eventEvidence: rampageHowlStatusEvidence
});
assert.equal(rampageHowlStatusOnly.coverage.hypothesisGroupCount, 1);
assert.equal(rampageHowlStatusOnly.coverage.generatedScenarioCount, 5);
assert.deepEqual(rampageHowlStatusOnly.scenarios.map(scenario => [
  scenario.hypothesisTrace[0].optionId,
  scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
  scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd,
  scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
]), [
  ['not-applied-or-expired-before-decision', 0, false, null],
  ['active-caster-owned-base-rampage-howl-fresh-latch', 1, true, 'Rampage Howl'],
  ['active-caster-owned-rampage-howl-one-action-remains', 1, false, 'Rampage Howl'],
  ['active-caster-owned-empowered-rampage-howl-fresh-latch', 2, true, 'Rampage Howl'],
  ['active-caster-owned-empowered-rampage-howl-after-first-owner-end', 2, false, 'Rampage Howl']
], 'Rampage Howl keeps each reachable duration/latch tuple as a separate unweighted world');


const tauntOnly = buildLiveMechanicsHypothesisSet({ ...tauntInput, eventEvidence: tauntEvidence });
assert.equal(tauntOnly.coverage.hypothesisGroupCount, 1);
assert.equal(tauntOnly.coverage.generatedScenarioCount, 3);
assert.equal(tauntOnly.coverage.mechanicCoverageComplete, false);
assert.equal(tauntOnly.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(tauntOnly.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.sourceActorId, row.recipientId, row.disposition,
  row.eventLogIds, row.evidenceRefs
]), [[
  'Taunt', 'rogue-1', 'warrior-2', 'application_and_taunt_lifecycle_unresolved',
  [47], ['live-response:7001:log:47']
]], 'Taunt application remains unresolved alongside bounded Engine-shaped alternatives');
assert.deepEqual(tauntOnly.scenarios.map(scenario => ({
  option: scenario.hypothesisTrace[0].optionId,
  evidenceClass: scenario.hypothesisTrace[0].evidenceClass,
  casterTuple: [
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
  ]
})), [
  {
    option: 'not-applied-or-expired-before-decision',
    evidenceClass: 'simulator_assumption',
    casterTuple: [0, false, null]
  },
  {
    option: 'active-caster-owned-one-action-taunt-fresh-latch',
    evidenceClass: 'simulator_assumption',
    casterTuple: [1, true, 'Taunt']
  },
  {
    option: 'active-caster-owned-one-action-taunt-after-first-owner-end',
    evidenceClass: 'simulator_assumption',
    casterTuple: [1, false, 'Taunt']
  }
]);
for (const scenario of tauntOnly.scenarios) {
  const tauntLoggedTarget = scenario.initialState.find(unit => unit.id === 'warrior-2');
  for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
    assert.equal(Object.hasOwn(tauntLoggedTarget, field), false,
      'the logged target must not be assigned inferred Taunt aura state: ' + field);
  }
}
assert.equal(tauntOnly.scenarios.every(row => row.syntheticOnly === false && row.hypothesisOnly === true), true);

// Distinct casters own disjoint Taunt tuples. Their same-response candidate
// events must become independent hypothesis groups even when the first event
// is not the response's last log. The existing materializer combines the two
// groups into all four combinations without treating either logged target as
// the aura holder.
{
  const multiCasterRoster = structuredClone(tauntInput.currentRoster);
  multiCasterRoster.push({
    id: 'mage-2', side: 'enemy', position: 2, hp: 84, alive: true,
    sourceFieldStates: {
      alive: 'boolean_true',
      hp: 'number_positive',
      tauntTurnsRemaining: 'absent',
      tauntSkipNextOwnerEnd: 'absent',
      tauntSource: 'absent'
    }
  });
  multiCasterRoster.push({
    id: 'healer-3', side: 'ally', position: 3, hp: 91, alive: true
  });
  const secondCasterEvent = {
    ...tauntObservation,
    logId: 49,
    actor: { key: 'enemy:2', side: 'enemy' },
    target: { key: 'ally:3', side: 'ally' }
  };
  const multiCasterEvidence = {
    ...tauntEvidence,
    cursor: { ...tauntEvidence.cursor, lastLogId: 49 },
    logRows: [
      { logId: 47, kind: 'passive', hasDetails: true, hasFormula: true },
      { logId: 49, kind: 'passive', hasDetails: true, hasFormula: true }
    ],
    effectObservations: [tauntObservation, secondCasterEvent]
  };
  const multiCasterSet = buildLiveMechanicsHypothesisSet({
    ...tauntInput,
    currentRoster: multiCasterRoster,
    nativeIdToBattleKey: {
      ...nativeIdToBattleKey,
      'mage-2': 'enemy:2',
      'healer-3': 'ally:3'
    },
    eventEvidence: multiCasterEvidence
  });
  assert.equal(multiCasterSet.coverage.hypothesisGroupCount, 2);
  assert.equal(multiCasterSet.coverage.generatedScenarioCount, 9);
  assert.equal(multiCasterSet.coverage.theoreticalScenarioCount, 9);
  assert.deepEqual([...new Set(multiCasterSet.scenarios.map(scenario => {
    const rogue = scenario.initialState.find(unit => unit.id === 'rogue-1');
    const mage = scenario.initialState.find(unit => unit.id === 'mage-2');
    return rogue.tauntTurnsRemaining + ':' + rogue.tauntSkipNextOwnerEnd
      + '|' + mage.tauntTurnsRemaining + ':' + mage.tauntSkipNextOwnerEnd;
  }))].sort(), [
    '0:false|0:false',
    '0:false|1:false',
    '0:false|1:true',
    '1:false|0:false',
    '1:false|1:false',
    '1:false|1:true',
    '1:true|0:false',
    '1:true|1:false',
    '1:true|1:true'
  ]);
  assert.ok(multiCasterSet.scenarios.every(scenario =>
    scenario.hypothesisTrace.every(trace => trace.evidenceClass === 'simulator_assumption')));
  for (const scenario of multiCasterSet.scenarios) {
    for (const targetId of ['warrior-2', 'healer-3']) {
      const target = scenario.initialState.find(unit => unit.id === targetId);
      for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
        assert.equal(Object.hasOwn(target, field), false,
          'independent Taunt candidate targets must not receive caster-owned patches: ' + targetId + '.' + field);
      }
    }
  }
}

// Multiple candidates from the same caster are one caster-owned current-state
// question. Their source log IDs establish candidate order, but do not prove
// application or owner-end chronology. Preserve every distinct Engine-shaped
// tuple (inactive, fresh latch, consumed latch) as unweighted alternatives.
{
  const secondSameCasterEvent = {
    ...tauntObservation,
    logId: 50,
    target: { key: 'ally:1', side: 'ally' }
  };
  const repeatedCasterEvidence = {
    ...tauntEvidence,
    cursor: { ...tauntEvidence.cursor, lastLogId: 50 },
    logRows: [
      { logId: 47, kind: 'passive', hasDetails: true, hasFormula: true },
      { logId: 50, kind: 'passive', hasDetails: true, hasFormula: true }
    ],
    effectObservations: [tauntObservation, secondSameCasterEvent]
  };
  const repeatedCasterSet = buildLiveMechanicsHypothesisSet({
    ...tauntInput, eventEvidence: repeatedCasterEvidence
  });
  assert.equal(repeatedCasterSet.coverage.hypothesisGroupCount, 0,
    'multiple candidate events from one caster cannot establish a refresh/replace chronology');
  assert.equal(repeatedCasterSet.coverage.generatedScenarioCount, 1,
    'an ambiguous same-caster chain preserves only the baseline world');
  assert.equal(repeatedCasterSet.coverage.theoreticalScenarioCount, 1);
  assert.equal(repeatedCasterSet.coverage.optionCoverageComplete, true);
  assert.equal(repeatedCasterSet.coverage.mechanicCoverageComplete, false);
  assert.equal(repeatedCasterSet.hiddenStateSet.probabilitiesAssigned, false);
  assert.deepEqual(repeatedCasterSet.scenarios.map(scenario => scenario.hypothesisTrace), [[]],
    'same-caster candidate chains must not emit a guessed Taunt lifecycle group');
  assert.deepEqual([...new Set(repeatedCasterSet.coverage.unmodeledMechanics
    .filter(row => row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1')
    .flatMap(row => row.eventLogIds))].sort(), [47, 50],
  'both candidate event IDs remain identified as unmodeled application evidence');
  for (const scenario of repeatedCasterSet.scenarios) {
    const caster = scenario.initialState.find(unit => unit.id === 'rogue-1');
    assert.equal(caster.tauntSource === 'Taunt', caster.tauntTurnsRemaining > 0);
    const loggedTarget = scenario.initialState.find(unit => unit.id === 'warrior-2');
    for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
      assert.equal(Object.hasOwn(loggedTarget, field), false,
        'same-caster candidates never transfer aura ownership to a logged target: ' + field);
    }
  }
}

// A repeated candidate from one caster must not suppress an independent
// caster. The materializer takes the Cartesian product of the two bounded
// caster-owned groups; all nine worlds remain unweighted and source-linked.
{
  const mixedCasterRoster = structuredClone(tauntInput.currentRoster);
  mixedCasterRoster.push({
    id: 'mage-2', side: 'enemy', position: 2, hp: 84, alive: true,
    sourceFieldStates: {
      alive: 'boolean_true',
      hp: 'number_positive',
      tauntTurnsRemaining: 'absent',
      tauntSkipNextOwnerEnd: 'absent',
      tauntSource: 'absent'
    }
  });
  mixedCasterRoster.push({
    id: 'healer-3', side: 'ally', position: 3, hp: 91, alive: true
  });
  const secondSameCasterEvent = {
    ...tauntObservation,
    logId: 48,
    target: { key: 'ally:1', side: 'ally' }
  };
  const independentCasterEvent = {
    ...tauntObservation,
    logId: 49,
    actor: { key: 'enemy:2', side: 'enemy' },
    target: { key: 'ally:3', side: 'ally' }
  };
  const mixedCasterEvidence = {
    ...tauntEvidence,
    cursor: { ...tauntEvidence.cursor, lastLogId: 49 },
    logRows: [47, 48, 49].map(logId => ({
      logId, kind: 'passive', hasDetails: true, hasFormula: true
    })),
    effectObservations: [
      tauntObservation,
      secondSameCasterEvent,
      independentCasterEvent
    ]
  };
  const mixedCasterSet = buildLiveMechanicsHypothesisSet({
    ...tauntInput,
    currentRoster: mixedCasterRoster,
    nativeIdToBattleKey: {
      ...nativeIdToBattleKey,
      'mage-2': 'enemy:2',
      'healer-3': 'ally:3'
    },
    eventEvidence: mixedCasterEvidence
  });
  assert.equal(mixedCasterSet.coverage.hypothesisGroupCount, 1,
    'the repeated rogue chain is withheld while the independent mage event remains modelled');
  assert.equal(mixedCasterSet.coverage.generatedScenarioCount, 3);
  assert.equal(mixedCasterSet.coverage.theoreticalScenarioCount, 3);
  assert.equal(mixedCasterSet.coverage.optionCoverageComplete, true);
  assert.equal(mixedCasterSet.coverage.mechanicCoverageComplete, false);
  assert.equal(mixedCasterSet.coverage.probabilitiesAssigned, false);
  assert.deepEqual(mixedCasterSet.scenarios.map(scenario => {
    const rogue = scenario.initialState.find(unit => unit.id === 'rogue-1');
    const mage = scenario.initialState.find(unit => unit.id === 'mage-2');
    return {
      rogue: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']
        .map(field => Object.hasOwn(rogue, field)),
      mage: [mage.tauntTurnsRemaining, mage.tauntSkipNextOwnerEnd, mage.tauntSource],
      trace: scenario.hypothesisTrace.map(row => [row.groupId, row.optionId, row.evidenceClass])
    };
  }), [
    {
      rogue: [false, false, false],
      mage: [0, false, null],
      trace: [['taunt-caster-mage-2-log-49', 'not-applied-or-expired-before-decision', 'simulator_assumption']]
    },
    {
      rogue: [false, false, false],
      mage: [1, true, 'Taunt'],
      trace: [['taunt-caster-mage-2-log-49', 'active-caster-owned-one-action-taunt-fresh-latch', 'simulator_assumption']]
    },
    {
      rogue: [false, false, false],
      mage: [1, false, 'Taunt'],
      trace: [['taunt-caster-mage-2-log-49', 'active-caster-owned-one-action-taunt-after-first-owner-end', 'simulator_assumption']]
    }
  ], 'only the independent single-event caster contributes a bounded hypothesis group');
  assert.deepEqual([...new Set(mixedCasterSet.coverage.unmodeledMechanics
    .filter(row => row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1')
    .flatMap(row => row.eventLogIds))].sort(), [47, 48],
  'the repeated caster retains both original unmodeled event references');
  for (const scenario of mixedCasterSet.scenarios) {
    for (const targetId of ['warrior-2', 'healer-3']) {
      const target = scenario.initialState.find(unit => unit.id === targetId);
      for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
        assert.equal(Object.hasOwn(target, field), false,
          'candidate targets remain distinct from both caster-owned tuples: ' + targetId + '.' + field);
      }
    }
  }
}

// A present source-field ledger is a complete typed-knownness contract.
// Missing entries do not mean absent tuple state or known caster life.
for (const missingField of ['alive', 'hp', 'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
  const incompleteRoster = structuredClone(tauntInput.currentRoster);
  delete incompleteRoster.find(unit => unit.id === 'rogue-1').sourceFieldStates[missingField];
  const incomplete = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: incompleteRoster, eventEvidence: tauntEvidence
  });
  assert.equal(incomplete.coverage.hypothesisGroupCount, 0,
    'missing typed source-field evidence must suppress Taunt hypotheses: ' + missingField);
  assert.equal(incomplete.coverage.generatedScenarioCount, 1);
}

// The provider must detach baseline-only diagnostics after Taunt suppression.
// An invalid inherited sidecar is omitted from the materialized roster while
// the candidate event remains visible as unmodeled evidence.
for (const inheritedTag of ['absent', 'number_positive', 'malformed_type']) {
  const inheritedRoster = structuredClone(tauntInput.currentRoster);
  const caster = inheritedRoster.find(unit => unit.id === 'rogue-1');
  const ownStates = caster.sourceFieldStates;
  const inheritedStates = Object.create({ tauntTurnsRemaining: inheritedTag });
  for (const key of Object.keys(ownStates)) {
    if (key === 'tauntTurnsRemaining') continue;
    Object.defineProperty(inheritedStates, key, {
      value: ownStates[key], enumerable: true, configurable: true, writable: true
    });
  }
  caster.sourceFieldStates = inheritedStates;
  const suppressed = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: inheritedRoster, eventEvidence: tauntEvidence
  });
  assert.ok(suppressed, 'an inherited sidecar must not make provider baseline materialization throw');
  assert.equal(suppressed.coverage.hypothesisGroupCount, 0);
  assert.equal(suppressed.coverage.generatedScenarioCount, 1);
  assert.ok(suppressed.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1'
      && row.eventLogIds.includes(47)),
  'the Taunt candidate must remain in unmodeled coverage: ' + inheritedTag);
  const safeCaster = suppressed.scenarios[0].initialState.find(unit => unit.id === 'rogue-1');
  assert.equal(Object.hasOwn(safeCaster, 'sourceFieldStates'), false,
    'the unsafe inherited sidecar must be omitted from the detached baseline');
}

let providerInheritedGetterCalls = 0;
{
  const inheritedRoster = structuredClone(tauntInput.currentRoster);
  const caster = inheritedRoster.find(unit => unit.id === 'rogue-1');
  const ownStates = caster.sourceFieldStates;
  const inheritedPrototype = {};
  Object.defineProperty(inheritedPrototype, 'tauntTurnsRemaining', {
    enumerable: true,
    get() {
      providerInheritedGetterCalls += 1;
      throw new Error('inherited Taunt source-field getter must not execute');
    }
  });
  const inheritedStates = Object.create(inheritedPrototype);
  for (const key of Object.keys(ownStates)) {
    if (key === 'tauntTurnsRemaining') continue;
    Object.defineProperty(inheritedStates, key, {
      value: ownStates[key], enumerable: true, configurable: true, writable: true
    });
  }
  caster.sourceFieldStates = inheritedStates;
  const suppressed = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: inheritedRoster, eventEvidence: tauntEvidence
  });
  assert.ok(suppressed, 'an inherited accessor sidecar must not escape the provider boundary');
  assert.equal(suppressed.coverage.hypothesisGroupCount, 0);
  assert.equal(suppressed.coverage.generatedScenarioCount, 1);
  assert.ok(suppressed.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1'
      && row.eventLogIds.includes(47)));
}
assert.equal(providerInheritedGetterCalls, 0,
  'provider source-field sanitization must never invoke inherited getters');

// An uninspectable Proxy sidecar is a provider-level unknown, not a reason to
// drop the source event or pass the unsafe roster into the direct materializer.
{
  const proxyFailureRoster = structuredClone(tauntInput.currentRoster);
  const caster = proxyFailureRoster.find(unit => unit.id === 'rogue-1');
  let prototypeTrapCalls = 0;
  let propertyReads = 0;
  caster.sourceFieldStates = new Proxy({
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'absent',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  }, {
    get() {
      propertyReads += 1;
      throw new Error('provider must not read Proxy sidecar properties');
    },
    getPrototypeOf() {
      prototypeTrapCalls += 1;
      throw new Error('Proxy source-sidecar prototype is uninspectable');
    }
  });
  const suppressed = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: proxyFailureRoster, eventEvidence: tauntEvidence
  });
  assert.ok(suppressed, 'an uninspectable Proxy sidecar must leave a baseline-only result');
  assert.equal(suppressed.coverage.hypothesisGroupCount, 0);
  assert.equal(suppressed.coverage.generatedScenarioCount, 1);
  assert.ok(suppressed.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1'
      && row.eventLogIds.includes(47)),
  'the source Taunt candidate must remain in unmodeled coverage');
  assert.ok(prototypeTrapCalls > 0, 'the failing Proxy prototype trap must be exercised');
  assert.equal(propertyReads, 0, 'provider sanitization must not read Proxy sidecar properties');
  const safeCaster = suppressed.scenarios[0].initialState.find(unit => unit.id === 'rogue-1');
  assert.equal(Object.hasOwn(safeCaster, 'sourceFieldStates'), false,
    'the uninspectable Proxy sidecar must be omitted from the detached baseline');
}


// Rampage Howl attack/skill observations use the R246 attack snapshot
// identity (actor/target unitKey), not the status-observation key shape. They
// create three unweighted caster-owned worlds because full Rage consumption
// before resource gain is not present in this response contract.
const rampageHowlAttackObservation = {
  matchId: 7001,
  logId: 48,
  source: 'pvp_battle_state.php',
  sourcePath: 'new_logs[id=48].details.formula',
  observationKind: 'attack_exchange_formula_snapshot',
  temporalScope: 'this_exchange_only',
  actor: { unitKey: 'enemy:1', side: 'enemy' },
  target: { unitKey: 'ally:2', side: 'ally' },
  skill: { id: 'rampage_howl', name: 'Rampage Howl', cost: 50 },
  formulaFieldsPresent: ['target_damage_dealt']
};
// The projected skill identity is own-data on both event streams. An
// accessor-backed nested name must never be invoked or guessed as ordinary
// Taunt/Rampage Howl evidence.
{
  let skillNameGetterCalls = 0;
  const hostileSkill = {};
  Object.defineProperty(hostileSkill, 'name', {
    enumerable: true,
    get() {
      skillNameGetterCalls += 1;
      return 'Rampage Howl';
    }
  });
  const hostileStatus = {
    ...rampageHowlStatusObservation,
    skill: hostileSkill
  };
  const statusResult = buildLiveMechanicsHypothesisSet({
    ...tauntInput,
    eventEvidence: {
      ...rampageHowlStatusEvidence,
      effectObservations: [hostileStatus]
    }
  });
  assert.equal(statusResult, null,
    'an accessor-backed raw status skill record is not a typed Taunt event');
  assert.equal(skillNameGetterCalls, 0,
    'status classification inspects the nested skill name descriptor without invoking its getter');

  const hostileAttack = {
    ...rampageHowlAttackObservation,
    skill: hostileSkill
  };
  const attackResult = buildLiveMechanicsHypothesisSet({
    ...tauntInput,
    eventEvidence: {
      ...tauntEvidence,
      cursor: { sinceLogId: 47, lastLogId: 48, status: 'contiguous_response_batch_only' },
      logRows: [{ logId: 48, kind: 'attack', hasDetails: true, hasFormula: true }],
      effectObservations: [],
      attackObservations: [hostileAttack]
    }
  });
  assert.equal(attackResult, null,
    'an accessor-backed R246 attack skill name cannot qualify as Rampage Howl');
  assert.equal(skillNameGetterCalls, 0,
    'attack classification must inspect the nested skill name descriptor without invoking it');
}

const rampageHowlEvidence = {
  ...tauntEvidence,
  cursor: { sinceLogId: 47, lastLogId: 48, status: 'contiguous_response_batch_only' },
  logRows: [{ logId: 48, kind: 'attack', hasDetails: true, hasFormula: true }],
  effectObservations: [],
  attackObservations: [rampageHowlAttackObservation]
};
const rampageHowlOnly = buildLiveMechanicsHypothesisSet({
  ...tauntInput, eventEvidence: rampageHowlEvidence
});
assert.equal(rampageHowlOnly.coverage.hypothesisGroupCount, 1);
assert.equal(rampageHowlOnly.coverage.generatedScenarioCount, 5);
assert.equal(rampageHowlOnly.coverage.optionCoverageComplete, true);
assert.equal(rampageHowlOnly.coverage.mechanicCoverageComplete, false,
  'Rampage Howl application and Rage-consumption state remain conditional');
assert.equal(rampageHowlOnly.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(rampageHowlOnly.scenarios.map(scenario => ({
  option: scenario.hypothesisTrace[0].optionId,
  casterTuple: [
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
  ],
  loggedTargetHasTaunt: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']
    .some(field => Object.hasOwn(
      scenario.initialState.find(unit => unit.id === 'warrior-2'), field))
})), [
  {
    option: 'not-applied-or-expired-before-decision',
    casterTuple: [0, false, null],
    loggedTargetHasTaunt: false
  },
  {
    option: 'active-caster-owned-base-rampage-howl-fresh-latch',
    casterTuple: [1, true, 'Rampage Howl'],
    loggedTargetHasTaunt: false
  },
  {
    option: 'active-caster-owned-rampage-howl-one-action-remains',
    casterTuple: [1, false, 'Rampage Howl'],
    loggedTargetHasTaunt: false
  },
  {
    option: 'active-caster-owned-empowered-rampage-howl-fresh-latch',
    casterTuple: [2, true, 'Rampage Howl'],
    loggedTargetHasTaunt: false
  },
  {
    option: 'active-caster-owned-empowered-rampage-howl-after-first-owner-end',
    casterTuple: [2, false, 'Rampage Howl'],
    loggedTargetHasTaunt: false
  }
]);
// A caller-owned actor/target descriptor trap may mutate page-realm intrinsics
// after the R246 observation is issued. The Rampage Howl path must continue to
// resolve the same three alternatives without dispatching through those globals.
{
  let poisonedNumberCalls = 0;
  let poisonedSafeIntegerCalls = 0;
  let poisonedIncludesCalls = 0;
  let poisonedPushCalls = 0;
  let poisonedMapGetCalls = 0;
  let poisonedMapSetCalls = 0;
  let poisonedMapHasCalls = 0;
  let poisonedStringCalls = 0;
  let poisonedJsonStringifyCalls = 0;
  let descriptorTrapCalls = 0;
  const numberConstructor = Number;
  const mapPrototype = Map.prototype;
  const originalNumberBinding = Object.getOwnPropertyDescriptor(globalThis, 'Number');
  const originalNumberSafeInteger = Object.getOwnPropertyDescriptor(numberConstructor, 'isSafeInteger');
  const originalArrayIncludes = Object.getOwnPropertyDescriptor(Array.prototype, 'includes');
  const originalArrayPush = Object.getOwnPropertyDescriptor(Array.prototype, 'push');
  const originalMapGet = Object.getOwnPropertyDescriptor(mapPrototype, 'get');
  const originalMapSet = Object.getOwnPropertyDescriptor(mapPrototype, 'set');
  const originalMapHas = Object.getOwnPropertyDescriptor(mapPrototype, 'has');
  const originalString = Object.getOwnPropertyDescriptor(globalThis, 'String');
  const originalJsonStringify = Object.getOwnPropertyDescriptor(JSON, 'stringify');
  const poisonPageIntrinsics = () => {
    if (descriptorTrapCalls > 0) return;
    descriptorTrapCalls += 1;
    Object.defineProperty(globalThis, 'Number', {
      ...originalNumberBinding,
      value() {
        poisonedNumberCalls += 1;
        throw new Error('mutable page Number constructor must not be used after participant descriptor callbacks');
      }
    });
    Object.defineProperty(numberConstructor, 'isSafeInteger', {
      ...originalNumberSafeInteger,
      value() {
        poisonedSafeIntegerCalls += 1;
        throw new Error('mutable Number.isSafeInteger must not be used after participant descriptor callbacks');
      }
    });
    Object.defineProperty(Array.prototype, 'includes', {
      ...originalArrayIncludes,
      value() {
        poisonedIncludesCalls += 1;
        throw new Error('mutable Array.prototype.includes must not classify Rampage Howl sides');
      }
    });
    Object.defineProperty(Array.prototype, 'push', {
      ...originalArrayPush,
      value() {
        poisonedPushCalls += 1;
        throw new Error('mutable Array.prototype.push must not append Rampage Howl evidence');
      }
    });
    Object.defineProperty(mapPrototype, 'get', {
      ...originalMapGet,
      value() {
        poisonedMapGetCalls += 1;
        throw new Error('mutable Map.prototype.get must not rebind Rampage Howl participants');
      }
    });
    Object.defineProperty(mapPrototype, 'set', {
      ...originalMapSet,
      value() {
        poisonedMapSetCalls += 1;
        throw new Error('mutable Map.prototype.set must not alter Rampage Howl grouping');
      }
    });
    Object.defineProperty(mapPrototype, 'has', {
      ...originalMapHas,
      value() {
        poisonedMapHasCalls += 1;
        throw new Error('mutable Map.prototype.has must not alter Rampage Howl identity checks');
      }
    });
    Object.defineProperty(globalThis, 'String', {
      ...originalString,
      value() {
        poisonedStringCalls += 1;
        throw new Error('mutable global String must not construct Rampage Howl evidence refs');
      }
    });
    Object.defineProperty(JSON, 'stringify', {
      ...originalJsonStringify,
      value() {
        poisonedJsonStringifyCalls += 1;
        throw new Error('mutable JSON.stringify must not group Rampage Howl evidence');
      }
    });
  };
  const hostileActor = new Proxy({ ...rampageHowlAttackObservation.actor }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'unitKey') poisonPageIntrinsics();
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const hostileTarget = new Proxy({ ...rampageHowlAttackObservation.target }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'unitKey') poisonPageIntrinsics();
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let result;
  try {
    result = buildLiveMechanicsHypothesisSet({
      ...tauntInput,
      eventEvidence: {
        ...rampageHowlEvidence,
        attackObservations: [{
          ...rampageHowlAttackObservation,
          actor: hostileActor,
          target: hostileTarget
        }]
      }
    });
  } finally {
    Object.defineProperty(globalThis, 'Number', originalNumberBinding);
    Object.defineProperty(numberConstructor, 'isSafeInteger', originalNumberSafeInteger);
    Object.defineProperty(Array.prototype, 'includes', originalArrayIncludes);
    Object.defineProperty(Array.prototype, 'push', originalArrayPush);
    Object.defineProperty(mapPrototype, 'get', originalMapGet);
    Object.defineProperty(mapPrototype, 'set', originalMapSet);
    Object.defineProperty(mapPrototype, 'has', originalMapHas);
    Object.defineProperty(globalThis, 'String', originalString);
    Object.defineProperty(JSON, 'stringify', originalJsonStringify);
  }
  assert.ok(descriptorTrapCalls > 0, 'the caller-owned participant descriptor traps must execute');
  assert.equal(poisonedNumberCalls, 0, 'Rampage Howl must use the captured Number constructor');
  assert.equal(poisonedSafeIntegerCalls, 0, 'Rampage Howl must use the captured safe-integer predicate');
  assert.equal(poisonedIncludesCalls, 0, 'Rampage Howl must not dispatch through mutable Array.prototype.includes');
  assert.equal(poisonedPushCalls, 0, 'Rampage Howl must not dispatch through mutable Array.prototype.push');
  assert.equal(poisonedMapGetCalls, 0, 'Rampage Howl must use captured Map.prototype.get');
  assert.equal(poisonedMapSetCalls, 0, 'Rampage Howl must use captured Map.prototype.set');
  assert.equal(poisonedMapHasCalls, 0, 'Rampage Howl must use captured Map.prototype.has');
  assert.equal(poisonedStringCalls, 0, 'Rampage Howl must use the captured String constructor');
  assert.equal(poisonedJsonStringifyCalls, 0, 'Rampage Howl must use captured JSON.stringify');
  assert.equal(result?.coverage.hypothesisGroupCount, 1);
  assert.deepEqual(result?.coverage.unmodeledMechanics?.[0]?.evidenceRefs, ['live-response:7001:log:48'],
    'the response evidence reference remains exact while same-realm String/JSON are poisoned');
  assert.equal(result?.coverage.generatedScenarioCount, 5);
  assert.deepEqual(result?.scenarios.map(scenario => [
    scenario.hypothesisTrace[0].optionId,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd
  ]), [
    ['not-applied-or-expired-before-decision', 0, false],
    ['active-caster-owned-base-rampage-howl-fresh-latch', 1, true],
    ['active-caster-owned-rampage-howl-one-action-remains', 1, false],
    ['active-caster-owned-empowered-rampage-howl-fresh-latch', 2, true],
    ['active-caster-owned-empowered-rampage-howl-after-first-owner-end', 2, false]
  ], 'hostile page intrinsics must not alter the five distinct unweighted Rampage Howl duration/latch tuples');
}

// A first candidate's descriptor trap may poison Map#get before the next row
// begins. The second row must still be processed and retained as a multi-event
// Taunt blocker rather than crashing on an ambient Map lookup.
{
  const mapPrototype = Map.prototype;
  const originalMapGet = Object.getOwnPropertyDescriptor(mapPrototype, 'get');
  let poisonedMapGetCalls = 0;
  let descriptorTrapCalls = 0;
  const hostileActor = new Proxy({ ...rampageHowlAttackObservation.actor }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'unitKey' && descriptorTrapCalls === 0) {
        descriptorTrapCalls += 1;
        Object.defineProperty(mapPrototype, 'get', {
          ...originalMapGet,
          value() {
            poisonedMapGetCalls += 1;
            throw new Error('second Rampage candidate must use captured Map.prototype.get');
          }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let result;
  try {
    result = buildLiveMechanicsHypothesisSet({
      ...tauntInput,
      eventEvidence: {
        ...rampageHowlEvidence,
        cursor: { sinceLogId: 47, lastLogId: 49, status: 'contiguous_response_batch_only' },
        logRows: [
          { logId: 48, kind: 'attack', hasDetails: true, hasFormula: true },
          { logId: 49, kind: 'attack', hasDetails: true, hasFormula: true }
        ],
        attackObservations: [
          { ...rampageHowlAttackObservation, actor: hostileActor },
          { ...rampageHowlAttackObservation, logId: 49 }
        ]
      }
    });
  } finally {
    Object.defineProperty(mapPrototype, 'get', originalMapGet);
  }
  assert.equal(descriptorTrapCalls, 1, 'the first event must poison Map#get after it begins');
  assert.equal(poisonedMapGetCalls, 0,
    'both event iterations and unmodeled grouping must use captured Map#get');
  assert.equal(result?.coverage.hypothesisGroupCount, 0,
    'multiple same-response candidate events remain unmodeled, not one selected world');
  assert.equal(result?.coverage.generatedScenarioCount, 1);
  const grouped = result?.coverage.unmodeledMechanics.find(row =>
    row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1' && row.recipientId === 'warrior-2');
  assert.deepEqual(grouped?.eventLogIds, [48, 49],
    'the multi-event blocker retains both exact response event cursors');
  assert.deepEqual(grouped?.evidenceRefs, [
    'live-response:7001:log:48',
    'live-response:7001:log:49'
  ], 'both response-bound evidence references remain exact');
}

assert.deepEqual(rampageHowlOnly.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.sourceActorId, row.recipientId, row.disposition,
  row.eventLogIds, row.evidenceRefs
]), [[
  'Taunt', 'rogue-1', 'warrior-2', 'application_and_taunt_lifecycle_unresolved',
  [48], ['live-response:7001:log:48']
]], 'the skill candidate remains attached to its source actor and logged target without proving application');

// A same-response Rampage Howl candidate before a later unrelated log
// remains a bounded hypothesis. Response-array position cannot prove that a
// caster action consumed the aura; inactive/expired, base and empowered
// remaining-clock alternatives stay explicit rather than choosing one duration.
const staleRampageHowl = buildLiveMechanicsHypothesisSet({
  ...tauntInput,
  eventEvidence: {
    ...rampageHowlEvidence,
    cursor: { sinceLogId: 47, lastLogId: 49, status: 'contiguous_response_batch_only' },
    logRows: [
      { logId: 48, kind: 'attack', hasDetails: true, hasFormula: true },
      { logId: 49, kind: 'other', hasDetails: true, hasFormula: true }
    ]
  }
});
assert.equal(staleRampageHowl.coverage.hypothesisGroupCount, 1);
assert.equal(staleRampageHowl.coverage.generatedScenarioCount, 5);
assert.deepEqual(staleRampageHowl.scenarios.map(scenario => [
  scenario.hypothesisTrace[0].optionId,
  scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
  scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
]), [
  ['not-applied-or-expired-before-decision', 0, null],
  ['active-caster-owned-base-rampage-howl-fresh-latch', 1, 'Rampage Howl'],
  ['active-caster-owned-rampage-howl-one-action-remains', 1, 'Rampage Howl'],
  ['active-caster-owned-empowered-rampage-howl-fresh-latch', 2, 'Rampage Howl'],
  ['active-caster-owned-empowered-rampage-howl-after-first-owner-end', 2, 'Rampage Howl']
]);
assert.deepEqual(staleRampageHowl.coverage.unmodeledMechanics[0].eventLogIds, [48]);

// Repeated candidate skills cannot collapse into one guessed refresh/resource
// phase or choose one event's source-owned owner-action clock.
const repeatedRampageHowlEvidence = {
  ...rampageHowlEvidence,
  cursor: { sinceLogId: 47, lastLogId: 49, status: 'contiguous_response_batch_only' },
  logRows: [48, 49].map(logId => ({
    logId, kind: 'attack', hasDetails: true, hasFormula: true
  })),
  attackObservations: [
    rampageHowlAttackObservation,
    { ...rampageHowlAttackObservation, logId: 49 }
  ]
};
const repeatedRampageHowl = buildLiveMechanicsHypothesisSet({
  ...tauntInput, eventEvidence: repeatedRampageHowlEvidence
});
assert.equal(repeatedRampageHowl.coverage.hypothesisGroupCount, 0);
assert.equal(repeatedRampageHowl.coverage.generatedScenarioCount, 1);
assert.deepEqual(repeatedRampageHowl.coverage.unmodeledMechanics[0].eventLogIds, [48, 49]);

// The skill name cannot rescue a wrong response binding or mismatched roster
// sides/participants.
assert.equal(buildLiveMechanicsHypothesisSet({
  ...tauntInput,
  eventEvidence: {
    ...rampageHowlEvidence,
    attackObservations: [{
      ...rampageHowlAttackObservation,
      matchId: 7002
    }]
  }
}), null);
assert.equal(buildLiveMechanicsHypothesisSet({
  ...tauntInput,
  eventEvidence: {
    ...rampageHowlEvidence,
    attackObservations: [{
      ...rampageHowlAttackObservation,
      target: { unitKey: 'enemy:1', side: 'enemy' }
    }]
  }
}), null);

// Null-prototype own-data sidecars are a valid representation; prototype
// inheritance is not.
{
  const nullPrototypeRoster = structuredClone(tauntInput.currentRoster);
  const caster = nullPrototypeRoster.find(unit => unit.id === 'rogue-1');
  caster.sourceFieldStates = Object.assign(Object.create(null), {
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'absent',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  });
  const result = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: nullPrototypeRoster, eventEvidence: tauntEvidence
  });
  assert.equal(result.coverage.hypothesisGroupCount, 1);
  assert.equal(result.coverage.generatedScenarioCount, 3);
}

// Inherited or accessor-backed source-sidecar tags never prove absence.
{
  const inheritedRoster = structuredClone(tauntInput.currentRoster);
  const inheritedCaster = inheritedRoster.find(unit => unit.id === 'rogue-1');
  inheritedCaster.sourceFieldStates = Object.assign(
    Object.create({ tauntTurnsRemaining: 'absent' }),
    {
      alive: 'boolean_true', hp: 'number_positive',
      tauntSkipNextOwnerEnd: 'absent', tauntSource: 'absent'
    }
  );
  const inherited = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: inheritedRoster, eventEvidence: tauntEvidence
  });
  assert.equal(inherited.coverage.hypothesisGroupCount, 0);
  assert.equal(inherited.coverage.generatedScenarioCount, 1);

  let accessorCalls = 0;
  const accessorRoster = structuredClone(tauntInput.currentRoster);
  const accessorCaster = accessorRoster.find(unit => unit.id === 'rogue-1');
  const accessorTags = {
    alive: 'boolean_true', hp: 'number_positive',
    tauntSkipNextOwnerEnd: 'absent', tauntSource: 'absent'
  };
  Object.defineProperty(accessorTags, 'tauntTurnsRemaining', {
    enumerable: true,
    configurable: true,
    get() { accessorCalls += 1; throw new Error('Taunt source sidecar getter must not execute'); }
  });
  accessorCaster.sourceFieldStates = accessorTags;
  const accessor = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: accessorRoster, eventEvidence: tauntEvidence
  });
  assert.equal(accessor.coverage.hypothesisGroupCount, 0);
  assert.equal(accessor.coverage.generatedScenarioCount, 1);
  assert.equal(accessorCalls, 0);
}

// The Taunt decision path captures reflection primitives before touching a
// source-owned sidecar Proxy. A descriptor trap may replace page globals, but
// must not replace the operations used by the model.
{
  const proxyRoster = structuredClone(tauntInput.currentRoster);
  const proxyCaster = proxyRoster.find(unit => unit.id === 'rogue-1');
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor');
  const originalGetPrototypeOf = Object.getOwnPropertyDescriptor(Object, 'getPrototypeOf');
  const originalArrayIsArray = Object.getOwnPropertyDescriptor(Array, 'isArray');
  const originalNumberIsFinite = Object.getOwnPropertyDescriptor(Number, 'isFinite');
  const nativeReflectGetOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor;
  let poisonedCalls = 0;
  let poisoned = false;
  const poison = () => {
    poisonedCalls += 1;
    throw new Error('mutable page reflection intrinsic must not be called');
  };
  const proxyTags = new Proxy({ ...proxyCaster.sourceFieldStates,
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'absent',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  }, {
    getPrototypeOf(target) {
      if (!poisoned) {
        poisoned = true;
        Object.defineProperty(Object, 'getOwnPropertyDescriptor', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Object, 'getPrototypeOf', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Array, 'isArray', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Number, 'isFinite', {
          configurable: true, writable: true, value: poison
        });
      }
      return Object.prototype;
    },
    getOwnPropertyDescriptor(target, key) {
      if (!poisoned) {
        poisoned = true;
        Object.defineProperty(Object, 'getOwnPropertyDescriptor', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Object, 'getPrototypeOf', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Array, 'isArray', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Number, 'isFinite', {
          configurable: true, writable: true, value: poison
        });
      }
      return nativeReflectGetOwnPropertyDescriptor(target, key);
    }
  });
  proxyCaster.sourceFieldStates = proxyTags;
  let result;
  try {
    result = buildLiveMechanicsHypothesisSet({
      ...tauntInput, currentRoster: proxyRoster, eventEvidence: tauntEvidence
    });
  } finally {
    Object.defineProperty(Object, 'getOwnPropertyDescriptor', originalGetOwnPropertyDescriptor);
    assert.equal(Object.getOwnPropertyDescriptor, originalGetOwnPropertyDescriptor.value,
      'the original descriptor primitive must be restored before subsequent provider contracts run');
    Object.defineProperty(Object, 'getPrototypeOf', originalGetPrototypeOf);
    Object.defineProperty(Array, 'isArray', originalArrayIsArray);
    Object.defineProperty(Number, 'isFinite', originalNumberIsFinite);
  }
  assert.equal(poisoned, true);
  assert.equal(poisonedCalls, 0);
  assert.equal(result.coverage.hypothesisGroupCount, 1);
  assert.equal(result.coverage.generatedScenarioCount, 3);
}

// Multiple Taunt events can represent refreshes or a consumed owner-action
// boundary. Do not invent one current clock from that sequence.
{
  const repeatedTauntEvidence = {
    ...tauntEvidence,
    cursor: { ...tauntEvidence.cursor, lastLogId: 48 },
    // Unique, ordered, contiguous source rows are required for the event join.
    // The two Taunt observations must not duplicate log 47 in the indexed batch.
    logRows: Array.from({ length: 8 }, (_, index) => ({
      logId: 41 + index,
      kind: index >= 6 ? 'passive' : 'other',
      hasDetails: true,
      hasFormula: true
    })),
    effectObservations: [tauntObservation, { ...tauntObservation, logId: 48 }]
  };
  assert.deepEqual(repeatedTauntEvidence.logRows.map(row => row.logId),
    [41, 42, 43, 44, 45, 46, 47, 48],
    'repeated Taunt rows must join unique contiguous source identities in order');
  const repeated = buildLiveMechanicsHypothesisSet({ ...tauntInput, eventEvidence: repeatedTauntEvidence });
  assert.equal(repeated.coverage.hypothesisGroupCount, 0);
  assert.equal(repeated.coverage.generatedScenarioCount, 1);
  assert.equal(repeated.coverage.unmodeledMechanics[0].eventLogIds.length, 2);
}

// A Taunt event before the final response cursor retains inactive/expired
// and active caster-owned alternatives. The later response row does not prove
// that this caster took another owner action or consumed the Taunt clock.
{
  const staleTauntEvidence = {
    ...tauntEvidence,
    cursor: { ...tauntEvidence.cursor, lastLogId: 48 },
    logRows: Array.from({ length: 8 }, (_, index) => ({
      logId: 41 + index,
      kind: index === 6 ? 'passive' : 'other',
      hasDetails: true,
      hasFormula: true
    }))
  };
  assert.deepEqual(staleTauntEvidence.logRows.map(row => row.logId),
    [41, 42, 43, 44, 45, 46, 47, 48]);
  const stale = buildLiveMechanicsHypothesisSet({
    ...tauntInput, eventEvidence: staleTauntEvidence
  });
  assert.ok(stale, 'a valid earlier Taunt event remains visible as bounded alternatives');
  assert.equal(stale.coverage.hypothesisGroupCount, 1);
  assert.equal(stale.coverage.generatedScenarioCount, 3);
  assert.deepEqual(stale.scenarios.map(scenario => [
    scenario.hypothesisTrace[0].optionId,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
  ]), [
    ['not-applied-or-expired-before-decision', 0, false, null],
    ['active-caster-owned-one-action-taunt-fresh-latch', 1, true, 'Taunt'],
    ['active-caster-owned-one-action-taunt-after-first-owner-end', 1, false, 'Taunt']
  ]);
  assert.deepEqual(stale.coverage.unmodeledMechanics[0].eventLogIds, [47]);
}

// Unknown/dead caster life state is not repaired by the Taunt hypothesis.
{
  const deadCasterRoster = structuredClone(roster);
  const deadCaster = deadCasterRoster.find(unit => unit.id === 'rogue-1');
  deadCaster.alive = false;
  deadCaster.hp = 0;
  const deadCasterSet = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: deadCasterRoster, eventEvidence: tauntEvidence
  });
  assert.equal(deadCasterSet.coverage.hypothesisGroupCount, 0);
  assert.equal(deadCasterSet.coverage.generatedScenarioCount, 1);
}

const observedTauntRoster = structuredClone(tauntInput.currentRoster);
const observedTauntCaster = observedTauntRoster.find(unit => unit.id === 'rogue-1');
assert.ok(observedTauntCaster);
Object.assign(observedTauntCaster, {
  tauntTurnsRemaining: 1,
  tauntSkipNextOwnerEnd: false,
  tauntSource: 'Taunt'
});
observedTauntCaster.sourceFieldStates = {
  ...observedTauntCaster.sourceFieldStates,
  tauntTurnsRemaining: 'number_positive',
  tauntSkipNextOwnerEnd: 'boolean_false',
  tauntSource: 'nonempty_string'
};
const tauntWithObservedCasterState = buildLiveMechanicsHypothesisSet({
  ...tauntInput, currentRoster: observedTauntRoster, eventEvidence: tauntEvidence
});
assert.equal(tauntWithObservedCasterState.coverage.hypothesisGroupCount, 0);
assert.equal(tauntWithObservedCasterState.coverage.generatedScenarioCount, 1);
const tauntCasterInWorld = tauntWithObservedCasterState.scenarios[0].initialState
  .find(unit => unit.id === 'rogue-1');
assert.deepEqual([
  tauntCasterInWorld.tauntTurnsRemaining,
  tauntCasterInWorld.tauntSkipNextOwnerEnd,
  tauntCasterInWorld.tauntSource
], [1, false, 'Taunt'],
'R267 must preserve an observed caster-owned Taunt tuple while keeping its event lifecycle unresolved');
const loggedTargetInWorld = tauntWithObservedCasterState.scenarios[0].initialState
  .find(unit => unit.id === 'warrior-2');
for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
  assert.equal(Object.hasOwn(loggedTargetInWorld, field), false,
    'a logged target must not inherit the caster-owned Taunt tuple: ' + field);
}


const poisonOnly = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: poisonEvidence });
assert.equal(poisonOnly.coverage.hypothesisGroupCount, 1);
assert.equal(poisonOnly.coverage.generatedScenarioCount, 2);
assert.equal(poisonOnly.coverage.optionCoverageComplete, true);
assert.equal(poisonOnly.coverage.mechanicCoverageComplete, false,
  'the generated alternatives do not close unknown refresh and owner-turn chronology');
assert.equal(poisonOnly.hiddenStateSet.complete, false);
assert.equal(poisonOnly.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(poisonOnly.scenarios.map(row => ({
  option: row.hypothesisTrace[0].optionId,
  poisonTurns: row.initialState.find(unit => unit.id === 'warrior-2').poisonTurns,
  evidenceClass: row.hypothesisTrace[0].evidenceClass,
  evidenceRefs: row.hypothesisTrace[0].evidenceRefs
})), [
  {
    option: 'expired-before-decision-cursor',
    poisonTurns: 0,
    evidenceClass: 'simulator_assumption',
    evidenceRefs: ['live-response:7001:log:41']
  },
  {
    option: 'active-at-applied-duration',
    poisonTurns: 2,
    evidenceClass: 'simulator_assumption',
    evidenceRefs: ['live-response:7001:log:41']
  }
], 'a single status event with explicitly absent source counters yields bounded expired/active Poison sensitivities');
assert.deepEqual(poisonOnly.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.sourceActorId, row.recipientId, row.eventLogIds
]), [['Poison', 'rogue-1', 'warrior-2', [41]]],
  'the source actor and unresolved lifecycle coverage remain attached to the sensitivity group');
assert.equal(roster[1].poisonTurns, undefined,
  'hypothesis construction must not mutate the source roster');

const bleedOnly = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: bleedEvidence });
assert.equal(bleedOnly.coverage.hypothesisGroupCount, 1);
assert.equal(bleedOnly.coverage.generatedScenarioCount, 4);
assert.equal(bleedOnly.coverage.optionCoverageComplete, true);
assert.equal(bleedOnly.coverage.mechanicCoverageComplete, false);
assert.equal(bleedOnly.hiddenStateSet.complete, false);
assert.equal(bleedOnly.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(bleedOnly.scenarios.map(row => ({
  option: row.hypothesisTrace[0].optionId,
  bleed: [
    row.initialState.find(unit => unit.id === 'warrior-2').bleedStacks,
    row.initialState.find(unit => unit.id === 'warrior-2').bleedTurns
  ],
  evidenceClass: row.hypothesisTrace[0].evidenceClass,
  evidenceRefs: row.hypothesisTrace[0].evidenceRefs
})), [
  { option: 'expired-before-decision-cursor', bleed: [0, 0], evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:42'] },
  { option: 'active-1-stack-at-applied-duration', bleed: [1, 2], evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:42'] },
  { option: 'active-2-stack-at-applied-duration', bleed: [2, 2], evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:42'] },
  { option: 'active-3-stack-at-applied-duration', bleed: [3, 2], evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:42'] }
], 'Bleed alternatives must preserve the counter pair atomically across expiry and all three supported stack values');
assert.equal(roster[1].bleedStacks, undefined,
  'Bleed hypothesis construction must not mutate the source roster');

// Exercise the exact provider-emitted Poison/Bleed worlds through the maintained
// Engine owner-start/owner-end transition. The event duration is only the
// sensitivity value already emitted by the provider; damage and clock movement
// below come exclusively from the Engine helpers.
{
  for (const scenario of poisonOnly.scenarios) {
    const sourceTarget = scenario.initialState.find(unit => unit.id === 'warrior-2');
    const target = effects.makeCombatant({
      id: sourceTarget.id,
      side: sourceTarget.side,
      maxHP: 1000,
      hp: 1000,
      poisonTurns: sourceTarget.poisonTurns
    });
    const initialTurns = sourceTarget.poisonTurns;
    assert.equal(scenario.hypothesisTrace[0].evidenceRefs[0], 'live-response:7001:log:41');
    for (let cycle = 0; cycle < initialTurns; cycle += 1) {
      const ownerStart = effects.tickStartOfOwnerTurn(target);
      const poisonTicks = ownerStart.filter(event => event.tag === 'poison_tick');
      assert.equal(poisonTicks.length, 1,
        'each active provider-emitted Poison turn produces one maintained owner-start tick');
      assert.equal(poisonTicks[0].dealt, 10,
        'the maintained Poison tick is 1% of the recipient max HP');
      assert.equal(target.poisonTurns, initialTurns - cycle,
        'Poison remains active through the owner action and is not decremented at owner-start');
      const ownerEnd = effects.advanceOwnerTurn(target);
      assert.equal(ownerEnd.dotDurationClock, 'recipient_owner_turn_end');
      assert.equal(target.poisonTurns, initialTurns - cycle - 1,
        'Poison duration is consumed at the recipient owner-end only after its tick/action');
    }
    const expiredOwnerStart = effects.tickStartOfOwnerTurn(target);
    assert.equal(expiredOwnerStart.some(event => event.tag === 'poison_tick'), false,
      'the Engine must stop Poison ticks once the provider world clock reaches zero');
    effects.advanceOwnerTurn(target);
    assert.equal(target.poisonTurns, 0);
  }

  for (const scenario of bleedOnly.scenarios) {
    const sourceTarget = scenario.initialState.find(unit => unit.id === 'warrior-2');
    const target = effects.makeCombatant({
      id: sourceTarget.id,
      side: sourceTarget.side,
      maxHP: 1000,
      hp: 1000,
      bleedStacks: sourceTarget.bleedStacks,
      bleedTurns: sourceTarget.bleedTurns
    });
    const initialStacks = sourceTarget.bleedStacks;
    const initialTurns = sourceTarget.bleedTurns;
    assert.equal(scenario.hypothesisTrace[0].evidenceRefs[0], 'live-response:7001:log:42');
    for (let cycle = 0; cycle < initialTurns; cycle += 1) {
      const ownerStart = effects.tickStartOfOwnerTurn(target);
      const bleedTicks = ownerStart.filter(event => event.tag === 'bleed_tick');
      if (initialStacks === 0) {
        assert.equal(bleedTicks.length, 0,
          'the explicitly expired Bleed sensitivity world produces no damage tick');
      } else {
        assert.equal(bleedTicks.length, 1,
          'each active Bleed turn produces one maintained owner-start tick');
        assert.equal(bleedTicks[0].dealt, initialStacks * 10,
          'the maintained Bleed tick is 1% max HP multiplied by its scenario stack count');
      }
      assert.equal(target.bleedStacks, initialStacks,
        'Bleed stacks persist through the recipient action and first owner-end');
      assert.equal(target.bleedTurns, initialTurns - cycle,
        'Bleed duration is not consumed at owner-start');
      const ownerEnd = effects.advanceOwnerTurn(target);
      assert.equal(ownerEnd.dotDurationClock, 'recipient_owner_turn_end');
      assert.equal(target.bleedTurns, initialTurns - cycle - 1,
        'Bleed duration is consumed at the recipient owner-end');
      assert.equal(target.bleedStacks,
        initialTurns - cycle - 1 === 0 ? 0 : initialStacks,
        'Bleed stacks clear exactly when the Engine clock expires');
    }
    const expiredOwnerStart = effects.tickStartOfOwnerTurn(target);
    assert.equal(expiredOwnerStart.some(event => event.tag === 'bleed_tick'), false,
      'the Engine must stop Bleed ticks after the duration expires');
    effects.advanceOwnerTurn(target);
    assert.equal(target.bleedStacks, 0);
    assert.equal(target.bleedTurns, 0);
  }
}

{
  // The 2×4 provider cross-product exercises simultaneous recipient-owned
  // Poison and Bleed in the Engine's declared order, not as isolated counters.
  const combinedStatusSet = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: {
      ...eventEvidence,
      cursor: { sinceLogId: 40, lastLogId: 42, status: 'contiguous_response_batch_only' },
      logRows: [41, 42].map(logId => ({
        logId, kind: 'status', hasDetails: true, hasFormula: true
      })),
      supportObservations: [],
      effectObservations: [poisonObservation, bleedObservation]
    }
  });
  assert.equal(combinedStatusSet.coverage.hypothesisGroupCount, 2);
  assert.equal(combinedStatusSet.coverage.generatedScenarioCount, 8);
  assert.equal(combinedStatusSet.coverage.optionCoverageComplete, true);
  assert.equal(combinedStatusSet.coverage.mechanicCoverageComplete, false);
  assert.equal(combinedStatusSet.hiddenStateSet.probabilitiesAssigned, false);
  for (const scenario of combinedStatusSet.scenarios) {
    const sourceTarget = scenario.initialState.find(unit => unit.id === 'warrior-2');
    const target = effects.makeCombatant({
      id: sourceTarget.id,
      side: sourceTarget.side,
      maxHP: 1000,
      hp: 1000,
      poisonTurns: sourceTarget.poisonTurns,
      bleedStacks: sourceTarget.bleedStacks,
      bleedTurns: sourceTarget.bleedTurns
    });
    const poisonTurns = sourceTarget.poisonTurns;
    const bleedStacks = sourceTarget.bleedStacks;
    const bleedTurns = sourceTarget.bleedTurns;
    assert.equal(scenario.hypothesisTrace.some(row =>
      row.evidenceRefs.includes('live-response:7001:log:41')), true);
    assert.equal(scenario.hypothesisTrace.some(row =>
      row.evidenceRefs.includes('live-response:7001:log:42')), true);
    for (let cycle = 0; cycle < Math.max(poisonTurns, bleedTurns); cycle += 1) {
      const hpBefore = target.hp;
      const events = effects.tickStartOfOwnerTurn(target);
      const dotEvents = events.filter(event =>
        event.tag === 'poison_tick' || event.tag === 'bleed_tick');
      const expectedTags = [
        ...(poisonTurns > cycle ? ['poison_tick'] : []),
        ...(bleedTurns > cycle && bleedStacks > 0 ? ['bleed_tick'] : [])
      ];
      assert.deepEqual(dotEvents.map(event => event.tag), expectedTags,
        'coexisting recipient DOTs preserve the maintained Poison-before-Bleed owner-start order');
      const expectedDamage = (poisonTurns > cycle ? 10 : 0)
        + (bleedTurns > cycle ? bleedStacks * 10 : 0);
      assert.equal(dotEvents.reduce((sum, event) => sum + event.dealt, 0), expectedDamage,
        'coexisting DOT damage is the sum of the maintained independent status ticks');
      assert.equal(target.hp, hpBefore - expectedDamage,
        'the real Engine target HP receives exactly the emitted Poison and Bleed tick damage');
      assert.equal(target.poisonTurns, Math.max(0, poisonTurns - cycle),
        'Poison remains live throughout its owner-start/action phase');
      assert.equal(target.bleedTurns, Math.max(0, bleedTurns - cycle),
        'Bleed remains live throughout its owner-start/action phase');
      const ownerEnd = effects.advanceOwnerTurn(target);
      assert.equal(ownerEnd.dotDurationClock, 'recipient_owner_turn_end');
      assert.equal(target.poisonTurns, Math.max(0, poisonTurns - cycle - 1));
      assert.equal(target.bleedTurns, Math.max(0, bleedTurns - cycle - 1));
      assert.equal(target.bleedStacks,
        bleedTurns > 0 && cycle + 1 < bleedTurns ? bleedStacks : 0,
        'Bleed stack count clears at its own recipient-clock expiry');
    }
    const afterExpiry = effects.tickStartOfOwnerTurn(target);
    assert.equal(afterExpiry.some(event =>
      event.tag === 'poison_tick' || event.tag === 'bleed_tick'), false,
      'no provider-emitted DOT remains active after both Engine clocks expire');
  }
}


// Repeated source events for one recipient retain every event ID. R246
// supplies strict increasing new_logs[] IDs, while the actual number of
// recipient owner-end ticks between/after those application events remains
// unknown. Use the max observed application duration only as an explicit
// upper-envelope world and retain the expired alternative.
const repeatedPoisonEvidence = {
  ...poisonEvidence,
  cursor: { ...poisonEvidence.cursor, lastLogId: 42 },
  logRows: [41, 42].map(logId => ({
    logId, kind: 'status', hasDetails: true, hasFormula: true
  })),
  effectObservations: [
    { ...poisonObservation, durationFullTurns: 5 },
    { ...poisonObservation, logId: 42, durationFullTurns: 2 }
  ]
};
const repeatedPoison = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: repeatedPoisonEvidence
});
assert.equal(repeatedPoison.coverage.hypothesisGroupCount, 1);
assert.equal(repeatedPoison.coverage.generatedScenarioCount, 2);
assert.equal(repeatedPoison.coverage.optionCoverageComplete, true);
assert.equal(repeatedPoison.coverage.mechanicCoverageComplete, false);
assert.equal(repeatedPoison.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(repeatedPoison.scenarios.map(row => ({
  option: row.hypothesisTrace[0].optionId,
  poisonTurns: row.initialState.find(unit => unit.id === 'warrior-2').poisonTurns,
  evidenceRefs: row.hypothesisTrace[0].evidenceRefs
})), [
  { option: 'expired-before-decision-cursor', poisonTurns: 0,
    evidenceRefs: ['live-response:7001:log:41', 'live-response:7001:log:42'] },
  { option: 'active-at-max-observed-application-duration', poisonTurns: 5,
    evidenceRefs: ['live-response:7001:log:41', 'live-response:7001:log:42'] }
], 'repeated Poison events preserve the source set and derive only a max-duration upper envelope');
assert.deepEqual(repeatedPoison.coverage.unmodeledMechanics.map(row => [
  row.sourceActorId, row.eventLogIds, row.evidenceRefs
]), [[
  'rogue-1', [41, 42], ['live-response:7001:log:41', 'live-response:7001:log:42']
]], 'repeated Poison rows stay bound to their source actor and complete event set');

const repeatedBleedEvidence = {
  ...bleedEvidence,
  cursor: { ...bleedEvidence.cursor, lastLogId: 43 },
  logRows: [42, 43].map(logId => ({
    logId, kind: 'status', hasDetails: true, hasFormula: true
  })),
  effectObservations: [
    { ...bleedObservation, durationFullTurns: 5 },
    { ...bleedObservation, logId: 43, durationFullTurns: 2 }
  ]
};
const repeatedBleed = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: repeatedBleedEvidence
});
assert.equal(repeatedBleed.coverage.hypothesisGroupCount, 1);
assert.equal(repeatedBleed.coverage.generatedScenarioCount, 4);
assert.equal(repeatedBleed.coverage.optionCoverageComplete, true);
assert.equal(repeatedBleed.coverage.mechanicCoverageComplete, false);
assert.deepEqual(repeatedBleed.scenarios.map(row => ({
  option: row.hypothesisTrace[0].optionId,
  bleedStacks: row.initialState.find(unit => unit.id === 'warrior-2').bleedStacks,
  bleedTurns: row.initialState.find(unit => unit.id === 'warrior-2').bleedTurns,
  evidenceRefs: row.hypothesisTrace[0].evidenceRefs
})), [
  { option: 'expired-before-decision-cursor', bleedStacks: 0, bleedTurns: 0,
    evidenceRefs: ['live-response:7001:log:42', 'live-response:7001:log:43'] },
  { option: 'active-1-stack-at-max-observed-application-duration', bleedStacks: 1, bleedTurns: 5,
    evidenceRefs: ['live-response:7001:log:42', 'live-response:7001:log:43'] },
  { option: 'active-2-stack-at-max-observed-application-duration', bleedStacks: 2, bleedTurns: 5,
    evidenceRefs: ['live-response:7001:log:42', 'live-response:7001:log:43'] },
  { option: 'active-3-stack-at-max-observed-application-duration', bleedStacks: 3, bleedTurns: 5,
    evidenceRefs: ['live-response:7001:log:42', 'live-response:7001:log:43'] }
], 'repeated Bleed events preserve the pair and all evidence while using the maximum applied duration as a bounded upper envelope');
assert.deepEqual(repeatedBleed.coverage.unmodeledMechanics.map(row => [
  row.sourceActorId, row.eventLogIds, row.evidenceRefs
]), [[
  'rogue-1', [42, 43], ['live-response:7001:log:42', 'live-response:7001:log:43']
]], 'repeated Bleed rows remain source-bound with all event refs');

// The complete input set must retain the exact R246 increasing log order.
// Reordered observations are not repaired by taking a numeric max.
const outOfOrderPoison = buildLiveMechanicsHypothesisSet({
  ...input,
  eventEvidence: {
    ...repeatedPoisonEvidence,
    effectObservations: repeatedPoisonEvidence.effectObservations.slice().reverse()
  }
});
assert.equal(outOfOrderPoison.coverage.hypothesisGroupCount, 0);
assert.equal(outOfOrderPoison.coverage.unmodeledMechanics[0].eventLogIds.join(','), '41,42',
  'an out-of-order effect projection remains unmodeled instead of being silently sorted into chronology');

const repeatedBurnEvidence = {
  ...burnEvidence,
  cursor: { ...burnEvidence.cursor, lastLogId: 44 },
  logRows: [43, 44].map(logId => ({
    logId, kind: 'status', hasDetails: true, hasFormula: true
  })),
  effectObservations: [
    { ...burnObservation, durationFullTurns: 4 },
    { ...burnObservation, logId: 44, durationFullTurns: 2 }
  ]
};
const repeatedBurn = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: repeatedBurnEvidence
});
assert.equal(repeatedBurn.coverage.hypothesisGroupCount, 1);
assert.equal(repeatedBurn.coverage.generatedScenarioCount, 5);
assert.equal(repeatedBurn.coverage.mechanicCoverageComplete, false);
assert.deepEqual(repeatedBurn.scenarios.map(row => ({
  option: row.hypothesisTrace[0].optionId,
  burn: [
    row.initialState.find(unit => unit.id === 'warrior-2').burnTurns,
    row.initialState.find(unit => unit.id === 'warrior-2').burnDamagePenaltyActive,
    row.initialState.find(unit => unit.id === 'warrior-2').burnActionPending
  ],
  evidenceRefs: row.hypothesisTrace[0].evidenceRefs
})), [
  { option: 'expired-before-decision-cursor', burn: [0, false, false],
    evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
  { option: 'active-at-max-observed-application-duration', burn: [4, true, false],
    evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
  { option: 'one-recipient-owner-turn-already-consumed', burn: [3, true, false],
    evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
  { option: 'final-action-penalty-pending', burn: [1, true, true],
    evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
  { option: 'outgoing-penalty-cleansed-clock-remains', burn: [4, false, false],
    evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] }
], 'repeated Burn events preserve all refs and the full clock/penalty tuple envelope');


// The multi-event upper-envelope patches remain in the maintained Engine
// state shape. Tick damage and recipient owner-end clock movement are still
// executed only by Effects, not by a test-only status reducer.
{
  const poisonWorld = repeatedPoison.scenarios.find(row =>
    row.initialState.find(unit => unit.id === 'warrior-2').poisonTurns === 5);
  const poisonActor = effects.makeCombatant({
    id: 'warrior-2', side: 'ally', maxHP: 1000, hp: 1000,
    poisonTurns: poisonWorld.initialState.find(unit => unit.id === 'warrior-2').poisonTurns
  });
  const poisonStart = effects.tickStartOfOwnerTurn(poisonActor);
  assert.equal(poisonStart.find(event => event.tag === 'poison_tick')?.dealt, 10);
  effects.advanceOwnerTurn(poisonActor);
  assert.equal(poisonActor.poisonTurns, 4);

  const bleedWorld = repeatedBleed.scenarios.find(row => {
    const unit = row.initialState.find(candidate => candidate.id === 'warrior-2');
    return unit.bleedStacks === 3 && unit.bleedTurns === 5;
  });
  const bleedState = bleedWorld.initialState.find(unit => unit.id === 'warrior-2');
  const bleedActor = effects.makeCombatant({
    id: 'warrior-2', side: 'ally', maxHP: 1000, hp: 1000,
    bleedStacks: bleedState.bleedStacks, bleedTurns: bleedState.bleedTurns
  });
  const bleedStart = effects.tickStartOfOwnerTurn(bleedActor);
  assert.equal(bleedStart.find(event => event.tag === 'bleed_tick')?.dealt, 30);
  effects.advanceOwnerTurn(bleedActor);
  assert.equal(bleedActor.bleedTurns, 4);
  assert.equal(bleedActor.bleedStacks, 3);

  const burnWorld = repeatedBurn.scenarios.find(row => {
    const unit = row.initialState.find(candidate => candidate.id === 'warrior-2');
    return unit.burnTurns === 4 && unit.burnDamagePenaltyActive === true
      && unit.burnActionPending === false;
  });
  const burnState = burnWorld.initialState.find(unit => unit.id === 'warrior-2');
  const burnActor = effects.makeCombatant({
    id: 'warrior-2', side: 'ally', maxHP: 1000, hp: 1000,
    burnTurns: burnState.burnTurns,
    burnDamagePenaltyActive: burnState.burnDamagePenaltyActive,
    burnActionPending: burnState.burnActionPending
  });
  const burnStart = effects.tickStartOfOwnerTurn(burnActor);
  assert.equal(burnStart.find(event => event.tag === 'burn_tick')?.dealt, 10);
  effects.advanceOwnerTurn(burnActor);
  assert.equal(burnActor.burnTurns, 3);
  assert.equal(burnActor.burnDamagePenaltyActive, true);
}


// A partial source projection is not the same as explicit absence. An own
// legacy poisoned flag with a missing counter remains unmodeled and is never
// overwritten by a speculative poisonTurns patch.
const partialPoisonRoster = structuredClone(roster);
partialPoisonRoster[1].poisoned = true;
partialPoisonRoster[1].sourceFieldStates.poisoned = 'boolean_true';
const partialPoison = buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: partialPoisonRoster, eventEvidence: poisonEvidence
});
assert.equal(partialPoison.coverage.hypothesisGroupCount, 0);
assert.equal(partialPoison.coverage.generatedScenarioCount, 1);
assert.equal(partialPoison.coverage.unmodeledMechanics[0].disposition,
  'unbounded_application_or_refresh_clock');

// Bleed stacks and duration are an atomic Engine state pair. A present stack
// count with an absent clock is not explicit absence and cannot be completed
// with event duration (or vice versa).
const partialBleedRoster = structuredClone(roster);
partialBleedRoster[1].bleedStacks = 1;
partialBleedRoster[1].sourceFieldStates.bleedStacks = 'number_positive';
const partialBleed = buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: partialBleedRoster, eventEvidence: bleedEvidence
});
assert.equal(partialBleed.coverage.hypothesisGroupCount, 0);
assert.equal(partialBleed.coverage.generatedScenarioCount, 1);
assert.equal(partialBleed.coverage.unmodeledMechanics[0].mechanic, 'Bleed');
assert.equal(partialBleed.coverage.unmodeledMechanics[0].disposition,
  'unbounded_application_or_refresh_clock');
assert.equal(partialBleed.scenarios[0].initialState.find(unit => unit.id === 'warrior-2').bleedTurns,
  undefined, 'an absent Bleed clock must not be filled from an event while its stack partner is present');

// Bleed clocks outside the live hypothesis patch boundary are retained as
// unmodeled evidence instead of being clamped to the maximum supported clock.
const longBleedEvidence = {
  ...bleedEvidence,
  effectObservations: [{ ...bleedObservation, durationFullTurns: 21 }]
};
const longBleed = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: longBleedEvidence
});
assert.equal(longBleed.coverage.hypothesisGroupCount, 0);
assert.equal(longBleed.coverage.generatedScenarioCount, 1);
assert.equal(longBleed.coverage.unmodeledMechanics[0].mechanic, 'Bleed');

const malformedJudgmentSealAttack = {
  ...judgmentSealEvidence,
  attackObservations: [{
    ...judgmentSealAttackObservation,
    source: null
  }]
};
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: malformedJudgmentSealAttack
}), null, 'unbound attack rows must not create a Judgment Seal candidate event');

const judgmentSealOnly = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealEvidence
});
assert.equal(judgmentSealOnly.coverage.hypothesisGroupCount, 0);
assert.equal(judgmentSealOnly.coverage.generatedScenarioCount, 1);
assert.equal(judgmentSealOnly.coverage.mechanicCoverageComplete, false);
assert.deepEqual(judgmentSealOnly.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.recipientId, row.sourceActorId, row.disposition, row.eventLogIds, row.evidenceRefs
]), [[
  'Judgment Seal', 'warrior-2', 'rogue-1',
  'application_and_source_owned_clock_unresolved', [44, 45],
  ['live-response:7001:log:44', 'live-response:7001:log:45']
]], 'candidate Judgment Seal attack events preserve the source identity as unresolved evidence, not proof of application or a finite effect patch');
assert.equal(judgmentSealOnly.scenarios[0].hypothesisTrace.length, 0,
  'Judgment Seal event duration must not fabricate post-applier-death cleanup or a finite candidate state');

// A single final-cursor candidate row supports only two explicitly unweighted
// application sensitivities. The row does not prove a landed Seal, and source
// death cleanup remains in the unmodeled-mechanics ledger.
const judgmentSealSingleEvidence = {
  ...judgmentSealEvidence,
  cursor: { sinceLogId: 43, lastLogId: 44, status: 'contiguous_response_batch_only' },
  logRows: [{ logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }],
  attackObservations: [{ ...judgmentSealAttackObservation, logId: 44 }]
};
const judgmentSealSensitivity = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealSingleEvidence
});
assert.equal(judgmentSealSensitivity.coverage.hypothesisGroupCount, 1);
assert.equal(judgmentSealSensitivity.coverage.generatedScenarioCount, 2);
assert.equal(judgmentSealSensitivity.coverage.optionCoverageComplete, true);
assert.equal(judgmentSealSensitivity.coverage.mechanicCoverageComplete, false,
  'application and post-applier-death uncertainty remain open even when the bounded clock sensitivity is emitted');
assert.deepEqual(judgmentSealSensitivity.scenarios.map(scenario => ({
  option: scenario.hypothesisTrace[0].optionId,
  effects: scenario.initialState.find(unit => unit.id === 'warrior-2').effects,
  evidenceClass: scenario.hypothesisTrace[0].evidenceClass,
  evidenceRefs: scenario.hypothesisTrace[0].evidenceRefs
})), [
  {
    option: 'no-active-modifier-at-current-cursor',
    effects: [],
    evidenceClass: 'simulator_assumption',
    evidenceRefs: ['live-response:7001:log:44']
  },
  {
    option: 'active-applier-owned-one-action-clock',
    effects: [{
      key: 'damage_taken', multiplier: 1.32, turns: 1,
      source: 'Judgment Seal', applierId: 'rogue-1'
    }],
    evidenceClass: 'simulator_assumption',
    evidenceRefs: ['live-response:7001:log:44']
  }
]);
assert.deepEqual(judgmentSealSensitivity.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.sourceActorId, row.recipientId, row.disposition, row.eventLogIds
]), [[
  'Judgment Seal', 'rogue-1', 'warrior-2',
  'application_and_source_owned_clock_unresolved', [44]
]], 'the conditional worlds do not suppress the unresolved application/death-cleanup coverage');
const activeSealState = structuredClone(judgmentSealSensitivity.scenarios[1].initialState);
assert.deepEqual(effects.advanceApplierAction(activeSealState, 'warrior-2'), [],
  'the recipient action must not consume the Judgment Seal applier-owned clock');
assert.equal(activeSealState.find(unit => unit.id === 'warrior-2').effects.length, 1);
assert.deepEqual(effects.advanceApplierAction(activeSealState, 'rogue-1'), [{
  targetId: 'warrior-2', source: 'Judgment Seal', key: 'damage_taken'
}], 'the source actor action must consume the Engine-shaped Judgment Seal clock');
assert.deepEqual(activeSealState.find(unit => unit.id === 'warrior-2').effects, []);
assert.deepEqual(roster[1].effects, [],
  'provider hypotheses must not mutate the source Engine ledger');

// A candidate can be forecast after the applier is defeated only when the
// same-response roster preserves a fully typed false/zero life tuple. The
// worlds distinguish inactive (not applied or cleared on death) from a
// modifier that persists; neither world asserts the source death rule.
for (const [aliveState, label] of [
  ['boolean_false', 'boolean false'],
  ['number_zero', 'numeric zero']
]) {
  const deadApplierRoster = structuredClone(input.currentRoster);
  const deadApplier = deadApplierRoster.find(unit => unit.id === 'rogue-1');
  deadApplier.alive = false;
  deadApplier.hp = 0;
  deadApplier.sourceFieldStates = { alive: aliveState, hp: 'number_zero' };
  const deadApplierSensitivity = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: deadApplierRoster,
    eventEvidence: judgmentSealSingleEvidence
  });
  assert.equal(deadApplierSensitivity.coverage.hypothesisGroupCount, 1,
    'a source-confirmed defeated applier permits a bounded death-cleanup sensitivity (' + label + ')');
  assert.equal(deadApplierSensitivity.coverage.generatedScenarioCount, 2);
  assert.deepEqual(deadApplierSensitivity.scenarios.map(scenario => ({
    option: scenario.hypothesisTrace[0].optionId,
    evidenceClass: scenario.hypothesisTrace[0].evidenceClass,
    effects: scenario.initialState.find(unit => unit.id === 'warrior-2').effects
  })), [
    {
      option: 'no-active-modifier-after-applier-death',
      evidenceClass: 'simulator_assumption',
      effects: []
    },
    {
      option: 'active-modifier-persists-after-applier-death',
      evidenceClass: 'simulator_assumption',
      effects: [{
        key: 'damage_taken', multiplier: 1.32, turns: 1,
        source: 'Judgment Seal', applierId: 'rogue-1'
      }]
    }
  ]);
  assert.deepEqual(deadApplierSensitivity.coverage.unmodeledMechanics.map(row => [
    row.mechanic, row.sourceActorId, row.recipientId, row.disposition, row.eventLogIds
  ]), [[
    'Judgment Seal', 'rogue-1', 'warrior-2',
    'application_and_applier_death_cleanup_unresolved', [44]
  ]]);
  assert.equal(deadApplierSensitivity.coverage.mechanicCoverageComplete, false);
  assert.equal(deadApplierSensitivity.hiddenStateSet.probabilitiesAssigned, false);
  assert.equal(deadApplierRoster.find(unit => unit.id === 'warrior-2').effects.length, 0,
    'dead-applier scenario generation must not mutate the observed source roster');
}

for (const invalidLife of [
  { alive: false, hp: 0 },
  { alive: false, hp: 5, sourceFieldStates: { alive: 'boolean_false', hp: 'number_positive' } },
  { alive: true, hp: 0, sourceFieldStates: { alive: 'boolean_true', hp: 'number_zero' } },
  { alive: false, hp: 0, sourceFieldStates: { alive: 'nonempty_string', hp: 'number_zero' } },
  { alive: false, hp: 0, sourceFieldStates: { alive: 'boolean_false', hp: 'boolean_false' } }
]) {
  const unknownApplierRoster = structuredClone(input.currentRoster);
  Object.assign(unknownApplierRoster.find(unit => unit.id === 'rogue-1'), invalidLife);
  const blockedDeadApplier = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: unknownApplierRoster,
    eventEvidence: judgmentSealSingleEvidence
  });
  assert.equal(blockedDeadApplier.coverage.hypothesisGroupCount, 0,
    'missing or contradictory applier life provenance must not create a death sensitivity');
  assert.equal(blockedDeadApplier.coverage.generatedScenarioCount, 1);
}

const judgmentSealLaterApplierAction = {
  ...judgmentSealSingleEvidence,
  cursor: { sinceLogId: 43, lastLogId: 45, status: 'contiguous_response_batch_only' },
  logRows: [44, 45].map(logId => ({ logId, kind: 'attack', hasDetails: true, hasFormula: true })),
  attackObservations: [
    { ...judgmentSealAttackObservation, logId: 44 },
    { ...judgmentSealAttackObservation, logId: 45, skill: { name: 'Slash' } }
  ]
};
const sealAfterLaterAction = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealLaterApplierAction
});
assert.equal(sealAfterLaterAction.coverage.hypothesisGroupCount, 0,
  'a later same-response event prevents treating the one-action source clock as unconsumed');
assert.equal(sealAfterLaterAction.coverage.generatedScenarioCount, 1);

const knownSealEffectsRoster = structuredClone(roster);
knownSealEffectsRoster[1].effects = [];
knownSealEffectsRoster[1].effectsFieldPresent = true;
knownSealEffectsRoster[1].effectsFieldState = 'empty_array';
const knownSealEffects = buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: knownSealEffectsRoster, eventEvidence: judgmentSealSingleEvidence
});
assert.equal(knownSealEffects.coverage.hypothesisGroupCount, 0,
  'an explicitly observed empty Engine effects array must not be overwritten by a sensitivity');

const judgmentSealCompetingStatusEvidence = {
  ...judgmentSealSingleEvidence,
  cursor: { sinceLogId: 42, lastLogId: 44, status: 'contiguous_response_batch_only' },
  logRows: [
    { logId: 43, kind: 'status', hasDetails: true, hasFormula: true },
    { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
  ],
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    actor: { key: 'enemy:1', side: 'enemy' },
    target: { key: 'ally:2', side: 'ally' },
    effect: 'Judgment Seal'
  }]
};
const competingSealStatus = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealCompetingStatusEvidence
});
assert.equal(competingSealStatus.coverage.hypothesisGroupCount, 0,
  'a prior status on the exact attack recipient makes the missing effects ledger ambiguous');
assert.equal(competingSealStatus.coverage.generatedScenarioCount, 1);

// A fully classified Poison status on the same recipient is a separate Engine
// ledger and must not suppress an independent final Judgment Seal sensitivity.
const sameRecipientPoisonRoster = structuredClone(roster);
sameRecipientPoisonRoster[1].poisoned = true;
sameRecipientPoisonRoster[1].sourceFieldStates.poisoned = 'boolean_true';
const judgmentSealSameRecipientPoisonEvidence = {
  ...judgmentSealCompetingStatusEvidence,
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    actor: { key: 'enemy:1', side: 'enemy' },
    target: { key: 'ally:2', side: 'ally' }
  }]
};
const sameRecipientPoisonKeepsSealSensitivity = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: sameRecipientPoisonRoster,
  eventEvidence: judgmentSealSameRecipientPoisonEvidence
});
assert.equal(sameRecipientPoisonKeepsSealSensitivity.coverage.hypothesisGroupCount, 1,
  'known active Poison on the same recipient does not suppress the independent Seal group');
assert.equal(sameRecipientPoisonKeepsSealSensitivity.coverage.generatedScenarioCount, 2);
assert.deepEqual(
  sameRecipientPoisonKeepsSealSensitivity.coverage.optionCoverageByGroup[
    'judgment-seal-recipient-warrior-2-44'
  ],
  ['no-active-modifier-at-current-cursor', 'active-applier-owned-one-action-clock'],
  'both Judgment Seal alternatives remain present alongside a known Poison state'
);
assert.ok(sameRecipientPoisonKeepsSealSensitivity.coverage.unmodeledMechanics.some(row =>
  row.mechanic === 'Poison' && row.recipientId === 'warrior-2' && row.eventLogIds.includes(43)),
'known active Poison remains visible because its remaining clock is not established');

assert.ok(sameRecipientPoisonKeepsSealSensitivity.coverage.unmodeledMechanics.some(row =>
  row.mechanic === 'Poison' && row.recipientId === 'warrior-2' && row.eventLogIds.includes(43)),
'a known Poison observation remains visible as its own unmodeled mechanic');
assert.ok(sameRecipientPoisonKeepsSealSensitivity.coverage.unmodeledMechanics.some(row =>
  row.mechanic === 'Judgment Seal' && row.recipientId === 'warrior-2' && row.eventLogIds.includes(44)),
'a distinct final Seal attack remains independently visible');

// Frostfire is also a separate mechanic from Judgment Seal. Its unresolved
// target-owned damage ledger must remain visible without being misread as an
// already-active damage_taken modifier that suppresses an independent Seal
// sensitivity for the same recipient.
const judgmentSealSameRecipientFrostfireEvidence = {
  ...judgmentSealSameRecipientPoisonEvidence,
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    actor: { key: 'enemy:1', side: 'enemy' },
    target: { key: 'ally:2', side: 'ally' },
    effect: 'Frostfire',
    // The shared formula contract does not establish the target/protector
    // subtraction stage. Keep this Aegis-redirected row classified but
    // unmodeled while testing its independence from Judgment Seal.
    formula: {
      target_damage_dealt: 1000,
      aegis_redirected_protector_post_shield_hp_damage: 250
    }
  }]
};
const sameRecipientFrostfireKeepsSealSensitivity = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: sameRecipientPoisonRoster,
  eventEvidence: judgmentSealSameRecipientFrostfireEvidence
});
assert.equal(sameRecipientFrostfireKeepsSealSensitivity.coverage.hypothesisGroupCount, 1,
  'a classified Frostfire event does not suppress an independent same-recipient Seal sensitivity');
assert.equal(sameRecipientFrostfireKeepsSealSensitivity.coverage.generatedScenarioCount, 2);
assert.deepEqual(
  sameRecipientFrostfireKeepsSealSensitivity.coverage.optionCoverageByGroup[
    'judgment-seal-recipient-warrior-2-44'
  ],
  ['no-active-modifier-at-current-cursor', 'active-applier-owned-one-action-clock']
);
assert.deepEqual(
  sameRecipientFrostfireKeepsSealSensitivity.coverage.unmodeledMechanics.map(row => [
    row.mechanic, row.recipientId, row.eventLogIds
  ]),
  [
    ['Frostfire', 'warrior-2', [43]],
    ['Judgment Seal', 'warrior-2', [44]]
  ],
  'Frostfire and Judgment Seal remain separately attributed; the Frostfire rate/damage ledger is still unresolved'
);
assert.deepEqual(
  sameRecipientFrostfireKeepsSealSensitivity.scenarios.map(scenario =>
    scenario.initialState.find(unit => unit.id === 'warrior-2').effects
  ),
  [[], [{
    key: 'damage_taken', multiplier: 1.32, turns: 1,
    source: 'Judgment Seal', applierId: 'rogue-1'
  }]],
  'the only finite sensitivity patch is the Seal alternative, never a Frostfire patch'
);

// R246 can emit a detailed status observation even when the source log row
// is absent or lacks a usable formula. A mechanic label on that observation
// is not enough to exempt it from the competing-status gate: only a matching
// status log with details and formula can establish the classification.
for (const logRows of [
  [
    { logId: 43, kind: 'status', hasDetails: true, hasFormula: false },
    { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
  ],
  [
    { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
  ]
]) {
  const unjoinedClassifiedStatusEvidence = {
    ...judgmentSealSameRecipientPoisonEvidence,
    logRows
  };
  const unjoinedClassifiedStatus = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: sameRecipientPoisonRoster,
    eventEvidence: unjoinedClassifiedStatusEvidence
  });
  assert.equal(unjoinedClassifiedStatus.coverage.hypothesisGroupCount, 0,
    'a status observation without a qualifying joined source formula row remains a blocker even when labelled Poison');
  assert.equal(unjoinedClassifiedStatus.coverage.generatedScenarioCount, 1);
}

// An unjoined status whose recipient cannot be safely resolved is a
// global blocker. Missing targets, unmapped keys and side-mismatched keys must
// all fail closed rather than guessing another candidate recipient.
{
  const unusableTargets = [
    { label: 'missing target', target: undefined },
    { label: 'unmapped target key', target: { key: 'not-in-this-roster', side: 'ally' } },
    { label: 'side-mismatched mapped target', target: { key: 'ally:2', side: 'enemy' } }
  ];
  for (const { label, target } of unusableTargets) {
    const unjoinedUnknownTargetEvidence = {
      ...judgmentSealSameRecipientPoisonEvidence,
      logRows: [
        { logId: 43, kind: 'status', hasDetails: true, hasFormula: false },
        { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
      ],
      effectObservations: [{
        ...poisonObservation,
        logId: 43,
        effect: 'Poison',
        target
      }]
    };
    assert.equal(buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: sameRecipientPoisonRoster,
      eventEvidence: unjoinedUnknownTargetEvidence
    }), null, label + ' on a formula-less same-response status fails the full candidate set closed');
  }
}

const judgmentSealUnknownSameRecipientStatusEvidence = {
  ...judgmentSealCompetingStatusEvidence,
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    effect: 'Unclassified status',
    actor: { key: 'enemy:1', side: 'enemy' },
    target: { key: 'ally:2', side: 'ally' }
  }]
};
const unknownSameRecipientStatusSuppressesSeal = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealUnknownSameRecipientStatusEvidence
});
assert.equal(unknownSameRecipientStatusSuppressesSeal.coverage.hypothesisGroupCount, 0,
  'an unclassified status on the same recipient remains fail-closed for Seal replacement');

// A generic source status with a known recipient but absent/unmapped actor must
// still block that recipient. The actor is not required to identify which
// existing effect may have been refreshed on the target.
for (const actor of [undefined, { key: 'unmapped:actor', side: 'enemy' }]) {
  const incompleteActorStatusEvidence = {
    ...judgmentSealCompetingStatusEvidence,
    effectObservations: [{
      ...poisonObservation,
      logId: 43,
      effect: 'Unclassified status',
      actor,
      target: { key: 'ally:2', side: 'ally' }
    }]
  };
  const incompleteActorStatus = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: incompleteActorStatusEvidence
  });
  assert.equal(incompleteActorStatus.coverage.hypothesisGroupCount, 0,
    'a verified target with incomplete actor identity suppresses only that target Seal sensitivity');
  assert.equal(incompleteActorStatus.coverage.generatedScenarioCount, 1);
}

// A recognized Judgment Seal status row with an incomplete actor identity
// remains scoped to its verified recipient instead of rejecting every world.
for (const actor of [undefined, { key: 'unmapped:actor', side: 'enemy' }]) {
  const incompleteSealActorEvidence = {
    ...judgmentSealCompetingStatusEvidence,
    effectObservations: [{
      ...poisonObservation,
      logId: 43,
      effect: 'Judgment Seal',
      actor,
      target: { key: 'ally:2', side: 'ally' }
    }]
  };
  const incompleteSealActor = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: incompleteSealActorEvidence
  });
  assert.equal(incompleteSealActor.coverage.hypothesisGroupCount, 0);
  assert.equal(incompleteSealActor.coverage.generatedScenarioCount, 1);
  assert.ok(incompleteSealActor.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Judgment Seal'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'participant_identity_incomplete'
      && row.eventLogIds.includes(43)),
  'the exact recipient retains a Judgment Seal blocker when actor identity is incomplete');
}

// A positively classified Poison event is a separate Engine mechanic even
// when its source actor is unavailable. It remains visible as unresolved
// coverage and must not suppress a Seal alternative for the same recipient.
{
  const incompletePoisonActorEvidence = {
    ...judgmentSealSameRecipientPoisonEvidence,
    effectObservations: [{
      ...poisonObservation,
      logId: 43,
      actor: undefined,
      target: { key: 'ally:2', side: 'ally' }
    }]
  };
  const incompletePoisonActor = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: sameRecipientPoisonRoster,
    eventEvidence: incompletePoisonActorEvidence
  });
  assert.equal(incompletePoisonActor.coverage.hypothesisGroupCount, 1);
  assert.equal(incompletePoisonActor.coverage.generatedScenarioCount, 2);
  assert.ok(incompletePoisonActor.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Poison'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'participant_identity_incomplete'
      && row.eventLogIds.includes(43)),
  'the distinct Poison event remains covered without fabricating its source actor');
}

// An incomplete known Seal status on another recipient must not suppress an
// independent final attack sensitivity for the candidate recipient.
{
  const independentIncompleteSealEvidence = {
    ...judgmentSealCompetingStatusEvidence,
    effectObservations: [{
      ...poisonObservation,
      logId: 43,
      effect: 'Judgment Seal',
      actor: undefined,
      target: { key: 'enemy:1', side: 'enemy' }
    }]
  };
  const independentIncompleteSeal = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: independentIncompleteSealEvidence
  });
  assert.equal(independentIncompleteSeal.coverage.hypothesisGroupCount, 1);
  assert.equal(independentIncompleteSeal.coverage.generatedScenarioCount, 2);
  assert.ok(independentIncompleteSeal.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Judgment Seal'
      && row.recipientId === 'rogue-1'
      && row.disposition === 'participant_identity_incomplete'
      && row.eventLogIds.includes(43)));
}

// A target-only blocker is recipient-scoped: an unclassified event targeting
// another known roster participant must not hide this independent Seal option.
const missingActorOtherRecipientEvidence = {
  ...judgmentSealCompetingStatusEvidence,
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    effect: 'Unclassified status',
    actor: undefined,
    target: { key: 'enemy:1', side: 'enemy' }
  }]
};
const missingActorOtherRecipient = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: missingActorOtherRecipientEvidence
});
assert.equal(missingActorOtherRecipient.coverage.hypothesisGroupCount, 1,
  'a target-only status blocker for another recipient preserves the independent Seal sensitivity');
assert.equal(missingActorOtherRecipient.coverage.generatedScenarioCount, 2);

// A source-qualified status with no usable recipient cannot be scoped to any
// participant. Unlike a formula-less/unjoined row, it must fail the full
// candidate set closed rather than be downgraded to a global diagnostic.
const unknownTargetStatusEvidence = {
  ...judgmentSealCompetingStatusEvidence,
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    effect: 'Unclassified status',
    target: undefined
  }]
};
const unknownTargetStatus = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: unknownTargetStatusEvidence
});
assert.equal(unknownTargetStatus, null,
  'a source-qualified status without a mapped recipient must fail the candidate set closed');

// A status observation for a different pair must not suppress the independent
// candidate attack sensitivity. The source/target pair is ally:1 <-> enemy:1;
// the final attack pair is enemy:1 -> ally:2.
const judgmentSealIndependentStatusPairEvidence = {
  ...judgmentSealSingleEvidence,
  cursor: { sinceLogId: 42, lastLogId: 44, status: 'contiguous_response_batch_only' },
  logRows: [
    { logId: 43, kind: 'status', hasDetails: true, hasFormula: true },
    { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
  ],
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    actor: { key: 'ally:1', side: 'ally' },
    target: { key: 'enemy:1', side: 'enemy' },
    effect: 'Judgment Seal'
  }]
};
const independentSealStatusPair = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealIndependentStatusPairEvidence
});
assert.equal(independentSealStatusPair.coverage.hypothesisGroupCount, 1,
  'a different source/recipient pair does not suppress an independent final attack sensitivity');
assert.equal(independentSealStatusPair.coverage.generatedScenarioCount, 2);
assert.equal(independentSealStatusPair.scenarios[0].initialState.find(unit => unit.id === 'warrior-2').effects.length, 0);
assert.deepEqual(independentSealStatusPair.coverage.unmodeledMechanics.map(row => [row.recipientId,row.sourceActorId,row.eventLogIds]), [
  ['rogue-1','paladin-1',[43]],
  ['warrior-2','rogue-1',[44]]
]);

// The same two participants in the reverse direction describe a different
// recipient: log 43 targets rogue-1, while the final Seal attack targets
// paladin-1. The earlier status must not hide the independent recipient world.
const crossedPairRecipientRoster = structuredClone(roster);
crossedPairRecipientRoster[0].effects = [];
crossedPairRecipientRoster[0].effectsFieldPresent = false;
crossedPairRecipientRoster[0].effectsFieldState = 'missing';
const judgmentSealCrossedPairEvidence = {
  ...judgmentSealSingleEvidence,
  cursor: { sinceLogId: 42, lastLogId: 44, status: 'contiguous_response_batch_only' },
  logRows: [
    { logId: 43, kind: 'status', hasDetails: true, hasFormula: true },
    { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
  ],
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    actor: { key: 'ally:1', side: 'ally' },
    target: { key: 'enemy:1', side: 'enemy' },
    effect: 'Judgment Seal'
  }],
  attackObservations: [{
    ...judgmentSealAttackObservation,
    logId: 44,
    target: { unitKey: 'ally:1', side: 'ally' }
  }]
};
const crossedPairSensitivity = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: crossedPairRecipientRoster,
  eventEvidence: judgmentSealCrossedPairEvidence
});
assert.equal(crossedPairSensitivity.coverage.hypothesisGroupCount, 1,
  'a reverse-direction status on another recipient must not suppress the final attack sensitivity');
assert.equal(crossedPairSensitivity.coverage.generatedScenarioCount, 2);
assert.deepEqual(crossedPairSensitivity.scenarios.map(scenario =>
  scenario.initialState.find(unit => unit.id === 'paladin-1').effects), [
  [],
  [{
    key: 'damage_taken', multiplier: 1.32, turns: 1,
    source: 'Judgment Seal', applierId: 'rogue-1'
  }]
]);
assert.deepEqual(crossedPairSensitivity.coverage.unmodeledMechanics.map(row =>
  [row.recipientId, row.sourceActorId, row.eventLogIds]), [
  ['paladin-1', 'rogue-1', [44]],
  ['rogue-1', 'paladin-1', [43]]
]);

const judgmentSealMultipleRecipientsEvidence = {
  ...judgmentSealSingleEvidence,
  cursor: { sinceLogId: 43, lastLogId: 45, status: 'contiguous_response_batch_only' },
  logRows: [44, 45].map(logId => ({
    logId, kind: 'attack', hasDetails: true, hasFormula: true
  })),
  attackObservations: [
    { ...judgmentSealAttackObservation, logId: 44 },
    {
      ...judgmentSealAttackObservation,
      logId: 45,
      target: { unitKey: 'ally:1', side: 'ally' }
    }
  ]
};
const multipleSealAttackRecipients = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealMultipleRecipientsEvidence
});
assert.equal(multipleSealAttackRecipients.coverage.hypothesisGroupCount, 0,
  'distinct same-response Judgment Seal candidates must not independently create one-sided sensitivity groups');
assert.equal(multipleSealAttackRecipients.coverage.generatedScenarioCount, 1);




// R246 attack snapshots expose actor.unitKey/target.unitKey, not the event
// actor.key/target.key shape used by support/status observations. The live
// provider records candidate shield events without pretending the attack row
// proves passive activation, rider application or residual expiry.
const magicKnightRoster = structuredClone(roster);
magicKnightRoster[0].advanced_class_name = 'Magic Knight';
const runicAttackObservation = {
  matchId: 7001,
  logId: 46,
  source: 'pvp_battle_state.php',
  sourcePath: 'new_logs[id=46].details.formula',
  observationKind: 'attack_exchange_formula_snapshot',
  temporalScope: 'this_exchange_only',
  actor: { unitKey: 'ally:1', side: 'ally' },
  target: { unitKey: 'enemy:1', side: 'enemy' },
  skill: { name: 'Power Slash' },
  formulaFieldsPresent: ['target_damage_dealt']
};
const runicAttackEvidence = {
  ...eventEvidence,
  cursor: { sinceLogId: 40, lastLogId: 46, status: 'contiguous_response_batch_only' },
  logRows: [{ logId: 46, kind: 'attack', hasDetails: true, hasFormula: true }],
  supportObservations: [],
  effectObservations: [],
  attackObservations: [runicAttackObservation]
};
const magicKnightBaseline = structuredClone(magicKnightRoster);
const runicMomentumOnly = buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: magicKnightRoster, eventEvidence: runicAttackEvidence
});
assert.equal(runicMomentumOnly.coverage.hypothesisGroupCount, 0);
assert.equal(runicMomentumOnly.coverage.generatedScenarioCount, 1);
assert.equal(runicMomentumOnly.coverage.mechanicCoverageComplete, false);
assert.deepEqual(runicMomentumOnly.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.recipientId, row.sourceActorId, row.disposition, row.eventLogIds, row.evidenceRefs
]), [[
  'Runic Momentum', 'paladin-1', 'paladin-1',
  'trigger_and_recipient_owner_turn_expiry_unresolved', [46],
  ['live-response:7001:log:46']
]], 'a Magic Knight attack remains a source-bound candidate, not proof of full-resource passive activation');
assert.equal(runicMomentumOnly.scenarios[0].hypothesisTrace.length, 0);
assert.equal(Object.hasOwn(runicMomentumOnly.scenarios[0].initialState[0], 'runicMomentumLayer'), false,
  'candidate attack evidence must not synthesize a Runic Momentum layer');
assert.deepEqual(magicKnightRoster, magicKnightBaseline,
  'candidate attack handling must not mutate the baseline roster');

const runicDiagnosticActions = [
  { actionId: 'slash', actorId: 'paladin-1', skill: { name: 'Slash' }, kind: 'atk', targetId: 'rogue-1' },
  { actionId: 'power-slash', actorId: 'paladin-1', skill: { name: 'Power Slash' }, kind: 'atk', targetId: 'rogue-1' }
];
const runicDiagnosticRanking = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet: runicMomentumOnly,
  actorId: 'paladin-1',
  legalActions: runicDiagnosticActions,
  scoreScenario({ legalActions }) {
    return { rankedActions: legalActions.map((action, index) => ({
      action, decisionScore: index === 0 ? 0.8 : 0.2
    })) };
  }
});
assert.equal(runicDiagnosticRanking.recommendation.status, 'baseline_diagnostic_only_unmodeled_mechanics');
assert.equal(runicDiagnosticRanking.recommendation.candidateHandle, null,
  'a single baseline scenario with Runic state unmodeled cannot produce a candidate recommendation');
assert.equal(runicDiagnosticRanking.rankedCandidates.every(row => row.worstCaseScore === null), true);
assert.equal(runicDiagnosticRanking.liveSubmissionAuthorized, false);
assert.equal(runicDiagnosticRanking.recommendation.liveSubmissionAuthorized, false);

const runeboundSlashObservation = {
  ...runicAttackObservation,
  skill: { name: 'Runebound Slash' }
};
const runeboundSlashSet = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: magicKnightRoster,
  eventEvidence: { ...runicAttackEvidence, attackObservations: [runeboundSlashObservation] }
});
assert.equal(runeboundSlashSet.coverage.hypothesisGroupCount, 0);
assert.equal(runeboundSlashSet.coverage.generatedScenarioCount, 1);
assert.deepEqual(
  runeboundSlashSet.coverage.unmodeledMechanics.map(row => row.mechanic).sort(),
  ['Runebound Slash', 'Runic Momentum', 'Runic/skill co-grant'].sort(),
  'a Magic Knight Runebound Slash may have both the rider and Runic co-grant paths; none is assumed applied'
);
assert.equal(runeboundSlashSet.scenarios[0].hypothesisTrace.length, 0,
  'unresolved shield candidates must not become finite hypothesis patches');

const runeboundUnknownClass = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: structuredClone(roster),
  eventEvidence: { ...runicAttackEvidence, attackObservations: [runeboundSlashObservation] }
});
assert.deepEqual(runeboundUnknownClass.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.recipientId, row.disposition, row.eventLogIds
]), [[
  'Runebound Slash', 'paladin-1',
  'class_eligibility_application_and_recipient_owner_turn_expiry_unresolved', [46]
]], 'missing class evidence preserves only the unresolved Runebound eligibility/application event, not a Runic passive claim');
assert.equal(runeboundUnknownClass.scenarios[0].hypothesisTrace.length, 0);

// The Runic event must coexist with an independently modeled Aegis clock:
// the exact same caller-verified candidate objects are ranked in every
// bounded world, while the unmodeled shield gap prevents a global worst case.
const runicPlusAegisEvidence = {
  ...runicAttackEvidence,
  logRows: [
    { logId: 41, kind: 'support', hasDetails: true, hasFormula: true },
    { logId: 46, kind: 'attack', hasDetails: true, hasFormula: true }
  ],
  supportObservations: eventEvidence.supportObservations
};
const runicPlusAegisSet = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: magicKnightRoster,
  eventEvidence: runicPlusAegisEvidence
});
assert.equal(runicPlusAegisSet.coverage.hypothesisGroupCount, 2);
assert.equal(runicPlusAegisSet.coverage.generatedScenarioCount, 6);
assert.equal(runicPlusAegisSet.coverage.mechanicCoverageComplete, false);
assert.deepEqual(runicPlusAegisSet.coverage.unmodeledMechanics.map(row => row.mechanic).sort(),
  ['Runic Momentum'],
  'the event-backed Aegis recipient and allocation axes remain modeled; only the separate Runic mechanics gap remains unmodeled without another eligible Paladin');
const runicPlusAegisDecision = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet: runicPlusAegisSet,
  actorId: 'paladin-1',
  legalActions: runicDiagnosticActions,
  scoreScenario({ scenario, legalActions }) {
    assert.deepEqual(legalActions, runicDiagnosticActions,
      'the same verified candidate objects must be scored in every Runic/Aegis world');
    const option = scenario.hypothesisTrace[0].optionId;
    const scores = option === 'no-active-protection-at-current-cursor' ? [0.2, 0.5]
      : option === 'protector-action-duration-1' ? [1, 0.4] : [0.2, 0.8];
    return { rankedActions: legalActions.map((action, index) => ({
      action, decisionScore: scores[index]
    })) };
  }
});
assert.equal(runicPlusAegisDecision.candidateSetUnchangedAcrossWorlds, true);
assert.equal(runicPlusAegisDecision.worldCount, 6);
assert.equal(runicPlusAegisDecision.recommendation.status, 'conditional_candidate_with_unmodeled_mechanics');
assert.equal(runicPlusAegisDecision.recommendation.candidateHandle, 'candidate:1');
assert.equal(runicPlusAegisDecision.recommendation.mechanicCoverageComplete, false);
assert.deepEqual(runicPlusAegisDecision.recommendation.unmodeledMechanics.map(row => row.mechanic).sort(),
  ['Runic Momentum'],
  'the conditional recommendation retains only the independently unresolved Runic mechanics disposition');
assert.equal(runicPlusAegisDecision.rankedCandidates.every(row => row.worstCaseScore === null), true);
assert.equal(runicPlusAegisDecision.liveSubmissionAuthorized, false);
assert.equal(runicPlusAegisDecision.recommendation.liveSubmissionAuthorized, false);
const nonMagicKnightRoster = structuredClone(roster);
nonMagicKnightRoster[0].advanced_class_name = 'Archer';
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: nonMagicKnightRoster,
  eventEvidence: { ...runicAttackEvidence, attackObservations: [runeboundSlashObservation] }
}), null, 'a known non-Magic-Knight cannot be labeled as an eligible Runebound shield candidate');
const conflictingAttackIdentity = {
  ...runeboundSlashObservation,
  actor: { unitKey: 'ally:1', key: 'enemy:1', side: 'ally' }
};
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: magicKnightRoster,
  eventEvidence: { ...runicAttackEvidence, attackObservations: [conflictingAttackIdentity] }
}), null, 'conflicting attack actor identities must not create a shield candidate');


// Regression against the maintained Engine transition: a shorter refresh
// preserves the pre-existing eight-turn counter for all three mechanics.
{
  const poisonTarget = effects.makeCombatant({
    id: 'poison-refresh-target', side: 'enemy', maxHP: 1000, hp: 1000, poisonTurns: 8
  });
  effects.addPoison(poisonTarget, 2);
  assert.equal(poisonTarget.poisonTurns, 8,
    'a two-turn Poison refresh cannot bound an existing eight-turn counter');

  const bleedTarget = effects.makeCombatant({
    id: 'bleed-refresh-target', side: 'ally', maxHP: 1000, hp: 1000,
    bleedStacks: 2, bleedTurns: 8
  });
  effects.addBleed(bleedTarget, 1, 2);
  assert.equal(bleedTarget.bleedStacks, 3,
    'the Bleed refresh still advances the Engine stack count');
  assert.equal(bleedTarget.bleedTurns, 8,
    'a two-turn Bleed refresh preserves an existing eight-turn counter');

  const burnTarget = effects.makeCombatant({
    id: 'burn-refresh-target', side: 'enemy', maxHP: 1000, hp: 1000,
    burnTurns: 8, burnDamagePenaltyActive: false, burnActionPending: true
  });
  effects.addBurn(burnTarget, 2);
  assert.equal(burnTarget.burnTurns, 8,
    'a two-turn Burn refresh preserves an existing eight-turn counter');
  assert.equal(burnTarget.burnDamagePenaltyActive, true,
    'a Burn application reactivates its outgoing-damage penalty latch');
  assert.equal(burnTarget.burnActionPending, false,
    'a Burn application clears the pending one-action penalty latch');
}

// Malformed or ambiguous status rows remain fail-closed; no duration value is
// used to generate candidate counter states.
for (const invalid of [
  { ...poisonObservation, effect: 'poison' },
  { ...poisonObservation, durationFullTurns: '2' },
  { ...poisonObservation, durationFullTurns: 0 },
  { ...poisonObservation, temporalScope: 'current_remaining_status' },
  { ...bleedObservation, target: { key: 'unmapped:target', side: 'ally' } }
]) {
  const result = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: {
      ...poisonEvidence,
      cursor: { ...poisonEvidence.cursor, lastLogId: invalid.logId },
      logRows: [{ logId: invalid.logId, kind: 'status', hasDetails: true, hasFormula: true }],
      effectObservations: [invalid]
    }
  });
  assert.equal(result, null, 'malformed or unbound status evidence must not create a hypothesis');
}


// Ambiguous classification/duration aliases block only the known recipient's
// status sensitivity. Unrelated recipients keep their independent hypotheses.
{
  const ambiguousPoisonObservation = {
    ...poisonObservation,
    logId: 43,
    effect: null,
    effectSource: { status: 'ambiguous_multiple_fields' }
  };
  const sameRecipientEvidence = {
    ...poisonEvidence,
    cursor: { ...poisonEvidence.cursor, lastLogId: 43 },
    logRows: [41, 43].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [poisonObservation, ambiguousPoisonObservation]
  };
  const sameRecipient = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: sameRecipientEvidence
  });
  assert.ok(sameRecipient);
  assert.equal(sameRecipient.coverage.hypothesisGroupCount, 0,
    'an ambiguous status on warrior-2 suppresses its otherwise eligible one-row Poison sensitivity');
  assert.equal(sameRecipient.coverage.generatedScenarioCount, 1);
  assert.ok(sameRecipient.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Unclassified status'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'source_status_classification_ambiguous'
      && row.eventLogIds.includes(43)),
  'the ambiguous event remains unclassified and target-scoped');

  const otherRecipientObservation = {
    ...ambiguousPoisonObservation,
    target: { key: 'ally:1', side: 'ally' }
  };
  const otherRecipientEvidence = {
    ...sameRecipientEvidence,
    effectObservations: [poisonObservation, otherRecipientObservation]
  };
  const independent = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: otherRecipientEvidence
  });
  assert.ok(independent);
  assert.equal(independent.coverage.hypothesisGroupCount, 1,
    'an ambiguous status on paladin-1 does not suppress warrior-2 Poison worlds');
  assert.equal(independent.coverage.generatedScenarioCount, 2);
  assert.ok(independent.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Unclassified status'
      && row.recipientId === 'paladin-1'
      && row.disposition === 'source_status_classification_ambiguous'
      && row.eventLogIds.includes(43)));
}

// Ambiguous duration aliases have the same recipient-scoped suppression rule;
// never select one clock merely because the status name is known.
{
  const ambiguousDurationObservation = {
    ...poisonObservation,
    logId: 43,
    durationFullTurnsSource: { status: 'ambiguous_multiple_fields' }
  };
  const evidence = {
    ...poisonEvidence,
    cursor: { ...poisonEvidence.cursor, lastLogId: 43 },
    logRows: [41, 43].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [poisonObservation, ambiguousDurationObservation]
  };
  const result = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: evidence });
  assert.ok(result);
  assert.equal(result.coverage.hypothesisGroupCount, 0);
  assert.equal(result.coverage.generatedScenarioCount, 1);
  assert.ok(result.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Unclassified status'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'source_status_duration_ambiguous'
      && row.eventLogIds.includes(43)));
}

// An ambiguous status whose recipient cannot be mapped cannot be scoped safely.
{
  const unmapped = {
    ...poisonObservation,
    logId: 43,
    effect: null,
    target: { key: 'unmapped:target', side: 'ally' },
    effectSource: { status: 'ambiguous_multiple_fields' }
  };
  const evidence = {
    ...poisonEvidence,
    cursor: { ...poisonEvidence.cursor, lastLogId: 43 },
    logRows: [41, 43].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [poisonObservation, unmapped]
  };
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: evidence
  }), null, 'an unscoped status ambiguity fails the full candidate set closed');
}

// When actor identity is incomplete, the same ambiguous alias is retained as
// an unclassified recipient-scoped blocker rather than discarding other worlds.
{
  const incompleteAmbiguousStatusEvidence = {
    ...judgmentSealCompetingStatusEvidence,
    effectObservations: [{
      ...bleedObservation,
      logId: 43,
      actor: undefined,
      target: { key: 'ally:2', side: 'ally' },
      effectSource: { status: 'ambiguous_multiple_fields' }
    }]
  };
  const incompleteAmbiguousStatus = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: incompleteAmbiguousStatusEvidence
  });
  assert.ok(incompleteAmbiguousStatus);
  assert.equal(incompleteAmbiguousStatus.coverage.hypothesisGroupCount, 0);
  assert.equal(incompleteAmbiguousStatus.coverage.generatedScenarioCount, 1);
  assert.ok(incompleteAmbiguousStatus.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Unclassified status'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'participant_identity_incomplete'
      && row.eventLogIds.includes(43)));
}

// A source-marked accessor is not an absent field. Descriptor inspection must
// reject it without invoking the getter, rather than synthesizing a status-only
// diagnostic from an incomplete source projection.
{
  const accessorRoster = structuredClone(input.currentRoster);
  const recipient = accessorRoster.find(unit => unit.id === 'warrior-2');
  recipient.sourceFieldStates = {
    poisonTurns: 'accessor',
    poisoned: 'absent'
  };
  let getterCalls = 0;
  Object.defineProperty(recipient, 'poisonTurns', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('status accessor must never execute');
    }
  });
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: accessorRoster,
    eventEvidence: poisonEvidence
  }), null);
  assert.equal(getterCalls, 0);
}

// A missing, accessor-backed or inconsistent producer field-state map is not
// silently interpreted as source absence.
for (const configure of [
  recipient => { delete recipient.sourceFieldStates; },
  recipient => { recipient.sourceFieldStates.poisonTurns = 'number_positive'; },
  recipient => {
    const states = { poisoned: 'absent' };
    let stateGetterCalls = 0;
    Object.defineProperty(states, 'poisonTurns', {
      enumerable: true,
      get() {
        stateGetterCalls += 1;
        throw new Error('field-state accessor must not execute');
      }
    });
    recipient.sourceFieldStates = states;
    return () => stateGetterCalls;
  },
  recipient => {
    let mapGetterCalls = 0;
    Object.defineProperty(recipient, 'sourceFieldStates', {
      configurable: true,
      enumerable: true,
      get() {
        mapGetterCalls += 1;
        throw new Error('sourceFieldStates accessor must not execute');
      }
    });
    return () => mapGetterCalls;
  }
]) {
  const malformedRoster = structuredClone(input.currentRoster);
  const recipient = malformedRoster.find(unit => unit.id === 'warrior-2');
  const readCount = configure(recipient);
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: malformedRoster,
    eventEvidence: poisonEvidence
  }), null);
  if (typeof readCount === 'function') assert.equal(readCount(), 0);
}

  // Four observed Aegis recipients produce 81 duration combinations; the
  // independent two-policy allocation axis makes 162 complete worlds, which
  // fit under the provider's 256-world bound. No extra roster-envelope axis is
  // needed because every living same-side recipient already has an event row.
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
    const expandedAegisSet = buildLiveMechanicsHypothesisSet({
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
    assert.deepEqual(builderCalls, [5],
      'four recipient lifecycle groups plus the shared two-option allocation-policy group reach the decision builder');
    assert.ok(expandedAegisSet,
      'the complete 162-world Aegis lifecycle/allocation product fits under the 256-world ceiling');
    assert.equal(expandedAegisSet.coverage.hypothesisGroupCount, 5);
    assert.equal(expandedAegisSet.coverage.generatedScenarioCount, 162);
    assert.equal(expandedAegisSet.coverage.optionCoverageComplete, true);
    assert.equal(expandedAegisSet.coverage.truncated, false);
    assert.equal(expandedAegisSet.hiddenStateSet.probabilitiesAssigned, false);

    // Aegis × allocation × Poison × Bleed × Burn exceeds the global cap when
    // all four Aegis recipients are eligible. It must still withhold the
    // entire set; do not return an order-dependent prefix of worlds.
    const overBudgetEvidence = {
      ...manyAegisEvidence,
      cursor: { sinceLogId: 40, lastLogId: 47, status: 'contiguous_response_batch_only' },
      logRows: [
        ...manyAegisEvidence.logRows,
        { logId: 45, kind: 'status', hasDetails: true, hasFormula: true },
        { logId: 46, kind: 'status', hasDetails: true, hasFormula: true },
        { logId: 47, kind: 'status', hasDetails: true, hasFormula: true }
      ],
      effectObservations: [
        { ...poisonObservation, logId: 45 },
        { ...bleedObservation, logId: 46 },
        { ...burnObservation, logId: 47 }
      ]
    };
    const overBudgetCalls = [];
    const overBudgetSet = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: manyAegisRoster,
      nativeIdToBattleKey: manyAegisNativeMap,
      eventEvidence: overBudgetEvidence,
      decisionModule: {
        buildLiveHypothesisSet(options) {
          overBudgetCalls.push({
            groupCount: options.hypothesisGroups.length,
            maxScenarioCount: options.maxScenarioCount
          });
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.deepEqual(overBudgetCalls, [{ groupCount: 8, maxScenarioCount: 256 }]);
    assert.equal(overBudgetSet, null,
      'the 6,480-world Aegis/status cross-product is withheld instead of truncating below the 256-world ceiling');
  }

  // Six unresolved Aegis recipients (three on each side) each have two
  // remaining-clock alternatives after one protector-owned action. The global
  // two-policy allocation axis would produce 128 worlds; the default
  // five-recipient session bound withholds ranking before any prefix or
  // selected-recipient subset can be scored.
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
    assert.equal(fullSixRecipientSet, null,
      'six recipient groups exceed the five-recipient session limit even though their full two-policy product is below the global 256-world ceiling; no prefix is scored');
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

// The public live builder also rejects partial, malformed and accessor-backed
// Burn tuple writes. The three fields are one source-bound state contract.
{
  const fields = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
  const buildWithPatch = (baselineState, value, path = fields) =>
    LiveHypothesisDecision.buildLiveHypothesisSet({
      matchId: input.matchId,
      turnNo: input.turnNo,
      actorId: input.actorId,
      baselineState,
      sourceCursor: input.eventEvidence.cursor,
      hypothesisGroups: [{
        id: 'burn-atomic-tuple-contract',
        rationale: 'Validate a complete Burn status hypothesis tuple.',
        evidenceRefs: ['live-response:7001:log:43'],
        options: [
          {
            id: 'invalid-burn-tuple',
            assumption: 'Invalid tuple must be rejected before scenario creation.',
            evidenceClass: 'simulator_assumption',
            patches: [{ unitId: 'warrior-2', path, op: 'set', value }]
          },
          {
            id: 'valid-burn-tuple',
            assumption: 'Valid control tuple remains representable.',
            evidenceClass: 'simulator_assumption',
            patches: [{
              unitId: 'warrior-2',
              path: fields,
              op: 'set',
              value: { burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false }
            }]
          }
        ]
      }]
    });
  assert.throws(() => buildWithPatch(structuredClone(input.currentRoster), {
    burnTurns: 0, burnDamagePenaltyActive: true, burnActionPending: false
  }), /incoherent clock and penalty-latch state/,
  'an exhausted Burn clock cannot retain an active outgoing penalty');
  assert.throws(() => buildWithPatch(structuredClone(input.currentRoster), {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true
  }), /incoherent clock and penalty-latch state/,
  'the one-action latch is only valid on the final active Burn turn');

  const zeroClockPending = buildWithPatch(structuredClone(input.currentRoster), {
    burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: true
  });
  assert.deepEqual(zeroClockPending.scenarios.map(scenario => {
    const recipient = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return [recipient.burnTurns, recipient.burnDamagePenaltyActive, recipient.burnActionPending];
  }), [[0, false, true], [2, true, false]],
  'the Engine accepts a cleansable zero-clock pending latch and applies its outgoing penalty until owner-end/cleanse');
  assert.throws(() => buildWithPatch(structuredClone(input.currentRoster), {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  }, ['burnTurns']), error => error?.code === 'LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
  'a single-field Burn clock write cannot bypass the atomic tuple contract');

  let getterCalls = 0;
  const accessorTuple = { burnDamagePenaltyActive: true, burnActionPending: false };
  Object.defineProperty(accessorTuple, 'burnTurns', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 2;
    }
  });
  assert.throws(() => buildWithPatch(structuredClone(input.currentRoster), accessorTuple),
    /own data properties/,
    'accessor-backed Burn tuples are rejected without invoking their getters');
  assert.equal(getterCalls, 0);

  const sourcePresent = structuredClone(input.currentRoster);
  sourcePresent[1].burnTurns = 2;
  sourcePresent[1].sourceFieldStates.burnTurns = 'number_positive';
  assert.throws(() => buildWithPatch(sourcePresent, {
    burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: false
  }), error => error?.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
  'a hypothesis cannot overwrite a source-present Burn clock');

  const incompleteSource = structuredClone(input.currentRoster);
  delete incompleteSource[1].sourceFieldStates.burnActionPending;
  assert.throws(() => buildWithPatch(incompleteSource, {
    burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: false
  }), error => error?.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN',
  'a missing Burn source-state sidecar entry is unknown, not explicit absence');
}


// Partial or malformed Burn state must remain visible as unresolved evidence;
// it must never be completed from the event duration or copied into the world.
{
  const partialBurnRoster = structuredClone(roster);
  partialBurnRoster[1].burnTurns = 1;
  partialBurnRoster[1].sourceFieldStates.burnTurns = 'number_positive';
  const partial = buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: partialBurnRoster, eventEvidence: burnEvidence
  });
  assert.equal(partial.coverage.hypothesisGroupCount, 0);
  assert.equal(partial.coverage.generatedScenarioCount, 1);
  assert.equal(partial.coverage.unmodeledMechanics[0].mechanic, 'Burn');

  const partialContradiction = structuredClone(roster);
  partialContradiction[1].burnTurns = 0;
  partialContradiction[1].burnDamagePenaltyActive = true;
  partialContradiction[1].sourceFieldStates.burnTurns = 'number_zero';
  partialContradiction[1].sourceFieldStates.burnDamagePenaltyActive = 'boolean_true';
  const contradictoryPartial = buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: partialContradiction, eventEvidence: burnEvidence
  });
  assert.equal(contradictoryPartial, null,
    'known zero-clock and active-penalty fields invalidate a partial tuple even when the pending latch is absent');

  const partialPendingContradiction = structuredClone(roster);
  partialPendingContradiction[1].burnTurns = 2;
  partialPendingContradiction[1].burnActionPending = true;
  partialPendingContradiction[1].sourceFieldStates.burnTurns = 'number_positive';
  partialPendingContradiction[1].sourceFieldStates.burnActionPending = 'boolean_true';
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: partialPendingContradiction, eventEvidence: burnEvidence
  }), null,
  'a pending one-action latch contradicts a known multi-turn clock even when penalty state is absent');

  // The Engine's accepted transient final-action boundary is
  // [burnTurns=0, penaltyActive=false, actionPending=true]. A partial
  // observation of the zero clock and pending latch is not contradictory when
  // the penalty flag is absent; it remains unresolved rather than poisoning
  // independent Aegis worlds.
  {
    const boundaryEvidence = {
      ...eventEvidence,
      cursor: { ...eventEvidence.cursor, lastLogId: 43 },
      logRows: [...eventEvidence.logRows, ...burnEvidence.logRows],
      effectObservations: burnEvidence.effectObservations
    };
    const partialFinalActionRoster = structuredClone(roster);
    partialFinalActionRoster[1].burnTurns = 0;
    partialFinalActionRoster[1].burnActionPending = true;
    Object.assign(partialFinalActionRoster[1].sourceFieldStates, {
      burnTurns: 'number_zero',
      burnActionPending: 'boolean_true'
    });
    const partialFinalAction = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: partialFinalActionRoster,
      eventEvidence: boundaryEvidence
    });
    assert.equal(partialFinalAction.coverage.hypothesisGroupCount, 2);
    assert.equal(partialFinalAction.coverage.generatedScenarioCount, 6,
      'a partial but potentially coherent Burn final-action tuple must not suppress independent Aegis worlds');
    assert.ok(partialFinalAction.coverage.unmodeledMechanics.some(row =>
      row.mechanic === 'Burn' && row.eventLogIds.includes(43)),
    'the incomplete Burn tuple remains explicitly unresolved');
    assert.equal(partialFinalAction.scenarios.every(scenario =>
      scenario.hypothesisTrace.every(row => row.groupId.startsWith('aegis-'))), true,
    'the partial Burn observation must not create a Burn patch or scenario axis');

    const completeFinalActionRoster = structuredClone(roster);
    Object.assign(completeFinalActionRoster[1], {
      burnTurns: 0,
      burnDamagePenaltyActive: false,
      burnActionPending: true
    });
    Object.assign(completeFinalActionRoster[1].sourceFieldStates, {
      burnTurns: 'number_zero',
      burnDamagePenaltyActive: 'boolean_false',
      burnActionPending: 'boolean_true'
    });
    const completeFinalAction = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: completeFinalActionRoster,
      eventEvidence: boundaryEvidence
    });
    assert.equal(completeFinalAction.coverage.hypothesisGroupCount, 2);
    assert.equal(completeFinalAction.coverage.generatedScenarioCount, 6,
      'the complete Engine-valid zero-clock pending tuple must coexist with independent Aegis worlds');
    assert.equal(completeFinalAction.coverage.unmodeledMechanics.some(row =>
      row.mechanic === 'Burn'), false,
    'a complete current Burn tuple supersedes event-derived sensitivity and needs no Burn uncertainty record');
    assert.equal(completeFinalAction.scenarios.every(scenario =>
      scenario.initialState.find(unit => unit.id === 'warrior-2').burnActionPending === true), true,
    'the source-present final-action latch remains identical in every independent Aegis scenario');
  }

  const currentBurnRoster = structuredClone(roster);
  Object.assign(currentBurnRoster[1], {
    burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: false
  });
  Object.assign(currentBurnRoster[1].sourceFieldStates, {
    burnTurns: 'number_positive',
    burnDamagePenaltyActive: 'boolean_true',
    burnActionPending: 'boolean_false'
  });
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: currentBurnRoster, eventEvidence: burnEvidence
  }), null, 'a complete current Burn tuple supersedes event-derived sensitivity worlds');

  const incoherentBurnRoster = structuredClone(currentBurnRoster);
  incoherentBurnRoster[1].burnTurns = 0;
  incoherentBurnRoster[1].sourceFieldStates.burnTurns = 'number_zero';
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: incoherentBurnRoster, eventEvidence: burnEvidence
  }), null, 'an incoherent observed Burn tuple invalidates the projection rather than being overwritten');

  let getterCalls = 0;
  const accessorBurnRoster = structuredClone(roster);
  const sourceStates = { ...accessorBurnRoster[1].sourceFieldStates };
  Object.defineProperty(sourceStates, 'burnTurns', {
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('Burn knownness accessor must not execute');
    }
  });
  accessorBurnRoster[1].sourceFieldStates = sourceStates;
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: accessorBurnRoster, eventEvidence: burnEvidence
  }), null);
  assert.equal(getterCalls, 0, 'Burn source-sidecar accessors remain non-executable');
}


const burnOnly = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: burnEvidence });
assert.equal(burnOnly.coverage.hypothesisGroupCount, 1);
assert.equal(burnOnly.coverage.generatedScenarioCount, 5);
assert.equal(burnOnly.coverage.optionCoverageComplete, true);
assert.equal(burnOnly.coverage.mechanicCoverageComplete, false);
assert.equal(burnOnly.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(burnOnly.scenarios.map(scenario => {
  const unit = scenario.initialState.find(row => row.id === 'warrior-2');
  return {
    option: scenario.hypothesisTrace[0].optionId,
    tuple: [unit.burnTurns, unit.burnDamagePenaltyActive, unit.burnActionPending],
    evidenceClass: scenario.hypothesisTrace[0].evidenceClass,
    evidenceRefs: scenario.hypothesisTrace[0].evidenceRefs
  };
}), [
  { option: 'expired-before-decision-cursor', tuple: [0, false, false],
    evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:43'] },
  { option: 'active-at-applied-duration', tuple: [2, true, false],
    evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:43'] },
  { option: 'one-recipient-owner-turn-already-consumed', tuple: [1, true, false],
    evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:43'] },
  { option: 'final-action-penalty-pending', tuple: [1, true, true],
    evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:43'] },
  { option: 'outgoing-penalty-cleansed-clock-remains', tuple: [2, false, false],
    evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:43'] }
], 'Burn alternatives preserve the clock and two latches as one evidence-bound tuple');
assert.equal(burnOnly.scenarios.every(scenario => scenario.hypothesisTrace[0].evidenceRefs.includes(
  'live-response:7001:log:43')), true);
assert.equal(burnOnly.coverage.unmodeledMechanics.length, 1,
  'bounded alternatives do not promote the Burn event into corroborated mechanics');

// The pending final-action latch is consumed by the actual outgoing-damage
// modifier even though it is distinct from the ordinary positive-clock flag.
const burnOutgoingMultiplierByOption = new Map(burnOnly.scenarios.map(scenario => {
  const state = scenario.initialState.find(row => row.id === 'warrior-2');
  const actor = effects.makeCombatant({
    id: state.id, side: state.side, maxHP: 100, hp: 100,
    burnTurns: state.burnTurns,
    burnDamagePenaltyActive: state.burnDamagePenaltyActive,
    burnActionPending: state.burnActionPending
  });
  return [scenario.hypothesisTrace[0].optionId, effects.activeOutgoingDamageModifier(actor)];
}));
assert.deepEqual([...burnOutgoingMultiplierByOption], [
  ['expired-before-decision-cursor', 1],
  ['active-at-applied-duration', 0.9],
  ['one-recipient-owner-turn-already-consumed', 0.9],
  ['final-action-penalty-pending', 0.9],
  ['outgoing-penalty-cleansed-clock-remains', 1]
], 'the live Engine damage modifier distinguishes active, pending-final-action and cleansed Burn states');


// Poison/Bleed/Burn refresh and the Judgment Seal candidate-application
// event must not erase independent Aegis alternatives, but they withhold a
// worst-case recommendation until each missing lifecycle rule is sourced.
{
  const combinedEvidence = {
    ...eventEvidence,
    cursor: { sinceLogId: 40, lastLogId: 45, status: 'contiguous_response_batch_only' },
    logRows: [
      { logId: 41, kind: 'support', hasDetails: true, hasFormula: true },
      { logId: 42, kind: 'status', hasDetails: true, hasFormula: true },
      { logId: 43, kind: 'status', hasDetails: true, hasFormula: true },
      { logId: 44, kind: 'status', hasDetails: true, hasFormula: true },
      { logId: 45, kind: 'attack', hasDetails: true, hasFormula: true }
    ],
    effectObservations: [
      { ...poisonObservation, logId: 42 },
      { ...bleedObservation, logId: 43 },
      { ...burnObservation, logId: 44 }
    ],
    attackObservations: [
      { ...judgmentSealAttackObservation, logId: 45 }
    ]
  };
  const combinedRoster = structuredClone(input.currentRoster);
  combinedRoster[1].poisoned = true;
  combinedRoster[1].sourceFieldStates.poisoned = 'boolean_true';
  const combined = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: combinedRoster,
    eventEvidence: combinedEvidence
  });
  assert.equal(combined.coverage.hypothesisGroupCount, 5,
    'Aegis lifecycle/allocation, Bleed, Burn and Seal remain independent source-linked groups');
  assert.equal(combined.coverage.generatedScenarioCount, 240,
    '3 Aegis lifecycle × 2 allocation × 2 Seal × 4 Bleed × 5 Burn alternatives are fully enumerated below the 256-world cap; active Poison remains known and unweighted');

  assert.equal(combined.coverage.optionCoverageComplete, true);
  assert.equal(combined.coverage.mechanicCoverageComplete, false);
  const combinedOptionCoverage = combined.coverage.optionCoverageByGroup;
  const combinedAllocationGroup = Object.entries(combinedOptionCoverage).find(([groupId]) =>
    groupId === 'aegis-redirect-overkill-allocation');
  assert.ok(combinedAllocationGroup, 'the allocation ambiguity remains a separate hypothesis group');
  assert.deepEqual(combinedAllocationGroup[1], [
    'cap_each_participant_at_available_hp', 'redistribute_overflow_to_other_participant'
  ]);
  assert.equal(combined.coverage.probabilitiesAssigned, false,
    'the complete cross-product remains unweighted simulator assumptions');
  assert.equal(Object.keys(combinedOptionCoverage).length, 5);
  const combinedSealGroup = Object.entries(combinedOptionCoverage).find(([groupId]) =>
    groupId === 'judgment-seal-recipient-warrior-2-45');
  const combinedBleedGroup = Object.entries(combinedOptionCoverage).find(([groupId]) =>
    groupId.startsWith('bleed-recipient-warrior-2-log-43'));
  assert.ok(!Object.keys(combinedOptionCoverage).some(groupId =>
    groupId.startsWith('poison-recipient-warrior-2-log-42')),
  'the known active Poison field remains in the baseline rather than creating speculative duration worlds');
  assert.ok(combinedSealGroup, 'the final Seal attack retains its own independent sensitivity group');
  assert.deepEqual(combinedSealGroup[1], [
    'no-active-modifier-at-current-cursor', 'active-applier-owned-one-action-clock'
  ]);
  assert.ok(combinedBleedGroup, 'the combined response must retain the independent Bleed alternatives');
  assert.deepEqual(combinedBleedGroup[1], [
    'expired-before-decision-cursor',
    'active-1-stack-at-applied-duration',
    'active-2-stack-at-applied-duration',
    'active-3-stack-at-applied-duration'
  ]);
  const combinedBurnGroup = Object.entries(combinedOptionCoverage).find(([groupId]) =>
    groupId.startsWith('burn-recipient-warrior-2-log-44'));
  assert.ok(combinedBurnGroup, 'the combined response retains the independent Burn tuple alternatives');
  assert.deepEqual(combinedBurnGroup[1], [
    'expired-before-decision-cursor',
    'active-at-applied-duration',
    'one-recipient-owner-turn-already-consumed',
    'final-action-penalty-pending',
    'outgoing-penalty-cleansed-clock-remains'
  ]);
  assert.equal(combined.coverage.mechanicCoverageComplete, false);
  assert.deepEqual(combined.coverage.unmodeledMechanics.map(row => [
    row.mechanic, row.recipientId, row.disposition, row.eventLogIds
  ]), [
    ['Bleed', 'warrior-2', 'unbounded_application_or_refresh_clock', [43]],
    ['Burn', 'warrior-2', 'unbounded_application_or_refresh_clock', [44]],
    ['Judgment Seal', 'warrior-2', 'application_and_source_owned_clock_unresolved', [45]],
    ['Poison', 'warrior-2', 'unbounded_application_or_refresh_clock', [42]]
  ]);
  assert.equal(combined.hiddenStateSet.evidenceRefs.includes('live-response:7001:log:42'), true);
  assert.equal(combined.hiddenStateSet.evidenceRefs.includes('live-response:7001:log:43'), true);
  assert.equal(combined.hiddenStateSet.evidenceRefs.includes('live-response:7001:log:44'), true);
  assert.equal(combined.hiddenStateSet.evidenceRefs.includes('live-response:7001:log:45'), true);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'poisonTurns'), false);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'bleedStacks'), false);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'bleedTurns'), false);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'burnTurns'), false);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'burnDamagePenaltyActive'), false);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'burnActionPending'), false);
  const legalActions = [
    { actionId: 'slash', actorId: 'paladin-1', skill: { name: 'Slash' }, kind: 'atk', targetId: 'rogue-1' },
    { actionId: 'guard', actorId: 'paladin-1', skill: { name: 'Guard' }, kind: 'atk', targetId: 'paladin-1' }
  ];
  const ranking = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: combined,
    actorId: 'paladin-1',
    legalActions,
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map((action, index) => ({
        action, decisionScore: index === 0 ? 0.6 : 0.4
      })) };
    }
  });
  assert.equal(ranking.hypothesisSet.scenarioCoverage.complete, true,
    'all emitted Aegis, Poison, Bleed and Burn cross-product worlds remain fully enumerated');
  assert.equal(ranking.hypothesisSet.mechanicCoverage.complete, false);
  assert.equal(ranking.recommendation.status, 'conditional_candidate_with_unmodeled_mechanics');
  assert.equal(ranking.recommendation.candidateHandle, 'candidate:0');
  assert.equal(ranking.recommendation.conditionalModeledScore, 0.6);
  assert.equal(ranking.recommendation.liveSubmissionAuthorized, false);
  assert.equal(ranking.recommendation.mechanicCoverageComplete, false);
  assert.deepEqual(ranking.recommendation.unmodeledMechanics, combined.coverage.unmodeledMechanics);
  assert.equal(Object.hasOwn(ranking.recommendation, 'worstCaseScore'), false,
    'the conditional modeled-world recommendation must not claim global worst-case coverage');
  assert.equal(ranking.rankedCandidates.every(row => row.worstCaseScore === null), true,
    'an incomplete mechanic inventory cannot be reported as a worst-case score');
  assert.equal(ranking.rankedCandidates.every(row => Number.isFinite(row.evaluatedMinimumScore)), true,
    'scores from the independently modeled Aegis, Poison, Bleed and Burn worlds remain available as scoped evidence');
  assert.equal(ranking.liveSubmissionAuthorized, false);
}

// Repeated same-recipient application rows retain the full source event set
// and add one bounded max-duration Poison envelope beside the independent
// Aegis hypotheses. The later, shorter refresh must not replace the earlier
// maximum; the expired branch and unmodeled chronology remain explicit.
{
  const repeatedEvidence = {
    ...eventEvidence,
    cursor: { sinceLogId: 40, lastLogId: 43, status: 'contiguous_response_batch_only' },
    logRows: [
      { logId: 41, kind: 'support', hasDetails: true, hasFormula: true },
      { logId: 42, kind: 'status', hasDetails: true, hasFormula: true },
      { logId: 43, kind: 'status', hasDetails: true, hasFormula: true }
    ],
    effectObservations: [
      { ...poisonObservation, logId: 42 },
      { ...poisonObservation, logId: 43, durationFullTurns: 1 }
    ]
  };
  const aegisOnly = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: { ...repeatedEvidence, effectObservations: [] }
  });
  const repeated = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: repeatedEvidence
  });
  assert.equal(repeated.coverage.hypothesisGroupCount,
    aegisOnly.coverage.hypothesisGroupCount + 1,
    'the independent Aegis hypotheses remain and the repeated Poison recipient adds one grouped envelope');
  assert.equal(repeated.coverage.mechanicCoverageComplete, false);
  assert.ok(repeated.scenarios.some(scenario => {
    const target = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return target.poisonTurns === poisonObservation.durationFullTurns
      && scenario.hypothesisTrace.some(row =>
        row.evidenceRefs.includes('live-response:7001:log:42')
          && row.evidenceRefs.includes('live-response:7001:log:43'));
  }), 'the active Poison envelope retains both log refs and the maximum applied duration');
  assert.ok(repeated.scenarios.some(scenario => {
    const target = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return target.poisonTurns === 0
      && scenario.hypothesisTrace.some(row =>
        row.evidenceRefs.includes('live-response:7001:log:42')
          && row.evidenceRefs.includes('live-response:7001:log:43'));
  }), 'the expired Poison alternative retains both source event refs');
  assert.deepEqual(repeated.coverage.unmodeledMechanics[0].eventLogIds, [42, 43],
    'both application rows remain visible as unmodeled clock/refresh chronology');
}

// Repeated Burn observations add one bounded upper-envelope group while
// retaining the expired, one-turn-consumed and independent penalty-latch
// alternatives. The latest row is shorter, so selecting its duration would
// incorrectly erase the earlier maximum.
{
  const repeatedBurnEvidence = {
    ...burnEvidence,
    cursor: { sinceLogId: 40, lastLogId: 44, status: 'contiguous_response_batch_only' },
    logRows: [43, 44].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [
      { ...burnObservation, logId: 43, durationFullTurns: 2 },
      { ...burnObservation, logId: 44, durationFullTurns: 1 }
    ]
  };
  const repeatedBurn = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: repeatedBurnEvidence
  });
  assert.equal(repeatedBurn.coverage.hypothesisGroupCount, 1);
  assert.equal(repeatedBurn.coverage.generatedScenarioCount, 5);
  assert.equal(repeatedBurn.coverage.optionCoverageComplete, true);
  assert.equal(repeatedBurn.coverage.mechanicCoverageComplete, false);
  assert.deepEqual(repeatedBurn.scenarios.map(scenario => ({
    option: scenario.hypothesisTrace[0].optionId,
    burnTurns: scenario.initialState.find(unit => unit.id === 'warrior-2').burnTurns,
    penalty: scenario.initialState.find(unit => unit.id === 'warrior-2').burnDamagePenaltyActive,
    pending: scenario.initialState.find(unit => unit.id === 'warrior-2').burnActionPending,
    evidenceRefs: scenario.hypothesisTrace[0].evidenceRefs
  })), [
    { option: 'expired-before-decision-cursor', burnTurns: 0, penalty: false, pending: false,
      evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
    { option: 'active-at-max-observed-application-duration', burnTurns: 2, penalty: true, pending: false,
      evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
    { option: 'one-recipient-owner-turn-already-consumed', burnTurns: 1, penalty: true, pending: false,
      evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
    { option: 'final-action-penalty-pending', burnTurns: 1, penalty: true, pending: true,
      evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
    { option: 'outgoing-penalty-cleansed-clock-remains', burnTurns: 2, penalty: false, pending: false,
      evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] }
  ], 'repeated Burn rows preserve both source refs and use the max duration across the event set');
  assert.deepEqual(repeatedBurn.coverage.unmodeledMechanics.map(row => [
    row.mechanic, row.recipientId, row.disposition, row.eventLogIds, row.evidenceRefs
  ]), [[
    'Burn', 'warrior-2', 'unbounded_application_or_refresh_clock', [43, 44],
    ['live-response:7001:log:43', 'live-response:7001:log:44']
  ]], 'repeated Burn rows remain source-bound while lifecycle chronology stays unresolved');
}

'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const effects = require('../src/core/effects.js');
const {
  buildLiveMechanicsHypothesisSet,
  createLiveMechanicsHypothesisSession
} = require('../src/strategy/live_mechanics_hypothesis_provider.js');
const LiveHypothesisDecision = require('../src/strategy/live_hypothesis_decision.js');
const { skillBook } = require('../src/core/skill_rules.js');
const AegisRecipientSets = require('../src/actions/aegis_recipient_sets_shared.js');

const roster = [
  { id: 'paladin-1', side: 'ally', position: 1, hp: 100, alive: true },
  {
    id: 'warrior-2', side: 'ally', position: 2, hp: 70, alive: true,
    sourceFieldStates: {
      poisonTurns: 'absent', poisoned: 'absent',
      bleedStacks: 'absent', bleedTurns: 'absent',
      burnTurns: 'absent', burnDamagePenaltyActive: 'absent', burnActionPending: 'absent'
    },
    frostfireEffectsFieldState: 'absent',
    effects: [], effectsFieldPresent: false, effectsFieldState: 'missing'
  },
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

// Exercise the materializer with multiple independent option groups, multiple
// state patches, and deduplicated unmodeled-event evidence. This is deliberately
// separate from the provider-derived baseline above so the iterator-poison test
// reaches every bounded materialization branch deterministically.
const expandedMaterializerInput = {
  matchId: 7001,
  turnNo: 4,
  actorId: 'paladin-1',
  baselineState: structuredClone(roster),
  sourceCursor: structuredClone(eventEvidence.cursor),
  hypothesisGroups: [
    {
      id: 'poison-clock-sensitivity',
      rationale: 'Compare the only two bounded Poison clock states while source fields are explicitly absent.',
      evidenceRefs: ['fixture://status/poison/clock'],
      options: [
        {
          id: 'poison-inactive',
          assumption: 'No active Poison clock is present in this simulator alternative.',
          evidenceClass: 'simulator_assumption',
          evidenceRefs: ['fixture://status/poison/inactive'],
          patches: [{ unitId: 'warrior-2', path: ['poisonTurns'], op: 'set', value: 0 }]
        },
        {
          id: 'poison-active-two-turns',
          assumption: 'A two-turn Poison clock is active in this simulator alternative.',
          evidenceClass: 'simulator_assumption',
          evidenceRefs: ['fixture://status/poison/active'],
          patches: [{ unitId: 'warrior-2', path: ['poisonTurns'], op: 'set', value: 2 }]
        }
      ]
    },
    {
      id: 'bleed-stack-sensitivity',
      rationale: 'Compare an expired Bleed tuple with one bounded active stack tuple while source fields are absent.',
      evidenceRefs: ['fixture://status/bleed/clock'],
      options: [
        {
          id: 'bleed-expired',
          assumption: 'Bleed is expired in this simulator alternative.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'warrior-2',
            path: ['bleedStacks', 'bleedTurns'],
            op: 'set',
            value: { bleedStacks: 0, bleedTurns: 0 }
          }]
        },
        {
          id: 'bleed-active-one-stack',
          assumption: 'Bleed has one active stack and two owner turns in this simulator alternative.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'warrior-2',
            path: ['bleedStacks', 'bleedTurns'],
            op: 'set',
            value: { bleedStacks: 1, bleedTurns: 2 }
          }]
        }
      ]
    }
  ],
  unmodeledMechanics: [{
    mechanic: 'Frostfire',
    recipientId: 'rogue-1',
    sourceActorId: 'paladin-1',
    disposition: 'application_total_damage_and_current_loadout_unresolved',
    rationale: 'The response records a candidate Frostfire event but does not establish total damage or current-loadout rate.',
    eventLogIds: [42, 41, 42],
    evidenceRefs: ['fixture://status/frostfire/z', 'fixture://status/frostfire/a', 'fixture://status/frostfire/z']
  }],
  maxScenarioCount: 8
};
const expandedSet = LiveHypothesisDecision.buildLiveHypothesisSet(expandedMaterializerInput);
assert.equal(expandedSet.coverage.hypothesisGroupCount, 2);
assert.equal(expandedSet.coverage.generatedScenarioCount, 4);
assert.equal(expandedSet.coverage.optionCoverageComplete, true);
assert.equal(expandedSet.coverage.mechanicCoverageComplete, false);
assert.deepEqual(expandedSet.coverage.unmodeledMechanics[0].eventLogIds, [41, 42]);
assert.deepEqual(expandedSet.coverage.unmodeledMechanics[0].evidenceRefs,
  ['fixture://status/frostfire/a', 'fixture://status/frostfire/z']);
assert.deepEqual(expandedSet.hiddenStateSet.evidenceRefs, [
  'fixture://status/bleed/clock',
  'fixture://status/frostfire/a',
  'fixture://status/frostfire/z',
  'fixture://status/poison/clock',
  'fixture://status/poison/active',
  'fixture://status/poison/inactive'
].sort());

// Live mechanics are evaluated after userscript installation. A page that
// poisons its Array iterator must not interrupt the maintained hypothesis path.
{
  const originalIteratorDescriptor = Object.getOwnPropertyDescriptor(
    Array.prototype, Symbol.iterator);
  let iteratorCalls = 0;
  let poisonedResult;
  let poisonedExpandedResult;
  let failure = null;
  Object.defineProperty(Array.prototype, Symbol.iterator, {
    configurable: true, enumerable: false, writable: true,
    value() {
      iteratorCalls += 1;
      throw new Error('live mechanics provider invoked the page Array iterator');
    }
  });
  try {
    poisonedResult = buildLiveMechanicsHypothesisSet(input);
    poisonedExpandedResult = LiveHypothesisDecision.buildLiveHypothesisSet(expandedMaterializerInput);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Array.prototype, Symbol.iterator, originalIteratorDescriptor);
  }
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    originalIteratorDescriptor,
    'the poisoned Array iterator is restored with its exact original descriptor'
  );
  assert.equal(failure, null,
    'live mechanics hypothesis construction completes with the page iterator poisoned');
  assert.equal(iteratorCalls, 0,
    'live mechanics hypothesis construction does not dispatch Array.prototype[Symbol.iterator]');
  assert.deepEqual(poisonedResult, set,
    'iterator-independent execution preserves the provider hypothesis result');
  assert.deepEqual(poisonedExpandedResult, expandedSet,
    'the multi-group, multi-patch, unmodeled-evidence materializer remains identical under iterator poisoning');
}
// A caller-owned source-row Proxy cannot replace the descriptor membership
// check after reflection, nor make an accessor-backed log identity disappear
// from the contiguous source batch.
{
  const savedHasOwnDescriptor = Object.getOwnPropertyDescriptor(
    Object.prototype, 'hasOwnProperty'
  );
  const savedGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const savedDefineProperty = Object.defineProperty;
  let accessorCalls = 0;
  let poisonedHasOwnCalls = 0;
  const sourceRow = {};
  savedDefineProperty(sourceRow, 'logId', {
    get() {
      accessorCalls += 1;
      return 41;
    },
    enumerable: true,
    configurable: true
  });
  const hostileRow = new Proxy(sourceRow, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'logId') {
        savedDefineProperty(Object.prototype, 'hasOwnProperty', {
          ...savedHasOwnDescriptor,
          value() {
            poisonedHasOwnCalls += 1;
            return true;
          }
        });
      }
      return savedGetOwnPropertyDescriptor(target, key);
    }
  });
  let result = 'not-run';
  let thrown = null;
  try {
    result = buildLiveMechanicsHypothesisSet({
      ...input,
      eventEvidence: {
        ...input.eventEvidence,
        logRows: [hostileRow]
      }
    });
  } catch (error) {
    thrown = error;
  } finally {
    savedDefineProperty(Object.prototype, 'hasOwnProperty', savedHasOwnDescriptor);
  }
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty'),
    savedHasOwnDescriptor,
    'the poisoned hasOwnProperty descriptor is restored exactly'
  );
  assert.equal(thrown, null,
    'an unreadable source row is withheld rather than leaking an implementation error');
  assert.equal(result, null,
    'an accessor-backed source log identity invalidates the batch instead of being silently dropped');
  assert.equal(accessorCalls, 0,
    'the accessor-backed log identity is never invoked');
  assert.equal(poisonedHasOwnCalls, 0,
    'the provider never dispatches through the Proxy-poisoned hasOwnProperty replacement');
}

assert.equal(set.schema, 'veyra.live_mechanics_hypothesis_set.v1');
assert.equal(set.hiddenStateSet.complete, false);
assert.equal(set.coverage.hypothesisGroupCount, 2);
assert.equal(set.coverage.generatedScenarioCount, 6);
assert.equal(set.scenarios.every(row => row.syntheticOnly === false && row.hypothesisOnly), true);
assert.deepEqual(set.scenarios.map(row => row.initialState.find(unit => unit.id === 'warrior-2').aegisProtections
  .map(link => link.actionsRemaining)),
[[], [], [1], [1], [2], [2]]);
assert.equal(set.scenarios.every(row => row.initialState.find(unit => unit.id === 'warrior-2')
  .aegisProtections.every(link => link.protectorId === 'paladin-1')), true);

assert.equal(set.coverage.mechanicCoverageComplete, true,
  'the event actor has no distinct living Paladin who could protect another unprojected recipient, so actor/enemy scaffolds do not create a false whole-roster uncertainty');
assert.equal(set.coverage.unmodeledMechanics.some(row =>
  row.mechanic === 'Aegis Intervention'
    && row.targetScope === 'global'
    && row.disposition === 'whole_roster_aegis_ledgers_not_projected'), false,
'no global recipient uncertainty is recorded when no distinct living same-side Paladin can protect an unprojected recipient');
assert.equal(set.scenarios.every(scenario =>
  scenario.initialState.every(unit => Array.isArray(unit.aegisProtections))),
true,
'every emitted Aegis event world must contain a structurally explicit full-roster ledger');
assert.equal(roster.every(unit =>
  !Object.prototype.hasOwnProperty.call(unit, 'aegisProtections')), true,
'scenario scaffolding must never mutate the live R244 baseline');

// The observed Aegis event anchors the match, but ledgers for other allies are
// still unknown. The provider now enumerates a bounded candidate-domain
// alternative for a second living ally protected by another known Paladin.
// This is not a source claim: all emitted worlds remain simulator assumptions
// and whole-roster ledger/duration/overlap coverage remains incomplete.
{
  const expandedRoster = [
    {
      id: 'paladin-1', side: 'ally', position: 1, hp: 100, alive: true,
      slotVacant: false, class: 'Paladin'
    },
    {
      id: 'warrior-2', side: 'ally', position: 2, hp: 70, alive: true,
      slotVacant: false, class: 'Warrior'
    },
    {
      id: 'paladin-3', side: 'ally', position: 3, hp: 95, alive: true,
      slotVacant: false, class: 'Paladin'
    },
    {
      id: 'warrior-4', side: 'ally', position: 4, hp: 80, alive: true,
      slotVacant: false, class: 'Warrior'
    },
    {
      id: 'rogue-1', side: 'enemy', position: 1, hp: 90, alive: true,
      slotVacant: false, class: 'Assassin'
    }
  ];
  const expandedMap = {
    'paladin-1': 'ally:1',
    'warrior-2': 'ally:2',
    'paladin-3': 'ally:3',
    'warrior-4': 'ally:4',
    'rogue-1': 'enemy:1'
  };
  const expandedInput = {
    ...input,
    currentRoster: expandedRoster,
    nativeIdToBattleKey: expandedMap
  };
  const expandedAegis = buildLiveMechanicsHypothesisSet(expandedInput);
  assert.equal(expandedAegis.coverage.hypothesisGroupCount, 3,
    'observed duration, other-recipient ledger and overkill policy remain distinct coherent groups');
  assert.equal(expandedAegis.coverage.generatedScenarioCount, 12,
    'the complete 3×2×2 product is enumerated without truncation');
  assert.equal(expandedAegis.coverage.optionCoverageComplete, true);
  assert.equal(expandedAegis.coverage.mechanicCoverageComplete, false);
  const recipientSets = expandedAegis.scenarios.map(scenario => {
    const actor = scenario.initialState.find(unit => unit.id === 'paladin-1');
    const sets = AegisRecipientSets.listAegisRecipientSets(scenario.initialState, actor);
    assert.equal(scenario.initialState.every(unit =>
      Object.prototype.hasOwnProperty.call(unit, 'aegisProtections')
        && Array.isArray(unit.aegisProtections)), true,
    'the strict R423 enumerator receives an own-data ledger for every non-vacant row');
    return sets.map(ids => ids.slice().sort().join('|'));
  });
  assert.ok(recipientSets.some(sets => sets.includes('paladin-3|warrior-2')
      && sets.includes('paladin-3|warrior-4')),
    'the no-foreign-protection alternative retains both eligible allies in pair candidates');
  assert.ok(recipientSets.some(sets => !sets.some(ids => ids.split('|').includes('warrior-4'))),
    'a foreign-protector alternative removes only the protected recipient from the candidate domain');
  assert.ok(expandedAegis.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Aegis Intervention'
      && row.disposition === 'whole_roster_aegis_ledgers_not_projected'),
  'the candidate domain is not promoted to source-complete or fully modeled');
  assert.equal(expandedRoster.every(unit =>
    !Object.prototype.hasOwnProperty.call(unit, 'aegisProtections')), true,
  'hypothesis ledger patches never mutate the current-response roster');
}

// observedProtectorActions is derived only by the stateful session across
// contiguous cursors; it is not an R246 source field. A caller-supplied value
// on an ordinary recognized row must not collapse the duration alternatives.
const forgedObservedActionsEvidence = structuredClone(eventEvidence);
forgedObservedActionsEvidence.supportObservations =
  eventEvidence.supportObservations.map(row => ({
    ...row,
    observedProtectorActions: 2
  }));
const forgedObservedActionsSet = buildLiveMechanicsHypothesisSet({
  ...input,
  eventEvidence: forgedObservedActionsEvidence
});
assert.equal(forgedObservedActionsSet.coverage.hypothesisGroupCount, 2);
assert.equal(forgedObservedActionsSet.coverage.generatedScenarioCount, 6,
  'an ordinary R246 row cannot use a forged action count to erase the Aegis duration or independent allocation group');
const forgedObservedDurations = [...new Set(forgedObservedActionsSet.scenarios.map(scenario =>
  scenario.initialState.find(unit => unit.id === 'warrior-2').aegisProtections
    .map(link => link.actionsRemaining).join(',')
))].sort();
assert.deepEqual(forgedObservedDurations, ['', '1', '2'],
  'ordinary source rows retain all unconsumed, one-action and two-action duration alternatives');

// A session must persist only the descriptor-validated identity snapshot. The
// caller's nested Proxies report valid own-data descriptors but return a
// different cursor, participant pair and skill through ordinary [[Get]].
{
  let rowGetCalls = 0;
  let actorGetCalls = 0;
  let targetGetCalls = 0;
  let skillGetCalls = 0;
  const actor = new Proxy({ key: 'ally:1', side: 'ally' }, {
    get(target, property, receiver) {
      if (property === 'key') {
        actorGetCalls += 1;
        return 'ally:3';
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const target = new Proxy({ key: 'ally:2', side: 'ally' }, {
    get(target, property, receiver) {
      if (property === 'key') {
        targetGetCalls += 1;
        return 'ally:3';
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const skill = new Proxy({ name: 'Aegis Intervention' }, {
    get(target, property, receiver) {
      if (property === 'name') {
        skillGetCalls += 1;
        return 'Blessed Recovery';
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const observedRow = new Proxy({
    logId: 41, actor, target, skill,
    temporalScope: 'event_outcome_raw_detail_requires_type_specific_projection',
    formulaFieldsPresent: ['applied', 'effect']
  }, {
    get(target, property, receiver) {
      if (['logId', 'actor', 'target', 'skill'].includes(property)) {
        rowGetCalls += 1;
        if (property === 'logId') return 42;
        if (property === 'actor') return new Proxy({ key: 'ally:3', side: 'ally' }, {});
        if (property === 'target') return new Proxy({ key: 'ally:3', side: 'ally' }, {});
        if (property === 'skill') return { name: 'Blessed Recovery' };
      }
      return Reflect.get(target, property, receiver);
    }
  });
  const captured = [];
  const session = createLiveMechanicsHypothesisSession({
    decisionModule: {
      buildLiveHypothesisSet(options) {
        captured.push(options);
        return LiveHypothesisDecision.buildLiveHypothesisSet(options);
      }
    }
  });
  const result = session({
    ...input,
    eventEvidence: { ...eventEvidence, supportObservations: [observedRow] }
  });
  assert.equal(result.coverage.generatedScenarioCount, 6,
    'the validated Aegis observation still produces the complete conditional world set');
  assert.equal(session.getStatus().activeRecipientCount, 1);
  assert.equal(rowGetCalls + actorGetCalls + targetGetCalls + skillGetCalls, 0,
    'the original observation and nested fields must never be read through ordinary [[Get]]');
  assert.equal(captured.length, 1);
  const persistedGroup = captured[0].hypothesisGroups.find(group =>
    group.id === 'aegis-recipient-warrior-2-41');
  assert.ok(persistedGroup,
    'the session must retain the descriptor-validated protector/recipient pair');
  assert.deepEqual(persistedGroup.evidenceRefs, ['live-response:7001:log:41'],
    'the session must retain the log cursor accepted by descriptor validation');
  assert.equal(persistedGroup.options.every(option =>
    option.patches.filter(patch => patch.unitId === 'warrior-2').length === 1), true,
  'each duration option must retain exactly one event-specific patch for the recipient mapped from the validated target key');
  assert.equal(persistedGroup.options.every(option =>
    option.patches.filter(patch => patch.unitId !== 'warrior-2').every(patch =>
      patch.path.length === 1 && patch.path[0] === 'aegisProtections'
        && patch.op === 'set' && Array.isArray(patch.value) && patch.value.length === 0)), true,
  'the complete-world scaffolding may add only empty own-data ledgers to non-recipient rows');
  const retainedProtection = persistedGroup.options.find(option =>
    option.id === 'protector-action-duration-1').patches[0].value[0];
  assert.equal(retainedProtection.protectorId, 'paladin-1',
    'the session must retain the protector mapped from the validated actor key');

  // A second contiguous response must consume the retained relation, not
  // revisit the original caller-owned proxy graph or silently replace its
  // protector, recipient or event cursor.
  const nextResponse = session({
    ...input,
    eventEvidence: {
      ...eventEvidence,
      cursor: {
        sinceLogId: 41,
        lastLogId: 42,
        status: 'contiguous_response_batch_only'
      },
      logRows: [],
      attackObservations: [],
      supportObservations: [],
      effectObservations: []
    }
  });
  assert.equal(nextResponse.coverage.generatedScenarioCount, 6,
    'the next contiguous response retains both allocation and lifecycle alternatives');
  assert.equal(session.getStatus().activeRecipientCount, 1,
    'the session retains the validated Aegis protector/recipient relation across responses');
  assert.equal(captured.length, 2,
    'the next response reaches the decision builder with the retained validated relation');
  const nextGroup = captured[1].hypothesisGroups.find(group =>
    group.id === 'aegis-recipient-warrior-2-41');
  assert.ok(nextGroup,
    'the next response must retain the exact validated recipient/event identity');
  assert.deepEqual(nextGroup.evidenceRefs, ['live-response:7001:log:41'],
    'the retained event cursor must remain the originally validated log ID');
  assert.equal(nextGroup.options.every(option =>
    option.patches.filter(patch => patch.unitId === 'warrior-2').length === 1), true,
  'each retained duration option must keep exactly one event-specific patch for the validated recipient');
  assert.equal(nextGroup.options.every(option =>
    option.patches.filter(patch => patch.unitId !== 'warrior-2').every(patch =>
      patch.path.length === 1 && patch.path[0] === 'aegisProtections'
        && patch.op === 'set' && Array.isArray(patch.value) && patch.value.length === 0)), true,
  'the retained whole-roster scaffolding may add only empty own-data ledgers to non-recipient rows');
  const nextProtection = nextGroup.options.find(option =>
    option.id === 'protector-action-duration-1').patches[0].value[0];
  assert.equal(nextProtection.protectorId, 'paladin-1',
    'the retained protector must remain the descriptor-validated actor');
  assert.equal(rowGetCalls + actorGetCalls + targetGetCalls + skillGetCalls, 0,
    'neither response may execute ordinary getters on the original observation graph');

}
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
assert.deepEqual(aegisLedgers, [[], [], [[1, false]], [[1, false]], [[2, true]], [[2, true]]]);
const extendedAegisRecipient = effects.makeCombatant({
  ...set.scenarios[4].initialState.find(unit => unit.id === 'warrior-2'),
  maxHP: 100
});
const extendedAegisWorld = [extendedAegisRecipient];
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
assert.equal(sameProtectorRefresh.coverage.hypothesisGroupCount, 2,
  'a same-protector refresh retains one recipient group');
assert.equal(sameProtectorRefresh.coverage.generatedScenarioCount, 6,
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

// Once a support row is recognized as Aegis Intervention, invalid identity
// must invalidate the whole event set. A valid first event cannot hide a later
// row with an unresolved participant while other hypotheses remain available.
{
  const invalidIdentityCases = [
    { name: 'coerced string log id', mutate: row => { row.logId = '42'; } },
    { name: 'missing actor key', mutate: row => { delete row.actor.key; } },
    { name: 'missing target key', mutate: row => { delete row.target.key; } },
    { name: 'unmapped actor key', mutate: row => { row.actor.key = 'ally:5'; } },
    { name: 'unmapped target key', mutate: row => { row.target.key = 'ally:5'; } },
    {
      name: 'mapped protector missing from roster',
      mapping: map => { map['absent-protector'] = 'ally:5'; },
      mutate: row => { row.actor.key = 'ally:5'; }
    },
    {
      name: 'mapped recipient missing from roster',
      mapping: map => { map['absent-recipient'] = 'ally:6'; },
      mutate: row => { row.target.key = 'ally:6'; }
    },
    {
      name: 'mapped opposite-side protector',
      addRoster: [{ id: 'enemy-protector', side: 'enemy', hp: 90, alive: true }],
      mapping: map => { map['enemy-protector'] = 'ally:5'; },
      mutate: row => { row.actor.key = 'ally:5'; }
    },
    {
      name: 'mapped opposite-side recipient',
      addRoster: [{ id: 'enemy-recipient', side: 'enemy', hp: 90, alive: true }],
      mapping: map => { map['enemy-recipient'] = 'ally:5'; },
      mutate: row => { row.target.key = 'ally:5'; }
    },
    {
      name: 'nonliving mapped protector',
      addRoster: [{ id: 'dead-protector', side: 'ally', hp: 0, alive: false }],
      mapping: map => { map['dead-protector'] = 'ally:5'; },
      mutate: row => { row.actor.key = 'ally:5'; }
    },
    {
      name: 'nonliving mapped recipient',
      addRoster: [{ id: 'dead-recipient', side: 'ally', hp: 0, alive: false }],
      mapping: map => { map['dead-recipient'] = 'ally:5'; },
      mutate: row => { row.target.key = 'ally:5'; }
    },
    { name: 'same actor and recipient', mutate: row => { row.target.key = 'ally:1'; } },
    { name: 'invalid actor side', mutate: row => { row.actor.side = 'neutral'; } },
    { name: 'invalid target side', mutate: row => { row.target.side = 'neutral'; } },
    { name: 'missing actor side', mutate: row => { delete row.actor.side; } },
    { name: 'missing target side', mutate: row => { delete row.target.side; } },
    {
      name: 'inherited actor side',
      mutate: row => {
        delete row.actor.side;
        Object.setPrototypeOf(row.actor, { side: 'ally' });
      }
    },
    { name: 'opposite-side target label', mutate: row => { row.target.side = 'enemy'; } },
    {
      name: 'non-finite mapped protector HP',
      addRoster: [{ id: 'invalid-hp-protector', side: 'ally', hp: NaN, alive: true }],
      mapping: map => { map['invalid-hp-protector'] = 'ally:5'; },
      mutate: row => { row.actor.key = 'ally:5'; }
    },
    {
      name: 'non-positive mapped recipient HP',
      addRoster: [{ id: 'zero-hp-recipient', side: 'ally', hp: 0, alive: true }],
      mapping: map => { map['zero-hp-recipient'] = 'ally:6'; },
      mutate: row => { row.target.key = 'ally:6'; }
    },
    { name: 'missing source log row', removeLog: true },
    { name: 'non-support source log row', sourceKind: 'status' },
    { name: 'missing support details', sourceDetails: false },
    { name: 'missing support formula', sourceFormula: false },
    { name: 'duplicate support log identity', mutate: row => { row.logId = 41; } },
    { name: 'log outside current cursor', mutate: row => { row.logId = 43; } }
  ];

  for (const testCase of invalidIdentityCases) {
    const evidence = structuredClone(eventEvidence);
    const currentRoster = structuredClone(input.currentRoster);
    const mapping = { ...nativeIdToBattleKey, ...(testCase.mapEntries || {}) };
    if (testCase.addRoster) currentRoster.push(...structuredClone(testCase.addRoster));
    if (testCase.mapping) testCase.mapping(mapping);
    evidence.cursor.lastLogId = 42;
    evidence.logRows.push({
      logId: 42,
      kind: testCase.sourceKind || 'support',
      hasDetails: testCase.sourceDetails !== false,
      hasFormula: testCase.sourceFormula !== false
    });
    if (testCase.removeLog) evidence.logRows.pop();

    const validRow = structuredClone(eventEvidence.supportObservations[0]);
    const invalidRow = structuredClone(eventEvidence.supportObservations[0]);
    invalidRow.logId = 42;
    if (testCase.mutate) testCase.mutate(invalidRow);
    evidence.supportObservations = [validRow, invalidRow];

    let builderCalls = 0;
    const decisionModule = {
      buildLiveHypothesisSet(options) {
        builderCalls += 1;
        return LiveHypothesisDecision.buildLiveHypothesisSet(options);
      }
    };
    const result = buildLiveMechanicsHypothesisSet({
      ...input, currentRoster, nativeIdToBattleKey: mapping,
      eventEvidence: evidence, decisionModule
    });
    assert.equal(result, null,
      testCase.name + ': no partial Aegis/Party AP world set may escape');
    assert.equal(builderCalls, 0,
      testCase.name + ': the decision builder must not be called');

    let sessionBuilderCalls = 0;
    const session = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          sessionBuilderCalls += 1;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.throws(() => session({
      ...input, currentRoster, nativeIdToBattleKey: mapping, eventEvidence: evidence
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_event_identity_unresolved',
    testCase.name + ': the stateful session must fail closed on the same invalid event');
    assert.equal(sessionBuilderCalls, 0,
      testCase.name + ': the stateful consumer must not score a partial row set');
  }
}

// An active, source-present link is not overwritten or converted into duration
// alternatives, but its independently unresolved allocation rule still receives
// the two probability-free overkill policies.
const explicitActive = structuredClone(roster);
explicitActive[1].aegisProtections = [{
  protectorId: 'paladin-1',
  actionsRemaining: 1,
  sacredOathExtended: false,
  source: 'Aegis Intervention'
}];
const activeLedgerSet = buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: explicitActive
});
assert.equal(activeLedgerSet.coverage.hypothesisGroupCount, 1,
  'a source-present active matching Aegis link emits only the allocation group');
assert.equal(activeLedgerSet.coverage.generatedScenarioCount, 2);
assert.deepEqual(activeLedgerSet.scenarios.map(scenario =>
  scenario.hypothesisTrace.map(row => row.groupId)),
[['aegis-redirect-overkill-allocation'], ['aegis-redirect-overkill-allocation']],
'no lifecycle duration hypothesis is added when the current ledger is already known');
assert.deepEqual(activeLedgerSet.scenarios.map(scenario =>
  scenario.initialState.find(unit => unit.id === 'warrior-2').aegisProtections),
[explicitActive[1].aegisProtections, explicitActive[1].aegisProtections],
'the exact active source-present ledger is preserved in both allocation worlds');
assert.deepEqual(activeLedgerSet.scenarios.map(scenario =>
  scenario.hypothesisTrace[0].optionId).sort(),
['cap_each_participant_at_available_hp', 'redistribute_overflow_to_other_participant'].sort());
assert.equal(activeLedgerSet.scenarios.every(scenario =>
  scenario.hypothesisTrace[0].evidenceClass === 'simulator_assumption'), true);

const malformedActive = structuredClone(roster);
malformedActive[1].aegisProtections = [{
  protectorId: 'paladin-1',
  actionsRemaining: 3,
  sacredOathExtended: false,
  source: 'Aegis Intervention'
}];
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: malformedActive
}), null, 'malformed source-present Aegis links fail closed');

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
  assert.equal(foreignProtectorSession(input).coverage.generatedScenarioCount, 6);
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
  assert.equal(refreshSession(input).coverage.generatedScenarioCount, 6);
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
  }).coverage.generatedScenarioCount, 6);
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
  }).coverage.generatedScenarioCount, 4,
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
  assert.equal(first.coverage.generatedScenarioCount, 6);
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
  assert.equal(unchanged.coverage.generatedScenarioCount, 6,
    'another ally acting does not consume the logged protector-owned action clock');

  function assertRetainedActionCoverageFailure(batch, label) {
    let builderCalls = 0;
    const guardedSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          builderCalls += 1;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    guardedSession(input);
    assert.throws(() => guardedSession({
      ...input, turnNo: 5, eventEvidence: batch
    }), error => error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      && error.coverageFailure === 'aegis_action_observation_unresolved',
    label + ': incomplete/ambiguous action rows must fail the retained Aegis session closed');
    assert.equal(guardedSession.getStatus().activeRecipientCount, 1,
      label + ': the unresolved relation must remain retained');
    assert.equal(guardedSession.getStatus().lastCursor, 41,
      label + ': the last verified cursor must not advance');
    assert.equal(guardedSession.getStatus().coverageComplete, false);
    assert.equal(guardedSession.getStatus().coverageFailure, 'aegis_action_observation_unresolved');
    assert.equal(builderCalls, 1,
      label + ': no hypothesis builder may run after an unattributed action row');
  }

  // A new Aegis event starts its own action interval. An action before
  // that event cannot consume its clock, and an incomplete pre-event action
  // projection must not make the later relation look unresolved.
  {
    let capturedOptions = null;
    const laterRelationSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          capturedOptions = options;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    const laterAegisBatch = {
      ...structuredClone(eventEvidence),
      turnNo: 4,
      cursor: {
        sinceLogId: 41, lastLogId: 44,
        status: 'contiguous_response_batch_only'
      },
      logRows: [
        { logId: 42, kind: 'attack', hasDetails: true, hasFormula: true },
        { logId: 43, kind: 'attack', hasDetails: true, hasFormula: false },
        { logId: 44, kind: 'support', hasDetails: true, hasFormula: true }
      ],
      attackObservations: [{
        logId: 42,
        actor: { key: 'ally:1', side: 'ally' },
        skill: { name: 'Slash' }
      }],
      supportObservations: [{
        ...eventEvidence.supportObservations[0],
        logId: 44
      }]
    };
    const laterRelation = laterRelationSession({
      ...input,
      eventEvidence: laterAegisBatch
    });
    assert.equal(laterRelation.coverage.generatedScenarioCount, 6,
      'pre-cast action evidence, including an unprojected attack, cannot reduce or invalidate the later Aegis relation');
    assert.equal(laterRelationSession.getStatus().lastCursor, 44,
      'the verified cursor advances after the new relation interval reconciles');
    const laterDurationGroup = capturedOptions.hypothesisGroups.find(group =>
      group.id === 'aegis-recipient-warrior-2-44');
    assert.ok(laterDurationGroup, 'the later Aegis event must retain its own event cursor');
    assert.deepEqual(laterDurationGroup.options.map(option => option.id), [
      'no-active-protection-at-current-cursor',
      'protector-action-duration-1',
      'protector-action-duration-2'
    ], 'an action before this Aegis event must not consume its duration clock');
  }

  // Two recognized Aegis casts can share a batch with an unattributed
  // attack between them. The first recipient's source-present empty ledger
  // supersedes its lifecycle clock; the pre-second-cast attack is outside the
  // later recipient's interval and must not suppress that later relation.
  {
    const twoCastRoster = structuredClone(roster);
    twoCastRoster[1].aegisProtections = [];
    twoCastRoster.push({
      id: 'warrior-3', side: 'ally', position: 3, hp: 80, alive: true
    });
    const twoCastMapping = {
      ...nativeIdToBattleKey,
      'warrior-3': 'ally:3'
    };
    let twoCastBuilderCalls = 0;
    let twoCastOptions = null;
    const twoCastSession = createLiveMechanicsHypothesisSession({
      decisionModule: {
        buildLiveHypothesisSet(options) {
          twoCastBuilderCalls += 1;
          twoCastOptions = options;
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    const firstCast = {
      ...eventEvidence.supportObservations[0],
      logId: 41
    };
    const secondCast = {
      ...eventEvidence.supportObservations[0],
      logId: 43,
      target: { key: 'ally:3', side: 'ally' }
    };
    const twoCastEvidence = {
      ...eventEvidence,
      cursor: {
        sinceLogId: 40, lastLogId: 43,
        status: 'contiguous_response_batch_only'
      },
      logRows: [
        { logId: 41, kind: 'support', hasDetails: true, hasFormula: true },
        { logId: 42, kind: 'attack', hasDetails: true, hasFormula: false },
        { logId: 43, kind: 'support', hasDetails: true, hasFormula: true }
      ],
      attackObservations: [],
      supportObservations: [firstCast, secondCast]
    };
    const twoCastSet = twoCastSession({
      ...input,
      currentRoster: twoCastRoster,
      nativeIdToBattleKey: twoCastMapping,
      eventEvidence: twoCastEvidence
    });
    assert.equal(twoCastBuilderCalls, 1);
    assert.equal(twoCastSet.coverage.hypothesisGroupCount, 2);
    assert.equal(twoCastSet.coverage.generatedScenarioCount, 6,
      'the pre-second-cast unattributed attack must not suppress the later recipient interval');
    const groupIds = twoCastOptions.hypothesisGroups.map(group => group.id);
    assert.ok(groupIds.includes('aegis-recipient-warrior-3-43'),
      'the second cast creates the later recipient relation');
    assert.equal(groupIds.includes('aegis-recipient-warrior-2-41'), false,
      'the first cast is superseded by its source-present empty protection ledger');
    assert.equal(twoCastSet.scenarios.every(scenario =>
      scenario.initialState.find(unit => unit.id === 'warrior-2').aegisProtections.length === 0), true,
    'an explicit empty ledger stays empty and does not create an active relation');
  }

  const conflictingBatch = structuredClone(otherActorBatch);
  conflictingBatch.attackObservations = [{
    logId: 42, actor: { key: 'ally:1', side: 'ally' }, skill: { name: 'Slash' }
  }];
  conflictingBatch.supportObservations = [{
    logId: 42, actor: { key: 'ally:2', side: 'ally' }, target: { key: 'ally:1', side: 'ally' },
    skill: { name: 'Blessed Recovery' }
  }];
  assertRetainedActionCoverageFailure(conflictingBatch,
    'two different actor/skill observations for one action log ID');

  const formulaLessAttackBatch = {
    ...otherActorBatch,
    logRows: [{ logId: 42, kind: 'attack', hasDetails: true, hasFormula: false }],
    attackObservations: [],
    supportObservations: []
  };
  assertRetainedActionCoverageFailure(formulaLessAttackBatch,
    'an attack log with details but no formula/attack observation');

  const contradictoryAttackProjection = {
    ...formulaLessAttackBatch,
    attackObservations: [{
      logId: 42,
      actor: { key: 'ally:1', side: 'ally' },
      skill: { name: 'Slash' }
    }]
  };
  assertRetainedActionCoverageFailure(contradictoryAttackProjection,
    'a synthesized attack observation contradicting the source hasFormula=false flag');

  // R246 groups support-family subtypes under one typed support-observation
  // collection; the source log retains the original subtype. A formula-less
  // heal with an attributable actor and skill is still countable.
  const healActionSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  healActionSession(input);
  const attributedHealBatch = {
    ...otherActorBatch,
    logRows: [{ logId: 42, kind: 'heal', hasDetails: true, hasFormula: false }],
    attackObservations: [],
    supportObservations: [{
      logId: 42,
      actor: { key: 'ally:1', side: 'ally' },
      target: { key: 'ally:2', side: 'ally' },
      skill: { name: 'Blessed Recovery' }
    }]
  };
  const afterAttributedHeal = healActionSession({
    ...input, turnNo: 5, eventEvidence: attributedHealBatch
  });
  assert.equal(afterAttributedHeal.coverage.generatedScenarioCount, 4,
    'an attributed R246 heal subkind counts as a protector action even when its formula is absent');

  const noDetailsSupportBatch = {
    ...otherActorBatch,
    logRows: [{ logId: 42, kind: 'support', hasDetails: false, hasFormula: false }],
    attackObservations: [],
    supportObservations: [{
      logId: 42, actor: { key: 'ally:1', side: 'ally' },
      target: { key: 'ally:2', side: 'ally' }, skill: { name: 'Blessed Recovery' }
    }]
  };
  assertRetainedActionCoverageFailure(noDetailsSupportBatch,
    'a synthetic support projection without source details');

  const incompleteSupportBatch = {
    ...otherActorBatch,
    logRows: [{ logId: 42, kind: 'support', hasDetails: true, hasFormula: true }],
    attackObservations: [],
    supportObservations: [{
      logId: 42, actor: null, target: null, skill: { name: null }
    }]
  };
  assertRetainedActionCoverageFailure(incompleteSupportBatch,
    'a support observation with nullable actor and skill identity');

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
  assert.equal(afterProtectorAction.coverage.generatedScenarioCount, 4,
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
    assert.equal(spanSession(input).coverage.generatedScenarioCount, 6);
    assert.equal(spanSession({
      ...input, turnNo: 5, eventEvidence: otherActorBatch
    }).coverage.generatedScenarioCount, 6,
    'another actor-owned action does not advance the protector clock');
    assert.equal(spanSession({
      ...input, turnNo: 6, eventEvidence: protectorActionBatch
    }).coverage.generatedScenarioCount, 4,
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
  assert.equal(restart.coverage.generatedScenarioCount, 6);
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
    assert.equal(evidenceSession(input).coverage.generatedScenarioCount, 6);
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
    assert.equal(evidenceSession(input).coverage.generatedScenarioCount, 6,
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
    assert.equal(mappingSession(input).coverage.generatedScenarioCount, 6);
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
    assert.equal(mappingSession(input).coverage.generatedScenarioCount, 6);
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


// The current event projection proves Poison/Bleed/Burn status rows were
// applied or refreshed. A Judgment Seal attack/skill row is weaker evidence:
// it is only a candidate application event and does not prove the modifier landed
// or establish its source-owned clock / applier-death expiry behavior.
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
  durationFullTurns: 2,
  durationFullTurnsSource: {
    status: 'single_field', field: 'duration_full_turns', fieldState: 'number_positive',
    fieldStates: { duration_full_turns: 'number_positive', duration_turns: 'absent' }
  },
  temporalScope: 'event_application_or_refresh_requires_lifecycle_reducer'
};
const bleedObservation = {
  ...poisonObservation,
  logId: 42,
  effect: 'Bleed'
};
const burnObservation = {
  ...poisonObservation,
  logId: 43,
  effect: 'Burn'
};
const judgmentSealAttackObservation = {
  matchId: 7001,
  logId: 44,
  source: 'pvp_battle_state.php',
  observationKind: 'attack_exchange_formula_snapshot',
  actor: { unitKey: 'enemy:1', side: 'enemy' },
  target: { unitKey: 'ally:2', side: 'ally' },
  skill: { name: 'Judgment Seal' },
  formulaFieldsPresent: ['damage', 'skill'],
  temporalScope: 'this_exchange_only'
};
const poisonEvidence = {
  ...eventEvidence,
  logRows: [{ logId: 41, kind: 'status', hasDetails: true, hasFormula: true }],
  supportObservations: [],
  effectObservations: [poisonObservation]
};
const bleedEvidence = {
  ...eventEvidence,
  cursor: { ...eventEvidence.cursor, lastLogId: 42 },
  logRows: [{ logId: 42, kind: 'status', hasDetails: true, hasFormula: true }],
  supportObservations: [],
  effectObservations: [bleedObservation]
};
const burnEvidence = {
  ...eventEvidence,
  cursor: { ...eventEvidence.cursor, lastLogId: 43 },
  logRows: [{ logId: 43, kind: 'status', hasDetails: true, hasFormula: true }],
  supportObservations: [],
  effectObservations: [burnObservation]
};
const judgmentSealEvidence = {
  ...eventEvidence,
  cursor: { ...eventEvidence.cursor, lastLogId: 45 },
  logRows: [44, 45].map(logId => ({
    logId, kind: 'attack', hasDetails: true, hasFormula: true
  })),
  supportObservations: [],
  effectObservations: [],
  attackObservations: [
    judgmentSealAttackObservation,
    { ...judgmentSealAttackObservation, logId: 45 }
  ]
};
// Bound status-event source actors can be confirmed defeated at the current
// response cursor. Keep death cleanup distinct from natural expiry and active
// persistence, and only specialize a group when its complete event set has one
// unique, verified-dead applier.
{
  const defeatedApplierRoster = structuredClone(input.currentRoster);
  const defeatedApplier = defeatedApplierRoster.find(unit => unit.id === 'rogue-1');
  defeatedApplier.alive = false;
  defeatedApplier.hp = 0;
  defeatedApplier.sourceFieldStates = {
    alive: 'boolean_false',
    hp: 'number_zero'
  };

  const cases = [
    {
      mechanic: 'Poison',
      evidence: poisonEvidence,
      options: [
        'inactive-or-cleared-after-applier-death',
        'active-persists-after-applier-death'
      ]
    },
    {
      mechanic: 'Bleed',
      evidence: bleedEvidence,
      options: [
        'inactive-or-cleared-after-applier-death',
        'active-1-stack-persists-after-applier-death',
        'active-2-stack-persists-after-applier-death',
        'active-3-stack-persists-after-applier-death'
      ]
    },
    {
      mechanic: 'Burn',
      evidence: burnEvidence,
      options: [
        'inactive-or-cleared-after-applier-death',
        'active-persists-after-applier-death',
        'one-recipient-owner-turn-consumed-and-persists-after-applier-death',
        'final-action-penalty-pending-after-applier-death',
        'outgoing-penalty-cleansed-clock-persists-after-applier-death'
      ]
    }
  ];

  for (const entry of cases) {
    const result = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: structuredClone(defeatedApplierRoster),
      eventEvidence: entry.evidence
    });
    assert.equal(result.coverage.hypothesisGroupCount, 1,
      entry.mechanic + ' keeps one lifecycle group for a unique defeated applier');
    assert.deepEqual(result.scenarios.map(scenario => scenario.hypothesisTrace[0].optionId),
      entry.options,
      entry.mechanic + ' distinguishes inactive/death-cleanup from active persistence after applier defeat');
    assert.equal(result.hiddenStateSet.probabilitiesAssigned, false,
      entry.mechanic + ' death alternatives remain unweighted');
    assert.equal(result.coverage.mechanicCoverageComplete, false,
      entry.mechanic + ' death alternatives do not promote source or lifecycle coverage');
    assert.ok(result.coverage.unmodeledMechanics.some(row =>
      row.mechanic === entry.mechanic
      && row.sourceActorId === 'rogue-1'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'applier_death_cleanup_unresolved'),
    entry.mechanic + ' retains the defeated-applier cleanup gap as unmodeled evidence');
    assert.match(result.scenarios[0].hypothesisTrace[0].assumption,
      /defeated|defeat|applier/i,
      entry.mechanic + ' scenario trace identifies the applier-death assumption');
    assert.match(result.scenarios[0].hypothesisTrace[0].assumption,
      /sole source applier|source applier.*defeated/i,
      entry.mechanic + ' scenario assumption identifies its single defeated applier');
  }
  assert.equal(input.currentRoster.find(unit => unit.id === 'rogue-1').alive, true,
    'defeated-applier status worlds must not mutate the source roster');

  const incompleteDeathRoster = structuredClone(defeatedApplierRoster);
  incompleteDeathRoster.find(unit => unit.id === 'rogue-1').sourceFieldStates = {
    alive: 'boolean_false',
    hp: 'number_positive'
  };
  const unverifiedDeath = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: incompleteDeathRoster,
    eventEvidence: poisonEvidence
  });
  assert.deepEqual(unverifiedDeath.scenarios.map(scenario => scenario.hypothesisTrace[0].optionId), [
    'expired-before-decision-cursor',
    'active-at-applied-duration'
  ], 'contradictory applier life provenance must not create a death-cleanup interpretation');

  const mixedApplierRoster = structuredClone(defeatedApplierRoster);
  mixedApplierRoster.push({
    id: 'rogue-2', side: 'enemy', position: 2, hp: 80, alive: true,
    sourceFieldStates: { alive: 'boolean_true', hp: 'number_positive' }
  });
  const mixedEvidence = {
    ...poisonEvidence,
    cursor: { ...poisonEvidence.cursor, lastLogId: 42 },
    logRows: [41, 42].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [
      poisonObservation,
      { ...poisonObservation, logId: 42, actor: { key: 'enemy:2', side: 'enemy' } }
    ]
  };
  const mixedAppliers = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: mixedApplierRoster,
    nativeIdToBattleKey: {
      ...input.nativeIdToBattleKey,
      'rogue-2': 'enemy:2'
    },
    eventEvidence: mixedEvidence
  });
  assert.deepEqual(mixedAppliers.scenarios.map(scenario => scenario.hypothesisTrace[0].optionId), [
    'expired-before-decision-cursor',
    'active-at-max-observed-application-duration'
  ], 'mixed source actors must not be collapsed into one defeated-applier lifecycle rule');
}

// The maintained Effects/Engine owner-end transition consumes the fresh
// skip latch during the caster's own action, leaving one active action for
// the opposing response; the next caster owner-end expires the aura;
{
  const caster = effects.makeCombatant({
    id: 'taunt-engine-caster',
    side: 'enemy',
    hp: 90,
    maxHP: 100
  });
  effects.applyTaunt(caster, { source: 'Taunt', turns: 1 });
  assert.deepEqual([
    caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
  ], [1, true, 'Taunt'], 'casting Taunt begins with the protected fresh-action latch');
  effects.advanceOwnerTurn(caster);
  assert.deepEqual([
    caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
  ], [1, false, 'Taunt'], 'the caster owner-end consumes the latch but preserves the opposing response');
  effects.advanceOwnerTurn(caster);
  assert.deepEqual([
    caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
  ], [0, false, null], 'the next caster owner-end expires the one-action aura');
}

// Rampage Howl shares the caster-owned Taunt lifecycle. Its resource phase
// selects one or two actions, but the fresh latch and subsequent owner-end
// transitions are the same Engine transition in either form.
for (const turns of [1, 2]) {
  const caster = effects.makeCombatant({
    id: 'rampage-howl-engine-caster-' + turns,
    side: 'enemy',
    hp: 90,
    maxHP: 100
  });
  effects.applyTaunt(caster, { source: 'Rampage Howl', turns });
  assert.deepEqual([
    caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
  ], [turns, true, 'Rampage Howl'],
  'Rampage Howl application records the requested Engine-owned duration and fresh latch');
  effects.advanceOwnerTurn(caster);
  assert.deepEqual([
    caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
  ], [turns, false, 'Rampage Howl'],
  'the casting owner-end consumes the fresh latch without shortening the opposing response');
  let remaining = turns;
  while (remaining > 0) {
    effects.advanceOwnerTurn(caster);
    remaining -= 1;
    assert.deepEqual([
      caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
    ], [remaining, false, remaining > 0 ? 'Rampage Howl' : null],
    'Rampage Howl expires only after the selected number of subsequent caster owner-end transitions');
  }
}

const tauntObservation = {
  ...poisonObservation,
  logId: 47,
  kind: 'passive',
  effect: 'Taunt',
  skill: { id: 'taunt', name: 'Taunt', cost: 0 },
  durationFullTurns: null,
  durationFullTurnsSource: {
    status: 'absent', field: null, fieldState: null,
    fieldStates: { duration_full_turns: 'absent', duration_turns: 'absent' }
  }
};
const tauntEvidence = {
  ...eventEvidence,
  cursor: { ...eventEvidence.cursor, lastLogId: 47 },
  logRows: [{ logId: 47, kind: 'passive', hasDetails: true, hasFormula: true }],
  supportObservations: [],
  effectObservations: [tauntObservation]
};
// When the R246 status/passive source row itself names Rampage Howl,
// preserve that exact skill identity and produce both Engine duration worlds.
// The R246 contract is nested own-data skill { id, name, cost }, not a
// synthetic top-level boolean discriminator.
const rampageHowlStatusObservation = {
  ...tauntObservation,
  skill: { id: 'rampage_howl', name: 'Rampage Howl', cost: 50 },
  logId: 48
};
const rampageHowlStatusEvidence = {
  ...tauntEvidence,
  cursor: { ...tauntEvidence.cursor, lastLogId: 48 },
  logRows: [{ logId: 48, kind: 'passive', hasDetails: true, hasFormula: true }],
  effectObservations: [rampageHowlStatusObservation]
};
const tauntCasterRoster = structuredClone(roster);
const tauntCaster = tauntCasterRoster.find(unit => unit.id === 'rogue-1');
tauntCaster.sourceFieldStates = {
  alive: 'boolean_true',
  hp: 'number_positive',
  tauntTurnsRemaining: 'absent',
  tauntSkipNextOwnerEnd: 'absent',
  tauntSource: 'absent'
};
const tauntInput = { ...input, currentRoster: tauntCasterRoster };
const rampageHowlStatusOnly = buildLiveMechanicsHypothesisSet({
  ...tauntInput, eventEvidence: rampageHowlStatusEvidence
});
assert.equal(rampageHowlStatusOnly.coverage.hypothesisGroupCount, 1);
assert.equal(rampageHowlStatusOnly.coverage.generatedScenarioCount, 5);
assert.deepEqual(rampageHowlStatusOnly.scenarios.map(scenario => [
  scenario.hypothesisTrace[0].optionId,
  scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
  scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd,
  scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
]), [
  ['not-applied-or-expired-before-decision', 0, false, null],
  ['active-caster-owned-base-rampage-howl-fresh-latch', 1, true, 'Rampage Howl'],
  ['active-caster-owned-rampage-howl-one-action-remains', 1, false, 'Rampage Howl'],
  ['active-caster-owned-empowered-rampage-howl-fresh-latch', 2, true, 'Rampage Howl'],
  ['active-caster-owned-empowered-rampage-howl-after-first-owner-end', 2, false, 'Rampage Howl']
], 'Rampage Howl keeps each reachable duration/latch tuple as a separate unweighted world');


const tauntOnly = buildLiveMechanicsHypothesisSet({ ...tauntInput, eventEvidence: tauntEvidence });
assert.equal(tauntOnly.coverage.hypothesisGroupCount, 1);
assert.equal(tauntOnly.coverage.generatedScenarioCount, 3);
assert.equal(tauntOnly.coverage.mechanicCoverageComplete, false);
assert.equal(tauntOnly.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(tauntOnly.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.sourceActorId, row.recipientId, row.disposition,
  row.eventLogIds, row.evidenceRefs
]), [[
  'Taunt', 'rogue-1', 'warrior-2', 'application_and_taunt_lifecycle_unresolved',
  [47], ['live-response:7001:log:47']
]], 'Taunt application remains unresolved alongside bounded Engine-shaped alternatives');
assert.deepEqual(tauntOnly.scenarios.map(scenario => ({
  option: scenario.hypothesisTrace[0].optionId,
  evidenceClass: scenario.hypothesisTrace[0].evidenceClass,
  casterTuple: [
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
  ]
})), [
  {
    option: 'not-applied-or-expired-before-decision',
    evidenceClass: 'simulator_assumption',
    casterTuple: [0, false, null]
  },
  {
    option: 'active-caster-owned-one-action-taunt-fresh-latch',
    evidenceClass: 'simulator_assumption',
    casterTuple: [1, true, 'Taunt']
  },
  {
    option: 'active-caster-owned-one-action-taunt-after-first-owner-end',
    evidenceClass: 'simulator_assumption',
    casterTuple: [1, false, 'Taunt']
  }
]);
for (const scenario of tauntOnly.scenarios) {
  const tauntLoggedTarget = scenario.initialState.find(unit => unit.id === 'warrior-2');
  for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
    assert.equal(Object.hasOwn(tauntLoggedTarget, field), false,
      'the logged target must not be assigned inferred Taunt aura state: ' + field);
  }
}
assert.equal(tauntOnly.scenarios.every(row => row.syntheticOnly === false && row.hypothesisOnly === true), true);

// Distinct casters own disjoint Taunt tuples. Their same-response candidate
// events must become independent hypothesis groups even when the first event
// is not the response's last log. The existing materializer combines the two
// groups into all four combinations without treating either logged target as
// the aura holder.
{
  const multiCasterRoster = structuredClone(tauntInput.currentRoster);
  multiCasterRoster.push({
    id: 'mage-2', side: 'enemy', position: 2, hp: 84, alive: true,
    sourceFieldStates: {
      alive: 'boolean_true',
      hp: 'number_positive',
      tauntTurnsRemaining: 'absent',
      tauntSkipNextOwnerEnd: 'absent',
      tauntSource: 'absent'
    }
  });
  multiCasterRoster.push({
    id: 'healer-3', side: 'ally', position: 3, hp: 91, alive: true
  });
  const secondCasterEvent = {
    ...tauntObservation,
    logId: 49,
    actor: { key: 'enemy:2', side: 'enemy' },
    target: { key: 'ally:3', side: 'ally' }
  };
  const multiCasterEvidence = {
    ...tauntEvidence,
    cursor: { ...tauntEvidence.cursor, lastLogId: 49 },
    logRows: [
      { logId: 47, kind: 'passive', hasDetails: true, hasFormula: true },
      { logId: 49, kind: 'passive', hasDetails: true, hasFormula: true }
    ],
    effectObservations: [tauntObservation, secondCasterEvent]
  };
  const multiCasterSet = buildLiveMechanicsHypothesisSet({
    ...tauntInput,
    currentRoster: multiCasterRoster,
    nativeIdToBattleKey: {
      ...nativeIdToBattleKey,
      'mage-2': 'enemy:2',
      'healer-3': 'ally:3'
    },
    eventEvidence: multiCasterEvidence
  });
  assert.equal(multiCasterSet.coverage.hypothesisGroupCount, 2);
  assert.equal(multiCasterSet.coverage.generatedScenarioCount, 9);
  assert.equal(multiCasterSet.coverage.theoreticalScenarioCount, 9);
  assert.deepEqual([...new Set(multiCasterSet.scenarios.map(scenario => {
    const rogue = scenario.initialState.find(unit => unit.id === 'rogue-1');
    const mage = scenario.initialState.find(unit => unit.id === 'mage-2');
    return rogue.tauntTurnsRemaining + ':' + rogue.tauntSkipNextOwnerEnd
      + '|' + mage.tauntTurnsRemaining + ':' + mage.tauntSkipNextOwnerEnd;
  }))].sort(), [
    '0:false|0:false',
    '0:false|1:false',
    '0:false|1:true',
    '1:false|0:false',
    '1:false|1:false',
    '1:false|1:true',
    '1:true|0:false',
    '1:true|1:false',
    '1:true|1:true'
  ]);
  assert.ok(multiCasterSet.scenarios.every(scenario =>
    scenario.hypothesisTrace.every(trace => trace.evidenceClass === 'simulator_assumption')));
  for (const scenario of multiCasterSet.scenarios) {
    for (const targetId of ['warrior-2', 'healer-3']) {
      const target = scenario.initialState.find(unit => unit.id === targetId);
      for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
        assert.equal(Object.hasOwn(target, field), false,
          'independent Taunt candidate targets must not receive caster-owned patches: ' + targetId + '.' + field);
      }
    }
  }
}

// Multiple candidates from the same caster are one caster-owned current-state
// question. Their source log IDs establish candidate order, but do not prove
// application or owner-end chronology. Preserve every distinct Engine-shaped
// tuple (inactive, fresh latch, consumed latch) as unweighted alternatives.
{
  const secondSameCasterEvent = {
    ...tauntObservation,
    logId: 50,
    target: { key: 'ally:1', side: 'ally' }
  };
  const repeatedCasterEvidence = {
    ...tauntEvidence,
    cursor: { ...tauntEvidence.cursor, lastLogId: 50 },
    logRows: [
      { logId: 47, kind: 'passive', hasDetails: true, hasFormula: true },
      { logId: 50, kind: 'passive', hasDetails: true, hasFormula: true }
    ],
    effectObservations: [tauntObservation, secondSameCasterEvent]
  };
  const repeatedCasterSet = buildLiveMechanicsHypothesisSet({
    ...tauntInput, eventEvidence: repeatedCasterEvidence
  });
  assert.equal(repeatedCasterSet.coverage.hypothesisGroupCount, 0,
    'multiple candidate events from one caster cannot establish a refresh/replace chronology');
  assert.equal(repeatedCasterSet.coverage.generatedScenarioCount, 1,
    'an ambiguous same-caster chain preserves only the baseline world');
  assert.equal(repeatedCasterSet.coverage.theoreticalScenarioCount, 1);
  assert.equal(repeatedCasterSet.coverage.optionCoverageComplete, true);
  assert.equal(repeatedCasterSet.coverage.mechanicCoverageComplete, false);
  assert.equal(repeatedCasterSet.hiddenStateSet.probabilitiesAssigned, false);
  assert.deepEqual(repeatedCasterSet.scenarios.map(scenario => scenario.hypothesisTrace), [[]],
    'same-caster candidate chains must not emit a guessed Taunt lifecycle group');
  assert.deepEqual([...new Set(repeatedCasterSet.coverage.unmodeledMechanics
    .filter(row => row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1')
    .flatMap(row => row.eventLogIds))].sort(), [47, 50],
  'both candidate event IDs remain identified as unmodeled application evidence');
  for (const scenario of repeatedCasterSet.scenarios) {
    const caster = scenario.initialState.find(unit => unit.id === 'rogue-1');
    assert.equal(caster.tauntSource === 'Taunt', caster.tauntTurnsRemaining > 0);
    const loggedTarget = scenario.initialState.find(unit => unit.id === 'warrior-2');
    for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
      assert.equal(Object.hasOwn(loggedTarget, field), false,
        'same-caster candidates never transfer aura ownership to a logged target: ' + field);
    }
  }
}

// A repeated candidate from one caster must not suppress an independent
// caster. The materializer takes the Cartesian product of the two bounded
// caster-owned groups; all nine worlds remain unweighted and source-linked.
{
  const mixedCasterRoster = structuredClone(tauntInput.currentRoster);
  mixedCasterRoster.push({
    id: 'mage-2', side: 'enemy', position: 2, hp: 84, alive: true,
    sourceFieldStates: {
      alive: 'boolean_true',
      hp: 'number_positive',
      tauntTurnsRemaining: 'absent',
      tauntSkipNextOwnerEnd: 'absent',
      tauntSource: 'absent'
    }
  });
  mixedCasterRoster.push({
    id: 'healer-3', side: 'ally', position: 3, hp: 91, alive: true
  });
  const secondSameCasterEvent = {
    ...tauntObservation,
    logId: 48,
    target: { key: 'ally:1', side: 'ally' }
  };
  const independentCasterEvent = {
    ...tauntObservation,
    logId: 49,
    actor: { key: 'enemy:2', side: 'enemy' },
    target: { key: 'ally:3', side: 'ally' }
  };
  const mixedCasterEvidence = {
    ...tauntEvidence,
    cursor: { ...tauntEvidence.cursor, lastLogId: 49 },
    logRows: [47, 48, 49].map(logId => ({
      logId, kind: 'passive', hasDetails: true, hasFormula: true
    })),
    effectObservations: [
      tauntObservation,
      secondSameCasterEvent,
      independentCasterEvent
    ]
  };
  const mixedCasterSet = buildLiveMechanicsHypothesisSet({
    ...tauntInput,
    currentRoster: mixedCasterRoster,
    nativeIdToBattleKey: {
      ...nativeIdToBattleKey,
      'mage-2': 'enemy:2',
      'healer-3': 'ally:3'
    },
    eventEvidence: mixedCasterEvidence
  });
  assert.equal(mixedCasterSet.coverage.hypothesisGroupCount, 1,
    'the repeated rogue chain is withheld while the independent mage event remains modelled');
  assert.equal(mixedCasterSet.coverage.generatedScenarioCount, 3);
  assert.equal(mixedCasterSet.coverage.theoreticalScenarioCount, 3);
  assert.equal(mixedCasterSet.coverage.optionCoverageComplete, true);
  assert.equal(mixedCasterSet.coverage.mechanicCoverageComplete, false);
  assert.equal(mixedCasterSet.coverage.probabilitiesAssigned, false);
  assert.deepEqual(mixedCasterSet.scenarios.map(scenario => {
    const rogue = scenario.initialState.find(unit => unit.id === 'rogue-1');
    const mage = scenario.initialState.find(unit => unit.id === 'mage-2');
    return {
      rogue: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']
        .map(field => Object.hasOwn(rogue, field)),
      mage: [mage.tauntTurnsRemaining, mage.tauntSkipNextOwnerEnd, mage.tauntSource],
      trace: scenario.hypothesisTrace.map(row => [row.groupId, row.optionId, row.evidenceClass])
    };
  }), [
    {
      rogue: [false, false, false],
      mage: [0, false, null],
      trace: [['taunt-caster-mage-2-log-49', 'not-applied-or-expired-before-decision', 'simulator_assumption']]
    },
    {
      rogue: [false, false, false],
      mage: [1, true, 'Taunt'],
      trace: [['taunt-caster-mage-2-log-49', 'active-caster-owned-one-action-taunt-fresh-latch', 'simulator_assumption']]
    },
    {
      rogue: [false, false, false],
      mage: [1, false, 'Taunt'],
      trace: [['taunt-caster-mage-2-log-49', 'active-caster-owned-one-action-taunt-after-first-owner-end', 'simulator_assumption']]
    }
  ], 'only the independent single-event caster contributes a bounded hypothesis group');
  assert.deepEqual([...new Set(mixedCasterSet.coverage.unmodeledMechanics
    .filter(row => row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1')
    .flatMap(row => row.eventLogIds))].sort(), [47, 48],
  'the repeated caster retains both original unmodeled event references');
  for (const scenario of mixedCasterSet.scenarios) {
    for (const targetId of ['warrior-2', 'healer-3']) {
      const target = scenario.initialState.find(unit => unit.id === targetId);
      for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
        assert.equal(Object.hasOwn(target, field), false,
          'candidate targets remain distinct from both caster-owned tuples: ' + targetId + '.' + field);
      }
    }
  }
}

// A present source-field ledger is a complete typed-knownness contract.
// Missing entries do not mean absent tuple state or known caster life.
for (const missingField of ['alive', 'hp', 'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
  const incompleteRoster = structuredClone(tauntInput.currentRoster);
  delete incompleteRoster.find(unit => unit.id === 'rogue-1').sourceFieldStates[missingField];
  const incomplete = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: incompleteRoster, eventEvidence: tauntEvidence
  });
  assert.equal(incomplete.coverage.hypothesisGroupCount, 0,
    'missing typed source-field evidence must suppress Taunt hypotheses: ' + missingField);
  assert.equal(incomplete.coverage.generatedScenarioCount, 1);
}

// The provider must detach baseline-only diagnostics after Taunt suppression.
// An invalid inherited sidecar is omitted from the materialized roster while
// the candidate event remains visible as unmodeled evidence.
for (const inheritedTag of ['absent', 'number_positive', 'malformed_type']) {
  const inheritedRoster = structuredClone(tauntInput.currentRoster);
  const caster = inheritedRoster.find(unit => unit.id === 'rogue-1');
  const ownStates = caster.sourceFieldStates;
  const inheritedStates = Object.create({ tauntTurnsRemaining: inheritedTag });
  for (const key of Object.keys(ownStates)) {
    if (key === 'tauntTurnsRemaining') continue;
    Object.defineProperty(inheritedStates, key, {
      value: ownStates[key], enumerable: true, configurable: true, writable: true
    });
  }
  caster.sourceFieldStates = inheritedStates;
  const suppressed = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: inheritedRoster, eventEvidence: tauntEvidence
  });
  assert.ok(suppressed, 'an inherited sidecar must not make provider baseline materialization throw');
  assert.equal(suppressed.coverage.hypothesisGroupCount, 0);
  assert.equal(suppressed.coverage.generatedScenarioCount, 1);
  assert.ok(suppressed.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1'
      && row.eventLogIds.includes(47)),
  'the Taunt candidate must remain in unmodeled coverage: ' + inheritedTag);
  const safeCaster = suppressed.scenarios[0].initialState.find(unit => unit.id === 'rogue-1');
  assert.equal(Object.hasOwn(safeCaster, 'sourceFieldStates'), false,
    'the unsafe inherited sidecar must be omitted from the detached baseline');
}

let providerInheritedGetterCalls = 0;
{
  const inheritedRoster = structuredClone(tauntInput.currentRoster);
  const caster = inheritedRoster.find(unit => unit.id === 'rogue-1');
  const ownStates = caster.sourceFieldStates;
  const inheritedPrototype = {};
  Object.defineProperty(inheritedPrototype, 'tauntTurnsRemaining', {
    enumerable: true,
    get() {
      providerInheritedGetterCalls += 1;
      throw new Error('inherited Taunt source-field getter must not execute');
    }
  });
  const inheritedStates = Object.create(inheritedPrototype);
  for (const key of Object.keys(ownStates)) {
    if (key === 'tauntTurnsRemaining') continue;
    Object.defineProperty(inheritedStates, key, {
      value: ownStates[key], enumerable: true, configurable: true, writable: true
    });
  }
  caster.sourceFieldStates = inheritedStates;
  const suppressed = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: inheritedRoster, eventEvidence: tauntEvidence
  });
  assert.ok(suppressed, 'an inherited accessor sidecar must not escape the provider boundary');
  assert.equal(suppressed.coverage.hypothesisGroupCount, 0);
  assert.equal(suppressed.coverage.generatedScenarioCount, 1);
  assert.ok(suppressed.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1'
      && row.eventLogIds.includes(47)));
}
assert.equal(providerInheritedGetterCalls, 0,
  'provider source-field sanitization must never invoke inherited getters');

// An uninspectable Proxy sidecar is a provider-level unknown, not a reason to
// drop the source event or pass the unsafe roster into the direct materializer.
{
  const proxyFailureRoster = structuredClone(tauntInput.currentRoster);
  const caster = proxyFailureRoster.find(unit => unit.id === 'rogue-1');
  let prototypeTrapCalls = 0;
  let propertyReads = 0;
  caster.sourceFieldStates = new Proxy({
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'absent',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  }, {
    get() {
      propertyReads += 1;
      throw new Error('provider must not read Proxy sidecar properties');
    },
    getPrototypeOf() {
      prototypeTrapCalls += 1;
      throw new Error('Proxy source-sidecar prototype is uninspectable');
    }
  });
  const suppressed = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: proxyFailureRoster, eventEvidence: tauntEvidence
  });
  assert.ok(suppressed, 'an uninspectable Proxy sidecar must leave a baseline-only result');
  assert.equal(suppressed.coverage.hypothesisGroupCount, 0);
  assert.equal(suppressed.coverage.generatedScenarioCount, 1);
  assert.ok(suppressed.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1'
      && row.eventLogIds.includes(47)),
  'the source Taunt candidate must remain in unmodeled coverage');
  assert.ok(prototypeTrapCalls > 0, 'the failing Proxy prototype trap must be exercised');
  assert.equal(propertyReads, 0, 'provider sanitization must not read Proxy sidecar properties');
  const safeCaster = suppressed.scenarios[0].initialState.find(unit => unit.id === 'rogue-1');
  assert.equal(Object.hasOwn(safeCaster, 'sourceFieldStates'), false,
    'the uninspectable Proxy sidecar must be omitted from the detached baseline');
}


// Rampage Howl attack/skill observations use the R246 attack snapshot
// identity (actor/target unitKey), not the status-observation key shape. They
// create three unweighted caster-owned worlds because full Rage consumption
// before resource gain is not present in this response contract.
const rampageHowlAttackObservation = {
  matchId: 7001,
  logId: 48,
  source: 'pvp_battle_state.php',
  sourcePath: 'new_logs[id=48].details.formula',
  observationKind: 'attack_exchange_formula_snapshot',
  temporalScope: 'this_exchange_only',
  actor: { unitKey: 'enemy:1', side: 'enemy' },
  target: { unitKey: 'ally:2', side: 'ally' },
  skill: { id: 'rampage_howl', name: 'Rampage Howl', cost: 50 },
  formulaFieldsPresent: ['target_damage_dealt']
};
// The projected skill identity is own-data on both event streams. An
// accessor-backed nested name must never be invoked or guessed as ordinary
// Taunt/Rampage Howl evidence.
{
  let skillNameGetterCalls = 0;
  const hostileSkill = {};
  Object.defineProperty(hostileSkill, 'name', {
    enumerable: true,
    get() {
      skillNameGetterCalls += 1;
      return 'Rampage Howl';
    }
  });
  const hostileStatus = {
    ...rampageHowlStatusObservation,
    skill: hostileSkill
  };
  const statusResult = buildLiveMechanicsHypothesisSet({
    ...tauntInput,
    eventEvidence: {
      ...rampageHowlStatusEvidence,
      effectObservations: [hostileStatus]
    }
  });
  assert.equal(statusResult, null,
    'an accessor-backed R246 status skill name cannot qualify as a typed Taunt event');
  assert.equal(skillNameGetterCalls, 0,
    'status classification must inspect the nested skill name descriptor without invoking it');

  const hostileAttack = {
    ...rampageHowlAttackObservation,
    skill: hostileSkill
  };
  const attackResult = buildLiveMechanicsHypothesisSet({
    ...tauntInput,
    eventEvidence: {
      ...tauntEvidence,
      cursor: { sinceLogId: 47, lastLogId: 48, status: 'contiguous_response_batch_only' },
      logRows: [{ logId: 48, kind: 'attack', hasDetails: true, hasFormula: true }],
      effectObservations: [],
      attackObservations: [hostileAttack]
    }
  });
  assert.equal(attackResult, null,
    'an accessor-backed R246 attack skill name cannot qualify as Rampage Howl');
  assert.equal(skillNameGetterCalls, 0,
    'attack classification must inspect the nested skill name descriptor without invoking it');
}

const rampageHowlEvidence = {
  ...tauntEvidence,
  cursor: { sinceLogId: 47, lastLogId: 48, status: 'contiguous_response_batch_only' },
  logRows: [{ logId: 48, kind: 'attack', hasDetails: true, hasFormula: true }],
  effectObservations: [],
  attackObservations: [rampageHowlAttackObservation]
};
const rampageHowlOnly = buildLiveMechanicsHypothesisSet({
  ...tauntInput, eventEvidence: rampageHowlEvidence
});
assert.equal(rampageHowlOnly.coverage.hypothesisGroupCount, 1);
assert.equal(rampageHowlOnly.coverage.generatedScenarioCount, 5);
assert.equal(rampageHowlOnly.coverage.optionCoverageComplete, true);
assert.equal(rampageHowlOnly.coverage.mechanicCoverageComplete, false,
  'Rampage Howl application and Rage-consumption state remain conditional');
assert.equal(rampageHowlOnly.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(rampageHowlOnly.scenarios.map(scenario => ({
  option: scenario.hypothesisTrace[0].optionId,
  casterTuple: [
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
  ],
  loggedTargetHasTaunt: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']
    .some(field => Object.hasOwn(
      scenario.initialState.find(unit => unit.id === 'warrior-2'), field))
})), [
  {
    option: 'not-applied-or-expired-before-decision',
    casterTuple: [0, false, null],
    loggedTargetHasTaunt: false
  },
  {
    option: 'active-caster-owned-base-rampage-howl-fresh-latch',
    casterTuple: [1, true, 'Rampage Howl'],
    loggedTargetHasTaunt: false
  },
  {
    option: 'active-caster-owned-rampage-howl-one-action-remains',
    casterTuple: [1, false, 'Rampage Howl'],
    loggedTargetHasTaunt: false
  },
  {
    option: 'active-caster-owned-empowered-rampage-howl-fresh-latch',
    casterTuple: [2, true, 'Rampage Howl'],
    loggedTargetHasTaunt: false
  },
  {
    option: 'active-caster-owned-empowered-rampage-howl-after-first-owner-end',
    casterTuple: [2, false, 'Rampage Howl'],
    loggedTargetHasTaunt: false
  }
]);
// A caller-owned actor/target descriptor trap may mutate page-realm intrinsics
// after the R246 observation is issued. The Rampage Howl path must continue to
// resolve the same three alternatives without dispatching through those globals.
{
  let poisonedNumberCalls = 0;
  let poisonedSafeIntegerCalls = 0;
  let poisonedIncludesCalls = 0;
  let poisonedPushCalls = 0;
  let poisonedMapGetCalls = 0;
  let poisonedMapSetCalls = 0;
  let poisonedMapHasCalls = 0;
  let poisonedStringCalls = 0;
  let poisonedJsonStringifyCalls = 0;
  let descriptorTrapCalls = 0;
  const numberConstructor = Number;
  const mapPrototype = Map.prototype;
  const originalNumberBinding = Object.getOwnPropertyDescriptor(globalThis, 'Number');
  const originalNumberSafeInteger = Object.getOwnPropertyDescriptor(numberConstructor, 'isSafeInteger');
  const originalArrayIncludes = Object.getOwnPropertyDescriptor(Array.prototype, 'includes');
  const originalArrayPush = Object.getOwnPropertyDescriptor(Array.prototype, 'push');
  const originalMapGet = Object.getOwnPropertyDescriptor(mapPrototype, 'get');
  const originalMapSet = Object.getOwnPropertyDescriptor(mapPrototype, 'set');
  const originalMapHas = Object.getOwnPropertyDescriptor(mapPrototype, 'has');
  const originalString = Object.getOwnPropertyDescriptor(globalThis, 'String');
  const originalJsonStringify = Object.getOwnPropertyDescriptor(JSON, 'stringify');
  const poisonPageIntrinsics = () => {
    if (descriptorTrapCalls > 0) return;
    descriptorTrapCalls += 1;
    Object.defineProperty(globalThis, 'Number', {
      ...originalNumberBinding,
      value() {
        poisonedNumberCalls += 1;
        throw new Error('mutable page Number constructor must not be used after participant descriptor callbacks');
      }
    });
    Object.defineProperty(numberConstructor, 'isSafeInteger', {
      ...originalNumberSafeInteger,
      value() {
        poisonedSafeIntegerCalls += 1;
        throw new Error('mutable Number.isSafeInteger must not be used after participant descriptor callbacks');
      }
    });
    Object.defineProperty(Array.prototype, 'includes', {
      ...originalArrayIncludes,
      value() {
        poisonedIncludesCalls += 1;
        throw new Error('mutable Array.prototype.includes must not classify Rampage Howl sides');
      }
    });
    Object.defineProperty(Array.prototype, 'push', {
      ...originalArrayPush,
      value() {
        poisonedPushCalls += 1;
        throw new Error('mutable Array.prototype.push must not append Rampage Howl evidence');
      }
    });
    Object.defineProperty(mapPrototype, 'get', {
      ...originalMapGet,
      value() {
        poisonedMapGetCalls += 1;
        throw new Error('mutable Map.prototype.get must not rebind Rampage Howl participants');
      }
    });
    Object.defineProperty(mapPrototype, 'set', {
      ...originalMapSet,
      value() {
        poisonedMapSetCalls += 1;
        throw new Error('mutable Map.prototype.set must not alter Rampage Howl grouping');
      }
    });
    Object.defineProperty(mapPrototype, 'has', {
      ...originalMapHas,
      value() {
        poisonedMapHasCalls += 1;
        throw new Error('mutable Map.prototype.has must not alter Rampage Howl identity checks');
      }
    });
    Object.defineProperty(globalThis, 'String', {
      ...originalString,
      value() {
        poisonedStringCalls += 1;
        throw new Error('mutable global String must not construct Rampage Howl evidence refs');
      }
    });
    Object.defineProperty(JSON, 'stringify', {
      ...originalJsonStringify,
      value() {
        poisonedJsonStringifyCalls += 1;
        throw new Error('mutable JSON.stringify must not group Rampage Howl evidence');
      }
    });
  };
  const hostileActor = new Proxy({ ...rampageHowlAttackObservation.actor }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'unitKey') poisonPageIntrinsics();
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const hostileTarget = new Proxy({ ...rampageHowlAttackObservation.target }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'unitKey') poisonPageIntrinsics();
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let result;
  try {
    result = buildLiveMechanicsHypothesisSet({
      ...tauntInput,
      eventEvidence: {
        ...rampageHowlEvidence,
        attackObservations: [{
          ...rampageHowlAttackObservation,
          actor: hostileActor,
          target: hostileTarget
        }]
      }
    });
  } finally {
    Object.defineProperty(globalThis, 'Number', originalNumberBinding);
    Object.defineProperty(numberConstructor, 'isSafeInteger', originalNumberSafeInteger);
    Object.defineProperty(Array.prototype, 'includes', originalArrayIncludes);
    Object.defineProperty(Array.prototype, 'push', originalArrayPush);
    Object.defineProperty(mapPrototype, 'get', originalMapGet);
    Object.defineProperty(mapPrototype, 'set', originalMapSet);
    Object.defineProperty(mapPrototype, 'has', originalMapHas);
    Object.defineProperty(globalThis, 'String', originalString);
    Object.defineProperty(JSON, 'stringify', originalJsonStringify);
  }
  assert.ok(descriptorTrapCalls > 0, 'the caller-owned participant descriptor traps must execute');
  assert.equal(poisonedNumberCalls, 0, 'Rampage Howl must use the captured Number constructor');
  assert.equal(poisonedSafeIntegerCalls, 0, 'Rampage Howl must use the captured safe-integer predicate');
  assert.equal(poisonedIncludesCalls, 0, 'Rampage Howl must not dispatch through mutable Array.prototype.includes');
  assert.equal(poisonedPushCalls, 0, 'Rampage Howl must not dispatch through mutable Array.prototype.push');
  assert.equal(poisonedMapGetCalls, 0, 'Rampage Howl must use captured Map.prototype.get');
  assert.equal(poisonedMapSetCalls, 0, 'Rampage Howl must use captured Map.prototype.set');
  assert.equal(poisonedMapHasCalls, 0, 'Rampage Howl must use captured Map.prototype.has');
  assert.equal(poisonedStringCalls, 0, 'Rampage Howl must use the captured String constructor');
  assert.equal(poisonedJsonStringifyCalls, 0, 'Rampage Howl must use captured JSON.stringify');
  assert.equal(result?.coverage.hypothesisGroupCount, 1);
  assert.deepEqual(result?.coverage.unmodeledMechanics?.[0]?.evidenceRefs, ['live-response:7001:log:48'],
    'the response evidence reference remains exact while same-realm String/JSON are poisoned');
  assert.equal(result?.coverage.generatedScenarioCount, 5);
  assert.deepEqual(result?.scenarios.map(scenario => [
    scenario.hypothesisTrace[0].optionId,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd
  ]), [
    ['not-applied-or-expired-before-decision', 0, false],
    ['active-caster-owned-base-rampage-howl-fresh-latch', 1, true],
    ['active-caster-owned-rampage-howl-one-action-remains', 1, false],
    ['active-caster-owned-empowered-rampage-howl-fresh-latch', 2, true],
    ['active-caster-owned-empowered-rampage-howl-after-first-owner-end', 2, false]
  ], 'hostile page intrinsics must not alter the five distinct unweighted Rampage Howl duration/latch tuples');
}

// A first candidate's descriptor trap may poison Map#get before the next row
// begins. The second row must still be processed and retained as a multi-event
// Taunt blocker rather than crashing on an ambient Map lookup.
{
  const mapPrototype = Map.prototype;
  const originalMapGet = Object.getOwnPropertyDescriptor(mapPrototype, 'get');
  let poisonedMapGetCalls = 0;
  let descriptorTrapCalls = 0;
  const hostileActor = new Proxy({ ...rampageHowlAttackObservation.actor }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'unitKey' && descriptorTrapCalls === 0) {
        descriptorTrapCalls += 1;
        Object.defineProperty(mapPrototype, 'get', {
          ...originalMapGet,
          value() {
            poisonedMapGetCalls += 1;
            throw new Error('second Rampage candidate must use captured Map.prototype.get');
          }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let result;
  try {
    result = buildLiveMechanicsHypothesisSet({
      ...tauntInput,
      eventEvidence: {
        ...rampageHowlEvidence,
        cursor: { sinceLogId: 47, lastLogId: 49, status: 'contiguous_response_batch_only' },
        logRows: [
          { logId: 48, kind: 'attack', hasDetails: true, hasFormula: true },
          { logId: 49, kind: 'attack', hasDetails: true, hasFormula: true }
        ],
        attackObservations: [
          { ...rampageHowlAttackObservation, actor: hostileActor },
          { ...rampageHowlAttackObservation, logId: 49 }
        ]
      }
    });
  } finally {
    Object.defineProperty(mapPrototype, 'get', originalMapGet);
  }
  assert.equal(descriptorTrapCalls, 1, 'the first event must poison Map#get after it begins');
  assert.equal(poisonedMapGetCalls, 0,
    'both event iterations and unmodeled grouping must use captured Map#get');
  assert.equal(result?.coverage.hypothesisGroupCount, 0,
    'multiple same-response candidate events remain unmodeled, not one selected world');
  assert.equal(result?.coverage.generatedScenarioCount, 1);
  const grouped = result?.coverage.unmodeledMechanics.find(row =>
    row.mechanic === 'Taunt' && row.sourceActorId === 'rogue-1' && row.recipientId === 'warrior-2');
  assert.deepEqual(grouped?.eventLogIds, [48, 49],
    'the multi-event blocker retains both exact response event cursors');
  assert.deepEqual(grouped?.evidenceRefs, [
    'live-response:7001:log:48',
    'live-response:7001:log:49'
  ], 'both response-bound evidence references remain exact');
}

assert.deepEqual(rampageHowlOnly.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.sourceActorId, row.recipientId, row.disposition,
  row.eventLogIds, row.evidenceRefs
]), [[
  'Taunt', 'rogue-1', 'warrior-2', 'application_and_taunt_lifecycle_unresolved',
  [48], ['live-response:7001:log:48']
]], 'the skill candidate remains attached to its source actor and logged target without proving application');

// A same-response Rampage Howl candidate before a later unrelated log
// remains a bounded hypothesis. Response-array position cannot prove that a
// caster action consumed the aura; inactive/expired, base and empowered
// remaining-clock alternatives stay explicit rather than choosing one duration.
const staleRampageHowl = buildLiveMechanicsHypothesisSet({
  ...tauntInput,
  eventEvidence: {
    ...rampageHowlEvidence,
    cursor: { sinceLogId: 47, lastLogId: 49, status: 'contiguous_response_batch_only' },
    logRows: [
      { logId: 48, kind: 'attack', hasDetails: true, hasFormula: true },
      { logId: 49, kind: 'other', hasDetails: true, hasFormula: true }
    ]
  }
});
assert.equal(staleRampageHowl.coverage.hypothesisGroupCount, 1);
assert.equal(staleRampageHowl.coverage.generatedScenarioCount, 5);
assert.deepEqual(staleRampageHowl.scenarios.map(scenario => [
  scenario.hypothesisTrace[0].optionId,
  scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
  scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
]), [
  ['not-applied-or-expired-before-decision', 0, null],
  ['active-caster-owned-base-rampage-howl-fresh-latch', 1, 'Rampage Howl'],
  ['active-caster-owned-rampage-howl-one-action-remains', 1, 'Rampage Howl'],
  ['active-caster-owned-empowered-rampage-howl-fresh-latch', 2, 'Rampage Howl'],
  ['active-caster-owned-empowered-rampage-howl-after-first-owner-end', 2, 'Rampage Howl']
]);
assert.deepEqual(staleRampageHowl.coverage.unmodeledMechanics[0].eventLogIds, [48]);

// Repeated candidate skills cannot collapse into one guessed refresh/resource
// phase or choose one event's source-owned owner-action clock.
const repeatedRampageHowlEvidence = {
  ...rampageHowlEvidence,
  cursor: { sinceLogId: 47, lastLogId: 49, status: 'contiguous_response_batch_only' },
  logRows: [48, 49].map(logId => ({
    logId, kind: 'attack', hasDetails: true, hasFormula: true
  })),
  attackObservations: [
    rampageHowlAttackObservation,
    { ...rampageHowlAttackObservation, logId: 49 }
  ]
};
const repeatedRampageHowl = buildLiveMechanicsHypothesisSet({
  ...tauntInput, eventEvidence: repeatedRampageHowlEvidence
});
assert.equal(repeatedRampageHowl.coverage.hypothesisGroupCount, 0);
assert.equal(repeatedRampageHowl.coverage.generatedScenarioCount, 1);
assert.deepEqual(repeatedRampageHowl.coverage.unmodeledMechanics[0].eventLogIds, [48, 49]);

// The skill name cannot rescue a wrong response binding or mismatched roster
// sides/participants.
assert.equal(buildLiveMechanicsHypothesisSet({
  ...tauntInput,
  eventEvidence: {
    ...rampageHowlEvidence,
    attackObservations: [{
      ...rampageHowlAttackObservation,
      matchId: 7002
    }]
  }
}), null);
assert.equal(buildLiveMechanicsHypothesisSet({
  ...tauntInput,
  eventEvidence: {
    ...rampageHowlEvidence,
    attackObservations: [{
      ...rampageHowlAttackObservation,
      target: { unitKey: 'enemy:1', side: 'enemy' }
    }]
  }
}), null);

// Null-prototype own-data sidecars are a valid representation; prototype
// inheritance is not.
{
  const nullPrototypeRoster = structuredClone(tauntInput.currentRoster);
  const caster = nullPrototypeRoster.find(unit => unit.id === 'rogue-1');
  caster.sourceFieldStates = Object.assign(Object.create(null), {
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'absent',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  });
  const result = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: nullPrototypeRoster, eventEvidence: tauntEvidence
  });
  assert.equal(result.coverage.hypothesisGroupCount, 1);
  assert.equal(result.coverage.generatedScenarioCount, 3);
}

// Inherited or accessor-backed source-sidecar tags never prove absence.
{
  const inheritedRoster = structuredClone(tauntInput.currentRoster);
  const inheritedCaster = inheritedRoster.find(unit => unit.id === 'rogue-1');
  inheritedCaster.sourceFieldStates = Object.assign(
    Object.create({ tauntTurnsRemaining: 'absent' }),
    {
      alive: 'boolean_true', hp: 'number_positive',
      tauntSkipNextOwnerEnd: 'absent', tauntSource: 'absent'
    }
  );
  const inherited = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: inheritedRoster, eventEvidence: tauntEvidence
  });
  assert.equal(inherited.coverage.hypothesisGroupCount, 0);
  assert.equal(inherited.coverage.generatedScenarioCount, 1);

  let accessorCalls = 0;
  const accessorRoster = structuredClone(tauntInput.currentRoster);
  const accessorCaster = accessorRoster.find(unit => unit.id === 'rogue-1');
  const accessorTags = {
    alive: 'boolean_true', hp: 'number_positive',
    tauntSkipNextOwnerEnd: 'absent', tauntSource: 'absent'
  };
  Object.defineProperty(accessorTags, 'tauntTurnsRemaining', {
    enumerable: true,
    configurable: true,
    get() { accessorCalls += 1; throw new Error('Taunt source sidecar getter must not execute'); }
  });
  accessorCaster.sourceFieldStates = accessorTags;
  const accessor = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: accessorRoster, eventEvidence: tauntEvidence
  });
  assert.equal(accessor.coverage.hypothesisGroupCount, 0);
  assert.equal(accessor.coverage.generatedScenarioCount, 1);
  assert.equal(accessorCalls, 0);
}

// The Taunt decision path captures reflection primitives before touching a
// source-owned sidecar Proxy. A descriptor trap may replace page globals, but
// must not replace the operations used by the model.
{
  const proxyRoster = structuredClone(tauntInput.currentRoster);
  const proxyCaster = proxyRoster.find(unit => unit.id === 'rogue-1');
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor');
  const originalGetPrototypeOf = Object.getOwnPropertyDescriptor(Object, 'getPrototypeOf');
  const originalArrayIsArray = Object.getOwnPropertyDescriptor(Array, 'isArray');
  const originalNumberIsFinite = Object.getOwnPropertyDescriptor(Number, 'isFinite');
  const nativeReflectGetOwnPropertyDescriptor = Reflect.getOwnPropertyDescriptor;
  let poisonedCalls = 0;
  let poisoned = false;
  const poison = () => {
    poisonedCalls += 1;
    throw new Error('mutable page reflection intrinsic must not be called');
  };
  const proxyTags = new Proxy({ ...proxyCaster.sourceFieldStates,
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'absent',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  }, {
    getPrototypeOf(target) {
      if (!poisoned) {
        poisoned = true;
        Object.defineProperty(Object, 'getOwnPropertyDescriptor', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Object, 'getPrototypeOf', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Array, 'isArray', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Number, 'isFinite', {
          configurable: true, writable: true, value: poison
        });
      }
      return Object.prototype;
    },
    getOwnPropertyDescriptor(target, key) {
      if (!poisoned) {
        poisoned = true;
        Object.defineProperty(Object, 'getOwnPropertyDescriptor', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Object, 'getPrototypeOf', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Array, 'isArray', {
          configurable: true, writable: true, value: poison
        });
        Object.defineProperty(Number, 'isFinite', {
          configurable: true, writable: true, value: poison
        });
      }
      return nativeReflectGetOwnPropertyDescriptor(target, key);
    }
  });
  proxyCaster.sourceFieldStates = proxyTags;
  let result;
  try {
    result = buildLiveMechanicsHypothesisSet({
      ...tauntInput, currentRoster: proxyRoster, eventEvidence: tauntEvidence
    });
  } finally {
    Object.defineProperty(Object, 'getOwnPropertyDescriptor', originalGetOwnPropertyDescriptor);
    assert.equal(Object.getOwnPropertyDescriptor, originalGetOwnPropertyDescriptor.value,
      'the original descriptor primitive must be restored before subsequent provider contracts run');
    Object.defineProperty(Object, 'getPrototypeOf', originalGetPrototypeOf);
    Object.defineProperty(Array, 'isArray', originalArrayIsArray);
    Object.defineProperty(Number, 'isFinite', originalNumberIsFinite);
  }
  assert.equal(poisoned, true);
  assert.equal(poisonedCalls, 0);
  assert.equal(result.coverage.hypothesisGroupCount, 1);
  assert.equal(result.coverage.generatedScenarioCount, 3);
}

// Multiple Taunt events can represent refreshes or a consumed owner-action
// boundary. Do not invent one current clock from that sequence.
{
  const repeatedTauntEvidence = {
    ...tauntEvidence,
    cursor: { ...tauntEvidence.cursor, lastLogId: 48 },
    // Unique, ordered, contiguous source rows are required for the event join.
    // The two Taunt observations must not duplicate log 47 in the indexed batch.
    logRows: Array.from({ length: 8 }, (_, index) => ({
      logId: 41 + index,
      kind: index >= 6 ? 'passive' : 'other',
      hasDetails: true,
      hasFormula: true
    })),
    effectObservations: [tauntObservation, { ...tauntObservation, logId: 48 }]
  };
  assert.deepEqual(repeatedTauntEvidence.logRows.map(row => row.logId),
    [41, 42, 43, 44, 45, 46, 47, 48],
    'repeated Taunt rows must join unique contiguous source identities in order');
  const repeated = buildLiveMechanicsHypothesisSet({ ...tauntInput, eventEvidence: repeatedTauntEvidence });
  assert.equal(repeated.coverage.hypothesisGroupCount, 0);
  assert.equal(repeated.coverage.generatedScenarioCount, 1);
  assert.equal(repeated.coverage.unmodeledMechanics[0].eventLogIds.length, 2);
}

// A Taunt event before the final response cursor retains inactive/expired
// and active caster-owned alternatives. The later response row does not prove
// that this caster took another owner action or consumed the Taunt clock.
{
  const staleTauntEvidence = {
    ...tauntEvidence,
    cursor: { ...tauntEvidence.cursor, lastLogId: 48 },
    logRows: Array.from({ length: 8 }, (_, index) => ({
      logId: 41 + index,
      kind: index === 6 ? 'passive' : 'other',
      hasDetails: true,
      hasFormula: true
    }))
  };
  assert.deepEqual(staleTauntEvidence.logRows.map(row => row.logId),
    [41, 42, 43, 44, 45, 46, 47, 48]);
  const stale = buildLiveMechanicsHypothesisSet({
    ...tauntInput, eventEvidence: staleTauntEvidence
  });
  assert.ok(stale, 'a valid earlier Taunt event remains visible as bounded alternatives');
  assert.equal(stale.coverage.hypothesisGroupCount, 1);
  assert.equal(stale.coverage.generatedScenarioCount, 3);
  assert.deepEqual(stale.scenarios.map(scenario => [
    scenario.hypothesisTrace[0].optionId,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntTurnsRemaining,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSkipNextOwnerEnd,
    scenario.initialState.find(unit => unit.id === 'rogue-1').tauntSource
  ]), [
    ['not-applied-or-expired-before-decision', 0, false, null],
    ['active-caster-owned-one-action-taunt-fresh-latch', 1, true, 'Taunt'],
    ['active-caster-owned-one-action-taunt-after-first-owner-end', 1, false, 'Taunt']
  ]);
  assert.deepEqual(stale.coverage.unmodeledMechanics[0].eventLogIds, [47]);
}

// Unknown/dead caster life state is not repaired by the Taunt hypothesis.
{
  const deadCasterRoster = structuredClone(roster);
  const deadCaster = deadCasterRoster.find(unit => unit.id === 'rogue-1');
  deadCaster.alive = false;
  deadCaster.hp = 0;
  const deadCasterSet = buildLiveMechanicsHypothesisSet({
    ...tauntInput, currentRoster: deadCasterRoster, eventEvidence: tauntEvidence
  });
  assert.equal(deadCasterSet.coverage.hypothesisGroupCount, 0);
  assert.equal(deadCasterSet.coverage.generatedScenarioCount, 1);
}

const observedTauntRoster = structuredClone(tauntInput.currentRoster);
const observedTauntCaster = observedTauntRoster.find(unit => unit.id === 'rogue-1');
assert.ok(observedTauntCaster);
Object.assign(observedTauntCaster, {
  tauntTurnsRemaining: 1,
  tauntSkipNextOwnerEnd: false,
  tauntSource: 'Taunt'
});
observedTauntCaster.sourceFieldStates = {
  ...observedTauntCaster.sourceFieldStates,
  tauntTurnsRemaining: 'number_positive',
  tauntSkipNextOwnerEnd: 'boolean_false',
  tauntSource: 'nonempty_string'
};
const tauntWithObservedCasterState = buildLiveMechanicsHypothesisSet({
  ...tauntInput, currentRoster: observedTauntRoster, eventEvidence: tauntEvidence
});
assert.equal(tauntWithObservedCasterState.coverage.hypothesisGroupCount, 0);
assert.equal(tauntWithObservedCasterState.coverage.generatedScenarioCount, 1);
const tauntCasterInWorld = tauntWithObservedCasterState.scenarios[0].initialState
  .find(unit => unit.id === 'rogue-1');
assert.deepEqual([
  tauntCasterInWorld.tauntTurnsRemaining,
  tauntCasterInWorld.tauntSkipNextOwnerEnd,
  tauntCasterInWorld.tauntSource
], [1, false, 'Taunt'],
'R267 must preserve an observed caster-owned Taunt tuple while keeping its event lifecycle unresolved');
const loggedTargetInWorld = tauntWithObservedCasterState.scenarios[0].initialState
  .find(unit => unit.id === 'warrior-2');
for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
  assert.equal(Object.hasOwn(loggedTargetInWorld, field), false,
    'a logged target must not inherit the caster-owned Taunt tuple: ' + field);
}


const poisonOnly = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: poisonEvidence });
assert.equal(poisonOnly.coverage.hypothesisGroupCount, 1);
assert.equal(poisonOnly.coverage.generatedScenarioCount, 2);
assert.equal(poisonOnly.coverage.optionCoverageComplete, true);
assert.equal(poisonOnly.coverage.mechanicCoverageComplete, false,
  'the generated alternatives do not close unknown refresh and owner-turn chronology');
assert.equal(poisonOnly.hiddenStateSet.complete, false);
assert.equal(poisonOnly.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(poisonOnly.scenarios.map(row => ({
  option: row.hypothesisTrace[0].optionId,
  poisonTurns: row.initialState.find(unit => unit.id === 'warrior-2').poisonTurns,
  evidenceClass: row.hypothesisTrace[0].evidenceClass,
  evidenceRefs: row.hypothesisTrace[0].evidenceRefs
})), [
  {
    option: 'expired-before-decision-cursor',
    poisonTurns: 0,
    evidenceClass: 'simulator_assumption',
    evidenceRefs: ['live-response:7001:log:41']
  },
  {
    option: 'active-at-applied-duration',
    poisonTurns: 2,
    evidenceClass: 'simulator_assumption',
    evidenceRefs: ['live-response:7001:log:41']
  }
], 'a single status event with explicitly absent source counters yields bounded expired/active Poison sensitivities');
assert.deepEqual(poisonOnly.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.sourceActorId, row.recipientId, row.eventLogIds
]), [['Poison', 'rogue-1', 'warrior-2', [41]]],
  'the source actor and unresolved lifecycle coverage remain attached to the sensitivity group');
assert.equal(roster[1].poisonTurns, undefined,
  'hypothesis construction must not mutate the source roster');

const bleedOnly = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: bleedEvidence });
assert.equal(bleedOnly.coverage.hypothesisGroupCount, 1);
assert.equal(bleedOnly.coverage.generatedScenarioCount, 4);
assert.equal(bleedOnly.coverage.optionCoverageComplete, true);
assert.equal(bleedOnly.coverage.mechanicCoverageComplete, false);
assert.equal(bleedOnly.hiddenStateSet.complete, false);
assert.equal(bleedOnly.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(bleedOnly.scenarios.map(row => ({
  option: row.hypothesisTrace[0].optionId,
  bleed: [
    row.initialState.find(unit => unit.id === 'warrior-2').bleedStacks,
    row.initialState.find(unit => unit.id === 'warrior-2').bleedTurns
  ],
  evidenceClass: row.hypothesisTrace[0].evidenceClass,
  evidenceRefs: row.hypothesisTrace[0].evidenceRefs
})), [
  { option: 'expired-before-decision-cursor', bleed: [0, 0], evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:42'] },
  { option: 'active-1-stack-at-applied-duration', bleed: [1, 2], evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:42'] },
  { option: 'active-2-stack-at-applied-duration', bleed: [2, 2], evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:42'] },
  { option: 'active-3-stack-at-applied-duration', bleed: [3, 2], evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:42'] }
], 'Bleed alternatives must preserve the counter pair atomically across expiry and all three supported stack values');
assert.equal(roster[1].bleedStacks, undefined,
  'Bleed hypothesis construction must not mutate the source roster');

// Exercise the exact provider-emitted Poison/Bleed worlds through the maintained
// Engine owner-start/owner-end transition. The event duration is only the
// sensitivity value already emitted by the provider; damage and clock movement
// below come exclusively from the Engine helpers.
{
  for (const scenario of poisonOnly.scenarios) {
    const sourceTarget = scenario.initialState.find(unit => unit.id === 'warrior-2');
    const target = effects.makeCombatant({
      id: sourceTarget.id,
      side: sourceTarget.side,
      maxHP: 1000,
      hp: 1000,
      poisonTurns: sourceTarget.poisonTurns
    });
    const initialTurns = sourceTarget.poisonTurns;
    assert.equal(scenario.hypothesisTrace[0].evidenceRefs[0], 'live-response:7001:log:41');
    for (let cycle = 0; cycle < initialTurns; cycle += 1) {
      const ownerStart = effects.tickStartOfOwnerTurn(target);
      const poisonTicks = ownerStart.filter(event => event.tag === 'poison_tick');
      assert.equal(poisonTicks.length, 1,
        'each active provider-emitted Poison turn produces one maintained owner-start tick');
      assert.equal(poisonTicks[0].dealt, 10,
        'the maintained Poison tick is 1% of the recipient max HP');
      assert.equal(target.poisonTurns, initialTurns - cycle,
        'Poison remains active through the owner action and is not decremented at owner-start');
      const ownerEnd = effects.advanceOwnerTurn(target);
      assert.equal(ownerEnd.dotDurationClock, 'recipient_owner_turn_end');
      assert.equal(target.poisonTurns, initialTurns - cycle - 1,
        'Poison duration is consumed at the recipient owner-end only after its tick/action');
    }
    const expiredOwnerStart = effects.tickStartOfOwnerTurn(target);
    assert.equal(expiredOwnerStart.some(event => event.tag === 'poison_tick'), false,
      'the Engine must stop Poison ticks once the provider world clock reaches zero');
    effects.advanceOwnerTurn(target);
    assert.equal(target.poisonTurns, 0);
  }

  for (const scenario of bleedOnly.scenarios) {
    const sourceTarget = scenario.initialState.find(unit => unit.id === 'warrior-2');
    const target = effects.makeCombatant({
      id: sourceTarget.id,
      side: sourceTarget.side,
      maxHP: 1000,
      hp: 1000,
      bleedStacks: sourceTarget.bleedStacks,
      bleedTurns: sourceTarget.bleedTurns
    });
    const initialStacks = sourceTarget.bleedStacks;
    const initialTurns = sourceTarget.bleedTurns;
    assert.equal(scenario.hypothesisTrace[0].evidenceRefs[0], 'live-response:7001:log:42');
    for (let cycle = 0; cycle < initialTurns; cycle += 1) {
      const ownerStart = effects.tickStartOfOwnerTurn(target);
      const bleedTicks = ownerStart.filter(event => event.tag === 'bleed_tick');
      if (initialStacks === 0) {
        assert.equal(bleedTicks.length, 0,
          'the explicitly expired Bleed sensitivity world produces no damage tick');
      } else {
        assert.equal(bleedTicks.length, 1,
          'each active Bleed turn produces one maintained owner-start tick');
        assert.equal(bleedTicks[0].dealt, initialStacks * 10,
          'the maintained Bleed tick is 1% max HP multiplied by its scenario stack count');
      }
      assert.equal(target.bleedStacks, initialStacks,
        'Bleed stacks persist through the recipient action and first owner-end');
      assert.equal(target.bleedTurns, initialTurns - cycle,
        'Bleed duration is not consumed at owner-start');
      const ownerEnd = effects.advanceOwnerTurn(target);
      assert.equal(ownerEnd.dotDurationClock, 'recipient_owner_turn_end');
      assert.equal(target.bleedTurns, initialTurns - cycle - 1,
        'Bleed duration is consumed at the recipient owner-end');
      assert.equal(target.bleedStacks,
        initialTurns - cycle - 1 === 0 ? 0 : initialStacks,
        'Bleed stacks clear exactly when the Engine clock expires');
    }
    const expiredOwnerStart = effects.tickStartOfOwnerTurn(target);
    assert.equal(expiredOwnerStart.some(event => event.tag === 'bleed_tick'), false,
      'the Engine must stop Bleed ticks after the duration expires');
    effects.advanceOwnerTurn(target);
    assert.equal(target.bleedStacks, 0);
    assert.equal(target.bleedTurns, 0);
  }
}

{
  // The 2×4 provider cross-product exercises simultaneous recipient-owned
  // Poison and Bleed in the Engine's declared order, not as isolated counters.
  const combinedStatusSet = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: {
      ...eventEvidence,
      cursor: { sinceLogId: 40, lastLogId: 42, status: 'contiguous_response_batch_only' },
      logRows: [41, 42].map(logId => ({
        logId, kind: 'status', hasDetails: true, hasFormula: true
      })),
      supportObservations: [],
      effectObservations: [poisonObservation, bleedObservation]
    }
  });
  assert.equal(combinedStatusSet.coverage.hypothesisGroupCount, 2);
  assert.equal(combinedStatusSet.coverage.generatedScenarioCount, 8);
  assert.equal(combinedStatusSet.coverage.optionCoverageComplete, true);
  assert.equal(combinedStatusSet.coverage.mechanicCoverageComplete, false);
  assert.equal(combinedStatusSet.hiddenStateSet.probabilitiesAssigned, false);
  for (const scenario of combinedStatusSet.scenarios) {
    const sourceTarget = scenario.initialState.find(unit => unit.id === 'warrior-2');
    const target = effects.makeCombatant({
      id: sourceTarget.id,
      side: sourceTarget.side,
      maxHP: 1000,
      hp: 1000,
      poisonTurns: sourceTarget.poisonTurns,
      bleedStacks: sourceTarget.bleedStacks,
      bleedTurns: sourceTarget.bleedTurns
    });
    const poisonTurns = sourceTarget.poisonTurns;
    const bleedStacks = sourceTarget.bleedStacks;
    const bleedTurns = sourceTarget.bleedTurns;
    assert.equal(scenario.hypothesisTrace.some(row =>
      row.evidenceRefs.includes('live-response:7001:log:41')), true);
    assert.equal(scenario.hypothesisTrace.some(row =>
      row.evidenceRefs.includes('live-response:7001:log:42')), true);
    for (let cycle = 0; cycle < Math.max(poisonTurns, bleedTurns); cycle += 1) {
      const hpBefore = target.hp;
      const events = effects.tickStartOfOwnerTurn(target);
      const dotEvents = events.filter(event =>
        event.tag === 'poison_tick' || event.tag === 'bleed_tick');
      const expectedTags = [
        ...(poisonTurns > cycle ? ['poison_tick'] : []),
        ...(bleedTurns > cycle && bleedStacks > 0 ? ['bleed_tick'] : [])
      ];
      assert.deepEqual(dotEvents.map(event => event.tag), expectedTags,
        'coexisting recipient DOTs preserve the maintained Poison-before-Bleed owner-start order');
      const expectedDamage = (poisonTurns > cycle ? 10 : 0)
        + (bleedTurns > cycle ? bleedStacks * 10 : 0);
      assert.equal(dotEvents.reduce((sum, event) => sum + event.dealt, 0), expectedDamage,
        'coexisting DOT damage is the sum of the maintained independent status ticks');
      assert.equal(target.hp, hpBefore - expectedDamage,
        'the real Engine target HP receives exactly the emitted Poison and Bleed tick damage');
      assert.equal(target.poisonTurns, Math.max(0, poisonTurns - cycle),
        'Poison remains live throughout its owner-start/action phase');
      assert.equal(target.bleedTurns, Math.max(0, bleedTurns - cycle),
        'Bleed remains live throughout its owner-start/action phase');
      const ownerEnd = effects.advanceOwnerTurn(target);
      assert.equal(ownerEnd.dotDurationClock, 'recipient_owner_turn_end');
      assert.equal(target.poisonTurns, Math.max(0, poisonTurns - cycle - 1));
      assert.equal(target.bleedTurns, Math.max(0, bleedTurns - cycle - 1));
      assert.equal(target.bleedStacks,
        bleedTurns > 0 && cycle + 1 < bleedTurns ? bleedStacks : 0,
        'Bleed stack count clears at its own recipient-clock expiry');
    }
    const afterExpiry = effects.tickStartOfOwnerTurn(target);
    assert.equal(afterExpiry.some(event =>
      event.tag === 'poison_tick' || event.tag === 'bleed_tick'), false,
      'no provider-emitted DOT remains active after both Engine clocks expire');
  }
}


// Repeated source events for one recipient retain every event ID. R246
// supplies strict increasing new_logs[] IDs, while the actual number of
// recipient owner-end ticks between/after those application events remains
// unknown. Use the max observed application duration only as an explicit
// upper-envelope world and retain the expired alternative.
const repeatedPoisonEvidence = {
  ...poisonEvidence,
  cursor: { ...poisonEvidence.cursor, lastLogId: 42 },
  logRows: [41, 42].map(logId => ({
    logId, kind: 'status', hasDetails: true, hasFormula: true
  })),
  effectObservations: [
    { ...poisonObservation, durationFullTurns: 5 },
    { ...poisonObservation, logId: 42, durationFullTurns: 2 }
  ]
};
const repeatedPoison = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: repeatedPoisonEvidence
});
assert.equal(repeatedPoison.coverage.hypothesisGroupCount, 1);
assert.equal(repeatedPoison.coverage.generatedScenarioCount, 2);
assert.equal(repeatedPoison.coverage.optionCoverageComplete, true);
assert.equal(repeatedPoison.coverage.mechanicCoverageComplete, false);
assert.equal(repeatedPoison.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(repeatedPoison.scenarios.map(row => ({
  option: row.hypothesisTrace[0].optionId,
  poisonTurns: row.initialState.find(unit => unit.id === 'warrior-2').poisonTurns,
  evidenceRefs: row.hypothesisTrace[0].evidenceRefs
})), [
  { option: 'expired-before-decision-cursor', poisonTurns: 0,
    evidenceRefs: ['live-response:7001:log:41', 'live-response:7001:log:42'] },
  { option: 'active-at-max-observed-application-duration', poisonTurns: 5,
    evidenceRefs: ['live-response:7001:log:41', 'live-response:7001:log:42'] }
], 'repeated Poison events preserve the source set and derive only a max-duration upper envelope');
assert.deepEqual(repeatedPoison.coverage.unmodeledMechanics.map(row => [
  row.sourceActorId, row.eventLogIds, row.evidenceRefs
]), [[
  'rogue-1', [41, 42], ['live-response:7001:log:41', 'live-response:7001:log:42']
]], 'repeated Poison rows stay bound to their source actor and complete event set');

const repeatedBleedEvidence = {
  ...bleedEvidence,
  cursor: { ...bleedEvidence.cursor, lastLogId: 43 },
  logRows: [42, 43].map(logId => ({
    logId, kind: 'status', hasDetails: true, hasFormula: true
  })),
  effectObservations: [
    { ...bleedObservation, durationFullTurns: 5 },
    { ...bleedObservation, logId: 43, durationFullTurns: 2 }
  ]
};
const repeatedBleed = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: repeatedBleedEvidence
});
assert.equal(repeatedBleed.coverage.hypothesisGroupCount, 1);
assert.equal(repeatedBleed.coverage.generatedScenarioCount, 4);
assert.equal(repeatedBleed.coverage.optionCoverageComplete, true);
assert.equal(repeatedBleed.coverage.mechanicCoverageComplete, false);
assert.deepEqual(repeatedBleed.scenarios.map(row => ({
  option: row.hypothesisTrace[0].optionId,
  bleedStacks: row.initialState.find(unit => unit.id === 'warrior-2').bleedStacks,
  bleedTurns: row.initialState.find(unit => unit.id === 'warrior-2').bleedTurns,
  evidenceRefs: row.hypothesisTrace[0].evidenceRefs
})), [
  { option: 'expired-before-decision-cursor', bleedStacks: 0, bleedTurns: 0,
    evidenceRefs: ['live-response:7001:log:42', 'live-response:7001:log:43'] },
  { option: 'active-1-stack-at-max-observed-application-duration', bleedStacks: 1, bleedTurns: 5,
    evidenceRefs: ['live-response:7001:log:42', 'live-response:7001:log:43'] },
  { option: 'active-2-stack-at-max-observed-application-duration', bleedStacks: 2, bleedTurns: 5,
    evidenceRefs: ['live-response:7001:log:42', 'live-response:7001:log:43'] },
  { option: 'active-3-stack-at-max-observed-application-duration', bleedStacks: 3, bleedTurns: 5,
    evidenceRefs: ['live-response:7001:log:42', 'live-response:7001:log:43'] }
], 'repeated Bleed events preserve the pair and all evidence while using the maximum applied duration as a bounded upper envelope');
assert.deepEqual(repeatedBleed.coverage.unmodeledMechanics.map(row => [
  row.sourceActorId, row.eventLogIds, row.evidenceRefs
]), [[
  'rogue-1', [42, 43], ['live-response:7001:log:42', 'live-response:7001:log:43']
]], 'repeated Bleed rows remain source-bound with all event refs');

// The complete input set must retain the exact R246 increasing log order.
// Reordered observations are not repaired by taking a numeric max.
const outOfOrderPoison = buildLiveMechanicsHypothesisSet({
  ...input,
  eventEvidence: {
    ...repeatedPoisonEvidence,
    effectObservations: repeatedPoisonEvidence.effectObservations.slice().reverse()
  }
});
assert.equal(outOfOrderPoison.coverage.hypothesisGroupCount, 0);
assert.equal(outOfOrderPoison.coverage.unmodeledMechanics[0].eventLogIds.join(','), '41,42',
  'an out-of-order effect projection remains unmodeled instead of being silently sorted into chronology');

const repeatedBurnEvidence = {
  ...burnEvidence,
  cursor: { ...burnEvidence.cursor, lastLogId: 44 },
  logRows: [43, 44].map(logId => ({
    logId, kind: 'status', hasDetails: true, hasFormula: true
  })),
  effectObservations: [
    { ...burnObservation, durationFullTurns: 4 },
    { ...burnObservation, logId: 44, durationFullTurns: 2 }
  ]
};
const repeatedBurn = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: repeatedBurnEvidence
});
assert.equal(repeatedBurn.coverage.hypothesisGroupCount, 1);
assert.equal(repeatedBurn.coverage.generatedScenarioCount, 5);
assert.equal(repeatedBurn.coverage.mechanicCoverageComplete, false);
assert.deepEqual(repeatedBurn.scenarios.map(row => ({
  option: row.hypothesisTrace[0].optionId,
  burn: [
    row.initialState.find(unit => unit.id === 'warrior-2').burnTurns,
    row.initialState.find(unit => unit.id === 'warrior-2').burnDamagePenaltyActive,
    row.initialState.find(unit => unit.id === 'warrior-2').burnActionPending
  ],
  evidenceRefs: row.hypothesisTrace[0].evidenceRefs
})), [
  { option: 'expired-before-decision-cursor', burn: [0, false, false],
    evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
  { option: 'active-at-max-observed-application-duration', burn: [4, true, false],
    evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
  { option: 'one-recipient-owner-turn-already-consumed', burn: [3, true, false],
    evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
  { option: 'final-action-penalty-pending', burn: [1, true, true],
    evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
  { option: 'outgoing-penalty-cleansed-clock-remains', burn: [4, false, false],
    evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] }
], 'repeated Burn events preserve all refs and the full clock/penalty tuple envelope');


// The multi-event upper-envelope patches remain in the maintained Engine
// state shape. Tick damage and recipient owner-end clock movement are still
// executed only by Effects, not by a test-only status reducer.
{
  const poisonWorld = repeatedPoison.scenarios.find(row =>
    row.initialState.find(unit => unit.id === 'warrior-2').poisonTurns === 5);
  const poisonActor = effects.makeCombatant({
    id: 'warrior-2', side: 'ally', maxHP: 1000, hp: 1000,
    poisonTurns: poisonWorld.initialState.find(unit => unit.id === 'warrior-2').poisonTurns
  });
  const poisonStart = effects.tickStartOfOwnerTurn(poisonActor);
  assert.equal(poisonStart.find(event => event.tag === 'poison_tick')?.dealt, 10);
  effects.advanceOwnerTurn(poisonActor);
  assert.equal(poisonActor.poisonTurns, 4);

  const bleedWorld = repeatedBleed.scenarios.find(row => {
    const unit = row.initialState.find(candidate => candidate.id === 'warrior-2');
    return unit.bleedStacks === 3 && unit.bleedTurns === 5;
  });
  const bleedState = bleedWorld.initialState.find(unit => unit.id === 'warrior-2');
  const bleedActor = effects.makeCombatant({
    id: 'warrior-2', side: 'ally', maxHP: 1000, hp: 1000,
    bleedStacks: bleedState.bleedStacks, bleedTurns: bleedState.bleedTurns
  });
  const bleedStart = effects.tickStartOfOwnerTurn(bleedActor);
  assert.equal(bleedStart.find(event => event.tag === 'bleed_tick')?.dealt, 30);
  effects.advanceOwnerTurn(bleedActor);
  assert.equal(bleedActor.bleedTurns, 4);
  assert.equal(bleedActor.bleedStacks, 3);

  const burnWorld = repeatedBurn.scenarios.find(row => {
    const unit = row.initialState.find(candidate => candidate.id === 'warrior-2');
    return unit.burnTurns === 4 && unit.burnDamagePenaltyActive === true
      && unit.burnActionPending === false;
  });
  const burnState = burnWorld.initialState.find(unit => unit.id === 'warrior-2');
  const burnActor = effects.makeCombatant({
    id: 'warrior-2', side: 'ally', maxHP: 1000, hp: 1000,
    burnTurns: burnState.burnTurns,
    burnDamagePenaltyActive: burnState.burnDamagePenaltyActive,
    burnActionPending: burnState.burnActionPending
  });
  const burnStart = effects.tickStartOfOwnerTurn(burnActor);
  assert.equal(burnStart.find(event => event.tag === 'burn_tick')?.dealt, 10);
  effects.advanceOwnerTurn(burnActor);
  assert.equal(burnActor.burnTurns, 3);
  assert.equal(burnActor.burnDamagePenaltyActive, true);
}


// A partial source projection is not the same as explicit absence. An own
// legacy poisoned flag with a missing counter remains unmodeled and is never
// overwritten by a speculative poisonTurns patch.
const partialPoisonRoster = structuredClone(roster);
partialPoisonRoster[1].poisoned = true;
partialPoisonRoster[1].sourceFieldStates.poisoned = 'boolean_true';
const partialPoison = buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: partialPoisonRoster, eventEvidence: poisonEvidence
});
assert.equal(partialPoison.coverage.hypothesisGroupCount, 0);
assert.equal(partialPoison.coverage.generatedScenarioCount, 1);
assert.equal(partialPoison.coverage.unmodeledMechanics[0].disposition,
  'unbounded_application_or_refresh_clock');

// Bleed stacks and duration are an atomic Engine state pair. A present stack
// count with an absent clock is not explicit absence and cannot be completed
// with event duration (or vice versa).
const partialBleedRoster = structuredClone(roster);
partialBleedRoster[1].bleedStacks = 1;
partialBleedRoster[1].sourceFieldStates.bleedStacks = 'number_positive';
const partialBleed = buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: partialBleedRoster, eventEvidence: bleedEvidence
});
assert.equal(partialBleed.coverage.hypothesisGroupCount, 0);
assert.equal(partialBleed.coverage.generatedScenarioCount, 1);
assert.equal(partialBleed.coverage.unmodeledMechanics[0].mechanic, 'Bleed');
assert.equal(partialBleed.coverage.unmodeledMechanics[0].disposition,
  'unbounded_application_or_refresh_clock');
assert.equal(partialBleed.scenarios[0].initialState.find(unit => unit.id === 'warrior-2').bleedTurns,
  undefined, 'an absent Bleed clock must not be filled from an event while its stack partner is present');

// Bleed clocks outside the live hypothesis patch boundary are retained as
// unmodeled evidence instead of being clamped to the maximum supported clock.
const longBleedEvidence = {
  ...bleedEvidence,
  effectObservations: [{ ...bleedObservation, durationFullTurns: 21 }]
};
const longBleed = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: longBleedEvidence
});
assert.equal(longBleed.coverage.hypothesisGroupCount, 0);
assert.equal(longBleed.coverage.generatedScenarioCount, 1);
assert.equal(longBleed.coverage.unmodeledMechanics[0].mechanic, 'Bleed');

const malformedJudgmentSealAttack = {
  ...judgmentSealEvidence,
  attackObservations: [{
    ...judgmentSealAttackObservation,
    source: null
  }]
};
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: malformedJudgmentSealAttack
}), null, 'unbound attack rows must not create a Judgment Seal candidate event');

const judgmentSealOnly = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealEvidence
});
assert.equal(judgmentSealOnly.coverage.hypothesisGroupCount, 0);
assert.equal(judgmentSealOnly.coverage.generatedScenarioCount, 1);
assert.equal(judgmentSealOnly.coverage.mechanicCoverageComplete, false);
assert.deepEqual(judgmentSealOnly.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.recipientId, row.sourceActorId, row.disposition, row.eventLogIds, row.evidenceRefs
]), [[
  'Judgment Seal', 'warrior-2', 'rogue-1',
  'application_and_source_owned_clock_unresolved', [44, 45],
  ['live-response:7001:log:44', 'live-response:7001:log:45']
]], 'candidate Judgment Seal attack events preserve the source identity as unresolved evidence, not proof of application or a finite effect patch');
assert.equal(judgmentSealOnly.scenarios[0].hypothesisTrace.length, 0,
  'Judgment Seal event duration must not fabricate post-applier-death cleanup or a finite candidate state');

// A single final-cursor candidate row supports only two explicitly unweighted
// application sensitivities. The row does not prove a landed Seal, and source
// death cleanup remains in the unmodeled-mechanics ledger.
const judgmentSealSingleEvidence = {
  ...judgmentSealEvidence,
  cursor: { sinceLogId: 43, lastLogId: 44, status: 'contiguous_response_batch_only' },
  logRows: [{ logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }],
  attackObservations: [{ ...judgmentSealAttackObservation, logId: 44 }]
};
const judgmentSealSensitivity = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealSingleEvidence
});
assert.equal(judgmentSealSensitivity.coverage.hypothesisGroupCount, 1);
assert.equal(judgmentSealSensitivity.coverage.generatedScenarioCount, 2);
assert.equal(judgmentSealSensitivity.coverage.optionCoverageComplete, true);
assert.equal(judgmentSealSensitivity.coverage.mechanicCoverageComplete, false,
  'application and post-applier-death uncertainty remain open even when the bounded clock sensitivity is emitted');
assert.deepEqual(judgmentSealSensitivity.scenarios.map(scenario => ({
  option: scenario.hypothesisTrace[0].optionId,
  effects: scenario.initialState.find(unit => unit.id === 'warrior-2').effects,
  evidenceClass: scenario.hypothesisTrace[0].evidenceClass,
  evidenceRefs: scenario.hypothesisTrace[0].evidenceRefs
})), [
  {
    option: 'no-active-modifier-at-current-cursor',
    effects: [],
    evidenceClass: 'simulator_assumption',
    evidenceRefs: ['live-response:7001:log:44']
  },
  {
    option: 'active-applier-owned-one-action-clock',
    effects: [{
      key: 'damage_taken', multiplier: 1.32, turns: 1,
      source: 'Judgment Seal', applierId: 'rogue-1'
    }],
    evidenceClass: 'simulator_assumption',
    evidenceRefs: ['live-response:7001:log:44']
  }
]);
assert.deepEqual(judgmentSealSensitivity.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.sourceActorId, row.recipientId, row.disposition, row.eventLogIds
]), [[
  'Judgment Seal', 'rogue-1', 'warrior-2',
  'application_and_source_owned_clock_unresolved', [44]
]], 'the conditional worlds do not suppress the unresolved application/death-cleanup coverage');
const activeSealState = structuredClone(judgmentSealSensitivity.scenarios[1].initialState);
assert.deepEqual(effects.advanceApplierAction(activeSealState, 'warrior-2'), [],
  'the recipient action must not consume the Judgment Seal applier-owned clock');
assert.equal(activeSealState.find(unit => unit.id === 'warrior-2').effects.length, 1);
assert.deepEqual(effects.advanceApplierAction(activeSealState, 'rogue-1'), [{
  targetId: 'warrior-2', source: 'Judgment Seal', key: 'damage_taken'
}], 'the source actor action must consume the Engine-shaped Judgment Seal clock');
assert.deepEqual(activeSealState.find(unit => unit.id === 'warrior-2').effects, []);
assert.deepEqual(roster[1].effects, [],
  'provider hypotheses must not mutate the source Engine ledger');

// A candidate can be forecast after the applier is defeated only when the
// same-response roster preserves a fully typed false/zero life tuple. The
// worlds distinguish inactive (not applied or cleared on death) from a
// modifier that persists; neither world asserts the source death rule.
for (const [aliveState, label] of [
  ['boolean_false', 'boolean false'],
  ['number_zero', 'numeric zero']
]) {
  const deadApplierRoster = structuredClone(input.currentRoster);
  const deadApplier = deadApplierRoster.find(unit => unit.id === 'rogue-1');
  deadApplier.alive = false;
  deadApplier.hp = 0;
  deadApplier.sourceFieldStates = { alive: aliveState, hp: 'number_zero' };
  const deadApplierSensitivity = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: deadApplierRoster,
    eventEvidence: judgmentSealSingleEvidence
  });
  assert.equal(deadApplierSensitivity.coverage.hypothesisGroupCount, 1,
    'a source-confirmed defeated applier permits a bounded death-cleanup sensitivity (' + label + ')');
  assert.equal(deadApplierSensitivity.coverage.generatedScenarioCount, 2);
  assert.deepEqual(deadApplierSensitivity.scenarios.map(scenario => ({
    option: scenario.hypothesisTrace[0].optionId,
    evidenceClass: scenario.hypothesisTrace[0].evidenceClass,
    effects: scenario.initialState.find(unit => unit.id === 'warrior-2').effects
  })), [
    {
      option: 'no-active-modifier-after-applier-death',
      evidenceClass: 'simulator_assumption',
      effects: []
    },
    {
      option: 'active-modifier-persists-after-applier-death',
      evidenceClass: 'simulator_assumption',
      effects: [{
        key: 'damage_taken', multiplier: 1.32, turns: 1,
        source: 'Judgment Seal', applierId: 'rogue-1'
      }]
    }
  ]);
  assert.deepEqual(deadApplierSensitivity.coverage.unmodeledMechanics.map(row => [
    row.mechanic, row.sourceActorId, row.recipientId, row.disposition, row.eventLogIds
  ]), [[
    'Judgment Seal', 'rogue-1', 'warrior-2',
    'application_and_applier_death_cleanup_unresolved', [44]
  ]]);
  assert.equal(deadApplierSensitivity.coverage.mechanicCoverageComplete, false);
  assert.equal(deadApplierSensitivity.hiddenStateSet.probabilitiesAssigned, false);
  assert.equal(deadApplierRoster.find(unit => unit.id === 'warrior-2').effects.length, 0,
    'dead-applier scenario generation must not mutate the observed source roster');
}

for (const invalidLife of [
  { alive: false, hp: 0 },
  { alive: false, hp: 5, sourceFieldStates: { alive: 'boolean_false', hp: 'number_positive' } },
  { alive: true, hp: 0, sourceFieldStates: { alive: 'boolean_true', hp: 'number_zero' } },
  { alive: false, hp: 0, sourceFieldStates: { alive: 'nonempty_string', hp: 'number_zero' } },
  { alive: false, hp: 0, sourceFieldStates: { alive: 'boolean_false', hp: 'boolean_false' } }
]) {
  const unknownApplierRoster = structuredClone(input.currentRoster);
  Object.assign(unknownApplierRoster.find(unit => unit.id === 'rogue-1'), invalidLife);
  const blockedDeadApplier = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: unknownApplierRoster,
    eventEvidence: judgmentSealSingleEvidence
  });
  assert.equal(blockedDeadApplier.coverage.hypothesisGroupCount, 0,
    'missing or contradictory applier life provenance must not create a death sensitivity');
  assert.equal(blockedDeadApplier.coverage.generatedScenarioCount, 1);
}

const judgmentSealLaterApplierAction = {
  ...judgmentSealSingleEvidence,
  cursor: { sinceLogId: 43, lastLogId: 45, status: 'contiguous_response_batch_only' },
  logRows: [44, 45].map(logId => ({ logId, kind: 'attack', hasDetails: true, hasFormula: true })),
  attackObservations: [
    { ...judgmentSealAttackObservation, logId: 44 },
    { ...judgmentSealAttackObservation, logId: 45, skill: { name: 'Slash' } }
  ]
};
const sealAfterLaterAction = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealLaterApplierAction
});
assert.equal(sealAfterLaterAction.coverage.hypothesisGroupCount, 0,
  'a later same-response event prevents treating the one-action source clock as unconsumed');
assert.equal(sealAfterLaterAction.coverage.generatedScenarioCount, 1);

const knownSealEffectsRoster = structuredClone(roster);
knownSealEffectsRoster[1].effects = [];
knownSealEffectsRoster[1].effectsFieldPresent = true;
knownSealEffectsRoster[1].effectsFieldState = 'empty_array';
const knownSealEffects = buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: knownSealEffectsRoster, eventEvidence: judgmentSealSingleEvidence
});
assert.equal(knownSealEffects.coverage.hypothesisGroupCount, 0,
  'an explicitly observed empty Engine effects array must not be overwritten by a sensitivity');

const judgmentSealCompetingStatusEvidence = {
  ...judgmentSealSingleEvidence,
  cursor: { sinceLogId: 42, lastLogId: 44, status: 'contiguous_response_batch_only' },
  logRows: [
    { logId: 43, kind: 'status', hasDetails: true, hasFormula: true },
    { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
  ],
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    actor: { key: 'enemy:1', side: 'enemy' },
    target: { key: 'ally:2', side: 'ally' },
    effect: 'Judgment Seal'
  }]
};
const competingSealStatus = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealCompetingStatusEvidence
});
assert.equal(competingSealStatus.coverage.hypothesisGroupCount, 0,
  'a prior status on the exact attack recipient makes the missing effects ledger ambiguous');
assert.equal(competingSealStatus.coverage.generatedScenarioCount, 1);

// A fully classified Poison status on the same recipient is a separate Engine
// ledger and must not suppress an independent final Judgment Seal sensitivity.
const sameRecipientPoisonRoster = structuredClone(roster);
sameRecipientPoisonRoster[1].poisoned = true;
sameRecipientPoisonRoster[1].sourceFieldStates.poisoned = 'boolean_true';
const judgmentSealSameRecipientPoisonEvidence = {
  ...judgmentSealCompetingStatusEvidence,
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    actor: { key: 'enemy:1', side: 'enemy' },
    target: { key: 'ally:2', side: 'ally' }
  }]
};
const sameRecipientPoisonKeepsSealSensitivity = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: sameRecipientPoisonRoster,
  eventEvidence: judgmentSealSameRecipientPoisonEvidence
});
assert.equal(sameRecipientPoisonKeepsSealSensitivity.coverage.hypothesisGroupCount, 1,
  'known active Poison on the same recipient does not suppress the independent Seal group');
assert.equal(sameRecipientPoisonKeepsSealSensitivity.coverage.generatedScenarioCount, 2);
assert.deepEqual(
  sameRecipientPoisonKeepsSealSensitivity.coverage.optionCoverageByGroup[
    'judgment-seal-recipient-warrior-2-44'
  ],
  ['no-active-modifier-at-current-cursor', 'active-applier-owned-one-action-clock'],
  'both Judgment Seal alternatives remain present alongside a known Poison state'
);
assert.ok(sameRecipientPoisonKeepsSealSensitivity.coverage.unmodeledMechanics.some(row =>
  row.mechanic === 'Poison' && row.recipientId === 'warrior-2' && row.eventLogIds.includes(43)),
'known active Poison remains visible because its remaining clock is not established');

assert.ok(sameRecipientPoisonKeepsSealSensitivity.coverage.unmodeledMechanics.some(row =>
  row.mechanic === 'Poison' && row.recipientId === 'warrior-2' && row.eventLogIds.includes(43)),
'a known Poison observation remains visible as its own unmodeled mechanic');
assert.ok(sameRecipientPoisonKeepsSealSensitivity.coverage.unmodeledMechanics.some(row =>
  row.mechanic === 'Judgment Seal' && row.recipientId === 'warrior-2' && row.eventLogIds.includes(44)),
'a distinct final Seal attack remains independently visible');

// Frostfire is also a separate mechanic from Judgment Seal. Its unresolved
// target-owned damage ledger must remain visible without being misread as an
// already-active damage_taken modifier that suppresses an independent Seal
// sensitivity for the same recipient.
const judgmentSealSameRecipientFrostfireEvidence = {
  ...judgmentSealSameRecipientPoisonEvidence,
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    actor: { key: 'enemy:1', side: 'enemy' },
    target: { key: 'ally:2', side: 'ally' },
    effect: 'Frostfire',
    // The shared formula contract does not establish the target/protector
    // subtraction stage. Keep this Aegis-redirected row classified but
    // unmodeled while testing its independence from Judgment Seal.
    formula: {
      target_damage_dealt: 1000,
      aegis_redirected_protector_post_shield_hp_damage: 250
    }
  }]
};
const sameRecipientFrostfireKeepsSealSensitivity = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: sameRecipientPoisonRoster,
  eventEvidence: judgmentSealSameRecipientFrostfireEvidence
});
assert.equal(sameRecipientFrostfireKeepsSealSensitivity.coverage.hypothesisGroupCount, 1,
  'a classified Frostfire event does not suppress an independent same-recipient Seal sensitivity');
assert.equal(sameRecipientFrostfireKeepsSealSensitivity.coverage.generatedScenarioCount, 2);
assert.deepEqual(
  sameRecipientFrostfireKeepsSealSensitivity.coverage.optionCoverageByGroup[
    'judgment-seal-recipient-warrior-2-44'
  ],
  ['no-active-modifier-at-current-cursor', 'active-applier-owned-one-action-clock']
);
assert.deepEqual(
  sameRecipientFrostfireKeepsSealSensitivity.coverage.unmodeledMechanics.map(row => [
    row.mechanic, row.recipientId, row.eventLogIds
  ]),
  [
    ['Frostfire', 'warrior-2', [43]],
    ['Judgment Seal', 'warrior-2', [44]]
  ],
  'Frostfire and Judgment Seal remain separately attributed; the Frostfire rate/damage ledger is still unresolved'
);
assert.deepEqual(
  sameRecipientFrostfireKeepsSealSensitivity.scenarios.map(scenario =>
    scenario.initialState.find(unit => unit.id === 'warrior-2').effects
  ),
  [[], [{
    key: 'damage_taken', multiplier: 1.32, turns: 1,
    source: 'Judgment Seal', applierId: 'rogue-1'
  }]],
  'the only finite sensitivity patch is the Seal alternative, never a Frostfire patch'
);

// R246 can emit a detailed status observation even when the source log row
// is absent or lacks a usable formula. A mechanic label on that observation
// is not enough to exempt it from the competing-status gate: only a matching
// status log with details and formula can establish the classification.
for (const logRows of [
  [
    { logId: 43, kind: 'status', hasDetails: true, hasFormula: false },
    { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
  ],
  [
    { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
  ]
]) {
  const unjoinedClassifiedStatusEvidence = {
    ...judgmentSealSameRecipientPoisonEvidence,
    logRows
  };
  const unjoinedClassifiedStatus = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: sameRecipientPoisonRoster,
    eventEvidence: unjoinedClassifiedStatusEvidence
  });
  assert.equal(unjoinedClassifiedStatus.coverage.hypothesisGroupCount, 0,
    'a status observation without a qualifying joined source formula row remains a blocker even when labelled Poison');
  assert.equal(unjoinedClassifiedStatus.coverage.generatedScenarioCount, 1);
}

// An unjoined status whose recipient cannot be safely resolved is a
// global blocker. Missing targets, unmapped keys and side-mismatched keys must
// all fail closed rather than guessing another candidate recipient.
{
  const unusableTargets = [
    { label: 'missing target', target: undefined },
    { label: 'unmapped target key', target: { key: 'not-in-this-roster', side: 'ally' } },
    { label: 'side-mismatched mapped target', target: { key: 'ally:2', side: 'enemy' } }
  ];
  for (const { label, target } of unusableTargets) {
    const unjoinedUnknownTargetEvidence = {
      ...judgmentSealSameRecipientPoisonEvidence,
      logRows: [
        { logId: 43, kind: 'status', hasDetails: true, hasFormula: false },
        { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
      ],
      effectObservations: [{
        ...poisonObservation,
        logId: 43,
        effect: 'Poison',
        target
      }]
    };
    assert.equal(buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: sameRecipientPoisonRoster,
      eventEvidence: unjoinedUnknownTargetEvidence
    }), null, label + ' on a formula-less same-response status fails the full candidate set closed');
  }
}

const judgmentSealUnknownSameRecipientStatusEvidence = {
  ...judgmentSealCompetingStatusEvidence,
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    effect: 'Unclassified status',
    actor: { key: 'enemy:1', side: 'enemy' },
    target: { key: 'ally:2', side: 'ally' }
  }]
};
const unknownSameRecipientStatusSuppressesSeal = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealUnknownSameRecipientStatusEvidence
});
assert.equal(unknownSameRecipientStatusSuppressesSeal.coverage.hypothesisGroupCount, 0,
  'an unclassified status on the same recipient remains fail-closed for Seal replacement');

// A generic source status with a known recipient but absent/unmapped actor must
// still block that recipient. The actor is not required to identify which
// existing effect may have been refreshed on the target.
for (const actor of [undefined, { key: 'unmapped:actor', side: 'enemy' }]) {
  const incompleteActorStatusEvidence = {
    ...judgmentSealCompetingStatusEvidence,
    effectObservations: [{
      ...poisonObservation,
      logId: 43,
      effect: 'Unclassified status',
      actor,
      target: { key: 'ally:2', side: 'ally' }
    }]
  };
  const incompleteActorStatus = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: incompleteActorStatusEvidence
  });
  assert.equal(incompleteActorStatus.coverage.hypothesisGroupCount, 0,
    'a verified target with incomplete actor identity suppresses only that target Seal sensitivity');
  assert.equal(incompleteActorStatus.coverage.generatedScenarioCount, 1);
}

// A recognized Judgment Seal status row with an incomplete actor identity
// remains scoped to its verified recipient instead of rejecting every world.
for (const actor of [undefined, { key: 'unmapped:actor', side: 'enemy' }]) {
  const incompleteSealActorEvidence = {
    ...judgmentSealCompetingStatusEvidence,
    effectObservations: [{
      ...poisonObservation,
      logId: 43,
      effect: 'Judgment Seal',
      actor,
      target: { key: 'ally:2', side: 'ally' }
    }]
  };
  const incompleteSealActor = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: incompleteSealActorEvidence
  });
  assert.equal(incompleteSealActor.coverage.hypothesisGroupCount, 0);
  assert.equal(incompleteSealActor.coverage.generatedScenarioCount, 1);
  assert.ok(incompleteSealActor.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Judgment Seal'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'participant_identity_incomplete'
      && row.eventLogIds.includes(43)),
  'the exact recipient retains a Judgment Seal blocker when actor identity is incomplete');
}

// A positively classified Poison event is a separate Engine mechanic even
// when its source actor is unavailable. It remains visible as unresolved
// coverage and must not suppress a Seal alternative for the same recipient.
{
  const incompletePoisonActorEvidence = {
    ...judgmentSealSameRecipientPoisonEvidence,
    effectObservations: [{
      ...poisonObservation,
      logId: 43,
      actor: undefined,
      target: { key: 'ally:2', side: 'ally' }
    }]
  };
  const incompletePoisonActor = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: sameRecipientPoisonRoster,
    eventEvidence: incompletePoisonActorEvidence
  });
  assert.equal(incompletePoisonActor.coverage.hypothesisGroupCount, 1);
  assert.equal(incompletePoisonActor.coverage.generatedScenarioCount, 2);
  assert.ok(incompletePoisonActor.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Poison'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'participant_identity_incomplete'
      && row.eventLogIds.includes(43)),
  'the distinct Poison event remains covered without fabricating its source actor');
}

// An incomplete known Seal status on another recipient must not suppress an
// independent final attack sensitivity for the candidate recipient.
{
  const independentIncompleteSealEvidence = {
    ...judgmentSealCompetingStatusEvidence,
    effectObservations: [{
      ...poisonObservation,
      logId: 43,
      effect: 'Judgment Seal',
      actor: undefined,
      target: { key: 'enemy:1', side: 'enemy' }
    }]
  };
  const independentIncompleteSeal = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: independentIncompleteSealEvidence
  });
  assert.equal(independentIncompleteSeal.coverage.hypothesisGroupCount, 1);
  assert.equal(independentIncompleteSeal.coverage.generatedScenarioCount, 2);
  assert.ok(independentIncompleteSeal.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Judgment Seal'
      && row.recipientId === 'rogue-1'
      && row.disposition === 'participant_identity_incomplete'
      && row.eventLogIds.includes(43)));
}

// A target-only blocker is recipient-scoped: an unclassified event targeting
// another known roster participant must not hide this independent Seal option.
const missingActorOtherRecipientEvidence = {
  ...judgmentSealCompetingStatusEvidence,
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    effect: 'Unclassified status',
    actor: undefined,
    target: { key: 'enemy:1', side: 'enemy' }
  }]
};
const missingActorOtherRecipient = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: missingActorOtherRecipientEvidence
});
assert.equal(missingActorOtherRecipient.coverage.hypothesisGroupCount, 1,
  'a target-only status blocker for another recipient preserves the independent Seal sensitivity');
assert.equal(missingActorOtherRecipient.coverage.generatedScenarioCount, 2);

// A source-qualified status with no usable recipient cannot be scoped to any
// participant. Unlike a formula-less/unjoined row, it must fail the full
// candidate set closed rather than be downgraded to a global diagnostic.
const unknownTargetStatusEvidence = {
  ...judgmentSealCompetingStatusEvidence,
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    effect: 'Unclassified status',
    target: undefined
  }]
};
const unknownTargetStatus = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: unknownTargetStatusEvidence
});
assert.equal(unknownTargetStatus, null,
  'a source-qualified status without a mapped recipient must fail the candidate set closed');

// A status observation for a different pair must not suppress the independent
// candidate attack sensitivity. The source/target pair is ally:1 <-> enemy:1;
// the final attack pair is enemy:1 -> ally:2.
const judgmentSealIndependentStatusPairEvidence = {
  ...judgmentSealSingleEvidence,
  cursor: { sinceLogId: 42, lastLogId: 44, status: 'contiguous_response_batch_only' },
  logRows: [
    { logId: 43, kind: 'status', hasDetails: true, hasFormula: true },
    { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
  ],
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    actor: { key: 'ally:1', side: 'ally' },
    target: { key: 'enemy:1', side: 'enemy' },
    effect: 'Judgment Seal'
  }]
};
const independentSealStatusPair = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealIndependentStatusPairEvidence
});
assert.equal(independentSealStatusPair.coverage.hypothesisGroupCount, 1,
  'a different source/recipient pair does not suppress an independent final attack sensitivity');
assert.equal(independentSealStatusPair.coverage.generatedScenarioCount, 2);
assert.equal(independentSealStatusPair.scenarios[0].initialState.find(unit => unit.id === 'warrior-2').effects.length, 0);
assert.deepEqual(independentSealStatusPair.coverage.unmodeledMechanics.map(row => [row.recipientId,row.sourceActorId,row.eventLogIds]), [
  ['rogue-1','paladin-1',[43]],
  ['warrior-2','rogue-1',[44]]
]);

// The same two participants in the reverse direction describe a different
// recipient: log 43 targets rogue-1, while the final Seal attack targets
// paladin-1. The earlier status must not hide the independent recipient world.
const crossedPairRecipientRoster = structuredClone(roster);
crossedPairRecipientRoster[0].effects = [];
crossedPairRecipientRoster[0].effectsFieldPresent = false;
crossedPairRecipientRoster[0].effectsFieldState = 'missing';
const judgmentSealCrossedPairEvidence = {
  ...judgmentSealSingleEvidence,
  cursor: { sinceLogId: 42, lastLogId: 44, status: 'contiguous_response_batch_only' },
  logRows: [
    { logId: 43, kind: 'status', hasDetails: true, hasFormula: true },
    { logId: 44, kind: 'attack', hasDetails: true, hasFormula: true }
  ],
  effectObservations: [{
    ...poisonObservation,
    logId: 43,
    actor: { key: 'ally:1', side: 'ally' },
    target: { key: 'enemy:1', side: 'enemy' },
    effect: 'Judgment Seal'
  }],
  attackObservations: [{
    ...judgmentSealAttackObservation,
    logId: 44,
    target: { unitKey: 'ally:1', side: 'ally' }
  }]
};
const crossedPairSensitivity = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: crossedPairRecipientRoster,
  eventEvidence: judgmentSealCrossedPairEvidence
});
assert.equal(crossedPairSensitivity.coverage.hypothesisGroupCount, 1,
  'a reverse-direction status on another recipient must not suppress the final attack sensitivity');
assert.equal(crossedPairSensitivity.coverage.generatedScenarioCount, 2);
assert.deepEqual(crossedPairSensitivity.scenarios.map(scenario =>
  scenario.initialState.find(unit => unit.id === 'paladin-1').effects), [
  [],
  [{
    key: 'damage_taken', multiplier: 1.32, turns: 1,
    source: 'Judgment Seal', applierId: 'rogue-1'
  }]
]);
assert.deepEqual(crossedPairSensitivity.coverage.unmodeledMechanics.map(row =>
  [row.recipientId, row.sourceActorId, row.eventLogIds]), [
  ['paladin-1', 'rogue-1', [44]],
  ['rogue-1', 'paladin-1', [43]]
]);

const judgmentSealMultipleRecipientsEvidence = {
  ...judgmentSealSingleEvidence,
  cursor: { sinceLogId: 43, lastLogId: 45, status: 'contiguous_response_batch_only' },
  logRows: [44, 45].map(logId => ({
    logId, kind: 'attack', hasDetails: true, hasFormula: true
  })),
  attackObservations: [
    { ...judgmentSealAttackObservation, logId: 44 },
    {
      ...judgmentSealAttackObservation,
      logId: 45,
      target: { unitKey: 'ally:1', side: 'ally' }
    }
  ]
};
const multipleSealAttackRecipients = buildLiveMechanicsHypothesisSet({
  ...input, eventEvidence: judgmentSealMultipleRecipientsEvidence
});
assert.equal(multipleSealAttackRecipients.coverage.hypothesisGroupCount, 0,
  'distinct same-response Judgment Seal candidates must not independently create one-sided sensitivity groups');
assert.equal(multipleSealAttackRecipients.coverage.generatedScenarioCount, 1);




// R246 attack snapshots expose actor.unitKey/target.unitKey, not the event
// actor.key/target.key shape used by support/status observations. The live
// provider records candidate shield events without pretending the attack row
// proves passive activation, rider application or residual expiry.
const magicKnightRoster = structuredClone(roster);
magicKnightRoster[0].advanced_class_name = 'Magic Knight';
const runicAttackObservation = {
  matchId: 7001,
  logId: 46,
  source: 'pvp_battle_state.php',
  sourcePath: 'new_logs[id=46].details.formula',
  observationKind: 'attack_exchange_formula_snapshot',
  temporalScope: 'this_exchange_only',
  actor: { unitKey: 'ally:1', side: 'ally' },
  target: { unitKey: 'enemy:1', side: 'enemy' },
  skill: { name: 'Power Slash' },
  formulaFieldsPresent: ['target_damage_dealt']
};
const runicAttackEvidence = {
  ...eventEvidence,
  cursor: { sinceLogId: 40, lastLogId: 46, status: 'contiguous_response_batch_only' },
  logRows: [{ logId: 46, kind: 'attack', hasDetails: true, hasFormula: true }],
  supportObservations: [],
  effectObservations: [],
  attackObservations: [runicAttackObservation]
};
const magicKnightBaseline = structuredClone(magicKnightRoster);
const runicMomentumOnly = buildLiveMechanicsHypothesisSet({
  ...input, currentRoster: magicKnightRoster, eventEvidence: runicAttackEvidence
});
assert.equal(runicMomentumOnly.coverage.hypothesisGroupCount, 0);
assert.equal(runicMomentumOnly.coverage.generatedScenarioCount, 1);
assert.equal(runicMomentumOnly.coverage.mechanicCoverageComplete, false);
assert.deepEqual(runicMomentumOnly.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.recipientId, row.sourceActorId, row.disposition, row.eventLogIds, row.evidenceRefs
]), [[
  'Runic Momentum', 'paladin-1', 'paladin-1',
  'trigger_and_recipient_owner_turn_expiry_unresolved', [46],
  ['live-response:7001:log:46']
]], 'a Magic Knight attack remains a source-bound candidate, not proof of full-resource passive activation');
assert.equal(runicMomentumOnly.scenarios[0].hypothesisTrace.length, 0);
assert.equal(Object.hasOwn(runicMomentumOnly.scenarios[0].initialState[0], 'runicMomentumLayer'), false,
  'candidate attack evidence must not synthesize a Runic Momentum layer');
assert.deepEqual(magicKnightRoster, magicKnightBaseline,
  'candidate attack handling must not mutate the baseline roster');

const runicDiagnosticActions = [
  { actionId: 'slash', actorId: 'paladin-1', skill: { name: 'Slash' }, kind: 'atk', targetId: 'rogue-1' },
  { actionId: 'power-slash', actorId: 'paladin-1', skill: { name: 'Power Slash' }, kind: 'atk', targetId: 'rogue-1' }
];
const runicDiagnosticRanking = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet: runicMomentumOnly,
  actorId: 'paladin-1',
  legalActions: runicDiagnosticActions,
  scoreScenario({ legalActions }) {
    return { rankedActions: legalActions.map((action, index) => ({
      action, decisionScore: index === 0 ? 0.8 : 0.2
    })) };
  }
});
assert.equal(runicDiagnosticRanking.recommendation.status, 'baseline_diagnostic_only_unmodeled_mechanics');
assert.equal(runicDiagnosticRanking.recommendation.candidateHandle, null,
  'a single baseline scenario with Runic state unmodeled cannot produce a candidate recommendation');
assert.equal(runicDiagnosticRanking.rankedCandidates.every(row => row.worstCaseScore === null), true);
assert.equal(runicDiagnosticRanking.liveSubmissionAuthorized, false);
assert.equal(runicDiagnosticRanking.recommendation.liveSubmissionAuthorized, false);

const runeboundSlashObservation = {
  ...runicAttackObservation,
  skill: { name: 'Runebound Slash' }
};
const runeboundSlashSet = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: magicKnightRoster,
  eventEvidence: { ...runicAttackEvidence, attackObservations: [runeboundSlashObservation] }
});
assert.equal(runeboundSlashSet.coverage.hypothesisGroupCount, 0);
assert.equal(runeboundSlashSet.coverage.generatedScenarioCount, 1);
assert.deepEqual(
  runeboundSlashSet.coverage.unmodeledMechanics.map(row => row.mechanic).sort(),
  ['Runebound Slash', 'Runic Momentum', 'Runic/skill co-grant'].sort(),
  'a Magic Knight Runebound Slash may have both the rider and Runic co-grant paths; none is assumed applied'
);
assert.equal(runeboundSlashSet.scenarios[0].hypothesisTrace.length, 0,
  'unresolved shield candidates must not become finite hypothesis patches');

const runeboundUnknownClass = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: structuredClone(roster),
  eventEvidence: { ...runicAttackEvidence, attackObservations: [runeboundSlashObservation] }
});
assert.deepEqual(runeboundUnknownClass.coverage.unmodeledMechanics.map(row => [
  row.mechanic, row.recipientId, row.disposition, row.eventLogIds
]), [[
  'Runebound Slash', 'paladin-1',
  'class_eligibility_application_and_recipient_owner_turn_expiry_unresolved', [46]
]], 'missing class evidence preserves only the unresolved Runebound eligibility/application event, not a Runic passive claim');
assert.equal(runeboundUnknownClass.scenarios[0].hypothesisTrace.length, 0);

// The Runic event must coexist with an independently modeled Aegis clock:
// the exact same caller-verified candidate objects are ranked in every
// bounded world, while the unmodeled shield gap prevents a global worst case.
const runicPlusAegisEvidence = {
  ...runicAttackEvidence,
  logRows: [
    { logId: 41, kind: 'support', hasDetails: true, hasFormula: true },
    { logId: 46, kind: 'attack', hasDetails: true, hasFormula: true }
  ],
  supportObservations: eventEvidence.supportObservations
};
const runicPlusAegisSet = buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: magicKnightRoster,
  eventEvidence: runicPlusAegisEvidence
});
assert.equal(runicPlusAegisSet.coverage.hypothesisGroupCount, 2);
assert.equal(runicPlusAegisSet.coverage.generatedScenarioCount, 6);
assert.equal(runicPlusAegisSet.coverage.mechanicCoverageComplete, false);
assert.deepEqual(runicPlusAegisSet.coverage.unmodeledMechanics.map(row => row.mechanic).sort(),
  ['Runic Momentum'],
  'the event-backed Aegis recipient and allocation axes remain modeled; only the separate Runic mechanics gap remains unmodeled without another eligible Paladin');
const runicPlusAegisDecision = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet: runicPlusAegisSet,
  actorId: 'paladin-1',
  legalActions: runicDiagnosticActions,
  scoreScenario({ scenario, legalActions }) {
    assert.deepEqual(legalActions, runicDiagnosticActions,
      'the same verified candidate objects must be scored in every Runic/Aegis world');
    const option = scenario.hypothesisTrace[0].optionId;
    const scores = option === 'no-active-protection-at-current-cursor' ? [0.2, 0.5]
      : option === 'protector-action-duration-1' ? [1, 0.4] : [0.2, 0.8];
    return { rankedActions: legalActions.map((action, index) => ({
      action, decisionScore: scores[index]
    })) };
  }
});
assert.equal(runicPlusAegisDecision.candidateSetUnchangedAcrossWorlds, true);
assert.equal(runicPlusAegisDecision.worldCount, 6);
assert.equal(runicPlusAegisDecision.recommendation.status, 'conditional_candidate_with_unmodeled_mechanics');
assert.equal(runicPlusAegisDecision.recommendation.candidateHandle, 'candidate:1');
assert.equal(runicPlusAegisDecision.recommendation.mechanicCoverageComplete, false);
assert.deepEqual(runicPlusAegisDecision.recommendation.unmodeledMechanics.map(row => row.mechanic).sort(),
  ['Runic Momentum'],
  'the conditional recommendation retains only the independently unresolved Runic mechanics disposition');
assert.equal(runicPlusAegisDecision.rankedCandidates.every(row => row.worstCaseScore === null), true);
assert.equal(runicPlusAegisDecision.liveSubmissionAuthorized, false);
assert.equal(runicPlusAegisDecision.recommendation.liveSubmissionAuthorized, false);
const nonMagicKnightRoster = structuredClone(roster);
nonMagicKnightRoster[0].advanced_class_name = 'Archer';
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: nonMagicKnightRoster,
  eventEvidence: { ...runicAttackEvidence, attackObservations: [runeboundSlashObservation] }
}), null, 'a known non-Magic-Knight cannot be labeled as an eligible Runebound shield candidate');
const conflictingAttackIdentity = {
  ...runeboundSlashObservation,
  actor: { unitKey: 'ally:1', key: 'enemy:1', side: 'ally' }
};
assert.equal(buildLiveMechanicsHypothesisSet({
  ...input,
  currentRoster: magicKnightRoster,
  eventEvidence: { ...runicAttackEvidence, attackObservations: [conflictingAttackIdentity] }
}), null, 'conflicting attack actor identities must not create a shield candidate');


// Regression against the maintained Engine transition: a shorter refresh
// preserves the pre-existing eight-turn counter for all three mechanics.
{
  const poisonTarget = effects.makeCombatant({
    id: 'poison-refresh-target', side: 'enemy', maxHP: 1000, hp: 1000, poisonTurns: 8
  });
  effects.addPoison(poisonTarget, 2);
  assert.equal(poisonTarget.poisonTurns, 8,
    'a two-turn Poison refresh cannot bound an existing eight-turn counter');

  const bleedTarget = effects.makeCombatant({
    id: 'bleed-refresh-target', side: 'ally', maxHP: 1000, hp: 1000,
    bleedStacks: 2, bleedTurns: 8
  });
  effects.addBleed(bleedTarget, 1, 2);
  assert.equal(bleedTarget.bleedStacks, 3,
    'the Bleed refresh still advances the Engine stack count');
  assert.equal(bleedTarget.bleedTurns, 8,
    'a two-turn Bleed refresh preserves an existing eight-turn counter');

  const burnTarget = effects.makeCombatant({
    id: 'burn-refresh-target', side: 'enemy', maxHP: 1000, hp: 1000,
    burnTurns: 8, burnDamagePenaltyActive: false, burnActionPending: true
  });
  effects.addBurn(burnTarget, 2);
  assert.equal(burnTarget.burnTurns, 8,
    'a two-turn Burn refresh preserves an existing eight-turn counter');
  assert.equal(burnTarget.burnDamagePenaltyActive, true,
    'a Burn application reactivates its outgoing-damage penalty latch');
  assert.equal(burnTarget.burnActionPending, false,
    'a Burn application clears the pending one-action penalty latch');
}

// Malformed or ambiguous status rows remain fail-closed; no duration value is
// used to generate candidate counter states.
for (const invalid of [
  { ...poisonObservation, effect: 'poison' },
  { ...poisonObservation, durationFullTurns: '2' },
  { ...poisonObservation, durationFullTurns: 0 },
  { ...poisonObservation, temporalScope: 'current_remaining_status' },
  { ...bleedObservation, target: { key: 'unmapped:target', side: 'ally' } }
]) {
  const result = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: {
      ...poisonEvidence,
      cursor: { ...poisonEvidence.cursor, lastLogId: invalid.logId },
      logRows: [{ logId: invalid.logId, kind: 'status', hasDetails: true, hasFormula: true }],
      effectObservations: [invalid]
    }
  });
  assert.equal(result, null, 'malformed or unbound status evidence must not create a hypothesis');
}


// Ambiguous classification/duration aliases block only the known recipient's
// status sensitivity. Unrelated recipients keep their independent hypotheses.
{
  const ambiguousPoisonObservation = {
    ...poisonObservation,
    logId: 43,
    effect: null,
    effectSource: { status: 'ambiguous_multiple_fields' }
  };
  const sameRecipientEvidence = {
    ...poisonEvidence,
    cursor: { ...poisonEvidence.cursor, lastLogId: 43 },
    logRows: [41, 43].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [poisonObservation, ambiguousPoisonObservation]
  };
  const sameRecipient = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: sameRecipientEvidence
  });
  assert.ok(sameRecipient);
  assert.equal(sameRecipient.coverage.hypothesisGroupCount, 0,
    'an ambiguous status on warrior-2 suppresses its otherwise eligible one-row Poison sensitivity');
  assert.equal(sameRecipient.coverage.generatedScenarioCount, 1);
  assert.ok(sameRecipient.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Unclassified status'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'source_status_classification_ambiguous'
      && row.eventLogIds.includes(43)),
  'the ambiguous event remains unclassified and target-scoped');

  const otherRecipientObservation = {
    ...ambiguousPoisonObservation,
    target: { key: 'ally:1', side: 'ally' }
  };
  const otherRecipientEvidence = {
    ...sameRecipientEvidence,
    effectObservations: [poisonObservation, otherRecipientObservation]
  };
  const independent = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: otherRecipientEvidence
  });
  assert.ok(independent);
  assert.equal(independent.coverage.hypothesisGroupCount, 1,
    'an ambiguous status on paladin-1 does not suppress warrior-2 Poison worlds');
  assert.equal(independent.coverage.generatedScenarioCount, 2);
  assert.ok(independent.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Unclassified status'
      && row.recipientId === 'paladin-1'
      && row.disposition === 'source_status_classification_ambiguous'
      && row.eventLogIds.includes(43)));
}

// Ambiguous duration aliases have the same recipient-scoped suppression rule;
// never select one clock merely because the status name is known.
{
  const ambiguousDurationObservation = {
    ...poisonObservation,
    logId: 43,
    durationFullTurnsSource: { status: 'ambiguous_multiple_fields' }
  };
  const evidence = {
    ...poisonEvidence,
    cursor: { ...poisonEvidence.cursor, lastLogId: 43 },
    logRows: [41, 43].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [poisonObservation, ambiguousDurationObservation]
  };
  const result = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: evidence });
  assert.ok(result);
  assert.equal(result.coverage.hypothesisGroupCount, 0);
  assert.equal(result.coverage.generatedScenarioCount, 1);
  assert.ok(result.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Unclassified status'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'source_status_duration_ambiguous'
      && row.eventLogIds.includes(43)));
}

// An ambiguous status whose recipient cannot be mapped cannot be scoped safely.
{
  const unmapped = {
    ...poisonObservation,
    logId: 43,
    effect: null,
    target: { key: 'unmapped:target', side: 'ally' },
    effectSource: { status: 'ambiguous_multiple_fields' }
  };
  const evidence = {
    ...poisonEvidence,
    cursor: { ...poisonEvidence.cursor, lastLogId: 43 },
    logRows: [41, 43].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [poisonObservation, unmapped]
  };
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: evidence
  }), null, 'an unscoped status ambiguity fails the full candidate set closed');
}

// When actor identity is incomplete, the same ambiguous alias is retained as
// an unclassified recipient-scoped blocker rather than discarding other worlds.
{
  const incompleteAmbiguousStatusEvidence = {
    ...judgmentSealCompetingStatusEvidence,
    effectObservations: [{
      ...bleedObservation,
      logId: 43,
      actor: undefined,
      target: { key: 'ally:2', side: 'ally' },
      effectSource: { status: 'ambiguous_multiple_fields' }
    }]
  };
  const incompleteAmbiguousStatus = buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: incompleteAmbiguousStatusEvidence
  });
  assert.ok(incompleteAmbiguousStatus);
  assert.equal(incompleteAmbiguousStatus.coverage.hypothesisGroupCount, 0);
  assert.equal(incompleteAmbiguousStatus.coverage.generatedScenarioCount, 1);
  assert.ok(incompleteAmbiguousStatus.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Unclassified status'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'participant_identity_incomplete'
      && row.eventLogIds.includes(43)));
}

// A source-marked accessor is not an absent field. Descriptor inspection must
// reject it without invoking the getter, rather than synthesizing a status-only
// diagnostic from an incomplete source projection.
{
  const accessorRoster = structuredClone(input.currentRoster);
  const recipient = accessorRoster.find(unit => unit.id === 'warrior-2');
  recipient.sourceFieldStates = {
    poisonTurns: 'accessor',
    poisoned: 'absent'
  };
  let getterCalls = 0;
  Object.defineProperty(recipient, 'poisonTurns', {
    configurable: true,
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('status accessor must never execute');
    }
  });
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: accessorRoster,
    eventEvidence: poisonEvidence
  }), null);
  assert.equal(getterCalls, 0);
}

// A missing, accessor-backed or inconsistent producer field-state map is not
// silently interpreted as source absence.
for (const configure of [
  recipient => { delete recipient.sourceFieldStates; },
  recipient => { recipient.sourceFieldStates.poisonTurns = 'number_positive'; },
  recipient => {
    const states = { poisoned: 'absent' };
    let stateGetterCalls = 0;
    Object.defineProperty(states, 'poisonTurns', {
      enumerable: true,
      get() {
        stateGetterCalls += 1;
        throw new Error('field-state accessor must not execute');
      }
    });
    recipient.sourceFieldStates = states;
    return () => stateGetterCalls;
  },
  recipient => {
    let mapGetterCalls = 0;
    Object.defineProperty(recipient, 'sourceFieldStates', {
      configurable: true,
      enumerable: true,
      get() {
        mapGetterCalls += 1;
        throw new Error('sourceFieldStates accessor must not execute');
      }
    });
    return () => mapGetterCalls;
  }
]) {
  const malformedRoster = structuredClone(input.currentRoster);
  const recipient = malformedRoster.find(unit => unit.id === 'warrior-2');
  const readCount = configure(recipient);
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: malformedRoster,
    eventEvidence: poisonEvidence
  }), null);
  if (typeof readCount === 'function') assert.equal(readCount(), 0);
}

  // Four observed Aegis recipients produce 81 duration combinations; the
  // independent two-policy allocation axis makes 162 complete worlds, which
  // fit under the provider's 256-world bound. No extra roster-envelope axis is
  // needed because every living same-side recipient already has an event row.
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
    const expandedAegisSet = buildLiveMechanicsHypothesisSet({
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
    assert.deepEqual(builderCalls, [5],
      'four recipient lifecycle groups plus the shared two-option allocation-policy group reach the decision builder');
    assert.ok(expandedAegisSet,
      'the complete 162-world Aegis lifecycle/allocation product fits under the 256-world ceiling');
    assert.equal(expandedAegisSet.coverage.hypothesisGroupCount, 5);
    assert.equal(expandedAegisSet.coverage.generatedScenarioCount, 162);
    assert.equal(expandedAegisSet.coverage.optionCoverageComplete, true);
    assert.equal(expandedAegisSet.coverage.truncated, false);
    assert.equal(expandedAegisSet.hiddenStateSet.probabilitiesAssigned, false);

    // Aegis × allocation × Poison × Bleed × Burn exceeds the global cap when
    // all four Aegis recipients are eligible. It must still withhold the
    // entire set; do not return an order-dependent prefix of worlds.
    const overBudgetEvidence = {
      ...manyAegisEvidence,
      cursor: { sinceLogId: 40, lastLogId: 47, status: 'contiguous_response_batch_only' },
      logRows: [
        ...manyAegisEvidence.logRows,
        { logId: 45, kind: 'status', hasDetails: true, hasFormula: true },
        { logId: 46, kind: 'status', hasDetails: true, hasFormula: true },
        { logId: 47, kind: 'status', hasDetails: true, hasFormula: true }
      ],
      effectObservations: [
        { ...poisonObservation, logId: 45 },
        { ...bleedObservation, logId: 46 },
        { ...burnObservation, logId: 47 }
      ]
    };
    const overBudgetCalls = [];
    const overBudgetSet = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: manyAegisRoster,
      nativeIdToBattleKey: manyAegisNativeMap,
      eventEvidence: overBudgetEvidence,
      decisionModule: {
        buildLiveHypothesisSet(options) {
          overBudgetCalls.push({
            groupCount: options.hypothesisGroups.length,
            maxScenarioCount: options.maxScenarioCount
          });
          return LiveHypothesisDecision.buildLiveHypothesisSet(options);
        }
      }
    });
    assert.deepEqual(overBudgetCalls, [{ groupCount: 8, maxScenarioCount: 256 }]);
    assert.equal(overBudgetSet, null,
      'the 6,480-world Aegis/status cross-product is withheld instead of truncating below the 256-world ceiling');
  }

  // Six unresolved Aegis recipients (three on each side) each have two
  // remaining-clock alternatives after one protector-owned action. The global
  // two-policy allocation axis would produce 128 worlds; the default
  // five-recipient session bound withholds ranking before any prefix or
  // selected-recipient subset can be scored.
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
    assert.equal(fullSixRecipientSet, null,
      'six recipient groups exceed the five-recipient session limit even though their full two-policy product is below the global 256-world ceiling; no prefix is scored');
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

// The public live builder also rejects partial, malformed and accessor-backed
// Burn tuple writes. The three fields are one source-bound state contract.
{
  const fields = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
  const buildWithPatch = (baselineState, value, path = fields) =>
    LiveHypothesisDecision.buildLiveHypothesisSet({
      matchId: input.matchId,
      turnNo: input.turnNo,
      actorId: input.actorId,
      baselineState,
      sourceCursor: input.eventEvidence.cursor,
      hypothesisGroups: [{
        id: 'burn-atomic-tuple-contract',
        rationale: 'Validate a complete Burn status hypothesis tuple.',
        evidenceRefs: ['live-response:7001:log:43'],
        options: [
          {
            id: 'invalid-burn-tuple',
            assumption: 'Invalid tuple must be rejected before scenario creation.',
            evidenceClass: 'simulator_assumption',
            patches: [{ unitId: 'warrior-2', path, op: 'set', value }]
          },
          {
            id: 'valid-burn-tuple',
            assumption: 'Valid control tuple remains representable.',
            evidenceClass: 'simulator_assumption',
            patches: [{
              unitId: 'warrior-2',
              path: fields,
              op: 'set',
              value: { burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false }
            }]
          }
        ]
      }]
    });
  assert.throws(() => buildWithPatch(structuredClone(input.currentRoster), {
    burnTurns: 0, burnDamagePenaltyActive: true, burnActionPending: false
  }), /incoherent clock and penalty-latch state/,
  'an exhausted Burn clock cannot retain an active outgoing penalty');
  assert.throws(() => buildWithPatch(structuredClone(input.currentRoster), {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: true
  }), /incoherent clock and penalty-latch state/,
  'the one-action latch is only valid on the final active Burn turn');

  const zeroClockPending = buildWithPatch(structuredClone(input.currentRoster), {
    burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: true
  });
  assert.deepEqual(zeroClockPending.scenarios.map(scenario => {
    const recipient = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return [recipient.burnTurns, recipient.burnDamagePenaltyActive, recipient.burnActionPending];
  }), [[0, false, true], [2, true, false]],
  'the Engine accepts a cleansable zero-clock pending latch and applies its outgoing penalty until owner-end/cleanse');
  assert.throws(() => buildWithPatch(structuredClone(input.currentRoster), {
    burnTurns: 2, burnDamagePenaltyActive: true, burnActionPending: false
  }, ['burnTurns']), error => error?.code === 'LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
  'a single-field Burn clock write cannot bypass the atomic tuple contract');

  let getterCalls = 0;
  const accessorTuple = { burnDamagePenaltyActive: true, burnActionPending: false };
  Object.defineProperty(accessorTuple, 'burnTurns', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 2;
    }
  });
  assert.throws(() => buildWithPatch(structuredClone(input.currentRoster), accessorTuple),
    /own data properties/,
    'accessor-backed Burn tuples are rejected without invoking their getters');
  assert.equal(getterCalls, 0);

  const sourcePresent = structuredClone(input.currentRoster);
  sourcePresent[1].burnTurns = 2;
  sourcePresent[1].sourceFieldStates.burnTurns = 'number_positive';
  assert.throws(() => buildWithPatch(sourcePresent, {
    burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: false
  }), error => error?.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
  'a hypothesis cannot overwrite a source-present Burn clock');

  const incompleteSource = structuredClone(input.currentRoster);
  delete incompleteSource[1].sourceFieldStates.burnActionPending;
  assert.throws(() => buildWithPatch(incompleteSource, {
    burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: false
  }), error => error?.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN',
  'a missing Burn source-state sidecar entry is unknown, not explicit absence');
}


// Partial or malformed Burn state must remain visible as unresolved evidence;
// it must never be completed from the event duration or copied into the world.
{
  const partialBurnRoster = structuredClone(roster);
  partialBurnRoster[1].burnTurns = 1;
  partialBurnRoster[1].sourceFieldStates.burnTurns = 'number_positive';
  const partial = buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: partialBurnRoster, eventEvidence: burnEvidence
  });
  assert.equal(partial.coverage.hypothesisGroupCount, 0);
  assert.equal(partial.coverage.generatedScenarioCount, 1);
  assert.equal(partial.coverage.unmodeledMechanics[0].mechanic, 'Burn');

  const partialContradiction = structuredClone(roster);
  partialContradiction[1].burnTurns = 0;
  partialContradiction[1].burnDamagePenaltyActive = true;
  partialContradiction[1].sourceFieldStates.burnTurns = 'number_zero';
  partialContradiction[1].sourceFieldStates.burnDamagePenaltyActive = 'boolean_true';
  const contradictoryPartial = buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: partialContradiction, eventEvidence: burnEvidence
  });
  assert.equal(contradictoryPartial, null,
    'known zero-clock and active-penalty fields invalidate a partial tuple even when the pending latch is absent');

  const partialPendingContradiction = structuredClone(roster);
  partialPendingContradiction[1].burnTurns = 2;
  partialPendingContradiction[1].burnActionPending = true;
  partialPendingContradiction[1].sourceFieldStates.burnTurns = 'number_positive';
  partialPendingContradiction[1].sourceFieldStates.burnActionPending = 'boolean_true';
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: partialPendingContradiction, eventEvidence: burnEvidence
  }), null,
  'a pending one-action latch contradicts a known multi-turn clock even when penalty state is absent');

  // The Engine's accepted transient final-action boundary is
  // [burnTurns=0, penaltyActive=false, actionPending=true]. A partial
  // observation of the zero clock and pending latch is not contradictory when
  // the penalty flag is absent; it remains unresolved rather than poisoning
  // independent Aegis worlds.
  {
    const boundaryEvidence = {
      ...eventEvidence,
      cursor: { ...eventEvidence.cursor, lastLogId: 43 },
      logRows: [...eventEvidence.logRows, ...burnEvidence.logRows],
      effectObservations: burnEvidence.effectObservations
    };
    const partialFinalActionRoster = structuredClone(roster);
    partialFinalActionRoster[1].burnTurns = 0;
    partialFinalActionRoster[1].burnActionPending = true;
    Object.assign(partialFinalActionRoster[1].sourceFieldStates, {
      burnTurns: 'number_zero',
      burnActionPending: 'boolean_true'
    });
    const partialFinalAction = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: partialFinalActionRoster,
      eventEvidence: boundaryEvidence
    });
    assert.equal(partialFinalAction.coverage.hypothesisGroupCount, 2);
    assert.equal(partialFinalAction.coverage.generatedScenarioCount, 6,
      'a partial but potentially coherent Burn final-action tuple must not suppress independent Aegis worlds');
    assert.ok(partialFinalAction.coverage.unmodeledMechanics.some(row =>
      row.mechanic === 'Burn' && row.eventLogIds.includes(43)),
    'the incomplete Burn tuple remains explicitly unresolved');
    assert.equal(partialFinalAction.scenarios.every(scenario =>
      scenario.hypothesisTrace.every(row => row.groupId.startsWith('aegis-'))), true,
    'the partial Burn observation must not create a Burn patch or scenario axis');

    const completeFinalActionRoster = structuredClone(roster);
    Object.assign(completeFinalActionRoster[1], {
      burnTurns: 0,
      burnDamagePenaltyActive: false,
      burnActionPending: true
    });
    Object.assign(completeFinalActionRoster[1].sourceFieldStates, {
      burnTurns: 'number_zero',
      burnDamagePenaltyActive: 'boolean_false',
      burnActionPending: 'boolean_true'
    });
    const completeFinalAction = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: completeFinalActionRoster,
      eventEvidence: boundaryEvidence
    });
    assert.equal(completeFinalAction.coverage.hypothesisGroupCount, 2);
    assert.equal(completeFinalAction.coverage.generatedScenarioCount, 6,
      'the complete Engine-valid zero-clock pending tuple must coexist with independent Aegis worlds');
    assert.equal(completeFinalAction.coverage.unmodeledMechanics.some(row =>
      row.mechanic === 'Burn'), false,
    'a complete current Burn tuple supersedes event-derived sensitivity and needs no Burn uncertainty record');
    assert.equal(completeFinalAction.scenarios.every(scenario =>
      scenario.initialState.find(unit => unit.id === 'warrior-2').burnActionPending === true), true,
    'the source-present final-action latch remains identical in every independent Aegis scenario');
  }

  const currentBurnRoster = structuredClone(roster);
  Object.assign(currentBurnRoster[1], {
    burnTurns: 1, burnDamagePenaltyActive: true, burnActionPending: false
  });
  Object.assign(currentBurnRoster[1].sourceFieldStates, {
    burnTurns: 'number_positive',
    burnDamagePenaltyActive: 'boolean_true',
    burnActionPending: 'boolean_false'
  });
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: currentBurnRoster, eventEvidence: burnEvidence
  }), null, 'a complete current Burn tuple supersedes event-derived sensitivity worlds');

  const incoherentBurnRoster = structuredClone(currentBurnRoster);
  incoherentBurnRoster[1].burnTurns = 0;
  incoherentBurnRoster[1].sourceFieldStates.burnTurns = 'number_zero';
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: incoherentBurnRoster, eventEvidence: burnEvidence
  }), null, 'an incoherent observed Burn tuple invalidates the projection rather than being overwritten');

  let getterCalls = 0;
  const accessorBurnRoster = structuredClone(roster);
  const sourceStates = { ...accessorBurnRoster[1].sourceFieldStates };
  Object.defineProperty(sourceStates, 'burnTurns', {
    enumerable: true,
    get() {
      getterCalls += 1;
      throw new Error('Burn knownness accessor must not execute');
    }
  });
  accessorBurnRoster[1].sourceFieldStates = sourceStates;
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: accessorBurnRoster, eventEvidence: burnEvidence
  }), null);
  assert.equal(getterCalls, 0, 'Burn source-sidecar accessors remain non-executable');
}


const burnOnly = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: burnEvidence });
assert.equal(burnOnly.coverage.hypothesisGroupCount, 1);
assert.equal(burnOnly.coverage.generatedScenarioCount, 5);
assert.equal(burnOnly.coverage.optionCoverageComplete, true);
assert.equal(burnOnly.coverage.mechanicCoverageComplete, false);
assert.equal(burnOnly.hiddenStateSet.probabilitiesAssigned, false);
assert.deepEqual(burnOnly.scenarios.map(scenario => {
  const unit = scenario.initialState.find(row => row.id === 'warrior-2');
  return {
    option: scenario.hypothesisTrace[0].optionId,
    tuple: [unit.burnTurns, unit.burnDamagePenaltyActive, unit.burnActionPending],
    evidenceClass: scenario.hypothesisTrace[0].evidenceClass,
    evidenceRefs: scenario.hypothesisTrace[0].evidenceRefs
  };
}), [
  { option: 'expired-before-decision-cursor', tuple: [0, false, false],
    evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:43'] },
  { option: 'active-at-applied-duration', tuple: [2, true, false],
    evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:43'] },
  { option: 'one-recipient-owner-turn-already-consumed', tuple: [1, true, false],
    evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:43'] },
  { option: 'final-action-penalty-pending', tuple: [1, true, true],
    evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:43'] },
  { option: 'outgoing-penalty-cleansed-clock-remains', tuple: [2, false, false],
    evidenceClass: 'simulator_assumption', evidenceRefs: ['live-response:7001:log:43'] }
], 'Burn alternatives preserve the clock and two latches as one evidence-bound tuple');
assert.equal(burnOnly.scenarios.every(scenario => scenario.hypothesisTrace[0].evidenceRefs.includes(
  'live-response:7001:log:43')), true);
assert.equal(burnOnly.coverage.unmodeledMechanics.length, 1,
  'bounded alternatives do not promote the Burn event into corroborated mechanics');

// The pending final-action latch is consumed by the actual outgoing-damage
// modifier even though it is distinct from the ordinary positive-clock flag.
const burnOutgoingMultiplierByOption = new Map(burnOnly.scenarios.map(scenario => {
  const state = scenario.initialState.find(row => row.id === 'warrior-2');
  const actor = effects.makeCombatant({
    id: state.id, side: state.side, maxHP: 100, hp: 100,
    burnTurns: state.burnTurns,
    burnDamagePenaltyActive: state.burnDamagePenaltyActive,
    burnActionPending: state.burnActionPending
  });
  return [scenario.hypothesisTrace[0].optionId, effects.activeOutgoingDamageModifier(actor)];
}));
assert.deepEqual([...burnOutgoingMultiplierByOption], [
  ['expired-before-decision-cursor', 1],
  ['active-at-applied-duration', 0.9],
  ['one-recipient-owner-turn-already-consumed', 0.9],
  ['final-action-penalty-pending', 0.9],
  ['outgoing-penalty-cleansed-clock-remains', 1]
], 'the live Engine damage modifier distinguishes active, pending-final-action and cleansed Burn states');


// Poison/Bleed/Burn refresh and the Judgment Seal candidate-application
// event must not erase independent Aegis alternatives, but they withhold a
// worst-case recommendation until each missing lifecycle rule is sourced.
{
  const combinedEvidence = {
    ...eventEvidence,
    cursor: { sinceLogId: 40, lastLogId: 45, status: 'contiguous_response_batch_only' },
    logRows: [
      { logId: 41, kind: 'support', hasDetails: true, hasFormula: true },
      { logId: 42, kind: 'status', hasDetails: true, hasFormula: true },
      { logId: 43, kind: 'status', hasDetails: true, hasFormula: true },
      { logId: 44, kind: 'status', hasDetails: true, hasFormula: true },
      { logId: 45, kind: 'attack', hasDetails: true, hasFormula: true }
    ],
    effectObservations: [
      { ...poisonObservation, logId: 42 },
      { ...bleedObservation, logId: 43 },
      { ...burnObservation, logId: 44 }
    ],
    attackObservations: [
      { ...judgmentSealAttackObservation, logId: 45 }
    ]
  };
  const combinedRoster = structuredClone(input.currentRoster);
  combinedRoster[1].poisoned = true;
  combinedRoster[1].sourceFieldStates.poisoned = 'boolean_true';
  const combined = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: combinedRoster,
    eventEvidence: combinedEvidence
  });
  assert.equal(combined.coverage.hypothesisGroupCount, 5,
    'Aegis lifecycle/allocation, Bleed, Burn and Seal remain independent source-linked groups');
  assert.equal(combined.coverage.generatedScenarioCount, 240,
    '3 Aegis lifecycle × 2 allocation × 2 Seal × 4 Bleed × 5 Burn alternatives are fully enumerated below the 256-world cap; active Poison remains known and unweighted');

  assert.equal(combined.coverage.optionCoverageComplete, true);
  assert.equal(combined.coverage.mechanicCoverageComplete, false);
  const combinedOptionCoverage = combined.coverage.optionCoverageByGroup;
  const combinedAllocationGroup = Object.entries(combinedOptionCoverage).find(([groupId]) =>
    groupId === 'aegis-redirect-overkill-allocation');
  assert.ok(combinedAllocationGroup, 'the allocation ambiguity remains a separate hypothesis group');
  assert.deepEqual(combinedAllocationGroup[1], [
    'cap_each_participant_at_available_hp', 'redistribute_overflow_to_other_participant'
  ]);
  assert.equal(combined.coverage.probabilitiesAssigned, false,
    'the complete cross-product remains unweighted simulator assumptions');
  assert.equal(Object.keys(combinedOptionCoverage).length, 5);
  const combinedSealGroup = Object.entries(combinedOptionCoverage).find(([groupId]) =>
    groupId === 'judgment-seal-recipient-warrior-2-45');
  const combinedBleedGroup = Object.entries(combinedOptionCoverage).find(([groupId]) =>
    groupId.startsWith('bleed-recipient-warrior-2-log-43'));
  assert.ok(!Object.keys(combinedOptionCoverage).some(groupId =>
    groupId.startsWith('poison-recipient-warrior-2-log-42')),
  'the known active Poison field remains in the baseline rather than creating speculative duration worlds');
  assert.ok(combinedSealGroup, 'the final Seal attack retains its own independent sensitivity group');
  assert.deepEqual(combinedSealGroup[1], [
    'no-active-modifier-at-current-cursor', 'active-applier-owned-one-action-clock'
  ]);
  assert.ok(combinedBleedGroup, 'the combined response must retain the independent Bleed alternatives');
  assert.deepEqual(combinedBleedGroup[1], [
    'expired-before-decision-cursor',
    'active-1-stack-at-applied-duration',
    'active-2-stack-at-applied-duration',
    'active-3-stack-at-applied-duration'
  ]);
  const combinedBurnGroup = Object.entries(combinedOptionCoverage).find(([groupId]) =>
    groupId.startsWith('burn-recipient-warrior-2-log-44'));
  assert.ok(combinedBurnGroup, 'the combined response retains the independent Burn tuple alternatives');
  assert.deepEqual(combinedBurnGroup[1], [
    'expired-before-decision-cursor',
    'active-at-applied-duration',
    'one-recipient-owner-turn-already-consumed',
    'final-action-penalty-pending',
    'outgoing-penalty-cleansed-clock-remains'
  ]);
  assert.equal(combined.coverage.mechanicCoverageComplete, false);
  assert.deepEqual(combined.coverage.unmodeledMechanics.map(row => [
    row.mechanic, row.recipientId, row.disposition, row.eventLogIds
  ]), [
    ['Bleed', 'warrior-2', 'unbounded_application_or_refresh_clock', [43]],
    ['Burn', 'warrior-2', 'unbounded_application_or_refresh_clock', [44]],
    ['Judgment Seal', 'warrior-2', 'application_and_source_owned_clock_unresolved', [45]],
    ['Poison', 'warrior-2', 'unbounded_application_or_refresh_clock', [42]]
  ]);
  assert.equal(combined.hiddenStateSet.evidenceRefs.includes('live-response:7001:log:42'), true);
  assert.equal(combined.hiddenStateSet.evidenceRefs.includes('live-response:7001:log:43'), true);
  assert.equal(combined.hiddenStateSet.evidenceRefs.includes('live-response:7001:log:44'), true);
  assert.equal(combined.hiddenStateSet.evidenceRefs.includes('live-response:7001:log:45'), true);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'poisonTurns'), false);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'bleedStacks'), false);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'bleedTurns'), false);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'burnTurns'), false);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'burnDamagePenaltyActive'), false);
  assert.equal(Object.hasOwn(input.currentRoster[1], 'burnActionPending'), false);
  const legalActions = [
    { actionId: 'slash', actorId: 'paladin-1', skill: { name: 'Slash' }, kind: 'atk', targetId: 'rogue-1' },
    { actionId: 'guard', actorId: 'paladin-1', skill: { name: 'Guard' }, kind: 'atk', targetId: 'paladin-1' }
  ];
  const ranking = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: combined,
    actorId: 'paladin-1',
    legalActions,
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map((action, index) => ({
        action, decisionScore: index === 0 ? 0.6 : 0.4
      })) };
    }
  });
  assert.equal(ranking.hypothesisSet.scenarioCoverage.complete, true,
    'all emitted Aegis, Poison, Bleed and Burn cross-product worlds remain fully enumerated');
  assert.equal(ranking.hypothesisSet.mechanicCoverage.complete, false);
  assert.equal(ranking.recommendation.status, 'conditional_candidate_with_unmodeled_mechanics');
  assert.equal(ranking.recommendation.candidateHandle, 'candidate:0');
  assert.equal(ranking.recommendation.conditionalModeledScore, 0.6);
  assert.equal(ranking.recommendation.liveSubmissionAuthorized, false);
  assert.equal(ranking.recommendation.mechanicCoverageComplete, false);
  assert.deepEqual(ranking.recommendation.unmodeledMechanics, combined.coverage.unmodeledMechanics);
  assert.equal(Object.hasOwn(ranking.recommendation, 'worstCaseScore'), false,
    'the conditional modeled-world recommendation must not claim global worst-case coverage');
  assert.equal(ranking.rankedCandidates.every(row => row.worstCaseScore === null), true,
    'an incomplete mechanic inventory cannot be reported as a worst-case score');
  assert.equal(ranking.rankedCandidates.every(row => Number.isFinite(row.evaluatedMinimumScore)), true,
    'scores from the independently modeled Aegis, Poison, Bleed and Burn worlds remain available as scoped evidence');
  assert.equal(ranking.liveSubmissionAuthorized, false);
}

// Repeated same-recipient application rows retain the full source event set
// and add one bounded max-duration Poison envelope beside the independent
// Aegis hypotheses. The later, shorter refresh must not replace the earlier
// maximum; the expired branch and unmodeled chronology remain explicit.
{
  const repeatedEvidence = {
    ...eventEvidence,
    cursor: { sinceLogId: 40, lastLogId: 43, status: 'contiguous_response_batch_only' },
    logRows: [
      { logId: 41, kind: 'support', hasDetails: true, hasFormula: true },
      { logId: 42, kind: 'status', hasDetails: true, hasFormula: true },
      { logId: 43, kind: 'status', hasDetails: true, hasFormula: true }
    ],
    effectObservations: [
      { ...poisonObservation, logId: 42 },
      { ...poisonObservation, logId: 43, durationFullTurns: 1 }
    ]
  };
  const aegisOnly = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: { ...repeatedEvidence, effectObservations: [] }
  });
  const repeated = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: repeatedEvidence
  });
  assert.equal(repeated.coverage.hypothesisGroupCount,
    aegisOnly.coverage.hypothesisGroupCount + 1,
    'the independent Aegis hypotheses remain and the repeated Poison recipient adds one grouped envelope');
  assert.equal(repeated.coverage.mechanicCoverageComplete, false);
  assert.ok(repeated.scenarios.some(scenario => {
    const target = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return target.poisonTurns === poisonObservation.durationFullTurns
      && scenario.hypothesisTrace.some(row =>
        row.evidenceRefs.includes('live-response:7001:log:42')
          && row.evidenceRefs.includes('live-response:7001:log:43'));
  }), 'the active Poison envelope retains both log refs and the maximum applied duration');
  assert.ok(repeated.scenarios.some(scenario => {
    const target = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return target.poisonTurns === 0
      && scenario.hypothesisTrace.some(row =>
        row.evidenceRefs.includes('live-response:7001:log:42')
          && row.evidenceRefs.includes('live-response:7001:log:43'));
  }), 'the expired Poison alternative retains both source event refs');
  assert.deepEqual(repeated.coverage.unmodeledMechanics[0].eventLogIds, [42, 43],
    'both application rows remain visible as unmodeled clock/refresh chronology');
}

// Repeated Burn observations add one bounded upper-envelope group while
// retaining the expired, one-turn-consumed and independent penalty-latch
// alternatives. The latest row is shorter, so selecting its duration would
// incorrectly erase the earlier maximum.
{
  const repeatedBurnEvidence = {
    ...burnEvidence,
    cursor: { sinceLogId: 40, lastLogId: 44, status: 'contiguous_response_batch_only' },
    logRows: [43, 44].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [
      { ...burnObservation, logId: 43, durationFullTurns: 2 },
      { ...burnObservation, logId: 44, durationFullTurns: 1 }
    ]
  };
  const repeatedBurn = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: repeatedBurnEvidence
  });
  assert.equal(repeatedBurn.coverage.hypothesisGroupCount, 1);
  assert.equal(repeatedBurn.coverage.generatedScenarioCount, 5);
  assert.equal(repeatedBurn.coverage.optionCoverageComplete, true);
  assert.equal(repeatedBurn.coverage.mechanicCoverageComplete, false);
  assert.deepEqual(repeatedBurn.scenarios.map(scenario => ({
    option: scenario.hypothesisTrace[0].optionId,
    burnTurns: scenario.initialState.find(unit => unit.id === 'warrior-2').burnTurns,
    penalty: scenario.initialState.find(unit => unit.id === 'warrior-2').burnDamagePenaltyActive,
    pending: scenario.initialState.find(unit => unit.id === 'warrior-2').burnActionPending,
    evidenceRefs: scenario.hypothesisTrace[0].evidenceRefs
  })), [
    { option: 'expired-before-decision-cursor', burnTurns: 0, penalty: false, pending: false,
      evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
    { option: 'active-at-max-observed-application-duration', burnTurns: 2, penalty: true, pending: false,
      evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
    { option: 'one-recipient-owner-turn-already-consumed', burnTurns: 1, penalty: true, pending: false,
      evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
    { option: 'final-action-penalty-pending', burnTurns: 1, penalty: true, pending: true,
      evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] },
    { option: 'outgoing-penalty-cleansed-clock-remains', burnTurns: 2, penalty: false, pending: false,
      evidenceRefs: ['live-response:7001:log:43', 'live-response:7001:log:44'] }
  ], 'repeated Burn rows preserve both source refs and use the max duration across the event set');
  assert.deepEqual(repeatedBurn.coverage.unmodeledMechanics.map(row => [
    row.mechanic, row.recipientId, row.disposition, row.eventLogIds, row.evidenceRefs
  ]), [[
    'Burn', 'warrior-2', 'unbounded_application_or_refresh_clock', [43, 44],
    ['live-response:7001:log:43', 'live-response:7001:log:44']
  ]], 'repeated Burn rows remain source-bound while lifecycle chronology stays unresolved');
}

// A fully joined Aegis-redirected Frostfire event exposes both candidate
// damage fields, but their stage relationship is not established. Preserve
// both arithmetic readings as separate, unweighted Engine worlds.
{
  const frostfireObservation = {
    ...poisonObservation,
    logId: 47,
    effect: 'Frostfire',
    formula: {
      target_damage_dealt: 1000,
      aegis_redirected_protector_post_shield_hp_damage: 250
    }
  };
  const frostfireEvidence = {
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 47 },
    logRows: [{ logId: 47, kind: 'status', hasDetails: true, hasFormula: true }],
    supportObservations: [],
    effectObservations: [frostfireObservation]
  };
  const result = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: frostfireEvidence });
  assert.equal(result.coverage.hypothesisGroupCount, 1);
  assert.equal(result.coverage.generatedScenarioCount, 21,
    'one expired world plus two formula-stage readings × five Aegis rates × two remaining-clock states');
  assert.equal(result.coverage.optionCoverageComplete, true);
  assert.equal(result.coverage.mechanicCoverageComplete, false);
  assert.equal(result.hiddenStateSet.probabilitiesAssigned, false);

  const group = result.hypothesisGroups[0];
  assert.equal(group.options.length, 21);
  assert.match(group.rationale, /138 event-rate matches to the subtractive recipient-damage denominator/);
  assert.match(group.rationale, /138 match count does not apply to it/);
  assert.match(group.rationale, /neither is promoted to a source formula/);
  const direct = group.options.find(option =>
    option.id === 'active-historical-rate-600-aegis-target-damage-recipient-local');
  const subtract = group.options.find(option =>
    option.id === 'active-historical-rate-600-aegis-target-damage-includes-protector-share');
  assert.ok(direct && subtract);
  assert.equal(direct.evidenceClass, 'simulator_assumption');
  assert.equal(subtract.evidenceClass, 'simulator_assumption');
  assert.deepEqual(direct.rateEvidence, {
    disposition: 'borrowed_unmatched_sensitivity',
    profileMatchBasis: 'subtractive_aegis_recipient_hp_damage_denominator',
    matchedApplicationCount: null
  });
  assert.deepEqual(subtract.rateEvidence, {
    disposition: 'matched_historical_sensitivity',
    profileMatchBasis: 'subtractive_aegis_recipient_hp_damage_denominator',
    matchedApplicationCount: 138
  });
  assert.match(direct.assumption, /borrowed, unmatched sensitivity candidates/);
  assert.match(direct.assumption, /138 subtractive matches do not apply/);
  assert.match(subtract.assumption, /138 of 138 Aegis event-rate matches/);
  assert.ok(subtract.evidenceRefs.includes('data/unit_frostfire_profiles.json#applicationFormula'));
  assert.ok(subtract.evidenceRefs.includes('data/unit_frostfire_profiles.json#aegisRecipientDamageFormula'));
  assert.equal(direct.patches[0].value[0].totalDamage, 60);
  assert.equal(subtract.patches[0].value[0].totalDamage, 45);
  assert.match(direct.assumption, /target_damage_dealt as recipient-local/);
  assert.match(subtract.assumption, /subtract aegis_redirected_protector_post_shield_hp_damage/);
  assert.equal(group.evidenceRefs.includes('data/unit_frostfire_profiles.json#aegisEventLevelCandidateRateCounts'), true);
  assert.equal(group.evidenceRefs.includes('live-response:7001:log:47#formula.target_damage_dealt'), true);
  assert.equal(group.evidenceRefs.includes(
    'live-response:7001:log:47#formula.aegis_redirected_protector_post_shield_hp_damage'), true);

  const activeWorlds = result.scenarios.filter(scenario => {
    const recipient = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return Array.isArray(recipient.frostfireEffects) && recipient.frostfireEffects.length === 1;
  });
  assert.equal(activeWorlds.length, 20);
  const directWorlds = activeWorlds.filter(scenario =>
    scenario.hypothesisTrace[0].optionId.includes('aegis-target-damage-recipient-local'));
  const subtractWorlds = activeWorlds.filter(scenario =>
    scenario.hypothesisTrace[0].optionId.includes('aegis-target-damage-includes-protector-share'));
  assert.equal(directWorlds.length, 10);
  assert.equal(subtractWorlds.length, 10);
  assert.ok(directWorlds.every(scenario =>
    scenario.hypothesisTrace[0].rateEvidence.disposition === 'borrowed_unmatched_sensitivity'
      && scenario.hypothesisTrace[0].rateEvidence.matchedApplicationCount === null),
  'each direct-recipient world retains its unmatched rate derivation in the immutable scenario trace');
  assert.ok(subtractWorlds.every(scenario =>
    scenario.hypothesisTrace[0].rateEvidence.disposition === 'matched_historical_sensitivity'
      && scenario.hypothesisTrace[0].rateEvidence.matchedApplicationCount === 138),
  'each subtractive world retains the matched Aegis rate count in the immutable scenario trace');

  const rateEvidenceActions = [
    { actionId: 'slash', actorId: 'paladin-1', skill: { name: 'Slash' }, kind: 'atk', targetId: 'rogue-1' },
    { actionId: 'guard', actorId: 'paladin-1', skill: { name: 'Guard' }, kind: 'atk', targetId: 'paladin-1' }
  ];
  const rateEvidenceRanking = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: result,
    actorId: 'paladin-1',
    legalActions: rateEvidenceActions,
    scoreScenario({ legalActions }) {
      return { rankedActions: legalActions.map((action, index) => ({
        action, decisionScore: index === 0 ? 0.6 : 0.4
      })) };
    }
  });
  assert.equal(rateEvidenceRanking.worldCount, 21);
  const rateEvidenceCandidate = rateEvidenceRanking.rankedCandidates[0];
  assert.equal(rateEvidenceCandidate.availabilityByWorld.length, 21);
  for (const world of rateEvidenceCandidate.availabilityByWorld) {
    const traceEvidence = world.hypothesisTrace[0].rateEvidence;
    const dispositionEvidence = world.candidateDisposition.hypothesisAssumptions[0].rateEvidence;
    assert.deepEqual(dispositionEvidence, traceEvidence,
      'candidate disposition must retain the same denominator-specific evidence as its source world');
    if (world.hypothesisTrace[0].optionId.includes('aegis-target-damage-recipient-local')) {
      assert.equal(dispositionEvidence.disposition, 'borrowed_unmatched_sensitivity');
      assert.equal(dispositionEvidence.matchedApplicationCount, null);
    } else if (world.hypothesisTrace[0].optionId.includes('aegis-target-damage-includes-protector-share')) {
      assert.equal(dispositionEvidence.disposition, 'matched_historical_sensitivity');
      assert.equal(dispositionEvidence.matchedApplicationCount, 138);
    }
  }
  assert.ok(rateEvidenceRanking.hypothesisSet.assumptions.some(row =>
    row.rateEvidence?.disposition === 'borrowed_unmatched_sensitivity'
      && row.rateEvidence.matchedApplicationCount === null));
  assert.ok(rateEvidenceRanking.hypothesisSet.assumptions.some(row =>
    row.rateEvidence?.disposition === 'matched_historical_sensitivity'
      && row.rateEvidence.matchedApplicationCount === 138));

  assert.ok(group.options
    .filter(option => option.id.includes('aegis-target-damage-recipient-local'))
    .every(option => option.rateEvidence.disposition === 'borrowed_unmatched_sensitivity'
      && option.rateEvidence.matchedApplicationCount === null));
  assert.ok(group.options
    .filter(option => option.id.includes('aegis-target-damage-includes-protector-share'))
    .every(option => option.rateEvidence.disposition === 'matched_historical_sensitivity'
      && option.rateEvidence.matchedApplicationCount === 138));
  assert.deepEqual([...new Set(activeWorlds.map(scenario =>
    scenario.initialState.find(unit => unit.id === 'warrior-2').frostfireEffects[0].totalDamage
  ))].sort((a, b) => a - b), [45, 60, 75, 80, 90, 100, 112, 120, 150]);

  const malformedFormula = { target_damage_dealt: 1000,
    aegis_redirected_protector_post_shield_hp_damage: '250' };
  const malformedResult = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: {
      ...frostfireEvidence,
      effectObservations: [{ ...frostfireObservation, formula: malformedFormula }]
    }
  });
  assert.equal(malformedResult.coverage.hypothesisGroupCount, 0,
    'a malformed present Aegis redirect must not fall back to the non-Aegis denominator');
  assert.equal(malformedResult.coverage.generatedScenarioCount, 1);

  let redirectGetterCalls = 0;
  const accessorFormula = { target_damage_dealt: 1000 };
  Object.defineProperty(accessorFormula, 'aegis_redirected_protector_post_shield_hp_damage', {
    enumerable: true,
    get() { redirectGetterCalls += 1; return 250; }
  });
  const accessorResult = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: {
      ...frostfireEvidence,
      effectObservations: [{ ...frostfireObservation, formula: accessorFormula }]
    }
  });
  assert.equal(redirectGetterCalls, 0);
  assert.equal(accessorResult.coverage.hypothesisGroupCount, 0);
  assert.equal(accessorResult.coverage.generatedScenarioCount, 1);

  assert.ok(result.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Frostfire'
      && row.disposition === 'application_total_damage_and_current_loadout_unresolved'
      && row.eventLogIds.includes(47)));
}

// Frostfire differs from Poison/Bleed/Burn: Effects.addFrostfire() keeps
// one target-scoped active slot and a later application replaces the prior
// active effect, including across appliers. Preserve the full event set, but
// derive active alternatives from the latest strictly ordered event only.
{
  const first = {
    ...poisonObservation, logId: 47, effect: 'Frostfire',
    formula: { target_damage_dealt: 1000 }
  };
  const second = {
    ...first,
    logId: 48,
    actor: { key: 'enemy:1', side: 'enemy' },
    formula: { target_damage_dealt: 1200 }
  };
  const frostfireEvidence = {
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 48 },
    logRows: [47, 48].map(logId => ({ logId, kind: 'status', hasDetails: true, hasFormula: true })),
    supportObservations: [],
    effectObservations: [first, second]
  };
  const result = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: frostfireEvidence });
  assert.equal(result.coverage.hypothesisGroupCount, 1);
  assert.equal(result.coverage.generatedScenarioCount, 11);
  assert.equal(result.coverage.optionCoverageComplete, true);
  assert.equal(result.coverage.mechanicCoverageComplete, false);
  assert.equal(result.hiddenStateSet.probabilitiesAssigned, false);
  const evidenceRefs = ['live-response:7001:log:47', 'live-response:7001:log:48'];
  const activeWorlds = result.scenarios.filter(scenario => {
    const target = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return Array.isArray(target.frostfireEffects) && target.frostfireEffects.length === 1;
  });
  assert.equal(activeWorlds.length, 10);
  assert.deepEqual(
    [...new Set(activeWorlds.map(scenario =>
      scenario.initialState.find(unit => unit.id === 'warrior-2').frostfireEffects[0].totalDamage
    ))].sort((a, b) => a - b),
    [72, 96, 120, 144, 180],
    'active rate alternatives must use latest log 48 denominator 1200, not replaced log 47 denominator 1000'
  );
  assert.equal(activeWorlds.every(scenario => evidenceRefs.every(ref =>
    scenario.hypothesisTrace[0].evidenceRefs.includes(ref))), true);
  const oneTickWorld = activeWorlds.find(scenario => {
    const effect = scenario.initialState.find(unit => unit.id === 'warrior-2').frostfireEffects[0];
    return effect.totalDamage === 120 && effect.remainingDamage === 60
      && effect.turns === 2 && effect.turnsRemaining === 1;
  });
  const fullWorld = activeWorlds.find(scenario => {
    const effect = scenario.initialState.find(unit => unit.id === 'warrior-2').frostfireEffects[0];
    return effect.totalDamage === 120 && effect.remainingDamage === 120
      && effect.turnsRemaining === 2;
  });
  assert.ok(oneTickWorld && fullWorld);
  const fullTarget = effects.makeCombatant({
    id: 'frostfire-latest-full', side: 'ally', maxHP: 1000, hp: 1000,
    frostfireEffects: structuredClone(fullWorld.initialState.find(unit =>
      unit.id === 'warrior-2').frostfireEffects)
  });
  const fullTick = effects.tickStartOfOwnerTurn(fullTarget);
  assert.equal(fullTick.find(event => event.tag === 'frostfire_tick')?.dealt, 60);
  assert.deepEqual(fullTarget.frostfireEffects, [{
    remainingDamage: 60, totalDamage: 120, turns: 2, turnsRemaining: 1
  }]);
  const finalTarget = effects.makeCombatant({
    id: 'frostfire-latest-final', side: 'ally', maxHP: 1000, hp: 1000,
    frostfireEffects: structuredClone(oneTickWorld.initialState.find(unit =>
      unit.id === 'warrior-2').frostfireEffects)
  });
  const finalTick = effects.tickStartOfOwnerTurn(finalTarget);
  assert.equal(finalTick.find(event => event.tag === 'frostfire_tick')?.dealt, 60);
  assert.deepEqual(finalTarget.frostfireEffects, []);
  const group = result.scenarios[0].hypothesisTrace[0];
  assert.ok(group.evidenceRefs.includes('data/unit_frostfire_profiles.json'));
  assert.ok(group.evidenceRefs.includes('src/core/effects.js#addFrostfire'));
  const expiredWorld = result.scenarios.find(scenario =>
    !scenario.initialState.find(unit => unit.id === 'warrior-2').frostfireEffects?.length);
  assert.ok(expiredWorld);
  assert.equal(evidenceRefs.every(ref => expiredWorld.hypothesisTrace[0].evidenceRefs.includes(ref)), true);
}

// The replacement denominator must be the latest event even when it is
// lower than the replaced application. This distinguishes chronological
// replacement from an incorrect max-over-history envelope.
{
  const first = {
    ...poisonObservation,
    logId: 47,
    effect: 'Frostfire',
    formula: { target_damage_dealt: 1200 }
  };
  const second = {
    ...first,
    logId: 48,
    actor: { key: 'enemy:1', side: 'enemy' },
    formula: { target_damage_dealt: 1000 }
  };
  const frostfireEvidence = {
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 48 },
    logRows: [47, 48].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    supportObservations: [],
    effectObservations: [first, second]
  };
  const result = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: frostfireEvidence
  });
  assert.equal(result.coverage.hypothesisGroupCount, 1);
  assert.equal(result.coverage.generatedScenarioCount, 11);
  const evidenceRefs = ['live-response:7001:log:47', 'live-response:7001:log:48'];
  const activeWorlds = result.scenarios.filter(scenario => {
    const target = scenario.initialState.find(unit => unit.id === 'warrior-2');
    return Array.isArray(target.frostfireEffects) && target.frostfireEffects.length === 1;
  });
  assert.equal(activeWorlds.length, 10);
  assert.deepEqual(
    [...new Set(activeWorlds.map(scenario =>
      scenario.initialState.find(unit => unit.id === 'warrior-2').frostfireEffects[0].totalDamage
    ))].sort((a, b) => a - b),
    [60, 80, 100, 120, 150],
    'the latest 1,000 HP denominator replaces the earlier 1,200 HP denominator instead of taking the historical maximum'
  );
  assert.equal(activeWorlds.every(scenario => evidenceRefs.every(ref =>
    scenario.hypothesisTrace[0].evidenceRefs.includes(ref))), true);
}

// An out-of-order Frostfire projection is never repaired by sorting log IDs.
// The provider keeps the source rows visible as unmodeled and emits no active
// ledger because replacement order would otherwise be ambiguous.
{
  const first = {
    ...poisonObservation, logId: 47, effect: 'Frostfire',
    formula: { target_damage_dealt: 1000 }
  };
  const second = {
    ...first, logId: 48, formula: { target_damage_dealt: 1200 }
  };
  const frostfireEvidence = {
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 48 },
    logRows: [47, 48].map(logId => ({ logId, kind: 'status', hasDetails: true, hasFormula: true })),
    supportObservations: [],
    effectObservations: [second, first]
  };
  const result = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: frostfireEvidence });
  assert.equal(result.coverage.hypothesisGroupCount, 0);
  assert.equal(result.coverage.generatedScenarioCount, 1);
  assert.equal(result.coverage.mechanicCoverageComplete, false);
  const frostfire = result.coverage.unmodeledMechanics.find(row => row.mechanic === 'Frostfire');
  assert.deepEqual(frostfire.eventLogIds, [47, 48],
    'the diagnostic coverage summary uses canonical ascending log-ID order even though the supplied projection was reversed');
  assert.deepEqual(frostfire.evidenceRefs, [
    'live-response:7001:log:47', 'live-response:7001:log:48'
  ], 'the diagnostic evidence-reference summary is canonicalized independently of rejected patch order');
}

{
  const frostfireObservation = {
    ...poisonObservation,
    logId: 47,
    effect: 'Frostfire',
    formula: { target_damage_dealt: 1000 }
  };
  const frostfireEvidence = {
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 47 },
    logRows: [{ logId: 47, kind: 'status', hasDetails: true, hasFormula: true }],
    supportObservations: [],
    effectObservations: [frostfireObservation]
  };
  const sourceStateRoster = structuredClone(roster);
  sourceStateRoster.find(unit => unit.id === 'warrior-2').frostfireEffectsFieldState = 'nonempty_array';
  const result = buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: sourceStateRoster, eventEvidence: frostfireEvidence
  });
  assert.equal(result.coverage.hypothesisGroupCount, 0,
    'a source-present or ambiguous Frostfire ledger is never overwritten');

  const nonEnumerableStateRoster = structuredClone(roster);
  const nonEnumerableStateRecipient = nonEnumerableStateRoster.find(unit => unit.id === 'warrior-2');
  delete nonEnumerableStateRecipient.frostfireEffectsFieldState;
  Object.defineProperty(nonEnumerableStateRecipient, 'frostfireEffectsFieldState', {
    value: 'absent', enumerable: false, configurable: true
  });
  const nonEnumerableStateResult = buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: nonEnumerableStateRoster, eventEvidence: frostfireEvidence
  });
  assert.equal(nonEnumerableStateResult.coverage.hypothesisGroupCount, 0,
    'a non-enumerable Frostfire absence sidecar cannot authorize sensitivity worlds');
  assert.equal(nonEnumerableStateResult.coverage.generatedScenarioCount, 1,
    'a non-enumerable sidecar leaves only the unchanged baseline world');

  // An ambiguous Frostfire tuple is quarantined on the detached baseline,
  // but it does not discard unrelated hypothesis coverage.
  function assertFrostfireBaselineQuarantined(result, label) {
    assert.ok(result, label + ': unrelated baseline coverage remains available');
    assert.equal(result.coverage.hypothesisGroupCount, 0,
      label + ': unknown Frostfire state cannot generate sensitivity patches');
    assert.equal(result.coverage.generatedScenarioCount, 1,
      label + ': only the unchanged baseline world is retained');
    const target = result.scenarios[0].initialState.find(unit => unit.id === 'warrior-2');
    assert.equal(target.frostfireEffectsFieldState, 'uninspectable',
      label + ': the detached roster carries explicit unknown Frostfire provenance');
  }

  // The provider snapshots caller rosters into plain data before the stricter
  // LiveHypothesisDecision clone preflight. It must not drop inherited Frostfire
  // state while retaining an own R244 "absent" marker.
  const inheritedLedgerRoster = structuredClone(roster);
  const inheritedLedgerRecipient = inheritedLedgerRoster.find(unit => unit.id === 'warrior-2');
  Object.setPrototypeOf(inheritedLedgerRecipient, {
    frostfireEffects: [{ remainingDamage: 12, totalDamage: 12, turns: 2, turnsRemaining: 2 }]
  });
  assertFrostfireBaselineQuarantined(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: inheritedLedgerRoster, eventEvidence: frostfireEvidence
  }), 'inherited active Frostfire ledger');

  // The legacy sourceFieldStates map is also part of the Frostfire absence
  // proof. Inherited or accessor-backed nested tags cannot be dropped by the
  // provider snapshot while the top-level sidecar still says "absent".
  const inheritedLegacyMapRoster = structuredClone(roster);
  const inheritedLegacyRecipient = inheritedLegacyMapRoster.find(unit => unit.id === 'warrior-2');
  inheritedLegacyRecipient.sourceFieldStates = Object.create({ frostfireEffects: 'present' });
  assertFrostfireBaselineQuarantined(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: inheritedLegacyMapRoster, eventEvidence: frostfireEvidence
  }), 'inherited legacy Frostfire tag');

  const accessorLegacyMapRoster = structuredClone(roster);
  const accessorLegacyRecipient = accessorLegacyMapRoster.find(unit => unit.id === 'warrior-2');
  let legacyFrostfireGetterCalls = 0;
  Object.defineProperty(accessorLegacyRecipient.sourceFieldStates, 'frostfireEffects', {
    enumerable: true,
    configurable: true,
    get() {
      legacyFrostfireGetterCalls += 1;
      return 'present';
    }
  });
  assertFrostfireBaselineQuarantined(buildLiveMechanicsHypothesisSet({
    ...input, currentRoster: accessorLegacyMapRoster, eventEvidence: frostfireEvidence
  }), 'accessor-backed legacy Frostfire tag');
  assert.equal(legacyFrostfireGetterCalls, 0,
    'the provider must classify nested Frostfire source accessors without invoking them');
}

// A caller-owned observation descriptor trap can run before status
// classification and replace page collection methods. None of those methods
// may control event-kind attribution, candidate hypotheses or session maps.
{
  const arrayMethodNames = [
    'includes', 'some', 'every', 'find', 'map', 'filter', 'flatMap', 'sort', 'slice'
  ];
  const mapMethodNames = ['get', 'set', 'has', 'delete', 'forEach', 'values', 'entries', Symbol.iterator];
  const savedDefineProperty = Object.defineProperty;
  const savedGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const savedMapPrototype = Map.prototype;
  const originalArrayDescriptors = {};
  const originalMapDescriptors = {};
  for (let index = 0; index < arrayMethodNames.length; index += 1) {
    const name = arrayMethodNames[index];
    originalArrayDescriptors[name] = savedGetOwnPropertyDescriptor(Array.prototype, name);
  }
  for (let index = 0; index < mapMethodNames.length; index += 1) {
    const name = mapMethodNames[index];
    originalMapDescriptors[name] = savedGetOwnPropertyDescriptor(savedMapPrototype, name);
  }
  const originalObjectEntriesDescriptor = savedGetOwnPropertyDescriptor(Object, 'entries');
  const globalConstructorNames = ['Map', 'WeakSet', 'Number'];
  const originalGlobalConstructorDescriptors = {};
  const savedObjectCreate = Object.create;
  for (let index = 0; index < globalConstructorNames.length; index += 1) {
    const name = globalConstructorNames[index];
    originalGlobalConstructorDescriptors[name] = savedGetOwnPropertyDescriptor(globalThis, name);
  }
  const poisonedCalls = {};
  for (let index = 0; index < globalConstructorNames.length; index += 1) {
    poisonedCalls['global.' + globalConstructorNames[index]] = 0;
  }
  for (let index = 0; index < arrayMethodNames.length; index += 1) poisonedCalls[arrayMethodNames[index]] = 0;
  for (let index = 0; index < mapMethodNames.length; index += 1) poisonedCalls['Map.' + String(mapMethodNames[index])] = 0;
  poisonedCalls.objectEntries = 0;
  let poisonInstalled = false;
  const installPoison = () => {
    if (poisonInstalled) return;
    poisonInstalled = true;
    for (let index = 0; index < arrayMethodNames.length; index += 1) {
      const name = arrayMethodNames[index];
      savedDefineProperty(Array.prototype, name, {
        ...originalArrayDescriptors[name],
        value() {
          poisonedCalls[name] += 1;
          return true;
        }
      });
    }
    for (let index = 0; index < mapMethodNames.length; index += 1) {
      const name = mapMethodNames[index];
      savedDefineProperty(savedMapPrototype, name, {
        ...originalMapDescriptors[name],
        value() {
          poisonedCalls['Map.' + String(name)] += 1;
          return true;
        }
      });
    }
    savedDefineProperty(Object, 'entries', {
      ...originalObjectEntriesDescriptor,
      value() {
        poisonedCalls.objectEntries += 1;
        return [];
      }
    });
    for (let index = 0; index < globalConstructorNames.length; index += 1) {
      const name = globalConstructorNames[index];
      savedDefineProperty(globalThis, name, {
        ...originalGlobalConstructorDescriptors[name],
        value() {
          poisonedCalls['global.' + name] += 1;
          return savedObjectCreate(null);
        }
      });
    }
  };
  const sourceRow = {
    ...poisonObservation,
    logId: 45,
    kind: 'attack',
    effect: 'Frostfire',
    formula: { target_damage_dealt: 1000 }
  };
  const hostileRow = new Proxy(sourceRow, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'source') installPoison();
      return savedGetOwnPropertyDescriptor(target, key);
    }
  });
  const captureDecision = { buildLiveHypothesisSet(options) { return options; } };
  const baseline = buildLiveMechanicsHypothesisSet({
    ...input,
    decisionModule: captureDecision
  });
  let result = null;
  let failure = null;
  try {
    result = buildLiveMechanicsHypothesisSet({
      ...input,
      eventEvidence: {
        ...eventEvidence,
        cursor: { ...eventEvidence.cursor, lastLogId: 45 },
        logRows: [
          ...eventEvidence.logRows,
          { logId: 45, kind: 'attack', hasDetails: true, hasFormula: true }
        ],
        effectObservations: [hostileRow]
      },
      decisionModule: captureDecision
    });

  } catch (error) {
    failure = error;
  } finally {
    if (poisonInstalled) {
      for (let index = 0; index < arrayMethodNames.length; index += 1) {
        const name = arrayMethodNames[index];
        savedDefineProperty(Array.prototype, name, originalArrayDescriptors[name]);
      }
      for (let index = 0; index < mapMethodNames.length; index += 1) {
        const name = mapMethodNames[index];
        savedDefineProperty(savedMapPrototype, name, originalMapDescriptors[name]);
      }
      savedDefineProperty(Object, 'entries', originalObjectEntriesDescriptor);
      for (let index = 0; index < globalConstructorNames.length; index += 1) {
        const name = globalConstructorNames[index];
        savedDefineProperty(globalThis, name, originalGlobalConstructorDescriptors[name]);
      }
    }
  }
  assert.equal(poisonInstalled, true,
    'the event-row descriptor callback must exercise the page-prototype mutation seam');
  assert.equal(failure, null,
    'a hostile collection-method replacement must not turn provider analysis into an implementation failure');
  for (let index = 0; index < arrayMethodNames.length; index += 1) {
    const name = arrayMethodNames[index];
    assert.equal(poisonedCalls[name], 0,
      'live mechanics must not dispatch through page-owned Array.prototype.' + name);
    assert.deepEqual(savedGetOwnPropertyDescriptor(Array.prototype, name), originalArrayDescriptors[name],
      'Array.prototype.' + name + ' is restored with its exact descriptor');
  }
  for (let index = 0; index < mapMethodNames.length; index += 1) {
    const name = mapMethodNames[index];
    assert.equal(poisonedCalls['Map.' + String(name)], 0,
      'live mechanics must not dispatch through page-owned Map.prototype.' + String(name));
    assert.deepEqual(savedGetOwnPropertyDescriptor(savedMapPrototype, name), originalMapDescriptors[name],
      'Map.prototype.' + String(name) + ' is restored with its exact descriptor');
  }
  assert.equal(poisonedCalls.objectEntries, 0,
    'live mechanics must use its captured Object.entries implementation');
  assert.deepEqual(savedGetOwnPropertyDescriptor(Object, 'entries'), originalObjectEntriesDescriptor,
    'Object.entries is restored with its exact descriptor');
  for (let index = 0; index < globalConstructorNames.length; index += 1) {
    const name = globalConstructorNames[index];
    assert.equal(poisonedCalls['global.' + name], 0,
      'live mechanics must not resolve the page-owned global ' + name + ' after a source descriptor callback');
    assert.deepEqual(savedGetOwnPropertyDescriptor(globalThis, name), originalGlobalConstructorDescriptors[name],
      'globalThis.' + name + ' is restored with its exact descriptor');
  }
  assert.ok(result, 'the original Aegis evidence remains available');
  assert.deepEqual(result.hypothesisGroups, baseline.hypothesisGroups,
    'an attack-kind event must not acquire a Frostfire hypothesis through poisoned collection methods');
  assert.deepEqual(result.unmodeledMechanics, baseline.unmodeledMechanics,
    'the mismatched attack observation must not be relabelled as status-mechanic evidence');
}

// Aegis session relation retirement must use the captured Map.delete
// operation when a source-owned recipient ledger supersedes the hypothesis.
// The poison is installed by that exact own-descriptor callback (not by a
// different event-row trap), and the result is compared with an ordinary run.
{
  const supersessionEvidence = {
    ...eventEvidence,
    turnNo: 5,
    cursor: { sinceLogId: 41, lastLogId: 42, status: 'contiguous_response_batch_only' },
    attackObservations: [],
    supportObservations: []
  };
  const controlSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  controlSession(input);
  const controlRoster = structuredClone(roster);
  controlRoster[1].aegisProtections = [];
  const controlOutput = controlSession({
    ...input,
    turnNo: 5,
    currentRoster: controlRoster,
    eventEvidence: supersessionEvidence
  });
  assert.equal(controlOutput, null);
  assert.equal(controlSession.getStatus().activeRecipientCount, 0);

  const savedDefineProperty = Object.defineProperty;
  const savedGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalDeleteDescriptor = savedGetOwnPropertyDescriptor(Map.prototype, 'delete');
  let poisonInstalled = false;
  let poisonedDeleteCalls = 0;
  const hostileSession = createLiveMechanicsHypothesisSession({
    decisionModule: LiveHypothesisDecision
  });
  hostileSession(input);
  const hostileRoster = structuredClone(roster);
  hostileRoster[1].aegisProtections = [];
  const hostileRecipient = new Proxy(hostileRoster[1], {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'aegisProtections' && !poisonInstalled) {
        poisonInstalled = true;
        savedDefineProperty(Map.prototype, 'delete', {
          ...originalDeleteDescriptor,
          value() {
            poisonedDeleteCalls += 1;
            return true;
          }
        });
      }
      return savedGetOwnPropertyDescriptor(target, key);
    }
  });
  hostileRoster[1] = hostileRecipient;
  let hostileOutput = undefined;
  let failure = null;
  try {
    hostileOutput = hostileSession({
      ...input,
      turnNo: 5,
      currentRoster: hostileRoster,
      eventEvidence: supersessionEvidence
    });
  } catch (error) {
    failure = error;
  } finally {
    savedDefineProperty(Map.prototype, 'delete', originalDeleteDescriptor);
  }

  assert.equal(poisonInstalled, true,
    'the source-owned aegisProtections descriptor installs the poisoned Map.delete');
  assert.equal(failure, null,
    'session supersession remains valid while Map.prototype.delete is poisoned');
  assert.equal(poisonedDeleteCalls, 0,
    'retained Aegis relation removal uses the captured Map.delete intrinsic');
  assert.equal(hostileOutput, controlOutput,
    'hostile and ordinary sessions produce identical supersession results');
  assert.equal(hostileSession.getStatus().activeRecipientCount, 0,
    'the captured delete removes the retained relation from the session');
  assert.deepEqual(savedGetOwnPropertyDescriptor(Map.prototype, 'delete'), originalDeleteDescriptor,
    'Map.prototype.delete is restored with its exact descriptor');
}

// The formula descriptor callback is caller-controlled and can poison page
// Number/String/Math intrinsics before the provider materializes historical
// rate and clock options. Those post-callback operations stay on captured APIs.
//
{
  const originals = {
    safeInteger: Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'),
    string: Object.getOwnPropertyDescriptor(globalThis, 'String'),
    round: Object.getOwnPropertyDescriptor(Math, 'round')
  };
  const poisonedCalls = { safeInteger: 0, string: 0, round: 0 };
  let poisonInstalled = false;
  const poisonIntrinsics = () => {
    if (poisonInstalled) return;
    poisonInstalled = true;
    Object.defineProperty(Number, 'isSafeInteger', {
      ...originals.safeInteger,
      value() {
        poisonedCalls.safeInteger += 1;
        throw new Error('Frostfire emitter must use captured Number.isSafeInteger');
      }
    });
    Object.defineProperty(globalThis, 'String', {
      ...originals.string,
      value() {
        poisonedCalls.string += 1;
        throw new Error('Frostfire emitter must use captured String');
      }
    });
    Object.defineProperty(Math, 'round', {
      ...originals.round,
      value() {
        poisonedCalls.round += 1;
        throw new Error('Frostfire emitter must use captured Math.round');
      }
    });
  };
  const formula = new Proxy({ target_damage_dealt: 1000 }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'target_damage_dealt') poisonIntrinsics();
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const observation = {
    ...poisonObservation,
    logId: 52,
    effect: 'Frostfire',
    formula
  };
  const evidence = {
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 52 },
    logRows: [{ logId: 52, kind: 'status', hasDetails: true, hasFormula: true }],
    supportObservations: [],
    effectObservations: [observation]
  };
  let result;
  try {
    result = buildLiveMechanicsHypothesisSet({ ...input, eventEvidence: evidence });
  } finally {
    Object.defineProperty(Number, 'isSafeInteger', originals.safeInteger);
    Object.defineProperty(globalThis, 'String', originals.string);
    Object.defineProperty(Math, 'round', originals.round);
  }
  assert.equal(poisonInstalled, true,
    'the formula own-descriptor callback must install the intrinsic poisons');
  assert.deepEqual(poisonedCalls, { safeInteger: 0, string: 0, round: 0 },
    'Frostfire option generation must never dispatch through poisoned globals');
  assert.equal(result.coverage.generatedScenarioCount, 11,
    'captured Number/String/Math operations preserve all three remaining-clock alternatives');
}

// Frostfire application events are part of the live evidence denominator, but
// an application event alone cannot reconstruct the target-owned remaining
// damage ledger. Historical per-unit rates are not current-loadout facts.
{
  const frostfireObservation = {
    ...poisonObservation,
    logId: 48,
    effect: 'Frostfire'
  };
  const frostfireEvidence = {
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 48 },
    logRows: [{ logId: 48, kind: 'status', hasDetails: true, hasFormula: true }],
    supportObservations: [],
    effectObservations: [frostfireObservation]
  };
  const frostfireOnly = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: frostfireEvidence
  });
  assert.equal(frostfireOnly.coverage.hypothesisGroupCount, 0);
  assert.equal(frostfireOnly.coverage.generatedScenarioCount, 1);
  assert.equal(frostfireOnly.coverage.mechanicCoverageComplete, false);
  assert.deepEqual(frostfireOnly.coverage.unmodeledMechanics.map(row => [
    row.mechanic, row.sourceActorId, row.recipientId, row.disposition,
    row.eventLogIds, row.evidenceRefs
  ]), [[
    'Frostfire', 'rogue-1', 'warrior-2',
    'application_total_damage_and_current_loadout_unresolved',
    [48], ['live-response:7001:log:48']
  ]], 'a verified Frostfire row must remain visible as unresolved, not disappear from mechanics coverage');

  // Even a row without a typed event-duration field remains a bound Frostfire
  // observation. It cannot be used to fabricate the Engine's remaining clock.
  const missingDuration = {
    ...frostfireObservation,
    logId: 49,
    durationFullTurns: null,
    durationFullTurnsSource: {
      status: 'absent', field: null, fieldState: null,
      fieldStates: { duration_full_turns: 'absent', duration_turns: 'absent' }
    }
  };
  const repeatedEvidence = {
    ...frostfireEvidence,
    cursor: { ...frostfireEvidence.cursor, lastLogId: 49 },
    logRows: [48, 49].map(logId => ({
      logId, kind: 'status', hasDetails: true, hasFormula: true
    })),
    effectObservations: [frostfireObservation, missingDuration]
  };
  const repeated = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: repeatedEvidence
  });
  assert.equal(repeated.coverage.hypothesisGroupCount, 0);
  assert.equal(repeated.coverage.generatedScenarioCount, 1);
  assert.equal(repeated.coverage.mechanicCoverageComplete, false);
  assert.deepEqual(repeated.coverage.unmodeledMechanics.map(row => [
    row.mechanic, row.sourceActorId, row.recipientId, row.disposition,
    row.eventLogIds, row.evidenceRefs
  ]), [[
    'Frostfire', 'rogue-1', 'warrior-2',
    'application_total_damage_and_current_loadout_unresolved',
    [48, 49], ['live-response:7001:log:48', 'live-response:7001:log:49']
  ]], 'repeat/refresh rows must coalesce without inventing duration or damage state');

  // A typed effect label is not source evidence by itself. If the matching
  // status log lacks its formula projection, the provider abstains rather than
  // attributing the row to Frostfire or emitting a partial mechanics result.
  const formulaLessEvidence = {
    // Keep the independent, valid Aegis source event so this malformed
    // Frostfire row cannot erase otherwise-supported baseline worlds.
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 48 },
    logRows: [
      { logId: 41, kind: 'support', hasDetails: true, hasFormula: true },
      { logId: 48, kind: 'status', hasDetails: true, hasFormula: false }
    ],
    effectObservations: [frostfireObservation]
  };
  const formulaLess = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: formulaLessEvidence
  });
  assert.ok(formulaLess,
    'an unqualified status observation must not discard independent baseline worlds');
  assert.equal(formulaLess.coverage.hypothesisGroupCount, 2);
  assert.equal(formulaLess.coverage.generatedScenarioCount, 6);
  assert.equal(formulaLess.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Frostfire'), false,
  'a missing source formula cannot be promoted into Frostfire coverage');

  // A fully joined Frostfire row still requires both source participants to
  // map into this response's roster. A name/effect match cannot substitute
  // for the source actor identity needed by the target-owned Engine ledger.
  const unmappedActorEvidence = {
    ...frostfireEvidence,
    effectObservations: [{
      ...frostfireObservation,
      actor: { ...frostfireObservation.actor, key: 'not-in-this-roster' }
    }]
  };
  const unmappedActor = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: unmappedActorEvidence
  });
  assert.ok(unmappedActor,
    'an unmapped Frostfire actor must retain independent baseline worlds');
  assert.equal(unmappedActor.coverage.hypothesisGroupCount, 0);
  assert.equal(unmappedActor.coverage.generatedScenarioCount, 1);
  assert.ok(unmappedActor.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Frostfire'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'participant_identity_incomplete'
      && row.eventLogIds.includes(48)),
  'the target-scoped Frostfire event remains explicitly unresolved without a mapped applier');

  // The recipient binding is independently mandatory. Do not transfer an
  // unknown target to another roster unit just because the source actor maps.
  const unmappedTargetEvidence = {
    ...frostfireEvidence,
    effectObservations: [{
      ...frostfireObservation,
      target: { ...frostfireObservation.target, key: 'not-in-this-roster' }
    }]
  };
  assert.equal(buildLiveMechanicsHypothesisSet({
    ...input, eventEvidence: unmappedTargetEvidence
  }), null,
  'a source-qualified Frostfire event with no mapped recipient must fail closed rather than guess its target');
}

// Ambiguous status aliases cannot be classified as a Frostfire event even
// when the source log, cursor and participant identities otherwise join.
{
  const ambiguousFrostfire = {
    ...poisonObservation,
    logId: 50,
    effect: 'Frostfire',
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
  };
  const ambiguousEvidence = {
    ...eventEvidence,
    cursor: { ...eventEvidence.cursor, lastLogId: 50 },
    logRows: [{ logId: 50, kind: 'status', hasDetails: true, hasFormula: true }],
    supportObservations: [],
    effectObservations: [ambiguousFrostfire]
  };
  const ambiguousResult = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: ambiguousEvidence
  });
  assert.ok(ambiguousResult,
    'ambiguous Frostfire aliases must retain independent baseline worlds');
  assert.equal(ambiguousResult.coverage.hypothesisGroupCount, 0);
  assert.equal(ambiguousResult.coverage.generatedScenarioCount, 1);
  assert.ok(ambiguousResult.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Unclassified status'
      && row.recipientId === 'warrior-2'
      && row.disposition === 'source_status_classification_ambiguous'
      && row.eventLogIds.includes(50)),
  'ambiguous aliases remain unclassified target-scoped evidence, not typed Frostfire');
}


// A fully joined Frostfire status is an independent Engine mechanic. Even
// though its own total damage/rate is unresolved, it must not suppress a
// separate final Judgment Seal candidate for the same recipient.
{
  const frostfireWithSealEvidence = {
    ...judgmentSealCompetingStatusEvidence,
    effectObservations: [{
      ...poisonObservation,
      logId: 43,
      effect: 'Frostfire',
      actor: { key: 'enemy:1', side: 'enemy' },
      target: { key: 'ally:2', side: 'ally' },
      // This cross-mechanic isolation fixture keeps Frostfire explicitly
      // unmodeled now that only non-Aegis rows may seed rate sensitivities.
      formula: {
        target_damage_dealt: 1000,
        aegis_redirected_protector_post_shield_hp_damage: 250
      }
    }]
  };
  const frostfireWithSeal = buildLiveMechanicsHypothesisSet({
    ...input,
    eventEvidence: frostfireWithSealEvidence
  });
  assert.equal(frostfireWithSeal.coverage.hypothesisGroupCount, 1,
    'a classified Frostfire event remains distinct from the missing Judgment Seal effects projection');
  assert.equal(frostfireWithSeal.coverage.generatedScenarioCount, 2);
  assert.ok(frostfireWithSeal.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Frostfire'
      && row.recipientId === 'warrior-2'
      && row.eventLogIds.includes(43)));
  assert.ok(frostfireWithSeal.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Judgment Seal'
      && row.recipientId === 'warrior-2'
      && row.eventLogIds.includes(44)));
}


// Same-response Native token balance/max are observed inputs; settlement
// timing, free-proc/refund and death gains remain explicit unweighted Engine
// assumptions in the existing per-world hypothesis path.
{
  const tokenRoster = structuredClone(roster);
  const tokenActor = tokenRoster.find(unit => unit.id === 'paladin-1');
  tokenActor.tokens = 20;
  tokenActor.tokensMax = 40;
  tokenActor.sourceFieldStates = {
    tokens: 'number_positive',
    tokensMax: 'number_positive'
  };
  const canonicalSkills = skillBook().skills;
  const tokenCandidates = ['Heal', 'Revive'].map(skillName => {
    const skill = canonicalSkills[skillName];
    assert.ok(skill && Number.isSafeInteger(skill.cost) && skill.cost > 0,
      skillName + ' must have a positive canonical Native token cost');
    return {
      actionId: 'native-provider-token-' + skillName,
      actorId: 'paladin-1',
      skill: { name: skillName, cost: skill.cost, kind: skill.kind },
      kind: skill.kind,
      targetId: 'warrior-2',
      tokenTransition: {
        cost: skill.cost,
        gain: 0,
        max: 40,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: true
      }
    };
  });
  const noCandidateSet = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: tokenRoster,
    currentLegalActions: []
  });
  const noCandidateTokenPolicies = (noCandidateSet?.scenarios || []).flatMap(scenario =>
    scenario.hypothesisTrace.filter(trace =>
      trace.engineAssumptions && trace.engineAssumptions.tokenTransitionPolicy));
  assert.equal(noCandidateTokenPolicies.length, 0,
    'an observed token ledger alone must not create token worlds without a current Native token candidate');
  const tokenSet = buildLiveMechanicsHypothesisSet({
    ...input,
    currentRoster: tokenRoster,
    currentLegalActions: tokenCandidates
  });
  assert.ok(tokenSet, 'a known same-response actor token ledger should produce settlement worlds');
  assert.equal(tokenSet.coverage.probabilitiesAssigned, false);
  assert.equal(tokenSet.coverage.truncated, false);
  assert.equal(tokenSet.coverage.generatedScenarioCount, tokenSet.scenarios.length,
    'candidate-scoped token worlds remain a complete, untruncated scenario product');
  const policyRows = [];
  for (const scenario of tokenSet.scenarios) {
    const row = scenario.hypothesisTrace.find(trace =>
      trace.engineAssumptions && trace.engineAssumptions.tokenTransitionPolicy);
    if (row) policyRows.push(row.engineAssumptions.tokenTransitionPolicy);
    assert.equal(scenario.initialState.find(unit => unit.id === 'paladin-1').tokens, 20,
      'token assumptions must not patch the observed actor balance');
    assert.equal(scenario.initialState.find(unit => unit.id === 'paladin-1').tokensMax, 40,
      'token assumptions must not patch the observed actor maximum');
  }
  const expectedBindings = new Map(tokenCandidates.map(action => [
    LiveHypothesisDecision.candidateExecutionIdentity(action),
    action.skill.cost
  ]));
  const signature = policy => [
    policy.actorId, policy.candidateExecutionIdentity, policy.canonicalCost,
    policy.costMode, policy.costPhase, policy.gainMode, policy.gainOnlyIfActorAlive
  ].join('|');
  const distinct = [...new Set(policyRows.map(signature))];
  assert.equal(distinct.length, 8,
    'two current zero-gain Native candidates each receive four unique settlement alternatives');
  assert.ok(policyRows.every(policy => policy.actorId === 'paladin-1'
      && expectedBindings.has(policy.candidateExecutionIdentity)
      && expectedBindings.get(policy.candidateExecutionIdentity) === policy.canonicalCost),
    'every alternative is bound to the controlled actor, exact candidate and canonical cost');
  assert.equal(new Set(policyRows.map(policy => policy.candidateExecutionIdentity)).size, 2,
    'the provider emits candidate-specific alternatives for both current token-bearing skills');
  assert.ok(policyRows.every(policy => policy.gainMode !== 'declared_gain'),
    'zero-gain current Native candidates do not generate duplicate declared-gain worlds');
  assert.ok(tokenSet.scenarios.filter(scenario => scenario.hypothesisTrace
    .some(row => row.engineAssumptions?.tokenTransitionPolicy)).every(scenario => scenario.hypothesisTrace
    .some(row => row.evidenceRefs.some(ref => ref ===
      'live-response:7001:cursor:41:actor:paladin-1:token-ledger'))),
  'each Engine settlement alternative must retain its exact same-response actor ledger reference');

  // The token-candidate conversion builds two local arrays after consuming
  // Native-issued source actions: the candidate identity bindings and the
  // resulting per-candidate settlement options. A hostile page prototype
  // setter must not silently discard either array's first new row.
  const originalArrayZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayOne = Object.getOwnPropertyDescriptor(Array.prototype, '1');
  let inheritedSetterCalls = 0;
  let setterGuardedTokenSet = null;
  let setterGuardError = null;
  let setterCallSamples = '';
  const makeInheritedIndexSetter = index => function () {
    inheritedSetterCalls += 1;
    if (inheritedSetterCalls <= 8) {
      setterCallSamples += '\n--- inherited Array.prototype[' + index + '] write ---\n'
        + String(new Error().stack);
    }
  };
  try {
    Object.defineProperty(Array.prototype, '0', {
      set: makeInheritedIndexSetter(0),
      enumerable: false,
      configurable: true
    });
    Object.defineProperty(Array.prototype, '1', {
      set: makeInheritedIndexSetter(1),
      enumerable: false,
      configurable: true
    });
    setterGuardedTokenSet = buildLiveMechanicsHypothesisSet({
      ...input,
      currentRoster: tokenRoster,
      currentLegalActions: tokenCandidates
    });
  } catch (error) {
    setterGuardError = error;
  } finally {
    if (originalArrayZero) Object.defineProperty(Array.prototype, '0', originalArrayZero);
    else delete Array.prototype[0];
    if (originalArrayOne) Object.defineProperty(Array.prototype, '1', originalArrayOne);
    else delete Array.prototype[1];
  }
  assert.equal(setterGuardError, null,
    'Native token candidate materialization must complete while inherited numeric setters are installed; error='
      + String(setterGuardError && setterGuardError.stack));
  assert.equal(inheritedSetterCalls, 0,
    'candidate bindings and settlement options must be published through captured own-data writes; samples='
      + setterCallSamples);
  assert.ok(setterGuardedTokenSet,
    'the setter-guarded provider must return a complete token hypothesis set');
  const setterGuardedPolicies = [];
  for (const scenario of setterGuardedTokenSet.scenarios) {
    for (const trace of scenario.hypothesisTrace) {
      if (trace.engineAssumptions?.tokenTransitionPolicy) {
        setterGuardedPolicies.push(trace.engineAssumptions.tokenTransitionPolicy);
      }
    }
  }
  const setterGuardedPolicySignatures = new Set(setterGuardedPolicies.map(signature));
  assert.equal(setterGuardedTokenSet.coverage.generatedScenarioCount,
    tokenSet.coverage.generatedScenarioCount,
    'the inherited-setter guard must preserve the complete Frostfire × token world product');
  assert.equal(setterGuardedPolicySignatures.size, 8,
    'both current token candidates must retain all four distinct zero-gain settlement alternatives');
  assert.deepEqual([...setterGuardedPolicySignatures].sort(), distinct.slice().sort(),
    'the setter-guarded materializer must preserve the exact baseline policy alternatives');
  assert.equal(setterGuardedPolicies.length, policyRows.length,
    'canonical baseline worlds remain policy-free in both guarded and unguarded products');
  assert.equal(new Set(setterGuardedPolicies.map(policy =>
    policy.candidateExecutionIdentity)).size, 2,
  'the inherited-setter guard must retain both exact Native action identities');
}
 
console.log('Live mechanics hypothesis provider contract passed: Aegis worlds remain available; R246 unitKey attack identities retain Runic Momentum/Runebound Slash candidate gaps; Poison/Bleed/Burn refresh clocks and defeated-applier cleanup remain unweighted; Judgment Seal source-death clocks remain unmodeled.');
