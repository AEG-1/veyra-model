'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const Effects = require('../src/core/effects.js');
const NativeTransition = require('../src/core/native_transition.js');
const LiveMechanicsHypotheses = require('../src/strategy/live_mechanics_hypothesis_provider.js');
const EngineAssumptions = require('../src/core/hypothesis_engine_assumptions.js');
const LiveHypothesis = require('../src/strategy/live_hypothesis_decision.js');
const StrategicPolicy = require('../src/strategy/strategic_policy.js');
const PartyAp = require('../src/strategy/party_ap_reapplication_hypothesis_provider.js');

const sourceCursor = {
  sinceLogId: 40,
  lastLogId: 41,
  status: 'contiguous_response_batch_only'
};

function makeUnit(id, side, options = {}) {
  const party = options.partyArmorPenBuff ?? 0;
  const turns = options.partyArmorPenTurns ?? 0;
  const applierId = options.partyArmorPenApplierId ?? null;
  const skip = options.partyArmorPenSkipNextOwnerEnd ?? false;
  const armorPen = options.armorPenBuff ?? party;
  return {
    id,
    side,
    class: side === 'ally' ? 'Paladin' : 'Warrior',
    sourceFieldStates: {
      armorPenBuff: armorPen === 0 ? 'number_zero' : 'number_positive',
      partyArmorPenBuff: party === 0 ? 'number_zero' : 'number_positive',
      partyArmorPenTurns: turns === 0 ? 'number_zero' : 'number_positive',
      partyArmorPenApplierId: applierId === null ? 'null' : 'nonempty_string',
      partyArmorPenSkipNextOwnerEnd: skip ? 'boolean_true' : 'boolean_false'
    },
    position: Number(id.slice(-1)),
    alive: true,
    hp: 100,
    maxHP: 100,
    shield: 0,
    resource: options.resource ?? 0,
    resourceMax: 100,
    tokens: options.tokens ?? 0,
    tokensMax: options.tokensMax ?? 100,
    armorPenBuff: armorPen,
    partyArmorPenBuff: party,
    partyArmorPenTurns: turns,
    partyArmorPenApplierId: applierId,
    partyArmorPenSkipNextOwnerEnd: skip,
    poisonTurns: 0,
    bleedStacks: 0,
    bleedTurns: 0,
    burnTurns: 0,
    stunTurns: 0,
    debuffCount: 0,
    frostfireEffects: [],
    dotOwnerStartTicksApplied: false,
    effects: [],
    debuffs: [],
    targetMarks: []
  };
}

function makeBaseline() {
  return [
    makeUnit('ally-1', 'ally', {
      armorPenBuff: 0.25,
      partyArmorPenBuff: 0.10,
      partyArmorPenTurns: 1,
      partyArmorPenApplierId: 'ally-1',
      partyArmorPenSkipNextOwnerEnd: false
    }),
    makeUnit('ally-2', 'ally', { resource: 0, tokens: 3, tokensMax: 40, armorPenBuff: 0.15 }),
    makeUnit('ally-3', 'ally', { armorPenBuff: 0.15 }),
    makeUnit('ally-4', 'ally', { armorPenBuff: 0.15 }),
    makeUnit('ally-5', 'ally', { armorPenBuff: 0.15 }),
    makeUnit('enemy-1', 'enemy'),
    makeUnit('enemy-2', 'enemy'),
    makeUnit('enemy-3', 'enemy'),
    makeUnit('enemy-4', 'enemy'),
    makeUnit('enemy-5', 'enemy')
  ];
}

function makeLegalAction() {
  return {
    actionId: 'sanctified-breach',
    actorId: 'ally-2',
    skill: { name: 'Sanctified Breach', kind: 'support', cost: 3 },
    kind: 'support',
    targetId: null,
    targetIds: [],
    targetCount: 5,
    expiryClock: 'recipient_owner_turn',
    turnBonus: 1,
    resourceTransition: {
      gain: 25,
      max: 100,
      consumeAtMax: false,
      gainOnlyIfAlive: true
    },
    tokenTransition: {
      cost: 3,
      gain: 0,
      max: 40,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  };
}

const baseline = makeBaseline();
function buildPartyApHypotheses(baselineState) {
  return PartyAp.buildPartyApReapplicationHypothesisSet({
    matchId: 818,
    turnNo: 2,
    actorId: 'ally-2',
    baselineState,
    sourceCursor
  });
}

const nativeIdToBattleKey = Object.fromEntries([
  ...Array.from({ length: 5 }, (_, index) => [
    'ally-' + (index + 1), 'ally:' + (index + 1)
  ]),
  ...Array.from({ length: 5 }, (_, index) => [
    'enemy-' + (index + 1), 'enemy:' + (index + 1)
  ])
]);
const emptyLiveEventEvidence = {
  matchId: 818,
  turnNo: 2,
  cursor: sourceCursor,
  logRows: [],
  attackObservations: [],
  supportObservations: [],
  effectObservations: []
};
function buildLivePartyApSet(currentRoster) {
  return LiveMechanicsHypotheses.buildLiveMechanicsHypothesisSet({
    matchId: 818,
    turnNo: 2,
    actorId: 'ally-2',
    currentRoster,
    nativeIdToBattleKey,
    eventEvidence: emptyLiveEventEvidence,
    decisionModule: LiveHypothesis
  });
}

// R244 does not currently project the internal Party AP clock/applier tuple.
// A full Paladin roster with missing source classifications must therefore
// remain explicitly unmodeled, not inherit default zeros and claim inactivity.
{
  const r244LikeRoster = structuredClone(baseline);
  delete r244LikeRoster[0].sourceFieldStates.partyArmorPenBuff;
  const live = buildLivePartyApSet(r244LikeRoster);
  assert.equal(live.coverage.hypothesisGroupCount, 0);
  assert.equal(live.coverage.generatedScenarioCount, 1);
  assert.ok(live.coverage.unmodeledMechanics.some(row =>
    row.mechanic === 'Party AP reapplication'
      && row.disposition === 'current_roster_baseline_unresolved'
      && row.baselineSourcePaths.includes(
        'currentRoster.sameSideLivingRecipients[*].partyArmorPenBuff'
      )
  ));
  assert.equal(live.hiddenStateSet.probabilitiesAssigned, false);
}

// Party AP is a Sanctified Breach axis only for classes that can own that
// action. Non-casters and incomplete recipient sets do not gain fake worlds
// or noisy unmodeled rows from a mechanic that cannot be cast.
{
  const nonCaster = structuredClone(baseline);
  nonCaster[1].class = 'Cleric';
  assert.equal(buildLivePartyApSet(nonCaster), null);

  const partialRoster = structuredClone(baseline.slice(0, 3));
  const partialMap = {
    'ally-1': 'ally:1',
    'ally-2': 'ally:2',
    'ally-3': 'ally:3'
  };
  const partial = LiveMechanicsHypotheses.buildLiveMechanicsHypothesisSet({
    matchId: 818,
    turnNo: 2,
    actorId: 'ally-2',
    currentRoster: partialRoster,
    nativeIdToBattleKey: partialMap,
    eventEvidence: emptyLiveEventEvidence,
    decisionModule: LiveHypothesis
  });
  assert.equal(partial, null);
}

const invalidOwnerSide = makeBaseline();
invalidOwnerSide[1].side = 'spectator';
assert.throws(
  () => buildPartyApHypotheses(invalidOwnerSide),
  /baseline unit side must be canonical ally or enemy/
);
const invalidTeammateSide = makeBaseline();
invalidTeammateSide[2].side = 'neutral';
assert.throws(
  () => buildPartyApHypotheses(invalidTeammateSide),
  /baseline unit side must be canonical ally or enemy/
);

const missingActiveApplier = makeBaseline();
missingActiveApplier[0].partyArmorPenApplierId = null;
missingActiveApplier[0].sourceFieldStates.partyArmorPenApplierId = 'null';
assert.throws(
  () => buildPartyApHypotheses(missingActiveApplier),
  /Active Party AP recipient requires a positive buff\/owner-turn clock and a known same-side applier/
);
const wrongSideActiveApplier = makeBaseline();
wrongSideActiveApplier[0].partyArmorPenApplierId = 'enemy-1';
assert.throws(
  () => buildPartyApHypotheses(wrongSideActiveApplier),
  /Active Party AP recipient requires a positive buff\/owner-turn clock and a known same-side applier/
);
const orphanedInactiveApplier = makeBaseline();
orphanedInactiveApplier[2].partyArmorPenApplierId = 'ally-1';
orphanedInactiveApplier[2].sourceFieldStates.partyArmorPenApplierId = 'nonempty_string';
assert.throws(
  () => buildPartyApHypotheses(orphanedInactiveApplier),
  /Inactive Party AP recipient must have an empty applier ledger/
);
const inconsistentExpiryClock = makeBaseline();
inconsistentExpiryClock[0].partyArmorPenTurns = 0;
inconsistentExpiryClock[0].sourceFieldStates.partyArmorPenTurns = 'number_zero';
assert.throws(
  () => buildPartyApHypotheses(inconsistentExpiryClock),
  /Active Party AP recipient requires a positive buff\/owner-turn clock and a known same-side applier/
);

const missingPartyApSidecar = makeBaseline();
delete missingPartyApSidecar[0].sourceFieldStates.partyArmorPenBuff;
assert.throws(
  () => buildPartyApHypotheses(missingPartyApSidecar),
  /Party AP partyArmorPenBuff requires a source-bound own-data value and classification/,
  'default Engine values cannot stand in for missing Party AP source evidence'
);

const mismatchedPartyApSidecar = makeBaseline();
mismatchedPartyApSidecar[0].sourceFieldStates.partyArmorPenTurns = 'number_zero';
assert.throws(
  () => buildPartyApHypotheses(mismatchedPartyApSidecar),
  /Party AP partyArmorPenTurns source classification conflicts/,
  'the Party AP source sidecar must agree with every projected tuple value'
);

const accessorBaseline = makeBaseline();
let baselineGetterCalls = 0;
Object.defineProperty(accessorBaseline[1], 'side', {
  configurable: true,
  enumerable: true,
  get() {
    baselineGetterCalls += 1;
    return 'ally';
  }
});
assert.throws(
  () => buildPartyApHypotheses(accessorBaseline),
  /baseline unit.side must be an own data property/
);
assert.equal(baselineGetterCalls, 0,
  'baseline own-data validation must reject accessor-backed fields without invoking getters');

const proxyBaseline = makeBaseline();
let baselineProxyGetCalls = 0;
proxyBaseline[1] = new Proxy(proxyBaseline[1], {
  get(target, key, receiver) {
    baselineProxyGetCalls += 1;
    return Reflect.get(target, key, receiver);
  }
});
assert.throws(
  () => buildPartyApHypotheses(proxyBaseline),
  /could not be cloned/
);
assert.equal(baselineProxyGetCalls, 0,
  'baseline validation must not invoke Proxy get traps before the clone boundary rejects the Proxy');

const hostileProxyBaseline = makeBaseline();
let baselineDescriptorTrapCalls = 0;
let hostileProxyGetCalls = 0;
hostileProxyBaseline[1] = new Proxy(hostileProxyBaseline[1], {
  getOwnPropertyDescriptor(target, key) {
    if (key === 'side') {
      baselineDescriptorTrapCalls += 1;
      throw new Error('hostile baseline descriptor trap');
    }
    return Reflect.getOwnPropertyDescriptor(target, key);
  },
  get(target, key, receiver) {
    hostileProxyGetCalls += 1;
    return Reflect.get(target, key, receiver);
  }
});
assert.throws(
  () => buildPartyApHypotheses(hostileProxyBaseline),
  /baseline unit.side descriptor inspection failed/
);
assert.equal(baselineDescriptorTrapCalls, 1,
  'a hostile descriptor trap must be caught at the first failing field');
assert.equal(hostileProxyGetCalls, 0,
  'baseline descriptor validation must not fall back to ordinary property reads');

const set = buildPartyApHypotheses(baseline);
assert.equal(set.schema, 'veyra.live_mechanics_hypothesis_set.v1.1.0');
assert.equal(set.hiddenStateSet.complete, false);
assert.equal(set.hiddenStateSet.probabilitiesAssigned, false);
assert.equal(set.coverage.hypothesisGroupCount, 1);
assert.equal(set.coverage.generatedScenarioCount, 4);
assert.equal(set.coverage.truncated, false);
assert.equal(set.coverage.probabilitiesAssigned, false);
assert.equal(Effects.partyArmorPenetration.toString().includes('src/strategy/live_hypothesis_decision.js'), false,
  'core effects must not import the strategy hypothesis scorer');
assert.deepEqual(set.scenarios.map(row => row.hypothesisTrace[0].optionId), [
  'reject-reapplication',
  'refresh-preserve-source',
  'replace-latest',
  'additive-refresh-latest'
]);
assert.equal(baseline[0].partyArmorPenBuff, 0.10,
  'building hypotheses must not mutate the observed baseline');
assert.equal(baseline[1].resource, 0);

const nativeIdToBattleKey = Object.fromEntries(baseline.map(unit => [unit.id, unit.id]));
const liveEventEvidence = {
  matchId: 818,
  turnNo: 2,
  cursor: sourceCursor,
  logRows: [],
  supportObservations: [],
  effectObservations: [],
  attackObservations: []
};
const liveHypothesisSet = LiveMechanicsHypotheses.buildLiveMechanicsHypothesisSet({
  matchId: 818,
  turnNo: 2,
  actorId: 'ally-2',
  currentRoster: structuredClone(baseline),
  nativeIdToBattleKey,
  eventEvidence: liveEventEvidence,
  decisionModule: LiveHypothesis
});
assert.equal(liveHypothesisSet.coverage.hypothesisGroupCount, 1,
  'the maintained live provider must consume the Party AP hypothesis provider');
assert.equal(liveHypothesisSet.coverage.generatedScenarioCount, 4);
assert.deepEqual(
  liveHypothesisSet.scenarios.map(row => row.hypothesisTrace[0].groupId),
  Array(4).fill('party-ap-reapplication-policy')
);
const inactivePartyApRoster = structuredClone(baseline);
for (const unit of inactivePartyApRoster.slice(0, 5)) {
  unit.armorPenBuff -= unit.partyArmorPenBuff;
  unit.partyArmorPenBuff = 0;
  unit.partyArmorPenTurns = 0;
  unit.partyArmorPenApplierId = null;
  unit.partyArmorPenSkipNextOwnerEnd = false;
}
assert.equal(LiveMechanicsHypotheses.buildLiveMechanicsHypothesisSet({
  matchId: 818,
  turnNo: 2,
  actorId: 'ally-2',
  currentRoster: inactivePartyApRoster,
  nativeIdToBattleKey,
  eventEvidence: liveEventEvidence,
  decisionModule: LiveHypothesis
}), null, 'an explicitly inactive Party AP ledger does not generate reapplication worlds');
const incompletePartyApRoster = structuredClone(baseline);
delete incompletePartyApRoster[2].partyArmorPenApplierId;
const incompletePartyApSet = LiveMechanicsHypotheses.buildLiveMechanicsHypothesisSet({
  matchId: 818,
  turnNo: 2,
  actorId: 'ally-2',
  currentRoster: incompletePartyApRoster,
  nativeIdToBattleKey,
  eventEvidence: liveEventEvidence,
  decisionModule: LiveHypothesis
});
assert.ok(incompletePartyApSet,
  'an incomplete Party AP baseline remains visible even when no other mechanic group is present');
assert.equal(incompletePartyApSet.coverage.mechanicCoverageComplete, false,
  'unknown Party AP source state must not be reported as complete mechanic coverage');
assert.equal(incompletePartyApSet.coverage.unmodeledMechanics.length, 1);
assert.equal(incompletePartyApSet.coverage.unmodeledMechanics[0].mechanic, 'Party AP reapplication');
assert.equal(incompletePartyApSet.coverage.unmodeledMechanics[0].disposition,
  'current_roster_baseline_unresolved');
assert.deepEqual(incompletePartyApSet.coverage.unmodeledMechanics[0].eventLogIds, [],
  'roster-only uncertainty must not be attributed to an unrelated combat log row');
assert.ok(incompletePartyApSet.coverage.unmodeledMechanics[0].baselineSourcePaths.includes(
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenApplierId'));
assert.deepEqual(incompletePartyApSet.coverage.unmodeledMechanics[0].evidenceRefs, [
  'live-response:818:turn:2:roster'
]);
assert.equal(incompletePartyApSet.scenarios.length, 1,
  'an unmodeled Party AP baseline permits only the diagnostic baseline scenario');

const incompleteWithAegisEvidence = {
  ...liveEventEvidence,
  logRows: [{ logId: 41, kind: 'support', hasDetails: true, hasFormula: true }],
  supportObservations: [{
    logId: 41,
    actor: { key: 'ally-1', side: 'ally' },
    target: { key: 'ally-3', side: 'ally' },
    skill: { name: 'Aegis Intervention' }
  }]
};
const incompleteAlongsideAegis = LiveMechanicsHypotheses.buildLiveMechanicsHypothesisSet({
  matchId: 818,
  turnNo: 2,
  actorId: 'ally-2',
  currentRoster: incompletePartyApRoster,
  nativeIdToBattleKey,
  eventEvidence: incompleteWithAegisEvidence,
  decisionModule: LiveHypothesis
});
assert.equal(incompleteAlongsideAegis.coverage.hypothesisGroupCount, 2,
  'independent Aegis duration and overkill groups remain available');
assert.equal(incompleteAlongsideAegis.coverage.generatedScenarioCount, 6);
assert.equal(incompleteAlongsideAegis.coverage.mechanicCoverageComplete, false,
  'independent Aegis worlds must not hide an unknown Party AP baseline');
assert.ok(incompleteAlongsideAegis.coverage.unmodeledMechanics.some(row =>
  row.mechanic === 'Party AP reapplication'
    && row.disposition === 'current_roster_baseline_unresolved'));

// Four independent Aegis recipient lifecycle axes plus the shared two-option
// allocation policy produce 162 worlds. Adding four Party AP modes would
// exceed the current 256-world cap, so retain all Aegis worlds and report Party
// AP as unmodeled instead of truncating either dimension.
const cappedAegisEvidence = {
  ...liveEventEvidence,
  cursor: { ...sourceCursor, lastLogId: 44 },
  logRows: [41, 42, 43, 44].map(logId => ({
    logId, kind: 'support', hasDetails: true, hasFormula: true
  })),
  supportObservations: [
    { logId: 41, actor: { key: 'ally:1', side: 'ally' }, target: { key: 'ally:2', side: 'ally' }, skill: { name: 'Aegis Intervention' } },
    { logId: 42, actor: { key: 'ally:1', side: 'ally' }, target: { key: 'ally:3', side: 'ally' }, skill: { name: 'Aegis Intervention' } },
    { logId: 43, actor: { key: 'ally:1', side: 'ally' }, target: { key: 'ally:4', side: 'ally' }, skill: { name: 'Aegis Intervention' } },
    { logId: 44, actor: { key: 'ally:1', side: 'ally' }, target: { key: 'ally:5', side: 'ally' }, skill: { name: 'Aegis Intervention' } }
  ]
};
const cappedPartyApSet = LiveMechanicsHypotheses.buildLiveMechanicsHypothesisSet({
  matchId: 818,
  turnNo: 2,
  actorId: 'ally-2',
  currentRoster: structuredClone(baseline),
  nativeIdToBattleKey,
  eventEvidence: cappedAegisEvidence,
  decisionModule: LiveHypothesis
});
assert.equal(cappedPartyApSet.coverage.theoreticalScenarioCount, 162,
  'four three-way Aegis lifecycle axes cross the shared two-way allocation axis');
assert.equal(cappedPartyApSet.coverage.truncated, false,
  'no existing Aegis alternatives are truncated to make room for Party AP');
assert.equal(cappedPartyApSet.coverage.mechanicCoverageComplete, false,
  'the valid but omitted Party AP group is an explicit mechanic coverage gap');
const cappedPartyApGap = cappedPartyApSet.coverage.unmodeledMechanics.find(row =>
  row.mechanic === 'Party AP reapplication');
assert.ok(cappedPartyApGap);
assert.equal(cappedPartyApGap.disposition, 'scenario_product_limit_exceeded');
assert.deepEqual(cappedPartyApGap.eventLogIds, [],
  'current-roster coverage gaps are not misattributed to a combat event');
assert.ok(cappedPartyApGap.baselineSourcePaths.includes(
  'currentRoster.sameSideLivingRecipients[*].partyArmorPenApplierId'));
assert.ok(cappedPartyApGap.evidenceRefs.includes('live-response:818:turn:2:roster'));
assert.equal(cappedPartyApSet.coverage.probabilitiesAssigned, false);
assert.equal(cappedPartyApSet.hiddenStateSet.probabilitiesAssigned, false);
assert.equal(cappedPartyApSet.scenarios.length, cappedPartyApSet.coverage.theoreticalScenarioCount);
assert.ok(cappedPartyApSet.scenarios.every(row => row.probability == null),
  'the cap does not introduce probabilities or weights');

const capCandidate = makeLegalAction();
let capScorerCalls = 0;
const capAnalysis = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet: cappedPartyApSet,
  actorId: 'ally-2',
  legalActions: [capCandidate],
  scoreScenario({ legalActions }) {
    capScorerCalls += 1;
    assert.equal(legalActions.length, 1);
    assert.deepEqual(legalActions[0], capCandidate,
      'all retained Aegis worlds must receive the exact unchanged candidate set');
    return {
      rankedActions: legalActions.map(action => ({ action, decisionScore: 0.5 }))
    };
  }
});
assert.equal(capScorerCalls, cappedPartyApSet.scenarios.length);
assert.equal(capAnalysis.candidateSetUnchangedAcrossWorlds, true);
assert.equal(capAnalysis.liveSubmissionAuthorized, false);
assert.equal(capAnalysis.recommendation.mechanicCoverageComplete, false);
assert.ok(capAnalysis.recommendation.unmodeledMechanics.some(row =>
  row.mechanic === 'Party AP reapplication'
    && row.disposition === 'scenario_product_limit_exceeded'));

const legalAction = makeLegalAction();
const scenariosByPolicy = new Map();
let scorerCalls = 0;
const analysis = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet: set,
  actorId: 'ally-2',
  legalActions: [legalAction],
  scoreScenario({ scenario, legalActions }) {
    scorerCalls += 1;
    assert.equal(legalActions.length, 1);
    assert.deepEqual(legalActions[0], legalAction,
      'every hypothesis receives an isolated clone of the same caller-verified candidate');
    assert.notEqual(legalActions[0], legalAction,
      'world isolation must not alias the caller-owned candidate object');
    assert.equal(legalActions[0].actionId, legalAction.actionId,
      'the candidate execution identity is unchanged across worlds');
    const policy = LiveHypothesis.resolveTrustedHypothesisScenarioPartyApReapplicationPolicy(scenario);
    assert.ok(PartyAp.PARTY_AP_REAPPLICATION_POLICIES.includes(policy));
    scenariosByPolicy.set(policy, scenario);
    const issuedAssumptions = EngineAssumptions
      .readTrustedHypothesisScenarioEngineAssumptions(scenario);
    assert.equal(issuedAssumptions.partyApReapplicationPolicy, policy);
    assert.equal(Object.isFrozen(issuedAssumptions), true);
    assert.equal(
      EngineAssumptions.readTrustedHypothesisScenarioEngineAssumptions({
        hypothesisTrace: [{ engineAssumptions: { partyApReapplicationPolicy: policy } }]
      }),
      null,
      'a copied caller-authored scenario cannot read or manufacture an Engine capability'
    );
    return {
      rankedActions: legalActions.map(action => ({ action, decisionScore: 0.5 }))
    };
  }
});
assert.equal(scorerCalls, 4);
assert.equal(analysis.worldCount, 4);
assert.equal(analysis.candidateSetUnchangedAcrossWorlds, true);
assert.equal(analysis.liveSubmissionAuthorized, false);
assert.equal(scenariosByPolicy.size, 4);

// Aegis allocation and Party AP reapplication are independent Engine
// assumptions and may coexist in one composed world. The private capability
// snapshot must merge distinct allow-listed keys from separate hypothesis
// trace rows without accepting duplicate keys or caller-authored objects.
{
  const partyGroup = PartyAp.buildPartyApReapplicationHypothesisGroup({
    evidenceRef: 'live-response:818:turn:2:roster'
  });
  const aegisGroup = {
    id: 'aegis-redirect-overkill-allocation',
    rationale: 'The allocation policy remains a simulator assumption.',
    evidenceRefs: ['live-response:818:log:41'],
    options: [{
      id: 'cap-each-participant',
      assumption: 'Simulator assumption: cap each participant share at available HP.',
      evidenceClass: 'simulator_assumption',
      patches: [],
      engineAssumptions: { aegisOverkillPolicy: 'cap_at_each_participant_hp' }
    }, {
      id: 'redistribute-overflow',
      assumption: 'Simulator assumption: redistribute overflow to the other participant.',
      evidenceClass: 'simulator_assumption',
      patches: [],
      engineAssumptions: { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' }
    }]
  };
  const combinedSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 818,
    turnNo: 2,
    actorId: 'ally-2',
    baselineState: structuredClone(baseline),
    sourceCursor,
    hypothesisGroups: [aegisGroup, partyGroup],
    maxScenarioCount: 8
  });
  assert.equal(combinedSet.coverage.generatedScenarioCount, 8);
  const combinedScenarios = [];
  let combinedStrategicProbeCount = 0;
  const combinedResult = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: combinedSet,
    actorId: 'ally-2',
    legalActions: [makeLegalAction()],
    scoreScenario({ scenario, legalActions }) {
      const assumptions = EngineAssumptions
        .readTrustedHypothesisScenarioEngineAssumptions(scenario);
      assert.ok(assumptions);
      assert.ok([
        'cap_at_each_participant_hp',
        'redistribute_overflow_to_other_participant'
      ].includes(assumptions.aegisOverkillPolicy));
      assert.ok(PartyAp.PARTY_AP_REAPPLICATION_POLICIES.includes(
        assumptions.partyApReapplicationPolicy
      ));
      assert.deepEqual(Object.keys(assumptions).sort(),
        ['aegisOverkillPolicy', 'partyApReapplicationPolicy']);
      combinedScenarios.push(scenario);
      if (combinedStrategicProbeCount++ === 0) {
        const combinedDecision = StrategicPolicy.chooseStrategicMove({
          state: { combatants: structuredClone(baseline) },
          actorId: 'ally-2',
          legalActions,
          actionResolvers: NativeTransition.createCaptureBackedActionResolvers(),
          hypothesisScenario: scenario,
          luckSamples: 0
        });
        assert.equal(combinedDecision.chosenAction.actionId, 'sanctified-breach');
        assert.equal(combinedDecision.rankedActions[0].deterministic.tokenTransition.after, 0);
        assert.equal(
          combinedDecision.rankedActions[0]._afterState.find(unit => unit.id === 'ally-1').partyArmorPenBuff,
          0.10
        );
        assert.equal(
          combinedDecision.rankedActions[0]._afterState.find(unit => unit.id === 'ally-2').resource,
          25
        );
      }
      return {
        rankedActions: legalActions.map(action => ({ action, decisionScore: 0.5 }))
      };
    }
  });
  assert.equal(combinedResult.worldPolicyEvaluations.length, 8);
  assert.equal(combinedResult.liveSubmissionAuthorized, false);
  assert.equal(combinedScenarios.length, 8);
  assert.equal(combinedStrategicProbeCount, 8);
}

const expectedPolicies = {
  reject_reapplication: {
    partyBuff: 0.10,
    armorBuff: 0.25,
    applierId: 'ally-1',
    skip: false,
    disposition: 'reapplication_rejected'
  },
  refresh_preserve_source: {
    partyBuff: 0.10,
    armorBuff: 0.25,
    applierId: 'ally-1',
    skip: false,
    disposition: 'reapplication_applied'
  },
  replace_latest: {
    partyBuff: 0.10,
    armorBuff: 0.25,
    applierId: 'ally-2',
    skip: false,
    disposition: 'reapplication_applied'
  },
  additive_refresh_latest: {
    partyBuff: 0.20,
    armorBuff: 0.35,
    applierId: 'ally-2',
    skip: false,
    disposition: 'reapplication_applied'
  }
};

const nativeSanctifiedBreachResolver =
  NativeTransition.createCaptureBackedActionResolvers()['Sanctified Breach'];

for (const [policy, expected] of Object.entries(expectedPolicies)) {
  const scenario = scenariosByPolicy.get(policy);
  assert.ok(scenario, 'the scorer must issue a capability for ' + policy);
  const state = structuredClone(baseline);
  const actor = state.find(unit => unit.id === 'ally-2');
  const action = makeLegalAction();
  const result = nativeSanctifiedBreachResolver({
    state,
    actor,
    action,
    hypothesisScenario: scenario,
    applyResourceTransitionToResolverState: true
  });

  assert.notStrictEqual(result.afterState, state,
    'the captured Native resolver stages changes on a detached roster');
  assert.deepEqual(state, baseline,
    'a failed or successful policy application never partially mutates the caller roster');
  assert.equal(result.supportEffect.reapplicationPolicy, policy);
  assert.equal(result.supportEffect.applied, policy !== 'reject_reapplication');
  assert.equal(result.supportEffect.recipientIds.length, 5);
  assert.deepEqual(result.uncertainty.map(row => row.code),
    policy === 'reject_reapplication' ? ['STRATEGY_PARTY_AP_REAPPLICATION_REJECTED'] : []);
  const afterActor = result.afterState.find(unit => unit.id === 'ally-2');
  assert.equal(afterActor.resource, 25,
    'the staged Native resolver applies Sanctified Breach advanced-resource gain exactly once');
  assert.equal(result.resourceEvent.appliedGain, 25);
  assert.equal(afterActor.tokens, 3,
    'the resolver does not spend action tokens; the maintained strategy token ledger owns that transition');

  const activeRecipient = result.afterState.find(unit => unit.id === 'ally-1');
  assert.equal(activeRecipient.partyArmorPenBuff, expected.partyBuff);
  assert.equal(activeRecipient.armorPenBuff, expected.armorBuff);
  assert.equal(activeRecipient.partyArmorPenTurns, 1);
  assert.equal(activeRecipient.partyArmorPenApplierId, expected.applierId);
  assert.equal(activeRecipient.partyArmorPenSkipNextOwnerEnd, expected.skip);

  for (const id of ['ally-2', 'ally-3', 'ally-4', 'ally-5']) {
    const recipient = result.afterState.find(unit => unit.id === id);
    if (policy === 'reject_reapplication') {
      assert.equal(recipient.partyArmorPenBuff, 0);
      assert.equal(recipient.armorPenBuff, 0.15);
      assert.equal(recipient.partyArmorPenTurns, 0);
      assert.equal(recipient.partyArmorPenApplierId, null);
      assert.equal(recipient.partyArmorPenSkipNextOwnerEnd, false);
    } else {
      assert.equal(recipient.partyArmorPenBuff, 0.10);
      assert.equal(recipient.armorPenBuff, 0.25);
      assert.equal(recipient.partyArmorPenTurns, 1);
      assert.equal(recipient.partyArmorPenApplierId, 'ally-2');
      assert.equal(recipient.partyArmorPenSkipNextOwnerEnd, id === 'ally-2');
    }
  }

  // The maintained StrategicPolicy path must forward this exact scorer-issued
  // scenario into the Native Sanctified Breach resolver, without changing the
  // caller-certified candidate identity or its token-cost transition.
  const strategicState = { combatants: structuredClone(baseline) };
  const decision = StrategicPolicy.chooseStrategicMove({
    state: strategicState,
    actorId: 'ally-2',
    legalActions: [makeLegalAction()],
    actionResolvers: NativeTransition.createCaptureBackedActionResolvers(),
    hypothesisScenario: scenario,
    luckSamples: 0
  });
  assert.equal(decision.rankedActions.length, 1);
  assert.equal(decision.chosenAction.actionId, 'sanctified-breach');
  assert.equal(decision.rankedActions[0].deterministic.tokenTransition.after, 0);
  assert.equal(decision.rankedActions[0].deterministic.stateDelta.actorHpDelta, 0);
  const after = decision.rankedActions[0]._afterState;
  assert.ok(Array.isArray(after));
  assert.equal(after.find(unit => unit.id === 'ally-2').resource, 25,
    'StrategicPolicy carries the action resource gain with the Party AP resolver outcome');
  assert.equal(after.find(unit => unit.id === 'ally-1').partyArmorPenApplierId, expected.applierId);
  assert.equal(after.find(unit => unit.id === 'ally-1').partyArmorPenBuff, expected.partyBuff);
}

const defaultState = structuredClone(baseline.slice(0, 5));
const defaultBefore = JSON.stringify(defaultState);
assert.throws(
  () => Effects.partyArmorPenetration(defaultState, 0.10, 1, { appliedById: 'ally-2' }),
  error => error && error.code === 'STRATEGY_PARTY_AP_STACKING_UNRESOLVED'
);
assert.equal(JSON.stringify(defaultState), defaultBefore,
  'the ordinary effect helper remains fail-closed and atomic without a hypothesis policy');

// The actual Native captured resolver must not inherit a strategy scenario's
// simulator-only reapplication policy. Its regular call shape has no scenario
// capability and must reject the active recipient atomically.
const nativeState = structuredClone(baseline.slice(0, 5));
const nativeBefore = JSON.stringify(nativeState);
const nativeResolver = NativeTransition.createCaptureBackedActionResolvers()['Sanctified Breach'];
assert.throws(
  () => nativeResolver({
    state: nativeState,
    actor: nativeState.find(unit => unit.id === 'ally-2'),
    action: makeLegalAction()
  }),
  error => error && error.code === 'STRATEGY_PARTY_AP_STACKING_UNRESOLVED'
);
assert.equal(JSON.stringify(nativeState), nativeBefore,
  'Native Sanctified Breach must stay fail-closed and must not partially reapply Party AP');

const invalidState = structuredClone(baseline.slice(0, 5));
const invalidBefore = JSON.stringify(invalidState);
assert.throws(
  () => Effects.partyArmorPenetration(invalidState, 0.10, 1, {
    appliedById: 'ally-2',
    reapplicationPolicy: 'additive_refresh_latest'
  }),
  error => error && error.code === 'STRATEGY_PARTY_AP_STACKING_UNRESOLVED',
  'a caller-authored policy string cannot bypass the scorer-issued scenario boundary'
);
assert.equal(JSON.stringify(invalidState), invalidBefore);

assert.throws(
  () => Effects.partyArmorPenetration(invalidState, 0.10, 1, {
    appliedById: 'ally-2',
    hypothesisScenario: {
      hypothesisTrace: [{
        engineAssumptions: { partyApReapplicationPolicy: 'additive_refresh_latest' },
        evidenceClass: 'simulator_assumption'
      }]
    }
  }),
  /exact scorer-issued hypothesis scenario/
);
assert.equal(JSON.stringify(invalidState), invalidBefore);

const incompleteBaseline = structuredClone(baseline);
delete incompleteBaseline[2].partyArmorPenApplierId;
assert.throws(
  () => PartyAp.validateReapplicationBaseline(incompleteBaseline, 'ally-2'),
  /partyArmorPenApplierId must be an own data property/
);

assert.throws(
  () => LiveHypothesis.resolveTrustedHypothesisScenarioPartyApReapplicationPolicy({
    hypothesisTrace: [{
      engineAssumptions: { partyApReapplicationPolicy: 'replace_latest' },
      evidenceClass: 'simulator_assumption'
    }]
  }),
  /exact scenario issued by the maintained live hypothesis scorer/
);

const clonedScenario = structuredClone(scenariosByPolicy.get('replace_latest'));
assert.equal(EngineAssumptions.readTrustedHypothesisScenarioEngineAssumptions(clonedScenario), null,
  'a structured clone of a scorer scenario cannot carry its private Engine capability');
assert.throws(
  () => Effects.partyArmorPenetration(structuredClone(baseline.slice(0, 5)), 0.10, 1, {
    appliedById: 'ally-2',
    hypothesisScenario: clonedScenario
  }),
  /exact scorer-issued hypothesis scenario/
);

console.log('Party AP reapplication hypothesis contract passed (4 scorer-issued policies, Native/StrategicPolicy integration, fail-closed default).');
