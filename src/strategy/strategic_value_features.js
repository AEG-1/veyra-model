
'use strict';

// Unweighted, public-only state features for a future trained outcome-value
// model. This module extracts measurements; it assigns no strategic weights,
// class priors, threat coefficients, or move preferences.

const VALUE_OBSERVATION_SCHEMA = 'veyra_public_state_value_observation_v3';
const PREVIOUS_VALUE_OBSERVATION_SCHEMA = 'veyra_public_state_value_observation_v2';
const LEGACY_VALUE_OBSERVATION_SCHEMA = 'veyra_public_state_value_observation_v1';
const FEATURE_SCHEMA = 'veyra_strategic_value_features_v5';
const VALUE_FEATURE_SET = Set;
const VALUE_FEATURE_SET_ADD = VALUE_FEATURE_SET.prototype.add;
const VALUE_FEATURE_SET_HAS = VALUE_FEATURE_SET.prototype.has;
const VALUE_FEATURE_REFLECT_APPLY = Reflect.apply;

function valueFeatureSetAdd(set, value) {
  VALUE_FEATURE_REFLECT_APPLY(VALUE_FEATURE_SET_ADD, set, [value]);
}

function valueFeatureSetHas(set, value) {
  return VALUE_FEATURE_REFLECT_APPLY(VALUE_FEATURE_SET_HAS, set, [value]);
}

function valueFeatureSetFromArray(values) {
  const result = new VALUE_FEATURE_SET();
  for (let index = 0; index < values.length; index += 1) {
    valueFeatureSetAdd(result, values[index]);
  }
  return result;
}

function finiteNonnegative(value, label, { optional = false } = {}) {
  if (value == null && optional) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new TypeError(`${label} must be a finite nonnegative number`);
  }
  return value;
}

const TAUNT_SOURCE_FEATURE_VALUES = Object.freeze({
  Taunt: true,
  'Rampage Howl': true,
  Observed: true
});

// Optional current mechanic fields remain unknown when absent. When supplied,
// they must be enumerable own data properties; inherited values and accessors
// never become model features and their getters are never invoked.
function runtimeStateFailure(field, reason, errorCode = 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID') {
  const error = new TypeError(`observation runtime state ${field} is not a valid own-data value: ${reason}`);
  error.code = errorCode;
  error.field = field;
  error.reason = reason;
  throw error;
}

function readOptionalOwnRuntimeState(unit, field, acceptsValue, errorCode = 'STRATEGIC_VALUE_RUNTIME_STATE_INVALID') {
  const fail = reason => runtimeStateFailure(field, reason, errorCode);
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(unit, field);
  } catch (_reflectionError) {
    fail('reflection_failure');
  }
  if (!descriptor) {
    let prototype;
    try {
      prototype = Object.getPrototypeOf(unit);
    } catch (_reflectionError) {
      fail('reflection_failure');
    }
    let depth = 0;
    while (prototype !== null) {
      if (depth >= 64) fail('prototype_depth_limit');
      let inheritedDescriptor;
      try {
        inheritedDescriptor = Object.getOwnPropertyDescriptor(prototype, field);
        prototype = Object.getPrototypeOf(prototype);
      } catch (_reflectionError) {
        fail('reflection_failure');
      }
      if (inheritedDescriptor) fail('inherited');
      depth += 1;
    }
    return { known: false, value: null };
  }
  if (descriptor.enumerable !== true) fail('non_enumerable');
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) fail('accessor');
  if (!acceptsValue(descriptor.value)) fail('malformed_value');
  return { known: true, value: descriptor.value };
}

function readRequiredOwnRuntimeState(unit, field, acceptsValue) {
  const state = readOptionalOwnRuntimeState(unit, field, acceptsValue);
  if (!state.known) runtimeStateFailure(field, 'absent');
  return state.value;
}

function snapshotPublicEffectRows(unit, unitIndex) {
  const effectsState = readOptionalOwnRuntimeState(unit, 'effects',
    value => value == null || Array.isArray(value));
  if (!effectsState.known || effectsState.value == null) return [];
  const source = effectsState.value;
  const output = [];
  for (let index = 0; index < source.length; index += 1) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(source, String(index));
    } catch (_reflectionError) {
      runtimeStateFailure('effects', 'reflection_failure');
    }
    if (!descriptor) continue;
    if (descriptor.enumerable !== true) runtimeStateFailure('effects', 'non_enumerable_item');
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      runtimeStateFailure('effects', 'accessor_item');
    }
    const row = descriptor.value;
    if (typeof row === 'string') {
      output.push({ kind: row, stacks: 0, turns: 0 });
      continue;
    }
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    const kindState = readOptionalOwnRuntimeState(row, 'kind',
      value => value == null || typeof value === 'string');
    const stacksState = readOptionalOwnRuntimeState(row, 'stacks',
      value => value == null || (typeof value === 'number' && Number.isFinite(value)));
    const turnsState = readOptionalOwnRuntimeState(row, 'turns',
      value => value == null || (typeof value === 'number' && Number.isFinite(value)));
    output.push({
      kind: kindState.known ? kindState.value : undefined,
      stacks: stacksState.known && typeof stacksState.value === 'number'
        ? stacksState.value : 0,
      turns: turnsState.known && typeof turnsState.value === 'number'
        ? turnsState.value : 0
    });
  }
  return output;
}

function slug(value) {
  return String(value || 'unknown')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase() || 'unknown';
}


const HISTORY_EVENT_TYPES = valueFeatureSetFromArray([
  'attack', 'heal', 'status', 'passive', 'advanced_resource', 'advanced_effect',
  'support', 'revive', 'splash', 'equipment_passive', 'info', 'shield', 'turn', 'other'
]);
const HISTORY_RESULT_TYPES = valueFeatureSetFromArray([
  'hit', 'critical', 'crit', 'miss', 'evade', 'evaded', 'blocked', 'killed',
  'healed', 'applied', 'refreshed', 'expired', 'resisted', 'skipped',
  'revived', 'redirected', 'reflected', 'other'
]);
const HISTORY_PHASES = valueFeatureSetFromArray([
  'action', 'before_action', 'root_before_action', 'post_action', 'scheduled_decision',
  'scheduled_leaf', 'search_continuation', 'simulation', 'owner_start', 'owner_end',
  'owner_turn_start', 'owner_turn_end', 'owner_start_before_dot', 'round_start',
  'round_end', 'turn_start', 'turn_end', 'chaos_eruption', 'chaos_recovery', 'other'
]);

function validateProjectedHistory(history) {
  const allowedHistoryKeys = new Set([
    'available', 'complete', 'reason', 'truncated', 'suppliedEventCount',
    'windowEvents', 'asOf', 'events', 'cursorAligned'
  ]);
  for (const key of Object.keys(history)) {
    if (!allowedHistoryKeys.has(key)) throw new TypeError(`public value history contains non-projected field: ${key}`);
  }
  if (!Array.isArray(history.events)) throw new TypeError('public value history events must be an array');
  if (history.events.length > 128) throw new RangeError('public value history exceeds 128 projected events');
  if (typeof history.available !== 'boolean' || typeof history.complete !== 'boolean') {
    throw new TypeError('public value history availability/completeness flags must be booleans');
  }
  if (history.truncated != null && typeof history.truncated !== 'boolean') {
    throw new TypeError('public value history truncated flag must be boolean');
  }
  if (history.available !== true) {
    if (history.complete !== false || history.events.length !== 0 || history.asOf != null
        || history.cursorAligned === true || (history.suppliedEventCount != null && history.suppliedEventCount !== 0)) {
      throw new TypeError('unavailable public value history must not expose events or a decision cursor');
    }
    return;
  }
  if (history.complete !== true || history.cursorAligned !== true) {
    throw new TypeError('available public value history must be complete and decision-cursor aligned');
  }
  if (!Number.isInteger(history.windowEvents) || history.windowEvents < 1 || history.windowEvents > 128
      || history.events.length > history.windowEvents) {
    throw new RangeError('available public value history has an invalid bounded window');
  }
  if (!Number.isInteger(history.suppliedEventCount) || history.suppliedEventCount < history.events.length) {
    throw new RangeError('available public value history has an invalid supplied event count');
  }
  const cursorFields = ['turnNo', 'actionIndex', 'eventOrder'];
  const cursor = value => cursorFields.every(field => Number.isInteger(value?.[field]) && value[field] >= 0);
  if (!cursor(history.asOf)) throw new TypeError('available public value history requires a valid exclusive asOf cursor');
  let previous = null;
  for (let index = 0; index < history.events.length; index++) {
    const event = history.events[index];
    if (!event || typeof event !== 'object' || Array.isArray(event)) {
      throw new TypeError(`public value history event ${index} must be an object`);
    }
    const allowedEventKeys = new Set([
      'turnNo', 'actionIndex', 'eventOrder', 'type', 'actorSide', 'targetSide',
      'actorRef', 'targetRef', 'actorClass', 'targetClass', 'skillName', 'phase',
      'resultType', 'effectName', 'amount', 'damage', 'heal', 'stacks', 'turns'
    ]);
    for (const key of Object.keys(event)) {
      if (!allowedEventKeys.has(key)) throw new TypeError(`public value history event ${index} contains non-projected field: ${key}`);
    }
    if (!cursor(event)) throw new TypeError(`public value history event ${index} has an invalid cursor`);
    const comparison = event.turnNo - history.asOf.turnNo
      || event.actionIndex - history.asOf.actionIndex
      || event.eventOrder - history.asOf.eventOrder;
    if (comparison >= 0) throw new RangeError(`public value history event ${index} is not before its exclusive decision cursor`);
    if (previous) {
      const order = event.turnNo - previous.turnNo
        || event.actionIndex - previous.actionIndex
        || event.eventOrder - previous.eventOrder;
      if (order <= 0) throw new RangeError(`public value history event ${index} is duplicated or out of chronological order`);
    }
    previous = event;
    if (!HISTORY_EVENT_TYPES.has(event.type)) throw new TypeError(`public value history event ${index} has an unknown type`);
    if (!['self', 'opponent', 'unknown'].includes(event.actorSide)
        || !['self', 'opponent', 'unknown'].includes(event.targetSide)) {
      throw new TypeError(`public value history event ${index} has an invalid side reference`);
    }
    for (const [refField, sideField] of [['actorRef', 'actorSide'], ['targetRef', 'targetSide']]) {
      if (event[refField] != null) {
        if (typeof event[refField] !== 'string' || !/^(self|opponent):[1-9]\d*$/.test(event[refField])
            || event[refField].split(':')[0] !== event[sideField]) {
          throw new TypeError(`public value history event ${index} has an invalid ${refField}`);
        }
      }
    }
    if (event.phase != null && !HISTORY_PHASES.has(event.phase)) throw new TypeError(`public value history event ${index} has an invalid phase`);
    if (event.resultType != null && !HISTORY_RESULT_TYPES.has(event.resultType)) throw new TypeError(`public value history event ${index} has an invalid result type`);
    for (const field of ['actorClass', 'targetClass', 'skillName']) {
      if (event[field] != null && (typeof event[field] !== 'string' || !event[field].trim() || event[field].length > 80)) {
        throw new TypeError(`public value history event ${index}.${field} is invalid`);
      }
    }
    if (event.effectName != null && (typeof event.effectName !== 'string' || !/^[a-z0-9_]{1,64}$/.test(event.effectName))) {
      throw new TypeError(`public value history event ${index}.effectName is invalid`);
    }
    for (const field of ['amount', 'damage', 'heal', 'stacks', 'turns']) {
      if (event[field] == null) continue;
      if (typeof event[field] !== 'number' || !Number.isFinite(event[field]) || event[field] < 0
          || (['stacks', 'turns'].includes(field) && !Number.isInteger(event[field]))) {
        throw new RangeError(`public value history event ${index}.${field} is invalid`);
      }
    }
  }
}

function median(values) {
  if (!values.length) return null;
  const sorted = [];
  for (let index = 0; index < values.length; index += 1) sorted.push(values[index]);
  // Bounded insertion sort avoids mutable Array methods after caller-owned
  // descriptor traps have run during unit snapshotting.
  for (let index = 1; index < sorted.length; index += 1) {
    const value = sorted[index];
    let insertion = index;
    while (insertion > 0 && sorted[insertion - 1] > value) {
      sorted[insertion] = sorted[insertion - 1];
      insertion -= 1;
    }
    sorted[insertion] = value;
  }
  const middle = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarizeSide(units, prefix) {
  const total = units.length;
  let aliveCount = 0;
  let hpSum = 0;
  let hpAliveSum = 0;
  let hpAliveMin = Infinity;
  let hpAliveMax = -Infinity;
  let shieldKnownCount = 0;
  let shieldSum = 0;
  let shieldedCount = 0;
  let hpLe10 = 0;
  let hpLe25 = 0;
  let hpLe50 = 0;
  const aliveHp = [];
  const counts = {
    reviveShieldAmount: 0, reviveShieldTurns: 0, chaosMarks: 0,
    burnDamagePenaltyActive: 0, burnActionPending: 0,
    tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: 0, tauntSource: 0,
    resource: 0, tokens: 0, damageDealt: 0,
    poisonStatus: 0, poisonTurns: 0, bleedStatus: 0, bleedStacks: 0,
    bleedTurns: 0, burnTurns: 0, stunTurns: 0, debuffCount: 0,
    frostfireRemaining: 0, poisonUnits: 0, bleedUnits: 0, burnUnits: 0,
    stunUnits: 0, debuffUnits: 0, frostfireUnits: 0
  };
  const sums = {
    reviveShieldAmount: 0, reviveShieldTurns: 0, chaosMarks: 0,
    tauntTurnsRemaining: 0, resource: 0, tokens: 0, damageDealt: 0,
    poisonTurns: 0, bleedStackTurns: 0, burnTurns: 0, stunTurns: 0,
    debuffCount: 0, frostfireRemaining: 0
  };
  const effectKinds = new Map();
  const classes = new Map();
  const roles = new Map();
  let genericEffectCount = 0;
  let genericEffectStacks = 0;
  let genericEffectTurns = 0;

  for (let unitIndex = 0; unitIndex < total; unitIndex += 1) {
    const unit = units[unitIndex];
    hpSum += unit.hpFraction;
    if (unit.shieldFraction != null) {
      shieldKnownCount += 1;
      shieldSum += unit.shieldFraction;
      }
    if (unit.alive) {
      aliveCount += 1;
      hpAliveSum += unit.hpFraction;
      aliveHp.push(unit.hpFraction);
      if (unit.hpFraction < hpAliveMin) hpAliveMin = unit.hpFraction;
      if (unit.hpFraction > hpAliveMax) hpAliveMax = unit.hpFraction;
      if (unit.hpFraction <= 0.10) hpLe10 += 1;
      if (unit.hpFraction <= 0.25) hpLe25 += 1;
      if (unit.hpFraction <= 0.50) hpLe50 += 1;
    }
    if (unit.shieldFraction > 0) shieldedCount += 1;

    if (unit.reviveShieldAmountKnown) {
      counts.reviveShieldAmount += 1;
      sums.reviveShieldAmount += unit.reviveShieldAmount;
      if (unit.reviveShieldAmount > 0) counts.reviveShieldAmountUnits = (counts.reviveShieldAmountUnits || 0) + 1;
    }
    if (unit.reviveShieldTurnsKnown) {
      counts.reviveShieldTurns += 1;
      sums.reviveShieldTurns += unit.reviveShieldTurns;
    }
    if (unit.chaosMarksKnown) {
      counts.chaosMarks += 1;
      sums.chaosMarks += unit.chaosMarks;
      if (unit.chaosMarks > 0) counts.chaosMarksUnits = (counts.chaosMarksUnits || 0) + 1;
    }
    if (unit.burnDamagePenaltyActiveKnown) {
      counts.burnDamagePenaltyActive += 1;
      if (unit.burnDamagePenaltyActive) counts.burnDamagePenaltyActiveTrue = (counts.burnDamagePenaltyActiveTrue || 0) + 1;
    }
    if (unit.burnActionPendingKnown) {
      counts.burnActionPending += 1;
      if (unit.burnActionPending) counts.burnActionPendingTrue = (counts.burnActionPendingTrue || 0) + 1;
    }
    if (unit.tauntTurnsRemainingKnown) {
      counts.tauntTurnsRemaining += 1;
      sums.tauntTurnsRemaining += unit.tauntTurnsRemaining;
      if (unit.tauntTurnsRemaining > 0) counts.tauntUnits = (counts.tauntUnits || 0) + 1;
    }
    if (unit.tauntSkipNextOwnerEndKnown) {
      counts.tauntSkipNextOwnerEnd += 1;
      if (unit.tauntSkipNextOwnerEnd) counts.tauntSkipNextOwnerEndTrue = (counts.tauntSkipNextOwnerEndTrue || 0) + 1;
    }
    if (unit.tauntSourceKnown) {
      counts.tauntSource += 1;
      if (unit.tauntSource === null) counts.tauntSourceNull = (counts.tauntSourceNull || 0) + 1;
      else if (unit.tauntSource === 'Taunt') counts.tauntSourceTaunt = (counts.tauntSourceTaunt || 0) + 1;
      else if (unit.tauntSource === 'Rampage Howl') counts.tauntSourceRampageHowl = (counts.tauntSourceRampageHowl || 0) + 1;
      else if (unit.tauntSource === 'Observed') counts.tauntSourceObserved = (counts.tauntSourceObserved || 0) + 1;
    }
    if (unit.resourceFraction != null) {
      counts.resource += 1;
      sums.resource += unit.resourceFraction;
    }
    if (unit.tokens != null) {
      counts.tokens += 1;
      sums.tokens += unit.tokens;
    }
    if (unit.damageDealt != null) {
      counts.damageDealt += 1;
      sums.damageDealt += unit.damageDealt;
    }
    if (unit.poisonStatusKnown) {
      counts.poisonStatus += 1;
      if (unit.poisonActive) counts.poisonUnits += 1;
    }
    if (unit.poisonTurnsKnown) {
      counts.poisonTurns += 1;
      sums.poisonTurns += unit.poisonTurns;
    }
    if (unit.bleedStackTurnsKnown) {
      counts.bleedStatus += 1;
      sums.bleedStackTurns += unit.bleedStackTurns;
      if (unit.bleedStackTurns > 0) counts.bleedUnits += 1;
    }
    if (unit.bleedStacksKnown) counts.bleedStacks += 1;
    if (unit.bleedTurnsKnown) counts.bleedTurns += 1;
    if (unit.burnTurnsKnown) {
      counts.burnTurns += 1;
      sums.burnTurns += unit.burnTurns;
      if (unit.burnTurns > 0) counts.burnUnits += 1;
    }
    if (unit.stunTurnsKnown) {
      counts.stunTurns += 1;
      sums.stunTurns += unit.stunTurns;
      if (unit.stunTurns > 0) counts.stunUnits += 1;
    }
    if (unit.debuffCountKnown) {
      counts.debuffCount += 1;
      sums.debuffCount += unit.debuffCount;
      if (unit.debuffCount > 0) counts.debuffUnits += 1;
    }
    if (unit.frostfireRemainingKnown) {
      counts.frostfireRemaining += 1;
      sums.frostfireRemaining += unit.frostfireRemaining;
      if (unit.frostfireRemaining > 0) counts.frostfireUnits += 1;
    }

    const effects = unit.effects || [];
    for (let effectIndex = 0; effectIndex < effects.length; effectIndex += 1) {
      const row = effects[effectIndex];
      const kind = typeof row.kind === 'string' ? slug(row.kind) : 'unknown';
      const stacks = Number.isFinite(row.stacks) && row.stacks > 0 ? row.stacks : 0;
      const turns = Number.isFinite(row.turns) && row.turns > 0 ? row.turns : 0;
      genericEffectCount += 1;
      genericEffectStacks += stacks;
      genericEffectTurns += turns;
      const effectRow = effectKinds.get(kind) || { count: 0, stacks: 0, turns: 0 };
      effectRow.count += 1;
      effectRow.stacks += stacks;
      effectRow.turns += turns;
      effectKinds.set(kind, effectRow);
    }

    const classKey = slug(unit.class);
    const roleKey = slug(unit.role);
    const classRow = classes.get(classKey) || { count: 0, alive: 0, hpFractionSum: 0 };
    classRow.count += 1;
    classRow.alive += unit.alive ? 1 : 0;
    classRow.hpFractionSum += unit.hpFraction;
    classes.set(classKey, classRow);
    const roleRow = roles.get(roleKey) || { count: 0, alive: 0 };
    roleRow.count += 1;
    roleRow.alive += unit.alive ? 1 : 0;
    roles.set(roleKey, roleRow);
  }

  const features = {
    [`${prefix}.roster_count`]: total,
    [`${prefix}.alive_count`]: aliveCount,
    [`${prefix}.dead_count`]: total - aliveCount,
    [`${prefix}.alive_fraction`]: total ? aliveCount / total : 0,
    [`${prefix}.hp_fraction_sum`]: hpSum,
    [`${prefix}.hp_fraction_mean_all`]: total ? hpSum / total : 0,
    [`${prefix}.hp_fraction_mean_alive`]: aliveCount ? hpAliveSum / aliveCount : 0,
    [`${prefix}.hp_fraction_median_alive`]: median(aliveHp) ?? 0,
    [`${prefix}.hp_fraction_min_alive`]: aliveCount ? hpAliveMin : 0,
    [`${prefix}.hp_fraction_max_alive`]: aliveCount ? hpAliveMax : 0,
    [`${prefix}.hp_le_10pct_count`]: hpLe10,
    [`${prefix}.hp_le_25pct_count`]: hpLe25,
    [`${prefix}.hp_le_50pct_count`]: hpLe50,
    [`${prefix}.shield_fraction_known_count`]: shieldKnownCount,
    [`${prefix}.shield_fraction_sum`]: shieldSum,
    [`${prefix}.shielded_count`]: shieldedCount,
    [`${prefix}.revive_shield_amount_known_count`]: counts.reviveShieldAmount,
    [`${prefix}.revive_shield_amount_sum`]: sums.reviveShieldAmount,
    [`${prefix}.units_with_revive_shield`]: counts.reviveShieldAmountUnits || 0,
    [`${prefix}.revive_shield_turns_known_count`]: counts.reviveShieldTurns,
    [`${prefix}.revive_shield_turns_sum`]: sums.reviveShieldTurns,
    [`${prefix}.chaos_marks_known_count`]: counts.chaosMarks,
    [`${prefix}.chaos_marks_sum`]: sums.chaosMarks,
    [`${prefix}.units_with_chaos_marks`]: counts.chaosMarksUnits || 0,
    [`${prefix}.burn_damage_penalty_active_known_count`]: counts.burnDamagePenaltyActive,
    [`${prefix}.burn_damage_penalty_active_count`]: counts.burnDamagePenaltyActiveTrue || 0,
    [`${prefix}.burn_damage_penalty_inactive_count`]: counts.burnDamagePenaltyActive - (counts.burnDamagePenaltyActiveTrue || 0),
    [`${prefix}.burn_action_pending_known_count`]: counts.burnActionPending,
    [`${prefix}.burn_action_pending_count`]: counts.burnActionPendingTrue || 0,
    [`${prefix}.burn_action_not_pending_count`]: counts.burnActionPending - (counts.burnActionPendingTrue || 0),
    [`${prefix}.taunt_turns_remaining_known_count`]: counts.tauntTurnsRemaining,
    [`${prefix}.taunt_turns_remaining_sum`]: sums.tauntTurnsRemaining,
    [`${prefix}.units_with_taunt`]: counts.tauntUnits || 0,
    [`${prefix}.taunt_skip_next_owner_end_known_count`]: counts.tauntSkipNextOwnerEnd,
    [`${prefix}.taunt_skip_next_owner_end_count`]: counts.tauntSkipNextOwnerEndTrue || 0,
    [`${prefix}.taunt_skip_next_owner_end_false_count`]: counts.tauntSkipNextOwnerEnd - (counts.tauntSkipNextOwnerEndTrue || 0),
    [`${prefix}.taunt_source_known_count`]: counts.tauntSource,
    [`${prefix}.taunt_source_null_count`]: counts.tauntSourceNull || 0,
    [`${prefix}.taunt_source_taunt_count`]: counts.tauntSourceTaunt || 0,
    [`${prefix}.taunt_source_rampage_howl_count`]: counts.tauntSourceRampageHowl || 0,
    [`${prefix}.taunt_source_observed_count`]: counts.tauntSourceObserved || 0,
    [`${prefix}.resource_known_count`]: counts.resource,
    [`${prefix}.resource_fraction_sum`]: sums.resource,
    [`${prefix}.resource_fraction_mean`]: counts.resource ? sums.resource / counts.resource : 0,
    [`${prefix}.tokens_known_count`]: counts.tokens,
    [`${prefix}.tokens_sum`]: sums.tokens,
    [`${prefix}.damage_dealt_known_count`]: counts.damageDealt,
    [`${prefix}.damage_dealt_sum`]: sums.damageDealt,
    [`${prefix}.damage_dealt_mean`]: counts.damageDealt ? sums.damageDealt / counts.damageDealt : 0,
    [`${prefix}.poison_status_known_count`]: counts.poisonStatus,
    [`${prefix}.poison_turns_known_count`]: counts.poisonTurns,
    [`${prefix}.poison_turns_sum`]: sums.poisonTurns,
    [`${prefix}.bleed_status_known_count`]: counts.bleedStatus,
    [`${prefix}.bleed_stacks_known_count`]: counts.bleedStacks,
    [`${prefix}.bleed_turns_known_count`]: counts.bleedTurns,
    [`${prefix}.bleed_stack_turns_sum`]: sums.bleedStackTurns,
    [`${prefix}.burn_turns_known_count`]: counts.burnTurns,
    [`${prefix}.burn_turns_sum`]: sums.burnTurns,
    [`${prefix}.stun_turns_known_count`]: counts.stunTurns,
    [`${prefix}.stun_turns_sum`]: sums.stunTurns,
    [`${prefix}.debuff_count_known_count`]: counts.debuffCount,
    [`${prefix}.debuff_count_sum`]: sums.debuffCount,
    [`${prefix}.frostfire_remaining_known_count`]: counts.frostfireRemaining,
    [`${prefix}.frostfire_remaining_sum`]: sums.frostfireRemaining,
    [`${prefix}.units_with_poison`]: counts.poisonUnits,
    [`${prefix}.units_with_bleed`]: counts.bleedUnits,
    [`${prefix}.units_with_burn`]: counts.burnUnits,
    [`${prefix}.units_with_stun`]: counts.stunUnits,
    [`${prefix}.units_with_debuffs`]: counts.debuffUnits,
    [`${prefix}.units_with_frostfire`]: counts.frostfireUnits
  };
  effectKinds.forEach((row, key) => {
    features[`${prefix}.effect.${key}.count`] = row.count;
    features[`${prefix}.effect.${key}.stacks`] = row.stacks;
    features[`${prefix}.effect.${key}.turns`] = row.turns;
  });
  features[`${prefix}.effect_count`] = genericEffectCount;
  features[`${prefix}.effect_stacks_sum`] = genericEffectStacks;
  features[`${prefix}.effect_turns_sum`] = genericEffectTurns;
  features[`${prefix}.class_diversity`] = classes.size;
  features[`${prefix}.role_diversity`] = roles.size;
  classes.forEach((row, key) => {
    features[`${prefix}.class.${key}.count`] = row.count;
    features[`${prefix}.class.${key}.alive_count`] = row.alive;
    features[`${prefix}.class.${key}.hp_fraction_sum`] = row.hpFractionSum;
  });
  roles.forEach((row, key) => {
    features[`${prefix}.role.${key}.count`] = row.count;
    features[`${prefix}.role.${key}.alive_count`] = row.alive;
  });
  return features;
}
function normalizeUnit(unit, index) {
  if (!unit || typeof unit !== 'object' || Array.isArray(unit)) {
    throw new TypeError(`observation.units[${index}] is malformed`);
  }
  const side = readRequiredOwnRuntimeState(unit, 'side',
    value => typeof value === 'string' && Boolean(value.trim()));
  const alive = readRequiredOwnRuntimeState(unit, 'alive',
    value => typeof value === 'boolean');
  const hp = readRequiredOwnRuntimeState(unit, 'hp',
    value => typeof value === 'number' && Number.isFinite(value) && value >= 0);
  const maxHP = readRequiredOwnRuntimeState(unit, 'maxHP',
    value => typeof value === 'number' && Number.isFinite(value) && value > 0);
  const shieldState = readOptionalOwnRuntimeState(unit, 'shield',
    value => value == null || (typeof value === 'number' && Number.isFinite(value) && value >= 0));
  const shield = shieldState.known && typeof shieldState.value === 'number'
    ? shieldState.value : null;
  if (hp > maxHP || alive !== (hp > 0)) {
    throw new RangeError(`observation.units[${index}] has inconsistent HP/alive state`);
  }
  const resourceState = readOptionalOwnRuntimeState(unit, 'resource',
    value => value == null || (typeof value === 'number' && Number.isFinite(value) && value >= 0));
  const resourceMaxState = readOptionalOwnRuntimeState(unit, 'resourceMax',
    value => value == null || (typeof value === 'number' && Number.isFinite(value) && value >= 0));
  const resource = resourceState.known && typeof resourceState.value === 'number'
    ? resourceState.value : null;
  const resourceMax = resourceMaxState.known && typeof resourceMaxState.value === 'number'
    ? resourceMaxState.value : null;
  if (resource != null && (resourceMax == null || resourceMax <= 0 || resource > resourceMax)) {
    throw new RangeError(`observation.units[${index}] has invalid resource state`);
  }
  const tokensState = readOptionalOwnRuntimeState(unit, 'tokens',
    value => value == null || (typeof value === 'number' && Number.isFinite(value) && value >= 0));
  const damageDealtState = readOptionalOwnRuntimeState(unit, 'damageDealt',
    value => value == null || (typeof value === 'number' && Number.isFinite(value) && value >= 0));
  const tokens = tokensState.known && typeof tokensState.value === 'number'
    ? tokensState.value : null;
  const damageDealt = damageDealtState.known && typeof damageDealtState.value === 'number'
    ? damageDealtState.value : null;
  const classState = readOptionalOwnRuntimeState(unit, 'class',
    value => value == null || typeof value === 'string');
  const roleState = readOptionalOwnRuntimeState(unit, 'role',
    value => value == null || typeof value === 'string');
  const unitClass = classState.known && typeof classState.value === 'string'
    ? classState.value : 'unknown';
  const unitRole = roleState.known && typeof roleState.value === 'string'
    ? roleState.value : 'unknown';
  const effects = snapshotPublicEffectRows(unit, index);
  const poisonTurnsState = readOptionalOwnRuntimeState(unit, 'poisonTurns',
    value => Number.isSafeInteger(value) && value >= 0, 'STRATEGIC_VALUE_POISON_STATE_INVALID');
  const poisonedState = readOptionalOwnRuntimeState(unit, 'poisoned',
    value => typeof value === 'boolean', 'STRATEGIC_VALUE_POISON_STATE_INVALID');
  const hasPoisonTurns = poisonTurnsState.known;
  const hasPoisonedFlag = poisonedState.known;
  const poisonTurns = hasPoisonTurns ? poisonTurnsState.value : 0;
  const poisoned = hasPoisonedFlag ? poisonedState.value : undefined;
  if (hasPoisonTurns && hasPoisonedFlag && ((poisonTurns > 0) !== poisoned)) {
    runtimeStateFailure('poisoned', 'counter_boolean_conflict', 'STRATEGIC_VALUE_POISON_STATE_CONFLICT');
  }
  const poisonActive = hasPoisonTurns ? poisonTurns > 0 : hasPoisonedFlag && poisoned;
  const poisonStatusKnown = hasPoisonTurns || hasPoisonedFlag;

  const bleedStacksState = readOptionalOwnRuntimeState(unit, 'bleedStacks',
    value => Number.isSafeInteger(value) && value >= 0 && value <= 3);
  const bleedTurnsState = readOptionalOwnRuntimeState(unit, 'bleedTurns',
    value => Number.isSafeInteger(value) && value >= 0);
  const burnTurnsState = readOptionalOwnRuntimeState(unit, 'burnTurns',
    value => Number.isSafeInteger(value) && value >= 0);
  const stunTurnsState = readOptionalOwnRuntimeState(unit, 'stunTurns',
    value => Number.isSafeInteger(value) && value >= 0);
  const bleedStacks = bleedStacksState.known ? bleedStacksState.value : 0;
  const bleedTurns = bleedTurnsState.known ? bleedTurnsState.value : 0;
  const bleedStatusKnown = bleedStacksState.known && bleedTurnsState.known
    && ((bleedStacks === 0) === (bleedTurns === 0));
  const burnTurns = burnTurnsState.known ? burnTurnsState.value : 0;
  const stunTurns = stunTurnsState.known ? stunTurnsState.value : 0;
  const debuffCountState = readOptionalOwnRuntimeState(unit, 'debuffCount',
    value => typeof value === 'number' && Number.isFinite(value) && value >= 0);
  const frostfireRemainingState = readOptionalOwnRuntimeState(unit, 'frostfireRemaining',
    value => typeof value === 'number' && Number.isFinite(value) && value >= 0);
  const debuffCount = debuffCountState.known ? debuffCountState.value : 0;
  const frostfireRemaining = frostfireRemainingState.known ? frostfireRemainingState.value : 0;
  const reviveShieldAmount = readOptionalOwnRuntimeState(unit, 'reviveShieldAmount',
    value => typeof value === 'number' && Number.isFinite(value) && value >= 0);
  const reviveShieldTurns = readOptionalOwnRuntimeState(unit, 'reviveShieldTurns',
    value => Number.isSafeInteger(value) && value >= 0);
  const chaosMarks = readOptionalOwnRuntimeState(unit, 'chaosMarks',
    value => Number.isSafeInteger(value) && value >= 0);
  const burnDamagePenaltyActive = readOptionalOwnRuntimeState(unit, 'burnDamagePenaltyActive',
    value => typeof value === 'boolean');
  const burnActionPending = readOptionalOwnRuntimeState(unit, 'burnActionPending',
    value => typeof value === 'boolean');
  if (burnTurnsState.known && burnDamagePenaltyActive.known) {
    if (burnTurns === 0 && burnDamagePenaltyActive.value === true) {
      runtimeStateFailure('burnDamagePenaltyActive', 'inconsistent_burn_lifecycle_tuple');
    }
    if (burnActionPending.known) {
      const validPendingBurnTuple = (burnTurns === 0 && burnDamagePenaltyActive.value === false)
        || (burnTurns === 1 && burnDamagePenaltyActive.value === true);
      if (burnActionPending.value === true && !validPendingBurnTuple) {
        runtimeStateFailure('burnActionPending', 'inconsistent_burn_lifecycle_tuple');
      }
    }
  }
  const tauntTurnsRemaining = readOptionalOwnRuntimeState(unit, 'tauntTurnsRemaining',
    value => Number.isSafeInteger(value) && value >= 0 && value <= 2);
  const tauntSkipNextOwnerEnd = readOptionalOwnRuntimeState(unit, 'tauntSkipNextOwnerEnd',
    value => typeof value === 'boolean');
  const tauntSource = readOptionalOwnRuntimeState(unit, 'tauntSource',
    value => value === null || (typeof value === 'string'
      && Object.prototype.hasOwnProperty.call(TAUNT_SOURCE_FEATURE_VALUES, value)));
  if (tauntTurnsRemaining.known && tauntSkipNextOwnerEnd.known && tauntSource.known) {
    const validTauntTuple = tauntTurnsRemaining.value === 0
      ? tauntSkipNextOwnerEnd.value === false && tauntSource.value === null
      : typeof tauntSource.value === 'string';
    if (!validTauntTuple) {
      runtimeStateFailure('tauntSource', 'inconsistent_taunt_lifecycle_tuple');
    }
  }
  return {
    side,
    class: unitClass,
    role: unitRole,
    alive,
    hpFraction: hp / maxHP,
    // Missing and explicit-null shield values remain unknown, not empty.
    shieldFraction: shield == null ? null : shield / maxHP,
    resourceFraction: resource == null ? null : resource / resourceMax,
    tokens,
    damageDealt,
    poisonTurns,
    poisonTurnsKnown: hasPoisonTurns,
    poisonActive,
    poisonStatusKnown,
    bleedStackTurns: bleedStatusKnown ? bleedStacks * bleedTurns : 0,
    bleedStackTurnsKnown: bleedStatusKnown,
    bleedStacksKnown: bleedStacksState.known,
    bleedTurnsKnown: bleedTurnsState.known,
    burnTurns,
    burnTurnsKnown: burnTurnsState.known,
    stunTurns,
    stunTurnsKnown: stunTurnsState.known,
    debuffCountKnown: debuffCountState.known,
    debuffCount,
    frostfireRemainingKnown: frostfireRemainingState.known,
    frostfireRemaining,
    reviveShieldAmountKnown: reviveShieldAmount.known,
    reviveShieldAmount: reviveShieldAmount.value,
    reviveShieldTurnsKnown: reviveShieldTurns.known,
    reviveShieldTurns: reviveShieldTurns.value,
    chaosMarksKnown: chaosMarks.known,
    chaosMarks: chaosMarks.value,
    burnDamagePenaltyActiveKnown: burnDamagePenaltyActive.known,
    burnDamagePenaltyActive: burnDamagePenaltyActive.value,
    burnActionPendingKnown: burnActionPending.known,
    burnActionPending: burnActionPending.value,
    tauntTurnsRemainingKnown: tauntTurnsRemaining.known,
    tauntTurnsRemaining: tauntTurnsRemaining.value,
    tauntSkipNextOwnerEndKnown: tauntSkipNextOwnerEnd.known,
    tauntSkipNextOwnerEnd: tauntSkipNextOwnerEnd.value,
    tauntSourceKnown: tauntSource.known,
    tauntSource: tauntSource.value,
    effects
  };
}

function buildStrategicValueFeatures(observation) {
  if (!observation || ![VALUE_OBSERVATION_SCHEMA, LEGACY_VALUE_OBSERVATION_SCHEMA].includes(observation.schema)
      || typeof observation.perspectiveSide !== 'string'
      || !observation.perspectiveSide.trim()
      || !Array.isArray(observation.units) || observation.units.length < 2) {
    const error = new TypeError(`observation must use ${VALUE_OBSERVATION_SCHEMA}`);
    error.code = 'STRATEGIC_VALUE_OBSERVATION_INVALID';
    throw error;
  }
  const normalized = observation.units.map(normalizeUnit);
  const sides = new Set(normalized.map(unit => unit.side));
  if (sides.size !== 2 || !sides.has(observation.perspectiveSide)) {
    throw new RangeError('strategic value observation must contain exactly two sides including perspectiveSide');
  }
  const own = normalized.filter(unit => unit.side === observation.perspectiveSide);
  const enemy = normalized.filter(unit => unit.side !== observation.perspectiveSide);
  const turn = observation.turn && typeof observation.turn === 'object' ? observation.turn : { available: false };
  const scheduledActors = Array.isArray(turn.scheduledActors) ? turn.scheduledActors : [];
  const features = {
    schema: FEATURE_SCHEMA,
    perspectiveSide: observation.perspectiveSide,
    ...summarizeSide(own, 'self'),
    ...summarizeSide(enemy, 'opponent'),
    // Scheduler/initiative context is descriptive, not a hand-weighted value.
    // Missing context remains explicit instead of being silently imputed.
    'context.available': turn.available === true ? 1 : 0,
    'context.turn_no_known': Number.isInteger(turn.turnNo) ? 1 : 0,
    'context.turn_no': Number.isInteger(turn.turnNo) ? turn.turnNo : 0,
    'context.action_index_known': Number.isInteger(turn.actionIndex) ? 1 : 0,
    'context.action_index': Number.isInteger(turn.actionIndex) ? turn.actionIndex : 0,
    'context.event_order_known': Number.isInteger(turn.eventOrder) ? 1 : 0,
    'context.event_order': Number.isInteger(turn.eventOrder) ? turn.eventOrder : 0,
    'context.remaining_actions_known': Number.isInteger(turn.remainingActions) ? 1 : 0,
    'context.remaining_actions': Number.isInteger(turn.remainingActions) ? turn.remainingActions : 0,
    'context.active_actor_known': turn.activeActorSide === 'self' || turn.activeActorSide === 'opponent' ? 1 : 0,
    'context.active_actor_is_self': turn.activeActorSide === 'self' ? 1 : 0,
    'context.active_actor_is_opponent': turn.activeActorSide === 'opponent' ? 1 : 0,
    'context.scheduled_actor_count': scheduledActors.length,
    'context.scheduled_self_count': scheduledActors.filter(actor => actor.side === 'self').length,
    'context.scheduled_opponent_count': scheduledActors.filter(actor => actor.side === 'opponent').length,
    'context.next_actor_is_self': scheduledActors[0]?.side === 'self' ? 1 : 0,
    'context.next_actor_is_opponent': scheduledActors[0]?.side === 'opponent' ? 1 : 0
  };
  if (typeof turn.phase === 'string' && turn.phase.trim()) {
    features[`context.phase.${slug(turn.phase)}`] = 1;
  }
  const decision = observation.decision && typeof observation.decision === 'object'
    ? observation.decision : { available: false, complete: false, actions: [], actorKnownSkills: [] };
  const actions = Array.isArray(decision.actions) ? decision.actions : [];
  const knownSkills = Array.isArray(decision.actorKnownSkills) ? decision.actorKnownSkills : [];
  const skillCounts = new Map();
  const kindCounts = new Map();
  const modeCounts = new Map();
  const variantCounts = new Map();
  const eligibleTargets = new Set();
  const tokenCosts = [];
  const resourceCosts = [];
  let listedTargetCount = 0;
  let multipleTargetActions = 0;
  let actionsTargetingSelf = 0;
  let actionsTargetingOpponent = 0;
  for (const action of actions) {
    if (typeof action.skill === 'string' && action.skill.trim()) {
      const key = slug(action.skill);
      skillCounts.set(key, (skillCounts.get(key) || 0) + 1);
    }
    const kind = slug(action.kind || 'other');
    kindCounts.set(kind, (kindCounts.get(kind) || 0) + 1);
    const mode = slug(action.mode || 'unknown');
    modeCounts.set(mode, (modeCounts.get(mode) || 0) + 1);
    const variant = slug(action.variant || 'unknown');
    variantCounts.set(variant, (variantCounts.get(variant) || 0) + 1);
    if (Number.isFinite(action.tokenCost ?? action.cost)) tokenCosts.push(action.tokenCost ?? action.cost);
    if (Number.isFinite(action.resourceCost)) resourceCosts.push(action.resourceCost);
    const targets = Array.isArray(action.targets) ? action.targets : [];
    const perActionTargets = new Set([...targets, action.target].filter(Boolean));
    const count = perActionTargets.size;
    listedTargetCount += count;
    if (count > 1) multipleTargetActions++;
    if ([...perActionTargets].some(target => target.startsWith('self:'))) actionsTargetingSelf++;
    if ([...perActionTargets].some(target => target.startsWith('opponent:'))) actionsTargetingOpponent++;
    for (const target of perActionTargets) eligibleTargets.add(target);
  }
  features['decision.available'] = decision.available === true ? 1 : 0;
  features['decision.complete'] = decision.complete === true && decision.available === true ? 1 : 0;
  features['decision.actor_is_self'] = decision.available === true && typeof decision.actorRef === 'string' ? 1 : 0;
  features['decision.legal_action_count'] = decision.available === true ? actions.length : 0;
  features['decision.unique_ability_action_count'] = skillCounts.size;
  features['decision.unique_action_kind_count'] = kindCounts.size;
  features['decision.unique_mode_count'] = modeCounts.size;
  features['decision.unique_variant_count'] = variantCounts.size;
  features['decision.unique_eligible_target_count'] = eligibleTargets.size;
  features['decision.listed_target_reference_count'] = listedTargetCount;
  features['decision.multiple_target_action_count'] = multipleTargetActions;
  features['decision.actions_targeting_self'] = actionsTargetingSelf;
  features['decision.actions_targeting_opponent'] = actionsTargetingOpponent;
  features['decision.token_cost_sum'] = tokenCosts.reduce((sum, value) => sum + value, 0);
  features['decision.resource_cost_sum'] = resourceCosts.reduce((sum, value) => sum + value, 0);
  features['decision.token_cost_mean'] = tokenCosts.length ? tokenCosts.reduce((sum, value) => sum + value, 0) / tokenCosts.length : 0;
  features['decision.resource_cost_mean'] = resourceCosts.length ? resourceCosts.reduce((sum, value) => sum + value, 0) / resourceCosts.length : 0;
  // Keep inventory-level knownness separate from an empty projected array.
  // Legal-action availability alone does not prove that the runtime skill
  // inventory was observed in this same decision context.
  const knownSkillsObserved = decision.available === true
    && decision.actorKnownSkillsObserved === true;
  features['decision.actor_known_ability_inventory_observed'] = knownSkillsObserved ? 1 : 0;
  features['decision.actor_known_ability_count'] = knownSkillsObserved ? knownSkills.length : 0;
  features['decision.actor_known_available_ability_count'] = knownSkillsObserved
    ? knownSkills.filter(skill => skill.available === true).length : 0;
  features['decision.actor_known_unavailable_ability_count'] = knownSkillsObserved
    ? knownSkills.filter(skill => skill.available === false).length : 0;
  const observedKnownSkills = knownSkillsObserved ? knownSkills : [];
  const sumObservedSkillField = field => observedKnownSkills.reduce((sum, skill) =>
    sum + (Number.isFinite(skill[field]) ? skill[field] : 0), 0);
  const countObservedSkillField = field => observedKnownSkills.reduce((count, skill) =>
    count + (Number.isFinite(skill[field]) ? 1 : 0), 0);
  features['decision.actor_known_cooldown_sum'] = sumObservedSkillField('cooldownRemaining');
  features['decision.actor_known_cooldown_observed_count'] = countObservedSkillField('cooldownRemaining');
  features['decision.actor_known_charges_sum'] = sumObservedSkillField('chargesRemaining');
  features['decision.actor_known_charges_observed_count'] = countObservedSkillField('chargesRemaining');
  features['decision.actor_known_token_cost_sum'] = sumObservedSkillField('tokenCost');
  features['decision.actor_known_token_cost_observed_count'] = countObservedSkillField('tokenCost');
  features['decision.actor_known_resource_cost_sum'] = sumObservedSkillField('resourceCost');
  features['decision.actor_known_resource_cost_observed_count'] = countObservedSkillField('resourceCost');
  for (const [skill, count] of skillCounts) features[`decision.ability.${skill}.action_count`] = count;
  for (const [kind, count] of kindCounts) features[`decision.kind.${kind}.action_count`] = count;
  for (const [mode, count] of modeCounts) features[`decision.mode.${mode}.action_count`] = count;
  for (const [variant, count] of variantCounts) features[`decision.variant.${variant}.action_count`] = count;
  for (const skill of observedKnownSkills) {
    if (typeof skill.skillName === 'string' && skill.skillName.trim()) {
      const key = slug(skill.skillName);
      features[`decision.known_ability.${key}.available`] = skill.available === true ? 1 : skill.available === false ? 0 : -1;
      const cooldownKnown = Number.isFinite(skill.cooldownRemaining);
      const chargesKnown = Number.isFinite(skill.chargesRemaining);
      const tokenCostKnown = Number.isFinite(skill.tokenCost);
      const resourceCostKnown = Number.isFinite(skill.resourceCost);
      // Keep numeric channels finite for training, but bind each fallback zero
      // to explicit knownness so absence cannot masquerade as observed zero.
      features[`decision.known_ability.${key}.cooldown`] = cooldownKnown ? skill.cooldownRemaining : 0;
      features[`decision.known_ability.${key}.cooldown_known`] = cooldownKnown ? 1 : 0;
      features[`decision.known_ability.${key}.charges`] = chargesKnown ? skill.chargesRemaining : 0;
      features[`decision.known_ability.${key}.charges_known`] = chargesKnown ? 1 : 0;
      features[`decision.known_ability.${key}.token_cost`] = tokenCostKnown ? skill.tokenCost : 0;
      features[`decision.known_ability.${key}.token_cost_known`] = tokenCostKnown ? 1 : 0;
      features[`decision.known_ability.${key}.resource_cost`] = resourceCostKnown ? skill.resourceCost : 0;
      features[`decision.known_ability.${key}.resource_cost_known`] = resourceCostKnown ? 1 : 0;
    }
  }
  if (typeof turn.activeActorClass === 'string') {
    features[`context.active_class.${slug(turn.activeActorClass)}`] = 1;
  }
  if (typeof turn.activeActorRole === 'string') {
    features[`context.active_role.${slug(turn.activeActorRole)}`] = 1;
  }
  scheduledActors.forEach((actor, index) => {
    features[`context.schedule.${index + 1}.is_self`] = actor.side === 'self' ? 1 : 0;
    features[`context.schedule.${index + 1}.is_opponent`] = actor.side === 'opponent' ? 1 : 0;
    features[`context.schedule.${index + 1}.class.${slug(actor.class)}`] = 1;
    features[`context.schedule.${index + 1}.role.${slug(actor.role)}`] = 1;
  });
  // Dynamic class/role/effect categories must use a shared vocabulary. Missing
  // categories are explicit zeroes, otherwise asymmetric rosters would yield
  // inconsistent feature vectors between sides or matches.
  const selfDynamic = Object.keys(features).filter(key => key.startsWith('self.')
    && /\.(class|role|effect)\./.test(key));
  const opponentDynamic = Object.keys(features).filter(key => key.startsWith('opponent.')
    && /\.(class|role|effect)\./.test(key));
  for (const key of selfDynamic) {
    const suffix = key.slice('self.'.length);
    const otherKey = `opponent.${suffix}`;
    if (typeof features[otherKey] !== 'number') features[otherKey] = 0;
  }
  for (const key of opponentDynamic) {
    const suffix = key.slice('opponent.'.length);
    const ownKey = `self.${suffix}`;
    if (typeof features[ownKey] !== 'number') features[ownKey] = 0;
  }
  const numericKeys = Object.keys(features).filter(key =>
    key.startsWith('self.') && typeof features[key] === 'number');
  for (const key of numericKeys) {
    const suffix = key.slice('self.'.length);
    const otherKey = `opponent.${suffix}`;
    if (typeof features[otherKey] === 'number') {
      features[`delta.${suffix}`] = features[key] - features[otherKey];
    }
  }
  features['interaction.self_alive_x_opponent_alive'] =
    features['self.alive_count'] * features['opponent.alive_count'];
  features['interaction.self_hp_x_opponent_alive'] =
    features['self.hp_fraction_sum'] * features['opponent.alive_count'];
  features['interaction.opponent_hp_x_self_alive'] =
    features['opponent.hp_fraction_sum'] * features['self.alive_count'];

  // Bounded, decision-time public history. It is descriptive sequence data,
  // not a hand-weighted threat score. An incomplete or absent history stays
  // explicitly unavailable rather than being silently treated as no events.
  const history = observation.history && typeof observation.history === 'object'
    ? observation.history : { available: false, complete: false, events: [] };
  validateProjectedHistory(history);
  const historyEvents = history.events;
  features['history.available'] = history.available === true ? 1 : 0;
  features['history.complete'] = history.available === true && history.complete === true ? 1 : 0;
  features['history.truncated'] = history.available === true && history.truncated === true ? 1 : 0;
  features['history.cursor_aligned'] = history.available === true && history.cursorAligned === true ? 1 : 0;
  features['history.event_count'] = history.available === true ? historyEvents.length : 0;
  features['history.supplied_event_count'] = history.available === true && Number.isInteger(history.suppliedEventCount)
    ? history.suppliedEventCount : 0;
  const historyActionKeys = new Set();
  const historyTypeCounts = new Map();
  const historySkillCounts = new Map();
  const historyEffectCounts = new Map();
  const historyResultCounts = new Map();
  const historyActorSideCounts = new Map();
  const historyTargetSideCounts = new Map();
  let selfDamage = 0;
  let opponentDamage = 0;
  let selfHealing = 0;
  let opponentHealing = 0;
  let killEvents = 0;
  let reviveEvents = 0;
  let stunApplicationEvents = 0;
  const increment = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  for (const event of historyEvents) {
    if (!event || typeof event !== 'object' || !Number.isInteger(event.turnNo)
        || !Number.isInteger(event.actionIndex) || !Number.isInteger(event.eventOrder)) {
      throw new TypeError('public value history contains a malformed event cursor');
    }
    historyActionKeys.add(`${event.turnNo}:${event.actionIndex}`);
    const type = slug(event.type);
    increment(historyTypeCounts, type);
    const actorSide = ['self', 'opponent'].includes(event.actorSide) ? event.actorSide : 'unknown';
    const targetSide = ['self', 'opponent'].includes(event.targetSide) ? event.targetSide : 'unknown';
    increment(historyActorSideCounts, actorSide);
    increment(historyTargetSideCounts, targetSide);
    if (typeof event.skillName === 'string' && event.skillName.trim()) increment(historySkillCounts, slug(event.skillName));
    if (typeof event.effectName === 'string' && event.effectName.trim()) increment(historyEffectCounts, slug(event.effectName));
    if (typeof event.resultType === 'string' && event.resultType.trim()) increment(historyResultCounts, slug(event.resultType));
    if (Number.isFinite(event.damage) && event.damage >= 0) {
      if (actorSide === 'self') selfDamage += event.damage;
      else if (actorSide === 'opponent') opponentDamage += event.damage;
    }
    if (Number.isFinite(event.heal) && event.heal >= 0) {
      if (actorSide === 'self') selfHealing += event.heal;
      else if (actorSide === 'opponent') opponentHealing += event.heal;
    }
    if (event.resultType === 'killed') killEvents++;
    if (type === 'revive' || event.resultType === 'revived') reviveEvents++;
    if (event.effectName === 'stun' && ['applied', 'refreshed'].includes(event.resultType)) stunApplicationEvents++;
  }
  features['history.distinct_action_count'] = history.available === true ? historyActionKeys.size : 0;
  features['history.actor_self.event_count'] = historyActorSideCounts.get('self') || 0;
  features['history.actor_opponent.event_count'] = historyActorSideCounts.get('opponent') || 0;
  features['history.actor_unknown.event_count'] = historyActorSideCounts.get('unknown') || 0;
  features['history.target_self.event_count'] = historyTargetSideCounts.get('self') || 0;
  features['history.target_opponent.event_count'] = historyTargetSideCounts.get('opponent') || 0;
  features['history.target_unknown.event_count'] = historyTargetSideCounts.get('unknown') || 0;
  features['history.damage_by_self_actor'] = selfDamage;
  features['history.damage_by_opponent_actor'] = opponentDamage;
  features['history.heal_by_self_actor'] = selfHealing;
  features['history.heal_by_opponent_actor'] = opponentHealing;
  features['history.kill_event_count'] = killEvents;
  features['history.revive_event_count'] = reviveEvents;
  features['history.stun_application_event_count'] = stunApplicationEvents;
  for (const [key, count] of historyTypeCounts) features[`history.type.${key}.count`] = count;
  for (const [key, count] of historySkillCounts) features[`history.skill.${key}.count`] = count;
  for (const [key, count] of historyEffectCounts) features[`history.effect.${key}.count`] = count;
  for (const [key, count] of historyResultCounts) features[`history.result.${key}.count`] = count;
  // Keep only the last eight event positions as explicit short-horizon sequence
  // indicators. The full bounded event list remains in the observation for a
  // sequence model; these keys help simple baselines inspect recency.
  historyEvents.slice(-8).forEach((event, index, recent) => {
    const position = 8 - recent.length + index + 1;
    features[`history.recent.${position}.type.${slug(event.type)}`] = 1;
    features[`history.recent.${position}.actor.${slug(event.actorSide)}`] = 1;
    features[`history.recent.${position}.target.${slug(event.targetSide)}`] = 1;
    if (typeof event.skillName === 'string' && event.skillName.trim()) {
      features[`history.recent.${position}.skill.${slug(event.skillName)}`] = 1;
    }
    if (typeof event.resultType === 'string' && event.resultType.trim()) {
      features[`history.recent.${position}.result.${slug(event.resultType)}`] = 1;
    }
  });
  if (history.available === true && history.asOf) {
    features['history.as_of.turn_no'] = history.asOf.turnNo;
    features['history.as_of.action_index'] = history.asOf.actionIndex;
    features['history.as_of.event_order'] = history.asOf.eventOrder;
    if (historyEvents.length) {
      const last = historyEvents[historyEvents.length - 1];
      features['history.last_event_turn_lag'] = Math.max(0, history.asOf.turnNo - last.turnNo);
      features['history.last_event_action_lag'] = history.asOf.turnNo === last.turnNo
        ? Math.max(0, history.asOf.actionIndex - last.actionIndex) : 0;
    } else {
      features['history.last_event_turn_lag'] = 0;
      features['history.last_event_action_lag'] = 0;
    }
  } else {
    features['history.as_of.turn_no'] = 0;
    features['history.as_of.action_index'] = 0;
    features['history.as_of.event_order'] = 0;
    features['history.last_event_turn_lag'] = 0;
    features['history.last_event_action_lag'] = 0;
  }
  return Object.freeze(features);
}

module.exports = { FEATURE_SCHEMA, VALUE_OBSERVATION_SCHEMA, PREVIOUS_VALUE_OBSERVATION_SCHEMA, LEGACY_VALUE_OBSERVATION_SCHEMA, buildStrategicValueFeatures };

