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

const arrayMethodNames = [
  'includes', 'map', 'filter', 'forEach', 'slice', 'sort', 'some', 'every',
  'find', 'reduce', 'flatMap', 'concat', 'push', 'pop', 'join'
];
const originalArrayMethodDescriptors = Object.create(null);
for (let index = 0; index < arrayMethodNames.length; index += 1) {
  const method = arrayMethodNames[index];
  originalArrayMethodDescriptors[method] = Object.getOwnPropertyDescriptor(Array.prototype, method);
}
const originalIteratorDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, Symbol.iterator);
const originalArrayZeroDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, '0');
let arrayMethodCalls = 0;
let iteratorCalls = 0;
let numericSetterCalls = 0;
let poisonedStable;
let poisonedDigest;
let poisonedNestedArrayStable;
let poisonedStringDigest;
let failure = null;
try {
  for (let index = 0; index < arrayMethodNames.length; index += 1) {
    const method = arrayMethodNames[index];
    Object.defineProperty(Array.prototype, method, {
      configurable: true,
      enumerable: false,
      writable: true,
      value() {
        arrayMethodCalls += 1;
        throw new Error('Array.prototype.' + method + ' must not be used by stable SHA-256');
      }
    });
  }
  Object.defineProperty(Array.prototype, Symbol.iterator, {
    configurable: true,
    enumerable: false,
    writable: true,
    value() {
      iteratorCalls += 1;
      throw new Error('Array iterator must not be used by stable SHA-256 canonicalization');
    }
  });
  Object.defineProperty(Array.prototype, '0', {
    configurable: true,
    enumerable: false,
    set() {
      numericSetterCalls += 1;
      // Drop writes to model a hostile same-realm page setter.
    }
  });
  poisonedStable = stable(input);
  poisonedDigest = sha256Hex(input);
  poisonedNestedArrayStable = stable([input, { z: 2, a: 1 }]);
  poisonedStringDigest = sha256Hex('iterator-independent');
} catch (error) {
  failure = error;
} finally {
  for (let index = arrayMethodNames.length - 1; index >= 0; index -= 1) {
    const method = arrayMethodNames[index];
    Object.defineProperty(Array.prototype, method, originalArrayMethodDescriptors[method]);
  }
  Object.defineProperty(Array.prototype, Symbol.iterator, originalIteratorDescriptor);
  if (originalArrayZeroDescriptor) {
    Object.defineProperty(Array.prototype, '0', originalArrayZeroDescriptor);
  } else {
    delete Array.prototype[0];
  }
}

assert.equal(failure, null,
  'stable serialization and SHA-256 must survive poisoned Array methods, iteration and index setters');
assert.equal(arrayMethodCalls, 0,
  'stable canonicalization and digest formatting must avoid page-owned Array.prototype methods');
assert.equal(iteratorCalls, 0,
  'stable canonicalization must not consume Array iterators');
assert.equal(numericSetterCalls, 0,
  'stable canonicalization must create own indexed array data without inherited setters');
assert.deepEqual(Object.getOwnPropertyDescriptor(Array.prototype, '0'), originalArrayZeroDescriptor,
  'the hostile numeric setter descriptor must be restored exactly');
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
