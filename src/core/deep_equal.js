
'use strict';

// Deep equality is consumed after caller-owned Proxy traps in the Native
// transition. Capture collection/reflection operations at module load so a
// page cannot replace the Array iterator before equality validation runs.
const DEEP_EQUAL_OBJECT_IS = Object.is;
const DEEP_EQUAL_OBJECT_DEFINE_PROPERTY = Object.defineProperty;

function deepEqualWriteArrayIndex(array, index, value) {
  DEEP_EQUAL_OBJECT_DEFINE_PROPERTY(array, String(index), {
    value, writable: true, enumerable: true, configurable: true
  });
  return value;
}

function deepEqualAppendArrayValue(array, value) {
  deepEqualWriteArrayIndex(array, array.length, value);
  return array;
}
const DEEP_EQUAL_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const DEEP_EQUAL_REFLECT_OWN_KEYS = Reflect.ownKeys;
const DEEP_EQUAL_REFLECT_APPLY = Reflect.apply;
const DEEP_EQUAL_PROPERTY_IS_ENUMERABLE = Object.prototype.propertyIsEnumerable;
const DEEP_EQUAL_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;

const DEEP_EQUAL_DATE_GET_TIME = Date.prototype.getTime;
const DEEP_EQUAL_REGEXP_SOURCE_GETTER =
  DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(RegExp.prototype, 'source').get;
const DEEP_EQUAL_REGEXP_FLAG_ACCESSORS = [
  ['d', DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(RegExp.prototype, 'hasIndices')?.get || null],
  ['g', DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(RegExp.prototype, 'global')?.get || null],
  ['i', DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(RegExp.prototype, 'ignoreCase')?.get || null],
  ['m', DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(RegExp.prototype, 'multiline')?.get || null],
  ['s', DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(RegExp.prototype, 'dotAll')?.get || null],
  ['u', DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(RegExp.prototype, 'unicode')?.get || null],
  ['v', DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(RegExp.prototype, 'unicodeSets')?.get || null],
  ['y', DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(RegExp.prototype, 'sticky')?.get || null]
];
const DEEP_EQUAL_ARRAY_BUFFER = ArrayBuffer;
const DEEP_EQUAL_ARRAY_BUFFER_BYTE_LENGTH_GETTER =
  DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(DEEP_EQUAL_ARRAY_BUFFER.prototype, 'byteLength').get;
const DEEP_EQUAL_ARRAY_BUFFER_IS_VIEW = DEEP_EQUAL_ARRAY_BUFFER.isView;
const DEEP_EQUAL_UINT8_ARRAY = Uint8Array;
const DEEP_EQUAL_DATA_VIEW = DataView;
const DEEP_EQUAL_DATA_VIEW_BYTE_LENGTH_GETTER =
  DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(DEEP_EQUAL_DATA_VIEW.prototype, 'byteLength').get;
const DEEP_EQUAL_DATA_VIEW_BYTE_OFFSET_GETTER =
  DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(DEEP_EQUAL_DATA_VIEW.prototype, 'byteOffset').get;
const DEEP_EQUAL_DATA_VIEW_BUFFER_GETTER =
  DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(DEEP_EQUAL_DATA_VIEW.prototype, 'buffer').get;
const DEEP_EQUAL_TYPED_ARRAY_PROTOTYPE = DEEP_EQUAL_OBJECT_GET_PROTOTYPE_OF(DEEP_EQUAL_UINT8_ARRAY.prototype);
const DEEP_EQUAL_TYPED_ARRAY_LENGTH_GETTER =
  DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(DEEP_EQUAL_TYPED_ARRAY_PROTOTYPE, 'length').get;
const DEEP_EQUAL_TYPED_ARRAY_BYTE_LENGTH_GETTER =
  DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(DEEP_EQUAL_TYPED_ARRAY_PROTOTYPE, 'byteLength').get;
const DEEP_EQUAL_TYPED_ARRAY_BYTE_OFFSET_GETTER =
  DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(DEEP_EQUAL_TYPED_ARRAY_PROTOTYPE, 'byteOffset').get;
const DEEP_EQUAL_TYPED_ARRAY_BUFFER_GETTER =
  DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(DEEP_EQUAL_TYPED_ARRAY_PROTOTYPE, 'buffer').get;
const DEEP_EQUAL_WEAKMAP = WeakMap;
const DEEP_EQUAL_WEAKMAP_GET = DEEP_EQUAL_WEAKMAP.prototype.get;
const DEEP_EQUAL_WEAKMAP_SET = DEEP_EQUAL_WEAKMAP.prototype.set;
const DEEP_EQUAL_MAP = Map;
const DEEP_EQUAL_MAP_FOR_EACH = DEEP_EQUAL_MAP.prototype.forEach;
const DEEP_EQUAL_SET = Set;
const DEEP_EQUAL_SET_FOR_EACH = DEEP_EQUAL_SET.prototype.forEach;
const DEEP_EQUAL_MAP_SIZE_GETTER = Object.getOwnPropertyDescriptor(DEEP_EQUAL_MAP.prototype, 'size').get;
const DEEP_EQUAL_SET_SIZE_GETTER = Object.getOwnPropertyDescriptor(DEEP_EQUAL_SET.prototype, 'size').get;
const DEEP_EQUAL_SPECIAL_PROTOTYPES = [
  Date.prototype,
  RegExp.prototype,
  DEEP_EQUAL_ARRAY_BUFFER.prototype,
  DEEP_EQUAL_DATA_VIEW.prototype,
  DEEP_EQUAL_TYPED_ARRAY_PROTOTYPE,
  DEEP_EQUAL_MAP.prototype,
  DEEP_EQUAL_SET.prototype
];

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

function getDeepEqualDateTime(value) {
  try {
    return DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_DATE_GET_TIME, value, []);
  } catch (_brandError) {
    return null;
  }
}

function getDeepEqualRegExpInfo(value) {
  let source;
  try {
    source = DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_REGEXP_SOURCE_GETTER, value, []);
  } catch (_brandError) {
    return null;
  }
  let flags = '';
  for (let index = 0; index < DEEP_EQUAL_REGEXP_FLAG_ACCESSORS.length; index += 1) {
    const accessor = DEEP_EQUAL_REGEXP_FLAG_ACCESSORS[index];
    const flag = accessor[0];
    const getter = accessor[1];
    if (!getter) continue;
    let enabled;
    try {
      enabled = DEEP_EQUAL_REFLECT_APPLY(getter, value, []);
    } catch (_brandError) {
      return null;
    }
    if (enabled) flags += flag;
  }
  let lastIndexDescriptor;
  try {
    lastIndexDescriptor = DEEP_EQUAL_GET_OWN_PROPERTY_DESCRIPTOR(value, 'lastIndex');
  } catch (_reflectionError) {
    return null;
  }
  if (!lastIndexDescriptor || !DEEP_EQUAL_REFLECT_APPLY(
    DEEP_EQUAL_HAS_OWN_PROPERTY, lastIndexDescriptor, ['value']
  )) {
    return null;
  }
  return { source, flags, lastIndex: lastIndexDescriptor.value };
}

function getDeepEqualArrayBufferByteLength(value) {
  try {
    return DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_ARRAY_BUFFER_BYTE_LENGTH_GETTER, value, []);
  } catch (_brandError) {
    return null;
  }
}

function isDeepEqualArrayBufferView(value) {
  try {
    return DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_ARRAY_BUFFER_IS_VIEW, DEEP_EQUAL_ARRAY_BUFFER, [value]);
  } catch (_brandError) {
    return false;
  }
}

function getDeepEqualDataViewInfo(value) {
  try {
    return {
      buffer: DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_DATA_VIEW_BUFFER_GETTER, value, []),
      byteOffset: DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_DATA_VIEW_BYTE_OFFSET_GETTER, value, []),
      byteLength: DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_DATA_VIEW_BYTE_LENGTH_GETTER, value, [])
    };
  } catch (_brandError) {
    return null;
  }
}

function getDeepEqualTypedArrayInfo(value) {
  try {
    return {
      buffer: DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_TYPED_ARRAY_BUFFER_GETTER, value, []),
      byteOffset: DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_TYPED_ARRAY_BYTE_OFFSET_GETTER, value, []),
      byteLength: DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_TYPED_ARRAY_BYTE_LENGTH_GETTER, value, []),
      length: DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_TYPED_ARRAY_LENGTH_GETTER, value, [])
    };
  } catch (_brandError) {
    return null;
  }
}

function hasDeepEqualSpecialPrototype(value) {
  let prototype;
  try {
    prototype = DEEP_EQUAL_OBJECT_GET_PROTOTYPE_OF(value);
  } catch (_reflectionError) {
    return true;
  }
  for (let depth = 0; prototype !== null && depth < 64; depth += 1) {
    for (let specialIndex = 0; specialIndex < DEEP_EQUAL_SPECIAL_PROTOTYPES.length; specialIndex += 1) {
      if (prototype === DEEP_EQUAL_SPECIAL_PROTOTYPES[specialIndex]) return true;
    }
    try {
      prototype = DEEP_EQUAL_OBJECT_GET_PROTOTYPE_OF(prototype);
    } catch (_reflectionError) {
      return true;
    }
  }
  return prototype !== null;
}

function equalDeepEqualViewBytes(leftInfo, rightInfo) {
  if (!leftInfo || !rightInfo || leftInfo.byteLength !== rightInfo.byteLength) return false;
  const leftBytes = new DEEP_EQUAL_UINT8_ARRAY(
    leftInfo.buffer, leftInfo.byteOffset, leftInfo.byteLength
  );
  const rightBytes = new DEEP_EQUAL_UINT8_ARRAY(
    rightInfo.buffer, rightInfo.byteOffset, rightInfo.byteLength
  );
  for (let index = 0; index < leftBytes.length; index += 1) {
    if (leftBytes[index] !== rightBytes[index]) return false;
  }
  return true;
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
  let leftPrototype;
  let rightPrototype;
  try {
    leftPrototype = DEEP_EQUAL_OBJECT_GET_PROTOTYPE_OF(left);
    rightPrototype = DEEP_EQUAL_OBJECT_GET_PROTOTYPE_OF(right);
  } catch (_reflectionError) {
    return false;
  }
  if (leftPrototype !== rightPrototype) return false;

  const previous = DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_WEAKMAP_GET, seen, [left]);
  if (previous !== undefined) return previous === right;
  DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_WEAKMAP_SET, seen, [left, right]);

  // Special-object dispatch uses captured intrinsic operations that validate
  // each object's internal slot. A page cannot redirect these branches by
  // replacing constructor @@hasInstance or ArrayBuffer.isView after a Proxy trap.
  const leftDateTime = getDeepEqualDateTime(left);
  const rightDateTime = getDeepEqualDateTime(right);
  if (leftDateTime !== null || rightDateTime !== null) {
    return leftDateTime !== null && rightDateTime !== null
      && DEEP_EQUAL_OBJECT_IS(leftDateTime, rightDateTime);
  }

  const leftRegExp = getDeepEqualRegExpInfo(left);
  const rightRegExp = getDeepEqualRegExpInfo(right);
  if (leftRegExp !== null || rightRegExp !== null) {
    return leftRegExp !== null && rightRegExp !== null
      && leftRegExp.source === rightRegExp.source
      && leftRegExp.flags === rightRegExp.flags
      && DEEP_EQUAL_OBJECT_IS(leftRegExp.lastIndex, rightRegExp.lastIndex);
  }

  const leftArrayBufferLength = getDeepEqualArrayBufferByteLength(left);
  const rightArrayBufferLength = getDeepEqualArrayBufferByteLength(right);
  if (leftArrayBufferLength !== null || rightArrayBufferLength !== null) {
    if (leftArrayBufferLength === null || rightArrayBufferLength === null
        || leftArrayBufferLength !== rightArrayBufferLength) return false;
    const leftBytes = new DEEP_EQUAL_UINT8_ARRAY(left);
    const rightBytes = new DEEP_EQUAL_UINT8_ARRAY(right);
    for (let index = 0; index < leftBytes.length; index += 1) {
      if (leftBytes[index] !== rightBytes[index]) return false;
    }
    return true;
  }

  const leftIsView = isDeepEqualArrayBufferView(left);
  const rightIsView = isDeepEqualArrayBufferView(right);
  if (leftIsView || rightIsView) {
    if (!leftIsView || !rightIsView) return false;
    const leftDataView = getDeepEqualDataViewInfo(left);
    const rightDataView = getDeepEqualDataViewInfo(right);
    if (leftDataView !== null || rightDataView !== null) {
      return leftDataView !== null && rightDataView !== null
        && equalDeepEqualViewBytes(leftDataView, rightDataView);
    }
    const leftTypedArray = getDeepEqualTypedArrayInfo(left);
    const rightTypedArray = getDeepEqualTypedArrayInfo(right);
    if (!leftTypedArray || !rightTypedArray
        || leftTypedArray.length !== rightTypedArray.length
        || leftTypedArray.byteLength !== rightTypedArray.byteLength) return false;
    for (let index = 0; index < leftTypedArray.length; index += 1) {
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
      (value, key) => { deepEqualAppendArrayValue(leftEntries, { key, value }); }
    ]);
    DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_MAP_FOR_EACH, right, [
      (value, key) => { deepEqualAppendArrayValue(rightEntries, { key, value }); }
    ]);
    const matched = new Array(rightEntries.length);
    for (let index = 0; index < rightEntries.length; index += 1) deepEqualWriteArrayIndex(matched, index, false);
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
        deepEqualWriteArrayIndex(matched, rightIndex, true);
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
      value => { deepEqualAppendArrayValue(leftValues, value); }
    ]);
    DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_SET_FOR_EACH, right, [
      value => { deepEqualAppendArrayValue(rightValues, value); }
    ]);
    const matched = new Array(rightValues.length);
    for (let index = 0; index < rightValues.length; index += 1) deepEqualWriteArrayIndex(matched, index, false);
    for (let leftIndex = 0; leftIndex < leftValues.length; leftIndex += 1) {
      let found = false;
      for (let rightIndex = 0; rightIndex < rightValues.length; rightIndex += 1) {
        if (matched[rightIndex]) continue;
        const candidateSeen = new DEEP_EQUAL_WEAKMAP();
        DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_WEAKMAP_SET, candidateSeen, [left, right]);
        if (!isDeepStrictEqual(leftValues[leftIndex], rightValues[rightIndex], candidateSeen)) continue;
        deepEqualWriteArrayIndex(matched, rightIndex, true);
        found = true;
        break;
      }
      if (!found) return false;
    }
    return true;
  }

  // Do not reinterpret a Proxy or prototype impostor that claims one of the
  // supported special-object prototypes as an ordinary empty record when its
  // captured internal-slot brand check failed.
  if (hasDeepEqualSpecialPrototype(left) || hasDeepEqualSpecialPrototype(right)) return false;

  const reflectedLeftKeys = DEEP_EQUAL_REFLECT_OWN_KEYS(left);
  const reflectedRightKeys = DEEP_EQUAL_REFLECT_OWN_KEYS(right);
  const leftKeys = [];
  const rightKeys = [];
  for (let index = 0; index < reflectedLeftKeys.length; index += 1) {
    const key = reflectedLeftKeys[index];
    if (DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_PROPERTY_IS_ENUMERABLE, left, [key])) {
      deepEqualAppendArrayValue(leftKeys, key);
    }
  }
  for (let index = 0; index < reflectedRightKeys.length; index += 1) {
    const key = reflectedRightKeys[index];
    if (DEEP_EQUAL_REFLECT_APPLY(DEEP_EQUAL_PROPERTY_IS_ENUMERABLE, right, [key])) {
      deepEqualAppendArrayValue(rightKeys, key);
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
