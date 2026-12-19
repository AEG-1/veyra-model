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

// Direct builder snapshots must survive an inherited numeric setter. This
// covers roster identity, Taunt/Frostfire sidecar preflight and scenario output,
// independently of the per-world scorer's later provider callback guard.
{
  const originalDefineProperty = Object.defineProperty;
  const originalIndexZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  let setterCalls = 0;
  let result = null;
  let failure = null;
  try {
    originalDefineProperty(Array.prototype, '0', {
      configurable: true,
      enumerable: false,
      set() { setterCalls += 1; }
    });
    try {
      result = LiveHypothesis.buildLiveHypothesisSet({
        matchId: 7001,
        turnNo: 4,
        actorId: 'actor',
        baselineState: structuredClone(baselineState),
        sourceCursor,
        hypothesisGroups: groups
      });
    } catch (error) {
      failure = error;
    }
  } finally {
    if (originalIndexZero) originalDefineProperty(Array.prototype, '0', originalIndexZero);
    else delete Array.prototype[0];
  }
  assert.equal(failure, null,
    'the hypothesis builder must not lose roster/scenario rows through an inherited index setter');
  assert.equal(setterCalls, 0,
    'all builder-owned array slots must be published as own data properties');
  assert.equal(result?.coverage?.generatedScenarioCount, 3,
    'the builder must preserve the complete three-scenario Taunt/Aegis envelope');
  assert.equal(result?.coverage?.truncated, false);
  assert.equal(result?.hiddenStateSet?.probabilitiesAssigned, false);
}

// Restore and build the ordinary baseline set used by the rest of this contract.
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

// Taunt hypotheses set only the caster-owned three-field Engine tuple.
// The logged target is provenance, never the recipient of the aura patch.
{
  const tauntBaseline = structuredClone(baselineState);
  tauntBaseline[2].sourceFieldStates = {
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'absent',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  };
  const tauntBaselineBefore = structuredClone(tauntBaseline);
  const tauntTuple = (turns, skip, source) => ({
    tauntTurnsRemaining: turns,
    tauntSkipNextOwnerEnd: skip,
    tauntSource: source
  });
  const tauntGroups = [{
    id: 'taunt-caster-owned-current-cursor',
    rationale: 'A final same-response Taunt candidate event binds the caster and a logged target without proving application.',
    evidenceRefs: ['live-response:7001:log:41'],
    options: [
      {
        id: 'inactive-or-expired',
        assumption: 'No active caster-owned Taunt remains at the current cursor.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'enemy',
          path: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'],
          op: 'set',
          value: tauntTuple(0, false, null)
        }]
      },
      {
        id: 'active-caster-owned-taunt',
        assumption: 'One Engine-shaped caster-owned Taunt action remains.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'enemy',
          path: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'],
          op: 'set',
          value: tauntTuple(1, false, 'Taunt')
        }]
      }
    ]
  }];
  const tauntSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: tauntBaseline, sourceCursor, hypothesisGroups: tauntGroups
  });
  assert.equal(tauntSet.coverage.hypothesisGroupCount, 1);
  assert.equal(tauntSet.coverage.generatedScenarioCount, 2);
  assert.equal(tauntSet.hiddenStateSet.probabilitiesAssigned, false);
  assert.deepEqual(tauntSet.scenarios.map(scenario => ({
    option: scenario.hypothesisTrace[0].optionId,
    caster: [
      scenario.initialState.find(unit => unit.id === 'enemy').tauntTurnsRemaining,
      scenario.initialState.find(unit => unit.id === 'enemy').tauntSkipNextOwnerEnd,
      scenario.initialState.find(unit => unit.id === 'enemy').tauntSource
    ],
    loggedTargetHasTuple: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']
      .some(field => Object.hasOwn(scenario.initialState.find(unit => unit.id === 'recipient'), field)),
    evidenceClass: scenario.hypothesisTrace[0].evidenceClass
  })), [
    {
      option: 'inactive-or-expired',
      caster: [0, false, null],
      loggedTargetHasTuple: false,
      evidenceClass: 'simulator_assumption'
    },
    {
      option: 'active-caster-owned-taunt',
      caster: [1, false, 'Taunt'],
      loggedTargetHasTuple: false,
      evidenceClass: 'simulator_assumption'
    }
  ]);
  assert.deepEqual(tauntBaseline[2], tauntBaselineBefore[2],
    'Taunt hypothesis generation must not mutate the source-bound caster baseline');

  const nullPrototypeSidecar = structuredClone(tauntBaseline);
  nullPrototypeSidecar[2].sourceFieldStates = Object.assign(Object.create(null), {
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'absent',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  });
  const nullPrototypeResult = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: nullPrototypeSidecar, sourceCursor, hypothesisGroups: tauntGroups
  });
  assert.equal(nullPrototypeResult.coverage.hypothesisGroupCount, 1,
    'a complete null-prototype sidecar is a valid own-data representation');

  // The public hypothesis builder detaches source descriptors before
  // structuredClone. A Proxy whose reflection traps are not safely readable
  // must remain an explicit unknown rather than being interpreted as absence.
  {
    const proxyBaseline = structuredClone(tauntBaseline);
    const proxySidecar = new Proxy({
      alive: 'boolean_true',
      hp: 'number_positive',
      tauntTurnsRemaining: 'absent',
      tauntSkipNextOwnerEnd: 'absent',
      tauntSource: 'absent'
    }, {
      getPrototypeOf() {
        throw new Error('Proxy sidecar must not reach materializer reflection');
      },
      getOwnPropertyDescriptor() {
        throw new Error('Proxy sidecar must not reach materializer reflection');
      }
    });
    proxyBaseline[2].sourceFieldStates = proxySidecar;
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: proxyBaseline, sourceCursor, hypothesisGroups: tauntGroups
    }), error => error?.code === 'LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
    'the direct hypothesis builder must reject uninspectable Proxy source sidecars before life-state validation');
  }

  // structuredClone discards custom prototypes. Reject an inherited Taunt
  // tuple on the original caster before that inherited source state vanishes.
  let inheritedCasterGetterCalls = 0;
  const inheritedCaster = structuredClone(tauntBaseline);
  const inheritedCasterPrototype = {};
  Object.defineProperty(inheritedCasterPrototype, 'tauntTurnsRemaining', {
    enumerable: true,
    get() {
      inheritedCasterGetterCalls += 1;
      throw new Error('Inherited caster Taunt getter must not execute');
    }
  });
  Object.setPrototypeOf(inheritedCaster[2], inheritedCasterPrototype);
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: inheritedCaster, sourceCursor, hypothesisGroups: tauntGroups
  }), error => error?.code === 'LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
  'an inherited caster Taunt field must be rejected before structuredClone normalizes its prototype');
  assert.equal(inheritedCasterGetterCalls, 0,
    'the direct materializer must reject inherited caster Taunt state without invoking its getter');

  const missingSourceLedger = structuredClone(tauntBaseline);
  delete missingSourceLedger[2].sourceFieldStates;
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: missingSourceLedger, sourceCursor, hypothesisGroups: tauntGroups
  }), error => error?.code === 'LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
  'Taunt hypotheses require the normalizer-bound own-data life-state ledger');

  // Every reachable latch form emitted by the maintained Effects lifecycle
  // must pass the same public hypothesis-builder validator. The fresh latch
  // preserves the action count at owner-end; the consumed latch is the state
  // after that first owner-end. Empowered Rampage also retains its two-action
  // count after latch consumption before the next owner-end decrement.
  const validTauntValues = [
    tauntTuple(1, true, 'Taunt'),
    tauntTuple(1, false, 'Taunt'),
    tauntTuple(1, true, 'Rampage Howl'),
    tauntTuple(2, true, 'Rampage Howl'),
    tauntTuple(1, false, 'Rampage Howl'),
    tauntTuple(2, false, 'Rampage Howl')
  ];
  for (const value of validTauntValues) {
    const valid = structuredClone(tauntGroups);
    valid[0].options[1].patches[0].value = value;
    const validSet = LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: tauntBaseline, sourceCursor, hypothesisGroups: valid
    });
    const caster = validSet.scenarios[1].initialState.find(unit => unit.id === 'enemy');
    assert.deepEqual([
      caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource
    ], [
      value.tauntTurnsRemaining, value.tauntSkipNextOwnerEnd, value.tauntSource
    ], 'the public hypothesis builder must preserve supported Taunt lifecycle tuple ' + JSON.stringify(value));
  }

  const invalidTauntValues = [
    tauntTuple(0, true, null),
    tauntTuple(2, true, 'Taunt'),
    tauntTuple(0, false, 'Rampage Howl'),
    tauntTuple(3, false, 'Rampage Howl'),
    tauntTuple(1, false, 'Observed')
  ];
  for (const value of invalidTauntValues) {
    const invalid = structuredClone(tauntGroups);
    invalid[0].options[1].patches[0].value = value;
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: tauntBaseline, sourceCursor, hypothesisGroups: invalid
    }), TypeError, 'Taunt must reject incoherent or unsupported caster lifecycle tuples');
  }

  const rampageHowlGroups = [{
    id: 'rampage-howl-caster-owned-duration',
    rationale: 'The candidate skill does not establish full Rage consumption or application.',
    evidenceRefs: ['live-response:7001:log:41'],
    options: [
      {
        id: 'rampage-howl-inactive',
        assumption: 'No Rampage Howl aura remains.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'enemy',
          path: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'],
          op: 'set',
          value: tauntTuple(0, false, null)
        }]
      },
      {
        id: 'rampage-howl-base',
        assumption: 'The base one-action Rampage Howl aura remains on its caster.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'enemy',
          path: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'],
          op: 'set',
          value: tauntTuple(1, false, 'Rampage Howl')
        }]
      },
      {
        id: 'rampage-howl-empowered',
        assumption: 'The empowered two-action Rampage Howl aura remains on its caster.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'enemy',
          path: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'],
          op: 'set',
          value: tauntTuple(2, false, 'Rampage Howl')
        }]
      }
    ]
  }];
  const validRampageHowl = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: tauntBaseline, sourceCursor, hypothesisGroups: rampageHowlGroups
  });
  assert.equal(validRampageHowl.coverage.hypothesisGroupCount, 1);
  assert.equal(validRampageHowl.coverage.generatedScenarioCount, 3);
  assert.deepEqual(validRampageHowl.scenarios.map(scenario => {
    const caster = scenario.initialState.find(unit => unit.id === 'enemy');
    return [caster.tauntTurnsRemaining, caster.tauntSkipNextOwnerEnd, caster.tauntSource];
  }), [
    [0, false, null],
    [1, false, 'Rampage Howl'],
    [2, false, 'Rampage Howl']
  ], 'the materializer admits the exact inactive/base/empowered Engine Taunt states');

  const sourceTupleAlreadyPresent = structuredClone(tauntBaseline);
  sourceTupleAlreadyPresent[2].tauntTurnsRemaining = 0;
  sourceTupleAlreadyPresent[2].sourceFieldStates.tauntTurnsRemaining = 'number_zero';
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: sourceTupleAlreadyPresent, sourceCursor, hypothesisGroups: tauntGroups
  }), error => error?.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
  'Taunt must not overwrite a source-present caster tuple');

  const sidecarSaysTauntKnown = structuredClone(tauntBaseline);
  sidecarSaysTauntKnown[2].sourceFieldStates = {
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'number_zero',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  };
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: sidecarSaysTauntKnown, sourceCursor, hypothesisGroups: tauntGroups
  }), error => error?.code === 'LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
  'a non-absent source Taunt state must block both alternatives');

  const partialSidecar = structuredClone(tauntBaseline);
  partialSidecar[2].sourceFieldStates = { alive: 'boolean_true', hp: 'number_positive' };
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: partialSidecar, sourceCursor, hypothesisGroups: tauntGroups
  }), error => error?.code === 'LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
  'a partial source sidecar is not proof that any missing Taunt field is absent');

  for (const inheritedTag of ['absent', 'number_positive', 'malformed_type']) {
    const inheritedSidecar = structuredClone(tauntBaseline);
    inheritedSidecar[2].sourceFieldStates = Object.assign(
      Object.create({ tauntTurnsRemaining: inheritedTag }),
      { alive: 'boolean_true', hp: 'number_positive',
        tauntSkipNextOwnerEnd: 'absent', tauntSource: 'absent' }
    );
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: inheritedSidecar, sourceCursor, hypothesisGroups: tauntGroups
    }), error => error?.code === 'LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
    'inherited source tags cannot establish absence or hide known/malformed values: ' + inheritedTag);
  }

  let inheritedAccessorCalls = 0;
  const inheritedAccessorSidecar = structuredClone(tauntBaseline);
  const inheritedTagPrototype = {};
  Object.defineProperty(inheritedTagPrototype, 'tauntTurnsRemaining', {
    enumerable: true,
    get() { inheritedAccessorCalls += 1; throw new Error('Inherited Taunt tag getter must not execute'); }
  });
  inheritedAccessorSidecar[2].sourceFieldStates = Object.assign(
    Object.create(inheritedTagPrototype),
    { alive: 'boolean_true', hp: 'number_positive',
      tauntSkipNextOwnerEnd: 'absent', tauntSource: 'absent' }
  );
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: inheritedAccessorSidecar, sourceCursor, hypothesisGroups: tauntGroups
  }), error => error?.code === 'LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN');
  assert.equal(inheritedAccessorCalls, 0,
    'inherited accessor-backed Taunt tags must be rejected without getter execution');

  let casterAliveGetterCalls = 0;
  const accessorCaster = structuredClone(tauntBaseline);
  Object.defineProperty(accessorCaster[2], 'alive', {
    enumerable: true,
    get() { casterAliveGetterCalls += 1; throw new Error('Taunt caster alive getter must not execute'); }
  });
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: accessorCaster, sourceCursor, hypothesisGroups: tauntGroups
  }), error => error?.code === 'LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
  'the direct materializer preflights caster state before structuredClone');
  assert.equal(casterAliveGetterCalls, 0,
    'direct materializer caster alive accessors are rejected without getter execution');

  let accessorCalls = 0;
  const accessorSidecar = structuredClone(tauntBaseline);
  const accessorTags = {
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  };
  Object.defineProperty(accessorTags, 'tauntTurnsRemaining', {
    enumerable: true,
    configurable: true,
    get() { accessorCalls += 1; throw new Error('Taunt sidecar getter must not execute'); }
  });
  accessorSidecar[2].sourceFieldStates = accessorTags;
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: accessorSidecar, sourceCursor, hypothesisGroups: tauntGroups
  }), error => error?.code === 'LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN',
  'accessor-backed sidecar tags cannot establish source absence');
  assert.equal(accessorCalls, 0, 'Taunt source sidecar accessors must never execute');

}


// Judgment Seal patches are limited to an explicitly source-absent effects
// field and the exact Engine-shaped one-action source-owned modifier.
{
  const sealBaseline = structuredClone(baselineState);
  sealBaseline[1].effects = [];
  sealBaseline[1].effectsFieldPresent = false;
  sealBaseline[1].effectsFieldState = 'missing';
  const sealGroups = [{
    id: 'judgment-seal-current-cursor',
    rationale: 'A candidate attack row identifies a possible application but not the landed modifier.',
    evidenceRefs: ['live-response:7001:log:41'],
    options: [
      {
        id: 'no-active-modifier',
        assumption: 'No active Judgment Seal modifier remains at the current cursor.',
        evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'recipient', path: ['effects'], op: 'set', value: [] }]
      },
      {
        id: 'active-applier-owned-clock',
        assumption: 'The exact one-action Engine modifier remains owned by the opposing source actor.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'recipient', path: ['effects'], op: 'set',
          value: [{
            key: 'damage_taken', multiplier: 1.32, turns: 1,
            source: 'Judgment Seal', applierId: 'enemy'
          }]
        }]
      }
    ]
  }];
  const sealSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: sealBaseline, sourceCursor, hypothesisGroups: sealGroups
  });
  assert.equal(sealSet.coverage.generatedScenarioCount, 2);
  assert.deepEqual(sealSet.scenarios.map(scenario =>
    scenario.initialState.find(unit => unit.id === 'recipient').effects), [
    [],
    [{
      key: 'damage_taken', multiplier: 1.32, turns: 1,
      source: 'Judgment Seal', applierId: 'enemy'
    }]
  ]);
  assert.deepEqual(sealBaseline[1].effects, [],
    'scenario patching must preserve the source Engine ledger');

  const explicitEffectsBaseline = structuredClone(sealBaseline);
  explicitEffectsBaseline[1].effects = [];
  explicitEffectsBaseline[1].effectsFieldPresent = true;
  explicitEffectsBaseline[1].effectsFieldState = 'empty_array';
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: explicitEffectsBaseline, sourceCursor, hypothesisGroups: sealGroups
  }), error => error && [
    'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'LIVE_HYPOTHESIS_SOURCE_FIELD_UNKNOWN'
  ].includes(error.code),
  'an explicitly projected empty effects array must not be replaced');

  // A persisted Judgment Seal effect may retain a defeated applier identity
  // only when the source roster preserves the exact false/zero life tuple.
  for (const aliveState of ['boolean_false', 'number_zero']) {
    const deadApplierBaseline = structuredClone(sealBaseline);
    const deadApplier = deadApplierBaseline.find(unit => unit.id === 'enemy');
    deadApplier.alive = false;
    deadApplier.hp = 0;
    deadApplier.sourceFieldStates = { alive: aliveState, hp: 'number_zero' };
    const deadApplierSet = LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: deadApplierBaseline, sourceCursor, hypothesisGroups: sealGroups
    });
    assert.equal(deadApplierSet.coverage.generatedScenarioCount, 2);
    assert.deepEqual(
      deadApplierSet.scenarios[1].initialState.find(unit => unit.id === 'recipient').effects,
      [{
        key: 'damage_taken', multiplier: 1.32, turns: 1,
        source: 'Judgment Seal', applierId: 'enemy'
      }],
      'source-confirmed applier death does not erase a simulator-only persistence alternative'
    );
  }

  for (const lifeState of [
    { alive: false, hp: 0 },
    { alive: false, hp: 0, sourceFieldStates: { alive: 'boolean_false', hp: 'number_positive' } },
    { alive: false, hp: 0, sourceFieldStates: { alive: 'nonempty_string', hp: 'number_zero' } },
    { alive: false, hp: 0, sourceFieldStates: { alive: 'boolean_false', hp: 'boolean_false' } }
  ]) {
    const unverifiedDeadApplierBaseline = structuredClone(sealBaseline);
    Object.assign(unverifiedDeadApplierBaseline.find(unit => unit.id === 'enemy'), lifeState);
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: unverifiedDeadApplierBaseline, sourceCursor, hypothesisGroups: sealGroups
    }), /source-valid life state/,
    'missing or contradictory life provenance must not validate a persisted effect on a dead applier');
  }

  const wrongSealRecord = structuredClone(sealGroups);
  wrongSealRecord[0].options[1].patches[0].value[0].multiplier = 1.31;
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: sealBaseline, sourceCursor, hypothesisGroups: wrongSealRecord
  }), /maintained 1.32 one-action damage_taken record/);
}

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



let currentViewerProfileHypothesisSet = null;
// The R244 profile sidecar is bound to the exact response/actor and carries
// zero separately from missing/unknown values into each per-world candidate.
{
  const specs = [
    ['attackCore','attack_core_effective',0],
    ['attackEquipment','equipment_attack',12],
    ['petAttackContribution','pet_attack_contribution',3],
    ['defenseCore','defense_core_effective',25],
    ['defenseEquipment','equipment_defense',0],
    ['petDefenseContribution','pet_defense_contribution',8],
    ['petDefenseRaw','pet_defense_raw_total',9]
  ];
  const makeProfileRoster = () => {
    const roster = structuredClone(baselineState);
    const actor = roster.find(unit => unit.id === 'actor');
    actor.position = 1;
    actor.side = 'ally';
    actor.currentCombatProfile = {
      schema: 'veyra.current_viewer_combat_profile.r244.v1',
      source: 'pvp_battle_state.php',
      temporalScope: 'current_same_response_roster_snapshot',
      profileStage: 'current_effective_combat_channels',
      matchId: 7001,
      turnNo: 4,
      lastLogId: 41,
      actorUnitKey: 'ally:1',
      actorSide: 'ally',
      status: 'complete',
      combatStatChannelsComplete: true,
      fields: specs.map(([engineField, sourceField, value]) => ({
        engineField, sourceField,
        sourcePath: 'teams.ally.players_by_num.1.' + sourceField,
        state: value === 0 ? 'number_zero' : 'number_positive'
      }))
    };
    actor.sourceFieldStates = Object.fromEntries(specs.map(([engineField, sourceField, value]) => [
      sourceField, value === 0 ? 'number_zero' : 'number_positive'
    ]));
    for (const [engineField, , value] of specs) actor[engineField] = value;
    return roster;
  };
  currentViewerProfileHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: makeProfileRoster(), sourceCursor, hypothesisGroups: groups
  });
  assert.equal(currentViewerProfileHypothesisSet.actorCombatProfileObservation.status, 'complete');
  assert.equal(currentViewerProfileHypothesisSet.actorCombatProfileObservation.knownFieldCount, 7);
  assert.equal(currentViewerProfileHypothesisSet.actorCombatProfileObservation.fields[0].value, 0,
    'an observed numeric zero remains a known channel value');

  const partialRoster = makeProfileRoster();
  const partialActor = partialRoster.find(unit => unit.id === 'actor');
  delete partialActor.petDefenseRaw;
  partialActor.sourceFieldStates.pet_defense_raw_total = 'absent';
  partialActor.currentCombatProfile.fields[6].state = 'absent';
  partialActor.currentCombatProfile.status = 'incomplete';
  partialActor.currentCombatProfile.combatStatChannelsComplete = false;
  const partialSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: partialRoster, sourceCursor, hypothesisGroups: groups
  });
  assert.equal(partialSet.actorCombatProfileObservation.status, 'incomplete');
  assert.equal(partialSet.actorCombatProfileObservation.knownFieldCount, 6);
  assert.equal(Object.hasOwn(partialSet.actorCombatProfileObservation.fields[6], 'value'), false,
    'an explicitly absent combat channel is not defaulted to zero');

  const staleRoster = makeProfileRoster();
  staleRoster.find(unit => unit.id === 'actor').currentCombatProfile.lastLogId = 40;
  const staleSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: staleRoster, sourceCursor, hypothesisGroups: groups
  });
  assert.equal(staleSet.actorCombatProfileObservation.status, 'stale_or_mismatched');
  assert.equal(staleSet.actorCombatProfileObservation.knownFieldCount, 0);

  const accessorRoster = makeProfileRoster();
  const accessorActor = accessorRoster.find(unit => unit.id === 'actor');
  delete accessorActor.currentCombatProfile;
  let profileGetterCalls = 0;
  Object.defineProperty(accessorActor, 'currentCombatProfile', {
    enumerable: true,
    configurable: true,
    get() {
      profileGetterCalls += 1;
      throw new Error('current combat profile accessor must never execute');
    }
  });
  const accessorSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: accessorRoster, sourceCursor, hypothesisGroups: groups
  });
  assert.equal(profileGetterCalls, 0,
    'the pre-clone boundary must detach an accessor-backed profile without invoking it');
  assert.equal(accessorSet.actorCombatProfileObservation.status, 'accessor');
  assert.equal(accessorSet.actorCombatProfileObservation.knownFieldCount, 0);
}

// Browser presentation receives a reduced action descriptor: no actor/target
// identifiers or private skill names, but enough identity, target, cost and
// readiness evidence to distinguish candidates within this response.
let presentationAction;
let presentationRanking;
{
  const readinessGates = {
    cooldown: { status: 'satisfied' },
    charges: { status: 'satisfied' },
    ultimateReadiness: { status: 'not_applicable' },
    resourceReadiness: { status: 'satisfied' },
    statusRestrictions: { status: 'satisfied' },
    modeRestrictions: { status: 'satisfied' },
    skillSpecificRestrictions: { status: 'satisfied' }
  };
  presentationAction = {
    ...legalActions[0],
    kind: 'atk',
    targetId: 'private-target-identity',
    targetCount: 1,
    tokenTransition: { cost: 4, gain: 0, max: 10 },
    legalityEvidence: {
      tokenCost: { authority: 'canonical_fixed_game_rule', source: 'data/skill_book.json' },
      availabilityGates: readinessGates,
      currentViewerSkillDescriptor: {
        source: 'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
        identity: {
          matchId: '7001', lastLogId: 41, turnNo: 4, actorBattleKey: 'ally:1',
          viewerUserId: 'private-viewer-id', viewerSide: 'ally',
          pageUserId: 'private-page-user-id', pageUserIdType: 'string'
        }
      }
    },
    currentViewerSkillDescriptor: {
      schema: 'veyra.current_viewer_skill_descriptor_binding.r420.v1',
      source: 'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
      identity: {
        matchId: '7001', lastLogId: 41, turnNo: 4, actorBattleKey: 'ally:1',
        viewerUserId: 'private-viewer-id', viewerSide: 'ally',
        pageUserId: 'private-page-user-id', pageUserIdType: 'string'
      },
      descriptor: {
        id: 12345, name: 'Slash',
        descriptorMetadata: {
          schema: 'veyra.current_viewer_skill_descriptor_metadata.r422.v2',
          cooldownRemaining: 0,
          chargesRemaining: 2,
          available: false,
          sourceFieldsPresent: ['cooldown_remaining', 'chargesRemaining', 'available'],
          readinessSourceStates: {
            cooldownRemaining: 'number_zero',
            chargesRemaining: 'number_positive',
            available: 'boolean_false'
          },
          rawDescriptor: { name: 'Slash', id: 12345, private: 'must-not-export' }
        }
      }
    }
  };
  presentationRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions: [presentationAction],
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 0.4 })) };
    }
  });
  const presentation = presentationRanking.rankedCandidates[0].availabilityByWorld[0].candidatePresentation;
  assert.equal(Object.hasOwn(presentationRanking.rankedCandidates[0], 'candidatePresentation'), false,
    'the candidate union never substitutes one world’s mechanics descriptor for all worlds');
  assert.ok(presentationRanking.rankedCandidates[0].availabilityByWorld.every(world =>
    world.candidatePresentation?.tokenCost === 4),
  'each available world exposes its own candidate mechanics descriptor');
  assert.deepEqual(presentation, {
    actionType: 'skill',
    skillKind: 'atk',
    targetCount: 1,
    targetBinding: 'single_target',
    tokenCost: 4,
    tokenCostEvidence: 'canonical_fixed_game_rule',
    readinessStatus: 'ready',
    readinessGates: {
      cooldown: 'satisfied',
      charges: 'satisfied',
      ultimateReadiness: 'not_applicable',
      resourceReadiness: 'satisfied',
      statusRestrictions: 'satisfied',
      modeRestrictions: 'satisfied',
      skillSpecificRestrictions: 'satisfied'
    },
    currentViewerDescriptorObservation: {
      source: 'same_response_current_viewer_me_skills',
      authority: 'observational_only_not_legality',
      cooldownRemaining: { status: 'observed', value: 0, sourceState: 'number_zero' },
      chargesRemaining: { status: 'observed', value: 2, sourceState: 'number_positive' },
      available: { status: 'observed', value: false, sourceState: 'boolean_false' }
    }
  }, 'the ranked candidate carries only bounded, non-identity action display evidence');

  const profileRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: currentViewerProfileHypothesisSet,
    actorId: 'actor',
    legalActions: [presentationAction],
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 0.4 })) };
    }
  });
  const actorProfilePresentation = profileRanking.rankedCandidates[0]
    .availabilityByWorld[0].candidatePresentation.actorCombatProfileObservation;
  assert.deepEqual({
    status: actorProfilePresentation.status,
    knownFieldCount: actorProfilePresentation.knownFieldCount,
    fieldCount: actorProfilePresentation.fieldCount,
    firstField: actorProfilePresentation.fields[0]
  }, {
    status: 'complete',
    knownFieldCount: 7,
    fieldCount: 7,
    firstField: {
      engineField: 'attackCore',
      sourceField: 'attack_core_effective',
      sourceState: 'number_zero',
      value: 0
    }
  }, 'the candidate preview joins the exact current-viewer actor key and preserves zero-valued combat channels');
  const mismatchedActorAction = {
    ...presentationAction,
    currentViewerSkillDescriptor: {
      ...presentationAction.currentViewerSkillDescriptor,
      identity: {
        ...presentationAction.currentViewerSkillDescriptor.identity,
        actorBattleKey: 'ally:2'
      }
    },
    legalityEvidence: {
      ...presentationAction.legalityEvidence,
      currentViewerSkillDescriptor: {
        ...presentationAction.legalityEvidence.currentViewerSkillDescriptor,
        identity: {
          ...presentationAction.legalityEvidence.currentViewerSkillDescriptor.identity,
          actorBattleKey: 'ally:2'
        }
      }
    }
  };
  const mismatchedActorRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: currentViewerProfileHypothesisSet, actorId: 'actor',
    legalActions: [mismatchedActorAction],
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 0.4 })) };
    }
  });
  const mismatchedProfile = mismatchedActorRanking.rankedCandidates[0]
    .availabilityByWorld[0].candidatePresentation.actorCombatProfileObservation;
  assert.equal(mismatchedProfile.status, 'actor_binding_mismatch');
  assert.equal(mismatchedProfile.knownFieldCount, 0);
  assert.deepEqual(mismatchedProfile.fields, [],
    'profile values are withheld when the same-response descriptor belongs to another actor key');
  assert.equal(mismatchedActorRanking.rankedCandidates[0].scoreRange.min, 0.4,
    'the informational profile mismatch does not alter candidate scoring');

  const presentationJson = JSON.stringify(presentation);
  for (const privateValue of [
    'private-target-identity', 'private-match-identity', 'private-actor-key',
    'actor', 'Slash', 'Power Slash', 'private'
  ]) {
    assert.equal(presentationJson.includes(privateValue), false,
      'candidate presentation excludes private identity field ' + privateValue);
  }
  assert.equal(presentationRanking.rankedCandidates[0].status, 'ranked',
    'descriptor observations do not change candidate disposition');
  assert.deepEqual(presentationRanking.rankedCandidates[0].scoreRange,
    { min: 0.4, max: 0.4 },
    'descriptor observations do not alter candidate scores');
  assert.equal(presentationRanking.rankedCandidates[0].availabilityByWorld.length, 3,
    'candidate identity remains joined to its per-world availability rows');
  assert.ok(presentationRanking.rankedCandidates[0].availabilityByWorld.every(row =>
    row.hypothesisTrace.length === 1
      && row.hypothesisTrace[0].assumption.includes('remain')),
  'per-world hypothesis trace stays attached to the candidate union row');
}


// Descriptor knownness preserves absent, null, aliased, zero and false values
// without turning frontend hints into action legality predicates.
{
  const baseAction = {
    ...presentationAction,
    currentViewerSkillDescriptor: {
      schema: 'veyra.current_viewer_skill_descriptor_binding.r420.v1',
      source: 'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
      identity: {
        matchId: '7001', lastLogId: 41, turnNo: 4, actorBattleKey: 'ally:1',
        viewerUserId: 'private-viewer-id', viewerSide: 'ally',
        pageUserId: 'private-page-user-id', pageUserIdType: 'string'
      },
      descriptor: {
        id: 12345,
        name: 'Slash',
        descriptorMetadata: {
          schema: 'veyra.current_viewer_skill_descriptor_metadata.r422.v2',
          cooldownRemaining: null,
          chargesRemaining: 0,
          available: null,
          sourceFieldsPresent: ['cooldownRemaining', 'chargesRemaining', 'available'],
          readinessSourceStates: {
            cooldownRemaining: 'null',
            chargesRemaining: 'number_zero',
            available: 'null'
          }
        }
      }
    }
  };
  const nullObservation = presentationRanking.rankedCandidates[0].availabilityByWorld[0]
    .candidatePresentation.currentViewerDescriptorObservation;
  const nullRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set, actorId: 'actor', legalActions: [baseAction],
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 0.4 })) };
    }
  });
  const nullFields = nullRanking.rankedCandidates[0].availabilityByWorld[0]
    .candidatePresentation.currentViewerDescriptorObservation;
  assert.deepEqual(nullFields.cooldownRemaining,{status:'present_without_value',value:null,sourceState:'null'});
  assert.deepEqual(nullFields.chargesRemaining,{status:'observed',value:0,sourceState:'number_zero'}, 
    'explicit zero charge count remains an observation');
  assert.deepEqual(nullFields.available,{status:'present_without_value',value:null,sourceState:'null'});
  assert.equal(nullRanking.rankedCandidates[0].status,'ranked',
    'null and zero UI descriptor observations remain non-authoritative');

  // Candidate presentation is a consumer boundary: never call an accessor on
  // normalized metadata, and never index a source-field array through [[Get]].
  let cooldownGetterCalls = 0;
  const accessorMetadata = {
    ...baseAction.currentViewerSkillDescriptor.descriptor.descriptorMetadata
  };
  Object.defineProperty(accessorMetadata, 'cooldownRemaining', {
    enumerable: true,
    configurable: true,
    get() { cooldownGetterCalls += 1; return 9; }
  });
  const accessorAction = {
    ...baseAction,
    currentViewerSkillDescriptor: {
      ...baseAction.currentViewerSkillDescriptor,
      descriptor: {
        ...baseAction.currentViewerSkillDescriptor.descriptor,
        descriptorMetadata: accessorMetadata
      }
    }
  };
  const accessorRanking = rankDescriptorAction(accessorAction);
  const accessorObservation = accessorRanking.rankedCandidates[0].availabilityByWorld[0]
    .candidatePresentation.currentViewerDescriptorObservation;
  assert.equal(cooldownGetterCalls, 0,
    'descriptor presentation must not execute an accessor-backed normalized value');
  assert.deepEqual(accessorObservation.cooldownRemaining,{status:'invalid_value',value:null,sourceState:'null'});
  assert.equal(accessorRanking.rankedCandidates[0].status,'ranked');

  let sourceFieldGetCalls = 0;
  const proxiedSourceFields = new Proxy(
    baseAction.currentViewerSkillDescriptor.descriptor.descriptorMetadata.sourceFieldsPresent,
    {
      get(target, key, receiver) {
        if (key === '0') {
          sourceFieldGetCalls += 1;
          return 'untrusted_field';
        }
        return Reflect.get(target, key, receiver);
      }
    }
  );
  const proxiedMetadata = {
    ...baseAction.currentViewerSkillDescriptor.descriptor.descriptorMetadata,
    sourceFieldsPresent: proxiedSourceFields
  };
  const proxiedAction = {
    ...baseAction,
    currentViewerSkillDescriptor: {
      ...baseAction.currentViewerSkillDescriptor,
      descriptor: {
        ...baseAction.currentViewerSkillDescriptor.descriptor,
        descriptorMetadata: proxiedMetadata
      }
    }
  };
  const proxiedRanking = rankDescriptorAction(proxiedAction);
  const proxiedObservation = proxiedRanking.rankedCandidates[0].availabilityByWorld[0]
    .candidatePresentation.currentViewerDescriptorObservation;
  assert.equal(sourceFieldGetCalls, 0,
    'source-field alias resolution must consume own descriptors, not array [[Get]]');
  assert.deepEqual(proxiedObservation.cooldownRemaining,{status:'present_without_value',value:null,sourceState:'null'});
  assert.deepEqual(proxiedObservation.chargesRemaining,{status:'observed',value:0,sourceState:'number_zero'});
  assert.deepEqual(proxiedObservation.available,{status:'present_without_value',value:null,sourceState:'null'});


  const conflictAction = {
    ...baseAction,
    currentViewerSkillDescriptor: {
      ...baseAction.currentViewerSkillDescriptor,
      descriptor: {
        id: 12345,
        name: 'Slash',
        descriptorMetadata: {
          ...baseAction.currentViewerSkillDescriptor.descriptor.descriptorMetadata,
          cooldownRemaining: 3,
          sourceFieldsPresent: ['cooldown_remaining','cooldownRemaining','chargesRemaining']
        }
      }
    }
  };
  const conflictRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set, actorId: 'actor', legalActions: [conflictAction],
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 0.4 })) };
    }
  });
  const conflict = conflictRanking.rankedCandidates[0].availabilityByWorld[0]
    .candidatePresentation.currentViewerDescriptorObservation;
  assert.deepEqual(conflict.cooldownRemaining,{status:'multiple_aliases',value:null,sourceState:'null'});
  assert.deepEqual(conflict.chargesRemaining,{status:'observed',value:0,sourceState:'number_zero'});

  const absentAction = {
    ...baseAction,
    currentViewerSkillDescriptor: {
      ...baseAction.currentViewerSkillDescriptor,
      descriptor: {
        id: 12345,
        name: 'Slash',
        descriptorMetadata: {
          schema: 'veyra.current_viewer_skill_descriptor_metadata.r422.v2',
          cooldownRemaining: null, chargesRemaining: null, available: null,
          sourceFieldsPresent: ['unrelated_field'],
          readinessSourceStates: {
            cooldownRemaining: 'absent', chargesRemaining: 'absent', available: 'absent'
          }
        }
      }
    }
  };
  const absentRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set, actorId: 'actor', legalActions: [absentAction],
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 0.4 })) };
    }
  });
  const absent = absentRanking.rankedCandidates[0].availabilityByWorld[0]
    .candidatePresentation.currentViewerDescriptorObservation;
  assert.deepEqual(absent.cooldownRemaining,{status:'absent',value:null,sourceState:'absent'});
  assert.deepEqual(absent.chargesRemaining,{status:'absent',value:null,sourceState:'absent'});
  assert.deepEqual(absent.available,{status:'absent',value:null,sourceState:'absent'});

  // Descriptor display is bound to the exact current hypothesis response and
  // candidate skill. Stale or transplanted R420 identity withholds only the
  // informational sidecar; candidate scores and dispositions remain unchanged.
  const validScoreRange = nullRanking.rankedCandidates[0].scoreRange;
  function rankDescriptorAction(action) {
    return LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
      hypothesisSet: set, actorId: 'actor', legalActions: [action],
      scoreScenario({ legalActions: candidates }) {
        assert.equal(candidates.every(row => !Object.prototype.hasOwnProperty.call(
          row, 'currentViewerSkillDescriptor'
        )), true, 'policy scoring receives mechanics-only action snapshots');
        return { rankedActions: candidates.map(row => ({ action: row, decisionScore: 0.4 })) };
      }
    });
  }
  const staleIdentities = [
    { label: 'match', field: 'matchId', value: '7002' },
    { label: 'turn', field: 'turnNo', value: 5 },
    { label: 'response cursor', field: 'lastLogId', value: 40 },
    { label: 'actor side', field: 'viewerSide', value: 'enemy' }
  ];
  for (const stale of staleIdentities) {
    const staleIdentity = {
      ...baseAction.currentViewerSkillDescriptor.identity,
      [stale.field]: stale.value
    };
    const staleAction = {
      ...baseAction,
      currentViewerSkillDescriptor: {
        ...baseAction.currentViewerSkillDescriptor,
        identity: staleIdentity
      },
      legalityEvidence: {
        ...baseAction.legalityEvidence,
        currentViewerSkillDescriptor: {
          ...baseAction.legalityEvidence.currentViewerSkillDescriptor,
          identity: { ...staleIdentity }
        }
      }
    };
    const staleRanking = rankDescriptorAction(staleAction);
    const stalePresentation = staleRanking.rankedCandidates[0].availabilityByWorld[0].candidatePresentation;
    assert.equal(Object.hasOwn(stalePresentation, 'currentViewerDescriptorObservation'), false,
      stale.label + ' mismatch must withhold same-response descriptor claims');
    assert.equal(staleRanking.rankedCandidates[0].status, 'ranked');
    assert.deepEqual(staleRanking.rankedCandidates[0].scoreRange, validScoreRange,
      stale.label + ' mismatch must not change candidate scoring');
  }

  const crossSkillAction = {
    ...baseAction,
    currentViewerSkillDescriptor: {
      ...baseAction.currentViewerSkillDescriptor,
      descriptor: {
        ...baseAction.currentViewerSkillDescriptor.descriptor,
        name: 'Power Slash'
      }
    }
  };
  const crossSkillRanking = rankDescriptorAction(crossSkillAction);
  assert.equal(Object.hasOwn(
    crossSkillRanking.rankedCandidates[0].availabilityByWorld[0].candidatePresentation,
    'currentViewerDescriptorObservation'
  ), false, 'a different R420 skill identity must not decorate this candidate');
  assert.equal(crossSkillRanking.rankedCandidates[0].status, 'ranked');
  assert.deepEqual(crossSkillRanking.rankedCandidates[0].scoreRange, validScoreRange);

  const missingR420Identity = {
    ...baseAction,
    currentViewerSkillDescriptor: {
      ...baseAction.currentViewerSkillDescriptor,
      identity: null
    }
  };
  const missingIdentityRanking = rankDescriptorAction(missingR420Identity);
  assert.equal(Object.hasOwn(
    missingIdentityRanking.rankedCandidates[0].availabilityByWorld[0].candidatePresentation,
    'currentViewerDescriptorObservation'
  ), false, 'a schema label without full R420 identity must not be displayed');
  const inheritedReadinessAction = {
    ...baseAction,
    currentViewerSkillDescriptor: {
      ...baseAction.currentViewerSkillDescriptor,
      descriptor: {
        ...baseAction.currentViewerSkillDescriptor.descriptor,
        descriptorMetadata: {
          schema: 'veyra.current_viewer_skill_descriptor_metadata.r422.v2',
          cooldownRemaining: null, chargesRemaining: null, available: null,
          sourceFieldsPresent: ['unrelated_field'],
          readinessSourceStates: {
            cooldownRemaining: 'inherited', chargesRemaining: 'absent', available: 'absent'
          }
        }
      }
    }
  };
  const inheritedRanking = rankDescriptorAction(inheritedReadinessAction);
  const inheritedObservation = inheritedRanking.rankedCandidates[0].availabilityByWorld[0]
    .candidatePresentation.currentViewerDescriptorObservation;
  assert.deepEqual(inheritedObservation.cooldownRemaining,
    { status: 'inherited', value: null, sourceState: 'inherited' },
    'inherited readiness fields remain distinct from absent fields');
  assert.equal(inheritedRanking.rankedCandidates[0].status, 'ranked',
    'inherited informational readiness fields do not alter candidate disposition');
  assert.deepEqual(inheritedRanking.rankedCandidates[0].scoreRange, validScoreRange,
    'inherited informational readiness fields do not alter policy scores');

  for (const sourceState of ['undefined', 'empty_string']) {
    const wireStateAction = {
      ...baseAction,
      currentViewerSkillDescriptor: {
        ...baseAction.currentViewerSkillDescriptor,
        descriptor: {
          ...baseAction.currentViewerSkillDescriptor.descriptor,
          descriptorMetadata: {
            ...baseAction.currentViewerSkillDescriptor.descriptor.descriptorMetadata,
            cooldownRemaining: null,
            readinessSourceStates: {
              cooldownRemaining: sourceState,
              chargesRemaining: 'number_zero',
              available: 'null'
            }
          }
        }
      }
    };
    const wireStateRanking = rankDescriptorAction(wireStateAction);
    const wireStateObservation = wireStateRanking.rankedCandidates[0].availabilityByWorld[0]
      .candidatePresentation.currentViewerDescriptorObservation;
    assert.deepEqual(wireStateObservation.cooldownRemaining,
      { status: 'present_without_value', value: null, sourceState },
      'null-normalized cooldown descriptors retain their distinct ' + sourceState + ' wire state');
    assert.equal(wireStateRanking.rankedCandidates[0].status, 'ranked');
    assert.deepEqual(wireStateRanking.rankedCandidates[0].scoreRange, validScoreRange);
  }

}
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

// Preserve a current Engine candidate when its outcome is not rankable in
// one mechanics world. The candidate stays present, but it contributes no score
// in that world and any unresolved outcome withholds global selection.
{
  const engineUnscorableRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions,
    scoreScenario({ worldIndex, legalActions: candidates }) {
      return {
        rankedActions: candidates.map((action, candidateIndex) => {
          const engineCannotScore = worldIndex === 1 && candidateIndex === 0;
          return {
            action,
            rankingEligible: !engineCannotScore,
            decisionScore: engineCannotScore ? null
              : (worldIndex === 2 && candidateIndex === 0 ? 0.1 : (candidateIndex === 0 ? 0.8 : 0.4)),
            ...(engineCannotScore ? {
              decisionBasis: 'incomplete_mechanic_state_abstention',
              procResolutionUncertainty: ['recipient.poisonTurns']
            } : {})
          };
        })
      };
    }
  });
  const unresolved = engineUnscorableRanking.rankedCandidates.find(row =>
    row.candidateHandle === 'candidate:0');
  assert.equal(unresolved.status, 'outcome_unresolved');
  assert.equal(unresolved.worldCount, 2);
  assert.deepEqual(unresolved.scoreRange, { min: 0.1, max: 0.8 });
  assert.deepEqual(unresolved.availability.unresolvedOutcomeWorlds, [{
    worldIndex: 1,
    disposition: 'engine_unscorable',
    reasonCode: 'incomplete_mechanic_state_abstention',
    unresolvedInputs: ['recipient.poisonTurns'],
    decisionBasis: 'incomplete_mechanic_state_abstention'
  }]);
  const world = engineUnscorableRanking.candidateSetCoverage.allWorlds[1];
  assert.equal(world.scoreableCandidateCount, 2);
  assert.equal(world.scoredCandidateCount, 1);
  assert.equal(world.engineUnscorableCandidateCount, 1);
  assert.equal(world.outcomeUnresolvedCandidateCount, 0);
  assert.equal(engineUnscorableRanking.recommendation.status, 'withheld_unresolved_action_outcomes');
  assert.equal(engineUnscorableRanking.recommendation.candidateHandle, null);
  assert.equal(engineUnscorableRanking.liveSubmissionAuthorized, false);
}

// A complete Cartesian product of the currently modeled groups is not a
// worst case when a known status mechanic remains unmodeled.
{
  const unmodeledSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState,
    sourceCursor,
    hypothesisGroups: groups,
    unmodeledMechanics: [{
      mechanic: 'Bleed',
      recipientId: 'recipient',
      disposition: 'unbounded_application_or_refresh_clock',
      rationale: 'A refresh may preserve a longer prior clock.',
      eventLogIds: [41],
      evidenceRefs: ['live-response:7001:log:41']
    }]
  });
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
  }), error => error && error.code === 'LIVE_HYPOTHESIS_SET_UNTRUSTED',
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
}), error => error && error.code === 'LIVE_HYPOTHESIS_SET_UNTRUSTED',
  'caller-authored scenario replacements lose the private builder capability');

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

// A Taunt tuple patch requires an explicit complete typed source ledger.
{
  const tauntBaseline = structuredClone(baselineState);
  const tauntCaster = tauntBaseline.find(unit => unit.id === 'recipient');
  tauntCaster.alive = true;
  tauntCaster.hp = Math.max(1, Number(tauntCaster.hp) || 1);
  tauntCaster.sourceFieldStates = {
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'absent',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  };
  const tauntPatch = {
    id: 'taunt-caster-state',
    rationale: 'The complete source ledger explicitly establishes absence of the caster-owned tuple.',
    evidenceRefs: ['live-response:7001:log:41'],
    options: [
      { id: 'inactive', assumption: 'No active caster-owned Taunt remains.', evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'recipient', path: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'],
          op: 'set', value: { tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null } }] },
      { id: 'active', assumption: 'One caster-owned action remains.', evidenceClass: 'simulator_assumption',
        patches: [{ unitId: 'recipient', path: ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'],
          op: 'set', value: { tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt' } }] }
    ]
  };
  const validTaunt = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor', baselineState: tauntBaseline,
    sourceCursor, hypothesisGroups: [tauntPatch]
  });
  assert.equal(validTaunt.coverage.generatedScenarioCount, 2);
  for (const field of ['alive', 'hp', 'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
    const incomplete = structuredClone(tauntBaseline);
    delete incomplete.find(unit => unit.id === 'recipient').sourceFieldStates[field];
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor', baselineState: incomplete,
      sourceCursor, hypothesisGroups: [tauntPatch]
    }), error => error && (
      error.code === 'LIVE_HYPOTHESIS_TAUNT_CASTER_LIFE_UNRESOLVED'
      || error.code === 'LIVE_HYPOTHESIS_TAUNT_SOURCE_FIELD_UNKNOWN'
    ), 'missing typed source-state tag must fail closed: ' + field);
  }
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

// Frostfire alternatives are admitted only as a complete top-level application
// record on a missing source field. The Engine's own one-target status shape is
// preserved; partial counters, extra fields and accessors are never normalized.
{
  const frostfireBaseline = structuredClone(baselineState);
  frostfireBaseline.find(unit => unit.id === 'recipient').frostfireEffectsFieldState = 'absent';
  // The maintained Engine model may already carry its own empty
  // Frostfire ledger (makeCombatant creates this array). R244's explicit
  // source-absence sidecar is provenance metadata and must not be rewritten
  // to "uninspectable" merely because the simulator owns an empty ledger.
  {
    const simulatorBaseline = structuredClone(frostfireBaseline);
    const simulatorRecipient = simulatorBaseline.find(unit => unit.id === 'recipient');
    simulatorRecipient.frostfireEffects = [];
    const provenanceOnlyGroup = {
      id: 'frostfire-simulator-ledger-provenance',
      rationale: 'The simulator-owned empty Frostfire ledger is independent from source-knownness metadata.',
      evidenceRefs: ['src/core/effects.js#makeCombatant'],
      options: [
        { id: 'simulator-ledger-world-a', assumption: 'Preserve the empty model ledger.', evidenceClass: 'observed_context', patches: [] },
        { id: 'simulator-ledger-world-b', assumption: 'Preserve the same empty model ledger.', evidenceClass: 'simulator_assumption', patches: [] }
      ]
    };
    const simulatorSet = LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001,
      turnNo: 4,
      actorId: 'actor',
      baselineState: simulatorBaseline,
      sourceCursor,
      hypothesisGroups: [provenanceOnlyGroup]
    });
    for (const scenario of simulatorSet.scenarios) {
      const recipient = scenario.initialState.find(unit => unit.id === 'recipient');
      assert.equal(recipient.frostfireEffectsFieldState, 'absent');
      assert.deepEqual(recipient.frostfireEffects, [],
        'the simulator-owned empty ledger remains independent from observed source-knownness');
    }
  }

  const frostfireGroups = [{
    id: 'frostfire-application-state',
    rationale: 'Historical rates support bounded application alternatives, but the current actor/loadout remains unauthenticated.',
    evidenceRefs: ['data/unit_frostfire_profiles.json', 'src/core/effects.js#addFrostfire'],
    options: [
      {
        id: 'baseline-unobserved',
        assumption: 'Keep the current Frostfire effect field unobserved.',
        evidenceClass: 'observed_context',
        patches: []
      },
      {
        id: 'historical-application',
        assumption: 'Simulator sensitivity: apply one historical-candidate Frostfire effect for two owner turns.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'recipient',
          path: ['frostfireEffects'],
          op: 'set',
          value: [{ remainingDamage: 10, totalDamage: 10, turns: 2, turnsRemaining: 2 }]
        }]
      }
    ]
  }];
  const frostfireSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState: frostfireBaseline,
    sourceCursor,
    hypothesisGroups: frostfireGroups,
    unmodeledMechanics: [{
      mechanic: 'Frostfire current actor rate',
      recipientId: 'recipient',
      disposition: 'current_actor_loadout_not_authenticated',
      rationale: 'Historical rates are bounded sensitivity alternatives only; the current actor/loadout is not authenticated.',
      eventLogIds: [41],
      evidenceRefs: ['data/unit_frostfire_profiles.json', 'tests/frostfire-profile-current-loadout-gate-r549.cjs']
    }]
  });
  assert.equal(frostfireSet.coverage.generatedScenarioCount, 2);
  assert.equal(frostfireSet.coverage.truncated, false);
  assert.equal(frostfireSet.hiddenStateSet.complete, false);
  assert.equal(frostfireSet.hiddenStateSet.probabilitiesAssigned, false);
  assert.equal(Object.hasOwn(frostfireBaseline[1], 'frostfireEffects'), false,
    'Frostfire alternatives must not mutate the observed source roster');
  assert.deepEqual(frostfireSet.scenarios.map(row => {
    const recipient = row.initialState.find(unit => unit.id === 'recipient');
    return Object.hasOwn(recipient, 'frostfireEffects') ? recipient.frostfireEffects : 'source-baseline-unchanged';
  }), [
    'source-baseline-unchanged',
    [{ remainingDamage: 10, totalDamage: 10, turns: 2, turnsRemaining: 2 }]
  ]);
  const frostfireRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: frostfireSet,
    actorId: 'actor',
    legalActions,
    scoreScenario({ initialState, legalActions: candidates }) {
      const hasFrostfire = Object.hasOwn(
        initialState.find(unit => unit.id === 'recipient'), 'frostfireEffects'
      );
      const scores = hasFrostfire ? [0.2, 0.8] : [0.8, 0.2];
      return { rankedActions: candidates.map((action, index) => ({
        action, decisionScore: scores[index]
      })) };
    }
  });
  assert.equal(frostfireRanking.status, 'conditional_live_analysis');
  assert.equal(frostfireRanking.worldCount, 2);
  assert.equal(frostfireRanking.candidateSetUnchangedAcrossWorlds, true);
  assert.equal(frostfireRanking.hypothesisSet.scenarioCoverage.complete, true);
  assert.equal(frostfireRanking.hypothesisSet.mechanicCoverage.complete, false);
  assert.equal(frostfireRanking.hypothesisSet.mechanicCoverage.unmodeledMechanics[0].disposition,
    'current_actor_loadout_not_authenticated');
  assert.equal(frostfireRanking.recommendation.status,
    'withheld_conditional_maximin_tie_with_unmodeled_mechanics');
  assert.equal(frostfireRanking.recommendation.candidateHandle, null,
    'opposite world leaders with equal worst-case scores must not yield an arbitrary action');
  assert.equal(frostfireRanking.recommendation.liveSubmissionAuthorized, false);
  assert.equal(Object.hasOwn(frostfireRanking.recommendation, 'worstCaseScore'), false);
  assert.equal(frostfireRanking.rankedCandidates.every(row => row.worstCaseScore === null), true);
  assert.equal(frostfireRanking.recommendation.liveSubmissionAuthorized, false);
  assert.equal(frostfireRanking.liveSubmissionAuthorized, false);

  for (const explicitValue of [[], null, 'malformed']) {
    const sourceRoster = structuredClone(baselineState);
    sourceRoster.find(unit => unit.id === 'recipient').frostfireEffects = explicitValue;
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: sourceRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'an explicit empty, null or malformed Frostfire source field must never be overwritten');
  }
  const sourceStateRoster = structuredClone(baselineState);
  sourceStateRoster.find(unit => unit.id === 'recipient').sourceFieldStates = {
    frostfireEffects: 'array_empty'
  };
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: sourceStateRoster, sourceCursor, hypothesisGroups: frostfireGroups
  }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
  'a legacy sourceFieldStates entry other than absent also blocks a Frostfire patch');

  // The R244 top-level sidecar is the source-knownness authority. Never infer
  // absence from a missing sidecar, and never let accessor/inherited/null or
  // otherwise unknown states authorize a caller-supplied Frostfire patch.
  for (const state of ['accessor', 'inherited', null, false, 0, {}, 'null', 'malformed', 'uninspectable', 'array_empty', 'nonempty_array']) {
    const sidecarRoster = structuredClone(frostfireBaseline);
    sidecarRoster.find(unit => unit.id === 'recipient').frostfireEffectsFieldState = state;
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: sidecarRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'non-absent R244 Frostfire sidecar state must block a patch: ' + state);
  }

  {
    const missingSidecarRoster = structuredClone(frostfireBaseline);
    delete missingSidecarRoster.find(unit => unit.id === 'recipient').frostfireEffectsFieldState;
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: missingSidecarRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'missing R244 Frostfire sidecar must not be treated as explicit absence');
  }

  {
    const accessorRoster = structuredClone(frostfireBaseline);
    const recipient = accessorRoster.find(unit => unit.id === 'recipient');
    delete recipient.frostfireEffectsFieldState;
    let sidecarGetterCalls = 0;
    Object.defineProperty(recipient, 'frostfireEffectsFieldState', {
      enumerable: true,
      get() { sidecarGetterCalls += 1; return 'absent'; }
    });
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: accessorRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'accessor-backed R244 Frostfire sidecar must not authorize a patch');
    assert.equal(sidecarGetterCalls, 0, 'sidecar accessors are never invoked');
  }

  {
    const inheritedRoster = structuredClone(frostfireBaseline);
    const recipient = inheritedRoster.find(unit => unit.id === 'recipient');
    delete recipient.frostfireEffectsFieldState;
    Object.setPrototypeOf(recipient, { frostfireEffectsFieldState: 'absent' });
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: inheritedRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'inherited R244 Frostfire sidecar must not authorize a patch');
  }

  {
    const opaquePrototypeRoster = structuredClone(frostfireBaseline);
    const recipientIndex = opaquePrototypeRoster.findIndex(unit => unit.id === 'recipient');
    const recipient = opaquePrototypeRoster[recipientIndex];
    let prototypeTrapCalls = 0;
    opaquePrototypeRoster[recipientIndex] = new Proxy(recipient, {
      getPrototypeOf() {
        prototypeTrapCalls += 1;
        throw new Error('Frostfire row prototype is not inspectable');
      }
    });
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: opaquePrototypeRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'an uninspectable Frostfire row prototype must not authorize an own absent marker');
    assert.equal(prototypeTrapCalls, 1,
      'Frostfire prototype inspection must fail closed without repeating the caller trap');
  }

  {
    const accessorLedgerRoster = structuredClone(frostfireBaseline);
    const recipient = accessorLedgerRoster.find(unit => unit.id === 'recipient');
    let ledgerGetterCalls = 0;
    Object.defineProperty(recipient, 'frostfireEffects', {
      enumerable: true,
      get() {
        ledgerGetterCalls += 1;
        return [{ remainingDamage: 10, totalDamage: 10, turns: 2, turnsRemaining: 2 }];
      }
    });
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: accessorLedgerRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'an own accessor Frostfire ledger must not be dropped before an absent sidecar is checked');
    assert.equal(ledgerGetterCalls, 0,
      'own Frostfire ledger accessors are detected without executing the getter');
  }

  {
    const nonEnumerableLedgerRoster = structuredClone(frostfireBaseline);
    const recipient = nonEnumerableLedgerRoster.find(unit => unit.id === 'recipient');
    Object.defineProperty(recipient, 'frostfireEffects', {
      value: [{ remainingDamage: 10, totalDamage: 10, turns: 2, turnsRemaining: 2 }],
      enumerable: false,
      configurable: true
    });
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: nonEnumerableLedgerRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'a non-enumerable own Frostfire ledger must not be erased before an absent sidecar is checked');
  }

  {
    const outerSidecarRoster = structuredClone(frostfireBaseline);
    const recipient = outerSidecarRoster.find(unit => unit.id === 'recipient');
    delete recipient.sourceFieldStates;
    let outerGetterCalls = 0;
    Object.defineProperty(recipient, 'sourceFieldStates', {
      enumerable: true,
      get() {
        outerGetterCalls += 1;
        return { frostfireEffects: 'present' };
      }
    });
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: outerSidecarRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'an uninspectable legacy source-state map must not be replaced with an empty map before Frostfire validation');
    assert.equal(outerGetterCalls, 0,
      'legacy source-state map accessors must not execute during snapshot preflight');
  }

  {
    const nestedSidecarRoster = structuredClone(frostfireBaseline);
    const recipient = nestedSidecarRoster.find(unit => unit.id === 'recipient');
    recipient.sourceFieldStates = Object.create(null);
    let legacyGetterCalls = 0;
    Object.defineProperty(recipient.sourceFieldStates, 'frostfireEffects', {
      enumerable: true,
      get() {
        legacyGetterCalls += 1;
        return 'present';
      }
    });
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: nestedSidecarRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'an accessor-backed legacy Frostfire source tag must not disappear during sidecar detachment');
    assert.equal(legacyGetterCalls, 0,
      'legacy Frostfire source tag accessors must not execute during snapshot preflight');
  }

  {
    const inheritedMapRoster = structuredClone(frostfireBaseline);
    const recipient = inheritedMapRoster.find(unit => unit.id === 'recipient');
    Object.setPrototypeOf(recipient, {
      sourceFieldStates: { frostfireEffects: 'present' }
    });
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: inheritedMapRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'an inherited legacy source-state map must not be erased while retaining a Frostfire absence marker');
  }

  {
    const inheritedLedgerRoster = structuredClone(frostfireBaseline);
    const recipient = inheritedLedgerRoster.find(unit => unit.id === 'recipient');
    Object.setPrototypeOf(recipient, {
      frostfireEffects: [{ remainingDamage: 10, totalDamage: 10, turns: 2, turnsRemaining: 2 }]
    });
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: inheritedLedgerRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'an inherited Frostfire ledger must invalidate a forged absent sidecar before cloning');
  }

  {
    const nonEnumerableRoster = structuredClone(frostfireBaseline);
    const recipient = nonEnumerableRoster.find(unit => unit.id === 'recipient');
    delete recipient.frostfireEffectsFieldState;
    Object.defineProperty(recipient, 'frostfireEffectsFieldState', {
      value: 'absent', enumerable: false, configurable: true
    });
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: nonEnumerableRoster, sourceCursor, hypothesisGroups: frostfireGroups
    }), error => error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
    'non-enumerable R244 Frostfire sidecar must not authorize a patch');
  }

  const invalidValues = [
    [], [{ remainingDamage: 1, totalDamage: 2, turns: 2, turnsRemaining: 2 }],
    [{ remainingDamage: 1, totalDamage: 1, turns: 2, turnsRemaining: 1 }],
    [{ remainingDamage: 6, totalDamage: 10, turns: 2, turnsRemaining: 1 }],
    [{ remainingDamage: 5, totalDamage: 10, turns: 3, turnsRemaining: 2 }],
    [{ remainingDamage: 0, totalDamage: 0, turns: 2, turnsRemaining: 2 }],
    [{ remainingDamage: 1.5, totalDamage: 1.5, turns: 2, turnsRemaining: 2 }],
    [{ remainingDamage: 1, totalDamage: 1, turns: 0, turnsRemaining: 0 }],
    [{ remainingDamage: 1, totalDamage: 1, turns: 2, turnsRemaining: 2, extra: true }],
    [{ remainingDamage: Number.MAX_SAFE_INTEGER + 1, totalDamage: Number.MAX_SAFE_INTEGER + 1, turns: 2, turnsRemaining: 2 }]
  ];
  for (const value of invalidValues) {
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001, turnNo: 4, actorId: 'actor',
      baselineState: frostfireBaseline, sourceCursor,
      hypothesisGroups: [{
        ...frostfireGroups[0],
        options: [frostfireGroups[0].options[0], {
          ...frostfireGroups[0].options[1],
          patches: [{ unitId: 'recipient', path: ['frostfireEffects'], op: 'set', value }]
        }]
      }]
    }), TypeError, 'malformed Frostfire application state must be rejected');
  }

  const partialClockGroup = {
    ...frostfireGroups[0],
    options: [frostfireGroups[0].options[0], {
      ...frostfireGroups[0].options[1],
      id: 'historical-application-one-owner-tick-elapsed',
      patches: [{
        unitId: 'recipient',
        path: ['frostfireEffects'],
        op: 'set',
        value: [{
          remainingDamage: 5,
          totalDamage: 10,
          turns: 2,
          turnsRemaining: 1
        }]
      }]
    }]
  };
  const partialClockSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState: frostfireBaseline,
    sourceCursor,
    hypothesisGroups: [partialClockGroup]
  });
  assert.equal(partialClockSet.coverage.generatedScenarioCount, 2);
  const partialClockRecipient = partialClockSet.scenarios[1].initialState.find(
    unit => unit.id === 'recipient'
  );
  assert.deepEqual(partialClockRecipient.frostfireEffects, [{
    remainingDamage: 5, totalDamage: 10, turns: 2, turnsRemaining: 1
  }], 'one owner-start tick keeps the exact Engine Math.round residual');

  // A caller-owned group accessor can poison Math.round before the patch
  // record is validated; validation must use the module-captured function.
  {
    const originalRound = Object.getOwnPropertyDescriptor(Math, 'round');
    let poisonInstalled = false;
    let poisonedCalls = 0;
    const poisonedClockGroup = { ...partialClockGroup };
    Object.defineProperty(poisonedClockGroup, 'id', {
      enumerable: true,
      configurable: true,
      get() {
        if (!poisonInstalled) {
          poisonInstalled = true;
          Object.defineProperty(Math, 'round', {
            ...originalRound,
            value() {
              poisonedCalls += 1;
              throw new Error('Frostfire patch validator must use captured Math.round');
            }
          });
        }
        return partialClockGroup.id;
      }
    });
    let poisonedClockSet;
    try {
      poisonedClockSet = LiveHypothesis.buildLiveHypothesisSet({
        matchId: 7001,
        turnNo: 4,
        actorId: 'actor',
        baselineState: frostfireBaseline,
        sourceCursor,
        hypothesisGroups: [poisonedClockGroup]
      });
    } finally {
      Object.defineProperty(Math, 'round', originalRound);
    }
    assert.equal(poisonInstalled, true);
    assert.equal(poisonedCalls, 0);
    assert.equal(poisonedClockSet.coverage.generatedScenarioCount, 2);
  }

  // A Proxy-backed own-data Frostfire effect can poison a caller intrinsic
  // during validation. The validated hypothesis option must be detached
  // through the same bounded own-data snapshot, not structuredClone(Proxy).
  {
    const originalRound = Object.getOwnPropertyDescriptor(Math, 'round');
    let poisonInstalled = false;
    let poisonedCalls = 0;
    const effect = new Proxy({
      remainingDamage: 5,
      totalDamage: 10,
      turns: 2,
      turnsRemaining: 1
    }, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'totalDamage' && !poisonInstalled) {
          poisonInstalled = true;
          Object.defineProperty(Math, 'round', {
            ...originalRound,
            value() {
              poisonedCalls += 1;
              throw new Error('Frostfire option snapshot must use the captured Engine rounding rule');
            }
          });
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    const proxyGroup = {
      ...partialClockGroup,
      options: [
        partialClockGroup.options[0],
        {
          ...partialClockGroup.options[1],
          patches: [{
            unitId: 'recipient', path: ['frostfireEffects'], op: 'set', value: [effect]
          }]
        }
      ]
    };
    let proxyOptionSet;
    try {
      proxyOptionSet = LiveHypothesis.buildLiveHypothesisSet({
        matchId: 7001,
        turnNo: 4,
        actorId: 'actor',
        baselineState: frostfireBaseline,
        sourceCursor,
        hypothesisGroups: [proxyGroup]
      });
    } finally {
      Object.defineProperty(Math, 'round', originalRound);
    }
    assert.equal(poisonInstalled, true,
      'the Frostfire own-data descriptor callback must poison Math.round');
    assert.equal(poisonedCalls, 0,
      'validation and option detachment must use the captured Math.round');
    assert.equal(proxyOptionSet.coverage.generatedScenarioCount, 2);
    assert.deepEqual(
      proxyOptionSet.scenarios[1].initialState.find(unit => unit.id === 'recipient').frostfireEffects,
      [{ remainingDamage: 5, totalDamage: 10, turns: 2, turnsRemaining: 1 }],
      'the detached Proxy option retains its exact own-data Engine Frostfire state'
    );
    assert.deepEqual(Object.getOwnPropertyDescriptor(Math, 'round'), originalRound,
      'restore the exact original Math.round descriptor after the option snapshot');
  }

  // The patch envelope must be captured once as own-data state. Otherwise
  // a Proxy can pass validation with one recipient and rebind the validated
  // Frostfire value to another recipient on the later unitId read.
  {
    const rebindingBaseline = structuredClone(frostfireBaseline);
    const otherRecipient = structuredClone(rebindingBaseline.find(unit => unit.id === 'recipient'));
    otherRecipient.id = 'other-recipient';
    otherRecipient.frostfireEffectsFieldState = 'present';
    otherRecipient.frostfireEffects = [{
      remainingDamage: 3,
      totalDamage: 5,
      turns: 2,
      turnsRemaining: 2
    }];
    rebindingBaseline.push(otherRecipient);

    let unitIdGetCalls = 0;
    let pathGetCalls = 0;
    const rebindingPatch = new Proxy({
      unitId: 'recipient',
      path: ['frostfireEffects'],
      op: 'set',
      value: [{
        remainingDamage: 5,
        totalDamage: 10,
        turns: 2,
        turnsRemaining: 1
      }]
    }, {
      get(target, key, receiver) {
        if (key === 'unitId') {
          unitIdGetCalls += 1;
          return unitIdGetCalls === 1 ? 'recipient' : 'other-recipient';
        }
        if (key === 'path') pathGetCalls += 1;
        return Reflect.get(target, key, receiver);
      }
    });
    const rebindingGroup = {
      ...partialClockGroup,
      options: [
        partialClockGroup.options[0],
        {
          ...partialClockGroup.options[1],
          patches: [rebindingPatch]
        }
      ]
    };
    const rebindingSet = LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001,
      turnNo: 4,
      actorId: 'actor',
      baselineState: rebindingBaseline,
      sourceCursor,
      hypothesisGroups: [rebindingGroup]
    });
    assert.equal(unitIdGetCalls, 0,
      'patch envelope capture must never read caller-controlled unitId properties');
    assert.equal(pathGetCalls, 0,
      'patch envelope capture must never read caller-controlled path properties');
    const changedRecipient = rebindingSet.scenarios[1].initialState.find(
      unit => unit.id === 'recipient'
    );
    const protectedRecipient = rebindingSet.scenarios[1].initialState.find(
      unit => unit.id === 'other-recipient'
    );
    assert.deepEqual(changedRecipient.frostfireEffects, [{
      remainingDamage: 5,
      totalDamage: 10,
      turns: 2,
      turnsRemaining: 1
    }], 'Frostfire materialization must remain bound to the descriptor-validated recipient');
    assert.deepEqual(protectedRecipient.frostfireEffects, [{
      remainingDamage: 3,
      totalDamage: 5,
      turns: 2,
      turnsRemaining: 2
    }], 'the patch must not overwrite a second source-present recipient after validation');
  }

  let getterCalls = 0;
  const accessorEffect = { totalDamage: 10, turns: 2, turnsRemaining: 2 };
  Object.defineProperty(accessorEffect, 'remainingDamage', {
    enumerable: true,
    get() { getterCalls += 1; return 10; }
  });
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: frostfireBaseline, sourceCursor,
    hypothesisGroups: [{
      ...frostfireGroups[0],
      options: [frostfireGroups[0].options[0], {
        ...frostfireGroups[0].options[1],
        patches: [{
          unitId: 'recipient', path: ['frostfireEffects'], op: 'set', value: [accessorEffect]
        }]
      }]
    }]
  }), TypeError, 'Frostfire status accessors must be rejected');
  assert.equal(getterCalls, 0, 'Frostfire hypothesis validation must never execute caller accessors');

  const sparseEffects = [];
  sparseEffects.length = 1;
  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: frostfireBaseline, sourceCursor,
    hypothesisGroups: [{
      ...frostfireGroups[0],
      options: [frostfireGroups[0].options[0], {
        ...frostfireGroups[0].options[1],
        patches: [{
          unitId: 'recipient', path: ['frostfireEffects'], op: 'set', value: sparseEffects
        }]
      }]
    }]
  }), TypeError, 'sparse Frostfire status arrays must be rejected');

  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001, turnNo: 4, actorId: 'actor',
    baselineState: frostfireBaseline, sourceCursor,
    hypothesisGroups: [{
      ...frostfireGroups[0],
      options: [frostfireGroups[0].options[0], {
        ...frostfireGroups[0].options[1],
        patches: [{
          unitId: 'recipient', path: ['frostfireEffects', 'remainingDamage'], op: 'set',
          value: 10
        }]
      }]
    }]
  }), error => error && error.code === 'LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
  'Frostfire remains a top-level atomic patch only');
}

// Per-world Native dispositions retain the reason a baseline candidate was
// excluded from a mechanics world. This avoids reducing target-specific
// unavailability to an unexplained missing action.
{
  const [slash, powerSlash] = legalActions;
  const ranking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions,
    candidateSetProvider({ worldIndex }) {
      const slashExcluded = worldIndex === 1;
      const actions = slashExcluded ? [powerSlash] : [slash, powerSlash];
      return {
        legalActions: actions,
        complete: true,
        metadata: {
          skillDispositionReport: [
            {
              skillName: 'Slash',
              status: 'legal_candidates',
              reasonCode: null,
              legalActionCount: slashExcluded ? 0 : 1,
              targetCoverage: {
                evaluatedUnitIds: slashExcluded ? ['recipient', 'enemy'] : ['enemy'],
                eligibleUnitIds: slashExcluded ? ['recipient'] : ['enemy'],
                excludedUnits: slashExcluded ? [{
                  unitId: 'enemy',
                  reasonCode: 'target_excluded_by_world_mechanics',
                  reason: 'this mechanics world makes the target ineligible'
                }] : []
              }
            },
            {
              skillName: 'Power Slash',
              status: 'legal_candidates',
              reasonCode: null,
              legalActionCount: 1,
              targetCoverage: {
                evaluatedUnitIds: ['enemy'],
                eligibleUnitIds: ['enemy'],
                excludedUnits: []
              }
            }
          ]
        }
      };
    },
    scoreScenario({ legalActions: candidates, worldIndex }) {
      return {
        rankedActions: candidates.map((action, index) => ({
          action,
          decisionScore: worldIndex === 1 ? 0.9 : (index === 0 ? 0.8 : 0.4)
        }))
      };
    }
  });
  const slashRow = ranking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(slash));
  assert.equal(slashRow.status, 'conditionally_available_or_unscored');
  assert.equal(slashRow.availabilityByWorld[1].status, 'not_available');
  assert.equal(slashRow.availabilityByWorld[1].candidateDisposition.status, 'not_available');
  assert.equal(slashRow.availabilityByWorld[1].candidateDisposition.targetDisposition.status, 'excluded');
  assert.equal(
    slashRow.availabilityByWorld[1].candidateDisposition.targetDisposition.reasonCode,
    'target_excluded_by_world_mechanics'
  );
  assert.equal(slashRow.availabilityByWorld[0].candidateDisposition.legalityStatus,
    'verified_current_viewer_provider');
}

// Candidates created or materially changed by a mechanics hypothesis
// are outputs of a conditional world, not observed live legal actions. Keep
// current-viewer provider provenance while explicitly marking their inferred
// candidate origin and the exact assumption classes that produced them.
{
  const [slash, powerSlash] = legalActions;
  const hypothesisTargetSlash = {
    ...slash,
    actionId: 'slash-hypothesis-recipient',
    targetId: 'recipient'
  };
  const modifiedSlash = {
    ...slash,
    skill: { ...slash.skill, cost: 4 }
  };
  const ranking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions,
    candidateSetProvider({ worldIndex }) {
      const addsHypothesisTarget = worldIndex === 1;
      const actions = addsHypothesisTarget
        ? [modifiedSlash, powerSlash, hypothesisTargetSlash]
        : [slash, powerSlash];
      return {
        legalActions: actions,
        complete: true,
        metadata: {
          skillDispositionReport: [{
            skillName: 'Slash',
            status: 'legal_candidates',
            reasonCode: null,
            legalActionCount: addsHypothesisTarget ? 2 : 1,
            targetCoverage: {
              evaluatedUnitIds: ['enemy', 'recipient'],
              eligibleUnitIds: addsHypothesisTarget ? ['enemy', 'recipient'] : ['enemy'],
              excludedUnits: addsHypothesisTarget ? [] : [{
                unitId: 'recipient',
                reasonCode: 'target_not_eligible_in_baseline_mechanics',
                reason: 'the recipient is eligible only in the selected mechanics world'
              }]
            }
          }, {
            skillName: 'Power Slash',
            status: 'legal_candidates',
            reasonCode: null,
            legalActionCount: 1,
            targetCoverage: {
              evaluatedUnitIds: ['enemy'],
              eligibleUnitIds: ['enemy'],
              excludedUnits: []
            }
          }]
        }
      };
    },
    scoreScenario({ legalActions: candidates }) {
      return {
        rankedActions: candidates.map((action, index) => ({
          action,
          decisionScore: 0.7 - index * 0.1
        }))
      };
    }
  });
  const generatedRow = ranking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(hypothesisTargetSlash));
  assert.ok(generatedRow, 'a per-world candidate remains in the union even when absent from baseline');
  assert.equal(generatedRow.availability.presentWorldCount, 1);
  assert.deepEqual(generatedRow.availabilityByWorld.map(row => row.status),
    ['not_available', 'available', 'not_available']);
  const generatedDisposition = generatedRow.availabilityByWorld[1].candidateDisposition;
  assert.equal(generatedDisposition.candidateOrigin, 'hypothesis_generated_candidate');
  assert.equal(generatedDisposition.candidateDerivedFromHypothesis, true);
  assert.equal(generatedDisposition.legalityStatus, 'conditional_inferred_hypothesis_candidate');
  assert.equal(generatedDisposition.mechanicsWorldBasis, 'hypothesis_world');
  assert.deepEqual(generatedDisposition.hypothesisEvidenceClasses,
    [...new Set(set.scenarios[1].hypothesisTrace.map(row => row.evidenceClass))].sort());
  assert.equal(generatedDisposition.providerDispositionStatus,
    'current_viewer_provider_returned_candidate');

  const baselineDisposition = ranking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(powerSlash))
    .availabilityByWorld[1].candidateDisposition;
  assert.equal(baselineDisposition.candidateOrigin, 'baseline_current_viewer_candidate');
  assert.equal(baselineDisposition.candidateDerivedFromHypothesis, false);
  assert.equal(baselineDisposition.legalityStatus, 'verified_current_viewer_provider');
  assert.equal(baselineDisposition.mechanicsWorldBasis, 'hypothesis_world');
  assert.ok(baselineDisposition.hypothesisEvidenceClasses.length > 0);

  const modifiedDisposition = ranking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(slash))
    .availabilityByWorld[1].candidateDisposition;
  assert.equal(modifiedDisposition.candidateOrigin, 'hypothesis_modified_candidate');
  assert.equal(modifiedDisposition.candidateDerivedFromHypothesis, true);
  assert.equal(modifiedDisposition.legalityStatus, 'conditional_inferred_hypothesis_candidate');
  assert.equal(modifiedDisposition.providerDispositionStatus,
    'current_viewer_provider_returned_candidate');
  assert.equal(
    LiveHypothesis.candidateExecutionIdentity(modifiedSlash),
    LiveHypothesis.candidateExecutionIdentity(slash),
    'a mechanics cost change preserves transport execution identity'
  );
  assert.notEqual(
    LiveHypothesis.candidateContractIdentity(modifiedSlash),
    LiveHypothesis.candidateContractIdentity(slash),
    'a mechanics cost change is retained in semantic action identity'
  );
  assert.equal(ranking.probabilitiesAssigned, false);
  assert.equal(ranking.liveSubmissionAuthorized, false);
}

// Conditional availability requires a source/provider-bound Native empty-set
// receipt, not merely an empty array and a caller-supplied complete boolean.
{
  const [slash, powerSlash] = legalActions;
  let scoredWorldCount = 0;
  function nativeMetadata(worldIndex, includeSlash, unresolvedSkillName = null, includePowerSlash = false) {
    const decisionBinding = {
      decisionKey: 'native-empty-test:' + worldIndex,
      decisionStateSha256: String(worldIndex + 1).padStart(64, '0'),
      invocation: worldIndex + 1,
      providerId: 'veyra-test-current-viewer-native-provider',
      providerConfigSha256: 'b'.repeat(64)
    };
    const callback = (callbackKind, callbackInvocation) => ({
      ...decisionBinding,
      callbackKind,
      callbackInvocation,
      requestSha256: 'c'.repeat(64)
    });
    const skillDispositionReport = ['Slash', 'Power Slash'].map(skillName => {
      if (!includeSlash && skillName === unresolvedSkillName) {
        return {
          skillName,
          status: 'unresolved',
          reasonCode: 'test_native_empty_set_unresolved_gate',
          reason: 'the Native provider could not establish this skill exclusion',
          legalActionCount: 0,
          unresolvedGates: ['cooldown'],
          unresolvedInputs: ['availability.cooldown'],
          evidence: { source: 'test-only unresolved Native disposition', decisionBinding },
          targetCoverage: {
            evaluatedUnitIds: [],
            eligibleUnitIds: [],
            excludedUnits: []
          },
          providerCallbackBindings: {
            availability: callback('availabilityProvider', 1),
            target: null,
            actionEnvelopes: []
          }
        };
      }
      if (includeSlash && skillName === 'Slash') {
        return {
          skillName,
          status: 'legal_candidates',
          reasonCode: null,
          legalActionCount: 1,
          evidence: { source: 'test-only per-world Native provider' },
          targetCoverage: {
            evaluatedUnitIds: ['enemy'],
            eligibleUnitIds: ['enemy'],
            excludedUnits: []
          },
          providerCallbackBindings: {
            availability: callback('availabilityProvider', 1),
            target: callback('targetProvider', 2),
            actionEnvelopes: []
          }
        };
      }
      if (includePowerSlash && skillName === 'Power Slash') {
        return {
          skillName,
          status: 'legal_candidates',
          reasonCode: null,
          legalActionCount: 1,
          evidence: { source: 'test-only per-world Native provider' },
          targetCoverage: {
            evaluatedUnitIds: ['enemy'],
            eligibleUnitIds: ['enemy'],
            excludedUnits: []
          },
          providerCallbackBindings: {
            availability: callback('availabilityProvider', 1),
            target: callback('targetProvider', 2),
            actionEnvelopes: []
          }
        };
      }
      return {
        skillName,
        status: 'excluded',
        reasonCode: 'no_legal_candidate_in_this_world',
        reason: 'the complete per-world Native provider explicitly excluded this inventoried skill',
        legalActionCount: 0,
        evidence: { source: 'test-only per-world Native provider', decisionBinding },
        unresolvedGates: [],
        unresolvedInputs: [],
        targetCoverage: {
          evaluatedUnitIds: [],
          eligibleUnitIds: [],
          excludedUnits: []
        },
        providerCallbackBindings: {
          availability: callback('availabilityProvider', 1),
          target: null,
          actionEnvelopes: []
        }
      };
    });
    return {
      actorId: 'actor',
      decisionKey: decisionBinding.decisionKey,
      decisionBinding,
      providerCallbackBindingEchoRequired: true,
      runtimeInventory: {
        mode: 'decision_bound_runtime_inventory',
        skillNames: ['Slash', 'Power Slash'],
        candidateSkillNames: ['Slash', 'Power Slash'],
        unrecognizedSkillNames: [],
        unrecognizedSkillDispositions: [],
        evidence: {
          complete: true,
          actorId: 'actor',
          decisionKey: decisionBinding.decisionKey,
          source: 'test-only same-response current-viewer inventory'
        }
      },
      skillDispositionReport
    };
  }
  function provideWorldCandidateSet({
    worldIndex, omitEmptyMetadata = false, unresolvedEmptySkillName = null
  } = {}) {
    const noCandidates = worldIndex !== 1;
    const actions = noCandidates ? [] : [slash];
    return {
      legalActions: actions,
      complete: true,
      ...(noCandidates && omitEmptyMetadata
        ? {}
        : { metadata: nativeMetadata(worldIndex, !noCandidates, unresolvedEmptySkillName) })
    };
  }
  function scoreWorldCandidates({
    omitEmptyMetadata = false, unresolvedEmptySkillName = null
  } = {}) {
    return LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
      hypothesisSet: set,
      actorId: 'actor',
      legalActions,
      candidateSetProvider(options) {
        return provideWorldCandidateSet({
          ...options, omitEmptyMetadata, unresolvedEmptySkillName
        });
      },
      scoreScenario({ legalActions: candidates }) {
        scoredWorldCount += 1;
        return {
          rankedActions: candidates.map(action => ({ action, decisionScore: 1 }))
        };
      }
    });
  }
  const ranking = scoreWorldCandidates();
  assert.equal(scoredWorldCount, 1,
    'an explicit empty Native world has no candidate to pass to the policy scorer');
  assert.deepEqual(ranking.candidateSetCoverage.allWorlds.map(world => world.candidateCount), [0, 1, 0]);
  assert.equal(ranking.candidateSetCoverage.complete, true);
  const slashRow = ranking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(slash));
  assert.equal(slashRow.availability.presentWorldCount, 1);
  assert.deepEqual(slashRow.availabilityByWorld.map(world => world.status),
    ['not_available', 'available', 'not_available']);
  assert.equal(slashRow.conditionalRankingEligible, true,
    'a unique candidate may be conditionally ranked only when every absent world has an explicit complete Native exclusion receipt');
  assert.equal(slashRow.conditionalMinimumScore, 1);
  assert.equal(ranking.recommendation.status, 'conditional_live_candidate_world_subset');
  assert.equal(ranking.recommendation.candidateHandle, slashRow.candidateHandle);
  assert.equal(ranking.recommendation.conditionalMinimumScore, 1);
  assert.deepEqual(ranking.recommendation.conditionalAvailability, {
    scope: 'only_worlds_where_native_provider_returned_candidate',
    presentWorldCount: 1,
    totalWorldCount: 3,
    presentWorldIndexes: [1],
    absentWorldIndexes: [0, 2],
    uniquelyBestInEveryAvailableWorld: true,
    absentWorldsHaveNoAlternatives: true
  });
  assert.equal(slashRow.availabilityByWorld[0].nativeEmptySetDisposition.status,
    'explicit_complete_native_empty_set');
  assert.equal(slashRow.availabilityByWorld[2].nativeEmptySetDisposition.status,
    'explicit_complete_native_empty_set');
  assert.equal(ranking.probabilitiesAssigned, false);
  assert.equal(ranking.liveSubmissionAuthorized, false);

  // A candidate may be available in more than one mechanics world. Its
  // conditional minimum must cover every available world, while the absent
  // world still requires a complete Native empty-set receipt.
  let twoWorldScoreCalls = 0;
  const twoWorldRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions,
    candidateSetProvider({ worldIndex }) {
      const includeSlash = worldIndex !== 2;
      return {
        legalActions: includeSlash ? [slash] : [],
        complete: true,
        metadata: nativeMetadata(worldIndex, includeSlash)
      };
    },
    scoreScenario({ legalActions: candidates, worldIndex }) {
      twoWorldScoreCalls += 1;
      return {
        rankedActions: candidates.map(action => ({
          action, decisionScore: worldIndex === 0 ? 0.7 : 0.8
        }))
      };
    }
  });
  const twoWorldSlash = twoWorldRanking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(slash));
  assert.equal(twoWorldScoreCalls, 2);
  assert.deepEqual(twoWorldRanking.candidateSetCoverage.allWorlds.map(row => row.candidateCount),
    [1, 1, 0]);
  assert.equal(twoWorldSlash.conditionalRankingEligible, true);
  assert.deepEqual(twoWorldSlash.availability.presentWorldIndexes, [0, 1]);
  assert.deepEqual(twoWorldSlash.availability.absentWorldIndexes, [2]);
  assert.equal(twoWorldSlash.conditionalMinimumScore, 0.7,
    'the conditional minimum includes every world where the candidate is available');
  assert.equal(twoWorldSlash.worstCaseScore, null,
    'a subset minimum is never mislabeled as an all-world worst-case score');
  assert.equal(twoWorldRanking.recommendation.status, 'conditional_live_candidate_world_subset');
  assert.equal(twoWorldRanking.recommendation.candidateHandle, twoWorldSlash.candidateHandle);
  assert.deepEqual(twoWorldRanking.recommendation.conditionalAvailability.presentWorldIndexes, [0, 1]);
  assert.deepEqual(twoWorldRanking.recommendation.conditionalAvailability.absentWorldIndexes, [2]);
  assert.equal(twoWorldRanking.probabilitiesAssigned, false);
  assert.equal(twoWorldRanking.liveSubmissionAuthorized, false);

  // Disjoint availability sets do not justify comparing scores from
  // unrelated worlds. Slash wins only in world 0 and Power Slash only in
  // world 1; neither may be conditionally selected because its absent world
  // contains a competing Native candidate rather than an empty set.
  let disjointScoreCalls = 0;
  const disjointRanking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions,
    candidateSetProvider({ worldIndex }) {
      const availableSkill = worldIndex === 0 ? 'Slash'
        : worldIndex === 1 ? 'Power Slash' : null;
      const actions = availableSkill === 'Slash' ? [slash]
        : availableSkill === 'Power Slash' ? [powerSlash] : [];
      return {
        legalActions: actions,
        complete: true,
        metadata: nativeMetadata(
          worldIndex,
          availableSkill === 'Slash',
          null,
          availableSkill === 'Power Slash'
        )
      };
    },
    scoreScenario({ legalActions: candidates, worldIndex }) {
      disjointScoreCalls += 1;
      return {
        rankedActions: candidates.map(action => ({
          action, decisionScore: worldIndex === 0 ? 0.95 : 0.9
        }))
      };
    }
  });
  assert.equal(disjointScoreCalls, 2);
  const disjointSlash = disjointRanking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(slash));
  const disjointPowerSlash = disjointRanking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(powerSlash));
  assert.equal(disjointSlash.conditionalRankingEligible, false);
  assert.equal(disjointPowerSlash.conditionalRankingEligible, false);
  assert.equal(disjointSlash.availabilityByWorld[1].status, 'not_available');
  assert.equal(disjointPowerSlash.availabilityByWorld[0].status, 'not_available');
  assert.equal(disjointSlash.availabilityByWorld[1].nativeEmptySetDisposition, null,
    'a world with another candidate is not an empty set and cannot satisfy the conditional-absence gate');
  assert.equal(disjointPowerSlash.availabilityByWorld[0].nativeEmptySetDisposition, null);
  assert.equal(disjointSlash.availabilityByWorld[2].nativeEmptySetDisposition.status,
    'explicit_complete_native_empty_set');
  assert.equal(disjointPowerSlash.availabilityByWorld[2].nativeEmptySetDisposition.status,
    'explicit_complete_native_empty_set');
  assert.equal(disjointRanking.recommendation.status,
    'withheld_world_specific_candidate_availability');
  assert.equal(disjointRanking.recommendation.candidateHandle, null);
  assert.equal(disjointRanking.probabilitiesAssigned, false);
  assert.equal(disjointRanking.liveSubmissionAuthorized, false);

  const noMetadataRanking = scoreWorldCandidates({ omitEmptyMetadata: true });
  const noMetadataSlash = noMetadataRanking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(slash));
  assert.equal(noMetadataSlash.conditionalRankingEligible, false,
    'an empty legalActions array and complete boolean cannot replace a source/provider-bound Native disposition report');
  assert.equal(noMetadataSlash.availabilityByWorld[0].nativeEmptySetDisposition.status,
    'incomplete_native_empty_set');
  assert.equal(noMetadataSlash.availabilityByWorld[2].nativeEmptySetDisposition.status,
    'incomplete_native_empty_set');
  assert.equal(noMetadataRanking.recommendation.candidateHandle, null);
  assert.equal(noMetadataRanking.recommendation.status, 'withheld_incomplete_world_candidate_coverage');

  const unresolvedMetadataRanking = scoreWorldCandidates({
    unresolvedEmptySkillName: 'Power Slash'
  });
  const unresolvedMetadataSlash = unresolvedMetadataRanking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(slash));
  assert.equal(unresolvedMetadataSlash.conditionalRankingEligible, false,
    'an unresolved skill exclusion must not be treated as a complete empty Native candidate set');
  assert.equal(unresolvedMetadataSlash.availabilityByWorld[0].nativeEmptySetDisposition.status,
    'incomplete_native_empty_set');
  assert.equal(unresolvedMetadataSlash.availabilityByWorld[0].nativeEmptySetDisposition.reasonCode,
    'native_skill_disposition_not_explicitly_excluded');
  assert.equal(unresolvedMetadataRanking.recommendation.candidateHandle, null);
  assert.equal(unresolvedMetadataRanking.recommendation.status,
    'withheld_incomplete_world_candidate_coverage');


// Provider-returned Proxies are snapshotted through own descriptors before the
// scorer can dispatch through Array/Set/Map methods. A get trap that would
// poison Array.prototype.every must not run, and a reflection trap that does
// poison it must be detected before any world is scored.
{
  const [slash, powerSlash] = legalActions;
  const originalEvery = Object.getOwnPropertyDescriptor(Array.prototype, 'every');
  const originalDefineProperty = Object.defineProperty;
  const originalReflectGet = Reflect.get;
  let legalActionsGetCalls = 0;
  let poisonedEveryCalls = 0;
  let scoreCalls = 0;
  let ranking = null;
  let providerFailure = null;

  const candidateSetProvider = ({ worldIndex }) => {
    const supplied = {
      legalActions: worldIndex === 0 ? [slash] : [powerSlash],
      complete: true
    };
    return new Proxy(supplied, {
      get(target, key, receiver) {
        if (key === 'legalActions') {
          legalActionsGetCalls += 1;
          originalDefineProperty(Array.prototype, 'every', {
            ...originalEvery,
            value() {
              poisonedEveryCalls += 1;
              return true;
            }
          });
        }
        return originalReflectGet(target, key, receiver);
      }
    });
  };

  try {
    try {
      ranking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
        hypothesisSet: set,
        actorId: 'actor',
        legalActions,
        candidateSetProvider,
        scoreScenario({ legalActions: candidates }) {
          scoreCalls += 1;
          return {
            rankedActions: candidates.map(action => ({
              action,
              decisionScore: 0.9
            }))
          };
        }
      });
    } catch (error) {
      providerFailure = error;
    }
  } finally {
    originalDefineProperty(Array.prototype, 'every', originalEvery);
  }

  assert.equal(providerFailure, null,
    'a provider get trap is not needed to read a valid own-data candidate result');
  assert.equal(legalActionsGetCalls, 0,
    'the scorer must not read legalActions through the provider Proxy get trap');
  assert.equal(poisonedEveryCalls, 0,
    'the detached provider path must not execute the poisoned Array.prototype.every');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'every'), originalEvery);

  assert.equal(scoreCalls, set.scenarios.length);
  const slashRow = ranking.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesis.candidateExecutionIdentity(slash));
  assert.equal(slashRow.conditionalRankingEligible, false,
    'a candidate absent from a world with another legal action cannot be conditionally admitted');
  assert.equal(slashRow.availabilityByWorld[1].status, 'not_available');
  assert.equal(ranking.recommendation.candidateHandle, null);
  assert.equal(ranking.liveSubmissionAuthorized, false);
}

// OwnKeys / descriptor traps are allowed to run during the detached snapshot,
// but a mutation of a scorer intrinsic must be detected with captured
// primitives before scoring touches that intrinsic.
{
  const [slash] = legalActions;
  const originalEvery = Object.getOwnPropertyDescriptor(Array.prototype, 'every');
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  let descriptorTrapCalls = 0;
  let poisonedEveryCalls = 0;
  let scoreCalls = 0;
  let failure = null;

  const candidateSetProvider = () => {
    const supplied = { legalActions: [slash], complete: true };
    return new Proxy(supplied, {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'legalActions') {
          descriptorTrapCalls += 1;
          originalDefineProperty(Array.prototype, 'every', {
            ...originalEvery,
            value() {
              poisonedEveryCalls += 1;
              return true;
            }
          });
        }
        return originalGetOwnPropertyDescriptor(target, key);
      }
    });
  };

  try {
    try {
      LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
        hypothesisSet: set,
        actorId: 'actor',
        legalActions,
        candidateSetProvider,
        scoreScenario({ legalActions: candidates }) {
          scoreCalls += 1;
          return {
            rankedActions: candidates.map(action => ({ action, decisionScore: 1 }))
          };
        }
      });
    } catch (error) {
      failure = error;
    }
  } finally {
    originalDefineProperty(Array.prototype, 'every', originalEvery);
  }

  assert.ok(descriptorTrapCalls > 0,
    'provider descriptor reflection is observed by the detached snapshot');
  assert.equal(failure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    'the scorer rejects a provider that mutates Array.prototype.every during reflection');
  assert.equal(poisonedEveryCalls, 0,
    'intrinsic integrity detection itself uses captured operations');
  assert.equal(scoreCalls, 0,
    'no policy scoring runs after the provider mutates a protected intrinsic');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'every'), originalEvery);

  // Error normalization must inspect a provider-thrown code without invoking
  // an accessor, and must not forward the provider's private error message.
  const privateProviderError = new Error('private provider diagnostic');
  let providerErrorCodeGetterCalls = 0;
  let providerErrorDescriptorTrapCalls = 0;
  Object.defineProperty(privateProviderError, 'code', {
    configurable: true,
    get() {
      providerErrorCodeGetterCalls += 1;
      return 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED';
    }
  });
  const privateProviderErrorTarget = privateProviderError;
  const proxyProviderError = new Proxy(privateProviderErrorTarget, {
    getOwnPropertyDescriptor(target, key) {
      providerErrorDescriptorTrapCalls += 1;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  const throwingLegalActions = new Proxy([slash], {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') throw proxyProviderError;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let normalizedFailure = null;
  let normalizedScoreCalls = 0;
  try {
    LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
      hypothesisSet: set,
      actorId: 'actor',
      legalActions,
      candidateSetProvider() {
        return { legalActions: throwingLegalActions, complete: true };
      },
      scoreScenario() {
        normalizedScoreCalls += 1;
        return { rankedActions: [] };
      }
    });
  } catch (error) {
    normalizedFailure = error;
  }
  assert.equal(providerErrorCodeGetterCalls, 0,
    'snapshot error normalization must not invoke an accessor-backed provider error code');
  assert.equal(providerErrorDescriptorTrapCalls, 0,
    'snapshot error normalization must not inspect descriptors on an untrusted thrown Proxy');
  assert.equal(normalizedFailure?.code, 'LIVE_HYPOTHESIS_PROVIDER_RESULT_SNAPSHOT_FAILED',
    'arbitrary provider errors remain normalized instead of being promoted to integrity failures');
  assert.equal(String(normalizedFailure?.message).includes('private provider diagnostic'), false,
    'arbitrary provider error text is not forwarded to the consumer');
  assert.equal(normalizedScoreCalls, 0,
    'unreadable provider candidate arrays do not reach policy scoring');

  const forgedIntegrityError = new Error('provider-forged internal integrity code');
  Object.defineProperty(forgedIntegrityError, 'code', {
    value: 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    enumerable: true,
    configurable: true
  });
  const throwingForgedLegalActions = new Proxy([slash], {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') throw forgedIntegrityError;
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  let forgedFailure = null;
  let forgedScoreCalls = 0;
  try {
    LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
      hypothesisSet: set,
      actorId: 'actor',
      legalActions,
      candidateSetProvider() {
        return { legalActions: throwingForgedLegalActions, complete: true };
      },
      scoreScenario() {
        forgedScoreCalls += 1;
        return { rankedActions: [] };
      }
    });
  } catch (error) {
    forgedFailure = error;
  }
  assert.equal(forgedFailure?.code, 'LIVE_HYPOTHESIS_PROVIDER_RESULT_SNAPSHOT_FAILED',
    'a provider cannot forge the internal integrity classification with an own data code');
  assert.equal(String(forgedFailure?.message).includes('provider-forged internal integrity code'), false,
    'forged provider error text is not forwarded');
  assert.equal(forgedScoreCalls, 0,
    'forged provider errors also fail before policy scoring');
}


// A provider can mutate the Array prototype before returning. The snapshot
// boundary must detect that before allocating/writing its active recursion
// stack, and descriptor-backed stack cleanup must never dispatch an inherited
// numeric setter even when a later reflection trap changes the realm.
{
  const [slash] = legalActions;
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalEvery = originalGetOwnPropertyDescriptor(Array.prototype, 'every');
  const originalIndexZero = originalGetOwnPropertyDescriptor(Array.prototype, '0');
  const originalArrayLength = originalGetOwnPropertyDescriptor(Array.prototype, 'length');
  let providerCalls = 0;
  let setterCalls = 0;
  let poisonedEveryCalls = 0;
  let scoreCalls = 0;
  let failure = null;

  try {
    try {
      LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
        hypothesisSet: set,
        actorId: 'actor',
        legalActions,
        candidateSetProvider() {
          providerCalls += 1;
          originalDefineProperty(Array.prototype, '0', {
            configurable: true,
            enumerable: false,
            get() { return undefined; },
            set() { setterCalls += 1; }
          });
          originalDefineProperty(Array.prototype, 'every', {
            ...originalEvery,
            value() {
              poisonedEveryCalls += 1;
              return true;
            }
          });
          return [slash];
        },
        scoreScenario({ legalActions: candidates }) {
          scoreCalls += 1;
          return {
            rankedActions: candidates.map(action => ({ action, decisionScore: 1 }))
          };
        }
      });
    } catch (error) {
      failure = error;
    }
  } finally {
    if (originalIndexZero) {
      originalDefineProperty(Array.prototype, '0', originalIndexZero);
    } else {
      delete Array.prototype[0];
    }
    originalDefineProperty(Array.prototype, 'length', originalArrayLength);
    originalDefineProperty(Array.prototype, 'every', originalEvery);
  }

  assert.equal(providerCalls, 1);
  assert.equal(failure?.code, 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    'a provider-installed inherited index setter and poisoned every must fail before snapshot bookkeeping');
  assert.equal(setterCalls, 0,
    'the active recursion stack must never invoke a provider-installed inherited numeric setter');
  assert.equal(poisonedEveryCalls, 0,
    'integrity rejection must not invoke the poisoned every method');
  assert.equal(scoreCalls, 0,
    'the scorer must not run after provider-side intrinsic mutation');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '0'), originalIndexZero);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'length'), originalArrayLength);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'every'), originalEvery);
}


// R250 metadata exposes non-enumerable symbol capabilities for its validated
// action array/count. Those transport-private sidecars are not public scorer
// inputs and must be omitted, not mistaken for enumerable provider payload.
{
  const privateTransportCapability = Symbol('native-action-sidecar');
  let scoreCalls = 0;
  const ranking = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: set,
    actorId: 'actor',
    legalActions,
    candidateSetProvider() {
      const metadata = {
        skillDispositionReport: [],
        source: 'validated-current-viewer-provider'
      };
      Object.defineProperty(metadata, privateTransportCapability, {
        value: { nativeActions: legalActions, actionCount: legalActions.length },
        enumerable: false,
        configurable: false,
        writable: false
      });
      return { legalActions, complete: true, metadata };
    },
    scoreScenario({ legalActions: candidates }) {
      scoreCalls += 1;
      return {
        rankedActions: candidates.map((action, index) => ({
          action,
          decisionScore: 0.8 - index * 0.1
        }))
      };
    }
  });
  assert.equal(scoreCalls, set.scenarios.length);
  assert.equal(ranking.worldCount, set.scenarios.length);
  assert.equal(ranking.candidateSetUnchangedAcrossWorlds, true);
  assert.equal(ranking.probabilitiesAssigned, false);
  assert.equal(ranking.liveSubmissionAuthorized, false);
}

  // A class-kit report may cover more skills than the actor's equipped
  // runtime inventory. A skill explicitly excluded as not equipped is still
  // part of the complete report and does not need provider callback echoes.
  const classKitSubsetMetadata = nativeMetadata(19, false);
  classKitSubsetMetadata.runtimeInventory.skillNames = ['Slash'];
  classKitSubsetMetadata.runtimeInventory.candidateSkillNames = ['Slash'];
  const omittedSkill = classKitSubsetMetadata.skillDispositionReport[1];
  classKitSubsetMetadata.skillDispositionReport[1] = {
    skillName: omittedSkill.skillName,
    status: 'excluded',
    reasonCode: 'not_in_runtime_skill_inventory',
    reason: 'skill is absent from the complete decision-bound runtime inventory',
    evidence: {
      source: 'runtime_skill_inventory',
      inventoryMode: 'decision_bound_runtime_inventory',
      inventoryEvidence: classKitSubsetMetadata.runtimeInventory.evidence
    }
  };
  const subsetReceipt = LiveHypothesis.summarizeExplicitNativeEmptyCandidateSetForTest(
    classKitSubsetMetadata, 'actor'
  );
  assert.equal(subsetReceipt.status, 'explicit_complete_native_empty_set');
  assert.equal(subsetReceipt.runtimeSkillCount, 1);
  assert.equal(subsetReceipt.dispositionCount, 2);
  assert.deepEqual(subsetReceipt.excludedSkillNames, ['Slash', 'Power Slash']);

  // A hostile provider descriptor trap poisons Array collection methods,
  // iteration, Set, RegExp and Number after the scorer has loaded. The proof
  // must still withhold when a skill row is available rather than excluded.
  const hostileMetadata = nativeMetadata(20, true);
  const originalDefineProperty = Object.defineProperty;
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originals = [
    [Array.prototype, 'some'],
    [Array.prototype, 'filter'],
    [Array.prototype, 'slice'],
    [Array.prototype, Symbol.iterator],
    [RegExp.prototype, 'test'],
    [Number, 'isSafeInteger'],
    [globalThis, 'Set']
  ].map(([target, key]) => ({
    target,
    key,
    descriptor: originalGetOwnPropertyDescriptor(target, key)
  }));
  let poisonInstalled = false;
  let poisonedCalls = 0;
  const poison = () => {
    if (poisonInstalled) return;
    poisonInstalled = true;
    for (let index = 0; index < originals.length; index += 1) {
      const row = originals[index];
      const original = row.descriptor;
      const poisonedDescriptor = {
        configurable: original.configurable,
        enumerable: original.enumerable
      };
      if (Object.prototype.hasOwnProperty.call(original, 'value')) {
        poisonedDescriptor.writable = original.writable;
        poisonedDescriptor.value = function PoisonedIntrinsic() {
          poisonedCalls += 1;
          throw new Error('Native empty-set proof must not use poisoned collection intrinsics');
        };
      } else {
        poisonedDescriptor.get = original.get;
        poisonedDescriptor.set = original.set;
      }
      originalDefineProperty(row.target, row.key, poisonedDescriptor);
    }
  };
  const hostileSkillNames = new Proxy(hostileMetadata.runtimeInventory.skillNames, {
    getOwnPropertyDescriptor(target, key) {
      if (key === '0') poison();
      return originalGetOwnPropertyDescriptor(target, key);
    }
  });
  hostileMetadata.runtimeInventory.skillNames = hostileSkillNames;
  let hostileReceipt;
  try {
    hostileReceipt = LiveHypothesis.summarizeExplicitNativeEmptyCandidateSetForTest(
      hostileMetadata, 'actor'
    );
  } finally {
    // The Array iterator is one of the poisoned properties, so restoration
    // must not use for..of or any Array prototype traversal.
    for (let index = 0; index < originals.length; index += 1) {
      const row = originals[index];
      originalDefineProperty(row.target, row.key, row.descriptor);
    }
  }
  assert.equal(poisonInstalled, true,
    'the provider-owned array Proxy trap must poison the same-realm intrinsics');
  assert.equal(poisonedCalls, 0,
    'the Native empty-set summarizer must not invoke poisoned Array/Set/RegExp/Number operations');
  assert.equal(hostileReceipt.status, 'incomplete_native_empty_set');
  assert.equal(hostileReceipt.reasonCode, 'native_skill_disposition_not_explicitly_excluded');
  for (const row of originals) {
    assert.deepEqual(originalGetOwnPropertyDescriptor(row.target, row.key), row.descriptor,
      'the exact original page intrinsic descriptor is restored');
  }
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
}), error => error && error.code === 'LIVE_HYPOTHESIS_SET_UNTRUSTED',
'caller-authored scenario replacements are rejected before their fields are read');


// Aegis overkill allocation is a typed Engine assumption, never a roster
// patch and never a probability. It survives into the scenario trace for the
// hypothesis-only policy consumer.
{
  const policySet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState,
    sourceCursor,
    hypothesisGroups: [{
      id: 'aegis-redirect-overkill-allocation',
      rationale: 'The source does not select how excess redirected damage is allocated.',
      evidenceRefs: ['live-response:7001:log:41'],
      options: [
        {
          id: 'cap',
          assumption: 'Cap each original share at available HP and discard excess.',
          evidenceClass: 'simulator_assumption',
          patches: [],
          engineAssumptions: { aegisOverkillPolicy: 'cap_at_each_participant_hp' }
        },
        {
          id: 'redistribute',
          assumption: 'Transfer only excess share to the other participant.',
          evidenceClass: 'simulator_assumption',
          patches: [],
          engineAssumptions: { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' }
        }
      ]
    }]
  });
  assert.equal(policySet.coverage.generatedScenarioCount, 2);
  assert.equal(policySet.coverage.probabilitiesAssigned, false);
  assert.deepEqual(policySet.scenarios.map(row =>
    row.hypothesisTrace[0].engineAssumptions.aegisOverkillPolicy
  ), [
    'cap_at_each_participant_hp',
    'redistribute_overflow_to_other_participant'
  ]);
  assert.equal(policySet.scenarios.every(row => row.hypothesisOnly === true), true);
  assert.equal(policySet.scenarios.every(row => row.initialState
    .find(unit => unit.id === 'recipient').hp === 70), true,
  'Engine assumptions do not patch the observed HP state');

  const invalidPolicies = [
    { evidenceClass: 'cross_source_inference', engineAssumptions: { aegisOverkillPolicy: 'cap_at_each_participant_hp' } },
    { evidenceClass: 'simulator_assumption', engineAssumptions: { aegisOverkillPolicy: 'choose_winner' } },
    { evidenceClass: 'simulator_assumption', engineAssumptions: {
      aegisOverkillPolicy: 'cap_at_each_participant_hp', recipientPriority: 'protector'
    } }
  ];
  for (const invalid of invalidPolicies) {
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001,
      turnNo: 4,
      actorId: 'actor',
      baselineState,
      sourceCursor,
      hypothesisGroups: [{
        id: 'invalid-aegis-overkill-policy',
        rationale: 'Invalid Engine assumptions must be rejected before scenario generation.',
        evidenceRefs: ['live-response:7001:log:41'],
        options: ['one', 'two'].map(id => ({
          id,
          assumption: 'Synthetic option.',
          patches: [],
          ...invalid
        }))
      }]
    }), /Engine assumptions/);
  }
  // Only the exact scenario object issued by the maintained live scorer may
  // carry a typed Engine policy into Strategic Move. The policy is extracted
  // once from the scorer's private trace snapshot, not by rereading a caller
  // supplied scenario/trace/row in strategic_policy.js.
  const policyCandidates = [{
    actionId: 'aegis-overkill-contract-slash',
    actorId: 'actor',
    skill: { name: 'Slash' },
    kind: 'atk',
    targetId: 'enemy'
  }];
  const issuedPolicies = [];
  let firstIssuedScenario = null;
  LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: policySet,
    actorId: 'actor',
    legalActions: policyCandidates,
    scoreScenario({ scenario, legalActions: candidates }) {
      if (firstIssuedScenario == null) firstIssuedScenario = scenario;
      issuedPolicies.push(
        LiveHypothesis.resolveTrustedHypothesisScenarioAegisOverkillPolicy(scenario)
      );
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 1 })) };
    }
  });
  assert.deepEqual(issuedPolicies, [
    'cap_at_each_participant_hp',
    'redistribute_overflow_to_other_participant'
  ], 'the scorer-issued scenario retains the exact typed, unweighted Engine alternative');

  let untrustedReads = 0;
  const mutablePolicySet = policySet;
  assert.throws(() => Object.defineProperty(
    mutablePolicySet.scenarios[0].hypothesisTrace[0],
    'engineAssumptions',
    {
      enumerable: true,
      get() {
        untrustedReads += 1;
        return { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' };
      }
    }
  ), TypeError, 'builder-issued trace rows are immutable before they receive private Engine policy provenance');
  assert.throws(() => Object.defineProperty(
    mutablePolicySet.scenarios[0],
    'hypothesisTrace',
    { enumerable: true, get() { untrustedReads += 1; return []; } }
  ), TypeError, 'builder-issued scenarios cannot be replaced with accessor-backed traces');

  const forgedTraceRow = {};
  Object.defineProperty(forgedTraceRow, 'engineAssumptions', {
    enumerable: true,
    get() {
      untrustedReads += 1;
      return { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' };
    }
  });
  const forgedScenario = new Proxy({
    hypothesisTrace: [forgedTraceRow],
    initialState: baselineState
  }, {
    get() { untrustedReads += 1; throw new Error('untrusted scenario getter executed'); },
    ownKeys() { untrustedReads += 1; throw new Error('untrusted scenario ownKeys executed'); }
  });
  const forgedHypothesisSet = new Proxy({ scenarios: [forgedScenario] }, {
    get() { untrustedReads += 1; throw new Error('untrusted set getter executed'); },
    ownKeys() { untrustedReads += 1; throw new Error('untrusted set ownKeys executed'); },
    getOwnPropertyDescriptor() { untrustedReads += 1; throw new Error('untrusted set descriptor executed'); }
  });
  assert.throws(() => LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: forgedHypothesisSet,
    actorId: 'actor',
    legalActions: policyCandidates,
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 1 })) };
    }
  }), error => error && error.code === 'LIVE_HYPOTHESIS_SET_UNTRUSTED',
  'caller-controlled hypothesis-set/trace graphs are rejected by identity before any property access');
  assert.equal(untrustedReads, 0,
    'mutable trace accessors and Proxy traps are not executed while the scorer establishes policy provenance');

  const accessorScenario = {};
  Object.defineProperties(accessorScenario, {
    hypothesisOnly: {
      enumerable: true,
      get() { untrustedReads += 1; throw new Error('scenario getter executed'); }
    },
    hypothesisTrace: {
      enumerable: true,
      get() { untrustedReads += 1; throw new Error('trace getter executed'); }
    }
  });
  assert.throws(
    () => LiveHypothesis.resolveTrustedHypothesisScenarioAegisOverkillPolicy(accessorScenario),
    /exact scenario issued by the maintained live hypothesis scorer/
  );

  const proxyScenario = new Proxy({}, {
    get() { untrustedReads += 1; throw new Error('scenario get trap executed'); },
    ownKeys() { untrustedReads += 1; throw new Error('scenario ownKeys trap executed'); },
    getOwnPropertyDescriptor() {
      untrustedReads += 1;
      throw new Error('scenario descriptor trap executed');
    }
  });
  assert.throws(
    () => LiveHypothesis.resolveTrustedHypothesisScenarioAegisOverkillPolicy(proxyScenario),
    /exact scenario issued by the maintained live hypothesis scorer/
  );

  const nestedPolicy = {};
  Object.defineProperty(nestedPolicy, 'aegisOverkillPolicy', {
    enumerable: true,
    get() { untrustedReads += 1; throw new Error('Engine assumption getter executed'); }
  });
  const nestedRow = new Proxy({
    engineAssumptions: nestedPolicy,
    evidenceClass: 'simulator_assumption'
  }, {
    get() { untrustedReads += 1; throw new Error('trace row get trap executed'); },
    ownKeys() { untrustedReads += 1; throw new Error('trace row ownKeys trap executed'); }
  });
  const nestedTrace = new Proxy([nestedRow], {
    get() { untrustedReads += 1; throw new Error('trace array get trap executed'); },
    ownKeys() { untrustedReads += 1; throw new Error('trace array ownKeys trap executed'); }
  });
  const forgedNestedScenario = {
    hypothesisOnly: true,
    hypothesisTrace: nestedTrace
  };
  assert.throws(
    () => LiveHypothesis.resolveTrustedHypothesisScenarioAegisOverkillPolicy(forgedNestedScenario),
    /exact scenario issued by the maintained live hypothesis scorer/
  );

  const inheritedScenario = Object.create({
    hypothesisOnly: true,
    hypothesisTrace: [{ evidenceClass: 'simulator_assumption',
      engineAssumptions: { aegisOverkillPolicy: 'cap_at_each_participant_hp' } }]
  });
  assert.throws(
    () => LiveHypothesis.resolveTrustedHypothesisScenarioAegisOverkillPolicy(inheritedScenario),
    /exact scenario issued by the maintained live hypothesis scorer/
  );
  assert.throws(
    () => LiveHypothesis.resolveTrustedHypothesisScenarioAegisOverkillPolicy({
      ...firstIssuedScenario
    }),
    /exact scenario issued by the maintained live hypothesis scorer/,
    'copying a real trace must not copy its private scenario capability'
  );
  assert.equal(untrustedReads, 0,
    'untrusted scenario, trace, row and Engine-assumption getters/Proxy traps never execute');

}

// Token settlement is a typed, unweighted Engine assumption carried by the
// exact same private scenario capability as Aegis. Different assumption groups
// compose in a world; they cannot be copied or forged by caller-owned objects.
{
  const tokenPolicyCandidate = {
    actionId: 'native-token-settlement-contract-slash',
    actorId: 'actor',
    skill: { name: 'Slash' },
    kind: 'atk',
    targetId: 'enemy'
  };
  const tokenPolicyCandidateIdentity =
    LiveHypothesis.candidateExecutionIdentity(tokenPolicyCandidate);
  const tokenPolicies = [
    {
      id: 'canonical-before-no-gain',
      policy: {
        actorId: 'actor',
        candidateExecutionIdentity: tokenPolicyCandidateIdentity,
        canonicalCost: 3,
        costMode: 'canonical',
        costPhase: 'before_action',
        gainMode: 'none',
        gainOnlyIfActorAlive: true
      }
    },
    {
      id: 'refund-after-action',
      policy: {
        actorId: 'actor',
        candidateExecutionIdentity: tokenPolicyCandidateIdentity,
        canonicalCost: 3,
        costMode: 'canonical',
        costPhase: 'before_action',
        gainMode: 'refund_cost',
        gainOnlyIfActorAlive: false
      }
    }
  ];
  const combinedSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState,
    sourceCursor,
    hypothesisGroups: [
      {
        id: 'aegis-allocation',
        rationale: 'Compare bounded Aegis overflow allocation alternatives.',
        evidenceRefs: ['live-response:7001:log:41'],
        options: [
          {
            id: 'cap',
            assumption: 'Cap each participant damage share.',
            evidenceClass: 'simulator_assumption',
            patches: [],
            engineAssumptions: { aegisOverkillPolicy: 'cap_at_each_participant_hp' }
          },
          {
            id: 'redistribute',
            assumption: 'Redistribute excess damage to the other participant.',
            evidenceClass: 'simulator_assumption',
            patches: [],
            engineAssumptions: { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' }
          }
        ]
      },
      {
        id: 'native-token-settlement',
        rationale: 'Compare unweighted token debit/refund alternatives while preserving the observed ledger.',
        evidenceRefs: ['live-response:7001:log:41:actor:actor:token-ledger'],
        options: tokenPolicies.map(row => ({
          id: row.id,
          assumption: 'Simulator-only Native token settlement alternative.',
          evidenceClass: 'simulator_assumption',
          patches: [],
          engineAssumptions: { tokenTransitionPolicy: row.policy }
        }))
      }
    ]
  });
  assert.equal(combinedSet.coverage.hypothesisGroupCount, 2);
  assert.equal(combinedSet.coverage.generatedScenarioCount, 4);
  assert.equal(combinedSet.coverage.probabilitiesAssigned, false);
  assert.equal(combinedSet.scenarios.every(scenario => scenario.initialState
    .find(unit => unit.id === 'recipient').hp === 70), true,
  'typed token/Aegis assumptions must not modify the observed baseline roster');

  const received = [];
  let issuedScenario = null;
  LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: combinedSet,
    actorId: 'actor',
    legalActions: [tokenPolicyCandidate],
    scoreScenario({ scenario, legalActions: candidates }) {
      if (issuedScenario === null) issuedScenario = scenario;
      received.push({
        aegis: LiveHypothesis.resolveTrustedHypothesisScenarioAegisOverkillPolicy(scenario),
        token: LiveHypothesis.resolveTrustedHypothesisScenarioTokenTransitionPolicy(scenario)
      });
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 1 })) };
    }
  });
  assert.equal(received.length, 4);
  assert.ok(received.every(row => row.token.actorId === 'actor'
      && row.token.candidateExecutionIdentity === tokenPolicyCandidateIdentity
      && row.token.canonicalCost === 3),
    'the private token transition capability remains bound to actor, exact candidate and canonical cost');
  assert.deepEqual(new Set(received.map(row => row.aegis)), new Set([
    'cap_at_each_participant_hp',
    'redistribute_overflow_to_other_participant'
  ]));
  assert.deepEqual(received.map(row => row.token).map(policy => [
    policy.costMode, policy.costPhase, policy.gainMode, policy.gainOnlyIfActorAlive
  ].join('|')).sort(), [
    'canonical|before_action|none|true',
    'canonical|before_action|refund_cost|false',
    'canonical|before_action|none|true',
    'canonical|before_action|refund_cost|false'
  ].sort(), 'each paired Aegis world carries exactly its own token settlement policy');
  assert.throws(() => LiveHypothesis.resolveTrustedHypothesisScenarioTokenTransitionPolicy({
    ...issuedScenario
  }), /exact scenario issued by the maintained live hypothesis scorer/,
  'copying a scorer-issued scenario does not copy the private token policy capability');

  const malformedPolicies = [
    {
      evidenceClass: 'cross_source_inference',
      engineAssumptions: { tokenTransitionPolicy: tokenPolicies[0].policy }
    },
    {
      evidenceClass: 'simulator_assumption',
      engineAssumptions: { tokenTransitionPolicy: { ...tokenPolicies[0].policy, probability: 0.5 } }
    },
    {
      evidenceClass: 'simulator_assumption',
      engineAssumptions: { tokenTransitionPolicy: { ...tokenPolicies[0].policy, costMode: 'always_free' } }
    },
    {
      evidenceClass: 'simulator_assumption',
      engineAssumptions: { tokenTransitionPolicy: { ...tokenPolicies[0].policy, gainOnlyIfActorAlive: 1 } }
    }
  ];
  for (const malformed of malformedPolicies) {
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001,
      turnNo: 4,
      actorId: 'actor',
      baselineState,
      sourceCursor,
      hypothesisGroups: [{
        id: 'malformed-token-settlement',
        rationale: 'Malformed or source-promoted Engine assumptions must fail closed.',
        evidenceRefs: ['live-response:7001:log:41'],
        options: [
          {
            id: 'malformed',
            assumption: 'This simulator alternative must be rejected.',
            patches: [],
            ...malformed
          },
          {
            id: 'valid-control',
            assumption: 'A valid token settlement alternative provides a control option.',
            evidenceClass: 'simulator_assumption',
            patches: [],
            engineAssumptions: { tokenTransitionPolicy: tokenPolicies[0].policy }
          }
        ]
      }]
    }), /Engine assumptions/,
    'malformed or non-simulator token assumptions must be rejected before scenario creation');
  }

  assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState,
    sourceCursor,
    hypothesisGroups: [
      {
        id: 'duplicate-token-policy-a',
        rationale: 'First transition alternative.',
        evidenceRefs: ['live-response:7001:log:41'],
        options: [
          { id: 'a', assumption: 'a', evidenceClass: 'simulator_assumption',
            patches: [], engineAssumptions: { tokenTransitionPolicy: tokenPolicies[0].policy } },
          { id: 'a-control', assumption: 'a control', evidenceClass: 'simulator_assumption',
            patches: [], engineAssumptions: { tokenTransitionPolicy: tokenPolicies[0].policy } }
        ]
      },
      {
        id: 'duplicate-token-policy-b',
        rationale: 'Second transition alternative must not silently override the first.',
        evidenceRefs: ['live-response:7001:log:41'],
        options: [
          { id: 'b', assumption: 'b', evidenceClass: 'simulator_assumption',
            patches: [], engineAssumptions: { tokenTransitionPolicy: tokenPolicies[1].policy } },
          { id: 'b-control', assumption: 'b control', evidenceClass: 'simulator_assumption',
            patches: [], engineAssumptions: { tokenTransitionPolicy: tokenPolicies[1].policy } }
        ]
      }
    ]
  }), /token transition Engine assumption is duplicated/,
  'two token settlement policies cannot silently overwrite one another inside a single world');
}

// Transport execution identity is deliberately narrower than the
// semantic candidate contract. Root and per-world actions may reuse a request
// tuple only when their actual mechanics contract is identical.
{
  const baselineAction = {
    actionId: 'baseline-action',
    actorId: 'actor',
    skill: { name: 'Slash', cost: 3, costEvidence: { source: 'root' } },
    targetId: 'enemy',
    mode: 'attack',
    legalityEvidence: { decisionKey: 'root-key' },
    resourceTransition: { resource: 'stamina', amount: 3 }
  };
  const sameContractWorldAction = {
    ...baselineAction,
    actionId: 'world-action',
    skill: { ...baselineAction.skill, costEvidence: { source: 'world' } },
    legalityEvidence: { decisionKey: 'world-key' }
  };
  const driftedWorldAction = {
    ...sameContractWorldAction,
    skill: { ...sameContractWorldAction.skill, cost: 4 }
  };
  assert.equal(
    LiveHypothesis.candidateExecutionIdentity(baselineAction),
    LiveHypothesis.candidateExecutionIdentity(driftedWorldAction),
    'different mechanics contracts may share one transport execution identity'
  );
  assert.equal(
    LiveHypothesis.candidateContractIdentity(baselineAction),
    LiveHypothesis.candidateContractIdentity(sameContractWorldAction),
    'invocation-bound evidence does not change semantic candidate identity'
  );
  assert.notEqual(
    LiveHypothesis.candidateContractIdentity(baselineAction),
    LiveHypothesis.candidateContractIdentity(driftedWorldAction),
    'a changed skill cost remains part of the semantic candidate contract'
  );
}

// Global unmodeled mechanics are first-class evidence, not a fake recipient.
// They retain one unchanged diagnostic world while withholding any candidate.
{
  const globalEntry = {
    mechanic: 'Unclassified status',
    targetScope: 'global',
    recipientId: null,
    sourceActorId: 'enemy',
    disposition: 'source_status_join_unresolved',
    rationale: 'The same-response status row has no safely identifiable recipient.',
    eventLogIds: [43],
    evidenceRefs: ['live-response:7001:log:43']
  };
  const globalCursor = { ...sourceCursor, lastLogId: 43 };
  const globalSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId: 'actor',
    baselineState,
    sourceCursor: globalCursor,
    hypothesisGroups: [],
    unmodeledMechanics: [globalEntry]
  });
  assert.equal(globalSet.coverage.hypothesisGroupCount, 0);
  assert.equal(globalSet.coverage.generatedScenarioCount, 1);
  assert.equal(globalSet.coverage.mechanicCoverageComplete, false);
  assert.deepEqual(globalSet.coverage.unmodeledMechanics, [globalEntry]);
  const globalResult = LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: globalSet,
    actorId: 'actor',
    legalActions,
    scoreScenario({ legalActions: candidates }) {
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 0.5 })) };
    }
  });
  assert.equal(globalResult.worldCount, 1);
  assert.equal(globalResult.recommendation.status, 'baseline_diagnostic_only_unmodeled_mechanics');
  assert.equal(globalResult.recommendation.candidateHandle, null);
  assert.equal(globalResult.liveSubmissionAuthorized, false);

  for (const invalidTarget of [
    { targetScope: 'global', recipientId: 'recipient' },
    { targetScope: 'recipient', recipientId: null },
    { targetScope: 'team', recipientId: null },
    { targetScope: undefined, recipientId: null }
  ]) {
    assert.throws(() => LiveHypothesis.buildLiveHypothesisSet({
      matchId: 7001,
      turnNo: 4,
      actorId: 'actor',
      baselineState,
      sourceCursor: globalCursor,
      hypothesisGroups: [],
      unmodeledMechanics: [{ ...globalEntry, ...invalidTarget }]
    }), /unmodeled mechanic entries require a typed target scope/);
  }
}

// Hypothesis materialization must publish every detached roster/scenario slot
// as an own data property. A page-installed numeric setter must not swallow the
// first row while source-field sidecars are being sanitized or worlds emitted.
{
  const setterBaseline = structuredClone(baselineState);
  setterBaseline[0].sourceFieldStates = {
    alive: 'boolean_true',
    hp: 'number_positive',
    tauntTurnsRemaining: 'absent',
    tauntSkipNextOwnerEnd: 'absent',
    tauntSource: 'absent'
  };
  const originalIndexZero = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  const originalDefineProperty = Object.defineProperty;
  let inheritedIndexSetterCalls = 0;
  let generated = null;
  let failure = null;

  try {
    originalDefineProperty(Array.prototype, '0', {
      configurable: true,
      enumerable: false,
      set() { inheritedIndexSetterCalls += 1; }
    });
    try {
      generated = LiveHypothesis.buildLiveHypothesisSet({
        matchId: 7001,
        turnNo: 4,
        actorId: 'actor',
        baselineState: setterBaseline,
        sourceCursor,
        hypothesisGroups: groups
      });
    } catch (error) {
      failure = error;
    }
  } finally {
    if (originalIndexZero) originalDefineProperty(Array.prototype, '0', originalIndexZero);
    else delete Array.prototype[0];
  }

  assert.equal(inheritedIndexSetterCalls, 0,
    'hypothesis snapshotting and materialization must not dispatch inherited numeric setters');
  assert.equal(failure, null,
    'the first detached roster row must survive a no-store inherited index setter');
  assert.equal(generated.coverage.generatedScenarioCount, 3);
  assert.equal(generated.scenarios.length, 3);
  assert.equal(Object.hasOwn(generated.scenarios, 0), true,
    'the first emitted world must be an own scenario array element');
  assert.equal(Object.hasOwn(generated.scenarios[0].initialState, 0), true,
    'the first row of the first world roster must be an own array element');
  assert.equal(generated.scenarios.every(scenario =>
    scenario.initialState.length === setterBaseline.length
      && scenario.initialState[0].id === 'actor'), true,
  'all three worlds must retain the exact actor-first roster identity');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '0'), originalIndexZero,
    'the inherited index-zero descriptor is restored exactly');
}

verifyStochasticUnresolvedOutcomeBoundary().then(() => {
  console.log('Live hypothesis decision contract passed: conditional candidate safety, unresolved-outcome scorer isolation, and stochastic fail-closed boundary.');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
