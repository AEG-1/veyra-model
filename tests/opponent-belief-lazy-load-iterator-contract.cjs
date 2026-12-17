'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const BELIEF_MODULE = 'src/strategy/opponent_runtime_state_belief.js';
const SOURCE = fs.readFileSync(path.join(ROOT, BELIEF_MODULE), 'utf8');
const BUILD_SCRIPT = fs.readFileSync(
  path.join(ROOT, 'scripts/build-headless-runtime.js'),
  'utf8'
);

// Keep this regression tied to the maintained R508 loader contract. The
// production builder must keep its module cache and factory invocation shape.
const productionLoaderLine = BUILD_SCRIPT.split('\\n').find(line =>
  line.trim().startsWith('"  function __require(id) {')
);
assert.ok(productionLoaderLine, 'the R508 build must expose its generated module-loader body');
const productionLoader = JSON.parse(productionLoaderLine.trim().replace(/,$/, ''));
assert.match(productionLoader, /^  function __require\\(id\\)/);
assert.match(productionLoader, /factories\\[id\\]\\(module, module\\.exports, __require\\)/);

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
].join('\\n');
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

process.stdout.write(
  'Opponent belief lazy-load contract passed: actual module factory initializes through the R508 cache after iterator poisoning.\\n'
);
