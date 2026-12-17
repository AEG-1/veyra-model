'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { sha256Hex, stable } = require('../src/core/sha256.js');

const ordinary = {
  z: [{ gamma: 3, alpha: 1 }, 'tail'],
  a: { second: false, first: 'value' }
};
const special = Object.create(null);
special.__proto__ = { safe: true };
special.alpha = 7;
const input = { nested: ordinary, special, rows: [ordinary, special] };

const expectedStable = stable(input);
const expectedDigest = sha256Hex(input);
assert.equal(expectedDigest, crypto.createHash('sha256').update(expectedStable).digest('hex'));

const originalIterator = Array.prototype[Symbol.iterator];
let poisonedStable;
let poisonedDigest;
let poisonedNestedArrayStable;
let poisonedStringDigest;
let failure = null;
try {
  Array.prototype[Symbol.iterator] = function () {
    throw new Error('Array iterator must not be used by stable SHA-256 canonicalization');
  };
  poisonedStable = stable(input);
  poisonedDigest = sha256Hex(input);
  poisonedNestedArrayStable = stable([input, { z: 2, a: 1 }]);
  poisonedStringDigest = sha256Hex('iterator-independent');
} catch (error) {
  failure = error;
} finally {
  Array.prototype[Symbol.iterator] = originalIterator;
}

assert.equal(failure, null,
  'stable serialization and SHA-256 must survive a poisoned page Array iterator');
assert.equal(poisonedStable, expectedStable,
  'indexed object normalization must preserve sorted-key canonical JSON');
assert.equal(poisonedDigest, expectedDigest,
  'poisoned and ordinary canonicalization must produce identical SHA-256');
assert.equal(poisonedNestedArrayStable, stable([input, { z: 2, a: 1 }]),
  'nested objects inside arrays must remain deterministic');
assert.equal(poisonedStringDigest,
  crypto.createHash('sha256').update('iterator-independent').digest('hex'),
  'string hashing remains unchanged');

process.stdout.write('SHA-256 stable canonicalization survives a poisoned Array iterator\n');
