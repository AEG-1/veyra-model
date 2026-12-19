
'use strict';

const { effectivePenetration, armorChannels, exchangeBase, deterministicDamage, resolveCrit, clashScore, barFactor, jsRound } = __require("src/core/combat_math.js");
const { RandomStream, trigger } = __require("src/core/random_triggers.js");
const { applyDamage, applyAegisInterventionRedirect, applyAegisProtectionToRecipients, prepareAegisProtectionBatch, cloneAegisEngineOwnedCombatants, cloneCombatantsPreservingExistingOwnership, validateAegisProtectionState, addShield, applyHeal, addPoison, addStun, addBleed, addFrostfire, finalWishBurst, fireballSplash, addRain, meteorCast, reviveUnit, applyCritCurse, applyVarkhorynCurse, activateManaShield, oathshieldOnStun, stripShield, assertShieldDamageResolvable,
  assertNoActiveReviveShieldLayer, assertDivineBarrierGrantReady, applyDivineBarrierShield,
  applyDivineBarrierShieldToRecipients, applyRunicMomentumShield, validateRunicMomentumLayerState, validateCompleteShieldLedgerState, inspectShieldLedger, applyLoggedHeal, applyBlessedRecoveryCleanseOutcome,
  applyRuneboundSlashShield, validateRuneboundSlashLayerState, assertRuneboundSlashGrantReady,
  runicSkillCoGrantSpec, applyRunicSkillShieldCoGrantBundle, validateRunicSkillCoGrantBundleState,
  assertSupportShieldGrantReady, applyRadiantGuardShield, applySacredOathShield, applyRadiantGuardSacredOathBundle,
  validateRadiantGuardShieldLayerState, validateSacredOathShieldLayerState, validateRadiantGuardSacredOathBundleState,
  applyTimedModifier, activeModifier, activeOutgoingDamageModifier, activeAdditiveModifier, activeModifierFrom, advanceApplierAction,
  applyTaunt,
  cleanseBurnDamagePenalty, mirrorAegisCounter, clericPassive, resolveCombatClass, markChaos, isPoisonActive } = __require("src/core/effects.js");
const { getSkill } = __require("src/core/skill_rules.js");
const { runtimeFrostfireRate } = __require("src/core/frostfire_profiles.js");
const { readAdvancedResource, readAdvancedResourceNameAndState, applyResourceTransition, snapshotResourceTransition } = __require("src/core/advanced_resource.js");

// Status-proc configuration is inspected during browser Engine setup, which
// may occur after same-realm page code has poisoned Array iteration. Capture
// the Set intrinsics before that boundary and populate sets by indexed reads.
const ENGINE_SET_CONSTRUCTOR = Set;
const ENGINE_SET_HAS = Set.prototype.has;
const ENGINE_SET_ADD = Set.prototype.add;
const ENGINE_REFLECT_APPLY = Reflect.apply;
const ENGINE_REFLECT_OWN_KEYS = Reflect.ownKeys;
const ENGINE_OBJECT_CONSTRUCTOR = Object;
const ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const ENGINE_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const ENGINE_OBJECT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const ENGINE_OBJECT_IS = Object.is;
const ENGINE_OBJECT_CREATE = Object.create;
const ENGINE_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const ENGINE_TYPE_ERROR = TypeError;
const ENGINE_OBJECT_FREEZE = Object.freeze;
const ENGINE_NUMBER_IS_FINITE = Number.isFinite;
const ENGINE_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const ENGINE_ARRAY_IS_ARRAY = Array.isArray;
const ENGINE_ARRAY_CONSTRUCTOR = Array;
const ENGINE_STRING_CONSTRUCTOR = String;

function engineSetHas(set, value) {
  return ENGINE_REFLECT_APPLY(ENGINE_SET_HAS, set, [value]);
}
function engineSetAdd(set, value) {
  return ENGINE_REFLECT_APPLY(ENGINE_SET_ADD, set, [value]);
}
function engineSetFromArray(values) {
  const result = new ENGINE_SET_CONSTRUCTOR();
  for (let index = 0; index < values.length; index += 1) engineSetAdd(result, values[index]);
  return result;
}



// Final Wish's poison burst is a separate, shield-piercing post-hit damage
// transaction. Capture-backed Aegis cases split this burst independently of
// the primary hit: floor(amount / 2) remains on the protected recipient and
// the remainder is redirected to the live protector.
function finalWishBurstWithAegis(target, protector, { evaded = false, aegisOverkillPolicy = null } = {}) {
  if (evaded || !target || target.alive !== true || !isPoisonActive(target)) {
    return finalWishBurst(target, { evaded });
  }
  // A protector defeated by the primary exchange is dormant for subsequent
  // interception; preserve Final Wish's normal recipient-only behavior.
  if (!protector || protector.alive !== true) {
    return { ...finalWishBurst(target, { evaded }),
      aegisPostHitDisposition: 'protector_defeated_before_post_hit_full_recipient' };
  }
  const incomingDamage = Number(target.maxHP) * 0.02;
  if (!Number.isFinite(incomingDamage) || incomingDamage < 0
      || !Number.isFinite(Number(target.hp)) || !Number.isFinite(Number(protector.hp))
      || target.hp < 0 || protector.hp < 0) {
    const error = new Error('Final Wish Aegis burst requires finite target HP and max-HP inputs');
    error.code = 'STRATEGY_FINAL_WISH_AEGIS_STATE_INVALID';
    throw error;
  }
  if (aegisOverkillPolicy !== null
      && !['cap_at_each_participant_hp', 'redistribute_overflow_to_other_participant'].includes(aegisOverkillPolicy)) {
    const error = new TypeError('Final Wish Aegis overkill policy is unsupported');
    error.code = 'STRATEGY_FINAL_WISH_AEGIS_OVERKILL_POLICY_INVALID';
    error.aegisOverkillPolicy = aegisOverkillPolicy;
    throw error;
  }
  const recipientShare = Math.floor(incomingDamage / 2);
  const protectorShare = incomingDamage - recipientShare;
  const recipientOverflow = Math.max(0, recipientShare - target.hp);
  const protectorOverflow = Math.max(0, protectorShare - protector.hp);
  if ((recipientOverflow > 0 || protectorOverflow > 0) && aegisOverkillPolicy === null) {
    const error = new Error('Final Wish Aegis burst would overkill a participant; simultaneous lethal allocation is unresolved');
    error.code = 'STRATEGY_FINAL_WISH_AEGIS_OVERKILL_UNRESOLVED';
    error.incomingDamage = incomingDamage;
    error.recipientShare = recipientShare;
    error.protectorShare = protectorShare;
    error.recipientHP = target.hp;
    error.protectorHP = protector.hp;
    throw error;
  }
  // Final Wish carries ignore_shield=1. The hypothesis policies change only
  // how an over-cap share is allocated; they do not add shield absorption.
  // Redistribute only to HP that remains after the recipient's initial share;
  // if both participants are already over cap, neither has spare capacity.
  const redistribute = aegisOverkillPolicy === 'redistribute_overflow_to_other_participant';
  const recipientSpareCapacity = Math.max(0, target.hp - recipientShare);
  const protectorSpareCapacity = Math.max(0, protector.hp - protectorShare);
  const reallocatedToProtector = redistribute
    ? Math.min(recipientOverflow, protectorSpareCapacity) : 0;
  const reallocatedToRecipient = redistribute
    ? Math.min(protectorOverflow, recipientSpareCapacity) : 0;
  const recipientAppliedShare = recipientShare
    - reallocatedToProtector + reallocatedToRecipient;
  const protectorAppliedShare = protectorShare
    - reallocatedToRecipient + reallocatedToProtector;
  const recipientResult = applyDamage(target, recipientAppliedShare, {
    ignoreShield: true, source: 'Final Wish', tag: 'poison_burst'
  });
  const protectorResult = applyDamage(protector, protectorAppliedShare, {
    ignoreShield: true, source: 'Final Wish', tag: 'poison_burst'
  });
  const dealtTotal = recipientResult.dealt + protectorResult.dealt;
  const wastedDamage = incomingDamage - dealtTotal;
  if (wastedDamage < 0 || !Number.isFinite(wastedDamage)) {
    const error = new Error('Final Wish Aegis burst allocation did not conserve its input');
    error.code = 'STRATEGY_FINAL_WISH_AEGIS_CONSERVATION_FAILURE';
    throw error;
  }
  return {
    triggered: true, source: 'Final Wish', tag: 'poison_burst',
    input: incomingDamage, blocked: 0, postShieldDamage: recipientAppliedShare,
    dealt: recipientResult.dealt, hpBefore: recipientResult.hpBefore,
    hpAfter: recipientResult.hpAfter, hpDelta: recipientResult.hpDelta,
    killed: recipientResult.killed, revived: recipientResult.revived,
    revivedHP: recipientResult.revivedHP,
    aegisPostHitDisposition: 'split_recipient_floor_protector_remainder',
    aegisRedirect: {
      incomingDamage, recipientId: String(target.id), protectorId: String(protector.id),
      recipientShare, protectorShare, overkillPolicy: aegisOverkillPolicy,
      recipientOverflow, protectorOverflow,
      reallocatedToRecipient,
      reallocatedToProtector,
      wastedDamage, recipientResult, protectorResult,
      blockedTotal: 0, dealtTotal,
      ignoreShield: true, reconciled: true
    }
  };
}

const STATUS_PROC_INVALID_FIELDS = new WeakMap();
const STATUS_PROC_CONFIG_SNAPSHOTS = new WeakSet();
const STATUS_PROC_RECORD_SNAPSHOTS = new WeakSet();
const STATUS_PROC_HEADER_FIELDS = Object.freeze(['effect', 'name', 'chance', 'recipient']);

// These proc families have a documented amount/formula but no observed trigger
// eligibility. Never turn a caller-supplied chance (including Keraunion's
// estimate-only 0.3) into a random event until a same-event trigger is bound.
const NON_SAMPLED_STATUS_PROC_TRIGGER_REASONS = Object.freeze({
  palladion_reflection: 'trigger_eligibility_unknown',
  mirror_aegis_counter: 'trigger_eligibility_unknown',
  varkhoryn_crit_curse: 'trigger_eligibility_unknown',
  cleric_passive: 'trigger_eligibility_unknown',
  keraunion_thunder_chain: 'estimate_only_do_not_sample',
  // Mana Shield has a known amount formula, but catalog chance alone is not
  // an observed actor trigger profile for this event.
  mana_shield: 'actor_trigger_profile_required_no_sample'
});
const STATUS_PROC_PAYLOAD_FIELDS = Object.freeze({
  poison: Object.freeze(['duration']),
  frostfire: Object.freeze(['rate', 'totalDamage', 'duration', 'useObservedProfile', 'unitId']),
  stun: Object.freeze(['duration', 'oathshieldRate', 'oathshieldRecipientId',
    'oathshieldMaxLevel', 'oathshieldBalanceProfile']),
  bleed: Object.freeze(['stacks', 'duration']),
  mana_shield: Object.freeze(['coreAttackUsed', 'rate', 'flatBonus']),
  crit_curse: Object.freeze(['chancePenalty', 'damagePenalty', 'duration', 'source']),
  varkhoryn_curse: Object.freeze(['curse', 'duration', 'source']),
  varkhoryn_crit_curse: Object.freeze([]),
  cleric_passive: Object.freeze([])
});

// Keep proc-outcome interpretation shared by Native and deterministic policy
// consumers. A missing or unknown applied status is not a resolved no-op.
const PROC_RESOLUTION_UNRESOLVED_STATUSES = Object.freeze([
  'unknown_frostfire_rate_or_amount',
  'unknown_shield_rate',
  'unknown_shield_core_attack_used',
  'unknown_shield_flat_bonus',
  'varkhoryn_outcome_required',
  'mana_shield_refresh_lower_grant_unresolved',
  'mana_shield_generic_overlap_unresolved',
  'unsupported_proc_effect',
  'trigger_eligibility_unknown_no_sample'
]);
const PROC_RESOLUTION_SUCCESS_STATUSES = Object.freeze([
  'resolved', 'applied', 'activated', 'refreshed', 'no_frostfire_damage'
]);
const PROC_RESOLUTION_KNOWN_NO_APPLICATION_STATUSES = Object.freeze([
  'not_applied_evaded',
  'not_applied_recipient_unavailable'
]);

// Deterministic preview must send only explicitly non-sampled or
// unregistered effects through resolveAttack so its typed unresolved outcome
// reaches the shared policy consumer. Other non-certain registered procs stay
// deferred for the separate luck/sampling path.
function requiresNonSampledProcResolution(effect) {
  if (typeof effect !== 'string' || !effect.trim()) return true;
  return !Object.prototype.hasOwnProperty.call(STATUS_PROC_PAYLOAD_FIELDS, effect)
    || Object.prototype.hasOwnProperty.call(NON_SAMPLED_STATUS_PROC_TRIGGER_REASONS, effect);
}

function collectProcResolutionUncertainty(procResults) {
  if (!Array.isArray(procResults)) return [];
  const uncertainty = [];
  const ownData = (record, key) => {
    if (!record || typeof record !== 'object') return { kind: 'invalid' };
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(record, key);
    } catch (_reflectionError) {
      return { kind: 'invalid' };
    }
    if (!descriptor) return { kind: 'missing' };
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) return { kind: 'invalid' };
    return { kind: 'value', value: descriptor.value };
  };
  const safeLabel = record => {
    const name = ownData(record, 'name');
    if (name.kind === 'value' && typeof name.value === 'string' && name.value.trim()) return name.value;
    const effect = ownData(record, 'effect');
    if (effect.kind === 'value' && typeof effect.value === 'string' && effect.value.trim()) return effect.value;
    return 'unnamed';
  };
  for (let procIndex = 0; procIndex < procResults.length; procIndex += 1) {
    const procResult = procResults[procIndex];
    const label = safeLabel(procResult);
    // trigger() and forcedTrigger() produce an explicit boolean. A false
    // result is a known non-trigger, not missing applied-outcome evidence.
    const triggered = ownData(procResult, 'triggered');
    if (triggered.kind === 'value' && triggered.value === false) continue;

    const applied = ownData(procResult, 'applied');
    if (applied.kind === 'missing') {
      uncertainty.push(`proc resolution status missing:${label}:applied`);
      continue;
    }
    if (applied.kind !== 'value' || !applied.value || typeof applied.value !== 'object') {
      uncertainty.push(`proc resolution status invalid:${label}:applied`);
      continue;
    }
    const status = ownData(applied.value, 'status');
    if (status.kind === 'missing') {
      uncertainty.push(`proc resolution status missing:${label}:status`);
      continue;
    }
    if (status.kind !== 'value' || typeof status.value !== 'string' || !status.value.trim()) {
      uncertainty.push(`proc resolution status invalid:${label}:status`);
      continue;
    }
    if (PROC_RESOLUTION_SUCCESS_STATUSES.includes(status.value)
        || PROC_RESOLUTION_KNOWN_NO_APPLICATION_STATUSES.includes(status.value)) continue;
    const disposition = PROC_RESOLUTION_UNRESOLVED_STATUSES.includes(status.value)
      ? 'unresolved' : 'status unrecognized';
    uncertainty.push(`proc resolution ${disposition}:${label}:${status.value}`);
  }
  return uncertainty;
}

const STATUS_PROC_MAX_PROTOTYPE_DEPTH = 64;

// Determine whether any relevant proc fields are inherited using bounded
// prototype descriptor inspection. Never use the `in` operator: a Proxy
// has trap is caller-controlled code and can run before no-sampling dispatch.
function inspectStatusProcPrototype(proc, index, fields) {
  const reject = (field, detail) => {
    const error = new TypeError('procConfig[' + index + '] prototype ' + detail);
    error.code = 'STRATEGY_PROC_CONFIG_INVALID';
    error.index = index;
    if (field != null) error.field = field;
    throw error;
  };
  let prototype;
  try {
    prototype = Object.getPrototypeOf(proc);
  } catch (_reflectionError) {
    reject('prototype', 'must be inspectable');
  }
  const firstPrototype = prototype;
  const visited = engineSetFromArray([proc]);
  const inheritedFields = new ENGINE_SET_CONSTRUCTOR();
  for (let depth = 0; prototype !== null; depth += 1) {
    if (depth >= STATUS_PROC_MAX_PROTOTYPE_DEPTH || engineSetHas(visited, prototype)) {
      reject('prototype', 'chain must be finite and acyclic');
    }
    engineSetAdd(visited, prototype);
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(prototype, field);
      } catch (_reflectionError) {
        reject(field, 'descriptor must be inspectable');
      }
      if (descriptor) engineSetAdd(inheritedFields, field);
    }
    try {
      prototype = Object.getPrototypeOf(prototype);
    } catch (_reflectionError) {
      reject('prototype', 'chain must be inspectable');
    }
  }
  return { firstPrototype, inheritedFields };
}

function snapshotStatusProcConfig(procConfig) {
  const rejectArray = () => {
    const error = new TypeError('procConfig must be a plain array of observed proc records');
    error.code = 'STRATEGY_PROC_CONFIG_INVALID';
    throw error;
  };
  let isArray;
  try {
    isArray = Array.isArray(procConfig);
  } catch (_reflectionError) {
    rejectArray();
  }
  if (!isArray) rejectArray();
  if (STATUS_PROC_CONFIG_SNAPSHOTS.has(procConfig)) return procConfig;
  let prototype;
  try {
    prototype = Object.getPrototypeOf(procConfig);
  } catch (_reflectionError) {
    rejectArray();
  }
  if (prototype !== Array.prototype) rejectArray();
  // Array.isArray accepts Proxy-wrapped arrays, so never read [[Get]]
  // for "length". Capture the own data descriptor once and validate it
  // against JavaScript's array/index length range before enumerating entries.
  let lengthDescriptor;
  try {
    lengthDescriptor = Object.getOwnPropertyDescriptor(procConfig, 'length');
  } catch (_reflectionError) {
    rejectArray();
  }
  if (!lengthDescriptor
      || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
      || typeof lengthDescriptor.value !== 'number'
      || !Number.isSafeInteger(lengthDescriptor.value)
      || lengthDescriptor.value < 0
      || lengthDescriptor.value > 0xFFFFFFFF) {
    rejectArray();
  }
  const procConfigLength = lengthDescriptor.value;
  const snapshots = [];
  for (let index = 0; index < procConfigLength; index += 1) {
    const entryDescriptor = Object.getOwnPropertyDescriptor(procConfig, String(index));
    if (!entryDescriptor || !Object.prototype.hasOwnProperty.call(entryDescriptor, 'value')) {
      const error = new TypeError('procConfig[' + index + '] must be an own data-property entry');
      error.code = 'STRATEGY_PROC_CONFIG_INVALID';
      error.index = index;
      throw error;
    }
    const proc = entryDescriptor.value;
    if (!proc || typeof proc !== 'object' || Array.isArray(proc)) {
      const error = new TypeError('procConfig[' + index + '] must be a plain proc record');
      error.code = 'STRATEGY_PROC_CONFIG_INVALID';
      error.index = index;
      throw error;
    }
    // Deterministic preview may filter/reassemble a validated proc list before
    // Engine resolution. Reuse the immutable record so private validation
    // metadata (including malformed Stun/Oathshield field markers) survives.
    if (STATUS_PROC_RECORD_SNAPSHOTS.has(proc)) {
      snapshots.push(proc);
      continue;
    }
    // Capture each relevant own descriptor once. Reflection exceptions are
    // normalized before classification, and no caller-owned getter/value read
    // is needed to select the payload contract.
    const ownDescriptors = new Map();
    const readOwnDescriptor = field => {
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(proc, field);
      } catch (_reflectionError) {
        const error = new TypeError('procConfig[' + index + '].' + field
          + ' must have an inspectable own data property');
        error.code = 'STRATEGY_PROC_CONFIG_INVALID';
        error.index = index;
        error.field = field;
        throw error;
      }
      ownDescriptors.set(field, descriptor);
      return descriptor;
    };
    for (let fieldIndex = 0; fieldIndex < STATUS_PROC_HEADER_FIELDS.length; fieldIndex += 1) {
      readOwnDescriptor(STATUS_PROC_HEADER_FIELDS[fieldIndex]);
    }
    const effectDescriptor = ownDescriptors.get('effect');
    if (effectDescriptor && !Object.prototype.hasOwnProperty.call(effectDescriptor, 'value')) {
      const error = new TypeError('procConfig[' + index + '].effect must be an own data property');
      error.code = 'STRATEGY_PROC_CONFIG_INVALID';
      error.index = index;
      error.field = 'effect';
      throw error;
    }
    const effect = effectDescriptor?.value;
    // The effect discriminator is returned in proc/result records and selects
    // every downstream consumer. Preserve unknown primitive strings, but never
    // retain a caller-owned object/symbol/non-finite label in the result.
    if (effect !== undefined && effect !== null && typeof effect !== 'string') {
      const error = new TypeError('Proc effect must be a string or nullish');
      error.code = 'STRATEGY_STATUS_PROC_INPUT_INVALID';
      error.index = index;
      error.field = 'effect';
      throw error;
    }

    const payloadFields = typeof effect === 'string'
      && Object.prototype.hasOwnProperty.call(STATUS_PROC_PAYLOAD_FIELDS, effect)
      ? STATUS_PROC_PAYLOAD_FIELDS[effect] : [];
    for (let fieldIndex = 0; fieldIndex < payloadFields.length; fieldIndex += 1) {
      const field = payloadFields[fieldIndex];
      if (!ownDescriptors.has(field)) readOwnDescriptor(field);
    }
    const fields = [];
    for (let fieldIndex = 0; fieldIndex < STATUS_PROC_HEADER_FIELDS.length; fieldIndex += 1) {
      fields[fields.length] = STATUS_PROC_HEADER_FIELDS[fieldIndex];
    }
    for (let fieldIndex = 0; fieldIndex < payloadFields.length; fieldIndex += 1) {
      fields[fields.length] = payloadFields[fieldIndex];
    }
    // Inspect one bounded prototype snapshot for all relevant fields. Reusing
    // this result prevents repeated Proxy getPrototypeOf/descriptor traps from
    // presenting inconsistent inheritance between the discriminator/payload.
    const prototypeInfo = inspectStatusProcPrototype(proc, index, fields);
    if (!effectDescriptor && engineSetHas(prototypeInfo.inheritedFields, 'effect')) {
      const error = new TypeError('procConfig[' + index + '].effect must not be inherited');
      error.code = 'STRATEGY_PROC_CONFIG_INVALID';
      error.index = index;
      error.field = 'effect';
      throw error;
    }
    const prototype = prototypeInfo.firstPrototype;
    // Mana Shield historically treats inherited/accessor amount operands as
    // unresolved observations instead of rejecting the whole exchange. Keep
    // that established status disposition while still snapshotting its own
    // header and any valid own amount operands.
    if (effect !== 'mana_shield' && effect !== 'stun'
        && prototype !== Object.prototype && prototype !== null) {
      const error = new TypeError('procConfig[' + index + '] must not inherit proc fields');
      error.code = 'STRATEGY_PROC_CONFIG_INVALID';
      error.index = index;
      throw error;
    }

    const snapshot = Object.create(null);
    const invalidStunFields = [];
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      const descriptor = ownDescriptors.get(field) ?? null;
      const manaShieldOperand = effect === 'mana_shield'
        && STATUS_PROC_PAYLOAD_FIELDS.mana_shield.includes(field);
      const stunOperand = effect === 'stun'
        && STATUS_PROC_PAYLOAD_FIELDS.stun.includes(field);
      if (!descriptor) {
        if (engineSetHas(prototypeInfo.inheritedFields, field)) {
          if (stunOperand) {
            // Preserve the dedicated Stun/Oathshield validation code and
            // field ordering without retaining or reading inherited values.
            invalidStunFields.push(field);
            continue;
          }
          if (manaShieldOperand) {
            // Own-descriptor absence is an existing Mana Shield "unknown
            // input" outcome. Sentinels preserve that disposition without
            // retaining or reading the inherited value.
            Object.defineProperty(snapshot, field, {
              value: field === 'flatBonus' ? NaN : undefined,
              enumerable: true, writable: false, configurable: false
            });
            continue;
          }
          const error = new TypeError('procConfig[' + index + '].' + field + ' must not be inherited');
          error.code = 'STRATEGY_PROC_CONFIG_INVALID';
          error.index = index;
          error.field = field;
          throw error;
        }
        continue;
      }
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        if (stunOperand) {
          invalidStunFields.push(field);
          continue;
        }
        if (manaShieldOperand) {
          Object.defineProperty(snapshot, field, {
            value: field === 'flatBonus' ? NaN : undefined,
            enumerable: true, writable: false, configurable: false
          });
          continue;
        }
        const error = new TypeError('procConfig[' + index + '].' + field + ' must be an own data property');
        error.code = 'STRATEGY_PROC_CONFIG_INVALID';
        error.index = index;
        error.field = field;
        throw error;
      }
      Object.defineProperty(snapshot, field, {
        value: descriptor.value, enumerable: true, writable: false, configurable: false
      });
    }
    if (invalidStunFields.length) {
      STATUS_PROC_INVALID_FIELDS.set(snapshot, ENGINE_REFLECT_APPLY(
        ENGINE_OBJECT_FREEZE, ENGINE_OBJECT_CONSTRUCTOR, [invalidStunFields]));
    }

    // Mark the exact immutable record so downstream arrays can be assembled
    // without losing descriptor-validation metadata.
    ENGINE_REFLECT_APPLY(ENGINE_OBJECT_FREEZE, ENGINE_OBJECT_CONSTRUCTOR, [snapshot]);
    STATUS_PROC_RECORD_SNAPSHOTS.add(snapshot);

    // Validate every helper-bound value before the first HP, shield, status or
    // resource mutation. Keep the historical logical-OR and nullish defaults unchanged.
    const reject = (field, message) => {
      const error = new TypeError(message);
      error.code = 'STRATEGY_STATUS_PROC_INPUT_INVALID';
      error.index = index;
      error.effect = effect ?? null;
      error.field = field;
      throw error;
    };
    if (snapshot.name != null
        && !['string', 'number', 'boolean', 'bigint'].includes(typeof snapshot.name)) {
      reject('name', 'Proc name must be a primitive label');
    }
    if (snapshot.chance != null && Number.isFinite(snapshot.chance)
        && (snapshot.chance < 0 || snapshot.chance > 1)) {
      reject('chance', 'Trigger probability must be in [0,1]');
    }
    if (snapshot.recipient != null
        && snapshot.recipient !== 'attacker' && snapshot.recipient !== 'defender') {
      reject('recipient', 'Proc recipient must be exactly attacker or defender');
    }
    if (effect === 'poison') {
      const turns = snapshot.duration || 3;
      if (!Number.isSafeInteger(turns) || turns < 1) {
        reject('duration', 'Poison duration must be a positive safe integer number of owner turns');
      }
    } else if (effect === 'bleed') {
      const stacks = snapshot.stacks || 1;
      const turns = snapshot.duration || 2;
      if (!Number.isInteger(stacks) || stacks < 1) {
        reject('stacks', 'Bleed stacks must be a positive integer');
      }
      if (!Number.isSafeInteger(turns) || turns < 1) {
        reject('duration', 'Bleed duration must be a positive safe integer number of owner turns');
      }
    } else if (effect === 'frostfire') {
      if (snapshot.useObservedProfile !== undefined && typeof snapshot.useObservedProfile !== 'boolean') {
        reject('useObservedProfile', 'Frostfire useObservedProfile must be a boolean when supplied');
      }
      if (snapshot.unitId != null
          && typeof snapshot.unitId !== 'string'
          && !(typeof snapshot.unitId === 'number' && Number.isFinite(snapshot.unitId))) {
        reject('unitId', 'Frostfire unitId must be a string or finite number when supplied');
      }
      const turns = snapshot.duration ?? 2;
      if (!Number.isSafeInteger(turns) || turns < 1) {
        reject('duration', 'Frostfire requires a positive safe integer duration');
      }
      if (snapshot.totalDamage != null
          && (!Number.isSafeInteger(snapshot.totalDamage) || snapshot.totalDamage < 0)) {
        reject('totalDamage', 'Frostfire totalDamage must be a nonnegative safe integer');
      }
      // An explicit total controls damage calculation, but a supplied rate is
      // still returned in the proc result. Never let an unchecked caller object
      // escape through that metadata field.
      if (snapshot.rate != null
          && (typeof snapshot.rate !== 'number' || !Number.isFinite(snapshot.rate) || snapshot.rate < 0)) {
        reject('rate', 'Frostfire rate must be a finite nonnegative number');
      }
    } else if (effect === 'crit_curse') {
      if (snapshot.source != null && typeof snapshot.source !== 'string') {
        reject('source', 'Critical curse source must be a string or nullish');
      }
      const chancePenalty = snapshot.chancePenalty ?? 0.30;
      const damagePenalty = snapshot.damagePenalty ?? 0.60;
      const turns = snapshot.duration || 1;
      if (typeof chancePenalty !== 'number' || !Number.isFinite(chancePenalty)
          || chancePenalty < 0 || chancePenalty > 1) {
        reject('chancePenalty', 'Invalid critical curse');
      }
      if (typeof damagePenalty !== 'number' || !Number.isFinite(damagePenalty) || damagePenalty < 0) {
        reject('damagePenalty', 'Invalid critical curse');
      }
      if (!Number.isSafeInteger(turns) || turns < 1) {
        reject('duration', 'Critical curse duration must be a positive safe integer');
      }
    } else if (effect === 'varkhoryn_curse') {
      if (snapshot.curse != null && typeof snapshot.curse !== 'string') {
        reject('curse', 'Varkhoryn curse outcome must be a string or nullish');
      }
      if (snapshot.source != null && typeof snapshot.source !== 'string') {
        reject('source', 'Varkhoryn curse source must be a string or nullish');
      }
      const turns = snapshot.duration ?? 1;
      if (!Number.isSafeInteger(turns) || turns < 1) {
        reject('duration', 'Varkhoryn duration must be a positive safe integer');
      }
    }
    snapshots.push(snapshot);
  }
  const result = ENGINE_REFLECT_APPLY(ENGINE_OBJECT_FREEZE, ENGINE_OBJECT_CONSTRUCTOR, [snapshots]);
  STATUS_PROC_CONFIG_SNAPSHOTS.add(result);
  return result;
}

const SKILL_RIDER_FIELD_TYPES = Object.freeze({
  noBarBonus: 'boolean',
  pierce: 'boolean',
  fullBarMultiplier: 'number',
  bonusWhenBuffRemoved: 'number',
  selfShieldDamageMultiplier: 'number',
  damageVsShieldMultiplier: 'number',
  damageVsBuffMultiplier: 'number',
  baseDamageMultiplier: 'number',
  perDebuffMultiplier: 'number',
  maxDebuffStacks: 'number',
  targetMaxHpDamage: 'number',
  poisonedTargetMaxHpDamage: 'number',
  preCostHpRamp: 'boolean',
  forceCrit: 'boolean',
  critChanceBonus: 'number',
  focusScaling: 'boolean',
  critDamageBonus: 'number',
  poisonedCritDamageBonus: 'number',
  shieldStripRate: 'number',
  postHit: 'string',
  hpCostRate: 'number',
  shieldRate: 'number',
  splashRate: 'number',
  splashSkillDamageMultiplier: 'number',
  fullBarShieldBonus: 'number',
  poisonAllEnemiesTurns: 'number',
  rainRate: 'number',
  rainOwnerTurns: 'number',
  poisonedTargetRainMultiplier: 'number',
  debuffedSplashMultiplier: 'number',
  applyNextCasterActionMark: 'number'
});

function rejectSkillRiderInput(field, message) {
  if (field === 'splashRate') {
    const error = new TypeError(message === 'descriptor'
      ? 'Fireball splashRate must be an own data property'
      : 'Fireball splashRate must be an own finite nonnegative numeric data property');
    error.code = 'STRATEGY_FIREBALL_SPLASH_RATE_INVALID';
    error.field = field;
    throw error;
  }
  const error = new TypeError('Skill rider ' + field + ' must be an own data value of its catalog type');
  error.code = 'STRATEGY_SKILL_RIDERS_INVALID';
  error.field = field;
  throw error;
}

function snapshotSkillRiders(value) {
  let isArray;
  try {
    isArray = Array.isArray(value);
  } catch (_reflectionError) {
    rejectSkillRiderInput('riders', 'descriptor');
  }
  if (!value || typeof value !== 'object' || isArray) {
    const error = new TypeError('Skill riders must be an object');
    error.code = 'STRATEGY_SKILL_RIDERS_INVALID';
    error.field = 'riders';
    throw error;
  }
  const snapshot = Object.create(null);
  for (const [field, expectedType] of Object.entries(SKILL_RIDER_FIELD_TYPES)) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(value, field);
    } catch (_reflectionError) {
      rejectSkillRiderInput(field, 'descriptor');
    }
    if (!descriptor) {
      let inherited;
      try {
        inherited = field in value;
      } catch (_reflectionError) {
        rejectSkillRiderInput(field, 'descriptor');
      }
      if (inherited) rejectSkillRiderInput(field, 'descriptor');
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      rejectSkillRiderInput(field, 'descriptor');
    }

    const riderValue = descriptor.value;
    if (riderValue !== undefined && riderValue !== null) {
      if (expectedType === 'number') {
        if (typeof riderValue !== 'number' || !Number.isFinite(riderValue)) {
          rejectSkillRiderInput(field, 'value');
        }
      } else if (typeof riderValue !== expectedType) {
        rejectSkillRiderInput(field, 'value');
      }
    }

    // Mirror helper/consumer preconditions that would otherwise throw or
    // create a negative resource/effect after the exchange's primary hit.
    if (riderValue != null) {
      if (['shieldRate', 'fullBarShieldBonus', 'rainRate', 'poisonedTargetRainMultiplier',
        'splashSkillDamageMultiplier', 'debuffedSplashMultiplier'].includes(field)
          && riderValue < 0) {
        rejectSkillRiderInput(field, 'value');
      }
      if (field === 'shieldStripRate' && (riderValue < 0 || riderValue > 1)) {
        rejectSkillRiderInput(field, 'value');
      }
      if (field === 'poisonAllEnemiesTurns' && riderValue !== 0
          && (!Number.isSafeInteger(riderValue) || riderValue < 1)) {
        rejectSkillRiderInput(field, 'value');
      }
      if (field === 'rainOwnerTurns' && riderValue !== 0
          && (!Number.isInteger(riderValue) || riderValue < 1)) {
        rejectSkillRiderInput(field, 'value');
      }
      if (field === 'maxDebuffStacks' && riderValue !== 0
          && (!Number.isSafeInteger(riderValue) || riderValue < 1)) {
        rejectSkillRiderInput(field, 'value');
      }
    }

    Object.defineProperty(snapshot, field, {
      value: riderValue,
      enumerable: true,
      writable: false,
      configurable: false
    });
  }
  return ENGINE_REFLECT_APPLY(ENGINE_OBJECT_FREEZE, ENGINE_OBJECT_CONSTRUCTOR, [snapshot]);
}

// getSkill() derives noBarBonus, pierce and fullBarMultiplier before it returns
// its result. Replace an enumerable caller riders override with its immutable
// own-data snapshot before getSkill() can read any of those fields. Other
// override descriptors are preserved so their existing spread semantics stay
// unchanged; ordinary accessors on unrelated skill options retain their
// existing behavior.
function snapshotSkillOverrides(skill) {
  let descriptors;
  try {
    descriptors = Object.getOwnPropertyDescriptors(skill);
  } catch (_reflectionError) {
    rejectSkillRiderInput('riders', 'descriptor');
  }
  const riderDescriptor = descriptors.riders;
  if (riderDescriptor?.enumerable) {
    if (!Object.prototype.hasOwnProperty.call(riderDescriptor, 'value')) {
      rejectSkillRiderInput('riders', 'descriptor');
    }
    if (riderDescriptor.value != null) {
      descriptors.riders = {
        ...riderDescriptor,
        value: snapshotSkillRiders(riderDescriptor.value)
      };
    }
  }
  return RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTIES({}, descriptors);
}

const ATTACK_MODIFIER_FIELDS = Object.freeze([
  'armorPenBuff',
  'outgoingMultiplier',
  'outgoingSkillMultiplier',
  'barMultiplier',
  'globalDamageMultiplier',
  'postGlobalTargetMultiplier',
  'targetGuardMultiplier',
  'retaliationPostGlobalMultiplier'
]);
// These fields retain legacy truthy-fallback semantics. An explicit false
// therefore has the same established meaning as an omitted value; it is the
// only non-number primitive accepted by the own-data preflight.
const ATTACK_MODIFIER_FALSE_DEFAULT_FIELDS = Object.freeze([
  'armorPenBuff',
  'barMultiplier',
  'postGlobalTargetMultiplier',
  'targetGuardMultiplier',
  'retaliationPostGlobalMultiplier'
]);

function rejectAttackModifier(field) {
  const error = new TypeError('Attack modifier ' + field + ' must be an own finite numeric data value');
  error.code = 'STRATEGY_ATTACK_MODIFIERS_INVALID';
  error.field = field === 'modifiers' ? 'modifiers' : 'modifiers.' + field;
  throw error;
}

function sameAttackModifierOwnDescriptor(current, captured) {
  if (captured === undefined) return current === undefined;
  return current !== undefined
    && ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, current, ['value'])
    && ENGINE_OBJECT_IS(current.value, captured.value)
    && current.enumerable === captured.enumerable
    && current.configurable === captured.configurable
    && current.writable === captured.writable;
}

function confirmAttackModifierReadSet(source, descriptors, field, role) {
  const captured = descriptors[field];
  let current;
  try {
    current = ENGINE_REFLECT_APPLY(
      ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, null, [source, field]
    );
  } catch (_reflectionError) {
    rejectAttackModifier(field);
  }
  if (!sameAttackModifierOwnDescriptor(current, captured)) rejectAttackModifier(field);
  if (captured === undefined) {
    // Preserve the existing inherited-field rejection while confirming that
    // an earlier/later Proxy callback has not introduced an inherited value.
    let inherited;
    try {
      inherited = field in source;
    } catch (_reflectionError) {
      rejectAttackModifier(field);
    }
    if (inherited) rejectAttackModifier(field);
  }
}

function snapshotAttackModifiers(modifiers) {
  if (modifiers == null) rejectAttackModifier('modifiers');
  // Box primitive containers so their ordinary property-read defaults remain
  // unchanged; records and functions retain their own descriptor semantics.
  const source = ENGINE_REFLECT_APPLY(ENGINE_OBJECT_CONSTRUCTOR, null, [modifiers]);
  const snapshot = ENGINE_REFLECT_APPLY(ENGINE_OBJECT_CREATE, null, [null]);
  const descriptors = ENGINE_REFLECT_APPLY(ENGINE_OBJECT_CREATE, null, [null]);
  for (let fieldIndex = 0; fieldIndex < ATTACK_MODIFIER_FIELDS.length; fieldIndex += 1) {
    const field = ATTACK_MODIFIER_FIELDS[fieldIndex];
    let descriptor;
    try {
      descriptor = ENGINE_REFLECT_APPLY(
        ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, null, [source, field]
      );
    } catch (_reflectionError) {
      rejectAttackModifier(field);
    }
    descriptors[field] = descriptor;
    if (!descriptor) {
      let inherited;
      try {
        inherited = field in source;
      } catch (_reflectionError) {
        rejectAttackModifier(field);
      }
      if (inherited) rejectAttackModifier(field);
      snapshot[field] = undefined;
      continue;
    }
    if (!ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      rejectAttackModifier(field);
    }
    const value = descriptor.value;
    // Every consumed attack modifier is a numeric formula operand. Null and
    // absent retain their existing per-field defaults; present values must be
    // primitive finite numbers before defaulting or arithmetic can coerce
    // or silently replace an invalid primitive.
    const isLegacyFalseDefault = value === false
      && ATTACK_MODIFIER_FALSE_DEFAULT_FIELDS.includes(field);
    if (value !== null && value !== undefined && !isLegacyFalseDefault
        && (typeof value !== 'number' || !ENGINE_NUMBER_IS_FINITE(value))) {
      rejectAttackModifier(field);
    }
    snapshot[field] = value;
  }
  // Caller Proxy traps can change an earlier own-data modifier while a later
  // field is being inspected. Confirm the full bounded read set in reverse
  // and forward order before publishing the detached formula inputs.
  for (let index = ATTACK_MODIFIER_FIELDS.length - 1; index >= 0; index -= 1) {
    confirmAttackModifierReadSet(source, descriptors, ATTACK_MODIFIER_FIELDS[index]);
  }
  for (let index = 0; index < ATTACK_MODIFIER_FIELDS.length; index += 1) {
    confirmAttackModifierReadSet(source, descriptors, ATTACK_MODIFIER_FIELDS[index]);
  }
  return ENGINE_REFLECT_APPLY(ENGINE_OBJECT_FREEZE, null, [snapshot]);
}

const ATTACKER_PROBE_FIELDS = Object.freeze([
  'id', 'side', 'alive', 'slotVacant', 'chaosMarks', 'armorPenBuff', 'backStabPenetration',
  'class', 'advanced_class_name', 'advancedClassName', 'role',
  'advanced_resource_name', 'advancedResourceName',
  'resource', 'advancedResource', 'advanced_resource',
  'resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max',
  'sourceFieldStates'
]);

const ATTACKER_DAMAGE_STAT_FIELDS = Object.freeze([
  'attackCore', 'attackEquipment', 'petAttackContribution',
  'defenseCore', 'defenseEquipment', 'petDefenseContribution'
]);
const DEFENDER_DAMAGE_STAT_FIELDS = Object.freeze([
  'defenseCore', 'defenseEquipment', 'petDefenseContribution', 'petDefenseRaw'
]);

// Formula modifier helpers consume only these own-data fields. In particular,
// they must never receive a caller-owned combatant whose `effects` [[Get]] or
// live Array methods could run after attack-stat preflight.
const ATTACK_MODIFIER_SNAPSHOT_FIELDS = Object.freeze([
  'effects', 'targetMarks', 'combatOutgoingMultiplier', 'burnTurns',
  'burnDamagePenaltyActive', 'burnActionPending'
]);

function combatDamageStatInputFailure(role, field, reason) {
  const error = new ENGINE_TYPE_ERROR('Combatant damage stat input is not valid own numeric data');
  ENGINE_OBJECT_DEFINE_PROPERTY(error, 'code', { value: 'STRATEGY_COMBAT_STAT_INPUT_INVALID', enumerable: true, writable: true, configurable: true });
  ENGINE_OBJECT_DEFINE_PROPERTY(error, 'role', { value: role, enumerable: true, writable: true, configurable: true });
  ENGINE_OBJECT_DEFINE_PROPERTY(error, 'field', { value: field, enumerable: true, writable: true, configurable: true });
  ENGINE_OBJECT_DEFINE_PROPERTY(error, 'reason', { value: reason, enumerable: true, writable: true, configurable: true });
  throw error;
}

// Damage channels must be captured as own primitive numbers before modifier
// multiplication. The legacy value-or-zero multiplication silently coerced
// numeric strings and objects with valueOf(), defeating the final numeric
// boundary. Missing/null retain their existing zero defaults; present
// non-null values must already be finite primitive numbers.
function rejectInheritedCombatDamageStat(unit, role, field) {
  let prototype;
  try {
    prototype = ENGINE_REFLECT_APPLY(ENGINE_OBJECT_GET_PROTOTYPE_OF, Object, [unit]);
  } catch (_reflectionError) {
    combatDamageStatInputFailure(role, field, 'reflection_failure');
  }
  let depth = 0;
  while (prototype !== null) {
    if (depth >= 32) combatDamageStatInputFailure(role, field, 'prototype_chain_unbounded');
    let descriptor;
    try {
      descriptor = ENGINE_REFLECT_APPLY(
        ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, Object, [prototype, field]
      );
    } catch (_reflectionError) {
      combatDamageStatInputFailure(role, field, 'reflection_failure');
    }
    if (descriptor !== undefined) {
      combatDamageStatInputFailure(role, field, 'inherited_value');
    }
    try {
      prototype = ENGINE_REFLECT_APPLY(ENGINE_OBJECT_GET_PROTOTYPE_OF, Object, [prototype]);
    } catch (_reflectionError) {
      combatDamageStatInputFailure(role, field, 'reflection_failure');
    }
    depth += 1;
  }
}

function snapshotCombatDamageStatInputs(unit, role, fields) {
  if (!unit || typeof unit !== 'object') {
    combatDamageStatInputFailure(role, 'combatant', 'object_required');
  }
  let isArray;
  try {
    isArray = ENGINE_REFLECT_APPLY(ENGINE_ARRAY_IS_ARRAY, null, [unit]);
  } catch (_reflectionError) {
    combatDamageStatInputFailure(role, 'combatant', 'reflection_failure');
  }
  if (isArray) combatDamageStatInputFailure(role, 'combatant', 'object_required');

  const snapshot = ENGINE_OBJECT_CREATE(null);
  const descriptors = ENGINE_OBJECT_CREATE(null);
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    let descriptor;
    try {
      descriptor = ENGINE_REFLECT_APPLY(
        ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, Object, [unit, field]
      );
    } catch (_reflectionError) {
      combatDamageStatInputFailure(role, field, 'reflection_failure');
    }
    if (descriptor !== undefined) {
      const isData = ENGINE_REFLECT_APPLY(
        ENGINE_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value']
      );
      if (!isData) combatDamageStatInputFailure(role, field, 'own_accessor');
      const value = descriptor.value;
      if (value !== null && value !== undefined
          && (typeof value !== 'number' || !ENGINE_NUMBER_IS_FINITE(value))) {
        combatDamageStatInputFailure(role, field, 'invalid_value');
      }
      snapshot[field] = value;
    } else {
      // Distinguish truly absent state from inherited profile data. The old
      // direct property read could silently consume prototype values; do not
      // turn an inherited stat into an assumed zero.
      rejectInheritedCombatDamageStat(unit, role, field);
      snapshot[field] = undefined;
    }
    descriptors[field] = descriptor;
  }

  // A later descriptor trap may mutate an earlier channel. Revalidate the
  // complete bounded stat read set in reverse order before publishing it.
  for (let index = fields.length - 1; index >= 0; index -= 1) {
    const field = fields[index];
    const captured = descriptors[field];
    let current;
    try {
      current = ENGINE_REFLECT_APPLY(
        ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, Object, [unit, field]
      );
    } catch (_reflectionError) {
      combatDamageStatInputFailure(role, field, 'reflection_failure');
    }
    if (captured === undefined) {
      if (current !== undefined) combatDamageStatInputFailure(role, field, 'source_changed');
      // Recheck the prototype chain too: a later descriptor callback may
      // publish an inherited value after the first absence check.
      rejectInheritedCombatDamageStat(unit, role, field);
      continue;
    }
    if (current === undefined
        || !ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, current, ['value'])
        || !ENGINE_OBJECT_IS(current.value, captured.value)
        || current.enumerable !== captured.enumerable
        || current.configurable !== captured.configurable
        || current.writable !== captured.writable) {
      combatDamageStatInputFailure(role, field, 'source_changed');
    }
  }
  // A descriptor callback at the end of the reverse sweep can mutate a stat
  // that was already checked earlier in that sweep. Confirm the full bounded
  // set again in forward order before publishing the immutable snapshot.
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const captured = descriptors[field];
    let current;
    try {
      current = ENGINE_REFLECT_APPLY(
        ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, Object, [unit, field]
      );
    } catch (_reflectionError) {
      combatDamageStatInputFailure(role, field, 'reflection_failure');
    }
    if (captured === undefined) {
      if (current !== undefined) combatDamageStatInputFailure(role, field, 'source_changed');
      rejectInheritedCombatDamageStat(unit, role, field);
      continue;
    }
    if (current === undefined
        || !ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, current, ['value'])
        || !ENGINE_OBJECT_IS(current.value, captured.value)
        || current.enumerable !== captured.enumerable
        || current.configurable !== captured.configurable
        || current.writable !== captured.writable) {
      combatDamageStatInputFailure(role, field, 'source_changed');
    }
  }
  assertAttackSnapshotIntrinsicsUnchanged('combatant.' + role);
  return ENGINE_OBJECT_FREEZE(snapshot);
}

function combatDamageStatValue(snapshot, field) {
  const value = snapshot[field];
  return value === null || value === undefined ? 0 : value;
}

function engineAppendArrayValues(target, values) {
  for (let index = 0; index < values.length; index += 1) target[target.length] = values[index];
  return target;
}

const attackerFormulaFields = [];
engineAppendArrayValues(attackerFormulaFields, ATTACKER_PROBE_FIELDS);
engineAppendArrayValues(attackerFormulaFields, [
  'hp', 'maxHP', 'shield', 'attackCore', 'attackEquipment',
  'petAttackContribution', 'defenseCore', 'defenseEquipment',
  'petDefenseContribution', 'petDefenseRaw',
  // armorPenBuff and backStabPenetration are inherited from ATTACKER_PROBE_FIELDS.
  'critChance', 'critMultiplier', 'outgoingMultiplier',
  'exchangeDamageMultiplier', 'damageTakenMultiplier', 'exploitTrait',
  'poisonTurns', 'poisoned', 'burnTurns',
  'burnDamagePenaltyActive', 'burnActionPending', 'combatOutgoingMultiplier',
  'effects', 'targetMarks', 'aegisProtections',
  'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
  'runicMomentumLayer', 'runeboundSlashLayer', 'radiantGuardShieldLayer',
  'sacredOathShieldLayer', 'radiantGuardSacredOathBundle', 'coGrantShieldBundle',
  'manaShieldTurns', 'reviveShieldAmount', 'reviveShieldTurns'
]);
const ATTACKER_FORMULA_FIELDS = Object.freeze(attackerFormulaFields);
const ATTACKER_EFFECT_ROW_FIELDS = Object.freeze([
  'key', 'turns', 'multiplier', 'applierId', 'buff', 'debuff', 'kind', 'source'
]);
const ATTACKER_AEGIS_ROW_FIELDS = Object.freeze([
  'protectorId', 'actionsRemaining', 'sacredOathExtended', 'source'
]);

function attackCombatantSnapshotFailure(field, reason, unitId = null, integrityDetail = null) {
  const error = new ENGINE_TYPE_ERROR('Attacker ' + field + ' must be an own data value before shield-action formula evaluation');
  ENGINE_OBJECT_DEFINE_PROPERTY(error, 'code', { value: 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID', enumerable: true, writable: true, configurable: true });
  ENGINE_OBJECT_DEFINE_PROPERTY(error, 'field', { value: field, enumerable: true, writable: true, configurable: true });
  ENGINE_OBJECT_DEFINE_PROPERTY(error, 'reason', { value: reason, enumerable: true, writable: true, configurable: true });
  if (unitId != null) ENGINE_OBJECT_DEFINE_PROPERTY(error, 'unitId', { value: unitId, enumerable: true, writable: true, configurable: true });
  // Preserve the private intrinsic guard's Engine-authored mismatch category
  // for diagnostics. It contains only a bounded prototype/constructor/global
  // label and property ordinal/name, never caller-owned values.
  if (typeof integrityDetail === 'string') {
    ENGINE_OBJECT_DEFINE_PROPERTY(error, 'integrityDetail', {
      value: integrityDetail, enumerable: true, writable: true, configurable: true
    });
  }
  throw error;
}

function assertAttackSnapshotIntrinsicsUnchanged(field, unitId = null) {
  try {
    assertRiderSnapshotIntrinsicsUnchanged();
  } catch (_integrityError) {
    attackCombatantSnapshotFailure(
      field, 'intrinsic_mutation', unitId, RIDER_OUTCOME_SNAPSHOT_FAILURE_DETAIL
    );
  }
}

function snapshotAttackEffectRows(value, field, unitId = null) {
  let isArray;
  try { isArray = ENGINE_ARRAY_IS_ARRAY(value); }
  catch (_reflectionError) { attackCombatantSnapshotFailure(field, 'reflection_failure', unitId); }
  if (!isArray) {
    // Effects modifier and target-mark consumers require array semantics.
    // Keep legacy falsy sentinels (null/undefined/false/zero/empty string),
    // but never forward a truthy caller object with custom .filter/.some
    // behavior into a formula or clone consumer.
    if (value) attackCombatantSnapshotFailure(field, 'invalid_array_type', unitId);
    return value;
  }
  let lengthDescriptor;
  try { lengthDescriptor = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length'); }
  catch (_reflectionError) { attackCombatantSnapshotFailure(field + '.length', 'reflection_failure', unitId); }
  if (!lengthDescriptor
      || !ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, lengthDescriptor, ['value'])
      || !ENGINE_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0 || lengthDescriptor.value > 4096) {
    attackCombatantSnapshotFailure(field + '.length', 'invalid_array_length', unitId);
  }
  const rows = new ENGINE_ARRAY_CONSTRUCTOR(lengthDescriptor.value);
  const effectFields = ATTACKER_EFFECT_ROW_FIELDS;
  // Descriptor traps are callbacks too. Keep the exact bounded input read set,
  // including absent slots/fields, so a later row cannot mutate an earlier one
  // after it has already been copied into the detached formula snapshot.
  const maxReadSetLength = 1 + lengthDescriptor.value * (effectFields.length + 1);
  const readSet = new ENGINE_ARRAY_CONSTRUCTOR(maxReadSetLength);
  let readSetCount = 0;
  const remember = (owner, key, descriptor, label) => {
    ENGINE_OBJECT_DEFINE_PROPERTY(readSet, ENGINE_STRING_CONSTRUCTOR(readSetCount), {
      value: { owner, key, descriptor: descriptor || undefined, label },
      enumerable: true, writable: false, configurable: false
    });
    readSetCount += 1;
  };
  remember(value, 'length', lengthDescriptor, field + '.length');
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    const indexKey = ENGINE_STRING_CONSTRUCTOR(index);
    let slot;
    try { slot = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, indexKey); }
    catch (_reflectionError) { attackCombatantSnapshotFailure(field + '[' + index + ']', 'reflection_failure', unitId); }
    remember(value, indexKey, slot, field + '[' + index + ']');
    if (!slot) continue;
    if (!ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, slot, ['value'])) {
      attackCombatantSnapshotFailure(field + '[' + index + ']', 'own_accessor', unitId);
    }
    const row = slot.value;
    if (!row || typeof row !== 'object') {
      ENGINE_OBJECT_DEFINE_PROPERTY(rows, indexKey, {
        value: row, enumerable: true, writable: true, configurable: true
      });
      continue;
    }
    const detached = ENGINE_OBJECT_CREATE(null);
    for (let fieldIndex = 0; fieldIndex < effectFields.length; fieldIndex += 1) {
      const name = effectFields[fieldIndex];
      let descriptor;
      try { descriptor = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(row, name); }
      catch (_reflectionError) { attackCombatantSnapshotFailure(field + '[' + index + '].' + name, 'reflection_failure', unitId); }
      remember(row, name, descriptor, field + '[' + index + '].' + name);
      if (!descriptor) continue;
      if (!ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
        attackCombatantSnapshotFailure(field + '[' + index + '].' + name, 'own_accessor', unitId);
      }
      ENGINE_OBJECT_DEFINE_PROPERTY(detached, name, {
        value: descriptor.value, enumerable: true, writable: false, configurable: false
      });
    }
    const detachedRow = ENGINE_OBJECT_FREEZE(detached);
    ENGINE_OBJECT_DEFINE_PROPERTY(rows, indexKey, {
      value: detachedRow, enumerable: true, writable: true, configurable: true
    });
  }

  // Three alternating confirmations catch one-shot descriptor callbacks
  // that mutate previously captured rows while later descriptors are read.
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass === 1;
    for (let offset = 0; offset < readSetCount; offset += 1) {
      const entryIndex = reverse ? readSetCount - 1 - offset : offset;
      const entry = readSet[entryIndex];
      let actual;
      try {
        actual = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.owner, entry.key);
      } catch (_reflectionError) {
        attackCombatantSnapshotFailure(entry.label, 'reflection_failure', unitId);
      }
      if (!sameAttackModifierOwnDescriptor(actual || undefined, entry.descriptor)) {
        attackCombatantSnapshotFailure(entry.label, 'read_set_changed', unitId);
      }
    }
  }
  assertAttackSnapshotIntrinsicsUnchanged(field, unitId);
  return ENGINE_OBJECT_FREEZE(rows);
}

function snapshotAttackAegisProtectionRows(value, field, unitId = null) {
  if (value == null) return value;
  let isArray;
  try {
    isArray = ENGINE_ARRAY_IS_ARRAY(value);
  } catch (_reflectionError) {
    attackCombatantSnapshotFailure(field, 'reflection_failure', unitId);
  }
  if (!isArray) {
    attackCombatantSnapshotFailure(field, 'invalid_array_type', unitId);
  }
  let lengthDescriptor;
  try {
    lengthDescriptor = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
  } catch (_reflectionError) {
    attackCombatantSnapshotFailure(field + '.length', 'reflection_failure', unitId);
  }
  if (!lengthDescriptor
      || !ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, lengthDescriptor, ['value'])
      || !ENGINE_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0 || lengthDescriptor.value > 256) {
    attackCombatantSnapshotFailure(field + '.length', 'invalid_array_length', unitId);
  }
  const rows = new ENGINE_ARRAY_CONSTRUCTOR(lengthDescriptor.value);
  // Bind the detached ledger to every caller-owned descriptor consumed while
  // copying it. A later row callback must not be able to change an earlier
  // protector identity/lifetime field and still publish a semantically valid
  // but different ownership link.
  const maxReadSetLength = 1 + lengthDescriptor.value * (ATTACKER_AEGIS_ROW_FIELDS.length + 1);
  const readSet = new ENGINE_ARRAY_CONSTRUCTOR(maxReadSetLength);
  let readSetCount = 0;
  const remember = (owner, key, descriptor, label) => {
    ENGINE_OBJECT_DEFINE_PROPERTY(readSet, ENGINE_STRING_CONSTRUCTOR(readSetCount), {
      value: { owner, key, descriptor: descriptor || undefined, label },
      enumerable: true, writable: false, configurable: false
    });
    readSetCount += 1;
  };
  remember(value, 'length', lengthDescriptor, field + '.length');
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    const indexKey = ENGINE_STRING_CONSTRUCTOR(index);
    let slot;
    try {
      slot = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, indexKey);
    } catch (_reflectionError) {
      attackCombatantSnapshotFailure(field + '[' + index + ']', 'reflection_failure', unitId);
    }
    remember(value, indexKey, slot, field + '[' + index + ']');
    if (!slot || !ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, slot, ['value'])) {
      attackCombatantSnapshotFailure(field + '[' + index + ']', 'own_data_element_required', unitId);
    }
    const sourceRow = slot.value;
    if (!sourceRow || typeof sourceRow !== 'object') {
      attackCombatantSnapshotFailure(field + '[' + index + ']', 'record_required', unitId);
    }
    let sourceRowIsArray;
    try {
      sourceRowIsArray = ENGINE_ARRAY_IS_ARRAY(sourceRow);
    } catch (_reflectionError) {
      attackCombatantSnapshotFailure(field + '[' + index + ']', 'reflection_failure', unitId);
    }
    if (sourceRowIsArray) {
      attackCombatantSnapshotFailure(field + '[' + index + ']', 'record_required', unitId);
    }
    const row = ENGINE_OBJECT_CREATE(null);
    for (let fieldIndex = 0; fieldIndex < ATTACKER_AEGIS_ROW_FIELDS.length; fieldIndex += 1) {
      const key = ATTACKER_AEGIS_ROW_FIELDS[fieldIndex];
      const label = field + '[' + index + '].' + key;
      let descriptor;
      try {
        descriptor = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(sourceRow, key);
      } catch (_reflectionError) {
        attackCombatantSnapshotFailure(label, 'reflection_failure', unitId);
      }
      remember(sourceRow, key, descriptor, label);
      // The descriptor callback above is caller-controlled. Recheck the
      // captured Engine realm at the exact Aegis row that invoked the callback.
      assertAttackSnapshotIntrinsicsUnchanged(field, unitId);
      if (!descriptor) {
        if (key === 'source') {
          ENGINE_OBJECT_DEFINE_PROPERTY(row, key, {
            value: null, enumerable: true, writable: false, configurable: false
          });
          continue;
        }
        attackCombatantSnapshotFailure(label, 'missing_required_field', unitId);
      }
      if (!ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
        attackCombatantSnapshotFailure(label, 'own_accessor', unitId);
      }
      ENGINE_OBJECT_DEFINE_PROPERTY(row, key, {
        value: descriptor.value, enumerable: true, writable: false, configurable: false
      });
    }
    ENGINE_OBJECT_DEFINE_PROPERTY(rows, indexKey, {
      value: ENGINE_OBJECT_FREEZE(row), enumerable: true, writable: true, configurable: true
    });
  }

  // Three alternating confirmations catch a one-shot Proxy callback that
  // changes an earlier protectorId/lifetime field while a later row field is
  // being read. Include original array identity, length, slots and optional
  // absent fields so a changed ledger cannot be republished as another valid
  // but different ownership relation.
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass === 1;
    for (let offset = 0; offset < readSetCount; offset += 1) {
      const entryIndex = reverse ? readSetCount - 1 - offset : offset;
      const entry = readSet[entryIndex];
      let actual;
      try {
        actual = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.owner, entry.key);
      } catch (_reflectionError) {
        attackCombatantSnapshotFailure(entry.label, 'reflection_failure', unitId);
      }
      if (!sameAttackModifierOwnDescriptor(actual || undefined, entry.descriptor)) {
        attackCombatantSnapshotFailure(entry.label, 'read_set_changed', unitId);
      }
    }
  }
  assertAttackSnapshotIntrinsicsUnchanged(field, unitId);
  return ENGINE_OBJECT_FREEZE(rows);
}

function snapshotAttackResourceSourceStates(value, unitId = null) {
  if (value == null || (typeof value !== 'object' && typeof value !== 'function')) return value;
  const snapshot = ENGINE_OBJECT_CREATE(null);
  const sourceStateFields = ['advanced_resource', 'advanced_resource_max'];
  for (let fieldIndex = 0; fieldIndex < sourceStateFields.length; fieldIndex += 1) {
    const field = sourceStateFields[fieldIndex];
    let descriptor;
    try { descriptor = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, field); }
    catch (_reflectionError) { attackCombatantSnapshotFailure('sourceFieldStates.' + field, 'reflection_failure', unitId); }
    if (!descriptor) continue;
    if (!ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      attackCombatantSnapshotFailure('sourceFieldStates.' + field, 'own_accessor', unitId);
    }
    ENGINE_OBJECT_DEFINE_PROPERTY(snapshot, field, {
      value: descriptor.value, enumerable: true, writable: false, configurable: false
    });
  }
  assertAttackSnapshotIntrinsicsUnchanged('sourceFieldStates', unitId);
  return ENGINE_OBJECT_FREEZE(snapshot);
}

function validateAttackAegisProtectionState(unit, unitId = null) {
  initializeRiderSnapshotIntrinsicGuard();
  let validated;
  let validationError = null;
  try {
    validated = validateAegisProtectionState(unit);
  } catch (error) {
    validationError = error;
  }
  // Every validation can execute caller Proxy descriptor traps, including
  // all-combatant checks outside snapshotAttackCombatantFields(). Check the
  // captured realm immediately before exposing a result or propagating error.
  assertAttackSnapshotIntrinsicsUnchanged('aegisProtections', unitId);
  if (validationError) throw validationError;
  return validated;
}


function cloneAttackAegisCombatantSnapshot(value, unitId = null) {
  let snapshot;
  let snapshotError = null;
  try {
    // Preserve private Effects capabilities only for exact combatants already
    // issued by that module. Caller-owned records must be fully projected from
    // own data descriptors before the generic structured clone can execute a
    // sibling getter and mutate the already-validated Aegis ledger.
    snapshot = cloneCombatantsPreservingExistingOwnership(value);
    if (snapshot === null) {
      const sanitizedInput = snapshotAttackAegisEngineOwnedInput(value, unitId);
      // Reuse the Effects bounded own-data graph snapshotter after the
      // top-level combatant projection. structuredClone would still execute
      // getters nested inside otherwise own-data fields such as effect rows.
      snapshot = cloneAegisEngineOwnedCombatants(sanitizedInput);
    } else {
      // The ownership-preserving clone is descriptor-only too, but retain the
      // same explicit Aegis semantics check for a caller-replaced ledger.
      snapshotAttackCombatantFields(value, ['id', 'aegisProtections']);
    }
  } catch (error) {
    snapshotError = error;
  }
  // Both clone paths can traverse nested caller-owned descriptors; reject an
  // altered realm before the preview graph is handed to another consumer.
  assertAttackSnapshotIntrinsicsUnchanged('aegisProtections', unitId);
  if (snapshotError) throw snapshotError;
  return snapshot;
}

function snapshotAttackAegisEngineOwnedInput(value, unitId = null) {
  let isRoster;
  try { isRoster = ENGINE_ARRAY_IS_ARRAY(value); }
  catch (_reflectionError) {
    attackCombatantSnapshotFailure('combatant', 'reflection_failure', unitId);
  }

  let rosterLength = 1;
  let rosterLengthDescriptor = null;
  if (isRoster) {
    let rosterPrototype;
    try { rosterPrototype = ENGINE_OBJECT_GET_PROTOTYPE_OF(value); }
    catch (_reflectionError) {
      attackCombatantSnapshotFailure('combatant', 'reflection_failure', unitId);
    }
    assertAttackSnapshotIntrinsicsUnchanged('combatant', unitId);
    if (rosterPrototype !== ENGINE_ARRAY_CONSTRUCTOR.prototype) {
      attackCombatantSnapshotFailure('combatant', 'array_prototype_invalid', unitId);
    }
    try {
      rosterLengthDescriptor =
        ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
    } catch (_reflectionError) {
      attackCombatantSnapshotFailure('combatant', 'reflection_failure', unitId);
    }
    assertAttackSnapshotIntrinsicsUnchanged('combatant', unitId);
    if (!rosterLengthDescriptor
        || !ENGINE_REFLECT_APPLY(
          ENGINE_OBJECT_HAS_OWN_PROPERTY, rosterLengthDescriptor, ['value']
        )
        || !ENGINE_NUMBER_IS_SAFE_INTEGER(rosterLengthDescriptor.value)
        || rosterLengthDescriptor.value < 1
        || rosterLengthDescriptor.value > 4096) {
      attackCombatantSnapshotFailure('combatant', 'invalid_array_length', unitId);
    }
    rosterLength = rosterLengthDescriptor.value;
  }

  const sanitizedRoster = isRoster
    ? new ENGINE_ARRAY_CONSTRUCTOR(rosterLength) : null;
  const sourceRosterSlots = isRoster
    ? new ENGINE_ARRAY_CONSTRUCTOR(rosterLength) : null;
  let sanitizedSingle = null;
  for (let index = 0; index < rosterLength; index += 1) {
    let participant = value;
    if (isRoster) {
      let slot;
      try {
        slot = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          value, ENGINE_STRING_CONSTRUCTOR(index)
        );
      } catch (_reflectionError) {
        attackCombatantSnapshotFailure(
          'combatant[' + index + ']', 'reflection_failure', unitId
        );
      }
      assertAttackSnapshotIntrinsicsUnchanged('combatant', unitId);
      if (!slot
          || !ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, slot, ['value'])) {
        attackCombatantSnapshotFailure(
          'combatant[' + index + ']', 'own_data_element_required', unitId
        );
      }
      let participantIsArray;
      try { participantIsArray = ENGINE_ARRAY_IS_ARRAY(slot.value); }
      catch (_reflectionError) {
        attackCombatantSnapshotFailure(
          'combatant[' + index + ']', 'reflection_failure', unitId
        );
      }
      if (!slot.value || typeof slot.value !== 'object' || participantIsArray) {
        attackCombatantSnapshotFailure(
          'combatant[' + index + ']', 'own_data_element_required', unitId
        );
      }
      ENGINE_OBJECT_DEFINE_PROPERTY(sourceRosterSlots, ENGINE_STRING_CONSTRUCTOR(index), {
        value: slot, enumerable: true, writable: false, configurable: false
      });
      participant = slot.value;
    }

    // Preserve the specific Aegis ledger boundary: this preflight reads and
    // validates the participant identity/ledger before the detached record is
    // handed to Effects. A row Proxy can poison same-realm intrinsics here;
    // snapshotAttackCombatantFields checks the captured baseline immediately.
    const aegisBoundarySnapshot =
      snapshotAttackCombatantFields(participant, ['id', 'aegisProtections']);
    let participantPrototype;
    try { participantPrototype = ENGINE_OBJECT_GET_PROTOTYPE_OF(participant); }
    catch (_reflectionError) {
      attackCombatantSnapshotFailure(
        'combatant[' + index + ']', 'reflection_failure', unitId
      );
    }
    assertAttackSnapshotIntrinsicsUnchanged('combatant', unitId);
    if (participantPrototype !== ENGINE_OBJECT_CONSTRUCTOR.prototype
        && participantPrototype !== null) {
      attackCombatantSnapshotFailure(
        'combatant[' + index + ']', 'object_prototype_invalid', unitId
      );
    }

    let keys;
    try { keys = ENGINE_REFLECT_OWN_KEYS(participant); }
    catch (_reflectionError) {
      attackCombatantSnapshotFailure(
        'combatant[' + index + ']', 'reflection_failure', unitId
      );
    }
    assertAttackSnapshotIntrinsicsUnchanged('combatant', unitId);
    if (keys.length > 4096) {
      attackCombatantSnapshotFailure(
        'combatant[' + index + ']', 'too_many_own_fields', unitId
      );
    }

    const sanitizedParticipant = ENGINE_OBJECT_CREATE(null);
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      let descriptor;
      try {
        // Reuse the already detached, validated identity and Aegis ledger.
        // Re-reading the caller ledger here would reopen its Proxy descriptor
        // callbacks after the Engine's own-data boundary had completed.
        descriptor = key === 'id' || key === 'aegisProtections'
          ? ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(aegisBoundarySnapshot, key)
          : ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(participant, key);
      } catch (_reflectionError) {
        attackCombatantSnapshotFailure(
          'combatant[' + index + ']', 'reflection_failure', unitId
        );
      }
      assertAttackSnapshotIntrinsicsUnchanged('combatant', unitId);
      if (!descriptor) {
        attackCombatantSnapshotFailure(
          'combatant[' + index + ']', 'descriptor_missing', unitId
        );
      }
      const hasOwnDataValue = ENGINE_REFLECT_APPLY(
        ENGINE_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value']
      );
      if (!hasOwnDataValue) {
        // Preserve the established non-trigger exception: an accessor-backed
        // stunTurns value is unknown and is never invoked by this unrelated
        // Aegis preview. Other enumerable accessors must not disappear from
        // the detached graph; keep their existing fail-closed behavior.
        if (key === 'stunTurns' || descriptor.enumerable !== true) continue;
        attackCombatantSnapshotFailure(
          'combatant[' + index + ']', 'own_accessor', unitId
        );
      }
      let detachedValue = descriptor.value;
      // The Aegis-preserving clone must not forward caller-owned nested
      // effects/target-mark Proxy arrays into the Effects graph copier. The
      // ordinary formula modifier snapshot is not enough: this secondary
      // continuation clone also traverses those fields before resolution.
      if (key === 'effects' || key === 'targetMarks') {
        detachedValue = snapshotAttackEffectRows(detachedValue, key, unitId);
      } else if (key === 'sourceFieldStates') {
        detachedValue = snapshotAttackResourceSourceStates(detachedValue, unitId);
      }
      ENGINE_OBJECT_DEFINE_PROPERTY(sanitizedParticipant, key, {
        value: detachedValue,
        enumerable: descriptor.enumerable === true,
        writable: true,
        configurable: true
      });
    }

    if (isRoster) {
      ENGINE_OBJECT_DEFINE_PROPERTY(sanitizedRoster, ENGINE_STRING_CONSTRUCTOR(index), {
        value: sanitizedParticipant,
        enumerable: true,
        writable: true,
        configurable: true
      });
    } else {
      sanitizedSingle = sanitizedParticipant;
    }
  }

  if (isRoster) {
    // Nested participant descriptor callbacks may have altered the caller's
    // roster after its initial length/slot snapshot. Revalidate the exact
    // roster identity before the detached graph crosses the Effects boundary.
    let currentLength;
    try {
      currentLength = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
    } catch (_reflectionError) {
      attackCombatantSnapshotFailure('combatant', 'reflection_failure', unitId);
    }
    assertAttackSnapshotIntrinsicsUnchanged('combatant', unitId);
    if (!currentLength
        || !ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, currentLength, ['value'])
        || currentLength.value !== rosterLength
        || currentLength.writable !== rosterLengthDescriptor.writable) {
      attackCombatantSnapshotFailure('combatant', 'source_changed', unitId);
    }
    for (let index = 0; index < rosterLength; index += 1) {
      let current;
      try {
        current = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          value, ENGINE_STRING_CONSTRUCTOR(index)
        );
      } catch (_reflectionError) {
        attackCombatantSnapshotFailure(
          'combatant[' + index + ']', 'reflection_failure', unitId
        );
      }
      assertAttackSnapshotIntrinsicsUnchanged('combatant', unitId);
      const originalSlotRecord = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        sourceRosterSlots, ENGINE_STRING_CONSTRUCTOR(index)
      );
      const originalSlot = originalSlotRecord && ENGINE_REFLECT_APPLY(
        ENGINE_OBJECT_HAS_OWN_PROPERTY, originalSlotRecord, ['value']
      ) ? originalSlotRecord.value : null;
      if (!current || !ENGINE_REFLECT_APPLY(
        ENGINE_OBJECT_HAS_OWN_PROPERTY, current, ['value']
      ) || !originalSlot || current.value !== originalSlot.value
        || current.enumerable !== originalSlot.enumerable
        || current.configurable !== originalSlot.configurable
        || current.writable !== originalSlot.writable) {
        attackCombatantSnapshotFailure(
          'combatant[' + index + ']', 'source_changed', unitId
        );
      }
    }
  }

  return isRoster ? sanitizedRoster : sanitizedSingle;
}

function cloneAttackAegisEngineOwnedCombatants(value, unitId = null) {
  let snapshot;
  let snapshotError = null;
  let sanitizedInput = null;
  try {
    sanitizedInput = snapshotAttackAegisEngineOwnedInput(value, unitId);
    snapshot = cloneAegisEngineOwnedCombatants(sanitizedInput);
  } catch (error) {
    snapshotError = error;
  }
  // Effects validates and detaches the complete participant graph here.
  // A Proxy may mutate the intrinsic baseline from an Aegis row descriptor
  // during that traversal; reject at this exact boundary, before a later
  // whole-combatant check obscures the source.
  assertAttackSnapshotIntrinsicsUnchanged('aegisProtections', unitId);
  if (snapshotError) throw snapshotError;
  return snapshot;
}

function applyAttackAegisInterventionRedirect(recipient, protector, incomingDamage, options, unitId = null) {
  let result;
  let redirectError = null;
  try {
    result = applyAegisInterventionRedirect(recipient, protector, incomingDamage, options);
  } catch (error) {
    redirectError = error;
  }
  // The Effects redirect validates caller-owned ledgers while splitting both
  // participants. Check the captured realm before later Engine projections.
  assertAttackSnapshotIntrinsicsUnchanged('aegisProtections', unitId);
  if (redirectError) throw redirectError;
  return result;
}

function snapshotAttackCombatantFields(unit, fields) {
  let isArray;
  try { isArray = ENGINE_ARRAY_IS_ARRAY(unit); }
  catch (_reflectionError) { attackCombatantSnapshotFailure('combatant', 'reflection_failure'); }
  if (!unit || typeof unit !== 'object' || isArray) {
    attackCombatantSnapshotFailure('combatant', 'object_required');
  }
  const snapshot = ENGINE_OBJECT_CREATE(null);
  // Preserve every requested top-level own descriptor, including absence.
  // Nested effect/Aegis snapshots have their own row read sets, but cannot
  // detect a later top-level Proxy descriptor callback replacing the parent
  // field after its nested value has already been detached.
  let aegisParentRequested = false;
  for (let index = 0; index < fields.length; index += 1) {
    if (fields[index] === 'aegisProtections') aegisParentRequested = true;
  }
  const descriptors = new ENGINE_ARRAY_CONSTRUCTOR(fields.length);
  let unitId = null;
  for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
    const field = fields[fieldIndex];
    let descriptor;
    try { descriptor = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field); }
    catch (_reflectionError) { attackCombatantSnapshotFailure(field, 'reflection_failure', unitId); }
    ENGINE_OBJECT_DEFINE_PROPERTY(descriptors, ENGINE_STRING_CONSTRUCTOR(fieldIndex), {
      value: descriptor === undefined ? undefined : descriptor,
      enumerable: true, writable: false, configurable: false
    });
    if (!descriptor) {
      if (field === 'aegisProtections') {
        assertAttackSnapshotIntrinsicsUnchanged(field, unitId);
        validateAttackAegisProtectionState(unit, unitId);
      }
      continue;
    }
    if (!ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      attackCombatantSnapshotFailure(field, 'own_accessor', unitId);
    }
    let value = descriptor.value;
    if (field === 'id') unitId = value;
    if ((field === 'armorPenBuff' || field === 'backStabPenetration')
        && value !== null && value !== undefined
        && (typeof value !== 'number' || !ENGINE_NUMBER_IS_FINITE(value))) {
      attackCombatantSnapshotFailure(field, 'invalid_value', unitId);
    }
    if (field === 'effects' || field === 'targetMarks') {
      value = snapshotAttackEffectRows(value, field, unitId);
    }
    if (field === 'aegisProtections') {
      assertAttackSnapshotIntrinsicsUnchanged(field, unitId);
      let validatedLedger;
      try {
        validatedLedger = validateAttackAegisProtectionState(unit, unitId);
      } catch (validationError) {
        let codeDescriptor = null;
        try { codeDescriptor = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(validationError, 'code'); }
        catch (_reflectionError) { }
        const validationCode = codeDescriptor
          && ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, codeDescriptor, ['value'])
          ? codeDescriptor.value : null;
        if (validationCode !== 'STRATEGY_AEGIS_STATE_INVALID'
            && validationCode !== 'STRATEGY_AEGIS_STATE_DUPLICATE_LINK') {
          attackCombatantSnapshotFailure(field, 'reflection_failure', unitId);
        }
        throw validationError;
      }
      // Aegis validation traverses caller-owned row descriptors. Recheck the
      // captured realm immediately after that callback boundary, before any
      // detached-row projection or later combatant fields can hide the source.
      assertAttackSnapshotIntrinsicsUnchanged(field, unitId);
      value = snapshotAttackAegisProtectionRows(validatedLedger, field, unitId);
      assertAttackSnapshotIntrinsicsUnchanged(field, unitId);
      const detachedLedgerOwner = ENGINE_OBJECT_CREATE(null);
      ENGINE_OBJECT_DEFINE_PROPERTY(detachedLedgerOwner, 'aegisProtections', {
        value, enumerable: true, writable: false, configurable: false
      });
      validateAttackAegisProtectionState(detachedLedgerOwner, unitId);
    }
    if (field === 'sourceFieldStates') {
      value = snapshotAttackResourceSourceStates(value, unitId);
    }
    ENGINE_OBJECT_DEFINE_PROPERTY(snapshot, field, {
      value, enumerable: true, writable: false, configurable: false
    });
  }

  // Descriptor traps are callbacks. A later field can replace an earlier
  // top-level effects/targetMarks/Aegis/source-state descriptor after its
  // nested value has passed validation. Runic identity aliases deliberately
  // keep their separate identity+meter fallback protocol.
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass === 1;
    for (let offset = 0; offset < fields.length; offset += 1) {
      const fieldIndex = reverse ? fields.length - 1 - offset : offset;
      const field = fields[fieldIndex];
      const revalidateParentDescriptor = field === 'effects'
        || field === 'targetMarks'
        || field === 'aegisProtections'
        || field === 'sourceFieldStates'
        || (field === 'id' && aegisParentRequested);
      if (!revalidateParentDescriptor) continue;
      let current;
      try {
        current = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
      } catch (_reflectionError) {
        attackCombatantSnapshotFailure(field, 'reflection_failure', unitId);
      }
      if (!sameAttackModifierOwnDescriptor(current || undefined, descriptors[fieldIndex])) {
        attackCombatantSnapshotFailure(field, 'read_set_changed', unitId);
      }
    }
  }
  assertAttackSnapshotIntrinsicsUnchanged('combatant', unitId);
  return ENGINE_OBJECT_FREEZE(snapshot);
}

// Build a writable Engine working graph from an immutable own-data source
// snapshot. Only effect and target-mark rows are mutable during the ordinary
// continuation; source descriptors and formula reads remain detached.
function mutableAttackContinuationRows(value, field, unitId = null) {
  if (!ENGINE_ARRAY_IS_ARRAY(value)) return value;
  const rows = new ENGINE_ARRAY_CONSTRUCTOR(value.length);
  for (let index = 0; index < value.length; index += 1) {
    const slot = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, ENGINE_STRING_CONSTRUCTOR(index));
    if (!slot) continue;
    if (!ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, slot, ['value'])) {
      attackCombatantSnapshotFailure(field + '[' + index + ']', 'own_accessor', unitId);
    }
    const sourceRow = slot.value;
    if (sourceRow == null || typeof sourceRow !== 'object' || ENGINE_ARRAY_IS_ARRAY(sourceRow)) {
      ENGINE_OBJECT_DEFINE_PROPERTY(rows, ENGINE_STRING_CONSTRUCTOR(index), {
        value: sourceRow, enumerable: true, writable: true, configurable: true
      });
      continue;
    }
    const row = ENGINE_OBJECT_CREATE(null);
    const rowFields = field === 'aegisProtections'
      ? ATTACKER_AEGIS_ROW_FIELDS : ATTACKER_EFFECT_ROW_FIELDS;
    for (let fieldIndex = 0; fieldIndex < rowFields.length; fieldIndex += 1) {
      const key = rowFields[fieldIndex];
      const descriptor = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(sourceRow, key);
      if (!descriptor) continue;
      if (!ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
        attackCombatantSnapshotFailure(field + '[' + index + '].' + key, 'own_accessor', unitId);
      }
      ENGINE_OBJECT_DEFINE_PROPERTY(row, key, {
        value: descriptor.value, enumerable: true, writable: true, configurable: true
      });
    }
    ENGINE_OBJECT_DEFINE_PROPERTY(rows, ENGINE_STRING_CONSTRUCTOR(index), {
      value: row, enumerable: true, writable: true, configurable: true
    });
  }
  return rows;
}

function mutableAttackContinuationProjection(snapshot) {
  const projection = ENGINE_OBJECT_CREATE(null);
  let unitId = null;
  for (let fieldIndex = 0; fieldIndex < ATTACKER_FORMULA_FIELDS.length; fieldIndex += 1) {
    const field = ATTACKER_FORMULA_FIELDS[fieldIndex];
    const descriptor = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(snapshot, field);
    if (!descriptor) continue;
    if (!ENGINE_REFLECT_APPLY(ENGINE_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
      attackCombatantSnapshotFailure(field, 'snapshot_accessor');
    }
    if (field === 'id') unitId = descriptor.value;
    let value = descriptor.value;
    if (field === 'effects' || field === 'targetMarks') {
      value = mutableAttackContinuationRows(value, field, unitId);
    }
    ENGINE_OBJECT_DEFINE_PROPERTY(projection, field, {
      value, enumerable: true, writable: true, configurable: true
    });
  }
  return projection;
}

function cloneCombatantSnapshot(value) {
  const ownedSnapshot = cloneCombatantsPreservingExistingOwnership(value);
  if (ownedSnapshot !== null) return ownedSnapshot;
  const safeCopies = new Map();
  const safeRecord = unit => {
    if (!unit || typeof unit !== 'object' || Array.isArray(unit)) return unit;
    if (safeCopies.has(unit)) return safeCopies.get(unit);
    let stunDescriptor;
    try {
      stunDescriptor = Object.getOwnPropertyDescriptor(unit, 'stunTurns');
    } catch (_reflectionError) {
      const error = new TypeError('Stun status requires an inspectable own data counter');
      error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
      error.field = 'stunTurns';
      error.reason = 'reflection_failure';
      throw error;
    }
    if (!stunDescriptor || Object.prototype.hasOwnProperty.call(stunDescriptor, 'value')) {
      safeCopies.set(unit, unit);
      return unit;
    }
    const safe = {};
    safeCopies.set(unit, safe);
    const ownKeys = Reflect.ownKeys(unit);
    for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
      const key = ownKeys[keyIndex];
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(unit, key);
      } catch (_reflectionError) {
        const error = new TypeError('Stun status snapshot contains an uninspectable field');
        error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
        error.field = 'stunTurns';
        error.reason = 'reflection_failure';
        throw error;
      }
      if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) continue;
      Object.defineProperty(safe, key, {
        value: descriptor.value,
        enumerable: descriptor.enumerable,
        writable: true,
        configurable: true
      });
    }
    return safe;
  };
  let sanitized;
  try {
    sanitized = Array.isArray(value) ? value.map(safeRecord) : safeRecord(value);
  } catch (snapshotError) {
    if (snapshotError?.code === 'STRATEGY_STUN_STATUS_STATE_INVALID') throw snapshotError;
    const error = new TypeError('Stun status snapshot contains an uninspectable combatant graph');
    error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
    error.field = 'stunTurns';
    error.reason = 'reflection_failure';
    throw error;
  }
  try {
    return structuredClone(sanitized);
  } catch (_cloneError) {
    const error = new TypeError('Stun status snapshot contains an uncloneable combatant graph');
    error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
    error.field = 'stunTurns';
    error.reason = 'reflection_failure';
    throw error;
  }
}

function resolveAttack({ attacker, defender, skill, turnBonus = 1, rng = new RandomStream(1),
  eventKey = 'match:turn:action', modifiers = {}, procConfig = [], combatants = null, resourceTransition = null, riderOutcomes = {}, aegisOverkillPolicy = null }) {
  initializeRiderSnapshotIntrinsicGuard();
  if (!attacker || !defender || !skill) throw new TypeError('attacker, defender and skill are required');
  if (aegisOverkillPolicy !== null
      && !['cap_at_each_participant_hp', 'redistribute_overflow_to_other_participant'].includes(aegisOverkillPolicy)) {
    const error = new TypeError('aegisOverkillPolicy is not a supported hypothesis-only Aegis allocation policy');
    error.code = 'STRATEGY_AEGIS_REDIRECT_OVERKILL_POLICY_INVALID';
    throw error;
  }
  const skillName = skill.name;
  // The established attacker probe owns armor-penetration inputs and
  // preserves their shield-ledger typed error contract. The separate numeric
  // snapshot owns only raw attack/defense/pet channels before formula math.
  let attackerProbe;
  let attackerProbeResourceIdentityUnstable = false;
  let attackerProbeResourceIdentityFailure = null;
  try {
    attackerProbe = snapshotAttackCombatantFields(attacker, ATTACKER_PROBE_FIELDS);
  } catch (error) {
    const optionalResourceIdentityDrift = error?.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
      && error?.reason === 'read_set_changed'
      && (error?.field === 'advancedResourceName' || error?.field === 'advanced_resource_name');
    if (!optionalResourceIdentityDrift) throw error;
    // A resource-name alias selects optional identity-dependent riders, but it
    // is not itself a base Power Slash damage operand. If its descriptor moves
    // during the first probe, discard that entire probe and retry the complete
    // own-data read set once. The retry publishes only a coherent post-change
    // state; repeated drift or a resource-dependent action still fails closed.
    attackerProbeResourceIdentityFailure = error;
    attackerProbe = snapshotAttackCombatantFields(attacker, ATTACKER_PROBE_FIELDS);
    attackerProbeResourceIdentityUnstable = true;
  }
  const attackerDamageStatInputs = snapshotCombatDamageStatInputs(
    attacker, 'attacker', ATTACKER_DAMAGE_STAT_FIELDS
  );
  const defenderDamageStatInputs = snapshotCombatDamageStatInputs(
    defender, 'defender', DEFENDER_DAMAGE_STAT_FIELDS
  );
  const attackerArmorPenBuff = attackerProbe.armorPenBuff == null ? 0 : attackerProbe.armorPenBuff;
  const attackerBackStabPenetration = attackerProbe.backStabPenetration == null
    ? 0 : attackerProbe.backStabPenetration;
  procConfig = snapshotStatusProcConfig(procConfig);
  const inspectStunCounter = unit => {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(unit, 'stunTurns');
    } catch (_reflectionError) {
      return { turns: 0, valid: false, reason: 'reflection_failure' };
    }
    if (!descriptor) return { turns: 0, valid: false, reason: 'missing_own_data' };
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      return { turns: 0, valid: false, reason: 'accessor' };
    }
    const turns = descriptor.value;
    if (!Number.isSafeInteger(turns) || turns < 0) {
      return { turns: 0, valid: false, reason: 'invalid_value' };
    }
    return {
      turns,
      valid: true,
      writable: descriptor.writable === true,
      descriptor: { ...descriptor },
      reason: descriptor.writable === true ? null : 'not_writable'
    };
  };
  const sameStunCounterSnapshot = (left, right) => {
    const a = left?.descriptor;
    const b = right?.descriptor;
    return !!a && !!b
      && ENGINE_OBJECT_IS(a.value, b.value)
      && a.writable === b.writable
      && a.enumerable === b.enumerable
      && a.configurable === b.configurable;
  };
  const defenderStunCounter = inspectStunCounter(defender);
  if (!defenderStunCounter.valid) {
    const error = new TypeError('Defender Stun formula state is unavailable; an own safe-integer data counter is required');
    error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
    error.field = 'stunTurns';
    error.reason = defenderStunCounter.reason;
    error.unitRole = 'defender';
    throw error;
  }
  // Snapshot Stun/Oathshield proc inputs as own data properties before the
  // exchange. Accessors and inherited values are not event-time observations.
  const stunProcInputs = new Map();
  const readOwnStunProcData = (proc, field) => {
    if (STATUS_PROC_INVALID_FIELDS.get(proc)?.includes(field)) {
      const error = new TypeError(`Oathshield proc ${field} must be an own data property`);
      error.code = 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID';
      error.field = field;
      throw error;
    }
    const descriptor = Object.getOwnPropertyDescriptor(proc, field);
    if (!descriptor) {
      if (field in proc) {
        const error = new TypeError(`Oathshield proc ${field} must be an own data property`);
        error.code = 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID';
        error.field = field;
        throw error;
      }
      return undefined;
    }
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      const error = new TypeError(`Oathshield proc ${field} must be an own data property`);
      error.code = 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID';
      error.field = field;
      throw error;
    }
    return descriptor.value;
  };
  for (const proc of (Array.isArray(procConfig) ? procConfig : [])) {
    if (!proc || typeof proc !== 'object' || proc.effect !== 'stun') continue;
    const invalidStunFields = STATUS_PROC_INVALID_FIELDS.get(proc) || [];
    const durationDescriptor = Object.getOwnPropertyDescriptor(proc, 'duration');
    // Preserve the pre-snapshot precedence: Stun duration is validated before
    // Oathshield operands, including when both carry malformed input. An
    // accessor/inherited duration is represented by the snapshot marker.
    if (invalidStunFields.includes('duration')
        || (!durationDescriptor && 'duration' in proc)
        || (durationDescriptor && !Object.prototype.hasOwnProperty.call(durationDescriptor, 'value'))) {
      throw new TypeError('Stun duration must be a positive integer');
    }
    const duration = durationDescriptor ? durationDescriptor.value : undefined;
    if (duration !== undefined && (!Number.isSafeInteger(duration) || duration < 1)) {
      throw new TypeError('Stun duration must be a positive integer');
    }
    if (invalidStunFields.length) {
      const field = invalidStunFields[0];
      const error = new TypeError(`Oathshield proc ${field} must be an own data property`);
      error.code = 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID';
      error.field = field;
      throw error;
    }
    const oathshieldRate = readOwnStunProcData(proc, 'oathshieldRate');
    const input = { duration, oathshieldRate, recipientId: null,
      balanceProfile: 'capture_era', maxLevel: false };
    if (oathshieldRate != null) {
      if (typeof oathshieldRate !== 'number' || !Number.isFinite(oathshieldRate)
          || oathshieldRate < 0.10 || oathshieldRate > 0.15) {
        throw new TypeError('Oathshield pre-adjustment rate must be an observed per-unit value between 0.10 and 0.15');
      }
      const requestedId = readOwnStunProcData(proc, 'oathshieldRecipientId');
      if (requestedId != null) {
        if (typeof requestedId !== 'string'
            && !(typeof requestedId === 'number' && Number.isFinite(requestedId))) {
          const error = new TypeError('Oathshield proc oathshieldRecipientId must be a string or finite number');
          error.code = 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID';
          error.field = 'oathshieldRecipientId';
          throw error;
        }
        input.recipientId = String(requestedId);
      }
      const maxLevel = readOwnStunProcData(proc, 'oathshieldMaxLevel');
      if (maxLevel !== undefined && typeof maxLevel !== 'boolean') {
        const error = new TypeError('Oathshield proc oathshieldMaxLevel must be a boolean');
        error.code = 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID';
        error.field = 'oathshieldMaxLevel';
        throw error;
      }
      const balanceProfile = readOwnStunProcData(proc, 'oathshieldBalanceProfile');
      if (balanceProfile !== undefined
          && balanceProfile !== 'capture_era' && balanceProfile !== 'current') {
        const error = new TypeError('Oathshield proc oathshieldBalanceProfile must be capture_era or current');
        error.code = 'STRATEGY_OATHSHIELD_PROC_INPUT_INVALID';
        error.field = 'oathshieldBalanceProfile';
        throw error;
      }
      input.maxLevel = maxLevel === true;
      input.balanceProfile = input.maxLevel ? 'current' : (balanceProfile ?? 'capture_era');
    }
    stunProcInputs.set(proc, input);
  }

  // Capture an attacker-recipient Stun destination before any exchange
  // action can mutate HP, shields, resources or status. Preserve the descriptor
  // even when invalid; the later trigger/survival gate decides whether this
  // proc actually requires a writable destination, then carries this snapshot
  // through addStun's commit.
  let attackerStunCounter = null;
  for (const [proc, input] of stunProcInputs) {
    if (proc.recipient !== 'attacker') continue;
    if (attackerStunCounter === null) attackerStunCounter = inspectStunCounter(attacker);
    input.stunCounterSnapshot = attackerStunCounter;
  }

  if (attackerProbe.slotVacant === true || defender.slotVacant === true) {
    const error = new Error('vacant initiative slots are inactive roster positions, not combatants');
    error.code = 'STRATEGY_VACANT_SLOT_NOT_COMBATANT';
    throw error;
  }
  // Validate the acting owner's counter before any action can mutate HP,
  // shields, status or resources. Missing/malformed counters must fail atomic.
  if (!Object.prototype.hasOwnProperty.call(attackerProbe, 'chaosMarks')
      || typeof attackerProbe.chaosMarks !== 'number' || !Number.isSafeInteger(attackerProbe.chaosMarks)
      || attackerProbe.chaosMarks < 0) {
    const error = new TypeError('attacker.chaosMarks must be an explicit nonnegative safe integer');
    error.code = 'STRATEGY_CHAOS_MARK_STATE_INVALID';
    error.unitId = attackerProbe.id == null ? null : String(attackerProbe.id);
    error.value = attackerProbe.chaosMarks;
    throw error;
  }
  if (!(rng instanceof RandomStream)) throw new TypeError('rng must be RandomStream');
  if (attackerProbe.alive === false) {
    const error = new Error('Cannot resolve an action for an actor who was already dead');
    error.code = 'ACTION_ACTOR_NOT_ALIVE';
    throw error;
  }
  // Snapshot the skill/rider contract before deciding whether this action
  // consumes a resource-specific formula. Caller-owned descriptors may run
  // Proxy callbacks, so any later resource rejection publishes diagnostics
  // through the Engine-captured TypeError/defineProperty intrinsics.
  const skillOverrides = snapshotSkillOverrides(skill);
  const sk = getSkill(skillName, skillOverrides);
  const riders = snapshotSkillRiders(sk.riders ?? {});

  // Snapshot event-time resource operands once so preview and the late live
  // commit cannot observe different caller-owned values.
  if (resourceTransition != null) {
    resourceTransition = snapshotResourceTransition(resourceTransition);
  }

  // A Focus-scaled rider binds both its identity and numeric meter to one
  // atomic own-data observation of the original attacker. The initial
  // attackerProbe is a detached combatant snapshot; reading identity and meter
  // from that copy would preserve a stale name if a caller Proxy changed the
  // original actor while the probe was being assembled.
  let attackerResourceState;
  let runicResourceName = null;
  let runicIdentityUnknown = false;
  const attackerClass = resolveCombatClass(attackerProbe);
  if (attackerProbeResourceIdentityUnstable && riders.focusScaling === true) {
    // Focus-scaled actions require one atomic name+meter tuple. The probe's
    // top-level read-set drift proves that tuple was not observed atomically;
    // retain the resource reader's established typed unknown-state contract.
    const error = new ENGINE_TYPE_ERROR(
      'Combatant Advanced Resource identity changed during the Focus action snapshot'
    );
    ENGINE_OBJECT_DEFINE_PROPERTY(error, 'code', {
      value: 'RESOURCE_STATE_UNKNOWN', writable: true, enumerable: true, configurable: true
    });
    ENGINE_OBJECT_DEFINE_PROPERTY(error, 'unknownFields', {
      value: ['advancedResourceName'], writable: true, enumerable: true, configurable: true
    });
    ENGINE_OBJECT_DEFINE_PROPERTY(error, 'unknownResourceFields', {
      value: [], writable: true, enumerable: true, configurable: true
    });
    ENGINE_OBJECT_DEFINE_PROPERTY(error, 'unknownResourceMaxFields', {
      value: [], writable: true, enumerable: true, configurable: true
    });
    throw error;
  }
  if (attackerProbeResourceIdentityUnstable && resourceTransition != null) {
    throw attackerProbeResourceIdentityFailure;
  }
  if (attackerProbeResourceIdentityUnstable) {
    runicIdentityUnknown = true;
    attackerResourceState = readAdvancedResource(attackerProbe);
  } else if (riders.focusScaling === true) {
    const resourceSnapshot = readAdvancedResourceNameAndState(attacker);
    if (resourceSnapshot.name !== 'Focus') {
      const error = new ENGINE_TYPE_ERROR('focusScaling skill rider requires the Focus resource');
      // Caller-owned skill/rider descriptor callbacks have already run by
      // this point and may have installed inherited Error metadata setters.
      ENGINE_OBJECT_DEFINE_PROPERTY(error, 'code', {
        value: 'STRATEGY_SKILL_RIDER_RESOURCE_MISMATCH',
        writable: true, enumerable: true, configurable: true
      });
      ENGINE_OBJECT_DEFINE_PROPERTY(error, 'skill', {
        value: skillName, writable: true, enumerable: true, configurable: true
      });
      ENGINE_OBJECT_DEFINE_PROPERTY(error, 'resourceName', {
        value: resourceSnapshot.name, writable: true, enumerable: true, configurable: true
      });
      throw error;
    }
    attackerResourceState = {
      value: resourceSnapshot.value,
      max: resourceSnapshot.max
    };
  } else {
    attackerResourceState = readAdvancedResource(attackerProbe);
    const probeIsFull = attackerResourceState.value >= attackerResourceState.max;
    if (attackerClass === 'Magic Knight' && probeIsFull) {
      try {
        // Runic Momentum is also an identity-dependent full-meter rider. Read
        // the name and meter from the original actor as one validated tuple;
        // the copied probe may otherwise combine a stale Runic name with a
        // newer Rage/Grace meter after a Proxy descriptor callback.
        const resourceSnapshot = readAdvancedResourceNameAndState(attacker);
        attackerResourceState = {
          value: resourceSnapshot.value,
          max: resourceSnapshot.max
        };
        if (resourceSnapshot.name === 'Runic Energy'
            && resourceSnapshot.value >= resourceSnapshot.max) {
          runicResourceName = resourceSnapshot.name;
        }
      } catch (error) {
        // Missing/unknown identity historically did not activate Runic
        // Momentum. Keep that neutral behavior, but read the numeric meter
        // directly from the original actor rather than retaining a potentially
        // mixed attackerProbe snapshot. Conflicting/invalid identity remains
        // an input error and must not be hidden.
        if (error?.code !== 'RESOURCE_STATE_UNKNOWN') throw error;
        runicIdentityUnknown = true;
        attackerResourceState = readAdvancedResource(attacker);
      }
    }
  }

  // Validate the optional action-level resource ledger before mutating HP,
  // shields, or effects. The identity-dependent paths above have replaced the
  // probe value with their exact atomic name+meter snapshot.
  const resourcePreview = resourceTransition != null
    ? applyResourceTransition({
      resource: attackerResourceState.value,
      resourceMax: attackerResourceState.max,
      alive: attackerProbe.alive
    }, resourceTransition)
    : null;
  const fullResource = attackerResourceState.value >= attackerResourceState.max;
  const isRunicMomentumAction = attackerClass === 'Magic Knight'
    && runicResourceName === 'Runic Energy' && fullResource;
  const requiresShieldFormulaSnapshot = isRunicMomentumAction || skillName === 'Runebound Slash';
  const attackerFormulaSnapshot = requiresShieldFormulaSnapshot || runicIdentityUnknown
    ? snapshotAttackCombatantFields(attacker, ATTACKER_FORMULA_FIELDS)
    : null;
  const completeShieldPreflight = requiresShieldFormulaSnapshot
    ? validateCompleteShieldLedgerState(attackerFormulaSnapshot, { deferReviveOverlap: true })
    : null;
  // If the original actor's Runic identity is unavailable or changes during
  // the combined read, withhold only the Runic rider. Continue the ordinary
  // action from a fresh own-data attacker projection instead of leaving the
  // caller Proxy in the structuredClone preview graph.
  const attackerRead = requiresShieldFormulaSnapshot
    ? Object.assign(Object.create(null), attackerFormulaSnapshot, completeShieldPreflight.sourceSnapshot)
    : runicIdentityUnknown ? mutableAttackContinuationProjection(attackerFormulaSnapshot) : attacker;
  const shieldValidationUnit = completeShieldPreflight?.sourceSnapshot || attackerRead;
  // Detach every field consumed by Effects' modifier helpers. The ordinary
  // (non-Runic) attack path otherwise leaves attackerRead as the caller object,
  // and defender remains caller-owned on every path. A Proxy-backed effects
  // array could therefore execute [[Get]] / mutable Array.filter in formula
  // construction after the numeric combatant snapshots had already passed.
  const attackerModifierRead = snapshotAttackCombatantFields(
    attackerRead, ATTACK_MODIFIER_SNAPSHOT_FIELDS
  );
  const defenderModifierRead = snapshotAttackCombatantFields(
    defender, ATTACK_MODIFIER_SNAPSHOT_FIELDS
  );
  // Validate configured Fireball rate provenance before the attack can mutate
  // the primary target. The source catalogue supplies an own JSON data field;
  // inherited/accessor/malformed overrides must not become partial exchanges.
  const splashRateDescriptor = Object.getOwnPropertyDescriptor(riders, 'splashRate');
  if (!splashRateDescriptor && 'splashRate' in riders) {
    const error = new TypeError('Fireball splashRate must be an own data property');
    error.code = 'STRATEGY_FIREBALL_SPLASH_RATE_INVALID';
    error.field = 'splashRate';
    throw error;
  }
  if (splashRateDescriptor) {
    if (!Object.prototype.hasOwnProperty.call(splashRateDescriptor, 'value')
        || typeof splashRateDescriptor.value !== 'number'
        || !Number.isFinite(splashRateDescriptor.value) || splashRateDescriptor.value < 0) {
      const error = new TypeError('Fireball splashRate must be an own finite nonnegative numeric data property');
      error.code = 'STRATEGY_FIREBALL_SPLASH_RATE_INVALID';
      error.field = 'splashRate';
      throw error;
    }
  }
  const configuredSplashRate = splashRateDescriptor?.value;
  // Some captured support riders are conditional outcomes, not deterministic
  // skill defaults. Require an explicit, identity-bound observation from the
  // caller rather than inventing a proc chance or recipient.
  riderOutcomes = snapshotRiderOutcomes(riderOutcomes);
  const unsupportedOutcomeKeys = Object.keys(riderOutcomes).filter(key => !['radiantGuardReduction', 'divineBarrierShield', 'radiantGuardShield', 'sacredOathShield', 'aegisProtection', 'heavenMercy', 'bloodFrenzyRetaliation', 'blessedRecoveryCleanse', 'blessedRecovery', 'spellbreakerCut', 'mirrorAegisCounter'].includes(key));
  if (unsupportedOutcomeKeys.length) {
    const error = new Error(`Unsupported explicit rider outcome(s): ${unsupportedOutcomeKeys.join(', ')}`);
    error.code = 'STRATEGY_RIDER_OUTCOME_UNSUPPORTED';
    throw error;
  }
  const combatantInputs = Array.isArray(combatants) ? [...combatants] : [];
  if (runicIdentityUnknown) {
    // Replace this exact caller-owned attacker reference in the preview graph
    // with the detached projection used by the ordinary no-Runic continuation.
    for (let index = 0; index < combatantInputs.length; index += 1) {
      if (combatantInputs[index] === attacker) combatantInputs[index] = attackerRead;
    }
  }
  const allCombatants = [...new Set([...combatantInputs, attackerRead, defender])];
  // Capture each participant's target-mark rows once before formula evaluation
  // or owner-action cleanup. Caller-supplied roster peers are no less
  // untrusted than the acting attacker/defender.
  const targetMarksByUnit = new Map();
  for (const unit of allCombatants) {
    const snapshot = unit === defender ? defenderModifierRead
      : (unit === attacker || unit === attackerRead) ? attackerModifierRead
        : snapshotAttackCombatantFields(unit, ['targetMarks']);
    targetMarksByUnit.set(unit, snapshot.targetMarks);
  }
  const hasMirrorAegisCounterOutcome = Object.prototype.hasOwnProperty.call(riderOutcomes, 'mirrorAegisCounter');
  const mirrorAegisCounterOutcome = hasMirrorAegisCounterOutcome
    ? riderOutcomes.mirrorAegisCounter : null;
  if (hasMirrorAegisCounterOutcome) {
    const fields = [
      'applicationPhase', 'assumption', 'balancedDamageBase', 'counterOwnerId',
      'counterRecipientId', 'evidenceClass', 'hypothesisId', 'outgoingMultiplier',
      'schema', 'targetDamageTakenMultiplier', 'triggerRule'
    ];
    const outcomeKeys = mirrorAegisCounterOutcome && typeof mirrorAegisCounterOutcome === 'object'
      && !Array.isArray(mirrorAegisCounterOutcome)
      ? Object.keys(mirrorAegisCounterOutcome).sort() : [];
    const supportedTriggerRules = [
      'any_positive_incoming_attack', 'positive_shield_absorption', 'positive_hp_damage'
    ];
    const supportedApplicationPhases = ['after_primary_hit', 'after_retaliation'];
    const numericFields = [
      'balancedDamageBase', 'outgoingMultiplier', 'targetDamageTakenMultiplier'
    ];
    const identityIsBound = typeof mirrorAegisCounterOutcome?.counterOwnerId === 'string'
      && mirrorAegisCounterOutcome.counterOwnerId === String(defender.id)
      && typeof mirrorAegisCounterOutcome?.counterRecipientId === 'string'
      && mirrorAegisCounterOutcome.counterRecipientId === String(attacker.id);
    const hasValidNumericInputs = numericFields.every(field =>
      typeof mirrorAegisCounterOutcome?.[field] === 'number'
      && Number.isFinite(mirrorAegisCounterOutcome[field])
      && mirrorAegisCounterOutcome[field] >= 0);
    if (Object.keys(riderOutcomes).sort().join('|') !== 'mirrorAegisCounter'
        || outcomeKeys.join('|') !== fields.join('|')
        || mirrorAegisCounterOutcome.schema !== 'veyra.mirror_aegis.counter_hypothesis.v1'
        || mirrorAegisCounterOutcome.evidenceClass !== 'simulator_assumption'
        || typeof mirrorAegisCounterOutcome.hypothesisId !== 'string'
        || !mirrorAegisCounterOutcome.hypothesisId.trim()
        || mirrorAegisCounterOutcome.hypothesisId.length > 256
        || typeof mirrorAegisCounterOutcome.assumption !== 'string'
        || !mirrorAegisCounterOutcome.assumption.trim()
        || mirrorAegisCounterOutcome.assumption.length > 2048
        || !supportedTriggerRules.includes(mirrorAegisCounterOutcome.triggerRule)
        || !supportedApplicationPhases.includes(mirrorAegisCounterOutcome.applicationPhase)
        || !identityIsBound || !hasValidNumericInputs) {
      const error = new TypeError('Mirror Aegis requires one exact identity-bound, unweighted trigger/timing hypothesis with explicit formula operands');
      error.code = 'STRATEGY_MIRROR_AEGIS_COUNTER_HYPOTHESIS_INVALID';
      throw error;
    }
  }
  const hasBlessedRecoveryCleanse = Object.prototype.hasOwnProperty.call(riderOutcomes, 'blessedRecoveryCleanse');
  const blessedRecoveryCleanse = hasBlessedRecoveryCleanse ? riderOutcomes.blessedRecoveryCleanse : null;
  const hasBlessedRecoveryOutcome = Object.prototype.hasOwnProperty.call(riderOutcomes, 'blessedRecovery');
  const blessedRecoveryOutcome = hasBlessedRecoveryOutcome ? riderOutcomes.blessedRecovery : null;
  const hasSpellbreakerCutOutcome = Object.prototype.hasOwnProperty.call(riderOutcomes, 'spellbreakerCut');
  const spellbreakerCutOutcome = hasSpellbreakerCutOutcome ? riderOutcomes.spellbreakerCut : null;
  if (hasBlessedRecoveryCleanse && hasBlessedRecoveryOutcome) {
    const error = new Error('Blessed Recovery legacy cleanse and R453 complete outcome forms cannot be combined');
    error.code = 'STRATEGY_BLESSED_RECOVERY_OUTCOME_CONFLICT';
    throw error;
  }
  if (hasBlessedRecoveryOutcome) {
    const keys = blessedRecoveryOutcome && typeof blessedRecoveryOutcome === 'object' && !Array.isArray(blessedRecoveryOutcome)
      ? Object.keys(blessedRecoveryOutcome).sort() : [];
    const cleanse = blessedRecoveryOutcome?.cleanse;
    const healRows = blessedRecoveryOutcome?.recipientHeals;
    const healIds = Array.isArray(healRows) ? healRows.map(row => String(row?.recipientId ?? '')) : [];
    const rosterShapeValid = Array.isArray(combatants) && allCombatants.length === combatants.length
      && allCombatants.includes(attacker) && allCombatants.includes(defender)
      && new Set(allCombatants.map(unit => String(unit.id))).size === allCombatants.length
      && new Set(allCombatants.map(unit => String(unit.side))).size === 2
      && String(attackerRead.side) !== String(defender.side)
      && (allCombatants.length === 2
        || (allCombatants.length === 10
          && ['ally', 'enemy'].every(side => allCombatants.filter(unit => String(unit.side) === side).length === 5)));
    const healRowsValid = Array.isArray(healRows) && healRows.length <= 5
      && new Set(healIds).size === healIds.length
      && healRows.every(row => row && typeof row === 'object' && !Array.isArray(row)
        && Object.keys(row).sort().join('|') === 'appliedAmount|recipientId'
        && typeof row.recipientId === 'string' && row.recipientId.trim().length > 0
        && Number.isFinite(row.appliedAmount) && row.appliedAmount > 0
        && allCombatants.some(unit => String(unit.id) === row.recipientId
          && String(unit.side) === String(attackerRead.side) && unit.alive === true && Number(unit.hp) > 0));
    const soloHealValid = allCombatants.length !== 2
      || (Array.isArray(healRows) && healRows.length <= 1
        && (healRows.length === 0 || healIds[0] === String(attackerRead.id)));
    let cleanseRecipient = null;
    let cleanseValid = cleanse === null;
    if (cleanse !== null && cleanse !== undefined) {
      const cleanseKeys = cleanse && typeof cleanse === 'object' && !Array.isArray(cleanse)
        ? Object.keys(cleanse).sort() : [];
      const cleanseRecipients = typeof cleanse?.recipientId === 'string'
        ? allCombatants.filter(unit => String(unit.id) === cleanse.recipientId) : [];
      cleanseRecipient = cleanseRecipients.length === 1 ? cleanseRecipients[0] : null;
      const sideCounts = new Map();
      for (const unit of allCombatants) sideCounts.set(String(unit.side), (sideCounts.get(String(unit.side)) || 0) + 1);
      const fullFiveRoster = allCombatants.length === 10 && sideCounts.size === 2
        && [...sideCounts.values()].every(count => count === 5);
      cleanseValid = cleanseKeys.join('|') === 'effectName|recipientId'
        && typeof cleanse.recipientId === 'string' && !!cleanse.recipientId.trim()
        && ['Poison', 'Frostfire', 'Elemental Dominion', 'Death Mark'].includes(cleanse.effectName)
        && fullFiveRoster && !!cleanseRecipient && cleanseRecipient !== attacker
        && String(cleanseRecipient.side) === String(attackerRead.side)
        && cleanseRecipient.alive === true && Number(cleanseRecipient.hp) > 0
        && cleanseRecipient.slotVacant !== true;
    }
    if (sk.name !== 'Blessed Recovery' || resolveCombatClass(attackerRead) !== 'Saint'
        || Object.keys(riderOutcomes).sort().join('|') !== 'blessedRecovery'
        || keys.join('|') !== 'cleanse|evidence|recipientHeals'
        || typeof blessedRecoveryOutcome.evidence !== 'string' || !blessedRecoveryOutcome.evidence.trim()
        || !rosterShapeValid || !healRowsValid || !soloHealValid || !cleanseValid) {
      const error = new Error('R453 Blessed Recovery requires a Saint, complete 1v1/5v5 roster, explicit cleanse null-or-recipient/status, explicit applied heal rows (including an empty array when none occurred), and event-time evidence');
      error.code = 'STRATEGY_BLESSED_RECOVERY_OUTCOME_INVALID';
      error.unitId = attackerRead.id;
      error.skill = sk.name;
      throw error;
    }
    if (cleanseRecipient) {
      // Preflight the existing native cleanse reducer on a clone so validation
      // cannot leave a partially-mutated event-time roster.
      applyBlessedRecoveryCleanseOutcome(attackerRead, cloneCombatantSnapshot(cleanseRecipient), cleanse.effectName);
    }
  } else if (sk.name === 'Blessed Recovery' && !hasBlessedRecoveryCleanse) {
    const error = new Error('Blessed Recovery requires an explicit R453 event-time outcome; the cleanse trigger and any applied heal amount are not inferred');
    error.code = 'STRATEGY_BLESSED_RECOVERY_OUTCOME_UNRESOLVED';
    error.unitId = attackerRead.id;
    throw error;
  } else if (sk.name !== 'Blessed Recovery' && hasBlessedRecoveryOutcome) {
    const error = new Error('Blessed Recovery outcome cannot be attached to another skill');
    error.code = 'STRATEGY_BLESSED_RECOVERY_OUTCOME_INVALID';
    throw error;
  }
  if (hasSpellbreakerCutOutcome || sk.name === 'Spellbreaker Cut') {
    const outcomeKeys = spellbreakerCutOutcome && typeof spellbreakerCutOutcome === 'object' && !Array.isArray(spellbreakerCutOutcome)
      ? Object.keys(spellbreakerCutOutcome).sort() : [];
    if (sk.name !== 'Spellbreaker Cut' || resolveCombatClass(attackerRead) !== 'Magic Knight'
        || Object.keys(riderOutcomes).sort().join('|') !== 'spellbreakerCut'
        || outcomeKeys.join('|') !== 'bonusApplied|evidence'
        || typeof spellbreakerCutOutcome.bonusApplied !== 'boolean'
        || typeof spellbreakerCutOutcome.evidence !== 'string' || !spellbreakerCutOutcome.evidence.trim()
        || !Number.isFinite(riders.bonusWhenBuffRemoved) || riders.bonusWhenBuffRemoved <= 0) {
      const error = new Error('Spellbreaker Cut requires a Magic Knight and an explicit event-time bonusApplied boolean with evidence; the unknown trigger rule is never inferred');
      error.code = 'STRATEGY_SPELLBREAKER_CUT_OUTCOME_INVALID';
      error.unitId = attackerRead.id;
      throw error;
    }
  }
  let blessedRecoveryRecipient = null;
  if (hasBlessedRecoveryCleanse) {
    const outcomeKeys = blessedRecoveryCleanse && typeof blessedRecoveryCleanse === 'object' && !Array.isArray(blessedRecoveryCleanse)
      ? Object.keys(blessedRecoveryCleanse).sort() : [];
    const rosterIds = allCombatants.map(unit => String(unit?.id));
    const sideCounts = new Map();
    for (const unit of allCombatants) sideCounts.set(String(unit?.side), (sideCounts.get(String(unit?.side)) || 0) + 1);
    const fullFiveRoster = Array.isArray(combatants) && combatants.length === 10 && allCombatants.length === 10
      && allCombatants.includes(attacker) && allCombatants.includes(defender)
      && new Set(rosterIds).size === 10 && sideCounts.size === 2
      && [...sideCounts.values()].every(count => count === 5)
      && String(attackerRead.side) !== String(defender.side);
    const recipientId = blessedRecoveryCleanse?.recipientId;
    const recipients = typeof recipientId === 'string'
      ? allCombatants.filter(unit => String(unit.id) === recipientId) : [];
    blessedRecoveryRecipient = recipients.length === 1 ? recipients[0] : null;
    if (sk.name !== 'Blessed Recovery' || resolveCombatClass(attackerRead) !== 'Saint'
        || Object.keys(riderOutcomes).sort().join('|') !== 'blessedRecoveryCleanse'
        || outcomeKeys.join('|') !== 'effectName|recipientId'
        || typeof recipientId !== 'string' || !recipientId.trim()
        || !['Poison', 'Frostfire', 'Elemental Dominion', 'Death Mark'].includes(blessedRecoveryCleanse.effectName)
        || !fullFiveRoster || !blessedRecoveryRecipient || blessedRecoveryRecipient === attacker
        || String(blessedRecoveryRecipient.side) !== String(attackerRead.side)
        || blessedRecoveryRecipient.alive !== true || !(Number(blessedRecoveryRecipient.hp) > 0)
        || blessedRecoveryRecipient.slotVacant === true) {
      const error = new Error('Blessed Recovery cleanse requires a Saint, a complete 5v5 roster, and one explicit living same-side non-actor recipient with a supported named status; no recipient selection is inferred');
      error.code = 'STRATEGY_BLESSED_RECOVERY_CLEANSE_OUTCOME_INVALID';
      error.unitId = attackerRead.id;
      error.skill = sk.name;
      error.recipientId = typeof recipientId === 'string' ? recipientId : null;
      throw error;
    }
    // Run the existing transition against a deep copy before any HP, shield,
    // resource, or status mutation. This proves that the exact named status is
    // present and safely removable in the event-time recipient snapshot.
    applyBlessedRecoveryCleanseOutcome(attackerRead, cloneCombatantSnapshot(blessedRecoveryRecipient), blessedRecoveryCleanse.effectName);
  }
  const heavenMercyOutcome = riderOutcomes.heavenMercy ?? null;
  if (heavenMercyOutcome != null) {
    const outcomeKeys = heavenMercyOutcome && typeof heavenMercyOutcome === 'object' && !Array.isArray(heavenMercyOutcome)
      ? Object.keys(heavenMercyOutcome).sort() : [];
    const recipientRows = heavenMercyOutcome && Array.isArray(heavenMercyOutcome.recipientHeals)
      ? heavenMercyOutcome.recipientHeals : [];
    const rosterShapeValid = Array.isArray(combatants) && allCombatants.length === combatants.length
      && allCombatants.includes(attacker) && allCombatants.includes(defender)
      && new Set(allCombatants.map(unit => String(unit.id))).size === allCombatants.length
      && new Set(allCombatants.map(unit => String(unit.side))).size === 2
      && String(attackerRead.side) !== String(defender.side)
      && (allCombatants.length === 2
        || (allCombatants.length === 10
          && ['ally', 'enemy'].every(side => allCombatants.filter(unit => String(unit.side) === side).length === 5)));
    const recipientIds = recipientRows.map(row => String(row?.recipientId ?? ''));
    const recipientRowsValid = recipientRows.length <= 5
      && new Set(recipientIds).size === recipientIds.length
      && recipientRows.every(row => row && typeof row === 'object' && !Array.isArray(row)
        && Object.keys(row).sort().join('|') === 'appliedAmount|recipientId'
        && typeof row.recipientId === 'string' && row.recipientId.trim().length > 0
        && Number.isFinite(row.appliedAmount) && row.appliedAmount > 0
        && allCombatants.some(unit => String(unit.id) === row.recipientId
          && String(unit.side) === String(attackerRead.side) && unit.alive === true && Number(unit.hp) > 0));
    const soloRecipientValid = allCombatants.length !== 2
      || (recipientRows.length === 1 && recipientIds[0] === String(attackerRead.id));
    if (sk.name !== 'Heaven Mercy' || resolveCombatClass(attackerRead) !== 'Saint' || !rosterShapeValid
        || outcomeKeys.join('|') !== 'casterHealApplied|recipientHeals'
        || !Number.isFinite(heavenMercyOutcome.casterHealApplied) || heavenMercyOutcome.casterHealApplied <= 0
        || !Array.isArray(heavenMercyOutcome.recipientHeals) || !recipientRowsValid || !soloRecipientValid) {
      const error = new Error('Heaven Mercy requires a Saint on a complete 1v1 or 5v5 roster, an explicit applied caster-heal amount, and zero to five unique living same-side recipient IDs with explicit applied amounts; recipient selection and heal formula remain caller-owned');
      error.code = 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED';
      error.unitId = attackerRead.id;
      error.skill = sk.name;
      throw error;
    }
  } else if (sk.name !== 'Heaven Mercy' && Object.prototype.hasOwnProperty.call(riderOutcomes, 'heavenMercy')) {
    const error = new Error('Heaven Mercy outcome cannot be attached to another skill');
    error.code = 'STRATEGY_HEAVEN_MERCY_OUTCOME_INVALID';
    throw error;
  }
  const radiantGuardReduction = riderOutcomes.radiantGuardReduction ?? null;
  const divineBarrierShield = riderOutcomes.divineBarrierShield ?? null;
  const radiantGuardShield = riderOutcomes.radiantGuardShield ?? null;
  const sacredOathShield = riderOutcomes.sacredOathShield ?? null;
  const aegisProtection = riderOutcomes.aegisProtection ?? null;
  const bloodFrenzyRetaliation = riderOutcomes.bloodFrenzyRetaliation ?? null;
  if (bloodFrenzyRetaliation != null) {
    const outcomeKeys = bloodFrenzyRetaliation && typeof bloodFrenzyRetaliation === 'object'
      && !Array.isArray(bloodFrenzyRetaliation) ? Object.keys(bloodFrenzyRetaliation).sort() : [];
    if (Object.keys(riderOutcomes).sort().join('|') !== 'bloodFrenzyRetaliation'
        || outcomeKeys.join('|') !== 'rate'
        || typeof bloodFrenzyRetaliation.rate !== 'number'
        || !Number.isFinite(bloodFrenzyRetaliation.rate)
        || bloodFrenzyRetaliation.rate <= 0 || bloodFrenzyRetaliation.rate > 1) {
      const error = new Error('Blood Frenzy retaliation requires one explicit per-action resolved rate in (0, 1], with no combined rider outcomes');
      error.code = 'STRATEGY_BLOOD_FRENZY_RETALIATION_OUTCOME_INVALID';
      error.rate = bloodFrenzyRetaliation?.rate ?? null;
      throw error;
    }
  }
  const supportShieldOutcome = radiantGuardShield != null || sacredOathShield != null;
  let divineBarrierRecipients = null;
  let divineBarrierRecipientIds = null;
  let divineBarrierTeamOutcome = false;
  if (radiantGuardReduction != null) {
    const keys = radiantGuardReduction && typeof radiantGuardReduction === 'object' && !Array.isArray(radiantGuardReduction)
      ? Object.keys(radiantGuardReduction).sort() : [];
    if (sk.name !== 'Radiant Guard' || !radiantGuardReduction || typeof radiantGuardReduction !== 'object'
        || Array.isArray(radiantGuardReduction)
        || keys.length !== 2 || keys[0] !== 'recipientId' || keys[1] !== 'reductionPct'
        || String(radiantGuardReduction.recipientId) !== String(attackerRead.id)
        || radiantGuardReduction.reductionPct !== 30) {
      const error = new Error('Radiant Guard reduction requires an explicit 30% outcome naming the acting Radiant Guard user as recipient');
      error.code = 'STRATEGY_RADIANT_GUARD_REDUCTION_OUTCOME_UNRESOLVED';
      throw error;
    }
  }
  if (divineBarrierShield != null) {
    const keys = divineBarrierShield && typeof divineBarrierShield === 'object' && !Array.isArray(divineBarrierShield)
      ? Object.keys(divineBarrierShield).sort() : [];
    const ids = allCombatants.map(unit => String(unit?.id));
    const exactSoloRoster = Array.isArray(combatants) && combatants.length === 2 && allCombatants.length === 2
      && allCombatants.includes(attacker) && allCombatants.includes(defender)
      && new Set(ids).size === 2 && new Set(allCombatants.map(unit => String(unit?.side))).size === 2
      && String(attackerRead.side) !== String(defender.side);
    const rosterIds = Array.isArray(combatants) ? combatants.map(unit => String(unit?.id)) : [];
    const sideCounts = new Map();
    for (const unit of allCombatants) sideCounts.set(String(unit.side), (sideCounts.get(String(unit.side)) || 0) + 1);
    const exactFiveRoster = Array.isArray(combatants) && combatants.length === 10 && allCombatants.length === 10
      && allCombatants.includes(attacker) && allCombatants.includes(defender)
      && new Set(ids).size === 10 && new Set(rosterIds).size === 10
      && sideCounts.size === 2 && [...sideCounts.values()].every(count => count === 5)
      && String(attackerRead.side) !== String(defender.side);
    const isSoloOutcome = keys.length === 1 && keys[0] === 'recipientId'
      && String(divineBarrierShield?.recipientId) === String(attackerRead.id);
    const isTeamOutcome = keys.length === 1 && keys[0] === 'recipientIds'
      && Array.isArray(divineBarrierShield?.recipientIds)
      && divineBarrierShield.recipientIds.length >= 1 && divineBarrierShield.recipientIds.length <= 5;
    if (sk.name !== 'Divine Barrier' || !divineBarrierShield || typeof divineBarrierShield !== 'object'
        || Array.isArray(divineBarrierShield) || resolveCombatClass(attackerRead) !== 'Saint'
        || !(exactSoloRoster && isSoloOutcome) && !(exactFiveRoster && isTeamOutcome)) {
      const error = new Error('Divine Barrier requires an explicit self-recipient 1v1 outcome or explicit 1-5 recipientIds in a complete 5v5 roster, with a Saint caster');
      error.code = 'STRATEGY_DIVINE_BARRIER_OUTCOME_UNRESOLVED';
      throw error;
    }
    divineBarrierTeamOutcome = isTeamOutcome;
    if (divineBarrierTeamOutcome) {
      const recipientIds = divineBarrierShield.recipientIds.map(id => String(id));
      if (recipientIds.some(id => !id || id === 'undefined') || new Set(recipientIds).size !== recipientIds.length) {
        const error = new Error('Divine Barrier recipientIds must be unique, nonempty combatant IDs');
        error.code = 'STRATEGY_DIVINE_BARRIER_RECIPIENT_SET_INVALID'; throw error;
      }
      const byId = new Map(allCombatants.map(unit => [String(unit.id), unit]));
      divineBarrierRecipients = recipientIds.map(id => byId.get(id));
      if (divineBarrierRecipients.some(unit => !unit || String(unit.side) !== String(attackerRead.side)
          || unit.alive !== true || !(unit.hp > 0) || !Number.isFinite(unit.hp))) {
        const error = new Error('Every explicit Divine Barrier recipient must be a living member of the Saint caster team');
        error.code = 'STRATEGY_DIVINE_BARRIER_RECIPIENT_SET_INVALID'; throw error;
      }
    } else {
      divineBarrierRecipients = [attacker];
    }
    for (const recipient of divineBarrierRecipients) assertDivineBarrierGrantReady(recipient);
    if (!Number.isFinite(attackerRead.hp) || !(attackerRead.hp > 0) || attackerRead.alive !== true) {
      const error = new Error('Divine Barrier caster must be alive with explicit HP');
      error.code = 'STRATEGY_DIVINE_BARRIER_OUTCOME_UNRESOLVED'; throw error;
    }
    const recipientIds = new Set(divineBarrierRecipients.map(unit => String(unit.id)));
    divineBarrierRecipientIds = recipientIds;
    const mayAddCompetingShield = (procConfig || []).some(proc => proc
      && proc.effect === 'mana_shield' && proc.recipient === 'attacker'
      && recipientIds.has(String(attackerRead.id)));
    const hasUnresolvedTeamProcInventory = divineBarrierTeamOutcome && (procConfig || []).length > 0;
    if (mayAddCompetingShield || hasUnresolvedTeamProcInventory) {
      const error = new Error('Divine Barrier cannot be combined with a same-exchange proc inventory that could alter a named recipient or its shield state');
      error.code = 'STRATEGY_DIVINE_BARRIER_SHIELD_OVERLAP_UNRESOLVED'; throw error;
    }
  }
  for (const [outcomeName, outcome, skillRequired, expectedCode] of [
    ['radiantGuardShield', radiantGuardShield, 'Radiant Guard', 'STRATEGY_RADIANT_GUARD_SHIELD_OUTCOME_UNRESOLVED'],
    ['sacredOathShield', sacredOathShield, null, 'STRATEGY_SACRED_OATH_SHIELD_OUTCOME_UNRESOLVED']
  ]) {
    if (outcome == null) continue;
    const keys = outcome && typeof outcome === 'object' && !Array.isArray(outcome)
      ? Object.keys(outcome).sort() : [];
    if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome)
        || keys.length !== 1 || keys[0] !== 'recipientId'
        || String(outcome.recipientId) !== String(attackerRead.id)
        || resolveCombatClass(attackerRead) !== 'Paladin'
        || (skillRequired && sk.name !== skillRequired)) {
      const error = new Error(`${outcomeName} requires an explicit self-recipient Paladin outcome${skillRequired ? ` on ${skillRequired}` : ''}`);
      error.code = expectedCode; error.unitId = attackerRead.id; error.skill = sk.name; throw error;
    }
  }
  let aegisRecipients = null;
  let aegisProtectionBatchPlan = null;
  if (sk.name === 'Aegis Intervention' || aegisProtection != null) {
    const keys = aegisProtection && typeof aegisProtection === 'object' && !Array.isArray(aegisProtection)
      ? Object.keys(aegisProtection).sort() : [];
    if (sk.name !== 'Aegis Intervention' || !aegisProtection
        || keys.length !== 1 || keys[0] !== 'recipientIds'
        || !Array.isArray(aegisProtection.recipientIds)
        || aegisProtection.recipientIds.length < 1 || aegisProtection.recipientIds.length > 2
        || resolveCombatClass(attackerRead) !== 'Paladin'
        || !Array.isArray(combatants)) {
      const error = new Error('Aegis Intervention requires a Paladin caster, the full combatant roster, and an explicit 1–2 member recipientIds list');
      error.code = 'STRATEGY_AEGIS_ACTIVATION_OUTCOME_UNRESOLVED';
      error.skill = sk.name; error.unitId = attackerRead.id; throw error;
    }
    const recipientIds = aegisProtection.recipientIds.map(id => String(id));
    if (recipientIds.some(id => !id || id === 'undefined' || id === String(attackerRead.id))
        || new Set(recipientIds).size !== recipientIds.length) {
      const error = new Error('Aegis recipientIds must be unique, nonempty IDs and cannot include the protector');
      error.code = 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID'; throw error;
    }
    const rosterById = new Map(allCombatants.map(unit => [String(unit.id), unit]));
    aegisRecipients = recipientIds.map(id => rosterById.get(id));
    if (aegisRecipients.some(unit => !unit || String(unit.side) !== String(attackerRead.side)
        || unit.alive !== true || !(Number(unit.hp) > 0))) {
      const error = new Error('Every Aegis recipient must be a living member of the Paladin caster team in the supplied roster');
      error.code = 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID'; throw error;
    }
    // Preflight original recipient ledgers and write destinations before this
    // exchange can mutate HP, shields, resources or recipient state.
    aegisProtectionBatchPlan = prepareAegisProtectionBatch(aegisRecipients, attackerRead, {
      sacredOathExtended: sacredOathShield != null
    });
  }
  // Establish the direct Runic/Runebound descriptor-safe shield boundary before
  // any later combatant projection spreads the original attacker. A spread
  // would execute unrelated own shield-ledger accessors before the shared
  // validator could reject them.
  // This is the first point at which the live attacker/defender records are
  // about to be spread or read for shield-sensitive formulas. Validate both
  // ledgers through the descriptor-only shared snapshot first so an own
  // aggregate or nested-layer accessor cannot run during combatant projection.
  // Keep Revive overlap deferred here; the existing damage-resolvability check
  // below retains the established absorption/overlap diagnostic.
  if (!completeShieldPreflight) inspectShieldLedger(attackerRead);
  inspectShieldLedger(defender);

  const attackerCurrent = { ...cloneAttackAegisCombatantSnapshot(attackerRead, attackerRead.id),
    attackCore: combatDamageStatValue(attackerDamageStatInputs, 'attackCore') * activeModifier(attackerModifierRead, 'attack_core'),
    attackEquipment: combatDamageStatValue(attackerDamageStatInputs, 'attackEquipment') * activeModifier(attackerModifierRead, 'attack_equipment'),
    petAttackContribution: combatDamageStatValue(attackerDamageStatInputs, 'petAttackContribution') * activeModifier(attackerModifierRead, 'pet_attack'),
    defenseCore: combatDamageStatValue(attackerDamageStatInputs, 'defenseCore') * activeModifier(attackerModifierRead, 'defense_core'),
    defenseEquipment: combatDamageStatValue(attackerDamageStatInputs, 'defenseEquipment') * activeModifier(attackerModifierRead, 'defense_equipment'),
    petDefenseContribution: combatDamageStatValue(attackerDamageStatInputs, 'petDefenseContribution') * activeModifier(attackerModifierRead, 'pet_defense') };
  // A defender contributes its defense channels to this exchange. Its own
  // attack channels are not read until that unit becomes the acting attacker;
  // do not synthesize missing defender attack values merely to build a profile.
  const defenderCurrent = { ...cloneAttackAegisCombatantSnapshot(defender, defender.id),
    defenseCore: combatDamageStatValue(defenderDamageStatInputs, 'defenseCore') * activeModifier(defenderModifierRead, 'defense_core'),
    defenseEquipment: combatDamageStatValue(defenderDamageStatInputs, 'defenseEquipment') * activeModifier(defenderModifierRead, 'defense_equipment'),
    petDefenseContribution: combatDamageStatValue(defenderDamageStatInputs, 'petDefenseContribution') * activeModifier(defenderModifierRead, 'pet_defense') };
  const attackerWins = clashScore(attackerCurrent.attackCore, attackerCurrent.attackEquipment) > clashScore(defenderCurrent.defenseCore, defenderCurrent.defenseEquipment);
  const defenseWins = clashScore(attackerCurrent.defenseCore, attackerCurrent.defenseEquipment) > clashScore(defenderCurrent.defenseCore, defenderCurrent.defenseEquipment);
  // Caller-supplied damage modifiers are event-time formula inputs. Capture
  // only the consumed fields before formula construction so accessors,
  // inherited values and coercion-capable objects cannot change the exchange.
  const attackModifiers = snapshotAttackModifiers(modifiers);
  const pen = effectivePenetration({
    skillName: sk.name,
    backStabBase: attackerBackStabPenetration,
    poisoned: isPoisonActive(defender),
    armorPenBuff: attackerArmorPenBuff + (attackModifiers.armorPenBuff || 0)
      + activeAdditiveModifier(attackerModifierRead, 'armor_penetration')
  });
  const rawPetDefense = defenderDamageStatInputs.petDefenseRaw;
  const defenderPetRaw = (rawPetDefense !== null && rawPetDefense !== undefined
    ? rawPetDefense
    : combatDamageStatValue(defenderDamageStatInputs, 'petDefenseContribution') / 0.2)
    * activeModifier(defenderModifierRead, 'pet_defense');
  const defenseUsed = armorChannels({ core: defenderCurrent.defenseCore,
    equipment: defenderCurrent.defenseEquipment, pet: defenderPetRaw }, pen);
  const attackerWithCurrentPet = { ...attackerCurrent };
  const defenderWithCurrentPet = { ...defenderCurrent };
  const aBase = exchangeBase({ family: sk.family || 'std', attacker: attackerWithCurrentPet,
    defender: defenderWithCurrentPet, attackerWins, defenseWins });

  const currentRunicLayer = validateRunicMomentumLayerState(shieldValidationUnit);
  const currentRuneboundLayer = validateRuneboundSlashLayerState(shieldValidationUnit);
  const currentRunicSkillBundle = validateRunicSkillCoGrantBundleState(shieldValidationUnit);
  const currentRadiantGuardLayer = validateRadiantGuardShieldLayerState(shieldValidationUnit);
  const currentSacredOathLayer = validateSacredOathShieldLayerState(shieldValidationUnit);
  const currentSupportShieldBundle = validateRadiantGuardSacredOathBundleState(shieldValidationUnit);
  if (currentRadiantGuardLayer && currentRadiantGuardLayer.remaining > 0) {
    const error = new Error('Radiant Guard shield residual reached a new owner action while its expiry clock remains unresolved');
    error.code = 'STRATEGY_RADIANT_GUARD_SHIELD_RESIDUAL_EXPIRY_UNRESOLVED';
    error.unitId = attackerRead.id; error.remaining = currentRadiantGuardLayer.remaining; throw error;
  }
  if (currentSupportShieldBundle && currentSupportShieldBundle.remaining > 0) {
    const error = new Error('Radiant Guard/Sacred Oath composite residual reached a new owner action while component allocation and expiry remain unresolved');
    error.code = 'STRATEGY_SUPPORT_SHIELD_BUNDLE_RESIDUAL_EXPIRY_UNRESOLVED';
    error.unitId = attackerRead.id; error.remaining = currentSupportShieldBundle.remaining; throw error;
  }
  if (currentSacredOathLayer && currentSacredOathLayer.remaining > 0) {
    const error = new Error('Sacred Oath shield remains at the next owner action; native owner-turn preparation must first resolve its one-owner-turn expiry');
    error.code = 'STRATEGY_SACRED_OATH_OWNER_START_EXPIRY_REQUIRED';
    error.unitId = attackerRead.id; error.remaining = currentSacredOathLayer.remaining; throw error;
  }
  if (currentRunicSkillBundle && currentRunicSkillBundle.remaining > 0) {
    const error = new Error('Runic/skill co-grant shield residual has unresolved component allocation and expiry at the next attack boundary');
    error.code = 'STRATEGY_RUNIC_SKILL_COGRANT_RESIDUAL_EXPIRY_UNRESOLVED';
    error.unitId = attackerRead.id; error.remaining = currentRunicSkillBundle.remaining; error.kind = currentRunicSkillBundle.kind;
    throw error;
  }
  if (currentRuneboundLayer && currentRuneboundLayer.remaining > 0) {
    const error = new Error('Runebound Slash shield residual has unresolved expiry timing at the next attack boundary');
    error.code = 'STRATEGY_RUNEBOUND_SLASH_RESIDUAL_EXPIRY_UNRESOLVED';
    error.unitId = attackerRead.id; error.remaining = currentRuneboundLayer.remaining;
    throw error;
  }
  if (currentRunicLayer && currentRunicLayer.remaining > 0) {
    const error = new Error('A Magic Knight cannot take its next action while a Runic Momentum shield residual remains; its owner-turn expiry is unresolved');
    error.code = 'STRATEGY_RUNIC_MOMENTUM_RESIDUAL_EXPIRY_UNRESOLVED';
    error.unitId = attackerRead.id; error.remaining = currentRunicLayer.remaining; throw error;
  }
  if (isRunicMomentumAction && (!resourcePreview || resourcePreview.consumedBeforeGain !== true)) {
    const error = new Error('Runic Momentum requires explicit full Runic Energy consumption before the +25 post-action gain');
    error.code = 'STRATEGY_RUNIC_MOMENTUM_RESOURCE_TRANSITION_UNRESOLVED';
    error.unitId = attackerRead.id; error.resourcePreview = resourcePreview; throw error;
  }
  const classBar = barFactor({ unit: attackerRead, skill: sk, fullResource });
  const powerSlashMultiplier = sk.name === 'Power Slash'
    ? (sk.powerSlashMultiplier || 12) : (sk.powerSlashMultiplier || 1);
  const defenderStunTurns = defenderStunCounter.turns;
  const unroundedRetalBase = (defenderStunTurns > 0 || (resolveCombatClass(attackerRead) === 'Archer' && fullResource)) ? 0 : aBase.retalBase;
  // Captured attack formulas expose exchange_self_damage_base as an integer
  // before armor/global/owner-taken multipliers. Preserve that stage boundary:
  // rounding only after those multipliers creates one-point residuals (for
  // example, 2356.9 -> 2357 -> 1166, not 2356.9 -> 1165).
  const rawRetalBase = jsRound(unroundedRetalBase);
  if (sk.kind !== 'atk') throw new TypeError(`resolveAttack cannot resolve ${sk.kind} skill ${sk.name}`);
  const poisonedTarget = isPoisonActive(defender);
  const debuffCount = Number.isFinite(defender.debuffCount) ? defender.debuffCount :
    (poisonedTarget ? 1 : 0) + (Number(defender.bleedStacks || 0) > 0 ? 1 : 0)
    + (defenderStunTurns > 0 ? 1 : 0) + (Array.isArray(defender.debuffs) ? defender.debuffs.length : 0)
    + (Array.isArray(defenderModifierRead.effects) ? defenderModifierRead.effects.filter(x => x && (x.debuff === true || x.kind === 'debuff')).length : 0);
  const hasBuff = defender.hasBuff === true || Number(defender.shield || 0) > 0
    || (Array.isArray(defender.buffs) && defender.buffs.length > 0)
    || (Array.isArray(defenderModifierRead.effects) && defenderModifierRead.effects.some(x => x && (x.buff === true || x.kind === 'buff')));
  let skillMultiplier = sk.exchangeMultiplier || 1;
  let skillExtraDamage = (sk.extra || 0) * (attackerCurrent.attackCore || 0);
  let targetBaseForSkill = aBase.targetBase;
  let skillRiderMultiplier = 1;
  if (hasSpellbreakerCutOutcome && spellbreakerCutOutcome.bonusApplied === true) {
    // The audited numeric rider is +50%; its trigger eligibility remains
    // caller-resolved at event time and is never inferred from the target's buffs.
    skillRiderMultiplier *= 1 + riders.bonusWhenBuffRemoved;
  }
  if (riders.selfShieldDamageMultiplier && Number(attackerRead.shield || 0) > 0) skillRiderMultiplier *= riders.selfShieldDamageMultiplier;
  if (riders.damageVsShieldMultiplier && Number(defender.shield || 0) > 0) skillRiderMultiplier *= riders.damageVsShieldMultiplier;
  if (riders.damageVsBuffMultiplier && hasBuff) skillRiderMultiplier *= riders.damageVsBuffMultiplier;
  if (riders.baseDamageMultiplier) skillRiderMultiplier *= riders.baseDamageMultiplier;
  if (riders.perDebuffMultiplier) {
    let countedDebuffs = Math.min(riders.maxDebuffStacks || 3, debuffCount);
    let ownCondemn = false;
    const defenderTargetMarkRows = targetMarksByUnit.get(defender);
    if (ENGINE_ARRAY_IS_ARRAY(defenderTargetMarkRows)) {
      for (let markIndex = 0; markIndex < defenderTargetMarkRows.length; markIndex += 1) {
        const slot = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          defenderTargetMarkRows, ENGINE_STRING_CONSTRUCTOR(markIndex)
        );
        if (!slot) continue;
        const mark = slot.value;
        if (mark.applierId === attackerRead.id && mark.source === 'Condemn') {
          ownCondemn = true;
          break;
        }
      }
    }
    if (resolveCombatClass(attackerRead) === 'Inquisitor' && ownCondemn) countedDebuffs = Math.max(0, countedDebuffs - 1);
    skillRiderMultiplier *= 1 + riders.perDebuffMultiplier * countedDebuffs;
  }
  if (attackerRead.exploitTrait === true && debuffCount >= 2) skillRiderMultiplier *= 1 + Math.min(0.15, 0.05 * debuffCount);
  if (riders.targetMaxHpDamage != null) {
    targetBaseForSkill = 0; skillMultiplier = 1;
    skillExtraDamage = defender.maxHP * (poisonedTarget ? (riders.poisonedTargetMaxHpDamage || riders.targetMaxHpDamage) : riders.targetMaxHpDamage);
  } else skillMultiplier *= skillRiderMultiplier;
  // Resolve every active outgoing status in one source-agnostic combat lane.
  // Burn and timed outgoing_damage effects compete in that lane; source names,
  // duplicate applications and effect clocks do not create separate products.
  const combatOutgoingMultiplier = activeOutgoingDamageModifier(attackerModifierRead);
  // Equipment/passive outgoing contribution is a separate additive rate lane.
  // Example from capture: status lane 0.90 + Kuraihong +0.0875 = 0.9875.
  let outgoingMultiplier = attackerRead.outgoingMultiplier ?? attackModifiers.outgoingMultiplier ?? 1;
  const explicitOutgoingSkillMultiplier = attackModifiers.outgoingSkillMultiplier ?? 1;
  if (!Number.isFinite(explicitOutgoingSkillMultiplier) || explicitOutgoingSkillMultiplier < 0) {
    throw new TypeError('modifiers.outgoingSkillMultiplier must be a finite nonnegative number');
  }
  const hpBeforeCost = Number(attackerRead.hp || attackerRead.maxHP || 0);
  let outgoingSkillMultiplier = explicitOutgoingSkillMultiplier;
  let ragnarokHpCost = 0;
  if (riders.preCostHpRamp && attackerRead.maxHP > 0) {
    outgoingSkillMultiplier *= 2 - hpBeforeCost / attackerRead.maxHP;
  }

  const currentMarks = [];
  const defenderTargetMarkRows = targetMarksByUnit.get(defender);
  if (ENGINE_ARRAY_IS_ARRAY(defenderTargetMarkRows)) {
    for (let markIndex = 0; markIndex < defenderTargetMarkRows.length; markIndex += 1) {
      const slot = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        defenderTargetMarkRows, ENGINE_STRING_CONSTRUCTOR(markIndex)
      );
      if (!slot) continue;
      const mark = slot.value;
      if (mark.applierId === attackerRead.id && mark.turns > 0) {
        currentMarks[currentMarks.length] = mark;
      }
    }
  }
  let markMultiplier = 1;
  for (let markIndex = 0; markIndex < currentMarks.length; markIndex += 1) {
    markMultiplier *= currentMarks[markIndex].multiplier || 1;
  }

  const damage = deterministicDamage({
    targetBase: targetBaseForSkill,
    retalBase: rawRetalBase,
    skillMultiplier,
    skillExtraDamage,
    barMultiplier: classBar * (attackModifiers.barMultiplier || 1),
    outgoingMultiplier,
    combatOutgoingMultiplier,
    outgoingSkillMultiplier,
    turnBonusMultiplier: turnBonus,
    powerSlashMultiplier,
    globalDamageMultiplier: attackModifiers.globalDamageMultiplier == null ? 0.5 : attackModifiers.globalDamageMultiplier,
    actorExchangeMultiplier: (attackerRead.exchangeDamageMultiplier || 1) * activeModifier(attackerModifierRead, 'exchange_damage'),
    targetExchangeMultiplier: (defender.exchangeDamageMultiplier || 1) * activeModifier(defenderModifierRead, 'exchange_damage'),
    targetTakenMultiplier: (defender.damageTakenMultiplier || 1) * activeModifier(defenderModifierRead, 'damage_taken') * activeModifierFrom(defenderModifierRead, 'source_damage_taken', attackerRead.id),
    postGlobalTargetMultiplier: (attackModifiers.postGlobalTargetMultiplier || 1) * markMultiplier,
    targetGuardMultiplier: attackModifiers.targetGuardMultiplier || 1,
    retaliationTokenMultiplier: sk.retaliationMultiplier || 1,
    attackerTakenMultiplier: (attackerRead.damageTakenMultiplier || 1) * activeModifier(attackerModifierRead, 'damage_taken') * activeModifierFrom(attackerModifierRead, 'source_damage_taken', defender.id),
    retaliationPostGlobalMultiplier: (attackModifiers.retaliationPostGlobalMultiplier || 1) * (defender.exchangeDamageMultiplier || 1) * activeModifier(defenderModifierRead, 'exchange_damage'),
    armorPenetration: pen,
    targetShield: defender.shield || 0,
    attackerShield: attackerRead.shield || 0,
    targetShieldPierce: !!sk.pierce
  });

  // The retaliation crit is the defender's own retaliation probability and
  // multiplier, not the attacker's critical profile.
  let critChanceInput = attackerRead.critChance == null ? null : Number(attackerRead.critChance);
  if (riders.forceCrit) critChanceInput = 1;
  if (critChanceInput != null) {
    let riderCritBonus = Number(riders.critChanceBonus || 0);
    if (riders.focusScaling) riderCritBonus += attackerResourceState.value / 500;
    critChanceInput = Math.max(0, Math.min(1, (critChanceInput + riderCritBonus) * activeModifier(attackerModifierRead, 'crit_chance') + activeAdditiveModifier(attackerModifierRead, 'crit_chance_add')));
    if (riders.forceCrit) critChanceInput = 1;
  }
  const crit = trigger(rng.fork(`${eventKey}:crit`), critChanceInput, 'critical');
  const retaliationCritChance = defender.retaliationCritChance == null ? null : Math.max(0, Math.min(1, defender.retaliationCritChance * activeModifier(defenderModifierRead, 'crit_chance') + activeAdditiveModifier(defenderModifierRead, 'crit_chance_add')));
  const retaliationCrit = trigger(rng.fork(`${eventKey}:retaliation-crit`), retaliationCritChance, 'retaliation_critical');
  const evadeChance = resolveCombatClass(defender) === 'Assassin'
    ? (defender.evadeChance == null
      ? 0.05 + 0.002 * Math.max(0, Math.min(100, Number(defender.resource || 0)))
      : defender.evadeChance)
    : (resolveCombatClass(defender) ? 0 : defender.evadeChance);
  const evade = trigger(rng.fork(`${eventKey}:evade`), evadeChance, 'evasion');
  const conditionalCritDamage = Number(riders.critDamageBonus || 0) + (poisonedTarget ? Number(riders.poisonedCritDamageBonus || 0) : 0) + (riders.focusScaling ? attackerResourceState.value / 100 : 0);
  const targetCritMultiplier = Math.max(1, ((attackerRead.critMultiplier ?? 1) + conditionalCritDamage) * activeModifier(attackerModifierRead, 'crit_damage') + activeAdditiveModifier(attackerModifierRead, 'crit_damage_add'));
  const targetCritDamage = resolveCrit(damage.stages.preCritTarget, crit.triggered === true, targetCritMultiplier);
  const retaliationCritDamage = resolveCrit(damage.stages.preCritRetaliation,
    retaliationCrit.triggered === true, Math.max(1, (defender.retaliationCritMultiplier ?? 1) * activeModifier(defenderModifierRead, 'crit_damage') + activeAdditiveModifier(defenderModifierRead, 'crit_damage_add')));
  const evaded = evade.triggered === true;
  // Cache Stun trigger outcomes after evasion is known. Each uses the same
  // fork label and probability as the later proc consumer; no parent-stream
  // draw is added, and the exact cached result is reused below.
  const stunProcTriggerOutcomes = new Map();
  for (const proc of procConfig) {
    if (!stunProcInputs.has(proc) || stunProcTriggerOutcomes.has(proc)) continue;
    stunProcTriggerOutcomes.set(proc,
      trigger(rng.fork(`${eventKey}:proc:${proc.name}`), proc.chance, proc.name));
  }
  const blessedRecoveryHasAppliedOutcome = hasBlessedRecoveryOutcome
    && (blessedRecoveryOutcome.cleanse !== null || blessedRecoveryOutcome.recipientHeals.length > 0);
  if ((hasBlessedRecoveryCleanse || blessedRecoveryHasAppliedOutcome) && evade.triggered !== false) {
    const error = new Error('Blessed Recovery cannot commit an observed cleanse/heal unless the attack is explicitly resolved as non-evaded');
    error.code = 'STRATEGY_BLESSED_RECOVERY_CLEANSE_EVADE_OR_HIT_UNRESOLVED';
    error.unitId = attackerRead.id;
    error.recipientId = String(blessedRecoveryRecipient.id);
    throw error;
  }
  if (sk.name === 'Heaven Mercy') {
    if (!evaded && heavenMercyOutcome == null) {
      const error = new Error('A connected Heaven Mercy action requires explicit captured applied heal amounts; no universal heal formula is inferred');
      error.code = 'STRATEGY_HEAVEN_MERCY_OUTCOME_UNRESOLVED';
      error.unitId = attackerRead.id;
      throw error;
    }
    if (evaded && heavenMercyOutcome != null) {
      const error = new Error('An evaded Heaven Mercy action cannot carry observed heal outcomes');
      error.code = 'STRATEGY_HEAVEN_MERCY_EVADED_OUTCOME_INVALID';
      error.unitId = attackerRead.id;
      throw error;
    }
  }
  if (evade.triggered === false && attackerRead.chaosMarks >= Number.MAX_SAFE_INTEGER) {
    const error = new RangeError('attacker.chaosMarks cannot be incremented beyond the safe integer range');
    error.code = 'STRATEGY_CHAOS_MARK_OVERFLOW';
    error.unitId = attackerRead.id == null ? null : String(attackerRead.id);
    error.value = attackerRead.chaosMarks;
    throw error;
  }

  // Preflight every shield mutation/consumption boundary before HP, shield or
  // resource state changes. This prevents a later unresolved shield layer from
  // leaving a half-resolved attack exchange.
  if (!sk.pierce && !evaded && targetCritDamage > 0) assertShieldDamageResolvable(defender);
  if (retaliationCritDamage > 0) assertShieldDamageResolvable(attackerRead);
  if (riders.shieldStripRate && defender.shield > 0) {
    if (evaded) {
      const error = new Error('Mana Collapse shield-strip behavior on an evaded attack with a positive target shield is not capture-resolved');
      error.code = 'STRATEGY_MANA_COLLAPSE_EVADE_STRIP_UNRESOLVED';
      error.unitId = String(defender.id); error.shield = defender.shield; throw error;
    }
    if (sk.pierce) {
      const error = new Error('Mana Collapse shield-strip ordering on a shield-piercing attack is not capture-resolved');
      error.code = 'STRATEGY_MANA_COLLAPSE_PIERCE_STRIP_UNRESOLVED';
      error.unitId = String(defender.id); throw error;
    }
  }
  // Mana Collapse strips the target's shield before the primary hit is
  // allocated. Preview the exact source ledger and floor-removed arithmetic
  // before mutating either participant, so normal and Aegis paths share one
  // post-strip state.
  const targetBeforeHitPreview = cloneAttackAegisCombatantSnapshot(defender, defender.id);
  if (riders.shieldStripRate && targetBeforeHitPreview.shield > 0) {
    stripShield(targetBeforeHitPreview, riders.shieldStripRate, {
      source: sk.name || 'shield_strip', rounding: 'floor_removed'
    });
    if (!sk.pierce && targetCritDamage > 0) assertShieldDamageResolvable(targetBeforeHitPreview);
  }
  const targetDamageInputPreflight = evaded ? 0 : targetCritDamage;
  let incomingAegis = null;
  let incomingAegisPreview = null;
  let incomingAegisPreviewTarget = null;
  let incomingAegisPreviewProtector = null;
  const aegisLifecycleUncertainty = [];
  if (targetDamageInputPreflight > 0) {
    const activeLinks = validateAttackAegisProtectionState(defender).filter(link => link.actionsRemaining > 0);
    if (activeLinks.length > 1) {
      const error = new Error(`Recipient ${defender.id} has multiple active Aegis protectors; damage priority is unresolved`);
      error.code = 'STRATEGY_AEGIS_MULTIPLE_PROTECTORS_UNRESOLVED';
      error.recipientId = String(defender.id); error.protectorIds = activeLinks.map(link => String(link.protectorId)); throw error;
    }
    if (activeLinks.length === 1) {
      const protectorId = String(activeLinks[0].protectorId);
      const protector = allCombatants.find(unit => String(unit.id) === protectorId);
      if (!protector) {
        const error = new Error(`Active Aegis protector ${protectorId} is missing from the current combatant roster`);
        error.code = 'STRATEGY_AEGIS_PROTECTOR_MISSING'; error.recipientId = String(defender.id); throw error;
      }
      if (typeof protector.alive !== 'boolean'
          || !Number.isFinite(Number(protector.hp))
          || protector.hp < 0
          || protector.alive !== (Number(protector.hp) > 0)) {
        const error = new Error(`Active Aegis protector ${protectorId} has inconsistent alive/HP state`);
        error.code = 'STRATEGY_AEGIS_PROTECTOR_STATE_INVALID'; error.recipientId = String(defender.id); throw error;
      }
      // A known, present but defeated protector makes this link dormant for
      // interception. Preserve the recorded link and its source-action clock:
      // the capture establishes no-redirection while dead, but not whether a
      // later Revive permanently removes or reactivates the link.
      if (protector.alive !== true) {
        aegisLifecycleUncertainty.push(`aegis_dead_protector_link_lifecycle_unresolved:${protectorId}`);
      } else {
        incomingAegis = { protector, link: activeLinks[0] };
        // Preview the primary split on retained clones. Final Wish's separate
        // post-hit split is then preflighted against the post-primary states,
        // before any live participant can be mutated.
        const previewRecipient = cloneAttackAegisEngineOwnedCombatants(targetBeforeHitPreview, defender.id);
        const previewProtector = cloneAttackAegisEngineOwnedCombatants(cloneAttackAegisCombatantSnapshot(protector, protector.id), protector.id);
        incomingAegisPreviewTarget = previewRecipient;
        incomingAegisPreviewProtector = previewProtector;
        incomingAegisPreview = applyAttackAegisInterventionRedirect(
          previewRecipient, previewProtector, targetDamageInputPreflight,
          { source: attackerRead.id || 'attacker', ignoreRecipientShield: !!sk.pierce,
            overkillPolicy: aegisOverkillPolicy }, defender.id);
      }
    }
  }
  let bloodFrenzyRetaliationPreview = null;
  if (bloodFrenzyRetaliation != null) {
    const rejectBloodFrenzy = (code, message, details = {}) => {
      const error = new Error(message); error.code = code; Object.assign(error, details); throw error;
    };
    if (!incomingAegis || evaded || sk.name === 'Final Wish' || riders.postHit === 'final_wish_burst') {
      rejectBloodFrenzy('STRATEGY_BLOOD_FRENZY_AEGIS_LINK_UNRESOLVED',
        'Blood Frenzy retaliation outcome requires one active, living Aegis protector on a connected non-Final-Wish attack',
        { recipientId: String(defender.id), skill: sk.name });
    }
    if (riders.hpCostRate) {
      rejectBloodFrenzy('STRATEGY_BLOOD_FRENZY_RETALIATION_HP_COST_OVERLAP_UNRESOLVED',
        'Blood Frenzy retaliation cannot be combined with a same-action actor HP cost until that ordering is captured',
        { skill: sk.name });
    }
    const hasExplicitPoisonState = Object.prototype.hasOwnProperty.call(defender, 'poisonTurns')
      || Object.prototype.hasOwnProperty.call(defender, 'poisoned');
    if (!hasExplicitPoisonState
        || (Object.prototype.hasOwnProperty.call(defender, 'poisonTurns')
          && (!Number.isSafeInteger(defender.poisonTurns) || defender.poisonTurns < 0))
        || !Number.isInteger(defender.miracleThreadHealCut)
        || defender.miracleThreadHealCut !== 0) {
      rejectBloodFrenzy('STRATEGY_BLOOD_FRENZY_HEAL_MODIFIER_OVERLAP_UNRESOLVED',
        'Blood Frenzy requires explicit pre-exchange Poison state and no active Miracle Thread heal cut',
        { recipientId: String(defender.id), poisonTurns: defender.poisonTurns,
          poisoned: defender.poisoned, miracleThreadHealCut: defender.miracleThreadHealCut });
    }
    if (!incomingAegisPreview?.recipientResult || incomingAegisPreview.recipientResult.killed === true
        || !(incomingAegisPreview.recipientResult.hpAfter > 0)) {
      rejectBloodFrenzy('STRATEGY_BLOOD_FRENZY_RECIPIENT_SURVIVAL_UNRESOLVED',
        'Blood Frenzy recipient must survive the primary Aegis exchange before its retaliation heal',
        { recipientId: String(defender.id), primaryRecipientResult: incomingAegisPreview?.recipientResult ?? null });
    }
    if (incomingAegisPreview.recipientResult.revived === true) {
      rejectBloodFrenzy('STRATEGY_BLOOD_FRENZY_MIRACLE_THREAD_OVERLAP_UNRESOLVED',
        'Blood Frenzy is not combined with a same-exchange Miracle Thread revival and its heal cut',
        { recipientId: String(defender.id), primaryRecipientResult: incomingAegisPreview.recipientResult });
    }
    const retaliationPreviewTarget = cloneAttackAegisCombatantSnapshot(attackerRead, attackerRead.id);
    const retaliationPreview = applyDamage(retaliationPreviewTarget, retaliationCritDamage, {
      source: defender.id || 'defender', tag: 'retaliation_preflight'
    });
    if (!(retaliationPreview.dealt > 0)) {
      rejectBloodFrenzy('STRATEGY_BLOOD_FRENZY_RETALIATION_DAMAGE_UNRESOLVED',
        'Blood Frenzy captured outcome requires positive post-shield retaliation HP damage',
        { recipientId: String(defender.id), retaliationPreview });
    }
    const baseHeal = jsRound(retaliationPreview.dealt * bloodFrenzyRetaliation.rate);
    const poisonMultiplier = poisonedTarget ? 0.5 : 1;
    const calculatedHeal = jsRound(baseHeal * poisonMultiplier);
    bloodFrenzyRetaliationPreview = {
      retaliationDamageDealt: retaliationPreview.dealt, rate: bloodFrenzyRetaliation.rate,
      baseHeal, poisonedBeforeExchange: poisonedTarget, poisonMultiplier, calculatedHeal
    };
  }

  // Keep unvalidated Aegis damage-derived riders explicit. Defender Frostfire
  // is admitted below only with a known rate/amount and uses the protected
  // recipient's own post-shield HP damage; other aggregate-derived shields,
  // heals, attacker-directed Frostfire, and post-hit/secondary damage riders
  // still require their own capture-backed attribution rule.
  const unresolvedAegisFrostfireProc = (procConfig || []).some(proc => {
    if (proc?.effect !== 'frostfire' || proc.totalDamage != null) return false;
    // Aegis capture attribution is recipient-side for a defender Frostfire
    // application. A caller-directed attacker proc has no supported basis.
    if (proc.recipient === 'attacker') return true;
    if (proc.rate != null) return false;
    if (proc.useObservedProfile !== true) return true;
    return runtimeFrostfireRate(proc.unitId ?? attackerRead.id).status !== 'resolved';
  });
  const aegisRunicSkillSpec = runicSkillCoGrantSpec(sk.name);
  const aegisPositiveAggregateDamage = incomingAegis && incomingAegisPreview?.dealtTotal > 0;
  const aegisRunicShieldSupported = aegisPositiveAggregateDamage && isRunicMomentumAction
    && sk.name === 'Eclipse Sever' && !!aegisRunicSkillSpec
    && Number(riders.shieldRate) === aegisRunicSkillSpec.skillRate;
  const aegisRuneboundShieldSupported = aegisPositiveAggregateDamage && sk.name === 'Runebound Slash'
    && !isRunicMomentumAction && Number(riders.shieldRate) === 0.25;
  const aegisDivineBarrierSupported = incomingAegis && divineBarrierTeamOutcome === true
    && sk.name === 'Divine Barrier' && !riders.shieldRate && !isRunicMomentumAction;
  const aegisShieldRiderSupported = aegisRunicShieldSupported
    || aegisRuneboundShieldSupported || aegisDivineBarrierSupported;
  const unresolvedAegisShieldRider = incomingAegis && (
    (riders.shieldRate || sk.name === 'Runebound Slash' || divineBarrierShield != null || isRunicMomentumAction)
    && !aegisShieldRiderSupported);
  if (incomingAegis && (unresolvedAegisShieldRider || sk.name === 'Final Sentence'
      || unresolvedAegisFrostfireProc)) {
    const error = new Error('This Aegis-protected hit has a damage-derived shield/heal/proc or post-hit damage rider whose attribution is not capture-resolved for this exact skill/outcome');
    error.code = 'STRATEGY_AEGIS_DAMAGE_RIDER_INTERACTION_UNRESOLVED';
    error.skill = sk.name; error.unitId = String(defender.id); throw error;
  }
  const secondaryAegisTargets = allCombatants.filter(unit => unit.side !== attackerRead.side
    && unit.alive === true && String(unit.id) !== String(defender.id)
    && validateAttackAegisProtectionState(unit).some(link => link.actionsRemaining > 0));
  if (secondaryAegisTargets.length && (riders.splashRate || riders.splashSkillDamageMultiplier || riders.rainRate)) {
    const error = new Error('This area/secondary-damage action would bypass an active Aegis recipient; secondary interception is not yet capture-resolved');
    error.code = 'STRATEGY_AEGIS_SECONDARY_DAMAGE_INTERACTION_UNRESOLVED';
    error.skill = sk.name; error.recipientIds = secondaryAegisTargets.map(unit => String(unit.id)); throw error;
  }

  if (aegisProtection) {
    // Simulate retaliation against a clone so shields/layers count toward
    // survival. A raw HP-vs-damage comparison incorrectly rejects protected
    // Paladins whose own shields absorb the retaliation.
    const retaliationPreview = cloneAttackAegisCombatantSnapshot(attackerRead, attackerRead.id);
    applyDamage(retaliationPreview, retaliationCritDamage, {
      source: defender.id || 'defender', tag: 'retaliation_preflight'
    });
    if (attackerRead.alive !== true || retaliationPreview.alive !== true) {
      const error = new Error('Aegis caster must survive the complete retaliation exchange for its protection links to activate');
      error.code = 'STRATEGY_AEGIS_PROTECTOR_SURVIVAL_UNRESOLVED';
      error.unitId = attackerRead.id; error.retaliationCritDamage = retaliationCritDamage;
      error.predictedHP = retaliationPreview.hp; error.predictedShield = retaliationPreview.shield; throw error;
    }
  }
  const targetShieldBeforePreflight = sk.pierce ? 0 : Math.max(0, Number(targetBeforeHitPreview.shield) || 0);
  const predictedTargetDealt = Math.min(Math.max(0, Number(defender.hp) || 0),
    Math.max(0, targetDamageInputPreflight - targetShieldBeforePreflight));
  const predictedTargetBlocked = sk.pierce ? 0
    : Math.min(targetShieldBeforePreflight, Math.max(0, targetDamageInputPreflight));

  // Damage-derived shield riders on captured Aegis cases use the complete
  // two-party transaction. Keep the recipient-only value for recipient-scoped
  // effects such as Frostfire.
  const predictedPrimaryDamageDealt = incomingAegisPreview
    ? incomingAegisPreview.dealtTotal : predictedTargetDealt;
  const predictedPrimaryDamageBlocked = incomingAegisPreview
    ? incomingAegisPreview.blockedTotal : predictedTargetBlocked;
  const runicMomentumCandidate = isRunicMomentumAction && !evaded && defender.alive === true
    && (predictedPrimaryDamageDealt > 0 || predictedPrimaryDamageBlocked > 0);
  const runicSkillSpec = runicMomentumCandidate ? runicSkillCoGrantSpec(sk.name) : null;
  const runicSkillCoGrantCandidate = !!runicSkillSpec;
  const runeboundSlashCandidate = sk.name === 'Runebound Slash' && !isRunicMomentumAction
    && !evaded && defender.alive === true
    && (predictedPrimaryDamageDealt > 0 || predictedPrimaryDamageBlocked > 0);

  // Aegis expiry advances every recipient ledger on each protector action,
  // not only the ledger on the directly hit target. Validate the complete
  // source graph and retain Engine ownership across every replacement in the
  // preview graph whenever any Aegis ledger is present.
  // Only Aegis ledger holders and recipients of this action need the
  // strict Engine-owned Aegis participant snapshot. Other combatants still
  // belong in the preview roster, but may carry unrelated accessor-backed
  // status fields that the generic combatant snapshot safely strips.
  const aegisPreviewParticipantSources = [];
  function appendAegisPreviewParticipant(unit, identitySnapshot) {
    if (!unit || !identitySnapshot || typeof identitySnapshot !== 'object') return;
    // Bind source object identity once through the same own-data snapshot
    // boundary used by the later clone. Never reopen unit.id for deduplication
    // or diagnostics after a caller-owned roster Proxy has been inspected.
    const participantId = identitySnapshot.id;
    if (participantId == null) return;
    const validParticipantId = typeof participantId === 'string'
      ? participantId.length > 0
      : typeof participantId === 'number'
        ? ENGINE_NUMBER_IS_FINITE(participantId)
        : typeof participantId === 'bigint';
    if (!validParticipantId) {
      attackCombatantSnapshotFailure('id', 'invalid_value');
    }
    const participantIdKey = ENGINE_STRING_CONSTRUCTOR(participantId);
    for (let index = 0; index < aegisPreviewParticipantSources.length; index += 1) {
      if (aegisPreviewParticipantSources[index].idKey === participantIdKey) return;
    }
    const source = ENGINE_OBJECT_CREATE(null);
    ENGINE_OBJECT_DEFINE_PROPERTY(source, 'unit', {
      value: unit, enumerable: true, writable: false, configurable: false
    });
    ENGINE_OBJECT_DEFINE_PROPERTY(source, 'id', {
      value: participantId, enumerable: true, writable: false, configurable: false
    });
    ENGINE_OBJECT_DEFINE_PROPERTY(source, 'idKey', {
      value: participantIdKey, enumerable: true, writable: false, configurable: false
    });
    ENGINE_OBJECT_DEFINE_PROPERTY(
      aegisPreviewParticipantSources,
      ENGINE_STRING_CONSTRUCTOR(aegisPreviewParticipantSources.length),
      { value: source, enumerable: true, writable: true, configurable: true }
    );
  }
  for (let index = 0; index < allCombatants.length; index += 1) {
    const unit = allCombatants[index];
    if (!unit || typeof unit !== 'object') continue;
    const participantSnapshot = snapshotAttackCombatantFields(unit, ['id', 'aegisProtections']);
    const ledger = participantSnapshot.aegisProtections;
    if (ENGINE_ARRAY_IS_ARRAY(ledger) && ledger.length > 0) {
      appendAegisPreviewParticipant(unit, participantSnapshot);
    }
  }
  if (Array.isArray(aegisRecipients)) {
    for (let index = 0; index < aegisRecipients.length; index += 1) {
      const recipient = aegisRecipients[index];
      if (!recipient || typeof recipient !== 'object') continue;
      const identitySnapshot = snapshotAttackCombatantFields(recipient, ['id']);
      appendAegisPreviewParticipant(recipient, identitySnapshot);
    }
  }
  const hasAegisLifecycle = aegisPreviewParticipantSources.length > 0;
  // Preview the proc target through the complete pre-proc HP timeline. Aegis
  // uses the retained recipient/protector clones from the primary split.
  const previewDefender = incomingAegisPreviewTarget
    || (hasAegisLifecycle
      ? cloneAttackAegisEngineOwnedCombatants(targetBeforeHitPreview, defender.id)
      : cloneCombatantSnapshot(targetBeforeHitPreview));
  const previewProtector = incomingAegisPreviewProtector;
  let previewTargetEvent = null;
  if (!incomingAegisPreviewTarget) {
    previewTargetEvent = applyDamage(previewDefender, evaded ? 0 : targetCritDamage, {
      ignoreShield: !!sk.pierce,
      source: attackerRead.id || 'attacker',
      tag: sk.name || 'attack_preflight'
    });
  }
  // Cleric Passive is a deterministic recipient-side effect of a positive,
  // non-Mirror primary attack. Preflight the real helper on the same damaged
  // recipient clones so Poison/Miracle Thread validation cannot fail after
  // the live exchange has already mutated HP.
  const applyClericPassive = (recipient, incomingDamage) => {
    const applied = clericPassive(recipient, attackerRead, {
      mirror: false,
      incomingDamage
    });
    if (!applied) return null;
    const poisonedBeforeHeal = isPoisonActive(recipient);
    return {
      effect: 'cleric_passive_heal',
      ownerId: String(recipient.id),
      recipientId: String(recipient.id),
      sourceActorId: String(attackerRead.id),
      phase: 'after_primary_hit',
      trigger: { event: 'primary_attack', mirror: false, incomingDamage },
      poisonedBeforeHeal,
      poisonHealingMultiplier: poisonedBeforeHeal ? 0.5 : 1,
      ...applied
    };
  };
  if (incomingAegis && !evaded && targetCritDamage > 0 && incomingAegisPreview) {
    applyClericPassive(previewDefender, incomingAegisPreview.recipientResult.input);
    applyClericPassive(previewProtector, incomingAegisPreview.protectorResult.input);
  } else {
    applyClericPassive(previewDefender, previewTargetEvent?.input ?? 0);
  }
  const previewAttackerAfterExchange = hasAegisLifecycle
    ? cloneAttackAegisEngineOwnedCombatants(cloneAttackAegisCombatantSnapshot(attackerRead, attackerRead.id), attackerRead.id)
    : cloneAttackAegisCombatantSnapshot(attackerRead, attackerRead.id);
  // Keep one identity-preserving clone graph for the whole pre-proc projection.
  const previewCombatants = cloneCombatantSnapshot(allCombatants);
  const previewIndexById = new Map(previewCombatants.map((unit, index) => [String(unit.id), index]));
  if (hasAegisLifecycle) {
    const sanitizedAegisParticipants = new Array(aegisPreviewParticipantSources.length);
    for (let index = 0; index < aegisPreviewParticipantSources.length; index += 1) {
      const source = aegisPreviewParticipantSources[index];
      ENGINE_OBJECT_DEFINE_PROPERTY(sanitizedAegisParticipants, String(index), {
        value: cloneAttackAegisCombatantSnapshot(source.unit, source.id),
        enumerable: true,
        writable: true,
        configurable: true
      });
    }
    const ownedAegisParticipants = cloneAttackAegisEngineOwnedCombatants(
      sanitizedAegisParticipants, null
    );
    for (let index = 0; index < ownedAegisParticipants.length; index += 1) {
      const participant = ownedAegisParticipants[index];
      const previewIndex = previewIndexById.get(String(participant.id));
      if (previewIndex !== undefined) {
        ENGINE_OBJECT_DEFINE_PROPERTY(previewCombatants, String(previewIndex), {
          value: participant,
          enumerable: true,
          writable: true,
          configurable: true
        });
      }
    }
  }
  const replacePreviewUnit = (unit, replacement) => {
    const index = previewIndexById.get(String(unit.id));
    if (index !== undefined) {
      ENGINE_OBJECT_DEFINE_PROPERTY(previewCombatants, String(index), {
        value: replacement,
        enumerable: true,
        writable: true,
        configurable: true
      });
    }
  };
  replacePreviewUnit(attacker, previewAttackerAfterExchange);
  replacePreviewUnit(defender, previewDefender);
  if (incomingAegis?.protector && previewProtector) {
    replacePreviewUnit(incomingAegis.protector, previewProtector);
  }
  const previewById = new Map(previewCombatants.map(unit => [String(unit.id), unit]));
  if (riders.hpCostRate && previewAttackerAfterExchange.maxHP > 0) {
    const beforeCost = Number(previewAttackerAfterExchange.hp || 0);
    const afterCost = Math.max(1, beforeCost
      - previewAttackerAfterExchange.maxHP * riders.hpCostRate);
    previewAttackerAfterExchange.hp = afterCost;
    previewAttackerAfterExchange.alive = afterCost > 0;
  }
  let mirrorAegisCounterPlan = null;
  if (hasMirrorAegisCounterOutcome) {
    const mirrorTargetPreview = cloneCombatantSnapshot(targetBeforeHitPreview);
    const mirrorIncomingPreview = applyDamage(mirrorTargetPreview, evaded ? 0 : targetDamageInputPreflight, {
      ignoreShield: !!sk.pierce,
      source: attackerRead.id || 'attacker',
      tag: sk.name || 'attack_preflight'
    });
    const triggerObservation = {
      input: mirrorIncomingPreview.input,
      blocked: mirrorIncomingPreview.blocked,
      dealt: mirrorIncomingPreview.dealt
    };
    const { triggerRule, applicationPhase } = mirrorAegisCounterOutcome;
    const triggerWillFire = triggerRule === 'any_positive_incoming_attack'
      ? triggerObservation.input > 0
      : triggerRule === 'positive_shield_absorption'
        ? triggerObservation.blocked > 0
        : triggerObservation.dealt > 0;
    // Recipient-side protection is only an overlap when this hypothesis
    // actually applies counter damage. A no-trigger world must preserve the
    // ordinary exchange even when the attacker has an unrelated active Aegis
    // link; target-side Aegis still blocks unresolved trigger attribution.
    const recipientAegisLinks = triggerWillFire
      ? validateAttackAegisProtectionState(attackerRead).filter(link => link.actionsRemaining > 0)
      : [];
    if (incomingAegis || aegisLifecycleUncertainty.length > 0 || recipientAegisLinks.length > 0) {
      const error = new Error('Mirror Aegis counter hypothesis requires a direct hit without unresolved Aegis interception or recipient protection');
      error.code = 'STRATEGY_MIRROR_AEGIS_COUNTER_AEGIS_OVERLAP_UNRESOLVED';
      error.ownerId = String(defender.id);
      error.recipientId = String(attacker.id);
      throw error;
    }
    if (evade.status === 'unknown_probability') {
      const error = new Error('Mirror Aegis trigger hypothesis requires a resolved hit/evasion observation');
      error.code = 'STRATEGY_MIRROR_AEGIS_COUNTER_CONTACT_UNRESOLVED';
      throw error;
    }
    let counterPreview = null;
    if (triggerWillFire) {
      if (defender.alive !== true || mirrorTargetPreview.alive !== true
          || !(Number(mirrorTargetPreview.hp) > 0)) {
        const error = new Error('Mirror Aegis owner survival at the counter trigger boundary is unresolved');
        error.code = 'STRATEGY_MIRROR_AEGIS_COUNTER_OWNER_SURVIVAL_UNRESOLVED';
        error.ownerId = String(defender.id);
        throw error;
      }
      const counterRecipientPreview = cloneCombatantSnapshot(previewAttackerAfterExchange);
      if (applicationPhase === 'after_retaliation') {
        applyDamage(counterRecipientPreview, retaliationCritDamage, {
          source: defender.id || 'defender',
          tag: 'retaliation_preflight'
        });
      }
      if (counterRecipientPreview.alive !== true || !(Number(counterRecipientPreview.hp) > 0)) {
        const error = new Error('Mirror Aegis counter recipient does not survive until the selected application phase');
        error.code = 'STRATEGY_MIRROR_AEGIS_COUNTER_RECIPIENT_SURVIVAL_UNRESOLVED';
        error.recipientId = String(attacker.id);
        error.applicationPhase = applicationPhase;
        throw error;
      }
      // Keep the preflight graph in the same order as the selected hypothesis.
      // An after-primary counter must mutate the shared attacker preview before
      // retaliation preflight; an after-retaliation counter is replayed below,
      // after the retaliation has been applied to that same preview graph.
      const counterPreviewTarget = applicationPhase === 'after_primary_hit'
        ? previewAttackerAfterExchange : counterRecipientPreview;
      counterPreview = mirrorAegisCounter({
        balancedDamageBase: mirrorAegisCounterOutcome.balancedDamageBase,
        counterMultiplier: 10,
        outgoingMultiplier: mirrorAegisCounterOutcome.outgoingMultiplier,
        targetDamageTakenMultiplier: mirrorAegisCounterOutcome.targetDamageTakenMultiplier,
        globalDamageMultiplier: 0.5,
        target: counterPreviewTarget
      });
    }
    mirrorAegisCounterPlan = {
      triggerObservation,
      triggerWillFire,
      counterPreview,
      applicationPhase
    };
  }

  applyDamage(previewAttackerAfterExchange, retaliationCritDamage, {
    source: defender.id || 'defender',
    tag: 'retaliation_preflight'
  });
  if (mirrorAegisCounterPlan?.triggerWillFire
      && mirrorAegisCounterPlan.applicationPhase === 'after_retaliation') {
    mirrorAegisCounter({
      balancedDamageBase: mirrorAegisCounterOutcome.balancedDamageBase,
      counterMultiplier: 10,
      outgoingMultiplier: mirrorAegisCounterOutcome.outgoingMultiplier,
      targetDamageTakenMultiplier: mirrorAegisCounterOutcome.targetDamageTakenMultiplier,
      globalDamageMultiplier: 0.5,
      target: previewAttackerAfterExchange
    });
  }
  // Replay post-exchange heals, then Final Wish, Poison Bloom, and immediate
  // rain in the same order as the real resolver.
  if (hasBlessedRecoveryCleanse) {
    const recipient = previewById.get(String(blessedRecoveryRecipient.id));
    applyBlessedRecoveryCleanseOutcome(
      previewAttackerAfterExchange, recipient, blessedRecoveryCleanse.effectName);
  }
  if (hasBlessedRecoveryOutcome && !evaded) {
    const cleanse = blessedRecoveryOutcome.cleanse;
    if (cleanse) {
      const recipient = previewById.get(String(cleanse.recipientId));
      applyBlessedRecoveryCleanseOutcome(previewAttackerAfterExchange, recipient, cleanse.effectName);
    }
    for (const row of blessedRecoveryOutcome.recipientHeals) {
      const recipient = previewById.get(String(row.recipientId));
      if (recipient === defender) applyLoggedHeal(previewDefender, {
        healed: row.appliedAmount,
        source: 'Blessed Recovery event-time applied heal preflight'
      });
      else if (recipient === attacker) applyLoggedHeal(previewAttackerAfterExchange, {
        healed: row.appliedAmount,
        source: 'Blessed Recovery event-time applied heal preflight'
      });
    }
  }
  if (bloodFrenzyRetaliation != null) {
    applyLoggedHeal(previewDefender, {
      healed: bloodFrenzyRetaliationPreview.calculatedHeal,
      source: 'Blood Frenzy retaliation preflight'
    });
  }
  const previewSupportShieldConnected = !evaded
    && (predictedTargetDealt > 0 || predictedTargetBlocked > 0);
  if (supportShieldOutcome && previewAttackerAfterExchange.alive && previewSupportShieldConnected) {
    const connectedHit = previewSupportShieldConnected;
    if (radiantGuardShield && sacredOathShield) {
      applyRadiantGuardSacredOathBundle(previewAttackerAfterExchange, {
        applierId: previewAttackerAfterExchange.id, connectedHit
      });
    } else if (radiantGuardShield) {
      applyRadiantGuardShield(previewAttackerAfterExchange, {
        applierId: previewAttackerAfterExchange.id, connectedHit
      });
    } else {
      applySacredOathShield(previewAttackerAfterExchange, {
        applierId: previewAttackerAfterExchange.id, connectedHit
      });
    }
  }
  if (runicMomentumCandidate && previewAttackerAfterExchange.alive) {
    const connectedHit = predictedPrimaryDamageDealt > 0 || predictedPrimaryDamageBlocked > 0;
    if (runicSkillCoGrantCandidate) {
      applyRunicSkillShieldCoGrantBundle(previewAttackerAfterExchange, predictedPrimaryDamageDealt, {
        skillName: sk.name,
        applierId: previewAttackerAfterExchange.id,
        fullRunicEnergyConsumed: resourcePreview?.consumedBeforeGain === true,
        connectedHit
      });
    } else {
      applyRunicMomentumShield(previewAttackerAfterExchange, predictedPrimaryDamageDealt, {
        applierId: previewAttackerAfterExchange.id,
        fullRunicEnergyConsumed: resourcePreview?.consumedBeforeGain === true,
        connectedHit
      });
    }
  }
  if (runeboundSlashCandidate && previewAttackerAfterExchange.alive) {
    applyRuneboundSlashShield(previewAttackerAfterExchange, predictedPrimaryDamageDealt, {
      applierId: previewAttackerAfterExchange.id,
      connectedHit: predictedPrimaryDamageDealt > 0 || predictedPrimaryDamageBlocked > 0
    });
  }
  if (riders.postHit === 'final_wish_burst') {
    if (incomingAegis && previewProtector) {
      finalWishBurstWithAegis(previewDefender, previewProtector, { evaded, aegisOverkillPolicy });
    } else {
      finalWishBurst(previewDefender, { evaded });
    }
  }
  if (riders.shieldRate && sk.name !== 'Runebound Slash' && !runicSkillCoGrantCandidate
      && !evaded && predictedPrimaryDamageDealt > 0 && previewAttackerAfterExchange.alive) {
    const shieldRate = riders.shieldRate
      + (riders.fullBarShieldBonus && fullResource ? riders.fullBarShieldBonus : 0);
    addShield(previewAttackerAfterExchange, predictedPrimaryDamageDealt * shieldRate, {
      source: sk.name || 'skill_damage_shield'
    });
  }
  if (riders.poisonAllEnemiesTurns && previewDefender.alive === true) {
    addPoison(previewDefender, riders.poisonAllEnemiesTurns);
  }
  if (riders.rainRate && previewDefender.alive === true
      && previewDefender.side !== attackerRead.side) {
    addRain(previewAttackerAfterExchange, previewDefender,
      damage.stages.preCritTarget * riders.rainRate, {
        turns: riders.rainOwnerTurns || 2,
        poisonedMultiplier: riders.poisonedTargetRainMultiplier || 1.5,
        applyImmediately: true
      });
  }
  if (sk.name === 'Final Sentence' && !evaded && predictedPrimaryDamageDealt > 0
      && previewAttackerAfterExchange.alive) {
    const rate = poisonedTarget ? 0.20 : 0.10;
    applyHeal(previewAttackerAfterExchange, predictedPrimaryDamageDealt * rate, {
      source: 'Final Sentence lifesteal preflight'
    });
  }
  const defenderSurvivesPreProc = previewDefender.alive === true;
  const attackerSurvivesPreProc = previewAttackerAfterExchange.alive === true;

  const effectiveStunOathshieldProcs = new Set();
  for (const [proc, input] of stunProcInputs) {
    // Validate the Stun destination only when the event is known to have
    // triggered, was not evaded and its target survives the exchange. This
    // prevents partial live commits without turning a missing/false trigger
    // into a zero-effect or action-wide failure.
    if (stunProcTriggerOutcomes.get(proc)?.triggered !== true || evaded) continue;
    const targetsAttacker = proc.recipient === 'attacker';
    const procTargetAlive = targetsAttacker
      ? attackerSurvivesPreProc : defenderSurvivesPreProc;
    if (!procTargetAlive) continue;
    const stunCounter = targetsAttacker ? attackerStunCounter : defenderStunCounter;
    if (!stunCounter || !stunCounter.valid || !stunCounter.writable) {
      const error = new TypeError('Stun status requires an own writable data counter with a safe-integer owner-turn clock');
      error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
      error.field = 'stunTurns';
      error.reason = stunCounter?.reason ?? 'missing_own_data';
      error.unitRole = targetsAttacker ? 'attacker' : 'defender';
      throw error;
    }
    // Reconfirm that no caller-owned Proxy callback changed the destination
    // after the early snapshot. Keep the early descriptor as the only commit
    // baseline; do not silently adopt a later valid value.
    const currentStunCounter = inspectStunCounter(targetsAttacker ? attacker : defender);
    if (!currentStunCounter.valid || !currentStunCounter.writable
        || !sameStunCounterSnapshot(stunCounter, currentStunCounter)) {
      const error = new TypeError('Stun recipient counter changed after its preflight snapshot');
      error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
      error.field = 'stunTurns';
      error.reason = currentStunCounter.valid ? 'source_changed_after_preflight' : currentStunCounter.reason;
      error.unitRole = targetsAttacker ? 'attacker' : 'defender';
      throw error;
    }
    input.stunCounterSnapshot = stunCounter;
    if (input.oathshieldRate == null || input.recipientId == null) continue;
    const recipient = previewById.get(input.recipientId);
    if (recipient && recipient.side === attackerRead.side) {
      effectiveStunOathshieldProcs.add(proc);
    }
  }
  if (divineBarrierRecipientIds && !divineBarrierTeamOutcome
      && [...effectiveStunOathshieldProcs].some(proc =>
        divineBarrierRecipientIds.has(stunProcInputs.get(proc)?.recipientId))) {
    const error = new Error('Divine Barrier cannot be combined with a same-exchange proc inventory that could alter a named recipient or its shield state');
    error.code = 'STRATEGY_DIVINE_BARRIER_SHIELD_OVERLAP_UNRESOLVED';
    throw error;
  }

  if (runicMomentumCandidate) {
    if (attackerRead.alive !== true || !(attackerRead.hp > retaliationCritDamage)) {
      const error = new Error('Runic Momentum shield grant requires the Magic Knight to survive the captured retaliation exchange');
      error.code = 'STRATEGY_RUNIC_MOMENTUM_OUTCOME_UNRESOLVED'; throw error;
    }
    const runicPreflightState = completeShieldPreflight?.sourceSnapshot;
    if (!runicPreflightState
        || typeof runicPreflightState.shield !== 'number' || !Number.isFinite(runicPreflightState.shield) || runicPreflightState.shield !== 0
        || runicPreflightState.oathShieldLayer !== null || runicPreflightState.manaShieldLayer !== null
        || runicPreflightState.divineBarrierLayer !== null || runicPreflightState.runicMomentumLayer !== null
        || runicPreflightState.runeboundSlashLayer !== null || runicPreflightState.coGrantShieldBundle !== null
        || completeShieldPreflight.reviveShieldAmount !== 0 || completeShieldPreflight.reviveShieldTurns !== 0) {
      const error = new Error('Runic Momentum shield grant requires zero pre-existing aggregate shield and no active tracked shield source');
      error.code = 'STRATEGY_RUNIC_MOMENTUM_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = attackerRead.id;
      throw error;
    }
    if (riders.shieldRate && !runicSkillCoGrantCandidate) {
      const error = new Error('Runic Momentum cannot be combined with an unrecognized same-action skill shield grant');
      error.code = 'STRATEGY_RUNIC_MOMENTUM_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = attackerRead.id;
      error.layers = ['runic_momentum', sk.name || 'skill_shield']; throw error;
    }
    if (runicSkillCoGrantCandidate && Number(riders.shieldRate) !== runicSkillSpec.skillRate) {
      const error = new Error('The skill shield rider does not match the capture-established Runic co-grant component rate');
      error.code = 'STRATEGY_RUNIC_SKILL_COGRANT_RATE_MISMATCH'; error.skill = sk.name;
      error.expectedRate = runicSkillSpec.skillRate; error.actualRate = riders.shieldRate; throw error;
    }
    const sameExchangeShieldProc = (procConfig || []).some(proc => proc && (
      (proc.effect === 'mana_shield' && proc.recipient === 'attacker')
      || (proc.effect === 'stun' && effectiveStunOathshieldProcs.has(proc)
        && stunProcInputs.get(proc)?.recipientId === String(attackerRead.id))
    ));
    if (sameExchangeShieldProc) {
      const error = new Error('Runic Momentum cannot be combined with a same-exchange shield proc until source overlap is established');
      error.code = 'STRATEGY_RUNIC_MOMENTUM_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = attackerRead.id;
      throw error;
    }
  }
  if (runeboundSlashCandidate) {
    if (riders.shieldRate !== 0.25) {
      const error = new Error('Runebound Slash shield rate is not the capture-established 0.25');
      error.code = 'STRATEGY_RUNEBOUND_SLASH_OUTCOME_UNRESOLVED'; error.skill = sk.name;
      error.shieldRate = riders.shieldRate; throw error;
    }
    if (attackerRead.alive !== true || !(attackerRead.hp > retaliationCritDamage)) {
      const error = new Error('Runebound Slash shield grant requires the Magic Knight to survive the captured retaliation exchange');
      error.code = 'STRATEGY_RUNEBOUND_SLASH_OUTCOME_UNRESOLVED'; throw error;
    }
    assertRuneboundSlashGrantReady(attackerRead);
    const sameExchangeShieldProc = (procConfig || []).some(proc => proc && (
      (proc.effect === 'mana_shield' && proc.recipient === 'attacker')
      || (proc.effect === 'stun' && effectiveStunOathshieldProcs.has(proc)
        && stunProcInputs.get(proc)?.recipientId === String(attackerRead.id))
    ));
    if (sameExchangeShieldProc) {
      const error = new Error('Runebound Slash cannot be combined with another same-exchange shield proc until source overlap is established');
      error.code = 'STRATEGY_RUNEBOUND_SLASH_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = attackerRead.id;
      throw error;
    }
  }

  let divineBarrierZeroDamageBlocked = false;
  if (divineBarrierShield) {
    const roundedGrant = jsRound(predictedPrimaryDamageDealt * 0.20);
    const predictedShieldGrant = divineBarrierTeamOutcome ? Math.max(1, roundedGrant) : roundedGrant;
    // The one-point fully-blocked exception is retained only for the original
    // direct-target contract. Captures support positive aggregate Aegis damage
    // for Divine Barrier, not a new zero-damage/two-shield Aegis exception.
    divineBarrierZeroDamageBlocked = divineBarrierTeamOutcome && !incomingAegis
      && predictedPrimaryDamageDealt === 0 && !evaded && !sk.pierce && targetDamageInputPreflight > 0
      && predictedTargetBlocked >= targetDamageInputPreflight;
    const zeroDamageWithoutCapturedBlock = divineBarrierTeamOutcome && predictedPrimaryDamageDealt === 0
      && !divineBarrierZeroDamageBlocked;
    if ((!divineBarrierTeamOutcome && !(predictedShieldGrant > 0))
        || zeroDamageWithoutCapturedBlock || attackerRead.hp <= retaliationCritDamage) {
      const error = new Error('Divine Barrier grant requires a supported positive 1v1 grant or a 5v5 zero-HP-damage outcome fully blocked by an existing shield, and a caster who survives retaliation');
      error.code = 'STRATEGY_DIVINE_BARRIER_OUTCOME_UNRESOLVED';
      error.predictedTargetDealt = predictedTargetDealt;
      error.predictedPrimaryDamageDealt = predictedPrimaryDamageDealt;
      error.predictedPrimaryDamageBlocked = predictedPrimaryDamageBlocked;
      error.predictedShieldGrant = predictedShieldGrant;
      error.zeroDamageWithoutCapturedBlock = zeroDamageWithoutCapturedBlock;
      throw error;
    }
  }
  let supportShieldConnected = false;
  if (supportShieldOutcome) {
    supportShieldConnected = !evaded && (predictedTargetDealt > 0 || predictedTargetBlocked > 0);
    const hpCostAfterAction = riders.hpCostRate && attackerRead.maxHP > 0
      ? Math.max(1, attackerRead.hp - attackerRead.maxHP * riders.hpCostRate) : attackerRead.hp;
    if (!supportShieldConnected || attackerRead.alive !== true || !Number.isFinite(hpCostAfterAction)
        || !(hpCostAfterAction > retaliationCritDamage)) {
      const error = new Error('Radiant Guard/Sacred Oath shield grant requires a connected non-evaded hit and a Paladin who survives the complete retaliation exchange');
      error.code = 'STRATEGY_SUPPORT_SHIELD_OUTCOME_UNRESOLVED';
      error.unitId = attackerRead.id; error.predictedTargetDealt = predictedTargetDealt;
      error.predictedTargetBlocked = predictedTargetBlocked; error.retaliationCritDamage = retaliationCritDamage;
      throw error;
    }
    assertSupportShieldGrantReady(attackerRead, 'Radiant Guard/Sacred Oath');
    const competingShieldProc = (procConfig || []).some(proc => proc && (
      (proc.effect === 'mana_shield' && proc.recipient === 'attacker')
      || (proc.effect === 'stun' && effectiveStunOathshieldProcs.has(proc)
        && stunProcInputs.get(proc)?.recipientId === String(attackerRead.id))
    ));
    if (competingShieldProc) {
      const error = new Error('Radiant Guard/Sacred Oath cannot be combined with a same-exchange shield proc until source overlap is established');
      error.code = 'STRATEGY_SUPPORT_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = attackerRead.id; throw error;
    }
  }
  if (riders.shieldRate && predictedPrimaryDamageDealt > 0 && attackerRead.alive) {
    assertNoActiveReviveShieldLayer(attackerRead, sk.name || 'skill_damage_shield');
  }

  // Advance the clone graph through source-owned expiry and remaining
  // pre-proc support transitions before validating Oathshield. The shield
  // grants themselves were replayed earlier in their real action order.
  advanceApplierAction(previewCombatants, attackerRead.id);
  if (aegisRecipients && previewAttackerAfterExchange.alive === true) {
    applyAegisProtectionToRecipients(
      aegisRecipients.map(recipient => previewById.get(String(recipient.id))),
      previewAttackerAfterExchange,
      { sacredOathExtended: sacredOathShield != null }
    );
  }
  if (sk.name === 'Heaven Mercy' && !evaded) {
    applyLoggedHeal(previewAttackerAfterExchange, {
      healed: heavenMercyOutcome.casterHealApplied,
      source: 'Heaven Mercy caster heal preflight'
    });
    for (const row of heavenMercyOutcome.recipientHeals) {
      applyLoggedHeal(previewById.get(String(row.recipientId)), {
        healed: row.appliedAmount,
        source: 'Heaven Mercy team heal preflight'
      });
    }
  }
  for (const proc of effectiveStunOathshieldProcs) {
    const input = stunProcInputs.get(proc);
    const recipient = previewById.get(input.recipientId);
    if (!recipient || recipient.side !== attackerRead.side) continue;
    oathshieldOnStun(previewAttackerAfterExchange, recipient, input.oathshieldRate, 3, {
      balanceProfile: input.balanceProfile,
      maxLevel: input.maxLevel
    });
  }

  if (riders.hpCostRate && attackerRead.maxHP > 0) {
    const before = Number(attackerRead.hp || 0); const after = Math.max(1, before - attackerRead.maxHP * riders.hpCostRate);
    attacker.hp = after; attacker.alive = after > 0; ragnarokHpCost = before - after;
  }
  const riderEvents = [];
  if (riders.shieldStripRate && defender.shield > 0) {
    const stripped = stripShield(defender, riders.shieldStripRate, {
      source: sk.name || 'shield_strip', rounding: 'floor_removed'
    });
    riderEvents.push({ effect: 'shield_strip', removed: stripped.shieldRemoved, remaining: stripped.shieldRemaining, timing: 'before_primary_hit' });
  }
  let aegisRedirect = null;
  let targetEvent;
  if (incomingAegis && !evaded && targetCritDamage > 0) {
    aegisRedirect = applyAttackAegisInterventionRedirect(defender, incomingAegis.protector, targetCritDamage,
      { source: attacker.id || 'attacker', ignoreRecipientShield: !!sk.pierce,
            overkillPolicy: aegisOverkillPolicy }, defender.id);
    targetEvent = { ...aegisRedirect.recipientResult,
      input: aegisRedirect.incomingDamage, blocked: aegisRedirect.blockedTotal, dealt: aegisRedirect.dealtTotal,
      aegisRecipientDealt: aegisRedirect.recipientResult.dealt,
      aegisProtectorDealt: aegisRedirect.protectorResult.dealt,
      aegisRedirect: {
        protectorId: aegisRedirect.protectorId, recipientShare: aegisRedirect.recipientShare,
        protectorShare: aegisRedirect.protectorShare, protectorResult: aegisRedirect.protectorResult,
        overkillPolicy: aegisRedirect.overkillPolicy,
        recipientOverflow: aegisRedirect.recipientOverflow,
        protectorOverflow: aegisRedirect.protectorOverflow,
        reallocatedToRecipient: aegisRedirect.reallocatedToRecipient,
        reallocatedToProtector: aegisRedirect.reallocatedToProtector,
        wastedDamage: aegisRedirect.wastedDamage,
        blockedTotal: aegisRedirect.blockedTotal, dealtTotal: aegisRedirect.dealtTotal
      } };
  } else {
    targetEvent = applyDamage(defender, evaded ? 0 : targetCritDamage, {
      ignoreShield: !!sk.pierce, source: attacker.id || 'attacker', tag: sk.name || 'attack'
    });
  }
  // Apply the passive separately to every participant who actually received
  // a primary-hit share. Aegis aggregates its display event, but each recipient
  // owns its own class, Poison, and healing state.
  if (aegisRedirect && incomingAegis) {
    const recipientPassive = applyClericPassive(defender, aegisRedirect.recipientResult.input);
    const protectorPassive = applyClericPassive(incomingAegis.protector, aegisRedirect.protectorResult.input);
    if (recipientPassive) riderEvents.push(recipientPassive);
    if (protectorPassive) riderEvents.push(protectorPassive);
  } else {
    const recipientPassive = applyClericPassive(defender, targetEvent.input);
    if (recipientPassive) riderEvents.push(recipientPassive);
  }
  // Captured rule: an evade cancels the hit but not the exchange retaliation.
  const appendMirrorAegisCounterHypothesis = phase => {
    if (!mirrorAegisCounterPlan || mirrorAegisCounterPlan.applicationPhase !== phase) return;
    const triggerObservation = {
      input: targetEvent.input,
      blocked: targetEvent.blocked,
      dealt: targetEvent.dealt
    };
    const triggered = mirrorAegisCounterOutcome.triggerRule === 'any_positive_incoming_attack'
      ? triggerObservation.input > 0
      : mirrorAegisCounterOutcome.triggerRule === 'positive_shield_absorption'
        ? triggerObservation.blocked > 0
        : triggerObservation.dealt > 0;
    let counter = null;
    if (triggered) {
      const applied = mirrorAegisCounter({
        balancedDamageBase: mirrorAegisCounterOutcome.balancedDamageBase,
        counterMultiplier: 10,
        outgoingMultiplier: mirrorAegisCounterOutcome.outgoingMultiplier,
        targetDamageTakenMultiplier: mirrorAegisCounterOutcome.targetDamageTakenMultiplier,
        globalDamageMultiplier: 0.5,
        target: attacker
      });
      counter = {
        source: applied.source,
        tag: applied.tag,
        targetId: applied.targetId,
        input: applied.input,
        blocked: applied.blocked,
        postShieldDamage: applied.postShieldDamage,
        dealt: applied.dealt,
        hpBefore: applied.hpBefore,
        hpAfter: applied.hpAfter,
        hpDelta: applied.hpDelta,
        killed: applied.killed,
        revived: applied.revived,
        revivedHP: applied.revivedHP,
        ignored: applied.ignored === true,
        formula: applied.formula
      };
    }
    riderEvents.push({
      effect: 'mirror_aegis_counter_hypothesis',
      evidenceClass: 'simulator_assumption',
      hypothesisOnly: true,
      probability: null,
      hypothesisId: mirrorAegisCounterOutcome.hypothesisId,
      assumption: mirrorAegisCounterOutcome.assumption,
      formulaSourceRef: 'data/skill_riders.json#nonSkillEffects.Mirror Aegis counter',
      sourceTriggerStatus: 'unknown',
      ownerId: String(defender.id),
      recipientId: String(attacker.id),
      triggerRule: mirrorAegisCounterOutcome.triggerRule,
      applicationPhase: mirrorAegisCounterOutcome.applicationPhase,
      triggerObservation,
      triggered,
      counter
    });
  };
  appendMirrorAegisCounterHypothesis('after_primary_hit');
  const retaliationEvent = applyDamage(attacker, retaliationCritDamage, {
    source: defender.id || 'defender', tag: 'retaliation'
  });
  appendMirrorAegisCounterHypothesis('after_retaliation');
  if (hasBlessedRecoveryCleanse) {
    // Legacy explicit cleanse form retained for backwards compatibility.
    const applied = applyBlessedRecoveryCleanseOutcome(attacker, blessedRecoveryRecipient, blessedRecoveryCleanse.effectName);
    riderEvents.push({ ...applied, effect: 'blessed_recovery_cleanse', timing: 'post_exchange' });
  }
  if (hasBlessedRecoveryOutcome && !evaded) {
    const cleanse = blessedRecoveryOutcome.cleanse;
    if (cleanse) {
      const recipient = allCombatants.find(unit => String(unit.id) === String(cleanse.recipientId));
      const applied = applyBlessedRecoveryCleanseOutcome(attacker, recipient, cleanse.effectName);
      riderEvents.push({ ...applied, effect: 'blessed_recovery_cleanse', timing: 'post_exchange' });
    }
    for (const row of blessedRecoveryOutcome.recipientHeals) {
      const recipient = allCombatants.find(unit => String(unit.id) === String(row.recipientId));
      const applied = applyLoggedHeal(recipient, {
        healed: row.appliedAmount,
        source: 'Blessed Recovery event-time applied heal'
      });
      riderEvents.push({ effect: 'blessed_recovery_heal', recipientId: String(recipient.id), ...applied, timing: 'post_exchange' });
    }
  }
  if (bloodFrenzyRetaliation != null) {
    // Capture formula is a two-stage integer operation. `retaliationEvent.dealt`
    // is the defender's actual post-shield HP damage to the attacker; it is not
    // the primary Aegis aggregate or the pre-shield retaliation input.
    if (retaliationEvent.dealt !== bloodFrenzyRetaliationPreview.retaliationDamageDealt) {
      const error = new Error('Blood Frenzy retaliation preview differs from the committed retaliation HP transaction');
      error.code = 'STRATEGY_BLOOD_FRENZY_RETALIATION_PREVIEW_MISMATCH';
      error.expected = bloodFrenzyRetaliationPreview.retaliationDamageDealt;
      error.actual = retaliationEvent.dealt;
      throw error;
    }
    const healResult = applyLoggedHeal(defender, {
      healed: bloodFrenzyRetaliationPreview.calculatedHeal,
      source: 'Blood Frenzy retaliation'
    });
    riderEvents.push({
      effect: 'blood_frenzy_retaliation_heal', recipientId: String(defender.id),
      retaliationDamageDealt: retaliationEvent.dealt,
      rate: bloodFrenzyRetaliation.rate,
      baseHealRoundedBeforePoison: bloodFrenzyRetaliationPreview.baseHeal,
      poisonedBeforeExchange: bloodFrenzyRetaliationPreview.poisonedBeforeExchange,
      poisonMultiplier: bloodFrenzyRetaliationPreview.poisonMultiplier,
      calculatedHeal: bloodFrenzyRetaliationPreview.calculatedHeal,
      rounding: 'Math.round(retaliationDamageDealt * rate), then Math.round(baseHeal * poisonMultiplier)',
      ...healResult
    });
  }

  if (supportShieldOutcome && attacker.alive) {
    let applied;
    if (radiantGuardShield && sacredOathShield) {
      applied = applyRadiantGuardSacredOathBundle(attacker, {
        applierId: attacker.id, connectedHit: supportShieldConnected
      });
      riderEvents.push({ effect: 'radiant_guard_sacred_oath_shield_bundle', targetId: attacker.id,
        shieldAdded: applied.shieldAdded, components: applied.components,
        componentAllocation: 'unresolved', expiryClock: 'unresolved_at_recipient_owner_turn_start' });
    } else if (radiantGuardShield) {
      applied = applyRadiantGuardShield(attacker, { applierId: attacker.id, connectedHit: supportShieldConnected });
      riderEvents.push({ effect: 'radiant_guard_shield_grant', targetId: attacker.id,
        shieldAdded: applied.shieldAdded, rate: applied.rate, base: applied.base,
        expiryClock: applied.expiryClock, layer: applied.layer });
    } else {
      applied = applySacredOathShield(attacker, { applierId: attacker.id, connectedHit: supportShieldConnected });
      riderEvents.push({ effect: 'sacred_oath_shield_grant', targetId: attacker.id,
        shieldAdded: applied.shieldAdded, rate: applied.rate, base: applied.base,
        recipientOwnerTurnsRemaining: 1, expiryClock: applied.expiryClock, layer: applied.layer });
    }
  }
  if (runicMomentumCandidate && attacker.alive) {
    if (runicSkillCoGrantCandidate) {
      const coGrant = applyRunicSkillShieldCoGrantBundle(attacker, targetEvent.dealt, {
        skillName: sk.name,
        applierId: attacker.id,
        fullRunicEnergyConsumed: resourcePreview?.consumedBeforeGain === true,
        connectedHit: targetEvent.dealt > 0 || targetEvent.blocked > 0
      });
      const [runicComponent, skillComponent] = coGrant.bundle.components;
      riderEvents.push({ effect: 'runic_momentum_shield', targetId: attacker.id,
        shieldAdded: runicComponent.granted, componentRate: runicComponent.rate,
        bundleTotal: coGrant.shieldAdded, sourceBundle: coGrant.bundle.kind });
      riderEvents.push({ effect: 'skill_damage_shield', targetId: attacker.id,
        source: sk.name, shieldAdded: skillComponent.granted, rate: skillComponent.rate,
        bundleTotal: coGrant.shieldAdded, sourceBundle: coGrant.bundle.kind });
      riderEvents.push({ effect: 'runic_skill_shield_cogrant_bundle', targetId: attacker.id,
        shieldAdded: coGrant.shieldAdded, components: coGrant.bundle.components,
        componentAllocation: 'unresolved', expiryClock: 'unresolved_at_recipient_owner_turn_start' });
    } else {
      riderEvents.push({ effect: 'runic_momentum_shield', targetId: attacker.id,
        ...applyRunicMomentumShield(attacker, targetEvent.dealt, {
          applierId: attacker.id,
          fullRunicEnergyConsumed: resourcePreview?.consumedBeforeGain === true,
          connectedHit: targetEvent.dealt > 0 || targetEvent.blocked > 0
        }) });
    }
  }
  if (runeboundSlashCandidate && attacker.alive) {
    riderEvents.push({ effect: 'runebound_slash_shield', targetId: attacker.id,
      ...applyRuneboundSlashShield(attacker, targetEvent.dealt, {
        applierId: attacker.id,
        connectedHit: targetEvent.dealt > 0 || targetEvent.blocked > 0
      }) });
  }
  // Deterministic post-hit skill effects. Each uses its own named ledger entry.
  if (riders.postHit === 'final_wish_burst') {
    riderEvents.push(incomingAegis
      ? finalWishBurstWithAegis(defender, incomingAegis.protector, { evaded, aegisOverkillPolicy })
      : finalWishBurst(defender, { evaded }));
  }
  if (riders.shieldRate && sk.name !== 'Runebound Slash' && !runicSkillCoGrantCandidate && !evaded && targetEvent.dealt > 0 && attacker.alive) {
    const shieldRate = riders.shieldRate + (riders.fullBarShieldBonus && fullResource ? riders.fullBarShieldBonus : 0);
    const shieldAdded = targetEvent.dealt * shieldRate; addShield(attacker, shieldAdded, { source: sk.name || 'skill_damage_shield' });
    riderEvents.push({ effect: 'skill_damage_shield', shieldAdded, rate: shieldRate });
  }
  if (splashRateDescriptor && !evaded && targetCritDamage > 0) {
    const secondary = allCombatants.filter(u => u.side !== attacker.side && u.alive && u.id !== defender.id);
    riderEvents.push(...fireballSplash(targetCritDamage, secondary, configuredSplashRate));
  }
  if (riders.splashSkillDamageMultiplier && !evaded && damage.stages.afterSkill > 0) {
    const secondary = allCombatants.filter(u => u.side !== attacker.side && u.alive && u.id !== defender.id);
    for (const u of secondary) {
      // Capture rule: stun alone is not an Astral splash debuff. Count explicit
      // debuff state, poison/bleed/burn, vulnerability and negative live modifiers.
      const liveMods = u.effects || [];
      const debuffed = isPoisonActive(u) || Number(u.bleedStacks || 0) > 0 || Number(u.burnTurns || 0) > 0
        || Number(u.debuffCount || 0) > 0 || (Array.isArray(u.debuffs) && u.debuffs.length > 0)
        || Number(u.damageTakenMultiplier || 1) > 1
        || activeModifier(u, 'damage_taken') > 1
        || activeModifier(u, 'source_damage_taken') > 1
        || activeOutgoingDamageModifier(u) < 1
        || activeModifier(u, 'defense_core') < 1
        || activeModifier(u, 'attack_core') < 1
        || liveMods.some(x => x && (x.debuff === true || x.kind === 'debuff'));
      const splashAmount = aBase.targetBase * (sk.exchangeMultiplier || 1) * (debuffed ? (riders.debuffedSplashMultiplier || 1) : 1);
      riderEvents.push({
        ...applyDamage(u, splashAmount, { source: sk.name, tag: 'astral_splash' }),
        targetId: String(u.id)
      });
    }
  }
  if (riders.poisonAllEnemiesTurns) {
    for (const u of allCombatants.filter(x => x.side !== attacker.side && x.alive)) { addPoison(u, riders.poisonAllEnemiesTurns); riderEvents.push({ effect: 'poison_bloom', targetId: u.id, turns: u.poisonTurns }); }
  }
  if (riders.rainRate) {
    for (const u of allCombatants.filter(x => x.side !== attacker.side && x.alive)) {
      const rain = addRain(attacker, u, damage.stages.preCritTarget * riders.rainRate, { turns: riders.rainOwnerTurns || 2,
        poisonedMultiplier: riders.poisonedTargetRainMultiplier || 1.5, applyImmediately: true });
      riderEvents.push({ effect: 'black_sky_rain', targetId: u.id, ...rain });
    }
  }
  if (riders.applyNextCasterActionMark && defender.alive) riderEvents.push({ effect: 'next_caster_action_mark', targetId: defender.id, multiplier: 1 + riders.applyNextCasterActionMark });
  if (resolveCombatClass(attacker) === 'Inquisitor' && fullResource && defender.alive) riderEvents.push({ effect: 'condemn', targetId: defender.id, multiplier: 1.15 });
  if (riders.forceCrit && ragnarokHpCost > 0) riderEvents.push({ effect: 'ragnarok_hp_cost', hpCost: ragnarokHpCost, hpBeforeCost: hpBeforeCost });
  if (sk.name === 'Final Sentence' && !evaded && targetEvent.dealt > 0 && attacker.alive) {
    const rate = poisonedTarget ? 0.20 : 0.10;
    riderEvents.push(applyHeal(attacker, targetEvent.dealt * rate, { source: 'Final Sentence lifesteal' }));
  }
  // Any mark placed by this attacker expires after this action; newly created marks are added below.
  // Consume every applier-owned duration after this action, before adding any new riders.
  const expiredSourceEffects = advanceApplierAction(allCombatants, attacker.id);
  if (aegisProtectionBatchPlan && attacker.alive === true) {
    // advanceApplierAction() consumes the protector's prior Aegis link first.
    // Rebuild from that post-clock state, retaining the early destination check.
    riderEvents.push(...aegisProtectionBatchPlan.reprepare().commit());
  }
  for (const u of allCombatants) {
    const targetMarkRows = targetMarksByUnit.get(u);
    if (ENGINE_ARRAY_IS_ARRAY(targetMarkRows)) {
      const remainingTargetMarks = [];
      let removedOwnedMark = false;
      for (let markIndex = 0; markIndex < targetMarkRows.length; markIndex += 1) {
        const slot = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          targetMarkRows, ENGINE_STRING_CONSTRUCTOR(markIndex)
        );
        if (!slot) continue;
        const mark = slot.value;
        if (mark.applierId !== attackerRead.id) {
          remainingTargetMarks[remainingTargetMarks.length] = mark;
        } else {
          removedOwnedMark = true;
        }
      }
      // Preserve the original array/reference when no owned marks expired and
      // no holes were compacted. Unchanged opponent-owned marks are not new
      // model events merely because this action inspected them.
      if (removedOwnedMark || remainingTargetMarks.length !== targetMarkRows.length) {
        u.targetMarks = remainingTargetMarks;
        targetMarksByUnit.set(u, remainingTargetMarks);
      }
    }
  }
  const appendDefenderTargetMark = mark => {
    const sourceRows = targetMarksByUnit.get(defender);
    const sourceLength = ENGINE_ARRAY_IS_ARRAY(sourceRows) ? sourceRows.length : 0;
    const nextRows = new ENGINE_ARRAY_CONSTRUCTOR(sourceLength + 1);
    for (let markIndex = 0; markIndex < sourceLength; markIndex += 1) {
      const slot = ENGINE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        sourceRows, ENGINE_STRING_CONSTRUCTOR(markIndex)
      );
      if (slot) nextRows[markIndex] = slot.value;
    }
    nextRows[sourceLength] = mark;
    defender.targetMarks = nextRows;
    targetMarksByUnit.set(defender, nextRows);
  };
  const applyNextActionEffect = (unit, key, multiplier, turns, source = sk.name) => applyTimedModifier(unit, key, multiplier, turns, source, attacker.id);
  switch (sk.name) {
    case 'Taunt': {
      // Capture text says the caster taunts enemies for one full turn. Evaded
      // Taunt actions do not carry the taunt phrase and do not refresh the aura.
      if (!evaded) {
        const applied = applyTaunt(attacker, { source: 'Taunt', turns: 1 });
        riderEvents.push({ effect: 'taunt_aura_applied', ...applied });
      }
      break;
    }
    case 'Arcane Sacrifice': applyNextActionEffect(attacker, 'outgoing_damage', 1.16, 1); applyNextActionEffect(attacker, 'defense_core', 0.5, 1); break;
    case 'Judgment Seal': if (defender.alive) applyNextActionEffect(defender, 'damage_taken', 1.32, 1); break;
    case 'Ironclad Strike': applyNextActionEffect(attacker, 'defense_core', 1.41, 2); break;
    case 'Warrior Aura': applyNextActionEffect(attacker, 'armor_penetration', resolveCombatClass(attacker) === 'Warrior' ? 0.30 : 0.31, 2); break;
    case 'Blood Pact': applyNextActionEffect(attacker, 'exchange_damage', 1.10, 2); break;
    case 'Elemental Dominion':
      // An evaded cast does not apply either target-side rider.
      if (defender.alive && !evaded) {
        applyNextActionEffect(defender, 'outgoing_damage', 0.85, 2);
        applyNextActionEffect(defender, 'source_damage_taken', 1.20, 2);
      }
      break;
    case 'Purifying Flame':
      if (defender.alive) riderEvents.push(cleanseBurnDamagePenalty(defender, { source: 'Purifying Flame' }));
      break;
    case 'Confession Breaker':
      if (defender.alive) riderEvents.push(cleanseBurnDamagePenalty(defender, { source: 'Confession Breaker' }));
      break;
    case 'Rampage Howl': {
      // Full Rage consumption before the +25 action gain selects the captured
      // empowered form. Filling 75 -> 100 is not consumption and stays base.
      // Captured text couples the caster's reduction and taunt aura; evaded
      // casts do not announce either rider and therefore apply neither.
      if (!evaded) {
        const empowered = resourcePreview?.consumedBeforeGain === true;
        const reductionPct = empowered ? 40 : 20;
        const ownerActions = empowered ? 2 : 1;
        const multiplier = 1 - reductionPct / 100;
        const effect = applyNextActionEffect(attacker, 'damage_taken', multiplier, ownerActions);
        const taunt = applyTaunt(attacker, { source: 'Rampage Howl', turns: ownerActions });
        riderEvents.push({ effect: 'rampage_howl_incoming_reduction', recipientId: attacker.id,
          applierId: attacker.id, reductionPct, ownerActions,
          consumedFullRageBeforeGain: resourcePreview?.consumedBeforeGain === true, modifier: { ...effect } });
        riderEvents.push({ effect: 'taunt_aura_applied', ...taunt, source: 'Rampage Howl',
          consumedFullRageBeforeGain: resourcePreview?.consumedBeforeGain === true });
      }
      break;
    }
    case 'Radiant Guard':
      if (radiantGuardReduction) {
        const effect = applyNextActionEffect(attacker, 'damage_taken', 0.70, 1);
        riderEvents.push({ effect: 'radiant_guard_incoming_reduction', recipientId: attacker.id,
          applierId: attacker.id, reductionPct: 30, ownerActions: 1, modifier: { ...effect } });
      }
      break;
    case 'Divine Barrier':
      if (divineBarrierShield) {
        if (divineBarrierTeamOutcome) {
          const applied = applyDivineBarrierShieldToRecipients(divineBarrierRecipients, targetEvent.dealt,
            { applier: attacker, minimumOne: true, zeroDamageBlocked: divineBarrierZeroDamageBlocked });
          for (const grant of applied.recipients) riderEvents.push({
            effect: 'divine_barrier_shield_grant', recipientId: grant.recipientId,
            applierId: attacker.id, amount: applied.shieldAdded, rate: applied.rate,
            base: targetEvent.dealt, minimumOne: true,
            expiryClock: grant.layer.expiryClock, layer: { ...grant.layer }
          });
        } else {
          const applied = applyDivineBarrierShield(attacker, targetEvent.dealt, { applierId: attacker.id });
          riderEvents.push({ effect: 'divine_barrier_shield_grant', recipientId: attacker.id,
            applierId: attacker.id, amount: applied.shieldAdded, rate: applied.rate, base: targetEvent.dealt,
            expiryClock: applied.expiryClock, layer: { ...attacker.divineBarrierLayer } });
        }
      }
      break;
  }
  if (sk.name === 'Heaven Mercy' && !evaded) {
    // The capture exposes the already-applied amounts in event text, not the
    // hidden heal multiplier or a named 5v5 recipient. Consume these as exact
    // applied outcomes (not raw heal inputs) so Poison/Miracle Thread is not
    // applied twice. The bounded solo case has one living same-side recipient:
    // the Saint caster itself.
    const casterHeal = applyLoggedHeal(attacker, {
      healed: heavenMercyOutcome.casterHealApplied,
      source: 'Heaven Mercy caster heal'
    });
    riderEvents.push({ effect: 'heaven_mercy_caster_heal', recipientId: String(attacker.id), ...casterHeal });
    for (const row of heavenMercyOutcome.recipientHeals) {
      const recipient = allCombatants.find(unit => String(unit.id) === String(row.recipientId));
      const teamHeal = applyLoggedHeal(recipient, {
        healed: row.appliedAmount,
        source: 'Heaven Mercy team heal'
      });
      riderEvents.push({ effect: 'heaven_mercy_team_heal', recipientId: String(recipient.id), ...teamHeal });
    }
  }
  if (riders.applyNextCasterActionMark && defender.alive) {
    appendDefenderTargetMark({
      applierId: attackerRead.id,
      multiplier: 1 + riders.applyNextCasterActionMark,
      turns: 1,
      source: sk.name
    });
  }
  if (resolveCombatClass(attackerRead) === 'Inquisitor' && fullResource && defender.alive) {
    appendDefenderTargetMark({
      applierId: attackerRead.id,
      multiplier: 1.15,
      turns: 1,
      source: 'Condemn'
    });
  }

  // Track only this Engine transaction's verified Stun commits. Subsequent
  // Stun procs for the same recipient must compare against our latest exact
  // write, while any intervening external descriptor change still fails.
  const committedStunDescriptors = new Map();
  // Only caller-supplied, observed unit-specific proc parameters are sampled.
  // Unregistered effects are not given a default chance.
  const procs = [];
  for (const proc of procConfig) {
    const nonSampledReason = Object.prototype.hasOwnProperty.call(NON_SAMPLED_STATUS_PROC_TRIGGER_REASONS, proc.effect)
      ? NON_SAMPLED_STATUS_PROC_TRIGGER_REASONS[proc.effect] : null;
    // Only effects with a maintained trigger/consumer contract may sample.
    // Unknown and estimate-only named effects retain their distinct
    // unknown-probability disposition above; every other unregistered effect
    // is unsupported and must not perturb the action's random stream either.
    const unsupportedEffect = nonSampledReason == null
      && !Object.prototype.hasOwnProperty.call(STATUS_PROC_PAYLOAD_FIELDS, proc.effect);
    const unsupportedReason = unsupportedEffect ? 'effect_not_registered_no_sample' : null;
    const out = nonSampledReason != null
      ? { status: 'unknown_probability', triggered: null, label: proc.name, reason: nonSampledReason }
      : (unsupportedEffect
        ? { status: 'unsupported_proc_effect', triggered: null, label: proc.name,
          reason: unsupportedReason, sampled: false }
        : (stunProcTriggerOutcomes.has(proc)
          ? stunProcTriggerOutcomes.get(proc)
          : trigger(rng.fork(`${eventKey}:proc:${proc.name}`), proc.chance, proc.name)));
    const procTarget = proc.recipient === 'attacker' ? attacker : defender;
    let applied = null;
    if (nonSampledReason != null) {
      applied = { status: 'trigger_eligibility_unknown_no_sample', reason: nonSampledReason, sampled: false };
    } else if (unsupportedEffect) {
      applied = { status: 'unsupported_proc_effect', effect: proc.effect || null,
        reason: unsupportedReason, sampled: false };
    } else if (out.triggered === true && evaded) {
      applied = { status: 'not_applied_evaded' };
    } else if (out.triggered === true && procTarget.alive !== true) {
      applied = { status: 'not_applied_recipient_unavailable' };
    } else if (out.triggered === true) {
      if (proc.effect === 'poison') { addPoison(procTarget, proc.duration || 3); applied = { status: 'applied', turns: procTarget.poisonTurns }; }
      else if (proc.effect === 'frostfire') {
        let rate = proc.rate;
        let rateProfile = null;
        if (rate == null && proc.useObservedProfile === true) {
          rateProfile = runtimeFrostfireRate(proc.unitId ?? attacker.id);
          if (rateProfile.status === 'resolved') rate = rateProfile.rate;
        }
        const aegisRecipientProc = !!incomingAegis && procTarget === defender;
        const damageBasisAmount = aegisRecipientProc
          ? Math.max(0, Number(targetEvent.aegisRecipientDealt) || 0)
          : Math.max(0, Number(targetEvent.dealt) || 0);
        const damageBasis = aegisRecipientProc
          ? 'aegis_recipient_post_shield_hp_damage'
          : 'primary_target_hp_damage';
        const totalDamage = proc.totalDamage != null
          ? proc.totalDamage
          : (rate != null ? Math.floor(damageBasisAmount * rate) : null);
        if (totalDamage == null) applied = rateProfile && rateProfile.status !== 'resolved'
          ? { status: rateProfile.status, profile: rateProfile, damageBasis, damageBasisAmount }
          : { status: 'unknown_frostfire_rate_or_amount', damageBasis, damageBasisAmount };
        else if (!(totalDamage > 0)) applied = { status: 'no_frostfire_damage', damageBasis,
          damageBasisAmount: proc.totalDamage != null ? null : damageBasisAmount };
        else applied = { ...addFrostfire(procTarget, totalDamage, proc.duration ?? 2),
          status: 'applied',
          rate: rate ?? null,
          rateSource: proc.totalDamage != null ? 'explicit_total' : (proc.rate != null ? 'explicit' : 'current_loadout_confirmed_unit_profile'),
          damageBasis: proc.totalDamage != null ? 'explicit_total' : damageBasis,
          damageBasisAmount: proc.totalDamage != null ? null : damageBasisAmount };
      }
      else if (proc.effect === 'stun') {
        const stunInput = stunProcInputs.get(proc) || { duration: undefined, oathshieldRate: null, recipientId: null };
        let oathshieldOutcome = null;
        // Captures show that Oathshield may protect an ally other than the
        // stunner. Never guess the recipient from the proc owner or stun target.
        if (stunInput.oathshieldRate != null) {
          const oathRecipient = stunInput.recipientId == null ? null
            : allCombatants.find(unit => String(unit.id) === stunInput.recipientId);
          const oathshield = !oathRecipient
            ? { activated: false, reason: 'recipient_required' }
            : (oathRecipient.side !== attacker.side
              ? { activated: false, reason: 'recipient_must_be_ally' }
              : oathshieldOnStun(attacker, oathRecipient, stunInput.oathshieldRate, 3, {
                balanceProfile: stunInput.balanceProfile, maxLevel: stunInput.maxLevel
              }));
          oathshieldOutcome = { ...oathshield, recipientId: oathRecipient?.id ?? null };
        }
        // Apply Oathshield before Stun so a rejected shield transition cannot
        // leave a partially applied Stun status.
        const previousCommitDescriptor = committedStunDescriptors.get(procTarget);
        const preflightDescriptor = stunInput.stunCounterSnapshot?.descriptor ?? null;
        const commitDescriptor = previousCommitDescriptor ?? preflightDescriptor;
        const stunTurns = addStun(procTarget, stunInput.duration, commitDescriptor);
        if (commitDescriptor !== null) {
          committedStunDescriptors.set(procTarget, {
            ...commitDescriptor,
            value: stunTurns
          });
        }
        applied = { status: 'applied', turns: stunTurns };
        if (oathshieldOutcome) applied.oathshield = oathshieldOutcome;
      } else if (proc.effect === 'bleed') { addBleed(procTarget, proc.stacks || 1, proc.duration || 2); applied = { status: 'applied', stacks: procTarget.bleedStacks, turns: procTarget.bleedTurns }; }
      else if (proc.effect === 'mana_shield') {
        // Mana Shield's amount helper requires an explicitly supplied
        // coreAttackUsed operand. Do not replace that event-time input with the
        // recipient's general attack stat (or zero): neither proves what core
        // attack was used for this proc.
        const coreAttackUsedDescriptor = Object.getOwnPropertyDescriptor(proc, 'coreAttackUsed');
        const rateDescriptor = Object.getOwnPropertyDescriptor(proc, 'rate');
        const flatBonusDescriptor = Object.getOwnPropertyDescriptor(proc, 'flatBonus');
        const isDataProperty = descriptor => descriptor
          && Object.prototype.hasOwnProperty.call(descriptor, 'value');
        const coreAttackUsed = isDataProperty(coreAttackUsedDescriptor)
          ? coreAttackUsedDescriptor.value : undefined;
        const rate = isDataProperty(rateDescriptor) ? rateDescriptor.value : undefined;
        const flatBonusInheritedOrAccessor = !isDataProperty(flatBonusDescriptor)
          && 'flatBonus' in proc;
        const flatBonus = isDataProperty(flatBonusDescriptor)
          ? flatBonusDescriptor.value : undefined;
        if (!isDataProperty(rateDescriptor)
            || typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0) {
          applied = { status: 'unknown_shield_rate' };
        } else if (!isDataProperty(coreAttackUsedDescriptor)
            || typeof coreAttackUsed !== 'number' || !Number.isFinite(coreAttackUsed)
            || coreAttackUsed < 0) {
          applied = { status: 'unknown_shield_core_attack_used' };
        } else if (flatBonusInheritedOrAccessor
            || (flatBonusDescriptor && flatBonus !== undefined
              && (typeof flatBonus !== 'number' || !Number.isFinite(flatBonus) || flatBonus < 0))) {
          applied = { status: 'unknown_shield_flat_bonus' };
        } else {
          // Absence or an own data-property value of undefined intentionally
          // preserves the helper's documented flatBonus=1 default.
          applied = activateManaShield(procTarget, coreAttackUsed, rate, flatBonus);
        }
      } else if (proc.effect === 'crit_curse') {
        applied = { status: 'applied', ...applyCritCurse(procTarget, {
          chancePenalty: proc.chancePenalty ?? 0.30,
          damagePenalty: proc.damagePenalty ?? 0.60, turns: proc.duration || 1, source: proc.source || 'critical curse'
        }) };
      } else if (proc.effect === 'varkhoryn_curse') {
        const curseOutcome = applyVarkhorynCurse(procTarget, { curse: proc.curse ?? null,
          turns: proc.duration ?? 1, source: proc.source || 'Varkhoryn' });
        applied = curseOutcome.applied === true
          ? { status: 'applied', ...curseOutcome } : curseOutcome;
      } else if (proc.effect === 'varkhoryn_crit_curse') {
        applied = { status: 'varkhoryn_outcome_required', effect: proc.effect };
      } else applied = { status: 'unsupported_proc_effect', effect: proc.effect || null };
    }
    procs.push({ ...out, effect: proc.effect || null,
      recipientId: nonSampledReason != null || unsupportedEffect ? null : procTarget.id, applied });
  }
  // Meteor Sigil's delayed explosion already has a native owner-turn resolver.
  // The attack path previously failed to enqueue it, so the skill could deal its
  // immediate exchange damage without its capture-defined delayed effect. The
  // full-meter decision is captured before the action/resource transition.
  if (sk.name === 'Meteor Sigil') {
    const queued = meteorCast(attacker, defender, fullResource);
    riderEvents.push({ effect: 'meteor_sigil_queued',
      targetId: String(defender.id), queued: queued.queued, multiplier: queued.multiplier,
      due: 'next_owner_turn_start', fullResourceAtActionStart: fullResource });
  }
  const resourceEvent = applyResourceTransition(attacker, resourceTransition);
  const chaosMarksBefore = attacker.chaosMarks;
  // Only an explicit boolean evasion result can advance the counter. A
  // missing/unknown probability remains unresolved, never silently "hit".
  const evasionResolved = typeof evade.triggered === 'boolean';
  const chaosMarksAfter = evasionResolved ? markChaos(attacker, { evaded }) : chaosMarksBefore;
  const chaosMarkTransition = {
    marksBefore: chaosMarksBefore,
    marksAfter: chaosMarksAfter,
    incremented: evasionResolved ? !evaded : null,
    evaded: evasionResolved ? evaded : null,
    resolved: evasionResolved,
    status: evasionResolved ? 'resolved' : 'unresolved_evasion',
    thresholdReached: evasionResolved ? chaosMarksAfter >= 9 : null,
    resolvesAt: 'next_owner_turn_start'
  };
  return {
    clash: { attackerScore: clashScore(attackerCurrent.attackCore, attackerCurrent.attackEquipment),
      defenderScore: clashScore(defenderCurrent.defenseCore, defenderCurrent.defenseEquipment), attackerWins, defenseWins },
    armor: { penetration: pen, defenderChannels: defenseUsed },
    base: { ...aBase, retalBaseUnrounded: unroundedRetalBase, retalBaseRounded: rawRetalBase,
      targetAfterSkill: aBase.targetBase * (sk.exchangeMultiplier || 1) + skillExtraDamage },
    damage: {
      stages: damage.stages,
      targetPreCrit: damage.stages.preCritTarget, targetCrit: crit,
      targetPostCrit: targetCritDamage, evasion: evade, target: targetEvent, aegisRedirect,
      retaliationPreCrit: damage.stages.preCritRetaliation, retaliationCrit,
      retaliationPostCrit: retaliationCritDamage, retaliation: retaliationEvent
    },
    procs, riderEvents, expiredSourceEffects, ragnarokHpCost, resourceEvent, chaosMarkTransition,
    skillRiders: { skillDamageBase: damage.stages.afterSkill, skillRiderMultiplier, markMultiplier, targetDebuffCount: debuffCount,
      spellbreakerCutBonusApplied: hasSpellbreakerCutOutcome ? spellbreakerCutOutcome.bonusApplied : null },
    uncertainty: [
      ...[crit, retaliationCrit, evade, ...procs]
        .filter(x => x.status === 'unknown_probability' || x.status === 'unsupported_proc_effect')
        .map(x => x.status === 'unsupported_proc_effect'
          ? (x.effect || 'unknown_effect') + ':unsupported_proc_effect'
          : (x.label || x.name)),
      ...(hasMirrorAegisCounterOutcome
        ? ['mirror_aegis_trigger_and_application_timing_are_simulator_assumptions'] : [])
    ],
    // Keep this separate from action-preview uncertainty: the immediate hit is
    // fully deterministic, while only the future dormant-link lifecycle is not.
    lifecycleUncertainty: aegisLifecycleUncertainty
  };
}

const RIDER_SNAPSHOT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const RIDER_SNAPSHOT_OBJECT_PROTOTYPE = Object.prototype;
const RIDER_SNAPSHOT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const RIDER_SNAPSHOT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const RIDER_SNAPSHOT_OBJECT_CREATE = Object.create;
const RIDER_SNAPSHOT_OBJECT_FREEZE = Object.freeze;
const RIDER_SNAPSHOT_REFLECT_OWN_KEYS = Reflect.ownKeys;
const RIDER_SNAPSHOT_REFLECT_APPLY = Reflect.apply;
const RIDER_SNAPSHOT_ARRAY_IS_ARRAY = Array.isArray;
const RIDER_SNAPSHOT_ARRAY = Array;
const RIDER_SNAPSHOT_NUMBER_IS_FINITE = Number.isFinite;
const RIDER_SNAPSHOT_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const RIDER_SNAPSHOT_NUMBER = Number;
const RIDER_SNAPSHOT_STRING = String;
const RIDER_SNAPSHOT_REGEXP_TEST = RegExp.prototype.test;
const RIDER_SNAPSHOT_ARRAY_INDEX_PATTERN = /^(0|[1-9][0-9]*)$/;
const RIDER_SNAPSHOT_WEAKSET = WeakSet;
const RIDER_SNAPSHOT_WEAKSET_HAS = RIDER_SNAPSHOT_WEAKSET.prototype.has;
const RIDER_SNAPSHOT_WEAKSET_ADD = RIDER_SNAPSHOT_WEAKSET.prototype.add;

function riderSnapshotHasOwn(value, key) {
  return RIDER_SNAPSHOT_REFLECT_APPLY(RIDER_SNAPSHOT_HAS_OWN_PROPERTY, value, [key]);
}
function riderSnapshotIsArrayIndex(value) {
  return RIDER_SNAPSHOT_REFLECT_APPLY(
    RIDER_SNAPSHOT_REGEXP_TEST, RIDER_SNAPSHOT_ARRAY_INDEX_PATTERN, [value]
  );
}
function riderSnapshotHasAncestor(ancestors, value) {
  for (let index = 0; index < ancestors.length; index += 1) {
    if (ancestors[index] === value) return true;
  }
  return false;
}

const RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTIES = Object.defineProperties;
const RIDER_SNAPSHOT_OBJECT_IS = Object.is;
const RIDER_SNAPSHOT_TYPE_ERROR_CONSTRUCTOR = TypeError;
const RIDER_SNAPSHOT_INTRINSIC_GLOBAL = globalThis;

function captureRiderSnapshotDescriptorSet(target, label) {
  const prototype = RIDER_SNAPSHOT_GET_PROTOTYPE_OF(target);
  const keys = RIDER_SNAPSHOT_REFLECT_OWN_KEYS(target);
  const descriptors = new RIDER_SNAPSHOT_ARRAY(keys.length);
  for (let index = 0; index < keys.length; index += 1) {
    RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(descriptors, RIDER_SNAPSHOT_STRING(index), {
      value: RIDER_SNAPSHOT_GET_OWN_PROPERTY_DESCRIPTOR(target, keys[index]),
      enumerable: true, configurable: true, writable: true
    });
  }
  return { target, prototype, keys, descriptors, label };
}

const RIDER_SNAPSHOT_GUARDED_PROTOTYPES = [
  ['Object.prototype', Object.prototype], ['Array.prototype', Array.prototype],
  ['String.prototype', String.prototype], ['RegExp.prototype', RegExp.prototype],
  ['Function.prototype', Function.prototype], ['Number.prototype', Number.prototype],
  ['Boolean.prototype', Boolean.prototype], ['Map.prototype', Map.prototype],
  ['Set.prototype', Set.prototype], ['Date.prototype', Date.prototype],
  ['Promise.prototype', Promise.prototype], ['WeakMap.prototype', WeakMap.prototype],
  ['WeakSet.prototype', WeakSet.prototype], ['Error.prototype', Error.prototype],
  ['TypeError.prototype', TypeError.prototype], ['RangeError.prototype', RangeError.prototype],
  ['Symbol.prototype', Symbol.prototype]
];
const RIDER_SNAPSHOT_GUARDED_CONSTRUCTORS = [
  ['Object', Object], ['Array', Array], ['String', String], ['RegExp', RegExp],
  ['Function', Function], ['Number', Number], ['Boolean', Boolean], ['Map', Map],
  ['Set', Set], ['Date', Date], ['Promise', Promise], ['WeakMap', WeakMap],
  ['WeakSet', WeakSet], ['Math', Math], ['JSON', JSON], ['Reflect', Reflect],
  ['Symbol', Symbol], ['Error', Error], ['TypeError', TypeError], ['RangeError', RangeError]
];
const RIDER_SNAPSHOT_GUARDED_GLOBAL_NAMES = [
  'Object', 'Array', 'String', 'RegExp', 'Function', 'Number', 'Boolean',
  'Map', 'Set', 'Date', 'Promise', 'WeakMap', 'WeakSet', 'Math', 'JSON',
  'Reflect', 'Symbol', 'Error', 'TypeError', 'RangeError', 'structuredClone'
];
let RIDER_SNAPSHOT_INTRINSIC_GUARD = null;

function initializeRiderSnapshotIntrinsicGuard() {
  if (RIDER_SNAPSHOT_INTRINSIC_GUARD !== null) return RIDER_SNAPSHOT_INTRINSIC_GUARD;

  // Initialize immediately before the first untrusted rider-outcome graph is
  // inspected. Some maintained callers deliberately poison and restore a
  // prototype during their own earlier preflight; that settled state is the
  // correct baseline, not the state when this module happened to be imported.
  const prototypeSnapshots = new RIDER_SNAPSHOT_ARRAY(RIDER_SNAPSHOT_GUARDED_PROTOTYPES.length);
  for (let index = 0; index < RIDER_SNAPSHOT_GUARDED_PROTOTYPES.length; index += 1) {
    const row = RIDER_SNAPSHOT_GUARDED_PROTOTYPES[index];
    RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(prototypeSnapshots, RIDER_SNAPSHOT_STRING(index), {
      value: captureRiderSnapshotDescriptorSet(row[1], row[0]),
      enumerable: true, configurable: true, writable: true
    });
  }

  const constructorSnapshots = new RIDER_SNAPSHOT_ARRAY(RIDER_SNAPSHOT_GUARDED_CONSTRUCTORS.length);
  for (let index = 0; index < RIDER_SNAPSHOT_GUARDED_CONSTRUCTORS.length; index += 1) {
    const row = RIDER_SNAPSHOT_GUARDED_CONSTRUCTORS[index];
    RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(constructorSnapshots, RIDER_SNAPSHOT_STRING(index), {
      value: captureRiderSnapshotDescriptorSet(row[1], 'constructor[' + row[0] + ']'),
      enumerable: true, configurable: true, writable: true
    });
  }

  const globalDescriptors = new RIDER_SNAPSHOT_ARRAY(RIDER_SNAPSHOT_GUARDED_GLOBAL_NAMES.length);
  for (let index = 0; index < RIDER_SNAPSHOT_GUARDED_GLOBAL_NAMES.length; index += 1) {
    RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(globalDescriptors, RIDER_SNAPSHOT_STRING(index), {
      value: RIDER_SNAPSHOT_GET_OWN_PROPERTY_DESCRIPTOR(
        RIDER_SNAPSHOT_INTRINSIC_GLOBAL, RIDER_SNAPSHOT_GUARDED_GLOBAL_NAMES[index]
      ),
      enumerable: true, configurable: true, writable: true
    });
  }

  RIDER_SNAPSHOT_INTRINSIC_GUARD = {
    prototypeSnapshots, constructorSnapshots, globalDescriptors
  };
  return RIDER_SNAPSHOT_INTRINSIC_GUARD;
}

function riderSnapshotSameOwnDescriptor(left, right) {
  if (left === right) return true;
  if (!left || !right || left.configurable !== right.configurable
      || left.enumerable !== right.enumerable) return false;
  const leftIsData = riderSnapshotHasOwn(left, 'value');
  const rightIsData = riderSnapshotHasOwn(right, 'value');
  if (leftIsData !== rightIsData) return false;
  if (leftIsData) {
    return RIDER_SNAPSHOT_OBJECT_IS(left.value, right.value)
      && left.writable === right.writable;
  }
  return left.get === right.get && left.set === right.set;
}

function riderSnapshotDescriptorSetMismatch(snapshot) {
  try {
    if (RIDER_SNAPSHOT_GET_PROTOTYPE_OF(snapshot.target) !== snapshot.prototype) return 'prototype';
    const currentKeys = RIDER_SNAPSHOT_REFLECT_OWN_KEYS(snapshot.target);
    if (currentKeys.length !== snapshot.keys.length) {
      return 'own_keys_length:' + currentKeys.length + ':expected:' + snapshot.keys.length;
    }
    for (let index = 0; index < snapshot.keys.length; index += 1) {
      const key = snapshot.keys[index];
      let present = false;
      for (let currentIndex = 0; currentIndex < currentKeys.length; currentIndex += 1) {
        if (currentKeys[currentIndex] === key) { present = true; break; }
      }
      // Do not read Symbol.prototype.description here: a caller Proxy trap may
      // have replaced that getter before the integrity sweep reaches symbols.
      const safeKey = typeof key === 'symbol' ? 'symbol_key_' + index : 'string:' + key;
      if (!present) return 'missing_key:' + safeKey;
      const current = RIDER_SNAPSHOT_GET_OWN_PROPERTY_DESCRIPTOR(snapshot.target, key);
      if (!riderSnapshotSameOwnDescriptor(current, snapshot.descriptors[index])) {
        return 'descriptor:' + safeKey;
      }
    }
    return null;
  } catch (_reflectionError) {
    return 'reflection_failure';
  }
}

function assertRiderSnapshotIntrinsicsUnchanged() {
  const guard = initializeRiderSnapshotIntrinsicGuard();
  for (let index = 0; index < guard.prototypeSnapshots.length; index += 1) {
    const snapshot = guard.prototypeSnapshots[index];
    const mismatch = riderSnapshotDescriptorSetMismatch(snapshot);
    if (mismatch !== null) rejectRiderOutcomeSnapshot('prototype:' + snapshot.label + ':' + mismatch);
  }
  for (let index = 0; index < guard.constructorSnapshots.length; index += 1) {
    const snapshot = guard.constructorSnapshots[index];
    const mismatch = riderSnapshotDescriptorSetMismatch(snapshot);
    if (mismatch !== null) rejectRiderOutcomeSnapshot('constructor:' + snapshot.label + ':' + mismatch);
  }
  for (let index = 0; index < RIDER_SNAPSHOT_GUARDED_GLOBAL_NAMES.length; index += 1) {
    const name = RIDER_SNAPSHOT_GUARDED_GLOBAL_NAMES[index];
    const current = RIDER_SNAPSHOT_GET_OWN_PROPERTY_DESCRIPTOR(
      RIDER_SNAPSHOT_INTRINSIC_GLOBAL, name
    );
    if (!riderSnapshotSameOwnDescriptor(current, guard.globalDescriptors[index])) {
      rejectRiderOutcomeSnapshot('global:' + name);
    }
  }
}

const RIDER_OUTCOME_SNAPSHOT_FAILURE = Symbol('riderOutcomeSnapshotFailure');
let RIDER_OUTCOME_SNAPSHOT_FAILURE_DETAIL = null;

function rejectRiderOutcomeSnapshot(detail = null) {
  RIDER_OUTCOME_SNAPSHOT_FAILURE_DETAIL = typeof detail === 'string' ? detail : null;
  throw RIDER_OUTCOME_SNAPSHOT_FAILURE;
}

function snapshotRiderOutcomeNode(value, state, depth, path = 'riderOutcomes') {
  if (typeof value === 'string') {
    state.stringUnits += value.length;
    if (value.length > 8192 || state.stringUnits > 16384) rejectRiderOutcomeSnapshot(path);
    return value;
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!RIDER_SNAPSHOT_NUMBER_IS_FINITE(value)) rejectRiderOutcomeSnapshot(path);
    return value;
  }
  if (value === undefined || typeof value !== 'object') rejectRiderOutcomeSnapshot(path);
  state.nodes += 1;
  if (state.nodes > 128 || depth > 8 || riderSnapshotHasAncestor(state.ancestors, value)) {
    rejectRiderOutcomeSnapshot(path);
  }

  const ancestorCount = state.ancestors.length;
  RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(state.ancestors, RIDER_SNAPSHOT_STRING(ancestorCount), {
    value, enumerable: true, configurable: true, writable: true
  });
  try {
    // Descriptor inspection does not invoke ordinary own getters. Proxy
    // reflection can execute traps, so report only an Engine-authored path
    // ordinal (never a caller key or value) when the bounded snapshot rejects.
    const prototype = RIDER_SNAPSHOT_GET_PROTOTYPE_OF(value);
    if (RIDER_SNAPSHOT_ARRAY_IS_ARRAY(value)) {
      if (prototype !== Array.prototype) rejectRiderOutcomeSnapshot(path + '.prototype');
      const lengthDescriptor = RIDER_SNAPSHOT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
      const length = lengthDescriptor && riderSnapshotHasOwn(lengthDescriptor, 'value')
        ? lengthDescriptor.value : null;
      if (!RIDER_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(length) || length < 0 || length > 16) {
        rejectRiderOutcomeSnapshot(path + '.length');
      }

      const keys = RIDER_SNAPSHOT_REFLECT_OWN_KEYS(value);
      const itemKeys = [];
      const itemValues = [];
      for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
        const key = keys[keyIndex];
        if (typeof key !== 'string' || key.length > 256) {
          rejectRiderOutcomeSnapshot(path + '.keys[' + keyIndex + ']');
        }
        state.stringUnits += key.length;
        if (state.stringUnits > 16384) rejectRiderOutcomeSnapshot(path + '.keys[' + keyIndex + ']');
        if (key === 'length') continue;
        if (!riderSnapshotIsArrayIndex(key)) {
          rejectRiderOutcomeSnapshot(path + '.keys[' + keyIndex + ']');
        }
        const index = RIDER_SNAPSHOT_NUMBER(key);
        if (!RIDER_SNAPSHOT_NUMBER_IS_SAFE_INTEGER(index) || index >= length) {
          rejectRiderOutcomeSnapshot(path + '.keys[' + keyIndex + ']');
        }
        const descriptor = RIDER_SNAPSHOT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
        if (!descriptor || !descriptor.enumerable
            || !riderSnapshotHasOwn(descriptor, 'value')) {
          rejectRiderOutcomeSnapshot(path + '[' + index + ']');
        }
        // Retain exact descriptor-backed slot values without invoking mutable
        // collection methods after a caller-owned Proxy reflection trap.
        RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(itemKeys, RIDER_SNAPSHOT_STRING(itemKeys.length), {
          value: key, enumerable: true, configurable: true, writable: true
        });
        RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(itemValues, RIDER_SNAPSHOT_STRING(itemValues.length), {
          value: descriptor.value, enumerable: true, configurable: true, writable: true
        });
      }

      const copy = new RIDER_SNAPSHOT_ARRAY(length);
      for (let index = 0; index < length; index += 1) {
        const key = RIDER_SNAPSHOT_STRING(index);
        let itemIndex = 0;
        while (itemIndex < itemKeys.length && itemKeys[itemIndex] !== key) itemIndex += 1;
        if (itemIndex >= itemKeys.length) rejectRiderOutcomeSnapshot(path + '[' + index + ']');
        const snapshotValue = snapshotRiderOutcomeNode(
          itemValues[itemIndex], state, depth + 1, path + '[' + index + ']'
        );
        RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(copy, key, {
          value: snapshotValue, enumerable: true, configurable: true, writable: true
        });
      }
      return RIDER_SNAPSHOT_OBJECT_FREEZE(copy);
    }

    if (prototype !== RIDER_SNAPSHOT_OBJECT_PROTOTYPE && prototype !== null) {
      rejectRiderOutcomeSnapshot(path + '.prototype');
    }
    const keys = RIDER_SNAPSHOT_REFLECT_OWN_KEYS(value);
    if (keys.length > 32) rejectRiderOutcomeSnapshot(path + '.keys.length');
    const copy = RIDER_SNAPSHOT_OBJECT_CREATE(null);
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      if (typeof key !== 'string' || key.length > 256) {
        rejectRiderOutcomeSnapshot(path + '.entries[' + keyIndex + ']');
      }
      state.stringUnits += key.length;
      if (state.stringUnits > 16384) {
        rejectRiderOutcomeSnapshot(path + '.entries[' + keyIndex + ']');
      }
      const descriptor = RIDER_SNAPSHOT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
      if (!descriptor || !descriptor.enumerable
          || !riderSnapshotHasOwn(descriptor, 'value')) {
        rejectRiderOutcomeSnapshot(path + '.entries[' + keyIndex + ']');
      }
      RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(copy, key, {
        value: snapshotRiderOutcomeNode(
          descriptor.value, state, depth + 1, path + '.entries[' + keyIndex + ']'
        ),
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
    return RIDER_SNAPSHOT_OBJECT_FREEZE(copy);
  } catch (error) {
    if (error === RIDER_OUTCOME_SNAPSHOT_FAILURE) throw error;
    rejectRiderOutcomeSnapshot(path + '.reflection');
  } finally {
    state.ancestors.length = ancestorCount;
  }
}

const RIDER_OUTCOME_SNAPSHOTS = new RIDER_SNAPSHOT_WEAKSET();

function snapshotRiderOutcomes(value) {
  // Capture the settled same-realm intrinsic baseline before caller reflection.
  RIDER_OUTCOME_SNAPSHOT_FAILURE_DETAIL = null;
  initializeRiderSnapshotIntrinsicGuard();
  // A snapshot produced here is deeply frozen and private-WeakSet branded.
  // Consumers can project it before Engine resolution; resolveAttack then
  // reuses the exact same detached value rather than traversing the caller's
  // original Proxy graph a second time.
  try {
    if (value && typeof value === 'object'
        && RIDER_SNAPSHOT_REFLECT_APPLY(RIDER_SNAPSHOT_WEAKSET_HAS, RIDER_OUTCOME_SNAPSHOTS, [value])) {
      assertRiderSnapshotIntrinsicsUnchanged();
      return value;
    }
    if (!value || typeof value !== 'object' || RIDER_SNAPSHOT_ARRAY_IS_ARRAY(value)) {
      rejectRiderOutcomeSnapshot('riderOutcomes.root');
    }
    const snapshot = snapshotRiderOutcomeNode(
      value, { nodes: 0, stringUnits: 0, ancestors: [] }, 0, 'riderOutcomes'
    );
    assertRiderSnapshotIntrinsicsUnchanged();
    RIDER_SNAPSHOT_REFLECT_APPLY(RIDER_SNAPSHOT_WEAKSET_ADD, RIDER_OUTCOME_SNAPSHOTS, [snapshot]);
    return snapshot;
  } catch (error) {
    const invalid = new RIDER_SNAPSHOT_TYPE_ERROR_CONSTRUCTOR(
      'riderOutcomes must be a bounded JSON-like own-data record/array graph'
    );
    RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(invalid, 'code', {
      value: 'STRATEGY_RIDER_OUTCOMES_INVALID',
      writable: true, enumerable: true, configurable: true
    });
    if (error === RIDER_OUTCOME_SNAPSHOT_FAILURE) {
      if (RIDER_OUTCOME_SNAPSHOT_FAILURE_DETAIL !== null) {
        RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(invalid, 'integrityField', {
          value: RIDER_OUTCOME_SNAPSHOT_FAILURE_DETAIL,
          writable: false, enumerable: true, configurable: true
        });
      }
      RIDER_OUTCOME_SNAPSHOT_FAILURE_DETAIL = null;
      throw invalid;
    }
    // Proxy reflection traps may already have executed; this boundary cannot
    // detect arbitrary Proxy behavior. Any reflection exception is normalized
    // without reading caller-controlled fields from the thrown value.
    RIDER_OUTCOME_SNAPSHOT_FAILURE_DETAIL = 'riderOutcomes.reflection';
    RIDER_SNAPSHOT_OBJECT_DEFINE_PROPERTY(invalid, 'integrityField', {
      value: RIDER_OUTCOME_SNAPSHOT_FAILURE_DETAIL,
      writable: false, enumerable: true, configurable: true
    });
    throw invalid;
  }
}

// Bind the integrity baseline before any caller-owned resolveAttack input or
// adapter snapshot can execute a same-realm Proxy/getter callback.
initializeRiderSnapshotIntrinsicGuard();

module.exports = { resolveAttack, clashScore, collectProcResolutionUncertainty, requiresNonSampledProcResolution, snapshotStatusProcConfig, cloneCombatantSnapshot, snapshotRiderOutcomes };

