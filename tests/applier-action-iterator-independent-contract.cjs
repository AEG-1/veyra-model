'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const { advanceApplierAction } = require('../src/core/effects.js');

const ownerEffect = {
  key: 'turn-one-owner-effect',
  source: 'iterator-contract',
  turns: 1,
  applierId: 'owner-1'
};
const unrelatedEffect = {
  key: 'unrelated-effect',
  source: 'iterator-contract',
  turns: 3,
  applierId: 'other-1'
};
const units = [
  { id: 'owner-1', effects: [ownerEffect] },
  { id: 'other-1', effects: [unrelatedEffect] }
];

const originalIterator = Array.prototype[Symbol.iterator];
let expired = null;
let failure = null;
let iteratorCalls = 0;
try {
  Array.prototype[Symbol.iterator] = function poisonedPageArrayIterator() {
    iteratorCalls += 1;
    throw new Error('page Array iterator must not be used by applier-action clock advancement');
  };
  expired = advanceApplierAction(units, 'owner-1', { advanceAegis: false });
} catch (error) {
  failure = error;
} finally {
  Array.prototype[Symbol.iterator] = originalIterator;
}

assert.equal(failure, null,
  'advanceApplierAction must complete when the caller page Array iterator is poisoned');
assert.equal(iteratorCalls, 0,
  'applier-action validation and commit must use bounded indexed array traversal');
assert.deepEqual(expired, [{
  targetId: 'owner-1',
  source: 'iterator-contract',
  key: 'turn-one-owner-effect'
}], 'the expiring effect identity and owner-action boundary remain unchanged');
assert.deepEqual(units[0].effects, [], 'the matching one-turn effect expires on its applier action');
assert.equal(units[1].effects.length, 1, 'unrelated effects remain present');
assert.equal(units[1].effects[0], unrelatedEffect, 'unrelated effect identity remains unchanged');
assert.equal(unrelatedEffect.turns, 3, 'unrelated effect duration is not decremented');

process.stdout.write('Applier-action clock advancement is independent of a poisoned page Array iterator\\n');
