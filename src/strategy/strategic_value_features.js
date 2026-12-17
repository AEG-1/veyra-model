
'use strict';

function createSetFromIndexedArray(values) {
  const result = new Set();
  for (let index = 0; index < values.length; index += 1) result.add(values[index]);
  return result;
}

// Unweighted, public-only state features for a future trained outcome-value
// model. This module extracts measurements; it assigns no strategic weights,
// class priors, threat coefficients, or move preferences.

const VALUE_OBSERVATION_SCHEMA = 'veyra_public_state_value_observation_v3';
const PREVIOUS_VALUE_OBSERVATION_SCHEMA = 'veyra_public_state_value_observation_v2';
const LEGACY_VALUE_OBSERVATION_SCHEMA = 'veyra_public_state_value_observation_v1';
const FEATURE_SCHEMA = 'veyra_strategic_value_features_v4';

function finiteNonnegative(value, label, { optional = false } = {}) {
  if (value == null && optional) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new TypeError(`${label} must be a finite nonnegative number`);
  }
  return value;
}

function slug(value) {
  return String(value || 'unknown')
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase() || 'unknown';
}


const HISTORY_EVENT_TYPES = createSetFromIndexedArray([
  'attack', 'heal', 'status', 'passive', 'advanced_resource', 'advanced_effect',
  'support', 'revive', 'splash', 'equipment_passive', 'info', 'shield', 'turn', 'other'
]);
const HISTORY_RESULT_TYPES = createSetFromIndexedArray([
  'hit', 'critical', 'crit', 'miss', 'evade', 'evaded', 'blocked', 'killed',
  'healed', 'applied', 'refreshed', 'expired', 'resisted', 'skipped',
  'revived', 'redirected', 'reflected', 'other'
]);
const HISTORY_PHASES = createSetFromIndexedArray([
  'action', 'before_action', 'root_before_action', 'post_action', 'scheduled_decision',
  'scheduled_leaf', 'search_continuation', 'simulation', 'owner_start', 'owner_end',
  'owner_turn_start', 'owner_turn_end', 'owner_start_before_dot', 'round_start',
  'round_end', 'turn_start', 'turn_end', 'chaos_eruption', 'chaos_recovery', 'other'
]);

function validateProjectedHistory(history) {
  const allowedHistoryKeys = createSetFromIndexedArray([
    'available', 'complete', 'reason', 'truncated', 'suppliedEventCount',
    'windowEvents', 'asOf', 'events', 'cursorAligned'
  ]);
  const historyKeys = Object.keys(history);
  for (let keyIndex = 0; keyIndex < historyKeys.length; keyIndex += 1) {
    const key = historyKeys[keyIndex];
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
    const allowedEventKeys = createSetFromIndexedArray([
      'turnNo', 'actionIndex', 'eventOrder', 'type', 'actorSide', 'targetSide',
      'actorRef', 'targetRef', 'actorClass', 'targetClass', 'skillName', 'phase',
      'resultType', 'effectName', 'amount', 'damage', 'heal', 'stacks', 'turns'
    ]);
    const eventKeys = Object.keys(event);
    for (let keyIndex = 0; keyIndex < eventKeys.length; keyIndex += 1) {
      const key = eventKeys[keyIndex];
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
    const refSidePairs = [['actorRef', 'actorSide'], ['targetRef', 'targetSide']];
    for (let pairIndex = 0; pairIndex < refSidePairs.length; pairIndex += 1) {
      const pair = refSidePairs[pairIndex];
      const refField = pair[0];
      const sideField = pair[1];
      if (event[refField] != null) {
        if (typeof event[refField] !== 'string' || !/^(self|opponent):[1-9]\d*$/.test(event[refField])
            || event[refField].split(':')[0] !== event[sideField]) {
          throw new TypeError(`public value history event ${index} has an invalid ${refField}`);
        }
      }
    }
    if (event.phase != null && !HISTORY_PHASES.has(event.phase)) throw new TypeError(`public value history event ${index} has an invalid phase`);
    if (event.resultType != null && !HISTORY_RESULT_TYPES.has(event.resultType)) throw new TypeError(`public value history event ${index} has an invalid result type`);
    const publicEventTextFields = ['actorClass', 'targetClass', 'skillName'];
    for (let fieldIndex = 0; fieldIndex < publicEventTextFields.length; fieldIndex += 1) {
      const field = publicEventTextFields[fieldIndex];
      if (event[field] != null && (typeof event[field] !== 'string' || !event[field].trim() || event[field].length > 80)) {
        throw new TypeError(`public value history event ${index}.${field} is invalid`);
      }
    }
    if (event.effectName != null && (typeof event.effectName !== 'string' || !/^[a-z0-9_]{1,64}$/.test(event.effectName))) {
      throw new TypeError(`public value history event ${index}.effectName is invalid`);
    }
    const publicEventNumericFields = ['amount', 'damage', 'heal', 'stacks', 'turns'];
    for (let fieldIndex = 0; fieldIndex < publicEventNumericFields.length; fieldIndex += 1) {
      const field = publicEventNumericFields[fieldIndex];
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
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarizeSide(units, prefix) {
  const total = units.length;
  const alive = units.filter(unit => unit.alive);
  const hp = units.map(unit => unit.hpFraction);
  const aliveHp = alive.map(unit => unit.hpFraction);
  let minAliveHp = 0;
  let maxAliveHp = 0;
  if (aliveHp.length > 0) {
    minAliveHp = aliveHp[0];
    maxAliveHp = aliveHp[0];
    for (let aliveHpIndex = 1; aliveHpIndex < aliveHp.length; aliveHpIndex += 1) {
      const value = aliveHp[aliveHpIndex];
      if (value < minAliveHp) minAliveHp = value;
      if (value > maxAliveHp) maxAliveHp = value;
    }
  }
  const shields = units.map(unit => unit.shieldFraction);
  const resourceKnown = units.filter(unit => unit.resourceFraction != null);
  const tokensKnown = units.filter(unit => unit.tokens != null);
  const damageKnown = units.filter(unit => unit.damageDealt != null);
  const count = predicate => units.filter(predicate).length;
  const features = {
    [`${prefix}.roster_count`]: total,
    [`${prefix}.alive_count`]: alive.length,
    [`${prefix}.dead_count`]: total - alive.length,
    [`${prefix}.alive_fraction`]: total ? alive.length / total : 0,
    [`${prefix}.hp_fraction_sum`]: hp.reduce((sum, value) => sum + value, 0),
    [`${prefix}.hp_fraction_mean_all`]: total ? hp.reduce((sum, value) => sum + value, 0) / total : 0,
    [`${prefix}.hp_fraction_mean_alive`]: aliveHp.length ? aliveHp.reduce((sum, value) => sum + value, 0) / aliveHp.length : 0,
    [`${prefix}.hp_fraction_median_alive`]: median(aliveHp) ?? 0,
    [`${prefix}.hp_fraction_min_alive`]: minAliveHp,
    [`${prefix}.hp_fraction_max_alive`]: maxAliveHp,
    [`${prefix}.hp_le_10pct_count`]: count(unit => unit.alive && unit.hpFraction <= 0.10),
    [`${prefix}.hp_le_25pct_count`]: count(unit => unit.alive && unit.hpFraction <= 0.25),
    [`${prefix}.hp_le_50pct_count`]: count(unit => unit.alive && unit.hpFraction <= 0.50),
    [`${prefix}.shield_fraction_sum`]: shields.reduce((sum, value) => sum + value, 0),
    [`${prefix}.shielded_count`]: count(unit => unit.shieldFraction > 0),
    [`${prefix}.resource_known_count`]: resourceKnown.length,
    [`${prefix}.resource_fraction_sum`]: resourceKnown.reduce((sum, unit) => sum + unit.resourceFraction, 0),
    [`${prefix}.resource_fraction_mean`]: resourceKnown.length
      ? resourceKnown.reduce((sum, unit) => sum + unit.resourceFraction, 0) / resourceKnown.length : 0,
    [`${prefix}.tokens_known_count`]: tokensKnown.length,
    [`${prefix}.tokens_sum`]: tokensKnown.reduce((sum, unit) => sum + unit.tokens, 0),
    [`${prefix}.damage_dealt_known_count`]: damageKnown.length,
    [`${prefix}.damage_dealt_sum`]: damageKnown.reduce((sum, unit) => sum + unit.damageDealt, 0),
    [`${prefix}.damage_dealt_mean`]: damageKnown.length
      ? damageKnown.reduce((sum, unit) => sum + unit.damageDealt, 0) / damageKnown.length : 0,
    [`${prefix}.poison_turns_sum`]: units.reduce((sum, unit) => sum + unit.poisonTurns, 0),
    [`${prefix}.bleed_stack_turns_sum`]: units.reduce((sum, unit) => sum + unit.bleedStackTurns, 0),
    [`${prefix}.burn_turns_sum`]: units.reduce((sum, unit) => sum + unit.burnTurns, 0),
    [`${prefix}.stun_turns_sum`]: units.reduce((sum, unit) => sum + unit.stunTurns, 0),
    [`${prefix}.debuff_count_sum`]: units.reduce((sum, unit) => sum + unit.debuffCount, 0),
    [`${prefix}.frostfire_remaining_sum`]: units.reduce((sum, unit) => sum + unit.frostfireRemaining, 0),
    [`${prefix}.units_with_poison`]: count(unit => unit.poisonActive),
    [`${prefix}.units_with_bleed`]: count(unit => unit.bleedStackTurns > 0),
    [`${prefix}.units_with_burn`]: count(unit => unit.burnTurns > 0),
    [`${prefix}.units_with_stun`]: count(unit => unit.stunTurns > 0),
    [`${prefix}.units_with_debuffs`]: count(unit => unit.debuffCount > 0),
    [`${prefix}.units_with_frostfire`]: count(unit => unit.frostfireRemaining > 0)
  };

  const effectKinds = new Map();
  let genericEffectCount = 0;
  let genericEffectStacks = 0;
  let genericEffectTurns = 0;
  const classes = new Map();
  const roles = new Map();
  for (let unitIndex = 0; unitIndex < units.length; unitIndex += 1) {
    const unit = units[unitIndex];
    const effects = Array.isArray(unit.effects) ? unit.effects : [];
    for (let effectIndex = 0; effectIndex < effects.length; effectIndex += 1) {
      const effect = effects[effectIndex];
      const row = typeof effect === 'string' ? { kind: effect } : effect;
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      const kind = typeof row.kind === 'string' ? slug(row.kind) : 'unknown';
      const stacks = Number.isFinite(row.stacks) && row.stacks > 0 ? row.stacks : 0;
      const turns = Number.isFinite(row.turns) && row.turns > 0 ? row.turns : 0;
      genericEffectCount += 1;
      genericEffectStacks += stacks;
      genericEffectTurns += turns;
      const effectRow = effectKinds.get(kind) || { count: 0, stacks: 0, turns: 0 };
      effectRow.count += 1; effectRow.stacks += stacks; effectRow.turns += turns;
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
  features[`${prefix}.effect_count`] = genericEffectCount;
  features[`${prefix}.effect_stacks_sum`] = genericEffectStacks;
  features[`${prefix}.effect_turns_sum`] = genericEffectTurns;
  effectKinds.forEach((row, key) => {
    features[`${prefix}.effect.${key}.count`] = row.count;
    features[`${prefix}.effect.${key}.stacks`] = row.stacks;
    features[`${prefix}.effect.${key}.turns`] = row.turns;
  });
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
  if (!unit || typeof unit !== 'object' || typeof unit.side !== 'string' || typeof unit.alive !== 'boolean') {
    throw new TypeError(`observation.units[${index}] is malformed`);
  }
  const hp = finiteNonnegative(unit.hp, `observation.units[${index}].hp`);
  const maxHP = finiteNonnegative(unit.maxHP, `observation.units[${index}].maxHP`);
  const shield = finiteNonnegative(unit.shield ?? 0, `observation.units[${index}].shield`);
  if (maxHP <= 0 || hp > maxHP || unit.alive !== (hp > 0)) {
    throw new RangeError(`observation.units[${index}] has inconsistent HP/alive state`);
  }
  const resource = finiteNonnegative(unit.resource, `observation.units[${index}].resource`, { optional: true });
  const resourceMax = finiteNonnegative(unit.resourceMax, `observation.units[${index}].resourceMax`, { optional: true });
  if (resource != null && (resourceMax == null || resourceMax <= 0 || resource > resourceMax)) {
    throw new RangeError(`observation.units[${index}] has invalid resource state`);
  }
  const tokens = finiteNonnegative(unit.tokens, `observation.units[${index}].tokens`, { optional: true });
  const damageDealt = finiteNonnegative(unit.damageDealt, `observation.units[${index}].damageDealt`, { optional: true });
  const hasPoisonTurns = Object.prototype.hasOwnProperty.call(unit, 'poisonTurns');
  const hasPoisonedFlag = Object.prototype.hasOwnProperty.call(unit, 'poisoned');
  const turnsDescriptor = Object.getOwnPropertyDescriptor(unit, 'poisonTurns');
  const poisonedDescriptor = Object.getOwnPropertyDescriptor(unit, 'poisoned');
  if ((!turnsDescriptor && 'poisonTurns' in unit) || (turnsDescriptor
      && !Object.prototype.hasOwnProperty.call(turnsDescriptor, 'value'))
      || (!poisonedDescriptor && 'poisoned' in unit) || (poisonedDescriptor
        && !Object.prototype.hasOwnProperty.call(poisonedDescriptor, 'value'))) {
    const error = new TypeError(`observation.units[${index}] Poison state must use own data properties`);
    error.code = 'STRATEGIC_VALUE_POISON_STATE_INVALID';
    throw error;
  }
  const poisonTurns = finiteNonnegative(hasPoisonTurns ? turnsDescriptor.value : 0,
    `observation.units[${index}].poisonTurns`);
  if (hasPoisonTurns && !Number.isSafeInteger(poisonTurns)) {
    const error = new TypeError(`observation.units[${index}].poisonTurns must be a nonnegative integer`);
    error.code = 'STRATEGIC_VALUE_POISON_STATE_INVALID';
    throw error;
  }
  const poisoned = hasPoisonedFlag ? poisonedDescriptor.value : undefined;
  if (hasPoisonedFlag && typeof poisoned !== 'boolean') {
    const error = new TypeError(`observation.units[${index}].poisoned must be boolean`);
    error.code = 'STRATEGIC_VALUE_POISON_STATE_INVALID';
    throw error;
  }
  if (hasPoisonTurns && hasPoisonedFlag && ((poisonTurns > 0) !== poisoned)) {
    const error = new TypeError(`observation.units[${index}] Poison counter and boolean state disagree`);
    error.code = 'STRATEGIC_VALUE_POISON_STATE_CONFLICT';
    throw error;
  }
  const poisonActive = hasPoisonTurns ? poisonTurns > 0 : hasPoisonedFlag && poisoned;
  const bleedStacks = finiteNonnegative(unit.bleedStacks ?? 0, `observation.units[${index}].bleedStacks`);
  const bleedTurns = finiteNonnegative(unit.bleedTurns ?? 0, `observation.units[${index}].bleedTurns`);
  const burnTurns = finiteNonnegative(unit.burnTurns ?? 0, `observation.units[${index}].burnTurns`);
  const stunTurns = finiteNonnegative(unit.stunTurns ?? 0, `observation.units[${index}].stunTurns`);
  const debuffCount = finiteNonnegative(unit.debuffCount ?? 0, `observation.units[${index}].debuffCount`);
  const frostfireRemaining = finiteNonnegative(unit.frostfireRemaining ?? 0, `observation.units[${index}].frostfireRemaining`);
  const effects = unit.effects == null ? [] : unit.effects;
  if (!Array.isArray(effects)) throw new TypeError(`observation.units[${index}].effects must be an array`);
  return {
    side: unit.side,
    class: typeof unit.class === 'string' ? unit.class : 'unknown',
    role: typeof unit.role === 'string' ? unit.role : 'unknown',
    alive: unit.alive,
    hpFraction: hp / maxHP,
    shieldFraction: shield / maxHP,
    resourceFraction: resource == null ? null : resource / resourceMax,
    tokens,
    damageDealt,
    poisonTurns,
    poisonActive,
    bleedStackTurns: bleedStacks * bleedTurns,
    burnTurns,
    stunTurns,
    debuffCount,
    frostfireRemaining,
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
  const sides = createSetFromIndexedArray(normalized.map(unit => unit.side));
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
  for (let actionIndex = 0; actionIndex < actions.length; actionIndex += 1) {
    const action = actions[actionIndex];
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
    const perActionTargets = new Set();
    for (let targetIndex = 0; targetIndex < targets.length; targetIndex += 1) {
      const target = targets[targetIndex];
      if (target) perActionTargets.add(target);
    }
    if (action.target) perActionTargets.add(action.target);
    const count = perActionTargets.size;
    listedTargetCount += count;
    if (count > 1) multipleTargetActions++;
    let targetsSelf = false;
    let targetsOpponent = false;
    perActionTargets.forEach(target => {
      if (target.startsWith('self:')) targetsSelf = true;
      if (target.startsWith('opponent:')) targetsOpponent = true;
    });
    if (targetsSelf) actionsTargetingSelf++;
    if (targetsOpponent) actionsTargetingOpponent++;
    perActionTargets.forEach(target => eligibleTargets.add(target));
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
  skillCounts.forEach((count, skill) => { features[`decision.ability.${skill}.action_count`] = count; });
  kindCounts.forEach((count, kind) => { features[`decision.kind.${kind}.action_count`] = count; });
  modeCounts.forEach((count, mode) => { features[`decision.mode.${mode}.action_count`] = count; });
  variantCounts.forEach((count, variant) => { features[`decision.variant.${variant}.action_count`] = count; });
  for (let skillIndex = 0; skillIndex < observedKnownSkills.length; skillIndex += 1) {
    const skill = observedKnownSkills[skillIndex];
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
  for (let dynamicIndex = 0; dynamicIndex < selfDynamic.length; dynamicIndex += 1) {
    const key = selfDynamic[dynamicIndex];
    const suffix = key.slice('self.'.length);
    const otherKey = `opponent.${suffix}`;
    if (typeof features[otherKey] !== 'number') features[otherKey] = 0;
  }
  for (let dynamicIndex = 0; dynamicIndex < opponentDynamic.length; dynamicIndex += 1) {
    const key = opponentDynamic[dynamicIndex];
    const suffix = key.slice('opponent.'.length);
    const ownKey = `self.${suffix}`;
    if (typeof features[ownKey] !== 'number') features[ownKey] = 0;
  }
  const numericKeys = Object.keys(features).filter(key =>
    key.startsWith('self.') && typeof features[key] === 'number');
  for (let numericIndex = 0; numericIndex < numericKeys.length; numericIndex += 1) {
    const key = numericKeys[numericIndex];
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
  for (let eventIndex = 0; eventIndex < historyEvents.length; eventIndex += 1) {
    const event = historyEvents[eventIndex];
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
  historyTypeCounts.forEach((count, key) => { features[`history.type.${key}.count`] = count; });
  historySkillCounts.forEach((count, key) => { features[`history.skill.${key}.count`] = count; });
  historyEffectCounts.forEach((count, key) => { features[`history.effect.${key}.count`] = count; });
  historyResultCounts.forEach((count, key) => { features[`history.result.${key}.count`] = count; });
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

