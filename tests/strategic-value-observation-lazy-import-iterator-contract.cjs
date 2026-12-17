'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const MODULE_ID = 'src/strategy/strategic_value_observation.js';
const SOURCE = fs.readFileSync(path.join(ROOT, MODULE_ID), 'utf8');
const BUILD_SCRIPT = fs.readFileSync(
  path.join(ROOT, 'scripts/build-headless-runtime.js'),
  'utf8'
);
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
const factories = Object.create(null);
factories[MODULE_ID] = factory;
const cache = Object.create(null);
cache['src/strategy/strategic_observation.js'] = {
  exports: { projectVeyraDecisionObservation: () => null }
};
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
  "  throw new Error('page Array iterator consumed during strategic value lazy import');",
  '};',
  'try {',
  "  globalThis.__VEYRA_TEST_PROVIDER__ = __require('" + MODULE_ID + "');",
  "  globalThis.__VEYRA_TEST_PROVIDER_SECOND_LOAD__ = __require('" + MODULE_ID + "');",
  "  globalThis.__VEYRA_TEST_TURN_CONTEXT__ = globalThis.__VEYRA_TEST_PROVIDER__.buildPublicTurnContext([], 'ally', { phase: 'before-action' });",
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
  'the actual strategic value module factory must initialize under the poisoned page iterator');
assert.equal(context.__VEYRA_TEST_ITERATOR_CALLS__, 0,
  'module-scope Set/Map initialization and public turn projection must not consume the page iterator');
assert.ok(provider && typeof provider === 'object');
assert.strictEqual(context.__VEYRA_TEST_PROVIDER_SECOND_LOAD__, provider,
  'the production module loader must cache the lazily imported strategic value provider');
assert.equal(typeof provider.buildPublicHistoryContext, 'function');
assert.equal(typeof provider.buildPublicTurnContext, 'function');
assert.equal(typeof provider.terminalWinProbability, 'function');
assert.equal(context.__VEYRA_TEST_TURN_CONTEXT__.available, true);
assert.equal(context.__VEYRA_TEST_TURN_CONTEXT__.phase, 'before_action',
  'the indexed public phase alias Map preserves the original normalization');

process.stdout.write(
  'Strategic value lazy-import contract passed through the R508 loader with a poisoned page iterator.\n'
);
