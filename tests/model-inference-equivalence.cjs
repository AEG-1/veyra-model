'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const cache = new Map();
function load(id) {
  if (cache.has(id)) return cache.get(id).exports;
  const file = path.join(root, id);
  const source = fs.readFileSync(file, 'utf8');
  const module = { exports: {} };
  cache.set(id, module);
  const fn = new Function('module', 'exports', '__require', '__nativeRequire', source);
  fn(module, module.exports, load, require);
  return module.exports;
}
const old = load('training/pipeline/engine_selfplay_learning.js');
const current = load('src/strategy/model_inference.js');
const model = JSON.parse(fs.readFileSync(path.join(root, 'training/models/r455/model.json'), 'utf8'));
assert.equal(old.validateActionValueModel(model), true);
assert.equal(current.validateActionValueModel(model), true);
const features = Object.fromEntries(model.featureNames.map((name, index) => [name, (index - 22) / 19]));
assert.equal(current.predictActionValue(model, features), old.predictActionValue(model, features));
assert.equal(current.predictActionUtility(model, features), old.predictActionUtility(model, features));
const sha = load('src/core/sha256.js');
assert.equal(sha.sha256Hex('abc'), crypto.createHash('sha256').update('abc').digest('hex'));
assert.equal(sha.sha256Hex({ z: 2, a: { y: false, x: null } }), old.digest({ z: 2, a: { y: false, x: null } }));
console.log('model inference refactor equivalence passed; R455 weights and predictions unchanged');
