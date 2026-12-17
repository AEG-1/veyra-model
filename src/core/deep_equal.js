
'use strict';

/**
 * Browser-safe strict deep equality for the JSON-like native transition state.
 * It preserves Object.is primitive semantics, prototype identity, enumerable
 * own string/symbol keys, arrays, dates, regexps, maps, sets and typed arrays.
 * This is intentionally independent of Node's node:util module so the native
 * transition bridge can be shipped in a browser bundle.
 */
// Map/Set comparison and record-key matching must not consume a page-owned
// Array iterator: Native action preflight can reach this module after a
// caller Proxy has replaced Array.prototype[Symbol.iterator].
const DEEP_EQUAL_MAP_FOR_EACH = Map.prototype.forEach;
const DEEP_EQUAL_SET_FOR_EACH = Set.prototype.forEach;
const DEEP_EQUAL_REFLECT_APPLY = Reflect.apply;

function collectMapEntries(map) {
  const entries = [];
  DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_MAP_FOR_EACH, map, [(value, key) => {
    entries[entries.length] = { key, value };
  }]);
  return entries;
}

function collectSetValues(set) {
  const values = [];
  DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_SET_FOR_EACH, set, [value => {
    values[values.length] = value;
  }]);
  return values;
}

function enumerableOwnKeys(value) {
  const ownKeys = Reflect.ownKeys(value);
  const enumerable = [];
  for (let index = 0; index < ownKeys.length; index += 1) {
    const key = ownKeys[index];
    if (Object.prototype.propertyIsEnumerable.call(value, key)) {
      enumerable[enumerable.length] = key;
    }
  }
  return enumerable;
}

function isDeepStrictEqual(left, right, seen = new WeakMap()) {
  if (Object.is(left, right)) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
  if (left.constructor !== right.constructor) return false;

  const previous = seen.get(left);
  if (previous !== undefined) return previous === right;
  seen.set(left, right);

  if (left instanceof Date) return Object.is(left.getTime(), right.getTime());
  if (left instanceof RegExp) return left.source === right.source && left.flags === right.flags && left.lastIndex === right.lastIndex;

  if (left instanceof ArrayBuffer) {
    if (left.byteLength !== right.byteLength) return false;
    const a = new Uint8Array(left);
    const b = new Uint8Array(right);
    return a.every((value, index) => value === b[index]);
  }

  if (ArrayBuffer.isView(left)) {
    if (left.constructor !== right.constructor || left.byteLength !== right.byteLength) return false;
    if (left instanceof DataView) {
      const a = new Uint8Array(left.buffer, left.byteOffset, left.byteLength);
      const b = new Uint8Array(right.buffer, right.byteOffset, right.byteLength);
      return a.every((value, index) => value === b[index]);
    }
    if (left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (!isDeepStrictEqual(left[index], right[index], seen)) return false;
    }
    return true;
  }

  if (left instanceof Map) {
    if (left.size !== right.size) return false;
    const leftEntries = collectMapEntries(left);
    const unmatched = collectMapEntries(right);
    for (let leftIndex = 0; leftIndex < leftEntries.length; leftIndex += 1) {
      const leftEntry = leftEntries[leftIndex];
      let matchedIndex = -1;
      for (let rightIndex = 0; rightIndex < unmatched.length; rightIndex += 1) {
        const rightEntry = unmatched[rightIndex];
        if (isDeepStrictEqual(leftEntry.key, rightEntry.key, new WeakMap())
            && isDeepStrictEqual(leftEntry.value, rightEntry.value, new WeakMap())) {
          matchedIndex = rightIndex;
          break;
        }
      }
      if (matchedIndex < 0) return false;
      unmatched.splice(matchedIndex, 1);
    }
    return unmatched.length === 0;
  }

  if (left instanceof Set) {
    if (left.size !== right.size) return false;
    const leftValues = collectSetValues(left);
    const unmatched = collectSetValues(right);
    for (let leftIndex = 0; leftIndex < leftValues.length; leftIndex += 1) {
      let matchedIndex = -1;
      for (let rightIndex = 0; rightIndex < unmatched.length; rightIndex += 1) {
        if (isDeepStrictEqual(leftValues[leftIndex], unmatched[rightIndex], new WeakMap())) {
          matchedIndex = rightIndex;
          break;
        }
      }
      if (matchedIndex < 0) return false;
      unmatched.splice(matchedIndex, 1);
    }
    return unmatched.length === 0;
  }

  const leftKeys = enumerableOwnKeys(left);
  const rightKeys = enumerableOwnKeys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  for (let leftIndex = 0; leftIndex < leftKeys.length; leftIndex += 1) {
    const key = leftKeys[leftIndex];
    let found = false;
    for (let rightIndex = 0; rightIndex < rightKeys.length; rightIndex += 1) {
      if (rightKeys[rightIndex] === key) {
        found = true;
        break;
      }
    }
    if (!found || !isDeepStrictEqual(left[key], right[key], seen)) return false;
  }
  return true;
}

module.exports = { isDeepStrictEqual };

