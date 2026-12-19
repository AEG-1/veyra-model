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
const ConsumerModule = require('../src/strategy/strategic_hypothesis_policy_consumer.js');
const DecisionKernel = require('../src/entry/player_decision_kernel.js');
const Consumer = DecisionKernel.strategicHypothesisPolicy;
assert.ok(Consumer && typeof Consumer === 'object',
  'the browser/headless decision kernel exposes the mechanics-hypothesis policy consumer');
assert.equal(Consumer.RESULT_SCHEMA, ConsumerModule.RESULT_SCHEMA);
assert.equal(Consumer.scoreStrategicMovesAcrossMechanicsHypotheses,
  ConsumerModule.scoreStrategicMovesAcrossMechanicsHypotheses,
  'the public kernel delegates to the maintained consumer implementation');
const SourceEffects = require('../src/core/effects.js');
const { getSkill, skillBook } = require('../src/core/skill_rules.js');

const baselineState = [
  {
    id: 'actor', side: 'ally', position: 1,
    hp: 40, maxHP: 100, alive: true, shield: 0, poisonTurns: 0,
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  },
  {
    id: 'recipient', side: 'ally', position: 2,
    hp: 70, maxHP: 100, alive: true, shield: 0, poisonTurns: 0,
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  },
  {
    id: 'enemy', side: 'enemy', position: 1,
    hp: 80, maxHP: 100, alive: true, shield: 0,
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  }
];
const hypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
  matchId: 82501,
  turnNo: 4,
  actorId: 'actor',
  baselineState,
  sourceCursor: {
    sinceLogId: 40,
    lastLogId: 41,
    status: 'contiguous_response_batch_only'
  },
  hypothesisGroups: [{
    id: 'enemy-poison-clock',
    rationale: 'The current response cursor does not expose the enemy poison duration.',
    evidenceRefs: ['live-response:82501:log:41'],
    options: [
      {
        id: 'no-poison',
        assumption: 'No poison duration remains.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 0
        }]
      },
      {
        id: 'one-turn',
        assumption: 'One poison turn remains.',
        evidenceClass: 'cross_source_inference',
        patches: [{
          unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 1
        }]
      },
      {
        id: 'three-turns',
        assumption: 'Three poison turns remain.',
        evidenceClass: 'simulator_assumption',
        patches: [{
          unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 3
        }]
      }
    ]
  }]
});
assert.equal(hypothesisSet.coverage.truncated, false);
assert.equal(hypothesisSet.coverage.generatedScenarioCount, 3);
assert.equal(hypothesisSet.hiddenStateSet.complete, false);
assert.equal(hypothesisSet.hiddenStateSet.probabilitiesAssigned, false);

// The default material policy scores shield, so zero must be source-explicit.
// Resource is unweighted by default; its unavailable ratio remains unknown and
// becomes a required own-data pair only when a caller enables that weight.
function materialUnit(id, side, extras = {}) {
  return {
    id, side, hp: 100, maxHP: 100, alive: true, shield: 0,
    ...extras
  };
}
function materialScore(units, weights = {}) {
  return StrategicPolicy.evaluateMaterialState(units, 'ally', weights);
}

// A combatant descriptor trap may mutate the page's Array methods while
// the source snapshot is being taken. Post-snapshot scoring must not consult
// those methods or the Array iterator, and terminal-side aggregation must
// remain identical to the ordinary path.
{
  const ordinaryRows = [
    materialUnit('terminal-ally', 'ally', { hp: 100 }),
    materialUnit('terminal-enemy', 'enemy', { hp: 0, alive: false })
  ];
  const expected = materialScore(ordinaryRows);
  const originalDescriptors = {
    iterator: Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    map: Object.getOwnPropertyDescriptor(Array.prototype, 'map'),
    filter: Object.getOwnPropertyDescriptor(Array.prototype, 'filter'),
    reduce: Object.getOwnPropertyDescriptor(Array.prototype, 'reduce'),
    push: Object.getOwnPropertyDescriptor(Array.prototype, 'push')
  };
  let poisoned = false;
  let actual;
  const hostileUnit = new Proxy(materialUnit('terminal-ally', 'ally', { hp: 100 }), {
    getOwnPropertyDescriptor(target, field) {
      if (!poisoned) {
        poisoned = true;
        const fail = () => { throw new Error('post-snapshot Array methods must not execute'); };
        Object.defineProperty(Array.prototype, Symbol.iterator, {
          configurable: true, writable: true, value: fail
        });
        Object.defineProperty(Array.prototype, 'map', {
          configurable: true, writable: true, value: fail
        });
        Object.defineProperty(Array.prototype, 'filter', {
          configurable: true, writable: true, value: fail
        });
        Object.defineProperty(Array.prototype, 'reduce', {
          configurable: true, writable: true, value: fail
        });
        Object.defineProperty(Array.prototype, 'push', {
          configurable: true, writable: true, value: fail
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  const hostileRows = [hostileUnit, materialUnit('terminal-enemy', 'enemy', { hp: 0, alive: false })];
  try {
    actual = materialScore(hostileRows);
  } finally {
    Object.defineProperty(Array.prototype, Symbol.iterator, originalDescriptors.iterator);
    Object.defineProperty(Array.prototype, 'map', originalDescriptors.map);
    Object.defineProperty(Array.prototype, 'filter', originalDescriptors.filter);
    Object.defineProperty(Array.prototype, 'reduce', originalDescriptors.reduce);
    Object.defineProperty(Array.prototype, 'push', originalDescriptors.push);
  }
  assert.equal(poisoned, true,
    'the combatant descriptor trap must poison page Array behavior during own-data capture');
  assert.deepEqual(actual, expected,
    'the exact own-data material score and terminal result must survive post-snapshot Array poisoning');
}

// Weight overrides are model configuration, so a caller must not be able to
// execute a getter or smuggle coefficients through an inherited/proxy read.
{
  let getterCalls = 0;
  const accessorWeights = {};
  Object.defineProperty(accessorWeights, 'hpFraction', {
    enumerable: true,
    get() {
      getterCalls += 1;
      return 50;
    }
  });
  assert.throws(() => materialScore([
    materialUnit('weight-ally', 'ally'),
    materialUnit('weight-enemy', 'enemy')
  ], accessorWeights), error => error.code === 'STRATEGY_MATERIAL_WEIGHTS_INVALID'
    && error.field === 'hpFraction' && error.reason === 'accessor');
  assert.equal(getterCalls, 0,
    'weight configuration accessors must be rejected without invocation');

  let proxyGetCalls = 0;
  const proxyWeights = new Proxy({ hpFraction: 0.25 }, {
    get(target, field, receiver) {
      proxyGetCalls += 1;
      return Reflect.get(target, field, receiver);
    }
  });
  const configuredScore = materialScore([
    materialUnit('weight-ally', 'ally', { hp: 50 }),
    materialUnit('weight-enemy', 'enemy')
  ], proxyWeights);
  assert.equal(configuredScore.units[0].components.hp, 0.125,
    'the model must consume the detached own descriptor value, not a later Proxy get');
  assert.equal(proxyGetCalls, 0,
    'weight configuration must be copied through own descriptors only');
}
{
  const score = materialScore([
    materialUnit('material-ally', 'ally'),
    materialUnit('material-enemy', 'enemy')
  ]);
  assert.equal(score.units[0].shieldFraction, 0,
    'an explicit own-data shield zero remains a known numeric zero');
  assert.equal(score.units[0].resourceFraction, null,
    'an absent unweighted resource pair remains unknown rather than a fabricated zero/max ratio');

  const missingShield = materialUnit('material-ally', 'ally');
  delete missingShield.shield;
  assert.throws(() => materialScore([
    missingShield, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID' && error.materialInputCode === 'STRATEGY_MATERIAL_SHIELD_STATE_INVALID'
    && error.field === 'shield' && error.reason === 'missing_own_data',
  'the nonzero default shield weight cannot silently price an absent shield as zero');

  const nullableShield = materialUnit('material-ally', 'ally', { shield: null });
  assert.throws(() => materialScore([
    nullableShield, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID' && error.materialInputCode === 'STRATEGY_MATERIAL_SHIELD_STATE_INVALID'
    && error.field === 'shield' && error.reason === 'null',
  'explicit null is not an observed zero shield');

  const inheritedShield = materialUnit('material-ally', 'ally');
  delete inheritedShield.shield;
  Object.setPrototypeOf(inheritedShield, { shield: 0 });
  assert.throws(() => materialScore([
    inheritedShield, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && error.materialInputCode === 'STRATEGY_MATERIAL_SHIELD_STATE_INVALID'
    && error.field === 'shield' && error.reason === 'missing_own_data');

  let shieldGetterCalls = 0;
  const accessorShield = materialUnit('material-ally', 'ally');
  Object.defineProperty(accessorShield, 'shield', {
    enumerable: true,
    get() { shieldGetterCalls += 1; throw new Error('shield getter must not run'); }
  });
  assert.throws(() => materialScore([
    accessorShield, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID' && error.materialInputCode === 'STRATEGY_MATERIAL_SHIELD_STATE_INVALID'
    && error.field === 'shield' && error.reason === 'accessor');
  assert.equal(shieldGetterCalls, 0,
    'weighted material inputs are inspected as own data without invoking source getters');

  const proxyShield = new Proxy(materialUnit('material-ally', 'ally'), {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'shield') throw new Error('shield descriptor trap must fail closed');
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  assert.throws(() => materialScore([
    proxyShield, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && error.materialInputCode === 'STRATEGY_MATERIAL_SHIELD_STATE_INVALID'
    && error.field === 'shield' && error.reason === 'reflection_failure');

  const incompleteDecision = PolicyRuntime.chooseMechanicsMove({
    state: { combatants: [
      (() => { const row = materialUnit('material-actor', 'ally'); delete row.shield; return row; })(),
      materialUnit('material-opponent', 'enemy')
    ] },
    actorId: 'material-actor',
    legalActions: [{
      actionId: 'material-slash',
      actorId: 'material-actor',
      targetId: 'material-opponent',
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }]
  });
  assert.equal(incompleteDecision.selectionStatus, 'abstain_incomplete_mechanic_state');
  assert.equal(incompleteDecision.chosenAction, null);
  assert.equal(incompleteDecision.selectionBlockers.some(row => row.field === 'shield'
    && row.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && row.reason === 'missing_own_data'), true,
  'unknown weighted material input becomes an explicit no-choice blocker at the maintained policy boundary');
  assert.equal(incompleteDecision.rankedActions.length, 1);
  assert.equal(incompleteDecision.rankedActions[0].rankingEligible, false);

  const shieldOptional = materialUnit('material-ally', 'ally');
  delete shieldOptional.shield;
  const unweightedShield = materialScore([
    shieldOptional, materialUnit('material-enemy', 'enemy')
  ], { shieldFraction: 0 });
  assert.equal(unweightedShield.units[0].shieldFraction, null,
    'an unweighted absent shield remains explicitly unknown');

  const resourceZero = materialUnit('material-ally', 'ally', {
    resource: 0, resourceMax: 100
  });
  const weightedZero = materialScore([
    resourceZero, materialUnit('material-enemy', 'enemy', { resource: 50, resourceMax: 100 })
  ], { resourceFraction: 0.25 });
  assert.equal(weightedZero.units[0].resourceFraction, 0,
    'explicit resource zero with an explicit positive maximum is valid');
  assert.equal(weightedZero.units[0].components.resource, 0);

  const missingResourceMax = materialUnit('material-ally', 'ally', { resource: 20 });
  assert.throws(() => materialScore([
    missingResourceMax, materialUnit('material-enemy', 'enemy', { resource: 0, resourceMax: 100 })
  ], { resourceFraction: 0.25 }), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID' && error.materialInputCode === 'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID'
    && error.field === 'resourceMax' && error.reason === 'missing_own_data',
  'a missing resource maximum cannot be replaced with the global fallback of 100');

  const missingResource = materialUnit('material-ally', 'ally', { resourceMax: 100 });
  assert.throws(() => materialScore([
    missingResource, materialUnit('material-enemy', 'enemy', { resource: 0, resourceMax: 100 })
  ], { resourceFraction: 0.25 }), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID' && error.materialInputCode === 'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID'
    && error.field === 'resource' && error.reason === 'missing_own_data');

  const inheritedResource = materialUnit('material-ally', 'ally', { resourceMax: 100 });
  Object.setPrototypeOf(inheritedResource, { resource: 0 });
  assert.throws(() => materialScore([
    inheritedResource, materialUnit('material-enemy', 'enemy', { resource: 0, resourceMax: 100 })
  ], { resourceFraction: 0.25 }), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && error.materialInputCode === 'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID'
    && error.field === 'resource' && error.reason === 'missing_own_data');

  let resourceGetterCalls = 0;
  const accessorResource = materialUnit('material-ally', 'ally', { resourceMax: 100 });
  Object.defineProperty(accessorResource, 'resource', {
    enumerable: true,
    get() { resourceGetterCalls += 1; throw new Error('resource getter must not run'); }
  });
  assert.throws(() => materialScore([
    accessorResource, materialUnit('material-enemy', 'enemy', { resource: 0, resourceMax: 100 })
  ], { resourceFraction: 0.25 }), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID' && error.materialInputCode === 'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID'
    && error.field === 'resource' && error.reason === 'accessor');
  assert.equal(resourceGetterCalls, 0);

  assert.throws(() => materialScore([
    materialUnit('material-ally', 'ally', { resource: 101, resourceMax: 100 }),
    materialUnit('material-enemy', 'enemy', { resource: 0, resourceMax: 100 })
  ], { resourceFraction: 0.25 }), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID' && error.materialInputCode === 'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID'
    && error.field === 'resource' && error.reason === 'exceeds_maximum');

  assert.throws(() => materialScore([
    materialUnit('material-ally', 'ally', { resource: 0, resourceMax: 0 }),
    materialUnit('material-enemy', 'enemy', { resource: 0, resourceMax: 100 })
  ], { resourceFraction: 0.25 }), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID' && error.materialInputCode === 'STRATEGY_MATERIAL_RESOURCE_STATE_INVALID'
    && error.field === 'resourceMax' && error.reason === 'must_be_positive');

}

// The complete weighted material vector is taken from one own-descriptor
// snapshot. Base HP/alive, status, debuff and nested Frostfire fields must not
// execute getters or be re-read through Proxy [[Get]] after validation.
{
  const missingHp = materialUnit('material-ally', 'ally');
  delete missingHp.hp;
  assert.throws(() => materialScore([
    missingHp, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && error.materialInputCode === 'STRATEGY_MATERIAL_HP_STATE_INVALID'
    && error.field === 'hp' && error.reason === 'missing_own_data');

  const inheritedMaxHp = materialUnit('material-ally', 'ally');
  delete inheritedMaxHp.maxHP;
  Object.setPrototypeOf(inheritedMaxHp, { maxHP: 100 });
  assert.throws(() => materialScore([
    inheritedMaxHp, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && error.materialInputCode === 'STRATEGY_MATERIAL_MAX_HP_STATE_INVALID'
    && error.field === 'maxHP' && error.reason === 'missing_own_data');

  let aliveGetterCalls = 0;
  const accessorAlive = materialUnit('material-ally', 'ally');
  Object.defineProperty(accessorAlive, 'alive', {
    enumerable: true,
    get() { aliveGetterCalls += 1; throw new Error('alive getter must not run'); }
  });
  assert.throws(() => materialScore([
    accessorAlive, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && error.materialInputCode === 'STRATEGY_MATERIAL_ALIVE_STATE_INVALID'
    && error.field === 'alive' && error.reason === 'accessor');
  assert.equal(aliveGetterCalls, 0);

  const inheritedAlive = materialUnit('material-ally', 'ally');
  delete inheritedAlive.alive;
  let inheritedAliveGetterCalls = 0;
  const inheritedAlivePrototype = {
    get alive() {
      inheritedAliveGetterCalls += 1;
      return true;
    }
  };
  Object.setPrototypeOf(inheritedAlive, inheritedAlivePrototype);
  assert.throws(() => materialScore([
    inheritedAlive, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && error.materialInputCode === 'STRATEGY_MATERIAL_ALIVE_STATE_INVALID'
    && error.field === 'alive' && error.reason === 'missing_own_data');
  assert.equal(inheritedAliveGetterCalls, 0,
    'inherited alive accessors are not read as a weighted material input');

  let maxHpGetterCalls = 0;
  const accessorMaxHp = materialUnit('material-ally', 'ally');
  Object.defineProperty(accessorMaxHp, 'maxHP', {
    enumerable: true,
    get() { maxHpGetterCalls += 1; return 100; }
  });
  assert.throws(() => materialScore([
    accessorMaxHp, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && error.materialInputCode === 'STRATEGY_MATERIAL_MAX_HP_STATE_INVALID'
    && error.field === 'maxHP' && error.reason === 'accessor');
  assert.equal(maxHpGetterCalls, 0);

  let descriptorTrapGetCalls = 0;
  const throwingDescriptorProxy = new Proxy(materialUnit('material-ally', 'ally'), {
    get(target, field, receiver) {
      if (field === 'maxHP') descriptorTrapGetCalls += 1;
      return Reflect.get(target, field, receiver);
    },
    getOwnPropertyDescriptor(target, field) {
      if (field === 'maxHP') throw new Error('maxHP descriptor trap must fail closed');
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  assert.throws(() => materialScore([
    throwingDescriptorProxy, materialUnit('material-enemy', 'enemy')
  ]), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && error.materialInputCode === 'STRATEGY_MATERIAL_MAX_HP_STATE_INVALID'
    && error.field === 'maxHP' && error.reason === 'reflection_failure');
  assert.equal(descriptorTrapGetCalls, 0);

  let hpGetterCalls = 0;
  const descriptorHp = materialUnit('material-ally', 'ally', { hp: 50 });
  const snapshotProxy = new Proxy(descriptorHp, {
    get(target, field, receiver) {
      if (field === 'hp') {
        hpGetterCalls += 1;
        return 1;
      }
      return Reflect.get(target, field, receiver);
    }
  });
  const descriptorScore = materialScore([
    snapshotProxy, materialUnit('material-enemy', 'enemy')
  ]);
  assert.equal(descriptorScore.units[0].hpFraction, 0.5,
    'the exact descriptor value, not a later Proxy get value, determines weighted HP');
  assert.equal(hpGetterCalls, 0,
    'weighted HP is never read through Proxy [[Get]] after descriptor inspection');

  const rosterRows = [
    materialUnit('roster-ally', 'ally'),
    materialUnit('roster-enemy', 'enemy')
  ];
  const ordinaryRosterScore = materialScore(rosterRows);
  let rosterGetCalls = 0;
  const rosterProxy = new Proxy(rosterRows, {
    get(target, field, receiver) {
      if (field === 'length' || field === '0' || field === '1') {
        rosterGetCalls += 1;
        throw new Error('material roster must be snapshotted from own descriptors');
      }
      return Reflect.get(target, field, receiver);
    }
  });
  const descriptorRosterScore = materialScore(rosterProxy);
  assert.equal(rosterGetCalls, 0,
    'material scoring never reads Proxy-backed roster length or indexed members');
  assert.equal(descriptorRosterScore.score, ordinaryRosterScore.score,
    'the descriptor-snapshotted roster preserves ordinary material scoring');

  const missingHpDecision = PolicyRuntime.chooseMechanicsMove({
    state: { combatants: [
      (() => { const row = materialUnit('material-actor', 'ally'); delete row.hp; return row; })(),
      materialUnit('material-opponent', 'enemy')
    ] },
    actorId: 'material-actor',
    legalActions: [{
      actionId: 'material-slash-hp-incomplete',
      actorId: 'material-actor',
      targetId: 'material-opponent',
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }]
  });
  assert.equal(missingHpDecision.selectionStatus, 'abstain_incomplete_mechanic_state');
  assert.equal(missingHpDecision.chosenAction, null);
  assert.equal(missingHpDecision.selectionBlockers.some(row => row.field === 'hp'
    && row.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && row.reason === 'missing_own_data'), true);
  assert.equal(missingHpDecision.rankedActions[0].rankingEligible, false);

  let policyEntryHpGetterCalls = 0;
  const accessorHpDecisionUnit = materialUnit('material-actor', 'ally');
  Object.defineProperty(accessorHpDecisionUnit, 'hp', {
    enumerable: true,
    get() { policyEntryHpGetterCalls += 1; return 100; }
  });
  const accessorHpDecision = PolicyRuntime.chooseMechanicsMove({
    state: { combatants: [
      accessorHpDecisionUnit,
      materialUnit('material-opponent', 'enemy')
    ] },
    actorId: 'material-actor',
    legalActions: [{
      actionId: 'material-slash-accessor-hp',
      actorId: 'material-actor',
      targetId: 'material-opponent',
      skill: { name: 'Slash', kind: 'atk' },
      kind: 'atk'
    }]
  });
  assert.equal(accessorHpDecision.selectionStatus, 'abstain_incomplete_mechanic_state');
  assert.equal(accessorHpDecision.chosenAction, null);
  assert.equal(accessorHpDecision.selectionBlockers.some(row => row.field === 'hp'
    && row.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && row.reason === 'accessor'), true);
  assert.equal(policyEntryHpGetterCalls, 0,
    'policy entry must not read actor HP before the descriptor-backed material-state check');

  // R455 policy feature knownness is an inference boundary: required actor
  // inputs must be captured from own data descriptors, never read through
  // caller getters or inherited class values.
  function r455ActorFeatureRecord(id = 'r455-knownness-actor') {
    return {
      id,
      hp: 100,
      maxHP: 100,
      shield: 0,
      resource: 0,
      resourceMax: 100,
      tokens: 40,
      tokensMax: 40,
      class: 'Warrior'
    };
  }

  {
    let hpGetterCalls = 0;
    const accessorActor = r455ActorFeatureRecord();
    Object.defineProperty(accessorActor, 'hp', {
      configurable: true,
      enumerable: true,
      get() {
        hpGetterCalls += 1;
        throw new Error('R455 actor HP accessor must not execute');
      }
    });
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness({
      state: { combatants: [accessorActor] },
      actorId: accessorActor.id
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'hp' && row.state === 'accessor'));
    assert.equal(hpGetterCalls, 0,
      'R455 actor knownness must reject accessor-backed numeric inputs without invoking getters');
  }

  {
    const inheritedClassActor = Object.assign(
      Object.create({ class: 'Warrior' }),
      r455ActorFeatureRecord('r455-inherited-class-actor')
    );
    delete inheritedClassActor.class;
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness({
      state: { combatants: [inheritedClassActor] },
      actorId: inheritedClassActor.id
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'class'
        && row.state === 'inherited'),
    'an inherited class label must be diagnosed as inherited and cannot establish the R455 actor feature vocabulary');
  }

  {
    const inheritedHpActor = Object.assign(
      Object.create({ hp: 100 }),
      r455ActorFeatureRecord('r455-inherited-hp-actor')
    );
    delete inheritedHpActor.hp;
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness({
      state: { combatants: [inheritedHpActor] },
      actorId: inheritedHpActor.id
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'hp' && row.state === 'inherited'),
    'an inherited numeric actor feature must be classified as inherited rather than missing');
  }

  {
    const actorPublic = r455ActorFeatureRecord();
    let publicHpGetterCalls = 0;
    Object.defineProperty(actorPublic, 'hp', {
      configurable: true,
      enumerable: true,
      get() {
        publicHpGetterCalls += 1;
        throw new Error('R455 observation HP accessor must not execute');
      }
    });
    const observation = {
      perspective: { actorRef: 'r455-actor-ref' },
      units: [
        { ref: 'r455-actor-ref', side: 'self', public: actorPublic },
        { ref: 'r455-opponent-ref', side: 'opponent', public: { alive: true } }
      ]
    };
    assert.throws(() => PolicyRuntime.buildActionValueFeatures(observation, {
      skill: 'Slash',
      kind: 'atk',
      target: 'r455-opponent-ref'
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'hp' && row.state === 'accessor'));
    assert.equal(publicHpGetterCalls, 0,
      'R455 feature extraction must use the same captured actor profile as its knownness check');
  }

  {
    let publicGetterCalls = 0;
    const accessorPublicRow = { ref: 'r455-actor-ref', side: 'self' };
    Object.defineProperty(accessorPublicRow, 'public', {
      configurable: true,
      enumerable: true,
      get() {
        publicGetterCalls += 1;
        throw new Error('R455 unit public accessor must not execute');
      }
    });
    const observation = {
      perspective: { actorRef: 'r455-actor-ref' },
      units: [
        accessorPublicRow,
        { ref: 'r455-opponent-ref', side: 'opponent', public: { alive: true } }
      ]
    };
    assert.throws(() => PolicyRuntime.buildActionValueFeatures(observation, {
      skill: 'Slash',
      kind: 'atk',
      target: 'r455-opponent-ref'
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'public' && row.state === 'accessor'));
    assert.equal(publicGetterCalls, 0,
      'R455 observation feature extraction must not read a unit public accessor');
  }

  {
    let stateGetterCalls = 0;
    const knownActor = r455ActorFeatureRecord();
    const input = { actorId: knownActor.id };
    Object.defineProperty(input, 'state', {
      configurable: true,
      enumerable: true,
      get() {
        stateGetterCalls += 1;
        throw new Error('R455 knownness state getter must not execute');
      }
    });
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness(input), error =>
      error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
        && error.unknownInputs.some(row => row.field === 'state'
          && row.state === 'accessor'));
    assert.equal(stateGetterCalls, 0,
      'the exported R455 knownness boundary must descriptor-read its state wrapper');
  }

  {
    let combatantsGetterCalls = 0;
    const knownActor = r455ActorFeatureRecord();
    const state = {};
    Object.defineProperty(state, 'combatants', {
      configurable: true,
      enumerable: true,
      get() {
        combatantsGetterCalls += 1;
        throw new Error('R455 knownness combatants getter must not execute');
      }
    });
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness({
      state,
      actorId: knownActor.id
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'combatants' && row.state === 'accessor'));
    assert.equal(combatantsGetterCalls, 0,
      'the exported R455 knownness boundary must descriptor-read state.combatants');
  }

  {
    let actorIdGetterCalls = 0;
    const knownActor = r455ActorFeatureRecord();
    const input = { state: { combatants: [knownActor] } };
    Object.defineProperty(input, 'actorId', {
      configurable: true,
      enumerable: true,
      get() {
        actorIdGetterCalls += 1;
        throw new Error('R455 knownness actorId getter must not execute');
      }
    });
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness(input), error =>
      error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
        && error.unknownInputs.some(row => row.field === 'actorId'
          && row.state === 'accessor'));
    assert.equal(actorIdGetterCalls, 0,
      'the exported R455 knownness boundary must descriptor-read its actor reference');
  }

  {
    let idCoercionCalls = 0;
    const coerciveId = {};
    Object.defineProperty(coerciveId, 'toString', {
      get() {
        idCoercionCalls += 1;
        throw new Error('R455 actor id coercion must not execute');
      }
    });
    const actor = r455ActorFeatureRecord();
    actor.id = coerciveId;
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness({
      state: { combatants: [actor] },
      actorId: 'r455-knownness-actor'
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'actor'
        && row.state === 'missing_actor'));
    assert.equal(idCoercionCalls, 0,
      'actor identity normalization must reject object IDs without coercion hooks');
  }

  // Proxy arrays are captured through their own length/index descriptors.
  // Array#filter, direct indexing and length reads on the input are forbidden:
  // even a Proxy whose target is a real Array can trap all three operations.
  {
    let observationArrayGetCalls = 0;
    const rows = [
      {
        ref: 'r455-actor-ref',
        side: 'self',
        public: { ...r455ActorFeatureRecord(), alive: true }
      },
      {
        ref: 'r455-opponent-ref',
        side: 'opponent',
        public: { alive: true }
      }
    ];
    const proxyUnits = new Proxy(rows, {
      get(target, key, receiver) {
        if (key === 'length' || key === '0' || key === '1') {
          observationArrayGetCalls += 1;
          throw new Error('R455 observation units array get trap must not execute');
        }
        return Reflect.get(target, key, receiver);
      }
    });
    const features = PolicyRuntime.buildActionValueFeatures({
      perspective: { actorRef: 'r455-actor-ref' },
      units: proxyUnits
    }, {
      skill: 'Slash',
      kind: 'atk',
      target: 'r455-opponent-ref'
    });
    assert.equal(features.is5v5, 0);
    assert.equal(features.actorHpFraction, 1);
    assert.equal(observationArrayGetCalls, 0,
      'R455 observation.units must be copied using descriptors without array get traps');
  }

  {
    let rosterArrayGetCalls = 0;
    const actor = r455ActorFeatureRecord('r455-roster-array-actor');
    const rows = [actor];
    const proxyRoster = new Proxy(rows, {
      get(target, key, receiver) {
        if (key === 'length' || key === '0') {
          rosterArrayGetCalls += 1;
          throw new Error('R455 combatants array get trap must not execute');
        }
        return Reflect.get(target, key, receiver);
      }
    });
    assert.doesNotThrow(() => PolicyRuntime.assertActorFeatureKnownness({
      state: { combatants: proxyRoster },
      actorId: actor.id
    }));
    assert.equal(rosterArrayGetCalls, 0,
      'R455 state.combatants must be copied using descriptors without array get traps');
  }

  {
    const originalString = globalThis.String;
    const first = r455ActorFeatureRecord('r455-captured-string-first');
    const second = r455ActorFeatureRecord('r455-captured-string-second');
    let firstDescriptorCalls = 0;
    const rows = [first, second];
    const proxyRoster = new Proxy(rows, {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') {
          firstDescriptorCalls += 1;
          if (firstDescriptorCalls === 1) globalThis.String = () => '0';
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      }
    });
    try {
      assert.doesNotThrow(() => PolicyRuntime.assertActorFeatureKnownness({
        state: { combatants: proxyRoster },
        actorId: second.id
      }), 'a roster descriptor trap must not replace the captured String intrinsic between rows');
      assert.equal(firstDescriptorCalls, 1,
        'the input roster index is read once while materializing the detached array');
    } finally {
      globalThis.String = originalString;
    }
  }

  {
    const revoked = Proxy.revocable([], {});
    revoked.revoke();
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness(revoked.proxy), error =>
      error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
        && error.unknownInputs.some(row => row.state === 'reflection_failure'),
    'a revoked Proxy at the exported knownness input boundary must fail closed');
  }

  {
    const revoked = Proxy.revocable([], {});
    revoked.revoke();
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness({
      state: { combatants: revoked.proxy },
      actorId: 'r455-knownness-actor'
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'combatants'
        && row.state === 'reflection_failure'),
    'a revoked combatants array must be classified as a reflection failure');
  }

  {
    const revoked = Proxy.revocable([], {});
    revoked.revoke();
    assert.throws(() => PolicyRuntime.buildActionValueFeatures({
      perspective: { actorRef: 'r455-actor-ref' },
      units: revoked.proxy
    }, { skill: 'Slash', kind: 'atk', target: 'r455-opponent-ref' }),
    error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'units'
        && row.state === 'reflection_failure'),
    'a revoked observation.units array must be classified as a reflection failure');
  }

  {
    const accessorUnits = [{}];
    Object.defineProperty(accessorUnits, '0', {
      configurable: true,
      enumerable: true,
      get() {
        throw new Error('R455 observation units index accessor must not execute');
      }
    });
    assert.throws(() => PolicyRuntime.buildActionValueFeatures({
      perspective: { actorRef: 'r455-actor-ref' },
      units: accessorUnits
    }, { skill: 'Slash', kind: 'atk', target: 'r455-opponent-ref' }),
    error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'units' && row.state === 'accessor'),
    'an accessor-backed observation.units index must fail closed without invoking its getter');
  }

  {
    const revokedPublic = Proxy.revocable({}, {});
    revokedPublic.revoke();
    const observation = {
      perspective: { actorRef: 'r455-actor-ref' },
      units: [
        { ref: 'r455-actor-ref', side: 'self', public: revokedPublic.proxy },
        { ref: 'r455-opponent-ref', side: 'opponent', public: { alive: true } }
      ]
    };
    assert.throws(() => PolicyRuntime.buildActionValueFeatures(observation, {
      skill: 'Slash',
      kind: 'atk',
      target: 'r455-opponent-ref'
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'alive'
        && row.state === 'reflection_failure'),
    'a revoked actor public record must preserve its reflection_failure diagnosis');
  }

  {
    const revokedActorRow = Proxy.revocable({
      ref: 'r455-actor-ref',
      side: 'self',
      public: { ...r455ActorFeatureRecord(), alive: true }
    }, {});
    revokedActorRow.revoke();
    const observation = {
      perspective: { actorRef: 'r455-actor-ref' },
      units: [
        revokedActorRow.proxy,
        { ref: 'r455-opponent-ref', side: 'opponent', public: { alive: true } }
      ]
    };
    assert.throws(() => PolicyRuntime.buildActionValueFeatures(observation, {
      skill: 'Slash',
      kind: 'atk',
      target: 'r455-opponent-ref'
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'alive'
        && row.state === 'reflection_failure'),
    'a revoked unit row must fail closed at the actor/roster boundary');
  }

  {
    const sparseUnits = new Array(1);
    assert.throws(() => PolicyRuntime.buildActionValueFeatures({
      perspective: { actorRef: 'r455-actor-ref' },
      units: sparseUnits
    }, { skill: 'Slash', kind: 'atk', target: 'r455-opponent-ref' }),
    error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'units' && row.state === 'sparse'),
    'a sparse observation.units array must fail closed');
  }

  {
    const observation = {
      perspective: { actorRef: 'r455-actor-ref' },
      units: [
        {
          ref: 'r455-actor-ref',
          side: 'self',
          public: { ...r455ActorFeatureRecord(), alive: true }
        },
        {
          ref: 'r455-opponent-ref',
          side: 'opponent',
          public: { alive: true }
        }
      ]
    };
    const accessorFields = [
      ['skill', 'Slash'],
      ['kind', 'atk'],
      ['target', 'r455-opponent-ref'],
      ['targets', ['r455-opponent-ref']],
      ['targetCount', 1]
    ];
    for (const [field, value] of accessorFields) {
      let getterCalls = 0;
      const candidate = {
        skill: 'Slash',
        kind: 'atk',
        target: 'r455-opponent-ref',
        targets: ['r455-opponent-ref'],
        targetCount: 1
      };
      Object.defineProperty(candidate, field, {
        configurable: true,
        enumerable: true,
        get() {
          getterCalls += 1;
          throw new Error('R455 candidate accessor must not execute: ' + field);
        }
      });
      assert.throws(() => PolicyRuntime.buildActionValueFeatures(observation, candidate),
        error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
          && error.unknownInputs.some(row => row.field === field && row.state === 'accessor'),
        'candidate ' + field + ' accessor must fail closed');
      assert.equal(getterCalls, 0,
        'R455 candidate ' + field + ' descriptor validation must not invoke its getter');
    }
  }

  {
    const observation = {
      perspective: { actorRef: 'r455-actor-ref' },
      units: [
        {
          ref: 'r455-actor-ref',
          side: 'self',
          public: { ...r455ActorFeatureRecord(), alive: true }
        },
        {
          ref: 'r455-opponent-ref',
          side: 'opponent',
          public: { alive: true }
        }
      ]
    };
    let skillNameGetterCalls = 0;
    const skill = {};
    Object.defineProperty(skill, 'name', {
      enumerable: true,
      configurable: true,
      get() {
        skillNameGetterCalls += 1;
        throw new Error('R455 nested candidate skill name getter must not execute');
      }
    });
    assert.throws(() => PolicyRuntime.buildActionValueFeatures(observation, {
      skill,
      kind: 'atk',
      target: 'r455-opponent-ref'
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'skill' && row.state === 'accessor'));
    assert.equal(skillNameGetterCalls, 0,
      'R455 nested skill name must be read through its own data descriptor');
  }

  {
    let targetArrayGetCalls = 0;
    const targets = new Proxy(['r455-opponent-ref'], {
      get(target, key, receiver) {
        if (key === 'length' || key === '0') {
          targetArrayGetCalls += 1;
          throw new Error('R455 candidate targets array get trap must not execute');
        }
        return Reflect.get(target, key, receiver);
      }
    });
    const observation = {
      perspective: { actorRef: 'r455-actor-ref' },
      units: [
        {
          ref: 'r455-actor-ref',
          side: 'self',
          public: { ...r455ActorFeatureRecord(), alive: true }
        },
        {
          ref: 'r455-opponent-ref',
          side: 'opponent',
          public: { alive: true }
        }
      ]
    };
    const features = PolicyRuntime.buildActionValueFeatures(observation, {
      skill: 'Slash',
      kind: 'atk',
      targets
    });
    assert.equal(features.targetCount, 1);
    assert.equal(targetArrayGetCalls, 0,
      'R455 candidate targets must be copied with descriptors before counting');
  }

  {
    const observation = {
      perspective: { actorRef: 'r455-actor-ref' },
      units: [
        {
          ref: 'r455-actor-ref',
          side: 'self',
          public: { ...r455ActorFeatureRecord(), alive: true }
        },
        {
          ref: 'r455-opponent-ref',
          side: 'opponent',
          public: { alive: true }
        }
      ]
    };
    const originalMatch = String.prototype.match;
    let ambientMatchCalls = 0;
    let features;
    try {
      String.prototype.match = function () {
        ambientMatchCalls += 1;
        throw new Error('ambient String.prototype.match must not execute');
      };
      features = PolicyRuntime.buildActionValueFeatures(observation, {
        skill: 'Slash',
        kind: 'atk',
        target: 'r455-opponent:2'
      });
    } finally {
      String.prototype.match = originalMatch;
    }
    assert.equal(features.targetIndex, 2);
    assert.equal(ambientMatchCalls, 0,
      'R455 target-index parsing must use the captured String.prototype.match intrinsic');
  }

  {
    const actor = r455ActorFeatureRecord('r455-large-legal-set-actor');
    const legalActions = [];
    for (let index = 0; index < 65; index += 1) {
      legalActions[index] = { candidateIndex: index };
    }
    assert.doesNotThrow(() => PolicyRuntime.assertActorFeatureKnownness({
      state: { combatants: [actor] },
      actorId: actor.id,
      legalActions
    }), 'the legal-action snapshot bound must be independent of the 64-row roster/observation bound');
  }

  {
    let legalActionsGetterCalls = 0;
    const actor = r455ActorFeatureRecord('r455-accessor-legal-actions-actor');
    const request = {
      state: { combatants: [actor] },
      actorId: actor.id
    };
    Object.defineProperty(request, 'legalActions', {
      configurable: true,
      enumerable: true,
      get() {
        legalActionsGetterCalls += 1;
        throw new Error('R455 legalActions getter must not execute');
      }
    });
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness(request), error =>
      error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
        && error.unknownInputs.some(row => row.field === 'legalActions'
          && row.state === 'accessor'));
    assert.equal(legalActionsGetterCalls, 0,
      'the exported decision-request snapshot must reject legalActions accessors before handoff');
  }

  {
    const revoked = Proxy.revocable([], {});
    revoked.revoke();
    const actor = r455ActorFeatureRecord('r455-revoked-legal-actions-actor');
    assert.throws(() => PolicyRuntime.assertActorFeatureKnownness({
      state: { combatants: [actor] },
      actorId: actor.id,
      legalActions: revoked.proxy
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === 'legalActions'
        && row.state === 'reflection_failure'),
    'a revoked legalActions array must fail closed during request capture');
  }

  {
    const actor = r455ActorFeatureRecord('r455-mechanics-request-actor');
    const legalActions = new Proxy([{}], {
      get(target, key, receiver) {
        if (key === 'length' || key === '0') {
          throw new Error('R455 mechanics legalActions get trap must not execute');
        }
        return Reflect.get(target, key, receiver);
      }
    });
    let inputGetCalls = 0;
    const request = new Proxy({
      state: { combatants: [actor] },
      actorId: actor.id,
      legalActions
    }, {
      get(target, key, receiver) {
        inputGetCalls += 1;
        return Reflect.get(target, key, receiver);
      }
    });
    try {
      PolicyRuntime.chooseMechanicsMove(request);
    } catch (_expectedEngineValidationError) {
      // This fixture deliberately supplies a placeholder action. The contract
      // under test is that the chooser snapshots request/array inputs before
      // the Engine's ordinary action validation can reject that placeholder.
    }
    assert.equal(inputGetCalls, 0,
      'chooseMechanicsMove must not spread or read the original caller request');
  }

  // Both the normal chooser and its incomplete-state fallback must receive
  // the same detached request snapshot. A Proxy whose own descriptors carry
  // state/actor/actions A but whose [[Get]] returns B must not change the
  // request between knownness and the StrategicPolicy handoff.
  {
    const actorA = r455ActorFeatureRecord('r455-handoff-actor-a');
    const actorB = r455ActorFeatureRecord('r455-handoff-actor-b');
    const candidateA = { skill: { name: 'Slash' }, target: 'enemy-a' };
    const candidateB = { skill: { name: 'Piercing Starshot' }, target: 'enemy-b' };
    const stateA = { combatants: [actorA], marker: 'state-A' };
    const stateB = { combatants: [actorB], marker: 'state-B' };
    let outerGetCalls = 0;
    let stateGetCalls = 0;
    let actionArrayGetCalls = 0;
    const stateProxy = new Proxy(stateA, {
      get(target, key, receiver) {
        stateGetCalls += 1;
        if (key === 'combatants') return stateB.combatants;
        if (key === 'marker') return stateB.marker;
        return Reflect.get(target, key, receiver);
      }
    });
    const legalActionsProxy = new Proxy([candidateA], {
      get(target, key, receiver) {
        if (key === 'length' || key === '0') {
          actionArrayGetCalls += 1;
          throw new Error('R455 downstream legalActions get trap must not execute');
        }
        return Reflect.get(target, key, receiver);
      }
    });
    const inputProxy = new Proxy({
      state: stateProxy,
      actorId: actorA.id,
      legalActions: legalActionsProxy
    }, {
      get(target, key, receiver) {
        outerGetCalls += 1;
        if (key === 'state') return stateB;
        if (key === 'actorId') return actorB.id;
        if (key === 'legalActions') return [candidateB];
        return Reflect.get(target, key, receiver);
      }
    });
    const originalChoose = StrategicPolicy.chooseStrategicMove;
    let handedOffRequest = null;
    try {
      StrategicPolicy.chooseStrategicMove = request => {
        handedOffRequest = request;
        return { rankedActions: [], chosenAction: null, observedRequest: true };
      };
      const result = PolicyRuntime.chooseStrategicMove(inputProxy);
      assert.equal(result.observedRequest, true);
    } finally {
      StrategicPolicy.chooseStrategicMove = originalChoose;
    }
    assert.equal(handedOffRequest.actorId, actorA.id);
    assert.equal(handedOffRequest.state.marker, 'state-A');
    assert.notStrictEqual(handedOffRequest.state.combatants[0], actorA,
      'the downstream Engine must receive a detached combatant row, not the caller object');
    assert.equal(handedOffRequest.state.combatants[0].id, actorA.id);
    assert.equal(handedOffRequest.state.combatants[0].hp, actorA.hp);
    assert.strictEqual(handedOffRequest.legalActions[0], candidateA);
    assert.equal(outerGetCalls, 0,
      'the normal R455 chooser must not spread or read the original request Proxy');
    assert.equal(stateGetCalls, 0,
      'the normal R455 chooser must not re-read the original state Proxy');
    assert.equal(actionArrayGetCalls, 0,
      'the normal R455 chooser must not read caller legalActions array indices or length');
  }

  {
    const actorA = r455ActorFeatureRecord('r455-fallback-actor-a');
    const actorB = r455ActorFeatureRecord('r455-fallback-actor-b');
    const candidateA = { skill: { name: 'Slash' }, target: 'enemy-a' };
    const candidateB = { skill: { name: 'Piercing Starshot' }, target: 'enemy-b' };
    const stateA = { combatants: [actorA], marker: 'fallback-A' };
    const stateB = { combatants: [actorB], marker: 'fallback-B' };
    let outerGetCalls = 0;
    let stateGetCalls = 0;
    const inputProxy = new Proxy({
      state: new Proxy(stateA, {
        get(target, key, receiver) {
          stateGetCalls += 1;
          if (key === 'combatants') return stateB.combatants;
          return Reflect.get(target, key, receiver);
        }
      }),
      actorId: actorA.id,
      legalActions: [candidateA]
    }, {
      get(target, key, receiver) {
        outerGetCalls += 1;
        if (key === 'state') return stateB;
        if (key === 'actorId') return actorB.id;
        if (key === 'legalActions') return [candidateB];
        return Reflect.get(target, key, receiver);
      }
    });
    const originalChoose = StrategicPolicy.chooseStrategicMove;
    try {
      StrategicPolicy.chooseStrategicMove = () => {
        const error = new TypeError('synthetic incomplete mechanic state');
        error.code = 'STRATEGY_MECHANIC_STATE_INVALID';
        error.field = 'hp';
        throw error;
      };
      const result = PolicyRuntime.chooseStrategicMove(inputProxy);
      assert.equal(result.selectionStatus, 'abstain_incomplete_mechanic_state');
      assert.equal(result.perspective.actorId, actorA.id);
      assert.strictEqual(result.rankedActions[0].action, candidateA);
    } finally {
      StrategicPolicy.chooseStrategicMove = originalChoose;
    }
    assert.equal(outerGetCalls, 0,
      'the incomplete-state fallback must not read its original request Proxy');
    assert.equal(stateGetCalls, 0,
      'the incomplete-state fallback must use the captured state/roster snapshot');
  }

  // The roster array snapshot must also detach every combatant row. These
  // stateful descriptor traps report actor A / full HP on the first read and
  // swap the actor identity and HP on the second. The maintained StrategicPolicy
  // consumer must receive only the first descriptor snapshot; source Proxy rows
  // must not survive the R455 feature gate.
  {
    const actorId = 'r455-row-snapshot-actor';
    const enemyId = 'r455-row-snapshot-enemy';
    const actorBacking = {
      ...r455ActorFeatureRecord(actorId),
      side: 'ally',
      position: 1,
      alive: true,
      hp: 83
    };
    const enemyBacking = {
      ...r455ActorFeatureRecord(enemyId),
      side: 'enemy',
      position: 1,
      alive: true,
      hp: 91
    };
    const actorReads = { id: 0, hp: 0, get: 0 };
    const enemyReads = { id: 0, hp: 0, get: 0 };
    const makeStatefulRow = (backing, changedValues, counters) => new Proxy(backing, {
      get(target, field, receiver) {
        counters.get += 1;
        throw new Error('R455 source combatant Proxy must not be read after snapshot: ' + String(field));
      },
      getOwnPropertyDescriptor(target, field) {
        if (field === 'id' || field === 'hp') {
          counters[field] += 1;
          const descriptor = Reflect.getOwnPropertyDescriptor(target, field);
          if (!descriptor) return descriptor;
          return {
            ...descriptor,
            value: counters[field] === 1 ? descriptor.value : changedValues[field]
          };
        }
        return Reflect.getOwnPropertyDescriptor(target, field);
      }
    });
    const actorProxy = makeStatefulRow(actorBacking, {
      id: 'r455-swapped-actor-id',
      hp: 7
    }, actorReads);
    const enemyProxy = makeStatefulRow(enemyBacking, {
      id: actorId,
      hp: 8
    }, enemyReads);
    const originalChoose = StrategicPolicy.chooseStrategicMove;
    let downstreamRequest = null;
    let result;
    try {
      StrategicPolicy.chooseStrategicMove = request => {
        downstreamRequest = request;
        return originalChoose(request);
      };
      result = PolicyRuntime.chooseStrategicMove({
        state: { combatants: [actorProxy, enemyProxy] },
        actorId,
        legalActions: [{
          actionId: 'r455-row-snapshot-slash',
          actorId,
          targetId: enemyId,
          skill: { name: 'Slash', kind: 'atk' },
          kind: 'atk'
        }]
      });
    } finally {
      StrategicPolicy.chooseStrategicMove = originalChoose;
    }
    assert.ok(result && result.task === 'strategic_move_selection',
      'the maintained StrategicPolicy scorer must complete using the captured roster');
    assert.ok(downstreamRequest);
    const downstreamRows = downstreamRequest.state.combatants;
    assert.notStrictEqual(downstreamRows[0], actorProxy);
    assert.notStrictEqual(downstreamRows[1], enemyProxy);
    assert.equal(downstreamRows[0].id, actorId);
    assert.equal(downstreamRows[0].hp, 83);
    assert.equal(downstreamRows[1].id, enemyId);
    assert.equal(downstreamRows[1].hp, 91);
    assert.deepEqual(actorReads, { id: 1, hp: 1, get: 0 },
      'actor ID and HP descriptors must be consumed exactly once, before R455 and Engine share the detached row');
    assert.deepEqual(enemyReads, { id: 1, hp: 1, get: 0 },
      'opponent ID and HP descriptors must be consumed exactly once in the same roster snapshot');
  }

  let poisonGetterCalls = 0;
  const poisonSource = materialUnit('material-ally', 'ally', { poisonTurns: 2 });
  const poisonProxy = new Proxy(poisonSource, {
    get(target, field, receiver) {
      if (field === 'poisonTurns') {
        poisonGetterCalls += 1;
        return 99;
      }
      return Reflect.get(target, field, receiver);
    }
  });
  const poisonScore = materialScore([
    poisonProxy,
    materialUnit('material-enemy', 'enemy', { poisonTurns: 0 })
  ], { poisonTurnPenalty: 0.1 });
  assert.equal(poisonScore.units[0].status.poisonTurns, 2);
  assert.equal(poisonScore.units[0].components.statusPenalty, 0.2);
  assert.equal(poisonGetterCalls, 0,
    'status penalties use the same validated descriptor value and do not re-read the live unit');

  let debuffGetterCalls = 0;
  const accessorDebuff = materialUnit('material-ally', 'ally');
  Object.defineProperty(accessorDebuff, 'debuffCount', {
    enumerable: true,
    get() { debuffGetterCalls += 1; return 100; }
  });
  assert.throws(() => materialScore([
    accessorDebuff, materialUnit('material-enemy', 'enemy', { debuffCount: 0 })
  ], { debuffCountPenalty: 0.2 }), error => error.code === 'STRATEGY_MECHANIC_STATE_INVALID'
    && error.materialInputCode === 'STRATEGY_MATERIAL_DEBUFF_STATE_INVALID'
    && error.field === 'debuffCount' && error.reason === 'accessor');
  assert.equal(debuffGetterCalls, 0,
    'an own accessor cannot fabricate the debuff count used by a weighted material term');

  let effectGetterCalls = 0;
  const effectRow = new Proxy({ debuff: true, kind: 'debuff', turns: 2 }, {
    get(target, field, receiver) {
      if (field === 'debuff' || field === 'kind' || field === 'turns') {
        effectGetterCalls += 1;
        return field === 'turns' ? 0 : false;
      }
      return Reflect.get(target, field, receiver);
    }
  });
  let arrayGetterCalls = 0;
  const debuffSource = materialUnit('material-ally', 'ally', {
    debuffs: [{}],
    effects: [effectRow]
  });
  const debuffProxy = new Proxy(debuffSource, {
    get(target, field, receiver) {
      if (field === 'debuffs' || field === 'effects') {
        arrayGetterCalls += 1;
        return [];
      }
      return Reflect.get(target, field, receiver);
    }
  });
  const debuffScore = materialScore([
    debuffProxy,
    materialUnit('material-enemy', 'enemy', { debuffCount: 0 })
  ], { debuffCountPenalty: 0.1 });
  assert.equal(debuffScore.units[0].status.debuffCount, 2,
    'debuff count is computed from the validated array and effect-row descriptors');
  assert.equal(effectGetterCalls, 0);
  assert.equal(arrayGetterCalls, 0);

  let frostfireGetterCalls = 0;
  const frostfireRow = new Proxy({ remainingDamage: 7 }, {
    get(target, field, receiver) {
      if (field === 'remainingDamage') {
        frostfireGetterCalls += 1;
        return 700;
      }
      return Reflect.get(target, field, receiver);
    }
  });
  const dotUnit = materialUnit('material-ally', 'ally', {
    poisonTurns: 0,
    bleedStacks: 0,
    bleedTurns: 0,
    burnTurns: 0,
    dotOwnerStartTicksApplied: false,
    frostfireEffects: [frostfireRow]
  });
  const dotScore = materialScore([
    dotUnit,
    materialUnit('material-enemy', 'enemy', {
      poisonTurns: 0, bleedStacks: 0, bleedTurns: 0, burnTurns: 0,
      dotOwnerStartTicksApplied: false, frostfireEffects: []
    })
  ], { dotDamageFraction: 1 });
  assert.equal(dotScore.units[0].status.frostfireDamageRemaining, 7);
  assert.equal(dotScore.units[0].status.dotDamagePotential, 7);
  assert.equal(frostfireGetterCalls, 0,
    'Frostfire damage is summed from validated own remainingDamage descriptors only');

  let optionalDebuffGetterCalls = 0;
  const unweightedUnknownEffect = new Proxy({ turns: 1 }, {
    getOwnPropertyDescriptor(target, field) {
      if (field === 'debuff') throw new Error('optional debuff descriptor is unavailable');
      return Reflect.getOwnPropertyDescriptor(target, field);
    },
    get(target, field, receiver) {
      if (field === 'debuff') {
        optionalDebuffGetterCalls += 1;
        return false;
      }
      return Reflect.get(target, field, receiver);
    }
  });
  const unweightedUnknownDebuffs = materialScore([
    materialUnit('material-ally', 'ally', {
      debuffs: [{}], effects: [unweightedUnknownEffect]
    }),
    materialUnit('material-enemy', 'enemy', { debuffCount: 0 })
  ]);
  assert.equal(unweightedUnknownDebuffs.units[0].status.debuffCount, null,
    'an inaccessible unweighted effect flag keeps the aggregate debuff count unknown, not zero');
  assert.equal(optionalDebuffGetterCalls, 0);
}

// If source-row ownKeys fails, the bounded fallback must still preserve every
// Engine attacker probe/formula operand. Otherwise missing armor penetration,
// outgoing multipliers, exploit trait or Runic resource identity silently fall
// back to different combat formulas. Nested sourceFieldStates is detached by
// its own bounded descriptor snapshot; no caller [[Get]] is allowed at either
// level.
{
  function defaultSourceStateMap() {
    return {
      chaosMarks: 'number_zero',
      stunTurns: 'number_zero',
      burnTurns: 'number_zero',
      burnDamagePenaltyActive: 'boolean_false',
      burnActionPending: 'boolean_false',
      advanced_resource: 'number_positive',
      advanced_resource_max: 'number_positive'
    };
  }

  function makeSourceStates(values = defaultSourceStateMap(), counters = null) {
    return new Proxy(values, {
      get(_target, field) {
        if (counters) counters.get += 1;
        throw new Error('nested sourceFieldStates [[Get]] must not execute: ' + String(field));
      },
      getOwnPropertyDescriptor(target, field) {
        if (counters) counters.descriptors.push(String(field));
        return Reflect.getOwnPropertyDescriptor(target, field);
      }
    });
  }

  function makeAttackActor({
    includeFormulaInputs = true,
    nestedStates = defaultSourceStateMap()
  } = {}) {
    const unit = SourceEffects.makeCombatant({
      id: 'material-fallback-attacker',
      side: 'ally',
      class: 'Magic Knight',
      hp: 1000,
      maxHP: 1000,
      shield: 0,
      resource: 100,
      resourceMax: 100,
      advancedResourceName: includeFormulaInputs ? 'Runic Energy' : null,
      attackCore: 600,
      attackEquipment: 100,
      petAttackContribution: 0,
      defenseCore: 200,
      defenseEquipment: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0,
      sourceFieldStates: nestedStates
    });
    if (includeFormulaInputs) {
      unit.armorPenBuff = 40;
      unit.backStabPenetration = 25;
      unit.outgoingMultiplier = 1.35;
      unit.exploitTrait = true;
    }
    return unit;
  }

  function makeAttackTarget() {
    return SourceEffects.makeCombatant({
      id: 'material-fallback-target',
      side: 'enemy',
      class: 'Warrior',
      hp: 10000,
      maxHP: 10000,
      shield: 0,
      attackCore: 100,
      attackEquipment: 0,
      petAttackContribution: 0,
      defenseCore: 450,
      defenseEquipment: 100,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0,
      debuffCount: 2
    });
  }

  function forecast(attacker) {
    return StrategicPolicy.chooseStrategicMove({
      state: { combatants: [attacker, makeAttackTarget()] },
      actorId: 'material-fallback-attacker',
      legalActions: [{
        actionId: 'material-ownkeys-fallback-attack',
        actorId: 'material-fallback-attacker',
        targetId: 'material-fallback-target',
        skill: { name: 'Slash' },
        resourceTransition: {
          gain: 25, max: 100, consumeAtMax: true, gainOnlyIfAlive: true
        }
      }],
      luckSamples: 0
    });
  }

  const ordinary = forecast(makeAttackActor());
  const ordinaryReport = ordinary.rankedActions[0].deterministic;
  assert.equal(ordinary.selectionStatus, 'ranked');
  assert.ok(ordinaryReport.statMatchup.armorPenetration > 0,
    'the baseline forecast consumes the nonzero armor/backstab penetration inputs');
  assert.ok(ordinaryReport.targetDamage.dealt > 0,
    'the deterministic preview reports positive target HP damage in its structured damage record');
  assert.equal(ordinaryReport.stateDelta.riderEvents.some(row =>
    row.effect === 'runic_momentum_shield'), true,
    'the baseline consumes the full Runic Energy meter and emits its Runic Momentum rider');

  const descriptorReads = [];
  const sourceStateCounters = { descriptors: [], get: 0 };
  const sourceStatesRevocable = Proxy.revocable(makeSourceStates(
    defaultSourceStateMap(), sourceStateCounters
  ), {});
  const source = makeAttackActor({ nestedStates: sourceStatesRevocable.proxy });
  let topLevelGetCalls = 0;
  let nestedStatesRevoked = false;
  const hostile = new Proxy(source, {
    ownKeys() {
      throw new Error('synthetic combatant ownKeys failure');
    },
    get(_target, field) {
      topLevelGetCalls += 1;
      throw new Error('combatant [[Get]] must not execute: ' + String(field));
    },
    getOwnPropertyDescriptor(target, field) {
      descriptorReads.push(String(field));
      const descriptor = Reflect.getOwnPropertyDescriptor(target, field);
      // The allowlist order reads sourceFieldStates before outgoingMultiplier.
      // Revoking the caller object at the next field proves the nested record
      // was detached inside the StrategicPolicy boundary, not later in Engine.
      if (field === 'outgoingMultiplier') {
        sourceStatesRevocable.revoke();
        nestedStatesRevoked = true;
      }
      return descriptor;
    }
  });
  const fallback = forecast(hostile);
  const fallbackReport = fallback.rankedActions[0].deterministic;
  assert.equal(fallback.selectionStatus, ordinary.selectionStatus);
  assert.deepEqual(fallbackReport.targetDamage, ordinaryReport.targetDamage,
    'bounded fallback preserves the actual attack damage formula');
  assert.deepEqual(fallbackReport.statMatchup, ordinaryReport.statMatchup,
    'bounded fallback preserves both armor-penetration channels and clash inputs');
  assert.deepEqual(fallbackReport.stateDelta, ordinaryReport.stateDelta,
    'bounded fallback preserves the complete attack/rider/resource result');
  assert.equal(topLevelGetCalls, 0,
    'the outer combatant Proxy is consumed exclusively through descriptors');
  assert.equal(sourceStateCounters.get, 0,
    'nested sourceFieldStates is detached without invoking its [[Get]] trap');
  assert.equal(nestedStatesRevoked, true,
    'the caller nested sourceFieldStates Proxy is revoked before Engine resolution');
  for (const field of [
    'chaosMarks', 'stunTurns', 'burnTurns',
    'burnDamagePenaltyActive', 'burnActionPending',
    'advanced_resource', 'advanced_resource_max'
  ]) {
    assert.ok(sourceStateCounters.descriptors.includes(field),
      'Engine-consumed nested source-state field is copied before revocation: ' + field);
  }
  for (const field of [
    'armorPenBuff', 'backStabPenetration', 'advancedResourceName',
    'sourceFieldStates', 'outgoingMultiplier', 'exploitTrait'
  ]) {
    assert.ok(descriptorReads.includes(field),
      'bounded fallback must inspect Engine-consumed field ' + field);
  }

  // A malformed nested source-state descriptor must not disappear into the
  // Engine's ordinary "no provenance supplied" path. It remains an explicit
  // unavailable candidate, and the nested accessor is never executed.
  let sourceStateGetterCalls = 0;
  const malformedSourceStates = defaultSourceStateMap();
  Object.defineProperty(malformedSourceStates, 'advanced_resource', {
    enumerable: true,
    get() {
      sourceStateGetterCalls += 1;
      throw new Error('resource source-state getter must not execute');
    }
  });
  Object.defineProperty(malformedSourceStates, 'advanced_resource_max', {
    enumerable: true,
    value: 'number_positive'
  });
  const malformedDecision = forecast(makeAttackActor({
    nestedStates: malformedSourceStates
  }));
  assert.equal(sourceStateGetterCalls, 0);
  assert.equal(malformedDecision.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(malformedDecision.chosenAction, null);
  assert.equal(malformedDecision.rankedActions.length, 1);
  assert.equal(malformedDecision.rankedActions[0].outcomeStatus, 'unresolved');
  assert.equal(malformedDecision.rankedActions[0].outcomeReasonCode, 'resource_source_state_unknown',
    'an accessor-backed consumed source state is a typed unavailable outcome, not a default');

  // Prove the formula operands and Runic identity materially affect the attack.
  const control = forecast(makeAttackActor({
    includeFormulaInputs: false,
    nestedStates: defaultSourceStateMap()
  }));
  const controlReport = control.rankedActions[0].deterministic;
  assert.notEqual(controlReport.targetDamage.dealt, ordinaryReport.targetDamage.dealt,
    'the attacker formula fields affect the deterministic attack output');
  assert.equal(controlReport.stateDelta.riderEvents.some(row =>
    row.effect === 'runic_momentum_shield'), false,
    'advancedResourceName controls whether the Runic Momentum lifecycle applies');
}

const healActor = {
  actionId: 'heal-actor',
  actorId: 'actor',
  skill: { name: 'Heal' },
  targetId: 'actor',
  kind: 'heal'
};
const healRecipient = {
  actionId: 'heal-recipient',
  actorId: 'actor',
  skill: { name: 'Heal' },
  targetId: 'recipient',
  kind: 'heal'
};
const legalActions = [healActor, healRecipient];
const providerCalls = [];
const result = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
  hypothesisSet,
  actorId: 'actor',
  legalActions,
  candidateSetProvider({ scenario, worldIndex }) {
    providerCalls.push({ worldIndex, optionId: scenario.hypothesisTrace[0].optionId });
    const actions = scenario.hypothesisTrace[0].optionId === 'no-poison'
      ? [healActor]
      : scenario.hypothesisTrace[0].optionId === 'one-turn'
        ? [healActor, healRecipient]
        : [healRecipient];
    return { legalActions: actions, complete: true };
  },
  policyOptions: {
    weights: { poisonTurnPenalty: 0.1 },
    actionResolvers: {
      Heal({ state, action }) {
        const afterState = structuredClone(state);
        const target = afterState.find(unit => String(unit.id) === String(action.targetId));
        assert.ok(target, 'the maintained StrategicPolicy resolver receives the world target');
        const amount = target.id === 'actor' ? 20 : 10;
        target.hp = Math.min(target.maxHP, target.hp + amount);
        target.alive = target.hp > 0;
        return { afterState };
      }
    }
  }
});

assert.equal(result.schema, Consumer.RESULT_SCHEMA);
assert.equal(result.status, 'conditional_mechanics_hypothesis_analysis');
assert.equal(result.policy.modelVersion, 'strategic_move_policy_v4_public_value_boundary');
assert.equal(result.policy.evaluator, 'material_heuristic_v2_reference');
assert.equal(result.policy.evaluatorQualification, 'heuristic_reference_only_not_win_probability');
assert.equal(result.policy.actionResolverCount, 1);
assert.equal(result.policy.actionResolverProvenance, 'caller_supplied_not_authenticated_by_adapter');
assert.deepEqual(result.policy.luckSampling, {
  status: 'disabled_for_world_comparison',
  samples: 0
});
assert.equal(result.probabilitiesAssigned, false);
assert.equal(result.liveSubmissionAuthorized, false);
assert.equal(result.ranking.status, 'conditional_live_analysis');
assert.equal(result.ranking.candidateSetSource, 'source_bound_native_provider_per_mechanics_world');
assert.equal(result.ranking.candidateSetCoverage.complete, true);
assert.equal(result.ranking.candidateSetCoverage.variesAcrossWorlds, true);
assert.deepEqual(providerCalls, [
  { worldIndex: 0, optionId: 'no-poison' },
  { worldIndex: 1, optionId: 'one-turn' },
  { worldIndex: 2, optionId: 'three-turns' }
]);

assert.equal(result.worldPolicyEvaluations.length, 3);
assert.deepEqual(result.worldPolicyEvaluations.map(row => row.candidateCount), [1, 2, 1]);
assert.deepEqual(result.worldPolicyEvaluations.map(row => row.scoreableCandidateCount), [1, 2, 1]);
assert.ok(result.worldPolicyEvaluations.every(row =>
  row.status === 'scored'
    && row.modelVersion === 'strategic_move_policy_v4_public_value_boundary'
    && row.evaluatorQualification === 'heuristic_reference_only_not_win_probability'
    && row.candidateScores.length > 0));

const actorHeal = result.ranking.rankedCandidates.find(row =>
  row.availability.presentWorldIndexes.join(',') === '0,1');
const recipientHeal = result.ranking.rankedCandidates.find(row =>
  row.availability.presentWorldIndexes.join(',') === '1,2');
assert.ok(actorHeal);
assert.ok(recipientHeal);
assert.equal(actorHeal.availability.presentWorldCount, 2);
assert.equal(recipientHeal.availability.presentWorldCount, 2);
assert.deepEqual(actorHeal.availabilityByWorld.map(row => row.status),
  ['available', 'available', 'not_available']);
assert.deepEqual(recipientHeal.availabilityByWorld.map(row => row.status),
  ['not_available', 'available', 'available']);
assert.equal(result.ranking.recommendation.status, 'withheld_world_specific_candidate_availability');
assert.equal(result.ranking.recommendation.candidateHandle, null);
assert.equal(result.ranking.recommendation.liveSubmissionAuthorized, false);

// The same action is rescored against each cloned mechanics world. The
// reference heuristic sees the hypothesized enemy poison duration, while the
// world-specific action set and candidate identity remain independently bound.
const actorWorldZero = result.worldPolicyEvaluations[0].candidateScores.find(row =>
  row.candidateHandle === actorHeal.candidateHandle);
const actorWorldOne = result.worldPolicyEvaluations[1].candidateScores.find(row =>
  row.candidateHandle === actorHeal.candidateHandle);
assert.ok(actorWorldZero && actorWorldOne);
assert.equal(actorWorldZero.rankingEligible, true);
assert.equal(actorWorldOne.rankingEligible, true);
assert.ok(Math.abs((actorWorldOne.decisionScore - actorWorldZero.decisionScore) - 0.1) < 1e-9,
  'one hypothesized enemy poison turn changes the same candidate score by the configured reference penalty');
assert.equal(Object.hasOwn(baselineState[2], 'poisonTurns'), false,
  'world scoring never mutates the observed baseline roster');

// Exercise the public kernel consumer across the complete normalization and
// multi-world scoring call while a caller-owned Proxy poisons same-realm
// intrinsics from its descriptor trap. The normalized options and all
// per-world candidate identity/disposition rows must remain deterministic.
{
  const expectedWorlds = JSON.parse(JSON.stringify(result.worldPolicyEvaluations));
  const expectedCandidates = JSON.parse(JSON.stringify(result.ranking.rankedCandidates.map(row => ({
    candidateHandle: row.candidateHandle,
    status: row.status,
    ...(row.rankingEligible === undefined ? {} : { rankingEligible: row.rankingEligible }),
    availability: row.availability,
    availabilityByWorld: row.availabilityByWorld.map(world => ({
      worldIndex: world.worldIndex,
      status: world.status
    }))
  }))));
  const originals = {
    array: Object.fromEntries(['map','filter','find','flatMap','slice','push'].map(name => [
      name, Object.getOwnPropertyDescriptor(Array.prototype, name)
    ])),
    iterator: Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator),
    setPrototype: Set.prototype,
    set: {
      has: Object.getOwnPropertyDescriptor(Set.prototype, 'has'),
      add: Object.getOwnPropertyDescriptor(Set.prototype, 'add'),
      size: Object.getOwnPropertyDescriptor(Set.prototype, 'size')
    },
    mapPrototype: Map.prototype,
    map: {
      has: Object.getOwnPropertyDescriptor(Map.prototype, 'has'),
      get: Object.getOwnPropertyDescriptor(Map.prototype, 'get'),
      set: Object.getOwnPropertyDescriptor(Map.prototype, 'set'),
      size: Object.getOwnPropertyDescriptor(Map.prototype, 'size')
    },
    weakSetPrototype: WeakSet.prototype,
    weakMapPrototype: WeakMap.prototype,
    trim: Object.getOwnPropertyDescriptor(String.prototype, 'trim'),
    startsWith: Object.getOwnPropertyDescriptor(String.prototype, 'startsWith'),
    safeInteger: Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'),
    arrayIsArray: Object.getOwnPropertyDescriptor(Array, 'isArray'),
    weakSet: {
      has: Object.getOwnPropertyDescriptor(WeakSet.prototype, 'has'),
      add: Object.getOwnPropertyDescriptor(WeakSet.prototype, 'add')
    },
    weakMap: {
      has: Object.getOwnPropertyDescriptor(WeakMap.prototype, 'has'),
      get: Object.getOwnPropertyDescriptor(WeakMap.prototype, 'get'),
      set: Object.getOwnPropertyDescriptor(WeakMap.prototype, 'set')
    },
    objectFreeze: Object.getOwnPropertyDescriptor(Object, 'freeze'),
    globalSet: Object.getOwnPropertyDescriptor(globalThis, 'Set'),
    globalMap: Object.getOwnPropertyDescriptor(globalThis, 'Map')
  };
  let trapCalls = 0;
  let poisonedMethodCalls = 0;
  const fail = label => function () {
    poisonedMethodCalls += 1;
    throw new Error('public consumer used caller-poisoned ' + label);
  };
  const policyOptionsBacking = {
    weights: { poisonTurnPenalty: 0.1 },
    actionResolvers: {
      Heal({ state, action }) {
        const afterState = structuredClone(state);
        let target = null;
        for (let index = 0; index < afterState.length; index += 1) {
          if (String(afterState[index].id) === String(action.targetId)) {
            target = afterState[index];
            break;
          }
        }
        if (!target) throw new Error('Heal resolver target must exist in the supplied state');
        const amount = target.id === 'actor' ? 20 : 10;
        target.hp += amount;
        if (target.hp > target.maxHP) target.hp = target.maxHP;
        target.alive = target.hp > 0;
        return { afterState };
      }
    }
  };
  const poisonRealm = () => {
    if (trapCalls++ > 0) return;
    const arrayMethodNames = Object.keys(originals.array);
    for (let index = 0; index < arrayMethodNames.length; index += 1) {
      const name = arrayMethodNames[index];
      Object.defineProperty(Array.prototype, name, {
        ...originals.array[name],
        value: fail('Array.prototype.' + name)
      });
    }
    Object.defineProperty(Array.prototype, Symbol.iterator, {
      ...originals.iterator,
      value: fail('Array.prototype[Symbol.iterator]')
    });
    Object.defineProperty(Set.prototype, 'size', {
      ...originals.set.size,
      get: fail('Set.prototype.size')
    });
    Object.defineProperty(Map.prototype, 'size', {
      ...originals.map.size,
      get: fail('Map.prototype.size')
    });
    const setMethodNames = ['has','add'];
    for (let index = 0; index < setMethodNames.length; index += 1) {
      const name = setMethodNames[index];
      Object.defineProperty(Set.prototype, name, {
        ...originals.set[name], value: fail('Set.prototype.' + name)
      });
    }
    const mapMethodNames = ['has','get','set'];
    for (let index = 0; index < mapMethodNames.length; index += 1) {
      const name = mapMethodNames[index];
      Object.defineProperty(Map.prototype, name, {
        ...originals.map[name], value: fail('Map.prototype.' + name)
      });
    }
    Object.defineProperty(String.prototype, 'trim', {
      ...originals.trim, value: fail('String.prototype.trim')
    });
    Object.defineProperty(String.prototype, 'startsWith', {
      ...originals.startsWith, value: fail('String.prototype.startsWith')
    });
    Object.defineProperty(Number, 'isSafeInteger', {
      ...originals.safeInteger, value: fail('Number.isSafeInteger')
    });
    Object.defineProperty(Array, 'isArray', {
      ...originals.arrayIsArray, value: fail('Array.isArray')
    });
    const weakSetMethodNames = ['has','add'];
    for (let index = 0; index < weakSetMethodNames.length; index += 1) {
      const name = weakSetMethodNames[index];
      Object.defineProperty(WeakSet.prototype, name, {
        ...originals.weakSet[name], value: fail('WeakSet.prototype.' + name)
      });
    }
    const weakMapMethodNames = ['has','get','set'];
    for (let index = 0; index < weakMapMethodNames.length; index += 1) {
      const name = weakMapMethodNames[index];
      Object.defineProperty(WeakMap.prototype, name, {
        ...originals.weakMap[name], value: fail('WeakMap.prototype.' + name)
      });
    }
    Object.defineProperty(Object, 'freeze', {
      ...originals.objectFreeze, value: fail('Object.freeze')
    });
    Object.defineProperty(globalThis, 'Set', {
      ...originals.globalSet, value: fail('global Set constructor')
    });
    Object.defineProperty(globalThis, 'Map', {
      ...originals.globalMap, value: fail('global Map constructor')
    });
  };
  const hostileOptions = new Proxy(policyOptionsBacking, {
    getOwnPropertyDescriptor(target, key) {
      poisonRealm();
      return Object.getOwnPropertyDescriptor(target, key);
    }
  });
  let poisonedResult;
  try {
    poisonedResult = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
      hypothesisSet,
      actorId: 'actor',
      legalActions,
      candidateSetProvider({ scenario }) {
        const optionId = scenario.hypothesisTrace[0].optionId;
        return {
          legalActions: optionId === 'no-poison' ? [healActor]
            : optionId === 'one-turn' ? [healActor, healRecipient] : [healRecipient],
          complete: true
        };
      },
      policyOptions: hostileOptions
    });
  } finally {
    const arrayMethodNames = Object.keys(originals.array);
    for (let index = 0; index < arrayMethodNames.length; index += 1) {
      const name = arrayMethodNames[index];
      Object.defineProperty(Array.prototype, name, originals.array[name]);
    }
    Object.defineProperty(Array.prototype, Symbol.iterator, originals.iterator);
    const setMethodNames = ['has','add'];
    for (let index = 0; index < setMethodNames.length; index += 1) {
      const name = setMethodNames[index];
      // global Set is still poisoned until the captured binding is restored below.
      Object.defineProperty(originals.setPrototype, name, originals.set[name]);
    }
    Object.defineProperty(originals.setPrototype, 'size', originals.set.size);
    Object.defineProperty(originals.mapPrototype, 'size', originals.map.size);
    const mapMethodNames = ['has','get','set'];
    for (let index = 0; index < mapMethodNames.length; index += 1) {
      const name = mapMethodNames[index];
      // global Map is still poisoned until the captured binding is restored below.
      Object.defineProperty(originals.mapPrototype, name, originals.map[name]);
    }
    Object.defineProperty(String.prototype, 'trim', originals.trim);
    Object.defineProperty(String.prototype, 'startsWith', originals.startsWith);
    Object.defineProperty(Number, 'isSafeInteger', originals.safeInteger);
    Object.defineProperty(Array, 'isArray', originals.arrayIsArray);
    const weakSetMethodNames = ['has','add'];
    for (let index = 0; index < weakSetMethodNames.length; index += 1) {
      const name = weakSetMethodNames[index];
      Object.defineProperty(originals.weakSetPrototype, name, originals.weakSet[name]);
    }
    const weakMapMethodNames = ['has','get','set'];
    for (let index = 0; index < weakMapMethodNames.length; index += 1) {
      const name = weakMapMethodNames[index];
      Object.defineProperty(originals.weakMapPrototype, name, originals.weakMap[name]);
    }
    Object.defineProperty(Object, 'freeze', originals.objectFreeze);
    Object.defineProperty(globalThis, 'Set', originals.globalSet);
    Object.defineProperty(globalThis, 'Map', originals.globalMap);
  }
  // Verify exact restoration of every same-realm descriptor before running
  // any assertion or follow-up test that relies on those shared intrinsics.
  const restoredArrayNames = Object.keys(originals.array);
  for (let index = 0; index < restoredArrayNames.length; index += 1) {
    const name = restoredArrayNames[index];
    assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, name), originals.array[name],
      'restore the exact Array.prototype.' + name + ' descriptor');
  }
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator), originals.iterator,
    'restore the exact Array.prototype iterator descriptor');
  assert.strictEqual(Set, originals.globalSet.value,
    'restore the original global Set constructor identity');
  assert.strictEqual(Set.prototype, originals.setPrototype,
    'restore the original Set.prototype identity');
  const restoredSetNames = ['has','add'];
  for (let index = 0; index < restoredSetNames.length; index += 1) {
    const name = restoredSetNames[index];
    assert.deepEqual(Object.getOwnPropertyDescriptor(originals.setPrototype, name), originals.set[name],
      'restore the exact Set.prototype.' + name + ' descriptor');
  }
  assert.deepEqual(Object.getOwnPropertyDescriptor(originals.setPrototype, 'size'), originals.set.size,
    'restore the exact Set.prototype.size accessor descriptor');
  assert.strictEqual(Map, originals.globalMap.value,
    'restore the original global Map constructor identity');
  assert.strictEqual(Map.prototype, originals.mapPrototype,
    'restore the original Map.prototype identity');
  const restoredMapNames = ['has','get','set'];
  for (let index = 0; index < restoredMapNames.length; index += 1) {
    const name = restoredMapNames[index];
    assert.deepEqual(Object.getOwnPropertyDescriptor(originals.mapPrototype, name), originals.map[name],
      'restore the exact Map.prototype.' + name + ' descriptor');
  }
  assert.deepEqual(Object.getOwnPropertyDescriptor(originals.mapPrototype, 'size'), originals.map.size,
    'restore the exact Map.prototype.size accessor descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(String.prototype, 'trim'), originals.trim,
    'restore the exact String.prototype.trim descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(String.prototype, 'startsWith'), originals.startsWith,
    'restore the exact String.prototype.startsWith descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'), originals.safeInteger,
    'restore the exact Number.isSafeInteger descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array, 'isArray'), originals.arrayIsArray,
    'restore the exact Array.isArray descriptor');
  const restoredWeakSetNames = ['has','add'];
  for (let index = 0; index < restoredWeakSetNames.length; index += 1) {
    const name = restoredWeakSetNames[index];
    assert.deepEqual(Object.getOwnPropertyDescriptor(originals.weakSetPrototype, name), originals.weakSet[name],
      'restore the exact WeakSet.prototype.' + name + ' descriptor');
  }
  const restoredWeakMapNames = ['has','get','set'];
  for (let index = 0; index < restoredWeakMapNames.length; index += 1) {
    const name = restoredWeakMapNames[index];
    assert.deepEqual(Object.getOwnPropertyDescriptor(originals.weakMapPrototype, name), originals.weakMap[name],
      'restore the exact WeakMap.prototype.' + name + ' descriptor');
  }
  assert.deepEqual(Object.getOwnPropertyDescriptor(Object, 'freeze'), originals.objectFreeze,
    'restore the exact Object.freeze descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'Set'), originals.globalSet,
    'restore the exact global Set binding descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(globalThis, 'Map'), originals.globalMap,
    'restore the exact global Map binding descriptor');

  assert.equal(trapCalls, 2, 'getOwnPropertyDescriptors must inspect both own policyOptions fields before captured integrity rejects the poisoned realm');
  assert.equal(poisonedMethodCalls, 0,
    'the public consumer must use captured intrinsics after the caller Proxy trap returns');
  assert.deepEqual(poisonedResult, result,
    'the entire public result—including world dispositions, candidate identities, rankings and coverage receipts—matches the ordinary call');
  assert.deepEqual(poisonedResult.worldPolicyEvaluations, expectedWorlds,
    'per-world dispositions, evaluator qualification and candidate scores remain deterministic');
  assert.deepEqual(poisonedResult.ranking.rankedCandidates.map(row => ({
    candidateHandle: row.candidateHandle,
    status: row.status,
    ...(row.rankingEligible === undefined ? {} : { rankingEligible: row.rankingEligible }),
    availability: row.availability,
    availabilityByWorld: row.availabilityByWorld.map(world => ({
      worldIndex: world.worldIndex,
      status: world.status
    }))
  })), expectedCandidates,
  'candidate identity, aggregate presence and per-world status remain equal to the ordinary public consumer result');
  assert.equal(poisonedResult.probabilitiesAssigned, false);
  assert.equal(poisonedResult.liveSubmissionAuthorized, false);
}


// The integrated Aegis × allocation × Poison × Bleed × Burn product has
// 240 complete worlds. The downstream Native/StrategicPolicy consumer must
// visit every world, retain the exact source candidate objects, and remain
// diagnostic-only; it must not impose the old 64-world provider ceiling.
{
  const axes = [
    ['aegis-lifecycle', ['expired', 'one-owner-action', 'two-owner-actions']],
    ['aegis-allocation', ['cap', 'redistribute']],
    ['poison-clock', ['expired', 'active']],
    ['bleed-clock', ['expired', 'one-stack', 'two-stacks', 'three-stacks']],
    ['burn-clock-and-latches', [
      'expired', 'active', 'one-owner-turn-consumed',
      'final-action-pending', 'penalty-cleansed'
    ]]
  ];
  const groups = axes.map(([id, options]) => ({
    id,
    rationale: 'An independent bounded mechanics dimension used to verify the downstream world consumer.',
    evidenceRefs: ['live-response:82503:log:41'],
    options: options.map(optionId => ({
      id: optionId,
      assumption: 'Unweighted consumer-capacity fixture: ' + id + '/' + optionId + '.',
      evidenceClass: 'simulator_assumption',
      patches: []
    }))
  }));
  const largeBaselineState = structuredClone(baselineState);
  // The status-aware material evaluator requires a source-known Poison clock
  // for every unit, including the enemy whose Poison axis is varied in worlds.
  largeBaselineState.find(unit => unit.id === 'enemy').poisonTurns = 0;
  const largeHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 82503,
    turnNo: 4,
    actorId: 'actor',
    baselineState: largeBaselineState,
    sourceCursor: {
      sinceLogId: 40,
      lastLogId: 41,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: groups,
    maxScenarioCount: 256
  });
  assert.equal(largeHypothesisSet.coverage.generatedScenarioCount, 240);
  assert.equal(largeHypothesisSet.coverage.optionCoverageComplete, true);
  assert.equal(largeHypothesisSet.hiddenStateSet.probabilitiesAssigned, false);

  const sourceBaseline = structuredClone(largeBaselineState);
  let providerCalls = 0;
  let firstWorld = null;
  let lastWorld = null;
  const largeResult = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet: largeHypothesisSet,
    actorId: 'actor',
    legalActions,
    candidateSetProvider({ scenario, worldIndex }) {
      providerCalls += 1;
      if (worldIndex === 0) firstWorld = scenario.scenarioId;
      if (worldIndex === 239) lastWorld = scenario.scenarioId;
      assert.equal(scenario.hypothesisTrace.length, 5,
        'every policy call receives all five integrated mechanics dimensions');
      return { legalActions, complete: true };
    },
    policyOptions: {
      weights: { poisonTurnPenalty: 0.1 },
      actionResolvers: {
        Heal({ state, action }) {
          const afterState = structuredClone(state);
          const target = afterState.find(unit => String(unit.id) === String(action.targetId));
          assert.ok(target);
          const amount = target.id === 'actor' ? 20 : 10;
          target.hp = Math.min(target.maxHP, target.hp + amount);
          target.alive = target.hp > 0;
          return { afterState };
        }
      }
    }
  });
  assert.equal(providerCalls, 240);
  assert.ok(firstWorld && lastWorld && firstWorld !== lastWorld,
    'the per-world provider is called from the first through the final Cartesian world');
  assert.equal(largeResult.worldPolicyEvaluations.length, 240);
  assert.equal(largeResult.candidateProvider.totalWorlds, 240);
  assert.equal(largeResult.ranking.candidateSetCoverage.allWorlds.length, 240);
  assert.equal(largeResult.ranking.candidateSetCoverage.complete, true);
  assert.ok(largeResult.worldPolicyEvaluations.every(row =>
    row.status === 'scored'
      && row.candidateCount === 2
      && row.scoreableCandidateCount === 2
      && row.candidateScores.length === 2
      && row.evaluatorQualification === 'heuristic_reference_only_not_win_probability'));
  assert.equal(largeResult.ranking.rankedCandidates.length, 2);
  assert.equal(largeResult.probabilitiesAssigned, false);
  assert.equal(largeResult.liveSubmissionAuthorized, false);
  assert.deepEqual(largeBaselineState, sourceBaseline,
    'scoring the full 240-world product never mutates the observed baseline');
}

// Aegis allocation is an Engine assumption, not just trace metadata.
// The exact sanitized scenario must reach StrategicPolicy so cap and
// redistribution actually change deterministic Engine damage resolution.
{
  const attacker = SourceEffects.makeCombatant({
    id: 'allocation-attacker', side: 'enemy', class: 'Paladin',
    hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
    chaosMarks: 0, petDefenseRaw: 0, attackCore: 10,
    attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
    petAttackContribution: 0, petDefenseContribution: 0,
    critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
    retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100,
    poisonTurns: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  });
  const recipient = SourceEffects.makeCombatant({
    id: 'allocation-recipient', side: 'ally', class: 'Paladin',
    hp: 1, maxHP: 100, shield: 0, chaosMarks: 0, petDefenseRaw: 0,
    attackCore: 0, attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
    petAttackContribution: 0, petDefenseContribution: 0,
    critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
    retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100,
    poisonTurns: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  });
  const protector = SourceEffects.makeCombatant({
    id: 'allocation-protector', side: 'ally', class: 'Paladin',
    hp: 200, maxHP: 200, shield: 0, chaosMarks: 0, petDefenseRaw: 0,
    attackCore: 0, attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
    petAttackContribution: 0, petDefenseContribution: 0,
    critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
    retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100,
    poisonTurns: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  });
  SourceEffects.applyAegisProtection(recipient, protector, { sacredOathExtended: false });
  const allocationBaseline = [attacker, recipient, protector];
  const baselineBeforeScoring = structuredClone(allocationBaseline);
  const allocationAction = {
    actionId: 'same-aegis-allocation-candidate',
    actorId: attacker.id,
    targetId: recipient.id,
    skill: getSkill('Slash'),
    turnBonus: 1,
    kind: 'atk'
  };
  const allocationHypotheses = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 82504,
    turnNo: 4,
    actorId: attacker.id,
    baselineState: allocationBaseline,
    sourceCursor: {
      sinceLogId: 40,
      lastLogId: 41,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'aegis-redirect-overkill-allocation',
      rationale: 'The source does not select a participant overkill allocation policy.',
      evidenceRefs: ['live-response:82504:log:41'],
      options: [{
        id: 'cap_each_participant_at_available_hp',
        assumption: 'Simulator assumption: cap each initial Aegis participant share at available HP.',
        evidenceClass: 'simulator_assumption',
        engineAssumptions: { aegisOverkillPolicy: 'cap_at_each_participant_hp' },
        patches: []
      }, {
        id: 'redistribute_overflow_to_other_participant',
        assumption: 'Simulator assumption: transfer participant overflow to the other participant when capacity remains.',
        evidenceClass: 'simulator_assumption',
        engineAssumptions: { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' },
        patches: []
      }]
    }]
  });
  const allocationResult = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet: allocationHypotheses,
    actorId: attacker.id,
    legalActions: [allocationAction]
  });
  assert.equal(allocationResult.worldPolicyEvaluations.length, 2);
  assert.deepEqual(
    allocationResult.worldPolicyEvaluations.map(row => row.status),
    ['scored', 'scored'],
    'both trusted allocation alternatives must reach the Engine resolver rather than fail as unresolved overkill'
  );
  const capScore = allocationResult.worldPolicyEvaluations[0].candidateScores[0].decisionScore;
  const redistributeScore = allocationResult.worldPolicyEvaluations[1].candidateScores[0].decisionScore;
  assert.ok(Number.isFinite(capScore) && Number.isFinite(redistributeScore));
  assert.notEqual(capScore, redistributeScore,
    'the Engine allocation alternatives must produce different material policy scores');
  assert.equal(allocationResult.probabilitiesAssigned, false);
  assert.equal(allocationResult.liveSubmissionAuthorized, false);
  assert.deepEqual(allocationBaseline, baselineBeforeScoring,
    'Engine policy scoring must leave the detached observed baseline unchanged');
}

// A legal action with explicit but unresolved outcome mechanics remains
// in the union and available in each world, but no deterministic score may
// be invented and the world must be labelled unresolved rather than scored.
{
  const unresolvedSlash = {
    actionId: 'unresolved-slash',
    actorId: 'actor',
    skill: { name: 'Slash' },
    targetId: 'enemy',
    kind: 'atk',
    outcomeStatus: 'unresolved',
    outcomeReasonCode: 'FIXTURE_MECHANICS_UNAVAILABLE',
    outcomeUnresolvedInputs: ['enemy.attackCore'],
    outcomeEvidence: 'The supplied source snapshot does not expose the attack outcome mechanics.'
  };
  const unresolvedResult = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet,
    actorId: 'actor',
    legalActions: [unresolvedSlash],
    candidateSetProvider() {
      return { legalActions: [unresolvedSlash], complete: true };
    }
  });
  assert.equal(unresolvedResult.probabilitiesAssigned, false);
  assert.equal(unresolvedResult.liveSubmissionAuthorized, false);
  assert.equal(unresolvedResult.policy.qualifiedWorldCount, 0);
  assert.equal(unresolvedResult.policy.abstainedWorldCount, 3,
    'the consumer records an unresolved-outcome disposition even though PolicyRuntime is not invoked');
  assert.equal(unresolvedResult.policy.evaluatorQualification, null);
  assert.ok(unresolvedResult.worldPolicyEvaluations.every(row =>
    row.status === 'abstained_unresolved_action_outcome'
      && row.selectionStatus === 'abstain_unresolved_action_outcomes'
      && row.evaluatorQualification == null
      && row.candidateCount === 1
      && row.scoreableCandidateCount === 0
      && row.candidateScores.length === 1
      && row.candidateScores[0].rankingEligible === false
      && row.candidateScores[0].decisionScore == null
      && row.candidateScores[0].disposition === 'action_outcome_unresolved'
      && row.candidateScores[0].decisionBasis === 'unresolved_action_outcome'
      && row.candidateScores[0].rank == null
      && row.candidateScores[0].reasonCode === 'FIXTURE_MECHANICS_UNAVAILABLE'
      && row.candidateScores[0].unresolvedInputs.includes('enemy.attackCore')));
  assert.ok(unresolvedResult.ranking.candidateSetCoverage.allWorlds.every(row =>
    row.outcomeUnresolvedCandidateCount === 1 && row.scoredCandidateCount === 0));
  const unresolvedRow = unresolvedResult.ranking.rankedCandidates[0];
  assert.equal(unresolvedRow.availability.presentWorldCount, 3);
  assert.ok(unresolvedRow.availabilityByWorld.every(row =>
    row.status === 'outcome_unresolved'
      && row.reasonCode === 'FIXTURE_MECHANICS_UNAVAILABLE'));
  assert.equal(unresolvedResult.ranking.recommendation.status,
    'withheld_unresolved_action_outcomes');
  assert.equal(unresolvedResult.ranking.recommendation.candidateHandle, null);
}

// A mixed world may retain useful scores for outcome-resolvable siblings,
 // but one legal action with an unresolved outcome withholds the world-level
 // recommendation. The unresolved row remains null-scored and independently
 // identified; the scored sibling's heuristic value is preserved.
{
  const mixedUnresolvedSlash = {
    actionId: 'mixed-unresolved-slash',
    actorId: 'actor',
    skill: { name: 'Slash' },
    targetId: 'enemy',
    kind: 'atk',
    outcomeStatus: 'unresolved',
    outcomeReasonCode: 'FIXTURE_MIXED_OUTCOME_UNKNOWN',
    outcomeUnresolvedInputs: ['enemy.attackCore']
  };
  const mixedResult = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet,
    actorId: 'actor',
    legalActions: [healActor, mixedUnresolvedSlash],
    candidateSetProvider() {
      return { legalActions: [healActor, mixedUnresolvedSlash], complete: true };
    },
    policyOptions: {
      actionResolvers: {
        Heal({ state, action }) {
          const afterState = structuredClone(state);
          const target = afterState.find(unit => String(unit.id) === String(action.targetId));
          assert.ok(target);
          target.hp = Math.min(target.maxHP, target.hp + 10);
          target.alive = target.hp > 0;
          return { afterState };
        }
      }
    }
  });
  assert.equal(mixedResult.probabilitiesAssigned, false);
  assert.equal(mixedResult.liveSubmissionAuthorized, false);
  assert.equal(mixedResult.policy.qualifiedWorldCount, 0);
  assert.equal(mixedResult.policy.abstainedWorldCount, 3);
  assert.equal(mixedResult.ranking.recommendation.status, 'withheld_unresolved_action_outcomes');
  assert.equal(mixedResult.ranking.recommendation.candidateHandle, null);
  assert.ok(mixedResult.worldPolicyEvaluations.every(row =>
    row.status === 'abstained_unresolved_action_outcome_with_partial_scores'
      && row.selectionStatus === 'abstain_unresolved_action_outcomes'
      && row.candidateCount === 2
      && row.scoreableCandidateCount === 1
      && row.evaluatorQualification === 'heuristic_reference_only_not_win_probability'
      && row.candidateScores.length === 2));
  for (const row of mixedResult.worldPolicyEvaluations) {
    const actualScoredRow = row.candidateScores.find(score =>
      score.decisionBasis !== 'unresolved_action_outcome');
    const unresolvedRow = row.candidateScores.find(score =>
      score.decisionBasis === 'unresolved_action_outcome');
    assert.ok(actualScoredRow);
    assert.equal(actualScoredRow.rankingEligible, true);
    assert.ok(Number.isFinite(actualScoredRow.decisionScore));
    assert.ok(Number.isSafeInteger(actualScoredRow.rank));
    assert.ok(unresolvedRow);
    assert.equal(unresolvedRow.rankingEligible, false);
    assert.equal(unresolvedRow.decisionScore, null);
    assert.equal(unresolvedRow.rank, null);
    assert.equal(unresolvedRow.disposition, 'action_outcome_unresolved');
    assert.equal(unresolvedRow.reasonCode, 'FIXTURE_MIXED_OUTCOME_UNKNOWN');
    assert.deepEqual(unresolvedRow.unresolvedInputs, ['enemy.attackCore']);
  }
}

// A missing actor mechanic-state input must retain provider candidates but
// abstain in every world through PolicyRuntime's shared fail-closed boundary.
{
  const incompleteBaselineState = structuredClone(baselineState);
  delete incompleteBaselineState[0].chaosMarks;
  const incompleteHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 82502,
    turnNo: 4,
    actorId: 'actor',
    baselineState: incompleteBaselineState,
    sourceCursor: {
      sinceLogId: 50,
      lastLogId: 51,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'enemy-poison-clock',
      rationale: 'The current response cursor does not expose the enemy poison duration.',
      evidenceRefs: ['live-response:82502:log:51'],
      options: [
        {
          id: 'no-poison',
          assumption: 'No poison duration remains.',
          evidenceClass: 'simulator_assumption',
          patches: [{ unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 0 }]
        },
        {
          id: 'one-turn',
          assumption: 'One poison turn remains.',
          evidenceClass: 'cross_source_inference',
          patches: [{ unitId: 'enemy', path: ['poisonTurns'], op: 'set', value: 1 }]
        }
      ]
    }]
  });
  const slash = {
    actionId: 'slash-enemy',
    actorId: 'actor',
    skill: { name: 'Slash' },
    targetId: 'enemy',
    kind: 'atk'
  };
  const incompleteResult = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet: incompleteHypothesisSet,
    actorId: 'actor',
    legalActions: [slash],
    candidateSetProvider() {
      return { legalActions: [slash], complete: true };
    }
  });
  assert.equal(incompleteResult.probabilitiesAssigned, false);
  assert.equal(incompleteResult.liveSubmissionAuthorized, false);
  assert.equal(incompleteResult.policy.qualifiedWorldCount, 0);
  assert.equal(incompleteResult.policy.abstainedWorldCount, 2);
  assert.equal(incompleteResult.policy.evaluatorQualification, null);
  assert.equal(incompleteResult.policy.actionResolverCount, 0);
  assert.equal(incompleteResult.policy.actionResolverProvenance, 'none');
  assert.ok(incompleteResult.worldPolicyEvaluations.every(row =>
    row.status === 'abstained_incomplete_mechanic_state'
      && row.selectionStatus === 'abstain_incomplete_mechanic_state'
      && row.evaluatorQualification == null
      && row.candidateScores.length === 1
      && row.candidateScores[0].rankingEligible === false
      && row.candidateScores[0].decisionScore == null
      && row.candidateScores[0].decisionBasis === 'incomplete_mechanic_state_abstention'));
  const withheldSlash = incompleteResult.ranking.rankedCandidates[0];
  assert.equal(withheldSlash.availability.presentWorldCount, 2);
  assert.equal(withheldSlash.status, 'outcome_unresolved');
  assert.ok(withheldSlash.availability.unresolvedOutcomeWorlds.every(row =>
    row.reasonCode === 'STRATEGY_CHAOS_MARK_STATE_INVALID'));
  assert.equal(incompleteResult.ranking.recommendation.status, 'withheld_unresolved_action_outcomes');
  assert.equal(incompleteResult.ranking.recommendation.candidateHandle, null);
}

// The adapter intentionally refuses probability models, legacy full-state
// evaluator callbacks, caller-supplied history hooks and stochastic search.
// Those require separate source, privacy and qualification contracts.
for (const unsupported of [
  { stateEvaluator() { return 1; } },
  { outcomeEvaluator: { id: 'unqualified', version: 'v0', evaluate() { return 0.5; } } },
  { actionValueModel: { kind: 'test' } },
  { valueContextProvider() { return null; } },
  { luckSamples: 512 }
]) {
  assert.throws(() => Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet,
    actorId: 'actor',
    legalActions,
    policyOptions: unsupported
  }), error => error.code === 'STRATEGIC_HYPOTHESIS_POLICY_OPTION_UNSUPPORTED');
}
let accessorCalled = false;
const accessorOptions = {};
Object.defineProperty(accessorOptions, 'stateEvaluator', {
  enumerable: true,
  get() {
    accessorCalled = true;
    throw new Error('policy option accessors must never run');
  }
});
assert.throws(() => Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
  hypothesisSet,
  actorId: 'actor',
  legalActions,
  policyOptions: accessorOptions
}), /enumerable own data properties only/);
assert.equal(accessorCalled, false);

// A source combatant Proxy can mutate the same-realm Array intrinsics while
// its descriptors are inspected. Material aggregation must remain identical
// after that trap, including duplicate-side elimination and terminal scoring.
{
  const roster = [
    materialUnit('winner-a', 'ally'),
    materialUnit('winner-b', 'ally', { hp: 45 }),
    materialUnit('eliminated-enemy', 'enemy', { hp: 0, alive: false })
  ];
  const expected = materialScore(roster);
  assert.equal(expected.terminal?.status, 'side_eliminated');
  assert.equal(expected.terminal?.winningSide, 'ally');

  const poisonedKeys = [Symbol.iterator, 'map', 'filter', 'reduce', '0', '1'];
  // Defining numeric properties on Array.prototype also grows its own length.
  // Deleting those properties does not shrink that length again, so preserve
  // and restore its exact descriptor after every injected index is removed.
  const originalArrayPrototypeLength = Object.getOwnPropertyDescriptor(Array.prototype, 'length');
  const originalDescriptors = [];
  for (let index = 0; index < poisonedKeys.length; index += 1) {
    originalDescriptors[index] = {
      key: poisonedKeys[index],
      descriptor: Object.getOwnPropertyDescriptor(Array.prototype, poisonedKeys[index])
    };
    if (poisonedKeys[index] !== '0' && poisonedKeys[index] !== '1') {
      assert.ok(originalDescriptors[index].descriptor,
        'the exact Array intrinsic descriptor must exist before poisoning');
    }
  }

  let poisonInstalled = false;
  let actual;
  const poisonedCombatant = new Proxy(roster[0], {
    getOwnPropertyDescriptor(target, field) {
      if (!poisonInstalled) {
        poisonInstalled = true;
        for (let index = 0; index < originalDescriptors.length; index += 1) {
          const original = originalDescriptors[index];
          Object.defineProperty(Array.prototype, original.key,
            original.key === '0' || original.key === '1'
              ? {
                get() {
                  throw new Error('material scoring must not invoke an inherited numeric getter');
                },
                set() {
                  throw new Error('material scoring must not invoke an inherited numeric setter');
                },
                enumerable: original.descriptor?.enumerable ?? false,
                configurable: true
              }
              : {
                value() {
                  throw new Error('material scoring must not use a caller-poisoned Array intrinsic');
                },
                writable: original.descriptor.writable,
                enumerable: original.descriptor.enumerable,
                configurable: original.descriptor.configurable
              });
        }
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    actual = materialScore([
      poisonedCombatant,
      roster[1],
      roster[2]
    ]);
  } finally {
    for (let index = 0; index < originalDescriptors.length; index += 1) {
      const original = originalDescriptors[index];
      if (original.descriptor) {
        Object.defineProperty(Array.prototype, original.key, original.descriptor);
      } else {
        delete Array.prototype[original.key];
      }
    }
    Object.defineProperty(Array.prototype, 'length', originalArrayPrototypeLength);
  }

  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'length'),
    originalArrayPrototypeLength, 'restore the exact original Array.prototype.length descriptor');
  assert.equal(poisonInstalled, true,
    'the source descriptor trap must poison the Array intrinsics during snapshot');
  for (let index = 0; index < originalDescriptors.length; index += 1) {
    const original = originalDescriptors[index];
    assert.deepEqual(
      Object.getOwnPropertyDescriptor(Array.prototype, original.key),
      original.descriptor,
      'restore the exact original Array intrinsic descriptor'
    );
  }
  assert.deepEqual(actual, expected,
    'post-snapshot scoring, duplicate-side detection and terminal winner selection must not depend on Array iterators or methods');
}

// Actor resolution is part of the weighted-scoring consumer path. A source
// combatant descriptor trap can poison Array.prototype.find during roster
// normalization; the subsequent actor lookup must stay on the own-data roster
// snapshot rather than re-entering the page's mutable Array methods.
{
  const originalFindDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'find');
  assert.ok(originalFindDescriptor && typeof originalFindDescriptor.value === 'function');
  let poisonInstalled = false;
  let decision;
  const actor = new Proxy(materialUnit('actor', 'ally'), {
    getOwnPropertyDescriptor(target, field) {
      if (!poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(Array.prototype, 'find', {
          value() {
            throw new Error('actor lookup must not use a caller-poisoned Array.prototype.find');
          },
          writable: originalFindDescriptor.writable,
          enumerable: originalFindDescriptor.enumerable,
          configurable: originalFindDescriptor.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    decision = StrategicPolicy.chooseStrategicMove({
      state: {
        combatants: [
          actor,
          materialUnit('enemy', 'enemy')
        ]
      },
      actorId: 'actor',
      legalActions: [{
        actorId: 'actor',
        skill: 'Slash',
        targetId: 'enemy',
        outcomeStatus: 'unresolved',
        outcomeReasonCode: 'TEST_MECHANICS_OUTCOME_UNRESOLVED',
        outcomeUnresolvedInputs: ['enemy.attackCore'],
        outcomeEvidence: 'The attack outcome is intentionally unresolved in this actor-lookup regression.'
      }],
      luckSamples: 0
    });
  } finally {
    Object.defineProperty(Array.prototype, 'find', originalFindDescriptor);
  }

  assert.equal(poisonInstalled, true,
    'the source combatant descriptor trap must poison Array.prototype.find during normalization');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Array.prototype, 'find'),
    originalFindDescriptor,
    'restore the exact original Array.prototype.find descriptor'
  );
  assert.equal(decision.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(decision.chosenAction, null);
  assert.equal(decision.perspective.actorId, 'actor',
    'actor identity must remain bound to the own-data roster snapshot after the trap');
}

// Numeric predicates are part of the scorer's trust boundary too. A caller
// descriptor trap must not be able to replace ambient Number helpers after
// module initialization and make Infinity or fractional status clocks valid.
{
  const originalFiniteDescriptor = Object.getOwnPropertyDescriptor(Number, 'isFinite');
  assert.ok(originalFiniteDescriptor && typeof originalFiniteDescriptor.value === 'function');
  let poisonInstalled = false;
  let failure = null;
  const source = materialUnit('material-ally', 'ally', {
    hp: Infinity,
    maxHP: Infinity
  });
  const poisoned = new Proxy(source, {
    getOwnPropertyDescriptor(target, field) {
      if (!poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(Number, 'isFinite', {
          value() { return true; },
          writable: originalFiniteDescriptor.writable,
          enumerable: originalFiniteDescriptor.enumerable,
          configurable: originalFiniteDescriptor.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    materialScore([
      poisoned,
      materialUnit('material-enemy', 'enemy')
    ]);
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Number, 'isFinite', originalFiniteDescriptor);
  }

  assert.equal(poisonInstalled, true,
    'the source descriptor trap must poison Number.isFinite after module initialization');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Number, 'isFinite'),
    originalFiniteDescriptor,
    'restore the exact original Number.isFinite descriptor'
  );
  assert.ok(failure, 'non-finite own HP inputs must not produce a material score');
  assert.equal(failure.field, 'maxHP');
  assert.equal(failure.materialInputCode, 'STRATEGY_MATERIAL_MAX_HP_STATE_INVALID');
  assert.equal(failure.reason, 'invalid_numeric_value');
}

{
  const originalSafeIntegerDescriptor = Object.getOwnPropertyDescriptor(Number, 'isSafeInteger');
  assert.ok(originalSafeIntegerDescriptor && typeof originalSafeIntegerDescriptor.value === 'function');
  let poisonInstalled = false;
  let failure = null;
  const source = materialUnit('material-ally', 'ally', { stunTurns: 1.5 });
  const poisoned = new Proxy(source, {
    getOwnPropertyDescriptor(target, field) {
      if (!poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(Number, 'isSafeInteger', {
          value() { return true; },
          writable: originalSafeIntegerDescriptor.writable,
          enumerable: originalSafeIntegerDescriptor.enumerable,
          configurable: originalSafeIntegerDescriptor.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    materialScore([
      poisoned,
      materialUnit('material-enemy', 'enemy', { stunTurns: 0 })
    ], { stunTurnPenalty: 0.1 });
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Number, 'isSafeInteger', originalSafeIntegerDescriptor);
  }

  assert.equal(poisonInstalled, true,
    'the source descriptor trap must poison Number.isSafeInteger after module initialization');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Number, 'isSafeInteger'),
    originalSafeIntegerDescriptor,
    'restore the exact original Number.isSafeInteger descriptor'
  );
  assert.ok(failure, 'fractional weighted Stun clocks must not produce a material score');
  assert.equal(failure.field, 'stunTurns');
  assert.equal(failure.code, 'STRATEGY_STUN_STATUS_STATE_INVALID');
  assert.equal(failure.reason, 'invalid_safe_integer');
}

// Bound the own-data roster-container snapshot before allocating from an
// untrusted length descriptor. The evaluator and policy roster paths share
// the same finite combatant-domain ceiling.
assert.throws(() => StrategicPolicy.chooseStrategicMove({
  state: { combatants: new Array(101) },
  actorId: 'actor',
  legalActions: []
}), /between 2 and 100 combatants/);

// The Native resolver path must consume the validated roster snapshot returned
// by normalizeRoster(). A Proxy on the resolver's afterState array poisons
// Array.prototype.map and Map's identity lookup methods during snapshotting.
// Resolver validation and unit-delta construction must use indexed own-data
// lookups rather than Map lookups keyed by caller combatant IDs.
{
  const originalMapDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'map');
  const originalMapSetDescriptor = Object.getOwnPropertyDescriptor(Map.prototype, 'set');
  const originalMapGetDescriptor = Object.getOwnPropertyDescriptor(Map.prototype, 'get');
  const resolverRows = new WeakSet();
  let poisonInstalled = false;
  let resolverRosterMapAttempted = false;
  let identityMapSetAttempted = false;
  let identityMapGetAttempted = false;
  let decision;

  const resolverAfterState = ({ state, action }) => {
    const afterState = structuredClone(state);
    const target = afterState.find(unit => String(unit.id) === String(action.targetId));
    assert.ok(target);
    target.hp = Math.min(target.maxHP, target.hp + 10);
    target.alive = target.hp > 0;
    for (let index = 0; index < afterState.length; index += 1) {
      resolverRows.add(afterState[index]);
    }
    return {
      afterState: new Proxy(afterState, {
        getOwnPropertyDescriptor(targetRoster, field) {
          if (!poisonInstalled) {
            poisonInstalled = true;
            Object.defineProperty(Array.prototype, 'map', {
              value(callback, thisArg) {
                const first = this && this.length > 0 ? this[0] : null;
                if (first && resolverRows.has(first)) {
                  resolverRosterMapAttempted = true;
                  throw new Error('resolver validation and delta projection must not map a caller-owned roster');
                }
                return Reflect.apply(originalMapDescriptor.value, this, [callback, thisArg]);
              },
              writable: originalMapDescriptor.writable,
              enumerable: originalMapDescriptor.enumerable,
              configurable: originalMapDescriptor.configurable
            });
            Object.defineProperty(Map.prototype, 'set', {
              value(key, value) {
                if (key === 'actor' || key === 'enemy') {
                  identityMapSetAttempted = true;
                  throw new Error('resolver validation must not populate an identity Map from caller state');
                }
                return Reflect.apply(originalMapSetDescriptor.value, this, [key, value]);
              },
              writable: originalMapSetDescriptor.writable,
              enumerable: originalMapSetDescriptor.enumerable,
              configurable: originalMapSetDescriptor.configurable
            });
            Object.defineProperty(Map.prototype, 'get', {
              value(key) {
                if (key === 'actor' || key === 'enemy') {
                  identityMapGetAttempted = true;
                  throw new Error('resolver validation must not look up caller state through a mutable identity Map');
                }
                return Reflect.apply(originalMapGetDescriptor.value, this, [key]);
              },
              writable: originalMapGetDescriptor.writable,
              enumerable: originalMapGetDescriptor.enumerable,
              configurable: originalMapGetDescriptor.configurable
            });
          }
          return Reflect.getOwnPropertyDescriptor(targetRoster, field);
        }
      })
    };
  };

  try {
    decision = StrategicPolicy.chooseStrategicMove({
      state: {
        combatants: [
          materialUnit('actor', 'ally', { hp: 40 }),
          materialUnit('enemy', 'enemy', { hp: 90 })
        ]
      },
      actorId: 'actor',
      legalActions: [{
        actorId: 'actor',
        skill: 'Heal',
        targetId: 'actor'
      }],
      actionResolvers: { Heal: resolverAfterState },
      luckSamples: 0
    });
  } finally {
    Object.defineProperty(Array.prototype, 'map', originalMapDescriptor);
    Object.defineProperty(Map.prototype, 'set', originalMapSetDescriptor);
    Object.defineProperty(Map.prototype, 'get', originalMapGetDescriptor);
  }

  assert.equal(poisonInstalled, true,
    'the resolver afterState descriptor trap must poison same-realm collection methods');
  assert.equal(resolverRosterMapAttempted, false,
    'post-validation delta projection must not map a resolver combatant roster');
  assert.equal(identityMapSetAttempted, false,
    'resolver validation must not rely on Map.prototype.set for caller combatant IDs');
  assert.equal(identityMapGetAttempted, false,
    'resolver validation must not rely on Map.prototype.get for caller combatant IDs');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'map'), originalMapDescriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Map.prototype, 'set'), originalMapSetDescriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Map.prototype, 'get'), originalMapGetDescriptor);
  assert.equal(decision.selectionStatus, 'ranked');
  assert.equal(decision.chosenAction?.skill, 'Heal');
  assert.ok(decision.rankedActions[0].deterministic.utilityAfter
    > decision.rankedActions[0].deterministic.utilityBefore,
    'the validated resolver snapshot must preserve the actual material improvement');
}

// Own-data descriptor membership must not depend on Function.prototype.call
// after an untrusted Proxy trap. Reflect.apply is captured with the descriptor
// intrinsics so a hostile page cannot replace the invocation primitive.
{
  const roster = [
    materialUnit('call-poison-ally', 'ally', { hp: 70 }),
    materialUnit('call-poison-enemy', 'enemy', { hp: 80 })
  ];
  const expected = materialScore(roster);
  const originalCallDescriptor = Object.getOwnPropertyDescriptor(Function.prototype, 'call');
  assert.ok(originalCallDescriptor && typeof originalCallDescriptor.value === 'function');
  let poisonInstalled = false;
  let actual;
  const poisonedCombatant = new Proxy(roster[0], {
    getOwnPropertyDescriptor(target, field) {
      if (!poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(Function.prototype, 'call', {
          value() {
            throw new Error('material own-data checks must not use a caller-poisoned Function.prototype.call');
          },
          writable: originalCallDescriptor.writable,
          enumerable: originalCallDescriptor.enumerable,
          configurable: originalCallDescriptor.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    actual = materialScore([poisonedCombatant, roster[1]]);
  } finally {
    Object.defineProperty(Function.prototype, 'call', originalCallDescriptor);
  }

  assert.equal(poisonInstalled, true,
    'the source descriptor trap must poison Function.prototype.call during material snapshotting');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Function.prototype, 'call'),
    originalCallDescriptor,
    'restore the exact original Function.prototype.call descriptor'
  );
  assert.deepEqual(actual, expected,
    'material scoring must preserve the baseline score while Function.prototype.call is poisoned');
}

// Roster identity and side-completeness checks run after combatant own
// descriptor traps. They must not trust mutable Set.prototype membership or
// insertion methods to enforce duplicate-ID rejection.
{
  const originalHasDescriptor = Object.getOwnPropertyDescriptor(Set.prototype, 'has');
  const originalAddDescriptor = Object.getOwnPropertyDescriptor(Set.prototype, 'add');
  assert.ok(originalHasDescriptor && originalAddDescriptor);
  let poisonInstalled = false;
  let failure = null;
  const first = new Proxy(materialUnit('duplicate-actor', 'ally'), {
    getOwnPropertyDescriptor(target, field) {
      if (!poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(Set.prototype, 'has', {
          value() { throw new Error('roster validation must not use caller-poisoned Set.prototype.has'); },
          writable: originalHasDescriptor.writable,
          enumerable: originalHasDescriptor.enumerable,
          configurable: originalHasDescriptor.configurable
        });
        Object.defineProperty(Set.prototype, 'add', {
          value() { throw new Error('roster validation must not use caller-poisoned Set.prototype.add'); },
          writable: originalAddDescriptor.writable,
          enumerable: originalAddDescriptor.enumerable,
          configurable: originalAddDescriptor.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    StrategicPolicy.chooseStrategicMove({
      state: {
        combatants: [
          first,
          materialUnit('duplicate-actor', 'enemy')
        ]
      },
      actorId: 'duplicate-actor',
      legalActions: []
    });
  } catch (error) {
    failure = error;
  } finally {
    Object.defineProperty(Set.prototype, 'has', originalHasDescriptor);
    Object.defineProperty(Set.prototype, 'add', originalAddDescriptor);
  }

  assert.equal(poisonInstalled, true,
    'the source combatant descriptor trap must poison Set methods during roster validation');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Set.prototype, 'has'), originalHasDescriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Set.prototype, 'add'), originalAddDescriptor);
  assert.ok(failure);
  assert.match(failure.message, /duplicate combatant id: duplicate-actor/,
    'duplicate identity must be detected using the own-data roster snapshot, not a mutable Set');
}

// Root candidate ranking follows combatant own-data validation. A roster
// descriptor trap can poison Array methods before chooseStrategicMove reaches
// legal-action normalization, scoreable-candidate partitioning, report sort,
// and selection blockers. Those operations must use the module-captured
// intrinsics so the caller cannot suppress or reorder candidate outcomes.
{
  const names = ['map', 'filter', 'sort', 'some', 'find', 'every'];
  const originals = {};
  for (let index = 0; index < names.length; index += 1) {
    originals[names[index]] = Object.getOwnPropertyDescriptor(Array.prototype, names[index]);
    assert.ok(originals[names[index]]);
  }
  const originalIsArray = Object.getOwnPropertyDescriptor(Array, 'isArray');
  assert.ok(originalIsArray && typeof originalIsArray.value === 'function');
  let poisonInstalled = false;
  let decision;
  const actor = new Proxy(materialUnit('policy-poison-actor', 'ally'), {
    getOwnPropertyDescriptor(target, field) {
      if (!poisonInstalled) {
        poisonInstalled = true;
        for (let index = 0; index < names.length; index += 1) {
          const name = names[index];
          Object.defineProperty(Array.prototype, name, {
            value() { throw new Error('root candidate ranking must not use caller-poisoned Array.prototype.' + name); },
            writable: originals[name].writable,
            enumerable: originals[name].enumerable,
            configurable: originals[name].configurable
          });
        }
        Object.defineProperty(Array, 'isArray', {
          value() { throw new Error('root candidate ranking must not use caller-poisoned Array.isArray'); },
          writable: originalIsArray.writable,
          enumerable: originalIsArray.enumerable,
          configurable: originalIsArray.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    decision = StrategicPolicy.chooseStrategicMove({
      state: {
        combatants: [
          actor,
          materialUnit('policy-poison-enemy', 'enemy')
        ]
      },
      actorId: 'policy-poison-actor',
      legalActions: [{
        actorId: 'policy-poison-actor',
        skill: 'Slash',
        targetId: 'policy-poison-enemy',
        targetIds: ['policy-poison-enemy'],
        outcomeStatus: 'unresolved',
        outcomeReasonCode: 'TEST_ROOT_MECHANICS_OUTCOME_UNRESOLVED',
        outcomeUnresolvedInputs: ['enemy.attackCore'],
        outcomeEvidence: 'The attack is intentionally unscorable in this root-ranking integrity regression.'
      }],
      luckSamples: 0
    });
  } finally {
    for (let index = 0; index < names.length; index += 1) {
      const name = names[index];
      Object.defineProperty(Array.prototype, name, originals[name]);
    }
    Object.defineProperty(Array, 'isArray', originalIsArray);
  }

  assert.equal(poisonInstalled, true,
    'the combatant descriptor trap must poison the root-ranking Array methods');
  for (let index = 0; index < names.length; index += 1) {
    const name = names[index];
    assert.deepEqual(
      Object.getOwnPropertyDescriptor(Array.prototype, name),
      originals[name],
      'restore the exact original Array.prototype.' + name + ' descriptor'
    );
  }
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array, 'isArray'), originalIsArray,
    'restore the exact original Array.isArray descriptor');
  assert.equal(decision.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(decision.chosenAction, null);
  assert.equal(decision.selectionBlockers.length, 1);
  assert.equal(decision.selectionBlockers[0].reasonCode, 'TEST_ROOT_MECHANICS_OUTCOME_UNRESOLVED',
    'poisoned candidate ranking must not erase the required mechanics abstention');
}

// The unresolved-outcome gate must preserve its no-choice disposition after
// source roster traps poison Set methods, the Array iterator and slice(). The
// evidence list is snapshotted as dense own data and checked by indexed
// comparison, then copied without consulting mutable Array methods.
{
  const originalAddDescriptor = Object.getOwnPropertyDescriptor(Set.prototype, 'add');
  const originalHasDescriptor = Object.getOwnPropertyDescriptor(Set.prototype, 'has');
  const originalSliceDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, 'slice');
  const originalIteratorDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
  let poisonInstalled = false;
  let decision;
  const actor = new Proxy(materialUnit('actor', 'ally'), {
    getOwnPropertyDescriptor(target, field) {
      if (!poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(Set.prototype, 'add', {
          value() {
            throw new Error('unresolved candidate validation must not use caller-poisoned Set.prototype.add');
          },
          writable: originalAddDescriptor.writable,
          enumerable: originalAddDescriptor.enumerable,
          configurable: originalAddDescriptor.configurable
        });
        Object.defineProperty(Set.prototype, 'has', {
          value() {
            throw new Error('unresolved candidate validation must not use caller-poisoned Set.prototype.has');
          },
          writable: originalHasDescriptor.writable,
          enumerable: originalHasDescriptor.enumerable,
          configurable: originalHasDescriptor.configurable
        });
        Object.defineProperty(Array.prototype, 'slice', {
          value() {
            throw new Error('unresolved candidate evidence must not use caller-poisoned Array.prototype.slice');
          },
          writable: originalSliceDescriptor.writable,
          enumerable: originalSliceDescriptor.enumerable,
          configurable: originalSliceDescriptor.configurable
        });
        Object.defineProperty(Array.prototype, Symbol.iterator, {
          value() {
            throw new Error('unresolved candidate evidence must not use caller-poisoned Array iterator');
          },
          writable: originalIteratorDescriptor.writable,
          enumerable: originalIteratorDescriptor.enumerable,
          configurable: originalIteratorDescriptor.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    decision = StrategicPolicy.chooseStrategicMove({
      state: {
        combatants: [
          actor,
          materialUnit('enemy', 'enemy')
        ]
      },
      actorId: 'actor',
      legalActions: [{
        actorId: 'actor',
        skill: 'Slash',
        targetId: 'enemy',
        outcomeStatus: 'unresolved',
        outcomeReasonCode: 'TEST_MECHANICS_OUTCOME_UNRESOLVED',
        outcomeUnresolvedInputs: ['enemy.attackCore', 'enemy.currentDamageReduction'],
        outcomeEvidence: 'The current source does not establish the enemy attack formula inputs.'
      }]
    });
  } finally {
    Object.defineProperty(Set.prototype, 'add', originalAddDescriptor);
    Object.defineProperty(Set.prototype, 'has', originalHasDescriptor);
    Object.defineProperty(Array.prototype, 'slice', originalSliceDescriptor);
    Object.defineProperty(Array.prototype, Symbol.iterator, originalIteratorDescriptor);
  }

  assert.equal(poisonInstalled, true,
    'the combatant own-data descriptor trap must poison Set/Array methods before action validation');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Set.prototype, 'add'), originalAddDescriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Set.prototype, 'has'), originalHasDescriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'slice'), originalSliceDescriptor);
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator), originalIteratorDescriptor);
  assert.equal(decision.selectionStatus, 'abstain_unresolved_action_outcomes');
  assert.equal(decision.chosenAction, null);
  assert.equal(decision.selectionBlockers.length, 1);
  assert.deepEqual(decision.selectionBlockers[0].unresolvedInputs, [
    'enemy.attackCore', 'enemy.currentDamageReduction'
  ]);

  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: {
      combatants: [
        materialUnit('actor', 'ally'),
        materialUnit('enemy', 'enemy')
      ]
    },
    actorId: 'actor',
    legalActions: [{
      actorId: 'actor',
      skill: 'Slash',
      targetId: 'enemy',
      outcomeStatus: 'unresolved',
      outcomeReasonCode: 'TEST_DUPLICATE_MECHANICS_INPUTS',
      outcomeUnresolvedInputs: ['enemy.attackCore', 'enemy.attackCore'],
      outcomeEvidence: 'Duplicate unresolved input identity must be rejected.'
    }]
  }), /complete unresolved-outcome reason, input list and evidence/);
}

// Scheduled multi-ply continuation consumes callback-supplied legal-action
// arrays after the root combatant snapshot has run caller Proxy traps. Keep
// that extended Engine decision path on the same captured/own-data boundary
// as one-ply candidate ranking.
{
  const originalMap = Object.getOwnPropertyDescriptor(Array.prototype, 'map');
  const originalIterator = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
  assert.ok(originalMap && typeof originalMap.value === 'function');
  assert.ok(originalIterator && typeof originalIterator.value === 'function');
  let poisonInstalled = false;
  let resolverReceivedDetachedCombatants = false;
  let turnProviderCalls = 0;
  let advanceStateCalls = 0;
  let decision;

  const rosterBacking = [
    materialUnit('scheduled-actor', 'ally'),
    materialUnit('scheduled-enemy', 'enemy')
  ];
  const hostileRoster = new Proxy(rosterBacking, {
    getOwnPropertyDescriptor(target, field) {
      if (field === '0' && !poisonInstalled) {
        poisonInstalled = true;
        Object.defineProperty(Array.prototype, 'map', {
          value() { throw new Error('scheduled Engine search must not use live Array.prototype.map after roster snapshot'); },
          writable: originalMap.writable,
          enumerable: originalMap.enumerable,
          configurable: originalMap.configurable
        });
        Object.defineProperty(Array.prototype, Symbol.iterator, {
          value() { throw new Error('scheduled Engine search must not consume caller-poisoned Array iterators'); },
          writable: originalIterator.writable,
          enumerable: originalIterator.enumerable,
          configurable: originalIterator.configurable
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });

  try {
    decision = StrategicPolicy.chooseStrategicMove({
      state: {
        combatants: hostileRoster
      },
      actorId: 'scheduled-actor',
      legalActions: [{
        actorId: 'scheduled-actor',
        skill: 'Heal',
        targetId: 'scheduled-actor'
      }],
      actionResolvers: {
        Heal({ state }) {
          assert.equal(Object.getPrototypeOf(state[0]), Object.prototype,
            'Engine resolver input must contain a plain combatant record');
          assert.notEqual(state[0], rosterBacking[0],
            'Engine resolver input must not retain the caller-owned roster combatant reference');
          resolverReceivedDetachedCombatants = true;
          return { afterState: state };
        }
      },
      turnProvider() {
        turnProviderCalls += 1;
        return {
          actorId: 'scheduled-enemy',
          legalActions: [{
            actorId: 'scheduled-enemy',
            skill: 'Heal',
            targetId: 'scheduled-enemy'
          }]
        };
      },
      advanceState(state) {
        advanceStateCalls += 1;
        return { afterState: state, events: [] };
      },
      maxPlies: 2,
      nodeBudget: 20,
      luckSamples: 0
    });
  } finally {
    Object.defineProperty(Array.prototype, 'map', originalMap);
    Object.defineProperty(Array.prototype, Symbol.iterator, originalIterator);
  }

  assert.equal(poisonInstalled, true,
    'the root combatant descriptor trap must poison Array map/iterator before scheduled continuation');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, 'map'), originalMap,
    'restore the exact original Array.prototype.map descriptor');
  assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator), originalIterator,
    'restore the exact original Array iterator descriptor');
  assert.equal(resolverReceivedDetachedCombatants, true,
    'the Engine resolver must receive detached own-data combatant records');
  assert.equal(turnProviderCalls, 1,
    'the supplied scheduler must provide one next-actor candidate set');
  assert.equal(advanceStateCalls, 2,
    'both root and reply action transitions must reach the supplied scheduler');
  assert.equal(decision.selectionStatus, 'ranked');
  assert.equal(decision.chosenAction?.skill, 'Heal');
  assert.equal(decision.rankedActions.length, 1);
  assert.equal(decision.rankedActions[0].search.status, 'deterministic_minimax_with_caller_scheduler',
    'the multi-ply Engine continuation must complete rather than silently falling back to one-ply scoring');
  assert.equal(decision.rankedActions[0].search.nodes, 1,
    'the scheduled reply candidate must count as an evaluated Engine search node');
}



// Native token settlement assumptions must reach the maintained real policy
// consumer, preserve the root action/affordability proof, and settle only the
// detached Engine world. All alternatives remain unweighted and unauthorized.
{
  const tokenActor = SourceEffects.makeCombatant({
    id: 'token-phase-actor', side: 'ally', class: 'Paladin',
    hp: 80, maxHP: 100, shield: 0, tokens: 20, tokensMax: 40,
    chaosMarks: 0, petDefenseRaw: 0, attackCore: 10,
    attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
    petAttackContribution: 0, petDefenseContribution: 0,
    critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
    retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100,
    poisonTurns: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  });
  const tokenAlly = SourceEffects.makeCombatant({
    id: 'token-phase-ally', side: 'ally', class: 'Warrior',
    hp: 100, maxHP: 100, shield: 0, tokens: 0, tokensMax: 40,
    chaosMarks: 0, petDefenseRaw: 0, attackCore: 5,
    attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
    petAttackContribution: 0, petDefenseContribution: 0,
    critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
    retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100,
    poisonTurns: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  });
  const tokenEnemy = SourceEffects.makeCombatant({
    id: 'token-phase-enemy', side: 'enemy', class: 'Rogue',
    hp: 100, maxHP: 100, shield: 0, tokens: 0, tokensMax: 40,
    chaosMarks: 0, petDefenseRaw: 0, attackCore: 5,
    attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
    petAttackContribution: 0, petDefenseContribution: 0,
    critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
    retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100,
    poisonTurns: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  });
  tokenActor.tokens = 38;
  const tokenBaseline = [tokenActor, tokenAlly, tokenEnemy];
  const tokenBaselineBefore = structuredClone(tokenBaseline);
  const tokenSkill = getSkill('Heal');
  assert.equal(tokenSkill.kind, 'heal');
  assert.equal(tokenSkill.cost, skillBook().skills.Heal.cost);
  assert.ok(Number.isSafeInteger(tokenSkill.cost) && tokenSkill.cost > 0);

  const tokenAction = {
    actionId: 'same-token-transition-candidate',
    actorId: tokenActor.id,
    targetId: tokenAlly.id,
    skill: tokenSkill,
    kind: tokenSkill.kind,
    tokenTransition: {
      cost: tokenSkill.cost,
      // This simulator fixture carries a candidate-declared gain so the
      // declared-gain world is distinct from both no-gain and cost-refund.
      gain: tokenSkill.cost + 5,
      max: tokenActor.tokensMax,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  };
  const tokenCandidateExecutionIdentity = LiveHypothesis.candidateExecutionIdentity(tokenAction);
  const secondTokenSkill = getSkill('Revive');
  assert.equal(secondTokenSkill.kind, 'revive');
  assert.equal(secondTokenSkill.cost, skillBook().skills.Revive.cost);
  const secondTokenAction = {
    actionId: 'same-actor-second-token-transition-candidate',
    actorId: tokenActor.id,
    targetId: tokenAlly.id,
    skill: secondTokenSkill,
    kind: secondTokenSkill.kind,
    tokenTransition: {
      cost: secondTokenSkill.cost,
      gain: 0,
      max: tokenActor.tokensMax,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  };
  const tokenPolicies = [
    {
      id: 'r244-baseline-before-action-no-gain',
      policy: { actorId: tokenActor.id, candidateExecutionIdentity: tokenCandidateExecutionIdentity,
        canonicalCost: tokenSkill.cost, costMode: 'canonical', costPhase: 'before_action',
        gainMode: 'none', gainOnlyIfActorAlive: true }
    },
    {
      id: 'canonical-cost-after-action',
      policy: { actorId: tokenActor.id, candidateExecutionIdentity: tokenCandidateExecutionIdentity,
        canonicalCost: tokenSkill.cost, costMode: 'canonical', costPhase: 'after_action', gainMode: 'none', gainOnlyIfActorAlive: true }
    },
    {
      id: 'eligible-free-proc-no-debit',
      policy: { actorId: tokenActor.id, candidateExecutionIdentity: tokenCandidateExecutionIdentity,
        canonicalCost: tokenSkill.cost, costMode: 'free_proc', costPhase: 'before_action', gainMode: 'none', gainOnlyIfActorAlive: true }
    },
    {
      id: 'eligible-declared-gain-only-if-actor-alive',
      policy: { actorId: tokenActor.id, candidateExecutionIdentity: tokenCandidateExecutionIdentity,
        canonicalCost: tokenSkill.cost, costMode: 'canonical', costPhase: 'before_action', gainMode: 'declared_gain', gainOnlyIfActorAlive: true }
    },
    {
      id: 'full-cost-refund-only-if-actor-alive',
      policy: { actorId: tokenActor.id, candidateExecutionIdentity: tokenCandidateExecutionIdentity,
        canonicalCost: tokenSkill.cost, costMode: 'canonical', costPhase: 'before_action', gainMode: 'refund_cost', gainOnlyIfActorAlive: true }
    },
    {
      id: 'full-cost-refund-even-if-actor-dies',
      policy: { actorId: tokenActor.id, candidateExecutionIdentity: tokenCandidateExecutionIdentity,
        canonicalCost: tokenSkill.cost, costMode: 'canonical', costPhase: 'before_action', gainMode: 'refund_cost', gainOnlyIfActorAlive: false }
    }
  ];
  const tokenHypotheses = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 82505,
    turnNo: 4,
    actorId: tokenActor.id,
    baselineState: tokenBaseline,
    sourceCursor: {
      sinceLogId: 40,
      lastLogId: 41,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'native-token-settlement',
      rationale: 'Same-response actor balance/cap is observed, but debit chronology and refund/free-proc/death settlement remain unproven.',
      evidenceRefs: ['live-response:82505:log:41:actor:token-phase-actor:token-ledger'],
      options: tokenPolicies.map(row => ({
        id: row.id,
        assumption: 'Simulator-only Native token settlement alternative.',
        evidenceClass: 'simulator_assumption',
        confidenceBand: 'unrated',
        evidenceRefs: ['live-response:82505:log:41:actor:token-phase-actor:token-ledger'],
        patches: [],
        engineAssumptions: { tokenTransitionPolicy: row.policy }
      }))
    }]
  });
  const resolverBalances = [];
  const tokenActionResolvers = {
    Heal({ state, actor }) {
      resolverBalances.push({ skill: 'Heal', tokens: actor.tokens });
      return { afterState: structuredClone(state), events: [], uncertainty: [] };
    },
    Revive({ state, actor }) {
      resolverBalances.push({ skill: 'Revive', tokens: actor.tokens });
      return { afterState: structuredClone(state), events: [], uncertainty: [] };
    }
  };
  const candidateWorlds = [];
  const trustedTokenScenarios = [];
  const tokenResult = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet: tokenHypotheses,
    actorId: tokenActor.id,
    legalActions: [tokenAction, secondTokenAction],
    candidateSetProvider({ initialState, scenario, baselineLegalActions }) {
      trustedTokenScenarios.push(scenario);
      const tokenTrace = scenario.hypothesisTrace.find(row =>
        row.engineAssumptions && row.engineAssumptions.tokenTransitionPolicy);
      assert.ok(tokenTrace, 'each candidate world receives its own trusted token-settlement trace');
      const tokenPolicy = tokenTrace.engineAssumptions.tokenTransitionPolicy;
      assert.equal(tokenPolicy.actorId, tokenActor.id);
      assert.equal(tokenPolicy.candidateExecutionIdentity, tokenCandidateExecutionIdentity);
      assert.equal(tokenPolicy.canonicalCost, tokenSkill.cost);
      const sourceActor = initialState.find(unit => String(unit.id) === String(tokenActor.id));
      const admittedActions = sourceActor
        ? baselineLegalActions.filter(action =>
            sourceActor.tokens >= action.tokenTransition.cost)
        : [];
      candidateWorlds.push({
        gainMode: tokenPolicy.gainMode,
        candidateExecutionIdentity: tokenPolicy.candidateExecutionIdentity,
        admitted: admittedActions.length === baselineLegalActions.length
      });
      // Re-derive both current candidate sets from this world's observed
      // balance. A free-proc assumption for Heal cannot admit unaffordable Revive.
      return { legalActions: admittedActions, complete: true };
    },
    policyOptions: { actionResolvers: tokenActionResolvers }
  });
  assert.deepEqual(tokenResult.worldPolicyEvaluations.map(row => row.status),
    ['scored', 'scored', 'scored', 'scored', 'scored', 'scored'],
    'each typed token policy must reach the real consumer Engine resolver');
  assert.deepEqual(resolverBalances.filter(row => row.skill === 'Heal').map(row => row.tokens), [
    tokenActor.tokens - tokenSkill.cost,
    tokenActor.tokens,
    tokenActor.tokens,
    tokenActor.tokens - tokenSkill.cost,
    tokenActor.tokens - tokenSkill.cost,
    tokenActor.tokens - tokenSkill.cost
  ], 'candidate-bound settlement alternatives change only the exact Heal candidate');
  assert.deepEqual(resolverBalances.filter(row => row.skill === 'Revive').map(row => row.tokens),
    Array(6).fill(tokenActor.tokens - secondTokenSkill.cost),
    'the other token-bearing skill retains its canonical resolver balance in every Heal hypothesis world');
  assert.equal(tokenResult.worldPolicyEvaluations.length, 6,
    'the consumer returns one evaluation row for each token settlement world');
  assert.equal(tokenResult.ranking.candidateSetCoverage.complete, true);
  assert.deepEqual(candidateWorlds.map(row => row.gainMode),
    tokenPolicies.map(row => row.policy.gainMode),
    'the per-world candidate provider receives each token assumption before deriving availability');
  assert.ok(candidateWorlds.every(row =>
    row.candidateExecutionIdentity === tokenCandidateExecutionIdentity),
  'each settlement scenario is scoped to the exact Heal candidate rather than the actor-wide token ledger');
  assert.ok(candidateWorlds.every(row => row.admitted),
    'all six worlds preserve the candidate because the observed balance covers its canonical cost');
  assert.equal(tokenResult.probabilitiesAssigned, false);
  assert.equal(tokenResult.liveSubmissionAuthorized, false);
  assert.deepEqual(tokenBaseline, tokenBaselineBefore,
    'hypothesis policy scoring must not mutate observed balances or the original Native receipt');

  // Token-settlement worlds are scoped to the controlled actor that issued
  // them. A teammate/opponent continuation keeps its own canonical ledger.
  const otherActorBaseline = structuredClone(tokenBaseline);
  const otherActor = otherActorBaseline.find(unit => unit.id === tokenEnemy.id);
  otherActor.tokens = 38;
  const otherActorAction = {
    ...tokenAction,
    actionId: 'other-actor-token-transition',
    actorId: otherActor.id,
    targetId: otherActor.id,
    tokenTransition: {
      ...tokenAction.tokenTransition,
      gain: 0
    }
  };
  const otherActorDecision = StrategicPolicy.chooseStrategicMove({
    state: { combatants: otherActorBaseline },
    actorId: otherActor.id,
    legalActions: [otherActorAction],
    actionResolvers: tokenActionResolvers,
    luckSamples: 0,
    hypothesisScenario: trustedTokenScenarios[2]
  });
  const otherActorTransition = otherActorDecision.rankedActions[0].deterministic.tokenTransition;
  assert.equal(otherActorTransition.cost, tokenSkill.cost,
    'the controlled actor free-proc hypothesis must not waive another actor\'s canonical debit');
  assert.equal(otherActorTransition.after, 38 - tokenSkill.cost,
    'another actor\'s token ledger remains on its own canonical settlement');

  // Exercise the transition result itself with an action resolver that kills
  // the actor: an alive-gated refund is suppressed, while the distinct
  // death-independent refund alternative is explicit and bounded by the cap.
  const deadActorResolver = {
    Heal({ state, actor }) {
      const afterState = structuredClone(state);
      const afterActor = afterState.find(unit => unit.id === actor.id);
      afterActor.hp = 0;
      afterActor.alive = false;
      return { afterState, events: [], uncertainty: [] };
    }
  };
  assert.equal(trustedTokenScenarios.length, tokenPolicies.length,
    'the consumer callback must expose one exact scorer-issued scenario per token policy');
  const settled = trustedTokenScenarios.map(scenario => {
    const decision = StrategicPolicy.chooseStrategicMove({
      state: { combatants: tokenBaseline },
      actorId: tokenActor.id,
      legalActions: [tokenAction],
      actionResolvers: deadActorResolver,
      luckSamples: 0,
      hypothesisScenario: scenario
    });
    return decision.rankedActions[0].deterministic.tokenTransition;
  });
  assert.deepEqual(settled.map(row => row.cost), [
    tokenSkill.cost, tokenSkill.cost, 0, tokenSkill.cost, tokenSkill.cost, tokenSkill.cost
  ]);
  assert.deepEqual(settled.map(row => row.after), [
    tokenActor.tokens - tokenSkill.cost,
    tokenActor.tokens - tokenSkill.cost,
    tokenActor.tokens,
    tokenActor.tokens - tokenSkill.cost,
    tokenActor.tokens - tokenSkill.cost,
    tokenActor.tokens
  ], 'the dead-actor settlement ledger distinguishes declared gain, no refund, gated refund and death-independent refund');
  assert.deepEqual(settled.map(row => row.gainAllowed), [false, false, false, false, false, true],
    'gainAllowed records the actor-alive gate even when a world requests no gain, matching NativeTransition.applyTokenGain');

  const survivingDeclaredGain = StrategicPolicy.chooseStrategicMove({
    state: { combatants: tokenBaseline },
    actorId: tokenActor.id,
    legalActions: [tokenAction],
    actionResolvers: tokenActionResolvers,
    luckSamples: 0,
    hypothesisScenario: trustedTokenScenarios[3]
  }).rankedActions[0].deterministic.tokenTransition;
  assert.equal(survivingDeclaredGain.requestedGain, tokenSkill.cost + 5);
  assert.equal(survivingDeclaredGain.gainAllowed, true);
  assert.equal(survivingDeclaredGain.after, tokenActor.tokensMax,
    'the declared-gain world uses the exact candidate amount and caps it at the observed Native maximum');
  assert.equal(survivingDeclaredGain.overflow, 3);

  // A scenario token policy belongs to the single root candidate it describes.
  // The same actor may choose the same skill again in a later reply; that
  // continuation must use its own canonical transition, not inherit the root's
  // after-action phase or refund/free-proc alternative.
  {
    const continuationResolverBalances = [];
    const continuationDecision = StrategicPolicy.chooseStrategicMove({
      state: { combatants: tokenBaseline },
      actorId: tokenActor.id,
      legalActions: [tokenAction],
      actionResolvers: {
        Heal({ state, actor }) {
          continuationResolverBalances.push(actor.tokens);
          return { afterState: structuredClone(state), events: [], uncertainty: [] };
        }
      },
      luckSamples: 0,
      replyActorIds: [tokenActor.id],
      legalActionsProvider() {
        return [tokenAction];
      },
      hypothesisScenario: trustedTokenScenarios[1]
    });
    assert.deepEqual(continuationResolverBalances, [
      tokenActor.tokens,
      tokenActor.tokens - tokenSkill.cost * 2
    ],
    'the root uses its after-action hypothesis, but a repeated continuation action uses the canonical before-action debit');
    assert.equal(continuationDecision.rankedActions[0].search.status, 'deterministic_reply_search');
    assert.equal(continuationDecision.rankedActions[0].search.nodes, 1,
      'the exact same candidate is evaluated once as a later reply under its own canonical transition');

    const scheduledResolverBalances = [];
    const scheduledDecision = StrategicPolicy.chooseStrategicMove({
      state: { combatants: tokenBaseline },
      actorId: tokenActor.id,
      legalActions: [tokenAction],
      actionResolvers: {
        Heal({ state, actor }) {
          scheduledResolverBalances.push(actor.tokens);
          return { afterState: structuredClone(state), events: [], uncertainty: [] };
        }
      },
      luckSamples: 0,
      maxPlies: 2,
      turnProvider() {
        return { actorId: tokenActor.id, legalActions: [tokenAction] };
      },
      advanceState(roster) {
        return { afterState: roster, events: [] };
      },
      hypothesisScenario: trustedTokenScenarios[1]
    });
    assert.deepEqual(scheduledResolverBalances, [
      tokenActor.tokens,
      tokenActor.tokens - tokenSkill.cost * 2
    ],
    'scheduled continuations also apply only their own canonical token transition after a root-only hypothesis');
    assert.equal(scheduledDecision.rankedActions[0].search.status,
      'deterministic_minimax_with_caller_scheduler');
    assert.equal(scheduledDecision.rankedActions[0].search.nodes, 1,
      'the scheduled continuation resolves once under its canonical transition');

    const freeProcResolverBalances = [];
    const freeProcDecision = StrategicPolicy.chooseStrategicMove({
      state: { combatants: tokenBaseline },
      actorId: tokenActor.id,
      legalActions: [tokenAction],
      actionResolvers: {
        Heal({ state, actor }) {
          freeProcResolverBalances.push(actor.tokens);
          return { afterState: structuredClone(state), events: [], uncertainty: [] };
        }
      },
      luckSamples: 0,
      replyActorIds: [tokenActor.id],
      legalActionsProvider() {
        return [tokenAction];
      },
      hypothesisScenario: trustedTokenScenarios[2]
    });
    assert.deepEqual(freeProcResolverBalances, [
      tokenActor.tokens,
      tokenActor.tokens - tokenSkill.cost
    ],
    'a root-only free-proc alternative must not waive the repeated continuation action cost');
    assert.equal(freeProcDecision.rankedActions[0].search.nodes, 1);

    const refundResolverBalances = [];
    const refundDecision = StrategicPolicy.chooseStrategicMove({
      state: { combatants: tokenBaseline },
      actorId: tokenActor.id,
      legalActions: [tokenAction],
      actionResolvers: {
        Heal({ state, actor }) {
          refundResolverBalances.push(actor.tokens);
          return { afterState: structuredClone(state), events: [], uncertainty: [] };
        }
      },
      luckSamples: 0,
      replyActorIds: [tokenActor.id, tokenActor.id],
      legalActionsProvider() {
        return [tokenAction];
      },
      hypothesisScenario: trustedTokenScenarios[4]
    });
    assert.deepEqual(refundResolverBalances, [
      tokenActor.tokens - tokenSkill.cost,
      tokenActor.tokens - tokenSkill.cost,
      tokenActor.tokensMax - tokenSkill.cost
    ],
    'later actions use their own declared +10 gain, capped at tokensMax, rather than reusing the root refund alternative');
    assert.equal(refundDecision.rankedActions[0].search.status, 'deterministic_reply_search');
    assert.equal(refundDecision.rankedActions[0].search.nodes, 2,
      'both repeated continuation actions settle canonically after the one root refund alternative');
  }

  const unaffordableBaseline = structuredClone(tokenBaseline);
  unaffordableBaseline.find(unit => unit.id === tokenActor.id).tokens = tokenSkill.cost - 1;
  let unaffordableResolverCalls = 0;
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: { combatants: unaffordableBaseline },
    actorId: tokenActor.id,
    legalActions: [tokenAction],
    actionResolvers: {
      Heal(args) {
        unaffordableResolverCalls += 1;
        return { afterState: structuredClone(args.state) };
      }
    },
    luckSamples: 0,
    hypothesisScenario: trustedTokenScenarios[2]
  }), /invalid or unaffordable token state/,
  'a free-proc world cannot make a candidate eligible without the current canonical affordability proof');
  assert.equal(unaffordableResolverCalls, 0,
    'an unaffordable candidate is rejected before the action resolver sees a simulator state');
  assert.equal(unaffordableBaseline.find(unit => unit.id === tokenActor.id).tokens, tokenSkill.cost - 1);

  const failedBaseline = structuredClone(tokenBaseline);
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: { combatants: failedBaseline },
    actorId: tokenActor.id,
    legalActions: [tokenAction],
    actionResolvers: {
      Heal({ state, actor }) {
        state.find(unit => unit.id === actor.id).tokens = 0;
        actor.hp = 0;
        actor.alive = false;
        throw new Error('simulated Native action failed before settlement');
      }
    },
    luckSamples: 0,
    hypothesisScenario: trustedTokenScenarios[3]
  }), /simulated Native action failed before settlement/,
  'a failed action must not publish a partial token debit or actor-state mutation');
  assert.deepEqual(failedBaseline, tokenBaselineBefore.map(unit => ({
    ...unit,
    tokens: unit.id === tokenActor.id ? 38 : unit.tokens
  })),
  'failed per-world resolution leaves the caller-owned roster and token balance unchanged');
  assert.deepEqual(tokenBaseline, tokenBaselineBefore,
    'both the consumer and direct Engine policy evaluation must preserve the observed token ledger');
}



// StrategicPolicy must apply the explicit Advanced Resource transition after a
// successful non-attack resolver, matching NativeTransition's maintained path.
// The resource ledger is applied once, on the detached world, before token gain.
{
  const actor = SourceEffects.makeCombatant({
    id: 'strategic-resource-actor', side: 'ally', class: 'Saint',
    hp: 80, maxHP: 100, shield: 0, tokens: 10, tokensMax: 40,
    resource: 0, resourceMax: 100, advancedResourceName: 'Grace',
    attackCore: 10, attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
    petAttackContribution: 0, petDefenseContribution: 0,
    critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
    retaliationCritMultiplier: 2, evadeChance: 0,
    poisonTurns: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  });
  const ally = SourceEffects.makeCombatant({
    id: 'strategic-resource-ally', side: 'ally', class: 'Warrior',
    hp: 100, maxHP: 100, shield: 0, tokens: 0, tokensMax: 40,
    resource: 0, resourceMax: 100, advancedResourceName: 'Grace',
    attackCore: 5, attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
    petAttackContribution: 0, petDefenseContribution: 0,
    critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
    retaliationCritMultiplier: 2, evadeChance: 0,
    poisonTurns: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  });
  const enemy = SourceEffects.makeCombatant({
    id: 'strategic-resource-enemy', side: 'enemy', class: 'Rogue',
    hp: 100, maxHP: 100, shield: 0, tokens: 0, tokensMax: 40,
    resource: 0, resourceMax: 100, advancedResourceName: 'Grace',
    attackCore: 5, attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
    petAttackContribution: 0, petDefenseContribution: 0,
    critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
    retaliationCritMultiplier: 2, evadeChance: 0,
    poisonTurns: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false
  });
  const baseline = [actor, ally, enemy];
  const baselineBefore = structuredClone(baseline);
  const supportSkill = getSkill('Sanctified Breach');
  assert.equal(supportSkill.kind, 'support');
  assert.equal(supportSkill.cost, 3);
  const supportAction = {
    actionId: 'strategic-resource-sanctified-breach',
    actorId: actor.id,
    targetId: null,
    targetIds: [],
    skill: supportSkill,
    kind: supportSkill.kind,
    turnBonus: 1,
    resourceTransition: {
      gain: 25,
      max: 100,
      consumeAtMax: false,
      gainOnlyIfAlive: true
    },
    tokenTransition: {
      cost: supportSkill.cost,
      gain: 0,
      max: actor.tokensMax,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    }
  };
  let resolverCalls = 0;
  const decision = StrategicPolicy.chooseStrategicMove({
    state: { combatants: baseline },
    actorId: actor.id,
    legalActions: [supportAction],
    actionResolvers: {
      'Sanctified Breach'({ state }) {
        resolverCalls += 1;
        return { afterState: structuredClone(state), events: [], uncertainty: [] };
      }
    },
    luckSamples: 0
  });
  assert.equal(resolverCalls, 1,
    'the support action reaches its single resolver boundary before resource settlement');
  assert.equal(decision.rankedActions[0].deterministic.resourceTransition.status, 'applied');
  assert.equal(decision.rankedActions[0].deterministic.resourceTransition.beforeAction, 0);
  assert.equal(decision.rankedActions[0].deterministic.resourceTransition.appliedGain, 25);
  assert.equal(decision.rankedActions[0].deterministic.resourceTransition.after, 25,
    'the report exposes the action-declared +25 resource ledger result');
  assert.equal(decision.rankedActions[0].deterministic.tokenTransition.after, 7,
    'the token ledger reflects debit settlement after the advanced-resource transition');
  assert.deepEqual(baseline, baselineBefore,
    'resource and token settlement occur only on the detached simulator state');

  const unsafeTransition = {};
  let unsafeGainReads = 0;
  Object.defineProperty(unsafeTransition, 'gain', {
    enumerable: true,
    get() {
      unsafeGainReads += 1;
      throw new Error('resource-transition gain getter must not execute');
    }
  });
  let unsafeResolverCalls = 0;
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: { combatants: baseline },
    actorId: actor.id,
    legalActions: [{
      ...supportAction,
      resourceTransition: unsafeTransition
    }],
    actionResolvers: {
      'Sanctified Breach'({ state }) {
        unsafeResolverCalls += 1;
        return { afterState: structuredClone(state), events: [], uncertainty: [] };
      }
    },
    luckSamples: 0
  }), error => error?.code === 'STRATEGY_RESOURCE_TRANSITION_INPUT_INVALID'
    && error.field === 'gain',
  'unsafe nested resource operands are rejected at the policy snapshot boundary');
  assert.equal(unsafeGainReads, 0);
  assert.equal(unsafeResolverCalls, 0,
    'invalid resource inputs are rejected before the action resolver can mutate a world');
  assert.deepEqual(baseline, baselineBefore,
    'invalid resource transition data cannot mutate the caller-owned state');

  // A resolver is not allowed to publish its own resource value or maximum
  // alongside the declared action transition. Both a valid-but-changed value
  // and a maximum that conflicts with the action's captured max must fail
  // through the same typed conflict boundary, before resource/token settlement.
  for (const mutation of [
    { field: 'resource', value: 5, expectedReadErrorCode: null },
    { field: 'resourceMax', value: 90, expectedReadErrorCode: 'RESOURCE_TRANSITION_MISMATCH' }
  ]) {
    let conflictResolverCalls = 0;
    assert.throws(() => StrategicPolicy.chooseStrategicMove({
      state: { combatants: baseline },
      actorId: actor.id,
      legalActions: [supportAction],
      actionResolvers: {
        'Sanctified Breach'({ state }) {
          conflictResolverCalls += 1;
          const afterState = structuredClone(state);
          const afterActor = afterState.find(unit => unit.id === actor.id);
          afterActor[mutation.field] = mutation.value;
          return { afterState, events: [], uncertainty: [] };
        }
      },
      luckSamples: 0
    }), error => error?.code === 'STRATEGY_DETERMINISTIC_RESOURCE_LEDGER_CONFLICT'
      && error.expected?.value === 0
      && error.expected?.max === 100
      && (mutation.field === 'resource'
        ? error.actual?.value === mutation.value
        : error.resourceReadErrorCode === mutation.expectedReadErrorCode),
    'resolver-side ' + mutation.field + ' mutation must be normalized to a resource-ledger conflict');
    assert.equal(conflictResolverCalls, 1,
      'the resource-ledger conflict is detected after the resolver and before settlement');
    assert.deepEqual(baseline, baselineBefore,
      'resolver-side ' + mutation.field + ' mutation cannot publish resource or token changes');
  }
}

// R267 composes the finite R445 Spellbreaker Cut trigger alternatives with
// the existing per-target candidate union. Each target receives its own binary
// group; probabilities, live authority and source candidate mutation stay off.
{
  function riderFighter(id, side, className) {
    return SourceEffects.makeCombatant({
      id, side, class: className,
      maxHP: 100000, hp: 100000, shield: 0,
      tokens: 40, tokensMax: 40,
      resource: 0, resourceMax: 100, advancedResourceName: 'Runic Energy',
      attackCore: 1400, attackEquipment: 280, petAttackContribution: 0,
      defenseCore: 500, defenseEquipment: 100, petDefenseContribution: 0, petDefenseRaw: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1,
      evadeChance: 0, armorPenBuff: 0, miracleThreadHealCut: 0,
      poisonTurns: 0, stunTurns: 0, bleedStacks: 0, bleedTurns: 0,
      burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false,
      oathShieldCooldown: 0
    });
  }

  const riderActor = riderFighter('r267-spellbreaker-actor', 'ally', 'Magic Knight');
  const riderTargetA = riderFighter('r267-spellbreaker-target-a', 'enemy', 'Paladin');
  const riderTargetB = riderFighter('r267-spellbreaker-target-b', 'enemy', 'Paladin');
  const riderBaseline = [riderActor, riderTargetA, riderTargetB];
  const riderBaselineBefore = structuredClone(riderBaseline);
  const spellbreakerSkill = getSkill('Spellbreaker Cut');
  assert.equal(spellbreakerSkill.riders.bonusWhenBuffRemoved, 0.5);
  assert.equal(spellbreakerSkill.cost, 8);

  const r445Hypotheses = {
    schema: 'veyra.r445.conditional_attack_outcome_hypotheses.v1',
    hypothesisId: 'spellbreaker_cut_buff_removal',
    status: 'bounded_symbolic_not_scored',
    probabilitiesAssigned: false,
    options: [
      { id: 'bonus_not_applied', bonusApplied: false, evidenceClass: 'simulator_assumption' },
      { id: 'bonus_applied', bonusApplied: true, bonusWhenBuffRemoved: 0.5, evidenceClass: 'simulator_assumption' }
    ],
    unresolvedInputs: ['eventTimeSpellbreakerCutBonusAppliedOutcome']
  };
  function spellbreakerCandidate(targetId, actionIndex) {
    const evidence = 'R445 bounded alternative; event-time buff-removal trigger is unresolved.';
    return {
      actionId: 'r267-spellbreaker-' + actionIndex,
      actorId: riderActor.id,
      targetId,
      targetIds: [],
      targetCount: 1,
      skill: spellbreakerSkill,
      kind: 'atk',
      turnBonus: 1,
      modifiers: {},
      procConfig: [],
      procCatalogComplete: true,
      resourceTransition: {
        gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true
      },
      tokenTransition: {
        cost: spellbreakerSkill.cost, gain: 0, max: riderActor.tokensMax,
        costPhase: 'before_action', gainPhase: 'after_action', gainOnlyIfActorAlive: true
      },
      outcomeStatus: 'unresolved',
      outcomeReasonCode: 'spellbreaker_cut_outcome_unresolved',
      outcomeUnresolvedInputs: ['eventTimeSpellbreakerCutBonusAppliedOutcome'],
      outcomeEvidence: evidence,
      legalityEvidence: {
        outcome: {
          status: 'unresolved',
          reasonCode: 'spellbreaker_cut_outcome_unresolved',
          unresolvedInputs: ['eventTimeSpellbreakerCutBonusAppliedOutcome'],
          evidence,
          hypotheses: structuredClone(r445Hypotheses)
        }
      }
    };
  }

  const spellbreakerActions = [
    spellbreakerCandidate(riderTargetA.id, 0),
    spellbreakerCandidate(riderTargetB.id, 1)
  ];
  const sourceActionsBefore = structuredClone(spellbreakerActions);
  const riderHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 7267,
    turnNo: 9,
    actorId: riderActor.id,
    baselineState: riderBaseline,
    sourceCursor: {
      sinceLogId: 90,
      lastLogId: 91,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'independent-base-world-control',
      rationale: 'Two paired starting worlds keep the pre-existing mechanics-world dimension in the product.',
      evidenceRefs: ['fixture://r267/spellbreaker/base-world-control'],
      options: [
        {
          id: 'base-world-a',
          assumption: 'Simulator control world A; no additional state patch.',
          evidenceClass: 'simulator_assumption',
          patches: []
        },
        {
          id: 'base-world-b',
          assumption: 'Simulator control world B; no additional state patch.',
          evidenceClass: 'simulator_assumption',
          patches: []
        }
      ]
    }]
  });
  assert.equal(riderHypothesisSet.scenarios.length, 2);

  const riderDecision = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet: riderHypothesisSet,
    actorId: riderActor.id,
    legalActions: spellbreakerActions
  });
  assert.equal(riderDecision.candidateOutcomeExpansion.status, 'expanded');
  assert.equal(riderDecision.candidateOutcomeExpansion.addedGroupCount, 2,
    'each target candidate receives an independent outcome group');
  assert.equal(riderDecision.candidateOutcomeExpansion.generatedScenarioCount, 8,
    'two starting worlds crossed with two independent binary target outcomes produce eight complete worlds');
  assert.equal(riderDecision.ranking.worldCount, 8);
  assert.equal(riderDecision.ranking.hypothesisSet.scenarioCoverage.complete, true);
  assert.equal(riderDecision.probabilitiesAssigned, false);
  assert.equal(riderDecision.liveSubmissionAuthorized, false);
  assert.equal(riderDecision.ranking.recommendation.liveSubmissionAuthorized, false);
  assert.equal(riderDecision.worldPolicyEvaluations.length, 8);
  assert.ok(riderDecision.worldPolicyEvaluations.every(row =>
    row.status === 'scored' && row.rankingEligibleCandidateCount === 2),
  'both candidate outcomes reach the maintained Engine scorer in every complete world');

  for (const targetId of [riderTargetA.id, riderTargetB.id]) {
    const executionKey = LiveHypothesis.candidateExecutionIdentity(
      spellbreakerActions.find(action => action.targetId === targetId));
    const candidate = riderDecision.ranking.rankedCandidates.find(row => row.executionKey === executionKey);
    assert.ok(candidate);
    assert.equal(candidate.status, 'ranked');
    assert.equal(candidate.availability.presentWorldCount, 8);
    assert.equal(candidate.contractStable, true,
      'the conditional result copy must not change the Native candidate contract identity');
    assert.ok(candidate.scoreRange.min < candidate.scoreRange.max,
      'the canonical +50% branch must change the deterministic Engine score for this target');
  }

  assert.equal(spellbreakerActions.every(action => action.outcomeStatus === 'unresolved'
    && action.riderOutcomes === undefined && action.hypothesisOutcome === undefined), true,
  'R267 must not resolve or mutate the source Native candidate objects');
  assert.deepEqual(spellbreakerActions, sourceActionsBefore);
  assert.deepEqual(riderBaseline, riderBaselineBefore,
    'outcome materialization must not mutate the shared starting combatants');
  assert.equal(riderHypothesisSet.scenarios.length, 2,
    'the caller-owned base hypothesis set remains unchanged');

  let accessorReads = 0;
  const accessorCandidate = spellbreakerCandidate('r267-accessor-target', 90);
  Object.defineProperty(accessorCandidate, 'skill', {
    enumerable: true,
    configurable: true,
    get() {
      accessorReads += 1;
      throw new Error('conditional outcome expansion must not execute candidate accessors');
    }
  });
  assert.throws(() =>
    LiveHypothesis.extendLiveHypothesisSetWithCandidateOutcomeAlternatives(
      riderHypothesisSet, [accessorCandidate], riderActor.id
    ),
  /own-data property/);
  assert.equal(accessorReads, 0,
    'the pre-scorer outcome expansion rejects accessor-backed skill identity without invoking it');

  // R422 readiness metadata is independent of R445 candidate outcome
  // inference. An otherwise supported Spellbreaker candidate may carry a
  // page-private readiness descriptor with unavailable/accessor-backed
  // cooldown state; the R267 expander must not traverse or gate on it.
  {
    let readinessGetterCalls = 0;
    const withReadiness = spellbreakerCandidate('r267-readiness-opaque-target', 91);
    const readinessMetadata = {};
    Object.defineProperty(readinessMetadata, 'cooldownRemaining', {
      enumerable: true,
      configurable: true,
      get() {
        readinessGetterCalls += 1;
        throw new Error('R267 must not traverse unrelated R422 readiness metadata');
      }
    });
    withReadiness.currentViewerSkillDescriptor = {
      descriptor: { descriptorMetadata: readinessMetadata }
    };
    const readinessIndependentExpansion =
      LiveHypothesis.extendLiveHypothesisSetWithCandidateOutcomeAlternatives(
        riderHypothesisSet, [withReadiness], riderActor.id
      );
    assert.equal(readinessIndependentExpansion.status, 'expanded');
    assert.equal(readinessIndependentExpansion.addedGroupCount, 1);
    assert.equal(readinessGetterCalls, 0,
      'R267 must leave page-private R422 readiness metadata to its dedicated consumer');
  }

  // A per-world provider can add candidates that were not present in the
  // baseline legalActions array. Until those provider-owned candidates join
  // the outcome-expansion union, they must be explicitly reported as
  // unsupported rather than silently falling through to the generic
  // unresolved-outcome path.
  const providerOnlyCalls = [];
  const providerOnlyAction = spellbreakerCandidate(riderTargetA.id, 101);
  const providerOnlyDecision = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
    hypothesisSet: riderHypothesisSet,
    actorId: riderActor.id,
    legalActions: [],
    candidateSetProvider({ worldIndex }) {
      providerOnlyCalls.push(worldIndex);
      return { complete: true, legalActions: [providerOnlyAction] };
    }
  });
  assert.deepEqual(providerOnlyCalls, [0, 1],
    'the provider-only candidate is checked in every existing mechanics world');
  assert.equal(providerOnlyDecision.candidateOutcomeExpansion.status,
    'provider_produced_spellbreaker_candidate_not_expanded');
  assert.equal(providerOnlyDecision.candidateOutcomeExpansion.providerUnsupportedCandidateCount, 1);
  assert.deepEqual(providerOnlyDecision.candidateOutcomeExpansion.providerAffectedWorldIndexes, [0, 1]);
  assert.equal(providerOnlyDecision.ranking.providerOutcomeExpansion.status,
    'provider_produced_spellbreaker_candidate_not_expanded');
  assert.equal(providerOnlyDecision.ranking.recommendation.status,
    'withheld_provider_produced_spellbreaker_outcome_not_expanded');
  assert.equal(providerOnlyDecision.ranking.recommendation.liveSubmissionAuthorized, false);
  assert.equal(providerOnlyDecision.ranking.candidateSetCoverage.allWorlds.every(row =>
    row.candidateCount === 1 && row.scoreableCandidateCount === 0
      && row.outcomeUnresolvedCandidateCount === 1), true);
  assert.equal(providerOnlyDecision.worldPolicyEvaluations.every(row =>
    row.status === 'abstained_unresolved_action_outcome'
      && row.candidateCount === 1 && row.scoreableCandidateCount === 0), true);
  assert.equal(providerOnlyDecision.probabilitiesAssigned, false);
  assert.equal(providerOnlyDecision.liveSubmissionAuthorized, false);

  // A provider may return the same actor/skill/target/mode/variant with
  // a modified or missing rider contract. Execution identity alone must not
  // transfer the baseline outcome policy to that mechanically different row.
  for (const [label, mutate] of [
    ['kind', candidate => {
      candidate.skill = { ...candidate.skill, kind: 'support' };
    }],
    ['bonusWhenBuffRemoved', candidate => {
      candidate.skill = {
        ...candidate.skill,
        riders: { ...candidate.skill.riders, bonusWhenBuffRemoved: 0.25 }
      };
    }],
    ['missing rider', candidate => {
      candidate.skill = {
        ...candidate.skill,
        riders: { ...candidate.skill.riders, bonusWhenBuffRemoved: undefined }
      };
      delete candidate.skill.riders.bonusWhenBuffRemoved;
    }]
  ]) {
    const changedContract = spellbreakerCandidate(riderTargetA.id, 110);
    mutate(changedContract);
    assert.equal(
      LiveHypothesis.candidateExecutionIdentity(changedContract),
      LiveHypothesis.candidateExecutionIdentity(spellbreakerActions[0]),
      label + ' mutation keeps the execution identity constant'
    );
    const changedContractDecision = Consumer.scoreStrategicMovesAcrossMechanicsHypotheses({
      hypothesisSet: riderHypothesisSet,
      actorId: riderActor.id,
      legalActions: spellbreakerActions,
      candidateSetProvider() {
        return { complete: true, legalActions: [changedContract] };
      }
    });
    assert.equal(changedContractDecision.candidateOutcomeExpansion.status,
      'provider_produced_spellbreaker_candidate_not_expanded',
      label + ' mismatch is reported as an unsupported per-world outcome contract');
    assert.equal(changedContractDecision.candidateOutcomeExpansion.providerUnsupportedCandidateCount, 1);
    assert.deepEqual(changedContractDecision.candidateOutcomeExpansion.providerAffectedWorldIndexes,
      [0, 1, 2, 3, 4, 5, 6, 7]);
    assert.ok(changedContractDecision.worldPolicyEvaluations.every(row =>
      row.status === 'abstained_unresolved_action_outcome'
        && row.candidateCount === 1 && row.scoreableCandidateCount === 0
        && row.rankingEligibleCandidateCount === 0),
    label + ' mismatch stays unresolved and receives no Engine score in every world');
    assert.equal(changedContractDecision.ranking.recommendation.status,
      'withheld_provider_produced_spellbreaker_outcome_not_expanded',
      label + ' mismatch must withhold the recommendation');
    assert.equal(changedContractDecision.ranking.recommendation.liveSubmissionAuthorized, false);
    assert.equal(changedContractDecision.probabilitiesAssigned, false);
    assert.equal(changedContractDecision.liveSubmissionAuthorized, false);
  }

  const overBudgetActions = Array.from({ length: 9 }, (_, index) =>
    spellbreakerCandidate('r267-budget-target-' + index, index));
  const overBudget = LiveHypothesis.extendLiveHypothesisSetWithCandidateOutcomeAlternatives(
    riderHypothesisSet, overBudgetActions, riderActor.id);
  assert.equal(overBudget.status, 'scenario_budget_exceeded');
  assert.equal(overBudget.hypothesisSet, riderHypothesisSet,
    'over-budget products must return the untouched base set, never a truncated Cartesian prefix');
  assert.equal(overBudget.generatedScenarioCount, riderHypothesisSet.scenarios.length);
  assert.equal(overBudget.probabilitiesAssigned, false);
}


function createPolicyRuntimeR455ActorFeatureRecord(id) {
  return {
    id,
    hp: 100,
    maxHP: 100,
    shield: 0,
    resource: 0,
    resourceMax: 100,
    tokens: 40,
    tokensMax: 40,
    class: 'Warrior'
  };
}

/*
 * PolicyRuntime must retain the module-captured reflection/publication
 * intrinsics across caller-controlled state Proxy callbacks. The incomplete
 * mechanics path deliberately returns an abstention; it must not become a
 * thrown exception merely because the source callback mutates page globals.
 */
{
  const nativeDefineProperty = Object.defineProperty;
  const originalHasOwnProperty = Object.getOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty');
  const originalDefineProperty = Object.getOwnPropertyDescriptor(Object, 'defineProperty');
  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor(Object, 'getOwnPropertyDescriptor');
  const actor = createPolicyRuntimeR455ActorFeatureRecord('policy-runtime-intrinsic-actor');
  let poisonTriggered = false;
  let poisonedHasOwnPropertyCalls = 0;
  let poisonedDefinePropertyCalls = 0;
  let poisonedDescriptorCalls = 0;
  let decision = null;
  const hostileActor = new Proxy(actor, {
    getOwnPropertyDescriptor(target, field) {
      if (!poisonTriggered) {
        poisonTriggered = true;
        nativeDefineProperty(Object.prototype, 'hasOwnProperty', {
          ...originalHasOwnProperty,
          value() {
            poisonedHasOwnPropertyCalls += 1;
            throw new Error('ambient hasOwnProperty must not control post-Proxy policy fallback');
          }
        });
        nativeDefineProperty(Object, 'defineProperty', {
          ...originalDefineProperty,
          value() {
            poisonedDefinePropertyCalls += 1;
            throw new Error('ambient defineProperty must not control post-Proxy policy fallback');
          }
        });
        nativeDefineProperty(Object, 'getOwnPropertyDescriptor', {
          ...originalGetOwnPropertyDescriptor,
          value() {
            poisonedDescriptorCalls += 1;
            throw new Error('ambient getOwnPropertyDescriptor must not control post-Proxy policy fallback');
          }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, field);
    }
  });
  const originalChoose = StrategicPolicy.chooseStrategicMove;
  try {
    StrategicPolicy.chooseStrategicMove = () => {
      const error = new TypeError('synthetic incomplete mechanic state');
      error.code = 'STRATEGY_MECHANIC_STATE_INVALID';
      error.field = 'hp';
      throw error;
    };
    decision = PolicyRuntime.chooseMechanicsMove({
      state: {
        combatants: [
          hostileActor,
          createPolicyRuntimeR455ActorFeatureRecord('policy-runtime-intrinsic-enemy')
        ]
      },
      actorId: 'policy-runtime-intrinsic-actor',
      legalActions: [{
        actionId: 'policy-runtime-intrinsic-slash',
        actorId: 'policy-runtime-intrinsic-actor',
        targetId: 'policy-runtime-intrinsic-enemy',
        skill: { name: 'Slash', kind: 'atk' },
        kind: 'atk'
      }]
    });
  } finally {
    StrategicPolicy.chooseStrategicMove = originalChoose;
    nativeDefineProperty(Object.prototype, 'hasOwnProperty', originalHasOwnProperty);
    nativeDefineProperty(Object, 'defineProperty', originalDefineProperty);
    nativeDefineProperty(Object, 'getOwnPropertyDescriptor', originalGetOwnPropertyDescriptor);
  }
  assert.equal(poisonTriggered, true,
    'the caller-controlled actor descriptor callback must poison page intrinsics');
  assert.equal(poisonedHasOwnPropertyCalls, 0,
    'post-callback policy knownness checks must use captured hasOwnProperty');
  assert.equal(poisonedDefinePropertyCalls, 0,
    'post-callback incomplete-state row publication must use captured defineProperty');
  assert.equal(poisonedDescriptorCalls, 0,
    'post-callback policy value reads must use captured getOwnPropertyDescriptor');
  assert.equal(decision.selectionStatus, 'abstain_incomplete_mechanic_state',
    'the incomplete mechanics path must preserve its intended abstention');
  assert.equal(decision.chosenAction, null);
  assert.equal(decision.rankedActions.length, 1);
  assert.equal(decision.rankedActions[0].rankingEligible, false);
}

/*
 * The selector factory and compact policy metadata may also execute after a
 * caller Proxy's ownKeys trap. Their ownership check and frozen result must
 * not dispatch through the mutable Object.hasOwn/Object.freeze globals.
 */
{
  const nativeDefineProperty = Object.defineProperty;
  const originalHasOwn = Object.getOwnPropertyDescriptor(Object, 'hasOwn');
  const originalFreeze = Object.getOwnPropertyDescriptor(Object, 'freeze');
  const originalHasOwnProperty = Object.getOwnPropertyDescriptor(Object.prototype, 'hasOwnProperty');
  let poisonTriggered = false;
  let poisonedHasOwnCalls = 0;
  let poisonedFreezeCalls = 0;
  let poisonedHasOwnPropertyCalls = 0;
  let selector = null;
  let info = null;
  const options = new Proxy({
    matchId: 82501,
    transport: {
      submit() { throw new Error('constructor-only test must not submit'); },
      readBattleState() { throw new Error('constructor-only test must not poll'); },
      reconcileFreshState() { return { reconciliationBlocked: false }; }
    },
    fetchImpl() { throw new Error('constructor-only test must not fetch'); },
    setTimeoutImpl() { return null; },
    clearTimeoutImpl() {},
    AbortControllerImpl: function TestAbortController() {
      throw new Error('constructor-only test must not start the poller');
    }
  }, {
    ownKeys(target) {
      if (!poisonTriggered) {
        poisonTriggered = true;
        nativeDefineProperty(Object, 'hasOwn', {
          ...originalHasOwn,
          value() {
            poisonedHasOwnCalls += 1;
            throw new Error('ambient Object.hasOwn must not control post-Proxy selector setup');
          }
        });
        nativeDefineProperty(Object, 'freeze', {
          ...originalFreeze,
          value() {
            poisonedFreezeCalls += 1;
            throw new Error('ambient Object.freeze must not control post-Proxy policy metadata');
          }
        });
        nativeDefineProperty(Object.prototype, 'hasOwnProperty', {
          ...originalHasOwnProperty,
          value() {
            poisonedHasOwnPropertyCalls += 1;
            throw new Error('ambient hasOwnProperty must not control decision-kernel option setup');
          }
        });
      }
      return Reflect.ownKeys(target);
    }
  });
  try {
    selector = DecisionKernel.createGameClientAutoPlayer(options);
    info = PolicyRuntime.getCompactPolicyInfo();
  } finally {
    nativeDefineProperty(Object, 'hasOwn', originalHasOwn);
    nativeDefineProperty(Object, 'freeze', originalFreeze);
    nativeDefineProperty(Object.prototype, 'hasOwnProperty', originalHasOwnProperty);
  }
  assert.equal(poisonTriggered, true,
    'the options ownKeys callback must poison the page Object intrinsics');
  assert.equal(poisonedHasOwnCalls, 0,
    'selector option checks must use the captured Object.hasOwn');
  assert.equal(poisonedFreezeCalls, 0,
    'compact policy info must use the captured Object.freeze');
  assert.equal(poisonedHasOwnPropertyCalls, 0,
    'the public decision-kernel wrapper must use a captured own-property check');
  assert.equal(typeof selector.start, 'function');
  assert.equal(typeof selector.stop, 'function');
  assert.equal(selector.running, undefined,
    'the returned auto-player is constructed but its polling lifecycle is not started');
  assert.ok(info.featureCount > 0);
  assert.equal(Object.isFrozen(info), true,
    'compact policy metadata remains frozen after the hostile callback');
}

console.log('Strategic mechanics-hypothesis policy consumer contract passed: source candidate identity, per-world gated StrategicPolicy scoring, conditional availability, advanced-resource parity, resolver-ledger conflict rejection and no probability/live-action authorization.');
