'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const { isDeepStrictEqual } = require('../src/core/deep_equal.js');

const symbolKey = Symbol('enumerable-key');
const leftObject = {
  alpha: 1,
  nested: [{ id: 'row-1', value: true }, { id: 'row-2', value: false }]
};
leftObject[symbolKey] = { marker: 'symbol-value' };
const rightObject = {
  nested: [{ id: 'row-1', value: true }, { id: 'row-2', value: false }],
  alpha: 1
};
rightObject[symbolKey] = { marker: 'symbol-value' };
const unequalObject = {
  nested: [{ id: 'row-1', value: true }, { id: 'row-2', value: true }],
  alpha: 1
};
unequalObject[symbolKey] = { marker: 'symbol-value' };

const leftMap = new Map([
  [{ key: 'one' }, { value: [1, 2] }],
  [{ key: 'two' }, { value: [3, 4] }]
]);
const rightMap = new Map([
  [{ key: 'two' }, { value: [3, 4] }],
  [{ key: 'one' }, { value: [1, 2] }]
]);
const unequalMap = new Map([
  [{ key: 'two' }, { value: [3, 5] }],
  [{ key: 'one' }, { value: [1, 2] }]
]);
const leftSet = new Set([{ id: 1 }, { id: 2 }, 'tail']);
const rightSet = new Set(['tail', { id: 2 }, { id: 1 }]);
const unequalSet = new Set(['tail', { id: 2 }, { id: 3 }]);

const leftCycle = { value: 'cycle' };
leftCycle.self = leftCycle;
const rightCycle = { value: 'cycle' };
rightCycle.self = rightCycle;

const originalIterator = Array.prototype[Symbol.iterator];
let iteratorCalls = 0;
let failure = null;
let results = null;
try {
  Array.prototype[Symbol.iterator] = function poisonedPageArrayIterator() {
    iteratorCalls += 1;
    throw new Error('deep equality must not consume the page Array iterator');
  };
  results = {
    objectEqual: isDeepStrictEqual(leftObject, rightObject),
    objectUnequal: isDeepStrictEqual(leftObject, unequalObject),
    mapEqual: isDeepStrictEqual(leftMap, rightMap),
    mapUnequal: isDeepStrictEqual(leftMap, unequalMap),
    setEqual: isDeepStrictEqual(leftSet, rightSet),
    setUnequal: isDeepStrictEqual(leftSet, unequalSet),
    cycleEqual: isDeepStrictEqual(leftCycle, rightCycle),
    arrayEqual: isDeepStrictEqual([{ id: 1 }, [2, 3]], [{ id: 1 }, [2, 3]])
  };
} catch (error) {
  failure = error;
} finally {
  Array.prototype[Symbol.iterator] = originalIterator;
}

assert.equal(failure, null,
  'record, Map, Set, array and cycle comparisons must tolerate a poisoned page iterator');
assert.equal(iteratorCalls, 0,
  'the comparator must use indexed key matching and captured collection callbacks');
assert.deepEqual(results, {
  objectEqual: true,
  objectUnequal: false,
  mapEqual: true,
  mapUnequal: false,
  setEqual: true,
  setUnequal: false,
  cycleEqual: true,
  arrayEqual: true
}, 'strict equality and unordered collection semantics remain unchanged');

process.stdout.write('Deep equality is independent of a poisoned page Array iterator\n');
