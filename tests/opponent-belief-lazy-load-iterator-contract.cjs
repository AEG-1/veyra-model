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
function makeProjectionBelief() {
  const ally = {
    key: 'ally-key-1', user_id: 'controlled-user', alive: true, hp: 100, hp_max: 100,
    shield: 0, tokens: 0, tokens_max: 40, advanced_class_name: 'Warrior',
    advanced_resource: 20, advanced_resource_max: 100, advanced_resource_name: 'Rage',
    effects: []
  };
  const enemy = {
    key: 'enemy-key-1', alive: true, hp: 80, hp_max: 100, shield: 10,
    tokens: 3, tokens_max: 40, role: 'Mage', advanced_resource: 12,
    advanced_resource_max: 100, advanced_resource_name: 'Mana', effects: []
  };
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
  return liveBeliefProvider.buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: { ...currentViewerBinding, r244NormalizedState: normalizedState },
    observationBatch,
    providerSourceSha256
  });
}

const issuedBelief = makeProjectionBelief();
const expectedProjection = liveBeliefProvider.projectOpponentRuntimeStateFeatures(issuedBelief);
const originalIterator = Array.prototype[Symbol.iterator];
let projectionIteratorCalls = 0;
let poisonedProjection;
try {
  Array.prototype[Symbol.iterator] = function () {
    projectionIteratorCalls += 1;
    throw new Error('opponent feature projection consumed the poisoned page Array iterator');
  };
  poisonedProjection = liveBeliefProvider.projectOpponentRuntimeStateFeatures(issuedBelief);
} finally {
  Array.prototype[Symbol.iterator] = originalIterator;
}
assert.equal(projectionIteratorCalls, 0,
  'the real feature projector must not use the page-owned Array iterator');
assert.deepEqual(poisonedProjection, expectedProjection,
  'poisoned-iterator projection must preserve every ordered feature and evidence disposition');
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

process.stdout.write(
  'Opponent belief lazy-load contract passed: actual module factory initializes through the R508 cache after iterator poisoning.\n'
);
