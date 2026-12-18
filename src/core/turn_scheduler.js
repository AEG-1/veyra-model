
'use strict';


// Capture the source-identity boundary primitives before caller-owned snapshot
// objects can execute descriptor traps or page code can replace mutable globals.
const TURN_SCHEDULER_ARRAY_IS_ARRAY = Array.isArray;
const TURN_SCHEDULER_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const TURN_SCHEDULER_DEFINE_PROPERTY = Object.defineProperty;
const TURN_SCHEDULER_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const TURN_SCHEDULER_REFLECT_APPLY = Reflect.apply;
const TURN_SCHEDULER_STRING = String;
const TURN_SCHEDULER_NUMBER_IS_FINITE = Number.isFinite;
const TURN_SCHEDULER_STRING_TRIM = String.prototype.trim;
const TURN_SCHEDULER_TYPE_ERROR = TypeError;
const TURN_SCHEDULER_ERROR = Error;

// Internal scheduler state copies must preserve the Effects module's private
// Engine marker for participants already issued by that exact module. Rows
// without that prior identity continue through the existing structuredClone
// boundary; this does not confer ownership on caller records or Proxies.
function cloneSchedulerRoster(value, cloneOwnedRoster) {
  if (typeof cloneOwnedRoster === 'function') {
    const ownedSnapshot = cloneOwnedRoster(value);
    if (ownedSnapshot !== null) return ownedSnapshot;
  }
  return structuredClone(value);
}

/**
 * Construct the per-side roster-position interleave used by the historical 2.9.21 5v5
 * adapter: side A position 1, side B position 1, side A position 2, side B position 2, ...
 *
 * This creates an initiative-order candidate, not a complete rules scheduler.
 * The caller must still provide exact owner-turn preparation (DOTs, delayed
 * effects, expiry, stun consumption) and legal-action generation.
 */
function buildInterleavedTurnOrder(combatants, { sideOrder = null, positionField = 'position' } = {}) {
  if (!Array.isArray(combatants) || combatants.length < 2) {
    throw new TypeError('combatants must contain at least two units');
  }
  const ids = new Set();
  const sidesInRosterOrder = [];
  const groups = new Map();
  combatants.forEach((unit, index) => {
    if (!unit || typeof unit !== 'object' || unit.id == null || unit.side == null) {
      throw new TypeError(`combatant at index ${index} requires id and side`);
    }
    const id = String(unit.id);
    if (ids.has(id)) throw new TypeError(`duplicate combatant id ${id}`);
    ids.add(id);
    const side = String(unit.side);
    if (!groups.has(side)) {
      groups.set(side, []);
      sidesInRosterOrder.push(side);
    }
    const rawPosition = unit[positionField];
    if (rawPosition == null || String(rawPosition).trim() === '' || !Number.isFinite(Number(rawPosition))) {
      throw new TypeError(`combatant ${id} requires numeric ${positionField}; roster order is not silently substituted`);
    }
    const position = Number(rawPosition);
    if (!Number.isInteger(position) || position < 1) {
      throw new TypeError(`combatant ${id} ${positionField} must be a positive integer`);
    }
    groups.get(side).push({ id: unit.id, position, index });
  });
  if (groups.size !== 2) throw new TypeError(`interleaved order requires exactly two sides; received ${groups.size}`);
  if (sideOrder == null) throw new TypeError('sideOrder is required; the first side is not inferred from input roster order');
  const orderedSides = sideOrder.map(String);
  if (orderedSides.length !== 2 || new Set(orderedSides).size !== 2
      || orderedSides.some(side => !groups.has(side))) {
    throw new TypeError('sideOrder must contain each supplied side exactly once');
  }
  const sideUnits = orderedSides.map(side => {
    const units = groups.get(side).slice().sort((a, b) => a.position - b.position || a.index - b.index);
    for (let index = 1; index < units.length; index += 1) {
      if (units[index - 1].position === units[index].position) {
        throw new TypeError(`side ${side} has duplicate ${positionField} ${units[index].position}; initiative order is ambiguous`);
      }
    }
    return units;
  });
  const order = [];
  // Preserve absolute roster positions. Filtering a dead/vacant position must
  // not compress the remaining slots and shift one side ahead of the other.
  const maxPosition = Math.max(...sideUnits.flat().map(unit => unit.position));
  for (let position = 1; position <= maxPosition; position += 1) {
    for (const units of sideUnits) {
      const atPosition = units.find(unit => unit.position === position);
      if (atPosition) order.push(atPosition.id);
    }
  }
  return order;
}

/**
 * Extract the live actor identity recorded in a Veyra match snapshot. Capture
 * parts 19-20 expose this as state.turn.key; keeping it explicit avoids assuming
 * the first interleaved roster position owns the current turn.
 */
function currentActorSnapshotInputError(field) {
  const error = new TURN_SCHEDULER_TYPE_ERROR('snapshot state.turn.key must be supplied through own-data records');
  TURN_SCHEDULER_DEFINE_PROPERTY(error, 'code', {
    value: 'TURN_SCHEDULER_SNAPSHOT_INVALID',
    enumerable: true,
    configurable: true,
    writable: true
  });
  if (field) {
    TURN_SCHEDULER_DEFINE_PROPERTY(error, 'field', {
      value: field,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  throw error;
}

function currentActorSnapshotIsArray(record, path) {
  try {
    return TURN_SCHEDULER_ARRAY_IS_ARRAY(record);
  } catch (_reflectionError) {
    currentActorSnapshotInputError(path);
  }
}

function currentActorSnapshotReadOwnData(record, field, path) {
  if (record == null) return { present: false, value: undefined };
  if (typeof record !== 'object' || currentActorSnapshotIsArray(record, path)) {
    currentActorSnapshotInputError(path);
  }
  let descriptor;
  try {
    descriptor = TURN_SCHEDULER_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
  } catch (_reflectionError) {
    currentActorSnapshotInputError(path);
  }
  if (!descriptor) return { present: false, value: undefined };
  const isData = TURN_SCHEDULER_REFLECT_APPLY(
    TURN_SCHEDULER_HAS_OWN_PROPERTY, descriptor, ['value']);
  if (!isData || descriptor.enumerable !== true) currentActorSnapshotInputError(path);
  return { present: true, value: descriptor.value };
}

function currentActorSnapshotMissingKey() {
  const error = new TURN_SCHEDULER_ERROR('snapshot is missing state.turn.key; current actor cannot be inferred from roster order');
  TURN_SCHEDULER_DEFINE_PROPERTY(error, 'code', {
    value: 'TURN_SCHEDULER_SNAPSHOT_TURN_KEY_MISSING',
    enumerable: true,
    configurable: true,
    writable: true
  });
  throw error;
}

function currentActorIdFromSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || currentActorSnapshotIsArray(snapshot, 'snapshot')) {
    currentActorSnapshotInputError('snapshot');
  }

  // Preserve the source adapter's d.state -> state -> root fallback, but only
  // a present own-data field may select the next record in that chain.
  const dataField = currentActorSnapshotReadOwnData(snapshot, 'd', 'd');
  let state = null;
  if (dataField.present && dataField.value != null) {
    const nestedState = currentActorSnapshotReadOwnData(dataField.value, 'state', 'd.state');
    if (nestedState.present && nestedState.value != null) state = nestedState.value;
  }
  if (state == null) {
    const rootState = currentActorSnapshotReadOwnData(snapshot, 'state', 'state');
    if (rootState.present && rootState.value != null) state = rootState.value;
  }
  if (state == null) state = snapshot;

  const turn = currentActorSnapshotReadOwnData(state, 'turn', 'state.turn');
  if (!turn.present || turn.value == null) currentActorSnapshotMissingKey();
  const key = currentActorSnapshotReadOwnData(turn.value, 'key', 'state.turn.key');
  if (!key.present || key.value == null) currentActorSnapshotMissingKey();

  if (typeof key.value === 'string') {
    const blank = TURN_SCHEDULER_REFLECT_APPLY(TURN_SCHEDULER_STRING_TRIM, key.value, []) === '';
    if (blank) currentActorSnapshotMissingKey();
    return key.value;
  }
  if (typeof key.value === 'number' && TURN_SCHEDULER_NUMBER_IS_FINITE(key.value)) {
    return TURN_SCHEDULER_STRING(key.value);
  }
  currentActorSnapshotInputError('state.turn.key');
}


/**
 * Create a pure turnProvider compatible with strategicPolicy search.
 *
 * initialActorId/initialActorIdProvider identify the actor who already owns the
 * current turn when no `lastAction` exists. They must be derived from live
 * combat state (for captures, state.turn.key is the observed source). There is
 * intentionally no default to the first roster slot.
 *
 * prepareActorTurn(rosterClone, actorId, context) may mutate the supplied
 * clone and must return { skip?: boolean }. It is responsible for exact
 * turn-start effects and stun consumption. If it returns skip=true, the
 * scheduler proceeds to the next roster slot. A skipped actor's state changes
 * are preserved in `preparedState`.
 *
 * legalActionsProvider(rosterClone, actorId, context) must return the complete
 * legal-action list for that exact prepared state. Empty lists are errors:
 * forced skips must be explicit in prepareActorTurn.
 */
function createInterleavedTurnProvider({
  order,
  legalActionsProvider,
  prepareActorTurn = null,
  terminalStateProvider = null,
  initialActorId = null,
  initialActorIdProvider = null,
  maxCycles = 8,
  cycleEligibility = 'dynamic',
  initialCycleEligibleActorIds = null,
  initialCycleEligibleActorIdsProvider = null,
  cycleStartConfirmed = false,
  cloneOwnedRoster = null
}) {
  if (!Array.isArray(order) || order.length < 2) throw new TypeError('order must contain at least two actor IDs');
  const normalizedOrder = order.map(String);
  if (new Set(normalizedOrder).size !== normalizedOrder.length) throw new TypeError('order contains duplicate actor IDs');
  if (typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required');
  if (prepareActorTurn != null && typeof prepareActorTurn !== 'function') throw new TypeError('prepareActorTurn must be a function');
  if (terminalStateProvider != null && typeof terminalStateProvider !== 'function') throw new TypeError('terminalStateProvider must be a function');
  if (initialActorId != null && typeof initialActorId !== 'string' && typeof initialActorId !== 'number') {
    throw new TypeError('initialActorId must be a string/number actor ID or null');
  }
  if (initialActorIdProvider != null && typeof initialActorIdProvider !== 'function') {
    throw new TypeError('initialActorIdProvider must be a function');
  }
  if (initialActorId != null && initialActorIdProvider != null) {
    throw new TypeError('provide initialActorId or initialActorIdProvider, not both');
  }
  if (!Number.isInteger(maxCycles) || maxCycles < 1 || maxCycles > 100) throw new RangeError('maxCycles must be in [1,100]');
  if (!['dynamic', 'cycle_frozen'].includes(cycleEligibility)) {
    throw new TypeError("cycleEligibility must be 'dynamic' or 'cycle_frozen'");
  }
  if (initialCycleEligibleActorIds != null && !Array.isArray(initialCycleEligibleActorIds)) {
    throw new TypeError('initialCycleEligibleActorIds must be an array or null');
  }
  if (initialCycleEligibleActorIdsProvider != null && typeof initialCycleEligibleActorIdsProvider !== 'function') {
    throw new TypeError('initialCycleEligibleActorIdsProvider must be a function');
  }
  if (initialCycleEligibleActorIds != null && initialCycleEligibleActorIdsProvider != null) {
    throw new TypeError('provide initialCycleEligibleActorIds or its provider, not both');
  }
  if (typeof cycleStartConfirmed !== 'boolean') throw new TypeError('cycleStartConfirmed must be boolean');
  if (cloneOwnedRoster != null && typeof cloneOwnedRoster !== 'function') {
    throw new TypeError('cloneOwnedRoster must be a function or null');
  }
  if (cycleEligibility !== 'cycle_frozen'
      && (initialCycleEligibleActorIds != null || initialCycleEligibleActorIdsProvider != null || cycleStartConfirmed)) {
    throw new TypeError('cycle eligibility initialization options require cycleEligibility=cycle_frozen');
  }

  const orderIndex = new Map(normalizedOrder.map((id, index) => [id, index]));
  const schema = 'veyra.turn-cycle.v1';
  const livingIds = roster => roster
    .filter(unit => unit && unit.alive === true && Number(unit.hp) > 0)
    .map(unit => String(unit.id));

  function resolveInitialActor(roster, context) {
    const declared = initialActorIdProvider
      ? initialActorIdProvider(structuredClone(roster), context)
      : (initialActorId ?? context.currentTurnActorId ?? context.initialActorId ?? context.rootActorId ?? null);
    if (declared == null || String(declared).trim() === '') {
      const error = new Error('current turn actor is required when no lastAction is supplied');
      error.code = 'TURN_SCHEDULER_INITIAL_ACTOR_UNDECLARED';
      throw error;
    }
    const id = String(declared);
    if (!orderIndex.has(id)) {
      const error = new RangeError(`initial actor ${id} is not in the initiative order`);
      error.code = 'TURN_SCHEDULER_INITIAL_ACTOR_NOT_IN_ORDER';
      throw error;
    }
    if (context.rootActorId != null && String(context.rootActorId) !== id) {
      const error = new Error(`root actor ${context.rootActorId} disagrees with current-turn actor ${id}`);
      error.code = 'TURN_SCHEDULER_ROOT_ACTOR_MISMATCH';
      throw error;
    }
    return id;
  }

  function makeCycleState(currentIndex, cycleNumber, eligibleActorIds, pendingTurnGrant = null) {
    const eligible = new Set(eligibleActorIds.map(String));
    const state = {
      schema,
      order: normalizedOrder.slice(),
      // During a past-slot Revive grant, currentIndex remains the Revive
      // caster's cursor so the ordinary cycle resumes after that caster
      // once the recipient's immediate action is complete.
      currentIndex,
      currentActorId: pendingTurnGrant ? String(pendingTurnGrant.actorId) : normalizedOrder[currentIndex],
      cycleNumber,
      eligibleActorIds: normalizedOrder.filter(id => eligible.has(id))
    };
    if (pendingTurnGrant) {
      state.pendingTurnGrant = {
        kind: 'revive_immediate',
        actorId: String(pendingTurnGrant.actorId),
        resumeAfterActorId: normalizedOrder[currentIndex],
        cycleEligibleBeforeGrant: pendingTurnGrant.cycleEligibleBeforeGrant === true
      };
    }
    return state;
  }

  function validateCycleState(state) {
    if (!state || typeof state !== 'object' || state.schema !== schema) {
      const error = new TypeError('cycle-frozen scheduler requires branch-local schedulerState from initializeState/turnProvider');
      error.code = 'TURN_SCHEDULER_CYCLE_STATE_MISSING';
      throw error;
    }
    if (!Array.isArray(state.order) || state.order.length !== normalizedOrder.length
        || state.order.some((id, index) => String(id) !== normalizedOrder[index])) {
      const error = new Error('schedulerState initiative order does not match this turn provider');
      error.code = 'TURN_SCHEDULER_CYCLE_ORDER_MISMATCH';
      throw error;
    }
    if (!Number.isInteger(state.currentIndex) || state.currentIndex < 0 || state.currentIndex >= normalizedOrder.length) {
      const error = new Error('schedulerState current actor/index is invalid');
      error.code = 'TURN_SCHEDULER_CYCLE_CURSOR_INVALID';
      throw error;
    }
    const pendingTurnGrant = state.pendingTurnGrant ?? null;
    if (pendingTurnGrant == null) {
      if (String(state.currentActorId) !== normalizedOrder[state.currentIndex]) {
        const error = new Error('schedulerState current actor/index is invalid');
        error.code = 'TURN_SCHEDULER_CYCLE_CURSOR_INVALID';
        throw error;
      }
    } else if (!pendingTurnGrant || typeof pendingTurnGrant !== 'object'
        || pendingTurnGrant.kind !== 'revive_immediate'
        || pendingTurnGrant.actorId == null
        || !orderIndex.has(String(pendingTurnGrant.actorId))
        || String(state.currentActorId) !== String(pendingTurnGrant.actorId)
        || String(pendingTurnGrant.resumeAfterActorId) !== normalizedOrder[state.currentIndex]
        || typeof pendingTurnGrant.cycleEligibleBeforeGrant !== 'boolean') {
      const error = new Error('schedulerState pending Revive turn grant is invalid');
      error.code = 'TURN_SCHEDULER_REVIVE_GRANT_STATE_INVALID';
      throw error;
    }
    if (!Number.isInteger(state.cycleNumber) || state.cycleNumber < 0 || !Array.isArray(state.eligibleActorIds)) {
      const error = new Error('schedulerState cycle number or eligibility snapshot is invalid');
      error.code = 'TURN_SCHEDULER_CYCLE_ELIGIBILITY_INVALID';
      throw error;
    }
    const seen = new Set();
    for (const rawId of state.eligibleActorIds) {
      const id = String(rawId);
      if (!orderIndex.has(id) || seen.has(id)) {
        const error = new Error(`schedulerState contains invalid/duplicate eligible actor ${id}`);
        error.code = 'TURN_SCHEDULER_CYCLE_ELIGIBILITY_INVALID';
        throw error;
      }
      seen.add(id);
    }
    return makeCycleState(state.currentIndex, state.cycleNumber, [...seen], pendingTurnGrant);
  }

  function initializeState(rosterInput, context = {}) {
    if (cycleEligibility !== 'cycle_frozen') return null;
    if (!Array.isArray(rosterInput)) throw new TypeError('scheduler initialization requires a roster array');
    const roster = structuredClone(rosterInput);
    const ids = new Set(roster.map(unit => String(unit?.id)));
    if (ids.size !== roster.length || roster.some(unit => unit?.id == null)) {
      throw new TypeError('scheduler initialization requires unique combatant IDs');
    }
    const currentActorId = resolveInitialActor(roster, context);
    const currentActor = roster.find(unit => String(unit.id) === currentActorId);
    if (!currentActor || currentActor.alive !== true || !(Number(currentActor.hp) > 0)) {
      const error = new Error(`initial actor ${currentActorId} is not alive in the initial search state`);
      error.code = 'TURN_SCHEDULER_INITIAL_ACTOR_NOT_LIVING';
      throw error;
    }

    let eligible;
    if (initialCycleEligibleActorIdsProvider) {
      eligible = initialCycleEligibleActorIdsProvider(structuredClone(roster), {
        ...context, currentActorId, order: normalizedOrder.slice()
      });
    } else if (initialCycleEligibleActorIds != null) {
      eligible = initialCycleEligibleActorIds.slice();
    } else if (cycleStartConfirmed) {
      eligible = livingIds(roster);
    } else {
      const error = new Error('cycle-frozen search requires initialCycleEligibleActorIds or cycleStartConfirmed=true; current live roster may already include mid-cycle Revives');
      error.code = 'TURN_SCHEDULER_INITIAL_CYCLE_SNAPSHOT_UNDECLARED';
      throw error;
    }
    if (!Array.isArray(eligible)) throw new TypeError('initial cycle eligibility provider must return an array');
    const eligibleSet = new Set(eligible.map(String));
    if (eligibleSet.size !== eligible.length) throw new TypeError('initial cycle eligibility contains duplicate actor IDs');
    for (const id of eligibleSet) {
      if (!orderIndex.has(id) || !ids.has(id)) throw new RangeError(`initial cycle eligibility references unknown actor ${id}`);
      const unit = roster.find(row => String(row.id) === id);
      if (unit.alive !== true || !(Number(unit.hp) > 0)) {
        throw new Error(`initial cycle eligibility contains nonliving actor ${id}`);
      }
    }
    if (!eligibleSet.has(currentActorId)) {
      throw new Error(`initial current actor ${currentActorId} is absent from the cycle eligibility snapshot`);
    }
    return makeCycleState(orderIndex.get(currentActorId), 0, [...eligibleSet]);
  }

  function turnProvider(rosterInput, context = {}) {
    if (!Array.isArray(rosterInput)) throw new TypeError('turnProvider requires a roster array');
    let roster = cloneSchedulerRoster(rosterInput, cloneOwnedRoster);
    const byId = () => new Map(roster.map(unit => [String(unit.id), unit]));
    let map = byId();
    const previousId = context.lastAction?.actorId == null ? null : String(context.lastAction.actorId);
    const skippedActorIds = [];
    const preparationEvents = [];
    const lastAction = context.lastAction;
    function terminalStopFor(actorId, schedulerState = null, extraContext = {}) {
      if (!terminalStateProvider) return null;
      const outcome = terminalStateProvider(structuredClone(roster), {
        ...context, ...extraContext, actorId: String(actorId),
        schedulerState: schedulerState == null ? null : structuredClone(schedulerState),
        skippedActorIds: skippedActorIds.slice(), visit: extraContext.visit ?? null
      });
      if (!outcome || outcome.terminal !== true) return null;
      return {
        actorId: String(actorId), legalActions: [], preparedState: cloneSchedulerRoster(roster, cloneOwnedRoster),
        skippedActorIds: skippedActorIds.slice(), events: preparationEvents.slice(),
        ...(schedulerState == null ? {} : {
          cycleDeferredActorIds: normalizedOrder.filter(id => !new Set(schedulerState.eligibleActorIds).has(id)),
          schedulerState: structuredClone(schedulerState)
        }),
        terminal: true, terminalState: structuredClone(outcome)
      };
    }
    const isExplicitRevive = lastAction && (
      String(lastAction.kind || '').toLowerCase() === 'revive'
      || String(lastAction.skill || '').trim().toLowerCase() === 'revive'
    );
    if (isExplicitRevive && cycleEligibility !== 'cycle_frozen') {
      const error = new Error('explicit Revive turn re-entry is only certified for cycle-frozen 5v5; dynamic scheduling would lose the captured cursor behavior');
      error.code = 'TURN_SCHEDULER_REVIVE_CYCLE_MODE_REQUIRED';
      throw error;
    }

    if (cycleEligibility === 'cycle_frozen') {
      let cycleState = validateCycleState(context.schedulerState);
      if (context.initialRootPendingGrantAwaitingAction === true) {
        const grant = cycleState.pendingTurnGrant;
        if (previousId != null || !grant || String(grant.actorId) !== cycleState.currentActorId) {
          const error = new Error('mid-cycle Revive root requires an unconsumed pending grant and no prior branch action');
          error.code = 'TURN_SCHEDULER_INITIAL_PENDING_GRANT_INVALID';
          throw error;
        }
        const actorId = String(grant.actorId);
        const actorIndex = orderIndex.get(actorId);
        if (grant.cycleEligibleBeforeGrant !== true || cycleState.eligibleActorIds.includes(actorId)
            || actorIndex == null || actorIndex > cycleState.currentIndex) {
          const error = new Error('initial pending Revive grant is not a valid past-slot bonus action state');
          error.code = 'TURN_SCHEDULER_INITIAL_PENDING_GRANT_INVALID';
          throw error;
        }
        const resumeActor = map.get(String(grant.resumeAfterActorId));
        const recipient = map.get(actorId);
        if (!resumeActor || !recipient || String(resumeActor.side) !== String(recipient.side)
            || recipient.alive !== true || !(Number(recipient.hp) > 0)) {
          const error = new Error('initial pending Revive grant requires a living same-side recipient and Reviver cursor');
          error.code = 'TURN_SCHEDULER_INITIAL_PENDING_GRANT_INVALID';
          throw error;
        }
        const sideCounts = new Map();
        for (const unit of roster) sideCounts.set(String(unit.side), (sideCounts.get(String(unit.side)) || 0) + 1);
        if (sideCounts.size !== 2 || [...sideCounts.values()].some(count => count !== 5)) {
          const error = new Error('initial Revive bonus-action roots are capture-certified only for 5v5');
          error.code = 'TURN_SCHEDULER_REVIVE_MODE_UNCERTIFIED';
          throw error;
        }
        const preparationEvents = [];
        const prep = prepareActorTurn ? prepareActorTurn(roster, actorId, {
          ...context, schedulerState: cycleState, skippedActorIds: [], visit: 0,
          immediateTurnGrant: { kind: 'revive', sourceActorId: String(grant.resumeAfterActorId), actorId }
        }) || {} : {};
        if (!prep || typeof prep !== 'object' || Array.isArray(prep)) {
          throw new TypeError('prepareActorTurn must return an object for an initial Revive grant');
        }
        if (prep.events != null) {
          if (!Array.isArray(prep.events)) throw new TypeError('prepareActorTurn.events must be an array of public events');
          preparationEvents.push(...prep.events);
        }
        if (prep.afterState != null) {
          if (!Array.isArray(prep.afterState)) throw new TypeError('prepareActorTurn.afterState must be a roster array');
          roster = cloneSchedulerRoster(prep.afterState, cloneOwnedRoster);
          map = byId();
        }
        if (prep.skip === true) {
          const error = new Error('initial pending Revive recipient does not own a decision after owner-start preparation');
          error.code = 'TURN_SCHEDULER_INITIAL_PENDING_GRANT_SKIPPED';
          throw error;
        }
        const terminalStop = terminalStopFor(actorId, cycleState, { immediateTurnGrant: { kind: 'revive', sourceActorId: String(grant.resumeAfterActorId), actorId }, visit: 0 });
        if (terminalStop) return terminalStop;
        const refreshedRecipient = map.get(actorId);
        if (!refreshedRecipient || refreshedRecipient.alive !== true || !(Number(refreshedRecipient.hp) > 0)) {
          const error = new Error('initial pending Revive recipient is not living after owner-start preparation');
          error.code = 'TURN_SCHEDULER_INITIAL_PENDING_GRANT_NOT_LIVING';
          throw error;
        }
        const legalActions = legalActionsProvider(structuredClone(roster), actorId, {
          ...context, schedulerState: cycleState, skippedActorIds: [], visit: 0,
          immediateTurnGrant: { kind: 'revive', sourceActorId: String(grant.resumeAfterActorId), actorId }
        });
        if (!Array.isArray(legalActions) || legalActions.length === 0) {
          const error = new Error('initial pending Revive recipient has no legal actions at the decision root');
          error.code = 'TURN_SCHEDULER_INITIAL_PENDING_GRANT_NO_ACTIONS';
          throw error;
        }
        return {
          actorId, legalActions, preparedState: roster, skippedActorIds: [],
          events: preparationEvents,
          cycleDeferredActorIds: normalizedOrder.filter(id => !new Set(cycleState.eligibleActorIds).has(id)),
          schedulerState: cycleState
        };
      }
      if (previousId != null && previousId !== cycleState.currentActorId) {
        const error = new Error(`last action actor ${previousId} does not match schedulerState current actor ${cycleState.currentActorId}`);
        error.code = 'TURN_SCHEDULER_CYCLE_LAST_ACTOR_MISMATCH';
        throw error;
      }
      if (cycleState.pendingTurnGrant != null && previousId == null) {
        const error = new Error('pending past-slot Revive turn grant requires the recipient action before normal scheduling can resume');
        error.code = 'TURN_SCHEDULER_REVIVE_GRANT_COMPLETION_UNDECLARED';
        throw error;
      }
      // A captured explicit Revive action grants the restored recipient an
      // immediate action whether or not it was present in the frozen cycle
      // roster. The recipient's current-cycle slot is consumed either way.
      // The ordinary cursor remains on the Revive caster, then resumes after
      // that caster once the recipient's immediate action is complete.
      const wasReviveGrant = cycleState.pendingTurnGrant != null;
      if (wasReviveGrant && isExplicitRevive) {
        const error = new Error('a Revive recipient cannot issue a nested Revive before the prior immediate grant completes; chained turn grants are not yet capture-certified');
        error.code = 'TURN_SCHEDULER_NESTED_REVIVE_GRANT_UNRESOLVED';
        throw error;
      }
      let cursor = wasReviveGrant
        ? cycleState.currentIndex
        : (previousId == null ? cycleState.currentIndex - 1 : cycleState.currentIndex);
      let cycleNumber = cycleState.cycleNumber;
      let eligible = new Set(cycleState.eligibleActorIds);
      const maxVisits = normalizedOrder.length * maxCycles;

      if (isExplicitRevive) {
        const sideCounts = new Map();
        for (const unit of roster) {
          const side = String(unit.side);
          sideCounts.set(side, (sideCounts.get(side) || 0) + 1);
        }
        if (sideCounts.size !== 2 || [...sideCounts.values()].some(count => count !== 5)) {
          const error = new Error('explicit Revive turn re-entry is capture-certified only for equal-size 5v5 rosters');
          error.code = 'TURN_SCHEDULER_REVIVE_MODE_UNCERTIFIED';
          throw error;
        }
        if (lastAction.targetId == null || String(lastAction.targetId).trim() === '') {
          const error = new Error('explicit Revive lastAction requires targetId for immediate turn scheduling');
          error.code = 'TURN_SCHEDULER_REVIVE_TARGET_UNDECLARED';
          throw error;
        }
        const targetId = String(lastAction.targetId);
        const reviver = map.get(previousId);
        const recipient = map.get(targetId);
        if (!reviver || !recipient || recipient.slotVacant === true || reviver.slotVacant === true
            || !orderIndex.has(targetId) || targetId === previousId
            || String(reviver.side) !== String(recipient.side)) {
          const error = new Error('explicit Revive re-entry requires a distinct, known same-side recipient in the initiative order');
          error.code = 'TURN_SCHEDULER_REVIVE_TARGET_INVALID';
          throw error;
        }
        const reviveSide = String(reviver.side);
        if (!['ally', 'enemy'].includes(reviveSide)) {
          const error = new Error(`explicit Revive scheduling is not capture-certified for side ${reviveSide}`);
          error.code = 'TURN_SCHEDULER_REVIVE_SIDE_UNCERTIFIED';
          throw error;
        }
        if (recipient.alive === true && Number(recipient.hp) > 0) {
          if (reviveSide === 'enemy') {
            // Research.61's 18 enemy-side observations show no current-cycle
            // immediate/forward re-entry: forward-slot recipients are first
            // seen only after the Reviver repeats, past-slot recipients return
            // after intervening owners, and eight recipients fall before a
            // later turn. Keep the restored enemy out of the current frozen
            // eligibility set; the ordinary wrap refresh re-adds living units
            // for their natural slot in the next cycle.
            eligible.delete(targetId);
          } else {
            // Ally-side Revive re-entry has two captured paths. A forward-slot
            // recipient rejoins this cycle and waits behind living intervening
            // actors. A past-slot recipient gets one immediate action only
            // when it belonged to the frozen cycle-start roster.
            const targetIndex = orderIndex.get(targetId);
            const cycleEligibleBeforeGrant = eligible.has(targetId);
            if (targetIndex > cursor) {
              eligible.add(targetId);
            } else {
              if (!cycleEligibleBeforeGrant) {
                const error = new Error(`Revived recipient ${targetId} is behind the current initiative cursor but was not in the frozen cycle roster; past-slot bonus scheduling is not capture-certified`);
                error.code = 'TURN_SCHEDULER_REVIVE_PAST_SLOT_UNCERTIFIED';
                throw error;
              }
              eligible.delete(targetId);
              const immediateTurnGrant = {
                kind: 'revive', sourceActorId: previousId, actorId: targetId,
                cycleEligibleBeforeGrant
              };
              const pendingGrantState = makeCycleState(cursor, cycleNumber, [...eligible], {
                actorId: targetId, cycleEligibleBeforeGrant
              });
              const prep = prepareActorTurn
                ? prepareActorTurn(roster, targetId, {
                  ...context,
                  schedulerState: pendingGrantState,
                  skippedActorIds: skippedActorIds.slice(),
                  visit: 0,
                  immediateTurnGrant
                }) || {}
                : {};
              if (!prep || typeof prep !== 'object' || Array.isArray(prep)) {
                throw new TypeError('prepareActorTurn must return an object');
              }
              if (prep.events != null) {
                if (!Array.isArray(prep.events)) throw new TypeError('prepareActorTurn.events must be an array of public events');
                preparationEvents.push(...prep.events);
              }
              if (prep.afterState != null) {
                if (!Array.isArray(prep.afterState)) throw new TypeError('prepareActorTurn.afterState must be a roster array');
                roster = cloneSchedulerRoster(prep.afterState, cloneOwnedRoster);
                map = byId();
              }
              if (prep.skip != null && typeof prep.skip !== 'boolean') {
                throw new TypeError('prepareActorTurn.skip must be boolean');
              }
              const terminalStop = terminalStopFor(targetId, pendingGrantState, { immediateTurnGrant, visit: 0 });
              if (terminalStop) return terminalStop;
              const refreshedRecipient = byId().get(targetId);
              if (refreshedRecipient && refreshedRecipient.alive === true
                  && Number(refreshedRecipient.hp) > 0 && prep.skip !== true) {
                const legalActions = legalActionsProvider(structuredClone(roster), targetId, {
                  ...context,
                  schedulerState: pendingGrantState,
                  skippedActorIds: skippedActorIds.slice(),
                  visit: 0,
                  immediateTurnGrant
                });
                if (!Array.isArray(legalActions) || legalActions.length === 0) {
                  const error = new Error(`no legal actions for past-slot Revive recipient ${targetId}; immediate turn cannot be represented`);
                  error.code = 'SCHEDULED_REVIVE_RECIPIENT_HAS_NO_ACTIONS';
                  throw error;
                }
                return {
                  actorId: targetId,
                  legalActions,
                  preparedState: roster,
                  skippedActorIds,
                  events: preparationEvents,
                  cycleDeferredActorIds: normalizedOrder.filter(id => !eligible.has(id)),
                  schedulerState: pendingGrantState
                };
              }
              skippedActorIds.push(targetId);
            }
          }
        }
      }

      for (let visit = 1; visit <= maxVisits; visit += 1) {
        let nextIndex = cursor + 1;
        if (nextIndex >= normalizedOrder.length) {
          nextIndex = 0;
          cycleNumber += 1;
          // The eligibility list is otherwise frozen for the current cycle.
          // Source-unidentified restorations remain deferred until wrap; an
          // ally-side explicit Revive forward-slot recipients remain eligible
          // in this cycle; enemy-side recipients were removed until this wrap.
          eligible = new Set(livingIds(roster));
        }
        cursor = nextIndex;
        const actorId = normalizedOrder[cursor];
        const actor = map.get(actorId);
        if (!actor) throw new RangeError(`initiative order references missing actor ${actorId}`);
        if (!eligible.has(actorId)) continue;
        if (actor.alive !== true || !(Number(actor.hp) > 0)) continue;

        const prep = prepareActorTurn
          ? prepareActorTurn(roster, actorId, {
            ...context, schedulerState: makeCycleState(cursor, cycleNumber, [...eligible]),
            skippedActorIds: skippedActorIds.slice(), visit
          }) || {}
          : {};
        if (typeof prep !== 'object' || Array.isArray(prep)) throw new TypeError('prepareActorTurn must return an object');
        if (prep.events != null) {
          if (!Array.isArray(prep.events)) throw new TypeError('prepareActorTurn.events must be an array of public events');
          preparationEvents.push(...prep.events);
        }
        if (prep.afterState != null) {
          if (!Array.isArray(prep.afterState)) throw new TypeError('prepareActorTurn.afterState must be a roster array');
          roster = cloneSchedulerRoster(prep.afterState, cloneOwnedRoster);
          map = byId();
        }
        const activeCycleState = makeCycleState(cursor, cycleNumber, [...eligible]);
        const terminalStop = terminalStopFor(actorId, activeCycleState, { visit });
        if (terminalStop) return terminalStop;
        const refreshedActor = byId().get(actorId);
        if (!refreshedActor || refreshedActor.alive !== true || !(Number(refreshedActor.hp) > 0)) {
          skippedActorIds.push(actorId);
          continue;
        }
        if (prep.skip === true) {
          skippedActorIds.push(actorId);
          continue;
        }
        if (prep.skip != null && typeof prep.skip !== 'boolean') throw new TypeError('prepareActorTurn.skip must be boolean');

        const legalActions = legalActionsProvider(structuredClone(roster), actorId, {
          ...context, schedulerState: makeCycleState(cursor, cycleNumber, [...eligible]),
          skippedActorIds: skippedActorIds.slice(), visit
        });
        if (!Array.isArray(legalActions) || legalActions.length === 0) {
          const error = new Error(`no legal actions for active actor ${actorId}; encode forced skips in prepareActorTurn`);
          error.code = 'SCHEDULED_TURN_HAS_NO_ACTIONS';
          throw error;
        }
        return {
          actorId, legalActions, preparedState: roster, skippedActorIds,
          events: preparationEvents,
          cycleDeferredActorIds: normalizedOrder.filter(id => !eligible.has(id)),
          schedulerState: makeCycleState(cursor, cycleNumber, [...eligible])
        };
      }

      const error = new Error(`cycle-frozen scheduler exceeded ${maxCycles} cycles without finding an actionable actor`);
      error.code = 'TURN_SCHEDULER_MAX_CYCLES_EXCEEDED';
      error.skippedActorIds = skippedActorIds;
      error.events = preparationEvents;
      error.schedulerState = makeCycleState(cursor, cycleNumber, [...eligible]);
      throw error;
    }

    let previousIndex;
    if (previousId != null) {
      previousIndex = normalizedOrder.indexOf(previousId);
      if (previousIndex < 0) throw new RangeError(`last actor ${previousId} is not in the initiative order`);
    } else {
      const declared = initialActorIdProvider
        ? initialActorIdProvider(structuredClone(roster), context)
        : (initialActorId ?? context.currentTurnActorId ?? context.initialActorId ?? null);
      if (declared == null || String(declared).trim() === '') {
        const error = new Error('current turn actor is required when no lastAction is supplied');
        error.code = 'TURN_SCHEDULER_INITIAL_ACTOR_UNDECLARED';
        throw error;
      }
      const normalizedInitial = String(declared);
      const initialIndex = normalizedOrder.indexOf(normalizedInitial);
      if (initialIndex < 0) {
        const error = new RangeError(`initial actor ${normalizedInitial} is not in the initiative order`);
        error.code = 'TURN_SCHEDULER_INITIAL_ACTOR_NOT_IN_ORDER';
        throw error;
      }
      previousIndex = initialIndex - 1;
    }
    const maxVisits = normalizedOrder.length * maxCycles;
    for (let visit = 1; visit <= maxVisits; visit += 1) {
      const actorId = normalizedOrder[(previousIndex + visit) % normalizedOrder.length];
      const actor = map.get(actorId);
      if (!actor) throw new RangeError(`initiative order references missing actor ${actorId}`);
      if (actor.alive !== true || !(Number(actor.hp) > 0)) continue;

      const prep = prepareActorTurn
        ? prepareActorTurn(roster, actorId, { ...context, skippedActorIds: skippedActorIds.slice(), visit }) || {}
        : {};
      if (typeof prep !== 'object' || Array.isArray(prep)) throw new TypeError('prepareActorTurn must return an object');
      if (prep.events != null) {
        if (!Array.isArray(prep.events)) throw new TypeError('prepareActorTurn.events must be an array of public events');
        preparationEvents.push(...prep.events);
      }
      if (prep.afterState != null) {
        if (!Array.isArray(prep.afterState)) throw new TypeError('prepareActorTurn.afterState must be a roster array');
        roster = cloneSchedulerRoster(prep.afterState, cloneOwnedRoster);
        map = byId();
      }
      const terminalStop = terminalStopFor(actorId, null, { visit });
      if (terminalStop) return terminalStop;
      const refreshedActor = byId().get(actorId);
      if (!refreshedActor || refreshedActor.alive !== true || !(Number(refreshedActor.hp) > 0)) {
        skippedActorIds.push(actorId);
        continue;
      }
      if (prep.skip === true) {
        skippedActorIds.push(actorId);
        continue;
      }
      if (prep.skip != null && typeof prep.skip !== 'boolean') throw new TypeError('prepareActorTurn.skip must be boolean');

      const legalActions = legalActionsProvider(structuredClone(roster), actorId, {
        ...context, skippedActorIds: skippedActorIds.slice(), visit
      });
      if (!Array.isArray(legalActions) || legalActions.length === 0) {
        const error = new Error(`no legal actions for active actor ${actorId}; encode forced skips in prepareActorTurn`);
        error.code = 'SCHEDULED_TURN_HAS_NO_ACTIONS';
        throw error;
      }
      return { actorId, legalActions, preparedState: roster, skippedActorIds, events: preparationEvents };
    }

    const error = new Error(`interleaved scheduler exceeded ${maxCycles} cycles without finding an actionable actor`);
    error.code = 'TURN_SCHEDULER_MAX_CYCLES_EXCEEDED';
    error.skippedActorIds = skippedActorIds;
    error.events = preparationEvents;
    throw error;
  }

  // The search calls this once before resolving the root action, so the active
  // cycle snapshot cannot accidentally include a unit revived by that root.
  turnProvider.initializeState = initializeState;
  turnProvider.cycleEligibility = cycleEligibility;
  turnProvider.order = normalizedOrder.slice();
  return turnProvider;
}

module.exports = { buildInterleavedTurnOrder, currentActorIdFromSnapshot, createInterleavedTurnProvider };

