
'use strict';

/**
 * Research action-transport implementation; production submission remains
 * release-locked.
 *
 * The accepted current-client DevTools receipt records only a boolean
 * inline-script signal that an action endpoint is present. It does not retain
 * the endpoint URL, HTTP method, content type, request fields, CSRF value,
 * response shape, acceptance rule or permission semantics. The action route
 * and request shape below are implementation assumptions, not a corroborated
 * page/server contract.
 *
 * This module does not choose moves or recreate server legality. A caller may
 * supply one action selected by the headless Engine from its native candidate
 * set; the transport's action-write behavior remains unverified and must not
 * be treated as authorized or production-ready.
 */

const { chooseStrategicMove: defaultChooseStrategicMove } = __require("src/strategy/strategic_policy.js");
const { composeCaptureBackedActionResolvers, assertCaptureBackedActionResolverTable } = __require("src/core/native_transition.js");
const gameClientState = __require("runtime/adapters/game_client_state_adapter.js");
const SourceResponseIdentity = __require("runtime/adapters/source_response_identity.js");
const CurrentViewerSkillDescriptorMetadataR422 = __require("src/actions/current_viewer_skill_descriptor_metadata.js");
const { extractLiveCombatStatObservationsResearch246 } = __require("runtime/adapters/live_combat_stat_observation.js");
const LiveHypothesisDecision = __require("src/strategy/live_hypothesis_decision.js");
const CurrentViewerReadinessConsumer =
  __require("src/strategy/strategic_hypothesis_policy_consumer.js");
const CurrentViewerReadinessRankings =
  __require("src/strategy/current_viewer_readiness_rankings.js");
const ProductionControlsR459 = __require("runtime/safety/production_runtime_controls.js");
 
// Capture validation primitives before caller-provided Native providers run.
// The conditional own-action boundary must remain reliable after Proxy traps.
const ACTION_TRANSPORT_ARRAY_IS_ARRAY = Array.isArray;
const ACTION_TRANSPORT_ARRAY_PROTOTYPE = Array.prototype;
const ACTION_TRANSPORT_OBJECT_PROTOTYPE = Object.prototype;
const ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const ACTION_TRANSPORT_NUMBER_IS_FINITE = Number.isFinite;
const ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const ACTION_TRANSPORT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const ACTION_TRANSPORT_REFLECT_OWN_KEYS = Reflect.ownKeys;
const ACTION_TRANSPORT_REFLECT_APPLY = Reflect.apply;
const ACTION_TRANSPORT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const ACTION_TRANSPORT_DEFINE_PROPERTY = Object.defineProperty;
const ACTION_TRANSPORT_STRING = String;
const ACTION_TRANSPORT_STRING_TRIM = String.prototype.trim;
const ACTION_TRANSPORT_STRING_CHAR_CODE_AT = String.prototype.charCodeAt;
const ACTION_TRANSPORT_ARRAY_CONSTRUCTOR = Array;
const ACTION_TRANSPORT_OBJECT_CREATE = Object.create;
const ACTION_TRANSPORT_OBJECT_IS = Object.is;
const ACTION_TRANSPORT_OBJECT_FREEZE = Object.freeze;
const ACTION_TRANSPORT_ERROR_CONSTRUCTOR = Error;
const ACTION_TRANSPORT_SET = Set;
const ACTION_TRANSPORT_SET_ADD = ACTION_TRANSPORT_SET.prototype.add;
const ACTION_TRANSPORT_SET_HAS = ACTION_TRANSPORT_SET.prototype.has;
const ACTION_TRANSPORT_MAP = Map;
const ACTION_TRANSPORT_MAP_GET = ACTION_TRANSPORT_MAP.prototype.get;
const ACTION_TRANSPORT_MAP_SET = ACTION_TRANSPORT_MAP.prototype.set;
const ACTION_TRANSPORT_MAP_HAS = ACTION_TRANSPORT_MAP.prototype.has;

function actionTransportSetAdd(set, value) {
  ACTION_TRANSPORT_REFLECT_APPLY(ACTION_TRANSPORT_SET_ADD, set, [value]);
}

function actionTransportSetHas(set, value) {
  return ACTION_TRANSPORT_REFLECT_APPLY(ACTION_TRANSPORT_SET_HAS, set, [value]);
}

function actionTransportSetFromArray(values) {
  const result = new ACTION_TRANSPORT_SET();
  for (let index = 0; index < values.length; index += 1) {
    actionTransportSetAdd(result, values[index]);
  }
  return result;
}
function actionTransportMapGet(map, key) {
  return ACTION_TRANSPORT_REFLECT_APPLY(ACTION_TRANSPORT_MAP_GET, map, [key]);
}
function actionTransportMapSet(map, key, value) {
  return ACTION_TRANSPORT_REFLECT_APPLY(ACTION_TRANSPORT_MAP_SET, map, [key, value]);
}
function actionTransportMapHas(map, key) {
  return ACTION_TRANSPORT_REFLECT_APPLY(ACTION_TRANSPORT_MAP_HAS, map, [key]);
}

const ACTION_TRANSPORT_NUMBER = Number;
const ACTION_TRANSPORT_NATIVE_ACTIONS = Symbol('veyra.validated_native_action_array');
const ACTION_TRANSPORT_NATIVE_ACTION_COUNT = Symbol('veyra.validated_native_action_count');
const ACTION_TRANSPORT_MAX_NATIVE_ARRAY_LENGTH = 10000;
const ACTION_TRANSPORT_MAX_NATIVE_RECORD_KEYS = 512;
const ACTION_TRANSPORT_MAX_NATIVE_GRAPH_NODES = 50000;

const ACTION_TRANSPORT_INTRINSIC_GLOBAL = globalThis;

function captureActionTransportOwnDescriptorSet(target, label) {
  const prototype = ACTION_TRANSPORT_GET_PROTOTYPE_OF(target);
  const keys = ACTION_TRANSPORT_REFLECT_OWN_KEYS(target);
  const descriptors = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR(keys.length);
  for (let index = 0; index < keys.length; index += 1) {
    ACTION_TRANSPORT_DEFINE_PROPERTY(descriptors, ACTION_TRANSPORT_STRING(index), {
      value: ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(target, keys[index]),
      enumerable: true, configurable: true, writable: true
    });
  }
  return { target, prototype, keys, descriptors, label };
}

const ACTION_TRANSPORT_GUARDED_PROTOTYPES = [
  ['Object.prototype', Object.prototype],
  ['Array.prototype', Array.prototype],
  ['String.prototype', String.prototype],
  ['RegExp.prototype', RegExp.prototype],
  ['Function.prototype', Function.prototype],
  ['Number.prototype', Number.prototype],
  ['Boolean.prototype', Boolean.prototype],
  ['Map.prototype', Map.prototype],
  ['Set.prototype', Set.prototype],
  ['Date.prototype', Date.prototype],
  ['Promise.prototype', Promise.prototype],
  ['WeakMap.prototype', WeakMap.prototype],
  ['WeakSet.prototype', WeakSet.prototype],
  ['Error.prototype', Error.prototype],
  ['TypeError.prototype', TypeError.prototype],
  ['RangeError.prototype', RangeError.prototype]
];
const ACTION_TRANSPORT_GUARDED_CONSTRUCTORS = [
  ['Object', Object],
  ['Array', Array],
  ['String', String],
  ['RegExp', RegExp],
  ['Function', Function],
  ['Number', Number],
  ['Boolean', Boolean],
  ['Map', Map],
  ['Set', Set],
  ['Date', Date],
  ['Promise', Promise],
  ['WeakMap', WeakMap],
  ['WeakSet', WeakSet],
  ['Math', Math],
  ['JSON', JSON],
  ['Reflect', Reflect],
  ['Symbol', Symbol],
  ['Error', Error],
  ['TypeError', TypeError],
  ['RangeError', RangeError]
];
const ACTION_TRANSPORT_GUARDED_GLOBAL_NAMES = [
  'Object', 'Array', 'String', 'RegExp', 'Function', 'Number', 'Boolean',
  'Map', 'Set', 'Date', 'Promise', 'WeakMap', 'WeakSet', 'Math', 'JSON',
  'Reflect', 'Symbol', 'Error', 'TypeError', 'RangeError', 'structuredClone'
];

const ACTION_TRANSPORT_GUARDED_PROTOTYPE_SNAPSHOTS =
  new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR(ACTION_TRANSPORT_GUARDED_PROTOTYPES.length);
for (let index = 0; index < ACTION_TRANSPORT_GUARDED_PROTOTYPES.length; index += 1) {
  const row = ACTION_TRANSPORT_GUARDED_PROTOTYPES[index];
  ACTION_TRANSPORT_DEFINE_PROPERTY(ACTION_TRANSPORT_GUARDED_PROTOTYPE_SNAPSHOTS,
    ACTION_TRANSPORT_STRING(index), {
      value: captureActionTransportOwnDescriptorSet(row[1], row[0]),
      enumerable: true, configurable: true, writable: true
    });
}
const ACTION_TRANSPORT_GUARDED_CONSTRUCTOR_SNAPSHOTS =
  new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR(ACTION_TRANSPORT_GUARDED_CONSTRUCTORS.length);
for (let index = 0; index < ACTION_TRANSPORT_GUARDED_CONSTRUCTORS.length; index += 1) {
  const row = ACTION_TRANSPORT_GUARDED_CONSTRUCTORS[index];
  ACTION_TRANSPORT_DEFINE_PROPERTY(ACTION_TRANSPORT_GUARDED_CONSTRUCTOR_SNAPSHOTS,
    ACTION_TRANSPORT_STRING(index), {
      value: captureActionTransportOwnDescriptorSet(row[1], 'constructor[' + row[0] + ']'),
      enumerable: true, configurable: true, writable: true
    });
}
const ACTION_TRANSPORT_GUARDED_GLOBAL_DESCRIPTORS =
  new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR(ACTION_TRANSPORT_GUARDED_GLOBAL_NAMES.length);
for (let index = 0; index < ACTION_TRANSPORT_GUARDED_GLOBAL_NAMES.length; index += 1) {
  ACTION_TRANSPORT_DEFINE_PROPERTY(ACTION_TRANSPORT_GUARDED_GLOBAL_DESCRIPTORS,
    ACTION_TRANSPORT_STRING(index), {
      value: ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(
        ACTION_TRANSPORT_INTRINSIC_GLOBAL, ACTION_TRANSPORT_GUARDED_GLOBAL_NAMES[index]
      ),
      enumerable: true, configurable: true, writable: true
    });
}

function nativeActionTransportDescriptorHasValue(descriptor) {
  return Boolean(descriptor && ACTION_TRANSPORT_REFLECT_APPLY(
    ACTION_TRANSPORT_HAS_OWN_PROPERTY, descriptor, ['value']));
}

function nativeActionTransportSameOwnDescriptor(left, right) {
  if (!left || !right
      || left.configurable !== right.configurable
      || left.enumerable !== right.enumerable) return false;
  const leftIsData = nativeActionTransportDescriptorHasValue(left);
  const rightIsData = nativeActionTransportDescriptorHasValue(right);
  if (leftIsData !== rightIsData) return false;
  if (leftIsData) {
    return ACTION_TRANSPORT_OBJECT_IS(left.value, right.value)
      && left.writable === right.writable;
  }
  return left.get === right.get && left.set === right.set;
}

function nativeActionTransportDescriptorSetMismatch(snapshot) {
  if (ACTION_TRANSPORT_GET_PROTOTYPE_OF(snapshot.target) !== snapshot.prototype) {
    return 'prototype-chain';
  }
  const currentKeys = ACTION_TRANSPORT_REFLECT_OWN_KEYS(snapshot.target);
  if (currentKeys.length !== snapshot.keys.length) return 'own-key-count';
  for (let index = 0; index < snapshot.keys.length; index += 1) {
    const key = snapshot.keys[index];
    let present = false;
    for (let currentIndex = 0; currentIndex < currentKeys.length; currentIndex += 1) {
      if (currentKeys[currentIndex] === key) {
        present = true;
        break;
      }
    }
    if (!present) return ACTION_TRANSPORT_STRING(key) + ':missing';
    const current = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(snapshot.target, key);
    if (!nativeActionTransportSameOwnDescriptor(current, snapshot.descriptors[index])) {
      return ACTION_TRANSPORT_STRING(key);
    }
  }
  return null;
}

function throwNativeActionIntrinsicMutation() {
  const error = new ACTION_TRANSPORT_ERROR_CONSTRUCTOR(
    'a Native provider changed a same-realm intrinsic before model scoring'
  );
  ACTION_TRANSPORT_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED',
    enumerable: true, configurable: true, writable: true
  });
  throw error;
}

function assertNativeActionTransportIntrinsicsUnchanged() {
  for (let index = 0; index < ACTION_TRANSPORT_GUARDED_PROTOTYPE_SNAPSHOTS.length; index += 1) {
    const snapshot = ACTION_TRANSPORT_GUARDED_PROTOTYPE_SNAPSHOTS[index];
    const mismatch = nativeActionTransportDescriptorSetMismatch(snapshot);
    if (mismatch !== null) throwNativeActionIntrinsicMutation();
  }
  for (let index = 0; index < ACTION_TRANSPORT_GUARDED_CONSTRUCTOR_SNAPSHOTS.length; index += 1) {
    const snapshot = ACTION_TRANSPORT_GUARDED_CONSTRUCTOR_SNAPSHOTS[index];
    const mismatch = nativeActionTransportDescriptorSetMismatch(snapshot);
    if (mismatch !== null) throwNativeActionIntrinsicMutation();
  }
  for (let index = 0; index < ACTION_TRANSPORT_GUARDED_GLOBAL_NAMES.length; index += 1) {
    const name = ACTION_TRANSPORT_GUARDED_GLOBAL_NAMES[index];
    const current = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(
      ACTION_TRANSPORT_INTRINSIC_GLOBAL, name
    );
    if (!nativeActionTransportSameOwnDescriptor(
      current, ACTION_TRANSPORT_GUARDED_GLOBAL_DESCRIPTORS[index]
    )) throwNativeActionIntrinsicMutation();
  }
}

const DEFAULT_ENDPOINTS = Object.freeze({
  state: 'pvp_battle_state.php',
  page: 'pvp_battle.php',
  action: 'pvp_battle_action.php'
});

const SOURCE_FIELD_SUMMARY_STATUSES = actionTransportSetFromArray([
  'absent', 'single_field', 'ambiguous_multiple_fields'
]);
const SOURCE_FIELD_STATE_CLASSES = actionTransportSetFromArray([
  'absent', 'undefined', 'null', 'empty_string', 'nonempty_string',
  'non_finite_number', 'number_zero', 'number_positive', 'number_negative',
  'boolean_true', 'boolean_false', 'empty_array', 'nonempty_array',
  'empty_object', 'nonempty_object', 'malformed_type'
]);
const EFFECT_SOURCE_FIELD_NAMES = Object.freeze(['effect', 'curse', 'status']);
const DURATION_SOURCE_FIELD_NAMES = Object.freeze(['duration_full_turns', 'duration_turns']);

function projectSourceFieldSummary(summary, allowedFieldNames) {
  const rawStatus = summary?.status;
  const rawField = summary?.field;
  const status = SOURCE_FIELD_SUMMARY_STATUSES.has(rawStatus)
    && (rawStatus !== 'single_field' || allowedFieldNames.includes(rawField))
    ? rawStatus : 'unavailable';
  const field = status === 'single_field' ? rawField : null;
  const safeState = value => SOURCE_FIELD_STATE_CLASSES.has(value) ? value : 'unavailable';
  const fieldStates = Object.fromEntries(allowedFieldNames.map(name => [
    name,
    safeState(summary?.fieldStates?.[name])
  ]));
  return Object.freeze({
    status,
    field,
    fieldState: field === null ? null : safeState(summary?.fieldState),
    fieldStates: Object.freeze(fieldStates)
  });
}

function requireRelativeEndpoint(value, label) {
  const isString = typeof value === 'string';
  const containsUnsafeCharacter = isString && Array.from(value).some(character => {
    const code = character.charCodeAt(0);
    return code === 0x5c || code <= 0x20 || code === 0x7f;
  });
  const unsafe = !isString || value.length === 0 || value.trim() !== value
    || containsUnsafeCharacter
    || value.startsWith('//')
    || /^[a-z][a-z0-9+.-]*:/i.test(value)
    || value.includes('?') || value.includes('#');
  if (unsafe) {
    fail('GAME_CLIENT_ACTION_ENDPOINT_INVALID',
      label + ' endpoint must be a nonempty relative path without a scheme, authority, query, fragment or URL-normalizing characters',
      { endpoint: label });
  }
  return value;
}

const REQUEST_TIMEOUT_MIN_MS = 1;
const REQUEST_TIMEOUT_MAX_MS = 120000;
const REQUEST_TIMEOUT_DEFAULT_MS = 15000;
const REQUEST_TIMEOUT_ERROR_CODE = 'GAME_CLIENT_ACTION_REQUEST_TIMEOUT';
const REQUEST_TIMEOUT_KINDS = actionTransportSetFromArray([
  'battle_state_get',
  'csrf_page_get',
  'action_post'
]);
const REQUEST_DEADLINE_ERRORS_BY_SIGNAL = new WeakMap();
const REQUEST_ABORT_ERRORS_BY_SIGNAL = new WeakMap();

function requestAbortErrorForSignal(signal) {
  return signal && (typeof signal === 'object' || typeof signal === 'function')
    ? REQUEST_ABORT_ERRORS_BY_SIGNAL.get(signal) || null
    : null;
}

function throwIfRequestAborted(signal) {
  const abortError = requestAbortErrorForSignal(signal);
  if (abortError) throw abortError;
}

function requestDeadlineTimeoutForSignal(signal) {
  return signal && (typeof signal === 'object' || typeof signal === 'function')
    ? REQUEST_DEADLINE_ERRORS_BY_SIGNAL.get(signal) || null
    : null;
}

function throwIfRequestDeadlineExpired(signal) {
  const timeoutError = requestDeadlineTimeoutForSignal(signal);
  if (timeoutError) throw timeoutError;
}

/**
 * Bound one complete transport operation, including response-body consumption.
 * Aborting is best-effort; the promise race also releases the poller when an
 * injected fetch/body reader ignores AbortSignal. These are network deadlines,
 * not game-turn timers or AI-defense detection.
 */
async function runWithRequestDeadline(requestKind, operation, {
  timeoutMs = REQUEST_TIMEOUT_DEFAULT_MS,
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
  AbortControllerImpl = globalThis.AbortController,
  requestSent = false,
  callerSignal = null
} = {}) {
  if (!REQUEST_TIMEOUT_KINDS.has(requestKind)) {
    fail('GAME_CLIENT_ACTION_REQUEST_KIND_INVALID', 'requestKind must be one of the maintained R245 transport request kinds');
  }
  if (typeof operation !== 'function') {
    fail('GAME_CLIENT_ACTION_REQUEST_OPERATION_REQUIRED', 'request operation must be a function');
  }
  if (!Number.isSafeInteger(timeoutMs)
      || timeoutMs < REQUEST_TIMEOUT_MIN_MS
      || timeoutMs > REQUEST_TIMEOUT_MAX_MS) {
    fail('GAME_CLIENT_ACTION_REQUEST_TIMEOUT_INVALID',
      'request timeout must be an integer from 1 through 120000 milliseconds', { timeoutMs });
  }
  if (typeof setTimeoutImpl !== 'function' || typeof clearTimeoutImpl !== 'function') {
    fail('GAME_CLIENT_ACTION_REQUEST_TIMER_REQUIRED', 'request deadline requires timeout and clear-timeout functions');
  }
  if (typeof AbortControllerImpl !== 'function') {
    fail('GAME_CLIENT_ACTION_ABORT_CONTROLLER_REQUIRED', 'request deadline requires AbortController support');
  }
  if (callerSignal != null) {
    if (requestKind !== 'battle_state_get') {
      fail('GAME_CLIENT_ACTION_CALLER_ABORT_NOT_ALLOWED',
        'caller cancellation is supported only for the read-only battle-state GET');
    }
    if (typeof callerSignal !== 'object'
        || typeof callerSignal.aborted !== 'boolean'
        || typeof callerSignal.addEventListener !== 'function'
        || typeof callerSignal.removeEventListener !== 'function') {
      fail('GAME_CLIENT_ACTION_ABORT_SIGNAL_INVALID',
        'callerSignal must expose aborted, addEventListener() and removeEventListener()');
    }
  }

  const controller = new AbortControllerImpl();
  if (!controller || !controller.signal
      || (typeof controller.signal !== 'object' && typeof controller.signal !== 'function')
      || typeof controller.abort !== 'function') {
    fail('GAME_CLIENT_ACTION_ABORT_CONTROLLER_INVALID', 'AbortController must expose an object signal and abort()');
  }

  let timerId;
  let timerCreated = false;
  let rejectTimeout;
  let rejectCallerAbort = null;
  let callerAbortListener = null;
  const timeoutPromise = new Promise((resolve, reject) => {
    rejectTimeout = reject;
  });
  const callerAbortPromise = callerSignal == null ? null : new Promise((resolve, reject) => {
    rejectCallerAbort = reject;
  });
  // Do not schedule the operation until the deadline itself is installed. A
  // throwing/incompatible timer implementation must never let a POST proceed
  // without the request bound that the caller configured.
  try {
    timerId = setTimeoutImpl(() => {
      if (requestAbortErrorForSignal(controller.signal)) return;
      const error = new Error(requestKind + ' exceeded its ' + timeoutMs + ' ms transport request deadline');
      error.name = 'TimeoutError';
      error.code = REQUEST_TIMEOUT_ERROR_CODE;
      error.requestKind = requestKind;
      error.timeoutMs = timeoutMs;
      try {
        error.requestSent = typeof requestSent === 'function'
          ? requestSent() === true : requestSent === true;
      } catch (_) {
        error.requestSent = false;
      }
      REQUEST_DEADLINE_ERRORS_BY_SIGNAL.set(controller.signal, error);
      try { controller.abort(error); } catch (_) { /* promise race still enforces the deadline */ }
      rejectTimeout(error);
    }, timeoutMs);
    timerCreated = true;
  } catch (cause) {
    fail('GAME_CLIENT_ACTION_REQUEST_TIMER_FAILED',
      'request deadline timer could not be installed; transport operation was not started', {
        cause: cause && cause.message ? cause.message : String(cause)
      });
  }

  if (callerSignal != null) {
    callerAbortListener = () => {
      // Preserve whichever terminal condition happened first. This keeps the
      // existing request-deadline classification authoritative at its edge.
      if (requestDeadlineTimeoutForSignal(controller.signal)
          || requestAbortErrorForSignal(controller.signal)) return;
      const error = new Error(requestKind + ' was cancelled by its caller');
      error.name = 'AbortError';
      error.code = 'GAME_CLIENT_ACTION_REQUEST_ABORTED';
      error.requestKind = requestKind;
      error.requestSent = false;
      REQUEST_ABORT_ERRORS_BY_SIGNAL.set(controller.signal, error);
      try { controller.abort(error); } catch (_) { /* the cancellation race still releases the caller */ }
      rejectCallerAbort(error);
    };
    try {
      // Register before checking 'aborted' so an abort racing this setup cannot
      // be missed. The external signal is never forwarded directly to fetch;
      // only the composed, request-local controller signal leaves this helper.
      callerSignal.addEventListener('abort', callerAbortListener, { once: true });
      if (callerSignal.aborted === true) callerAbortListener();
    } catch (cause) {
      if (timerCreated) {
        timerCreated = false;
        try { clearTimeoutImpl(timerId); } catch (_) { /* preserve validation failure */ }
      }
      try { callerSignal.removeEventListener('abort', callerAbortListener); } catch (_) { /* best effort */ }
      fail('GAME_CLIENT_ACTION_ABORT_SIGNAL_INVALID',
        'callerSignal could not be observed for cancellation', {
          cause: cause && cause.message ? cause.message : String(cause)
        });
    }
  }

  // Start the operation synchronously after the deadline is installed and the
  // caller signal is observed. A pre-aborted caller never starts a fetch.
  // Synchronous adapter throws use the same race/cleanup path as async errors.
  let operationPromise;
  try {
    const timeoutError = requestDeadlineTimeoutForSignal(controller.signal);
    const abortError = requestAbortErrorForSignal(controller.signal);
    operationPromise = timeoutError || abortError
      ? Promise.reject(timeoutError || abortError)
      : Promise.resolve(operation(controller.signal));
  } catch (error) {
    operationPromise = Promise.reject(error);
  }
  operationPromise = operationPromise.catch(error => {
    const timeoutError = requestDeadlineTimeoutForSignal(controller.signal);
    if (timeoutError) throw timeoutError;
    const abortError = requestAbortErrorForSignal(controller.signal);
    if (abortError) throw abortError;
    throw error;
  });

  try {
    const pending = [operationPromise, timeoutPromise];
    if (callerAbortPromise) pending.push(callerAbortPromise);
    return await Promise.race(pending);
  } finally {
    if (callerSignal != null && callerAbortListener) {
      try { callerSignal.removeEventListener('abort', callerAbortListener); } catch (_) { /* do not mask result */ }
      callerAbortListener = null;
    }
    if (timerCreated) {
      timerCreated = false;
      try { clearTimeoutImpl(timerId); } catch (_) { /* do not mask the request result */ }
    }
  }
}

// R408: transport-level production lock.  The source-admission registry is
// intentionally empty and the current-viewer/legal-action/model/reconciliation
// qualification chain is not complete.  This is enforced at the POST boundary,
// not merely advertised as release metadata.
const PRODUCTION_SUBMISSION_RELEASE_LOCK = Object.freeze({
  enabled: false,
  code: 'VEYRA_PRODUCTION_SUBMISSION_NOT_QUALIFIED',
  reason: 'The canonical rule-derived action domain is trusted; production remains locked pending independently admitted source/controller evidence, source-linked accepted actions, complete replay/reconciliation, and final model qualification',
  sourceAdmissionRegistryEntries: 0,
  canonicalActionDomainTrusted: true,
  serverExportedLegalActionSetRequired: false,
  acceptedActionEvidenceComplete: false,
  realMatchQualification: false,
  modelQualification: false,
  reconciliationQualification: false
});

function productionSubmissionDisabledError() {
  const error = new Error(PRODUCTION_SUBMISSION_RELEASE_LOCK.reason);
  error.code = PRODUCTION_SUBMISSION_RELEASE_LOCK.code;
  error.requestSent = false;
  error.productionSubmission = PRODUCTION_SUBMISSION_RELEASE_LOCK;
  return error;
}

function fail(code, message, details = {}) {
  const error = new ACTION_TRANSPORT_ERROR_CONSTRUCTOR(message);
  ACTION_TRANSPORT_DEFINE_PROPERTY(error, 'code', {
    value: code, enumerable: true, configurable: true, writable: true
  });
  if (details && (typeof details === 'object' || typeof details === 'function')) {
    let keys = [];
    try {
      keys = ACTION_TRANSPORT_REFLECT_OWN_KEYS(details);
    } catch (_) {
      keys = [];
    }
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      let descriptor;
      try {
        descriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(details, key);
      } catch (_) {
        continue;
      }
      if (!descriptor || !ACTION_TRANSPORT_REFLECT_APPLY(
        ACTION_TRANSPORT_HAS_OWN_PROPERTY, descriptor, ['value'])) continue;
      ACTION_TRANSPORT_DEFINE_PROPERTY(error, key, {
        value: descriptor.value, enumerable: true, configurable: true, writable: true
      });
    }
  }
  throw error;
}

function objectAt(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    fail('GAME_CLIENT_ACTION_OBJECT_MISSING', `${path} must be an object`, { path });
  }
  return value;
}

// Read only own data properties at the R245 trust boundary. Missing/inherited
// values remain unavailable; accessors fail before a value can execute code.
function readOwnActionStateField(record, key, path, { rejectInherited = false } = {}) {
  // Descriptor/prototype reflection is an untrusted boundary: a Proxy trap may
  // execute or throw an arbitrary value. Never inspect that thrown value.
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(record, key);
  } catch {
    fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
      path + ' descriptor could not be inspected', { path, valueType: 'reflection_error' });
  }
  if (!descriptor) {
    if (rejectInherited) {
      // A genuinely absent field retains the documented legacy fallback.
      // A value supplied anywhere on the prototype chain is not absence.
      // Bound traversal and detect Proxy-reported cycles so hostile response
      // objects cannot hang request construction.
      let prototype;
      try {
        prototype = Object.getPrototypeOf(record);
      } catch {
        fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
          path + ' prototype chain could not be inspected',
          { path, valueType: 'reflection_error' });
      }
      const seenPrototypes = actionTransportSetFromArray([record]);
      let prototypeDepth = 0;
      while (prototype !== null) {
        if (seenPrototypes.has(prototype)) {
          fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
            path + ' prototype chain contains a cycle',
            { path, valueType: 'prototype_cycle' });
        }
        if (prototypeDepth >= 128) {
          fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
            path + ' prototype chain exceeds the inspection limit',
            { path, valueType: 'prototype_depth_limit' });
        }
        seenPrototypes.add(prototype);
        prototypeDepth += 1;

        let inherited;
        try {
          inherited = Object.getOwnPropertyDescriptor(prototype, key);
        } catch {
          fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
            path + ' prototype descriptor could not be inspected',
            { path, valueType: 'reflection_error' });
        }
        if (inherited) {
          fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
            path + ' must be an own data property', { path, valueType: 'inherited' });
        }
        try {
          prototype = Object.getPrototypeOf(prototype);
        } catch {
          fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
            path + ' prototype chain could not be inspected',
            { path, valueType: 'reflection_error' });
        }
      }
    }
    return undefined;
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
      path + ' must be an own data property', { path, valueType: 'accessor' });
  }
  return descriptor.value;
}


function ownEnumerableActionStateKeys(record, path) {
  try {
    return Object.keys(record);
  } catch {
    fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
      path + ' own keys could not be enumerated',
      { path, valueType: 'reflection_error' });
  }
}

const GAME_CLIENT_LIVE_ROSTER_SOURCE_FIELDS = Object.freeze([
  'key', 'alive', 'hp', 'hp_max', 'shield', 'tokens',
  'advanced_resource', 'advanced_resource_max',
  'advanced_resource_name', 'advanced_class_name'
]);

const GAME_CLIENT_LIVE_ROSTER_NUMERIC_FIELDS = actionTransportSetFromArray([
  'hp', 'hp_max', 'shield', 'tokens', 'advanced_resource', 'advanced_resource_max'
]);

// Snapshot the exact live values used for native/source roster comparison
// before invoking the page-provided Engine-input callback. That callback gets
// the response for its own adapter work, but cannot mutate what this boundary
// compares or cause a later ordinary read to execute a caller accessor.
function snapshotGameClientLiveRosterByKey(payload) {
  const teams = objectAt(
    readOwnActionStateField(payload, 'teams', 'teams', { rejectInherited: true }),
    'teams'
  );
  const liveUnitsByKey = new Map();

  for (const side of ['ally', 'enemy']) {
    const sidePath = 'teams.' + side;
    const sideState = objectAt(
      readOwnActionStateField(teams, side, sidePath, { rejectInherited: true }),
      sidePath
    );
    const playersPath = sidePath + '.players_by_num';
    const players = objectAt(
      readOwnActionStateField(sideState, 'players_by_num', playersPath, { rejectInherited: true }),
      playersPath
    );

    // Object.keys preserves the previous own/enumerable/string-slot domain.
    // It never obtains a row value; every row is read below by descriptor.
    const slots = ownEnumerableActionStateKeys(players, playersPath);

    for (const slot of slots) {
      const rowPath = playersPath + '.' + slot;
      const row = objectAt(
        readOwnActionStateField(players, slot, rowPath, { rejectInherited: true }),
        rowPath
      );
      const source = Object.create(null);

      for (const field of GAME_CLIENT_LIVE_ROSTER_SOURCE_FIELDS) {
        const fieldPath = rowPath + '.' + field;
        const value = readOwnActionStateField(row, field, fieldPath, { rejectInherited: true });
        const valueType = typeof value;
        if (value != null && (valueType === 'object' || valueType === 'function')) {
          fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
            fieldPath + ' must be a primitive source value',
            { path: fieldPath, valueType });
        }
        if (GAME_CLIENT_LIVE_ROSTER_NUMERIC_FIELDS.has(field) && valueType === 'symbol') {
          fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
            fieldPath + ' must not be a Symbol numeric value',
            { path: fieldPath, valueType: 'symbol' });
        }
        Object.defineProperty(source, field, {
          value,
          enumerable: true,
          writable: false,
          configurable: false
        });
      }

      const keyPath = rowPath + '.key';
      const key = nonEmptyString(source.key, keyPath);
      if (liveUnitsByKey.has(key)) {
        fail('GAME_CLIENT_ENGINE_DUPLICATE_LIVE_BATTLE_KEY',
          'live battle key ' + key + ' is duplicated', { key });
      }

      const numeric = field => source[field] == null ? null : Number(source[field]);
      const text = field => source[field] == null ? null : String(source[field]);
      const advancedClassText = text('advanced_class_name');
      let className;
      if (advancedClassText !== null && advancedClassText.trim() !== '') {
        // Preserve the source consumer's conditional fallback: role is not
        // inspected at all when advanced_class_name is already usable.
        className = advancedClassText;
      } else {
        const rolePath = rowPath + '.role';
        const roleValue = readOwnActionStateField(row, 'role', rolePath, { rejectInherited: true });
        const roleType = typeof roleValue;
        if (roleValue != null && (roleType === 'object' || roleType === 'function')) {
          fail('GAME_CLIENT_ACTION_OWN_DATA_FIELD_INVALID',
            rolePath + ' must be a primitive source value',
            { path: rolePath, valueType: roleType });
        }
        className = roleValue == null ? null : String(roleValue);
      }

      liveUnitsByKey.set(key, {
        key,
        side,
        alive: Boolean(source.alive),
        hp: numeric('hp'),
        maxHP: numeric('hp_max'),
        shield: numeric('shield'),
        tokens: numeric('tokens'),
        resource: numeric('advanced_resource'),
        resourceMax: numeric('advanced_resource_max'),
        resourceName: text('advanced_resource_name'),
        className
      });
    }
  }

  return liveUnitsByKey;
}

function readCurrentViewerModeProfileBindingForActor({
  actor, actorId, actorBattleKey, descriptorState, rootConstruction, viewerSide
} = {}) {
  try {
    if (!actor || typeof actor !== 'object'
        || !descriptorState || typeof descriptorState !== 'object'
        || !rootConstruction || typeof rootConstruction !== 'object') return null;
    const profileDescriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(
      actor, 'currentCombatProfile');
    if (!nativeActionTransportDescriptorHasValue(profileDescriptor)
        || !profileDescriptor.value || typeof profileDescriptor.value !== 'object') return null;
    const binding = gameClientState.readNativeR244CurrentViewerProfileBinding(
      actor, profileDescriptor.value);
    if (!binding || typeof binding !== 'object') return null;
    const expectedResponseIdentity =
      SourceResponseIdentity.getNormalizedR244SourceResponseIdentity(descriptorState);
    if (!expectedResponseIdentity) return null;
    const fields = [
      ['sourceResponseIdentity', expectedResponseIdentity],
      ['actorId', actorId],
      ['actorUnitKey', actorBattleKey],
      ['actorSide', viewerSide],
      ['viewerUserId', descriptorState.me?.userId],
      ['pageUserId', rootConstruction.pageUserId],
      ['pageUserIdType', rootConstruction.pageUserIdType],
      ['matchId', rootConstruction.matchId],
      ['turnNo', rootConstruction.turnNo],
      ['lastLogId', rootConstruction.lastLogId]
    ];
    for (let index = 0; index < fields.length; index += 1) {
      const field = fields[index][0];
      const expected = fields[index][1];
      const descriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(binding, field);
      if (!nativeActionTransportDescriptorHasValue(descriptor)
          || (field === 'matchId' || field === 'viewerUserId' || field === 'actorUnitKey'
            ? ACTION_TRANSPORT_STRING(descriptor.value) !== ACTION_TRANSPORT_STRING(expected)
            : descriptor.value !== expected)) return null;
    }
    const modeDescriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(binding, 'mode');
    if (!nativeActionTransportDescriptorHasValue(modeDescriptor)
        || (modeDescriptor.value !== 'solo' && modeDescriptor.value !== 'team'
          && modeDescriptor.value !== null)) return null;
    return binding;
  } catch (_) {
    return null;
  }
}

function nonEmptyString(value, path) {
  if (value == null || String(value).trim() === '') {
    fail('GAME_CLIENT_ACTION_FIELD_MISSING', `${path} must be a nonempty value`, { path });
  }
  return String(value);
}

function finiteInteger(value, path, min = 0) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min) {
    fail('GAME_CLIENT_ACTION_INTEGER_INVALID', `${path} must be a safe integer >= ${min}`, { path, value });
  }
  return number;
}

// A turn number participates in the reconciliation proof. Accept only a
// source JSON number, not values coerced by Number() (true/null/blank strings).
function exactTurnNumber(value, path, min = 0) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) {
    fail('GAME_CLIENT_ACTION_INTEGER_INVALID', `${path} must be a JSON-number safe integer >= ${min}`, { path, value });
  }
  return value;
}

function explicitRequestLogCursor(value) {
  const valid = typeof value === 'number'
    ? Number.isSafeInteger(value) && value >= 0
    : typeof value === 'string' && value.length > 0
      && value.trim() === value
      && [...value].every(character => character >= '0' && character <= '9')
      && Number.isSafeInteger(Number(value));
  if (!valid) {
    fail('GAME_CLIENT_ACTION_LOG_CURSOR_REQUIRED',
      'the exact nonnegative safe-integer since_log_id used for this state response is required');
  }
  return Number(value);
}

const AUTO_PLAYER_LEDGER_RECONCILIATION_STATUSES = actionTransportSetFromArray([
  'outcome_unknown_requires_fresh_state',
  'already_accepted_this_turn',
  'server_rejected_this_turn',
  'reconciliation_blocked'
]);
const AUTO_PLAYER_SUBMISSION_OUTCOME_STATUSES = actionTransportSetFromArray([
  'outcome_unknown_requires_fresh_state',
  'already_accepted_this_turn',
  'server_rejected_this_turn',
  'reconciliation_blocked',
  'accepted',
  'ambiguous',
  'rejected',
  'already_pending'
]);

function resolveGameClientAutoPlayerCursor({
  requestedSinceLogId,
  currentLastLogId,
  submissionLastLogId = null,
  status = null,
  reconciliation = null
} = {}) {
  const requestedCursor = explicitRequestLogCursor(requestedSinceLogId);
  const currentCursor = currentLastLogId == null
    ? requestedCursor : explicitRequestLogCursor(currentLastLogId);
  if (AUTO_PLAYER_LEDGER_RECONCILIATION_STATUSES.has(status)) {
    const expectedCursor = reconciliation?.expectedSinceLogId;
    return Number.isSafeInteger(expectedCursor) && expectedCursor >= 0
      ? expectedCursor : requestedCursor;
  }
  if (AUTO_PLAYER_SUBMISSION_OUTCOME_STATUSES.has(status)) return requestedCursor;
  if (submissionLastLogId == null) return currentCursor;
  return Math.max(currentCursor, explicitRequestLogCursor(submissionLastLogId));
}

function strictObservedNonNegativeInteger(value, path) {
  const number = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  if (!Number.isSafeInteger(number) || number < 0) {
    fail('GAME_CLIENT_ACTION_SKILL_COST_UNVERIFIED', path + ' is not an explicit nonnegative safe-integer cost', {
      path, value, valueType: value === null ? 'null' : typeof value
    });
  }
  return number;
}
function mapMatchIdentityError(error) {
  const codes = {
    GAME_CLIENT_MATCH_IDENTITY_INVALID: 'GAME_CLIENT_ACTION_MATCH_ID_INVALID',
    GAME_CLIENT_MATCH_IDENTITY_REQUIRED: 'GAME_CLIENT_ACTION_MATCH_ID_MISSING',
    GAME_CLIENT_MATCH_IDENTITY_CONFLICT: 'GAME_CLIENT_ACTION_MATCH_ID_CONFLICT',
    GAME_CLIENT_MATCH_IDENTITY_MISMATCH: 'GAME_CLIENT_ACTION_MATCH_ID_MISMATCH'
  };
  if (error && error.code === 'GAME_CLIENT_MATCH_IDENTITY_INVALID'
      && error.field === 'requestedMatchId') {
    error.code = 'GAME_CLIENT_ACTION_MATCH_ID_EXPECTED_INVALID';
  } else if (codes[error && error.code]) {
    error.code = codes[error.code];
  }
  return error;
}

function resolveGameClientResponseMatchIdentity(payload, expectedMatchId = null, context = 'battle-state response', options = {}) {
  try {
    const identity = gameClientState.resolveGameClientMatchIdentity(payload, {
      expectedMatchId, allowMissing: options.allowMissing === true, context
    });
    if (!identity) return null;
    return Object.freeze({
      matchId: identity.matchId,
      matchIdString: identity.matchIdString,
      sources: Object.freeze(identity.sources.map(row => Object.freeze({
        field: row.field, value: row.value, rawValue: row.rawValue
      })))
    });
  } catch (error) {
    throw mapMatchIdentityError(error);
  }
}

function observedSkillCostEvidence(skill, field, integer) {
  const raw = gameClientState.captureGameClientCostFieldEvidence(skill, field);
  // Preserve current modeled fallback behavior pending Issue #152 source proof.
  // Raw value/presence stays separate from the effective page-style value.
  const parsedInput = raw.fallbackApplied ? 0 : raw.rawValue;
  const effectiveValue = integer ? Number.parseInt(String(parsedInput), 10) : Number(parsedInput);
  if (!Number.isFinite(effectiveValue)) {
    fail('GAME_CLIENT_SKILL_NUMBER_INVALID', 'me.skills.' + field + ' is not numerically usable by the modeled client', {
      path: 'me.skills.' + field, rawType: raw.rawType, rawValue: raw.rawValue
    });
  }
  return Object.freeze({
    ...raw,
    observedValue: raw.fallbackApplied ? null : effectiveValue,
    effectiveValue,
    effectiveValueSource: raw.fallbackApplied ? 'modeled_client_zero_fallback_not_live_verified' : 'same_response_raw_value'
  });
}

function requireContiguousResponseLogCursor(payload, { matchId, sinceLogId } = {}) {
  const requestSinceLogId = explicitRequestLogCursor(sinceLogId);
  const batch = extractLiveCombatStatObservationsResearch246(payload, {
    sinceLogId: requestSinceLogId,
    includeRosterState: false
  });
  if (batch.matchId != null && matchId != null && String(batch.matchId) !== String(matchId)) {
    fail('GAME_CLIENT_ACTION_LOG_MATCH_ID_MISMATCH', 'R246 log observation belongs to a different match', {
      expectedMatchId: String(matchId), actualMatchId: String(batch.matchId)
    });
  }
  if (batch.cursor.assessed !== true || batch.cursor.status !== 'contiguous_response_batch_only') {
    fail('GAME_CLIENT_ACTION_LOG_CURSOR_GAP', 'decision is blocked because this response does not prove contiguous logs from the exact requested cursor', {
      matchId: batch.matchId == null ? null : String(batch.matchId),
      cursor: batch.cursor,
      requestedSinceLogId: requestSinceLogId,
      reportedLastLogId: batch.lastLogId
    });
  }
  return Object.freeze({
    matchId: batch.matchId == null ? null : String(batch.matchId),
    // Bind the cursor receipt to the exact response turn, so a prior-turn
    // contiguous cursor cannot be paired with a separately observed new turn.
    turnNo: batch.turnNo,
    cursor: Object.freeze({ ...batch.cursor }),
    lastLogId: batch.lastLogId
  });
}
function observedSkillTokenCost(skill) {
  return observedSkillCostEvidence(skill, 'cost', true);
}

function observedSkillResourceCost(skill) {
  return observedSkillCostEvidence(skill, 'resource_cost', false);
}
function currentManualTurn(payload, { pageUserId, myBattleSide, expectedTurnNo = null, expectedMatchId = null } = {}) {
  objectAt(payload, 'battleState');
  const matchIdentity = resolveGameClientResponseMatchIdentity(payload, expectedMatchId);
  const match = objectAt(readOwnActionStateField(payload, 'match', 'match'), 'match');
  const me = objectAt(readOwnActionStateField(payload, 'me', 'me'), 'me');
  const turn = objectAt(readOwnActionStateField(payload, 'turn', 'turn'), 'turn');
  const viewerValue = readOwnActionStateField(payload, 'viewer', 'viewer');
  const viewer = viewerValue && typeof viewerValue === 'object' && !Array.isArray(viewerValue)
    ? viewerValue : {};
  if (readOwnActionStateField(payload, 'ok', 'ok') !== true) {
    fail('GAME_CLIENT_ACTION_STATE_NOT_OK', 'battle state must have ok:true');
  }
  if (pageUserId === undefined || pageUserId === null) {
    fail('GAME_CLIENT_ACTION_PAGE_USER_ID_REQUIRED', 'page-injected USER_ID is required; the game page compares turn.user_id with strict equality');
  }
  if (!['ally', 'enemy'].includes(myBattleSide)) throw new TypeError('myBattleSide must be ally or enemy');
  const turnNo = exactTurnNumber(
    readOwnActionStateField(match, 'turn_no', 'match.turn_no'), 'match.turn_no', 0);
  const turnKey = readOwnActionStateField(turn, 'key', 'turn.key');
  if (typeof turnKey !== 'string' || turnKey.trim() === '') {
    fail('GAME_CLIENT_ACTION_FIELD_TYPE_INVALID',
      'turn.key must be a nonempty string', { path: 'turn.key' });
  }
  const turnSide = readOwnActionStateField(turn, 'side', 'turn.side');
  const turnUserId = readOwnActionStateField(turn, 'user_id', 'turn.user_id');
  const meUserId = readOwnActionStateField(me, 'user_id', 'me.user_id');
  const matchEnded = readOwnActionStateField(match, 'ended', 'match.ended');
  const meInMatch = readOwnActionStateField(me, 'in_match', 'me.in_match');
  const meAlive = readOwnActionStateField(me, 'alive', 'me.alive');
  const teams = objectAt(
    readOwnActionStateField(payload, 'teams', 'teams', { rejectInherited: true }), 'teams');
  const rosterBySide = new Map();
  const rosterSlotsBySide = new Map();
  const teamCounts = ['ally', 'enemy'].map(side => {
    const sidePath = 'teams.' + side;
    const sideState = objectAt(
      readOwnActionStateField(teams, side, sidePath, { rejectInherited: true }), sidePath);
    const playersPath = sidePath + '.players_by_num';
    const players = objectAt(
      readOwnActionStateField(sideState, 'players_by_num', playersPath, { rejectInherited: true }),
      playersPath);
    const slots = ownEnumerableActionStateKeys(players, playersPath);
    rosterBySide.set(side, players);
    rosterSlotsBySide.set(side, slots);
    return slots.length;
  });
  // The turn key is part of the same actor identity as turn.user_id and
  // turn.side. Resolve each roster slot through its own descriptor so neither
  // a row accessor nor an accessor-backed key can run during identity proof.
  const turnKeySides = [];
  const turnKeyRows = [];
  for (const side of ['ally', 'enemy']) {
    const players = rosterBySide.get(side);
    for (const slot of rosterSlotsBySide.get(side)) {
      const rowPath = 'teams.' + side + '.players_by_num.' + slot;
      const unit = objectAt(
        readOwnActionStateField(players, slot, rowPath, { rejectInherited: true }), rowPath);
      const unitKey = readOwnActionStateField(unit, 'key', rowPath + '.key', { rejectInherited: true });
      if (unitKey === turnKey) {
        turnKeySides.push(side);
        turnKeyRows.push(unit);
      }
    }
  }
  const isPartyMatch = teamCounts.some(count => count > 1);
  const partyLeaderValue = readOwnActionStateField(viewer, 'is_party_leader', 'viewer.is_party_leader');
  // Retain exact party-leadership evidence for team-wide controls and
  // diagnostics. It does not gate this account's own fresh character turn.
  const isPartyLeader = typeof partyLeaderValue === 'boolean' ? partyLeaderValue : null;
  const partyLeadershipStatus = !isPartyMatch ? 'not_required_1v1'
    : isPartyLeader === true ? 'verified_match_leader'
      : isPartyLeader === false ? 'not_match_leader' : 'match_leader_status_unavailable';
  const reasons = [];
  if (matchEnded === true) reasons.push('match_ended');
  else if (matchEnded !== false) reasons.push('match_end_state_unavailable');
  if (meInMatch === false) reasons.push('viewer_not_in_match');
  else if (meInMatch !== true) reasons.push('viewer_match_membership_state_unavailable');
  const validUserIdentity = value => (typeof value === 'number'
    ? Number.isSafeInteger(value) && value >= 0
    : typeof value === 'string' && value.trim().length > 0);
  if (!validUserIdentity(pageUserId) || !validUserIdentity(meUserId)
      || meUserId !== pageUserId) reasons.push('account_identity_mismatch');
  if (!validUserIdentity(turnUserId) || turnUserId !== pageUserId) {
    reasons.push('not_viewer_user_turn_strict_identity');
  }
  if (turnSide !== myBattleSide) reasons.push('turn_side_mismatch');
  if (turnKeySides.length !== 1) reasons.push('turn_key_roster_membership_missing_or_ambiguous');
  else {
    if (turnKeySides[0] !== turnSide || turnSide !== myBattleSide) {
      reasons.push('turn_key_side_mismatch');
    }
    const rosterUserId = readOwnActionStateField(
      turnKeyRows[0], 'user_id', 'teams.' + turnKeySides[0] + '.players_by_num.<turn-key>.user_id',
      { rejectInherited: true });
    if (!validUserIdentity(rosterUserId) || rosterUserId !== turnUserId) {
      reasons.push('turn_roster_user_identity_mismatch');
    }
  }
  if (meAlive === false) reasons.push('viewer_not_alive');
  else if (meAlive !== true) reasons.push('viewer_alive_state_unavailable');
  // Party leadership and the specific server permission are required by
  // team-wide controls only; they do not restrict a personal own-turn action.
  // viewer.can_act and match.auto_play remain diagnostics, not authority gates:
  // the spectator/client view can omit or misreport client-side autoplay state.
  // The action endpoint decides whether the constructed action is accepted.
  if (expectedTurnNo != null && turnNo !== finiteInteger(expectedTurnNo, 'expectedTurnNo', 0)) {
    reasons.push('turn_number_changed');
  }
  const message = reasons.length > 0
    ? 'VEYRA cannot verify the current actor eligibility state. No action will be submitted.' : null;
  return {
    eligible: reasons.length === 0,
    reasons,
    message,
    isPartyMatch,
    isPartyLeader,
    partyLeadershipStatus,
    actionAuthority: 'live_account_turn_identity_plus_action_endpoint_response',
    turnNo,
    turnKey,
    myBattleSide,
    pageUserId,
    pageUserIdType: typeof pageUserId,
    turnUserIdType: typeof turnUserId,
    matchId: matchIdentity.matchId,
    matchIdentity
  };
}

function targetLookupFromState(payload) {
  const teams = objectAt(
    readOwnActionStateField(payload, 'teams', 'teams', { rejectInherited: true }), 'teams');
  const lookup = new Map();
  for (const side of ['ally', 'enemy']) {
    const sidePath = 'teams.' + side;
    const sideState = objectAt(
      readOwnActionStateField(teams, side, sidePath, { rejectInherited: true }), sidePath);
    const playersPath = sidePath + '.players_by_num';
    const players = objectAt(
      readOwnActionStateField(sideState, 'players_by_num', playersPath, { rejectInherited: true }),
      playersPath);
    for (const slot of ownEnumerableActionStateKeys(players, playersPath)) {
      const rowPath = playersPath + '.' + slot;
      const unit = objectAt(
        readOwnActionStateField(players, slot, rowPath, { rejectInherited: true }), rowPath);
      const key = readOwnActionStateField(unit, 'key', rowPath + '.key', { rejectInherited: true });
      if (typeof key !== 'string' || key.trim() === '') {
        fail('GAME_CLIENT_ACTION_FIELD_TYPE_INVALID',
          rowPath + '.key must be a nonempty string', { path: rowPath + '.key' });
      }
      const aliveValue = readOwnActionStateField(unit, 'alive', rowPath + '.alive',
        { rejectInherited: true });
      const hpValue = readOwnActionStateField(unit, 'hp', rowPath + '.hp',
        { rejectInherited: true });
      let hp = null;
      if (hpValue !== null && hpValue !== undefined) {
        const hpType = typeof hpValue;
        if (!['number', 'string', 'boolean', 'bigint'].includes(hpType)) {
          fail('GAME_CLIENT_ACTION_FIELD_TYPE_INVALID',
            rowPath + '.hp must be a primitive numeric value', { path: rowPath + '.hp' });
        }
        hp = Number(hpValue);
      }
      if (lookup.has(key)) fail('GAME_CLIENT_ACTION_DUPLICATE_BATTLE_KEY', `battle key ${key} appears more than once`, { key });
      lookup.set(key, { key, side, alive: Boolean(aliveValue), hp, slot });
    }
  }
  return lookup;
}

/**
 * Convert one headless native action to the exact single-target page request.
 * `nativeIdToBattleKey` is explicit because native actor IDs and browser
 * `turn.key` values are different identity domains unless the caller maps them.
 */
function buildGameClientUseSkillRequest({
  payload,
  action,
  pageUserId,
  myBattleSide,
  nativeActorId,
  actorBattleKey,
  nativeIdToBattleKey,
  matchId,
  lastLogId
} = {}) {
  const matchIdentity = resolveGameClientResponseMatchIdentity(payload, matchId);
  const turn = currentManualTurn(payload, { pageUserId, myBattleSide, expectedMatchId: matchId });
  if (!turn.eligible) {
    fail('GAME_CLIENT_ACTION_NOT_CURRENT_ACTOR_TURN', 'the live state does not identify this account as the living current actor', {
      reasons: turn.reasons, turnNo: turn.turnNo
    });
  }
  objectAt(action, 'chosenAction');
  const resolvedNativeActorId = nonEmptyString(nativeActorId ?? action.actorId, 'nativeActorId');
  if (String(action.actorId ?? '') !== resolvedNativeActorId) {
    fail('GAME_CLIENT_ACTION_ACTOR_ID_MISMATCH', 'chosen action actorId does not match the explicit native actor mapping', {
      actionActorId: action.actorId ?? null, nativeActorId: resolvedNativeActorId
    });
  }
  const resolvedActorBattleKey = nonEmptyString(actorBattleKey, 'actorBattleKey');
  if (resolvedActorBattleKey !== turn.turnKey) {
    fail('GAME_CLIENT_ACTION_ACTOR_BATTLE_KEY_MISMATCH', 'explicit actor battle key does not match live turn.key', {
      actorBattleKey: resolvedActorBattleKey, turnKey: turn.turnKey
    });
  }
  if (!nativeIdToBattleKey || typeof nativeIdToBattleKey !== 'object' || Array.isArray(nativeIdToBattleKey)) {
    fail('GAME_CLIENT_ACTION_ID_MAP_REQUIRED', 'nativeIdToBattleKey must explicitly map native roster IDs to browser battle keys');
  }
  const actorMappedKey = nativeIdToBattleKey[resolvedNativeActorId];
  if (String(actorMappedKey ?? '') !== resolvedActorBattleKey) {
    fail('GAME_CLIENT_ACTION_ACTOR_ID_MAP_MISMATCH', 'native actor ID mapping does not resolve to live turn.key', {
      nativeActorId: resolvedNativeActorId,
      mappedBattleKey: actorMappedKey == null ? null : String(actorMappedKey),
      turnKey: turn.turnKey
    });
  }
  const liveActorRow = targetLookupFromState(payload).get(resolvedActorBattleKey);
  if (!liveActorRow || liveActorRow.side !== turn.myBattleSide) {
    fail('GAME_CLIENT_ACTION_ACTOR_SIDE_MISMATCH',
      'mapped current actor must belong to the authenticated viewer turn side');
  }

  const skill = objectAt(action.skill, 'chosenAction.skill');
  const skillName = nonEmptyString(skill.name, 'chosenAction.skill.name');
  if (!Array.isArray(payload.me.skills)) {
    fail('GAME_CLIENT_ACTION_SKILL_INVENTORY_MISSING', 'live me.skills must be present before submitting a skill');
  }
  const liveSkillIds = payload.me.skills.filter(row => row && row.id != null).map(row => String(row.id));
  if (actionTransportSetFromArray(liveSkillIds).size !== liveSkillIds.length) {
    fail('GAME_CLIENT_ACTION_SKILL_ID_DUPLICATE', 'live me.skills contains duplicate IDs; exact skill-ID mapping is ambiguous', { liveSkillIds });
  }
  const matchingSkills = payload.me.skills.filter(row => row && String(row.name || '') === skillName);
  if (matchingSkills.length !== 1) {
    fail(matchingSkills.length === 0 ? 'GAME_CLIENT_ACTION_SKILL_NOT_IN_LIVE_INVENTORY' : 'GAME_CLIENT_ACTION_SKILL_ID_AMBIGUOUS',
      `selected skill ${skillName} must resolve to exactly one live me.skills row`, { skillName, matchCount: matchingSkills.length });
  }
  const liveSkill = objectAt(matchingSkills[0], `me.skills[${skillName}]`);
  const skillId = nonEmptyString(liveSkill.id, `me.skills[${skillName}].id`);
  // The page's disabled-state logic and the native action catalog must agree
  // on the token cost displayed for this exact live skill ID. A name-only match
  // is not enough if the server's current skill row has a changed cost.
  const tokenCostEvidence = observedSkillTokenCost(liveSkill);
  const resourceCostEvidence = observedSkillResourceCost(liveSkill);
  if (tokenCostEvidence.fallbackApplied || resourceCostEvidence.fallbackApplied) {
    fail('GAME_CLIENT_ACTION_SKILL_COST_UNVERIFIED', 'selected live skill has a missing/null/empty/false cost field; a modeled UI fallback cannot authorize a request', {
      skillName, liveSkillId: skillId,
      tokenCost: tokenCostEvidence,
      resourceCost: resourceCostEvidence
    });
  }
  const liveTokenCost = tokenCostEvidence.effectiveValue;
  const nativeTokenCost = strictObservedNonNegativeInteger(action.skill.cost, 'chosenAction.skill.cost');
  if (liveTokenCost !== nativeTokenCost) {
    fail('GAME_CLIENT_ACTION_SKILL_COST_MISMATCH', 'live ' + skillName + ' token cost does not match the native legal action', {
      skillName, liveSkillId: skillId, liveTokenCost, nativeTokenCost
    });
  }
  const costEvidence = Object.freeze({
    tokenCost: tokenCostEvidence,
    resourceCost: resourceCostEvidence,
    semantics: 'raw_presence_and_type_preserved; modeled_page_fallback_retained_pending_issue152_source_verification'
  });
  const targetType = gameClientState.resolveGameClientSkillTargetType(
    liveSkill, `me.skills[${skillName}]`
  );
  if (!['enemy', 'self', 'ally_alive', 'ally_dead'].includes(targetType)) {
    fail('GAME_CLIENT_ACTION_TARGET_TYPE_UNSUPPORTED', `client skill target type ${targetType} is not supported by the known page target panels`, {
      skillName, targetType
    });
  }

  if (action.targetIds != null && !Array.isArray(action.targetIds)) {
    fail('GAME_CLIENT_ACTION_TARGET_IDS_INVALID', 'chosenAction.targetIds must be an array when supplied');
  }
  const targetIds = Array.isArray(action.targetIds) ? action.targetIds.map(String) : [];
  if (targetIds.length > 1) {
    fail('GAME_CLIENT_ACTION_MULTI_TARGET_NOT_REPRESENTABLE', 'the known page transport submits one target_key; multi-target candidate sets cannot be collapsed safely', {
      skillName, targetIds
    });
  }
  if (action.targetId != null && targetIds.length) {
    fail('GAME_CLIENT_ACTION_TARGET_SPEC_AMBIGUOUS', 'chosen action cannot provide both targetId and targetIds');
  }
  const nativeTargetId = action.targetId != null ? String(action.targetId) : (targetIds[0] ?? null);
  let targetKey = '';
  if (targetType === 'self') {
    // The supplied page's useSkill() passes an empty target_key for self casts.
    // A native simulation may still carry an internal targetId; it is never sent.
    targetKey = '';
  } else {
    if (nativeTargetId == null) {
      fail('GAME_CLIENT_ACTION_TARGET_REQUIRED', `${skillName} requires one selected ${targetType} target`);
    }
    targetKey = nonEmptyString(nativeIdToBattleKey[nativeTargetId], `nativeIdToBattleKey[${nativeTargetId}]`);
    const lookup = targetLookupFromState(payload);
    const target = lookup.get(targetKey);
    if (!target) fail('GAME_CLIENT_ACTION_TARGET_NOT_IN_LIVE_STATE', `target ${targetKey} is not in the live battle-state roster`, { nativeTargetId, targetKey });
    const expectedSide = targetType === 'enemy' ? (myBattleSide === 'ally' ? 'enemy' : 'ally') : myBattleSide;
    if (target.side !== expectedSide) {
      fail('GAME_CLIENT_ACTION_TARGET_SIDE_MISMATCH', `${skillName} target ${targetKey} is on the wrong side for ${targetType}`, {
        skillName, targetType, targetKey, targetSide: target.side, expectedSide
      });
    }
    const targetAlive = target.alive && (target.hp == null || target.hp > 0);
    if (targetType === 'ally_dead' ? targetAlive : !targetAlive) {
      fail('GAME_CLIENT_ACTION_TARGET_LIFE_STATE_MISMATCH', `${skillName} target ${targetKey} does not satisfy ${targetType}`, {
        skillName, targetType, targetKey, alive: target.alive, hp: target.hp
      });
    }
  }
  const sinceLogId = finiteInteger(lastLogId ?? payload.last_log_id ?? 0, 'lastLogId', 0);
  return {
    matchId: matchIdentity.matchIdString,
    sinceLogId: String(sinceLogId),
    action: 'use_skill',
    skillId,
    targetKey,
    expectedTurn: String(turn.turnNo),
    skillName,
    targetType,
    costEvidence,
    matchIdentity: turn.matchIdentity,
    actorNativeId: resolvedNativeActorId,
    actorBattleKey: resolvedActorBattleKey,
    targetNativeId: nativeTargetId
  };
}

function randomRequestId(cryptoImpl) {
  if (!cryptoImpl || typeof cryptoImpl.getRandomValues !== 'function') {
    fail('GAME_CLIENT_ACTION_CRYPTO_REQUIRED', 'a cryptographic getRandomValues implementation is required for request_id');
  }
  const bytes = new Uint8Array(16);
  cryptoImpl.getRandomValues(bytes);
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function normalizeCsrfToken(value) {
  if (typeof value !== 'string') return null;
  const token = value.trim();
  return /^[0-9a-f]+$/i.test(token) ? token : null;
}

function readOwnPageCsrfToken() {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(globalThis, 'PVP_ACTION_CSRF');
  } catch {
    return null;
  }
  if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) return null;
  return normalizeCsrfToken(descriptor.value);
}
function parseCsrfToken(html) {
  const match = /PVP_ACTION_CSRF\s*=\s*["']([0-9a-fA-F]+)["']/.exec(String(html || ''));
  if (!match) fail('GAME_CLIENT_ACTION_CSRF_NOT_FOUND', 'PVP_ACTION_CSRF token was not present in the battle page HTML');
  return match[1];
}

/**
 * Project a parsed action response into the public transport outcome contract.
 * The response schema is not corroborated by the accepted current-client
 * receipt, so never return the parsed body or server error text. A narrow
 * string-only CSRF/token signal is consumed internally to preserve the
 * existing per-match token-cache invalidation behavior.
 */
function projectActionResponseOutcome({
  classification,
  data = null,
  matchId,
  turnNo,
  httpOk,
  requestId,
  responseMatchIdentityVerified = false,
  identityUnverified = false
} = {}) {
  const shared = {
    matchId,
    turnNo,
    httpOk: Boolean(httpOk),
    requestId
  };

  if (classification === 'rejected') {
    const errorDescriptor = data && typeof data === 'object'
      ? Object.getOwnPropertyDescriptor(data, 'error')
      : null;
    const serverErrorText = errorDescriptor
      && Object.prototype.hasOwnProperty.call(errorDescriptor, 'value')
      && typeof errorDescriptor.value === 'string'
      ? errorDescriptor.value
      : '';
    const invalidateCsrfToken = /csrf|token/i.test(serverErrorText);
    return Object.freeze({
      invalidateCsrfToken,
      result: Object.freeze({
        status: 'rejected',
        ...shared,
        errorCode: invalidateCsrfToken
          ? 'GAME_CLIENT_ACTION_CSRF_REJECTED'
          : 'GAME_CLIENT_ACTION_SERVER_REJECTED',
        reason: 'server_rejected_action',
        responseBodyExposed: false
      })
    });
  }

  if (classification === 'ambiguous') {
    return Object.freeze({
      invalidateCsrfToken: false,
      result: Object.freeze({
        status: 'ambiguous',
        ...shared,
        errorCode: identityUnverified
          ? 'GAME_CLIENT_ACTION_RESPONSE_IDENTITY_UNVERIFIED'
          : 'GAME_CLIENT_ACTION_OUTCOME_UNKNOWN',
        reason: identityUnverified
          ? 'accepted_response_match_identity_unverified_requires_fresh_state'
          : 'fresh_state_reconciliation_required',
        responseBodyExposed: false
      })
    });
  }

  if (classification === 'accepted') {
    return Object.freeze({
      invalidateCsrfToken: false,
      result: Object.freeze({
        status: 'accepted',
        ...shared,
        responseMatchIdentityStatus: responseMatchIdentityVerified
          ? 'verified_against_request'
          : 'not_emitted_request_identity_retained',
        responseBodyExposed: false
      })
    });
  }

  fail('GAME_CLIENT_ACTION_RESPONSE_CLASSIFICATION_INVALID',
    'action response classification must be accepted, rejected or ambiguous');
}

function createGameClientActionTransport({
  fetchImpl = globalThis.fetch,
  cryptoImpl = globalThis.crypto,
  URLSearchParamsCtor = globalThis.URLSearchParams,
  endpoints = {},
  csrfProvider = null,
  requestTimeoutMs = REQUEST_TIMEOUT_DEFAULT_MS,
  requestTimeoutSetTimeoutImpl = globalThis.setTimeout,
  requestTimeoutClearTimeoutImpl = globalThis.clearTimeout,
  AbortControllerImpl = globalThis.AbortController
} = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');
  if (typeof URLSearchParamsCtor !== 'function') throw new TypeError('URLSearchParamsCtor must be a constructor');
  if (!Number.isSafeInteger(requestTimeoutMs)
      || requestTimeoutMs < REQUEST_TIMEOUT_MIN_MS
      || requestTimeoutMs > REQUEST_TIMEOUT_MAX_MS) {
    fail('GAME_CLIENT_ACTION_REQUEST_TIMEOUT_INVALID',
      'request timeout must be an integer from 1 through 120000 milliseconds', { timeoutMs: requestTimeoutMs });
  }
  if (typeof requestTimeoutSetTimeoutImpl !== 'function'
      || typeof requestTimeoutClearTimeoutImpl !== 'function') {
    fail('GAME_CLIENT_ACTION_REQUEST_TIMER_REQUIRED', 'request deadline requires timeout and clear-timeout functions');
  }
  if (typeof AbortControllerImpl !== 'function') {
    fail('GAME_CLIENT_ACTION_ABORT_CONTROLLER_REQUIRED', 'request deadline requires AbortController support');
  }
  const requestDeadlineOptions = {
    timeoutMs: requestTimeoutMs,
    setTimeoutImpl: requestTimeoutSetTimeoutImpl,
    clearTimeoutImpl: requestTimeoutClearTimeoutImpl,
    AbortControllerImpl
  };
  if (endpoints != null && (typeof endpoints !== 'object' || Array.isArray(endpoints))) {
    fail('GAME_CLIENT_ACTION_ENDPOINT_INVALID', 'endpoint overrides must be an object');
  }
  const endpointOverrides = { ...DEFAULT_ENDPOINTS, ...endpoints };
  // This transport is same-origin only. Do not let a caller redirect a state,
  // CSRF-page or future action request to an arbitrary origin. The browser host
  // also rejects page-context endpoint overrides; this is the lower transport
  // boundary so direct consumers cannot bypass that guard.
  const api = Object.freeze({
    state: requireRelativeEndpoint(endpointOverrides.state, 'state'),
    page: requireRelativeEndpoint(endpointOverrides.page, 'page'),
    action: requireRelativeEndpoint(endpointOverrides.action, 'action')
  });
  // A relative initial URL is not sufficient: a same-origin server response
  // could redirect a GET or a 307/308 POST to another origin. Fail before
  // Fetch follows any redirect so action bodies/CSRF tokens stay on-origin.
  async function fetchNoRedirect(url, options = {}) {
    return fetchImpl(url, { ...options, redirect: 'error' });
  }
  const csrfByMatch = new Map();
  const submissionLedger = ProductionControlsR459.createSubmissionLedgerR459();
  const killSwitch = ProductionControlsR459.createKillSwitchR459();

  async function readBattleState(matchId, sinceLogId = 0, options = {}) {
    if (options != null && (typeof options !== 'object' || Array.isArray(options))) {
      fail('GAME_CLIENT_ACTION_ABORT_SIGNAL_INVALID', 'readBattleState options must be an object');
    }
    const callerSignal = options?.signal ?? null;
    return runWithRequestDeadline('battle_state_get', async signal => {
      const response = await fetchNoRedirect(api.state + '?match_id=' + encodeURIComponent(matchId)
        + '&since_log_id=' + encodeURIComponent(sinceLogId) + '&fresh=1', {
        method: 'GET', credentials: 'same-origin', cache: 'no-store',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
        signal
      });
      throwIfRequestDeadlineExpired(signal);
      throwIfRequestAborted(signal);
      if (!response || !response.ok) {
        fail('GAME_CLIENT_ACTION_STATE_FETCH_FAILED', 'battle-state poll failed', {
          matchId: String(matchId), sinceLogId, status: response ? response.status : null
        });
      }
      let data;
      try {
        data = await response.json();
        throwIfRequestDeadlineExpired(signal);
        throwIfRequestAborted(signal);
      } catch {
        const timeoutError = requestDeadlineTimeoutForSignal(signal);
        if (timeoutError) throw timeoutError;
        const abortError = requestAbortErrorForSignal(signal);
        if (abortError) throw abortError;
        // Parser errors may embed a fragment of the untrusted response body.
        // Keep only the fixed code/message and safe request identity; never
        // copy parser text or raw response bytes into a public transport error.
        fail('GAME_CLIENT_ACTION_STATE_RESPONSE_UNREADABLE', 'battle-state response was not valid JSON', {
          matchId: String(matchId), sinceLogId
        });
      }
      if (!data || data.ok !== true || !data.match) {
        // The server-supplied error string is untrusted response content and
        // may contain private values. The fixed code/message is sufficient for
        // fail-closed handling; do not attach data.error to the Error object.
        fail('GAME_CLIENT_ACTION_STATE_NOT_OK', 'battle-state response did not contain ok:true and match', {
          matchId: String(matchId), sinceLogId
        });
      }
      resolveGameClientResponseMatchIdentity(data, matchId);
      return data;
    }, { ...requestDeadlineOptions, callerSignal });
  }

  async function readCsrf(matchId) {
    return runWithRequestDeadline('csrf_page_get', async signal => {
      const matchKey = String(matchId);
      if (csrfByMatch.has(matchKey)) return csrfByMatch.get(matchKey);
      if (typeof csrfProvider === 'function') {
        const supplied = await csrfProvider({ matchId: matchKey, signal });
        throwIfRequestDeadlineExpired(signal);
        // Credential admission accepts primitive strings only. Never coerce
        // page/provider objects: String() can execute caller-controlled hooks.
        const suppliedToken = normalizeCsrfToken(supplied);
        if (suppliedToken !== null) {
          csrfByMatch.set(matchKey, suppliedToken);
          return suppliedToken;
        }
      }
      // Read the shared page token without invoking a page-defined getter.
      // Accessor-backed, inherited, malformed or uninspectable values are
      // unavailable and fall through to the bounded same-origin page GET.
      const pageToken = readOwnPageCsrfToken();
      if (pageToken !== null) {
        csrfByMatch.set(matchKey, pageToken);
        return pageToken;
      }
      const response = await fetchNoRedirect(api.page + '?match_id=' + encodeURIComponent(matchId), {
        credentials: 'same-origin', cache: 'no-store', signal
      });
      throwIfRequestDeadlineExpired(signal);
      if (!response || !response.ok) {
        fail('GAME_CLIENT_ACTION_CSRF_PAGE_FETCH_FAILED', 'could not fetch battle page to read its per-match CSRF token', {
          matchId: String(matchId), status: response ? response.status : null
        });
      }
      const html = await response.text();
      throwIfRequestDeadlineExpired(signal);
      const token = parseCsrfToken(html);
      csrfByMatch.set(matchKey, token);
      return token;
    }, requestDeadlineOptions);
  }

  async function submit({ payload, action, pageUserId, myBattleSide, nativeActorId, actorBattleKey,
    nativeIdToBattleKey, matchId, sinceLogId = null, lastLogId = null, expectedTurnNo = null } = {}) {
    if (!killSwitch || killSwitch.allowsSubmission() !== true) {
      const error = productionSubmissionDisabledError();
      error.interlockCode = 'R459_KILL_SWITCH_ENGAGED';
      error.killSwitch = killSwitch.snapshot();
      throw error;
    }
    if (!PRODUCTION_SUBMISSION_RELEASE_LOCK.enabled) throw productionSubmissionDisabledError();
    const turn = currentManualTurn(payload, { pageUserId, myBattleSide, expectedTurnNo, expectedMatchId: matchId });
    if (!turn.eligible) {
      return { status: 'not_ready', reasons: turn.reasons, turnNo: turn.turnNo };
    }
    const submissionCursors = resolveSubmissionCursorPair({ payload, sinceLogId, lastLogId });
    const cursorEvidence = requireContiguousResponseLogCursor(payload, {
      matchId: turn.matchIdentity.matchId,
      sinceLogId: submissionCursors.sinceLogId
    });
    const request = buildGameClientUseSkillRequest({
      payload, action, pageUserId, myBattleSide, nativeActorId, actorBattleKey,
      nativeIdToBattleKey, matchId, lastLogId: submissionCursors.lastLogId
    });
    const matchKey = request.matchId;
    const blockedStatus = submissionLedger.blockStatus(matchKey, turn.turnNo, cursorEvidence);
    if (blockedStatus) return { status: blockedStatus, matchId: matchKey, turnNo: turn.turnNo };
    submissionLedger.begin(matchKey);
    let sent = false;
    try {
      const csrfToken = await readCsrf(matchKey);
      const requestId = randomRequestId(cryptoImpl);
      ProductionControlsR459.inspectActionRequestContractR459({ request, requestId });
      const body = new URLSearchParamsCtor({
        match_id: request.matchId,
        since_log_id: request.sinceLogId,
        action: request.action,
        skill_id: request.skillId,
        target_key: request.targetKey,
        request_id: requestId,
        csrf_token: csrfToken,
        expected_turn: request.expectedTurn
      });
      const actionResponse = await runWithRequestDeadline('action_post', async signal => {
        // From this point the request may have reached the server. A timeout is
        // therefore an unknown outcome, never permission to replay the POST.
        sent = true;
        const response = await fetchNoRedirect(api.action, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'X-Requested-With': 'XMLHttpRequest'
          },
          body,
          signal
        });
        throwIfRequestDeadlineExpired(signal);
        let data;
        try {
          data = await response.json();
          throwIfRequestDeadlineExpired(signal);
        } catch {
          const timeoutError = requestDeadlineTimeoutForSignal(signal);
          if (timeoutError) throw timeoutError;
          submissionLedger.markUnknown(matchKey, turn.turnNo, request.sinceLogId);
          // Parser errors may contain fragments of the raw response body.
          // Preserve the ambiguous outcome ledger and safe request metadata,
          // but never copy arbitrary response text into a public error.
          fail('GAME_CLIENT_ACTION_RESPONSE_UNREADABLE', 'action response was not readable JSON; a fresh state is required before retrying', {
            matchId: matchKey, turnNo: turn.turnNo, requestId, status: response ? response.status : null
          });
        }
        return { response, data };
      }, { ...requestDeadlineOptions, requestSent: () => sent });
      const { response, data } = actionResponse;
      const responseClassification = ProductionControlsR459.classifyActionResponseR459({
        httpOk: Boolean(response && response.ok), data
      });
      if (responseClassification === 'rejected') {
        submissionLedger.markRejected(matchKey, turn.turnNo, request.sinceLogId);
        // Preserve R67's CSRF/token recovery using only an internal boolean;
        // the server-provided text and response object never leave this layer.
        const outcome = projectActionResponseOutcome({
          classification: 'rejected', data, matchId: matchKey, turnNo: turn.turnNo,
          httpOk: Boolean(response && response.ok), requestId
        });
        if (outcome.invalidateCsrfToken) csrfByMatch.delete(matchKey);
        return outcome.result;
      }
      if (responseClassification === 'ambiguous') {
        // A non-OK HTTP status or incomplete response without an explicit
        // `ok:false` rejection cannot prove the server did not apply the move.
        // Keep the ledger blocked and expose only a fixed reconciliation code.
        submissionLedger.markUnknown(matchKey, turn.turnNo, request.sinceLogId);
        return projectActionResponseOutcome({
          classification: 'ambiguous', matchId: matchKey, turnNo: turn.turnNo,
          httpOk: Boolean(response && response.ok), requestId
        }).result;
      }
      let responseMatchIdentity = null;
      try {
        responseMatchIdentity = resolveGameClientResponseMatchIdentity(
          data, matchKey, 'accepted action response', { allowMissing: true }
        );
      } catch (identityError) {
        submissionLedger.markUnknown(matchKey, turn.turnNo, request.sinceLogId);
        return projectActionResponseOutcome({
          classification: 'ambiguous', matchId: matchKey, turnNo: turn.turnNo,
          httpOk: Boolean(response && response.ok), requestId,
          identityUnverified: true
        }).result;
      }
      submissionLedger.markAccepted(matchKey, turn.turnNo, request.sinceLogId);
      return projectActionResponseOutcome({
        classification: 'accepted', matchId: matchKey, turnNo: turn.turnNo,
        httpOk: Boolean(response && response.ok), requestId,
        responseMatchIdentityVerified: Boolean(responseMatchIdentity)
      }).result;
    } catch (error) {
      // Once a POST was sent, a transport failure can mean the server acted but
      // the response was lost. Do not blindly replay the same turn.
      if (sent && error.code !== 'GAME_CLIENT_ACTION_RESPONSE_UNREADABLE') {
        submissionLedger.markUnknown(matchKey, turn.turnNo, request.sinceLogId);
      }
      throw error;
    } finally {
      submissionLedger.finish(matchKey);
    }
  }

  function reconcileFreshState(payload, { pageUserId, myBattleSide, matchId, sinceLogId } = {}) {
    const turn = currentManualTurn(payload, { pageUserId, myBattleSide, expectedMatchId: matchId });
    const matchKey = String(turn.matchIdentity.matchId);
    const cursorEvidence = requireContiguousResponseLogCursor(payload, {
      matchId: turn.matchIdentity.matchId,
      sinceLogId
    });
    return {
      matchId: matchKey,
      matchIdentity: turn.matchIdentity,
      currentTurnNo: turn.turnNo,
      cursorEvidence,
      ...submissionLedger.reconcileFreshState(matchKey, turn.turnNo, cursorEvidence)
    };
  }

  return { runtimeControlVersion: 'R459_GATE_P', submit, reconcileFreshState, readCsrf, readBattleState, killSwitch,
    getOperationalStatus: () => Object.freeze({ runtimeControlVersion: 'R459_GATE_P', killSwitch: killSwitch.snapshot(),
      productionSubmissionEnabled: PRODUCTION_SUBMISSION_RELEASE_LOCK.enabled, actionSubmissionAllowed: false }) };
}


function actionFingerprint(action) {
  if (!action || typeof action !== 'object') return null;
  const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
  if (typeof skillName !== 'string' || !skillName.trim()) return null;
  const targetIds = Array.isArray(action.targetIds) ? action.targetIds.map(String) : [];
  return JSON.stringify([
    String(action.actorId ?? ''), skillName, action.targetId == null ? null : String(action.targetId),
    targetIds, action.mode ?? null, action.variant ?? null
  ]);
}

function nativeProofDescriptorHasValue(descriptor) {
  return Boolean(descriptor && ACTION_TRANSPORT_REFLECT_APPLY(
    ACTION_TRANSPORT_HAS_OWN_PROPERTY, descriptor, ['value']));
}

function nativeProofArrayIndexKey(key, length) {
  if (typeof key !== 'string' || key.length === 0 || key.length > 10) return false;
  if (key === '0') return length > 0;
  const first = ACTION_TRANSPORT_REFLECT_APPLY(
    ACTION_TRANSPORT_STRING_CHAR_CODE_AT, key, [0]);
  if (first === 48) return false;
  let numeric = 0;
  for (let index = 0; index < key.length; index += 1) {
    const code = ACTION_TRANSPORT_REFLECT_APPLY(
      ACTION_TRANSPORT_STRING_CHAR_CODE_AT, key, [index]);
    if (code < 48 || code > 57) return false;
    numeric = numeric * 10 + code - 48;
    if (numeric >= length) return false;
  }
  return ACTION_TRANSPORT_STRING(numeric) === key;
}

// Detach provider output before any collection helper runs. Provider Proxy
// traps may mutate the page's Array/Set/Map/Number/Object/String/Reflect
// methods; this projection uses only module-load captures and indexed own-data
// descriptors, preserves holes/accessors as invalid, and bounds the graph.
function rethrowNativeCallerIntegritySentinel(error) {
  if (!error || (typeof error !== 'object' && typeof error !== 'function')) return;
  let descriptor;
  try {
    descriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(error, 'code');
  } catch (_) {
    return;
  }
  if (nativeProofDescriptorHasValue(descriptor)
      && descriptor.value === 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED') {
    throw error;
  }
}

function snapshotNativeDecisionProofValue(value, state, label, depth = 0, extraArrayKey = null) {
  state.nodeCount += 1;
  if (state.nodeCount > ACTION_TRANSPORT_MAX_NATIVE_GRAPH_NODES || depth > 32) {
    return { valid: false, value: undefined };
  }
  if (value === null || value === undefined
      || typeof value === 'string' || typeof value === 'number'
      || typeof value === 'boolean') {
    return { valid: true, value };
  }
  if (typeof value !== 'object') return { valid: false, value: undefined };

  let isArray;
  let prototype;
  let keys;
  try {
    isArray = ACTION_TRANSPORT_ARRAY_IS_ARRAY(value);
    prototype = ACTION_TRANSPORT_GET_PROTOTYPE_OF(value);
    keys = ACTION_TRANSPORT_REFLECT_OWN_KEYS(value);
  } catch (error) {
    rethrowNativeCallerIntegritySentinel(error);
    return { valid: false, value: undefined };
  }

  if (isArray) {
    if (prototype !== ACTION_TRANSPORT_ARRAY_PROTOTYPE) {
      return { valid: false, value: undefined };
    }
    let lengthDescriptor;
    try {
      lengthDescriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
    } catch (error) {
      rethrowNativeCallerIntegritySentinel(error);
      return { valid: false, value: undefined };
    }
    if (!nativeProofDescriptorHasValue(lengthDescriptor)
        || !ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
        || lengthDescriptor.value < 0
        || lengthDescriptor.value > ACTION_TRANSPORT_MAX_NATIVE_ARRAY_LENGTH) {
      return { valid: false, value: undefined };
    }
    const length = lengthDescriptor.value;
    const hasExtra = extraArrayKey !== null;
    if (keys.length !== length + 1 + (hasExtra ? 1 : 0)) {
      return { valid: false, value: undefined };
    }
    let sawLength = false;
    let sawExtra = !hasExtra;
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      if (key === 'length') {
        if (sawLength) return { valid: false, value: undefined };
        sawLength = true;
        continue;
      }
      if (hasExtra && key === extraArrayKey) {
        if (sawExtra) return { valid: false, value: undefined };
        sawExtra = true;
        continue;
      }
      if (!nativeProofArrayIndexKey(key, length)) {
        return { valid: false, value: undefined };
      }
    }
    if (!sawLength || !sawExtra) return { valid: false, value: undefined };

    const output = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR(length);
    for (let index = 0; index < length; index += 1) {
      const key = ACTION_TRANSPORT_STRING(index);
      let descriptor;
      try {
        descriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
      } catch (error) {
        rethrowNativeCallerIntegritySentinel(error);
        return { valid: false, value: undefined };
      }
      if (!nativeProofDescriptorHasValue(descriptor) || descriptor.enumerable !== true) {
        return { valid: false, value: undefined };
      }
      const child = snapshotNativeDecisionProofValue(
        descriptor.value, state, label + '[' + index + ']', depth + 1
      );
      if (!child.valid) return child;
      ACTION_TRANSPORT_DEFINE_PROPERTY(output, key, {
        value: child.value, enumerable: true, configurable: true, writable: true
      });
    }

    if (hasExtra) {
      let descriptor;
      try {
        descriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(value, extraArrayKey);
      } catch (error) {
        rethrowNativeCallerIntegritySentinel(error);
        return { valid: false, value: undefined };
      }
      if (!nativeProofDescriptorHasValue(descriptor)) {
        return { valid: false, value: undefined };
      }
      const child = snapshotNativeDecisionProofValue(
        descriptor.value, state, label + '.' + extraArrayKey, depth + 1
      );
      if (!child.valid) return child;
      ACTION_TRANSPORT_DEFINE_PROPERTY(output, extraArrayKey, {
        value: child.value,
        enumerable: descriptor.enumerable === true,
        configurable: true,
        writable: true
      });
    }
    return { valid: true, value: output };
  }

  if (prototype !== ACTION_TRANSPORT_OBJECT_PROTOTYPE && prototype !== null) {
    return { valid: false, value: undefined };
  }
  if (keys.length > ACTION_TRANSPORT_MAX_NATIVE_RECORD_KEYS) {
    return { valid: false, value: undefined };
  }
  const output = ACTION_TRANSPORT_OBJECT_CREATE(prototype);
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    if (typeof key !== 'string') return { valid: false, value: undefined };
    let descriptor;
    try {
      descriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
    } catch (error) {
      rethrowNativeCallerIntegritySentinel(error);
      return { valid: false, value: undefined };
    }
    if (!nativeProofDescriptorHasValue(descriptor) || descriptor.enumerable !== true) {
      return { valid: false, value: undefined };
    }
    const child = snapshotNativeDecisionProofValue(
      descriptor.value, state, label + '.' + key, depth + 1
    );
    if (!child.valid) return child;
    ACTION_TRANSPORT_DEFINE_PROPERTY(output, key, {
      value: child.value, enumerable: true, configurable: true, writable: true
    });
  }
  return { valid: true, value: output };
}

function appendNativeProofValue(array, value) {
  ACTION_TRANSPORT_DEFINE_PROPERTY(array, ACTION_TRANSPORT_STRING(array.length), {
    value, enumerable: true, configurable: true, writable: true
  });
}

function nativeProofArrayContains(array, value) {
  for (let index = 0; index < array.length; index += 1) {
    if (array[index] === value) return true;
  }
  return false;
}

function assertCompleteNativeDecisionSet(legalActions, actorId, {
  requireDecisionBindingEcho = true,
  allowEmpty = false,
  allowIncomplete = false
} = {}) {
  if (!ACTION_TRANSPORT_ARRAY_IS_ARRAY(legalActions)) {
    fail('GAME_CLIENT_ENGINE_NO_LEGAL_ACTIONS',
      'the native legal-action provider returned no legal actions');
  }
  const actionSnapshot = snapshotNativeDecisionProofValue(
    legalActions, { nodeCount: 0 }, 'legalActions', 0, '_nativeDecisionMetadata'
  );
  if (!actionSnapshot.valid) {
    fail('GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',
      'the native legal-action provider returned a non-dense, accessor-backed or unsupported provider result');
  }
  const validatedActions = actionSnapshot.value;
  if (!allowEmpty && validatedActions.length === 0) {
    fail('GAME_CLIENT_ENGINE_NO_LEGAL_ACTIONS',
      'the native legal-action provider returned no legal actions');
  }
  const metadata = validatedActions._nativeDecisionMetadata;
  if (!metadata || typeof metadata !== 'object'
      || ACTION_TRANSPORT_ARRAY_IS_ARRAY(metadata)) {
    fail('GAME_CLIENT_ACTION_OBJECT_MISSING',
      'legalActions._nativeDecisionMetadata must be an own-data object',
      { path: 'legalActions._nativeDecisionMetadata' });
  }
  if (ACTION_TRANSPORT_STRING(metadata.actorId ?? '')
      !== ACTION_TRANSPORT_STRING(actorId)) {
    fail('GAME_CLIENT_ENGINE_LEGAL_ACTOR_MISMATCH',
      'native legal-action metadata actor does not match decision actor');
  }

  const runtimeInventory = metadata.runtimeInventory;
  const dispositions = metadata.skillDispositionReport;
  const runtimeSkillNames = runtimeInventory && runtimeInventory.skillNames;
  const runtimeSkillNamesValid = ACTION_TRANSPORT_ARRAY_IS_ARRAY(runtimeSkillNames);
  const dispositionsValid = ACTION_TRANSPORT_ARRAY_IS_ARRAY(dispositions);
  const normalizedRuntimeSkillNames = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  let duplicateRuntimeSkillName = false;
  if (runtimeSkillNamesValid) {
    for (let index = 0; index < runtimeSkillNames.length; index += 1) {
      const name = ACTION_TRANSPORT_STRING(runtimeSkillNames[index]);
      if (nativeProofArrayContains(normalizedRuntimeSkillNames, name)) {
        duplicateRuntimeSkillName = true;
      }
      appendNativeProofValue(normalizedRuntimeSkillNames, name);
    }
  }

  const inventoryDispositionRows = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  const inventoryDispositionNames = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  if (dispositionsValid) {
    for (let index = 0; index < dispositions.length; index += 1) {
      const row = dispositions[index];
      const name = ACTION_TRANSPORT_STRING(
        row && typeof row === 'object' ? (row.skillName ?? '') : ''
      );
      if (nativeProofArrayContains(normalizedRuntimeSkillNames, name)) {
        appendNativeProofValue(inventoryDispositionRows, row);
        appendNativeProofValue(inventoryDispositionNames, name);
      }
    }
  }

  const duplicateDispositionNames = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  for (let index = 0; index < inventoryDispositionNames.length; index += 1) {
    for (let previous = 0; previous < index; previous += 1) {
      if (inventoryDispositionNames[previous] === inventoryDispositionNames[index]) {
        if (!nativeProofArrayContains(duplicateDispositionNames, inventoryDispositionNames[index])) {
          appendNativeProofValue(duplicateDispositionNames, inventoryDispositionNames[index]);
        }
        break;
      }
    }
  }

  const runtimeDispositions = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  const missingInventoryDispositions = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  for (let skillIndex = 0; skillIndex < normalizedRuntimeSkillNames.length; skillIndex += 1) {
    const skillName = normalizedRuntimeSkillNames[skillIndex];
    let matchingRow = null;
    for (let rowIndex = 0; rowIndex < inventoryDispositionNames.length; rowIndex += 1) {
      if (inventoryDispositionNames[rowIndex] === skillName) {
        matchingRow = inventoryDispositionRows[rowIndex];
      }
    }
    appendNativeProofValue(runtimeDispositions, matchingRow);
    if (matchingRow === null) appendNativeProofValue(missingInventoryDispositions, skillName);
  }

  let actionsOutsideInventoryCount = 0;
  for (let actionIndex = 0; actionIndex < validatedActions.length; actionIndex += 1) {
    const action = validatedActions[actionIndex];
    const skillValue = action && typeof action === 'object' ? action.skill : undefined;
    const skillName = typeof skillValue === 'string' ? skillValue
      : (skillValue && typeof skillValue === 'object' ? skillValue.name : undefined);
    if (!nativeProofArrayContains(
      normalizedRuntimeSkillNames, ACTION_TRANSPORT_STRING(skillName ?? '')
    )) {
      actionsOutsideInventoryCount += 1;
    }
  }

  const partialCandidateSkillNames = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  const unresolvedSkillNames = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  const malformedTargetCoverageSkillNames = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  let unresolvedDispositionCount = 0;
  for (let index = 0; index < runtimeDispositions.length; index += 1) {
    const row = runtimeDispositions[index];
    const status = row && typeof row === 'object' ? row.status : undefined;
    if (status === 'partial_candidates' || status === 'partial_action_candidates') {
      appendNativeProofValue(partialCandidateSkillNames,
        ACTION_TRANSPORT_STRING(row.skillName ?? ''));
    }
    if (!row || (status !== 'excluded' && status !== 'legal_candidates'
        && status !== 'legal_candidates_outcome_unresolved')) {
      unresolvedDispositionCount += 1;
      appendNativeProofValue(unresolvedSkillNames,
        row && typeof row === 'object' ? (row.skillName ?? null) : null);
    }

    if (status !== 'legal_candidates'
        && status !== 'legal_candidates_outcome_unresolved'
        && status !== 'partial_candidates') continue;
    const coverage = row.targetCoverage;
    if (!coverage || typeof coverage !== 'object'
        || !ACTION_TRANSPORT_ARRAY_IS_ARRAY(coverage.evaluatedUnitIds)
        || !ACTION_TRANSPORT_ARRAY_IS_ARRAY(coverage.eligibleUnitIds)
        || !ACTION_TRANSPORT_ARRAY_IS_ARRAY(coverage.excludedUnits)) {
      appendNativeProofValue(malformedTargetCoverageSkillNames,
        ACTION_TRANSPORT_STRING(row.skillName ?? ''));
      continue;
    }
    const evaluated = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
    const eligible = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
    const excluded = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
    for (let itemIndex = 0; itemIndex < coverage.evaluatedUnitIds.length; itemIndex += 1) {
      appendNativeProofValue(evaluated,
        ACTION_TRANSPORT_STRING(coverage.evaluatedUnitIds[itemIndex]));
    }
    for (let itemIndex = 0; itemIndex < coverage.eligibleUnitIds.length; itemIndex += 1) {
      appendNativeProofValue(eligible,
        ACTION_TRANSPORT_STRING(coverage.eligibleUnitIds[itemIndex]));
    }
    for (let itemIndex = 0; itemIndex < coverage.excludedUnits.length; itemIndex += 1) {
      const excludedRow = coverage.excludedUnits[itemIndex];
      appendNativeProofValue(excluded,
        ACTION_TRANSPORT_STRING(excludedRow && typeof excludedRow === 'object'
          ? (excludedRow.unitId ?? '') : ''));
    }
    let malformed = evaluated.length !== eligible.length + excluded.length;
    for (let itemIndex = 0; !malformed && itemIndex < evaluated.length; itemIndex += 1) {
      for (let previous = 0; previous < itemIndex; previous += 1) {
        if (evaluated[previous] === evaluated[itemIndex]) {
          malformed = true;
          break;
        }
      }
    }
    const combined = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
    for (let itemIndex = 0; !malformed && itemIndex < eligible.length; itemIndex += 1) {
      if (nativeProofArrayContains(combined, eligible[itemIndex])) malformed = true;
      else appendNativeProofValue(combined, eligible[itemIndex]);
    }
    for (let itemIndex = 0; !malformed && itemIndex < excluded.length; itemIndex += 1) {
      if (nativeProofArrayContains(combined, excluded[itemIndex])) malformed = true;
      else appendNativeProofValue(combined, excluded[itemIndex]);
    }
    if (!malformed) {
      for (let itemIndex = 0; itemIndex < evaluated.length; itemIndex += 1) {
        if (!nativeProofArrayContains(combined, evaluated[itemIndex])) {
          malformed = true;
          break;
        }
      }
    }
    if (malformed) {
      appendNativeProofValue(malformedTargetCoverageSkillNames,
        ACTION_TRANSPORT_STRING(row.skillName ?? ''));
    }
  }

  let emptySetHasExplicitExclusions = validatedActions.length === 0
    && runtimeDispositions.length === normalizedRuntimeSkillNames.length
    && runtimeDispositions.length > 0;
  if (emptySetHasExplicitExclusions) {
    for (let index = 0; index < runtimeDispositions.length; index += 1) {
      const row = runtimeDispositions[index];
      if (!row || row.status !== 'excluded'
          || ACTION_TRANSPORT_NUMBER(row.legalActionCount || 0) !== 0) {
        emptySetHasExplicitExclusions = false;
        break;
      }
    }
  }

  if (runtimeInventory?.mode !== 'decision_bound_runtime_inventory'
      || runtimeInventory?.evidence?.complete !== true
      || !runtimeSkillNamesValid || normalizedRuntimeSkillNames.length === 0
      || duplicateRuntimeSkillName
      || !dispositionsValid || dispositions.length === 0
      || duplicateDispositionNames.length > 0
      || missingInventoryDispositions.length > 0
      || actionsOutsideInventoryCount > 0
      || (!allowIncomplete && (unresolvedDispositionCount > 0
        || malformedTargetCoverageSkillNames.length > 0))
      || (validatedActions.length === 0 && (!allowEmpty
        || (!allowIncomplete && !emptySetHasExplicitExclusions)))) {
    const unrecognizedRuntimeSkillNames = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
    const unrecognized = runtimeInventory && runtimeInventory.unrecognizedSkillNames;
    if (ACTION_TRANSPORT_ARRAY_IS_ARRAY(unrecognized)) {
      for (let index = 0; index < unrecognized.length; index += 1) {
        appendNativeProofValue(
          unrecognizedRuntimeSkillNames, ACTION_TRANSPORT_STRING(unrecognized[index])
        );
      }
    }
    fail('GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',
      'live decisions require a complete, decision-bound current skill inventory and explicit availability/target/action dispositions; an empty per-world candidate set is complete only when every inventoried skill is explicitly excluded',
      {
        runtimeSkillInventoryMode: runtimeInventory?.mode ?? null,
        runtimeInventoryComplete: runtimeInventory?.evidence?.complete ?? null,
        runtimeSkillCount: runtimeSkillNamesValid ? runtimeSkillNames.length : null,
        skillDispositionCount: dispositionsValid ? dispositions.length : null,
        duplicateDispositionNames,
        missingInventoryDispositions,
        unrecognizedRuntimeSkillNames,
        actionsOutsideInventoryCount,
        unresolvedSkillNames,
        partialCandidateSkillNames,
        malformedTargetCoverageSkillNames,
        emptySetHasExplicitExclusions
      });
  }

  if (requireDecisionBindingEcho
      && (metadata.providerCallbackBindingEchoRequired !== true || !metadata.decisionBinding)) {
    fail('GAME_CLIENT_ENGINE_PROVIDER_ECHO_REQUIRED',
      'live move submission requires Research243 decision-bound provider callback echo checks');
  }

  const requiredGates = [
    'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
    'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
  ];
  for (let actionIndex = 0; actionIndex < validatedActions.length; actionIndex += 1) {
    const action = validatedActions[actionIndex];
    if (!action || typeof action !== 'object' || ACTION_TRANSPORT_ARRAY_IS_ARRAY(action)) {
      fail('GAME_CLIENT_ENGINE_ACTION_ACTOR_MISMATCH',
        'a native legal action must be a plain own-data record', { index: actionIndex });
    }
    if (ACTION_TRANSPORT_STRING(action.actorId ?? '') !== ACTION_TRANSPORT_STRING(actorId)) {
      fail('GAME_CLIENT_ENGINE_ACTION_ACTOR_MISMATCH',
        'a native legal action belongs to another actor', {
          index: actionIndex, actorId,
          actionActorId: action.actorId ?? null
        });
    }
    const evidence = action.legalityEvidence;
    const gates = evidence && evidence.availabilityGates;
    if (!evidence || typeof evidence !== 'object' || !gates
        || typeof gates !== 'object' || ACTION_TRANSPORT_ARRAY_IS_ARRAY(gates)) {
      fail('GAME_CLIENT_ENGINE_SEVEN_GATES_INCOMPLETE',
        'a native legal action must carry the complete seven-gate decision record',
        { index: actionIndex });
    }
    const gateKeys = ACTION_TRANSPORT_REFLECT_OWN_KEYS(gates);
    if (gateKeys.length !== requiredGates.length) {
      fail('GAME_CLIENT_ENGINE_SEVEN_GATES_INCOMPLETE',
        'a native legal action does not carry exactly seven availability gates',
        { index: actionIndex });
    }
    for (let gateIndex = 0; gateIndex < requiredGates.length; gateIndex += 1) {
      const gateName = requiredGates[gateIndex];
      let found = false;
      for (let keyIndex = 0; keyIndex < gateKeys.length; keyIndex += 1) {
        if (gateKeys[keyIndex] === gateName) found = true;
      }
      const gate = gates[gateName];
      if (!found || !gate || typeof gate !== 'object' || ACTION_TRANSPORT_ARRAY_IS_ARRAY(gate)
          || (gate.status !== 'satisfied' && gate.status !== 'not_applicable')) {
        fail('GAME_CLIENT_ENGINE_GATE_NOT_SATISFIED',
          'a native legal action contains a blocked, unknown or missing availability gate',
          { index: actionIndex, gate: gateName });
      }
    }
    if (!evidence.targetCoverage || typeof evidence.targetCoverage !== 'object'
        || ACTION_TRANSPORT_ARRAY_IS_ARRAY(evidence.targetCoverage)) {
      fail('GAME_CLIENT_ENGINE_TARGET_COVERAGE_MISSING',
        'a native legal action must carry target coverage', { index: actionIndex });
    }
  }

  ACTION_TRANSPORT_DEFINE_PROPERTY(metadata, ACTION_TRANSPORT_NATIVE_ACTIONS, {
    value: validatedActions, enumerable: false, configurable: false, writable: false
  });
  ACTION_TRANSPORT_DEFINE_PROPERTY(metadata, ACTION_TRANSPORT_NATIVE_ACTION_COUNT, {
    value: validatedActions.length, enumerable: false, configurable: false, writable: false
  });
  return metadata;
}
/**
 * Summarize the exact candidate-set proof already enforced by
 * assertCompleteNativeDecisionSet(). This is scoped to the same-response
 * me.skills inventory and its per-skill target partitions, not global
 * mechanics coverage or the accepted R509 census.
 */
function summarizeCompleteCandidateSetCoverage(legalActions, metadata) {
  const skillNames = metadata && metadata.runtimeInventory && metadata.runtimeInventory.skillNames;
  const dispositions = metadata && metadata.skillDispositionReport;
  const actionCount = metadata && metadata[ACTION_TRANSPORT_NATIVE_ACTION_COUNT];
  if (!ACTION_TRANSPORT_ARRAY_IS_ARRAY(skillNames)
      || !ACTION_TRANSPORT_ARRAY_IS_ARRAY(dispositions)
      || !ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER(actionCount)
      || skillNames.length === 0) return null;

  const inventoryRows = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  for (let skillIndex = 0; skillIndex < skillNames.length; skillIndex += 1) {
    const name = ACTION_TRANSPORT_STRING(skillNames[skillIndex]);
    for (let previous = 0; previous < skillIndex; previous += 1) {
      if (ACTION_TRANSPORT_STRING(skillNames[previous]) === name) return null;
    }
    let row = null;
    for (let rowIndex = 0; rowIndex < dispositions.length; rowIndex += 1) {
      const candidate = dispositions[rowIndex];
      if (candidate && ACTION_TRANSPORT_STRING(candidate.skillName ?? '') === name) {
        if (row !== null) return null;
        row = candidate;
      }
    }
    if (row === null) return null;
    appendNativeProofValue(inventoryRows, row);
  }

  const legalRows = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  const excludedRows = new ACTION_TRANSPORT_ARRAY_CONSTRUCTOR();
  for (let index = 0; index < inventoryRows.length; index += 1) {
    const row = inventoryRows[index];
    if (row.status === 'legal_candidates'
        || row.status === 'legal_candidates_outcome_unresolved') {
      appendNativeProofValue(legalRows, row);
    } else if (row.status === 'excluded') {
      appendNativeProofValue(excludedRows, row);
    }
  }

  if (actionCount === 0 && excludedRows.length === inventoryRows.length) {
    let allExcludedWithoutActions = true;
    for (let index = 0; index < excludedRows.length; index += 1) {
      if (ACTION_TRANSPORT_NUMBER(excludedRows[index].legalActionCount || 0) !== 0) {
        allExcludedWithoutActions = false;
        break;
      }
    }
    if (allExcludedWithoutActions) {
      return ACTION_TRANSPORT_OBJECT_FREEZE({
        status: 'complete_for_current_viewer_inventory_no_candidates',
        scope: 'same_response_me_skills_inventory',
        inventorySkillCount: skillNames.length,
        legalSkillCount: 0,
        excludedSkillCount: excludedRows.length,
        legalActionCount: 0,
        evaluatedTargetEntries: 0,
        eligibleTargetEntries: 0,
        excludedTargetEntries: 0
      });
    }
  }
  if (legalRows.length + excludedRows.length !== inventoryRows.length || legalRows.length === 0) return null;

  let candidateActionCount = 0;
  let evaluatedTargetEntries = 0;
  let eligibleTargetEntries = 0;
  let excludedTargetEntries = 0;
  for (let index = 0; index < legalRows.length; index += 1) {
    const row = legalRows[index];
    if (!ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER(row.legalActionCount)
        || row.legalActionCount < 1) return null;
    const coverage = row.targetCoverage;
    if (!coverage || !ACTION_TRANSPORT_ARRAY_IS_ARRAY(coverage.evaluatedUnitIds)
        || !ACTION_TRANSPORT_ARRAY_IS_ARRAY(coverage.eligibleUnitIds)
        || !ACTION_TRANSPORT_ARRAY_IS_ARRAY(coverage.excludedUnits)) return null;
    candidateActionCount += row.legalActionCount;
    evaluatedTargetEntries += coverage.evaluatedUnitIds.length;
    eligibleTargetEntries += coverage.eligibleUnitIds.length;
    excludedTargetEntries += coverage.excludedUnits.length;
  }
  if (candidateActionCount !== actionCount
      || eligibleTargetEntries + excludedTargetEntries !== evaluatedTargetEntries) return null;

  return ACTION_TRANSPORT_OBJECT_FREEZE({
    status: 'complete_for_current_viewer_inventory',
    scope: 'same_response_me_skills_inventory',
    inventorySkillCount: skillNames.length,
    legalSkillCount: legalRows.length,
    excludedSkillCount: excludedRows.length,
    legalActionCount: actionCount,
    evaluatedTargetEntries,
    eligibleTargetEntries,
    excludedTargetEntries
  });
}

/**
 * Keep the state-read cursor distinct from the POST cursor. A GET response can
 * contain new_logs after sinceLogId, so payload.last_log_id (the action request
 * cursor) must not replace the original cursor used to assess this response.
 */
function resolveSubmissionCursorPair({ payload, sinceLogId = null, lastLogId = null } = {}) {
  // The response's last_log_id is an end/POST cursor, not evidence of the
  // since_log_id used to fetch this response. Require the original GET cursor
  // explicitly; never synthesize request provenance from the response body.
  const requestSinceLogId = explicitRequestLogCursor(sinceLogId);
  const requestLastLogId = finiteInteger(lastLogId ?? payload?.last_log_id ?? 0, 'lastLogId', 0);
  return Object.freeze({
    sinceLogId: requestSinceLogId,
    lastLogId: requestLastLogId
  });
}

/**
 * One-turn orchestration boundary: wait for the page's own manual turn,
 * obtain the full simulator roster/ID bridge from a caller-owned adapter,
 * enumerate with the current native seven-gate provider, rank with the
 * current Strategic Move policy, and submit only a candidate from that exact
 * legal set. No legacy 2.9.21 policy or game-side legality is imported here.
 */
function assertGameClientActionLifecycleActive(shouldContinue) {
  if (typeof shouldContinue === 'function' && shouldContinue() !== true) {
    const error = new Error('the manual poller stopped before the next decision/submission boundary');
    error.code = 'GAME_CLIENT_ACTION_POLL_STOPPED';
    error.requestSent = false;
    throw error;
  }
}

function hasExplicitNativeEmptyWorldDispositions({
  candidateRow, actorId, selectedAction, worldCount
} = {}) {
  const readOwn = (object, key) => {
    if (!object || (typeof object !== 'object' && typeof object !== 'function')) {
      return { present: false, value: undefined };
    }
    let descriptor;
    try {
      descriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(object, key);
    } catch (_error) {
      return { present: false, value: undefined };
    }
    if (!descriptor || !ACTION_TRANSPORT_REFLECT_APPLY(
      ACTION_TRANSPORT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      return { present: false, value: undefined };
    }
    return { present: true, value: descriptor.value };
  };
  const value = (object, key) => {
    const entry = readOwn(object, key);
    return entry.present ? entry.value : undefined;
  };
  const isRecord = object => {
    if (!object || typeof object !== 'object' || ACTION_TRANSPORT_ARRAY_IS_ARRAY(object)) return false;
    try {
      const prototype = ACTION_TRANSPORT_GET_PROTOTYPE_OF(object);
      return prototype === ACTION_TRANSPORT_OBJECT_PROTOTYPE || prototype === null;
    } catch (_error) {
      return false;
    }
  };
  const denseValues = (array, maximumLength = 512) => {
    if (!ACTION_TRANSPORT_ARRAY_IS_ARRAY(array)) return null;
    try {
      if (ACTION_TRANSPORT_GET_PROTOTYPE_OF(array) !== ACTION_TRANSPORT_ARRAY_PROTOTYPE) return null;
      const lengthEntry = readOwn(array, 'length');
      const length = lengthEntry.value;
      if (!lengthEntry.present || !ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER(length)
          || length < 0 || length > maximumLength) return null;
      const keys = ACTION_TRANSPORT_REFLECT_OWN_KEYS(array);
      if (keys.length !== length + 1) return null;
      const output = [];
      for (let index = 0; index < length; index += 1) {
        const key = ACTION_TRANSPORT_REFLECT_APPLY(ACTION_TRANSPORT_STRING, undefined, [index]);
        const entry = readOwn(array, key);
        const descriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(array, key);
        if (!entry.present || !descriptor || descriptor.enumerable !== true) return null;
        ACTION_TRANSPORT_DEFINE_PROPERTY(output,
          ACTION_TRANSPORT_REFLECT_APPLY(ACTION_TRANSPORT_STRING, undefined, [output.length]), {
            configurable: true, enumerable: true, writable: true, value: entry.value
          });
      }
      return output;
    } catch (_error) {
      return null;
    }
  };
  const nonEmptyString = candidate => typeof candidate === 'string'
    && ACTION_TRANSPORT_REFLECT_APPLY(ACTION_TRANSPORT_STRING_TRIM, candidate, []).length > 0
    && ACTION_TRANSPORT_REFLECT_APPLY(ACTION_TRANSPORT_STRING_TRIM, candidate, []) === candidate;
  const isSha256 = candidate => {
    if (typeof candidate !== 'string' || candidate.length !== 64) return false;
    for (let index = 0; index < candidate.length; index += 1) {
      const code = ACTION_TRANSPORT_REFLECT_APPLY(
        ACTION_TRANSPORT_STRING_CHAR_CODE_AT, candidate, [index]);
      if (!((code >= 48 && code <= 57) || (code >= 65 && code <= 70)
          || (code >= 97 && code <= 102))) return false;
    }
    return true;
  };
  const rowCandidate = candidateRow;
  const availability = value(rowCandidate, 'availability');
  const worlds = denseValues(value(rowCandidate, 'availabilityByWorld'), 256);
  const absentIndexes = denseValues(value(availability, 'absentWorldIndexes'), 256);
  const legalityEvidence = value(selectedAction, 'legalityEvidence');
  const decisionBinding = value(legalityEvidence, 'runtimeDecisionBinding');
  const skillValue = value(selectedAction, 'skill');
  const skillName = typeof skillValue === 'string' ? skillValue
    : value(skillValue, 'name');
  if (!isRecord(rowCandidate) || !isRecord(availability)
      || !ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER(worldCount) || worldCount < 1
      || !worlds || worlds.length !== worldCount
      || !absentIndexes || absentIndexes.length === 0
      || typeof actorId !== 'string' || actorId.length === 0
      || !nonEmptyString(skillName)
      || !isRecord(legalityEvidence) || !isRecord(decisionBinding)
      || !nonEmptyString(value(decisionBinding, 'decisionKey'))
      || !isSha256(value(decisionBinding, 'decisionStateSha256'))
      || !ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER(value(decisionBinding, 'invocation'))
      || value(decisionBinding, 'invocation') < 1
      || !nonEmptyString(value(decisionBinding, 'providerId'))
      || !isSha256(value(decisionBinding, 'providerConfigSha256'))) {
    return false;
  }
  for (let index = 0; index < absentIndexes.length; index += 1) {
    const worldIndex = absentIndexes[index];
    if (!ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER(worldIndex)
        || worldIndex < 0 || worldIndex >= worldCount) return false;
    for (let previous = 0; previous < index; previous += 1) {
      if (absentIndexes[previous] === worldIndex) return false;
    }
    const world = worlds[worldIndex];
    const emptySet = value(world, 'nativeEmptySetDisposition');
    const candidateDisposition = value(world, 'candidateDisposition');
    const unresolvedInputs = denseValues(value(world, 'unresolvedInputs'), 64);
    const excludedSkillNames = denseValues(value(emptySet, 'excludedSkillNames'), 512);
    const excludedSkillDispositions = denseValues(value(emptySet, 'excludedSkillDispositions'), 512);
    const runtimeSkillCount = value(emptySet, 'runtimeSkillCount');
    const dispositionCount = value(emptySet, 'dispositionCount');
    if (!isRecord(world) || !isRecord(candidateDisposition) || !isRecord(emptySet)
        || value(world, 'worldIndex') !== worldIndex
        || value(world, 'status') !== 'not_available'
        || !unresolvedInputs || unresolvedInputs.length !== 0
        || value(candidateDisposition, 'status') !== 'not_available'
        || value(candidateDisposition, 'providerDispositionStatus')
          !== 'current_viewer_provider_excluded_or_unavailable'
        || value(emptySet, 'status') !== 'explicit_complete_native_empty_set'
        || value(emptySet, 'actorId') !== actorId
        || !nonEmptyString(value(emptySet, 'decisionKey'))
        || !isSha256(value(emptySet, 'decisionStateSha256'))
        || !ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER(value(emptySet, 'invocation'))
        || value(emptySet, 'invocation') < 1
        || value(emptySet, 'worldIndex') !== worldIndex
        || value(emptySet, 'scenarioId') !== value(world, 'scenarioId')
        || value(emptySet, 'providerId') !== value(decisionBinding, 'providerId')
        || value(emptySet, 'providerConfigSha256') !== value(decisionBinding, 'providerConfigSha256')
        || !excludedSkillNames || !excludedSkillDispositions
        || !ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER(runtimeSkillCount)
        || runtimeSkillCount < 1
        || !ACTION_TRANSPORT_NUMBER_IS_SAFE_INTEGER(dispositionCount)
        || dispositionCount < runtimeSkillCount
        || excludedSkillNames.length !== dispositionCount
        || excludedSkillDispositions.length !== dispositionCount
        || value(emptySet, 'unresolvedSkillCount') !== 0) {
      return false;
    }
    let selectedSkillExcluded = false;
    for (let skillIndex = 0; skillIndex < excludedSkillNames.length; skillIndex += 1) {
      const excludedName = excludedSkillNames[skillIndex];
      const disposition = excludedSkillDispositions[skillIndex];
      if (!nonEmptyString(excludedName) || !isRecord(disposition)
          || value(disposition, 'skillName') !== excludedName
          || !nonEmptyString(value(disposition, 'reasonCode'))) return false;
      for (let previous = 0; previous < skillIndex; previous += 1) {
        if (excludedSkillNames[previous] === excludedName) return false;
      }
      if (excludedName === skillName) selectedSkillExcluded = true;
    }
    if (!selectedSkillExcluded) return false;
  }
  return true;
}

async function runGameClientEngineTurn({
  payload,
  pageUserId,
  myBattleSide,
  pageLayout,
  isSoloBattle,
  matchId,
  lastLogId = null,
  sinceLogId = null,
  expectedTurnNo = null,
  engineInputProvider,
  legalActionsProvider,
  actionResolvers = {},
  strategyOptions = {},
  chooseMove = defaultChooseStrategicMove,
  hypothesisChooseMove = chooseMove,
  hypothesisScoreBasis = 'same_policy_as_baseline',
  hypothesisAnalysisProvider = null,
  transport,
  requireDecisionBindingEcho = true,
  shouldContinue = null
} = {}) {
  if (shouldContinue != null && typeof shouldContinue !== 'function') {
    throw new TypeError('shouldContinue must be a lifecycle predicate when supplied');
  }
  assertGameClientActionLifecycleActive(shouldContinue);
  const matchIdentity = resolveGameClientResponseMatchIdentity(payload, matchId);
  const cursorEvidence = requireContiguousResponseLogCursor(payload, { matchId: matchIdentity.matchId, sinceLogId });
  const turn = currentManualTurn(payload, { pageUserId, myBattleSide, expectedTurnNo, expectedMatchId: matchIdentity.matchId });
  if (!turn.eligible) return { status: 'not_ready', reasons: turn.reasons, message: turn.message, turnNo: turn.turnNo,
    partyLeadershipStatus: turn.partyLeadershipStatus };
  if (typeof engineInputProvider !== 'function') throw new TypeError('engineInputProvider is required to provide the complete native simulator roster and native-ID mappings');
  if (typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider must be the current createNativeLegalActionProvider instance');
  if (typeof chooseMove !== 'function') throw new TypeError('chooseMove must be a move-selection function');
  if (hypothesisAnalysisProvider != null && typeof hypothesisChooseMove !== 'function') {
    throw new TypeError('hypothesisChooseMove must be a move-selection function when hypothesis analysis is enabled');
  }
  if (typeof hypothesisScoreBasis !== 'string' || !hypothesisScoreBasis.trim()) {
    throw new TypeError('hypothesisScoreBasis must be a nonempty string');
  }
  if (!transport || typeof transport.submit !== 'function') throw new TypeError('transport must expose submit()');
  // R246 event evidence is a separate same-response input from the R244
  // normalized roster. Capture its detached/frozen projection before invoking
  // any caller-owned resolver composer, Engine adapter, legal-action provider
  // or chooser; otherwise those callbacks could rewrite new_logs after the
  // R244 snapshot and make the later hypothesis analysis observe a different
  // event batch under the same response/cursor identity.
  let preCallbackR246Observation = null;
  let preCallbackR246ObservationFailed = false;
  let preCallbackR246ObservationError = null;
  if (typeof hypothesisAnalysisProvider === 'function') {
    try {
      preCallbackR246Observation = extractLiveCombatStatObservationsResearch246(payload, {
        sinceLogId,
        includeRosterState: false
      });
    } catch (error) {
      // Preserve the pre-callback projection failure for the existing
      // hypothesis-analysis error boundary. It must not be recomputed from a
      // response that caller callbacks may have mutated, even if a hostile
      // reflection boundary throws a non-Error value.
      preCallbackR246ObservationFailed = true;
      preCallbackR246ObservationError = error;
    }
  }
  // Resolve the canonical capture-backed Heal/Revive/support capabilities once
  // for this decision. The same table is supplied to catalog validation,
  // baseline ranking and every hypothesis-world scorer. A legal provider may
  // contribute factory-owned overrides through its own data-method contract.
  const resolverComposerDescriptor = Object.getOwnPropertyDescriptor(legalActionsProvider, 'resolveActionResolvers');
  const resolverComposer = resolverComposerDescriptor
    && Object.prototype.hasOwnProperty.call(resolverComposerDescriptor, 'value')
    && typeof resolverComposerDescriptor.value === 'function'
    ? resolverComposerDescriptor.value : null;
  const composedResolvers = resolverComposer
    ? resolverComposer.call(legalActionsProvider, actionResolvers)
    : composeCaptureBackedActionResolvers(actionResolvers);
  const effectiveActionResolvers = assertCaptureBackedActionResolverTable(composedResolvers);
  // Page formation and page-mode flags are diagnostics only. The runtime
  // skill inventory and target domain come from current server state + rules;
  // exact solo/team mode can be derived from a complete roster when absent.
  // Capture the untrusted same-response roster before a page adapter callback can
  // mutate it or introduce a getter that would affect the native/live comparison.
  const liveUnitsByKey = snapshotGameClientLiveRosterByKey(payload);
  // Bind the current-viewer skill inventory from the same response before the
  // page adapter receives the mutable payload. A callback may supply native
  // roster mappings, but must not be able to replace the private skill
  // descriptors later treated as same-response R385/R423 evidence.
  const descriptorState = gameClientState.normalizeGameClientBattleState(payload, {
    myBattleSide, pageUserId,
    ...(Array.isArray(pageLayout?.ally) ? { allyLayout: pageLayout.ally } : {}),
    ...(Array.isArray(pageLayout?.enemy) ? { enemyLayout: pageLayout.enemy } : {}),
    ...(typeof isSoloBattle === 'boolean' ? { isSoloBattle } : {})
  });
  gameClientState.freezeNormalizedR244State(descriptorState);
  if (!SourceResponseIdentity.registerPreCallbackNormalizedR244State(descriptorState, payload)) {
    fail('GAME_CLIENT_R244_PRECALLBACK_SNAPSHOT_REGISTRATION_FAILED',
      'the current source response already has a different pre-callback snapshot registered');
  }
  const rootConstruction = Object.freeze({
    matchId: matchIdentity.matchIdString,
    lastLogId: cursorEvidence.lastLogId,
    turnNo: turn.turnNo,
    // turn.turnKey is validated from the response before engineInputProvider;
    // the provider's actorBattleKey is checked against it immediately below.
    actorBattleKey: turn.turnKey,
    viewerUserId: descriptorState.me.userId,
    viewerSide: myBattleSide,
    pageUserId: String(pageUserId),
    pageUserIdType: typeof pageUserId
  });
  const currentViewerSkillDescriptorBinding =
    CurrentViewerSkillDescriptorMetadataR422.createCurrentViewerSkillDescriptorBinding({
      ...rootConstruction,
      skills: descriptorState.me.skills.map(skill => ({
        id: skill.id,
        name: skill.name,
        targetType: skill.targetType,
        tokenCost: skill.tokenCost,
        resourceCost: skill.resourceCost,
        requiresFullResource: skill.requiresFullResource,
        descriptorMetadata: skill.descriptorMetadata
      }))
    });
  const engineInput = await engineInputProvider({
    payload, turn, pageUserId, myBattleSide, matchIdentity,
    // One exact, recursively frozen R244 state must feed both the Engine
    // roster builder and every current-viewer availability/target consumer.
    normalizedState: descriptorState
  });
  assertGameClientActionLifecycleActive(shouldContinue);
  objectAt(engineInput, 'engineInput');
  if (!Array.isArray(engineInput.roster)) fail('GAME_CLIENT_NATIVE_ROSTER_REQUIRED', 'engineInputProvider must return a complete native roster array');
  const actorId = nonEmptyString(engineInput.actorId, 'engineInput.actorId');
  const actorBattleKey = nonEmptyString(engineInput.actorBattleKey, 'engineInput.actorBattleKey');
  const nativeIdToBattleKey = objectAt(engineInput.nativeIdToBattleKey, 'engineInput.nativeIdToBattleKey');
  if (actorBattleKey !== turn.turnKey || String(nativeIdToBattleKey[actorId] ?? '') !== actorBattleKey) {
    fail('GAME_CLIENT_ENGINE_ACTOR_MAPPING_MISMATCH', 'native actor ID and battle key must resolve to the current live turn.key', {
      actorId, actorBattleKey, turnKey: turn.turnKey,
      mappedBattleKey: nativeIdToBattleKey[actorId] == null ? null : String(nativeIdToBattleKey[actorId])
    });
  }
  // Validate the entire native-ID -> page battle-key bridge before ranking.
  // Otherwise the selected legal set could include targets which cannot be
  // represented by the live page, or omit/duplicate a combatant silently.
  const liveActorSnapshot = liveUnitsByKey.get(actorBattleKey);
  if (!liveActorSnapshot || liveActorSnapshot.side !== turn.myBattleSide) {
    fail('GAME_CLIENT_ENGINE_ACTOR_SIDE_MISMATCH',
      'selected native actor battle key must resolve to the authenticated viewer turn side');
  }
  const nativeIds = new Set();
  const mappedKeys = new Set();
  for (const [index, unit] of engineInput.roster.entries()) {
    objectAt(unit, `engineInput.roster[${index}]`);
    const nativeId = nonEmptyString(unit.id, `engineInput.roster[${index}].id`);
    if (nativeIds.has(nativeId)) fail('GAME_CLIENT_ENGINE_DUPLICATE_NATIVE_ID', `native roster duplicates ID ${nativeId}`, { nativeId });
    nativeIds.add(nativeId);
    const mappedKey = nonEmptyString(nativeIdToBattleKey[nativeId], `nativeIdToBattleKey[${nativeId}]`);
    if (mappedKeys.has(mappedKey)) fail('GAME_CLIENT_ENGINE_DUPLICATE_NATIVE_BATTLE_KEY', `native roster maps multiple IDs to ${mappedKey}`, { nativeId, mappedKey });
    mappedKeys.add(mappedKey);
    const live = liveUnitsByKey.get(mappedKey);
    if (!live) fail('GAME_CLIENT_ENGINE_NATIVE_UNIT_NOT_IN_LIVE_STATE', `native combatant ${nativeId} maps to unknown live key ${mappedKey}`, { nativeId, mappedKey });
    if (String(unit.side) !== live.side || unit.alive !== live.alive) {
      fail('GAME_CLIENT_ENGINE_NATIVE_UNIT_STATE_MISMATCH', `native combatant ${nativeId} side/alive state differs from live key ${mappedKey}`, {
        nativeId, mappedKey, nativeSide: unit.side, liveSide: live.side, nativeAlive: unit.alive, liveAlive: live.alive
      });
    }
    if (live.hp != null && (!Number.isFinite(Number(unit.hp)) || Number(unit.hp) !== live.hp)) {
      fail('GAME_CLIENT_ENGINE_NATIVE_HP_MISMATCH', `native combatant ${nativeId} HP differs from the current live page snapshot`, {
        nativeId, mappedKey, nativeHp: unit.hp ?? null, liveHp: live.hp
      });
    }
    if (live.maxHP != null && (!Number.isFinite(Number(unit.maxHP)) || Number(unit.maxHP) !== live.maxHP)) {
      fail('GAME_CLIENT_ENGINE_NATIVE_MAX_HP_MISMATCH', `native combatant ${nativeId} maxHP differs from the current live page snapshot`, {
        nativeId, mappedKey, nativeMaxHP: unit.maxHP ?? null, liveMaxHP: live.maxHP
      });
    }
    if (live.shield != null && (!Number.isFinite(Number(unit.shield)) || Number(unit.shield) !== live.shield)) {
      fail('GAME_CLIENT_ENGINE_NATIVE_SHIELD_MISMATCH', `native combatant ${nativeId} shield differs from the current live page snapshot`, {
        nativeId, mappedKey, nativeShield: unit.shield ?? null, liveShield: live.shield
      });
    }
    if (live.tokens != null) {
      if (unit.tokens == null || !Number.isFinite(Number(unit.tokens))) {
        fail('GAME_CLIENT_ENGINE_NATIVE_TOKEN_MISSING', `native combatant ${nativeId} omitted the visible live token balance`, {
          nativeId, mappedKey, liveTokens: live.tokens
        });
      }
      if (Number(unit.tokens) !== live.tokens) {
        fail('GAME_CLIENT_ENGINE_NATIVE_TOKEN_MISMATCH', `native combatant ${nativeId} token balance differs from the current live page snapshot`, {
          nativeId, mappedKey, nativeTokens: unit.tokens, liveTokens: live.tokens
        });
      }
    }
    if (live.resource != null && (!Number.isFinite(Number(unit.resource)) || Number(unit.resource) !== live.resource)) {
      fail('GAME_CLIENT_ENGINE_NATIVE_RESOURCE_MISMATCH', `native combatant ${nativeId} resource differs from the current live page snapshot`, {
        nativeId, mappedKey, nativeResource: unit.resource ?? null, liveResource: live.resource
      });
    }
    if (live.resourceMax != null) {
      const nativeResourceMax = unit.resourceMax ?? unit.resource_max ?? unit.advancedResourceMax ?? unit.advanced_resource_max;
      if (!Number.isFinite(Number(nativeResourceMax)) || Number(nativeResourceMax) !== live.resourceMax) {
        fail('GAME_CLIENT_ENGINE_NATIVE_RESOURCE_MAX_MISMATCH', `native combatant ${nativeId} resource maximum differs from the current live page snapshot`, {
          nativeId, mappedKey, nativeResourceMax: nativeResourceMax ?? null, liveResourceMax: live.resourceMax
        });
      }
    }
    if (live.resourceName != null && live.resourceName.trim() !== '') {
      const nativeResourceName = unit.advancedResourceName ?? unit.advanced_resource_name;
      if (String(nativeResourceName ?? '') !== live.resourceName) {
        fail('GAME_CLIENT_ENGINE_NATIVE_RESOURCE_NAME_MISMATCH', `native combatant ${nativeId} advanced-resource name differs from the current live page snapshot`, {
          nativeId, mappedKey, nativeResourceName: nativeResourceName ?? null, liveResourceName: live.resourceName
        });
      }
    }
    if (live.className != null && live.className.trim() !== '' && String(unit.class ?? '') !== live.className) {
      fail('GAME_CLIENT_ENGINE_NATIVE_CLASS_MISMATCH', `native combatant ${nativeId} class differs from the current live page snapshot`, {
        nativeId, mappedKey, nativeClass: unit.class ?? null, liveClass: live.className
      });
    }
  }
  if (engineInput.roster.length !== liveUnitsByKey.size || mappedKeys.size !== liveUnitsByKey.size
      || [...liveUnitsByKey.keys()].some(key => !mappedKeys.has(key))) {
    fail('GAME_CLIENT_ENGINE_ROSTER_COVERAGE_INCOMPLETE', 'native simulator roster and nativeIdToBattleKey must map every live page combatant exactly once', {
      nativeRosterCount: engineInput.roster.length, liveRosterCount: liveUnitsByKey.size,
      missingLiveBattleKeys: [...liveUnitsByKey.keys()].filter(key => !mappedKeys.has(key))
    });
  }
  const actor = engineInput.roster.find(unit => unit && String(unit.id) === actorId);
  if (!actor || String(actor.side) !== myBattleSide || actor.alive !== true || !(Number(actor.hp) > 0)) {
    fail('GAME_CLIENT_ENGINE_ACTOR_STATE_MISMATCH', 'native actor in the simulator roster must be the current living viewer-side actor', {
      actorId, actorFound: Boolean(actor), actorSide: actor?.side ?? null, actorAlive: actor?.alive ?? null, actorHp: actor?.hp ?? null
    });
  }
  const context = {
    ...(engineInput.context && typeof engineInput.context === 'object' ? engineInput.context : {}),
    // These two engine-owned values deliberately follow the spread above:
    // a page adapter may provide roster/context inputs, never the root or
    // descriptor identity that authorizes current-viewer provider callbacks.
    rootConstruction,
    currentViewerSkillDescriptorBinding,
    gameClientNormalizedState: descriptorState,
    gameClientState: payload,
    gameClientMatchId: matchIdentity.matchId,
    gameClientMatchIdentity: matchIdentity,
    gameClientLogCursorEvidence: cursorEvidence,
    gameClientActorId: actorId,
    gameClientActorUserId: descriptorState.me.userId,
    gameClientActorBattleKey: actorBattleKey,
    // Preserve the validated Engine-local ID -> source battle-key bridge for
    // downstream providers. Native IDs and page keys are separate namespaces.
    // This Engine-owned value follows the page context spread above and cannot
    // be replaced by adapter-supplied metadata.
    gameClientNativeIdToBattleKey: Object.freeze(Object.fromEntries(
      Object.entries(nativeIdToBattleKey).map(([nativeId, battleKey]) => [
        String(nativeId), String(battleKey)
      ])
    )),
    gameClientBattleSide: myBattleSide,
    gameClientPageUserId: pageUserId,
    ...(Array.isArray(pageLayout?.ally) ? { gameClientAllyLayout: pageLayout.ally.slice() } : {}),
    ...(Array.isArray(pageLayout?.enemy) ? { gameClientEnemyLayout: pageLayout.enemy.slice() } : {}),
    ...(typeof isSoloBattle === 'boolean' ? { gameClientIsSoloBattle: isSoloBattle } : {})
  };
  assertGameClientActionLifecycleActive(shouldContinue);
  const providerLegalActions = legalActionsProvider(
    engineInput.roster, actorId, context, effectiveActionResolvers
  );
  const nativeDecisionMetadata = assertCompleteNativeDecisionSet(providerLegalActions, actorId, {
    requireDecisionBindingEcho,
    allowEmpty: hypothesisAnalysisProvider != null,
    allowIncomplete: hypothesisAnalysisProvider != null
  });
  // A descriptor trap can leave page-realm prototypes poisoned even though the
  // detached proof was validated with captured methods. Stop before the scorer,
  // which intentionally remains a separate consumer of ordinary collections.
  assertNativeActionTransportIntrinsicsUnchanged();
  const legalActions = nativeDecisionMetadata[ACTION_TRANSPORT_NATIVE_ACTIONS];
  const candidateSetCoverage = summarizeCompleteCandidateSetCoverage(legalActions, nativeDecisionMetadata);
  const baselineCandidateSetComplete = candidateSetCoverage !== null;
  let decision = !baselineCandidateSetComplete || legalActions.length === 0 ? {
    selectionStatus: 'abstained_unresolved_proc_outcomes',
    chosenAction: null,
    chosenScore: null,
    selectionBlockers: [{
      code: baselineCandidateSetComplete ? 'BASELINE_CANDIDATE_SET_EMPTY' : 'BASELINE_CANDIDATE_SET_INCOMPLETE',
      reason: baselineCandidateSetComplete
        ? 'no own action is available in the baseline mechanics world'
        : 'the baseline action set is not complete; per-world Native enumeration must establish each mechanics case'
    }],
    rankedActions: []
  } : chooseMove({
    ...strategyOptions,
    state: { combatants: engineInput.roster },
    actorId,
    legalActions,
    actionResolvers: effectiveActionResolvers
  });
  objectAt(decision, 'strategicDecision');
  const explicitNoSelectionStatuses = [
    'abstained_unresolved_proc_outcomes',
    'abstain_unresolved_action_outcomes',
    'abstain_incomplete_mechanic_state',
    'abstain_incomplete_engine_input'
  ];
  const explicitDecisionAbstention = decision.chosenAction === null
    && explicitNoSelectionStatuses.includes(decision.selectionStatus);
  const noProviderReturnStatuses = [
    'abstain_unresolved_action_outcomes',
    'abstain_incomplete_mechanic_state',
    'abstain_incomplete_engine_input'
  ];
  if (decision.chosenAction === null
      && noProviderReturnStatuses.includes(decision.selectionStatus)
      && hypothesisAnalysisProvider == null) {
    if (!Array.isArray(decision.selectionBlockers) || decision.selectionBlockers.length === 0) {
      fail('GAME_CLIENT_ENGINE_DECISION_ABSTENTION_INVALID',
        'an explicit policy abstention requires a null choice and at least one typed blocker');
    }
    // Keep every verified current-viewer candidate and its policy blocker in
    // the read-only result. Incomplete mechanics are not converted into an
    // arbitrary choice or a transport error; a configured hypothesis consumer
    // may still evaluate additional bounded worlds above this boundary.
    return {
      status: 'shadow_only',
      matchId: matchIdentity.matchIdString,
      matchIdentity,
      turnNo: turn.turnNo,
      actorId,
      actorBattleKey,
      legalActionCount: legalActions.length,
      candidateSetCoverage,
      legalActionDecisionKey: nativeDecisionMetadata.decisionKey ?? null,
      selectionStatus: decision.selectionStatus,
      selectionBlockers: decision.selectionBlockers,
      chosenAction: null,
      submission: {
        status: 'disabled',
        code: PRODUCTION_SUBMISSION_RELEASE_LOCK.code,
        requestSent: false,
        releaseLock: PRODUCTION_SUBMISSION_RELEASE_LOCK
      },
      decision
    };
  }
  let chosen = explicitDecisionAbstention
    ? null : objectAt(decision.chosenAction, 'strategicDecision.chosenAction');
  let chosenFromWorldCandidateSet = false;
  let worldCandidateActionsByExecution = new Map();
  let worldCandidateAnalysisEnabled = false;
  let liveHypothesisAnalysisStatus = { status: 'not_configured' };
  let hypothesisAnalysisStage = 'not_started';
  let readinessSourceMechanicsRanking = null;
  if (hypothesisAnalysisProvider != null) {
    if (typeof hypothesisAnalysisProvider !== 'function') {
      throw new TypeError('hypothesisAnalysisProvider must be a function when supplied');
    }
    let liveEventSummary = null;
    try {
      // Reuse the exact immutable R246 batch captured before any caller
      // callback. Never re-read mutable payload/new_logs at this late stage.
      hypothesisAnalysisStage = 'source_projection';
      if (preCallbackR246ObservationFailed) throw preCallbackR246ObservationError;
      const observed = preCallbackR246Observation;
      if (!observed) {
        fail('GAME_CLIENT_R246_PRECALLBACK_SNAPSHOT_UNAVAILABLE',
          'hypothesis analysis requires the same-response R246 event projection captured before callbacks');
      }
      const actorTarget = (row, { includeSkill = true } = {}) => ({
        actor: row.actor ? { key: row.actor.key ?? null, side: row.actor.side ?? null } : null,
        target: row.target ? { key: row.target.key ?? null, side: row.target.side ?? null } : null,
        ...(includeSkill ? {
          skill: row.skill ? { name: row.skill.name ?? null } : null
        } : {}),
        logId: row.logId,
        temporalScope: row.temporalScope ?? null
      });
      const eventEvidence = {
        schemaVersion: observed.schemaVersion,
        matchId: observed.matchId,
        turnNo: observed.turnNo,
        cursor: observed.cursor,
        logRows: observed.logRows.map(row => ({
          logId: row.logId, kind: row.kind, hasDetails: row.hasDetails, hasFormula: row.hasFormula
        })),
        // R246 attack participants are named `unitKey`, unlike the
        // status/resource projections. Map only those exact keys here; using
        // the generic `.key` projection would silently erase identity.
        attackObservations: observed.attackObservations.map(row => ({
          source: row.source === 'pvp_battle_state.php' ? row.source : null,
          matchId: Number.isSafeInteger(row.matchId) ? row.matchId : null,
          observationKind: row.observationKind === 'attack_exchange_formula_snapshot'
            ? row.observationKind : null,
          actor: row.actor ? {
            key: typeof row.actor.unitKey === 'string' ? row.actor.unitKey : null,
            side: row.actor.side === 'ally' || row.actor.side === 'enemy' ? row.actor.side : null
          } : null,
          target: row.target ? {
            key: typeof row.target.unitKey === 'string' ? row.target.unitKey : null,
            side: row.target.side === 'ally' || row.target.side === 'enemy' ? row.target.side : null
          } : null,
          skill: row.skill ? {
            name: typeof row.skill.name === 'string' ? row.skill.name : null
          } : null,
          logId: Number.isSafeInteger(row.logId) ? row.logId : null,
          formulaFieldsPresent: Array.isArray(row.formulaFieldsPresent)
            ? row.formulaFieldsPresent.filter(value => typeof value === 'string').slice(0, 128).sort()
            : Object.keys(row.rawFormula || {}).sort(),
          durationFullTurns: Number.isSafeInteger(row.durationFullTurns)
            ? row.durationFullTurns : null,
          durationFullTurnsSource: projectSourceFieldSummary(
            row.durationFullTurnsSource, DURATION_SOURCE_FIELD_NAMES),
          temporalScope: row.temporalScope === 'this_exchange_only' ? row.temporalScope : null
        })),
        effectObservations: observed.effectObservations.map(row => ({
          ...actorTarget(row, { includeSkill: false }),
          // Preserve only the two source-qualified Taunt skill identities.
          // Arbitrary/private skill names never cross into policy input.
          ...(row.effect === 'Taunt'
            && (row.tauntSkill === 'Taunt' || row.tauntSkill === 'Rampage Howl')
            ? {
              tauntSkill: row.tauntSkill,
              rampageHowl: row.tauntSkill === 'Rampage Howl'
            }
            : {}),
          // Preserve only the typed event identity needed by the same-match
          // hypothesis consumer. Raw details, formulas, names and account
          // fields remain out of provider input.
          source: row.source === 'pvp_battle_state.php' ? row.source : null,
          kind: ['passive', 'status'].includes(row.kind) ? row.kind : null,
          matchId: Number.isSafeInteger(row.matchId) ? row.matchId : null,
          effect: ['Poison', 'Bleed', 'Burn', 'Frostfire', 'Judgment Seal', 'Taunt'].includes(row.effect) ? row.effect : null,
          temporalScope: row.temporalScope === 'event_application_or_refresh_requires_lifecycle_reducer'
            ? row.temporalScope : null,
          effectSource: projectSourceFieldSummary(row.effectSource, EFFECT_SOURCE_FIELD_NAMES),
          durationFullTurns: Number.isSafeInteger(row.durationFullTurns) ? row.durationFullTurns : null,
          durationFullTurnsSource: projectSourceFieldSummary(
            row.durationFullTurnsSource, DURATION_SOURCE_FIELD_NAMES)
        })),
      resourceObservations: observed.resourceObservations.map(row => ({
          ...actorTarget(row),
          resource: typeof row.resource === 'string' ? row.resource : null,
          before: Number.isFinite(row.before) ? row.before : null,
          after: Number.isFinite(row.after) ? row.after : null,
          max: Number.isFinite(row.max) ? row.max : null,
          consumedBeforeGain: row.consumedBeforeGain === true
        })),
        supportObservations: observed.supportObservations.map(row => ({
          ...actorTarget(row),
          formulaFieldsPresent: Object.keys(row.formula || {}).sort()
        }))
      };
      liveEventSummary = {
        matchId: observed.matchId,
        turnNo: observed.turnNo,
        cursor: observed.cursor,
        logRowCount: observed.logRows.length,
        attackObservationCount: observed.attackObservations.length,
        effectObservationCount: observed.effectObservations.length,
        resourceObservationCount: observed.resourceObservations.length,
        supportObservationCount: observed.supportObservations.length,
        unmatchedLogRows: observed.logRows.filter(row => !row.hasDetails).length
      };
      hypothesisAnalysisStage = 'hypothesis_provider';
      const hypothesisSet = await hypothesisAnalysisProvider({
        matchId: matchIdentity.matchId,
        turnNo: turn.turnNo,
        actorId,
        actorBattleKey,
        viewerSide: myBattleSide,
        currentRoster: structuredClone(engineInput.roster),
        nativeIdToBattleKey: structuredClone(nativeIdToBattleKey),
        currentLegalActions: structuredClone(legalActions),
        sourceCursor: Object.freeze({ sinceLogId: observed.cursor.sinceLogId,
          lastLogId: observed.cursor.lastLogId, status: observed.cursor.status }),
        eventEvidence
      });
      assertGameClientActionLifecycleActive(shouldContinue);
      // The R445 candidate-outcome expansion is already part of the maintained
      // hypothesis consumer, but the live transport scores the lower-level
      // world matrix directly. Apply the same trusted, Native-issued expansion
      // here before deciding whether this response has actionable worlds;
      // otherwise provider-emitted Spellbreaker candidates remain unresolved
      // in every world and unnecessarily force an abstention.
      // Treat the callback result as untrusted until the private WeakSet
      // capability inside the expansion function accepts it. Do not probe
      // scenarios (even with Array.isArray) before that issuer check: ordinary
      // [[Get]] would invoke a Proxy/accessor on a caller-forged set.
      const candidateOutcomeExpansion = hypothesisSet != null
        ? LiveHypothesisDecision.extendLiveHypothesisSetWithCandidateOutcomeAlternatives(
          hypothesisSet, legalActions, actorId)
        : {
          hypothesisSet: null,
          status: 'no_hypothesis_set',
          addedGroupCount: 0,
          candidateCount: 0
        };
      const effectiveHypothesisSet = candidateOutcomeExpansion.hypothesisSet;
      const hasUnmodeledMechanicBaseline = effectiveHypothesisSet?.scenarios?.length === 1
        && effectiveHypothesisSet.coverage?.mechanicCoverageComplete === false
        && Array.isArray(effectiveHypothesisSet.coverage?.unmodeledMechanics)
        && effectiveHypothesisSet.coverage.unmodeledMechanics.length > 0;
      if (effectiveHypothesisSet?.scenarios?.length >= 2 || hasUnmodeledMechanicBaseline) {
        worldCandidateAnalysisEnabled = true;
        hypothesisAnalysisStage = 'per_world_candidate_enumeration_and_scoring';
        const baselineInventory = nativeDecisionMetadata.runtimeInventory;
        const baselineProviderBinding = nativeDecisionMetadata.decisionBinding;
        const perWorldCandidateProvider = ({ initialState, worldIndex }) => {
          try {
            hypothesisAnalysisStage = 'per_world_native_provider_invocation';
            const providerWorldActions = legalActionsProvider(
              initialState, actorId, context, effectiveActionResolvers
            );
            hypothesisAnalysisStage = 'per_world_native_candidate_validation';
            const worldMetadata = assertCompleteNativeDecisionSet(providerWorldActions, actorId, {
              requireDecisionBindingEcho,
              allowEmpty: true
            });
            assertNativeActionTransportIntrinsicsUnchanged();
            const worldActions = worldMetadata[ACTION_TRANSPORT_NATIVE_ACTIONS];
            hypothesisAnalysisStage = 'per_world_inventory_identity_validation';
            const worldInventory = worldMetadata.runtimeInventory;
            const worldBinding = worldMetadata.decisionBinding;
            let sameSkillInventory = ACTION_TRANSPORT_ARRAY_IS_ARRAY(worldInventory?.skillNames)
              && ACTION_TRANSPORT_ARRAY_IS_ARRAY(baselineInventory?.skillNames)
              && worldInventory.skillNames.length === baselineInventory.skillNames.length;
            for (let index = 0; sameSkillInventory && index < worldInventory.skillNames.length; index += 1) {
              if (worldInventory.skillNames[index] !== baselineInventory.skillNames[index]) {
                sameSkillInventory = false;
              }
            }
            const sameInventoryProvider = Boolean(
              baselineProviderBinding && worldBinding
              && worldBinding.providerId === baselineProviderBinding.providerId
              && worldBinding.providerConfigSha256 === baselineProviderBinding.providerConfigSha256
            );
            if (String(worldMetadata.actorId ?? '') !== String(nativeDecisionMetadata.actorId ?? '')
                || worldInventory.mode !== baselineInventory.mode
                || worldInventory.evidence?.complete !== true
                || !sameSkillInventory || !sameInventoryProvider
                || worldMetadata.providerCallbackBindingEchoRequired !== true) {
              fail('GAME_CLIENT_HYPOTHESIS_WORLD_INVENTORY_MISMATCH',
                'a mechanics world must reuse the exact current-viewer skill inventory and provider identity');
            }
            hypothesisAnalysisStage = 'per_world_candidate_execution_identity';
            for (let actionIndex = 0; actionIndex < worldActions.length; actionIndex += 1) {
              const action = worldActions[actionIndex];
              const executionKey = LiveHypothesisDecision.candidateExecutionIdentity(action);
              hypothesisAnalysisStage = 'per_world_candidate_execution_lookup';
              const prior = actionTransportMapGet(worldCandidateActionsByExecution, executionKey);
              if (!prior) {
                hypothesisAnalysisStage = 'per_world_candidate_execution_insert';
                actionTransportMapSet(worldCandidateActionsByExecution, executionKey, action);
              }
              hypothesisAnalysisStage = 'per_world_candidate_execution_identity';
            }
            hypothesisAnalysisStage = 'per_world_candidate_capture_complete';
            return { legalActions: worldActions, complete: true, metadata: worldMetadata };
          } catch (error) {
            // A provider can mutate a global and then throw while its Proxy
            // descriptors are being read. Detect that mutation before treating
            // the error as an ordinary unavailable mechanics world.
            assertNativeActionTransportIntrinsicsUnchanged();
            let errorCode = null;
            if (error && (typeof error === 'object' || typeof error === 'function')) {
              try {
                const descriptor = ACTION_TRANSPORT_GET_OWN_PROPERTY_DESCRIPTOR(error, 'code');
                if (nativeProofDescriptorHasValue(descriptor) && typeof descriptor.value === 'string') {
                  errorCode = descriptor.value;
                }
              } catch (_) {
                errorCode = null;
              }
            }
            if (errorCode === 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED') throw error;
            return {
              legalActions: [],
              complete: false,
              metadata: null,
              reasonCode: errorCode || 'GAME_CLIENT_HYPOTHESIS_WORLD_CANDIDATE_SET_UNAVAILABLE'
            };
          }
        };
        const rankedAnalysis = {
          ...LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
            hypothesisSet: effectiveHypothesisSet,
            actorId,
            legalActions,
            candidateSetProvider: perWorldCandidateProvider,
            stageObserver: stage => {
              hypothesisAnalysisStage = stage;
            },
            scoreScenario: ({ initialState, legalActions: worldActions, scenario }) => {
              hypothesisAnalysisStage = 'world_policy_scoring';
              return hypothesisChooseMove({
              ...strategyOptions,
              state: { combatants: initialState },
              actorId,
              legalActions: worldActions,
              actionResolvers: effectiveActionResolvers,
              hypothesisScenario: scenario
              });
            }
          }),
          scenarioScoreBasis: hypothesisScoreBasis
        };
        // Reuse the exact current-response candidate/world score matrix for the
        // current-viewer readiness sensitivity projection. No candidate
        // re-enumeration or second mechanics-world scoring pass is performed.
        readinessSourceMechanicsRanking = rankedAnalysis;
        liveHypothesisAnalysisStatus = {
          status: 'evaluated',
          worldCount: rankedAnalysis.worldCount,
          hypothesisSetComplete: rankedAnalysis.hypothesisSet.complete,
          scenarioScoreBasis: hypothesisScoreBasis,
          sourceCursorStatus: liveEventSummary.cursor.status,
          candidateOutcomeExpansion: {
            status: candidateOutcomeExpansion.status,
            addedGroupCount: candidateOutcomeExpansion.addedGroupCount || 0,
            candidateCount: candidateOutcomeExpansion.candidateCount || 0
          }
        };
        hypothesisAnalysisStage = 'recommendation_binding';
        const recommendation = rankedAnalysis.recommendation;
        if (typeof recommendation.candidateHandle === 'string') {
          const candidateRow = rankedAnalysis.rankedCandidates.find(row =>
            row.candidateHandle === recommendation.candidateHandle);
          const executionKey = candidateRow?.executionKey;
          const worldAction = typeof executionKey === 'string'
            ? actionTransportMapGet(worldCandidateActionsByExecution, executionKey) : null;
          const selectedConditionalAvailability = recommendation.conditionalAvailability || null;
          const isConditionalWorldSubsetRecommendation = Boolean(
            selectedConditionalAvailability
            && (recommendation.status === 'conditional_live_candidate_world_subset'
              || recommendation.status === 'conditional_candidate_with_unmodeled_mechanics')
          );
          const sameIndexes = (left, right) => {
            if (!ACTION_TRANSPORT_ARRAY_IS_ARRAY(left)
                || !ACTION_TRANSPORT_ARRAY_IS_ARRAY(right)
                || left.length !== right.length) return false;
            for (let index = 0; index < left.length; index += 1) {
              if (left[index] !== right[index]) return false;
            }
            return true;
          };
          const conditionalScore = recommendation.conditionalMinimumScore
            ?? recommendation.conditionalModeledScore;
          const actionSkillName = worldAction
            ? (typeof worldAction.skill === 'string' ? worldAction.skill : worldAction.skill?.name)
            : null;
          const actionDecisionBinding = worldAction?.legalityEvidence?.runtimeDecisionBinding;
          const absentWorldDispositionsValid = hasExplicitNativeEmptyWorldDispositions({
            candidateRow, actorId, selectedAction: worldAction, worldCount: rankedAnalysis.worldCount
          });
          const conditionalCandidateValid = isConditionalWorldSubsetRecommendation
            && absentWorldDispositionsValid
            && candidateRow?.status === 'conditionally_available_or_unscored'
            && candidateRow.conditionalRankingEligible === true
            && candidateRow.uniquelyBestInEveryAvailableWorld === true
            && candidateRow.absentWorldsHaveNoAlternatives === true
            && candidateRow.contractStable === true
            && Number.isSafeInteger(candidateRow.worldCount)
            && candidateRow.worldCount === candidateRow.availability?.presentWorldCount
            && candidateRow.availability?.presentWorldCount > 0
            && candidateRow.availability.presentWorldCount < rankedAnalysis.worldCount
            && candidateRow.availability.totalWorldCount === rankedAnalysis.worldCount
            && candidateRow.conditionalMinimumScore === conditionalScore
            && selectedConditionalAvailability.scope
              === 'only_worlds_where_native_provider_returned_candidate'
            && selectedConditionalAvailability.presentWorldCount
              === candidateRow.availability.presentWorldCount
            && selectedConditionalAvailability.totalWorldCount
              === candidateRow.availability.totalWorldCount
            && selectedConditionalAvailability.uniquelyBestInEveryAvailableWorld === true
            && selectedConditionalAvailability.absentWorldsHaveNoAlternatives === true
            && sameIndexes(selectedConditionalAvailability.presentWorldIndexes,
              candidateRow.availability.presentWorldIndexes)
            && sameIndexes(selectedConditionalAvailability.absentWorldIndexes,
              candidateRow.availability.absentWorldIndexes)
            && ACTION_TRANSPORT_NUMBER_IS_FINITE(conditionalScore);
          const universalCandidateValid = candidateRow?.status === 'ranked'
            && candidateRow.contractStable === true
            && candidateRow.availability?.presentWorldCount === rankedAnalysis.worldCount;
          if (!candidateRow || (!universalCandidateValid && !conditionalCandidateValid) || !worldAction) {
            throw new TypeError('live hypothesis recommendation did not resolve to a stable Native candidate with either universal availability or the exact guarded conditional-availability receipt');
          }
          const baselineAction = legalActions.find(action =>
            LiveHypothesisDecision.candidateExecutionIdentity(action) === executionKey);
          // Execution identity is intentionally narrower than the semantic
          // action contract. A root candidate with the same request tuple must
          // not replace a per-world Native candidate whose cost, transitions,
          // proc rules or parameters differ.
          if (baselineAction
              && LiveHypothesisDecision.candidateContractIdentity(baselineAction)
                !== LiveHypothesisDecision.candidateContractIdentity(worldAction)) {
            fail('GAME_CLIENT_HYPOTHESIS_BASELINE_CANDIDATE_CONTRACT_MISMATCH',
              'the baseline action shares a transport key with the selected world candidate but has a different semantic contract');
          }
          // Prefer the root object only after semantic contract equality is
          // established; otherwise only the verified world object is eligible.
          chosen = baselineAction || worldAction;
          chosenFromWorldCandidateSet = !baselineAction;
          decision = {
            ...decision,
            chosenAction: chosen,
            chosenScore: isConditionalWorldSubsetRecommendation
              ? conditionalScore
              : recommendation.status === 'conditional_candidate_with_unmodeled_mechanics'
                ? recommendation.conditionalModeledScore : recommendation.worstCaseScore,
            selectionStatus: 'selected_hypothesis_world_union_candidate',
            selectionBlockers: [],
            chosenDecisionBasis: isConditionalWorldSubsetRecommendation
              ? 'live_hypothesis_conditional_world_subset_min_score'
              : recommendation.status === 'conditional_candidate_with_unmodeled_mechanics'
                ? 'live_hypothesis_conditional_world_union_min_score'
                : 'live_hypothesis_world_union_robust_min_score',
            chosenCandidateAvailability: candidateRow.availability,
            liveHypothesisAnalysis: rankedAnalysis,
            liveHypothesisEvidence: liveEventSummary
          };
        } else if (worldCandidateAnalysisEnabled) {
          const preserveBaselineDiagnostic = recommendation.status
            === 'baseline_diagnostic_only_unmodeled_mechanics';
          if (preserveBaselineDiagnostic && chosen != null) {
            // One unchanged baseline world is not a counterfactual choice set.
            // Keep the independently verified baseline decision and attach
            // the unmodelled-mechanics diagnostic without calling it robust.
            decision = {
              ...decision,
              liveHypothesisAnalysis: rankedAnalysis,
              liveHypothesisEvidence: liveEventSummary
            };
          } else {
            chosen = null;
            decision = {
              ...decision,
              chosenAction: null,
              chosenScore: null,
              selectionStatus: 'abstain_unresolved_action_outcomes',
              selectionBlockers: [{
                code: 'LIVE_HYPOTHESIS_WORLD_CANDIDATE_SELECTION_WITHHELD',
                reason: recommendation.status
              }],
              chosenDecisionBasis: 'per_world_candidate_union_withheld',
              liveHypothesisAnalysis: rankedAnalysis,
              liveHypothesisEvidence: liveEventSummary
            };
          }
        } else {
          decision = { ...decision, liveHypothesisAnalysis: rankedAnalysis,
            liveHypothesisEvidence: liveEventSummary };
        }
      } else {
        liveHypothesisAnalysisStatus = {
          status: 'no_actionable_hypothesis_worlds',
          sourceCursorStatus: liveEventSummary.cursor.status,
          candidateOutcomeExpansion: {
            status: candidateOutcomeExpansion.status,
            addedGroupCount: candidateOutcomeExpansion.addedGroupCount || 0,
            candidateCount: candidateOutcomeExpansion.candidateCount || 0
          }
        };
        decision = { ...decision, liveHypothesisEvidence: liveEventSummary };
      }
    } catch (error) {
      // A failed per-world re-enumeration cannot silently fall back to the
      // baseline set: doing so would discard candidate possibilities from
      // other mechanics worlds. Keep diagnostics, but abstain for this turn.
      const coverageIncomplete = error?.code === 'LIVE_HYPOTHESIS_MECHANICS_COVERAGE_INCOMPLETE';
      liveHypothesisAnalysisStatus = {
        status: coverageIncomplete ? 'incomplete_coverage' : 'unavailable',
        code: typeof error?.code === 'string' ? error.code : 'LIVE_HYPOTHESIS_ANALYSIS_FAILED',
        stage: hypothesisAnalysisStage,
      };
      if (worldCandidateAnalysisEnabled) {
        chosen = null;
        decision = {
          ...decision,
          chosenAction: null,
          chosenScore: null,
          selectionStatus: 'abstain_unresolved_action_outcomes',
          selectionBlockers: [{
            code: 'LIVE_HYPOTHESIS_WORLD_CANDIDATE_ANALYSIS_UNAVAILABLE',
            reasonCode: liveHypothesisAnalysisStatus.code
          }],
          chosenDecisionBasis: 'per_world_candidate_union_abstained',
          ...(liveEventSummary ? { liveHypothesisEvidence: liveEventSummary } : {})
        };
      } else if (liveEventSummary) decision = { ...decision, liveHypothesisEvidence: liveEventSummary };
    }
    if (readinessSourceMechanicsRanking) {
      try {
        const worldCoverage = readinessSourceMechanicsRanking.candidateSetCoverage?.allWorlds || [];
        let worldsWithDispositionMetadata = 0;
        for (let index = 0; index < worldCoverage.length; index += 1) {
          if (worldCoverage[index]?.dispositionsAvailable === true) worldsWithDispositionMetadata += 1;
        }
        const readinessBaselineAnalysis = {
          ranking: readinessSourceMechanicsRanking,
          candidateProvider: {
            mode: 'caller_supplied_per_mechanics_world_provider',
            provenanceAuthenticatedByAdapter: false,
            worldsWithDispositionMetadata,
            totalWorlds: readinessSourceMechanicsRanking.worldCount
          }
        };
        const readinessAnalysis =
          CurrentViewerReadinessConsumer.projectStrategicMovesAcrossReadinessHypothesesFromBaselineAnalysis(
            readinessBaselineAnalysis);
        const readinessSelection =
          CurrentViewerReadinessConsumer.selectRobustCandidateAcrossReadinessHypotheses(
            readinessAnalysis);
        const readinessRankings =
          CurrentViewerReadinessRankings.projectStrategicMovesAcrossReadinessHypothesisRankings(
            readinessAnalysis);
        // Mode is informational only. Accept it only from the private R244
        // actor/profile capability created from this exact normalized response,
        // then reconcile the full response/turn/actor tuple before reading
        // allowed_modes. Never use engineInput.context.mode or page flags here.
        const currentViewerModeProfileBinding = readCurrentViewerModeProfileBindingForActor({
          actor,
          actorId,
          actorBattleKey,
          descriptorState,
          rootConstruction,
          viewerSide: myBattleSide
        });
        const currentViewerModeSensitivity =
          CurrentViewerReadinessRankings.projectStrategicMovesAcrossCurrentViewerModeHypothesisRankings(
            readinessAnalysis, {
              legalActions,
              actorId,
              currentViewerModeProfileBinding
            });
        const readinessRankingsWithModeSensitivity = {
          ...readinessRankings,
          currentViewerModeSensitivity
        };

        if (readinessSelection.status === 'selected_robust_candidate') {
          const candidateRow = readinessSourceMechanicsRanking.rankedCandidates.find(row =>
            row.candidateHandle === readinessSelection.candidateHandle);
          const executionKey = readinessSelection.executionKey;
          const worldAction = typeof executionKey === 'string'
            ? actionTransportMapGet(worldCandidateActionsByExecution, executionKey) : null;
          if (!candidateRow || candidateRow.status !== 'ranked'
              || candidateRow.contractStable !== true
              || candidateRow.executionKey !== executionKey
              || candidateRow.availability?.presentWorldCount !== readinessSourceMechanicsRanking.worldCount
              || candidateRow.availability?.totalWorldCount !== readinessSourceMechanicsRanking.worldCount
              || !worldAction
              || LiveHypothesisDecision.candidateExecutionIdentity(worldAction) !== executionKey) {
            fail('GAME_CLIENT_READINESS_CANDIDATE_IDENTITY_MISMATCH',
              'the readiness intersection did not resolve to the exact universally available Native candidate');
          }
          const baselineAction = legalActions.find(action =>
            LiveHypothesisDecision.candidateExecutionIdentity(action) === executionKey);
          if (baselineAction
              && LiveHypothesisDecision.candidateContractIdentity(baselineAction)
                !== LiveHypothesisDecision.candidateContractIdentity(worldAction)) {
            fail('GAME_CLIENT_READINESS_BASELINE_CANDIDATE_CONTRACT_MISMATCH',
              'the readiness-selected Native candidate conflicts with the root candidate semantic contract');
          }
          chosen = baselineAction || worldAction;
          chosenFromWorldCandidateSet = !baselineAction;
          decision = {
            ...decision,
            chosenAction: chosen,
            chosenScore: readinessSelection.worstCaseScore,
            selectionStatus: 'selected_current_viewer_readiness_robust_candidate',
            selectionBlockers: [],
            chosenDecisionBasis:
              'current_viewer_readiness_robust_interpretation_intersection_min_score',
            chosenCandidateAvailability: candidateRow.availability
          };
        } else if (readinessSelection.status === 'withheld_no_candidate_common_to_all_mechanics_worlds'
            || readinessSelection.status === 'withheld_no_candidate_common_to_all_interpretations'
            || readinessSelection.status === 'withheld_robust_candidate_tie') {
          // A readiness intersection is an additional robust-selection layer.
          // It must not erase the existing explicitly qualified conditional
          // mechanics-world recommendation: those recommendations are valid
          // only where the Native provider emitted the candidate, with absent
          // worlds proven to have no alternatives. Preserve that independent
          // conditional result while retaining this readiness-only withheld
          // receipt for diagnostics.
          const preserveConditionalMechanicsRecommendation =
            readinessSelection.status === 'withheld_no_candidate_common_to_all_mechanics_worlds'
            && chosen != null
            && decision?.selectionStatus === 'selected_hypothesis_world_union_candidate'
            && (decision?.chosenDecisionBasis === 'live_hypothesis_conditional_world_subset_min_score'
              || decision?.chosenDecisionBasis === 'live_hypothesis_conditional_world_union_min_score');
          if (!preserveConditionalMechanicsRecommendation) {
            chosen = null;
            decision = {
              ...decision,
              chosenAction: null,
              chosenScore: null,
              selectionStatus: 'abstain_unresolved_action_outcomes',
              selectionBlockers: [{
                code: 'CURRENT_VIEWER_READINESS_INTERPRETATION_SELECTION_WITHHELD',
                reasonCode: readinessSelection.status
              }],
              chosenDecisionBasis:
                'current_viewer_readiness_interpretation_withheld'
            };
          }
        }
        decision = {
          ...decision,
          liveCurrentViewerReadinessSelection: readinessSelection,
          liveCurrentViewerReadinessRankings: readinessRankingsWithModeSensitivity
        };
      } catch (_) {
        // Readiness is an observational overlay. Projection failure must never
        // change the independently computed mechanics decision or its choice.
        decision = { ...decision, liveCurrentViewerReadinessRankingsStatus: 'unavailable' };
      }
    }
    decision = { ...decision, liveHypothesisAnalysisStatus };
  }
  if (hypothesisAnalysisProvider != null && !worldCandidateAnalysisEnabled) {
    // Hypothesis support is additive, not a bypass around incomplete Native
    // inventory. Only an actually enumerated and validated candidate set for
    // every mechanics world may repair an incomplete root candidate list.
    if (legalActions.length === 0) {
      fail('GAME_CLIENT_ENGINE_NO_LEGAL_ACTIONS',
        'the current viewer has no legal candidates and no validated mechanics-world enumeration supplied one');
    }
    if (!baselineCandidateSetComplete) {
      fail('GAME_CLIENT_ENGINE_INCOMPLETE_LEGAL_SET',
        'the nonempty baseline action set is incomplete and no validated mechanics-world candidate enumeration repaired it');
    }
  }
  if (chosen == null) {
    const allowedNoChoiceStatuses = [
      'abstained_unresolved_proc_outcomes',
      'abstain_unresolved_action_outcomes',
      'abstain_incomplete_mechanic_state',
      'abstain_incomplete_engine_input'
    ];
    const requiresTypedBlocker = decision.selectionStatus !== 'abstained_unresolved_proc_outcomes';
    if (!allowedNoChoiceStatuses.includes(decision.selectionStatus)
        || (requiresTypedBlocker
          && (!Array.isArray(decision.selectionBlockers) || decision.selectionBlockers.length === 0))) {
      fail('GAME_CLIENT_ENGINE_DECISION_CHOICE_REQUIRED',
        'the Strategic Move policy omitted a chosen action without an explicit typed abstention');
    }
    if (!PRODUCTION_SUBMISSION_RELEASE_LOCK.enabled) {
      // Shadow remains the product's read-only browser state surface even
      // when mechanics worlds withhold an action choice. Preserve the typed
      // decision/availability diagnostics and explicit no-request outcome.
      return {
        status: 'shadow_only',
        matchId: matchIdentity.matchIdString,
        matchIdentity,
        turnNo: turn.turnNo,
        actorId,
        actorBattleKey,
        legalActionCount: legalActions.length,
        candidateSetCoverage,
        legalActionDecisionKey: nativeDecisionMetadata.decisionKey ?? null,
        selectionStatus: decision.selectionStatus,
        selectionBlockers: Array.isArray(decision.selectionBlockers) ? decision.selectionBlockers : [],
        chosenAction: null,
        submission: {
          status: 'disabled',
          code: PRODUCTION_SUBMISSION_RELEASE_LOCK.code,
          requestSent: false,
          releaseLock: PRODUCTION_SUBMISSION_RELEASE_LOCK
        },
        decision
      };
    }
    return {
      status: 'decision_abstained',
      matchId: matchIdentity.matchIdString,
      matchIdentity,
      turnNo: turn.turnNo,
      actorId,
      actorBattleKey,
      legalActionCount: legalActions.length,
      candidateSetCoverage,
      legalActionDecisionKey: nativeDecisionMetadata.decisionKey ?? null,
      chosenAction: null,
      submission: {
        status: 'not_attempted',
        code: decision.selectionStatus === 'abstain_unresolved_action_outcomes'
          ? 'STRATEGY_ACTION_OUTCOME_UNRESOLVED' : 'STRATEGY_UNRESOLVED_MECHANICS',
        requestSent: false
      },
      decision
    };
  }
  const executionKey = LiveHypothesisDecision.candidateExecutionIdentity(chosen);
  const baselineCandidateAction = legalActions.find(action =>
    LiveHypothesisDecision.candidateExecutionIdentity(action) === executionKey);
  const worldCandidateAction = chosenFromWorldCandidateSet
    ? actionTransportMapGet(worldCandidateActionsByExecution, executionKey) : null;
  const candidateAction = baselineCandidateAction || worldCandidateAction;
  if (!candidateAction || (!baselineCandidateAction && !chosenFromWorldCandidateSet)
      || (chosenFromWorldCandidateSet && worldCandidateAction !== chosen)) {
    fail('GAME_CLIENT_ENGINE_CHOSEN_ACTION_NOT_IN_VERIFIED_WORLD_SET',
      'Strategic Move policy output must map to the exact baseline candidate or to an action emitted by the maintained Native provider for a mechanics world', {
        chosenAction: chosen
      });
  }
  // Continue producing a read-only shadow decision while the release lock is
  // closed.  Do not call even a caller-supplied transport.submit(): wrappers
  // cannot turn an unqualified candidate into a live action by injecting a
  // custom transport.
  if (!PRODUCTION_SUBMISSION_RELEASE_LOCK.enabled) {
    return {
      status: 'shadow_only',
      matchId: matchIdentity.matchIdString,
      matchIdentity,
      turnNo: turn.turnNo,
      actorId,
      actorBattleKey,
      legalActionCount: legalActions.length,
      candidateSetCoverage,
      legalActionDecisionKey: nativeDecisionMetadata.decisionKey ?? null,
      chosenAction: chosen,
      submission: {
        status: 'disabled',
        code: PRODUCTION_SUBMISSION_RELEASE_LOCK.code,
        requestSent: false,
        releaseLock: PRODUCTION_SUBMISSION_RELEASE_LOCK
      },
      decision
    };
  }
  const submissionCursors = resolveSubmissionCursorPair({
    payload, sinceLogId, lastLogId
  });
  assertGameClientActionLifecycleActive(shouldContinue);
  const submission = await transport.submit({
    payload,
    action: candidateAction,
    pageUserId,
    myBattleSide,
    nativeActorId: actorId,
    actorBattleKey,
    nativeIdToBattleKey,
    matchId: matchIdentity.matchId,
    sinceLogId: submissionCursors.sinceLogId,
    lastLogId: submissionCursors.lastLogId,
    expectedTurnNo: turn.turnNo
  });
  return {
    status: submission.status,
    matchId: matchIdentity.matchIdString,
    matchIdentity,
    turnNo: turn.turnNo,
    actorId,
    actorBattleKey,
    legalActionCount: legalActions.length,
    candidateSetCoverage,
    legalActionDecisionKey: nativeDecisionMetadata.decisionKey ?? null,
    chosenAction: chosen,
    submission,
    decision
  };
}


/**
 * Optional R67-style polling shell. It polls the current page's state endpoint,
 * invokes the headless engine once per eligible manual turn, and relies on the
 * transport's accepted/rejected/ambiguous guards to prevent duplicate actions.
 * No action is submitted until start() is called by the host integration.
 */
function createGameClientAutoPlayer({
  matchId,
  pageUserId,
  myBattleSide,
  pageLayout,
  isSoloBattle,
  engineInputProvider,
  legalActionsProvider,
  actionResolvers = {},
  strategyOptions = {},
  chooseMove = defaultChooseStrategicMove,
  hypothesisChooseMove = chooseMove,
  hypothesisScoreBasis = 'same_policy_as_baseline',
  hypothesisAnalysisProvider = null,
  transport,
  fetchImpl = globalThis.fetch,
  pollIntervalMs = 650,
  initialSinceLogId = 0,
  onResult = () => {},
  onError = () => {},
  setTimeoutImpl = globalThis.setTimeout,
  clearTimeoutImpl = globalThis.clearTimeout,
  AbortControllerImpl = globalThis.AbortController
} = {}) {
  const resolvedMatchId = finiteInteger(matchId, 'MATCH_ID', 1);
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl must be a function');
  if (!transport || typeof transport.submit !== 'function'
      || typeof transport.readBattleState !== 'function'
      || typeof transport.reconcileFreshState !== 'function') {
    throw new TypeError('transport must expose submit(), readBattleState() and reconcileFreshState()');
  }
  if (!Number.isInteger(pollIntervalMs) || pollIntervalMs < 250 || pollIntervalMs > 10000) {
    throw new RangeError('pollIntervalMs must be an integer between 250 and 10000');
  }
  if (typeof setTimeoutImpl !== 'function' || typeof clearTimeoutImpl !== 'function') {
    throw new TypeError('timeout functions must be supplied');
  }
  if (typeof AbortControllerImpl !== 'function') {
    throw new TypeError('AbortControllerImpl must be a function');
  }
  let running = false;
  let inFlight = false;
  let timer = null;
  // A generation invalidates every continuation from a stopped run. It also
  // prevents a quick stop/start from reviving the old in-flight tick.
  let lifecycleGeneration = 0;
  let lifecycleAbortController = null;
  let lastLogId = finiteInteger(initialSinceLogId, 'initialSinceLogId', 0);
  let blockedTurnNo = null;
  let lastResult = null;
  let lastError = null;

  async function tick(expectedGeneration = lifecycleGeneration) {
    if (!running || inFlight || expectedGeneration !== lifecycleGeneration) return;
    const isActive = () => running && expectedGeneration === lifecycleGeneration;
    const requestController = lifecycleAbortController;
    if (!requestController || !requestController.signal) return;
    inFlight = true;
    let observedTurnNo = null;
    try {
      const requestedSinceLogId = lastLogId;
      const payload = await transport.readBattleState(resolvedMatchId, requestedSinceLogId, {
        signal: requestController.signal
      });
      // Stop may occur while the state GET/body is pending. Its eventual
      // response is observation-only and must not continue into a decision.
      if (!isActive()) return;
      const turnNo = exactTurnNumber(payload.match.turn_no, 'match.turn_no', 0);
      const cursorEvidence = requireContiguousResponseLogCursor(payload, {
        matchId: resolvedMatchId, sinceLogId: requestedSinceLogId
      });
      const responseLastLogId = finiteInteger(payload.last_log_id ?? 0, 'last_log_id', 0);
      // Advance only after this exact response batch is proven contiguous.
      lastLogId = Math.max(requestedSinceLogId, responseLastLogId);
      observedTurnNo = turnNo;
      if (blockedTurnNo != null && blockedTurnNo !== turnNo) blockedTurnNo = null;
      const reconciliation = transport.reconcileFreshState(payload, {
        pageUserId, myBattleSide, matchId: resolvedMatchId, sinceLogId: requestedSinceLogId
      });
      // The R459 ledger is authoritative for whether a previous accepted,
      // rejected or ambiguous POST has been reconciled. Do not evaluate another
      // action while that same-turn outcome is unresolved or fresh evidence is
      // insufficient to clear it.
      const reconciliationStatus = !reconciliation || typeof reconciliation !== 'object'
        || typeof reconciliation.reconciliationBlocked !== 'boolean'
        ? 'reconciliation_blocked'
        : reconciliation.unknownOutcomeTurnNo === turnNo
          ? 'outcome_unknown_requires_fresh_state'
          : reconciliation.acceptedTurnNo === turnNo
            ? 'already_accepted_this_turn'
            : reconciliation.rejectedTurnNo === turnNo
              ? 'server_rejected_this_turn'
              : reconciliation.reconciliationBlocked === true ? 'reconciliation_blocked' : null;
      if (reconciliationStatus) {
        // Reconciliation is bound to the original GET cursor recorded with the
        // uncertain POST. Keep polling from that exact cursor until the ledger
        // can prove advancement; advancing to this response's end cursor here
        // would make the required reconciliation evidence impossible to match.
        lastLogId = resolveGameClientAutoPlayerCursor({
          requestedSinceLogId,
          currentLastLogId: lastLogId,
          status: reconciliationStatus,
          reconciliation
        });
        const result = {
          status: reconciliationStatus,
          matchId: String(resolvedMatchId),
          turnNo,
          reconciliation
        };
        lastResult = result;
        lastError = null;
        blockedTurnNo = turnNo;
        try { onResult(result); } catch (_) { /* observer errors must not break the loop */ }
        return;
      }
      if (blockedTurnNo === turnNo || !isActive()) {
        return;
      }
      const result = await runGameClientEngineTurn({
        payload, pageUserId, myBattleSide, pageLayout, isSoloBattle,
        matchId: resolvedMatchId, lastLogId: cursorEvidence.lastLogId, sinceLogId: requestedSinceLogId, expectedTurnNo: turnNo,
        engineInputProvider, legalActionsProvider, actionResolvers, strategyOptions, chooseMove,
        hypothesisChooseMove, hypothesisScoreBasis, hypothesisAnalysisProvider, transport, shouldContinue: isActive
      });
      if (!isActive()) return;
      lastResult = result;
      lastError = null;
      lastLogId = resolveGameClientAutoPlayerCursor({
        requestedSinceLogId,
        currentLastLogId: lastLogId,
        submissionLastLogId: result.submission?.state?.last_log_id,
        status: result.status
      });
      if (result.status === 'accepted' || result.status === 'ambiguous' || result.status === 'rejected'
          || result.status === 'server_rejected_this_turn'
          || result.status === 'outcome_unknown_requires_fresh_state'
          || result.status === 'reconciliation_blocked' || result.status === 'already_pending'
          || result.status === 'already_accepted_this_turn' || result.status === 'shadow_only'
          || result.status === 'decision_abstained') {
        // A shadow decision is intentionally one observation per viewer turn;
        // do not recompute it every poll unless retryCurrentTurn() is explicit.
        // The cursor policy above preserves the original request cursor for
        // submitted outcomes until R459 confirms fresh-state reconciliation.
        blockedTurnNo = turnNo;
      }
      try { onResult(result); } catch (_) { /* observer errors must not break the action loop */ }
    } catch (error) {
      // A stopped/stale generation is not a transport or decision failure and
      // must not publish a stale error or block the next explicit Start.
      if (!isActive() || error?.code === 'GAME_CLIENT_ACTION_POLL_STOPPED') return;
      lastError = error;
      try { onError(error); } catch (_) { /* observer errors must not break the loop */ }
      // Avoid recomputing the same bad decision every poll. It can be manually
      // retried with retryCurrentTurn(), or it automatically unlocks next turn.
      if (Number.isInteger(observedTurnNo)) blockedTurnNo = observedTurnNo;
    } finally {
      inFlight = false;
      if (running) {
        const scheduledGeneration = lifecycleGeneration;
        timer = setTimeoutImpl(() => {
          timer = null;
          void tick(scheduledGeneration);
        }, pollIntervalMs);
      }
    }
  }

  return {
    start() {
      if (running) return false;
      const controller = new AbortControllerImpl();
      if (!controller || !controller.signal
          || (typeof controller.signal !== 'object' && typeof controller.signal !== 'function')
          || typeof controller.signal.aborted !== 'boolean'
          || typeof controller.signal.addEventListener !== 'function'
          || typeof controller.signal.removeEventListener !== 'function'
          || typeof controller.abort !== 'function') {
        throw new TypeError('AbortControllerImpl must expose an AbortSignal-compatible controller');
      }
      lifecycleAbortController = controller;
      running = true;
      lifecycleGeneration += 1;
      if (!inFlight) void tick(lifecycleGeneration);
      // If a previous generation is still completing an already-started GET,
      // its finally block schedules this new generation after the read settles.
      return true;
    },
    stop() {
      if (!running && timer == null) return false;
      running = false;
      lifecycleGeneration += 1;
      if (typeof hypothesisAnalysisProvider?.reset === 'function') hypothesisAnalysisProvider.reset();
      const controller = lifecycleAbortController;
      lifecycleAbortController = null;
      if (controller && controller.signal.aborted !== true) {
        const stopReason = new Error('AutoPlayer stopped the current state-read generation');
        stopReason.code = 'GAME_CLIENT_ACTION_POLL_STOPPED';
        stopReason.requestSent = false;
        try { controller.abort(stopReason); } catch (_) { /* generation invalidation remains authoritative */ }
      }
      if (timer != null) clearTimeoutImpl(timer);
      timer = null;
      return true;
    },
    tickNow() {
      if (!running || inFlight) return false;
      if (timer != null) clearTimeoutImpl(timer);
      timer = null;
      void tick(lifecycleGeneration);
      return true;
    },
    retryCurrentTurn() {
      blockedTurnNo = null;
      return this.tickNow();
    },
    resetLogCursor(sinceLogId = 0) {
      if (running || inFlight || timer != null) {
        const error = new Error('resetLogCursor requires a stopped, idle poller');
        error.code = 'R245_CURSOR_RESET_REQUIRES_STOPPED_POLLER';
        throw error;
      }
      lastLogId = finiteInteger(sinceLogId, 'sinceLogId', 0);
      blockedTurnNo = null;
      lastResult = null;
      lastError = null;
      return Object.freeze({ lastLogId, fullHistoryReplayRequired: lastLogId === 0 });
    },
    getStatus() {
      return {
        running, inFlight, matchId: String(resolvedMatchId), lastLogId,
        blockedTurnNo, lastResult, lastError: lastError ? String(lastError.message || lastError) : null
      };
    }
  };
}

module.exports = {
  DEFAULT_ENDPOINTS,
  REQUEST_TIMEOUT_DEFAULT_MS,
  REQUEST_TIMEOUT_MIN_MS,
  REQUEST_TIMEOUT_MAX_MS,
  runWithRequestDeadline,
  PRODUCTION_SUBMISSION_RELEASE_LOCK,
  currentManualTurn,
  resolveGameClientResponseMatchIdentity,
  requireContiguousResponseLogCursor,
  resolveSubmissionCursorPair,
  resolveGameClientAutoPlayerCursor,
  observedSkillTokenCost,
  observedSkillResourceCost,
  strictObservedNonNegativeInteger,
  observedSkillTokenCost,
  buildGameClientUseSkillRequest,
  parseCsrfToken,
  projectActionResponseOutcome,
  createGameClientActionTransport,
  actionFingerprint,
  assertCompleteNativeDecisionSet,
  hasExplicitNativeEmptyWorldDispositions,
  runGameClientEngineTurn,
  createGameClientAutoPlayer
};

