
'use strict';

// Branch-local public history for strategic search. This module does not decide
// which native events are player-public. The trusted caller projector must return
// only the newly revealed, player-public events for one transition plus a cursor
// after that transition. This module accumulates events independently per branch.
// Any skipped/declined transition permanently invalidates incremental continuity;
// later callbacks cannot silently restart from a partial prefix.

const BRANCH_HISTORY_INTRINSICS = Object.freeze({
  arrayIsArray: Array.isArray,
  numberIsSafeInteger: Number.isSafeInteger,
  numberIsInteger: Number.isInteger,
  numberMax: Math.max,
  objectFreeze: Object.freeze,
  getOwnPropertyDescriptor: Object.getOwnPropertyDescriptor,
  hasOwnProperty: Object.prototype.hasOwnProperty,
  objectKeys: Object.keys,
  objectHasOwn: Object.hasOwn,
  reflectApply: Reflect.apply,
  stringTrim: String.prototype.trim,
  structuredClone: typeof globalThis.structuredClone === 'function' ? globalThis.structuredClone : null
});

function branchHistoryApply(method, receiver, args) {
  return BRANCH_HISTORY_INTRINSICS.reflectApply(method, receiver, args);
}
function branchHistoryIsArray(value) {
  return branchHistoryApply(BRANCH_HISTORY_INTRINSICS.arrayIsArray, null, [value]);
}
function branchHistoryIsSafeInteger(value) {
  return branchHistoryApply(BRANCH_HISTORY_INTRINSICS.numberIsSafeInteger, null, [value]);
}
function branchHistoryIsInteger(value) {
  return branchHistoryApply(BRANCH_HISTORY_INTRINSICS.numberIsInteger, null, [value]);
}
function branchHistoryHasOwn(value, key) {
  return branchHistoryApply(BRANCH_HISTORY_INTRINSICS.hasOwnProperty, value, [key]);
}
function branchHistoryHasOwnStatic(value, key) {
  return branchHistoryApply(BRANCH_HISTORY_INTRINSICS.objectHasOwn, null, [value, key]);
}
function branchHistoryTrim(value) {
  return branchHistoryApply(BRANCH_HISTORY_INTRINSICS.stringTrim, value, []);
}
function branchHistoryFreeze(value) {
  return BRANCH_HISTORY_INTRINSICS.objectFreeze(value);
}
function branchHistoryClone(value) {
  if (typeof BRANCH_HISTORY_INTRINSICS.structuredClone !== 'function') {
    const error = new TypeError('branch public history snapshot requires structuredClone');
    error.code = 'STRATEGIC_BRANCH_HISTORY_CLONE_UNAVAILABLE';
    throw error;
  }
  return BRANCH_HISTORY_INTRINSICS.structuredClone(value);
}
function branchHistoryKeys(value) {
  return BRANCH_HISTORY_INTRINSICS.objectKeys(value);
}

const UNAVAILABLE_BRANCH_HISTORY = branchHistoryFreeze({
  complete: false,
  visibility: 'unavailable',
  evidence: null,
  asOf: null,
  events: [],
  reason: 'branch_history_projector_unavailable'
});

function cursor(value, label) {
  if (!value || typeof value !== 'object') {
    throw new TypeError(`${label} must be a cursor object`);
  }
  let isArray;
  try {
    isArray = branchHistoryIsArray(value);
  } catch (_reflectionError) {
    throw new TypeError(`${label} must be a cursor object`);
  }
  if (isArray) throw new TypeError(`${label} must be a cursor object`);

  const result = {};
  const cursorFields = ['turnNo', 'actionIndex', 'eventOrder'];
  for (let fieldIndex = 0; fieldIndex < cursorFields.length; fieldIndex += 1) {
    const field = cursorFields[fieldIndex];
    let descriptor;
    try {
      descriptor = BRANCH_HISTORY_INTRINSICS.getOwnPropertyDescriptor(value, field);
    } catch (_reflectionError) {
      throw new RangeError(`${label}.${field} must be a nonnegative safe integer own data property`);
    }
    if (!descriptor || !branchHistoryHasOwn(descriptor, 'value')
        || !branchHistoryIsSafeInteger(descriptor.value) || descriptor.value < 0) {
      throw new RangeError(`${label}.${field} must be a nonnegative safe integer own data property`);
    }
    result[field] = descriptor.value;
  }
  return result;
}

function compareCursor(left, right) {
  // This comparator is also exported to consumers. Validate both operands
  // here instead of relying on advanceBranchPublicHistoryState to have done
  // so already: unsafe integers can collapse distinct source cursors.
  const leftCursor = cursor(left, 'left branch public history cursor');
  const rightCursor = cursor(right, 'right branch public history cursor');
  const cursorFields = ['turnNo', 'actionIndex', 'eventOrder'];
  for (let fieldIndex = 0; fieldIndex < cursorFields.length; fieldIndex += 1) {
    const field = cursorFields[fieldIndex];
    if (leftCursor[field] < rightCursor[field]) return -1;
    if (leftCursor[field] > rightCursor[field]) return 1;
  }
  return 0;
}

function hasEvidence(value) {
  return (typeof value === 'string' && branchHistoryTrim(value).length > 0)
    || (value && typeof value === 'object' && !branchHistoryIsArray(value) && branchHistoryKeys(value).length > 0);
}

function createBranchPublicHistoryState(rootValueContext = null) {
  const initial = rootValueContext?.publicHistoryContext ?? null;
  return branchHistoryFreeze({
    rootHistorySupplied: initial != null,
    context: initial == null ? null : branchHistoryClone(initial),
    transitions: 0,
    continuityLost: false,
    status: initial == null ? 'root_history_not_supplied' : 'root_history_available'
  });
}

function advanceBranchPublicHistoryState(previousState, projector, transition) {
  if (!previousState || typeof previousState !== 'object') {
    throw new TypeError('previous branch history state is required');
  }
  if (projector != null && typeof projector !== 'function') {
    throw new TypeError('publicHistoryBranchProjector must be a function');
  }
  const transitions = previousState.transitions + 1;
  if (previousState.continuityLost) {
    return branchHistoryFreeze({
      rootHistorySupplied: previousState.rootHistorySupplied,
      context: branchHistoryClone(UNAVAILABLE_BRANCH_HISTORY),
      transitions,
      continuityLost: true,
      status: 'history_continuity_lost'
    });
  }
  if (projector == null) {
    const invalidated = previousState.rootHistorySupplied || previousState.context != null;
    return branchHistoryFreeze({
      rootHistorySupplied: previousState.rootHistorySupplied,
      context: invalidated ? branchHistoryClone(UNAVAILABLE_BRANCH_HISTORY) : null,
      transitions,
      // Even without a root window, skipping this transition means later
      // incremental events cannot reconstruct a complete branch history.
      continuityLost: true,
      status: invalidated ? 'invalidated_no_branch_projector' : 'no_history_available'
    });
  }

  const raw = projector(
    previousState.context == null ? null : branchHistoryClone(previousState.context),
    branchHistoryClone(transition)
  );
  if (raw == null) {
    return branchHistoryFreeze({
      rootHistorySupplied: previousState.rootHistorySupplied,
      context: branchHistoryClone(UNAVAILABLE_BRANCH_HISTORY),
      transitions,
      continuityLost: true,
      status: 'projector_declined_branch'
    });
  }
  if (!raw || typeof raw !== 'object' || branchHistoryIsArray(raw)) {
    throw new TypeError('publicHistoryBranchProjector must return a complete public history context or null');
  }
  if (raw.complete !== true || raw.visibility !== 'public' || !hasEvidence(raw.evidence) || !branchHistoryIsArray(raw.events)) {
    const error = new TypeError('branch history projector must explicitly return complete public history with evidence and events');
    error.code = 'STRATEGIC_BRANCH_HISTORY_NOT_CERTIFIED';
    throw error;
  }
  if (raw.events.length > 2048) throw new RangeError('branch public history exceeds 2048 input events');
  const nextCursor = cursor(raw.asOf, 'branch public history asOf');
  const previousCursor = previousState.context?.asOf == null
    ? null : cursor(previousState.context.asOf, 'previous branch public history asOf');
  if (previousCursor && compareCursor(nextCursor, previousCursor) <= 0) {
    const error = new RangeError('branch public history cursor must advance beyond its parent branch cursor');
    error.code = 'STRATEGIC_BRANCH_HISTORY_CURSOR_NOT_ADVANCED';
    throw error;
  }

  // The projector returns only newly revealed events for this transition.
  // Accumulation belongs here so branches cannot accidentally drop their own
  // past or copy another branch's event array. The exclusive cursor advances
  // even when the transition produces no player-public event.
  let priorEvent = null;
  for (let index = 0; index < raw.events.length; index += 1) {
    const eventCursor = cursor(raw.events[index], `branch public history events[${index}]`);
    if (previousCursor && compareCursor(eventCursor, previousCursor) <= 0) {
      const error = new RangeError(`branch public history event ${index} is not after the parent branch cursor`);
      error.code = 'STRATEGIC_BRANCH_HISTORY_STALE_EVENT';
      error.eventIndex = index;
      throw error;
    }
    if (compareCursor(eventCursor, nextCursor) >= 0) {
      const error = new RangeError(`branch public history event ${index} is not before its exclusive branch cursor`);
      error.code = 'STRATEGIC_BRANCH_HISTORY_FUTURE_EVENT';
      error.eventIndex = index;
      throw error;
    }
    if (priorEvent && compareCursor(eventCursor, priorEvent) <= 0) {
      throw new RangeError(`branch public history event ${index} is duplicated or out of order`);
    }
    priorEvent = eventCursor;
  }

  const previousEvents = previousState.context?.events ?? [];
  const combinedEvents = [];
  for (let index = 0; index < previousEvents.length; index += 1) {
    combinedEvents[combinedEvents.length] = branchHistoryClone(previousEvents[index]);
  }
  for (let index = 0; index < raw.events.length; index += 1) {
    combinedEvents[combinedEvents.length] = branchHistoryClone(raw.events[index]);
  }
  const requestedWindow = raw.windowEvents ?? previousState.context?.windowEvents ?? 64;
  if (!branchHistoryIsInteger(requestedWindow) || requestedWindow < 1 || requestedWindow > 128) {
    throw new RangeError('branch public history windowEvents must be an integer from 1 through 128');
  }
  const dropped = BRANCH_HISTORY_INTRINSICS.numberMax(0, combinedEvents.length - requestedWindow);
  const context = {
    ...raw,
    evidence: {
      kind: 'branch_public_history_evidence_chain',
      parent: previousState.context?.evidence == null
        ? null : branchHistoryClone(previousState.context.evidence),
      transition: branchHistoryClone(raw.evidence)
    },
    asOf: nextCursor,
    events: (() => {
      const output = [];
      const start = combinedEvents.length > requestedWindow
        ? combinedEvents.length - requestedWindow : 0;
      for (let index = start; index < combinedEvents.length; index += 1) {
        output[output.length] = combinedEvents[index];
      }
      return output;
    })(),
    windowEvents: requestedWindow,
    truncated: Boolean(previousState.context?.truncated || raw.truncated || dropped > 0)
  };
  return branchHistoryFreeze({
    rootHistorySupplied: previousState.rootHistorySupplied,
    context: branchHistoryClone(context),
    transitions,
    continuityLost: false,
    status: 'branch_history_projected'
  });
}

function resolveBranchValueContext(valueContextProvider, roster, metadata, branchHistoryState) {
  const supplied = valueContextProvider == null
    ? null
    : valueContextProvider(branchHistoryClone(roster), branchHistoryClone({
      ...metadata,
      branchHistoryTransitions: branchHistoryState?.transitions ?? 0,
      branchHistoryStatus: branchHistoryState?.status ?? 'not_tracked',
      branchPublicHistoryContext: branchHistoryState?.context == null
        ? null : branchHistoryClone(branchHistoryState.context)
    }));
  if (supplied == null && branchHistoryState?.context == null) return null;
  if (supplied != null && (typeof supplied !== 'object' || branchHistoryIsArray(supplied))) {
    throw new TypeError('valueContextProvider must return a public turn/decision/history context object or null');
  }
  let combined = supplied == null ? {} : branchHistoryClone(supplied);
  const isComposite = branchHistoryHasOwnStatic(combined, 'turnContext')
    || branchHistoryHasOwnStatic(combined, 'decisionContext')
    || branchHistoryHasOwnStatic(combined, 'publicHistoryContext');
  if (branchHistoryState?.context == null) {
    if ((branchHistoryState?.transitions ?? 0) > 0) {
      // A provider must not re-attach a cached root history after the branch
      // advances. Later branch history must pass through the branch projector.
      // Preserve the pre-R221 direct turn-context shape by nesting it before
      // adding publicHistoryContext; otherwise the scorer sees a composite
      // object and would discard its top-level scheduler fields.
      if (supplied != null && !isComposite) combined = { turnContext: combined };
      combined.publicHistoryContext = branchHistoryClone(UNAVAILABLE_BRANCH_HISTORY);
      return combined;
    }
    return supplied;
  }
  // Both certified and explicitly unavailable branch histories make this a
  // composite context. Normalize the legacy direct-turn shape in either case
  // so scoreRoster never drops its public scheduler fields.
  if (supplied != null && !isComposite) combined = { turnContext: combined };
  combined.publicHistoryContext = branchHistoryClone(branchHistoryState.context);
  return combined;
}

module.exports = {
  createBranchPublicHistoryState,
  advanceBranchPublicHistoryState,
  resolveBranchValueContext,
  compareBranchHistoryCursor: compareCursor,
  UNAVAILABLE_BRANCH_HISTORY
};

