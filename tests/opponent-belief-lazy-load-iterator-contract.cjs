'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const GameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const { extractLiveCombatStatObservationsResearch246 } =
  require('../runtime/adapters/live_combat_stat_observation.js');
const liveBeliefProvider = require('../src/strategy/opponent_runtime_state_belief.js');

const ROOT = path.resolve(__dirname, '..');
const BELIEF_MODULE = 'src/strategy/opponent_runtime_state_belief.js';
const SOURCE = fs.readFileSync(path.join(ROOT, BELIEF_MODULE), 'utf8');
const BUILD_SCRIPT = fs.readFileSync(
  path.join(ROOT, 'scripts/build-headless-runtime.js'),
  'utf8'
);

// Keep this regression tied to the maintained R508 loader contract. The
// production builder must keep its module cache and factory invocation shape.
const productionLoaderLine = BUILD_SCRIPT.split('\n').find(line =>
  line.trim().startsWith('"  function __require(id) {')
);
assert.ok(productionLoaderLine, 'the R508 build must expose its generated module-loader body');
const productionLoader = JSON.parse(productionLoaderLine.trim().replace(/,$/, ''));
assert.match(productionLoader, /^  function __require\(id\)/);
assert.match(productionLoader, /factories\[id\]\(module, module\.exports, __require\)/);

const context = vm.createContext({});
const factory = vm.runInContext(
  '(function(module, exports, __require) {\n' + SOURCE + '\n})',
  context,
  { timeout: 30000 }
);

// Seed only the module's three direct imports. The target module itself is
// deliberately absent from cache so its factory must execute after poisoning.
const factories = Object.create(null);
factories[BELIEF_MODULE] = factory;
const cache = Object.create(null);
cache['src/core/sha256.js'] = {
  exports: { sha256Hex: () => '0'.repeat(64) }
};
cache['runtime/adapters/game_client_state_adapter.js'] = { exports: {} };
cache['runtime/adapters/live_combat_stat_observation.js'] = { exports: {} };
context.__VEYRA_TEST_FACTORIES__ = factories;
context.__VEYRA_TEST_CACHE__ = cache;

const loadSource = [
  'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
  'var cache = globalThis.__VEYRA_TEST_CACHE__;',
  productionLoader,
  'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
  'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
  'Array.prototype[Symbol.iterator] = function () {',
  '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
  "  throw new Error('page Array iterator consumed during opponent belief lazy import');",
  '};',
  'try {',
  "  globalThis.__VEYRA_TEST_PROVIDER__ = __require('" + BELIEF_MODULE + "');",
  "  globalThis.__VEYRA_TEST_PROVIDER_SECOND_LOAD__ = __require('" + BELIEF_MODULE + "');",
  '} catch (error) {',
  '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
  '} finally {',
  '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
  '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
  '}'
].join('\n');
vm.runInContext(loadSource, context, { timeout: 30000 });

const provider = context.__VEYRA_TEST_PROVIDER__;
assert.equal(context.__VEYRA_TEST_LOAD_ERROR__, undefined,
  'the actual belief module factory must initialize while the page iterator is poisoned');
assert.equal(context.__VEYRA_TEST_ITERATOR_CALLS__, 0,
  'module initialization must not consume the page-owned Array iterator');
assert.ok(provider && typeof provider === 'object');
assert.strictEqual(context.__VEYRA_TEST_PROVIDER_SECOND_LOAD__, provider,
  'the production module loader must cache the lazily loaded provider');
assert.equal(provider.PROVIDER_ID, 'veyra.opponent_runtime_state_belief');
assert.equal(typeof provider.buildOpponentRuntimeStateBelief, 'function');
assert.equal(typeof provider.projectOpponentRuntimeStateFeatures, 'function');

const expectedEngineProfileFields = [
  'attackCore',
  'attackEquipment',
  'petAttackContribution',
  'defenseCore',
  'defenseEquipment',
  'petDefenseContribution',
  'petDefenseRaw'
];
const actualFields = provider.ENGINE_PROFILE_FIELDS;
assert.equal(actualFields.length, expectedEngineProfileFields.length);
for (let index = 0; index < expectedEngineProfileFields.length; index += 1) {
  assert.equal(actualFields[index], expectedEngineProfileFields[index],
    'the R173 Engine profile field contract must preserve its exact order');
}

// Exercise the real public projection with a genuine normalizer-bound,
// builder-issued belief. Module-import safety alone is insufficient: the browser
// continues using the provider after its page Array iterator is hostile.
function makeProjectionInputs({ sourceDescriptorTrapControl = null } = {}) {
  const ally = {
    key: 'ally-key-1', user_id: 'controlled-user', alive: true, hp: 100, hp_max: 100,
    shield: 0, tokens: 0, tokens_max: 40, advanced_class_name: 'Warrior',
    advanced_resource: 20, advanced_resource_max: 100, advanced_resource_name: 'Rage',
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false,
    tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null,
    effects: []
  };

  const enemyFields = {
    key: 'enemy-key-1', alive: true, hp: 80, hp_max: 100, shield: 10,
    tokens: 3, tokens_max: 40, role: 'Mage', advanced_resource: 12,
    advanced_resource_max: 100, advanced_resource_name: 'Mana',
    chaosMarks: 2, stunTurns: 1, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: false,
    tauntTurnsRemaining: 1, tauntSkipNextOwnerEnd: true, tauntSource: 'Taunt',
    effects: []
  };
  const enemyPrototype = sourceDescriptorTrapControl
    ? new Proxy({ __veyra_array_method_poison__: true }, {
      getOwnPropertyDescriptor(target, property) {
        if (!sourceDescriptorTrapControl.installed) {
          sourceDescriptorTrapControl.installed = true;
          for (let index = 0; index < sourceDescriptorTrapControl.methods.length; index += 1) {
            const method = sourceDescriptorTrapControl.methods[index];
            const descriptor = Object.getOwnPropertyDescriptor(Array.prototype, method);
            sourceDescriptorTrapControl.originalDescriptors[method] = descriptor;
            Object.defineProperty(Array.prototype, method, {
              configurable: descriptor.configurable,
              enumerable: descriptor.enumerable,
              writable: descriptor.writable,
              value: function (...args) {
                if (sourceDescriptorTrapControl.phase === 'r246') {
                  sourceDescriptorTrapControl.r246MethodCalls += 1;
                  return Reflect.apply(descriptor.value, this, args);
                }
                sourceDescriptorTrapControl.providerMethodCalls += 1;
                if (!sourceDescriptorTrapControl.providerMethodCallDetail) {
                  sourceDescriptorTrapControl.providerMethodCallDetail =
                    method + '\n' + new Error('Array method invoked after R246 snapshot').stack;
                }
                if (method === 'includes' || method === 'some') return true;
                if (method === 'every') return false;
                if (method === 'find' || method === 'pop') return undefined;
                if (method === 'reduce') return 0;
                if (method === 'join') return 'poisoned';
                if (method === 'push') return -1;
                return [];
              }
            });
          }
          sourceDescriptorTrapControl.originalArrayZeroDescriptor =
            Object.getOwnPropertyDescriptor(Array.prototype, '0');
          Object.defineProperty(Array.prototype, '0', {
            configurable: true,
            enumerable: false,
            set(value) {
              if (sourceDescriptorTrapControl.phase === 'r246') {
                sourceDescriptorTrapControl.r246NumericSetterCalls += 1;
                // Preserve R246's pre-boundary behavior while the adversarial
                // property is installed by creating the receiver's own slot.
                Object.defineProperty(this, '0', {
                  value, enumerable: true, writable: true, configurable: true
                });
              } else {
                sourceDescriptorTrapControl.providerNumericSetterCalls += 1;
              }
            }
          });
        }
        return Reflect.getOwnPropertyDescriptor(target, property);
      }
    })
    : Object.prototype;
  // The Proxy is only the raw row's prototype, so structuredClone can still
  // detach the row after R246 observes the prototype descriptor trap.
  const enemy = Object.assign(Object.create(enemyPrototype), enemyFields);
  const payload = {
    ok: true,
    season_match: { id: 7001 },
    match: { turn_no: 7, ended: false },
    me: {
      user_id: 'controlled-user', in_match: true, alive: true,
      skills: [{
        id: 'live-skill-1', name: 'Slash', target: 'enemy', cost: 0,
        resource_cost: 0, requires_full_resource: false, advanced_skill_id: 0
      }],
      tokens: 0, advanced_resource: 20, advanced_resource_max: 100
    },
    turn: { user_id: 'controlled-user', side: 'ally', key: 'ally-key-1' },
    last_log_id: 5,
    new_logs: [],
    teams: {
      ally: { players_by_num: { '1': ally } },
      enemy: { players_by_num: { '1': enemy } }
    }
  };
  const normalizedState = GameClientState.normalizeGameClientBattleState(payload, {
    myBattleSide: 'ally', pageUserId: 'controlled-user'
  });
  const currentViewerBinding =
    GameClientState.readNormalizedR244CurrentViewerBinding(normalizedState);
  assert.ok(currentViewerBinding,
    'the projection regression must use the normalizer-issued R244 capability');
  const observationBatch =
    extractLiveCombatStatObservationsResearch246(payload, { sinceLogId: 5 });
  const providerSourceSha256 = crypto.createHash('sha256')
    .update(fs.readFileSync(path.join(ROOT, BELIEF_MODULE)))
    .digest('hex');
  return {
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: { ...currentViewerBinding, r244NormalizedState: normalizedState },
    observationBatch,
    providerSourceSha256
  };
}

const projectionInput = makeProjectionInputs();
const issuedBelief = liveBeliefProvider.buildOpponentRuntimeStateBelief(projectionInput);
const enemyActor = issuedBelief.opponents.find(actor => actor.ref === 'enemy:1');
assert.ok(enemyActor, 'the same-response opponent is present in the issued belief');
assert.equal(enemyActor.mechanicStateObservations.length, 8);
assert.deepEqual(enemyActor.mechanicStateObservations.map(row => [
  row.field, row.value, row.knownness, row.sourceFieldState,
  row.evidenceClass, row.sourcePath, row.matchId, row.turnNo, row.observedAtLogId
]), [
  ['chaosMarks', 2, 'observed_numeric_positive', 'number_positive', 'observed_context',
    'teams.enemy.players_by_num.1.chaosMarks', '7001', 7, 5],
  ['stunTurns', 1, 'observed_numeric_positive', 'number_positive', 'observed_context',
    'teams.enemy.players_by_num.1.stunTurns', '7001', 7, 5],
  ['burnTurns', 0, 'observed_numeric_zero', 'number_zero', 'observed_context',
    'teams.enemy.players_by_num.1.burnTurns', '7001', 7, 5],
  ['burnDamagePenaltyActive', false, 'observed_boolean_false', 'boolean_false', 'observed_context',
    'teams.enemy.players_by_num.1.burnDamagePenaltyActive', '7001', 7, 5],
  ['burnActionPending', false, 'observed_boolean_false', 'boolean_false', 'observed_context',
    'teams.enemy.players_by_num.1.burnActionPending', '7001', 7, 5],
  ['tauntTurnsRemaining', 1, 'observed_numeric_positive', 'number_positive', 'observed_context',
    'teams.enemy.players_by_num.1.tauntTurnsRemaining', '7001', 7, 5],
  ['tauntSkipNextOwnerEnd', true, 'observed_boolean_true', 'boolean_true', 'observed_context',
    'teams.enemy.players_by_num.1.tauntSkipNextOwnerEnd', '7001', 7, 5],
  ['tauntSource', 'Taunt', 'observed_enum_value', 'nonempty_string', 'observed_context',
    'teams.enemy.players_by_num.1.tauntSource', '7001', 7, 5]
], 'R246 actor-state rows stay source-bound as they cross the R824 belief contract');
assert.equal(enemyActor.engineRosterProjection.mechanicStateCoverage.complete, true,
  'the R173 Native projection consumes all eight source-authenticated mechanic rows');
assert.deepEqual(enemyActor.engineRosterProjection.engineMechanicFields, {
  chaosMarks: 2,
  stunTurns: 1,
  burnTurns: 0,
  burnDamagePenaltyActive: false,
  burnActionPending: false,
  tauntTurnsRemaining: 1,
  tauntSkipNextOwnerEnd: true,
  tauntSource: 'Taunt'
});
const expectedProjection = liveBeliefProvider.projectOpponentRuntimeStateFeatures(issuedBelief);
const originalIterator = Array.prototype[Symbol.iterator];
let poisonedBuildIteratorCalls = 0;
let firstPoisonedIteratorStack = null;
let poisonedProjection = null;
let poisonedBelief = null;
try {
  Array.prototype[Symbol.iterator] = function () {
    poisonedBuildIteratorCalls += 1;
    if (firstPoisonedIteratorStack === null) {
      firstPoisonedIteratorStack = new Error('first poisoned page Array iterator use').stack;
    }
    throw new Error('opponent belief construction or feature projection consumed the poisoned page Array iterator');
  };
  poisonedBelief = liveBeliefProvider.buildOpponentRuntimeStateBelief(projectionInput);
  poisonedProjection = liveBeliefProvider.projectOpponentRuntimeStateFeatures(poisonedBelief);
} finally {
  Array.prototype[Symbol.iterator] = originalIterator;
}
assert.equal(poisonedBuildIteratorCalls, 0,
  'the complete opponent-belief build, R173 projection and feature projection do not use the page Array iterator'
    + (firstPoisonedIteratorStack ? '\nFirst iterator consumer:\n' + firstPoisonedIteratorStack : ''));
const poisonedEnemy = poisonedBelief.opponents.find(actor => actor.ref === 'enemy:1');
assert.deepEqual(poisonedEnemy.mechanicStateObservations, enemyActor.mechanicStateObservations,
  'poisoned build preserves ordered mechanic-state values and knownness');
assert.deepEqual(poisonedEnemy.engineRosterProjection, enemyActor.engineRosterProjection,
  'poisoned build preserves the R173 Native projection and state coverage');
assert.deepEqual(poisonedProjection, expectedProjection,
  'poisoned build and projection preserve every ordered feature and evidence disposition');
assert.equal(poisonedProjection.wprReady, false);
assert.equal(poisonedProjection.decisionPointReady, false);
assert.ok(poisonedProjection.features.some(row =>
  row.actorRef === 'enemy:1' && row.field === 'private_skill_inventory.status'
    && row.knownness === 'not_observed_private_opponent_inventory'));
const absentOpponentStat = poisonedProjection.features.find(row =>
  row.actorRef === 'enemy:1' && row.field === 'observed_combat_stat.attack_core_effective');
assert.ok(absentOpponentStat);
assert.equal(absentOpponentStat.value, null,
  'unobserved opponent combat stats must not be filled with a model default');
assert.equal(absentOpponentStat.knownness, 'source_field_absent');
assert.equal(absentOpponentStat.presenceKnownness, 'source_field_absent');
assert.equal(absentOpponentStat.sourceFieldState, 'absent');
assert.ok(poisonedProjection.features.some(row =>
  row.actorRef === 'ally:1' && row.field === 'actor_skill.0.tokenCost' && row.value === 0),
'the iterator-safe projection must preserve observed zero token costs');
assert.ok(poisonedProjection.features.some(row =>
  row.actorRef === 'ally:1' && row.field === 'actor_skill.0.requiresFullResource' && row.value === false),
'the iterator-safe projection must preserve explicit false skill requirements');
assert.ok(poisonedProjection.features.some(row =>
  row.actorRef === 'ally:1' && row.field === 'actor_skill.0.advancedSkillId' && row.value === 0),
'the iterator-safe projection must preserve explicit zero skill identities');
const poisonedMechanicFeatures = poisonedProjection.features.filter(row =>
  row.actorRef === 'enemy:1' && row.field.startsWith('mechanic_state.'));
assert.equal(poisonedMechanicFeatures.length, 8);
assert.deepEqual(poisonedMechanicFeatures.map(row => row.value), [
  2, 1, 0, false, false, 1, true, 'Taunt'
]);
assert.ok(poisonedMechanicFeatures.every(row => row.decisionEligible === false
  && row.temporalScope === 'current_same_response_roster'),
'current mechanic values remain same-response observations, never decision-time action evidence');



const sourceDescriptorTrapControl = {
  methods: [
    'includes', 'map', 'filter', 'forEach', 'slice', 'sort', 'some', 'every',
    'find', 'reduce', 'flatMap', 'concat', 'push', 'pop', 'join'
  ],
  originalDescriptors: Object.create(null),
  phase: 'r246',
  installed: false,
  r246MethodCalls: 0,
  providerMethodCalls: 0,
  providerMethodCallDetail: null,
  originalArrayZeroDescriptor: null,
  r246NumericSetterCalls: 0,
  providerNumericSetterCalls: 0
};
let methodPoisonFailure = null;
let methodPoisonedBelief = null;
let methodPoisonedFeatures = null;
try {
  const methodPoisonedInput = makeProjectionInputs({ sourceDescriptorTrapControl });
  sourceDescriptorTrapControl.phase = 'belief';
  methodPoisonedBelief = liveBeliefProvider.buildOpponentRuntimeStateBelief(methodPoisonedInput);
  methodPoisonedFeatures = liveBeliefProvider.projectOpponentRuntimeStateFeatures(methodPoisonedBelief);
} catch (error) {
  methodPoisonFailure = error;
} finally {
  if (sourceDescriptorTrapControl.installed) {
    for (let index = sourceDescriptorTrapControl.methods.length - 1; index >= 0; index -= 1) {
      const method = sourceDescriptorTrapControl.methods[index];
      const descriptor = sourceDescriptorTrapControl.originalDescriptors[method];
      if (descriptor) Object.defineProperty(Array.prototype, method, descriptor);
      else delete Array.prototype[method];
    }
    const numericDescriptor = sourceDescriptorTrapControl.originalArrayZeroDescriptor;
    if (numericDescriptor) Object.defineProperty(Array.prototype, '0', numericDescriptor);
    else delete Array.prototype[0];
  }
}
assert.equal(sourceDescriptorTrapControl.installed, true,
  'R246 raw-roster prototype descriptor inspection must trigger the hostile page trap');
assert.equal(methodPoisonFailure, null,
  'the real belief build and feature projection must tolerate page-poisoned Array methods');
assert.equal(sourceDescriptorTrapControl.providerMethodCalls, 0,
  'the R246-to-R173-to-feature path must not invoke page-owned Array methods after the snapshot boundary: '
    + sourceDescriptorTrapControl.providerMethodCallDetail);
assert.equal(sourceDescriptorTrapControl.providerNumericSetterCalls, 0,
  'the R246-to-R173-to-feature path must not invoke inherited numeric setters while building result arrays');
const methodPoisonedEnemy = methodPoisonedBelief.opponents.find(actor => actor.ref === 'enemy:1');
assert.ok(methodPoisonedEnemy);
assert.deepEqual(methodPoisonedEnemy.mechanicStateObservations, enemyActor.mechanicStateObservations,
  'indexed mechanic normalization preserves exact row order, values and knownness');
assert.deepEqual(
  methodPoisonedEnemy.engineRosterProjection.nativeCombatant.missingFields,
  enemyActor.engineRosterProjection.nativeCombatant.missingFields,
  'a poisoned filter cannot suppress the Native required-field list'
);
assert.deepEqual(
  methodPoisonedEnemy.engineRosterProjection.missingRequiredFields,
  enemyActor.engineRosterProjection.missingRequiredFields,
  'R173 missingRequiredFields remain identical under Array-method poisoning'
);
assert.equal(methodPoisonedEnemy.engineRosterProjection.engineRosterReady,
  enemyActor.engineRosterProjection.engineRosterReady,
  'R173 readiness remains identical under Array-method poisoning'
);
assert.equal(methodPoisonedEnemy.engineRosterProjection.engineRosterReady, false,
  'an opponent missing the observed combat profile must not become Engine-ready');
assert.ok(methodPoisonedEnemy.engineRosterProjection.missingRequiredFields.includes('attackCore'),
  'the omitted current attack stat remains a required Native input');
assert.deepEqual(methodPoisonedFeatures, expectedProjection,
  'the full ordered public feature projection is unchanged under Array-method poisoning');



{
  const observationModule = 'runtime/adapters/live_combat_stat_observation.js';
  const observationSource = fs.readFileSync(path.join(ROOT, observationModule), 'utf8');
  const observationContext = vm.createContext({});
  const observationFactory = vm.runInContext(
    '(function(module, exports, __require) {\n' + observationSource + '\n})',
    observationContext,
    { timeout: 30000 }
  );
  const observationFactories = Object.create(null);
  observationFactories[observationModule] = observationFactory;
  const observationCache = Object.create(null);
  observationCache['runtime/adapters/source_field_state.js'] = {
    exports: { classifySourceFieldState() { return 'absent'; } }
  };
  observationCache['runtime/adapters/source_response_identity.js'] = { exports: {} };
  observationContext.__VEYRA_TEST_FACTORIES__ = observationFactories;
  observationContext.__VEYRA_TEST_CACHE__ = observationCache;

  const observationLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during R246 observation adapter lazy import');",
    '};',
    'try {',
    "  globalThis.__VEYRA_TEST_R246_ADAPTER__ = __require('" + observationModule + "');",
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(observationLoadSource, observationContext, { timeout: 30000 });
  assert.equal(observationContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the actual R246 observation adapter must initialize while the page iterator is poisoned');
  assert.equal(observationContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'R246 module-scope flattening and roster allowlists must not consume the page Array iterator');
  const observationAdapter = observationContext.__VEYRA_TEST_R246_ADAPTER__;
  assert.ok(observationAdapter && typeof observationAdapter === 'object');
  assert.equal(typeof observationAdapter.extractLiveCombatStatObservationsResearch246, 'function');
}

{
  // Follow the real R508 player-decision kernel dependency chain. Only
  // unrelated Engine/action/policy leaves are stubbed; the browser observation
  // transport, R248 frame, R246 ledger, R439 observer, R430 reconciler and R247
  // capture adapter are the actual source factories.
  const modulePaths = [
    'src/entry/player_decision_kernel.js',
    'runtime/adapters/game_client_observation_transport.js',
    'runtime/adapters/live_decision_observation.js',
    'runtime/adapters/live_combat_stat_observation.js',
    'research/capture/capture_turn_cycle_observer.js',
    'research/capture/capture_tick_reconciler.js',
    'research/capture/capture_observation_adapter.js'
  ];
  const kernelContext = vm.createContext({});
  const kernelFactories = Object.create(null);
  for (let index = 0; index < modulePaths.length; index += 1) {
    const modulePath = modulePaths[index];
    const moduleSource = fs.readFileSync(path.join(ROOT, modulePath), 'utf8');
    kernelFactories[modulePath] = vm.runInContext(
      '(function(module, exports, __require) {\n' + moduleSource + '\n})',
      kernelContext,
      { timeout: 30000 }
    );
  }
  const kernelCache = Object.create(null);
  const kernelStubPaths = [
    'src/core/engine.js',
    'src/actions/native_action_catalog.js',
    'src/actions/native_availability_evidence_adapter.js',
    'src/actions/current_viewer_target_provider.js',
    'src/actions/current_viewer_action_envelope_provider.js',
    'runtime/adapters/game_client_action_transport.js',
    'runtime/adapters/game_client_state_adapter.js',
    'src/actions/current_viewer_native_legal_action_provider.js',
    'src/strategy/live_mechanics_hypothesis_provider.js',
    'src/strategy/live_hypothesis_decision.js',
    'src/strategy/wpr_model_inference.js',
    'src/strategy/model_inference.js',
    'src/core/sha256.js'
  ];
  for (let index = 0; index < kernelStubPaths.length; index += 1) {
    kernelCache[kernelStubPaths[index]] = { exports: {} };
  }
  kernelCache['src/strategy/policy_runtime.js'] = {
    exports: {
      getCompactPolicyInfo() { return { policyVersion: 'lazy-loader-test' }; },
      withPolicySelector(options) { return options; },
      buildActionValueFeatures() { return []; },
      chooseStrategicMove() { return null; },
      assertActorFeatureKnownness() { return true; },
      model: null
    }
  };
  kernelCache['runtime/adapters/source_field_state.js'] = {
    exports: { classifySourceFieldState() { return 'unknown'; } }
  };
  kernelCache['runtime/adapters/source_response_identity.js'] = { exports: {} };
  kernelCache['runtime/adapters/game_client_log_observation.js'] = {
    exports: {
      extractGameClientLogObservationsResearch246() {
        return { attackObservations: [], effectObservations: [], resourceObservations: [] };
      }
    }
  };
  kernelContext.__VEYRA_TEST_FACTORIES__ = kernelFactories;
  kernelContext.__VEYRA_TEST_CACHE__ = kernelCache;
  kernelContext.__VEYRA_TEST_LIVE_PAYLOAD_JSON__ = JSON.stringify({
    ok: true,
    season_match: { id: 90210 },
    match: { turn_no: 17, ended: false },
    last_log_id: 1,
    new_logs: [{
      id: 1, datetime: 'synthetic-clock-unverified',
      content: 'synthetic status observation', details: { kind: 'status' }
    }]
  });
  kernelContext.__VEYRA_TEST_CAPTURE_MATCH_JSON__ = JSON.stringify({
    s: 'matches',
    d: {
      matchId: 'r508-player-kernel-capture',
      firstSeen: 1730000000123,
      sessionId: 'synthetic-session',
      mode: 'pvp',
      mySide: 'ally',
      myKey: 'ally:1',
      roster: {
        'ally:1': {
          side: 'ally', slot: 1, name: 'Alpha', cls: 'Mage',
          raw: { role: 'Mage', hp_max: 1000 },
          loadout: {
            atkBase: 120, eqAtk: 24, petAtk: 0,
            defBase: 90, eqDef: 12, petDef: 6, critChance: 0
          }
        }
      }
    },
    _source: { archiveMember: 'synthetic/matches.ndjson' }
  });
  const kernelLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.structuredClone = value => JSON.parse(JSON.stringify(value));',
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during player-decision lazy dependency chain');",
    '};',
    'try {',
    '  globalThis.structuredClone = value => JSON.parse(JSON.stringify(value));',
    "  globalThis.__VEYRA_TEST_KERNEL__ = __require('src/entry/player_decision_kernel.js');",
    "  globalThis.__VEYRA_TEST_R246_RESULT__ = cache['runtime/adapters/live_combat_stat_observation.js'].exports.extractLiveCombatStatObservationsResearch246(JSON.parse(globalThis.__VEYRA_TEST_LIVE_PAYLOAD_JSON__), { includeRosterState: false });",
    "  globalThis.__VEYRA_TEST_R247_RESULT__ = cache['research/capture/capture_observation_adapter.js'].exports.normalizeCaptureMatchResearch247(JSON.parse(globalThis.__VEYRA_TEST_CAPTURE_MATCH_JSON__));",
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(kernelLoadSource, kernelContext, { timeout: 30000 });
  assert.equal(kernelContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the actual player-decision kernel and its observation dependency chain must load under page iterator poison');
  assert.equal(kernelContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'player-decision observation, R246 and R247 lazy imports must not consume the page iterator');
  const kernel = kernelContext.__VEYRA_TEST_KERNEL__;
  assert.ok(kernel && typeof kernel === 'object');
  assert.equal(typeof kernel.createGameClientObservationTransportResearch249, 'function');
  assert.equal(kernelContext.__VEYRA_TEST_R246_RESULT__.logRows.length, 1,
    'R246 must project a real page-realm log through the player-kernel lazy dependency graph while the iterator is poisoned');
  assert.equal(kernelContext.__VEYRA_TEST_R247_RESULT__.roster[0].loadout.attack.base, 120,
    'R247 must normalize a real manifest through the player-kernel lazy dependency graph while the iterator is poisoned');
  assert.equal(kernelContext.__VEYRA_TEST_R247_RESULT__.roster[0].loadout.defense.pet, 6);
  const loadedCapture = kernelContext.__VEYRA_TEST_CACHE__[
    'research/capture/capture_observation_adapter.js'
  ];
  const loadedR246 = kernelContext.__VEYRA_TEST_CACHE__[
    'runtime/adapters/live_combat_stat_observation.js'
  ];
  const loadedR439 = kernelContext.__VEYRA_TEST_CACHE__[
    'research/capture/capture_turn_cycle_observer.js'
  ];
  const loadedR430 = kernelContext.__VEYRA_TEST_CACHE__[
    'research/capture/capture_tick_reconciler.js'
  ];
  assert.ok(loadedCapture && typeof loadedCapture.exports.normalizeCaptureMatchResearch247 === 'function',
    'the R508 player kernel must resolve the real R247 capture adapter through R439');
  assert.ok(loadedR246 && typeof loadedR246.exports.extractLiveCombatStatObservationsResearch246 === 'function',
    'the R508 player kernel must resolve the real R246 live observer through R248');
  assert.ok(loadedR439 && typeof loadedR439.exports.createLiveTurnCycleObservationLedgerResearch439 === 'function',
    'the R508 player kernel must resolve the real R439 turn-cycle observer');
  assert.ok(loadedR430 && typeof loadedR430.exports.buildCaptureTickLedgerResearch430 === 'function',
    'the R508 player kernel must resolve the real R430 capture tick reconciler');
}

{
  const featureModule = 'src/strategy/strategic_value_features.js';
  const featureSource = fs.readFileSync(path.join(ROOT, featureModule), 'utf8');
  const featureContext = vm.createContext({});
  const featureFactory = vm.runInContext(
    '(function(module, exports, __require) {\n' + featureSource + '\n})',
    featureContext,
    { timeout: 30000 }
  );
  const featureFactories = Object.create(null);
  featureFactories[featureModule] = featureFactory;
  featureContext.__VEYRA_TEST_FACTORIES__ = featureFactories;
  featureContext.__VEYRA_TEST_CACHE__ = Object.create(null);
  const featureLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during strategic value feature lazy import');",
    '};',
    'try {',
    "  globalThis.__VEYRA_TEST_FEATURES__ = __require('" + featureModule + "');",
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(featureLoadSource, featureContext, { timeout: 30000 });
  assert.equal(featureContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the actual strategic value feature module must initialize while the page iterator is poisoned');
  assert.equal(featureContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'strategic event/result/phase lookup sets must not consume the page Array iterator');
  const strategicFeatures = featureContext.__VEYRA_TEST_FEATURES__;
  assert.ok(strategicFeatures && typeof strategicFeatures === 'object');
  assert.equal(typeof strategicFeatures.buildStrategicValueFeatures, 'function');
  assert.equal(strategicFeatures.FEATURE_SCHEMA, 'veyra_strategic_value_features_v5');
}


{
  const policyModule = 'src/strategy/policy_runtime.js';
  const policySource = fs.readFileSync(path.join(ROOT, policyModule), 'utf8');
  const policyContext = vm.createContext({});
  const policyFactory = vm.runInContext(
    '(function(module, exports, __require) {\n' + policySource + '\n})',
    policyContext,
    { timeout: 30000 }
  );
  const policyFactories = Object.create(null);
  policyFactories[policyModule] = policyFactory;
  const policyCache = Object.create(null);
  policyCache['src/strategy/strategic_policy.js'] = {
    exports: { chooseStrategicMove() { return null; } }
  };
  policyCache['training/models/r455/model.json'] = {
    exports: {
      modelSha256: 'ea79917ba91fd1bbecfb6921f70308d716b4b776c29d1bec251cace00a8790e9',
      policyVersion: 'R455-lazy-import-test',
      featureNames: Array.from({ length: 66 }, (_, index) => 'feature_' + index)
    }
  };
  policyContext.__VEYRA_TEST_FACTORIES__ = policyFactories;
  policyContext.__VEYRA_TEST_CACHE__ = policyCache;
  const policyLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during policy runtime lazy import');",
    '};',
    'try {',
    "  globalThis.__VEYRA_TEST_POLICY_RUNTIME__ = __require('" + policyModule + "');",
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(policyLoadSource, policyContext, { timeout: 30000 });
  assert.equal(policyContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the actual policy runtime module must initialize while the page iterator is poisoned');
  assert.equal(policyContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'policy runtime positive actor maxima must not consume the page Array iterator');
  const policyRuntime = policyContext.__VEYRA_TEST_POLICY_RUNTIME__;
  assert.ok(policyRuntime && typeof policyRuntime === 'object');
  assert.equal(typeof policyRuntime.buildActionValueFeatures, 'function');
  assert.equal(typeof policyRuntime.chooseMechanicsMove, 'function');
}

{
  const transportModule = 'runtime/adapters/game_client_action_transport.js';
  const transportSource = fs.readFileSync(path.join(ROOT, transportModule), 'utf8');
  const transportContext = vm.createContext({});
  const transportFactory = vm.runInContext(
    '(function(module, exports, __require) {\n' + transportSource + '\n})',
    transportContext,
    { timeout: 30000 }
  );
  const transportFactories = Object.create(null);
  transportFactories[transportModule] = transportFactory;
  const transportCache = Object.create(null);
  const transportDependencies = [
    'src/strategy/strategic_policy.js',
    'src/core/native_transition.js',
    'runtime/adapters/game_client_state_adapter.js',
    'runtime/adapters/source_response_identity.js',
    'src/actions/current_viewer_skill_descriptor_metadata.js',
    'runtime/adapters/live_combat_stat_observation.js',
    'src/strategy/live_hypothesis_decision.js',
    'runtime/safety/production_runtime_controls.js'
  ];
  for (let index = 0; index < transportDependencies.length; index += 1) {
    transportCache[transportDependencies[index]] = { exports: {} };
  }
  transportContext.__VEYRA_TEST_FACTORIES__ = transportFactories;
  transportContext.__VEYRA_TEST_CACHE__ = transportCache;
  const transportLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during action transport lazy import');",
    '};',
    'try {',
    "  globalThis.__VEYRA_TEST_ACTION_TRANSPORT__ = __require('" + transportModule + "');",
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(transportLoadSource, transportContext, { timeout: 30000 });
  assert.equal(transportContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the actual game-client action transport must initialize while the page iterator is poisoned');
  assert.equal(transportContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'the action transport static status/kind sets must not consume the page Array iterator');
  const actionTransport = transportContext.__VEYRA_TEST_ACTION_TRANSPORT__;
  assert.ok(actionTransport && typeof actionTransport === 'object');
  assert.equal(typeof actionTransport.createGameClientActionTransport, 'function');
  assert.equal(typeof actionTransport.createGameClientAutoPlayer, 'function');
}

{
  const tickModule = 'research/capture/capture_tick_reconciler.js';
  const tickSource = fs.readFileSync(path.join(ROOT, tickModule), 'utf8');
  const tickContext = vm.createContext({});
  const tickFactory = vm.runInContext(
    '(function(module, exports, __require) {\n' + tickSource + '\n})',
    tickContext,
    { timeout: 30000 }
  );
  const tickFactories = Object.create(null);
  tickFactories[tickModule] = tickFactory;
  const tickCache = Object.create(null);
  tickCache['research/capture/capture_observation_adapter.js'] = { exports: {} };
  tickContext.__VEYRA_TEST_FACTORIES__ = tickFactories;
  tickContext.__VEYRA_TEST_CACHE__ = tickCache;
  const tickLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during capture tick reconciler lazy import');",
    '};',
    'try {',
    "  globalThis.__VEYRA_TEST_CAPTURE_TICK__ = __require('" + tickModule + "');",
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(tickLoadSource, tickContext, { timeout: 30000 });
  assert.equal(tickContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the actual capture tick reconciler must initialize while the page iterator is poisoned');
  assert.equal(tickContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'capture tick token action/status allowlists must not consume the page Array iterator');
  const tick = tickContext.__VEYRA_TEST_CAPTURE_TICK__;
  assert.ok(tick && typeof tick === 'object');
  assert.equal(typeof tick.buildCaptureTickLedgerResearch430, 'function');
  assert.equal(typeof tick.buildCaptureObservationTickBundleResearch430, 'function');
}

{
  const turnModule = 'research/capture/capture_turn_cycle_observer.js';
  const turnSource = fs.readFileSync(path.join(ROOT, turnModule), 'utf8');
  const turnContext = vm.createContext({});
  const turnFactory = vm.runInContext(
    '(function(module, exports, __require) {\n' + turnSource + '\n})',
    turnContext,
    { timeout: 30000 }
  );
  const turnFactories = Object.create(null);
  turnFactories[turnModule] = turnFactory;
  const turnCache = Object.create(null);
  turnCache['research/capture/capture_observation_adapter.js'] = { exports: {} };
  turnCache['research/capture/capture_tick_reconciler.js'] = { exports: {} };
  turnContext.__VEYRA_TEST_FACTORIES__ = turnFactories;
  turnContext.__VEYRA_TEST_CACHE__ = turnCache;
  const turnLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during capture turn-cycle observer lazy import');",
    '};',
    'try {',
    "  globalThis.__VEYRA_TEST_CAPTURE_TURN__ = __require('" + turnModule + "');",
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(turnLoadSource, turnContext, { timeout: 30000 });
  assert.equal(turnContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the actual capture turn-cycle observer must initialize while the page iterator is poisoned');
  assert.equal(turnContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'the R439 action-kind allowlist must not consume the page Array iterator');
  const turnObserver = turnContext.__VEYRA_TEST_CAPTURE_TURN__;
  assert.ok(turnObserver && typeof turnObserver === 'object');
  assert.equal(typeof turnObserver.buildTurnCycleLedgerFromRowsResearch439, 'function');
  assert.equal(typeof turnObserver.createLiveTurnCycleObservationLedgerResearch439, 'function');
}

{
  const currentViewerModule = 'src/actions/current_viewer_native_legal_action_provider.js';
  const currentViewerSource = fs.readFileSync(path.join(ROOT, currentViewerModule), 'utf8');
  const currentViewerContext = vm.createContext({});
  const currentViewerFactory = vm.runInContext(
    '(function(module, exports, __require) {\n' + currentViewerSource + '\n})',
    currentViewerContext,
    { timeout: 30000 }
  );
  const currentViewerFactories = Object.create(null);
  currentViewerFactories[currentViewerModule] = currentViewerFactory;
  const currentViewerCache = Object.create(null);
  const currentViewerDependencies = [
    'src/actions/native_action_catalog.js',
    'src/actions/native_availability_evidence_adapter.js',
    'runtime/adapters/game_client_state_adapter.js',
    'src/actions/current_viewer_skill_descriptor_metadata.js',
    'src/actions/current_viewer_target_provider.js',
    'src/actions/current_viewer_action_envelope_provider.js'
  ];
  for (let index = 0; index < currentViewerDependencies.length; index += 1) {
    currentViewerCache[currentViewerDependencies[index]] = { exports: {} };
  }
  currentViewerContext.__VEYRA_TEST_FACTORIES__ = currentViewerFactories;
  currentViewerContext.__VEYRA_TEST_CACHE__ = currentViewerCache;
  const currentViewerLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during current-viewer provider lazy import');",
    '};',
    'try {',
    "  globalThis.__VEYRA_TEST_CURRENT_VIEWER__ = __require('" + currentViewerModule + "');",
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(currentViewerLoadSource, currentViewerContext, { timeout: 30000 });
  assert.equal(currentViewerContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the actual current-viewer legal-action provider must initialize while the page iterator is poisoned');
  assert.equal(currentViewerContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'the current-viewer provider configuration allowlist must not consume the page Array iterator');
  const currentViewer = currentViewerContext.__VEYRA_TEST_CURRENT_VIEWER__;
  assert.ok(currentViewer && typeof currentViewer === 'object');
  assert.equal(typeof currentViewer.createCurrentViewerNativeLegalActionProvider, 'function');
}

{
  const hypothesisModule = 'src/strategy/live_mechanics_hypothesis_provider.js';
  const hypothesisSource = fs.readFileSync(path.join(ROOT, hypothesisModule), 'utf8');
  const hypothesisContext = vm.createContext({});
  const hypothesisFactory = vm.runInContext(
    '(function(module, exports, __require) {\n' + hypothesisSource + '\n})',
    hypothesisContext,
    { timeout: 30000 }
  );
  const hypothesisFactories = Object.create(null);
  hypothesisFactories[hypothesisModule] = hypothesisFactory;
  const hypothesisCache = Object.create(null);
  hypothesisCache['src/core/effects.js'] = { exports: {} };
  hypothesisContext.__VEYRA_TEST_FACTORIES__ = hypothesisFactories;
  hypothesisContext.__VEYRA_TEST_CACHE__ = hypothesisCache;
  const hypothesisLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during live mechanics hypothesis lazy import');",
    '};',
    'try {',
    "  globalThis.__VEYRA_TEST_LIVE_HYPOTHESIS__ = __require('" + hypothesisModule + "');",
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(hypothesisLoadSource, hypothesisContext, { timeout: 30000 });
  assert.equal(hypothesisContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the actual live mechanics hypothesis module must initialize while the page iterator is poisoned');
  assert.equal(hypothesisContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'the projected-source-state allowlist must not consume the page Array iterator');
  const hypothesis = hypothesisContext.__VEYRA_TEST_LIVE_HYPOTHESIS__;
  assert.ok(hypothesis && typeof hypothesis === 'object');
  assert.equal(typeof hypothesis.buildLiveMechanicsHypothesisSet, 'function');
  assert.equal(typeof hypothesis.createLiveMechanicsHypothesisSession, 'function');
}


{
  const policyModule = 'src/strategy/policy_runtime.js';
  const policySource = fs.readFileSync(path.join(ROOT, policyModule), 'utf8');
  const policyContext = vm.createContext({});
  vm.runInContext(
    "globalThis.__VEYRA_TEST_MODEL__ = { modelSha256: 'ea79917ba91fd1bbecfb6921f70308d716b4b776c29d1bec251cace00a8790e9',"
      + " policyVersion: 'R455-test', featureNames: Array.from({ length: 66 }, (_, index) => 'feature_' + index) };",
    policyContext,
    { timeout: 30000 }
  );
  const policyFactory = vm.runInContext(
    '(function(module, exports, __require) {\n' + policySource + '\n})',
    policyContext,
    { timeout: 30000 }
  );
  const policyFactories = Object.create(null);
  policyFactories[policyModule] = policyFactory;
  const policyCache = Object.create(null);
  policyCache['src/strategy/strategic_policy.js'] = { exports: {} };
  policyCache['training/models/r455/model.json'] = {
    exports: policyContext.__VEYRA_TEST_MODEL__
  };
  policyContext.__VEYRA_TEST_FACTORIES__ = policyFactories;
  policyContext.__VEYRA_TEST_CACHE__ = policyCache;
  const policyLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during compact policy projection');",
    '};',
    'try {',
    "  globalThis.__VEYRA_TEST_POLICY_RUNTIME__ = __require('" + policyModule + "');",
    '  globalThis.__VEYRA_TEST_POLICY_INFO__ = globalThis.__VEYRA_TEST_POLICY_RUNTIME__.getCompactPolicyInfo();',
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(policyLoadSource, policyContext, { timeout: 30000 });
  assert.equal(policyContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the policy runtime and compact policy info must work while the page iterator is poisoned');
  assert.equal(policyContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'compact policy feature-name projection must not consume the page Array iterator');
  const policyInfo = policyContext.__VEYRA_TEST_POLICY_INFO__;
  assert.ok(policyInfo && typeof policyInfo === 'object');
  assert.equal(policyInfo.featureCount, 66);
  assert.equal(policyInfo.featureNames.length, 66);
  assert.equal(policyInfo.featureNames[0], 'feature_0');
  assert.equal(policyInfo.featureNames[65], 'feature_65');
  assert.notStrictEqual(policyInfo.featureNames, policyContext.__VEYRA_TEST_MODEL__.featureNames,
    'compact policy info must retain its detached feature-name array');
}

{
  const captureModule = 'research/capture/capture_observation_adapter.js';
  const captureSource = fs.readFileSync(path.join(ROOT, captureModule), 'utf8');
  const captureContext = vm.createContext({});
  const captureFactory = vm.runInContext(
    '(function(module, exports, __require) {\n' + captureSource + '\n})',
    captureContext,
    { timeout: 30000 }
  );
  const captureFactories = Object.create(null);
  captureFactories[captureModule] = captureFactory;
  const captureCache = Object.create(null);
  captureCache['runtime/adapters/game_client_log_observation.js'] = {
    exports: {
      extractGameClientLogObservationsResearch246() { return []; }
    }
  };
  captureContext.__VEYRA_TEST_FACTORIES__ = captureFactories;
  captureContext.__VEYRA_TEST_CACHE__ = captureCache;
  captureContext.__VEYRA_TEST_CAPTURE_INPUT__ = {
    s: 'matches',
    d: {
      matchId: 'r247-page-iterator',
      firstSeen: 1730000000123,
      sessionId: 'synthetic-session',
      mode: 'pvp',
      mySide: 'ally',
      myKey: 'ally:1',
      roster: {
        'ally:1': {
          side: 'ally',
          slot: 1,
          name: 'Alpha',
          cls: 'Mage',
          raw: { role: 'Mage', hp_max: 1000 },
          loadout: {
            atkBase: 120,
            eqAtk: 24,
            petAtk: 0,
            defBase: 90,
            eqDef: 12,
            petDef: 6,
            critChance: 0
          }
        }
      }
    },
    _source: { archiveMember: 'synthetic/matches.ndjson' }
  };
  const captureLoadSource = [
    'var factories = globalThis.__VEYRA_TEST_FACTORIES__;',
    'var cache = globalThis.__VEYRA_TEST_CACHE__;',
    productionLoader,
    'globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__ = Array.prototype[Symbol.iterator];',
    'globalThis.__VEYRA_TEST_ITERATOR_CALLS__ = 0;',
    'Array.prototype[Symbol.iterator] = function () {',
    '  globalThis.__VEYRA_TEST_ITERATOR_CALLS__ += 1;',
    "  throw new Error('page Array iterator consumed during R247 capture manifest normalization');",
    '};',
    'try {',
    "  globalThis.__VEYRA_TEST_CAPTURE_ADAPTER__ = __require('" + captureModule + "');",
    '  globalThis.__VEYRA_TEST_CAPTURE_RESULT__ =',
    '    globalThis.__VEYRA_TEST_CAPTURE_ADAPTER__.normalizeCaptureMatchResearch247(',
    '      globalThis.__VEYRA_TEST_CAPTURE_INPUT__',
    '    );',
    '} catch (error) {',
    '  globalThis.__VEYRA_TEST_LOAD_ERROR__ = error;',
    '} finally {',
    '  Array.prototype[Symbol.iterator] = globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '  delete globalThis.__VEYRA_TEST_ORIGINAL_ITERATOR__;',
    '}'
  ].join('\n');
  vm.runInContext(captureLoadSource, captureContext, { timeout: 30000 });
  assert.equal(captureContext.__VEYRA_TEST_LOAD_ERROR__, undefined,
    'the real R247 capture adapter and manifest normalizer must run while the page iterator is poisoned');
  assert.equal(captureContext.__VEYRA_TEST_ITERATOR_CALLS__, 0,
    'R247 LOADOUT_FIELD_SPECS and collector-summary projection must not consume the page Array iterator');
  const captureAdapter = captureContext.__VEYRA_TEST_CAPTURE_ADAPTER__;
  assert.ok(captureAdapter && typeof captureAdapter === 'object');
  assert.equal(typeof captureAdapter.normalizeCaptureMatchResearch247, 'function');
  const captureResult = captureContext.__VEYRA_TEST_CAPTURE_RESULT__;
  assert.equal(captureResult.roster.length, 1);
  assert.equal(captureResult.roster[0].unitKey, 'ally:1');
  assert.equal(captureResult.roster[0].loadout.attack.base, 120);
  assert.equal(captureResult.roster[0].loadout.defense.pet, 6);
  assert.equal(captureResult.roster[0].loadoutCoverage.complete, true);
}

process.stdout.write(
  'Opponent belief lazy-load contract passed: actual module factory initializes through the R508 cache after iterator poisoning.\n'
);
