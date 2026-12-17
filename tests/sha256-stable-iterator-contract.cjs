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
const sparseArrays = [
  new Array(1),
  [{ z: 1 }, , { a: 2 }],
  [{ tail: 'present' }, ,]
];
const sparseCanonicalReferences = [
  '[null]',
  '[{"z":1},null,{"a":2}]',
  '[{"tail":"present"},null]'
];
const sparseExpectedDigests = Object.create(null);
for (let index = 0; index < sparseCanonicalReferences.length; index += 1) {
  sparseExpectedDigests[index] = crypto.createHash('sha256')
    .update(sparseCanonicalReferences[index]).digest('hex');
  assert.equal(stable(sparseArrays[index]), sparseCanonicalReferences[index],
    'sparse-array reference matches the legacy Array#map JSON behavior');
}

// Array proxies must not be able to override the canonical array length via
// ordinary [[Get]], and a descriptor-reported length outside the Array domain
// must be rejected before any index walk begins.
{
  const source = [{ z: 2, a: 1 }, , { value: 3 }];
  const expectedStable = stable(source);
  const expectedDigest = sha256Hex(source);
  let lengthGetCalls = 0;
  const proxy = new Proxy(source, {
    get(target, property, receiver) {
      if (property === 'length') {
        lengthGetCalls += 1;
        return Number.MAX_SAFE_INTEGER;
      }
      return Reflect.get(target, property, receiver);
    }
  });

  assert.equal(stable(proxy), expectedStable,
    'array canonicalization uses the own length descriptor, not a forged Proxy get value');
  assert.equal(sha256Hex(proxy), expectedDigest,
    'array hashing uses the same descriptor-bound length as canonical JSON');
  assert.equal(lengthGetCalls, 0,
    'canonicalization must never invoke a Proxy get trap for array length');
}
{
  const source = [];
  let lengthGetCalls = 0;
  const proxy = new Proxy(source, {
    get(target, property, receiver) {
      if (property === 'length') {
        lengthGetCalls += 1;
        throw new Error('array length get trap must not run');
      }
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      if (property === 'length') {
        return {
          value: Number.MAX_SAFE_INTEGER,
          writable: true,
          enumerable: false,
          configurable: false
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });

  assert.throws(() => stable(proxy), {
    name: 'TypeError',
    message: 'Array length must be a bounded nonnegative own-data safe integer'
  }, 'an out-of-domain descriptor length must fail before iteration');
  assert.equal(lengthGetCalls, 0,
    'rejecting an invalid descriptor length must not consult Proxy [[Get]]');
}

// A length descriptor trap runs before this validation failure is raised. Its
// ability to poison the page's global TypeError binding must not replace the
// native error constructor captured when the canonicalizer was initialized.
{
  const nativeTypeError = globalThis.TypeError;
  let hostileConstructorCalls = 0;
  const proxy = new Proxy([], {
    getOwnPropertyDescriptor(target, property) {
      if (property === 'length') {
        globalThis.TypeError = function HostileTypeError() {
          hostileConstructorCalls += 1;
          throw new Error('hostile TypeError constructor must not run');
        };
        return {
          value: Number.MAX_SAFE_INTEGER,
          writable: true,
          enumerable: false,
          configurable: false
        };
      }
      return Reflect.getOwnPropertyDescriptor(target, property);
    }
  });
  let failure;
  try {
    assert.throws(() => stable(proxy), error => {
      failure = error;
      return error instanceof nativeTypeError
        && error.message === 'Array length must be a bounded nonnegative own-data safe integer';
    }, 'invalid Proxy array length must throw the constructor captured before the descriptor trap');
  } finally {
    globalThis.TypeError = nativeTypeError;
  }
  assert.equal(hostileConstructorCalls, 0,
    'the descriptor trap must not redirect validation through the replaced global TypeError');
  assert.equal(globalThis.TypeError, nativeTypeError,
    'the original global TypeError binding must be restored exactly');
  assert.ok(failure instanceof nativeTypeError,
    'the raised validation error must retain the native TypeError identity');
}

{
  const originalZeroDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  let inheritedGetterCalls = 0;
  let ownGetterCalls = 0;
  const accessorArray = new Array(1);
  Object.defineProperty(accessorArray, '0', {
    configurable: true,
    enumerable: true,
    get() {
      ownGetterCalls += 1;
      return 'own accessor must not execute';
    }
  });

  let sparseCanonical;
  let sparseDigest;
  let accessorCanonical;
  try {
    Object.defineProperty(Array.prototype, '0', {
      configurable: true,
      enumerable: false,
      get() {
        inheritedGetterCalls += 1;
        return 'inherited prototype must not affect canonical JSON';
      }
    });
    sparseCanonical = stable(new Array(1));
    sparseDigest = sha256Hex(new Array(1));
    accessorCanonical = stable(accessorArray);
  } finally {
    if (originalZeroDescriptor) {
      Object.defineProperty(Array.prototype, '0', originalZeroDescriptor);
    } else {
      delete Array.prototype[0];
    }
  }

  assert.equal(sparseCanonical, '[null]',
    'sparse holes serialize as own null slots, not inherited page values');
  assert.equal(sparseDigest, sparseExpectedDigests[0],
    'sparse-array digest remains byte-identical when Array.prototype[0] is a getter');
  assert.equal(accessorCanonical, '[null]',
    'accessor-backed slots serialize as null without reading the page prototype');
  assert.equal(inheritedGetterCalls, 0,
    'JSON serialization must not consult an inherited numeric getter for missing slots');
  assert.equal(ownGetterCalls, 0,
    'canonicalization must not execute source array accessors');
  assert.deepEqual(
    Object.getOwnPropertyDescriptor(Array.prototype, '0'),
    originalZeroDescriptor,
    'the original Array.prototype[0] descriptor must be restored exactly'
  );
}
const input = { nested: ordinary, special, rows: [ordinary, special], sparseArrays };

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
let poisonApplied = false;
let poisonedStable;
let poisonedDigest;
let poisonedNestedArrayStable;
let poisonedStringDigest;
const poisonedSparseCanonicals = Object.create(null);
const poisonedSparseDigests = Object.create(null);
let failure = null;

function poisonArrayIntrinsics() {
  if (poisonApplied) return;
  poisonApplied = true;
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
}

// A caller-owned Proxy descriptor trap poisons the live page intrinsics during
// Object.keys, before key sorting or recursive value canonicalization begins.
const trappedInput = new Proxy(input, {
  getOwnPropertyDescriptor(target, key) {
    poisonArrayIntrinsics();
    return Reflect.getOwnPropertyDescriptor(target, key);
  }
});

try {
  poisonedStable = stable(trappedInput);
  poisonedDigest = sha256Hex(trappedInput);
  poisonedNestedArrayStable = stable([input, { z: 2, a: 1 }]);
  for (let index = 0; index < sparseArrays.length; index += 1) {
    poisonedSparseCanonicals[index] = stable(sparseArrays[index]);
    poisonedSparseDigests[index] = sha256Hex(sparseArrays[index]);
  }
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
for (let index = 0; index < sparseCanonicalReferences.length; index += 1) {
  assert.equal(poisonedSparseCanonicals[index], sparseCanonicalReferences[index],
    'poisoned canonicalization preserves sparse length and hole positions');
  assert.equal(poisonedSparseDigests[index], sparseExpectedDigests[index],
    'sparse-array SHA-256 remains byte-identical under poisoned intrinsics');
}
assert.equal(poisonedStringDigest,
  crypto.createHash('sha256').update('iterator-independent').digest('hex'),
  'string hashing remains unchanged');

process.stdout.write('SHA-256 canonicalization survives Proxy-triggered Array poisoning and sparse-array parity\n');
