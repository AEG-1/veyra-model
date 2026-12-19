
'use strict';

// Native V4 transition bridge for the strategic search. It uses the current
// combat kernel for attacks and insists on explicit token/resource ledgers.
// It deliberately does not import the legacy 2.9.21 damage or turn simulator.

const { resolveAttack, collectProcResolutionUncertainty, snapshotRiderOutcomes } = __require("src/core/engine.js");
const { RandomStream } = __require("src/core/random_triggers.js");
const { isDeepStrictEqual } = __require("src/core/deep_equal.js");
const {
  readAdvancedResource, applyResourceTransition, snapshotResourceTransition
} = __require("src/core/advanced_resource.js");
const { applySkillHeal, reviveUnit, partyArmorPenetration, validateOathShieldLayerState,
  validateManaShieldLayerState, validateDivineBarrierLayerState, validateRunicMomentumLayerState,
  validateRuneboundSlashLayerState, validateRunicSkillCoGrantBundleState,
  validateRadiantGuardShieldLayerState, validateSacredOathShieldLayerState, validateRadiantGuardSacredOathBundleState,
  inspectShieldLedger, validateAegisProtectionState, cloneAegisEngineOwnedCombatants,
  cloneNativeSnapshotCombatants, cloneCombatantsPreservingExistingOwnership, advanceAegisProtectionAction,
  advanceApplierAction, validateTauntState } = __require("src/core/effects.js");
const { getSkill, skillBook } = __require("src/core/skill_rules.js");
const NativeTokenTransitionContract = __require("src/core/native_token_transition_contract.js");
const { buildInterleavedTurnOrder, createInterleavedTurnProvider } = __require("src/core/turn_scheduler.js");

// Capture the WeakSet constructor, operations and Reflect.apply before
// any caller-owned Proxy can run reflection traps. Native action snapshots use
// these intrinsics throughout the recursive descriptor walk, so a nested trap
// cannot replace the active-set type or its methods between cycle detection,
// insertion and cleanup.
const NATIVE_SNAPSHOT_WEAKSET = WeakSet;
const NATIVE_SNAPSHOT_TYPE_ERROR = TypeError;
const NATIVE_SNAPSHOT_ERROR_CONSTRUCTOR = Error;
const NATIVE_SNAPSHOT_REFLECT_APPLY = Reflect.apply;
const NATIVE_SNAPSHOT_WEAKSET_HAS = NATIVE_SNAPSHOT_WEAKSET.prototype.has;
const NATIVE_SNAPSHOT_WEAKSET_ADD = NATIVE_SNAPSHOT_WEAKSET.prototype.add;
const NATIVE_SNAPSHOT_WEAKSET_DELETE = NATIVE_SNAPSHOT_WEAKSET.prototype.delete;
const NATIVE_SNAPSHOT_MAP = Map;
const NATIVE_SNAPSHOT_SET = Set;
const NATIVE_SNAPSHOT_MAP_HAS = NATIVE_SNAPSHOT_MAP.prototype.has;
const NATIVE_SNAPSHOT_MAP_GET = NATIVE_SNAPSHOT_MAP.prototype.get;
const NATIVE_SNAPSHOT_MAP_SET = NATIVE_SNAPSHOT_MAP.prototype.set;
const NATIVE_SNAPSHOT_SET_HAS = NATIVE_SNAPSHOT_SET.prototype.has;
const NATIVE_SNAPSHOT_SET_ADD = NATIVE_SNAPSHOT_SET.prototype.add;

 // Keep the Native input snapshot independent of mutable same-realm intrinsics.
 // Caller-owned Proxy reflection (ownKeys/getPrototypeOf/descriptor traps) may
 // replace ambient methods before the snapshot has finished reading the graph.
const NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const NATIVE_SNAPSHOT_OBJECT_CREATE = Object.create;
const NATIVE_SNAPSHOT_OBJECT_KEYS = Object.keys;
const NATIVE_SNAPSHOT_OBJECT_IS_FROZEN = Object.isFrozen;
const NATIVE_SNAPSHOT_OBJECT_CONSTRUCTOR = Object;
const NATIVE_SNAPSHOT_OBJECT_FREEZE = NATIVE_SNAPSHOT_OBJECT_CONSTRUCTOR.freeze;
const NATIVE_SNAPSHOT_NUMBER_IS_INTEGER = Number.isInteger;
// Native combatant/sidecar records remain null-prototype for the terminal
// own-data boundary. Resolver action payloads separately match structuredClone's
// ordinary plain-record shape so existing custom resolvers retain their API.
const NATIVE_SNAPSHOT_SAFE_RECORD_PROTOTYPE = null;
const NATIVE_SNAPSHOT_OBJECT_PROTOTYPE = Object.prototype;
const NATIVE_SNAPSHOT_ACTION_RECORD_PROTOTYPE = NATIVE_SNAPSHOT_OBJECT_PROTOTYPE;
const NATIVE_SNAPSHOT_OBJECT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const NATIVE_SNAPSHOT_REFLECT_OWN_KEYS = Reflect.ownKeys;
const NATIVE_SNAPSHOT_ARRAY = Array;
const NATIVE_SNAPSHOT_ARRAY_IS_ARRAY = Array.isArray;
const NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const NATIVE_SNAPSHOT_NUMBER_IS_FINITE = Number.isFinite;
const NATIVE_SNAPSHOT_OBJECT_IS = Object.is;
const NATIVE_TOKEN_SETTLEMENT_EVENT_SCHEMA = 'veyra.native_token_settlement.v2';
const NATIVE_TOKEN_SETTLEMENT_SOURCE_BINDING_SCHEMA = 'veyra.native_token_settlement_source_binding.v1';
const NATIVE_SNAPSHOT_REFLECT_SET = Reflect.set;
const NATIVE_SNAPSHOT_REFLECT_DEFINE_PROPERTY = Reflect.defineProperty;
const NATIVE_SNAPSHOT_REFLECT_DELETE_PROPERTY = Reflect.deleteProperty;
const NATIVE_SNAPSHOT_NUMBER = Number;
const NATIVE_SNAPSHOT_REGEXP_TEST = RegExp.prototype.test;
const NATIVE_SNAPSHOT_STRING_TRIM = String.prototype.trim;
const NATIVE_SNAPSHOT_ARRAY_INDEX_PATTERN = /^(0|[1-9][0-9]*)$/;

function nativeSnapshotMapHas(map, key) {
  return NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_MAP_HAS, map, [key]);
}

function nativeSnapshotMapGet(map, key) {
  return NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_MAP_GET, map, [key]);
}

function nativeSnapshotMapSet(map, key, value) {
  return NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_MAP_SET, map, [key, value]);
}

function nativeSnapshotSetHas(set, value) {
  return NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_SET_HAS, set, [value]);
}

function nativeSnapshotSetAdd(set, value) {
  return NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_SET_ADD, set, [value]);
}

function nativeSnapshotWeakSetHas(set, value) {
  return NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_WEAKSET_HAS, set, [value]);
}

function nativeSnapshotWeakSetAdd(set, value) {
  return NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_WEAKSET_ADD, set, [value]);
}

function nativeSnapshotHasOwn(value, key) {
  return NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_OBJECT_HAS_OWN_PROPERTY, value, [key]);
}

function nativeSnapshotIsArrayIndex(value) {
  return NATIVE_SNAPSHOT_REFLECT_APPLY(
    NATIVE_SNAPSHOT_REGEXP_TEST, NATIVE_SNAPSHOT_ARRAY_INDEX_PATTERN, [value]
  );
}

function nativeSnapshotArrayIncludes(values, expected) {
  if (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(values)) return false;
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === expected) return true;
  }
  return false;
}

function nativeSnapshotClassesForSkill(skillName) {
  const kits = skillBook().kits || {};
  const classNames = NATIVE_SNAPSHOT_OBJECT_KEYS(kits);
  const allowed = [];
  for (let classIndex = 0; classIndex < classNames.length; classIndex += 1) {
    const className = classNames[classIndex];
    const skills = kits[className];
    if (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(skills)) continue;
    let supported = false;
    for (let skillIndex = 0; skillIndex < skills.length; skillIndex += 1) {
      if (skills[skillIndex] === skillName) {
        supported = true;
        break;
      }
    }
    if (supported) nativeSnapshotAppendArrayValue(allowed, className);
  }
  return allowed;
}



const REQUIRED_NATIVE_STAT_FIELDS = Object.freeze([
  'attackCore', 'attackEquipment', 'petAttackContribution',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw'
]);
const REQUIRED_NATIVE_ATTACKER_STAT_FIELDS = Object.freeze([
  'attackCore', 'attackEquipment', 'petAttackContribution',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw'
]);
const REQUIRED_NATIVE_DEFENDER_STAT_FIELDS = Object.freeze([
  'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw'
]);

/**
 * Validate only the channels consumed in this exchange role.
 *
 * A target supplies defense channels and shield/retaliation state; its own
 * attack channels and attacker-owned Chaos counter are not read by this
 * exchange. They remain mandatory when that unit later acts as the attacker.
 * The default `both` role preserves the older strict public contract.
 */
function validateNativeCombatant(unit, label, { role = 'both' } = {}) {
  if (!nativeSnapshotArrayIncludes(['attacker', 'defender', 'both'], role)) {
    throw new TypeError(`unsupported native combatant validation role: ${role}`);
  }
  if (!unit || typeof unit !== 'object' || NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(unit)) throw new TypeError(`${label} must be a combatant object`);
  if (typeof unit.class !== 'string' || !unit.class.trim()) {
    throw nativeErrorWithOwnData('STRATEGY_COMBAT_CLASS_MISSING',
      `${label} requires an explicit class for class-specific attack and bar rules`);
  }
  if (role !== 'defender' && (!nativeSnapshotHasOwn(unit, 'chaosMarks')
      || typeof unit.chaosMarks !== 'number' || !NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(unit.chaosMarks)
      || unit.chaosMarks < 0)) {
    throw nativeErrorWithOwnData(
      'STRATEGY_CHAOS_MARK_STATE_INVALID',
      `${label}.chaosMarks must be an explicit nonnegative safe integer`,
      { unitId: unit.id == null ? null : String(unit.id), value: unit.chaosMarks },
      NATIVE_SNAPSHOT_TYPE_ERROR
    );
  }
  const requiredStatFields = role === 'defender'
    ? REQUIRED_NATIVE_DEFENDER_STAT_FIELDS
    : REQUIRED_NATIVE_ATTACKER_STAT_FIELDS;
  const missing = [];
  for (let index = 0; index < requiredStatFields.length; index += 1) {
    const key = requiredStatFields[index];
    if (!nativeSnapshotHasOwn(unit, key)
        || typeof unit[key] !== 'number'
        || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(unit[key])
        || unit[key] < 0) {
      nativeSnapshotAppendArrayValue(missing, key);
    }
  }
  if (missing.length) {
    throw nativeErrorWithOwnData(
      'STRATEGY_COMBAT_INPUT_MISSING',
      `${label} missing explicit nonnegative combat stat channels: ${missing.join(', ')}`,
      { missingFields: missing }
    );
  }
  if (typeof unit.maxHP !== 'number' || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(unit.maxHP) || unit.maxHP <= 0
      || typeof unit.hp !== 'number' || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(unit.hp) || unit.hp < 0 || unit.hp > unit.maxHP) {
    throw nativeErrorWithOwnData(
      'STRATEGY_COMBAT_HP_INPUT_INVALID',
      `${label} requires explicit valid hp/maxHP state`
    );
  }
  const shieldFields = ['shield', 'reviveShieldAmount', 'reviveShieldTurns', 'oathShieldLayer', 'manaShieldLayer', 'manaShieldTurns', 'divineBarrierLayer', 'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle', 'radiantGuardShieldLayer', 'sacredOathShieldLayer', 'radiantGuardSacredOathBundle'];
  for (let shieldIndex = 0; shieldIndex < shieldFields.length; shieldIndex += 1) {
    const field = shieldFields[shieldIndex];
    if (!nativeSnapshotHasOwn(unit, field)) {
      throw nativeErrorWithOwnData(
        'STRATEGY_COMBAT_SHIELD_INPUT_MISSING',
        `${label} requires explicit ${field} shield state`,
        { unitId: unit.id, field }
      );
    }
  }
  if (typeof unit.shield !== 'number' || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
      || typeof unit.reviveShieldAmount !== 'number' || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(unit.reviveShieldAmount) || unit.reviveShieldAmount < 0
      || !NATIVE_SNAPSHOT_NUMBER_IS_INTEGER(unit.reviveShieldTurns) || unit.reviveShieldTurns < 0) {
    throw nativeErrorWithOwnData(
      'STRATEGY_COMBAT_SHIELD_INPUT_INVALID',
      `${label} requires valid aggregate and Revive shield values`,
      { unitId: unit.id }
    );
  }
  validateAegisProtectionState(unit);
  validateOathShieldLayerState(unit, { allowAbsent: false });
  validateManaShieldLayerState(unit, { allowAbsent: false });
  validateDivineBarrierLayerState(unit, { allowAbsent: false });
  validateRunicMomentumLayerState(unit, { allowAbsent: false });
  validateRuneboundSlashLayerState(unit, { allowAbsent: false });
  validateRunicSkillCoGrantBundleState(unit, { allowAbsent: false });
  validateRadiantGuardShieldLayerState(unit, { allowAbsent: false });
  validateSacredOathShieldLayerState(unit, { allowAbsent: false });
  validateRadiantGuardSacredOathBundleState(unit, { allowAbsent: false });
  try {
    inspectShieldLedger(unit);
  } catch (error) {
    throw nativeErrorWithOwnData(
      'STRATEGY_COMBAT_SHIELD_INPUT_INVALID',
      `${label} has invalid canonical shield ledger state: ${error.message}`,
      { unitId: unit.id, field: error.field || 'shieldLedger', causeCode: error.code || null }
    );
  }
  if (role !== 'defender' && unit.critChance != null && Number(unit.critChance) > 0
      && (typeof unit.critMultiplier !== 'number' || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(unit.critMultiplier))) {
    throw nativeErrorWithOwnData(
      'STRATEGY_CRIT_MULTIPLIER_MISSING',
      `${label} has a positive crit chance but no explicit critMultiplier`,
      { unitId: unit.id }
    );
  }
  if (role !== 'attacker' && unit.retaliationCritChance != null && Number(unit.retaliationCritChance) > 0
      && (typeof unit.retaliationCritMultiplier !== 'number' || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(unit.retaliationCritMultiplier))) {
    throw nativeErrorWithOwnData(
      'STRATEGY_RETALIATION_CRIT_MULTIPLIER_MISSING',
      `${label} has a positive retaliation crit chance but no explicit retaliationCritMultiplier`
    );
  }
  return unit;
}

function byId(roster, id, label) {
  const key = String(id);
  for (let index = 0; index < roster.length; index += 1) {
    const unit = roster[index];
    if (unit && String(unit.id) === key) return unit;
  }
  throw new RangeError(`${label} ${key} is not in the supplied roster`);
}

function nativeSnapshotWriteArrayIndex(array, index, value) {
  NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(array, String(index), {
    value, writable: true, enumerable: true, configurable: true
  });
  return value;
}

function nativeSnapshotAppendArrayValue(array, value) {
  nativeSnapshotWriteArrayIndex(array, array.length, value);
  return array;
}

function nativeSnapshotCopyArrayValues(values) {
  const copy = new NATIVE_SNAPSHOT_ARRAY(values.length);
  for (let index = 0; index < values.length; index += 1) {
    nativeSnapshotWriteArrayIndex(copy, index, values[index]);
  }
  return copy;
}

function capturedHealResolver({ state, action, actor, target }) {
  if (!target) throw new TypeError('Heal requires targetId');
  const skill = getSkill('Heal');
  if (action.skill?.name !== 'Heal' || action.skill?.kind !== skill.kind
      || action.skill?.cost !== skill.cost || action.skill?.ultimate !== skill.ultimate) {
    throw nativeErrorWithOwnData(
      'STRATEGY_HEAL_SKILL_DEFINITION_MISMATCH',
      'Native Heal resolver requires canonical Heal name, kind, numeric cost and explicit ultimate flag'
    );
  }
  const allowedClasses = nativeSnapshotClassesForSkill('Heal');
  if (!nativeSnapshotArrayIncludes(allowedClasses, actor.class)) {
    throw nativeErrorWithOwnData(
      'STRATEGY_HEAL_CLASS_NOT_VALIDATED',
      `Heal is not in the canonical ${actor.class} class kit`,
      { allowedClasses }
    );
  }
  if (String(target.side) !== String(actor.side)) throw new TypeError('Heal target must be an ally');
  if (action.targetIds != null && (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(action.targetIds) || action.targetIds.length > 0)) {
    throw nativeErrorWithOwnData(
      'STRATEGY_HEAL_TARGET_SPEC_INVALID',
      'Heal requires exactly one targetId and an empty targetIds list'
    );
  }
  const canonicalCost = skillBook().skills?.Heal?.cost;
  if (canonicalCost !== 5 || skill.cost !== canonicalCost) {
    throw nativeErrorWithOwnData(
      'STRATEGY_HEAL_COST_RULE_INVALID',
      'Heal fixed five-token cost is missing or inconsistent in data/skill_book.json'
    );
  }
  if (action.tokenTransition?.cost !== canonicalCost) {
    throw nativeErrorWithOwnData(
      'STRATEGY_HEAL_TOKEN_COST_MISMATCH',
      `Heal requires canonical skill-book token cost ${canonicalCost}`,
      { expectedCost: canonicalCost, actualCost: action.tokenTransition?.cost ?? null }
    );
  }
  if (action.resourceTransition !== null) {
    throw nativeErrorWithOwnData(
      'STRATEGY_HEAL_RESOURCE_TRANSITION_UNSUPPORTED',
      'Heal has no captured advanced-resource transition; resourceTransition must be explicitly null'
    );
  }
  const canonicalRate = skill.healRate;
  if (!(canonicalRate > 0) || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(canonicalRate)) {
    throw new Error('captured Heal rate is unavailable in the V4 skill rules');
  }
  if (action.skill.healRate != null && Number(action.skill.healRate) !== canonicalRate) {
    throw nativeErrorWithOwnData(
      'STRATEGY_HEAL_RATE_MISMATCH',
      `Heal rate ${action.skill.healRate} does not match captured V4 rate ${canonicalRate}`
    );
  }
  // The capture-backed 5% base is not the whole formula. Actual/raw ratios
  // vary by combatant and state, so require the caller's complete modifier
  // calculation instead of assuming a neutral multiplier.
  if (typeof action.healMultiplier !== 'number' || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(action.healMultiplier)
      || action.healMultiplier <= 0 || action.healMultiplierComplete !== true
      || action.healMultiplierStage !== 'pre_poison') {
    throw nativeErrorWithOwnData(
      'STRATEGY_HEAL_MULTIPLIER_INCOMPLETE',
      'Heal action requires a complete state-derived pre_poison healMultiplier; refusing to assume 1.0'
    );
  }
  const heal = applySkillHeal(target, {
    rate: canonicalRate,
    healMultiplier: action.healMultiplier,
    healMultiplierComplete: true,
    healMultiplierStage: action.healMultiplierStage,
    source: 'Heal'
  });
  if (heal.ignored) throw new RangeError('Heal cannot target a defeated unit');
  return { afterState: state, uncertainty: [], heal, mutations: [{ unitId: target.id, fields: ['hp'] }] };
}

function capturedReviveResolver({ state, action, actor, target }) {
  if (!target) throw new TypeError('Revive requires one targetId');
  if (String(target.id) === String(actor.id)) {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_SELF_TARGET_INVALID',
      'Revive cannot target its living caster');
  }
  if (String(target.side) !== String(actor.side)) {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_TARGET_NOT_ALLY',
      'Revive target must be on the actor\'s side');
  }
  if (target.alive === true || Number(target.hp) > 0) {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_TARGET_NOT_DEAD',
      'Revive target must be defeated');
  }
  const allowedClasses = nativeSnapshotClassesForSkill('Revive');
  if (!nativeSnapshotArrayIncludes(allowedClasses, actor.class)) {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_CLASS_NOT_VALIDATED',
      `Revive is not in the canonical ${actor.class} class kit`, { allowedClasses });
  }
  if (action.resourceTransition !== null) {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_RESOURCE_TRANSITION_UNSUPPORTED',
      'Revive has no captured advanced-resource transition; resourceTransition must be explicitly null');
  }
  if (action.expiryClock !== 'recipient_owner_turn') {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_EXPIRY_CLOCK_UNDECLARED',
      'Revive requires an explicit recipient_owner_turn shield-expiry contract');
  }
  if (action.hpRate != null && Number(action.hpRate) !== 0.10) {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_HP_RATE_MISMATCH',
      `Revive HP rate ${action.hpRate} does not match captured 0.10`);
  }
  if (action.shieldRate != null && Number(action.shieldRate) !== 0.10) {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_SHIELD_RATE_MISMATCH',
      `Revive shield rate ${action.shieldRate} does not match captured 0.10`);
  }
  if (action.durationFullTurns != null && Number(action.durationFullTurns) !== 1) {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_SHIELD_DURATION_MISMATCH',
      `Revive shield duration ${action.durationFullTurns} does not match captured one full turn`);
  }
  const cost = getSkill('Revive').cost;
  if (cost !== 10 || action.tokenTransition?.cost !== cost) {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_TOKEN_COST_MISMATCH',
      `Revive requires captured effective token cost ${cost}`,
      { expectedCost: cost, actualCost: action.tokenTransition?.cost });
  }
  const revived = reviveUnit(target, { hpRate: 0.10, shieldRate: 0.10, source: 'Revive' });
  if (!revived.revived) {
    throw nativeErrorWithOwnData('STRATEGY_REVIVE_FAILED',
      `Revive did not restore target ${target.id}: ${revived.reason || 'unknown reason'}`);
  }
  return {
    afterState: state,
    uncertainty: [],
    revive: { ...revived, actorId: String(actor.id), targetId: String(target.id), expiryClock: 'recipient_owner_turn' },
    mutations: [{ unitId: target.id, fields: [
      'hp', 'shield', 'alive', 'reviveShieldAmount', 'reviveShieldTurns'
    ] }]
  };
}

function capturedSanctifiedBreachResolver({ state, action, actor }) {
  const skill = getSkill('Sanctified Breach');
  if (action.skill?.kind !== 'support') {
    throw nativeErrorWithOwnData('STRATEGY_SANCTIFIED_BREACH_KIND_MISMATCH',
      'Sanctified Breach must be declared as a support action');
  }
  const kits = skillBook().kits || {};
  const kitNames = NATIVE_SNAPSHOT_OBJECT_KEYS(kits);
  const allowedClasses = [];
  for (let kitIndex = 0; kitIndex < kitNames.length; kitIndex += 1) {
    const className = kitNames[kitIndex];
    const skills = kits[className];
    if (nativeSnapshotArrayIncludes(skills, 'Sanctified Breach')) {
      nativeSnapshotAppendArrayValue(allowedClasses, className);
    }
  }
  if (!nativeSnapshotArrayIncludes(allowedClasses, actor.class)) {
    throw nativeErrorWithOwnData('STRATEGY_SKILL_NOT_IN_CLASS_KIT',
      `Sanctified Breach is not in the ${actor.class} class kit`, { allowedClasses });
  }
  if (action.expiryClock !== 'recipient_owner_turn') {
    throw nativeErrorWithOwnData('STRATEGY_SANCTIFIED_BREACH_EXPIRY_CLOCK_UNDECLARED',
      'Sanctified Breach requires an explicit recipient_owner_turn expiryClock');
  }
  if (action.buffRate != null && Number(action.buffRate) !== 0.10) {
    throw nativeErrorWithOwnData('STRATEGY_SANCTIFIED_BREACH_RATE_MISMATCH',
      `Sanctified Breach buffRate ${action.buffRate} does not match captured 0.10`);
  }
  if (action.durationFullTurns != null && Number(action.durationFullTurns) !== 1) {
    throw nativeErrorWithOwnData('STRATEGY_SANCTIFIED_BREACH_DURATION_MISMATCH',
      `Sanctified Breach duration ${action.durationFullTurns} does not match captured one full turn`);
  }
  if (!NATIVE_SNAPSHOT_NUMBER_IS_FINITE(Number(skill.cost)) || Number(skill.cost) !== 3) {
    throw new Error('Sanctified Breach canonical token cost is unavailable or changed');
  }
  if (typeof action.tokenTransition?.cost !== 'number' || action.tokenTransition.cost !== skill.cost) {
    throw nativeErrorWithOwnData('STRATEGY_SANCTIFIED_BREACH_TOKEN_COST_MISMATCH',
      `Sanctified Breach requires the captured effective token cost ${skill.cost}`);
  }
  const recipients = [];
  let casterIsLivingRecipient = false;
  for (let index = 0; index < state.length; index += 1) {
    const unit = state[index];
    if (String(unit.side) === String(actor.side) && unit.alive === true && Number(unit.hp) > 0) {
      nativeSnapshotAppendArrayValue(recipients, unit);
      if (String(unit.id) === String(actor.id)) casterIsLivingRecipient = true;
    }
  }
  if (!casterIsLivingRecipient) {
    throw nativeErrorWithOwnData('STRATEGY_SANCTIFIED_BREACH_CASTER_NOT_LIVING',
      'Sanctified Breach caster must be among the living party recipients');
  }
  if (recipients.length < 1 || recipients.length > 5) {
    throw nativeErrorWithOwnData('STRATEGY_SANCTIFIED_BREACH_PARTY_SIZE_INVALID',
      `Sanctified Breach found ${recipients.length} living same-side recipients; expected 1–5`);
  }
  if (!NATIVE_SNAPSHOT_NUMBER_IS_INTEGER(action.targetCount) || action.targetCount !== recipients.length) {
    throw nativeErrorWithOwnData('STRATEGY_SANCTIFIED_BREACH_TARGET_COUNT_MISMATCH',
      `Sanctified Breach targetCount must equal the ${recipients.length} living same-side recipients`,
      { expected: recipients.length, actual: action.targetCount });
  }
  const applied = partyArmorPenetration(recipients, 0.10, 1, { appliedById: actor.id });
  return {
    afterState: state,
    uncertainty: [],
    mutations: (() => {
      const mutations = [];
      for (let index = 0; index < applied.targets.length; index += 1) {
        nativeSnapshotAppendArrayValue(mutations, {
          unitId: applied.targets[index],
          fields: ['armorPenBuff', 'partyArmorPenBuff', 'partyArmorPenTurns',
            'partyArmorPenApplierId', 'partyArmorPenSkipNextOwnerEnd']
        });
      }
      return mutations;
    })(),
    supportEffect: {
      effect: 'party_armor_penetration',
      skill: 'Sanctified Breach',
      buffRate: 0.10,
      durationFullTurns: 1,
      recipientIds: (() => {
      const recipientIds = [];
      for (let index = 0; index < applied.targets.length; index += 1) {
        nativeSnapshotAppendArrayValue(recipientIds, String(applied.targets[index]));
      }
      return recipientIds;
    })(),
      appliedById: String(actor.id),
      expiryClock: applied.expiryClock
    }
  };
}

const IMMUTABLE_RESOLVER_FIELDS = new NATIVE_SNAPSHOT_SET();
const IMMUTABLE_RESOLVER_FIELD_VALUES = [
  'id', 'side', 'class', 'maxHP', 'tokens', 'tokensMax',
  'resource', 'advancedResource', 'advanced_resource',
  'resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max'
];
for (let fieldIndex = 0; fieldIndex < IMMUTABLE_RESOLVER_FIELD_VALUES.length; fieldIndex += 1) {
  nativeSnapshotSetAdd(IMMUTABLE_RESOLVER_FIELDS, IMMUTABLE_RESOLVER_FIELD_VALUES[fieldIndex]);
}

const NATIVE_SNAPSHOT_ERROR_DETAIL_FIELDS = [
  'unitId', 'value', 'missingFields', 'field', 'reason', 'expected', 'actual',
  'expectedCost', 'actualCost', 'allowedClasses', 'causeCode', 'cause'
];

function nativeErrorWithOwnData(code, message, details = null,
  ErrorConstructor = NATIVE_SNAPSHOT_ERROR_CONSTRUCTOR) {
  const error = new ErrorConstructor(message);
  // Caller-owned action/resolver Proxy callbacks may install setters on
  // Error.prototype before a later token failure is constructed. Publish the
  // typed code and diagnostic fields as own data so reporting the rejection
  // cannot dispatch into caller-controlled inherited setters.
  NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: code, writable: true, enumerable: true, configurable: true
  });
  if (details && typeof details === 'object') {
    for (let index = 0; index < NATIVE_SNAPSHOT_ERROR_DETAIL_FIELDS.length; index += 1) {
      const field = NATIVE_SNAPSHOT_ERROR_DETAIL_FIELDS[index];
      const descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(details, field);
      if (!descriptor || !nativeSnapshotHasOwn(descriptor, 'value')
          || descriptor.enumerable !== true) continue;
      NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(error, field, {
        value: descriptor.value, writable: true, enumerable: true, configurable: true
      });
    }
  }
  return error;
}

function tokenLedgerError(code, field, reason, cause = null) {
  const error = new NATIVE_SNAPSHOT_TYPE_ERROR(
    `Native token ledger ${field} failed its ${reason} contract`
  );
  // Token-settlement failures can occur after resolver-owned Proxy reflection.
  // Keep the typed failure stable even when a same-realm Error.prototype
  // setter was installed by that caller-controlled descriptor trap.
  NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: code, writable: true, enumerable: true, configurable: true
  });
  NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(error, 'field', {
    value: field, writable: true, enumerable: true, configurable: true
  });
  NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(error, 'reason', {
    value: reason, writable: true, enumerable: true, configurable: true
  });
  if (cause) {
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(error, 'cause', {
      value: cause, writable: true, enumerable: true, configurable: true
    });
  }
  return error;
}

function readTokenLedgerDescriptor(unit, field, {
  required = true, writable = false, code = 'STRATEGY_TOKEN_LEDGER_STATE_INVALID'
} = {}) {
  let descriptor;
  try {
    descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
  } catch (error) {
    throw tokenLedgerError(code, field, 'reflection_failed', error);
  }
  if (!descriptor) {
    if (required) throw tokenLedgerError(code, field, 'missing_own_data');
    return null;
  }
  if (!nativeSnapshotHasOwn(descriptor, 'value')) {
    throw tokenLedgerError(code, field, 'accessor');
  }
  if (writable && descriptor.writable !== true) {
    throw tokenLedgerError(code, field, 'not_writable');
  }
  return descriptor;
}

function sameTokenLedgerDescriptor(actual, expected) {
  if (actual == null || expected == null) return actual === expected;
  const keys = ['value', 'writable', 'enumerable', 'configurable'];
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (!nativeSnapshotHasOwn(actual, key)
        || !nativeSnapshotHasOwn(expected, key)
        || !NATIVE_SNAPSHOT_OBJECT_IS(actual[key], expected[key])) return false;
  }
  return true;
}

function sameTokenLedgerDescriptorFlags(actual, expected) {
  if (actual == null || expected == null) return actual === expected;
  const keys = ['writable', 'enumerable', 'configurable'];
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    if (!nativeSnapshotHasOwn(actual, key)
        || !nativeSnapshotHasOwn(expected, key)
        || !NATIVE_SNAPSHOT_OBJECT_IS(actual[key], expected[key])) return false;
  }
  return true;
}

function resourceSignature(unit, label) {
  const state = readAdvancedResource(unit);
  return { value: state.value, max: state.max };
}

function mergeUniqueArrayValues(first, second) {
  const unique = [];
  const inputs = [first, second];
  for (let inputIndex = 0; inputIndex < inputs.length; inputIndex += 1) {
    const values = inputs[inputIndex];
    if (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(values)) continue;
    for (let valueIndex = 0; valueIndex < values.length; valueIndex += 1) {
      const value = values[valueIndex];
      let found = false;
      for (let existingIndex = 0; existingIndex < unique.length; existingIndex += 1) {
        if (unique[existingIndex] === value) { found = true; break; }
      }
      if (!found) nativeSnapshotAppendArrayValue(unique, value);
    }
  }
  return unique;
}

/**
 * Verify a non-attack resolver's declared mutation surface before the bridge
 * applies its resource/token settlement. This prevents custom support resolvers
 * from silently editing unrelated units or action ledgers.
 */
function validateResolverMutation(beforeRoster, afterRoster, output, action, token) {
  if (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(afterRoster)) {
    throw new TypeError(`resolver for ${action.skill.name} must return an afterState roster array`);
  }
  if (afterRoster.length !== beforeRoster.length) {
    throw nativeErrorWithOwnData(
      'STRATEGY_RESOLVER_ROSTER_IDENTITY_CHANGED',
      `resolver for ${action.skill.name} changed roster size from ${beforeRoster.length} to ${afterRoster.length}`
    );
  }
  if (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(output.mutations)) {
    throw nativeErrorWithOwnData(
      'STRATEGY_RESOLVER_MUTATION_MANIFEST_MISSING',
      `resolver for ${action.skill.name} must return an explicit mutations manifest`
    );
  }

  const beforeById = new NATIVE_SNAPSHOT_MAP();
  const afterById = new NATIVE_SNAPSHOT_MAP();
  const beforeIds = [];
  for (let index = 0; index < beforeRoster.length; index += 1) {
    const unit = beforeRoster[index];
    if (!unit || typeof unit !== 'object' || unit.id == null) throw new TypeError(`pre-resolver roster unit ${index} requires id`);
    const key = String(unit.id);
    if (nativeSnapshotMapHas(beforeById, key)) throw new TypeError(`duplicate pre-resolver combatant id ${key}`);
    nativeSnapshotMapSet(beforeById, key, unit);
    nativeSnapshotAppendArrayValue(beforeIds, key);
  }
  for (let index = 0; index < afterRoster.length; index += 1) {
    const unit = afterRoster[index];
    if (!unit || typeof unit !== 'object' || unit.id == null) throw new TypeError(`post-resolver roster unit ${index} requires id`);
    const key = String(unit.id);
    if (nativeSnapshotMapHas(afterById, key)) throw new TypeError(`duplicate post-resolver combatant id ${key}`);
    nativeSnapshotMapSet(afterById, key, unit);
  }
  let identityMismatch = beforeById.size !== afterById.size;
  for (let index = 0; index < beforeIds.length && !identityMismatch; index += 1) {
    if (!nativeSnapshotMapHas(afterById, beforeIds[index])) identityMismatch = true;
  }
  if (identityMismatch) {
    throw nativeErrorWithOwnData(
      'STRATEGY_RESOLVER_ROSTER_IDENTITY_CHANGED',
      `resolver for ${action.skill.name} changed the roster identity set`
    );
  }

  const allowed = new NATIVE_SNAPSHOT_MAP();
  for (let mutationIndex = 0; mutationIndex < output.mutations.length; mutationIndex += 1) {
    const row = output.mutations[mutationIndex];
    if (!row || typeof row !== 'object' || row.unitId == null || !NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(row.fields) || row.fields.length === 0) {
      throw new TypeError(`resolver mutation entries require unitId and non-empty fields`);
    }
    const id = String(row.unitId);
    if (!nativeSnapshotMapHas(beforeById, id)) throw new TypeError(`resolver mutation references unknown combatant ${id}`);
    if (nativeSnapshotMapHas(allowed, id)) throw new TypeError(`resolver mutation manifest repeats combatant ${id}`);
    const fields = new NATIVE_SNAPSHOT_SET();
    for (let fieldIndex = 0; fieldIndex < row.fields.length; fieldIndex += 1) {
      const field = row.fields[fieldIndex];
      if (typeof field !== 'string' || !field.trim()) throw new TypeError(`resolver mutation for ${id} contains an invalid field`);
      if (nativeSnapshotSetHas(IMMUTABLE_RESOLVER_FIELDS, field)) {
        throw nativeErrorWithOwnData(
          'STRATEGY_RESOLVER_PROTECTED_FIELD_MUTATION',
          `resolver for ${action.skill.name} cannot mutate bridge-managed/identity field ${field}`,
          { unitId: id, field }
        );
      }
      if (nativeSnapshotSetHas(fields, field)) throw new TypeError(`resolver mutation repeats ${id}.${field}`);
      nativeSnapshotSetAdd(fields, field);
    }
    nativeSnapshotMapSet(allowed, id, fields);
  }

  const tokenLedgerSnapshotsById = new NATIVE_SNAPSHOT_MAP();
  for (let beforeIndex = 0; beforeIndex < beforeIds.length; beforeIndex += 1) {
    const id = beforeIds[beforeIndex];
    const before = nativeSnapshotMapGet(beforeById, id);
    const after = nativeSnapshotMapGet(afterById, id);
    const immutableFields = ['side', 'class', 'maxHP'];
    for (let immutableIndex = 0; immutableIndex < immutableFields.length; immutableIndex += 1) {
      const field = immutableFields[immutableIndex];
      if (!isDeepStrictEqual(before[field], after[field])) {
        throw nativeErrorWithOwnData(
          'STRATEGY_RESOLVER_IDENTITY_FIELD_CHANGED',
          `resolver for ${action.skill.name} changed immutable ${field} on ${id}`,
          { unitId: id, field }
        );
      }
    }
    let afterAlive;
    if (token?.gainOnlyIfActorAlive === true) {
      // Inspect the resolver's life result without invoking an own accessor
      // or a Proxy get trap. Missing, inherited, accessor-backed and
      // non-enumerable values remain distinct from an explicit boolean false.
      const aliveDescriptor = readTokenLedgerDescriptor(after, 'alive');
      if (aliveDescriptor.enumerable !== true) {
        throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_STATE_INVALID', 'alive', 'non_enumerable');
      }
      if (typeof aliveDescriptor.value !== 'boolean') {
        throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_STATE_INVALID', 'alive', 'not_boolean');
      }
      afterAlive = aliveDescriptor.value;
    } else {
      afterAlive = after.alive;
    }
    if (!NATIVE_SNAPSHOT_NUMBER_IS_FINITE(after.maxHP) || after.maxHP <= 0
        || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(after.hp) || after.hp < 0 || after.hp > after.maxHP
        || afterAlive !== (after.hp > 0)) {
      throw nativeErrorWithOwnData(
        'STRATEGY_RESOLVER_HP_STATE_INVALID',
        `resolver for ${action.skill.name} returned invalid HP/alive state for ${id}`,
        { unitId: id }
      );
    }
    if (after.shield != null && (!NATIVE_SNAPSHOT_NUMBER_IS_FINITE(after.shield) || after.shield < 0)) {
      throw nativeErrorWithOwnData(
        'STRATEGY_RESOLVER_SHIELD_STATE_INVALID',
        `resolver for ${action.skill.name} returned invalid shield for ${id}`,
        { unitId: id }
      );
    }
    // Token fields cross a later bridge-managed settlement boundary. Inspect
    // own descriptors instead of reading caller-controlled accessors: a resolver
    // cannot disguise a getter/setter as an unchanged token balance.
    const beforeTokens = readTokenLedgerDescriptor(before, 'tokens');
    const afterTokens = readTokenLedgerDescriptor(after, 'tokens');
    const beforeTokensMax = readTokenLedgerDescriptor(before, 'tokensMax', { required: false });
    const afterTokensMax = readTokenLedgerDescriptor(after, 'tokensMax', { required: false });
    nativeSnapshotMapSet(tokenLedgerSnapshotsById, id, {
      beforeTokens, afterTokens, beforeTokensMax, afterTokensMax
    });
    // A resolver must preserve the complete token-ledger descriptors, not
    // merely their enumerable values. In particular, changing a teammate's
    // tokensMax to non-writable/non-configurable can evade Object.keys() and
    // make a later Engine transition unable to restore the original ledger.
    const tokenDescriptorChanged =
      !sameTokenLedgerDescriptorFlags(afterTokens, beforeTokens);
    const tokenMaxDescriptorChanged =
      !sameTokenLedgerDescriptor(afterTokensMax, beforeTokensMax);
    if (tokenDescriptorChanged || tokenMaxDescriptorChanged) {
      const field = tokenDescriptorChanged ? 'tokens' : 'tokensMax';
      throw nativeErrorWithOwnData(
        'STRATEGY_RESOLVER_TOKEN_MUTATION',
        `Native token ledger ${field} failed its descriptor_changed contract`,
        { unitId: id, field, reason: 'descriptor_changed' },
        NATIVE_SNAPSHOT_TYPE_ERROR
      );
    }
    if (afterTokens.writable !== true) {
      readTokenLedgerDescriptor(after, 'tokens', { writable: true });
    }
    if (typeof afterTokens.value !== 'number' || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(afterTokens.value)
        || afterTokens.value < 0 || !NATIVE_SNAPSHOT_OBJECT_IS(afterTokens.value, beforeTokens.value)) {
      throw nativeErrorWithOwnData(
        'STRATEGY_RESOLVER_TOKEN_MUTATION',
        `resolver for ${action.skill.name} changed or invalidated token balance for ${id}`,
        { unitId: id }
      );
    }
    const beforeResource = resourceSignature(before, `pre-resolver ${id}`);
    const afterResource = resourceSignature(after, `post-resolver ${id}`);
    if (beforeResource.value !== afterResource.value || beforeResource.max !== afterResource.max) {
      throw nativeErrorWithOwnData(
        'STRATEGY_RESOLVER_RESOURCE_MUTATION',
        `resolver for ${action.skill.name} changed advanced resource outside the native resource ledger for ${id}`,
        { unitId: id }
      );
    }

    const beforeKeys = NATIVE_SNAPSHOT_OBJECT_KEYS(before);
    const afterKeys = NATIVE_SNAPSHOT_OBJECT_KEYS(after);
    const fields = [];
    for (let keyIndex = 0; keyIndex < beforeKeys.length; keyIndex += 1) {
      nativeSnapshotAppendArrayValue(fields, beforeKeys[keyIndex]);
    }
    for (let keyIndex = 0; keyIndex < afterKeys.length; keyIndex += 1) {
      const candidate = afterKeys[keyIndex];
      let present = false;
      for (let existingIndex = 0; existingIndex < fields.length; existingIndex += 1) {
        if (fields[existingIndex] === candidate) { present = true; break; }
      }
      if (!present) nativeSnapshotAppendArrayValue(fields, candidate);
    }
    const declared = nativeSnapshotMapGet(allowed, id) || new NATIVE_SNAPSHOT_SET();
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      let beforeHas = false;
      let afterHas = false;
      for (let keyIndex = 0; keyIndex < beforeKeys.length; keyIndex += 1) {
        if (beforeKeys[keyIndex] === field) { beforeHas = true; break; }
      }
      for (let keyIndex = 0; keyIndex < afterKeys.length; keyIndex += 1) {
        if (afterKeys[keyIndex] === field) { afterHas = true; break; }
      }
      // Token values come from the descriptor snapshots above; never invoke a
      // resolver-owned Proxy [[Get]] after its own-data ledger has been checked.
      const beforeValue = field === 'tokens' ? beforeTokens.value
        : field === 'tokensMax' ? beforeTokensMax?.value : before[field];
      const afterValue = field === 'tokens' ? afterTokens.value
        : field === 'tokensMax' ? afterTokensMax?.value : after[field];
      const changed = beforeHas !== afterHas || !isDeepStrictEqual(beforeValue, afterValue);
      if (!changed) continue;
      if (nativeSnapshotSetHas(IMMUTABLE_RESOLVER_FIELDS, field)) {
        throw nativeErrorWithOwnData(
          'STRATEGY_RESOLVER_PROTECTED_FIELD_MUTATION',
          `resolver for ${action.skill.name} changed protected field ${id}.${field}`,
          { unitId: id, field }
        );
      }
      if (!nativeSnapshotSetHas(declared, field)) {
        throw nativeErrorWithOwnData(
          'STRATEGY_RESOLVER_UNDECLARED_MUTATION',
          `resolver for ${action.skill.name} changed undeclared field ${id}.${field}`,
          { unitId: id, field }
        );
      }
    }
  }

  const afterActor = nativeSnapshotMapGet(afterById, String(action.actorId));
  const actorTokenSnapshot = nativeSnapshotMapGet(tokenLedgerSnapshotsById, String(action.actorId));
  const expectedTokens = token.costPhase === 'before_action' ? token.afterCost : token.before;
  const actualActorTokens = actorTokenSnapshot?.afterTokens.value;
  if (!actorTokenSnapshot || !NATIVE_SNAPSHOT_OBJECT_IS(actualActorTokens, expectedTokens)) {
    throw nativeErrorWithOwnData(
      'STRATEGY_RESOLVER_TOKEN_LEDGER_CONFLICT',
      `resolver for ${action.skill.name} changed actor token ledger before settlement`,
      { expected: expectedTokens, actual: actualActorTokens }
    );
  }
  return afterRoster;
}

function createCaptureBackedActionResolvers() {
  // Heal has a capture-backed 5% target-max-HP base, but the observed final
  // amount also requires a complete state-derived multiplier before Poison.
  // Sanctified Breach has a captured 10% party AP amount and one-full-turn
  // duration; the caller must explicitly choose the recipient owner-turn
  // expiry clock. Stacking/refresh remains fail-closed. Revive is available
  // to the captured Cleric-line kits and can be reused if another ally dies;
  // no one-use-per-match flag is modeled because repeated same-actor casts are
  // present in the capture cohort.
  return {
    Heal: capturedHealResolver,
    Revive: capturedReviveResolver,
    'Sanctified Breach': capturedSanctifiedBreachResolver
  };
}

// Compose the one maintained captured resolver set with explicit caller
// overrides. Inspect own descriptors rather than reading properties so
// accessors, inherited resolver entries and non-function values fail closed.
function composeCaptureBackedActionResolvers(...resolverTables) {
  const effective = NATIVE_SNAPSHOT_OBJECT_CREATE(null);
  const defaults = createCaptureBackedActionResolvers();
  const defaultNames = NATIVE_SNAPSHOT_OBJECT_KEYS(defaults);
  for (let defaultIndex = 0; defaultIndex < defaultNames.length; defaultIndex += 1) {
    const name = defaultNames[defaultIndex];
    const descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(defaults, name);
    if (!descriptor || !descriptor.enumerable || !nativeSnapshotHasOwn(descriptor, 'value')) {
      throw new TypeError('captured action resolver defaults must be enumerable own data functions');
    }
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(effective, name, {
      value: descriptor.value, enumerable: true, writable: true, configurable: true
    });
  }
  for (let tableIndex = 0; tableIndex < resolverTables.length; tableIndex += 1) {
    const table = resolverTables[tableIndex];
    // Omitted resolver tables use the canonical defaults. Explicit null is a
    // malformed caller override and must not silently erase that distinction.
    if (table === undefined) continue;
    if (table === null || typeof table !== 'object' || NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(table)) {
      throw new TypeError('actionResolvers must be an own-data plain object when supplied');
    }
    const prototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(table);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError('actionResolvers must not inherit resolver entries');
    }
    const tableKeys = NATIVE_SNAPSHOT_REFLECT_OWN_KEYS(table);
    for (let keyIndex = 0; keyIndex < tableKeys.length; keyIndex += 1) {
      const key = tableKeys[keyIndex];
      if (typeof key !== 'string'
          || NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_STRING_TRIM, key, []).length === 0) {
        throw new TypeError('actionResolvers keys must be nonempty strings');
      }
      const descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(table, key);
      if (!descriptor || !descriptor.enumerable
          || !nativeSnapshotHasOwn(descriptor, 'value')
          || typeof descriptor.value !== 'function') {
        throw new TypeError(`actionResolvers.${key} must be an enumerable own data property containing a function`);
      }
      NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(effective, key, {
        value: descriptor.value, enumerable: true, writable: true, configurable: true
      });
    }
  }
  return NATIVE_SNAPSHOT_REFLECT_APPLY(
    NATIVE_SNAPSHOT_OBJECT_FREEZE, NATIVE_SNAPSHOT_OBJECT_CONSTRUCTOR, [effective]
  );
}

function assertCaptureBackedActionResolverTable(table) {
  if (!table || typeof table !== 'object' || NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(table)
      || NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(table) !== null || !NATIVE_SNAPSHOT_OBJECT_IS_FROZEN(table)) {
    throw new TypeError('effective actionResolvers must be a frozen null-prototype resolver table');
  }
  const requiredResolvers = ['Heal', 'Revive', 'Sanctified Breach'];
  for (let requiredIndex = 0; requiredIndex < requiredResolvers.length; requiredIndex += 1) {
    const required = requiredResolvers[requiredIndex];
    const descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(table, required);
    if (!descriptor || !descriptor.enumerable
        || !nativeSnapshotHasOwn(descriptor, 'value')
        || typeof descriptor.value !== 'function') {
      throw new TypeError(`effective actionResolvers must retain the captured ${required} resolver`);
    }
  }
  const tableKeys = NATIVE_SNAPSHOT_REFLECT_OWN_KEYS(table);
  for (let keyIndex = 0; keyIndex < tableKeys.length; keyIndex += 1) {
    const key = tableKeys[keyIndex];
    const descriptor = typeof key === 'string' ? NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(table, key) : null;
    if (!descriptor || !descriptor.enumerable
        || !nativeSnapshotHasOwn(descriptor, 'value')
        || typeof descriptor.value !== 'function') {
      throw new TypeError('effective actionResolvers must contain only own enumerable data-function entries');
    }
  }
  return table;
}

const NATIVE_TOKEN_TRANSITION_FIELDS = NativeTokenTransitionContract.FIELDS;

function validateTokenTransition(
  actor,
  transition,
  skillName,
  suppliedSkillCost,
  allowCustomResolver = false,
  suppliedSkillCostDeclared = false
) {
  const canonicalSkill = getSkill(skillName);
  const canonicalCost = canonicalSkill && canonicalSkill.cost;
  const actorTokensMaxDescriptor = readTokenLedgerDescriptor(actor, 'tokensMax', { required: false });
  const prepared = NativeTokenTransitionContract.prepareNativeTokenTransition({
    transition,
    skillName,
    canonicalCost,
    suppliedSkillCost,
    suppliedSkillCostDeclared,
    allowCustomResolver,
    actorId: actor.id,
    actorTokens: actor.tokens,
    actorTokensMaxPresent: actorTokensMaxDescriptor !== null,
    actorTokensMaxValue: actorTokensMaxDescriptor ? actorTokensMaxDescriptor.value : undefined,
    tokenLedgerStateErrorCode: 'STRATEGY_TOKEN_LEDGER_STATE_INVALID',
    tokenTransitionInputErrorCode: 'STRATEGY_NATIVE_ACTION_INPUT_INVALID'
  });
  if (!prepared.affordable) {
    throw nativeErrorWithOwnData(
      'STRATEGY_TOKEN_COST_UNAFFORDABLE',
      `action ${skillName} token cost exceeds actor ${actor.id}'s current tokens`
    );
  }
  return NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_OBJECT_FREEZE,
    NATIVE_SNAPSHOT_OBJECT_CONSTRUCTOR, [{
    before: prepared.before,
    afterCost: prepared.afterCost,
    costPhase: prepared.costPhase,
    gainPhase: prepared.gainPhase,
    cost: prepared.cost,
    gain: prepared.gain,
    max: prepared.max,
    gainOnlyIfActorAlive: prepared.gainOnlyIfActorAlive
  }]);
}

function applyTokenGain(actor, token) {
  const tokensBeforeDescriptor = readTokenLedgerDescriptor(actor, 'tokens', { writable: true });
  const tokensMaxBeforeDescriptor = readTokenLedgerDescriptor(actor, 'tokensMax', { required: false });
  if (tokensMaxBeforeDescriptor && tokensMaxBeforeDescriptor.value != null
      && tokensMaxBeforeDescriptor.value !== token.max) {
    throw nativeErrorWithOwnData(
      'STRATEGY_TOKEN_MAX_MISMATCH',
      `actor ${actor.id} token maximum conflicts with the action ledger`,
      { expected: token.max, actual: tokensMaxBeforeDescriptor.value }
    );
  }
  const aliveDescriptor = token.gainOnlyIfActorAlive
    ? readTokenLedgerDescriptor(actor, 'alive') : null;
  if (aliveDescriptor && aliveDescriptor.enumerable !== true) {
    throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_STATE_INVALID', 'alive', 'non_enumerable');
  }
  if (aliveDescriptor && typeof aliveDescriptor.value !== 'boolean') {
    // Unknown/malformed life state is not equivalent to a confirmed death.
    // Never silently suppress a declared gain because the resolver did not
    // return a complete boolean actor-life result.
    throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_STATE_INVALID', 'alive', 'not_boolean');
  }
  const settlement = NativeTokenTransitionContract.calculateNativeTokenSettlement({
    before: token.before,
    cost: token.cost,
    costPhase: token.costPhase,
    gain: token.gain,
    max: token.max,
    gainOnlyIfActorAlive: token.gainOnlyIfActorAlive,
    ...(aliveDescriptor ? { actorAlive: aliveDescriptor.value } : {})
  });
  if (token.afterCost !== settlement.afterCost || token.gainPhase !== settlement.gainPhase) {
    throw nativeErrorWithOwnData(
      'STRATEGY_TOKEN_LEDGER_CONFLICT',
      `actor ${actor.id} prepared token metadata disagrees with the shared settlement projection`,
      {
        expectedAfterCost: settlement.afterCost,
        actualAfterCost: token.afterCost,
        expectedGainPhase: settlement.gainPhase,
        actualGainPhase: token.gainPhase
      }
    );
  }
  if (!NATIVE_SNAPSHOT_OBJECT_IS(tokensBeforeDescriptor.value, settlement.expectedTokensAtSettlement)) {
    throw nativeErrorWithOwnData(
      'STRATEGY_TOKEN_LEDGER_CONFLICT',
      `actor ${actor.id} token value changed outside the declared action ledger`,
      { expected: settlement.expectedTokensAtSettlement, actual: tokensBeforeDescriptor.value }
    );
  }
  const after = settlement.after;
  const tokensAfterDescriptor = { ...tokensBeforeDescriptor, value: after };
  const writeTokenMax = !tokensMaxBeforeDescriptor || tokensMaxBeforeDescriptor.value == null;
  if (writeTokenMax && tokensMaxBeforeDescriptor
      && tokensMaxBeforeDescriptor.writable !== true) {
    throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_STATE_INVALID', 'tokensMax', 'not_writable');
  }
  const tokensMaxAfterDescriptor = writeTokenMax
    ? (tokensMaxBeforeDescriptor
      ? { ...tokensMaxBeforeDescriptor, value: token.max }
      : { value: token.max, writable: true, enumerable: true, configurable: true })
    : tokensMaxBeforeDescriptor;

  // The token balance and optional maximum are one bridge-owned ledger write.
  // A Proxy may acknowledge a set/define/delete without changing storage, or a
  // later rollback trap may mutate an already-restored field. Verify the whole
  // descriptor pair after forward writes and again after every rollback trap.
  const originalDescriptors = {
    tokens: tokensBeforeDescriptor,
    tokensMax: tokensMaxBeforeDescriptor
  };
  const expectedDescriptors = {
    tokens: tokensAfterDescriptor,
    tokensMax: tokensMaxAfterDescriptor
  };
  const attempted = [];
  let writeFailure = null;
  const performWrite = (field, operation) => {
    nativeSnapshotAppendArrayValue(attempted, field);
    let accepted;
    try {
      accepted = operation();
    } catch (error) {
      writeFailure = { field, reason: 'write_threw', cause: error };
      return false;
    }
    if (accepted !== true) {
      writeFailure = { field, reason: 'write_rejected' };
      return false;
    }
    let actual;
    try {
      actual = readTokenLedgerDescriptor(actor, field, {
        code: 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
      });
    } catch (error) {
      writeFailure = { field, reason: error.reason || 'post_write_reflection_failed', cause: error };
      return false;
    }
    if (!sameTokenLedgerDescriptor(actual, expectedDescriptors[field])) {
      writeFailure = { field, reason: 'postcondition_mismatch' };
      return false;
    }
    return true;
  };

  performWrite('tokens', () => NATIVE_SNAPSHOT_REFLECT_SET(actor, 'tokens', after));
  if (!writeFailure && writeTokenMax) {
    if (tokensMaxBeforeDescriptor) {
      performWrite('tokensMax', () => NATIVE_SNAPSHOT_REFLECT_SET(actor, 'tokensMax', token.max));
    } else {
      performWrite('tokensMax', () => NATIVE_SNAPSHOT_REFLECT_DEFINE_PROPERTY(actor, 'tokensMax',
        expectedDescriptors.tokensMax));
    }
  }

  if (!writeFailure) {
    const writeFields = ['tokens', 'tokensMax'];
    for (let writeIndex = 0; writeIndex < writeFields.length; writeIndex += 1) {
      const field = writeFields[writeIndex];
      let actual;
      try {
        actual = readTokenLedgerDescriptor(actor, field, {
          required: originalDescriptors[field] !== null || expectedDescriptors[field] !== null,
          code: 'STRATEGY_TOKEN_LEDGER_WRITE_FAILED'
        });
      } catch (error) {
        writeFailure = { field, reason: error.reason || 'final_pair_reflection_failed', cause: error };
        break;
      }
      if (!sameTokenLedgerDescriptor(actual, expectedDescriptors[field])) {
        writeFailure = { field, reason: 'final_pair_postcondition_mismatch' };
        break;
      }
    }
  }

  if (writeFailure) {
    let rollbackFailure = null;
    // Restore the complete snapshotted ledger pair, not only the field whose
    // setter the bridge called. A Proxy setter for tokens may mutate tokensMax
    // as a side effect even when tokensMax was already equal to the declared
    // cap and therefore needed no direct forward write.
    const rollbackFields = ['tokensMax', 'tokens'];
    for (let rollbackIndex = 0; rollbackIndex < rollbackFields.length; rollbackIndex += 1) {
      const field = rollbackFields[rollbackIndex];
      const original = originalDescriptors[field];
      let alreadyRestored = false;
      try {
        const current = readTokenLedgerDescriptor(actor, field, {
          required: original !== null,
          code: 'STRATEGY_TOKEN_LEDGER_ROLLBACK_FAILED'
        });
        alreadyRestored = sameTokenLedgerDescriptor(current, original);
      } catch (_reflectionError) {
        alreadyRestored = false;
      }
      if (alreadyRestored) continue;
      try {
        const restored = original
          ? NATIVE_SNAPSHOT_REFLECT_DEFINE_PROPERTY(actor, field, original)
          : NATIVE_SNAPSHOT_REFLECT_DELETE_PROPERTY(actor, field);
        if (restored !== true && rollbackFailure === null) {
          rollbackFailure = { field, reason: 'restore_rejected' };
        }
      } catch (error) {
        if (rollbackFailure === null) {
          rollbackFailure = { field, reason: 'restore_threw', cause: error };
        }
      }
    }
    // Re-read the complete original ledger only after all reverse restores have
    // run. A later Proxy trap must not be able to silently corrupt an earlier
    // field whose individual restore had already appeared successful.
    const finalTokenFields = ['tokens', 'tokensMax'];
    for (let finalIndex = 0; finalIndex < finalTokenFields.length; finalIndex += 1) {
      const field = finalTokenFields[finalIndex];
      try {
        const actual = readTokenLedgerDescriptor(actor, field, {
          required: originalDescriptors[field] !== null,
          code: 'STRATEGY_TOKEN_LEDGER_ROLLBACK_FAILED'
        });
        if (!sameTokenLedgerDescriptor(actual, originalDescriptors[field])
            && rollbackFailure === null) {
          rollbackFailure = { field, reason: 'final_restore_postcondition_mismatch' };
        }
      } catch (error) {
        if (rollbackFailure === null) {
          rollbackFailure = { field, reason: error.reason || 'final_restore_reflection_failed', cause: error };
        }
      }
    }
    if (rollbackFailure) {
      throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_ROLLBACK_FAILED',
        rollbackFailure.field, rollbackFailure.reason, rollbackFailure.cause || null);
    }
    throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_WRITE_FAILED',
      writeFailure.field, writeFailure.reason, writeFailure.cause || null);
  }

  return {
    before: token.before,
    cost: token.cost,
    costPhase: token.costPhase,
    gainPhase: settlement.gainPhase,
    afterCost: settlement.afterCost,
    requestedGain: settlement.requestedGain,
    eligibleGain: settlement.eligibleGain,
    gainOnlyIfActorAlive: settlement.gainOnlyIfActorAlive,
    gainAllowed: settlement.gainAllowed,
    appliedGain: settlement.appliedGain,
    overflow: settlement.overflow,
    after: settlement.after,
    max: settlement.max
  };
}

const NATIVE_CURRENT_VIEWER_TOKEN_DESCRIPTOR_OBSERVATION_SCHEMA =
  'veyra.current_viewer_token_descriptor_observations.v1';
const NATIVE_CURRENT_VIEWER_TOKEN_DESCRIPTOR_FIELDS = Object.freeze([
  'cost',
  'cost_base',
  'cost_scaled',
  'cost_multiplier',
  'free_token_chance',
  'free_token_chance_mode'
]);

// Preserve only the bounded token-related fields in the current-viewer
// descriptor snapshot. These are source observations, not token rules:
// canonical cost, gain, refund and proc semantics remain independently owned.
function currentViewerTokenDescriptorObservations(currentViewerSkillDescriptor) {
  if (!currentViewerSkillDescriptor || typeof currentViewerSkillDescriptor !== 'object'
      || NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(currentViewerSkillDescriptor)) return null;
  const descriptor = currentViewerSkillDescriptor.descriptor;
  const metadata = descriptor && typeof descriptor === 'object'
    ? descriptor.descriptorMetadata : null;
  if (!metadata || typeof metadata !== 'object' || NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(metadata)
      || !NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(metadata.sourceFieldsPresent)) return null;
  const rawDescriptor = metadata.rawDescriptor;
  if (!rawDescriptor || typeof rawDescriptor !== 'object'
      || NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(rawDescriptor)) return null;

  const fields = [];
  for (let fieldIndex = 0;
    fieldIndex < NATIVE_CURRENT_VIEWER_TOKEN_DESCRIPTOR_FIELDS.length;
    fieldIndex += 1) {
    const field = NATIVE_CURRENT_VIEWER_TOKEN_DESCRIPTOR_FIELDS[fieldIndex];
    const sourcePresent = nativeSnapshotArrayIncludes(metadata.sourceFieldsPresent, field);
    let ownDescriptor = null;
    let reflectionFailed = false;
    try {
      ownDescriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(rawDescriptor, field) || null;
    } catch (_reflectionError) {
      reflectionFailed = true;
    }
    const rawOwnPropertyPresent = reflectionFailed ? null : ownDescriptor !== null;
    const rawOwnDataPresent = Boolean(ownDescriptor
      && nativeSnapshotHasOwn(ownDescriptor, 'value'));
    let valueType = 'absent';
    let value = null;
    if (reflectionFailed) {
      valueType = 'reflection_failure';
    } else if (ownDescriptor && !rawOwnDataPresent) {
      valueType = 'accessor';
    } else if (rawOwnDataPresent) {
      const rawValue = ownDescriptor.value;
      if (rawValue === null) {
        valueType = 'null';
      } else if (typeof rawValue === 'number') {
        valueType = NATIVE_SNAPSHOT_NUMBER_IS_FINITE(rawValue)
          ? 'number' : 'non_finite_number';
        if (valueType === 'number') value = rawValue;
      } else if (typeof rawValue === 'string') {
        valueType = 'string';
        value = rawValue;
      } else if (typeof rawValue === 'boolean') {
        valueType = 'boolean';
        value = rawValue;
      } else if (typeof rawValue === 'undefined') {
        valueType = 'undefined';
      } else if (typeof rawValue === 'object') {
        try {
          valueType = NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(rawValue) ? 'array' : 'object';
        } catch (_arrayTypeError) {
          valueType = 'reflection_failure';
        }
      } else {
        valueType = 'unsupported';
      }
    }
    nativeSnapshotAppendArrayValue(fields, {
      field,
      sourcePresent,
      rawOwnPropertyPresent,
      rawOwnDataPresent,
      sourcePresenceMatchesSnapshot: rawOwnPropertyPresent === null
        ? null : sourcePresent === rawOwnPropertyPresent,
      valueType,
      value
    });
  }
  return {
    schema: NATIVE_CURRENT_VIEWER_TOKEN_DESCRIPTOR_OBSERVATION_SCHEMA,
    descriptorSchema: typeof metadata.descriptorSchema === 'string'
      ? metadata.descriptorSchema : null,
    fields
  };
}

function projectNativeTokenSettlementDecisionSourceBinding(legalityEvidence) {
  const evidence = legalityEvidence && typeof legalityEvidence === 'object'
    && !NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(legalityEvidence) ? legalityEvidence : null;
  if (!evidence) return null;
  const runtimeBinding = evidence.runtimeDecisionBinding;
  const currentViewerDescriptor = evidence.currentViewerSkillDescriptor;
  const currentViewerIdentity = currentViewerDescriptor && typeof currentViewerDescriptor === 'object'
      && !NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(currentViewerDescriptor)
    ? currentViewerDescriptor.identity : null;
  const isCurrentViewerDecision = runtimeBinding?.providerId
    === 'veyra-r244-current-viewer-me-skills-v1' || currentViewerIdentity != null;
  if (!isCurrentViewerDecision) return null;
  if (!runtimeBinding || typeof runtimeBinding !== 'object'
      || runtimeBinding.providerId !== 'veyra-r244-current-viewer-me-skills-v1'
      || !currentViewerDescriptor || typeof currentViewerDescriptor !== 'object'
      || !currentViewerIdentity || typeof currentViewerIdentity !== 'object') {
    throw nativeErrorWithOwnData(
      'STRATEGY_TOKEN_READINESS_EVIDENCE_MISMATCH',
      'current-viewer token settlement requires paired decision binding and descriptor identity',
      { field: 'decisionSourceBinding', reason: 'partial_current_viewer_binding' }
    );
  }
  const readiness = evidence.tokenCost?.readiness;
  return {
    schema: NATIVE_TOKEN_SETTLEMENT_SOURCE_BINDING_SCHEMA,
    runtimeDecisionBinding: {
      decisionKey: typeof runtimeBinding.decisionKey === 'string' ? runtimeBinding.decisionKey : null,
      decisionStateSha256: typeof runtimeBinding.decisionStateSha256 === 'string'
        ? runtimeBinding.decisionStateSha256 : null,
      invocation: NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(runtimeBinding.invocation)
        ? runtimeBinding.invocation : null,
      providerId: typeof runtimeBinding.providerId === 'string' ? runtimeBinding.providerId : null,
      providerConfigSha256: typeof runtimeBinding.providerConfigSha256 === 'string'
        ? runtimeBinding.providerConfigSha256 : null
    },
    currentViewerDecisionIdentity: {
      matchId: typeof currentViewerIdentity.matchId === 'string'
          || NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(currentViewerIdentity.matchId)
        ? currentViewerIdentity.matchId : null,
      lastLogId: NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(currentViewerIdentity.lastLogId)
        ? currentViewerIdentity.lastLogId : null,
      turnNo: NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(currentViewerIdentity.turnNo)
        ? currentViewerIdentity.turnNo : null,
      actorBattleKey: typeof currentViewerIdentity.actorBattleKey === 'string'
        ? currentViewerIdentity.actorBattleKey : null,
      viewerSide: typeof currentViewerIdentity.viewerSide === 'string'
        ? currentViewerIdentity.viewerSide : null
    },
    tokenReadiness: readiness && typeof readiness === 'object'
        && !NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(readiness)
      ? {
        status: typeof readiness.status === 'string' ? readiness.status : null,
        currentTokens: NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(readiness.currentTokens)
          ? readiness.currentTokens : null,
        requiredTokens: NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(readiness.requiredTokens)
          ? readiness.requiredTokens : null,
        remainingAfterCost: NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(readiness.remainingAfterCost)
          ? readiness.remainingAfterCost : null,
        evidence: NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(readiness.evidence)
          ? nativeSnapshotCopyArrayValues(readiness.evidence) : null
      } : null
  };
}
function defaultPublicOutcome({ action, result, tokenResult, beforeState, afterState }) {
  const actorBefore = byId(beforeState, action.actorId, 'pre-action actor');
  const actorAfter = byId(afterState, action.actorId, 'post-action actor');
  const targetBefore = action.targetId == null ? null : byId(beforeState, action.targetId, 'pre-action target');
  const targetAfter = action.targetId == null ? null : byId(afterState, action.targetId, 'post-action target');
  const legalityEvidence = action.legalityEvidence && typeof action.legalityEvidence === 'object'
    ? action.legalityEvidence : null;
  const tokenCostEvidence = legalityEvidence?.tokenCost;
  const currentViewerSkillEvidence = legalityEvidence?.currentViewerSkillDescriptor;
  const tokenTransitionEvidence = legalityEvidence?.tokenTransition;
  const decisionSourceBinding = projectNativeTokenSettlementDecisionSourceBinding(legalityEvidence);
  const event = {
    type: 'action_resolved',
    actorId: action.actorId,
    targetId: action.targetId ?? null,
    skill: action.skill.name,
    actorAliveAfter: actorAfter.alive,
    actorHpDelta: actorAfter.hp - actorBefore.hp,
    actorShieldDelta: Number(actorAfter.shield || 0) - Number(actorBefore.shield || 0),
    tokensAfter: tokenResult.after,
    tokenCost: tokenResult.cost,
    tokenGain: tokenResult.appliedGain,
    // This is the modeled Engine settlement, not a server acceptance receipt.
    // Retain the declared gain separately from the gain request allowed by the
    // post-action survival gate so death suppression is auditable.
    tokenSettlement: {
      schema: NATIVE_TOKEN_SETTLEMENT_EVENT_SCHEMA,
      before: tokenResult.before,
      cost: tokenResult.cost,
      costPhase: tokenResult.costPhase,
      afterCost: tokenResult.afterCost,
      gainPhase: tokenResult.gainPhase,
      declaredGain: tokenResult.requestedGain,
      requestedGain: tokenResult.eligibleGain,
      gainOnlyIfActorAlive: tokenResult.gainOnlyIfActorAlive,
      gainAllowed: tokenResult.gainAllowed,
      appliedGain: tokenResult.appliedGain,
      overflow: tokenResult.overflow,
      after: tokenResult.after,
      max: tokenResult.max,
      provenance: {
        decisionSourceBinding,
        costRuleSource: typeof tokenCostEvidence?.source === 'string'
          ? tokenCostEvidence.source : null,
        costRuleAuthority: typeof tokenCostEvidence?.authority === 'string'
          ? tokenCostEvidence.authority : null,
        currentViewerDescriptorSource: typeof currentViewerSkillEvidence?.source === 'string'
          ? currentViewerSkillEvidence.source : null,
        currentViewerCostFieldPresent: NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(currentViewerSkillEvidence?.sourceFieldsPresent)
          ? nativeSnapshotArrayIncludes(currentViewerSkillEvidence.sourceFieldsPresent, 'cost') : null,
        currentViewerTokenDescriptorObservations:
          currentViewerTokenDescriptorObservations(action.currentViewerSkillDescriptor),
        transitionEvidence: typeof tokenTransitionEvidence === 'string'
          ? tokenTransitionEvidence : null
      }
    }
  };
  if (targetBefore && targetAfter) {
    event.targetHpDelta = targetAfter.hp - targetBefore.hp;
    event.targetShieldDelta = Number(targetAfter.shield || 0) - Number(targetBefore.shield || 0);
  }
  if (result?.resourceEvent) event.resourceTransition = result.resourceEvent;
  if (result?.heal) {
    event.heal = { rawHeal: result.heal.rawHeal, healed: result.heal.healed,
      poisonReduced: result.heal.poisonReduced, miracleThreadReduced: result.heal.miracleThreadReduced };
  }
  if (result?.supportEffect) event.supportEffect = structuredClone(result.supportEffect);
  if (result?.damage) {
    event.targetDamage = result.damage.target?.dealt ?? null;
    event.retaliationDamage = result.damage.retaliation?.dealt ?? null;
    event.critical = result.damage.targetCrit?.triggered ?? null;
    event.retaliationCritical = result.damage.retaliationCrit?.triggered ?? null;
    event.evaded = result.damage.evasion?.triggered ?? null;
  }
  // Intentionally omit RNG draws, probabilities, latent state and unprojected
  // proc details. They are not automatically public information.
  return [event];
}

const NATIVE_MECHANIC_STATE_FIELDS = Object.freeze({
  stunTurns: 'nonnegative_safe_integer',
  burnTurns: 'nonnegative_safe_integer',
  burnDamagePenaltyActive: 'boolean',
  burnActionPending: 'boolean'
});
const NATIVE_MECHANIC_STATE_FIELD_NAMES = Object.freeze([
  'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'
]);
const NATIVE_R246_MECHANIC_FIELDS = Object.freeze([
  'chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'
]);
// The maintained R244 Native producer emits at most 32 strict source tags:
// 10 core Engine fields + 4 Poison/Bleed fields + 2 Revive fields +
// 5 R246 Stun/Burn fields + 3 Taunt fields + 7 current combat-profile
// fields + alive. Frostfire ledger knownness is a separate top-level
// `frostfireEffectsFieldState` sidecar, not an R246 source-map member.
const NATIVE_SOURCE_FIELD_STATE_ALLOWED_FIELDS = Object.freeze([
  // R244 core combatant fields (role is present only when it supplies class).
  'hp', 'hp_max', 'shield', 'tokens', 'tokens_max',
  'advanced_resource', 'advanced_resource_max', 'advanced_resource_name',
  'advanced_class_name', 'role',
  // R244 Poison/Bleed, Revive, Stun/Burn and Taunt status observations.
  'poisonTurns', 'poisoned', 'bleedStacks', 'bleedTurns',
  'reviveShieldAmount', 'reviveShieldTurns',
  'chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending',
  'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource',
  // The controlled actor contributes three attack and four defense channels;
  // non-actor rows contribute only their applicable defense channels.
  'attack_core_effective', 'equipment_attack', 'pet_attack_contribution',
  'defense_core_effective', 'equipment_defense',
  'pet_defense_contribution', 'pet_defense_raw_total',
  'alive'
]);
const NATIVE_SOURCE_FIELD_STATES_MAX_KEYS = NATIVE_SOURCE_FIELD_STATE_ALLOWED_FIELDS.length;
// Combatant records carry the full Engine simulation state as well as the
// bounded R246 mechanic sidecar. Keep a wider but finite outer reflection
// envelope; only the fixed mechanic/source fields below receive descriptors.
const NATIVE_COMBATANT_MAX_KEYS = 128;
const NATIVE_COMBATANT_MECHANIC_FIELDS = Object.freeze([
  'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending',
  'chaosMarks', 'sourceFieldStates'
]);

function nativeMechanicStateFailure(field, reason, cause = null) {
  throw nativeErrorWithOwnData(
    'STRATEGY_NATIVE_MECHANIC_STATE_INVALID',
    'Native combatants require coherent own-data Stun/Burn mechanic state',
    { field, reason, ...(cause ? { cause } : {}) },
    NATIVE_SNAPSHOT_TYPE_ERROR
  );
}

const NATIVE_TOKEN_RESOURCE_LEDGER_FIELDS = Object.freeze([
  'tokens', 'tokensMax',
  'resource', 'advancedResource', 'advanced_resource',
  'resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max'
]);

function nativeLedgerStateFailure(field, reason, cause = null) {
  throw nativeErrorWithOwnData(
    'STRATEGY_NATIVE_LEDGER_STATE_INVALID',
    'Native token/resource ledger fields must be own data properties',
    { field, reason, ...(cause ? { cause } : {}) },
    NATIVE_SNAPSHOT_TYPE_ERROR
  );
}

// Validate the detached row values consumed by token and Advanced Resource readers.
// This check runs only after the caller-owned row descriptors have been captured.
function validateNativeLedgerState(roster) {
  for (let unitIndex = 0; unitIndex < roster.length; unitIndex += 1) {
    const unit = roster[unitIndex];
    for (let fieldIndex = 0; fieldIndex < NATIVE_TOKEN_RESOURCE_LEDGER_FIELDS.length; fieldIndex += 1) {
      const field = NATIVE_TOKEN_RESOURCE_LEDGER_FIELDS[fieldIndex];
      let descriptor;
      try {
        descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
      } catch (error) {
        nativeLedgerStateFailure(field, 'reflection_failure', error);
      }
      if (descriptor) {
        if (!nativeSnapshotHasOwn(descriptor, 'value')) {
          nativeLedgerStateFailure(field, 'accessor');
        }
        if (!descriptor.enumerable) {
          nativeLedgerStateFailure(field, 'non_enumerable');
        }
        continue;
      }

      // An inherited alias must not be erased by detaching the own-property
      // graph. This is checked even when another own alias is present, because
      // the source reader needs the complete alias set to detect conflicts.
      let prototype;
      try {
        prototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(unit);
      } catch (error) {
        nativeLedgerStateFailure(field, 'prototype_reflection_failure', error);
      }
      for (let depth = 0; prototype !== null; depth += 1) {
        if (depth >= 64) nativeLedgerStateFailure(field, 'prototype_chain_invalid');
        let inheritedDescriptor;
        try {
          inheritedDescriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, field);
        } catch (error) {
          nativeLedgerStateFailure(field, 'prototype_descriptor_failure', error);
        }
        if (inheritedDescriptor) nativeLedgerStateFailure(field, 'inherited');
        try {
          prototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(prototype);
        } catch (error) {
          nativeLedgerStateFailure(field, 'prototype_reflection_failure', error);
        }
      }
    }
  }
}

function validateNativeMechanicState(roster) {
  const uncertainty = [];
  for (let unitIndex = 0; unitIndex < roster.length; unitIndex += 1) {
    const unit = roster[unitIndex];
    if (!unit || typeof unit !== 'object') {
      nativeMechanicStateFailure('roster', 'unit_not_record');
    }
    let unitIsArray;
    try {
      unitIsArray = NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(unit);
    } catch (_reflectionError) {
      nativeMechanicStateFailure('roster', 'reflection_failure');
    }
    if (unitIsArray) nativeMechanicStateFailure('roster', 'unit_not_record');

    let ownKeys;
    try {
      ownKeys = NATIVE_SNAPSHOT_REFLECT_OWN_KEYS(unit);
    } catch (_reflectionError) {
      nativeMechanicStateFailure('roster', 'reflection_failure');
    }
    // Check the complete caller-reported key list before asking for any
    // per-key descriptor. Combatants are larger than the 22-field R246
    // sidecar, but must still fit within a fixed reflection envelope.
    if (ownKeys.length > NATIVE_COMBATANT_MAX_KEYS) {
      nativeMechanicStateFailure('roster', 'too_many_members');
    }
    for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
      const key = ownKeys[keyIndex];
      if (typeof key !== 'string' || key.length > 128) {
        nativeMechanicStateFailure('roster', 'invalid_member');
      }
    }
    const descriptors = NATIVE_SNAPSHOT_OBJECT_CREATE(null);
    // Only fields consumed by this validator are reflected, exactly once.
    // The caller-supplied own-key list is bounded to 128 members, so use
    // indexed membership rather than Set's iterator protocol. A Proxy ownKeys
    // trap may poison Array.prototype[Symbol.iterator] before this point.
    for (let fieldIndex = 0; fieldIndex < NATIVE_COMBATANT_MECHANIC_FIELDS.length; fieldIndex += 1) {
      const field = NATIVE_COMBATANT_MECHANIC_FIELDS[fieldIndex];
      let fieldIsOwn = false;
      for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
        if (ownKeys[keyIndex] === field) {
          fieldIsOwn = true;
          break;
        }
      }
      if (!fieldIsOwn) continue;
      let descriptor;
      try {
        descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
      } catch (_reflectionError) {
        nativeMechanicStateFailure(field, 'reflection_failure');
      }
      if (!descriptor) {
        nativeMechanicStateFailure(field, 'descriptor_missing');
      }
      descriptors[field] = descriptor;
    }
    const values = NATIVE_SNAPSHOT_OBJECT_CREATE(null);
    const knownness = NATIVE_SNAPSHOT_OBJECT_CREATE(null);
    const missing = [];
    const hasMissingField = field => {
      for (let index = 0; index < missing.length; index += 1) {
        if (missing[index] === field) return true;
      }
      return false;
    };
    const hasInheritedField = field => {
      let prototype;
      try {
        prototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(unit);
      } catch (_reflectionError) {
        nativeMechanicStateFailure(field, 'prototype_reflection_failure');
      }
      const visited = [];
      for (let depth = 0; prototype !== null; depth += 1) {
        if (depth >= 64) nativeMechanicStateFailure(field, 'prototype_chain_invalid');
        let alreadyVisited = false;
        for (let visitedIndex = 0; visitedIndex < visited.length; visitedIndex += 1) {
          if (visited[visitedIndex] === prototype) {
            alreadyVisited = true;
            break;
          }
        }
        if (alreadyVisited) nativeMechanicStateFailure(field, 'prototype_chain_invalid');
        nativeSnapshotAppendArrayValue(visited, prototype);
        let inherited;
        try {
          inherited = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, field);
        } catch (_reflectionError) {
          nativeMechanicStateFailure(field, 'prototype_descriptor_failure');
        }
        if (inherited) return true;
        try {
          prototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(prototype);
        } catch (_reflectionError) {
          nativeMechanicStateFailure(field, 'prototype_reflection_failure');
        }
      }
      return false;
    };

    const validateMechanicField = (field, valueType, descriptor) => {
      if (!descriptor) {
        if (hasInheritedField(field)) nativeMechanicStateFailure(field, 'inherited');
        nativeSnapshotAppendArrayValue(missing, field);
        return;
      }
      if (!descriptor.enumerable
          || !nativeSnapshotHasOwn(descriptor, 'value')) {
        nativeMechanicStateFailure(field, 'accessor_or_non_enumerable');
      }
      const value = descriptor.value;
      if (valueType === 'boolean') {
        if (typeof value !== 'boolean') nativeMechanicStateFailure(field, 'invalid_value');
        knownness[field] = value ? 'boolean_true' : 'boolean_false';
      } else {
        if (!NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(value) || value < 0) {
          nativeMechanicStateFailure(field, 'invalid_value');
        }
        knownness[field] = value === 0 ? 'number_zero' : 'number_positive';
      }
      values[field] = value;
    };

    // Older simulator fixtures may omit these optional mechanics. Missing
    // values remain absent (never filled with zero/false); any supplied value
    // must be own, enumerable, data-only and correctly typed.
    for (let fieldIndex = 0; fieldIndex < NATIVE_MECHANIC_STATE_FIELD_NAMES.length; fieldIndex += 1) {
      const field = NATIVE_MECHANIC_STATE_FIELD_NAMES[fieldIndex];
      const typeDescriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        NATIVE_MECHANIC_STATE_FIELDS, field
      );
      if (!typeDescriptor || !nativeSnapshotHasOwn(typeDescriptor, 'value')) {
        nativeMechanicStateFailure(field, 'internal_state_contract_invalid');
      }
      validateMechanicField(field, typeDescriptor.value, descriptors[field]);
    }
    // chaosMarks is still required only by the existing acting-unit contract,
    // but if present it must be own safe data and its R246 sidecar must agree.
    validateMechanicField('chaosMarks', 'nonnegative_safe_integer', descriptors.chaosMarks);

    // R246's sidecar is an explicit provenance claim. When present it must be
    // a plain own-data string map. Known values must match exact source tags;
    // absent/unknown tags remain unknown and are surfaced as uncertainty.
    const sourceDescriptor = descriptors.sourceFieldStates;
    let sourceStates = null;
    if (sourceDescriptor) {
      if (!sourceDescriptor.enumerable
          || !nativeSnapshotHasOwn(sourceDescriptor, 'value')) {
        nativeMechanicStateFailure('sourceFieldStates', 'accessor_or_non_enumerable');
      }
      sourceStates = sourceDescriptor.value;
      if (!sourceStates || typeof sourceStates !== 'object' || NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(sourceStates)) {
        nativeMechanicStateFailure('sourceFieldStates', 'invalid_record');
      }
      let sourcePrototype;
      let sourceKeys;
      try {
        sourcePrototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(sourceStates);
        sourceKeys = NATIVE_SNAPSHOT_REFLECT_OWN_KEYS(sourceStates);
      } catch (_reflectionError) {
        nativeMechanicStateFailure('sourceFieldStates', 'reflection_failure');
      }
      if (sourcePrototype !== Object.prototype && sourcePrototype !== null) {
        nativeMechanicStateFailure('sourceFieldStates', 'invalid_prototype');
      }
      if (sourceKeys.length > NATIVE_SOURCE_FIELD_STATES_MAX_KEYS) {
        nativeMechanicStateFailure('sourceFieldStates', 'too_many_members');
      }
      // Reject symbols before any per-key descriptor trap. The R244 producer
      // emits string-keyed JSON field states only.
      for (let sourceKeyIndex = 0; sourceKeyIndex < sourceKeys.length; sourceKeyIndex += 1) {
        if (typeof sourceKeys[sourceKeyIndex] !== 'string') {
          nativeMechanicStateFailure('sourceFieldStates', 'invalid_member');
        }
      }
      // Snapshot each bounded own descriptor exactly once. Do not use
      // Object.getOwnPropertyDescriptors here: it fetches every descriptor
      // before the caller-reported key count can be bounded.
      const sourceDescriptors = NATIVE_SNAPSHOT_OBJECT_CREATE(null);
      for (let sourceKeyIndex = 0; sourceKeyIndex < sourceKeys.length; sourceKeyIndex += 1) {
        const key = sourceKeys[sourceKeyIndex];
        if (key.length > 128) {
          nativeMechanicStateFailure('sourceFieldStates', 'invalid_member');
        }
        let descriptor;
        try {
          descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(sourceStates, key);
        } catch (_reflectionError) {
          nativeMechanicStateFailure('sourceFieldStates', 'reflection_failure');
        }
        if (!descriptor || !descriptor.enumerable
            || !nativeSnapshotHasOwn(descriptor, 'value')
            || typeof descriptor.value !== 'string') {
          nativeMechanicStateFailure('sourceFieldStates', 'invalid_member');
        }
        sourceDescriptors[key] = descriptor;
      }
      for (let fieldIndex = 0; fieldIndex < NATIVE_R246_MECHANIC_FIELDS.length; fieldIndex += 1) {
        const field = NATIVE_R246_MECHANIC_FIELDS[fieldIndex];
        const stateDescriptor = sourceDescriptors[field];
        if (!stateDescriptor) nativeMechanicStateFailure(field, 'source_state_missing');
        if (knownness[field]) {
          if (stateDescriptor.value !== knownness[field]) {
            nativeMechanicStateFailure(field, 'source_state_mismatch');
          }
        } else {
          // A source tag that claims a concrete zero/positive/boolean value
          // cannot be paired with an absent projected property.
          if (nativeSnapshotArrayIncludes(
            ['number_zero', 'number_positive', 'boolean_true', 'boolean_false'],
            stateDescriptor.value
          )) {
            nativeMechanicStateFailure(field, 'source_state_mismatch');
          }
          nativeSnapshotAppendArrayValue(uncertainty, 'native_mechanic_state_unknown:' + field);
        }
      }
    }

    for (let missingIndex = 0; missingIndex < missing.length; missingIndex += 1) {
      nativeSnapshotAppendArrayValue(uncertainty, 'native_mechanic_state_unknown:' + missing[missingIndex]);
    }

    const burnTupleFields = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
    let burnTupleKnown = true;
    for (let burnIndex = 0; burnIndex < burnTupleFields.length; burnIndex += 1) {
      if (!nativeSnapshotHasOwn(values, burnTupleFields[burnIndex])) {
        burnTupleKnown = false;
        break;
      }
    }
    if (burnTupleKnown) {
      const turns = values.burnTurns;
      const penaltyActive = values.burnDamagePenaltyActive;
      const actionPending = values.burnActionPending;
      if (turns === 0 && penaltyActive === true) {
        nativeMechanicStateFailure('burnDamagePenaltyActive', 'inconsistent_burn_lifecycle_tuple');
      }
      const validPendingBurnTuple = (turns === 0 && penaltyActive === false)
        || (turns === 1 && penaltyActive === true);
      if (actionPending === true && !validPendingBurnTuple) {
        nativeMechanicStateFailure('burnActionPending', 'inconsistent_burn_lifecycle_tuple');
      }
    } else if (sourceStates) {
      const burnFields = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
      for (let fieldIndex = 0; fieldIndex < burnFields.length; fieldIndex += 1) {
        const field = burnFields[fieldIndex];
        if (hasMissingField(field)) {
          nativeSnapshotAppendArrayValue(uncertainty, 'native_mechanic_state_unknown:' + field);
        }
      }
    }
  }
  const uniqueUncertainty = [];
  for (let index = 0; index < uncertainty.length; index += 1) {
    const value = uncertainty[index];
    let duplicate = false;
    for (let seen = 0; seen < uniqueUncertainty.length; seen += 1) {
      if (uniqueUncertainty[seen] === value) {
        duplicate = true;
        break;
      }
    }
    if (!duplicate) nativeSnapshotAppendArrayValue(uniqueUncertainty, value);
  }
  return uniqueUncertainty;
}

function readNativeActionRiderOutcomes(action) {
  const fail = reason => {
    throw nativeErrorWithOwnData(
      'STRATEGY_NATIVE_ACTION_RIDER_OUTCOMES_INVALID',
      'native action riderOutcomes must be an own data property when present',
      { reason },
      NATIVE_SNAPSHOT_TYPE_ERROR
    );
  };
  if (!action || typeof action !== 'object') fail('action_not_record');
  let isArray;
  try {
    isArray = NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(action);
  } catch (error) {
    nativeActionInputFailure('action', 'array_type_reflection_failed', error);
  }
  if (isArray) fail('action_not_record');
  let descriptor;
  try {
    descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(action, 'riderOutcomes');
  } catch (_error) {
    fail('own_descriptor_unavailable');
  }
  if (descriptor) {
    if (!nativeSnapshotHasOwn(descriptor, 'value')) {
      fail('own_accessor');
    }
    return descriptor.value == null ? {} : descriptor.value;
  }

  // A missing field retains the legacy empty-outcome behavior, but an
  // inherited value is never allowed to supply action effects. Walk only
  // descriptors: inherited accessors are identified without invoking them.
  let prototype;
  try {
    prototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(action);
  } catch (_error) {
    fail('prototype_unavailable');
  }
  let depth = 0;
  while (prototype !== null) {
    if (depth >= 64) fail('prototype_chain_too_deep');
    let inherited;
    try {
      inherited = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, 'riderOutcomes');
    } catch (_error) {
      fail('prototype_descriptor_unavailable');
    }
    if (inherited) fail('inherited');
    try {
      prototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(prototype);
    } catch (_error) {
      fail('prototype_unavailable');
    }
    depth += 1;
  }
  return {};
}

function nativeActionInputFailure(field, reason, cause = null) {
  throw nativeErrorWithOwnData(
    'STRATEGY_NATIVE_ACTION_INPUT_INVALID',
    'Native action input must be an own data property',
    { field, reason, ...(cause ? { cause } : {}) },
    NATIVE_SNAPSHOT_TYPE_ERROR
  );
}

const NATIVE_ACTION_SNAPSHOT_MAX_DEPTH = 16;
const NATIVE_ACTION_SNAPSHOT_MAX_NODES = 2048;
const NATIVE_ACTION_SNAPSHOT_MAX_MEMBERS = 128;
const NATIVE_ACTION_SNAPSHOT_MAX_ARRAY_LENGTH = 256;
const NATIVE_ACTION_SNAPSHOT_MAX_KEY_LENGTH = 256;
const NATIVE_ACTION_SNAPSHOT_MAX_STRING_LENGTH = 16384;
const NATIVE_ACTION_SNAPSHOT_MAX_STRING_UNITS = 65536;

function snapshotNativeMechanicSourceFieldStates(value, state, depth) {
  if (depth > NATIVE_ACTION_SNAPSHOT_MAX_DEPTH) {
    nativeMechanicStateFailure('sourceFieldStates', 'invalid_member');
  }
  state.nodes += 1;
  if (state.nodes > NATIVE_ACTION_SNAPSHOT_MAX_NODES) {
    nativeMechanicStateFailure('sourceFieldStates', 'invalid_member');
  }

  let array;
  let prototype;
  let ownKeys;
  try {
    array = NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(value);
    prototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(value);
    if (!array) ownKeys = NATIVE_SNAPSHOT_REFLECT_OWN_KEYS(value);
  } catch (_reflectionError) {
    nativeMechanicStateFailure('sourceFieldStates', 'reflection_failure');
  }
  if (!value || array || (prototype !== Object.prototype && prototype !== null
      && prototype !== NATIVE_SNAPSHOT_SAFE_RECORD_PROTOTYPE)) {
    nativeMechanicStateFailure('sourceFieldStates', 'invalid_record');
  }
  if (ownKeys.length > NATIVE_SOURCE_FIELD_STATES_MAX_KEYS) {
    nativeMechanicStateFailure('sourceFieldStates', 'too_many_members');
  }

  // Validate the entire untrusted key list against the R244 producer schema
  // before invoking any per-key descriptor trap. An unknown later key must
  // not allow earlier descriptors to be read first.
  for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
    const key = ownKeys[keyIndex];
    if (typeof key !== 'string' || key.length > 128) {
      nativeMechanicStateFailure('sourceFieldStates', 'invalid_member');
    }
    let allowedField = false;
    for (let allowedIndex = 0; allowedIndex < NATIVE_SOURCE_FIELD_STATE_ALLOWED_FIELDS.length; allowedIndex += 1) {
      if (NATIVE_SOURCE_FIELD_STATE_ALLOWED_FIELDS[allowedIndex] === key) {
        allowedField = true;
        break;
      }
    }
    if (!allowedField) nativeMechanicStateFailure('sourceFieldStates', 'unknown_member');
  }

  const snapshot = NATIVE_SNAPSHOT_OBJECT_CREATE(NATIVE_SNAPSHOT_SAFE_RECORD_PROTOTYPE);
  for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
    const key = ownKeys[keyIndex];
    let descriptor;
    try {
      descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
    } catch (_reflectionError) {
      nativeMechanicStateFailure('sourceFieldStates', 'reflection_failure');
    }
    if (!descriptor || !descriptor.enumerable
        || !nativeSnapshotHasOwn(descriptor, 'value')
        || typeof descriptor.value !== 'string') {
      nativeMechanicStateFailure('sourceFieldStates', 'invalid_member');
    }
    state.stringUnits += key.length + descriptor.value.length;
    if (descriptor.value.length > NATIVE_ACTION_SNAPSHOT_MAX_STRING_LENGTH
        || state.stringUnits > NATIVE_ACTION_SNAPSHOT_MAX_STRING_UNITS) {
      nativeMechanicStateFailure('sourceFieldStates', 'invalid_member');
    }
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(snapshot, key, {
      value: descriptor.value,
      writable: true,
      enumerable: true,
      configurable: true
    });
  }
  return snapshot;
}

function nativeSnapshotStringHasSuffix(value, suffix) {
  if (typeof value !== 'string' || typeof suffix !== 'string'
      || suffix.length > value.length) return false;
  const start = value.length - suffix.length;
  for (let index = 0; index < suffix.length; index += 1) {
    if (value[start + index] !== suffix[index]) return false;
  }
  return true;
}

function snapshotNativeActionValue(
  value, field, context = null, depth = 0,
  recordPrototype = NATIVE_SNAPSHOT_ACTION_RECORD_PROTOTYPE
) {
  const state = context || { active: new NATIVE_SNAPSHOT_WEAKSET(), nodes: 0, stringUnits: 0 };
  const type = typeof value;
  if (type === 'string') {
    if (value.length > NATIVE_ACTION_SNAPSHOT_MAX_STRING_LENGTH) {
      nativeActionInputFailure(field, 'string_limit_exceeded');
    }
    state.stringUnits += value.length;
    if (state.stringUnits > NATIVE_ACTION_SNAPSHOT_MAX_STRING_UNITS) {
      nativeActionInputFailure(field, 'string_budget_exceeded');
    }
    return value;
  }
  if (value === null || type === 'undefined' || type === 'number'
      || type === 'boolean' || type === 'bigint') {
    return value;
  }
  if (type !== 'object') nativeActionInputFailure(field, 'unsupported_value_type');
  if (nativeSnapshotStringHasSuffix(field, '.sourceFieldStates')) {
    return snapshotNativeMechanicSourceFieldStates(value, state, depth);
  }
  if (depth > NATIVE_ACTION_SNAPSHOT_MAX_DEPTH) {
    nativeActionInputFailure(field, 'nested_depth_exceeded');
  }

  state.nodes += 1;
  if (state.nodes > NATIVE_ACTION_SNAPSHOT_MAX_NODES) {
    nativeActionInputFailure(field, 'nested_graph_too_large');
  }
  if (NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_WEAKSET_HAS, state.active, [value])) {
    nativeActionInputFailure(field, 'cyclic_record');
  }

  let array;
  let prototype;
  try {
    array = NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(value);
    prototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(value);
  } catch (error) {
    nativeActionInputFailure(field, 'prototype_reflection_failed', error);
  }

  // Accept ordinary records across realms (their Object.prototype has a null
  // prototype), but do not silently serialize class instances or host objects.
  if (!array && prototype !== null) {
    let ordinaryPrototype = false;
    try {
      ordinaryPrototype = prototype && NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(prototype) === null;
    } catch (error) {
      nativeActionInputFailure(field, 'prototype_reflection_failed', error);
    }
    if (!ordinaryPrototype) nativeActionInputFailure(field, 'unsupported_record_type');
  }

  let ownKeys;
  try {
    ownKeys = NATIVE_SNAPSHOT_REFLECT_OWN_KEYS(value);
  } catch (error) {
    nativeActionInputFailure(field, 'own_keys_reflection_failed', error);
  }
  if (ownKeys.length > NATIVE_ACTION_SNAPSHOT_MAX_MEMBERS + (array ? 1 : 0)) {
    nativeActionInputFailure(field, 'too_many_members');
  }

  let output;
  let arrayLength = null;
  if (array) {
    let lengthDescriptor;
    try {
      lengthDescriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
    } catch (error) {
      nativeActionInputFailure(field, 'descriptor_reflection_failed', error);
    }
    if (!lengthDescriptor || !nativeSnapshotHasOwn(lengthDescriptor, 'value')
        || !NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value) || lengthDescriptor.value < 0
        || lengthDescriptor.value > NATIVE_ACTION_SNAPSHOT_MAX_ARRAY_LENGTH) {
      nativeActionInputFailure(field, 'array_length_invalid');
    }
    arrayLength = lengthDescriptor.value;
    output = [];
    output.length = arrayLength;
  } else {
    // Match structuredClone's ordinary plain-record prototype for resolver
    // payloads. Every member is still copied only from an own data descriptor;
    // accessors and caller-controlled prototype values are never traversed.
    output = NATIVE_SNAPSHOT_OBJECT_CREATE(recordPrototype);
  }

  NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_WEAKSET_ADD, state.active, [value]);
  try {
    for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
      const key = ownKeys[keyIndex];
      if (array && key === 'length') continue;
      let descriptor;
      try {
        descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
      } catch (error) {
        nativeActionInputFailure(field, 'descriptor_reflection_failed', error);
      }
      if (!descriptor) nativeActionInputFailure(field, 'descriptor_missing');

      if (typeof key !== 'string') {
        if (descriptor.enumerable) nativeActionInputFailure(field, 'symbol_member');
        continue;
      }

      if (array) {
        const index = nativeSnapshotIsArrayIndex(key) ? NATIVE_SNAPSHOT_NUMBER(key) : -1;
        if (!NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(index) || index < 0 || index >= arrayLength) {
          if (descriptor.enumerable) nativeActionInputFailure(field + '.' + key, 'array_extra_member');
          continue;
        }
        // Structured clone reads array indices even when they are non-enumerable.
        // Capture every own index and reject accessors before the clone can [[Get]] it.
      } else if (!descriptor.enumerable) {
        continue;
      }
      if (key.length > NATIVE_ACTION_SNAPSHOT_MAX_KEY_LENGTH) {
        nativeActionInputFailure(field, 'member_key_too_long');
      }
      state.stringUnits += key.length;
      if (state.stringUnits > NATIVE_ACTION_SNAPSHOT_MAX_STRING_UNITS) {
        nativeActionInputFailure(field, 'string_budget_exceeded');
      }

      if (!nativeSnapshotHasOwn(descriptor, 'value')) {
        nativeActionInputFailure(field + '.' + key, 'accessor');
      }
      const nested = snapshotNativeActionValue(descriptor.value, field + '.' + key, state, depth + 1, recordPrototype);
      const preserveTokenDescriptor = key === 'tokens' || key === 'tokensMax'
        || nativeSnapshotStringHasSuffix(field, '.tokens') || nativeSnapshotStringHasSuffix(field, '.tokensMax');
      NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(output, key, {
        value: nested,
        writable: preserveTokenDescriptor ? descriptor.writable === true : true,
        enumerable: true,
        configurable: preserveTokenDescriptor ? descriptor.configurable === true : true
      });
    }
  } finally {
    NATIVE_SNAPSHOT_REFLECT_APPLY(NATIVE_SNAPSHOT_WEAKSET_DELETE, state.active, [value]);
  }
  return output;
}

function snapshotNativeActionData(action) {
  if (!action || typeof action !== 'object') {
    nativeActionInputFailure('action', 'not_record');
  }
  let isArray;
  try {
    isArray = NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(action);
  } catch (error) {
    nativeActionInputFailure('action', 'array_type_reflection_failed', error);
  }
  if (isArray) nativeActionInputFailure('action', 'not_record');

  let ownKeys;
  try {
    ownKeys = NATIVE_SNAPSHOT_REFLECT_OWN_KEYS(action);
  } catch (error) {
    nativeActionInputFailure('action', 'own_keys_reflection_failed', error);
  }
  if (ownKeys.length > 64) nativeActionInputFailure('action', 'too_many_members');

  // Retain the caller's key order in an indexed descriptor table. Do not
  // iterate a Map or a caller-produced key array after any nested Proxy trap
  // has had an opportunity to replace shared collection iterators.
  const descriptorRecords = [];
  let tokenDescriptor = null;
  let resourceDescriptor = null;
  for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
    const key = ownKeys[keyIndex];
    let descriptor;
    try {
      descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(action, key);
    } catch (error) {
      nativeActionInputFailure('action', 'descriptor_reflection_failed', error);
    }
    if (!descriptor) nativeActionInputFailure('action', 'descriptor_missing');
    nativeSnapshotWriteArrayIndex(descriptorRecords, keyIndex, { key, descriptor });
    if (key === 'tokenTransition') tokenDescriptor = descriptor;
    if (key === 'resourceTransition') resourceDescriptor = descriptor;
  }

  const nestedSnapshotState = {
    active: new NATIVE_SNAPSHOT_WEAKSET(),
    nodes: 1,
    stringUnits: 0
  };
  let tokenTransition = undefined;
  if (tokenDescriptor?.enumerable) {
    if (!nativeSnapshotHasOwn(tokenDescriptor, 'value')) {
      nativeActionInputFailure('tokenTransition', 'accessor');
    }
    // Keep the source token record attached only until the shared transaction
    // contract captures and confirms its six own-data fields. It is replaced
    // with the detached validated ledger before resolver dispatch.
    tokenTransition = tokenDescriptor.value;
  }

  // resourceTransition is another nested caller-owned record. Capture only
  // the operands consumed by the canonical Engine reducer before
  // structuredClone(), which would otherwise invoke nested getters.
  let resourceTransition = undefined;
  if (resourceDescriptor?.enumerable) {
    if (!nativeSnapshotHasOwn(resourceDescriptor, 'value')) {
      nativeActionInputFailure('resourceTransition', 'accessor');
    }
    resourceTransition = snapshotNativeActionValue(
      snapshotResourceTransition(resourceDescriptor.value),
      'action.resourceTransition', nestedSnapshotState
    );
  }

  // Match object-spread's enumerable-field semantics without invoking the
  // caller's [[Get]] trap. The validated action becomes a private ordinary
  // record before structuredClone and resolver execution.
  const snapshot = {};
  for (let descriptorIndex = 0; descriptorIndex < descriptorRecords.length; descriptorIndex += 1) {
    const { key, descriptor } = descriptorRecords[descriptorIndex];
    if (key === 'tokenTransition' || key === 'riderOutcomes' || !descriptor.enumerable) continue;
    if (typeof key !== 'string') nativeActionInputFailure('action', 'symbol_member');
    if (key.length > NATIVE_ACTION_SNAPSHOT_MAX_KEY_LENGTH) {
      nativeActionInputFailure('action', 'member_key_too_long');
    }
    nestedSnapshotState.stringUnits += key.length;
    if (nestedSnapshotState.stringUnits > NATIVE_ACTION_SNAPSHOT_MAX_STRING_UNITS) {
      nativeActionInputFailure('action', 'string_budget_exceeded');
    }
    if (!nativeSnapshotHasOwn(descriptor, 'value')) {
      nativeActionInputFailure('action.' + key, 'accessor');
    }
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(snapshot, key, {
      value: key === 'resourceTransition'
        ? resourceTransition
        : snapshotNativeActionValue(descriptor.value, 'action.' + key, nestedSnapshotState),
      writable: true,
      enumerable: true,
      configurable: true
    });
  }
  // Define an own property even when the caller omitted the field. This
  // prevents an inherited tokenTransition from supplying a hidden ledger;
  // validateTokenTransition will retain the established missing-ledger error.
  NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(snapshot, 'tokenTransition', {
    value: tokenTransition,
    writable: true,
    enumerable: true,
    configurable: true
  });
  return snapshot;
}


/**
 * Snapshot the Native roster in two phases. First trigger and retain every
 * combatant ownKeys result; only after all caller-owned row traps have run do
 * we read per-row descriptors. This prevents a later row from installing an
 * accessor on an earlier row between that row's key scan and descriptor read.
 * The descriptor values are copied into private records and are the only
 * values subsequently passed to the Engine.
 */
// Preserve the resolver-owned token error contract before the broader
// detached roster validator classifies other malformed fields. This pass reads
// only the returned Array's own length/slot descriptors and each row's own
// token descriptors; it never performs [[Get]] on caller-controlled values.
function preflightResolverTokenLedgerDescriptors(roster) {
  let lengthDescriptor;
  try {
    lengthDescriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(roster, 'length');
  } catch (error) {
    nativeMechanicStateFailure('roster', 'reflection_failure');
  }
  if (!lengthDescriptor || !nativeSnapshotHasOwn(lengthDescriptor, 'value')
      || !NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0
      || lengthDescriptor.value > NATIVE_ACTION_SNAPSHOT_MAX_ARRAY_LENGTH) {
    nativeMechanicStateFailure('roster', 'invalid_length');
  }
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    let slot;
    try {
      slot = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(roster, String(index));
    } catch (error) {
      nativeMechanicStateFailure('roster[' + index + ']', 'reflection_failure');
    }
    if (!slot) continue;
    if (!nativeSnapshotHasOwn(slot, 'value')) {
      nativeMechanicStateFailure('roster[' + index + ']', 'accessor');
    }
    const unit = slot.value;
    if (!unit || typeof unit !== 'object' || NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(unit)) continue;
    readTokenLedgerDescriptor(unit, 'tokens');
    readTokenLedgerDescriptor(unit, 'tokensMax', { required: false });
  }
}

function snapshotNativeCombatantRoster(roster, {
  requiredOwnDataFields = [],
  requiredOwnDataFieldUnitId = null
} = {}) {
  function isRequiredOwnDataField(field, descriptors) {
    let listed = false;
    for (let index = 0; index < requiredOwnDataFields.length; index += 1) {
      if (requiredOwnDataFields[index] === field) {
        listed = true;
        break;
      }
    }
    if (!listed) return false;
    if (requiredOwnDataFieldUnitId == null) return true;
    const idDescriptor = descriptors && descriptors.id;
    if (!idDescriptor || !nativeSnapshotHasOwn(idDescriptor, 'value')) return false;
    const idValue = idDescriptor.value;
    if (typeof idValue !== 'string' && typeof idValue !== 'number') return false;
    return String(idValue) === requiredOwnDataFieldUnitId;
  }
  let isArray;
  try {
    isArray = NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(roster);
  } catch (error) {
    nativeMechanicStateFailure('roster', 'reflection_failure');
  }
  if (!isArray) nativeMechanicStateFailure('roster', 'not_array');

  let lengthDescriptor;
  let rootKeys;
  try {
    lengthDescriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(roster, 'length');
    rootKeys = NATIVE_SNAPSHOT_REFLECT_OWN_KEYS(roster);
  } catch (error) {
    nativeMechanicStateFailure('roster', 'reflection_failure');
  }
  if (!lengthDescriptor || !nativeSnapshotHasOwn(lengthDescriptor, 'value')
      || !NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0
      || lengthDescriptor.value > NATIVE_ACTION_SNAPSHOT_MAX_ARRAY_LENGTH) {
    nativeMechanicStateFailure('roster', 'invalid_length');
  }
  const rosterLength = lengthDescriptor.value;
  if (rootKeys.length > NATIVE_ACTION_SNAPSHOT_MAX_ARRAY_LENGTH + 1) {
    nativeMechanicStateFailure('roster', 'too_many_members');
  }

  const rowInfos = new NATIVE_SNAPSHOT_ARRAY(rosterLength);
  for (let slot = 0; slot < rosterLength; slot += 1) {
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(rowInfos, String(slot), {
      value: null, writable: true, enumerable: true, configurable: true
    });
  }
  for (let keyIndex = 0; keyIndex < rootKeys.length; keyIndex += 1) {
    const key = rootKeys[keyIndex];
    if (key === 'length') continue;
    let descriptor;
    try {
      descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(roster, key);
    } catch (error) {
      nativeMechanicStateFailure('roster', 'reflection_failure');
    }
    if (!descriptor) nativeMechanicStateFailure('roster', 'descriptor_missing');
    if (typeof key !== 'string') {
      if (descriptor.enumerable) nativeMechanicStateFailure('roster', 'invalid_member');
      continue;
    }
    const index = nativeSnapshotIsArrayIndex(key) ? NATIVE_SNAPSHOT_NUMBER(key) : -1;
    if (!NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(index) || index < 0 || index >= rosterLength) {
      if (descriptor.enumerable) nativeMechanicStateFailure('roster', 'invalid_member');
      continue;
    }
    if (!nativeSnapshotHasOwn(descriptor, 'value')) {
      nativeMechanicStateFailure('roster[' + index + ']', 'accessor');
    }
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(rowInfos, String(index), {
      value: { unit: descriptor.value, ownKeys: null, prototype: null, descriptors: null },
      writable: true, enumerable: true, configurable: true
    });
  }

  // Run every row's ownKeys trap before collecting any row descriptor. A
  // later row cannot retroactively turn an already-captured ledger value into
  // a getter that the clone will evaluate.
  for (let unitIndex = 0; unitIndex < rosterLength; unitIndex += 1) {
    const info = rowInfos[unitIndex];
    if (!info) continue;
    const unit = info.unit;
    if (!unit || typeof unit !== 'object') {
      nativeMechanicStateFailure('roster', 'unit_not_record');
    }
    let unitIsArray;
    let ownKeys;
    try {
      unitIsArray = NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(unit);
      if (!unitIsArray) ownKeys = NATIVE_SNAPSHOT_REFLECT_OWN_KEYS(unit);
    } catch (error) {
      nativeMechanicStateFailure('roster', 'reflection_failure');
    }
    if (unitIsArray) nativeMechanicStateFailure('roster', 'unit_not_record');
    if (ownKeys.length > NATIVE_COMBATANT_MAX_KEYS) {
      nativeMechanicStateFailure('roster', 'too_many_members');
    }
    for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
      const key = ownKeys[keyIndex];
      if (typeof key === 'string' && key.length > 128) {
        nativeMechanicStateFailure('roster', 'invalid_member');
      }
    }
    info.ownKeys = ownKeys;
  }

  // Capture row prototypes only after all ownKeys traps have completed.
  for (let unitIndex = 0; unitIndex < rosterLength; unitIndex += 1) {
    const info = rowInfos[unitIndex];
    if (!info) continue;
    let prototype;
    try {
      prototype = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(info.unit);
    } catch (error) {
      nativeMechanicStateFailure('roster', 'prototype_reflection_failure');
    }
    let unsupportedPrototype = false;
    if (prototype !== null) {
      let parent;
      try {
        parent = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(prototype);
      } catch (error) {
        nativeMechanicStateFailure('roster', 'prototype_reflection_failure');
      }
      unsupportedPrototype = parent !== null;
    }
    info.prototype = prototype;
    info.unsupportedPrototype = unsupportedPrototype;
  }

  // Collect every top-level descriptor for every row before recursively
  // copying any nested values. Later descriptor traps may mutate source rows,
  // but cannot change the descriptor.value already retained here.
  for (let unitIndex = 0; unitIndex < rosterLength; unitIndex += 1) {
    const info = rowInfos[unitIndex];
    if (!info) continue;
    const descriptors = NATIVE_SNAPSHOT_OBJECT_CREATE(null);
    for (let keyIndex = 0; keyIndex < info.ownKeys.length; keyIndex += 1) {
      const key = info.ownKeys[keyIndex];
      let descriptor;
      try {
        descriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(info.unit, key);
      } catch (error) {
        nativeActionInputFailure('roster[' + unitIndex + ']', 'descriptor_reflection_failed', error);
      }
      if (!descriptor) nativeActionInputFailure('roster[' + unitIndex + ']', 'descriptor_missing');
      if (typeof key !== 'string') {
        if (descriptor.enumerable) nativeActionInputFailure('roster[' + unitIndex + ']', 'symbol_member');
        continue;
      }
      NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(descriptors, key, {
        value: descriptor,
        writable: true,
        enumerable: true,
        configurable: true
      });
    }
    info.descriptors = descriptors;
  }

  function hasInheritedField(prototype, field) {
    let current = prototype;
    for (let depth = 0; current !== null; depth += 1) {
      if (depth >= 64) {
        if (isLedgerField(field)) {
          nativeLedgerStateFailure(field, 'prototype_chain_invalid');
        }
        nativeMechanicStateFailure(field, 'prototype_chain_invalid');
      }
      let inherited;
      try {
        inherited = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(current, field);
      } catch (error) {
        if (isLedgerField(field)) nativeLedgerStateFailure(field, 'prototype_descriptor_failure', error);
        nativeMechanicStateFailure(field, 'prototype_descriptor_failure');
      }
      if (inherited) return true;
      try {
        current = NATIVE_SNAPSHOT_OBJECT_GET_PROTOTYPE_OF(current);
      } catch (error) {
        if (isLedgerField(field)) nativeLedgerStateFailure(field, 'prototype_reflection_failure', error);
        nativeMechanicStateFailure(field, 'prototype_reflection_failure');
      }
    }
    return false;
  }

  function isLedgerField(field) {
    for (let index = 0; index < NATIVE_TOKEN_RESOURCE_LEDGER_FIELDS.length; index += 1) {
      if (NATIVE_TOKEN_RESOURCE_LEDGER_FIELDS[index] === field) return true;
    }
    return false;
  }
  function isMechanicField(field) {
    for (let index = 0; index < NATIVE_COMBATANT_MECHANIC_FIELDS.length; index += 1) {
      if (NATIVE_COMBATANT_MECHANIC_FIELDS[index] === field) return true;
    }
    return false;
  }

  const sourceRows = new NATIVE_SNAPSHOT_ARRAY(rosterLength);
  for (let slot = 0; slot < rosterLength; slot += 1) {
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(sourceRows, String(slot), {
      value: null, writable: true, enumerable: true, configurable: true
    });
  }
  for (let unitIndex = 0; unitIndex < rosterLength; unitIndex += 1) {
    const info = rowInfos[unitIndex];
    if (!info) continue;
    const sourceRow = NATIVE_SNAPSHOT_OBJECT_CREATE(NATIVE_SNAPSHOT_SAFE_RECORD_PROTOTYPE);
    const descriptors = info.descriptors;
    for (let keyIndex = 0; keyIndex < info.ownKeys.length; keyIndex += 1) {
      const key = info.ownKeys[keyIndex];
      if (typeof key !== 'string') continue;
      const descriptor = descriptors[key];
      if (!descriptor) nativeActionInputFailure('roster[' + unitIndex + '].' + key, 'descriptor_missing');
      const ledgerField = isLedgerField(key);
      const mechanicField = isMechanicField(key);
      if (!descriptor.enumerable) {
        if (ledgerField) nativeLedgerStateFailure(key, 'non_enumerable');
        if (isRequiredOwnDataField(key, descriptors)) {
          throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_STATE_INVALID', key, 'non_enumerable');
        }
        if (mechanicField) nativeMechanicStateFailure(key, 'accessor_or_non_enumerable');
        continue;
      }
      if (!nativeSnapshotHasOwn(descriptor, 'value')) {
        if (ledgerField) nativeLedgerStateFailure(key, 'accessor');
        if (isRequiredOwnDataField(key, descriptors)) {
          throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_STATE_INVALID', key, 'accessor');
        }
        if (mechanicField) nativeMechanicStateFailure(key, 'accessor_or_non_enumerable');
        nativeActionInputFailure('roster[' + unitIndex + '].' + key, 'accessor');
      }
      const value = descriptor.value;
      if (ledgerField && value !== null
          && (typeof value === 'object' || typeof value === 'function' || typeof value === 'symbol')) {
        nativeLedgerStateFailure(key, 'non_scalar_value');
      }
      const preserveTokenDescriptor = key === 'tokens' || key === 'tokensMax';
      NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(sourceRow, key, {
        value,
        writable: preserveTokenDescriptor ? descriptor.writable === true : true,
        enumerable: true,
        configurable: preserveTokenDescriptor ? descriptor.configurable === true : true
      });
    }

    for (let requiredIndex = 0; requiredIndex < requiredOwnDataFields.length; requiredIndex += 1) {
      const field = requiredOwnDataFields[requiredIndex];
      if (!isRequiredOwnDataField(field, descriptors)) continue;
      if (!nativeSnapshotHasOwn(descriptors, field)) {
        throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_STATE_INVALID', field, 'missing_own_data');
      }
    }

    // Structured clone used to drop inherited token/resource and mechanic
    // aliases silently. Preserve the existing fail-closed own-data contract.
    for (let fieldIndex = 0; fieldIndex < NATIVE_TOKEN_RESOURCE_LEDGER_FIELDS.length; fieldIndex += 1) {
      const field = NATIVE_TOKEN_RESOURCE_LEDGER_FIELDS[fieldIndex];
      if (!nativeSnapshotHasOwn(sourceRow, field) && hasInheritedField(info.prototype, field)) {
        nativeLedgerStateFailure(field, 'inherited');
      }
    }
    for (let fieldIndex = 0; fieldIndex < NATIVE_COMBATANT_MECHANIC_FIELDS.length; fieldIndex += 1) {
      const field = NATIVE_COMBATANT_MECHANIC_FIELDS[fieldIndex];
      // The historical contract ignores an inherited sourceFieldStates
      // sidecar; retain that distinction while still rejecting inherited
      // mechanic values consumed directly by the Engine.
      if (field === 'sourceFieldStates') continue;
      if (!nativeSnapshotHasOwn(sourceRow, field) && hasInheritedField(info.prototype, field)) {
        nativeMechanicStateFailure(field, 'inherited');
      }
    }
    // Classify protected inherited aliases before applying the generic custom
    // prototype rule. Token/resource and mechanic fields have stable typed
    // failures that must not be hidden by a broader prototype disposition.
    if (info.unsupportedPrototype) {
      nativeActionInputFailure('roster[' + unitIndex + ']', 'unsupported_record_type');
    }
    nativeSnapshotWriteArrayIndex(sourceRows, unitIndex, sourceRow);
  }

  const snapshotState = {
    active: new NATIVE_SNAPSHOT_WEAKSET(),
    nodes: 1,
    stringUnits: 0
  };
  const detachedRoster = new NATIVE_SNAPSHOT_ARRAY(rosterLength);
  for (let slot = 0; slot < rosterLength; slot += 1) {
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(detachedRoster, String(slot), {
      value: undefined, writable: true, enumerable: true, configurable: true
    });
  }
  for (let unitIndex = 0; unitIndex < rosterLength; unitIndex += 1) {
    if (!sourceRows[unitIndex]) continue;
    nativeSnapshotWriteArrayIndex(detachedRoster, unitIndex, snapshotNativeActionValue(
      sourceRows[unitIndex], 'roster[' + unitIndex + ']', snapshotState, 1,
      NATIVE_SNAPSHOT_SAFE_RECORD_PROTOTYPE
    ));
  }

  const mechanicStateUncertainty = validateNativeMechanicState(detachedRoster);
  validateNativeLedgerState(detachedRoster);
  return { detachedRoster, mechanicStateUncertainty };
}

/**
 * Create a native V4 action transition callback for chooseStrategicMoveStochastic.
 *
 * Attack actions run through resolveAttack (including sampled crit, retaliation
 * crit, evasion and explicitly supplied procs). `procCatalogComplete: true` is
 * mandatory: an empty proc list is not treated as proof that no proc was
 * eligible. Tokens are debited/gained only from the explicit tokenTransition
 * record. Non-attack actions require injected capture-backed resolvers.
 */
function createNativeActionTransition({ actionResolvers, publicEventProjector = defaultPublicOutcome } = {}) {
  if (typeof publicEventProjector !== 'function') throw new TypeError('publicEventProjector must be a function');
  // Match the live R245 boundary: capture-backed defaults plus validated
  // explicit overrides. This rejects null, inherited maps and accessors
  // without invoking caller getters before a search transition is created.
  const resolverTable = composeCaptureBackedActionResolvers(actionResolvers);

  return function nativeActionTransition(rosterInput, action, context = {}) {
    let rosterIsArray;
    try {
      rosterIsArray = NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(rosterInput);
    } catch (error) {
      nativeMechanicStateFailure('roster', 'reflection_failure', error);
    }
    if (!rosterIsArray) throw new TypeError('native action transition requires a roster array');
    if (!(context.rng instanceof RandomStream)) throw new TypeError('native action transition requires the search RandomStream');
    // Snapshot the entire caller-owned graph once at the Native boundary.
    // The exact Engine-branded value drives both Aegis participant selection
    // and resolveAttack(), which will reuse it without reflecting the caller.
    const riderOutcomes = snapshotRiderOutcomes(readNativeActionRiderOutcomes(action));
    // Snapshot enumerable action fields through own descriptors. Object spread
    // would invoke page/caller getters (including top-level tokenTransition)
    // before the bridge has established the token ledger contract.
    // snapshotNativeActionData already detaches every consumed action field.
    // It deliberately leaves tokenTransition attached until the shared token
    // contract can validate the original bounded own-descriptor read set; do
    // not recursively snapshot that one deferred field a second time here.
    const actionSnapshot = snapshotNativeActionData(action);
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(actionSnapshot, 'riderOutcomes', {
      value: riderOutcomes, enumerable: true, configurable: true, writable: true
    });
    action = actionSnapshot;
    const { detachedRoster: detachedSnapshotRoster, mechanicStateUncertainty } =
      snapshotNativeCombatantRoster(rosterInput);
    // The Native own-descriptor boundary has detached and validated every
    // combatant. Re-clone that private graph through Effects' bounded own-data
    // snapshotter and brand the new identities before any Poison/Bleed
    // consumer needs to distinguish a trusted missing legacy field from an
    // untrusted caller Proxy. Source absence is preserved; no status clock or
    // Aegis ledger is fabricated by this identity handoff.
    const detachedRoster = cloneNativeSnapshotCombatants(detachedSnapshotRoster);
    // Event projection retains the exact pre-action roster without passing the
    // original caller graph to structuredClone. A combatant Proxy may be valid
    // at this boundary even when the platform's structured clone rejects it.
    const beforeStateSnapshot = snapshotNativeActionValue(
      detachedRoster, 'beforeStateSnapshot', null, 0, NATIVE_SNAPSHOT_SAFE_RECORD_PROTOTYPE
    );
    // The Native adapter owns the committed action snapshot. Preserve the
    // private Aegis capability only for participants whose current roster
    // contains an Aegis link, plus the actor/recipients of a new Aegis cast.
    // Unrelated teammates, enemies and vacant slots stay on the ordinary
    // detached-data path; the Engine expiry hook receives only the branded
    // participant subset.
    const aegisParticipantIds = new NATIVE_SNAPSHOT_SET();
    for (let unitIndex = 0; unitIndex < detachedRoster.length; unitIndex += 1) {
      const unit = detachedRoster[unitIndex];
      const ledger = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'aegisProtections');
      if (!ledger) continue;
      if (!nativeSnapshotHasOwn(ledger, 'value')) {
        validateAegisProtectionState(unit);
        continue;
      }
      if (ledger.value == null) continue;
      if (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(ledger.value)) {
        validateAegisProtectionState(unit);
        continue;
      }
      if (ledger.value.length > 0) nativeSnapshotSetAdd(aegisParticipantIds, String(unit.id));
    }
    if (action.skill?.name === 'Aegis Intervention') {
      nativeSnapshotSetAdd(aegisParticipantIds, String(action.actorId));
      const aegisDescriptor = riderOutcomes && typeof riderOutcomes === 'object'
        ? NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(riderOutcomes, 'aegisProtection') : null;
      const aegisOutcome = aegisDescriptor
        && nativeSnapshotHasOwn(aegisDescriptor, 'value')
        ? aegisDescriptor.value : null;
      const recipientsDescriptor = aegisOutcome && typeof aegisOutcome === 'object'
        ? NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(aegisOutcome, 'recipientIds') : null;
      const recipientIds = recipientsDescriptor
        && nativeSnapshotHasOwn(recipientsDescriptor, 'value')
        ? recipientsDescriptor.value : null;
      if (NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(recipientIds)) {
        for (let recipientIndex = 0; recipientIndex < recipientIds.length; recipientIndex += 1) {
          nativeSnapshotSetAdd(aegisParticipantIds, String(recipientIds[recipientIndex]));
        }
      }
    }
    let roster = detachedRoster;
    if (aegisParticipantIds.size > 0) {
      // Do not dispatch through Array.prototype after a caller-owned roster
      // ownKeys trap. It can replace find/filter/map before actor/target lookup.
      const participants = [];
      for (let participantIndex = 0; participantIndex < detachedRoster.length; participantIndex += 1) {
        const unit = detachedRoster[participantIndex];
        if (nativeSnapshotSetHas(aegisParticipantIds, String(unit.id))) {
          nativeSnapshotAppendArrayValue(participants, unit);
        }
      }
      const brandedParticipants = cloneAegisEngineOwnedCombatants(participants);
      // Populate the lookup directly: Map(arrayOfPairs) consumes the page's
      // potentially poisoned Array iterator in this same-realm transition.
      const brandedById = new NATIVE_SNAPSHOT_MAP();
      for (let participantIndex = 0; participantIndex < brandedParticipants.length; participantIndex += 1) {
        const participant = brandedParticipants[participantIndex];
        nativeSnapshotMapSet(brandedById, String(participant.id), participant);
      }
      const substitutedRoster = new NATIVE_SNAPSHOT_ARRAY(detachedRoster.length);
      for (let unitIndex = 0; unitIndex < detachedRoster.length; unitIndex += 1) {
        const unit = detachedRoster[unitIndex];
        nativeSnapshotWriteArrayIndex(
          substitutedRoster, unitIndex, nativeSnapshotMapGet(brandedById, String(unit.id)) || unit
        );
      }
      roster = substitutedRoster;
    }
    const actor = byId(roster, action.actorId, 'actor');
    if (actor.alive !== true || !(actor.hp > 0)) throw new RangeError(`actor ${actor.id} is not alive`);
    const turnBonusDeclared = action.turnBonusDeclared == null
      ? nativeSnapshotHasOwn(action, 'turnBonus')
      : action.turnBonusDeclared === true;
    if (!turnBonusDeclared) {
      throw nativeErrorWithOwnData(
        'STRATEGY_TURN_BONUS_UNDECLARED',
        `action ${action.skill.name} must explicitly declare turnBonus`
      );
    }
    const resourceTransitionDeclared = action.resourceTransitionDeclared == null
      ? nativeSnapshotHasOwn(action, 'resourceTransition')
      : action.resourceTransitionDeclared === true;
    if (!resourceTransitionDeclared) {
      throw nativeErrorWithOwnData(
        'STRATEGY_RESOURCE_TRANSITION_UNDECLARED',
        `action ${action.skill.name} must explicitly declare resourceTransition (object or null)`
      );
    }
    const token = validateTokenTransition(
      actor,
      action.tokenTransition,
      action.skill.name,
      action.skill.cost,
      action.skill.kind !== 'atk' && Boolean(resolverTable[action.skill.name] || resolverTable[action.skill.kind]),
      nativeSnapshotHasOwn(action.skill, 'cost')
    );
    NativeTokenTransitionContract.validateNativeTokenReadinessEvidence({ action, transition: token });

    // The shared validator has now confirmed the original source read set
    // against the exact normalized Native settlement. Do not let a resolver
    // observe the caller-owned record (or its Proxy traps) after preflight.
    const detachedActionTokenTransition = {};
    for (let fieldIndex = 0; fieldIndex < NATIVE_TOKEN_TRANSITION_FIELDS.length; fieldIndex += 1) {
      const field = NATIVE_TOKEN_TRANSITION_FIELDS[fieldIndex];
      NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(detachedActionTokenTransition, field, {
        value: token[field],
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(action, 'tokenTransition', {
      value: detachedActionTokenTransition,
      enumerable: true,
      configurable: true,
      writable: true
    });

    if (token.costPhase === 'before_action') actor.tokens = token.afterCost;

    let result = null;
    let uncertainty = nativeSnapshotCopyArrayValues(mechanicStateUncertainty);
    let lifecycleUncertainty = [];
    if (action.skill.kind === 'atk') {
      const defender = byId(roster, action.targetId, 'target');
      validateNativeCombatant(actor, `attacker ${actor.id}`, { role: 'attacker' });
      validateNativeCombatant(defender, `defender ${defender.id}`, { role: 'defender' });
      if (defender.alive !== true || !(defender.hp > 0)) throw new RangeError(`target ${defender.id} is not alive`);
      if (String(defender.side) === String(actor.side)) throw new TypeError('attack target must be on the opposing side');
      result = resolveAttack({
        attacker: actor,
        defender,
        skill: action.skill,
        turnBonus: action.turnBonus,
        rng: context.rng,
        eventKey: context.eventKey || action.eventKey,
        modifiers: action.modifiers || {},
        procConfig: action.procConfig || [],
        combatants: roster,
        resourceTransition: action.resourceTransition ?? null,
        riderOutcomes
      });
      uncertainty = mergeUniqueArrayValues(
        mechanicStateUncertainty,
        NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(result.uncertainty) ? result.uncertainty : []
      );
      // Lifecycle-only Aegis uncertainty is event metadata, not a deterministic
      // action failure: the current hit is fully resolved and remains evaluable.
      if (NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(result.lifecycleUncertainty)) {
        lifecycleUncertainty = mergeUniqueArrayValues(lifecycleUncertainty, result.lifecycleUncertainty);
      }
      if (action.procCatalogComplete !== true) nativeSnapshotAppendArrayValue(uncertainty, 'complete eligible-proc inventory/probabilities not declared');
      const procRows = NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(action.procConfig) ? action.procConfig : [];
      for (let procIndex = 0; procIndex < procRows.length; procIndex += 1) {
        const proc = procRows[procIndex];
        if (!proc || typeof proc !== 'object' || proc.chance == null || !NATIVE_SNAPSHOT_NUMBER_IS_FINITE(Number(proc.chance))) {
          nativeSnapshotAppendArrayValue(uncertainty, `proc probability missing:${proc?.name || 'unnamed'}`);
        }
      }
      // The same Engine-owned contract is used by direct deterministic policy
      // and Native stochastic search; unknown future proc outcomes cannot look
      // like resolved zero effects in either consumer.
      uncertainty = mergeUniqueArrayValues(uncertainty, collectProcResolutionUncertainty(result.procs));
    } else {
      // Explicit caller resolvers take precedence over built-in partial
      // capture-backed resolvers; callers may supply a more complete native
      // formula when they possess additional state inputs.
      const resolver = resolverTable[action.skill.name] || resolverTable[action.skill.kind];
      if (typeof resolver !== 'function') {
        throw nativeErrorWithOwnData(
          'STRATEGY_UNSUPPORTED_NATIVE_ACTION',
          `no native V4 resolver supplied for ${action.skill.kind} skill ${action.skill.name}`,
          null,
          NATIVE_SNAPSHOT_TYPE_ERROR
        );
      }
      // Keep a deep immutable baseline. The resolver intentionally receives
      // the mutable working roster, so passing `roster` itself as the baseline
      // would alias in-place mutations and defeat the manifest validator.
      // Keep the exact detached record prototypes in the resolver baseline.
      // structuredClone normalizes null-prototype own-data snapshots to ordinary
      // objects, which would make unchanged nested Engine ledgers (for example
      // effects rows) compare as mutations after the Native pre-clone boundary.
      const resolverBefore = snapshotNativeActionValue(
        roster, 'resolverBefore', null, 0, NATIVE_SNAPSHOT_SAFE_RECORD_PROTOTYPE
      );
      // Snapshot source-owned effect rows by recipient and exact own-data
      // record. This survives resolvers that return a cloned state graph while
      // distinguishing a new grant, which has no pre-action snapshot.
      const preActionTimedEffectSnapshots = [];
      const preActionTimedEffectUnitIds = [];
      for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
        const unit = roster[rosterIndex];
        const idField = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'id');
        const effectsField = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'effects');
        if (!idField || !nativeSnapshotHasOwn(idField, 'value')
            || !effectsField || !nativeSnapshotHasOwn(effectsField, 'value')
            || !NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(effectsField.value)) continue;
        const lengthField = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(effectsField.value, 'length');
        if (!lengthField || !nativeSnapshotHasOwn(lengthField, 'value')
            || !NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(lengthField.value) || lengthField.value < 0) continue;
        const snapshots = [];
        for (let index = 0; index < lengthField.value; index += 1) {
          const slot = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(effectsField.value, String(index));
          if (!slot || !nativeSnapshotHasOwn(slot, 'value')
              || !slot.value || typeof slot.value !== 'object' || NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(slot.value)) continue;
          const applierField = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(slot.value, 'applierId');
          if (!applierField || !nativeSnapshotHasOwn(applierField, 'value')
              || applierField.value == null || String(applierField.value) !== String(actor.id)) continue;
          nativeSnapshotAppendArrayValue(snapshots, snapshotNativeActionValue(
            slot.value, 'timedEffectSnapshot', null, 0, NATIVE_SNAPSHOT_SAFE_RECORD_PROTOTYPE
          ));
        }
        if (snapshots.length) {
          nativeSnapshotAppendArrayValue(preActionTimedEffectUnitIds, String(idField.value));
          nativeSnapshotAppendArrayValue(preActionTimedEffectSnapshots, snapshots);
        }
      }
      const output = resolver({
        state: roster,
        action: snapshotNativeActionValue(action, 'resolverAction'),
        actor,
        target: action.targetId == null ? null : byId(roster, action.targetId, 'target'),
        targetIds: (() => {
          const sourceIds = action.targetIds || [];
          const targetIds = [];
          for (let index = 0; index < sourceIds.length; index += 1) {
            nativeSnapshotAppendArrayValue(targetIds, String(sourceIds[index]));
          }
          return targetIds;
        })(),
        rng: context.rng,
        eventKey: context.eventKey || action.eventKey,
        scenarioIndex: context.scenarioIndex,
        ply: context.ply,
        lastAction: context.lastAction || null
      });
      if (!output || typeof output !== 'object' || !NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(output.afterState)) {
        throw new TypeError(`native resolver for ${action.skill.name} must return { afterState, uncertainty, mutations }`);
      }
      // Canonicalize a comparison-only copy through own descriptors. Do not
      // replace the resolver's actual output: Engine-owned Aegis participants
      // and any private state brands remain attached to the returned graph.
      preflightResolverTokenLedgerDescriptors(output.afterState);
      const resolverAfterStateForComparison = snapshotNativeCombatantRoster(output.afterState, {
        requiredOwnDataFields: token?.gainOnlyIfActorAlive === true ? ['alive'] : [],
        requiredOwnDataFieldUnitId: token?.gainOnlyIfActorAlive === true ? String(action.actorId) : null
      }).detachedRoster;
      validateResolverMutation(resolverBefore, resolverAfterStateForComparison, output, action, token);
      // Match the attack resolver's source-action clock at the post-action
      // boundary. Restrict it to pre-existing rows so an effect granted by
      // this non-attack action is not consumed by its own casting action.
      const eligibleEffectRows = new NATIVE_SNAPSHOT_WEAKSET();
      for (let snapshotOwnerIndex = 0; snapshotOwnerIndex < preActionTimedEffectUnitIds.length; snapshotOwnerIndex += 1) {
        const unitId = preActionTimedEffectUnitIds[snapshotOwnerIndex];
        const snapshots = preActionTimedEffectSnapshots[snapshotOwnerIndex];
        let unit = null;
        for (let afterIndex = 0; afterIndex < output.afterState.length; afterIndex += 1) {
          if (String(output.afterState[afterIndex].id) === unitId) { unit = output.afterState[afterIndex]; break; }
        }
        const effectsField = unit ? NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'effects') : null;
        if (!effectsField || !nativeSnapshotHasOwn(effectsField, 'value')
            || !NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(effectsField.value)) continue;
        const lengthField = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(effectsField.value, 'length');
        if (!lengthField || !nativeSnapshotHasOwn(lengthField, 'value')
            || !NATIVE_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(lengthField.value) || lengthField.value < 0) continue;
        const outputRows = [];
        const outputRowSnapshots = [];
        for (let index = 0; index < lengthField.value; index += 1) {
          const slot = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(effectsField.value, String(index));
          if (slot && nativeSnapshotHasOwn(slot, 'value')
              && slot.value && typeof slot.value === 'object' && !NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(slot.value)) {
            nativeSnapshotAppendArrayValue(outputRows, slot.value);
            // Resolver outputs may preserve detached null-prototype records or
            // return a structured clone with ordinary prototypes. Normalize
            // only the comparison copy; retain original row identity for the
            // eligible-effect WeakSet below.
            nativeSnapshotAppendArrayValue(outputRowSnapshots, snapshotNativeActionValue(
              slot.value, 'timedEffectOutput', null, 0, NATIVE_SNAPSHOT_SAFE_RECORD_PROTOTYPE
            ));
          }
        }
        const groups = [];
        for (let snapshotIndex = 0; snapshotIndex < snapshots.length; snapshotIndex += 1) {
          const snapshot = snapshots[snapshotIndex];
          let group = null;
          for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
            if (isDeepStrictEqual(groups[groupIndex].snapshot, snapshot)) { group = groups[groupIndex]; break; }
          }
          if (group) group.count += 1;
          else nativeSnapshotAppendArrayValue(groups, { snapshot, count: 1 });
        }
        for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
          const group = groups[groupIndex];
          const matches = [];
          for (let outputIndex = 0; outputIndex < outputRows.length; outputIndex += 1) {
            if (isDeepStrictEqual(outputRowSnapshots[outputIndex], group.snapshot)) {
              nativeSnapshotAppendArrayValue(matches, outputRows[outputIndex]);
            }
          }
          if (matches.length !== 0 && matches.length !== group.count) {
            throw nativeErrorWithOwnData(
              'STRATEGY_NATIVE_TIMED_EFFECT_IDENTITY_UNRESOLVED',
              'Native non-attack resolver left an ambiguous copied/replaced source-owned timed-effect row',
              { unitId }
            );
          }
          for (let matchIndex = 0; matchIndex < matches.length; matchIndex += 1) {
            nativeSnapshotWeakSetAdd(eligibleEffectRows, matches[matchIndex]);
          }
        }
      }
      const expiredSourceEffects = advanceApplierAction(output.afterState, actor.id, {
        eligibleEffectRows,
        advanceAegis: false
      });
      // Aegis is source-action-owned: even a non-attack action by the protector
      // consumes one unit of its remaining protection duration after the action.
      // Resolver outputs are detached simulation records, not necessarily
      // Engine-branded participants. Revive and other Effects lifecycle
      // consumers still require an exact Engine-owned identity after this
      // resolver boundary, even when the roster has no Aegis links.
      let hasAegisLedger = false;
      for (let unitIndex = 0; unitIndex < output.afterState.length && !hasAegisLedger; unitIndex += 1) {
        const unit = output.afterState[unitIndex];
        const descriptor = unit && typeof unit === 'object'
          ? NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'aegisProtections') : null;
        if (!descriptor) continue;
        if (!nativeSnapshotHasOwn(descriptor, 'value')) {
          validateAegisProtectionState(unit);
        }
        if (descriptor.value == null) continue;
        if (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(descriptor.value)) validateAegisProtectionState(unit);
        hasAegisLedger = descriptor.value.length > 0;
      }
      if (hasAegisLedger) {
        output.afterState = cloneAegisEngineOwnedCombatants(output.afterState);
        const aegisExpired = advanceAegisProtectionAction(output.afterState, actor.id);
        if (aegisExpired.length) output.aegisExpired = aegisExpired;
      }
      if (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(output.uncertainty)) {
        nativeSnapshotAppendArrayValue(uncertainty, `resolver uncertainty ledger missing:${action.skill.name}`);
      } else uncertainty = mergeUniqueArrayValues(mechanicStateUncertainty, output.uncertainty);
      // A dead Aegis protector can be revived while its source-action clock is
      // still pending. Captures establish the dead-protector no-redirect case,
      // but do not establish whether Revive restores interception. Continue the
      // transition while carrying that precise uncertainty into the branch.
      const revivedIds = [];
      for (let beforeIndex = 0; beforeIndex < resolverBefore.length; beforeIndex += 1) {
        const beforeUnit = resolverBefore[beforeIndex];
        let afterUnit = null;
        for (let afterIndex = 0; afterIndex < output.afterState.length; afterIndex += 1) {
          if (String(output.afterState[afterIndex].id) === String(beforeUnit.id)) {
            afterUnit = output.afterState[afterIndex];
            break;
          }
        }
        if (beforeUnit.alive === false && Number(beforeUnit.hp) === 0
            && afterUnit?.alive === true && Number(afterUnit.hp) > 0) {
          nativeSnapshotAppendArrayValue(revivedIds, String(beforeUnit.id));
        }
      }
      for (let revivedIndex = 0; revivedIndex < revivedIds.length; revivedIndex += 1) {
        const protectorId = revivedIds[revivedIndex];
        let hasPendingAegis = false;
        for (let recipientIndex = 0; recipientIndex < output.afterState.length && !hasPendingAegis; recipientIndex += 1) {
          const recipient = output.afterState[recipientIndex];
          if (String(recipient.id) !== protectorId) {
            const links = validateAegisProtectionState(recipient);
            for (let linkIndex = 0; linkIndex < links.length; linkIndex += 1) {
              const link = links[linkIndex];
              if (Number(link.actionsRemaining) > 0 && String(link.protectorId) === protectorId) {
                hasPendingAegis = true;
                break;
              }
            }
          }
        }
        if (hasPendingAegis) nativeSnapshotAppendArrayValue(lifecycleUncertainty,
          `aegis_protector_revival_reactivation_unresolved:${protectorId}`);
      }
      result = { ...output, expiredSourceEffects,
        uncertainty: nativeSnapshotCopyArrayValues(uncertainty),
        lifecycleUncertainty: nativeSnapshotCopyArrayValues(lifecycleUncertainty) };
      const afterActor = byId(output.afterState, action.actorId, 'post-action actor');
      result.resourceEvent = applyResourceTransition(afterActor, action.resourceTransition);
      const finished = finish(output.afterState, action, result, token, uncertainty,
        beforeStateSnapshot, publicEventProjector, context, lifecycleUncertainty);
      // finish() publishes a detached post-settlement snapshot. Re-establish
      // Native Effects ownership for both ordinary and Aegis-bearing results;
      // the general clone preserves source absence and re-owns an existing
      // Aegis ledger without inventing one.
      finished.afterState = cloneNativeSnapshotCombatants(finished.afterState);
      return finished;
    }

    const finished = finish(roster, action, result, token, uncertainty,
      beforeStateSnapshot, publicEventProjector, context, lifecycleUncertainty);
    // Attack actions also return through finish() directly. Restore the
    // Effects ownership brands after its verified detached settlement snapshot,
    // exactly as the capture-backed non-attack resolver path does above.
    finished.afterState = cloneNativeSnapshotCombatants(finished.afterState);
    return finished;
  };
}

function assertNativeTokenSettlementRosterPostcondition(beforeSettlement, afterSettlement, actorId, tokenResult) {
  // The token writer can encounter a Proxy returned by a custom resolver.
  // Its set trap may acknowledge the token write while also mutating HP,
  // effects, cooldowns or another combatant through a closure. Verify the
  // entire detached roster, allowing only the declared actor token pair to
  // change, before any result/event is published.
  const expectedActor = byId(beforeSettlement, actorId, 'pre-settlement actor');
  const tokensDescriptor = NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(expectedActor, 'tokens');
  if (!tokensDescriptor || !nativeSnapshotHasOwn(tokensDescriptor, 'value')) {
    throw tokenLedgerError('STRATEGY_TOKEN_LEDGER_WRITE_FAILED', 'tokens', 'post_settlement_snapshot_missing');
  }
  NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(expectedActor, 'tokens', {
    ...tokensDescriptor,
    value: tokenResult.after
  });
  const tokensMaxDescriptor =
    NATIVE_SNAPSHOT_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(expectedActor, 'tokensMax');
  if (!tokensMaxDescriptor || tokensMaxDescriptor.value == null) {
    NATIVE_SNAPSHOT_OBJECT_DEFINE_PROPERTY(expectedActor, 'tokensMax', tokensMaxDescriptor
      ? { ...tokensMaxDescriptor, value: tokenResult.max }
      : { value: tokenResult.max, writable: true, enumerable: true, configurable: true });
  }
  if (!isDeepStrictEqual(beforeSettlement, afterSettlement)) {
    throw tokenLedgerError(
      'STRATEGY_TOKEN_LEDGER_WRITE_FAILED', 'roster', 'collateral_state_mutation'
    );
  }
}

function finish(afterState, action, result, token, uncertainty, beforeState, publicEventProjector, context, lifecycleUncertainty = []) {
  if (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(afterState)) throw new TypeError('native action result must contain a full afterState roster');
  const tokenStateOptions = token?.gainOnlyIfActorAlive === true
    ? { requiredOwnDataFields: ['alive'], requiredOwnDataFieldUnitId: String(action.actorId) }
    : {};
  const beforeSettlement = snapshotNativeCombatantRoster(afterState, tokenStateOptions).detachedRoster;
  // The snapshot itself is an untrusted descriptor observation when a resolver
  // returned a Proxy. Reconcile its token checkpoint to the prepared ledger
  // before using it as the collateral-mutation baseline; a one-shot descriptor
  // lie must not be normalized into an accepted pre-settlement balance.
  const actorBeforeSettlement = byId(beforeSettlement, action.actorId, 'pre-settlement actor');
  const observedTokensAtSettlement = readTokenLedgerDescriptor(actorBeforeSettlement, 'tokens').value;
  const expectedTokensAtSettlement = token.costPhase === 'before_action'
    ? token.afterCost : token.before;
  if (!NATIVE_SNAPSHOT_OBJECT_IS(observedTokensAtSettlement, expectedTokensAtSettlement)) {
    throw nativeErrorWithOwnData(
      'STRATEGY_TOKEN_LEDGER_CONFLICT',
      `actor ${action.actorId} token value changed outside the declared action ledger`,
      { expected: expectedTokensAtSettlement, actual: observedTokensAtSettlement }
    );
  }
  const actorAfter = byId(afterState, action.actorId, 'post-action actor');
  const tokenResult = applyTokenGain(actorAfter, token);
  let afterSettlement;
  try {
    afterSettlement = snapshotNativeCombatantRoster(afterState, tokenStateOptions).detachedRoster;
  } catch (error) {
    throw tokenLedgerError(
      'STRATEGY_TOKEN_LEDGER_WRITE_FAILED', 'roster', 'post_settlement_snapshot_invalid', error
    );
  }
  assertNativeTokenSettlementRosterPostcondition(
    beforeSettlement, afterSettlement, action.actorId, tokenResult
  );
  // Publish only the detached state that passed the postcondition. Do not let
  // a stateful resolver Proxy run additional traps while events or callers
  // consume the completed action result.
  afterState = afterSettlement;
  const events = publicEventProjector({
    action: snapshotNativeActionValue(action, 'publicEventAction'),
    result,
    tokenResult,
    beforeState: snapshotNativeActionValue(beforeState, 'publicEventBeforeState'),
    afterState: snapshotNativeActionValue(afterState, 'publicEventAfterState'),
    scenarioIndex: context.scenarioIndex,
    ply: context.ply
  });
  if (!NATIVE_SNAPSHOT_ARRAY_IS_ARRAY(events)) throw new TypeError('publicEventProjector must return an array');
  let projectedEvents = events;
  if (lifecycleUncertainty.length) {
    projectedEvents = [];
    for (let eventIndex = 0; eventIndex < events.length; eventIndex += 1) {
      const event = events[eventIndex];
      nativeSnapshotAppendArrayValue(projectedEvents, event && typeof event === 'object'
        ? { ...event, lifecycleUncertainty: mergeUniqueArrayValues(event.lifecycleUncertainty || [], lifecycleUncertainty) }
        : event);
    }
  }
  return { afterState, events: projectedEvents, uncertainty };
}

/**
 * Wire native V4 actions to the explicit two-side interleaved 5v5 scheduler.
 * When a search begins at a current snapshot, the search root actor is checked
 * against initialActorId / initialActorIdProvider (normally state.turn.key).
 * Native runtime callers must explicitly select cycleEligibility; for audited
 * 5v5 use cycle_frozen and supply/confirm the initial eligible roster. The caller
 * still supplies exact action legality,
 * owner-turn preparation and between-action effect scheduling. This is an
 * adapter, not a full game loop. Callers must explicitly select dynamic or
 * cycle_frozen eligibility. The capture-audited 5v5 model uses cycle_frozen;
 * callers must provide the exact initial cycle roster or confirm the supplied
 * roster is the cycle snapshot. Other modes are not certified by that audit.
 */
function createNativeStochasticSearchRuntime({
  combatants,
  sideOrder,
  positionField = 'position',
  legalActionsProvider,
  prepareActorTurn = null,
  turnLifecycle = null,
  initialActorId = null,
  initialActorIdProvider = null,
  cycleEligibility = null,
  initialCycleEligibleActorIds = null,
  initialCycleEligibleActorIdsProvider = null,
  cycleStartConfirmed = false,
  advanceState,
  actionResolvers = {},
  publicEventProjector = defaultPublicOutcome,
  maxCycles = 8
} = {}) {
  if (typeof advanceState !== 'function') throw new TypeError('exact advanceState callback is required');
  if (turnLifecycle != null && (!turnLifecycle || typeof turnLifecycle.prepareActorTurn !== 'function'
      || typeof turnLifecycle.finalizeActorTurn !== 'function')) {
    throw new TypeError('turnLifecycle must expose prepareActorTurn and finalizeActorTurn');
  }
  if (turnLifecycle != null && prepareActorTurn != null) {
    throw new TypeError('provide turnLifecycle or prepareActorTurn, not both');
  }
  const resolvedPrepareActorTurn = turnLifecycle ? turnLifecycle.prepareActorTurn : prepareActorTurn;
  if (!nativeSnapshotArrayIncludes(['dynamic', 'cycle_frozen'], cycleEligibility)) {
    throw new TypeError("native interleaved runtime requires explicit cycleEligibility: 'cycle_frozen' (capture-audited 5v5) or 'dynamic' (uncertified fallback)");
  }
  const order = buildInterleavedTurnOrder(combatants, { sideOrder, positionField });
  const turnProvider = createInterleavedTurnProvider({
    order, legalActionsProvider, prepareActorTurn: resolvedPrepareActorTurn,
    initialActorId, initialActorIdProvider, maxCycles,
    cycleEligibility, initialCycleEligibleActorIds,
    initialCycleEligibleActorIdsProvider, cycleStartConfirmed,
    cloneOwnedRoster: cloneCombatantsPreservingExistingOwnership
  });
  return {
    order,
    transitionAction: createNativeActionTransition({ actionResolvers, publicEventProjector }),
    turnProvider,
    advanceState,
    // The outer advanceState callback must invoke this exactly once after the
    // actor's action at its independently established phase boundary.
    finalizeActorTurn: turnLifecycle ? turnLifecycle.finalizeActorTurn : null
  };
}

module.exports = {
  createNativeActionTransition,
  createNativeStochasticSearchRuntime,
  defaultPublicOutcome,
  projectNativeTokenSettlementDecisionSourceBinding,
  createCaptureBackedActionResolvers,
  composeCaptureBackedActionResolvers,
  assertCaptureBackedActionResolverTable,
  validateNativeCombatant,
  validateResolverMutation,
  REQUIRED_NATIVE_STAT_FIELDS
};

