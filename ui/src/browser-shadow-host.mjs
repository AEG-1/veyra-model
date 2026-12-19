'use strict';

const STATE_ENDPOINT = 'pvp_battle_state.php';
const STATE_READ_RETRY_MAX_DELAY_MS = 30000;

const HOST_ERROR = Error;
const HOST_ARRAY = Array;
const HOST_SET = Set;
const HOST_WEAK_MAP = WeakMap;
const HOST_WEAK_SET = WeakSet;
const HOST_STRING = String;
const HOST_NUMBER = Number;
const HOST_MATH = Math;
const HOST_PROMISE = Promise;
const HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const HOST_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const HOST_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const HOST_OBJECT_CREATE = Object.create;
const HOST_OBJECT_FREEZE = Object.freeze;
const CURRENT_VIEWER_DESCRIPTOR_SOURCE_STATES = HOST_OBJECT_FREEZE(["absent","inherited","multiple_aliases","null","undefined","empty_string","whitespace_string","non_enumerable","boolean_true","boolean_false","number_zero","number_positive","number_negative","number_nonfinite","numeric_string_zero","numeric_string_positive","numeric_string_negative","non_numeric_string","object","function","symbol","malformed_type"]);
const HOST_OBJECT_HAS_OWN = Object.prototype.hasOwnProperty;
const HOST_REFLECT_APPLY = Reflect.apply;
const HOST_REFLECT_OWN_KEYS = Reflect.ownKeys;
const HOST_ARRAY_IS_ARRAY = Array.isArray;
const HOST_ARRAY_SLICE = Array.prototype.slice;
const HOST_ARRAY_MAP = Array.prototype.map;
const HOST_ARRAY_FILTER = Array.prototype.filter;
const HOST_ARRAY_SOME = Array.prototype.some;
const HOST_ARRAY_INCLUDES = Array.prototype.includes;
const HOST_SET_HAS = Set.prototype.has;
const HOST_SET_ADD = Set.prototype.add;
const HOST_SET_DELETE = Set.prototype.delete;
const HOST_WEAK_MAP_GET = WeakMap.prototype.get;
const HOST_WEAK_MAP_SET = WeakMap.prototype.set;
const HOST_WEAK_SET_HAS = WeakSet.prototype.has;
const HOST_WEAK_SET_ADD = WeakSet.prototype.add;
const HOST_STRING_TRIM = String.prototype.trim;
const HOST_STRING_TO_UPPER_CASE = String.prototype.toUpperCase;
const HOST_STRING_SLICE = String.prototype.slice;
const HOST_REGEXP_TEST = RegExp.prototype.test;
const HOST_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const HOST_NUMBER_IS_INTEGER = Number.isInteger;
const HOST_NUMBER_IS_FINITE = Number.isFinite;
const HOST_MATH_MAX = Math.max;
const HOST_MATH_MIN = Math.min;
const HOST_MATH_ROUND = Math.round;
const HOST_MATH_ABS = Math.abs;
const HOST_PROMISE_RESOLVE = Promise.resolve;
const HOST_PROMISE_THEN = Promise.prototype.then;
// Read ambient APIs only through own data descriptors. An accessor installed
// on the page global before userscript bootstrap is untrusted code; reject it
// as an unavailable API without executing its getter.
function captureHostDataField(target, key) {
  let current = target;
  // Browser APIs may be inherited from WindowOrWorkerGlobalScope. Bound the
  // descriptor walk and reject an accessor at the first matching key.
  for (let depth = 0; current !== null && depth < 64; depth += 1) {
    let descriptor;
    try { descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(current, key); }
    catch (_reflectionError) { return undefined; }
    if (descriptor) {
      return HOST_REFLECT_APPLY(HOST_OBJECT_HAS_OWN, descriptor, ['value'])
        ? descriptor.value : undefined;
    }
    try { current = HOST_OBJECT_GET_PROTOTYPE_OF(current); }
    catch (_reflectionError) { return undefined; }
  }
  return undefined;
}
function captureHostGlobalData(key) {
  return captureHostDataField(globalThis, key);
}
const HOST_URL = captureHostGlobalData('URL');
const HOST_URL_SEARCH_PARAMS = captureHostGlobalData('URLSearchParams');
const HOST_FETCH = captureHostGlobalData('fetch');
const HOST_LOCATION = captureHostGlobalData('location');
const HOST_ABORT_CONTROLLER = captureHostGlobalData('AbortController');
const HOST_SET_TIMEOUT = captureHostGlobalData('setTimeout');
const HOST_CLEAR_TIMEOUT = captureHostGlobalData('clearTimeout');
const HOST_PERFORMANCE = captureHostGlobalData('performance');
const HOST_PERFORMANCE_NOW = captureHostDataField(HOST_PERFORMANCE, 'now');
const HOST_URL_SEARCH_PARAMS_PROTOTYPE = captureHostDataField(HOST_URL_SEARCH_PARAMS, 'prototype');
const HOST_URL_SEARCH_PARAMS_GET_ALL = captureHostDataField(HOST_URL_SEARCH_PARAMS_PROTOTYPE, 'getAll');
const HOST_URL_SEARCH_PARAMS_FOR_EACH = captureHostDataField(HOST_URL_SEARCH_PARAMS_PROTOTYPE, 'forEach');
const HOST_URL_GETTERS = (() => {
  const result = HOST_OBJECT_CREATE(null);
  const fields = ['href', 'protocol', 'username', 'password', 'hash', 'pathname', 'origin', 'searchParams', 'search'];
  const prototype = typeof HOST_URL === 'function' ? HOST_URL.prototype : null;
  if (prototype) {
    for (let index = 0; index < fields.length; index += 1) {
      const descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, fields[index]);
      if (descriptor && typeof descriptor.get === 'function') {
        HOST_OBJECT_DEFINE_PROPERTY(result, fields[index], {
          value: descriptor.get, enumerable: true, configurable: false, writable: false
        });
      }
    }
  }
  return HOST_OBJECT_FREEZE(result);
})();

function hostApply(fn, receiver, args) { return HOST_REFLECT_APPLY(fn, receiver, args); }
function hostHasOwn(value, key) { return hostApply(HOST_OBJECT_HAS_OWN, value, [key]); }
function hostArrayIsArray(value) { try { return HOST_ARRAY_IS_ARRAY(value); } catch (_) { return false; } }
function hostArrayMap(array, callback) {
  const result = [];
  for (let index = 0; index < array.length; index += 1) {
    HOST_OBJECT_DEFINE_PROPERTY(result, HOST_STRING(index), {
      value: callback(array[index], index, array), writable: true, enumerable: true, configurable: true
    });
  }
  return result;
}
function hostSetHas(set, value) { return hostApply(HOST_SET_HAS, set, [value]); }
function hostSetAdd(set, value) { hostApply(HOST_SET_ADD, set, [value]); }
function hostSetDelete(set, value) { hostApply(HOST_SET_DELETE, set, [value]); }
function hostCreateSet(values) {
  const result = new HOST_SET();
  if (values) {
    for (let index = 0; index < values.length; index += 1) hostSetAdd(result, values[index]);
  }
  return result;
}
function hostWeakMapGet(map, key) { return hostApply(HOST_WEAK_MAP_GET, map, [key]); }
function hostWeakMapSet(map, key, value) { hostApply(HOST_WEAK_MAP_SET, map, [key, value]); }
function hostWeakSetHas(set, value) { return hostApply(HOST_WEAK_SET_HAS, set, [value]); }
function hostWeakSetAdd(set, value) { hostApply(HOST_WEAK_SET_ADD, set, [value]); }
function hostStringTrim(value) { return hostApply(HOST_STRING_TRIM, value, []); }
function hostStringUpper(value) { return hostApply(HOST_STRING_TO_UPPER_CASE, value, []); }
function hostRegExpTest(expression, value) { return hostApply(HOST_REGEXP_TEST, expression, [value]); }
function hostNumberIsSafeInteger(value) { return hostApply(HOST_NUMBER_IS_SAFE_INTEGER, HOST_NUMBER, [value]); }
function hostNumberIsInteger(value) { return hostApply(HOST_NUMBER_IS_INTEGER, HOST_NUMBER, [value]); }
function hostNumberIsFinite(value) { return hostApply(HOST_NUMBER_IS_FINITE, HOST_NUMBER, [value]); }
function hostMathMax(left, right) { return hostApply(HOST_MATH_MAX, HOST_MATH, [left, right]); }
function hostMathMin(left, right) { return hostApply(HOST_MATH_MIN, HOST_MATH, [left, right]); }
function hostMathRound(value) { return hostApply(HOST_MATH_ROUND, HOST_MATH, [value]); }
function hostUrlField(url, field, URLCtor) {
  let getter = URLCtor === HOST_URL ? HOST_URL_GETTERS[field] : undefined;
  if (!getter) {
    const descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(URLCtor?.prototype, field);
    getter = descriptor && descriptor.get;
  }
  if (typeof getter !== 'function') throw new HOST_ERROR('URL field getter is unavailable: ' + field);
  return hostApply(getter, url, []);
}
function hostUrlParams(url, URLCtor) { return hostUrlField(url, 'searchParams', URLCtor); }
function hostUrlParamValues(url, URLCtor, key) {
  if (typeof HOST_URL_SEARCH_PARAMS_GET_ALL !== 'function') throw new HOST_ERROR('URLSearchParams.getAll is unavailable');
  return hostApply(HOST_URL_SEARCH_PARAMS_GET_ALL, hostUrlParams(url, URLCtor), [key]);
}
function hostUrlParamKeySummary(url, URLCtor) {
  if (typeof HOST_URL_SEARCH_PARAMS_FOR_EACH !== 'function') throw new HOST_ERROR('URLSearchParams.forEach is unavailable');
  let count = 0;
  let invalid = false;
  hostApply(HOST_URL_SEARCH_PARAMS_FOR_EACH, hostUrlParams(url, URLCtor), [(_value, key) => {
    count += 1;
    if (key !== 'match_id' && key !== 'since_log_id' && key !== 'fresh') invalid = true;
  }]);
  return { count, invalid };
}
function arraysEqual(left, right) {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) return false;
  }
  return true;
}
function hasInvalidNonnegativeIntegerFields(fields, value) {
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    if (!hostNumberIsSafeInteger(value[field]) || value[field] < 0) return true;
  }
  return false;
}
function makeClassificationCounts(classifications) {
  const result = HOST_OBJECT_CREATE(null);
  for (let index = 0; index < classifications.length; index += 1) {
    HOST_OBJECT_DEFINE_PROPERTY(result, classifications[index], {
      value: 0, writable: true, enumerable: true, configurable: true
    });
  }
  return result;
}
function collectAllowedUniqueReasons(value, allowedReasons) {
  if (!hostArrayIsArray(value) || !allowedReasons) return [];
  const unique = new HOST_SET();
  const output = [];
  for (let index = 0; index < value.length && index < 256; index += 1) {
    let descriptor;
    try { descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, HOST_STRING(index)); }
    catch (_) { return []; }
    if (!descriptor || !hostHasOwn(descriptor, 'value')) return [];
    const reason = descriptor.value;
    if (hostSetHas(allowedReasons, reason) && !hostSetHas(unique, reason)) {
      hostSetAdd(unique, reason);
      HOST_OBJECT_DEFINE_PROPERTY(output, HOST_STRING(output.length), {
        value: reason, writable: true, enumerable: true, configurable: true
      });
    }
  }
  return output;
}
function countExplicitSkips(value) {
  if (!hostArrayIsArray(value)) return 0;
  let lengthDescriptor;
  try { lengthDescriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length'); }
  catch (_) { return 0; }
  const length = lengthDescriptor && lengthDescriptor.value;
  if (!lengthDescriptor || !hostHasOwn(lengthDescriptor, 'value')
      || !hostNumberIsSafeInteger(length) || length < 0 || length > 4096) return 0;
  let count = 0;
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try { descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, HOST_STRING(index)); }
    catch (_) { return 0; }
    if (descriptor && hostHasOwn(descriptor, 'value') && descriptor.value?.status === 'explicit') count += 1;
  }
  return count;
}

const BROWSER_ERROR_CODES = new HOST_WEAK_MAP();
const BROWSER_RUN_STOPPED_ERRORS = new HOST_WEAK_SET();

function fail(code, message, details = {}) {
  const error = new HOST_ERROR(message);
  error.code = code;
  hostWeakMapSet(BROWSER_ERROR_CODES, error, code);
  const fieldDescriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(details, 'field');
  if (fieldDescriptor && hostHasOwn(fieldDescriptor, 'value')) error.field = fieldDescriptor.value;
  throw error;
}

function isStartContextArray(value, path, errorCode) {
  try {
    return HOST_ARRAY_IS_ARRAY(value);
  } catch {
    fail(errorCode, path + ' array identity could not be inspected', { field: path });
  }
}

function validRecord(value, path) {
  if (!value || typeof value !== 'object'
      || isStartContextArray(value, path, 'VEYRA_BROWSER_CONTEXT_INVALID')) {
    fail('VEYRA_BROWSER_CONTEXT_INVALID', path + ' must be an object');
  }
  return value;
}

function positiveMatchId(value) {
  const text = typeof value === 'number' ? HOST_STRING(value) : value;
  if (!(typeof text === 'string' && hostRegExpTest(/^\d+$/, text))) return null;
  const number = HOST_NUMBER(text);
  return hostNumberIsSafeInteger(number) && number > 0 ? number : null;
}

function safeCursor(value) {
  const text = typeof value === 'number' ? HOST_STRING(value) : value;
  if (!(typeof text === 'string' && hostRegExpTest(/^\d+$/, text))) return null;
  const number = HOST_NUMBER(text);
  return hostNumberIsSafeInteger(number) && number >= 0 ? number : null;
}

function responseFailure(code, message) {
  const error = new HOST_ERROR(message);
  error.code = code;
  hostWeakMapSet(BROWSER_ERROR_CODES, error, code);
  error.requestSent = false;
  return error;
}


function safeThrownErrorCode(error) {
  const trustedCode = hostWeakMapGet(BROWSER_ERROR_CODES, error);
  if (typeof trustedCode === 'string') return trustedCode;
  if (error === null || (typeof error !== 'object' && typeof error !== 'function')) return undefined;
  try {
    const descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(error, 'code');
    if (!descriptor || !hostHasOwn(descriptor, 'value')
        || typeof descriptor.value !== 'string') return undefined;
    return descriptor.value;
  } catch (_reflectionError) {
    // A Proxy descriptor trap can execute, but the thrown value is never read.
    return undefined;
  }
}
function browserRunStoppedError() {
  const error = new HOST_ERROR('browser shadow session stopped before Engine input was ready');
  error.code = 'VEYRA_BROWSER_RUN_STOPPED';
  hostWeakMapSet(BROWSER_ERROR_CODES, error, 'VEYRA_BROWSER_RUN_STOPPED');
  hostWeakSetAdd(BROWSER_RUN_STOPPED_ERRORS, error);
  error.requestSent = false;
  return error;
}

/**
 * Constrain the browser transport to one same-origin, read-only state route.
 * The R245 transport receives this function as its fetch implementation, so
 * even an accidental future POST or endpoint override is rejected here.
 */
export function createSameOriginStateFetch({
  pageHref,
  matchId,
  fetchImpl = HOST_FETCH,
  URLCtor = HOST_URL
} = {}) {
  const expectedMatchId = positiveMatchId(matchId);
  if (!expectedMatchId) fail('VEYRA_BROWSER_MATCH_ID_INVALID', 'matchId must be a positive safe integer');
  if (typeof fetchImpl !== 'function') fail('VEYRA_BROWSER_FETCH_REQUIRED', 'fetchImpl must be a function');
  if (typeof URLCtor !== 'function') fail('VEYRA_BROWSER_URL_REQUIRED', 'URLCtor must be available');

  let pageUrl;
  let stateUrl;
  try {
    pageUrl = new URLCtor(pageHref);
    stateUrl = new URLCtor(STATE_ENDPOINT, hostUrlField(pageUrl, 'href', URLCtor));
  } catch {
    fail('VEYRA_BROWSER_PAGE_URL_INVALID', 'the pinned page URL must be valid');
  }
  if ((hostUrlField(pageUrl, 'protocol', URLCtor) !== 'http:' && hostUrlField(pageUrl, 'protocol', URLCtor) !== 'https:') || hostUrlField(pageUrl, 'username', URLCtor) || hostUrlField(pageUrl, 'password', URLCtor) || hostUrlField(pageUrl, 'hash', URLCtor)
      || !hostRegExpTest(/\/pvp_battle\.php$/, hostUrlField(pageUrl, 'pathname', URLCtor))) {
    fail('VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED', 'only credential-free HTTP(S) pvp_battle.php pages are supported');
  }
  const pageMatchIds = hostUrlParamValues(pageUrl, URLCtor, 'match_id');
  if (pageMatchIds.length > 1 || (pageMatchIds.length === 1 && pageMatchIds[0] !== HOST_STRING(expectedMatchId))) {
    fail('VEYRA_BROWSER_PAGE_MATCH_MISMATCH', 'page match_id must agree with the explicitly pinned match');
  }

  return async function sameOriginStateFetch(input, init = {}) {
    const rawUrl = typeof input === 'string' ? input : input?.url;
    let requestUrl;
    try {
      requestUrl = new URLCtor(rawUrl, hostUrlField(pageUrl, 'href', URLCtor));
    } catch {
      throw responseFailure('VEYRA_BROWSER_STATE_URL_INVALID', 'state request URL is invalid');
    }
    const method = hostStringUpper(HOST_STRING(init.method || input?.method || 'GET'));
    if (method !== 'GET' || init.body != null) {
      throw responseFailure('VEYRA_BROWSER_READ_ONLY_METHOD_BLOCKED', 'browser shadow host permits read-only GET requests only');
    }
    if (hostUrlField(requestUrl, 'origin', URLCtor) !== hostUrlField(pageUrl, 'origin', URLCtor) || hostUrlField(requestUrl, 'username', URLCtor) || hostUrlField(requestUrl, 'password', URLCtor) || hostUrlField(requestUrl, 'hash', URLCtor)
        || hostUrlField(requestUrl, 'pathname', URLCtor) !== hostUrlField(stateUrl, 'pathname', URLCtor)) {
      throw responseFailure('VEYRA_BROWSER_ENDPOINT_BLOCKED', 'browser shadow host permits only the same-origin battle-state endpoint');
    }
    const matchIds = hostUrlParamValues(requestUrl, URLCtor, 'match_id');
    const cursors = hostUrlParamValues(requestUrl, URLCtor, 'since_log_id');
    const freshFlags = hostUrlParamValues(requestUrl, URLCtor, 'fresh');
    const queryKeySummary = hostUrlParamKeySummary(requestUrl, URLCtor);
    if (matchIds.length !== 1 || matchIds[0] !== HOST_STRING(expectedMatchId)
        || cursors.length !== 1 || safeCursor(cursors[0]) == null
        || freshFlags.length !== 1 || freshFlags[0] !== '1'
        || queryKeySummary.count !== 3 || queryKeySummary.invalid) {
      throw responseFailure('VEYRA_BROWSER_STATE_QUERY_INVALID', 'state request must bind one pinned match, one exact log cursor and fresh=1 only');
    }

    let response;
    try {
      response = await fetchImpl(hostUrlField(requestUrl, 'href', URLCtor), {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'manual',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        signal: init.signal
      });
    } catch {
      // The rejected value belongs to the injected fetch implementation.
      // Do not inspect its message, coerce it, or retain it as error.cause:
      // a thrown object/Proxy can execute code during those operations and
      // can carry private transport details into the exported error.
      throw responseFailure('VEYRA_BROWSER_STATE_FETCH_FAILED', 'same-origin state read failed');
    }

    const status = response && response.status;
    if (!response || response.ok !== true || !hostNumberIsInteger(status) || status < 200 || status >= 300
        || response.redirected === true || response.type === 'opaqueredirect' || response.type === 'opaque') {
      throw responseFailure('VEYRA_BROWSER_STATE_RESPONSE_UNVERIFIABLE', 'state response was not a verifiable same-origin 2xx response');
    }
    if (typeof response.url !== 'string' || response.url.length === 0) {
      throw responseFailure('VEYRA_BROWSER_STATE_FINAL_URL_INVALID',
        'state response did not report a verifiable final URL');
    }
    let finalUrl;
    try { finalUrl = new URLCtor(response.url); }
    catch { throw responseFailure('VEYRA_BROWSER_STATE_FINAL_URL_INVALID', 'state response final URL is invalid'); }
    if (hostUrlField(finalUrl, 'origin', URLCtor) !== hostUrlField(pageUrl, 'origin', URLCtor) || hostUrlField(finalUrl, 'username', URLCtor) || hostUrlField(finalUrl, 'password', URLCtor)
        || hostUrlField(finalUrl, 'pathname', URLCtor) !== hostUrlField(stateUrl, 'pathname', URLCtor) || hostUrlField(finalUrl, 'hash', URLCtor)
        || hostUrlField(finalUrl, 'search', URLCtor) !== hostUrlField(requestUrl, 'search', URLCtor)) {
      throw responseFailure('VEYRA_BROWSER_STATE_REDIRECT_BLOCKED',
        'state response did not preserve the exact pinned same-origin request URL');
    }
    return response;
  };
}

function readStartContextFieldDescriptor(context, field, errorCode) {
  let descriptor;
  try {
    descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(context, field);
  } catch {
    fail(errorCode, 'startContext.' + field + ' could not be inspected', { field });
  }
  if (descriptor) return descriptor;

  // An absent own field is not permission to consume a prototype value.
  // Walk descriptors rather than using property lookup so inherited getters
  // are never invoked. Reflection failures are a rejected context.
  let prototype;
  try {
    prototype = HOST_OBJECT_GET_PROTOTYPE_OF(context);
  } catch {
    fail(errorCode, 'startContext prototype could not be inspected', { field });
  }
  const visited = new HOST_SET();
  let depth = 0;
  while (prototype !== null) {
    if (depth >= 32 || hostSetHas(visited, prototype)) {
      fail(errorCode, 'startContext prototype chain is invalid', { field });
    }
    hostSetAdd(visited, prototype);
    depth += 1;
    let inherited;
    try {
      inherited = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, field);
    } catch {
      fail(errorCode, 'startContext prototype field could not be inspected', { field });
    }
    if (inherited) {
      fail(errorCode, 'startContext.' + field + ' must not be inherited', { field });
    }
    try {
      prototype = HOST_OBJECT_GET_PROTOTYPE_OF(prototype);
    } catch {
      fail(errorCode, 'startContext prototype chain could not be inspected', { field });
    }
  }
  return undefined;
}

function readStartContextDataField(context, field, errorCode, required = false) {
  const descriptor = readStartContextFieldDescriptor(context, field, errorCode);
  if (!descriptor) {
    if (required) fail(errorCode, 'startContext.' + field + ' is required', { field });
    return undefined;
  }
  if (!hostHasOwn(descriptor, 'value')) {
    fail(errorCode, 'startContext.' + field + ' must be an own data property', { field });
  }
  return descriptor.value;
}

function assertStartContextFieldAbsent(context, field) {
  const descriptor = readStartContextFieldDescriptor(
    context, field, 'VEYRA_BROWSER_CONTEXT_OVERRIDE_BLOCKED'
  );
  if (descriptor) {
    fail('VEYRA_BROWSER_CONTEXT_OVERRIDE_BLOCKED',
      field + ' cannot override the host-owned transport or legality boundary', { field });
  }
}

function snapshotStartContextValue(value, path, errorCode, state, depth) {
  if (value === null || typeof value !== 'object') return value;
  if (depth > 12 || state.nodes >= 2048 || hostSetHas(state.seen, value)) {
    fail(errorCode, path + ' contains an over-deep, oversized or cyclic value', { field: path });
  }
  state.nodes += 1;
  hostSetAdd(state.seen, value);

  let snapshot;
  if (isStartContextArray(value, path, errorCode)) {
    let lengthDescriptor;
    let keys;
    try {
      lengthDescriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
      keys = HOST_REFLECT_OWN_KEYS(value);
    } catch {
      fail(errorCode, path + ' array could not be inspected', { field: path });
    }
    const length = lengthDescriptor && lengthDescriptor.value;
    if (!lengthDescriptor
        || !hostHasOwn(lengthDescriptor, 'value')
        || !hostNumberIsSafeInteger(length) || length < 0 || length > 256) {
      fail(errorCode, path + ' array must have a bounded own length', { field: path });
    }
    snapshot = new HOST_ARRAY(length);
    for (let index = 0; index < length; index += 1) {
      let descriptor;
      try {
        descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, HOST_STRING(index));
      } catch {
        fail(errorCode, path + '[' + index + '] could not be inspected', { field: path });
      }
      if (!descriptor) {
        snapshot[index] = undefined;
        continue;
      }
      if (!hostHasOwn(descriptor, 'value')) {
        fail(errorCode, path + '[' + index + '] must be an own data property', { field: path });
      }
      snapshot[index] = snapshotStartContextValue(
        descriptor.value, path + '[' + index + ']', errorCode, state, depth + 1
      );
    }
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      if (key === 'length') continue;
      const numericIndex = typeof key === 'string' && hostRegExpTest(/^(0|[1-9][0-9]*)$/, key)
        ? HOST_NUMBER(key) : -1;
      if (numericIndex >= 0 && numericIndex < length) continue;
      let descriptor;
      try {
        descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
      } catch {
        fail(errorCode, path + ' contains an uninspectable field', { field: path });
      }
      if (!descriptor || !hostHasOwn(descriptor, 'value')) {
        fail(errorCode, path + ' fields must be own data properties', { field: path });
      }
      HOST_OBJECT_DEFINE_PROPERTY(snapshot, key, {
        value: snapshotStartContextValue(
          descriptor.value, path + '.' + HOST_STRING(key), errorCode, state, depth + 1
        ),
        enumerable: descriptor.enumerable,
        writable: true,
        configurable: true
      });
    }
  } else {
    let prototype;
    let keys;
    try {
      prototype = HOST_OBJECT_GET_PROTOTYPE_OF(value);
      keys = HOST_REFLECT_OWN_KEYS(value);
    } catch {
      fail(errorCode, path + ' could not be inspected', { field: path });
    }
    if (prototype !== Object.prototype && prototype !== null) {
      fail(errorCode, path + ' must not inherit configuration fields', { field: path });
    }
    snapshot = HOST_OBJECT_CREATE(null);
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      let descriptor;
      try {
        descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
      } catch {
        fail(errorCode, path + ' contains an uninspectable field', { field: path });
      }
      if (!descriptor || !hostHasOwn(descriptor, 'value')) {
        fail(errorCode, path + ' fields must be own data properties', { field: path });
      }
      HOST_OBJECT_DEFINE_PROPERTY(snapshot, key, {
        value: snapshotStartContextValue(
          descriptor.value, path + '.' + HOST_STRING(key), errorCode, state, depth + 1
        ),
        enumerable: descriptor.enumerable,
        writable: true,
        configurable: true
      });
    }
  }
  hostSetDelete(state.seen, value);
  return snapshot;
}

function snapshotStartContextRecord(value, path, errorCode) {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'object' || isStartContextArray(value, path, errorCode)) {
    fail(errorCode, path + ' must be a plain object when supplied', { field: path });
  }
  return snapshotStartContextValue(value, path, errorCode, {
    seen: new HOST_SET(),
    nodes: 0
  }, 0);
}

function snapshotStartContextLayoutArray(value, path) {
  if (value === undefined || value === null
      || !isStartContextArray(value, path, 'VEYRA_BROWSER_PAGE_LAYOUT_INVALID')) return value;
  let lengthDescriptor;
  try {
    lengthDescriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
  } catch {
    fail('VEYRA_BROWSER_PAGE_LAYOUT_INVALID', path + ' length could not be inspected', { field: path });
  }
  const length = lengthDescriptor && lengthDescriptor.value;
  if (!lengthDescriptor
      || !hostHasOwn(lengthDescriptor, 'value')
      || !hostNumberIsSafeInteger(length) || length < 0 || length > 64) {
    fail('VEYRA_BROWSER_PAGE_LAYOUT_INVALID', path + ' must have a bounded own array length', { field: path });
  }

  const snapshot = new HOST_ARRAY(length);
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try {
      descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, HOST_STRING(index));
    } catch {
      fail('VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
        path + '[' + index + '] could not be inspected', { field: path });
    }
    if (!descriptor) {
      // Materialize holes as own undefined values so inherited numeric
      // properties can never leak into Array#filter during layout diagnostics.
      snapshot[index] = undefined;
      continue;
    }
    if (!hostHasOwn(descriptor, 'value')) {
      fail('VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
        path + '[' + index + '] must be an own data property', { field: path });
    }
    if (typeof descriptor.value !== 'number' && typeof descriptor.value !== 'string') {
      fail('VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
        path + '[' + index + '] must be a primitive slot value', { field: path });
    }
    snapshot[index] = descriptor.value;
  }
  return snapshot;
}

function snapshotStartContextPageLayout(value) {
  if (value === undefined || value === null || typeof value !== 'object'
      || isStartContextArray(value, 'pageLayout', 'VEYRA_BROWSER_PAGE_LAYOUT_INVALID')) {
    return undefined;
  }
  const ally = readStartContextDataField(
    value, 'ally', 'VEYRA_BROWSER_PAGE_LAYOUT_INVALID'
  );
  const enemy = readStartContextDataField(
    value, 'enemy', 'VEYRA_BROWSER_PAGE_LAYOUT_INVALID'
  );
  return {
    ally: snapshotStartContextLayoutArray(ally, 'pageLayout.ally'),
    enemy: snapshotStartContextLayoutArray(enemy, 'pageLayout.enemy')
  };
}

function readStartContextActionResolvers(context) {
  const value = readStartContextDataField(
    context, 'actionResolvers', 'VEYRA_BROWSER_ACTION_RESOLVERS_INVALID'
  );
  if (value === undefined) return HOST_OBJECT_CREATE(null);
  if (value === null) {
    fail('VEYRA_BROWSER_ACTION_RESOLVERS_INVALID',
      'startContext.actionResolvers must be a plain object when supplied');
  }
  return snapshotStartContextRecord(
    value, 'startContext.actionResolvers', 'VEYRA_BROWSER_ACTION_RESOLVERS_INVALID'
  );
}

function normalizeStartContext(value) {
  const context = validRecord(value, 'startContext');

  // Pin all host-controlled identity, adapter and option fields from own data
  // descriptors once. Neither accessors nor inherited values participate in
  // the browser session's account, match, turn-side or transport context.
  const matchIdValue = readStartContextDataField(
    context, 'matchId', 'VEYRA_BROWSER_MATCH_ID_INVALID', true
  );
  const pageUserId = readStartContextDataField(
    context, 'pageUserId', 'VEYRA_BROWSER_PAGE_USER_REQUIRED', true
  );
  const myBattleSide = readStartContextDataField(
    context, 'myBattleSide', 'VEYRA_BROWSER_SIDE_INVALID', true
  );
  const engineInputProvider = readStartContextDataField(
    context, 'engineInputProvider', 'VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID'
  );
  const initialSinceLogId = readStartContextDataField(
    context, 'initialSinceLogId', 'VEYRA_BROWSER_CURSOR_INVALID'
  );
  const pageLayoutValue = readStartContextDataField(
    context, 'pageLayout', 'VEYRA_BROWSER_PAGE_LAYOUT_INVALID'
  );
  const isSoloBattleValue = readStartContextDataField(
    context, 'isSoloBattle', 'VEYRA_BROWSER_START_CONTEXT_INVALID'
  );
  const strategyOptionsValue = readStartContextDataField(
    context, 'strategyOptions', 'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID'
  );
  const actionResolvers = readStartContextActionResolvers(context);

  const matchId = positiveMatchId(matchIdValue);
  if (!matchId) fail('VEYRA_BROWSER_MATCH_ID_INVALID', 'startContext.matchId must be a positive safe integer');
  if ((typeof pageUserId !== 'string' && typeof pageUserId !== 'number')
      || hostStringTrim(HOST_STRING(pageUserId)) === '' || typeof pageUserId === 'boolean'
      || (typeof pageUserId === 'number' && !hostNumberIsSafeInteger(pageUserId))) {
    fail('VEYRA_BROWSER_PAGE_USER_REQUIRED', 'startContext.pageUserId must be the explicit page account identity');
  }
  if (myBattleSide !== 'ally' && myBattleSide !== 'enemy') {
    fail('VEYRA_BROWSER_SIDE_INVALID', 'startContext.myBattleSide must be ally or enemy');
  }
  if (engineInputProvider != null && typeof engineInputProvider !== 'function') {
    fail('VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID',
      'engineInputProvider must be a function when a custom page adapter is supplied');
  }
  const sinceLogId = safeCursor(initialSinceLogId ?? 0);
  if (sinceLogId == null) fail('VEYRA_BROWSER_CURSOR_INVALID', 'initialSinceLogId must be a nonnegative safe integer');

  // Do not accept caller-supplied transport/fetch/endpoints: the host owns the
  // read-only transport and its one-route allowlist. Check the prototype chain
  // as well as own properties without invoking lookup or property access traps.
  const forbiddenContextFields = ['transport', 'fetchImpl', 'endpoints', 'submit', 'actionEndpoint', 'legalActionsProvider'];
  for (let index = 0; index < forbiddenContextFields.length; index += 1) {
    assertStartContextFieldAbsent(context, forbiddenContextFields[index]);
  }

  if (isSoloBattleValue != null && typeof isSoloBattleValue !== 'boolean') {
    fail('VEYRA_BROWSER_START_CONTEXT_INVALID',
      'startContext.isSoloBattle must be a boolean when supplied', { field: 'isSoloBattle' });
  }
  const pageLayout = snapshotStartContextPageLayout(pageLayoutValue);
  // Missing/null options mean "use defaults"; any other supplied value must
  // be an actual plain record. Do not turn malformed configuration into an
  // empty object, because that silently changes the selected strategy.
  const strategyOptions = strategyOptionsValue == null
    ? HOST_OBJECT_CREATE(null)
    : snapshotStartContextRecord(
      strategyOptionsValue, 'startContext.strategyOptions', 'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID'
    );
  return HOST_OBJECT_FREEZE({
    matchId,
    pageUserId,
    myBattleSide,
    pageLayout,
    isSoloBattle: isSoloBattleValue == null ? undefined : isSoloBattleValue,
    engineInputProvider,
    actionResolvers,
    strategyOptions,
    initialSinceLogId: sinceLogId
  });
}

/**
 * Explicit-start browser shadow host.
 *
 * getStartContext is invoked only by startShadow(), normally from the user's
 * Start shadow button. Identity and side are pinned for that session. Polling
 * is GET-only and the R245 Engine path returns shadow_only while its production
 * release lock is closed; this host additionally blocks every non-GET request.
 */
export function createVeyraBrowserShadowHost({
  engineApi,
  getStartContext,
  locationRef = HOST_LOCATION,
  fetchImpl = HOST_FETCH,
  AbortControllerImpl = HOST_ABORT_CONTROLLER,
  reflectApplyImpl = null,
  URLCtor = HOST_URL,
  URLSearchParamsCtor = HOST_URL_SEARCH_PARAMS,
  pollIntervalMs = 650,
  setTimeoutImpl = HOST_SET_TIMEOUT,
  clearTimeoutImpl = HOST_CLEAR_TIMEOUT,
  nowImpl = () => typeof HOST_PERFORMANCE_NOW === 'function'
    ? hostApply(HOST_PERFORMANCE_NOW, HOST_PERFORMANCE, []) : null,
  onResult = () => {},
  onError = () => {},
  matchmakingApi = null,
  matchmakingAdapter = null,
  createMatchmakingRequestId = null
} = {}) {
  if (!engineApi || typeof engineApi.createGameClientActionTransport !== 'function'
      || typeof engineApi.createGameClientAutoPlayer !== 'function'
      || typeof engineApi.createCurrentViewerNativeLegalActionProvider !== 'function') {
    fail('VEYRA_BROWSER_ENGINE_API_REQUIRED', 'the browser decision kernel must expose the R245 transport, auto-player and canonical current-viewer legality provider');
  }
  if (engineApi.productionSubmissionStatus?.enabled !== false
      || engineApi.productionSubmissionStatus?.code !== 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED'
      || engineApi.production?.submissionEnabled !== false
      || engineApi.production?.modelAccepted !== false) {
    fail('VEYRA_BROWSER_PRODUCTION_LOCK_REQUIRED', 'browser shadow host requires the canonical production submission lock to remain engaged');
  }
  if (typeof getStartContext !== 'function') fail('VEYRA_BROWSER_START_CONTEXT_REQUIRED', 'getStartContext must explicitly supply the pinned account/match context');
  if (!locationRef || typeof locationRef.href !== 'string') fail('VEYRA_BROWSER_LOCATION_REQUIRED', 'a browser page location is required');
  if (!hostNumberIsInteger(pollIntervalMs) || pollIntervalMs < 250 || pollIntervalMs > 10000) {
    fail('VEYRA_BROWSER_POLL_INTERVAL_INVALID', 'pollIntervalMs must be an integer between 250 and 10000');
  }
  // A preview is useful only while its own source response is recent. Bound
  // the age to two poll intervals, with a 1–5 second safety window.
  const actionableReadAgeLimitMs = hostMathMax(1000, hostMathMin(5000, pollIntervalMs * 2));
  if (typeof AbortControllerImpl !== 'function') {
    fail('VEYRA_BROWSER_ABORT_CONTROLLER_REQUIRED', 'a captured AbortController constructor is required');
  }
  if (typeof setTimeoutImpl !== 'function' || typeof clearTimeoutImpl !== 'function') {
    fail('VEYRA_BROWSER_TIMERS_REQUIRED', 'browser timeout functions are required');
  }
  if (typeof nowImpl !== 'function') {
    fail('VEYRA_BROWSER_CLOCK_REQUIRED', 'nowImpl must provide a local monotonic clock');
  }

  let lastObservedMonotonicNow = null;
  let monotonicClockInvalidated = false;

  function localNow() {
    if (monotonicClockInvalidated) return null;
    try {
      const value = nowImpl();
      if (typeof value !== 'number' || !hostNumberIsFinite(value)) {
        monotonicClockInvalidated = true;
        return null;
      }
      // A rollback is loss of the freshness clock, not zero elapsed time.
      // Once violated, this clock cannot re-authorize cached decisions.
      if (lastObservedMonotonicNow !== null && value < lastObservedMonotonicNow) {
        monotonicClockInvalidated = true;
        return null;
      }
      lastObservedMonotonicNow = value;
      return value;
    } catch {
      monotonicClockInvalidated = true;
      return null;
    }
  }

  if (matchmakingApi != null
      && typeof matchmakingApi.createUnattendedMatchmakingController !== 'function') {
    fail('VEYRA_BROWSER_MATCHMAKING_CONTROLLER_INVALID',
      'the browser host requires the bundled typed matchmaking coordinator');
  }
  const matchmakingController = matchmakingApi
    ? matchmakingApi.createUnattendedMatchmakingController({
      adapter: matchmakingAdapter,
      AbortControllerImpl,
      reflectApplyImpl,
      setTimeoutImpl,
      clearTimeoutImpl,
      createRequestId: createMatchmakingRequestId
    })
    : null;

  function matchmakingStatus() {
    return matchmakingController ? matchmakingController.getStatus() : HOST_OBJECT_FREEZE({
      status: 'adapter_unavailable',
      adapterAvailable: false,
      enabled: false,
      queueState: 'not_observed',
      pendingOperation: null,
      requestOutcome: 'not_sent',
      lastErrorCode: null
    });
  }

  function localStateReadAgeMs() {
    const now = localNow();
    if (lastStateReadAtMs == null || now == null) return null;
    const delta = now - lastStateReadAtMs;
    // A monotonic clock cannot move backward. Treat a reset/rollback as
    // unavailable rather than clamping it to a fresh zero-age observation.
    if (!hostNumberIsFinite(delta) || delta < 0) return null;
    return hostMathRound(delta);
  }

  function lastResultStateReadAgeMs() {
    const now = localNow();
    if (lastResultStateReadAtMs == null || now == null) return null;
    const delta = now - lastResultStateReadAtMs;
    if (!hostNumberIsFinite(delta) || delta < 0) return null;
    return hostMathRound(delta);
  }

  function projectLastResultForCurrentFreshness() {
    if (!lastResult || !lastResult.sourceWatermark
        || lastResultBaseSourceStatus !== 'same_response_bound') return lastResult;
    const ageMs = lastResultStateReadAgeMs();
    if (lastResultFreshnessInvalidatedStatus === null) {
      if (ageMs === null) lastResultFreshnessInvalidatedStatus = 'freshness_unavailable';
      else if (ageMs > actionableReadAgeLimitMs) lastResultFreshnessInvalidatedStatus = 'stale_response';
    }
    const freshnessStatus = lastResultFreshnessInvalidatedStatus || 'same_response_bound';
    const sourceWatermark = HOST_OBJECT_FREEZE({
      ...lastResult.sourceWatermark,
      status: freshnessStatus,
      localStateReadAgeMs: ageMs,
      freshnessLimitMs: actionableReadAgeLimitMs
    });
    if (freshnessStatus === 'same_response_bound') {
      return HOST_OBJECT_FREEZE({ ...lastResult, sourceWatermark });
    }

    const selectedAction = lastResult.selectedAction && typeof lastResult.selectedAction === 'object'
      ? HOST_OBJECT_FREEZE({
        ...lastResult.selectedAction,
        status: 'withheld_unbound_source',
        actionType: 'not_observed',
        candidateHandle: null,
        selectionBasis: 'not_observed',
        targetCount: null
      }) : lastResult.selectedAction;
    const hypothesis = lastResult.hypothesisAnalysis;
    const hypothesisAnalysis = hypothesis && typeof hypothesis === 'object'
      ? HOST_OBJECT_FREEZE({
        ...hypothesis,
        recommendation: HOST_OBJECT_FREEZE({
          ...(hypothesis.recommendation || {}),
          status: 'withheld_unbound_source',
          candidateHandle: null,
          liveSubmissionAuthorized: false
        }),
        rankedCandidates: HOST_OBJECT_FREEZE([])
      }) : hypothesis;
    const readiness = lastResult.currentViewerReadinessRankings;
    const currentViewerReadinessRankings = readiness && typeof readiness === 'object'
      ? HOST_OBJECT_FREEZE({
        ...readiness,
        status: 'withheld_unbound_source',
        observationCoverage: HOST_OBJECT_FREEZE({
          ...(readiness.observationCoverage || {}),
          complete: false
        }),
        readinessRankings: HOST_OBJECT_FREEZE([]),
        recommendation: HOST_OBJECT_FREEZE({
          status: 'withheld_unbound_source',
          candidateIndex: null,
          liveSubmissionAuthorized: false
        }),
        liveSubmissionAuthorized: false
      }) : readiness;
    return HOST_OBJECT_FREEZE({
      ...lastResult, sourceWatermark, selectedAction, hypothesisAnalysis,
      ...(currentViewerReadinessRankings ? { currentViewerReadinessRankings } : {})
    });
  }

  function safeDiagnosticCode(value, fallback = 'not_observed') {
    return typeof value === 'string' && hostRegExpTest(/^[a-z][a-z0-9_]{0,79}$/, value)
      ? value : fallback;
  }

  // The mechanics session publishes one fixed coverage failure category.
  // Map only that exact internal code to a bounded browser diagnostic; never
  // reflect arbitrary error.code values from providers into the page.
  function safeHypothesisDiagnosticCode(value) {
    return value === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE'
      ? 'mechanics_coverage_incomplete' : 'not_observed';
  }

  // Keep the scorer's semantics visible without reflecting arbitrary
  // caller-provided text into browser diagnostics.
  function safeHypothesisScoreBasis(value) {
    return value === 'deterministic_engine_state_utility_reference'
      || value === 'same_policy_as_baseline'
      || value === 'caller_supplied_hypothesis_chooser'
      ? value : null;
  }

  // R558 v2 planner summaries are display-only. Read own data descriptors
  // and project fixed fields so IDs, identities, digests and caller strings
  // cannot cross the browser diagnostic boundary.
  function ownDataValue(record, key) {
    if (!record || typeof record !== 'object') return undefined;
    try {
      const descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
      return descriptor && hostHasOwn(descriptor, 'value')
        ? descriptor.value : undefined;
    } catch (_) {
      return undefined;
    }
  }

  function boundedDiagnosticInteger(value, min, max) {
    return hostNumberIsSafeInteger(value) && value >= min && value <= max ? value : null;
  }

  function isDiagnosticArray(value) {
    try {
      return hostArrayIsArray(value);
    } catch (_) {
      // Array.isArray throws for revoked proxies. Treat an uninspectable
      // provider value as unavailable rather than letting diagnostics stop
      // the browser host.
      return false;
    }
  }

  function boundedDiagnosticArrayLength(value, max) {
    if (!isDiagnosticArray(value)) return null;
    return boundedDiagnosticInteger(ownDataValue(value, 'length'), 0, max);
  }

  function summarizeMultiWorldPlanner(raw) {
    if (!raw || typeof raw !== 'object' || isDiagnosticArray(raw)
        || ownDataValue(raw, 'schema') !== 'veyra.strategic_move.multi_world_policy_evaluation.r558.v2') {
      return null;
    }
    const recommendation = ownDataValue(raw, 'recommendation');
    const rawRecommendationStatus = ownDataValue(recommendation, 'status');
    const recommendationStatus = rawRecommendationStatus === 'conditional_robust_candidate_over_enumerated_cells'
      ? 'conditional_robust_candidate'
      : rawRecommendationStatus === 'withheld_robust_tie' ? 'withheld_robust_tie' : 'not_observed';
    const rawWorldKnownness = ownDataValue(raw, 'worldKnownness');
    const worldKnownnessLength = boundedDiagnosticArrayLength(rawWorldKnownness, 256);
    let knownnessDigestWorldCount = 0;
    if (worldKnownnessLength !== null) {
      for (let index = 0; index < worldKnownnessLength; index += 1) {
        const row = ownDataValue(rawWorldKnownness, HOST_STRING(index));
        const digest = ownDataValue(row, 'knownnessSha256');
        if (typeof digest === 'string' && hostRegExpTest(/^[a-f0-9]{64}$/, digest)) {
          knownnessDigestWorldCount += 1;
        }
      }
    }
    const rawMissingCellKeys = ownDataValue(raw, 'missingCellKeys');
    const missingCellCount = boundedDiagnosticArrayLength(rawMissingCellKeys, 256);
    const completedCellCount = boundedDiagnosticInteger(ownDataValue(raw, 'completedCellCount'), 0, 256);
    const expectedCellCount = boundedDiagnosticInteger(ownDataValue(raw, 'expectedCellCount'), 0, 256);
    const gridComplete = ownDataValue(raw, 'gridComplete') === true
      && missingCellCount === 0
      && expectedCellCount !== null
      && completedCellCount === expectedCellCount;
    return HOST_OBJECT_FREEZE({
      schema: 'r558_v2',
      aggregation: ownDataValue(raw, 'aggregation')
          === 'maximin_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells'
        ? 'maximin_over_enumerated_cells' : 'not_observed',
      probabilitiesAssigned: ownDataValue(raw, 'probabilitiesAssigned') === false ? false : null,
      worldInventoryComplete: typeof ownDataValue(raw, 'worldInventoryComplete') === 'boolean'
        ? ownDataValue(raw, 'worldInventoryComplete') : null,
      stateWorldCount: boundedDiagnosticInteger(ownDataValue(raw, 'stateWorldCount'), 1, 256),
      knownnessDigestWorldCount,
      opponentPolicyCount: boundedDiagnosticInteger(ownDataValue(raw, 'opponentPolicyCount'), 1, 256),
      completedCellCount,
      expectedCellCount,
      candidateOutcomeCount: boundedDiagnosticInteger(ownDataValue(raw, 'candidateOutcomeCount'), 0, 131072),
      gridComplete,
      missingCellCount,
      horizonPlies: boundedDiagnosticInteger(ownDataValue(raw, 'horizonPlies'), 1, 160),
      recommendationStatus,
      qualification: 'research_only_unqualified',
      liveSubmissionAuthorized: false
    });
  }

  // Runtime errors can originate in the page-supplied Engine input provider.
  // Forward only bounded symbolic codes from maintained internal contracts;
  // arbitrary caller-provided strings may contain account IDs, URLs or tokens.
  // Codes are allowlisted exactly because error.code may originate in a
  // page-supplied provider. Prefix matching would still let that provider
  // smuggle IDs, URLs or tokens inside a syntactically valid symbolic string.
  const SAFE_RUNTIME_ERROR_CODES = hostCreateSet([
    'VEYRA_BROWSER_CONTEXT_INVALID',
    'VEYRA_BROWSER_START_CONTEXT_INVALID',
    'VEYRA_BROWSER_ACTION_RESOLVERS_INVALID',
    'VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID',
    'VEYRA_BROWSER_PAGE_LAYOUT_INVALID',
    'VEYRA_BROWSER_STRATEGY_OPTIONS_INVALID',
    'VEYRA_BROWSER_MATCH_ID_INVALID',
    'VEYRA_BROWSER_FETCH_REQUIRED',
    'VEYRA_BROWSER_URL_REQUIRED',
    'VEYRA_BROWSER_PAGE_URL_INVALID',
    'VEYRA_BROWSER_PAGE_PROTOCOL_UNSUPPORTED',
    'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED',
    'VEYRA_BROWSER_PAGE_MATCH_MISMATCH',
    'VEYRA_BROWSER_PAGE_USER_REQUIRED',
    'VEYRA_BROWSER_SIDE_INVALID',
    'VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_REQUIRED',
    'VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_INVALID',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_NOT_CURRENT_ACTOR',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_BATTLE_KEY_DUPLICATE',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_NATIVE_ID_DUPLICATE',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MISSING',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_ACTOR_MAPPING_MISMATCH',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_ROSTER_INVALID',
    'GAME_CLIENT_NATIVE_ENGINE_INPUT_SLOT_INVALID',
    'VEYRA_BROWSER_CURSOR_INVALID',
    'VEYRA_BROWSER_CONTEXT_OVERRIDE_BLOCKED',
    'VEYRA_BROWSER_ENGINE_API_REQUIRED',
    'VEYRA_BROWSER_PRODUCTION_LOCK_REQUIRED',
    'VEYRA_BROWSER_START_CONTEXT_REQUIRED',
    'VEYRA_BROWSER_LOCATION_REQUIRED',
    'VEYRA_BROWSER_POLL_INTERVAL_INVALID',
    'VEYRA_BROWSER_TIMERS_REQUIRED',
    'VEYRA_BROWSER_CLOCK_REQUIRED',
    'VEYRA_BROWSER_LEGALITY_PROVIDER_INVALID',
    'VEYRA_BROWSER_TRANSPORT_DIAGNOSTICS_REQUIRED',
    'GAME_CLIENT_ENGINE_NATIVE_ROSTER_REQUIRED',
    'GAME_CLIENT_ENGINE_ACTOR_MAPPING_MISMATCH',
    'GAME_CLIENT_ENGINE_ROSTER_COVERAGE_INCOMPLETE',
    'GAME_CLIENT_ENGINE_ACTOR_STATE_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_UNIT_NOT_IN_LIVE_STATE',
    'GAME_CLIENT_ENGINE_NATIVE_UNIT_STATE_MISMATCH',
    'GAME_CLIENT_ENGINE_NATIVE_CLASS_MISMATCH',
    'GAME_CLIENT_ENGINE_NO_LEGAL_ACTIONS',
    'GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',
    'GAME_CLIENT_ENGINE_DECISION_CHOICE_REQUIRED',
    'GAME_CLIENT_ENGINE_CHOSEN_ACTION_NOT_IN_VERIFIED_WORLD_SET',
    'GAME_CLIENT_HYPOTHESIS_WORLD_INVENTORY_MISMATCH',
    'LIVE_HYPOTHESIS_SCENARIO_COVERAGE_INCOMPLETE',
    'LIVE_HYPOTHESIS_ACTOR_IDENTITY_MISMATCH',
    'LIVE_HYPOTHESIS_CANDIDATE_ACTOR_MISMATCH',
    'LIVE_HYPOTHESIS_DUPLICATE_WORLD_CANDIDATE',
    'LIVE_HYPOTHESIS_SCORE_ASYNC_UNSUPPORTED',
    'LIVE_HYPOTHESIS_SCORE_COVERAGE_INCOMPLETE',
    'LIVE_HYPOTHESIS_SCORE_ROW_MALFORMED',
    'LIVE_HYPOTHESIS_SCORE_CONTRACT_MISMATCH',
    'LIVE_HYPOTHESIS_SCORE_VALUE_INVALID',
    'GAME_CLIENT_ACTION_LOG_CURSOR_REQUIRED',
    'GAME_CLIENT_ACTION_REQUEST_TIMEOUT',
    'VEYRA_BROWSER_STATE_RESPONSE_UNVERIFIABLE',
    'R385_AVAILABILITY_REQUEST_INVALID',
    'R423_TARGET_CALLBACK_BINDING_MISSING',
    'R423_NATIVE_ID_BRIDGE_MISSING',
    'R423_TARGET_DECISION_BINDING_MISMATCH',
    'R423_TARGET_DESCRIPTOR_MISSING',
    'R423_TARGET_DESCRIPTOR_IDENTITY_MISMATCH',
    'R423_TARGET_CLIENT_ROSTER_DUPLICATE',
    'R423_TARGET_NATIVE_ROSTER_INCOMPLETE',
    'R423_TARGET_NATIVE_ROSTER_MISMATCH',
    'R445_ACTION_ENVELOPE_CALLBACK_BINDING_MISSING',
    'DETERMINISTIC_INPUT_INCOMPLETE',
    'STRATEGY_CHAOS_MARK_STATE_INVALID',
    'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  ]);

  function safeRuntimeErrorCode(value) {
    return typeof value === 'string' && hostSetHas(SAFE_RUNTIME_ERROR_CODES, value)
      ? value : 'VEYRA_BROWSER_RUNTIME_ERROR';
  }

  const TURN_REASON_CODES = hostCreateSet([
    'match_ended', 'match_end_state_unavailable', 'viewer_not_in_match',
    'viewer_match_membership_state_unavailable', 'account_identity_mismatch',
    'not_viewer_user_turn_strict_identity', 'turn_roster_user_identity_mismatch', 'turn_side_mismatch',
    'turn_key_roster_membership_missing_or_ambiguous', 'turn_key_side_mismatch',
    'viewer_not_alive', 'viewer_alive_state_unavailable', 'not_match_leader',
    'match_leader_status_unavailable', 'turn_number_changed'
  ]);
  const PARTY_LEADERSHIP_CODES = hostCreateSet([
    'not_required_1v1', 'verified_match_leader', 'not_match_leader',
    'match_leader_status_unavailable'
  ]);

  function summarizeReconciliation(value) {
    return HOST_OBJECT_FREEZE({
      status: safeDiagnosticCode(value?.status),
      currentTurnNo: hostNumberIsSafeInteger(value?.currentTurnNo) ? value.currentTurnNo : null,
      accepted: value?.accepted === true,
      reconciled: value?.reconciled === true
    });
  }

  const TURN_CYCLE_CLASSIFICATIONS = HOST_OBJECT_FREEZE([
    'owner_unresolved',
    'owner_actor_mismatch',
    'owner_action_actor_unresolved',
    'timeout_ai_multiple_actions_observed',
    'multiple_actions_observed',
    'timeout_ai_action_observed',
    'action_observed',
    'explicit_skip_observed',
    'timeout_no_action_observed',
    'no_action_observed'
  ]);
  const TURN_CYCLE_STATUSES = hostCreateSet([
    'accepted', 'exact_replay_idempotent', 'rejected_observation_only', 'not_attempted'
  ]);
  const RESPONSE_EVENT_CURSOR_STATUSES = hostCreateSet([
    'contiguous_response_batch_only',
    'response_batch_has_cursor_gaps'
  ]);
  const TURN_CYCLE_ERROR_PHASES = hostCreateSet([
    'r248_frame', 'r246_ledger', 'r439_turn_cycle',
    'observation_callback', 'observation_callback_async'
  ]);

  // R439 keeps identity-bearing owner/action rows internally. The browser only
  // publishes bounded counts and fixed classifications; names, IDs, skills,
  // log ranges, raw text and the underlying observation payload never escape.
  function summarizeTurnCycleObservation(observation) {
    const cycle = observation?.turnCycleObservation;
    const ledger = cycle?.ledger;
    if (!cycle || typeof cycle !== 'object' || !ledger || typeof ledger !== 'object') return null;
    const ownerTurns = hostArrayIsArray(ledger.ownerTurns) ? ledger.ownerTurns : [];
    const classificationCounts = makeClassificationCounts(TURN_CYCLE_CLASSIFICATIONS);
    let actionCount = 0;
    let timeoutMarkerCount = 0;
    let explicitSkipCount = 0;
    for (let turnIndex = 0; turnIndex < ownerTurns.length; turnIndex += 1) {
      const turn = ownerTurns[turnIndex];
      if (hostHasOwn(classificationCounts, turn?.classification)) {
        classificationCounts[turn.classification] += 1;
      }
      actionCount += hostArrayIsArray(turn?.actions) ? turn.actions.length : 0;
      timeoutMarkerCount += hostArrayIsArray(turn?.timeoutObservations) ? turn.timeoutObservations.length : 0;
      explicitSkipCount += hostArrayIsArray(turn?.skipObservations)
        ? countExplicitSkips(turn?.skipObservations) : 0;
    }
    const cycleCount = hostArrayIsArray(ledger.observedOrderCycles) ? ledger.observedOrderCycles.length : 0;
    const unassignedEventCount = hostNumberIsSafeInteger(ledger.counts?.unassignedEvents)
      && ledger.counts.unassignedEvents >= 0 ? ledger.counts.unassignedEvents : null;
    return HOST_OBJECT_FREEZE({
      status: hostSetHas(TURN_CYCLE_STATUSES, cycle.status) ? cycle.status : 'not_observed',
      accepted: cycle.accepted === true,
      observedOwnerTurnCount: ownerTurns.length,
      actionCount,
      timeoutMarkerCount,
      explicitSkipCount,
      unassignedEventCount,
      observedOrderCycleCount: cycleCount,
      classificationCounts: HOST_OBJECT_FREEZE(classificationCounts),
      historyBeginsAtLogZero: ledger.historyBeginsAtLogZero === true,
      fullMatchHistoryCertified: false,
      observationOnly: true,
      extraNetworkRequests: 0,
      strategicDecisionAuthorized: false,
      schedulerOrderCertified: false,
      blankRotationInferred: false,
      rotationPredictionAuthorized: false,
      futureOpponentActionPredictionAuthorized: false,
      serverLegalActionsEstablished: false,
      trainingEligible: false,
      realMatchQualified: false
    });
  }

  // R246/R248 event evidence is reduced again at the browser boundary. Keep
  // roster joins and event identities private: publish only bounded counts and
  // fixed readiness flags, never match/log IDs, actor refs, skills or raw text.
  function summarizeResponseEventSequence(observation) {
    const frame = ownDataValue(observation, 'frame');
    const evidence = ownDataValue(frame, 'eventEvidence');
    const sequence = ownDataValue(evidence, 'responseEventSequence');
    if (!sequence || typeof sequence !== 'object' || hostArrayIsArray(sequence)
        || ownDataValue(sequence, 'schema') !== 'veyra.live_response_event_sequence.r246.v1'
        || ownDataValue(sequence, 'source') !== 'pvp_battle_state.php'
        || ownDataValue(sequence, 'sourcePath') !== 'new_logs') return null;

    const sourceResponse = ownDataValue(sequence, 'sourceResponse');
    const responseCursor = ownDataValue(sequence, 'responseCursor');
    const ordering = ownDataValue(sequence, 'ordering');
    const decisionCursor = ownDataValue(sequence, 'decisionCursor');
    const readiness = ownDataValue(sequence, 'readiness');
    const sourceMatchId = ownDataValue(sourceResponse, 'matchId');
    const sourceTurnNo = ownDataValue(sourceResponse, 'turnNo');
    const sourceLastLogId = ownDataValue(sourceResponse, 'lastLogId');
    const frameMatchId = ownDataValue(frame, 'matchId');
    const pinnedMatchId = pinned ? ownDataValue(pinned, 'matchId') : null;
    const frameCurrentObservation = ownDataValue(frame, 'currentObservation');
    const frameTurnNo = ownDataValue(frameCurrentObservation, 'turnNo');
    const frameLastLogId = ownDataValue(frameCurrentObservation, 'lastLogId');
    const sinceLogId = ownDataValue(responseCursor, 'sinceLogId');
    const cursorLastLogId = ownDataValue(responseCursor, 'lastLogId');
    const cursorStatus = ownDataValue(responseCursor, 'status');
    const events = ownDataValue(sequence, 'events');
    const eventCount = hostArrayIsArray(events)
      ? boundedDiagnosticInteger(ownDataValue(events, 'length'), 0, 100000) : null;

    const matchIdValid = (typeof sourceMatchId === 'string' && sourceMatchId.length > 0)
      || (hostNumberIsSafeInteger(sourceMatchId) && sourceMatchId >= 1);
    const frameMatchIdValid = (typeof frameMatchId === 'string' && frameMatchId.length > 0)
      || (hostNumberIsSafeInteger(frameMatchId) && frameMatchId >= 1);
    const pinnedMatchIdValid = (typeof pinnedMatchId === 'string' && pinnedMatchId.length > 0)
      || (hostNumberIsSafeInteger(pinnedMatchId) && pinnedMatchId >= 1);
    const samePinnedMatch = matchIdValid && frameMatchIdValid && pinnedMatchIdValid
      && HOST_STRING(sourceMatchId) === HOST_STRING(frameMatchId)
      && HOST_STRING(sourceMatchId) === HOST_STRING(pinnedMatchId);
    if (ownDataValue(sourceResponse, 'identityKnownness') !== 'same_exact_response_as_r244_snapshot'
        || !samePinnedMatch
        || !hostNumberIsSafeInteger(sourceTurnNo) || sourceTurnNo < 0
        || frameTurnNo !== sourceTurnNo
        || !hostNumberIsSafeInteger(sourceLastLogId) || sourceLastLogId < 0
        || frameLastLogId !== sourceLastLogId
        || !hostNumberIsSafeInteger(sinceLogId) || sinceLogId < 0
        || cursorLastLogId !== sourceLastLogId
        || !hostSetHas(RESPONSE_EVENT_CURSOR_STATUSES, cursorStatus)
        || ownDataValue(responseCursor, 'assessed') !== true
        || ownDataValue(ordering, 'ordinalField') !== 'responseOrdinal'
        || ownDataValue(ordering, 'ordinalBase') !== 0
        || ownDataValue(ordering, 'ordinalSource') !== 'new_logs_array_position'
        || ownDataValue(ordering, 'actionChronologyAuthenticated') !== false
        || ownDataValue(decisionCursor, 'turnNo') !== sourceTurnNo
        || ownDataValue(decisionCursor, 'actionIndex') !== null
        || ownDataValue(decisionCursor, 'eventOrder') !== null
        || ownDataValue(readiness, 'decisionPointReady') !== false
        || ownDataValue(readiness, 'wprReady') !== false
        || ownDataValue(readiness, 'likelihoodsAssigned') !== false
        || eventCount === null
        || ownDataValue(ownDataValue(sequence, 'coverage'), 'eventCount') !== eventCount) return null;

    let supportedEventKindCount = 0;
    let unrecognizedEventKindCount = 0;
    let unresolvedEventKindCount = 0;
    let actorRosterBoundCount = 0;
    let actorIdentityUnresolvedCount = 0;
    let targetRosterBoundCount = 0;
    let targetIdentityUnresolvedCount = 0;
    let previousLogId = sinceLogId;
    for (let index = 0; index < eventCount; index += 1) {
      const event = ownDataValue(events, HOST_STRING(index));
      if (!event || typeof event !== 'object' || hostArrayIsArray(event)
          || ownDataValue(event, 'responseOrdinal') !== index
          || ownDataValue(event, 'actionIndex') !== null
          || ownDataValue(event, 'eventOrder') !== null
          || ownDataValue(event, 'decisionEligible') !== false) return null;
      const logId = ownDataValue(event, 'logId');
      if (!hostNumberIsSafeInteger(logId) || logId < 1 || logId > sourceLastLogId
          || (previousLogId !== null && logId <= previousLogId)) return null;
      previousLogId = logId;

      const kindKnownness = ownDataValue(event, 'eventKindKnownness');
      if (kindKnownness === 'observed_supported_kind') supportedEventKindCount += 1;
      else if (kindKnownness === 'observed_unrecognized_kind') unrecognizedEventKindCount += 1;
      else if (kindKnownness === 'untyped_or_no_details'
          || kindKnownness === 'details_present_kind_absent'
          || kindKnownness === 'details_kind_accessor_unread'
          || kindKnownness === 'observed_explicit_null'
          || kindKnownness === 'observed_explicit_undefined') unresolvedEventKindCount += 1;
      else return null;

      const actorRef = ownDataValue(event, 'actorRef');
      const actorKnownness = ownDataValue(event, 'actorIdentityKnownness');
      if (actorKnownness === 'observed_same_response_roster_identity'
          && typeof actorRef === 'string' && actorRef.length > 0) actorRosterBoundCount += 1;
      else if (actorRef === null && actorKnownness !== 'observed_same_response_roster_identity') {
        actorIdentityUnresolvedCount += 1;
      } else return null;

      const targetRef = ownDataValue(event, 'targetRef');
      const targetKnownness = ownDataValue(event, 'targetIdentityKnownness');
      if (targetKnownness === 'observed_same_response_roster_identity'
          && typeof targetRef === 'string' && targetRef.length > 0) targetRosterBoundCount += 1;
      else if (targetRef === null && targetKnownness !== 'observed_same_response_roster_identity') {
        targetIdentityUnresolvedCount += 1;
      } else return null;
    }

    return HOST_OBJECT_FREEZE({
      status: 'observed',
      sameResponseBound: true,
      responseCursorStatus: cursorStatus,
      eventCount,
      supportedEventKindCount,
      unrecognizedEventKindCount,
      unresolvedEventKindCount,
      actorRosterBoundCount,
      actorIdentityUnresolvedCount,
      targetRosterBoundCount,
      targetIdentityUnresolvedCount,
      actionChronologyAuthenticated: false,
      decisionPointReady: false,
      wprReady: false,
      likelihoodsAssigned: false,
      observationOnly: true,
      extraNetworkRequests: 0,
      strategicDecisionAuthorized: false,
      fullMatchHistoryCertified: false,
      trainingEligible: false,
      realMatchQualified: false
    });
  }

  function summarizeTurnCycleObservationError(value) {
    return HOST_OBJECT_FREEZE({
      status: 'rejected_observation_only',
      phase: hostSetHas(TURN_CYCLE_ERROR_PHASES, value?.phase) ? value.phase : 'not_observed',
      requestSent: false
    });
  }

  let agent = null;
  let pinned = null;
  let running = false;
  let activeKillSwitch = null;
  let lastKillSwitchEngaged = null;
  // A new session gets a distinct token so an older async provider cannot
  // resume work after Stop or become active again after a quick restart.
  let sessionGeneration = 0;
  let lastResult = null;
  let lastError = null;
  let pollCount = 0;
  let stateReadReconnectAttempts = 0;
  let stateReadNextRetryDelayMs = null;
  let lastStateReadAtMs = null;
  let lastStateReadTurnNo = null;
  let lastResultStateReadAtMs = null;
  let lastResultBaseSourceStatus = null;
  let lastResultFreshnessInvalidatedStatus = null;
  let lastReconciliation = null;
  let lastTurnCycleObservation = null;
  let lastTurnCycleObservationError = null;
  let lastResponseEventSequence = null;

  function engageActiveKillSwitch(reason) {
    const control = activeKillSwitch;
    activeKillSwitch = null;
    if (!control) return false;
    try {
      const snapshot = control.engage(reason);
      lastKillSwitchEngaged = snapshot?.engaged === true;
      return lastKillSwitchEngaged;
    } catch (error) {
      lastKillSwitchEngaged = false;
      reportError(error);
      return false;
    }
  }


  function summarizeCandidateSetCoverage(value, legalActionCount) {
    if (!value || typeof value !== 'object' || hostArrayIsArray(value)
        || (value.status !== 'complete_for_current_viewer_inventory'
          && value.status !== 'complete_for_current_viewer_inventory_no_candidates')
        || value.scope !== 'same_response_me_skills_inventory') return null;
    const fields = [
      'inventorySkillCount', 'legalSkillCount', 'excludedSkillCount',
      'legalActionCount', 'evaluatedTargetEntries', 'eligibleTargetEntries', 'excludedTargetEntries'
    ];
    const noLegalCandidates = value.status === 'complete_for_current_viewer_inventory_no_candidates';
    if (hasInvalidNonnegativeIntegerFields(fields, value)
        || value.inventorySkillCount < 1
        || value.legalSkillCount + value.excludedSkillCount !== value.inventorySkillCount
        || value.legalActionCount !== legalActionCount
        || value.eligibleTargetEntries + value.excludedTargetEntries !== value.evaluatedTargetEntries) {
      return null;
    }
    if (noLegalCandidates) {
      // The maintained provider has a distinct complete receipt for an
      // inventory whose every skill is excluded. Preserve that evidence rather
      // than degrading a proven empty set to "completeness unverified".
      if (value.legalSkillCount !== 0
          || value.excludedSkillCount !== value.inventorySkillCount
          || value.legalActionCount !== 0
          || value.evaluatedTargetEntries !== 0
          || value.eligibleTargetEntries !== 0
          || value.excludedTargetEntries !== 0) return null;
    } else if (value.legalSkillCount < 1 || value.legalActionCount < 1) {
      return null;
    }
    return HOST_OBJECT_FREEZE({
      status: value.status,
      scope: value.scope,
      inventorySkillCount: value.inventorySkillCount,
      legalSkillCount: value.legalSkillCount,
      excludedSkillCount: value.excludedSkillCount,
      legalActionCount: value.legalActionCount,
      evaluatedTargetEntries: value.evaluatedTargetEntries,
      eligibleTargetEntries: value.eligibleTargetEntries,
      excludedTargetEntries: value.excludedTargetEntries
    });
  }

  const HYPOTHESIS_DISPLAY_GATE_NAMES = HOST_OBJECT_FREEZE([
    'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
    'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
  ]);

  function summarizeHypothesisReadinessGates(raw) {
    if (!raw || typeof raw !== 'object' || isDiagnosticArray(raw)) return null;
    const gates = {};
    let observedCount = 0;
    let hasBlocked = false;
    let hasUnknown = false;
    for (let index = 0; index < HYPOTHESIS_DISPLAY_GATE_NAMES.length; index += 1) {
      const name = HYPOTHESIS_DISPLAY_GATE_NAMES[index];
      const status = ownDataValue(ownDataValue(raw, name), 'status');
      if (status !== 'satisfied' && status !== 'blocked'
          && status !== 'not_applicable' && status !== 'unknown') continue;
      gates[name] = status;
      observedCount += 1;
      if (status === 'blocked') hasBlocked = true;
      if (status === 'unknown') hasUnknown = true;
    }
    if (observedCount === 0) return null;
    return HOST_OBJECT_FREEZE({
      status: hasBlocked ? 'blocked' : hasUnknown ? 'unknown'
        : observedCount === HYPOTHESIS_DISPLAY_GATE_NAMES.length ? 'ready' : 'incomplete',
      observedCount,
      gates: HOST_OBJECT_FREEZE(gates)
    });
  }

  // The browser status path intentionally never exports private skill names,
  // actor/target IDs, request IDs, hypothesis IDs or evidence references.
  function summarizeCurrentViewerDescriptorField(raw, valueKind) {
    if (!raw || typeof raw !== 'object' || isDiagnosticArray(raw)) {
      return HOST_OBJECT_FREEZE({ status: 'unavailable', value: null });
    }
    const status = ownDataValue(raw, 'status');
    const value = ownDataValue(raw, 'value');
    const rawSourceState = ownDataValue(raw, 'sourceState');
    let sourceState = null;
    for (let index = 0; index < CURRENT_VIEWER_DESCRIPTOR_SOURCE_STATES.length; index += 1) {
      if (CURRENT_VIEWER_DESCRIPTOR_SOURCE_STATES[index] === rawSourceState) {
        sourceState = rawSourceState;
        break;
      }
    }
    const projected = (nextStatus, nextValue) => {
      const result = { status: nextStatus, value: nextValue };
      if (sourceState !== null) result.sourceState = sourceState;
      return HOST_OBJECT_FREEZE(result);
    };
    if (status === 'observed') {
      if (valueKind === 'boolean' && typeof value === 'boolean') return projected(status, value);
      if (valueKind === 'number' && hostNumberIsFinite(value)
          && value >= 0 && value <= 100000) return projected(status, value);
      return projected('invalid_value', null);
    }
    if (status === 'absent' || status === 'present_without_value'
        || status === 'multiple_aliases' || status === 'invalid_value'
        || status === 'inherited' || status === 'invalid_source_state') {
      return projected(status, null);
    }
    return projected('unavailable', null);
  }

  function summarizeCurrentViewerDescriptorObservation(raw) {
    if (!raw || typeof raw !== 'object' || isDiagnosticArray(raw)
        || ownDataValue(raw, 'source') !== 'same_response_current_viewer_me_skills'
        || ownDataValue(raw, 'authority') !== 'observational_only_not_legality') return null;
    return HOST_OBJECT_FREEZE({
      source: 'same_response_current_viewer_me_skills',
      authority: 'observational_only_not_legality',
      cooldownRemaining: summarizeCurrentViewerDescriptorField(
        ownDataValue(raw, 'cooldownRemaining'), 'number'),
      chargesRemaining: summarizeCurrentViewerDescriptorField(
        ownDataValue(raw, 'chargesRemaining'), 'number'),
      available: summarizeCurrentViewerDescriptorField(
        ownDataValue(raw, 'available'), 'boolean')
    });
  }

  function summarizeHypothesisCandidatePresentation(raw) {
    if (!raw || typeof raw !== 'object' || isDiagnosticArray(raw)) return null;
    const rawActionType = ownDataValue(raw, 'actionType');
    const rawSkillKind = ownDataValue(raw, 'skillKind');
    const rawTargetBinding = ownDataValue(raw, 'targetBinding');
    const rawCostEvidence = ownDataValue(raw, 'tokenCostEvidence');
    const rawReadinessStatus = ownDataValue(raw, 'readinessStatus');
    const currentViewerDescriptorObservation = summarizeCurrentViewerDescriptorObservation(
      ownDataValue(raw, 'currentViewerDescriptorObservation'));
    const rawGates = ownDataValue(raw, 'readinessGates');
    const readinessGates = {};
    let observedGateCount = 0;
    let hasBlockedGate = false;
    let hasUnknownGate = false;
    for (let index = 0; index < HYPOTHESIS_DISPLAY_GATE_NAMES.length; index += 1) {
      const name = HYPOTHESIS_DISPLAY_GATE_NAMES[index];
      const status = ownDataValue(rawGates, name);
      if (status !== 'satisfied' && status !== 'blocked'
          && status !== 'not_applicable' && status !== 'unknown') continue;
      readinessGates[name] = status;
      observedGateCount += 1;
      if (status === 'blocked') hasBlockedGate = true;
      if (status === 'unknown') hasUnknownGate = true;
    }
    const summarizedReadinessStatus = hasBlockedGate ? 'blocked'
      : hasUnknownGate ? 'unknown'
        : observedGateCount === HYPOTHESIS_DISPLAY_GATE_NAMES.length ? 'ready'
          : observedGateCount > 0 ? 'incomplete' : 'not_observed';
    return HOST_OBJECT_FREEZE({
      actionType: rawActionType === 'skill' || rawActionType === 'other' ? rawActionType : 'not_observed',
      skillKind: rawSkillKind === 'atk' || rawSkillKind === 'heal'
          || rawSkillKind === 'revive' || rawSkillKind === 'support'
        ? rawSkillKind : 'unknown',
      targetCount: boundedDiagnosticInteger(ownDataValue(raw, 'targetCount'), 0, 512),
      targetBinding: rawTargetBinding === 'single_target' || rawTargetBinding === 'multiple_targets'
          || rawTargetBinding === 'count_only' || rawTargetBinding === 'none'
        ? rawTargetBinding : 'not_observed',
      tokenCost: boundedDiagnosticInteger(ownDataValue(raw, 'tokenCost'), 0, 100000),
      tokenCostEvidence: rawCostEvidence === 'canonical_fixed_game_rule'
        ? 'canonical_fixed_game_rule' : 'not_observed',
      readinessStatus: rawReadinessStatus === 'ready' || rawReadinessStatus === 'blocked'
          || rawReadinessStatus === 'unknown' || rawReadinessStatus === 'incomplete'
        ? rawReadinessStatus : summarizedReadinessStatus,
      readinessGates: HOST_OBJECT_FREEZE(readinessGates),
      ...(currentViewerDescriptorObservation
        ? { currentViewerDescriptorObservation } : {})
    });
  }

  function summarizeHypothesisWorld(raw) {
    if (!raw || typeof raw !== 'object' || isDiagnosticArray(raw)) return null;
    const candidate = ownDataValue(raw, 'candidateDisposition');
    const rawTargetDisposition = ownDataValue(candidate, 'targetDisposition');
    const rawAssumptions = ownDataValue(candidate, 'hypothesisAssumptions');
    const assumptionsLength = boundedDiagnosticArrayLength(rawAssumptions, 8);
    const assumptions = [];
    if (assumptionsLength !== null) {
      for (let index = 0; index < Math.min(assumptionsLength, 3); index += 1) {
        const assumption = ownDataValue(ownDataValue(rawAssumptions, HOST_STRING(index)), 'assumption');
        const evidenceClass = ownDataValue(ownDataValue(rawAssumptions, HOST_STRING(index)), 'evidenceClass');
        if (typeof assumption !== 'string') continue;
        assumptions.push(HOST_OBJECT_FREEZE({
          assumption: hostApply(HOST_STRING_SLICE, assumption, [0, 240]),
          evidenceClass: evidenceClass === 'observed_context'
              || evidenceClass === 'cross_source_inference'
              || evidenceClass === 'simulator_assumption'
            ? evidenceClass : 'unavailable'
        }));
      }
    }
    const origin = ownDataValue(candidate, 'candidateOrigin');
    const legality = ownDataValue(candidate, 'legalityStatus');
    const targetStatus = ownDataValue(rawTargetDisposition, 'status');
    const disposition = HOST_OBJECT_FREEZE({
      status: safeDiagnosticCode(ownDataValue(candidate, 'status'), 'not_observed'),
      candidateOrigin: origin === 'baseline_current_viewer_candidate'
          || origin === 'hypothesis_modified_candidate'
          || origin === 'hypothesis_generated_candidate'
          || origin === 'unattributed_per_world_provider_candidate'
        ? origin : 'not_observed',
      candidateDerivedFromHypothesis: ownDataValue(candidate, 'candidateDerivedFromHypothesis') === true,
      legalityStatus: legality === 'verified_current_viewer_provider'
          || legality === 'conditional_inferred_hypothesis_candidate'
          || legality === 'not_available_in_world'
          || legality === 'unattributed_per_world_provider_candidate'
        ? legality : 'not_observed',
      skillStatus: safeDiagnosticCode(ownDataValue(candidate, 'skillStatus'), 'not_observed'),
      targetStatus: targetStatus === 'eligible' || targetStatus === 'excluded'
          || targetStatus === 'not_materialized'
        ? targetStatus : 'not_observed',
      readinessGates: summarizeHypothesisReadinessGates(ownDataValue(candidate, 'availabilityGates'))?.gates
        ?? HOST_OBJECT_FREEZE({}),
      hypothesisAssumptions: HOST_OBJECT_FREEZE(assumptions)
    });
    const worldStatus = ownDataValue(raw, 'status');
    const presentation = summarizeHypothesisCandidatePresentation(
      ownDataValue(raw, 'candidatePresentation'));
    return HOST_OBJECT_FREEZE({
      worldIndex: boundedDiagnosticInteger(ownDataValue(raw, 'worldIndex'), 0, 255),
      status: worldStatus === 'available' || worldStatus === 'not_available'
          || worldStatus === 'outcome_unresolved'
        ? worldStatus : 'not_observed',
      reasonCode: safeDiagnosticCode(ownDataValue(raw, 'reasonCode'), 'not_observed'),
      ...(presentation ? { candidatePresentation: presentation } : {}),
      candidateDisposition: disposition
    });
  }

  function summarizeHypothesisCandidate(raw) {
    if (!raw || typeof raw !== 'object' || isDiagnosticArray(raw)) return null;
    const candidateHandle = ownDataValue(raw, 'candidateHandle');
    const scoreRange = ownDataValue(raw, 'scoreRange');
    const rankRange = ownDataValue(raw, 'rankRange');
    const outcomeUnresolved = ownDataValue(raw, 'status') === 'outcome_unresolved';
    const rawStatus = ownDataValue(raw, 'status');
    const rawAvailability = ownDataValue(raw, 'availability');
    const presentWorldCount = boundedDiagnosticInteger(
      ownDataValue(rawAvailability, 'presentWorldCount'), 0, 512);
    const totalWorldCount = boundedDiagnosticInteger(
      ownDataValue(rawAvailability, 'totalWorldCount'), 0, 512);
    const summary = {
      candidateHandle: typeof candidateHandle === 'string'
          && hostRegExpTest(/^candidate:[0-9]+$/, candidateHandle)
        ? candidateHandle : null,
      ...(rawStatus === 'ranked' || rawStatus === 'conditionally_available_or_unscored'
          || rawStatus === 'outcome_unresolved' ? { status: rawStatus } : {}),
      ...(presentWorldCount !== null && totalWorldCount !== null
          && presentWorldCount <= totalWorldCount
        ? { availability: HOST_OBJECT_FREEZE({ presentWorldCount, totalWorldCount }) } : {}),
      scoreRange: !outcomeUnresolved && scoreRange
          && hostNumberIsFinite(ownDataValue(scoreRange, 'min'))
          && hostNumberIsFinite(ownDataValue(scoreRange, 'max'))
        ? HOST_OBJECT_FREEZE({
          min: ownDataValue(scoreRange, 'min'), max: ownDataValue(scoreRange, 'max')
        }) : null,
      rankRange: !outcomeUnresolved && rankRange
          && hostNumberIsSafeInteger(ownDataValue(rankRange, 'best'))
          && hostNumberIsSafeInteger(ownDataValue(rankRange, 'worst'))
        ? HOST_OBJECT_FREEZE({
          best: ownDataValue(rankRange, 'best'), worst: ownDataValue(rankRange, 'worst')
        }) : null
    };
    const rawWorlds = ownDataValue(raw, 'availabilityByWorld');
    const worldCount = boundedDiagnosticArrayLength(rawWorlds, 256);
    if (worldCount !== null) {
      const worlds = [];
      for (let index = 0; index < Math.min(worldCount, 16); index += 1) {
        const world = summarizeHypothesisWorld(ownDataValue(rawWorlds, HOST_STRING(index)));
        if (world) worlds.push(world);
      }
      summary.availabilityByWorldCount = worldCount;
      summary.availabilityByWorld = HOST_OBJECT_FREEZE(worlds);
    }
    return HOST_OBJECT_FREEZE(summary);
  }

  function summarizeCurrentViewerReadinessRankings(raw, rawHypothesis, sourceBindingStatus) {
    if (!raw || typeof raw !== 'object' || isDiagnosticArray(raw)) return null;
    const schema = ownDataValue(raw, 'schema');
    const source = ownDataValue(raw, 'source');
    const authority = ownDataValue(raw, 'authority');
    if (schema !== 'veyra.strategic_current_viewer_readiness_hypothesis_rankings.v2'
        || source !== 'same-response pvp_battle_state.php me.skills; viewer-private current actor only'
        || authority !== 'observational_only_not_legality'
        || ownDataValue(raw, 'probabilitiesAssigned') !== false
        || ownDataValue(raw, 'liveSubmissionAuthorized') !== false) return null;

    const candidateRows = ownDataValue(rawHypothesis, 'rankedCandidates');
    const candidateLength = boundedDiagnosticArrayLength(candidateRows, 1000000);
    const rawCandidateIndexMap = HOST_OBJECT_CREATE(null);
    const rawCandidateIndexCounts = HOST_OBJECT_CREATE(null);
    let candidateOrdinalMappingComplete = candidateLength !== null;
    if (candidateLength !== null) {
      for (let index = 0; index < candidateLength; index += 1) {
        const candidate = ownDataValue(candidateRows, HOST_STRING(index));
        const handle = ownDataValue(candidate, 'candidateHandle');
        const candidateIndex = boundedDiagnosticInteger(
          ownDataValue(candidate, 'inputOrder'), 0, 999999);
        if (typeof handle !== 'string'
            || !hostRegExpTest(/^candidate:(0|[1-9][0-9]*)$/, handle)
            || candidateIndex === null || candidateIndex >= candidateLength) {
          candidateOrdinalMappingComplete = false;
          continue;
        }

        // Hypothesis rows are score-sorted, whereas inputOrder is the stable
        // ordinal of this candidate in the source current-response union.
        // Never substitute the sorted row's array position for that identity.
        const priorHandle = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(rawCandidateIndexMap, handle);
        if (priorHandle) candidateOrdinalMappingComplete = false;
        HOST_OBJECT_DEFINE_PROPERTY(rawCandidateIndexMap, handle, {
          value: priorHandle ? null : candidateIndex,
          enumerable: true, configurable: true, writable: true
        });

        const ordinalKey = HOST_STRING(candidateIndex);
        const priorCount = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(rawCandidateIndexCounts, ordinalKey);
        const previousCount = priorCount
          && HOST_REFLECT_APPLY(HOST_OBJECT_HAS_OWN, priorCount, ['value'])
          && hostNumberIsSafeInteger(priorCount.value) ? priorCount.value : 0;
        if (previousCount > 0) candidateOrdinalMappingComplete = false;
        HOST_OBJECT_DEFINE_PROPERTY(rawCandidateIndexCounts, ordinalKey, {
          value: previousCount + 1,
          enumerable: true, configurable: true, writable: true
        });
      }
    }
    const mapHandle = handle => {
      if (typeof handle !== 'string' || !hostRegExpTest(/^candidate:(0|[1-9][0-9]*)$/, handle)
          || candidateLength === null) {
        candidateOrdinalMappingComplete = false;
        return null;
      }
      const descriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(rawCandidateIndexMap, handle);
      if (!descriptor || !HOST_REFLECT_APPLY(HOST_OBJECT_HAS_OWN, descriptor, ['value'])
          || !hostNumberIsSafeInteger(descriptor.value)) {
        candidateOrdinalMappingComplete = false;
        return null;
      }
      const countDescriptor = HOST_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        rawCandidateIndexCounts, HOST_STRING(descriptor.value));
      if (!countDescriptor || !HOST_REFLECT_APPLY(HOST_OBJECT_HAS_OWN, countDescriptor, ['value'])
          || countDescriptor.value !== 1) {
        candidateOrdinalMappingComplete = false;
        return null;
      }
      return descriptor.value;
    };

    const profileIds = [
      'descriptor_ignored', 'positive_cooldown_blocks', 'zero_charges_blocks',
      'explicit_unavailable_blocks', 'any_observed_block'
    ];
    const profileStatuses = [
      'unique_best_under_interpretation', 'withheld_incomplete_readiness_evidence',
      'withheld_incomplete_candidate_coverage', 'withheld_all_candidates_blocked',
      'withheld_no_robust_scored_candidates', 'withheld_readiness_tie'
    ];
    const rawProfiles = ownDataValue(raw, 'readinessRankings');
    const profileCount = boundedDiagnosticArrayLength(rawProfiles, 5);
    const readinessRankings = [];
    const seenProfiles = HOST_OBJECT_CREATE(null);
    if (profileCount !== null && sourceBindingStatus === 'same_response_bound') {
      for (let profileIndex = 0; profileIndex < profileCount; profileIndex += 1) {
        const profile = ownDataValue(rawProfiles, HOST_STRING(profileIndex));
        const id = ownDataValue(profile, 'id');
        if (typeof id !== 'string' || !HOST_REFLECT_APPLY(HOST_ARRAY_INCLUDES, profileIds, [id])
            || HOST_REFLECT_APPLY(HOST_OBJECT_HAS_OWN, seenProfiles, [id])) continue;
        HOST_OBJECT_DEFINE_PROPERTY(seenProfiles, id, {
          value: true, enumerable: true, configurable: false, writable: false
        });
        const status = ownDataValue(profile, 'status');
        const rawCandidateRankings = ownDataValue(profile, 'candidateRankings');
        const rankingCount = boundedDiagnosticArrayLength(rawCandidateRankings, 1000000);
        const candidateRankings = [];
        if (rankingCount !== null && sourceBindingStatus === 'same_response_bound') {
          for (let rankIndex = 0; rankIndex < Math.min(rankingCount, 10); rankIndex += 1) {
            const row = ownDataValue(rawCandidateRankings, HOST_STRING(rankIndex));
            const candidateIndex = boundedDiagnosticInteger(
              ownDataValue(row, 'candidateIndex'), 0, 999999);
            const rank = boundedDiagnosticInteger(ownDataValue(row, 'rank'), 1, 10000);
            const score = ownDataValue(row, 'worstCaseScore');
            const handle = ownDataValue(row, 'candidateHandle');
            if (candidateIndex === null || mapHandle(handle) !== candidateIndex
                || rank === null || !hostNumberIsFinite(score)
                || HOST_MATH_ABS(score) > 1000000000) {
              candidateOrdinalMappingComplete = false;
              continue;
            }
            candidateRankings.push(HOST_OBJECT_FREEZE({
              candidateIndex, rank, worstCaseScore: score
            }));
          }
        }
        readinessRankings.push(HOST_OBJECT_FREEZE({
          id,
          status: HOST_REFLECT_APPLY(HOST_ARRAY_INCLUDES, profileStatuses, [status]) ? status : 'not_observed',
          candidateCount: boundedDiagnosticInteger(
            ownDataValue(profile, 'candidateCount'), 0, 1000000),
          mechanicsExcludedCandidateCount: boundedDiagnosticArrayLength(
            ownDataValue(profile, 'mechanicsExcludedCandidateHandles'), 1000000),
          rankedCandidateCount: rankingCount,
          candidateRankings: HOST_OBJECT_FREEZE(candidateRankings)
        }));
      }
    }
    const observationCoverage = ownDataValue(raw, 'observationCoverage');
    const reportedCandidateCount = boundedDiagnosticInteger(
      ownDataValue(observationCoverage, 'totalCandidateCount'), 0, 1000000);
    if (candidateLength === null || reportedCandidateCount !== candidateLength) {
      candidateOrdinalMappingComplete = false;
    }
    const recommendation = ownDataValue(raw, 'recommendation');
    const recommendationHandle = ownDataValue(recommendation, 'candidateHandle');
    const recommendationCandidateIndex = recommendationHandle == null
      ? null : mapHandle(recommendationHandle);
    if (!candidateOrdinalMappingComplete) readinessRankings.length = 0;
    const rawStatus = ownDataValue(raw, 'status');
    const status = sourceBindingStatus !== 'same_response_bound' ? 'withheld_unbound_source'
      : !candidateOrdinalMappingComplete ? 'withheld_incomplete_candidate_coverage'
      : rawStatus === 'stable_across_enumerated_readiness_interpretations'
          || rawStatus === 'withheld_incomplete_readiness_evidence'
          || rawStatus === 'withheld_incomplete_candidate_coverage'
          || rawStatus === 'withheld_readiness_interpretation_sensitivity'
        ? rawStatus : 'not_observed';
    return HOST_OBJECT_FREEZE({
      schema,
      status,
      source: 'same-response pvp_battle_state.php me.skills; viewer-private current actor only',
      authority: 'observational_only_not_legality',
      rankingMetric: 'highest_worst_case_policy_score_across_mechanics_worlds',
      observationCoverage: HOST_OBJECT_FREEZE({
        complete: ownDataValue(observationCoverage, 'complete') === true
          && sourceBindingStatus === 'same_response_bound'
          && candidateOrdinalMappingComplete,
        totalCandidateCount: boundedDiagnosticInteger(
          ownDataValue(observationCoverage, 'totalCandidateCount'), 0, 1000000),
        boundCandidateCount: boundedDiagnosticInteger(
          ownDataValue(observationCoverage, 'boundCandidateCount'), 0, 1000000),
        fullyObservedCandidateCount: boundedDiagnosticInteger(
          ownDataValue(observationCoverage, 'fullyObservedCandidateCount'), 0, 1000000),
        candidateSetStableAcrossMechanicsWorlds:
          typeof ownDataValue(observationCoverage, 'candidateSetStableAcrossMechanicsWorlds') === 'boolean'
            ? ownDataValue(observationCoverage, 'candidateSetStableAcrossMechanicsWorlds') : null,
        mechanicsExcludedCandidateCount: boundedDiagnosticInteger(
          ownDataValue(observationCoverage, 'mechanicsExcludedCandidateCount'), 0, 1000000),
        unknownFieldCount: boundedDiagnosticArrayLength(
          ownDataValue(observationCoverage, 'unknownFields'), 1000000)
      }),
      readinessRankings: HOST_OBJECT_FREEZE(readinessRankings),
      recommendation: HOST_OBJECT_FREEZE({
        status: status === 'withheld_unbound_source'
          ? 'withheld_unbound_source'
          : safeDiagnosticCode(ownDataValue(recommendation, 'status'), 'not_observed'),
        candidateIndex: sourceBindingStatus === 'same_response_bound'
          ? recommendationCandidateIndex : null,
        liveSubmissionAuthorized: false
      }),
      probabilitiesAssigned: false,
      liveSubmissionAuthorized: false
    });
  }

  function summarizeCurrentViewerReadinessSelection(value) {
    if (!value || typeof value !== 'object'
        || ownDataValue(value, 'schema')
          !== 'veyra.strategic_current_viewer_readiness_hypothesis_selection.v2'
        || ownDataValue(value, 'probabilitiesAssigned') !== false
        || ownDataValue(value, 'liveSubmissionAuthorized') !== false) return null;
    const status = ownDataValue(value, 'status');
    const allowedStatuses = [
      'selected_robust_candidate',
      'withheld_invalid_readiness_analysis',
      'withheld_incomplete_readiness_evidence',
      'withheld_incomplete_candidate_coverage',
      'withheld_no_candidate_common_to_all_mechanics_worlds',
      'withheld_no_candidate_common_to_all_interpretations',
      'withheld_robust_candidate_tie'
    ];
    if (!hostApply(HOST_ARRAY_INCLUDES, allowedStatuses, [status])) return null;
    const allowedReasons = [
      'readiness_analysis_identity_or_authority_invalid',
      'same_response_readiness_or_native_candidate_coverage_incomplete',
      'duplicate_or_invalid_mechanics_excluded_candidate_identity',
      'mechanics_world_presence_exclusion_does_not_match_candidate_receipt',
      'native_candidate_identity_or_mechanics_coverage_unstable',
      'readiness_interpretation_set_incomplete',
      'readiness_profile_missing_or_unknown',
      'readiness_profile_mechanics_exclusion_count_mismatch',
      'readiness_profile_mechanics_exclusion_identity_mismatch',
      'readiness_profile_candidate_count_mismatch',
      'readiness_profile_references_noncommon_candidate',
      'readiness_profile_duplicate_block_disposition',
      'no_candidate_is_present_with_a_resolved_outcome_in_every_mechanics_world',
      'every_all_world_candidate_is_blocked_in_at_least_one_readiness_interpretation',
      'multiple_common_candidates_share_the_highest_mechanics_worst_case_score',
      'unique_highest_score_in_readiness_intersection'
    ];
    const reasonCode = ownDataValue(value, 'reasonCode');
    return HOST_OBJECT_FREEZE({
      schema: 'veyra.strategic_current_viewer_readiness_hypothesis_selection.v2',
      status,
      reasonCode: hostApply(HOST_ARRAY_INCLUDES, allowedReasons, [reasonCode])
        ? reasonCode : null,
      candidateCount: boundedDiagnosticInteger(
        ownDataValue(value, 'candidateCount'), 0, 1000000),
      commonCandidateCount: boundedDiagnosticInteger(
        ownDataValue(value, 'commonCandidateCount'), 0, 1000000),
      excludedCandidateCount: boundedDiagnosticInteger(
        ownDataValue(value, 'excludedCandidateCount'), 0, 1000000),
      mechanicsExcludedCandidateCount: boundedDiagnosticInteger(
        ownDataValue(value, 'mechanicsExcludedCandidateCount'), 0, 1000000),
      candidateSelected: status === 'selected_robust_candidate',
      probabilitiesAssigned: false,
      liveSubmissionAuthorized: false
    });
  }

  function summarizeResult(result) {
    const chosenAction = result?.chosenAction != null && typeof result.chosenAction === 'object';
    const selectedSkill = result?.chosenAction?.skill != null;
    const legalActionCount = hostNumberIsSafeInteger(result?.legalActionCount)
      && result.legalActionCount >= 0 ? result.legalActionCount : null;
    const candidateSetCoverage = summarizeCandidateSetCoverage(result?.candidateSetCoverage, legalActionCount);
    const targetCount = hostArrayIsArray(result?.chosenAction?.targetIds)
      ? result.chosenAction.targetIds.length
      : result?.chosenAction?.targetId == null ? 0 : 1;
    const hasMappedActor = typeof result?.actorId === 'string' && result.actorId.length > 0
      && typeof result?.actorBattleKey === 'string' && result.actorBattleKey.length > 0;
    const resultTurnNo = boundedDiagnosticInteger(result?.turnNo, 0, 1000000000);
    const responseTurnNo = boundedDiagnosticInteger(lastStateReadTurnNo, 0, 1000000000);
    const pageMatchBound = Boolean(pinned && pinned.matchId != null);
    const actorSide = pinned?.myBattleSide === 'ally' || pinned?.myBattleSide === 'enemy'
      ? pinned.myBattleSide : null;
    const sourceIdentityStatus = pageMatchBound && actorSide !== null && hasMappedActor
        && resultTurnNo !== null && responseTurnNo !== null
      ? resultTurnNo === responseTurnNo ? 'same_response_bound' : 'turn_mismatch'
      : 'unresolved';
    const resultReadAgeMs = lastResultStateReadAgeMs();
    lastResultBaseSourceStatus = sourceIdentityStatus;
    lastResultFreshnessInvalidatedStatus = null;
    if (sourceIdentityStatus === 'same_response_bound') {
      if (resultReadAgeMs === null) lastResultFreshnessInvalidatedStatus = 'freshness_unavailable';
      else if (resultReadAgeMs > actionableReadAgeLimitMs) lastResultFreshnessInvalidatedStatus = 'stale_response';
    }
    const sourceBindingStatus = sourceIdentityStatus === 'same_response_bound'
      ? lastResultFreshnessInvalidatedStatus || 'same_response_bound'
      : sourceIdentityStatus;
    const sourceWatermark = HOST_OBJECT_FREEZE({
      status: sourceBindingStatus,
      source: 'same_origin_state_get',
      pageMatchBound,
      actorSide,
      responseTurnNo,
      decisionTurnNo: resultTurnNo,
      localStateReadAgeMs: resultReadAgeMs,
      freshnessLimitMs: actionableReadAgeLimitMs
    });
    const decision = ownDataValue(result, 'decision');
    const rawHypothesis = ownDataValue(decision, 'liveHypothesisAnalysis');
    const rawHypothesisStatus = ownDataValue(decision, 'liveHypothesisAnalysisStatus');
    const rawReadinessRankings = ownDataValue(decision, 'liveCurrentViewerReadinessRankings');
    const currentViewerReadinessRankings = summarizeCurrentViewerReadinessRankings(
      rawReadinessRankings, rawHypothesis, sourceBindingStatus);
    const multiWorldAnalysis = summarizeMultiWorldPlanner(ownDataValue(decision, 'multiWorldPlanner'));
    const hypothesisDiagnosticCode = rawHypothesis && typeof rawHypothesis === 'object'
      ? 'not_observed' : safeHypothesisDiagnosticCode(rawHypothesisStatus?.code);
    const hypothesisAnalysis = rawHypothesis && typeof rawHypothesis === 'object'
      ? HOST_OBJECT_FREEZE({
        status: safeDiagnosticCode(rawHypothesis.status, 'not_observed'),
        diagnosticCode: hypothesisDiagnosticCode,
        scenarioScoreBasis: safeHypothesisScoreBasis(
          rawHypothesis.scenarioScoreBasis ?? rawHypothesisStatus?.scenarioScoreBasis),
        worldCount: hostNumberIsSafeInteger(rawHypothesis.worldCount) ? rawHypothesis.worldCount : null,
        hypothesisSetComplete: rawHypothesis.hypothesisSet?.complete === true,
        probabilitiesAssigned: rawHypothesis.probabilitiesAssigned === true,
        recommendation: HOST_OBJECT_FREEZE({
          status: sourceBindingStatus === 'same_response_bound'
            ? safeDiagnosticCode(ownDataValue(ownDataValue(rawHypothesis, 'recommendation'), 'status'), 'not_observed')
            : 'withheld_unbound_source',
          candidateHandle: sourceBindingStatus === 'same_response_bound'
              && hostRegExpTest(/^candidate:[0-9]+$/, ownDataValue(ownDataValue(rawHypothesis, 'recommendation'), 'candidateHandle') || '')
            ? ownDataValue(ownDataValue(rawHypothesis, 'recommendation'), 'candidateHandle') : null,
          liveSubmissionAuthorized: false
        }),
        rankedCandidates: HOST_OBJECT_FREEZE(hostArrayMap((
          sourceBindingStatus === 'same_response_bound' && hostArrayIsArray(ownDataValue(rawHypothesis, 'rankedCandidates'))
            ? hostApply(HOST_ARRAY_SLICE, ownDataValue(rawHypothesis, 'rankedCandidates'), [0, 5]) : []
        ), summarizeHypothesisCandidate)),
        assumptions: HOST_OBJECT_FREEZE(hostArrayMap((hostArrayIsArray(rawHypothesis.hypothesisSet?.assumptions)
          ? hostApply(HOST_ARRAY_SLICE, rawHypothesis.hypothesisSet.assumptions, [0, 8]) : []), row => HOST_OBJECT_FREEZE({
          assumption: typeof row?.assumption === 'string' ? hostApply(HOST_STRING_SLICE, row.assumption, [0, 240]) : 'unavailable',
          evidenceClass: safeDiagnosticCode(row?.evidenceClass, 'unavailable')
        })))
      })
      : HOST_OBJECT_FREEZE({
        status: safeDiagnosticCode(rawHypothesisStatus?.status, 'not_configured'),
        diagnosticCode: hypothesisDiagnosticCode,
        scenarioScoreBasis: safeHypothesisScoreBasis(rawHypothesisStatus?.scenarioScoreBasis),
        worldCount: null,
        hypothesisSetComplete: false,
        probabilitiesAssigned: false,
        recommendation: HOST_OBJECT_FREEZE({ status: 'not_observed', candidateHandle: null, liveSubmissionAuthorized: false }),
        rankedCandidates: HOST_OBJECT_FREEZE([]),
        assumptions: HOST_OBJECT_FREEZE([])
      });
    const chosenDecisionBasis = result?.decision?.chosenDecisionBasis;
    const isRecognizedHypothesisSelection = chosenDecisionBasis === 'live_hypothesis_robust_min_score'
      || chosenDecisionBasis === 'live_hypothesis_conditional_modeled_world_min_score'
      || chosenDecisionBasis === 'live_hypothesis_world_union_robust_min_score'
      || chosenDecisionBasis === 'live_hypothesis_conditional_world_union_min_score';
    const rawReadinessSelection = ownDataValue(decision, 'liveCurrentViewerReadinessSelection');
    const currentViewerReadinessSelection = sourceBindingStatus === 'same_response_bound'
      ? summarizeCurrentViewerReadinessSelection(rawReadinessSelection) : null;
    const isRecognizedReadinessSelection = chosenDecisionBasis
        === 'current_viewer_readiness_robust_interpretation_intersection_min_score'
      && ownDataValue(rawReadinessSelection, 'schema')
        === 'veyra.strategic_current_viewer_readiness_hypothesis_selection.v2'
      && ownDataValue(rawReadinessSelection, 'status') === 'selected_robust_candidate'
      && ownDataValue(rawReadinessSelection, 'probabilitiesAssigned') === false
      && ownDataValue(rawReadinessSelection, 'liveSubmissionAuthorized') === false;
    const recommendedCandidateHandle = isRecognizedReadinessSelection
      ? ownDataValue(rawReadinessSelection, 'candidateHandle')
      : rawHypothesis?.recommendation?.candidateHandle;
    const selectedCandidateHandle = chosenAction
      && (isRecognizedHypothesisSelection || isRecognizedReadinessSelection)
      && typeof recommendedCandidateHandle === 'string'
      && hostRegExpTest(/^candidate:(0|[1-9][0-9]*)$/, recommendedCandidateHandle)
      ? recommendedCandidateHandle : null;
    // The maintained transport sets chosenDecisionBasis only after mapping
    // that exact candidate handle back into the verified legal-action array.
    // Unknown basis strings never reach the browser diagnostic surface.
    const selectionBasis = !chosenAction ? 'not_observed'
      : selectedCandidateHandle !== null ? chosenDecisionBasis
        : chosenDecisionBasis == null ? 'configured_policy' : 'not_observed';
    const unresolvedOutcomeAbstention = !chosenAction
      && result?.decision?.selectionStatus === 'abstain_unresolved_action_outcomes'
      && hostArrayIsArray(result?.decision?.selectionBlockers)
      && result.decision.selectionBlockers.length > 0;
    const reasons = collectAllowedUniqueReasons(result?.reasons, TURN_REASON_CODES);
    const partyLeadershipStatus = hostSetHas(PARTY_LEADERSHIP_CODES, result?.partyLeadershipStatus)
      ? result.partyLeadershipStatus : 'not_observed';
    return HOST_OBJECT_FREEZE({
      status: safeDiagnosticCode(result?.status, 'unknown'),
      actorTurnStatus: result?.status === 'not_ready' ? 'not_eligible'
        : hasMappedActor ? 'current_viewer_actor_verified' : 'not_observed',
      eligibilityReasons: HOST_OBJECT_FREEZE(reasons),
      partyLeadershipStatus,
      turnNo: hostNumberIsSafeInteger(result?.turnNo) ? result.turnNo : null,
      stateReadTurnNo: lastStateReadTurnNo,
      ...(hostApply(HOST_ARRAY_INCLUDES, reasons, ['match_ended']) ? {
        terminalOutcome: HOST_OBJECT_FREEZE({
          status: 'ended_outcome_unmapped',
          outcomeKnown: false,
          winnerSide: null,
          draw: null
        })
      } : {}),
      localStateReadAgeMs: localStateReadAgeMs(),
      candidateAvailability: legalActionCount == null ? 'not_observed'
        : legalActionCount > 0 ? 'available' : 'none',
      legalActionCount,
      candidateSetStatus: candidateSetCoverage?.status
        ?? (legalActionCount == null ? 'not_observed' : 'completeness_unverified'),
      candidateSetCoverage,
      sourceWatermark,
      selectedAction: HOST_OBJECT_FREEZE({
        status: sourceBindingStatus !== 'same_response_bound' ? 'withheld_unbound_source'
          : chosenAction ? 'selected'
            : unresolvedOutcomeAbstention ? 'withheld_unresolved_outcome' : 'not_selected',
        actionType: sourceBindingStatus === 'same_response_bound' && chosenAction
          ? selectedSkill ? 'skill' : 'other' : 'not_observed',
        candidateHandle: sourceBindingStatus === 'same_response_bound' ? selectedCandidateHandle : null,
        selectionBasis: sourceBindingStatus === 'same_response_bound' ? selectionBasis : 'not_observed',
        targetCount: sourceBindingStatus === 'same_response_bound' ? targetCount : null
      }),
      requestOutcome: HOST_OBJECT_FREEZE({
        status: safeDiagnosticCode(result?.submission?.status, 'not_attempted'),
        requestSent: result?.submission?.requestSent === true
      }),
      reconciliation: lastReconciliation
        ? HOST_OBJECT_FREEZE({ ...lastReconciliation }) : HOST_OBJECT_FREEZE({ status: 'not_observed' }),
      hypothesisAnalysis,
      ...(currentViewerReadinessRankings ? { currentViewerReadinessRankings } : {}),
      ...(currentViewerReadinessSelection ? { currentViewerReadinessSelection } : {}),
      multiWorldAnalysis,
      turnCycleObservation: lastTurnCycleObservation,
      turnCycleObservationError: lastTurnCycleObservationError,
      serverTimestampUsed: false
    });
  }

  function reportResult(result) {
    pollCount += 1;
    // Bind cached decision age to the successful GET that produced it. A later
    // poll must not make an older decision appear fresh before it is replaced.
    lastResultStateReadAtMs = lastStateReadAtMs;
    lastResultBaseSourceStatus = null;
    lastResultFreshnessInvalidatedStatus = null;
    lastResult = summarizeResult(result);
    lastError = null;
    try { onResult(lastResult, { pollCount }); } catch (_) { /* callbacks receive only the sanitized summary */ }
  }

  function reportError(error) {
    // A caller-requested Stop is not a runtime failure and must not surface as
    // an error after the stopped session's pending provider promise settles.
    if (hostWeakSetHas(BROWSER_RUN_STOPPED_ERRORS, error)) return;
    const summary = HOST_OBJECT_FREEZE({
      code: safeRuntimeErrorCode(safeThrownErrorCode(error))
    });
    lastError = summary;
    try { onError(summary); } catch (_) { /* observer callbacks cannot alter the loop */ }
  }

  function startShadow(startOptions = null) {
    if (running) return false;
    const currentSessionGeneration = ++sessionGeneration;
    const isCurrentSession = () => running && sessionGeneration === currentSessionGeneration;
    // Errors from an asynchronous poller belong to the generation that created
    // it. After Stop/terminal invalidation, stale callbacks cannot mutate the
    // stopped session's error state or be misreported as active failures.
    const reportSessionError = error => {
      if (sessionGeneration === currentSessionGeneration) reportError(error);
    };
    let context;
    try {
      context = normalizeStartContext(getStartContext(startOptions));
      let startPageUrl;
      try {
        startPageUrl = new URLCtor(locationRef.href);
      } catch {
        fail('VEYRA_BROWSER_PAGE_CONTEXT_CHANGED', 'the browser page is no longer the pinned battle page');
      }
      const startPageMatchIds = hostUrlParamValues(startPageUrl, URLCtor, 'match_id');
      const assertCurrentPageContext = () => {
        let currentPageUrl;
        try {
          currentPageUrl = new URLCtor(locationRef.href);
        } catch {
          fail('VEYRA_BROWSER_PAGE_CONTEXT_CHANGED', 'the browser page is no longer the pinned battle page');
        }
        const currentMatchIds = hostUrlParamValues(currentPageUrl, URLCtor, 'match_id');
        if (hostUrlField(currentPageUrl, 'origin', URLCtor) !== hostUrlField(startPageUrl, 'origin', URLCtor)
            || hostUrlField(currentPageUrl, 'pathname', URLCtor) !== hostUrlField(startPageUrl, 'pathname', URLCtor)
            || hostUrlField(currentPageUrl, 'username', URLCtor) || hostUrlField(currentPageUrl, 'password', URLCtor) || hostUrlField(currentPageUrl, 'hash', URLCtor)
            || currentMatchIds.length !== startPageMatchIds.length
            || !arraysEqual(currentMatchIds, startPageMatchIds)
            || (currentMatchIds.length === 1 && currentMatchIds[0] !== HOST_STRING(context.matchId))) {
          fail('VEYRA_BROWSER_PAGE_CONTEXT_CHANGED', 'the browser page no longer matches the explicitly started battle context');
        }
      };
      const enforceCurrentPageContext = () => {
        if (!isCurrentSession()) throw browserRunStoppedError();
        try {
          assertCurrentPageContext();
        } catch (error) {
          if (safeThrownErrorCode(error) === 'VEYRA_BROWSER_PAGE_CONTEXT_CHANGED' && isCurrentSession()) {
            reportError(error);
            stop();
            throw browserRunStoppedError();
          }
          throw error;
        }
      };
      const safeFetch = createSameOriginStateFetch({
        pageHref: locationRef.href, matchId: context.matchId, fetchImpl, URLCtor
      });
      const legalActionsProvider = engineApi.createCurrentViewerNativeLegalActionProvider();
      if (typeof legalActionsProvider !== 'function') {
        fail('VEYRA_BROWSER_LEGALITY_PROVIDER_INVALID',
          'the browser kernel did not construct the canonical current-viewer seven-gate provider');
      }
      // The host submit wrapper checks the page pin before delegation, but
      // R245 may await CSRF acquisition before it invokes fetch. Recheck at
      // the actual network seam too, so an SPA navigation during that async
      // gap cannot carry a prepared decision into another battle context.
      const guardedTransportFetch = (...args) => {
        enforceCurrentPageContext();
        return safeFetch(...args);
      };
      const baseTransport = engineApi.createGameClientActionTransport({
        fetchImpl: guardedTransportFetch,
        URLSearchParamsCtor,
        AbortControllerImpl
      });
      if (!baseTransport || typeof baseTransport.readBattleState !== 'function'
          || typeof baseTransport.reconcileFreshState !== 'function'
          || typeof baseTransport.submit !== 'function'
          || !baseTransport.killSwitch || typeof baseTransport.killSwitch.engage !== 'function'
          || typeof baseTransport.killSwitch.snapshot !== 'function') {
        fail('VEYRA_BROWSER_TRANSPORT_DIAGNOSTICS_REQUIRED',
          'R245 transport must expose readBattleState(), reconcileFreshState(), submit() and killSwitch.engage()/snapshot()');
      }
      activeKillSwitch = baseTransport.killSwitch;
      const initialKillSwitchSnapshot = activeKillSwitch.snapshot();
      lastKillSwitchEngaged = initialKillSwitchSnapshot?.engaged === true;
      if (lastKillSwitchEngaged !== true || initialKillSwitchSnapshot?.canSubmit !== false) {
        fail('VEYRA_BROWSER_PRODUCTION_LOCK_REQUIRED',
          'R245 browser transport must start with its kill switch engaged and submission disabled');
      }
      // Observe only the result of the existing state decoder and reconciliation
      // ledger. The wrapper never changes payloads, requests or submission behavior.
      const transport = {
        readBattleState: async (...args) => {
          enforceCurrentPageContext();
          let payload;
          try {
            payload = await baseTransport.readBattleState(...args);
          } catch (error) {
            // A failed/rejected state request can otherwise be retried by the
            // poller. Recheck the page before propagating that failure so a
            // route change also stops the retry loop.
            enforceCurrentPageContext();
            // Explicit Stop aborts the session-owned state GET. It is a
            // lifecycle cancellation, not a reconnect failure and must not
            // increment diagnostics or influence retry backoff.
            if (safeThrownErrorCode(error) === 'GAME_CLIENT_ACTION_REQUEST_ABORTED') throw error;
            stateReadReconnectAttempts = hostMathMin(stateReadReconnectAttempts + 1, Number.MAX_SAFE_INTEGER);
            throw error;
          }
          // Discard responses fetched during SPA navigation before they can be
          // reconciled or reach the Engine. Page identity is independent of the
          // response's own match identifier and must still match the explicit
          // Start context after the asynchronous read completes.
          enforceCurrentPageContext();
          stateReadReconnectAttempts = 0;
          stateReadNextRetryDelayMs = null;
          lastStateReadAtMs = localNow();
          lastStateReadTurnNo = hostNumberIsSafeInteger(payload?.match?.turn_no)
            ? payload.match.turn_no : null;

          // An explicit same-response terminal flag ends this observation
          // session. Stop before R245 reconciliation or candidate evaluation:
          // the terminal response may no longer carry a usable turn, and a
          // later GET is not needed to establish that this match has ended.
          // Do not inspect winner fields or infer a win/loss/draw; the accepted
          // source contract does not map their values to canonical sides.
          const sourceMatch = ownDataValue(payload, 'match');
          if (ownDataValue(sourceMatch, 'ended') === true) {
            // Invalidate the poller and engage the submission interlock before
            // diagnostic projection or callbacks can execute. Keep the stopped
            // agent local until the one terminal summary has been published.
            const stoppedAgent = invalidateShadowSession();
            try {
              try {
                reportResult({
                  status: 'not_ready',
                  reasons: ['match_ended'],
                  turnNo: lastStateReadTurnNo
                });
              } catch (error) {
                reportError(error);
                throw error;
              }
            } finally {
              stopShadowAgent(stoppedAgent.stoppedAgent);
            }
          }
          return payload;
        },
        reconcileFreshState: (...args) => {
          try {
            const value = baseTransport.reconcileFreshState(...args);
            lastReconciliation = summarizeReconciliation(value);
            return value;
          } catch (error) {
            lastReconciliation = HOST_OBJECT_FREEZE({ status: 'reconciliation_error' });
            throw error;
          }
        },
        // The poller rechecks its lifecycle before submission, but the
        // host also owns the browser page/match pin. Revalidate that pin at
        // the final transport boundary so a same-tab SPA route change cannot
        // carry a prepared decision into a different battle context.
        submit: (...args) => {
          enforceCurrentPageContext();
          return baseTransport.submit(...args);
        }
      };
      const pageEngineInputProvider = context.engineInputProvider || (
        typeof engineApi.buildGameClientNativeEngineInput === 'function'
          ? ({ payload, pageUserId, myBattleSide }) => engineApi.buildGameClientNativeEngineInput({
            payload, pageUserId, myBattleSide,
            allyLayout: context.pageLayout?.ally,
            enemyLayout: context.pageLayout?.enemy,
            isSoloBattle: context.isSoloBattle
          })
          : null
      );
      if (typeof pageEngineInputProvider !== 'function') {
        fail('VEYRA_BROWSER_ENGINE_INPUT_PROVIDER_REQUIRED',
          'supply a supported page engineInputProvider or use a browser kernel with the canonical R244 roster bridge');
      }
      // The poller's Stop clears future timers but cannot cancel an already
      // awaiting page adapter. Bind the provider to this exact host session and
      // reject its result if Stop/restart happened while it was pending.
      const engineInputProvider = providerContext => {
        enforceCurrentPageContext();
        let provided;
        try {
          provided = pageEngineInputProvider(providerContext);
        } catch (error) {
          enforceCurrentPageContext();
          throw error;
        }
        if (provided && typeof provided.then === 'function') {
          const resolved = hostApply(HOST_PROMISE_RESOLVE, HOST_PROMISE, [provided]);
          return hostApply(HOST_PROMISE_THEN, resolved, [
            value => {
              enforceCurrentPageContext();
              return value;
            },
            error => {
              enforceCurrentPageContext();
              throw error;
            }
          ]);
        }
        enforceCurrentPageContext();
        return provided;
      };
      const schedulePoll = (callback, delayMs) => {
        const baseDelayMs = hostNumberIsSafeInteger(delayMs) && delayMs >= 0 ? delayMs : pollIntervalMs;
        const retryExponent = hostMathMin(hostMathMax(0, stateReadReconnectAttempts - 1), 20);
        const scheduledDelayMs = stateReadReconnectAttempts > 0
          ? hostMathMin(STATE_READ_RETRY_MAX_DELAY_MS, baseDelayMs * (2 ** retryExponent))
          : baseDelayMs;
        stateReadNextRetryDelayMs = stateReadReconnectAttempts > 0
          ? scheduledDelayMs : null;
        return setTimeoutImpl(() => {
          stateReadNextRetryDelayMs = null;
          callback();
        }, scheduledDelayMs);
      };
      // R249 wraps the exact host-owned R245 transport. It sees the same
      // response once, forwards the AbortSignal and returns the identical
      // payload; the callback publishes only an identity-minimized R439 summary.
      const observationTransport = typeof engineApi.createGameClientObservationTransportResearch249 === 'function'
        ? engineApi.createGameClientObservationTransportResearch249({
          transport,
          matchId: context.matchId,
          pageUserId: context.pageUserId,
          myBattleSide: context.myBattleSide,
          pageLayout: context.pageLayout,
          isSoloBattle: context.isSoloBattle,
          onObservation: observation => {
            lastTurnCycleObservation = summarizeTurnCycleObservation(observation);
            lastResponseEventSequence = summarizeResponseEventSequence(observation);
            lastTurnCycleObservationError = null;
          },
          onObservationError: observationError => {
            lastTurnCycleObservationError = summarizeTurnCycleObservationError(observationError);
            lastResponseEventSequence = null;
          }
        }) : transport;
      if (!observationTransport || typeof observationTransport.readBattleState !== 'function'
          || typeof observationTransport.reconcileFreshState !== 'function'
          || typeof observationTransport.submit !== 'function') {
        fail('VEYRA_BROWSER_OBSERVATION_TRANSPORT_INVALID',
          'R249 observer must preserve the host-owned readBattleState(), reconcileFreshState() and submit() contract');
      }
      agent = engineApi.createGameClientAutoPlayer({
        matchId: context.matchId,
        pageUserId: context.pageUserId,
        myBattleSide: context.myBattleSide,
        pageLayout: context.pageLayout,
        isSoloBattle: context.isSoloBattle,
        engineInputProvider,
        legalActionsProvider,
        actionResolvers: context.actionResolvers,
        strategyOptions: context.strategyOptions,
        transport: observationTransport,
        fetchImpl: safeFetch,
        pollIntervalMs,
        initialSinceLogId: context.initialSinceLogId,
        onResult: reportResult,
        onError: reportSessionError,
        setTimeoutImpl: schedulePoll,
        clearTimeoutImpl,
        AbortControllerImpl
      });
      pinned = HOST_OBJECT_FREEZE({
        matchId: context.matchId,
        pageUserId: context.pageUserId,
        myBattleSide: context.myBattleSide
      });
      lastResult = null;
      lastError = null;
      stateReadReconnectAttempts = 0;
      stateReadNextRetryDelayMs = null;
      lastStateReadAtMs = null;
      lastStateReadTurnNo = null;
      lastReconciliation = null;
      lastTurnCycleObservation = null;
      lastTurnCycleObservationError = null;
      lastResponseEventSequence = null;
      // Set host state before start(): test adapters and already-resolved
      // provider paths may invoke the input provider synchronously.
      running = true;
      const started = agent.start() === true;
      running = started;
      if (!started) {
        sessionGeneration += 1;
        engageActiveKillSwitch('browser_shadow_start_rejected');
      }
      return running;
    } catch (error) {
      running = false;
      sessionGeneration += 1;
      engageActiveKillSwitch('browser_shadow_start_failed');
      reportError(error);
      agent = null;
      pinned = null;
      return false;
    }
  }

  function invalidateShadowSession() {
    const wasRunning = running;
    const stoppedAgent = agent;
    // Shadow owns only the foreground observation lifecycle. Keep the action
    // interlock engaged, but do not cancel the independent matchmaking loop.
    engageActiveKillSwitch('browser_shadow_stop');
    running = false;
    sessionGeneration += 1;
    agent = null;
    pinned = null;
    stateReadNextRetryDelayMs = null;
    return { wasRunning, stoppedAgent };
  }

  function stopShadowAgent(stoppedAgent) {
    if (!stoppedAgent) return;
    try { stoppedAgent.stop(); } catch (error) { reportError(error); }
  }

  function stopShadow() {
    const stopped = invalidateShadowSession();
    stopShadowAgent(stopped.stoppedAgent);
    return stopped.wasRunning;
  }

  function stop() {
    // Global Stop and page teardown remain full shutdowns. Visibility changes
    // call stopShadow() directly so unattended matchmaking can continue.
    let wasMatchmakingRunning = false;
    try {
      wasMatchmakingRunning = matchmakingController?.stop() === true;
    } catch (_) { /* gameplay Stop remains independent */ }
    const wasShadowRunning = stopShadow();
    return wasShadowRunning || wasMatchmakingRunning;
  }

  function startUnattendedMatchmaking() {
    return matchmakingController ? matchmakingController.start() === true : false;
  }

  function stopUnattendedMatchmaking() {
    return matchmakingController ? matchmakingController.stop() === true : false;
  }

  function tickNow() {
    if (!running || !agent) return false;
    const started = agent.tickNow() === true;
    if (started) stateReadNextRetryDelayMs = null;
    return started;
  }

  return HOST_OBJECT_FREEZE({
    startShadow,
    startUnattendedMatchmaking,
    stopUnattendedMatchmaking,
    stopShadow,
    stop,
    tickNow,
    getStatus() {
      return HOST_OBJECT_FREEZE({
        status: running ? 'shadow_running' : lastError ? 'shadow_stopped_error' : 'shadow_stopped',
        mode: 'shadow_only',
        shadowAvailable: true,
        shadowRunning: running,
        productionSubmissionEnabled: false,
        modelAccepted: false,
        killSwitchEngaged: lastKillSwitchEngaged,
        requestSent: false,
        pollCount,
        stateReadReconnectAttempts,
        stateReadNextRetryDelayMs,
        localStateReadAgeMs: localStateReadAgeMs(),
        matchmaking: matchmakingStatus(),
        stateReadAgeBasis: 'local_elapsed_since_successfully_decoded_state_response',
        serverTimestampUsed: false,
        lastStateReadTurnNo,
        lastReconciliation,
        turnCycleObservation: lastTurnCycleObservation,
        turnCycleObservationError: lastTurnCycleObservationError,
        responseEventSequence: lastResponseEventSequence,
        lastResult: projectLastResultForCurrentFreshness(),
        lastError
      });
    }
  });
}
