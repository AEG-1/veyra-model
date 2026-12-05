
'use strict';

/**
 * Browser-safe strict deep equality for the JSON-like native transition state.
 * It preserves Object.is primitive semantics, prototype identity, enumerable
 * own string/symbol keys, arrays, dates, regexps, maps, sets and typed arrays.
 * This is intentionally independent of Node's node:util module so the native
 * transition bridge can be shipped in a browser bundle.
 */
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
    const unmatched = [...right.entries()];
    for (const [leftKey, leftValue] of left.entries()) {
      const found = unmatched.findIndex(([rightKey, rightValue]) =>
        isDeepStrictEqual(leftKey, rightKey, new WeakMap())
        && isDeepStrictEqual(leftValue, rightValue, new WeakMap()));
      if (found < 0) return false;
      unmatched.splice(found, 1);
    }
    return true;
  }

  if (left instanceof Set) {
    if (left.size !== right.size) return false;
    const unmatched = [...right.values()];
    for (const leftValue of left.values()) {
      const found = unmatched.findIndex(rightValue =>
        isDeepStrictEqual(leftValue, rightValue, new WeakMap()));
      if (found < 0) return false;
      unmatched.splice(found, 1);
    }
    return true;
  }

  const leftKeys = Reflect.ownKeys(left).filter(key => Object.prototype.propertyIsEnumerable.call(left, key));
  const rightKeys = Reflect.ownKeys(right).filter(key => Object.prototype.propertyIsEnumerable.call(right, key));
  if (leftKeys.length !== rightKeys.length) return false;
  const rightKeySet = new Set(rightKeys);
  for (const key of leftKeys) {
    if (!rightKeySet.has(key) || !isDeepStrictEqual(left[key], right[key], seen)) return false;
  }
  return true;
}

module.exports = { isDeepStrictEqual };

