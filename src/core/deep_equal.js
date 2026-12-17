
'use strict';

// Deep equality is consumed after caller-owned Proxy traps in the Native
// transition. Capture collection/reflection operations at module load so a
// page cannot replace the Array iterator before equality validation runs.
const DEEP_EQUAL_OBJECT_IS = Object.is;
const DEEP_EQUAL_REFLECT_OWN_KEYS = Reflect.ownKeys;
const DEEP_EQUAL_REFLECT_APPLY = Reflect.apply;
const DEEP_EQUAL_PROPERTY_IS_ENUMERABLE = Object.prototype.propertyIsEnumerable;
const DEEP_EQUAL_WEAKMAP = WeakMap;
const DEEP_EQUAL_WEAKMAP_GET = DEEP_EQUAL_WEAKMAP.prototype.get;
const DEEP_EQUAL_WEAKMAP_SET = DEEP_EQUAL_WEAKMAP.prototype.set;
const DEEP_EQUAL_MAP = Map;
const DEEP_EQUAL_MAP_FOR_EACH = DEEP_EQUAL_MAP.prototype.forEach;
const DEEP_EQUAL_SET = Set;
const DEEP_EQUAL_SET_FOR_EACH = DEEP_EQUAL_SET.prototype.forEach;
const DEEP_EQUAL_MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(DEEP_EQUAL_MAP.prototype, 'size').get;
const DEEP_EQUAL_SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(DEEP_EQUAL_SET.prototype, 'size').get;

function getDeepEqualMapSize(value) {
  try {
    return DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_MAP_SIZE_GETTER, value, []);
  } catch (_brandError) {
    return null;
  }
}

function getDeepEqualSetSize(value) {
  try {
    return DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_SET_SIZE_GETTER, value, []);
  } catch (_brandError) {
    return null;
  }
}

/**
 * Browser-safe strict deep equality for the JSON-like native transition state.
 * It preserves Object.is primitive semantics, prototype identity, enumerable
 * own string/symbol keys, arrays, dates, regexps, maps, sets and typed arrays.
 * This is intentionally independent of Node's node:util module so the native
 * transition bridge can be shipped in a browser bundle.
 *
 * Collection matching is indexed rather than iterator-based. Map/Set are
 * unordered collections, so each candidate match gets an isolated comparison
 * memo seeded with the enclosing collection pair; this retains cycle handling
 * without allowing a failed candidate to poison the next candidate.
 */
function isDeepStrictEqual(left, right, seen = new DEEP_EQUAL_WEAKMAP()) {
  if (DEEP_EQUAL_OBJECT_IS(left, right)) return true;
  if (left === null || right === null || typeof left !== 'object' || typeof right !== 'object') return false;
  if (left.constructor !== right.constructor) return false;

  const previous = DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_WEAKMAP_GET, seen, [left]);
  if (previous !== undefined) return previous === right;
  DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_WEAKMAP_SET, seen, [left, right]);

  if (left instanceof Date) return DEEP_EQUAL_OBJECT_IS(left.getTime(), right.getTime());
  if (left instanceof RegExp) return left.source === right.source && left.flags === right.flags && left.lastIndex === right.lastIndex;

  if (left instanceof ArrayBuffer) {
    if (left.byteLength !== right.byteLength) return false;
    const a = new Uint8Array(left);
    const b = new Uint8Array(right);
    for (let index = 0; index < a.length; index += 1) {
      if (a[index] !== b[index]) return false;
    }
    return true;
  }

  if (ArrayBuffer.isView(left)) {
    if (left.constructor !== right.constructor || left.byteLength !== right.byteLength) return false;
    if (left instanceof DataView) {
      const a = new Uint8Array(left.buffer, left.byteOffset, left.byteLength);
      const b = new Uint8Array(right.buffer, right.byteOffset, right.byteLength);
      for (let index = 0; index < a.length; index += 1) {
        if (a[index] !== b[index]) return false;
      }
      return true;
    }
    if (left.length !== right.length) return false;
    for (let index = 0; index < left.length; index += 1) {
      if (!isDeepStrictEqual(left[index], right[index], seen)) return false;
    }
    return true;
  }

  // Use captured intrinsic size accessors as internal-slot brand checks.
  // `instanceof` would consult page-replaceable Map/Set @@hasInstance
  // after a hostile roster Proxy trap and could misclassify the collection as
  // an empty ordinary record.
  const leftMapSize = getDeepEqualMapSize(left);
  const rightMapSize = getDeepEqualMapSize(right);
  if (leftMapSize !== null || rightMapSize !== null) {
    if (leftMapSize === null || rightMapSize === null || leftMapSize !== rightMapSize) return false;
    const leftEntries = [];
    const rightEntries = [];
    DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_MAP_FOR_EACH, left, [
      (value, key) => { leftEntries[leftEntries.length] = { key, value }; }
    ]);
    DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_MAP_FOR_EACH, right, [
      (value, key) => { rightEntries[rightEntries.length] = { key, value }; }
    ]);
    const matched = new Array(rightEntries.length);
    for (let index = 0; index < rightEntries.length; index += 1) matched[index] = false;
    for (let leftIndex = 0; leftIndex < leftEntries.length; leftIndex += 1) {
      const leftEntry = leftEntries[leftIndex];
      let found = false;
      for (let rightIndex = 0; rightIndex < rightEntries.length; rightIndex += 1) {
        if (matched[rightIndex]) continue;
        const rightEntry = rightEntries[rightIndex];
        const candidateSeen = new DEEP_EQUAL_WEAKMAP();
        DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_WEAKMAP_SET, candidateSeen, [left, right]);
        if (!isDeepStrictEqual(leftEntry.key, rightEntry.key, candidateSeen)) continue;
        if (!isDeepStrictEqual(leftEntry.value, rightEntry.value, candidateSeen)) continue;
        matched[rightIndex] = true;
        found = true;
        break;
      }
      if (!found) return false;
    }
    return true;
  }

  const leftSetSize = getDeepEqualSetSize(left);
  const rightSetSize = getDeepEqualSetSize(right);
  if (leftSetSize !== null || rightSetSize !== null) {
    if (leftSetSize === null || rightSetSize === null || leftSetSize !== rightSetSize) return false;
    const leftValues = [];
    const rightValues = [];
    DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_SET_FOR_EACH, left, [
      value => { leftValues[leftValues.length] = value; }
    ]);
    DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_SET_FOR_EACH, right, [
      value => { rightValues[rightValues.length] = value; }
    ]);
    const matched = new Array(rightValues.length);
    for (let index = 0; index < rightValues.length; index += 1) matched[index] = false;
    for (let leftIndex = 0; leftIndex < leftValues.length; leftIndex += 1) {
      let found = false;
      for (let rightIndex = 0; rightIndex < rightValues.length; rightIndex += 1) {
        if (matched[rightIndex]) continue;
        const candidateSeen = new DEEP_EQUAL_WEAKMAP();
        DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_WEAKMAP_SET, candidateSeen, [left, right]);
        if (!isDeepStrictEqual(leftValues[leftIndex], rightValues[rightIndex], candidateSeen)) continue;
        matched[rightIndex] = true;
        found = true;
        break;
      }
      if (!found) return false;
    }
    return true;
  }

  const reflectedLeftKeys = DEEP_EQUAL_REFLECT_OWN_KEYS(left);
  const reflectedRightKeys = DEEP_EQUAL_REFLECT_OWN_KEYS(right);
  const leftKeys = [];
  const rightKeys = [];
  for (let index = 0; index < reflectedLeftKeys.length; index += 1) {
    const key = reflectedLeftKeys[index];
    if (DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_PROPERTY_IS_ENUMERABLE, left, [key])) {
      leftKeys[leftKeys.length] = key;
    }
  }
  for (let index = 0; index < reflectedRightKeys.length; index += 1) {
    const key = reflectedRightKeys[index];
    if (DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_PROPERTY_IS_ENUMERABLE, right, [key])) {
      rightKeys[rightKeys.length] = key;
    }
  }
  if (leftKeys.length !== rightKeys.length) return false;

  for (let leftIndex = 0; leftIndex < leftKeys.length; leftIndex += 1) {
    const key = leftKeys[leftIndex];
    let rightHasKey = false;
    for (let rightIndex = 0; rightIndex < rightKeys.length; rightIndex += 1) {
      if (rightKeys[rightIndex] === key) {
        rightHasKey = true;
        break;
      }
    }
    if (!rightHasKey || !isDeepStrictEqual(left[key], right[key], seen)) return false;
  }
  return true;
}

module.exports = { isDeepStrictEqual };
