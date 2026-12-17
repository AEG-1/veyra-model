
'use strict';

function createSetFromIndexedArray(values) {
  const result = new Set();
  for (let index = 0; index < values.length; index += 1) result.add(values[index]);
  return result;
}

function createMapFromIndexedEntries(entries) {
  const result = new Map();
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    result.set(entry[0], entry[1]);
  }
  return result;
}

// Public, side-relative state representation for an outcome-value model.
// This is intentionally separate from the acting policy observation: a value
// function can inspect public state for both teams, but it must never receive
// hidden opponent stats/skills, identities, or private formula inputs.

const { projectVeyraDecisionObservation } = __require("src/strategy/strategic_observation.js");

const MAX_PUBLIC_HISTORY_INPUT_EVENTS = 2048;
const MAX_PUBLIC_HISTORY_WINDOW_EVENTS = 128;
const PUBLIC_HISTORY_EVENT_TYPES = createSetFromIndexedArray([
  'attack', 'heal', 'status', 'passive', 'advanced_resource', 'advanced_effect',
  'support', 'revive', 'splash', 'equipment_passive', 'info', 'shield', 'turn', 'other'
]);
const PUBLIC_HISTORY_RESULT_TYPES = createSetFromIndexedArray([
  'hit', 'critical', 'crit', 'miss', 'evade', 'evaded', 'blocked', 'killed',
  'healed', 'applied', 'refreshed', 'expired', 'resisted', 'skipped',
  'revived', 'redirected', 'reflected', 'other'
]);

const PUBLIC_PHASE_ALIASES = createMapFromIndexedEntries([
  ['action', 'action'], ['before-action', 'before_action'], ['root-before-action', 'root_before_action'],
  ['post-action', 'post_action'], ['scheduled-decision', 'scheduled_decision'],
  ['scheduled-leaf', 'scheduled_leaf'], ['search-continuation', 'search_continuation'],
  ['simulation', 'simulation'], ['owner-start', 'owner_start'], ['owner-end', 'owner_end'],
  ['owner-turn-start', 'owner_turn_start'], ['owner-turn-end', 'owner_turn_end'],
  ['owner-start-before-dot', 'owner_start_before_dot'], ['round-start', 'round_start'],
  ['round-end', 'round_end'], ['turn-start', 'turn_start'], ['turn-end', 'turn_end'],
  ['chaos-eruption', 'chaos_eruption'], ['chaos-recovery', 'chaos_recovery']
]);

function buildPublicTurnContext(roster, perspectiveSide, context = null) {
  if (context == null) return Object.freeze({ available: false });
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    throw new TypeError('public turn context must be an object');
  }
  const byId = new Map();
  const sidePositions = new Map();
  const structuralRefs = new Set();
  roster.forEach((unit, index) => {
    if (!unit || unit.id == null) throw new TypeError(`roster[${index}] requires an id for scheduler mapping`);
    const id = String(unit.id);
    if (byId.has(id)) throw new RangeError(`duplicate roster id in scheduler mapping: ${id}`);
    const side = String(unit.side) === String(perspectiveSide) ? 'self' : 'opponent';
    const sequential = (sidePositions.get(side) || 0) + 1;
    sidePositions.set(side, sequential);
    const explicit = Number.isInteger(unit.position) ? unit.position
      : Number.isInteger(unit.slot) ? unit.slot : null;
    const slot = explicit == null ? sequential : explicit;
    const ref = `${side}:${slot}`;
    if (structuralRefs.has(ref)) throw new RangeError(`duplicate structural roster position: ${ref}`);
    structuralRefs.add(ref);
    byId.set(id, { unit, side, slot });
  });
  const slotRef = found => `${found.side}:${found.slot}`;
  const turn = {};
  const copyInteger = (field, min = 0) => {
    if (context[field] == null) return;
    if (!Number.isInteger(context[field]) || context[field] < min) {
      throw new RangeError(`public turn context ${field} must be an integer >= ${min}`);
    }
    turn[field] = context[field];
  };
  copyInteger('turnNo');
  copyInteger('actionIndex');
  copyInteger('eventOrder');
  copyInteger('remainingActions');
  if (context.phase != null) {
    if (typeof context.phase !== 'string' || !context.phase.trim() || context.phase.length > 64) {
      throw new TypeError('public turn context phase must be a nonempty string up to 64 characters');
    }
    // Only known engine/search phase labels are allowed to reach the model.
    // Arbitrary text is collapsed to 'other' so identifiers or log content
    // cannot become a high-cardinality feature.
    turn.phase = PUBLIC_PHASE_ALIASES.get(context.phase.trim().toLowerCase()) || 'other';
  }
  if (context.activeActorId != null) {
    const found = byId.get(String(context.activeActorId));
    if (!found) throw new RangeError('public turn context activeActorId is not in roster');
    const side = found.side;
    turn.activeActorRef = slotRef(found);
    turn.activeActorSide = side;
    turn.activeActorClass = typeof found.unit.class === 'string' ? found.unit.class : 'unknown';
    turn.activeActorRole = typeof found.unit.role === 'string' ? found.unit.role : 'unknown';
  }
  if (context.scheduledActorIds != null) {
    if (!Array.isArray(context.scheduledActorIds) || context.scheduledActorIds.length > 32) {
      throw new TypeError('public turn context scheduledActorIds must be an array of at most 32 actor IDs');
    }
    turn.scheduledActors = context.scheduledActorIds.map((id, index) => {
      const key = String(id);
      const found = byId.get(key);
      if (!found) throw new RangeError(`public turn context scheduled actor ${index} is not in roster`);
      const side = found.side;
      return Object.freeze({
        ref: slotRef(found),
        side,
        class: typeof found.unit.class === 'string' ? found.unit.class : 'unknown',
        role: typeof found.unit.role === 'string' ? found.unit.role : 'unknown'
      });
    });
  }
  // Only the explicit allow-listed fields above survive. Scheduler blobs,
  // player IDs, usernames, skill inventories, hidden stats and RNG state do not.
  return Object.freeze({ available: true, ...turn });
}


function normalizePublicEnum(value, allowed, label) {
  if (value == null) return undefined;
  if (typeof value !== 'string' || !value.trim() || value.length > 64) {
    throw new TypeError(`${label} must be a nonempty string up to 64 characters`);
  }
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  return allowed.has(normalized) ? normalized : 'other';
}

function validateHistoryCursor(cursor, label) {
  if (!cursor || typeof cursor !== 'object' || Array.isArray(cursor)) {
    throw new TypeError(`${label} must contain turnNo, actionIndex and eventOrder`);
  }
  const output = {};
  const cursorFieldNames = ['turnNo', 'actionIndex', 'eventOrder'];
  for (let fieldIndex = 0; fieldIndex < cursorFieldNames.length; fieldIndex += 1) {
    const field = cursorFieldNames[fieldIndex];
    if (!Number.isInteger(cursor[field]) || cursor[field] < 0) {
      throw new RangeError(`${label}.${field} must be a nonnegative integer`);
    }
    output[field] = cursor[field];
  }
  return output;
}

function compareHistoryCursor(left, right) {
  const cursorFieldNames = ['turnNo', 'actionIndex', 'eventOrder'];
  for (let fieldIndex = 0; fieldIndex < cursorFieldNames.length; fieldIndex += 1) {
    const field = cursorFieldNames[fieldIndex];
    if (left[field] !== right[field]) return left[field] - right[field];
  }
  return 0;
}

function buildPublicHistoryContext(roster, perspectiveSide, context, rawToPublicRef) {
  const unavailable = reason => Object.freeze({
    available: false, complete: false, reason, truncated: false,
    asOf: null, events: Object.freeze([])
  });
  if (context == null) return unavailable('not_supplied');
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    throw new TypeError('public history context must be an object');
  }
  // Partial/incremental or non-public logs are deliberately unavailable to
  // the value model. A missing event can invert a tactic's apparent value, and
  // a server-visible event is not necessarily player-public. The caller must
  // certify both complete coverage of the supplied window and public visibility.
  if (context.complete !== true) return unavailable('incomplete_history');
  // The caller must explicitly attest that this is the public event stream.
  // An event existing in server logs does not make its contents observable to a player.
  if (context.visibility !== 'public') return unavailable('public_visibility_unconfirmed');
  const evidenceValid = (typeof context.evidence === 'string' && context.evidence.trim().length > 0)
    || (context.evidence && typeof context.evidence === 'object' && !Array.isArray(context.evidence) && Object.keys(context.evidence).length > 0);
  if (!evidenceValid || !Array.isArray(context.events)) {
    throw new TypeError('complete public history requires evidence and an events array');
  }
  if (context.events.length > MAX_PUBLIC_HISTORY_INPUT_EVENTS) {
    throw new RangeError(`public history input exceeds ${MAX_PUBLIC_HISTORY_INPUT_EVENTS} events`);
  }
  const asOf = validateHistoryCursor(context.asOf, 'public history asOf');
  const windowEvents = context.windowEvents == null ? 64 : context.windowEvents;
  if (!Number.isInteger(windowEvents) || windowEvents < 1 || windowEvents > MAX_PUBLIC_HISTORY_WINDOW_EVENTS) {
    throw new RangeError(`public history windowEvents must be an integer in [1,${MAX_PUBLIC_HISTORY_WINDOW_EVENTS}]`);
  }
  const rosterById = new Map();
  for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
    const unit = roster[rosterIndex];
    rosterById.set(String(unit.id), unit);
  }
  const rawRefById = new Map();
  const sideNextPosition = new Map();
  for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
    const unit = roster[rosterIndex];
    const sideKey = String(unit.side);
    const next = (sideNextPosition.get(sideKey) || 0) + 1;
    sideNextPosition.set(sideKey, next);
    const slot = Number.isInteger(unit.position) ? unit.position
      : Number.isInteger(unit.slot) ? unit.slot : next;
    rawRefById.set(String(unit.id), `${sideKey}:${slot}`);
  }
  const projectSideRef = id => {
    if (id == null) return { ref: null, side: 'unknown', className: null };
    const key = String(id);
    const unit = rosterById.get(key);
    if (!unit) throw new RangeError(`public history contains an actor/target outside the current roster: ${key}`);
    const rawRef = rawRefById.get(key);
    const publicRef = rawToPublicRef.get(rawRef);
    return {
      ref: publicRef || null,
      side: publicRef ? publicRef.split(':')[0] : (String(unit.side) === String(perspectiveSide) ? 'self' : 'opponent'),
      className: typeof unit.class === 'string' ? unit.class : null
    };
  };
  const events = [];
  let previous = null;
  for (let index = 0; index < context.events.length; index++) {
    const event = context.events[index];
    if (!event || typeof event !== 'object' || Array.isArray(event)) {
      throw new TypeError(`public history events[${index}] must be an object`);
    }
    const cursor = validateHistoryCursor(event, `public history events[${index}]`);
    if (compareHistoryCursor(cursor, asOf) >= 0) {
      const error = new RangeError(`public history events[${index}] is current/future relative to the exclusive asOf cursor`);
      error.code = 'STRATEGIC_PUBLIC_HISTORY_FUTURE_EVENT';
      error.eventIndex = index;
      throw error;
    }
    if (previous && compareHistoryCursor(cursor, previous) <= 0) {
      throw new RangeError(`public history events[${index}] is duplicated or out of chronological order`);
    }
    previous = cursor;
    const actor = projectSideRef(event.actorId);
    const target = projectSideRef(event.targetId);
    const rawType = event.type ?? event.kind ?? 'other';
    const type = normalizePublicEnum(rawType, PUBLIC_HISTORY_EVENT_TYPES, `public history events[${index}].type`) || 'other';
    const phaseRaw = event.phase;
    if (phaseRaw != null && (typeof phaseRaw !== 'string' || !phaseRaw.trim() || phaseRaw.length > 64)) {
      throw new TypeError(`public history events[${index}].phase must be a nonempty string up to 64 characters`);
    }
    const phase = phaseRaw == null ? undefined
      : (PUBLIC_PHASE_ALIASES.get(phaseRaw.trim().toLowerCase()) || 'other');
    const resultType = normalizePublicEnum(event.resultType, PUBLIC_HISTORY_RESULT_TYPES, `public history events[${index}].resultType`);
    const skillValue = typeof event.skillName === 'string' ? event.skillName
      : typeof event.skill === 'string' ? event.skill
        : typeof event.skill?.name === 'string' ? event.skill.name : undefined;
    if (skillValue != null && (!skillValue.trim() || skillValue.length > 80)) {
      throw new TypeError(`public history events[${index}].skillName must be nonempty and at most 80 characters`);
    }
    const effectRaw = typeof event.effectName === 'string' ? event.effectName
      : typeof event.effect === 'string' ? event.effect : undefined;
    if (effectRaw != null && (!effectRaw.trim() || effectRaw.length > 64)) {
      throw new TypeError(`public history events[${index}].effectName must be nonempty and at most 64 characters`);
    }
    const output = {
      turnNo: cursor.turnNo,
      actionIndex: cursor.actionIndex,
      eventOrder: cursor.eventOrder,
      type,
      actorSide: actor.side,
      targetSide: target.side
    };
    if (actor.ref) output.actorRef = actor.ref;
    if (target.ref) output.targetRef = target.ref;
    if (actor.className) output.actorClass = actor.className;
    if (target.className) output.targetClass = target.className;
    if (skillValue) output.skillName = skillValue;
    if (phase) output.phase = phase;
    if (resultType) output.resultType = resultType;
    if (effectRaw) output.effectName = effectRaw.trim().toLowerCase().replace(/[\s-]+/g, '_');
    const publicNumericFields = ['amount', 'damage', 'heal', 'stacks', 'turns'];
    for (let fieldIndex = 0; fieldIndex < publicNumericFields.length; fieldIndex += 1) {
      const field = publicNumericFields[fieldIndex];
      if (event[field] == null) continue;
      if (typeof event[field] !== 'number' || !Number.isFinite(event[field]) || event[field] < 0) {
        throw new RangeError(`public history events[${index}].${field} must be finite and nonnegative`);
      }
      if ((field === 'stacks' || field === 'turns') && !Number.isInteger(event[field])) {
        throw new RangeError(`public history events[${index}].${field} must be an integer`);
      }
      output[field] = event[field];
    }
    events.push(Object.freeze(output));
  }
  if (context.truncated != null && typeof context.truncated !== 'boolean') {
    throw new TypeError('public history truncated must be boolean when supplied');
  }
  const projectedEvents = events.slice(-windowEvents);
  return Object.freeze({
    available: true,
    complete: true,
    truncated: events.length > projectedEvents.length || context.truncated === true,
    suppliedEventCount: events.length,
    windowEvents,
    asOf: Object.freeze(asOf),
    events: Object.freeze(projectedEvents)
  });
}

function buildPublicDecisionContext(roster, perspectiveSide, context, rawToPublicRef) {
  const unavailable = reason => Object.freeze({
    available: false, complete: false, reason, actions: [],
    actorKnownSkillsObserved: false, actorKnownSkills: []
  });
  if (context == null) return unavailable('not_supplied');
  if (!context || typeof context !== 'object' || Array.isArray(context)) {
    throw new TypeError('public decision context must be an object');
  }
  // Partial action arrays are more dangerous than missing arrays: they look
  // like complete alternatives and can bias the value model toward omissions.
  if (context.complete !== true) return unavailable('incomplete_action_set');
  const evidenceValid = (typeof context.evidence === 'string' && context.evidence.trim().length > 0)
    || (context.evidence && typeof context.evidence === 'object' && !Array.isArray(context.evidence) && Object.keys(context.evidence).length > 0);
  if (!evidenceValid || context.actorId == null || !Array.isArray(context.legalActions)) {
    throw new TypeError('complete public decision context requires actorId, evidence and legalActions');
  }
  const actor = roster.find(unit => String(unit.id) === String(context.actorId));
  if (!actor) throw new RangeError('public decision context actorId is not in roster');
  if (String(actor.side) !== String(perspectiveSide)) {
    // Opponent legal actions may encode hidden skills or readiness. Never
    // project them into a self-perspective value observation.
    return unavailable('opponent_action_set_excluded');
  }
  if (context.legalActions.length > 256) throw new RangeError('public legal action set exceeds 256 candidates');
  // Snapshot the inventory and its optional R266 knownness sidecar exactly
  // once. The compatibility [] output is not evidence when its sidecar is false.
  let actorKnownSkillsDescriptor;
  let actorKnownSkillsObservedDescriptor;
  try {
    actorKnownSkillsDescriptor = Object.getOwnPropertyDescriptor(context, 'actorKnownSkills');
    actorKnownSkillsObservedDescriptor = Object.getOwnPropertyDescriptor(context, 'actorKnownSkillsObserved');
  } catch (_) {
    throw new TypeError('actor-known skill context could not be descriptor-snapshotted');
  }
  if (actorKnownSkillsDescriptor
      && !Object.prototype.hasOwnProperty.call(actorKnownSkillsDescriptor, 'value')) {
    throw new TypeError('actorKnownSkills must be an own data property');
  }
  if (actorKnownSkillsObservedDescriptor
      && !Object.prototype.hasOwnProperty.call(actorKnownSkillsObservedDescriptor, 'value')) {
    throw new TypeError('actorKnownSkillsObserved must be an own data property');
  }
  const suppliedActorKnownSkills = actorKnownSkillsDescriptor
    ? actorKnownSkillsDescriptor.value : undefined;
  let suppliedValueIsArray = false;
  try {
    suppliedValueIsArray = Array.isArray(suppliedActorKnownSkills);
  } catch (_) {
    throw new TypeError('actorKnownSkills could not be inspected');
  }
  if (suppliedActorKnownSkills != null && !suppliedValueIsArray) {
    throw new TypeError('actorKnownSkills must be an array');
  }
  let actorKnownSkillsObserved;
  if (actorKnownSkillsObservedDescriptor) {
    const sidecar = actorKnownSkillsObservedDescriptor.value;
    if (typeof sidecar !== 'boolean') {
      throw new TypeError('actorKnownSkillsObserved must be boolean');
    }
    actorKnownSkillsObserved = sidecar === true && suppliedValueIsArray;
  } else {
    actorKnownSkillsObserved = suppliedValueIsArray;
  }
  const actorKnownSkills = actorKnownSkillsObserved ? suppliedActorKnownSkills : [];
  const rosterIds = createSetFromIndexedArray(roster.map(unit => String(unit.id)));
  for (let index = 0; index < context.legalActions.length; index++) {
    const action = context.legalActions[index];
    if (!action || typeof action !== 'object' || Array.isArray(action)) {
      throw new TypeError(`public legalActions[${index}] must be an object`);
    }
    if (action.actorId != null && String(action.actorId) !== String(context.actorId)) {
      throw new RangeError(`public legalActions[${index}] actorId does not match decision actor`);
    }
    const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
    if (typeof skillName !== 'string' || !skillName.trim()) {
      throw new TypeError(`public legalActions[${index}] requires a skill name`);
    }
    const targetId = action.targetId ?? action.target?.id;
    if (targetId != null && !rosterIds.has(String(targetId))) {
      throw new RangeError(`public legalActions[${index}] contains an unknown targetId`);
    }
    if (action.targetIds != null) {
      if (!Array.isArray(action.targetIds) || action.targetIds.length > roster.length) {
        throw new TypeError(`public legalActions[${index}].targetIds must be an array within roster size`);
      }
      for (let targetIndex = 0; targetIndex < action.targetIds.length; targetIndex += 1) {
        const id = action.targetIds[targetIndex];
        if (!rosterIds.has(String(id))) throw new RangeError(`public legalActions[${index}] contains an unknown targetIds entry`);
      }
    }
  }
  const projected = projectVeyraDecisionObservation({
    roster,
    actorId: context.actorId,
    legalActions: context.legalActions,
    actorKnownSkills: actorKnownSkillsObserved ? actorKnownSkills : null
  });
  const rawActorRef = projected.perspective.actorRef;
  const actorRef = rawToPublicRef.get(rawActorRef);
  if (!actorRef) throw new RangeError('public decision actor could not be mapped to a structural reference');
  const allowedKinds = createSetFromIndexedArray(['attack', 'atk', 'heal', 'defense', 'support', 'revive', 'builder', 'ultimate', 'status', 'passive']);
  const allowedModes = createSetFromIndexedArray(['solo', 'team', '5v5', 'ranked', 'unranked', 'pvp']);
  const allowedVariants = createSetFromIndexedArray(['normal', 'enhanced', 'empowered', 'charged', 'ultimate']);
  const enumValue = (value, allowed) => typeof value === 'string'
    ? (allowed.has(value.trim().toLowerCase()) ? value.trim().toLowerCase() : 'other')
    : undefined;
  const numberValue = (value, label, integer = false) => {
    if (value == null) return undefined;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || (integer && !Number.isInteger(value))) {
      throw new RangeError(`${label} must be a finite nonnegative${integer ? ' integer' : ' number'}`);
    }
    return value;
  };
  const actions = projected.legalActions.map((action, index) => {
    const target = action.target == null ? null : rawToPublicRef.get(action.target);
    if (action.target != null && !target) throw new RangeError(`public legalActions[${index}] target reference could not be mapped`);
    const targets = (action.targets || []).map(ref => {
      const mapped = rawToPublicRef.get(ref);
      if (!mapped) throw new RangeError(`public legalActions[${index}] target set could not be mapped`);
      return mapped;
    });
    const output = {
      handle: `candidate:${index}`,
      skill: action.skill,
      kind: enumValue(action.kind, allowedKinds) || 'other',
      target,
      targets
    };
    const mode = enumValue(action.mode, allowedModes);
    const variant = enumValue(action.variant, allowedVariants);
    if (mode !== undefined) output.mode = mode;
    if (variant !== undefined) output.variant = variant;
    const numericActionFields = [
      ['targetCount', 'targetCount', true], ['cost', 'cost', false],
      ['tokenCost', 'tokenCost', false], ['resourceCost', 'resourceCost', false]
    ];
    for (let fieldIndex = 0; fieldIndex < numericActionFields.length; fieldIndex += 1) {
      const field = numericActionFields[fieldIndex];
      const source = field[0];
      const targetName = field[1];
      const integer = field[2];
      const value = numberValue(action[source], `public legalActions[${index}].${source}`, integer);
      if (value !== undefined) output[targetName] = value;
    }
    return Object.freeze(output);
  });
  const skills = projected.actorKnownSkills.map((skill, index) => {
    const output = { index, skillName: skill.skillName };
    if (typeof skill.available === 'boolean') output.available = skill.available;
    const skillNumericFields = ['cooldownRemaining', 'chargesRemaining', 'tokenCost', 'resourceCost'];
    for (let fieldIndex = 0; fieldIndex < skillNumericFields.length; fieldIndex += 1) {
      const field = skillNumericFields[fieldIndex];
      const value = numberValue(skill[field], `actorKnownSkills[${index}].${field}`, false);
      if (value !== undefined) output[field] = value;
    }
    const mode = enumValue(skill.mode, allowedModes);
    if (mode !== undefined) output.mode = mode;
    return Object.freeze(output);
  });
  return Object.freeze({
    available: true,
    complete: true,
    actorRef,
    actions: Object.freeze(actions),
    actorKnownSkillsObserved,
    actorKnownSkills: Object.freeze(skills)
  });
}

function buildPublicStateValueObservation(roster, perspectiveSide, publicTurnContext = null, publicDecisionContext = null, publicHistoryContext = null) {
  if (!Array.isArray(roster) || roster.length < 2) {
    throw new TypeError('roster must contain at least two combatants');
  }
  if (perspectiveSide == null || String(perspectiveSide).trim() === '') {
    throw new TypeError('perspectiveSide is required');
  }
  const anchor = roster.find(unit => String(unit.side) === String(perspectiveSide)) || roster[0];
  if (!anchor || anchor.id == null) throw new TypeError('a structural roster anchor is required');

  const projected = projectVeyraDecisionObservation({
    roster,
    actorId: anchor.id,
    legalActions: [],
    publicHistory: [],
    actorKnownSkills: [],
    actorPrivateFields: []
  });

  // Rebuild the output from the explicit public projection instead of forwarding
  // any original unit object. This drops all IDs and empty actor-private slots.
  const units = projected.units.map((unit, index) => {
    const slotMatch = /:(\d+)$/.exec(String(unit.ref));
    const slot = slotMatch ? Number(slotMatch[1]) : index + 1;
    const side = String(unit.side) === String(perspectiveSide) ? 'self' : 'opponent';
    return Object.freeze({
      ref: `${side}:${slot}`,
      side,
      ...unit.public
    });
  });
  const rawToPublicRef = new Map();
  for (let unitIndex = 0; unitIndex < projected.units.length; unitIndex += 1) {
    rawToPublicRef.set(projected.units[unitIndex].ref, units[unitIndex].ref);
  }
  const turn = buildPublicTurnContext(roster, perspectiveSide, publicTurnContext);
  let history = buildPublicHistoryContext(roster, perspectiveSide, publicHistoryContext, rawToPublicRef);
  if (history.available) {
    const cursorFields = ['turnNo', 'actionIndex', 'eventOrder'];
    const hasCompleteDecisionCursor = turn.available === true
      && cursorFields.every(field => Number.isInteger(turn[field]));
    if (!hasCompleteDecisionCursor) {
      history = Object.freeze({
        available: false, complete: false, reason: 'decision_cursor_unavailable',
        truncated: false, asOf: null, events: Object.freeze([])
      });
    } else {
      for (let cursorIndex = 0; cursorIndex < cursorFields.length; cursorIndex += 1) {
        const field = cursorFields[cursorIndex];
        if (turn[field] !== history.asOf[field]) {
          throw new RangeError(`public history asOf.${field} does not match public turn context`);
        }
      }
      history = Object.freeze({ ...history, cursorAligned: true });
    }
  }
  return Object.freeze({
    schema: 'veyra_public_state_value_observation_v3',
    perspectiveSide: 'self',
    turn,
    decision: buildPublicDecisionContext(roster, perspectiveSide, publicDecisionContext, rawToPublicRef),
    history,
    units
  });
}

function terminalWinProbability(roster, perspectiveSide) {
  if (!Array.isArray(roster) || roster.length < 2) {
    throw new TypeError('roster must contain at least two combatants');
  }
  if (perspectiveSide == null || String(perspectiveSide).trim() === '') {
    throw new TypeError('perspectiveSide is required');
  }
  for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
    const unit = roster[rosterIndex];
    if (!unit || typeof unit !== 'object' || typeof unit.alive !== 'boolean'
        || !Number.isFinite(unit.hp) || unit.hp < 0
        || unit.alive !== (unit.hp > 0) || unit.side == null) {
      const error = new TypeError('terminal value requires internally consistent alive, HP and side fields');
      error.code = 'STRATEGIC_VALUE_TERMINAL_STATE_INVALID';
      throw error;
    }
  }
  const livingSideValues = [];
  for (let unitIndex = 0; unitIndex < roster.length; unitIndex += 1) {
    const unit = roster[unitIndex];
    if (unit.alive === true) livingSideValues[livingSideValues.length] = String(unit.side);
  }
  const livingSides = createSetFromIndexedArray(livingSideValues);
  if (livingSides.size > 1) return null;
  if (livingSides.size === 0) return 0.5;
  return livingSides.has(String(perspectiveSide)) ? 1 : 0;
}

function validateObservableOutcomeEvaluator(evaluator) {
  if (!evaluator || typeof evaluator !== 'object' || Array.isArray(evaluator)
      || evaluator.type !== 'observable_win_probability'
      || typeof evaluator.id !== 'string' || !evaluator.id.trim()
      || typeof evaluator.version !== 'string' || !evaluator.version.trim()
      || typeof evaluator.evaluate !== 'function') {
    const error = new TypeError(
      'outcome evaluator must be { type: "observable_win_probability", id, version, evaluate(observation, context) }'
    );
    error.code = 'STRATEGIC_OUTCOME_EVALUATOR_INVALID';
    throw error;
  }
  return evaluator;
}

module.exports = {
  buildPublicStateValueObservation,
  buildPublicTurnContext,
  buildPublicDecisionContext,
  buildPublicHistoryContext,
  terminalWinProbability,
  validateObservableOutcomeEvaluator
};

