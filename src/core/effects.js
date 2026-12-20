
'use strict';

// Native transition callbacks can execute caller-owned Proxy traps. Retain
// the WeakSet constructor before those traps so the timed-effect consumer can
// recognize the Engine's pre-action row set even if the ambient constructor is
// subsequently replaced.
const EFFECTS_WEAKSET_CONSTRUCTOR = WeakSet;
const EFFECTS_WEAKSET_HAS = WeakSet.prototype.has;
const EFFECTS_WEAKSET_ADD = WeakSet.prototype.add;
const EFFECTS_WEAKSET_DELETE = WeakSet.prototype.delete;
const EFFECTS_WEAKMAP_CONSTRUCTOR = WeakMap;
const EFFECTS_WEAKMAP_GET = WeakMap.prototype.get;
const EFFECTS_WEAKMAP_SET = WeakMap.prototype.set;
const EFFECTS_WEAKMAP_DELETE = WeakMap.prototype.delete;
const FINAL_WISH_MAX_HP_SNAPSHOT_CAPABILITIES = new EFFECTS_WEAKMAP_CONSTRUCTOR();
const EFFECTS_REFLECT_APPLY = Reflect.apply;
const EFFECTS_REFLECT_OWN_KEYS = Reflect.ownKeys;
const EFFECTS_ARRAY_CONSTRUCTOR = Array;
const EFFECTS_ARRAY_PROTOTYPE = Array.prototype;
const EFFECTS_ARRAY_PUSH = Array.prototype.push;
const EFFECTS_ARRAY_SPLICE = Array.prototype.splice;
const EFFECTS_ARRAY_IS_ARRAY = Array.isArray;
const EFFECTS_ARRAY_FROM = Array.from;
const EFFECTS_OBJECT_CREATE = Object.create;
const EFFECTS_OBJECT_CONSTRUCTOR = Object;
const EFFECTS_OBJECT_PROTOTYPE = Object.prototype;
const EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const EFFECTS_OBJECT_GET_OWN_PROPERTY_NAMES = Object.getOwnPropertyNames;
const EFFECTS_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const EFFECTS_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const EFFECTS_OBJECT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const EFFECTS_ERROR_CONSTRUCTOR = Error;
const EFFECTS_TYPE_ERROR_CONSTRUCTOR = TypeError;
const EFFECTS_STRING_CONSTRUCTOR = String;
const EFFECTS_STRING_TRIM = String.prototype.trim;
const EFFECTS_OBJECT_IS = Object.is;
const EFFECTS_REFLECT_SET = Reflect.set;
const EFFECTS_REFLECT_DEFINE_PROPERTY = Reflect.defineProperty;
const EFFECTS_REFLECT_DELETE_PROPERTY = Reflect.deleteProperty;
const EFFECTS_NUMBER_CONSTRUCTOR = Number;
const EFFECTS_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const EFFECTS_NUMBER_IS_INTEGER = Number.isInteger;
const EFFECTS_NUMBER_IS_FINITE = Number.isFinite;
const EFFECTS_OBJECT_IS_EXTENSIBLE = Object.isExtensible;
const EFFECTS_OBJECT_FREEZE = Object.freeze;
const EFFECTS_SET_CONSTRUCTOR = Set;
const EFFECTS_SET_HAS = Set.prototype.has;
const EFFECTS_SET_ADD = Set.prototype.add;
const EFFECTS_MATH_ABS = Math.abs;
const EFFECTS_MATH_MIN = Math.min;
const EFFECTS_MATH_MAX = Math.max;
const EFFECTS_MATH_ROUND = Math.round;

function effectsHasOwnProperty(value, key) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_OBJECT_HAS_OWN_PROPERTY, value, [key]);
}
function effectsWeakSetHas(value, item) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_WEAKSET_HAS, value, [item]);
}
function effectsWeakSetAdd(value, item) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_WEAKSET_ADD, value, [item]);
}
function effectsWeakSetDelete(value, item) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_WEAKSET_DELETE, value, [item]);
}
function effectsWeakMapGet(value, key) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_WEAKMAP_GET, value, [key]);
}
function effectsWeakMapSet(value, key, item) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_WEAKMAP_SET, value, [key, item]);
}
function effectsWeakMapDelete(value, key) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_WEAKMAP_DELETE, value, [key]);
}
const EFFECTS_DOT_OWNER_START_IN_PROGRESS = new EFFECTS_WEAKSET_CONSTRUCTOR();
// Owner-end consumes recipient-owned clocks and shields in one lifecycle
// boundary. Reject a Proxy callback that re-enters the same boundary before
// the first descriptor read can publish any phase marker.
const EFFECTS_OWNER_TURN_ADVANCE_IN_PROGRESS = new EFFECTS_WEAKSET_CONSTRUCTOR();
// An arbitrary Proxy wrapper cannot be safely unwrapped to its raw target.
// These synchronous public lifecycle transitions therefore also share a
// module-scoped execution-context guard, installed before any descriptor trap.
// This closes Proxy/raw-target alias re-entry while the identity WeakSets retain
// their per-object diagnostics and the guard is always released in finally.
let EFFECTS_OWNER_TURN_LIFECYCLE_IN_PROGRESS = false;
function effectsSetHas(value, item) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_SET_HAS, value, [item]);
}
function effectsSetAdd(value, item) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_SET_ADD, value, [item]);
}
function effectsSetFromArray(values) {
  const result = new EFFECTS_SET_CONSTRUCTOR();
  for (let index = 0; index < values.length; index += 1) {
    effectsSetAdd(result, values[index]);
  }
  return result;
}
const EFFECTS_NATIVE_SNAPSHOT_MAX_DEPTH = 16;
const EFFECTS_NATIVE_SNAPSHOT_MAX_NODES = 2048;
const EFFECTS_NATIVE_SNAPSHOT_MAX_MEMBERS = 128;
const EFFECTS_NATIVE_SNAPSHOT_MAX_ARRAY_LENGTH = 256;
const EFFECTS_NATIVE_SNAPSHOT_MAX_KEY_LENGTH = 256;
const EFFECTS_NATIVE_SNAPSHOT_MAX_STRING_LENGTH = 16384;
const EFFECTS_NATIVE_SNAPSHOT_MAX_STRING_UNITS = 65536;

function effectsWriteArrayIndex(array, index, value) {
  EFFECTS_OBJECT_DEFINE_PROPERTY(array, EFFECTS_STRING_CONSTRUCTOR(index), {
    value, writable: true, enumerable: true, configurable: true
  });
  return value;
}

function effectsAppendArrayValue(array, value) {
  effectsWriteArrayIndex(array, array.length, value);
  return array;
}

function effectsArrayPush(array, value) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_ARRAY_PUSH, array, [value]);
}

function effectsHasInheritedOwnDescriptor(target, key) {
  const visited = new EFFECTS_WEAKSET_CONSTRUCTOR();
  let prototype;
  try {
    prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(target);
  } catch (_reflectionError) {
    return { status: 'reflection_failure', present: false };
  }
  for (let depth = 0; prototype !== null; depth += 1) {
    if (depth >= 64 || effectsWeakSetHas(visited, prototype)) {
      return { status: 'reflection_failure', present: false };
    }
    effectsWeakSetAdd(visited, prototype);
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, key);
    } catch (_reflectionError) {
      return { status: 'reflection_failure', present: false };
    }
    if (descriptor) return { status: 'present', present: true, descriptor };
    try {
      prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(prototype);
    } catch (_reflectionError) {
      return { status: 'reflection_failure', present: false };
    }
  }
  return { status: 'absent', present: false };
}


function assertRealCombatantTarget(target, operation = 'effect') {
  if (operation === 'Poison' || operation === 'Bleed' || operation === 'Burn') {
    if (!target || typeof target !== 'object') return;
    const fail = (reason, message) => {
      if (operation === 'Poison') {
        poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID', message,
          { field: 'slotVacant', reason });
      }
      if (operation === 'Bleed') {
        bleedStatusFailure(reason, 'slotVacant', message);
      }
      burnStatusFailure(reason, 'slotVacant');
    };
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'slotVacant');
    } catch (_reflectionError) {
      fail('reflection_failure', `${operation} slotVacant descriptor inspection failed`);
    }
    if (!descriptor) {
      // A reported prototype is not proof of vacancy absence for a Proxy.
      // Only an exact Engine-owned combatant may use the bounded prototype
      // walk; a Proxy wrapper and a caller-created record fail closed first.
      if (!effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, target)) {
        fail('untrusted_missing_own_data',
          `${operation} slotVacant must be an own data property on a non-Engine-owned target`);
      }
      const inherited = effectsHasInheritedOwnDescriptor(target, 'slotVacant');
      if (inherited.status === 'reflection_failure') {
        fail('reflection_failure', `${operation} slotVacant prototype descriptor inspection failed`);
      }
      if (inherited.present) {
        fail('inherited_property', `${operation} slotVacant must be an own data property`);
      }
    } else if (!effectsHasOwnProperty(descriptor, 'value')) {
      fail('accessor', `${operation} slotVacant must be an own data property; accessors are not accepted`);
    } else if (descriptor.value === true) {
      const error = new EFFECTS_ERROR_CONSTRUCTOR(`${operation} cannot target a vacant initiative slot`);
      error.code = 'STRATEGY_VACANT_SLOT_NOT_COMBATANT';
      throw error;
    }
    return;
  }
  if (target && typeof target === 'object') {
    const invalidVacancyState = reason => {
      const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
        `${operation} requires a descriptor-safe slotVacant state`);
      error.code = 'STRATEGY_VACANT_SLOT_STATE_INVALID';
      error.field = 'slotVacant';
      error.reason = reason;
      throw error;
    };
    let vacancyDescriptor;
    try {
      vacancyDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'slotVacant');
    } catch (_reflectionError) {
      invalidVacancyState('reflection_failure');
    }

    let slotVacantValue;
    if (vacancyDescriptor) {
      if (!effectsHasOwnProperty(vacancyDescriptor, 'value')) {
        invalidVacancyState('own_accessor');
      }
      slotVacantValue = vacancyDescriptor.value;
    } else {
      const inherited = effectsHasInheritedOwnDescriptor(target, 'slotVacant');
      if (inherited.status === 'reflection_failure') {
        invalidVacancyState('reflection_failure');
      }
      if (inherited.present) {
        if (!inherited.descriptor
            || !effectsHasOwnProperty(inherited.descriptor, 'value')) {
          invalidVacancyState('inherited_accessor');
        }
        slotVacantValue = inherited.descriptor.value;
      }
    }

    if (slotVacantValue === true) {
      const error = new EFFECTS_ERROR_CONSTRUCTOR(`${operation} cannot target a vacant initiative slot`);
      error.code = 'STRATEGY_VACANT_SLOT_NOT_COMBATANT';
      let unitId = null;
      try {
        const idDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'id');
        if (idDescriptor && effectsHasOwnProperty(idDescriptor, 'value')) {
          const idValue = idDescriptor.value;
          if (typeof idValue === 'string') unitId = idValue;
          else if (typeof idValue === 'number' && EFFECTS_NUMBER_IS_FINITE(idValue)) {
            unitId = EFFECTS_STRING_CONSTRUCTOR(idValue);
          }
        }
      } catch (_reflectionError) {
        // A diagnostic identifier is optional; never invoke a target accessor.
      }
      error.unitId = unitId;
      throw error;
    }
  }
}

const { clamp, jsRound, clashScore, exchangeBase } = __require("src/core/combat_math.js");
const { trigger } = __require("src/core/random_triggers.js");
const { inspectShieldLedger } = __require("src/core/shield_ledger.js");

function resolveCombatClass(unit) {
  return unit && (unit.advanced_class_name || unit.advancedClassName || unit.class || unit.role) || null;
}

const ENGINE_OWNED_AEGIS_COMBATANTS = new WeakSet();
const ENGINE_OWNED_AEGIS_LEDGERS = new WeakSet();
// Only exact row objects emitted by addRain may be refreshed in place. Queue
// rows restored from snapshots or supplied by callers are staged as new rows.
const ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_ROWS = new EFFECTS_WEAKSET_CONSTRUCTOR();
// Compatibility alias for clone helpers: both names refer to the same private
// capability so an Engine preview clone and live refresh apply one trust rule.
const ENGINE_OWNED_BLACK_SKY_RAIN_ROWS = ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_ROWS;
// Queue arrays are separate capabilities: only arrays created or committed by
// this module may be treated as replaceable Engine-owned queue containers.
const ENGINE_OWNED_BLACK_SKY_RAIN_OWNERS = new EFFECTS_WEAKSET_CONSTRUCTOR();
const ENGINE_OWNED_BLACK_SKY_RAIN_QUEUES = new EFFECTS_WEAKSET_CONSTRUCTOR();
const ENGINE_OWNED_BLACK_SKY_RAIN_TICK_PLANS = new EFFECTS_WEAKMAP_CONSTRUCTOR();
const ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_SNAPSHOTS = new EFFECTS_WEAKSET_CONSTRUCTOR();
const TAUNT_SOURCES = effectsSetFromArray(['Taunt', 'Rampage Howl', 'Observed']);

function assertEngineOwnedAegisParticipant(participant, label) {
  const reject = () => {
    const error = new TypeError(label + ' must be an Engine-owned plain data combatant');
    error.code = 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED';
    throw error;
  };
  // WeakSet membership is an identity-only check: a Proxy around a valid
  // combatant is not admitted and no property/descriptor trap is invoked.
  if (!participant || typeof participant !== 'object' || EFFECTS_ARRAY_IS_ARRAY(participant)
      || !effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, participant)) reject();
  // Only after exact WeakSet membership is established may prototype identity
  // be inspected. A caller Proxy is never a member, so its getPrototypeOf trap
  // is not invoked by this trust check.
  const participantPrototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(participant);
  if (participantPrototype !== EFFECTS_OBJECT_PROTOTYPE && participantPrototype !== null) reject();

  // Constructor-owned state is expected to remain ordinary own data. Reject a
  // later accessor/prototype rewrite before direct field reads can execute any
  // caller-controlled callback during batch preparation or commit.
  const readOwnData = key => {
    const descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(participant, key);
    if (!descriptor || !effectsHasOwnProperty(descriptor, 'value')) reject();
    return descriptor.value;
  };
  const id = readOwnData('id');
  const side = readOwnData('side');
  const hp = readOwnData('hp');
  const maxHP = readOwnData('maxHP');
  const alive = readOwnData('alive');
  readOwnData('aegisProtections');
  const vacant = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(participant, 'slotVacant');
  if ((vacant && !effectsHasOwnProperty(vacant, 'value'))
      || (vacant && vacant.value === true)
      || (typeof id !== 'string' && !(typeof id === 'number' && EFFECTS_NUMBER_IS_FINITE(id)))
      || (typeof side !== 'string' && !(typeof side === 'number' && EFFECTS_NUMBER_IS_FINITE(side)))
      || typeof hp !== 'number' || !EFFECTS_NUMBER_IS_FINITE(hp)
      || typeof maxHP !== 'number' || !EFFECTS_NUMBER_IS_FINITE(maxHP) || maxHP <= 0
      || typeof alive !== 'boolean') reject();
}

function aegisEngineSnapshotHasOwn(record, key) {
  return EFFECTS_REFLECT_APPLY(EFFECTS_OBJECT_HAS_OWN_PROPERTY, record, [key]);
}

function aegisEngineSnapshotFailure(field, reason) {
  const error = new TypeError('Aegis Engine snapshot contains unsupported data at ' + field);
  error.code = 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED';
  error.field = field;
  error.reason = reason;
  throw error;
}

function cloneAegisEngineSnapshotValue(value, state, field, depth = 0, preserveNullPrototype = false) {
  const type = typeof value;
  if (value === null || type === 'undefined' || type === 'string'
      || type === 'number' || type === 'boolean' || type === 'bigint') {
    if (type === 'string') {
      if (value.length > EFFECTS_NATIVE_SNAPSHOT_MAX_STRING_LENGTH) {
        aegisEngineSnapshotFailure(field, 'string_limit_exceeded');
      }
      state.stringUnits += value.length;
      if (state.stringUnits > EFFECTS_NATIVE_SNAPSHOT_MAX_STRING_UNITS) {
        aegisEngineSnapshotFailure(field, 'string_budget_exceeded');
      }
    }
    return value;
  }
  if (type !== 'object') aegisEngineSnapshotFailure(field, 'unsupported_value_type');
  if (depth > EFFECTS_NATIVE_SNAPSHOT_MAX_DEPTH) {
    aegisEngineSnapshotFailure(field, 'nested_depth_exceeded');
  }

  state.nodes += 1;
  if (state.nodes > EFFECTS_NATIVE_SNAPSHOT_MAX_NODES) {
    aegisEngineSnapshotFailure(field, 'nested_graph_too_large');
  }
  if (EFFECTS_REFLECT_APPLY(EFFECTS_WEAKSET_HAS, state.active, [value])) {
    aegisEngineSnapshotFailure(field, 'cyclic_record');
  }

  let array;
  let prototype;
  try {
    array = EFFECTS_ARRAY_IS_ARRAY(value);
    prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(value);
  } catch (_reflectionError) {
    aegisEngineSnapshotFailure(field, 'prototype_reflection_failed');
  }
  if (!array && prototype !== null && prototype !== EFFECTS_OBJECT_PROTOTYPE) {
    let ordinaryPrototype = false;
    try {
      ordinaryPrototype = prototype
        && EFFECTS_OBJECT_GET_PROTOTYPE_OF(prototype) === null;
    } catch (_reflectionError) {
      aegisEngineSnapshotFailure(field, 'prototype_reflection_failed');
    }
    if (!ordinaryPrototype) aegisEngineSnapshotFailure(field, 'unsupported_record_type');
  }

  let ownKeys;
  try {
    ownKeys = EFFECTS_REFLECT_OWN_KEYS(value);
  } catch (_reflectionError) {
    aegisEngineSnapshotFailure(field, 'own_keys_reflection_failed');
  }
  if (ownKeys.length > EFFECTS_NATIVE_SNAPSHOT_MAX_MEMBERS + (array ? 1 : 0)) {
    aegisEngineSnapshotFailure(field, 'too_many_members');
  }

  let output;
  let arrayLength = null;
  if (array) {
    let lengthDescriptor;
    try {
      lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
    } catch (_reflectionError) {
      aegisEngineSnapshotFailure(field, 'array_length_reflection_failed');
    }
    if (!lengthDescriptor || !aegisEngineSnapshotHasOwn(lengthDescriptor, 'value')
        || !EFFECTS_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
        || lengthDescriptor.value < 0
        || lengthDescriptor.value > EFFECTS_NATIVE_SNAPSHOT_MAX_ARRAY_LENGTH) {
      aegisEngineSnapshotFailure(field, 'array_length_invalid');
    }
    arrayLength = lengthDescriptor.value;
    output = new EFFECTS_ARRAY_CONSTRUCTOR(arrayLength);
  } else {
    // structuredClone normalizes plain and cross-realm data records to an
    // ordinary record. Every member below is read from its own data descriptor.
    output = EFFECTS_OBJECT_CREATE(
      preserveNullPrototype && prototype === null ? null : EFFECTS_OBJECT_PROTOTYPE
    );
  }

  EFFECTS_REFLECT_APPLY(EFFECTS_WEAKSET_ADD, state.active, [value]);
  try {
    if (array) {
      // Structured cloning preserves the exact length, including interior and
      // trailing holes. Define each present index as an own data property so an
      // inherited page Array.prototype numeric setter cannot intercept it.
      for (let index = 0; index < arrayLength; index += 1) {
        let descriptor;
        try {
          descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, String(index));
        } catch (_reflectionError) {
          aegisEngineSnapshotFailure(field + '[' + String(index) + ']', 'descriptor_reflection_failed');
        }
        if (!descriptor) continue;
        if (!aegisEngineSnapshotHasOwn(descriptor, 'value')) {
          aegisEngineSnapshotFailure(field + '[' + String(index) + ']', 'accessor');
        }
        const nested = cloneAegisEngineSnapshotValue(
          descriptor.value, state, field + '[' + String(index) + ']', depth + 1,
          preserveNullPrototype
        );
        effectsWriteArrayIndex(output, index, nested);
      }
      for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
        const key = ownKeys[keyIndex];
        if (key === 'length') continue;
        let descriptor;
        try {
          descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
        } catch (_reflectionError) {
          aegisEngineSnapshotFailure(field, 'descriptor_reflection_failed');
        }
        if (!descriptor) aegisEngineSnapshotFailure(field, 'descriptor_missing');
        if (typeof key !== 'string') {
          if (descriptor.enumerable) aegisEngineSnapshotFailure(field, 'symbol_member');
          continue;
        }
        const numericIndex = key === '0' ? 0 : Number(key);
        const isIndex = EFFECTS_NUMBER_IS_SAFE_INTEGER(numericIndex)
          && numericIndex >= 0 && numericIndex < arrayLength
          && String(numericIndex) === key;
        if (!isIndex && descriptor.enumerable) {
          aegisEngineSnapshotFailure(field + '.' + key, 'array_extra_member');
        }
        if (isIndex) {
          if (key.length > EFFECTS_NATIVE_SNAPSHOT_MAX_KEY_LENGTH) {
            aegisEngineSnapshotFailure(field, 'member_key_too_long');
          }
          state.stringUnits += key.length;
          if (state.stringUnits > EFFECTS_NATIVE_SNAPSHOT_MAX_STRING_UNITS) {
            aegisEngineSnapshotFailure(field, 'string_budget_exceeded');
          }
        }
      }
      EFFECTS_OBJECT_DEFINE_PROPERTY(output, 'length', {
        value: arrayLength, writable: true, enumerable: false, configurable: false
      });
    } else {
      for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
        const key = ownKeys[keyIndex];
        let descriptor;
        try {
          descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
        } catch (_reflectionError) {
          aegisEngineSnapshotFailure(field, 'descriptor_reflection_failed');
        }
        if (!descriptor) aegisEngineSnapshotFailure(field, 'descriptor_missing');
        if (typeof key !== 'string') {
          if (descriptor.enumerable) aegisEngineSnapshotFailure(field, 'symbol_member');
          continue;
        }
        if (!descriptor.enumerable) continue;
        if (key.length > EFFECTS_NATIVE_SNAPSHOT_MAX_KEY_LENGTH) {
          aegisEngineSnapshotFailure(field, 'member_key_too_long');
        }
        state.stringUnits += key.length;
        if (state.stringUnits > EFFECTS_NATIVE_SNAPSHOT_MAX_STRING_UNITS) {
          aegisEngineSnapshotFailure(field, 'string_budget_exceeded');
        }
        if (!aegisEngineSnapshotHasOwn(descriptor, 'value')) {
          aegisEngineSnapshotFailure(field + '.' + key, 'accessor');
        }
        const nested = cloneAegisEngineSnapshotValue(
          descriptor.value, state, field + '.' + key, depth + 1,
          preserveNullPrototype
        );
        EFFECTS_OBJECT_DEFINE_PROPERTY(output, key, {
          value: nested, writable: true, enumerable: true, configurable: true
        });
      }
    }
  } finally {
    EFFECTS_REFLECT_APPLY(EFFECTS_WEAKSET_DELETE, state.active, [value]);
  }
  return output;
}

function cloneEngineOwnedCombatantSnapshot(value, normalizeMissingAegisLedger, preserveNullPrototype = false) {
  // Native supplies a source-bounded own-data graph. Re-clone that graph with
  // own indexed writes rather than structuredClone, whose internal Array
  // reconstruction can dispatch through a page-installed numeric setter.
  const cloned = cloneAegisEngineSnapshotValue(value, {
    active: new EFFECTS_WEAKSET_CONSTRUCTOR(), nodes: 0, stringUnits: 0
  }, 'engineCombatantSnapshot', 0, preserveNullPrototype);
  const isArray = EFFECTS_ARRAY_IS_ARRAY(cloned);
  let participants;
  if (isArray) {
    participants = cloned;
  } else {
    participants = new EFFECTS_ARRAY_CONSTRUCTOR(1);
    effectsWriteArrayIndex(participants, 0, cloned);
  }
  if (participants.length < 1) {
    throw new TypeError('Engine combatant snapshot must contain combatant records');
  }
  for (let index = 0; index < participants.length; index += 1) {
    const participantSlot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(participants, String(index));
    if (!participantSlot || !aegisEngineSnapshotHasOwn(participantSlot, 'value')) {
      aegisEngineSnapshotFailure('engineCombatantSnapshot[' + String(index) + ']', 'participant_slot_invalid');
    }
    const participant = participantSlot.value;
    if (!participant || typeof participant !== 'object' || EFFECTS_ARRAY_IS_ARRAY(participant)) {
      throw new TypeError('Engine combatant snapshot must contain combatant records');
    }
    const ledgerDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
      participant, 'aegisProtections'
    );
    if (ledgerDescriptor && !aegisEngineSnapshotHasOwn(ledgerDescriptor, 'value')) {
      throw new TypeError('Engine combatant snapshot ledger must be an own data property');
    }
    if (ledgerDescriptor || normalizeMissingAegisLedger) {
      // The Aegis-specific entry point retains its established behavior of
      // normalizing an omitted ledger to an explicit empty Engine-owned one.
      // A general Native snapshot instead preserves source absence while still
      // branding the privately detached combatant identity for Effects' own
      // status readers (including legacy boolean-only Poison observations).
      const sourceLedger = ledgerDescriptor ? ledgerDescriptor.value
        : new EFFECTS_ARRAY_CONSTRUCTOR(0);
      EFFECTS_OBJECT_DEFINE_PROPERTY(participant, 'aegisProtections', {
        value: createEngineOwnedAegisProtectionLedger(sourceLedger),
        writable: true, enumerable: true, configurable: true
      });
    }
    effectsWeakSetAdd(ENGINE_OWNED_AEGIS_COMBATANTS, participant);
    if (ledgerDescriptor || normalizeMissingAegisLedger) {
      assertEngineOwnedAegisParticipant(participant, 'Engine-owned Aegis participant');
    }
  }
  return cloned;
}

function cloneAegisEngineOwnedCombatants(value) {
  return cloneEngineOwnedCombatantSnapshot(value, true);
}

function cloneNativeSnapshotCombatants(value) {
  return cloneEngineOwnedCombatantSnapshot(value, false, true);
}

// Engine preview graphs sometimes need to retain a legacy-only status
// observation (for example a boolean Poison flag without a DOT clock).
// Preserve the private ownership marker only for exact source identities that
// already belong to this Engine module. A Proxy wrapper or caller-created
// record never inherits that trust merely because it is included in a roster.
function cloneCombatantsWithExistingOwnership(value, requireOwnedParticipant) {
  let isArray;
  try {
    isArray = EFFECTS_ARRAY_IS_ARRAY(value);
  } catch (_reflectionError) {
    return null;
  }
  const sourceParticipants = new EFFECTS_ARRAY_CONSTRUCTOR(0);
  const cloneInput = (() => {
    if (!isArray) {
      effectsWriteArrayIndex(sourceParticipants, 0, value);
      return value;
    }
    let lengthDescriptor;
    try {
      lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
    } catch (_reflectionError) {
      return null;
    }
    if (!lengthDescriptor || !aegisEngineSnapshotHasOwn(lengthDescriptor, 'value')
        || !EFFECTS_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
        || lengthDescriptor.value < 1
        || lengthDescriptor.value > EFFECTS_NATIVE_SNAPSHOT_MAX_NODES) return null;
    const capturedRoster = new EFFECTS_ARRAY_CONSTRUCTOR(lengthDescriptor.value);
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      let slot;
      try {
        slot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, String(index));
      } catch (_reflectionError) {
        return null;
      }
      if (!slot || !aegisEngineSnapshotHasOwn(slot, 'value')) return null;
      effectsWriteArrayIndex(sourceParticipants, index, slot.value);
      effectsWriteArrayIndex(capturedRoster, index, slot.value);
    }
    return capturedRoster;
  })();
  if (cloneInput === null) return null;
  const ownership = new EFFECTS_ARRAY_CONSTRUCTOR(sourceParticipants.length);
  const ledgerOwnership = new EFFECTS_ARRAY_CONSTRUCTOR(sourceParticipants.length);
  const rainQueueOwnership = new EFFECTS_ARRAY_CONSTRUCTOR(sourceParticipants.length);
  let hasOwnedParticipant = false;
  for (let index = 0; index < sourceParticipants.length; index += 1) {
    const sourceSlot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(sourceParticipants, String(index));
    if (!sourceSlot || !aegisEngineSnapshotHasOwn(sourceSlot, 'value')) return null;
    const participant = sourceSlot.value;
    let participantIsArray;
    try {
      participantIsArray = EFFECTS_ARRAY_IS_ARRAY(participant);
    } catch (_reflectionError) {
      return null;
    }
    if (!participant || typeof participant !== 'object' || participantIsArray) return null;
    const owned = effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, participant);
    effectsWriteArrayIndex(ownership, index, owned);
    let ownedLedger = false;
    if (owned) {
      // Combatant identity and Aegis-ledger identity are separate capabilities.
      // Carry the ledger marker only when the exact source ledger is already
      // Engine-owned; cloning must not launder a caller replacement into trust.
      let ledgerDescriptor;
      try {
        ledgerDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          participant, 'aegisProtections'
        );
      } catch (_reflectionError) {
        return null;
      }
      ownedLedger = !!(ledgerDescriptor
        && aegisEngineSnapshotHasOwn(ledgerDescriptor, 'value')
        && ledgerDescriptor.value != null
        && effectsWeakSetHas(ENGINE_OWNED_AEGIS_LEDGERS, ledgerDescriptor.value));
    }
    effectsWriteArrayIndex(ledgerOwnership, index, ownedLedger);
    let ownedRainQueue = null;
    if (owned) {
      let rainQueueDescriptor;
      try {
        rainQueueDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          participant, 'blackSkyRainQueue'
        );
      } catch (_reflectionError) {
        return null;
      }
      if (rainQueueDescriptor && aegisEngineSnapshotHasOwn(rainQueueDescriptor, 'value')
          && rainQueueDescriptor.value != null
          && EFFECTS_ARRAY_IS_ARRAY(rainQueueDescriptor.value)
          && effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUES, rainQueueDescriptor.value)) {
        const sourceQueue = rainQueueDescriptor.value;
        let queueLengthDescriptor;
        try {
          queueLengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(sourceQueue, 'length');
        } catch (_reflectionError) {
          return null;
        }
        if (!queueLengthDescriptor || !aegisEngineSnapshotHasOwn(queueLengthDescriptor, 'value')
            || !EFFECTS_NUMBER_IS_SAFE_INTEGER(queueLengthDescriptor.value)
            || queueLengthDescriptor.value < 0
            || queueLengthDescriptor.value > EFFECTS_NATIVE_SNAPSHOT_MAX_ARRAY_LENGTH) return null;
        const rowFlags = new EFFECTS_ARRAY_CONSTRUCTOR(queueLengthDescriptor.value);
        for (let rowIndex = 0; rowIndex < queueLengthDescriptor.value; rowIndex += 1) {
          let rowSlot;
          try {
            rowSlot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(sourceQueue, String(rowIndex));
          } catch (_reflectionError) {
            return null;
          }
          if (!rowSlot || !aegisEngineSnapshotHasOwn(rowSlot, 'value')) return null;
          effectsWriteArrayIndex(rowFlags, rowIndex,
            !!(rowSlot.value && typeof rowSlot.value === 'object'
              && effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_ROWS, rowSlot.value)));
        }
        ownedRainQueue = {
          ownerOwned: effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_OWNERS, participant),
          queueOwned: true,
          rowFlags
        };
      }
    }
    effectsWriteArrayIndex(rainQueueOwnership, index, ownedRainQueue);
    if (owned) hasOwnedParticipant = true;
  }
  if (requireOwnedParticipant && !hasOwnedParticipant) return null;
  let cloned;
  try {
    cloned = cloneAegisEngineSnapshotValue(cloneInput, {
      active: new EFFECTS_WEAKSET_CONSTRUCTOR(), nodes: 0, stringUnits: 0
    }, 'enginePreviewCombatants', 0, true);
  } catch (_snapshotError) {
    // Ownership preservation is an optimization for fully valid private
    // snapshots, not a reason to bypass the existing descriptor sanitizer.
    // Unsupported/accessor-bearing preview state falls back to the Engine's
    // established safe-copy path, which drops private ownership.
    return null;
  }
  const clonedParticipants = EFFECTS_ARRAY_IS_ARRAY(cloned)
    ? cloned : new EFFECTS_ARRAY_CONSTRUCTOR(1);
  if (!EFFECTS_ARRAY_IS_ARRAY(cloned)) effectsWriteArrayIndex(clonedParticipants, 0, cloned);
  if (clonedParticipants.length !== ownership.length) {
    throw new TypeError('Engine preview snapshot participant identity changed');
  }
  for (let index = 0; index < clonedParticipants.length; index += 1) {
    const clonedSlot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(clonedParticipants, String(index));
    if (!clonedSlot || !aegisEngineSnapshotHasOwn(clonedSlot, 'value')) {
      throw new TypeError('Engine preview snapshot participant is not an own data entry');
    }
    const participant = clonedSlot.value;
    if (!participant || typeof participant !== 'object' || EFFECTS_ARRAY_IS_ARRAY(participant)) {
      throw new TypeError('Engine preview snapshot must contain combatant records');
    }
    const ownershipSlot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(ownership, String(index));
    if (ownershipSlot?.value === true) {
      effectsWeakSetAdd(ENGINE_OWNED_AEGIS_COMBATANTS, participant);
      const ledgerOwnershipSlot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        ledgerOwnership, String(index)
      );
      if (ledgerOwnershipSlot?.value === true) {
        const clonedLedgerDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          participant, 'aegisProtections'
        );
        if (!clonedLedgerDescriptor || !aegisEngineSnapshotHasOwn(
          clonedLedgerDescriptor, 'value'
        ) || !EFFECTS_ARRAY_IS_ARRAY(clonedLedgerDescriptor.value)) {
          aegisEngineSnapshotFailure(
            'enginePreviewCombatants[' + String(index) + '].aegisProtections',
            'owned_ledger_snapshot_invalid'
          );
        }
        EFFECTS_OBJECT_DEFINE_PROPERTY(participant, 'aegisProtections', {
          value: createEngineOwnedAegisProtectionLedger(clonedLedgerDescriptor.value),
          writable: clonedLedgerDescriptor.writable,
          enumerable: clonedLedgerDescriptor.enumerable,
          configurable: clonedLedgerDescriptor.configurable
        });
      }
      const rainOwnershipSlot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        rainQueueOwnership, String(index)
      );
      const rainOwnership = rainOwnershipSlot?.value;
      if (rainOwnership?.queueOwned === true) {
        const clonedQueueDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          participant, 'blackSkyRainQueue'
        );
        const clonedQueue = clonedQueueDescriptor && aegisEngineSnapshotHasOwn(
          clonedQueueDescriptor, 'value'
        ) ? clonedQueueDescriptor.value : null;
        if (!EFFECTS_ARRAY_IS_ARRAY(clonedQueue)
            || clonedQueue.length !== rainOwnership.rowFlags.length) {
          aegisEngineSnapshotFailure(
            'enginePreviewCombatants[' + String(index) + '].blackSkyRainQueue',
            'owned_rain_queue_snapshot_invalid'
          );
        }
        effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUES, clonedQueue);
        if (rainOwnership.ownerOwned === true) {
          effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_OWNERS, participant);
        }
        for (let rowIndex = 0; rowIndex < rainOwnership.rowFlags.length; rowIndex += 1) {
          const rowFlagSlot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
            rainOwnership.rowFlags, String(rowIndex)
          );
          if (rowFlagSlot?.value !== true) continue;
          const clonedRowSlot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
            clonedQueue, String(rowIndex)
          );
          if (!clonedRowSlot || !aegisEngineSnapshotHasOwn(clonedRowSlot, 'value')
              || !clonedRowSlot.value || typeof clonedRowSlot.value !== 'object') {
            aegisEngineSnapshotFailure(
              'enginePreviewCombatants[' + String(index) + '].blackSkyRainQueue[' + String(rowIndex) + ']',
              'owned_rain_row_snapshot_invalid'
            );
          }
          effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_ROWS, clonedRowSlot.value);
        }
      }
    }
  }
  return cloned;
}
function cloneCombatantsPreservingExistingOwnership(value) {
  return cloneCombatantsWithExistingOwnership(value, true);
}

// Snapshot the combatant graph before feature-knownness checks and the
// strategic Engine inspect it. The snapshot is bounded and own-data-only,
// and carries private Effects capabilities only for exact source combatants
// already issued by this module. Caller-owned rows are detached but never
// branded as Engine-owned.
function snapshotInheritedPolicyFields(prototype, field) {
  const fields = [];
  const visited = new EFFECTS_WEAKSET_CONSTRUCTOR();
  let current = prototype;
  let basePrototype = null;
  for (let depth = 0; current !== null; depth += 1) {
    if (current === EFFECTS_OBJECT_PROTOTYPE) {
      basePrototype = EFFECTS_OBJECT_PROTOTYPE;
      break;
    }
    if (depth >= 64 || effectsWeakSetHas(visited, current)) {
      aegisEngineSnapshotFailure(field, 'prototype_chain_unbounded');
    }
    effectsWeakSetAdd(visited, current);
    let keys;
    try {
      keys = EFFECTS_REFLECT_OWN_KEYS(current);
    } catch (_reflectionError) {
      aegisEngineSnapshotFailure(field, 'prototype_reflection_failed');
    }
    if (keys.length > EFFECTS_NATIVE_SNAPSHOT_MAX_MEMBERS) {
      aegisEngineSnapshotFailure(field, 'too_many_prototype_members');
    }
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      let descriptor;
      try {
        descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(current, key);
      } catch (_reflectionError) {
        aegisEngineSnapshotFailure(field, 'prototype_reflection_failed');
      }
      if (!descriptor) aegisEngineSnapshotFailure(field, 'prototype_descriptor_missing');
      let alreadyCaptured = false;
      for (let previousIndex = 0; previousIndex < fields.length; previousIndex += 1) {
        if (fields[previousIndex] === key) {
          alreadyCaptured = true;
          break;
        }
      }
      if (!alreadyCaptured) effectsWriteArrayIndex(fields, fields.length, key);
    }
    try {
      current = EFFECTS_OBJECT_GET_PROTOTYPE_OF(current);
    } catch (_reflectionError) {
      aegisEngineSnapshotFailure(field, 'prototype_reflection_failed');
    }
  }
  if (fields.length > EFFECTS_NATIVE_SNAPSHOT_MAX_MEMBERS) {
    aegisEngineSnapshotFailure(field, 'too_many_prototype_members');
  }
  return { fields, basePrototype };
}

function snapshotCombatantInheritedFieldNames(value, field) {
  let current;
  try {
    current = EFFECTS_OBJECT_GET_PROTOTYPE_OF(value);
  } catch (_reflectionError) {
    aegisEngineSnapshotFailure(field, 'row_prototype_reflection_failed');
  }
  const visited = [];
  const names = [];
  for (let depth = 0; current !== null; depth += 1) {
    if (depth >= 32) aegisEngineSnapshotFailure(field, 'row_prototype_depth_exceeded');
    for (let index = 0; index < visited.length; index += 1) {
      if (visited[index] === current) aegisEngineSnapshotFailure(field, 'row_prototype_cycle');
    }
    visited[visited.length] = current;
    let keys;
    try {
      keys = EFFECTS_REFLECT_OWN_KEYS(current);
    } catch (_reflectionError) {
      aegisEngineSnapshotFailure(field, 'row_prototype_keys_reflection_failed');
    }
    if (!keys || keys.length > EFFECTS_NATIVE_SNAPSHOT_MAX_MEMBERS) {
      aegisEngineSnapshotFailure(field, 'row_prototype_too_many_members');
    }
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      let descriptor;
      try {
        descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(current, key);
      } catch (_reflectionError) {
        aegisEngineSnapshotFailure(field, 'row_prototype_descriptor_reflection_failed');
      }
      if (!descriptor) aegisEngineSnapshotFailure(field, 'row_prototype_descriptor_missing');
      if (typeof key !== 'string') continue;
      let seen = false;
      for (let nameIndex = 0; nameIndex < names.length; nameIndex += 1) {
        if (names[nameIndex] === key) {
          seen = true;
          break;
        }
      }
      if (!seen) names[names.length] = key;
    }
    try {
      current = EFFECTS_OBJECT_GET_PROTOTYPE_OF(current);
    } catch (_reflectionError) {
      aegisEngineSnapshotFailure(field, 'row_prototype_reflection_failed');
    }
  }
  return names;
}

function snapshotCombatantRowForPolicy(value, field, cloneState) {
  let isArray;
  let keys;
  try {
    isArray = EFFECTS_ARRAY_IS_ARRAY(value);
    keys = EFFECTS_REFLECT_OWN_KEYS(value);
  } catch (_reflectionError) {
    aegisEngineSnapshotFailure(field, 'row_reflection_failed');
  }
  if (!value || typeof value !== 'object' || isArray) {
    aegisEngineSnapshotFailure(field, 'row_shape_invalid');
  }
  if (!keys || keys.length > EFFECTS_NATIVE_SNAPSHOT_MAX_MEMBERS) {
    aegisEngineSnapshotFailure(field, 'too_many_members');
  }

  const inheritedFields = snapshotCombatantInheritedFieldNames(value, field);
  const record = EFFECTS_OBJECT_CREATE(EFFECTS_OBJECT_PROTOTYPE);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
    } catch (_reflectionError) {
      aegisEngineSnapshotFailure(field, 'row_descriptor_reflection_failed');
    }
    if (!descriptor) aegisEngineSnapshotFailure(field, 'row_descriptor_missing');
    if (typeof key !== 'string') {
      if (descriptor.enumerable) aegisEngineSnapshotFailure(field, 'symbol_member');
      continue;
    }
    if (key.length > EFFECTS_NATIVE_SNAPSHOT_MAX_KEY_LENGTH) {
      aegisEngineSnapshotFailure(field, 'member_key_too_long');
    }
    if (!aegisEngineSnapshotHasOwn(descriptor, 'value')) {
      EFFECTS_OBJECT_DEFINE_PROPERTY(record, key, {
        get: policySnapshotAccessorSentinel,
        set: policySnapshotAccessorSentinel,
        enumerable: descriptor.enumerable === true,
        configurable: true
      });
      continue;
    }
    const nested = cloneAegisEngineSnapshotValue(
      descriptor.value, cloneState, field + '.' + key, 1, true
    );
    EFFECTS_OBJECT_DEFINE_PROPERTY(record, key, {
      value: nested,
      writable: true,
      enumerable: descriptor.enumerable === true,
      configurable: true
    });
  }
  return { record, inheritedFields };
}

function policySnapshotAccessorSentinel() {
  throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'A caller-owned combatant accessor cannot be read from a detached Engine snapshot'
  );
}

function snapshotCombatantsPreservingExistingOwnership(value) {
  let isArray;
  try {
    isArray = EFFECTS_ARRAY_IS_ARRAY(value);
  } catch (_reflectionError) {
    return null;
  }
  if (!isArray) return null;
  let lengthDescriptor;
  try {
    lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
  } catch (_reflectionError) {
    return null;
  }
  const length = lengthDescriptor && aegisEngineSnapshotHasOwn(lengthDescriptor, 'value')
    ? lengthDescriptor.value : null;
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(length) || length < 1
      || length > EFFECTS_NATIVE_SNAPSHOT_MAX_NODES) return null;

  const snapshot = new EFFECTS_ARRAY_CONSTRUCTOR(length);
  const inheritedFields = new EFFECTS_ARRAY_CONSTRUCTOR(length);
  const ownedRows = [];
  const ownedIndices = [];
  const cloneState = {
    active: new EFFECTS_WEAKSET_CONSTRUCTOR(),
    nodes: 0,
    stringUnits: 0
  };
  for (let index = 0; index < length; index += 1) {
    let slot;
    try {
      slot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, EFFECTS_STRING_CONSTRUCTOR(index));
    } catch (_reflectionError) {
      return null;
    }
    if (!slot || !aegisEngineSnapshotHasOwn(slot, 'value')) return null;
    const row = slot.value;
    if (row && typeof row === 'object'
        && effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, row)) {
      ownedRows[ownedRows.length] = row;
      ownedIndices[ownedIndices.length] = index;
      inheritedFields[index] = [];
      continue;
    }
    let rowSnapshot;
    try {
      rowSnapshot = snapshotCombatantRowForPolicy(
        row, 'enginePolicyCombatants[' + EFFECTS_STRING_CONSTRUCTOR(index) + ']', cloneState
      );
    } catch (_snapshotError) {
      return null;
    }
    effectsWriteArrayIndex(snapshot, index, rowSnapshot.record);
    effectsWriteArrayIndex(inheritedFields, index, rowSnapshot.inheritedFields);
  }

  if (ownedRows.length > 0) {
    const ownedSnapshot = cloneCombatantsWithExistingOwnership(ownedRows, true);
    if (!ownedSnapshot) return null;
    for (let index = 0; index < ownedIndices.length; index += 1) {
      const clonedRow = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(ownedSnapshot, EFFECTS_STRING_CONSTRUCTOR(index));
      if (!clonedRow || !aegisEngineSnapshotHasOwn(clonedRow, 'value')) return null;
      effectsWriteArrayIndex(snapshot, ownedIndices[index], clonedRow.value);
    }
  }
  return { combatants: snapshot, inheritedFields };
}

const TAUNT_STATUS_FIELDS = Object.freeze([
  'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource'
]);

function tauntStatusFailure(field, reason, message) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    message || 'Taunt state requires an own writable data tuple and a consistent owner-turn clock'
  );
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGY_TAUNT_STATE_INVALID', writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
    value: field, writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
    value: reason, writable: true, enumerable: true, configurable: true
  });
  throw error;
}

function sameTauntOwnDataDescriptor(actual, expected) {
  return !!actual && !!expected
    && effectsHasOwnProperty(actual, 'value')
    && effectsHasOwnProperty(expected, 'value')
    && EFFECTS_OBJECT_IS(actual.value, expected.value)
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable;
}

/**
 * Commit one Taunt tuple transition only when every requested own-data
 * descriptor is observed exactly as planned. Proxy traps may acknowledge a
 * no-op write or mutate a sibling field, so the complete tuple is checked
 * after each setter and again after the whole write set. Failure restores and
 * rechecks every original descriptor after all rollback traps have returned.
 */
function writeTauntStatusFields(unit, updates, status) {
  const expected = EFFECTS_OBJECT_CREATE(null);
  let updateCount = 0;
  for (let fieldIndex = 0; fieldIndex < TAUNT_STATUS_FIELDS.length; fieldIndex += 1) {
    const field = TAUNT_STATUS_FIELDS[fieldIndex];
    const before = status.descriptors[field];
    if (effectsHasOwnProperty(updates, field)) {
      if (before.writable !== true) {
        tauntStatusFailure(field, 'not_writable',
          'Taunt ' + field + ' must be writable for this owner-turn transition');
      }
      expected[field] = { ...before, value: updates[field] };
      updateCount += 1;
    } else {
      expected[field] = before;
    }
  }
  if (updateCount === 0) return;

  let failureField = null;
  let failureReason = 'write_failure';
  const markFailure = (field, reason) => {
    if (failureField === null) {
      failureField = field;
      failureReason = reason;
    }
  };
  const readDescriptor = field => {
    try {
      return EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
    } catch (_reflectionError) {
      markFailure(field, 'reflection_failure');
      return null;
    }
  };
  const matchesDescriptor = (field, descriptor) => {
    const actual = readDescriptor(field);
    if (!sameTauntOwnDataDescriptor(actual, descriptor)) {
      if (failureReason !== 'reflection_failure') markFailure(field, 'write_failure');
      return false;
    }
    return true;
  };
  const rollbackAndFail = () => {
    let rollbackFailureField = null;
    for (let fieldIndex = TAUNT_STATUS_FIELDS.length - 1; fieldIndex >= 0; fieldIndex -= 1) {
      const field = TAUNT_STATUS_FIELDS[fieldIndex];
      try {
        // The Proxy's Boolean acknowledgement is not authoritative; the full
        // descriptor postcondition below decides whether restoration succeeded.
        EFFECTS_REFLECT_DEFINE_PROPERTY(unit, field, status.descriptors[field]);
      } catch (_rollbackError) {
        // Verify after every restoration trap has had its opportunity to run.
      }
    }
    for (let pass = 0; pass < 2; pass += 1) {
      for (let fieldIndex = 0; fieldIndex < TAUNT_STATUS_FIELDS.length; fieldIndex += 1) {
        const field = TAUNT_STATUS_FIELDS[fieldIndex];
        let actual;
        try {
          actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
        } catch (_reflectionError) {
          if (rollbackFailureField === null) rollbackFailureField = field;
          continue;
        }
        if (!sameTauntOwnDataDescriptor(actual, status.descriptors[field])
            && rollbackFailureField === null) {
          rollbackFailureField = field;
        }
      }
    }
    if (rollbackFailureField !== null) {
      tauntStatusFailure(rollbackFailureField, 'rollback_failure',
        'Taunt ' + (failureField || 'state') + ' write failed and rollback of '
          + rollbackFailureField + ' failed');
    }
    tauntStatusFailure(failureField || TAUNT_STATUS_FIELDS[0], failureReason,
      'Taunt ' + (failureField || 'state') + ' transition failed');
  };

  // A descriptor trap can re-enter and mutate a field already read. Check the
  // complete source tuple twice before allowing the first state write.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let fieldIndex = 0; fieldIndex < TAUNT_STATUS_FIELDS.length; fieldIndex += 1) {
      const field = TAUNT_STATUS_FIELDS[fieldIndex];
      if (!matchesDescriptor(field, status.descriptors[field])) {
        if (failureReason !== 'reflection_failure') failureReason = 'destination_changed_after_preflight';
        rollbackAndFail();
      }
    }
  }

  for (let fieldIndex = 0; fieldIndex < TAUNT_STATUS_FIELDS.length; fieldIndex += 1) {
    const field = TAUNT_STATUS_FIELDS[fieldIndex];
    if (!effectsHasOwnProperty(updates, field)) continue;
    let accepted = false;
    try {
      accepted = EFFECTS_REFLECT_SET(unit, field, updates[field]);
    } catch (_writeError) {
      markFailure(field, 'write_failure');
      rollbackAndFail();
    }
    if (!accepted) {
      markFailure(field, 'write_failure');
      rollbackAndFail();
    }
    if (!matchesDescriptor(field, expected[field])) {
      rollbackAndFail();
    }
  }

  // A later setter or descriptor trap can invalidate a sibling after its
  // local check. The whole desired tuple must survive two complete scans.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let fieldIndex = 0; fieldIndex < TAUNT_STATUS_FIELDS.length; fieldIndex += 1) {
      const field = TAUNT_STATUS_FIELDS[fieldIndex];
      if (!matchesDescriptor(field, expected[field])) rollbackAndFail();
    }
  }
}

function inspectTauntState(unit, label = 'combatant') {
  const descriptors = EFFECTS_OBJECT_CREATE(null);
  function readOwnData(field) {
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
    } catch (_reflectionError) {
      tauntStatusFailure(field, 'reflection_failure',
        label + '.' + field + ' descriptor inspection failed');
    }
    if (!descriptor) {
      tauntStatusFailure(field, 'missing_own_data',
        label + '.' + field + ' must be an explicit own data property');
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      tauntStatusFailure(field, 'accessor',
        label + '.' + field + ' must be an own data property');
    }
    if (descriptor.enumerable !== true) {
      tauntStatusFailure(field, 'non_enumerable',
        label + '.' + field + ' must be an enumerable own data property');
    }
    descriptors[field] = descriptor;
    return descriptor.value;
  }

  if (!unit || (typeof unit !== 'object' && typeof unit !== 'function')) {
    tauntStatusFailure('tauntTurnsRemaining', 'invalid_unit',
      label + ' must be a combatant record');
  }
  const turns = readOwnData('tauntTurnsRemaining');
  const skip = readOwnData('tauntSkipNextOwnerEnd');
  const source = readOwnData('tauntSource');
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0 || turns > 2) {
    tauntStatusFailure('tauntTurnsRemaining', 'invalid_value',
      label + '.tauntTurnsRemaining must be an integer from 0 through 2');
  }
  if (typeof skip !== 'boolean') {
    tauntStatusFailure('tauntSkipNextOwnerEnd', 'invalid_value',
      label + '.tauntSkipNextOwnerEnd must be boolean');
  }
  if (source !== null && source !== 'Taunt' && source !== 'Rampage Howl' && source !== 'Observed') {
    tauntStatusFailure('tauntSource', 'invalid_value',
      label + '.tauntSource is unsupported');
  }
  if (turns === 0 && (skip || source !== null)) {
    tauntStatusFailure('tauntTurnsRemaining', 'inconsistent_state',
      label + ' has stale Taunt source/clock state after expiry');
  }
  return { turns, skip, source, descriptors };
}
function validateTauntState(unit, label = 'combatant') {
  const state = inspectTauntState(unit, label);
  // Preserve the public validation contract; descriptors remain private to
  // Engine transitions and are never exposed as model/runtime state.
  return { turns: state.turns, skip: state.skip, source: state.source };
}
function inspectTauntRecipientId(unit) {
  let descriptor;
  let inheritedProperty = false;
  try {
    descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'id');
  } catch (_reflectionError) {
    tauntStatusFailure('id', 'reflection_failure',
      'combatant.id descriptor inspection failed before Taunt application');
  }
  if (!descriptor) {
    const inherited = effectsHasInheritedOwnDescriptor(unit, 'id');
    if (inherited.status === 'reflection_failure') {
      tauntStatusFailure('id', 'reflection_failure',
        'combatant.id prototype descriptor inspection failed before Taunt application');
    }
    if (inherited.present) {
      descriptor = inherited.descriptor;
      inheritedProperty = true;
    }
  }
  if (!descriptor) {
    tauntStatusFailure('id', 'missing_data',
      'combatant.id must be a data property before Taunt application');
  }
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    tauntStatusFailure('id', inheritedProperty ? 'inherited_accessor' : 'accessor',
      'combatant.id must be a data property before Taunt application');
  }
  const value = descriptor.value;
  if (typeof value !== 'string' && !(typeof value === 'number' && EFFECTS_NUMBER_IS_FINITE(value))) {
    tauntStatusFailure('id', 'invalid_value',
      'combatant.id must be a string or finite number before Taunt application');
  }
  // Convert the captured primitive before any Taunt tuple write. The result
  // must not reread a Proxy [[Get]] or consult a page-replaced String global
  // after the status transaction has committed.
  return EFFECTS_STRING_CONSTRUCTOR(value);
}
function inspectTauntOption(options, field, defaultValue) {
  const fail = reason => {
    const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'Taunt option ' + field + ' must be a data property'
    );
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
      value: 'STRATEGY_TAUNT_OPTIONS_INVALID', writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
      value: field, writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
      value: reason, writable: true, enumerable: true, configurable: true
    });
    throw error;
  };
  let descriptor;
  try {
    descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(options, field);
  } catch (_reflectionError) {
    fail('reflection_failure');
  }
  if (descriptor) {
    if (!effectsHasOwnProperty(descriptor, 'value')) fail('own_accessor');
    return descriptor.value;
  }
  const inherited = effectsHasInheritedOwnDescriptor(options, field);
  if (inherited.status === 'reflection_failure') fail('reflection_failure');
  if (inherited.present) {
    if (!inherited.descriptor || !effectsHasOwnProperty(inherited.descriptor, 'value')) {
      fail('inherited_accessor');
    }
    return inherited.descriptor.value;
  }
  return defaultValue;
}

function applyTaunt(unit, options = {}) {
  assertRealCombatantTarget(unit, 'Taunt');
  if (!unit || typeof unit !== 'object' || EFFECTS_ARRAY_IS_ARRAY(unit)) {
    throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Taunt requires a combatant object');
  }
  // The target preflight may execute a caller Proxy descriptor trap. Read the
  // options only afterward and only through own/inherited data descriptors.
  if (options === null) {
    throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Taunt options must be an object');
  }
  const optionRecord = EFFECTS_OBJECT_CONSTRUCTOR(options);
  const source = inspectTauntOption(optionRecord, 'source', 'Taunt');
  const turns = inspectTauntOption(optionRecord, 'turns', 1);
  if (source !== 'Taunt' && source !== 'Rampage Howl') {
    throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Taunt source must be Taunt or Rampage Howl');
  }
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 1 || turns > 2) {
    throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Taunt duration must be one or two owner actions');
  }
  const recipientId = inspectTauntRecipientId(unit);
  const before = inspectTauntState(unit);
  writeTauntStatusFields(unit, {
    tauntTurnsRemaining: turns,
    tauntSkipNextOwnerEnd: true,
    tauntSource: source
  }, before);
  return { recipientId, source, turns, expiryClock: 'caster_owner_action_end_after_full_opposing_turn' };
}

function makeCombatant(options = {}) {
  if (!options || typeof options !== 'object' || EFFECTS_ARRAY_IS_ARRAY(options)) {
    throw new TypeError('Combatant options must be an object');
  }
  const aegisDescriptor = Object.getOwnPropertyDescriptor(options, 'aegisProtections');
  if (!aegisDescriptor && 'aegisProtections' in options) {
    const error = new TypeError('aegisProtections must be an own data property');
    error.code = 'STRATEGY_AEGIS_STATE_INVALID';
    throw error;
  }
  if (aegisDescriptor && !effectsHasOwnProperty(aegisDescriptor, 'value')) {
    const error = new TypeError('aegisProtections must be an own data property');
    error.code = 'STRATEGY_AEGIS_STATE_INVALID';
    throw error;
  }
  // Preserve the legacy option defaults while substituting the validated
  // ledger as a data property before object destructuring/rest collection.
  // This avoids invoking a getter on the original options record.
  const safeOptions = Object.create(Object.getPrototypeOf(options));
  for (const key of Reflect.ownKeys(options)) {
    if (key === 'aegisProtections') continue;
    const descriptor = Object.getOwnPropertyDescriptor(options, key);
    if (descriptor) Object.defineProperty(safeOptions, key, descriptor);
  }
  Object.defineProperty(safeOptions, 'aegisProtections', {
    value: aegisDescriptor ? aegisDescriptor.value : [],
    enumerable: true,
    configurable: true,
    writable: true
  });
  const {
    id, side, maxHP, hp = maxHP, shield = 0, resource, resourceMax,
    oathShieldLayer = null, manaShieldLayer = null, divineBarrierLayer = null,
    runicMomentumLayer = null, runeboundSlashLayer = null, coGrantShieldBundle = null,
    radiantGuardShieldLayer = null, sacredOathShieldLayer = null,
    radiantGuardSacredOathBundle = null, aegisProtections = [], ...rest
  } = safeOptions;
  const clonedAegisProtections = createEngineOwnedAegisProtectionLedger(aegisProtections);
  if (!id || !side || !(maxHP > 0) || !EFFECTS_NUMBER_IS_FINITE(maxHP)) throw new TypeError('Combatant requires id, side and positive maxHP');
  const initialResource = resource ?? rest.advancedResource ?? rest.advanced_resource ?? 0;
  const initialResourceMax = resourceMax ?? rest.resource_max ?? rest.advancedResourceMax ?? rest.advanced_resource_max ?? 100;
  if (!EFFECTS_NUMBER_IS_FINITE(initialResource) || initialResource < 0 || !EFFECTS_NUMBER_IS_FINITE(initialResourceMax) || initialResourceMax <= 0 || initialResource > initialResourceMax) {
    throw new RangeError('Combatant resource must be finite and within its positive maximum');
  }
  const initialBlackSkyRainQueue = new EFFECTS_ARRAY_CONSTRUCTOR();
  const unit = { id, side, maxHP, hp: clamp(hp, 0, maxHP), shield: EFFECTS_MATH_MAX(0, shield), resource: initialResource, resourceMax: initialResourceMax, alive: hp > 0,
    slotVacant: false,
    poisonTurns: 0, poisoned: false, bleedStacks: 0, bleedTurns: 0, burnTurns: 0, dotOwnerStartTicksApplied: false, burnDamagePenaltyActive: Number(rest.burnTurns || 0) > 0, burnActionPending: false, stunTurns: 0, frostfireEffects: [],
    // Taunt is a caster-owned aura. It remains active through the full opposing
    // turn and expires at the end of the caster's next own action. The fresh
    // flag prevents the casting action's own finalizer consuming its duration.
    tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null,
    witchMarks: 0, witchHuntEnabled: false, chaosMarks: 0, chaosRecoveryTurns: 0, chaosRecoveryRate: null, chaosRecoveryChains: [],
    targetMarks: [], blackSkyRainQueue: initialBlackSkyRainQueue, meteorQueue: [], manaShieldTurns: 0, oathShieldCooldown: 0, miracleThreadUsed: false,
    miracleThreadHealCut: 0, partyArmorPenBuff: 0, partyArmorPenTurns: 0,
    reviveShieldAmount: 0, reviveShieldTurns: 0, oathShieldLayer: oathShieldLayer == null ? null : { ...oathShieldLayer },
    manaShieldLayer: manaShieldLayer == null ? null : { ...manaShieldLayer },
    divineBarrierLayer: divineBarrierLayer == null ? null : { ...divineBarrierLayer },
    runicMomentumLayer: runicMomentumLayer == null ? null : { ...runicMomentumLayer },
    runeboundSlashLayer: runeboundSlashLayer == null ? null : { ...runeboundSlashLayer },
    coGrantShieldBundle: coGrantShieldBundle == null ? null : { ...coGrantShieldBundle, components: coGrantShieldBundle.components?.map(component => ({ ...component })) },
    radiantGuardShieldLayer: radiantGuardShieldLayer == null ? null : { ...radiantGuardShieldLayer },
    sacredOathShieldLayer: sacredOathShieldLayer == null ? null : { ...sacredOathShieldLayer },
    radiantGuardSacredOathBundle: radiantGuardSacredOathBundle == null ? null : { ...radiantGuardSacredOathBundle, components: radiantGuardSacredOathBundle.components?.map(component => ({ ...component })) },
    aegisProtections: clonedAegisProtections,
    partyArmorPenSkipNextOwnerEnd: false, partyArmorPenApplierId: null, effects: [], ...rest };
  // Keep the compatibility boolean as an own projection whenever this
  // constructor owns a Poison clock. A caller-supplied boolean-only record
  // remains boolean-only; a caller-supplied pair is preserved for the reader
  // to validate for consistency.
  const suppliedPoisoned = effectsHasOwnProperty(rest, 'poisoned');
  const suppliedPoisonTurns = effectsHasOwnProperty(rest, 'poisonTurns');
  if (suppliedPoisoned && !suppliedPoisonTurns) {
    delete unit.poisonTurns;
  } else if (suppliedPoisonTurns && !suppliedPoisoned) {
    unit.poisoned = unit.poisonTurns > 0;
  }
  unit.alive = unit.hp > 0;
  validateTauntState(unit, `combatant ${unit.id}`);
  validateOathShieldLayerState(unit);
  validateManaShieldLayerState(unit);
  validateDivineBarrierLayerState(unit);
  validateRunicMomentumLayerState(unit);
  validateRuneboundSlashLayerState(unit);
  validateRadiantGuardShieldLayerState(unit);
  validateSacredOathShieldLayerState(unit);
  validateRadiantGuardSacredOathBundleState(unit);
  validateAegisProtectionState(unit);
  inspectShieldLedger(unit);
  effectsWeakSetAdd(ENGINE_OWNED_AEGIS_COMBATANTS, unit);
  if (unit.blackSkyRainQueue === initialBlackSkyRainQueue) {
    effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUES, initialBlackSkyRainQueue);
  }
  return unit;
}

// `postShieldDamage` preserves incoming damage after shields but before the HP
// cap, matching capture-ledger components. `dealt` is HP removed before a
// resurrection, while `hpDelta` reports the final net state change. This keeps
// overkill and Miracle Thread visible instead of collapsing them into one value.
function readIgnoreShieldOption(options, fail) {
  if (!options || typeof options !== 'object' || EFFECTS_ARRAY_IS_ARRAY(options)) {
    fail('STRATEGY_DAMAGE_IGNORE_SHIELD_INVALID',
      'Damage options must be an object with an optional own boolean ignoreShield flag');
  }
  const descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(options, 'ignoreShield');
  if (!descriptor && 'ignoreShield' in options) {
    fail('STRATEGY_DAMAGE_IGNORE_SHIELD_INVALID',
      'ignoreShield must be an own boolean option; inherited bypass flags are not accepted');
  }
  if (descriptor && (!effectsHasOwnProperty(descriptor, 'value')
      || typeof descriptor.value !== 'boolean')) {
    fail('STRATEGY_DAMAGE_IGNORE_SHIELD_INVALID',
      'ignoreShield must be an own boolean option when supplied');
  }
  return descriptor ? descriptor.value : false;
}

function reviveShieldDamageStateFailure(field, reason, message) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    message || 'Revive shield state must be an own, typed data tuple before damage can commit'
  );
  error.code = 'STRATEGY_REVIVE_SHIELD_DAMAGE_STATE_INVALID';
  error.field = field;
  error.reason = reason;
  throw error;
}
function captureReviveShieldDamageState(target) {
  function readField(field) {
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, field);
    } catch (_reflectionError) {
      reviveShieldDamageStateFailure(field, 'reflection_failure');
    }
    if (!descriptor) {
      const inherited = effectsHasInheritedOwnDescriptor(target, field);
      if (inherited.status !== 'absent') {
        reviveShieldDamageStateFailure(field,
          inherited.status === 'reflection_failure' ? 'reflection_failure' : 'inherited');
      }
      return { present: false, descriptor: null, value: 0 };
    }
    if (!effectsHasOwnProperty(descriptor, 'value') || descriptor.enumerable !== true) {
      reviveShieldDamageStateFailure(field, 'accessor_or_non_enumerable');
    }
    // The shared shield ledger already treats null/undefined as an empty
    // optional counter. Keep that compatibility while refusing coercive
    // strings, booleans and object values at the Engine damage boundary.
    const value = descriptor.value == null ? 0 : descriptor.value;
    if (field === 'reviveShieldAmount') {
      if (typeof value !== 'number' || !EFFECTS_NUMBER_IS_FINITE(value) || value < 0) {
        reviveShieldDamageStateFailure(field, 'invalid_amount');
      }
    } else if (typeof value !== 'number'
        || !EFFECTS_NUMBER_IS_SAFE_INTEGER(value) || value < 0) {
      reviveShieldDamageStateFailure(field, 'invalid_clock');
    }
    return { present: true, descriptor, value };
  }

  const amount = readField('reviveShieldAmount');
  const turns = readField('reviveShieldTurns');
  const active = amount.value > SHIELD_EPSILON || turns.value > 0;
  if (active && !effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, target)) {
    reviveShieldDamageStateFailure('reviveShieldAmount/reviveShieldTurns',
      'active_state_untrusted',
      'An active Revive shield clock must belong to an exact Engine-owned combatant');
  }
  if (turns.value > 0) {
    if (!amount.present || !turns.present) {
      reviveShieldDamageStateFailure('reviveShieldAmount/reviveShieldTurns',
        'incomplete_active_tuple');
    }
    if (turns.descriptor.writable !== true) {
      reviveShieldDamageStateFailure('reviveShieldTurns', 'not_writable');
    }
    if (amount.value > SHIELD_EPSILON && amount.descriptor.writable !== true) {
      reviveShieldDamageStateFailure('reviveShieldAmount', 'not_writable');
    }
  }
  return { amount: amount.value, turns: turns.value };
}

function captureDamageOwnDataField(target, field) {
  let descriptor;
  try {
    descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, field);
  } catch (_reflectionError) {
    return { status: 'reflection_failure', descriptor: null, value: undefined };
  }
  if (!descriptor) {
    const inherited = effectsHasInheritedOwnDescriptor(target, field);
    return inherited.status === 'absent'
      ? { status: 'absent', descriptor: null, value: undefined }
      : { status: inherited.status === 'reflection_failure' ? 'reflection_failure' : 'inherited',
          descriptor: null, value: undefined };
  }
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    return { status: 'accessor', descriptor, value: undefined };
  }
  return { status: 'data', descriptor, value: descriptor.value };
}

function damageCommitStateFailure(field, reason) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Damage requires writable own-data HP/alive destinations before shield mutation: ' + field
  );
  error.code = 'STRATEGY_DAMAGE_COMMIT_STATE_INVALID';
  error.field = field;
  error.reason = reason;
  throw error;
}

function captureDamageCommitDestination(target, field, valueType, requireWritable) {
  const snapshot = captureDamageOwnDataField(target, field);
  if (snapshot.status !== 'data') {
    damageCommitStateFailure(field, snapshot.status);
  }
  if (snapshot.descriptor.enumerable !== true) {
    damageCommitStateFailure(field, 'non_enumerable');
  }
  if (valueType === 'number') {
    if (typeof snapshot.value !== 'number' || !EFFECTS_NUMBER_IS_FINITE(snapshot.value)
        || snapshot.value < 0) {
      damageCommitStateFailure(field, 'invalid_value');
    }
  } else if (typeof snapshot.value !== valueType) {
    damageCommitStateFailure(field, 'invalid_type');
  }
  if (requireWritable && snapshot.descriptor.writable !== true) {
    damageCommitStateFailure(field, 'not_writable');
  }
  return snapshot;
}

function captureDamageWritableCommitDestination(target, field) {
  const snapshot = captureDamageOwnDataField(target, field);
  if (snapshot.status !== 'data') {
    damageCommitStateFailure(field, snapshot.status);
  }
  if (snapshot.descriptor.enumerable !== true) {
    damageCommitStateFailure(field, 'non_enumerable');
  }
  if (snapshot.descriptor.writable !== true) {
    damageCommitStateFailure(field, 'not_writable');
  }
  return snapshot;
}

function miracleThreadDamageStateFailure(field, reason) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Lethal Saint damage requires safely captured Miracle Thread state: ' + field
  );
  error.code = 'STRATEGY_MIRACLE_THREAD_DAMAGE_STATE_INVALID';
  error.field = field;
  error.reason = reason;
  throw error;
}

function resolveCapturedDamageCombatClass(target) {
  const fields = ['advanced_class_name', 'advancedClassName', 'class', 'role'];
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    const snapshot = captureDamageOwnDataField(target, field);
    if (snapshot.status === 'absent') continue;
    if (snapshot.status !== 'data') {
      miracleThreadDamageStateFailure(field, snapshot.status);
    }
    if (snapshot.value) return snapshot.value;
  }
  return null;
}

function captureLethalSaintMiracleThreadState(target) {
  const used = captureDamageOwnDataField(target, 'miracleThreadUsed');
  if (used.status !== 'data') {
    miracleThreadDamageStateFailure('miracleThreadUsed',
      used.status === 'absent' ? 'missing_own_data' : used.status);
  }
  if (used.descriptor.enumerable !== true) {
    miracleThreadDamageStateFailure('miracleThreadUsed', 'non_enumerable');
  }
  const miracleThreadUsed = used.value;
  if (typeof miracleThreadUsed !== 'boolean') {
    miracleThreadDamageStateFailure('miracleThreadUsed', 'invalid_type');
  }
  if (miracleThreadUsed) {
    return { miracleThreadUsed, maxHP: null };
  }
  if (used.descriptor.writable !== true) {
    miracleThreadDamageStateFailure('miracleThreadUsed', 'not_writable');
  }
  const maxHP = captureDamageOwnDataField(target, 'maxHP');
  if (maxHP.status !== 'data') {
    miracleThreadDamageStateFailure('maxHP',
      maxHP.status === 'absent' ? 'missing_own_data' : maxHP.status);
  }
  if (typeof maxHP.value !== 'number' || !EFFECTS_NUMBER_IS_FINITE(maxHP.value)
      || maxHP.value <= 0) {
    miracleThreadDamageStateFailure('maxHP', 'invalid_value');
  }

  return { miracleThreadUsed, maxHP: maxHP.value };
}

function projectShieldDamageLedgerAfterAbsorption(snapshot, allocation, blocked) {
  const layers = [];
  const activeLayers = [];
  let trackedTotal = 0;
  for (let index = 0; index < snapshot.layers.length; index += 1) {
    const source = snapshot.layers[index];
    const absorbed = allocation && allocation.activeSource === source.key ? blocked : 0;
    const remaining = EFFECTS_MATH_MAX(0, source.remaining - absorbed);
    const projected = { key: source.key, remaining, active: remaining > SHIELD_EPSILON };
    trackedTotal += remaining;
    effectsAppendArrayValue(layers, projected);
    if (projected.active) effectsAppendArrayValue(activeLayers, projected);
  }
  const aggregate = EFFECTS_MATH_MAX(0, snapshot.aggregate - blocked);
  const genericRemaining = EFFECTS_MATH_MAX(0, aggregate - trackedTotal);
  return {
    unitId: snapshot.unitId,
    aggregate,
    trackedTotal,
    genericRemaining,
    layers,
    activeLayers,
    reconciled: EFFECTS_MATH_ABS(aggregate - trackedTotal - genericRemaining) <= SHIELD_EPSILON
  };
}

function applyDamageInternal(target, amount, options = {}, transactionGuard = null) {
  const failDamageOptions = (code, message) => {
    const error = new TypeError(message);
    error.code = code;
    throw error;
  };
  const ignoreShield = readIgnoreShieldOption(options, failDamageOptions);
  const { source = 'unknown', tag = 'damage' } = options;
  assertRealCombatantTarget(target, 'damage');
  if (!(amount >= 0) || !EFFECTS_NUMBER_IS_FINITE(amount)) throw new TypeError('Damage must be finite and non-negative');
  // HP/alive are written after shield consumption. Capture and validate both
  // destinations before the first shield write so accessors, inherited state,
  // or non-writable own fields cannot leave a partial damage transaction.
  // Keep these captured values for the full transition; do not [[Get]] them.
  const aliveState = captureDamageCommitDestination(target, 'alive', 'boolean', false);
  if (aliveState.value === false) {
    return { source, tag, input: amount, blocked: 0, postShieldDamage: 0, dealt: 0,
      hpDelta: 0, killed: false, ignored: true };
  }
  if (aliveState.descriptor.writable !== true) {
    damageCommitStateFailure('alive', 'not_writable');
  }
  const hpState = captureDamageCommitDestination(target, 'hp', 'number', true);
  const before = hpState.value;
  // Revive's recipient-owned shield clock is consulted again after a lethal
  // hit. Capture it through descriptors before shield or HP mutation so an
  // accessor, inherited field or untrusted active-state wrapper cannot throw
  // after the damage transaction has partially committed.
  const reviveShieldStateBeforeDamage = captureReviveShieldDamageState(target);
  let left = amount, blocked = 0, shieldAllocation = null;
  let shieldDamageSnapshot = null;
  if (!ignoreShield) {
    // Inspect the live record before any legacy validator can dereference a
    // layer. Validators consume a detached projection; absorption uses the
    // exact root/nested descriptors and values captured by this inspection.
    shieldDamageSnapshot = inspectShieldLedger(target, true);
    const validationTarget = createShieldDamageValidationSnapshot(shieldDamageSnapshot);
    if (amount > 0) shieldAllocation = assertShieldDamageResolvable(validationTarget);
    else validateShieldDamageProjection(validationTarget);
  }
  // Determine the shield absorption result without mutating the target.
  // Miracle Thread is relevant only if HP remains lethal after that exact
  // shield allocation; raw incoming damage alone is not a lethal predicate.
  let plannedBlocked = 0;
  if (!ignoreShield && shieldDamageSnapshot.aggregate > 0 && left > 0
      && shieldAllocation && shieldAllocation.activeSource) {
    let availableShield = 0;
    if (shieldAllocation.activeSource === 'generic') {
      availableShield = shieldAllocation.genericRemaining;
    } else {
      for (let index = 0; index < shieldAllocation.layers.length; index += 1) {
        if (shieldAllocation.layers[index].key === shieldAllocation.activeSource) {
          availableShield = shieldAllocation.layers[index].remaining;
          break;
        }
      }
    }
    plannedBlocked = EFFECTS_MATH_MIN(availableShield, left);
  }
  const expectedHpAfter = EFFECTS_MATH_MAX(0, before - (left - plannedBlocked));
  let targetCombatClass = null;
  let miracleThreadUsedBeforeDamage = false;
  let miracleThreadMaxHp = null;
  let miracleThreadResetDestinations = null;
  if (expectedHpAfter <= 0) {
    targetCombatClass = resolveCapturedDamageCombatClass(target);
    if (targetCombatClass === 'Saint') {
      const miracleState = captureLethalSaintMiracleThreadState(target);
      miracleThreadUsedBeforeDamage = Boolean(miracleState.miracleThreadUsed);
      miracleThreadMaxHp = miracleState.maxHP;
      if (!miracleThreadUsedBeforeDamage) {
        // The Saint rescue clears its own shield and every maintained support
        // layer. Preflight the complete write set before shield consumption or
        // the first HP/Miracle Thread mutation, including shield-ignored hits
        // that intentionally bypass the ordinary shield-ledger transaction.
        const fields = [
          'shield', 'reviveShieldAmount', 'reviveShieldTurns',
          'oathShieldLayer', 'manaShieldLayer', 'manaShieldTurns', 'divineBarrierLayer',
          'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
          'radiantGuardShieldLayer', 'sacredOathShieldLayer',
          'radiantGuardSacredOathBundle', 'miracleThreadHealCut'
        ];
        miracleThreadResetDestinations = [];
        for (let index = 0; index < fields.length; index += 1) {
          miracleThreadResetDestinations.push(
            captureDamageWritableCommitDestination(target, fields[index])
          );
        }
      }
    }
  }
  // All lethal Saint inputs and every Miracle Thread reset destination are
  // descriptor-captured before any shield write. Commit the planned absorption
  // only after the transaction-context guard below has passed.
  // All callback-capable reflection is completed against the original
  // descriptor snapshot before the first shield/HP mutation. The projected
  // Revive residual and death ledger below account for the planned absorption
  // without inspecting caller-owned layer records a second time.
  const reviveBlocked = !ignoreShield && shieldAllocation
      && shieldAllocation.activeSource === 'revive' ? plannedBlocked : 0;
  const reviveShieldStateAtDamage = {
    amount: EFFECTS_MATH_MAX(0, reviveShieldStateBeforeDamage.amount - reviveBlocked),
    turns: reviveShieldStateBeforeDamage.turns
  };
  const miracleThreadWillTrigger = expectedHpAfter <= 0
    && targetCombatClass === 'Saint' && !miracleThreadUsedBeforeDamage;
  let reviveShieldDeathLedger = null;
  let reviveShieldDeathAggregate = 0;
  if (expectedHpAfter <= 0 && !miracleThreadWillTrigger
      && reviveShieldStateAtDamage.turns > 0
      && reviveShieldStateAtDamage.amount > SHIELD_EPSILON) {
    if (!shieldDamageSnapshot) shieldDamageSnapshot = inspectShieldLedger(target, true);
    const projectedLedger = projectShieldDamageLedgerAfterAbsorption(
      shieldDamageSnapshot,
      ignoreShield ? null : shieldAllocation,
      ignoreShield ? 0 : plannedBlocked
    );
    const shieldDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'shield');
    if (!shieldDescriptor || !effectsHasOwnProperty(shieldDescriptor, 'value')
        || shieldDescriptor.enumerable !== true || shieldDescriptor.writable !== true
        || typeof shieldDescriptor.value !== 'number'
        || !EFFECTS_NUMBER_IS_FINITE(shieldDescriptor.value)
        || shieldDescriptor.value < 0) {
      reviveShieldDamageStateFailure('shield', 'death_cleanup_destination_invalid');
    }
    reviveShieldDeathAggregate = projectedLedger.aggregate;
    reviveShieldDeathLedger = projectedLedger;
  }

  // Black Sky supplies a private, Engine-authored guard. It is called after
  // every read-side inspection and again by the shield transaction after
  // Proxy-capable writes, so a target ledger trap cannot invalidate the
  // deferred owner-queue commit between preflight and damage.
  if (typeof transactionGuard === 'function') transactionGuard();
  if (!ignoreShield && shieldDamageSnapshot.aggregate > 0 && left > 0) {
    const allocation = consumeShieldDamageFromSnapshot(
      shieldDamageSnapshot, shieldAllocation, left, transactionGuard);
    blocked = allocation.blocked;
    left -= blocked;
  }
  const hpDamage = EFFECTS_MATH_MIN(before, left);
  let hpAfterDamage = expectedHpAfter;
  target.hp = hpAfterDamage;
  let revived = false, revivedHP = 0;
  if (expectedHpAfter <= 0 && targetCombatClass === 'Saint' && !miracleThreadUsedBeforeDamage) {
    target.miracleThreadUsed = true; revivedHP = EFFECTS_MATH_ROUND(miracleThreadMaxHp * 0.20);
    hpAfterDamage = revivedHP;
    target.hp = hpAfterDamage; target.shield = 0;
    target.reviveShieldAmount = 0; target.reviveShieldTurns = 0;
    target.oathShieldLayer = null;
    target.manaShieldLayer = null; target.manaShieldTurns = 0;
    target.divineBarrierLayer = null;
    target.runicMomentumLayer = null;
    target.runeboundSlashLayer = null;
    target.coGrantShieldBundle = null;
    target.radiantGuardShieldLayer = null;
    target.sacredOathShieldLayer = null;
    target.radiantGuardSacredOathBundle = null;
    target.miracleThreadHealCut = 3; revived = true;
  }
  const aliveAfterDamage = hpAfterDamage > 0;
  target.alive = aliveAfterDamage;
  // Capture-backed death lifecycle: R399 established that an already-empty
  // Revive layer clock is retired on death. R400 adds two positive-residual
  // captures where shield-ignoring lethal hits leave the entire Revive layer
  // unabsorbed, yet a fresh Revive succeeds before the recipient's next turn
  // (4971724 logs 221/226/227/236; 4974183 logs 210/213/214/248).
  // Retire a positive residual only when the ledger proves that Revive is the
  // sole active shield source and the aggregate exactly equals that layer.
  // Keep overlapping or generic residuals intact and unresolved.
  let reviveShieldClockClearedOnDeath = false;
  let reviveShieldLayerClearedOnDeath = false;
  let reviveShieldAmountClearedOnDeath = 0;
  let reviveShieldDeathCleanupUnresolved = false;
  const reviveTurnsAtDeath = reviveShieldStateAtDamage.turns;
  const reviveAmountAtDeath = reviveShieldStateAtDamage.amount;
  if (!aliveAfterDamage && reviveTurnsAtDeath > 0) {
    if (reviveAmountAtDeath <= SHIELD_EPSILON) {
      target.reviveShieldTurns = 0;
      reviveShieldClockClearedOnDeath = true;
    } else {
      const deathLedger = reviveShieldDeathLedger;
      if (!deathLedger) {
        reviveShieldDamageStateFailure('reviveShieldAmount/reviveShieldTurns',
          'death_ledger_missing');
      }
      let activeOtherLayerCount = 0;
      const activeLayers = deathLedger.activeLayers;
      for (let index = 0; index < activeLayers.length; index += 1) {
        if (activeLayers[index].key !== 'revive') activeOtherLayerCount += 1;
      }
      let reviveLayer = null;
      const ledgerLayers = deathLedger.layers;
      for (let index = 0; index < ledgerLayers.length; index += 1) {
        if (ledgerLayers[index].key === 'revive') {
          reviveLayer = ledgerLayers[index];
          break;
        }
      }
      const isolatedReviveLayer = activeOtherLayerCount === 0
        && deathLedger.genericRemaining <= SHIELD_EPSILON
        && EFFECTS_MATH_ABS(deathLedger.aggregate - reviveAmountAtDeath) <= SHIELD_EPSILON
        && reviveLayer !== null
        && EFFECTS_MATH_ABS(reviveLayer.remaining - reviveAmountAtDeath) <= SHIELD_EPSILON;
      if (isolatedReviveLayer) {
        target.shield = EFFECTS_MATH_MAX(0, reviveShieldDeathAggregate - reviveAmountAtDeath);
        target.reviveShieldAmount = 0;
        target.reviveShieldTurns = 0;
        reviveShieldClockClearedOnDeath = true;
        reviveShieldLayerClearedOnDeath = true;
        reviveShieldAmountClearedOnDeath = reviveAmountAtDeath;
      } else {
        reviveShieldDeathCleanupUnresolved = true;
      }
    }
  }
  return { source, tag, input: amount, blocked, postShieldDamage: left, dealt: hpDamage, hpBefore: before,
    hpAfter: hpAfterDamage, hpDelta: hpAfterDamage - before, revived, revivedHP,
    reviveShieldClockClearedOnDeath, reviveShieldLayerClearedOnDeath,
    reviveShieldAmountClearedOnDeath, reviveShieldDeathCleanupUnresolved,
    killed: !aliveAfterDamage };
}

function applyDamage(target, amount, options = {}) {
  return applyDamageInternal(target, amount, options, null);
}

// Reuse the complete damage transaction's read-side validation without
// committing shield, HP, Revive or Miracle Thread writes. The internal guard
// runs only after all destinations and conditional lethal-state inputs have
// been captured, immediately before the first mutation. A private sentinel
// turns that boundary into a reusable preflight for multi-effect owner-start.
function preflightOwnerStartDamage(target, amount, options = {}) {
  if (!(amount > 0)) return;
  const preflightComplete = {};
  let reachedCommitBoundary = false;
  try {
    applyDamageInternal(target, amount, options, () => {
      reachedCommitBoundary = true;
      throw preflightComplete;
    });
  } catch (error) {
    if (error === preflightComplete && reachedCommitBoundary) return;
    throw error;
  }
  if (!reachedCommitBoundary) {
    damageCommitStateFailure('alive', 'preflight_did_not_reach_commit_boundary');
  }
}

/**
 * Apply one explicitly identified Aegis Intervention damage-share transaction.
 *
 * Capture-backed behavior: split the already-resolved incoming damage before
 * shield absorption, assigning floor(input / 2) to the protected recipient
 * and the remainder to the protector. Each participant's own shield ledger is
 * then resolved independently. A piercing skill bypasses only the recipient's
 * shield; the redirected protector share still uses the protector's shield.
 * This helper does not decide whether Aegis is
 * currently active, who it protects, or whether a cast refreshes an existing
 * protection effect; those lifecycle/selection inputs remain caller-owned.
 */
function applyAegisInterventionRedirect(recipient, protector, incomingDamage, options = {}) {
  const reject = (code, message, details = {}) => {
    const error = new Error(message);
    error.code = code;
    Object.assign(error, details);
    throw error;
  };
  let optionsAreArray = false;
  if (options && typeof options === 'object') {
    try {
      optionsAreArray = EFFECTS_ARRAY_IS_ARRAY(options);
    } catch (_reflectionError) {
      reject('STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
        'Aegis Intervention options could not be inspected');
    }
  }
  if (!options || typeof options !== 'object' || optionsAreArray) {
    reject('STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
      'Aegis Intervention options must be an object with an optional own boolean ignoreRecipientShield flag');
  }
  // Options may originate in a caller-owned simulator boundary. Never use
  // property [[Get]] / [[HasProperty]] while validating them: both operations
  // can execute arbitrary Proxy traps. Own values and inherited presence are
  // resolved from descriptors only, with a bounded, cycle-safe prototype walk.
  function hasInheritedOption(field, code, label) {
    let prototype;
    try {
      prototype = Object.getPrototypeOf(options);
    } catch (_reflectionError) {
      reject(code, label + ' prototype chain could not be inspected');
    }
    const visited = effectsSetFromArray([options]);
    const maxPrototypeDepth = 64;
    let prototypeDepth = 0;
    while (prototype !== null) {
      if (visited.has(prototype) || prototypeDepth >= maxPrototypeDepth) {
        reject(code, label + ' prototype chain is cyclic or exceeds the inspection bound');
      }
      visited.add(prototype);
      prototypeDepth += 1;
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(prototype, field);
      } catch (_reflectionError) {
        reject(code, label + ' inherited descriptor could not be inspected');
      }
      if (descriptor) return true;
      try {
        prototype = Object.getPrototypeOf(prototype);
      } catch (_reflectionError) {
        reject(code, label + ' prototype chain could not be inspected');
      }
    }
    return false;
  }
  function readOwnOptionDescriptor(field, code, label) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(options, field);
    } catch (_reflectionError) {
      reject(code, label + ' own descriptor could not be inspected');
    }
    if (!descriptor) {
      if (hasInheritedOption(field, code, label)) {
        reject(code, label + ' must be an own data property when supplied');
      }
      return null;
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      reject(code, label + ' must be an own data property when supplied');
    }
    return descriptor;
  }

  const recipientShieldFlag = readOwnOptionDescriptor(
    'ignoreRecipientShield', 'STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
    'ignoreRecipientShield');
  if (recipientShieldFlag && typeof recipientShieldFlag.value !== 'boolean') {
    reject('STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
      'ignoreRecipientShield must be an own boolean option when supplied');
  }
  const overkillPolicyDescriptor = readOwnOptionDescriptor(
    'overkillPolicy', 'STRATEGY_AEGIS_REDIRECT_OVERKILL_POLICY_INVALID',
    'overkillPolicy');
  const overkillPolicy = overkillPolicyDescriptor ? overkillPolicyDescriptor.value : null;
  if (overkillPolicy !== null
      && !['cap_at_each_participant_hp', 'redistribute_overflow_to_other_participant'].includes(overkillPolicy)) {
    reject('STRATEGY_AEGIS_REDIRECT_OVERKILL_POLICY_INVALID',
      'overkillPolicy must be null, cap_at_each_participant_hp or redistribute_overflow_to_other_participant',
      { overkillPolicy });
  }
  const sourceDescriptor = readOwnOptionDescriptor(
    'source', 'STRATEGY_AEGIS_REDIRECT_SOURCE_INVALID', 'source');
  const source = sourceDescriptor && sourceDescriptor.value !== undefined
    ? sourceDescriptor.value : 'Aegis Intervention';
  const ignoreRecipientShield = recipientShieldFlag ? recipientShieldFlag.value : false;

  for (const [label, unit] of [['recipient', recipient], ['protector', protector]]) {
    assertRealCombatantTarget(unit, `Aegis Intervention ${label}`);
    if (!unit || typeof unit !== 'object' || unit.id == null || unit.side == null) {
      reject('STRATEGY_AEGIS_REDIRECT_PARTICIPANT_INVALID',
        `Aegis Intervention ${label} requires explicit id and side`, { participant: label });
    }
    if (typeof unit.alive !== 'boolean' || unit.alive !== true || unit.alive !== (Number(unit.hp) > 0)
        || !(unit.maxHP > 0) || !EFFECTS_NUMBER_IS_FINITE(unit.maxHP)
        || !EFFECTS_NUMBER_IS_FINITE(unit.hp) || unit.hp < 0 || unit.hp > unit.maxHP) {
      reject('STRATEGY_AEGIS_REDIRECT_PARTICIPANT_STATE_INVALID',
        `Aegis Intervention ${label} requires consistent living HP state`, {
          participant: label, unitId: String(unit.id), hp: unit.hp, maxHP: unit.maxHP, alive: unit.alive
        });
    }
    if (typeof unit.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0) {
      reject('STRATEGY_AEGIS_REDIRECT_SHIELD_STATE_INVALID',
        `Aegis Intervention ${label} requires an explicit nonnegative aggregate shield`, {
          participant: label, unitId: String(unit.id), shield: unit.shield
        });
    }
  }
  if (recipient === protector || String(recipient.id) === String(protector.id)) {
    reject('STRATEGY_AEGIS_REDIRECT_SELF_PAIR_INVALID',
      'Aegis Intervention recipient and protector must be distinct combatants');
  }
  if (String(recipient.side) !== String(protector.side)) {
    reject('STRATEGY_AEGIS_REDIRECT_CROSS_SIDE',
      'Aegis Intervention recipient and protector must be on the same side', {
        recipientId: String(recipient.id), protectorId: String(protector.id),
        recipientSide: recipient.side, protectorSide: protector.side
      });
  }
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(incomingDamage) || incomingDamage < 0) {
    reject('STRATEGY_AEGIS_REDIRECT_DAMAGE_INVALID',
      'Aegis Intervention incomingDamage must be a nonnegative safe integer', { incomingDamage });
  }

  const recipientShare = Math.floor(incomingDamage / 2);
  const protectorShare = incomingDamage - recipientShare;

  // Preflight both independent shield ledgers before mutating either unit. If
  // either participant has overlapping source layers, the whole transaction
  // fails atomically rather than damaging one side and then throwing on the other.
  // Validate both ledgers before either participant is changed. A spillover
  // hypothesis may redirect damage onto a participant whose original split
  // was zero, so both ledgers are preflighted whenever a policy is active.
  const recipientLedger = (overkillPolicy !== null || recipientShare > 0)
    && !ignoreRecipientShield ? assertShieldDamageResolvable(recipient) : null;
  const protectorLedger = (overkillPolicy !== null || protectorShare > 0)
    ? assertShieldDamageResolvable(protector) : null;
  const recipientShieldBlock = ignoreRecipientShield ? 0 : EFFECTS_MATH_MIN(recipient.shield, recipientShare);
  const protectorShieldBlock = EFFECTS_MATH_MIN(protector.shield, protectorShare);
  const recipientHpDemand = recipientShare - recipientShieldBlock;
  const protectorHpDemand = protectorShare - protectorShieldBlock;
  const recipientOverflow = EFFECTS_MATH_MAX(0, recipientHpDemand - recipient.hp);
  const protectorOverflow = EFFECTS_MATH_MAX(0, protectorHpDemand - protector.hp);
  if ((recipientOverflow > 0 || protectorOverflow > 0) && overkillPolicy === null) {
    reject('STRATEGY_AEGIS_REDIRECT_OVERKILL_UNRESOLVED',
      'Aegis Intervention split would exceed a participant HP pool; overkill and simultaneous lethal handling are not modeled by the default transaction primitive', {
        incomingDamage, recipientShare, protectorShare,
        recipientHpDemand, recipientHP: recipient.hp,
        protectorHpDemand, protectorHP: protector.hp
      });
  }

  // These policies are deliberately confined to explicit simulator
  // hypotheses. "Cap" discards a share beyond that participant's capacity.
  // "Redistribute" transfers only the portion that fits inside the other
  // participant's remaining shield + HP capacity. If both participants are
  // already over cap, neither has spare capacity and no transfer occurs.
  const redistribute = overkillPolicy === 'redistribute_overflow_to_other_participant';
  const recipientRemainingShield = ignoreRecipientShield
    ? 0 : EFFECTS_MATH_MAX(0, recipient.shield - recipientShieldBlock);
  const protectorRemainingShield = EFFECTS_MATH_MAX(0, protector.shield - protectorShieldBlock);
  const recipientSpareCapacity = EFFECTS_MATH_MAX(0,
    recipient.hp - recipientHpDemand + recipientRemainingShield);
  const protectorSpareCapacity = EFFECTS_MATH_MAX(0,
    protector.hp - protectorHpDemand + protectorRemainingShield);
  const reallocatedToProtector = redistribute
    ? EFFECTS_MATH_MIN(recipientOverflow, protectorSpareCapacity) : 0;
  const reallocatedToRecipient = redistribute
    ? EFFECTS_MATH_MIN(protectorOverflow, recipientSpareCapacity) : 0;
  const recipientAppliedShare = recipientShare
    - reallocatedToProtector + reallocatedToRecipient;
  const protectorAppliedShare = protectorShare
    - reallocatedToRecipient + reallocatedToProtector;
  const recipientResult = applyDamage(recipient, recipientAppliedShare, {
    ignoreShield: ignoreRecipientShield, source, tag: 'aegis_recipient_share'
  });
  const protectorResult = applyDamage(protector, protectorAppliedShare, {
    source, tag: 'aegis_protector_share'
  });
  const blockedTotal = recipientResult.blocked + protectorResult.blocked;
  const dealtTotal = recipientResult.dealt + protectorResult.dealt;
  const wastedDamage = incomingDamage - blockedTotal - dealtTotal;
  if (wastedDamage < 0 || !EFFECTS_NUMBER_IS_FINITE(wastedDamage)
      || Math.abs(blockedTotal + dealtTotal + wastedDamage - incomingDamage) > 1e-9) {
    reject('STRATEGY_AEGIS_REDIRECT_CONSERVATION_FAILURE',
      'Aegis Intervention resolved shares do not reconcile to the original incoming damage', {
        incomingDamage, blockedTotal, dealtTotal, wastedDamage,
        recipientResult, protectorResult
      });
  }
  return {
    source,
    type: 'aegis_intervention_redirect',
    incomingDamage,
    splitPolicy: 'recipient_floor_protector_remainder',
    overkillPolicy,
    recipientId: String(recipient.id),
    protectorId: String(protector.id),
    recipientShare,
    protectorShare,
    recipientOverflow,
    protectorOverflow,
    reallocatedToRecipient,
    reallocatedToProtector,
    wastedDamage,
    recipientResult,
    protectorResult,
    blockedTotal,
    dealtTotal,
    redirectedHpDamage: protectorResult.dealt,
    recipientShieldBlocked: recipientResult.blocked,
    protectorShieldBlocked: protectorResult.blocked,
    reconciled: true
  };
}

/**
 * Validate a combatant's source-owned Aegis link ledger. Links live on the
 * protected recipient so they naturally survive that recipient's death/Revive.
 * Every consumed field is read from an own data descriptor: construction,
 * validation, and action-clock advancement never execute ledger getters.
 */
function aegisProtectionStateError(recipient, index, detail) {
  const error = new TypeError(detail || 'Aegis protection state is invalid');
  error.code = 'STRATEGY_AEGIS_STATE_INVALID';
  if (EFFECTS_NUMBER_IS_INTEGER(index)) error.index = index;
  const idDescriptor = recipient && typeof recipient === 'object'
    ? EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'id') : null;
  if (idDescriptor && effectsHasOwnProperty(idDescriptor, 'value')
      && (typeof idDescriptor.value === 'string' || typeof idDescriptor.value === 'number')) {
    error.recipientId = String(idDescriptor.value);
  }
  return error;
}

function readOwnAegisLinkField(link, field, index) {
  const descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(link, field);
  if (!descriptor || !effectsHasOwnProperty(descriptor, 'value')) {
    throw aegisProtectionStateError(null, index,
      'aegisProtections[' + index + '].' + field + ' must be an own data property');
  }
  return descriptor.value;
}

function validateAegisProtectionState(recipient) {
  if (!recipient || typeof recipient !== 'object' || EFFECTS_ARRAY_IS_ARRAY(recipient)) {
    throw new TypeError('Aegis recipient must be a combatant');
  }
  const ledgerDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'aegisProtections');
  if (!ledgerDescriptor) {
    if ('aegisProtections' in recipient) {
      throw aegisProtectionStateError(recipient, null, 'aegisProtections must not be inherited');
    }
    return [];
  }
  if (!effectsHasOwnProperty(ledgerDescriptor, 'value')) {
    throw aegisProtectionStateError(recipient, null, 'aegisProtections must be an own data property');
  }
  const ledger = ledgerDescriptor.value;
  if (ledger == null) return [];
  if (!EFFECTS_ARRAY_IS_ARRAY(ledger)) {
    throw aegisProtectionStateError(recipient, null, 'aegisProtections must be an array');
  }

  const seen = new EFFECTS_SET_CONSTRUCTOR();
  for (let index = 0; index < ledger.length; index += 1) {
    const slotDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(ledger, EFFECTS_STRING_CONSTRUCTOR(index));
    if (!slotDescriptor || !effectsHasOwnProperty(slotDescriptor, 'value')) {
      throw aegisProtectionStateError(recipient, index,
        'aegisProtections[' + index + '] must be an own data element');
    }
    const link = slotDescriptor.value;
    if (!link || typeof link !== 'object' || EFFECTS_ARRAY_IS_ARRAY(link)) {
      throw aegisProtectionStateError(recipient, index,
        'aegisProtections[' + index + '] must be a record');
    }
    const protectorValue = readOwnAegisLinkField(link, 'protectorId', index);
    const actionsRemaining = readOwnAegisLinkField(link, 'actionsRemaining', index);
    const sacredOathExtended = readOwnAegisLinkField(link, 'sacredOathExtended', index);
    if (!((typeof protectorValue === 'string'
          && EFFECTS_REFLECT_APPLY(EFFECTS_STRING_TRIM, protectorValue, []).length > 0)
        || (typeof protectorValue === 'number' && EFFECTS_NUMBER_IS_FINITE(protectorValue))
        || typeof protectorValue === 'bigint')) {
      throw aegisProtectionStateError(recipient, index,
        'aegisProtections[' + index + '].protectorId must be a nonempty primitive identity');
    }
    if (!EFFECTS_NUMBER_IS_INTEGER(actionsRemaining) || actionsRemaining < 0 || actionsRemaining > 2
        || typeof sacredOathExtended !== 'boolean'
        || actionsRemaining > (sacredOathExtended ? 2 : 1)) {
      throw aegisProtectionStateError(recipient, index,
        'aegisProtections[' + index + '] has invalid duration or Sacred Oath state');
    }
    const sourceDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(link, 'source');
    if (sourceDescriptor && (!effectsHasOwnProperty(sourceDescriptor, 'value')
        || (sourceDescriptor.value != null && typeof sourceDescriptor.value !== 'string'))) {
      throw aegisProtectionStateError(recipient, index,
        'aegisProtections[' + index + '].source must be an own string data property when supplied');
    }
    if (!sourceDescriptor && !effectsWeakSetHas(ENGINE_OWNED_AEGIS_LEDGERS, ledger)) {
      // A caller Proxy can report false from its `has` trap even when the
      // target inherits `source`. Only the exact immutable Engine-owned
      // ledger identity proves that an omitted optional source is genuine.
      // External ledgers must use an own source field (null is explicit).
      throw aegisProtectionStateError(recipient, index,
        'aegisProtections[' + index + '].source must be an own data property unless the ledger is Engine-owned');
    }
    const protectorId = EFFECTS_STRING_CONSTRUCTOR(protectorValue);
    if (effectsSetHas(seen, protectorId)) {
      const error = new Error('duplicate Aegis link from protector ' + protectorId);
      error.code = 'STRATEGY_AEGIS_STATE_DUPLICATE_LINK';
      error.index = index;
      throw error;
    }
    effectsSetAdd(seen, protectorId);
  }
  return ledger;
}

function cloneAegisProtectionLinks(ledger) {
  if (ledger == null) return ledger;
  const wrapper = EFFECTS_OBJECT_CREATE(null);
  EFFECTS_OBJECT_DEFINE_PROPERTY(wrapper, 'aegisProtections', {
    value: ledger, enumerable: true
  });
  validateAegisProtectionState(wrapper);
  const clones = [];
  for (let index = 0; index < ledger.length; index += 1) {
    const slot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(ledger, String(index));
    const link = slot.value;
    const clone = {
      protectorId: readOwnAegisLinkField(link, 'protectorId', index),
      actionsRemaining: readOwnAegisLinkField(link, 'actionsRemaining', index),
      sacredOathExtended: readOwnAegisLinkField(link, 'sacredOathExtended', index)
    };
    const sourceDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(link, 'source');
    if (sourceDescriptor) clone.source = sourceDescriptor.value;
    effectsAppendArrayValue(clones, clone);
  }
  return clones;
}

function createEngineOwnedAegisProtectionLedger(ledger) {
  if (ledger == null) return ledger;
  const owned = cloneAegisProtectionLinks(ledger);
  for (let index = 0; index < owned.length; index += 1) EFFECTS_OBJECT_FREEZE(owned[index]);
  EFFECTS_OBJECT_FREEZE(owned);
  effectsWeakSetAdd(ENGINE_OWNED_AEGIS_LEDGERS, owned);
  return owned;
}

function isEngineOwnedAegisProtectionLedger(ledger) {
  return effectsWeakSetHas(ENGINE_OWNED_AEGIS_LEDGERS, ledger);
}

function aegisProtectionLinksMatch(left, right) {
  if (left === right) return true;
  if (!EFFECTS_ARRAY_IS_ARRAY(left) || !EFFECTS_ARRAY_IS_ARRAY(right) || left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index], b = right[index];
    if (!a || !b
        || a.protectorId !== b.protectorId
        || a.actionsRemaining !== b.actionsRemaining
        || a.sacredOathExtended !== b.sacredOathExtended
        || effectsHasOwnProperty(a, 'source')
          !== effectsHasOwnProperty(b, 'source')
        || a.source !== b.source) return false;
  }
  return true;
}

function inspectAegisProtectionWriteDestination(recipient) {
  const descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'aegisProtections');
  if (!descriptor) {
    if ('aegisProtections' in recipient || !EFFECTS_OBJECT_IS_EXTENSIBLE(recipient)) {
      throw aegisProtectionStateError(recipient, null,
        'aegisProtections cannot be safely replaced on this combatant');
    }
  } else if (!effectsHasOwnProperty(descriptor, 'value')
      || (descriptor.writable !== true && descriptor.configurable !== true)) {
    throw aegisProtectionStateError(recipient, null,
      'aegisProtections must be replaceable before its lifecycle can advance');
  }
  return descriptor;
}

function assertEngineOwnedAegisLedger(recipient, descriptor) {
  if (effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, recipient)
      && descriptor && descriptor.value != null
      && !effectsWeakSetHas(ENGINE_OWNED_AEGIS_LEDGERS, descriptor.value)) {
    const error = new TypeError('Engine-owned Aegis ledger was replaced by an untrusted value');
    error.code = 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED';
    throw error;
  }
}

function prepareAegisProtectionStateWrite(recipient, links) {
  const descriptor = inspectAegisProtectionWriteDestination(recipient);
  assertEngineOwnedAegisLedger(recipient, descriptor);

  const originalLedger = descriptor ? descriptor.value : undefined;
  const originalLinks = originalLedger == null
    ? [] : cloneAegisProtectionLinks(validateAegisProtectionState(recipient));
  // Engine-owned combatants only ever publish immutable, privately branded
  // ledger snapshots. Preserve the legacy mutable-record behavior of the
  // standalone applyAegisProtection() helper.
  const committedLinks = effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, recipient)
    ? createEngineOwnedAegisProtectionLedger(links)
    : cloneAegisProtectionLinks(links);
  function validateDestinationDescriptor() {
    const current = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'aegisProtections');
    if (!descriptor) {
      if (current || 'aegisProtections' in recipient || !EFFECTS_OBJECT_IS_EXTENSIBLE(recipient)) {
        throw aegisProtectionStateError(recipient, null,
          'aegisProtections destination changed after batch preparation');
      }
      return;
    }
    if (!current || !effectsHasOwnProperty(current, 'value')
        || current.enumerable !== descriptor.enumerable
        || current.configurable !== descriptor.configurable
        || current.writable !== descriptor.writable) {
      throw aegisProtectionStateError(recipient, null,
        'aegisProtections destination descriptor changed after batch preparation');
    }
  }
  function validateUnchangedDestination() {
    validateDestinationDescriptor();
    const current = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'aegisProtections');
    if (!descriptor) return;
    // Check identity and Engine ownership before inspecting the nested array.
    // A Proxy-wrapped ledger can run callbacks from length/descriptor reads;
    // it must never execute after an earlier batch row has been validated.
    if (effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, recipient)
        && current.value != null
        && !effectsWeakSetHas(ENGINE_OWNED_AEGIS_LEDGERS, current.value)) {
      const error = new TypeError('Engine-owned Aegis ledger was replaced by an untrusted value');
      error.code = 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED';
      throw error;
    }
    if (current.value !== originalLedger) {
      throw aegisProtectionStateError(recipient, null,
        'aegisProtections ledger changed after batch preparation');
    }
    const currentLedger = validateAegisProtectionState(recipient);
    const currentLinks = currentLedger == null
      ? [] : cloneAegisProtectionLinks(currentLedger);
    if (!aegisProtectionLinksMatch(originalLinks, currentLinks)) {
      throw aegisProtectionStateError(recipient, null,
        'aegisProtections ledger changed after batch preparation');
    }
  }

  let write;
  if (!descriptor) {
    write = () => EFFECTS_OBJECT_DEFINE_PROPERTY(recipient, 'aegisProtections', {
      value: committedLinks, enumerable: true, configurable: true, writable: true
    });
  } else if (descriptor.configurable) {
    write = () => EFFECTS_OBJECT_DEFINE_PROPERTY(recipient, 'aegisProtections', {
      value: committedLinks, enumerable: descriptor.enumerable, configurable: true, writable: true
    });
  } else {
    write = () => EFFECTS_OBJECT_DEFINE_PROPERTY(recipient, 'aegisProtections', { value: committedLinks });
  }
  // Preserve the historical callable-write contract used by owner-turn
  // expiry paths; batches additionally invoke its attached validation phase.
  EFFECTS_OBJECT_DEFINE_PROPERTY(write, 'validate', {
    value: validateUnchangedDestination,
    enumerable: false,
    configurable: false,
    writable: false
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(write, 'validateDestination', {
    value: validateDestinationDescriptor,
    enumerable: false,
    configurable: false,
    writable: false
  });
  return write;
}

/** Apply or refresh exactly one protector→recipient relation. */
function readOwnAegisProtectionOption(options) {
  if (options === null || typeof options !== 'object' || EFFECTS_ARRAY_IS_ARRAY(options)) {
    throw new TypeError('Aegis protection options must be a record');
  }
  const descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(options, 'sacredOathExtended');
  if (!descriptor) {
    if ('sacredOathExtended' in options) {
      throw new TypeError('sacredOathExtended must be an own boolean data property');
    }
    return false;
  }
  if (!effectsHasOwnProperty(descriptor, 'value')
      || typeof descriptor.value !== 'boolean') {
    throw new TypeError('sacredOathExtended must be an own boolean data property');
  }
  return descriptor.value;
}

/**
 * Prepare a complete Aegis recipient batch without mutating any participant.
 * Every recipient ledger and destination is validated before the returned
 * commit can write the first ledger. This keeps a read-only later recipient
 * from leaving an earlier recipient protected after the action has failed.
 */
function prepareAegisProtectionBatch(recipients, protector, options = {}) {
  const sacredOathExtended = readOwnAegisProtectionOption(options);
  if (!EFFECTS_ARRAY_IS_ARRAY(recipients) || recipients.length < 1 || recipients.length > 2) {
    const error = new TypeError('Aegis protection requires a complete one- or two-recipient array');
    error.code = 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID';
    throw error;
  }
  // Admit only identities produced by makeCombatant() or the Engine's
  // private own-data preview clone. A Proxy wrapper is never branded and is
  // rejected before downstream property or descriptor reflection can execute.
  assertEngineOwnedAegisParticipant(protector, 'Aegis protector');
  assertRealCombatantTarget(protector, 'Aegis protector');
  if (!protector || protector.id == null || protector.side == null) {
    const error = new TypeError('Aegis protection requires an explicit protector identity');
    error.code = 'STRATEGY_AEGIS_PROTECTION_PARTICIPANT_INVALID';
    throw error;
  }
  if (protector.alive !== true || !(Number(protector.hp) > 0)) {
    const error = new Error('Aegis activation requires a living recipient and protector');
    error.code = 'STRATEGY_AEGIS_PROTECTION_PARTICIPANT_NOT_LIVING';
    throw error;
  }

  const recipientIds = new EFFECTS_SET_CONSTRUCTOR();
  const staged = [];
  const duration = sacredOathExtended ? 2 : 1;
  for (let index = 0; index < recipients.length; index += 1) {
    const slot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipients, String(index));
    if (!slot || !effectsHasOwnProperty(slot, 'value')) {
      const error = new TypeError('Aegis recipient batch must contain dense own data slots');
      error.code = 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID';
      error.index = index;
      throw error;
    }
    const recipient = slot.value;
    assertEngineOwnedAegisParticipant(recipient, 'Aegis recipient');
    assertRealCombatantTarget(recipient, 'Aegis recipient');
    if (!recipient || recipient.id == null || recipient.side == null) {
      const error = new TypeError('Aegis protection requires explicit recipient identities');
      error.code = 'STRATEGY_AEGIS_PROTECTION_PARTICIPANT_INVALID';
      error.index = index;
      throw error;
    }
    const recipientId = String(recipient.id);
    if (effectsSetHas(recipientIds, recipientId)) {
      const error = new Error('Aegis protection recipient IDs must be unique');
      error.code = 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID';
      error.recipientId = recipientId;
      throw error;
    }
    effectsSetAdd(recipientIds, recipientId);
    if (recipientId === String(protector.id) || String(recipient.side) !== String(protector.side)) {
      const error = new Error('Aegis recipient and protector must be distinct members of the same team');
      error.code = 'STRATEGY_AEGIS_PROTECTION_PAIR_INVALID';
      error.recipientId = recipientId;
      throw error;
    }
    if (recipient.alive !== true || !(Number(recipient.hp) > 0)) {
      const error = new Error('Aegis activation requires a living recipient and protector');
      error.code = 'STRATEGY_AEGIS_PROTECTION_PARTICIPANT_NOT_LIVING';
      error.recipientId = recipientId;
      throw error;
    }

    const destination = inspectAegisProtectionWriteDestination(recipient);
    assertEngineOwnedAegisLedger(recipient, destination);
    const sourceLinks = validateAegisProtectionState(recipient);
    const links = cloneAegisProtectionLinks(sourceLinks) || [];
    const foreign = [];
    let prior = null;
    for (let linkIndex = 0; linkIndex < links.length; linkIndex += 1) {
      const link = links[linkIndex];
      if (link.actionsRemaining > 0
          && String(link.protectorId) !== String(protector.id)) {
        effectsAppendArrayValue(foreign, link);
      }
      if (String(link.protectorId) === String(protector.id)) prior = link;
    }
    if (foreign.length) {
      const error = new Error(`Aegis already has an active different protector on recipient ${recipient.id}; replacement priority is unresolved`);
      error.code = 'STRATEGY_AEGIS_MULTIPLE_PROTECTORS_UNRESOLVED';
      error.recipientId = recipientId;
      const protectorIds = [];
      for (let foreignIndex = 0; foreignIndex < foreign.length; foreignIndex += 1) {
        effectsAppendArrayValue(protectorIds, String(foreign[foreignIndex].protectorId));
      }
      error.protectorIds = protectorIds;
      throw error;
    }
    const next = { protectorId: String(protector.id), actionsRemaining: duration,
      sacredOathExtended, source: 'Aegis Intervention' };
    if (prior) {
      prior.protectorId = next.protectorId;
      prior.actionsRemaining = next.actionsRemaining;
      prior.sacredOathExtended = next.sacredOathExtended;
      prior.source = next.source;
    } else {
      effectsAppendArrayValue(links, next);
    }

    // Crucially, this verifies the original destination descriptor now, not
    // only a structuredClone whose descriptor attributes may be normalized.
    const write = prepareAegisProtectionStateWrite(recipient, links);
    effectsAppendArrayValue(staged, {
      recipient,
      write,
      result: { effect: 'aegis_intervention_protection', recipientId,
        protectorId: String(protector.id), actionsRemaining: duration, sacredOathExtended,
        refreshed: prior !== null, refreshScope: 'same_protector_recipient_pair' }
    });
  }

  let committed = false;
  return EFFECTS_OBJECT_FREEZE({
    reprepare() {
      if (committed) {
        const error = new Error('Aegis protection batch has already been committed');
        error.code = 'STRATEGY_AEGIS_BATCH_ALREADY_COMMITTED';
        throw error;
      }
      // The protector's own action clock may legitimately advance/remove its
      // prior link after this batch's early authorization preflight. Preserve
      // the original destination descriptor contract, then rebuild the linked
      // ledger from the post-clock event state before the grant commit.
      for (let index = 0; index < staged.length; index += 1) {
        staged[index].write.validateDestination();
      }
      const reprepareRecipients = [];
      for (let index = 0; index < staged.length; index += 1) {
        effectsAppendArrayValue(reprepareRecipients, staged[index].recipient);
      }
      return prepareAegisProtectionBatch(reprepareRecipients, protector, { sacredOathExtended });
    },
    commit() {
      if (committed) {
        const error = new Error('Aegis protection batch has already been committed');
        error.code = 'STRATEGY_AEGIS_BATCH_ALREADY_COMMITTED';
        throw error;
      }
      // Revalidate every original recipient ledger/destination immediately
      // before the first write. A caller cannot mutate a later destination
      // between prepare and commit and turn a validated batch into a partial
      // cross-recipient update.
      for (let index = 0; index < staged.length; index += 1) staged[index].write.validate();
      for (let index = 0; index < staged.length; index += 1) staged[index].write();
      committed = true;
      const results = [];
      for (let index = 0; index < staged.length; index += 1) {
        effectsAppendArrayValue(results, { ...staged[index].result });
      }
      return results;
    }
  });
}

function applyAegisProtectionToRecipients(recipients, protector, options = {}) {
  return prepareAegisProtectionBatch(recipients, protector, options).commit();
}

/** Apply or refresh exactly one protector→recipient relation.
 * This public low-level helper preserves the historical plain-data-record
 * contract. Engine resolution uses prepareAegisProtectionBatch() instead,
 * where every multi-recipient participant must carry the private Engine brand.
 */
function applyAegisProtection(recipient, protector, options = {}) {
  const sacredOathExtended = readOwnAegisProtectionOption(options);
  const readParticipant = (unit, label) => {
    if (!unit || typeof unit !== 'object' || EFFECTS_ARRAY_IS_ARRAY(unit)) {
      const error = new TypeError('Aegis protection requires explicit recipient and protector identities');
      error.code = 'STRATEGY_AEGIS_PROTECTION_PARTICIPANT_INVALID';
      throw error;
    }
    const read = field => {
      const descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
      if (!descriptor || !effectsHasOwnProperty(descriptor, 'value')) {
        const error = new TypeError(label + '.' + field + ' must be an own data property');
        error.code = 'STRATEGY_AEGIS_PROTECTION_PARTICIPANT_INVALID';
        throw error;
      }
      return descriptor.value;
    };
    const vacant = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'slotVacant');
    if (vacant && !effectsHasOwnProperty(vacant, 'value')) {
      const error = new TypeError(label + '.slotVacant must be an own data property');
      error.code = 'STRATEGY_AEGIS_PROTECTION_PARTICIPANT_INVALID';
      throw error;
    }
    if (vacant && vacant.value === true) {
      const error = new Error(label + ' cannot be a vacant initiative slot');
      error.code = 'STRATEGY_VACANT_SLOT_NOT_COMBATANT';
      throw error;
    }
    return {
      id: read('id'),
      side: read('side'),
      alive: read('alive'),
      hp: read('hp')
    };
  };
  const recipientState = readParticipant(recipient, 'Aegis recipient');
  const protectorState = readParticipant(protector, 'Aegis protector');
  if (recipientState.id == null || protectorState.id == null
      || recipientState.side == null || protectorState.side == null) {
    const error = new TypeError('Aegis protection requires explicit recipient and protector identities');
    error.code = 'STRATEGY_AEGIS_PROTECTION_PARTICIPANT_INVALID';
    throw error;
  }
  if (String(recipientState.id) === String(protectorState.id)
      || String(recipientState.side) !== String(protectorState.side)) {
    const error = new Error('Aegis recipient and protector must be distinct members of the same team');
    error.code = 'STRATEGY_AEGIS_PROTECTION_PAIR_INVALID';
    throw error;
  }
  if (recipientState.alive !== true || !(Number(recipientState.hp) > 0)
      || protectorState.alive !== true || !(Number(protectorState.hp) > 0)) {
    const error = new Error('Aegis activation requires a living recipient and protector');
    error.code = 'STRATEGY_AEGIS_PROTECTION_PARTICIPANT_NOT_LIVING';
    throw error;
  }
  const sourceLinks = validateAegisProtectionState(recipient);
  const links = cloneAegisProtectionLinks(sourceLinks) || [];
  const foreign = [];
  let prior = null;
  for (let index = 0; index < links.length; index += 1) {
    const link = links[index];
    if (link.actionsRemaining > 0 && String(link.protectorId) !== String(protectorState.id)) {
      effectsAppendArrayValue(foreign, link);
    }
    if (String(link.protectorId) === String(protectorState.id)) prior = link;
  }
  if (foreign.length) {
    const error = new Error('Aegis already has an active different protector on recipient '
      + String(recipientState.id) + '; replacement priority is unresolved');
    error.code = 'STRATEGY_AEGIS_MULTIPLE_PROTECTORS_UNRESOLVED';
    error.recipientId = String(recipientState.id);
    const protectorIds = [];
    for (let index = 0; index < foreign.length; index += 1) {
      effectsAppendArrayValue(protectorIds, String(foreign[index].protectorId));
    }
    error.protectorIds = protectorIds;
    throw error;
  }
  const duration = sacredOathExtended ? 2 : 1;
  const next = {
    protectorId: String(protectorState.id),
    actionsRemaining: duration,
    sacredOathExtended,
    source: 'Aegis Intervention'
  };
  if (prior) {
    prior.protectorId = next.protectorId;
    prior.actionsRemaining = next.actionsRemaining;
    prior.sacredOathExtended = next.sacredOathExtended;
    prior.source = next.source;
  } else {
    effectsAppendArrayValue(links, next);
  }
  const write = prepareAegisProtectionStateWrite(recipient, links);
  write.validate();
  write();
  return {
    effect: 'aegis_intervention_protection',
    recipientId: String(recipientState.id),
    protectorId: String(protectorState.id),
    actionsRemaining: duration,
    sacredOathExtended,
    refreshed: prior !== null,
    refreshScope: 'same_protector_recipient_pair'
  };
}
/** Decrement links after the protector completes an action, like other applier-owned effects. */
function inspectEngineOwnedEmptyAegisNoopParticipant(participant) {
  // Only the exact Engine-branded identity can be considered. A Proxy wrapper,
  // replacement array, inherited field, or accessor remains on the ordinary
  // strict Aegis participant/ledger path.
  if (!participant || typeof participant !== 'object' || EFFECTS_ARRAY_IS_ARRAY(participant)
      || !effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, participant)) return false;
  let prototype;
  try {
    prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(participant);
  } catch (_reflectionError) {
    return false;
  }
  if (prototype !== EFFECTS_OBJECT_PROTOTYPE && prototype !== null) return false;

  const readOwnData = key => {
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(participant, key);
    } catch (_reflectionError) {
      return null;
    }
    return descriptor && effectsHasOwnProperty(descriptor, 'value') ? descriptor : null;
  };
  const id = readOwnData('id');
  const side = readOwnData('side');
  const hp = readOwnData('hp');
  const alive = readOwnData('alive');
  // slotVacant is optional, but only a genuinely absent descriptor or
  // an own-data false value is safe for this no-op. Keep accessor/reflection
  // failure distinct from absence so it falls through to strict rejection.
  let vacant;
  try {
    vacant = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(participant, 'slotVacant');
  } catch (_reflectionError) {
    return false;
  }
  if (vacant && (!effectsHasOwnProperty(vacant, 'value') || vacant.value === true)) return false;
  const ledgerDescriptor = readOwnData('aegisProtections');
  if (!id || !side || !hp || !alive || !ledgerDescriptor
      || (typeof id.value !== 'string'
        && !(typeof id.value === 'number' && EFFECTS_NUMBER_IS_FINITE(id.value)))
      || (typeof side.value !== 'string'
        && !(typeof side.value === 'number' && EFFECTS_NUMBER_IS_FINITE(side.value)))
      || typeof hp.value !== 'number' || !EFFECTS_NUMBER_IS_FINITE(hp.value) || hp.value < 0
      || typeof alive.value !== 'boolean') return false;

  const ledger = ledgerDescriptor.value;
  if (!EFFECTS_ARRAY_IS_ARRAY(ledger)
      || !effectsWeakSetHas(ENGINE_OWNED_AEGIS_LEDGERS, ledger)) return false;
  let lengthDescriptor;
  let keys;
  try {
    lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(ledger, 'length');
    keys = EFFECTS_REFLECT_OWN_KEYS(ledger);
  } catch (_reflectionError) {
    return false;
  }
  // Engine-created ledgers are frozen and privately branded. Requiring the
  // exact empty-array descriptor surface prevents an altered/replaced value
  // from being treated as a safe no-op.
  return !!lengthDescriptor && effectsHasOwnProperty(lengthDescriptor, 'value')
    && lengthDescriptor.value === 0
    && lengthDescriptor.writable === false
    && lengthDescriptor.enumerable === false
    && lengthDescriptor.configurable === false
    && keys.length === 1 && keys[0] === 'length';
}

function advanceAegisProtectionAction(units, protectorId) {
  const expired = [];
  const pendingWrites = [];
  let unitList;
  if (EFFECTS_ARRAY_IS_ARRAY(units)) {
    unitList = [];
    for (let index = 0; index < units.length; index += 1) {
      effectsWriteArrayIndex(unitList, index, units[index]);
    }
  } else {
    unitList = EFFECTS_ARRAY_FROM(units || []);
  }
  const protectorKey = (typeof protectorId === 'string'
      || (typeof protectorId === 'number' && EFFECTS_NUMBER_IS_FINITE(protectorId))
      || typeof protectorId === 'bigint')
    ? String(protectorId) : null;
  if (protectorKey === null) throw new TypeError('Aegis protector identity must be a string or finite number');
  // Aegis expiry is an Engine-owned state transition. Admit the whole roster
  // by identity before inspecting any participant ledger: a Proxy wrapping an
  // otherwise valid recipient is not the branded combatant and may execute
  // arbitrary code from descriptor traps during a multi-recipient preflight.
  // The no-Aegis detached-preview path is handled by advanceApplierAction()
  // without invoking this function.
  const emptyNoopParticipants = [];
  for (let index = 0; index < unitList.length; index += 1) {
    const participant = unitList[index];
    if (inspectEngineOwnedEmptyAegisNoopParticipant(participant)) {
      effectsAppendArrayValue(emptyNoopParticipants, participant);
      continue;
    }
    assertEngineOwnedAegisParticipant(participant, 'Aegis expiry participant ' + index);
  }
  // Stage and preflight every recipient ledger before replacing any of them.
  // A read-only or malformed later recipient must not leave earlier clocks
  // decremented by a partially completed protector action.
  for (let recipientIndex = 0; recipientIndex < unitList.length; recipientIndex += 1) {
    const recipient = unitList[recipientIndex];
    if (!recipient || typeof recipient !== 'object') continue;
    let isEmptyNoopParticipant = false;
    for (let emptyIndex = 0; emptyIndex < emptyNoopParticipants.length; emptyIndex += 1) {
      if (emptyNoopParticipants[emptyIndex] === recipient) {
        isEmptyNoopParticipant = true;
        break;
      }
    }
    if (isEmptyNoopParticipant) {
      if (!inspectEngineOwnedEmptyAegisNoopParticipant(recipient)) {
        const error = new TypeError('Engine-owned empty Aegis ledger changed during expiry preflight');
        error.code = 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED';
        throw error;
      }
      continue;
    }
    // Preflight destination writability before ledger ownership: this preserves
    // the stable state-invalid contract for read-only slots, while a writable
    // but untrusted nested Proxy is rejected before its array traps can run.
    const descriptor = inspectAegisProtectionWriteDestination(recipient);
    assertEngineOwnedAegisLedger(recipient, descriptor);
    if (!descriptor) {
      if ('aegisProtections' in recipient) validateAegisProtectionState(recipient);
      continue;
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      validateAegisProtectionState(recipient);
    }
    if (descriptor.value == null) continue;
    const sourceLinks = validateAegisProtectionState(recipient);
    const links = cloneAegisProtectionLinks(sourceLinks);
    let changed = false;
    for (let linkIndex = 0; linkIndex < links.length; linkIndex += 1) {
      const link = links[linkIndex];
      if (link.actionsRemaining > 0 && String(link.protectorId) === protectorKey) {
        link.actionsRemaining -= 1;
        changed = true;
        if (link.actionsRemaining === 0) {
          const recipientIdDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'id');
          const recipientId = recipientIdDescriptor
            && effectsHasOwnProperty(recipientIdDescriptor, 'value')
            && (typeof recipientIdDescriptor.value === 'string'
              || typeof recipientIdDescriptor.value === 'number')
            ? String(recipientIdDescriptor.value) : null;
          effectsAppendArrayValue(expired, { recipientId, protectorId: protectorKey, source: 'Aegis Intervention' });
        }
      } else if (link.actionsRemaining === 0) {
        changed = true;
      }
    }
    const retained = [];
    for (let linkIndex = 0; linkIndex < links.length; linkIndex += 1) {
      const link = links[linkIndex];
      if (link.actionsRemaining > 0) effectsAppendArrayValue(retained, link);
    }
    if (changed) effectsAppendArrayValue(pendingWrites, prepareAegisProtectionStateWrite(recipient, retained));
  }
  for (let writeIndex = 0; writeIndex < pendingWrites.length; writeIndex += 1) {
    pendingWrites[writeIndex].validate();
  }
  for (let writeIndex = 0; writeIndex < pendingWrites.length; writeIndex += 1) {
    pendingWrites[writeIndex]();
  }
  return expired;
}

function applyLoggedDamage(target, options = {}) {
  const failLoggedDamageInput = (code, message) => {
    const error = new TypeError(message);
    error.code = code;
    throw error;
  };
  if (!options || typeof options !== 'object' || EFFECTS_ARRAY_IS_ARRAY(options)) {
    failLoggedDamageInput('STRATEGY_LOGGED_DAMAGE_INPUT_INCOMPLETE',
      'Logged damage requires an explicit damageInput or complete blocked/dealt pair');
  }

  const failDamageOptions = (code, message) => {
    const error = new TypeError(message);
    error.code = code;
    throw error;
  };
  const ignoreShield = readIgnoreShieldOption(options, failDamageOptions);
  const owns = key => effectsHasOwnProperty(options, key);
  const hasDamageInput = owns('damageInput');
  const hasBlocked = owns('blocked');
  const hasDealt = owns('dealt');
  const hasPairInput = hasBlocked || hasDealt;
  if (hasDamageInput && hasPairInput) {
    failLoggedDamageInput('STRATEGY_LOGGED_DAMAGE_INPUT_AMBIGUOUS',
      'Logged damage must use exactly one input representation: damageInput or blocked/dealt');
  }

  const {
    damageInput,
    blocked,
    dealt,
    source = 'logged-effect',
    tag = 'logged'
  } = options;

  if (hasDamageInput) {
    if (typeof damageInput !== 'number' || !EFFECTS_NUMBER_IS_FINITE(damageInput) || damageInput < 0) {
      failLoggedDamageInput('STRATEGY_LOGGED_DAMAGE_INPUT_INVALID',
        'Logged damageInput must be a finite non-negative number');
    }
    return applyDamage(target, damageInput, { ignoreShield, source, tag });
  }

  if (hasPairInput && ignoreShield) {
    failLoggedDamageInput('STRATEGY_LOGGED_DAMAGE_INPUT_AMBIGUOUS',
      'ignoreShield cannot be combined with a blocked/dealt pair representation');
  }
  if (!hasBlocked || !hasDealt) {
    failLoggedDamageInput('STRATEGY_LOGGED_DAMAGE_INPUT_INCOMPLETE',
      'Logged damage requires both explicit blocked and dealt amounts');
  }
  if (typeof blocked !== 'number' || !EFFECTS_NUMBER_IS_FINITE(blocked) || blocked < 0
      || typeof dealt !== 'number' || !EFFECTS_NUMBER_IS_FINITE(dealt) || dealt < 0) {
    failLoggedDamageInput('STRATEGY_LOGGED_DAMAGE_INPUT_INVALID',
      'Logged blocked and dealt amounts must both be finite non-negative numbers');
  }
  const amount = blocked + dealt;
  if (!EFFECTS_NUMBER_IS_FINITE(amount)) {
    failLoggedDamageInput('STRATEGY_LOGGED_DAMAGE_INPUT_INVALID',
      'Combined logged damage amount must be finite');
  }
  return applyDamage(target, amount, { ignoreShield: false, source, tag });
}

function poisonStatusFailure(code, message, { field, reason } = {}) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(message);
  error.code = code;
  if (field !== undefined) error.field = field;
  if (reason !== undefined) error.reason = reason;
  throw error;
}

// The client may expose only the legacy boolean status. Preserve it as an
// active/inactive observation without inventing a duration clock. When the
// Engine does own a duration counter, the boolean is a compatibility
// projection of that counter and must move with it.
function inspectPoisonStatus(unit) {
  let isArray = false;
  if (unit && typeof unit === 'object') {
    try {
      isArray = EFFECTS_ARRAY_IS_ARRAY(unit);
    } catch (_reflectionError) {
      poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
        'Poison status type inspection failed',
        { field: 'unit', reason: 'reflection_failure' });
    }
  }
  if (!unit || typeof unit !== 'object' || isArray) {
    poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
      'Poison status requires a combatant object');
  }
  const readOwnData = field => {
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
    } catch (_reflectionError) {
      poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
        `Poison ${field} descriptor inspection failed`,
        { field, reason: 'reflection_failure' });
    }
    if (!descriptor) {
      // A prototype walk is authoritative only for the exact Engine-owned
      // object recorded by this module. A Proxy around a combatant is a
      // distinct identity and its getPrototypeOf trap cannot prove absence.
      if (!effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, unit)) {
        poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
          `Poison ${field} must be an own data property on a non-Engine-owned target`,
          { field, reason: 'untrusted_missing_own_data' });
      }
      const inherited = effectsHasInheritedOwnDescriptor(unit, field);
      if (inherited.status === 'reflection_failure') {
        poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
          `Poison ${field} inherited-property inspection failed`,
          { field, reason: 'reflection_failure' });
      }
      if (inherited.present) {
        poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
          `Poison ${field} must be an own data property; inherited status is not accepted`,
          { field, reason: 'inherited_property' });
      }
      return null;
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
        `Poison ${field} must be an own data property; accessors are not accepted`,
        { field, reason: 'accessor' });
    }
    return descriptor;
  };
  const turnsDescriptor = readOwnData('poisonTurns');
  const poisonedDescriptor = readOwnData('poisoned');
  const turns = turnsDescriptor ? turnsDescriptor.value : undefined;
  const poisoned = poisonedDescriptor ? poisonedDescriptor.value : undefined;
  if (turnsDescriptor && (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0)) {
    poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
      'Poison turns must be an own nonnegative integer counter',
      { field: 'poisonTurns', reason: 'invalid_value' });
  }
  if (poisonedDescriptor && typeof poisoned !== 'boolean') {
    poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
      'Legacy poisoned status must be an own boolean');
  }
  if (turnsDescriptor && poisonedDescriptor && ((turns > 0) !== poisoned)) {
    poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_CONFLICT',
      'Poison turn counter and legacy boolean status disagree');
  }
  return {
    hasTurnCounter: Boolean(turnsDescriptor),
    turns,
    hasLegacyFlag: Boolean(poisonedDescriptor),
    poisoned,
    turnsDescriptor,
    poisonedDescriptor
  };
}

function samePoisonOwnDataDescriptor(left, right) {
  if (left == null || right == null) return left === right;
  return effectsHasOwnProperty(left, 'value')
    && effectsHasOwnProperty(right, 'value')
    && EFFECTS_OBJECT_IS(left.value, right.value)
    && left.writable === right.writable
    && left.enumerable === right.enumerable
    && left.configurable === right.configurable;
}

function restorePoisonWrite(unit, write) {
  let restored = false;
  try {
    restored = write.beforeDescriptor
      ? EFFECTS_REFLECT_DEFINE_PROPERTY(unit, write.field, write.beforeDescriptor)
      : EFFECTS_REFLECT_DELETE_PROPERTY(unit, write.field);
  } catch (_rollbackError) {
    return false;
  }
  if (!restored) return false;

  // A Proxy may claim define/delete succeeded without restoring the
  // observable own-data state. Confirm the rollback through descriptors.
  let after;
  try {
    after = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, write.field);
  } catch (_reflectionError) {
    return false;
  }
  return samePoisonOwnDataDescriptor(after, write.beforeDescriptor);
}

function writePoisonDataFields(unit, writes, validateAdditionalCommit = null) {
  const attemptedWrites = [];
  let failedWrite = null;
  let failureReason = 'write_failure';
  for (let writeIndex = 0; writeIndex < writes.length; writeIndex += 1) {
    const write = writes[writeIndex];
    effectsAppendArrayValue(attemptedWrites, write);
    let committed = false;
    try {
      committed = EFFECTS_REFLECT_SET(unit, write.field, write.value);
    } catch (_writeError) {
      failedWrite = write;
      break;
    }
    if (!committed) {
      failedWrite = write;
      break;
    }
    let after;
    try {
      after = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, write.field);
    } catch (_reflectionError) {
      failedWrite = write;
      failureReason = 'reflection_failure';
      break;
    }
    const attributesMatch = write.beforeDescriptor
      ? after && after.writable === write.beforeDescriptor.writable
        && after.enumerable === write.beforeDescriptor.enumerable
        && after.configurable === write.beforeDescriptor.configurable
      : after && after.writable === true
        && after.enumerable === true && after.configurable === true;
    if (!after || !effectsHasOwnProperty(after, 'value')
        || !EFFECTS_OBJECT_IS(after.value, write.value) || !attributesMatch) {
      failedWrite = write;
      break;
    }
  }

  if (!failedWrite) {
    for (let writeIndex = 0; writeIndex < writes.length; writeIndex += 1) {
      const write = writes[writeIndex];
      let after;
      try {
        after = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, write.field);
      } catch (_reflectionError) {
        failedWrite = write;
        failureReason = 'reflection_failure';
        break;
      }
      const attributesMatch = write.beforeDescriptor
        ? after && after.writable === write.beforeDescriptor.writable
          && after.enumerable === write.beforeDescriptor.enumerable
          && after.configurable === write.beforeDescriptor.configurable
        : after && after.writable === true
          && after.enumerable === true && after.configurable === true;
      if (!after || !effectsHasOwnProperty(after, 'value')
          || !EFFECTS_OBJECT_IS(after.value, write.value) || !attributesMatch) {
        failedWrite = write;
        break;
      }
    }
  }
  
  // Some callers own a wider transaction read set (for example, cleanse
  // owner/recipient identity). Validate it after Poison writes have been read
  // back but before this helper declares the write committed. Failure reuses
  // the existing exact rollback path below.
  if (!failedWrite && typeof validateAdditionalCommit === 'function') {
    let additionalCommitValid = false;
    try {
      additionalCommitValid = validateAdditionalCommit() === true;
    } catch (_validationError) {
      additionalCommitValid = false;
    }
    if (!additionalCommitValid) {
      failedWrite = writes.length > 0 ? writes[writes.length - 1] : null;
      failureReason = 'read_set_changed';
    }
  }

  if (failedWrite) {
    let rollbackFailureField = null;
    for (let writeIndex = attemptedWrites.length - 1; writeIndex >= 0; writeIndex -= 1) {
      const write = attemptedWrites[writeIndex];
      if (!restorePoisonWrite(unit, write) && rollbackFailureField === null) {
        rollbackFailureField = write.field;
      }
    }
    for (let writeIndex = 0; writeIndex < writes.length; writeIndex += 1) {
      const write = writes[writeIndex];
      let after;
      try {
        after = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, write.field);
      } catch {
        if (rollbackFailureField === null) rollbackFailureField = write.field;
        continue;
      }
      if (!samePoisonOwnDataDescriptor(after, write.beforeDescriptor)
          && rollbackFailureField === null) rollbackFailureField = write.field;
    }
    if (rollbackFailureField !== null) {
      poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
        `Poison ${failedWrite.field} write failed and rollback of ${rollbackFailureField} failed`,
        { field: rollbackFailureField, reason: 'rollback_failure' });
    }
    poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
      `Poison ${failedWrite.field} write failed`,
      { field: failedWrite.field, reason: failureReason });
  }
}
function writePoisonTurns(unit, turns, status = inspectPoisonStatus(unit), validateAdditionalCommit = null) {
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0) {
    poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
      'Poison turns must be a nonnegative integer');
  }
  if (status.turnsDescriptor && status.turnsDescriptor.writable !== true) {
    poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
      'Poison turn counter must be writable for an Engine status transition');
  }
  if (!status.turnsDescriptor) {
    let extensible;
    try {
      extensible = EFFECTS_OBJECT_IS_EXTENSIBLE(unit);
    } catch (_reflectionError) {
      poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
        'Poison turn counter extensibility inspection failed',
        { field: 'poisonTurns', reason: 'reflection_failure' });
    }
    if (!extensible) {
      poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
        'Poison turn counter cannot be added to a non-extensible combatant',
        { field: 'poisonTurns', reason: 'not_extensible' });
    }
  }
  if (status.poisonedDescriptor && status.poisonedDescriptor.writable !== true) {
    poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
      'Legacy poisoned status must be writable when its Engine clock changes');
  }
  const writes = [{
    field: 'poisonTurns',
    value: turns,
    beforeDescriptor: status.turnsDescriptor
  }];
  if (status.hasLegacyFlag) {
    effectsAppendArrayValue(writes, {
      field: 'poisoned',
      value: turns > 0,
      beforeDescriptor: status.poisonedDescriptor
    });
  }
  writePoisonDataFields(unit, writes, validateAdditionalCommit);
  return turns;
}

function writePoisonLegacyFlag(unit, poisoned, status = inspectPoisonStatus(unit), validateAdditionalCommit = null) {
  if (typeof poisoned !== 'boolean' || !status.poisonedDescriptor
      || status.poisonedDescriptor.writable !== true) {
    poisonStatusFailure('STRATEGY_POISON_STATUS_STATE_INVALID',
      'Legacy poisoned status must be an own writable boolean for an Engine cleanse',
      { field: 'poisoned', reason: 'not_writable' });
  }
  writePoisonDataFields(unit, [{
    field: 'poisoned',
    value: poisoned,
    beforeDescriptor: status.poisonedDescriptor
  }], validateAdditionalCommit);
  return poisoned;
}

function isPoisonActive(unit) {
  const status = inspectPoisonStatus(unit);
  return status.hasTurnCounter ? status.turns > 0
    : status.hasLegacyFlag && status.poisoned === true;
}

function applyHeal(target, amount, { poisoned, source = 'heal' } = {}) {
  assertRealCombatantTarget(target, 'healing');
  if (!(amount >= 0) || !EFFECTS_NUMBER_IS_FINITE(amount)) throw new TypeError('Heal must be finite and non-negative');
  if (!target.alive) return { source, input: amount, healed: 0, ignored: true };
  const poisonReductionActive = poisoned === undefined ? isPoisonActive(target) : poisoned;
  const miracleThreadHealCut = inspectMiracleThreadHealCut(target, {
    required: false, writable: false, rejectInherited: true,
    errorCode: 'STRATEGY_HEAL_STATUS_STATE_INVALID',
    errorMessage: 'Heal requires a safe-integer own-data Miracle Thread reduction counter',
    errorConstructor: Error
  });
  const effective = amount * (poisonReductionActive ? 0.5 : 1) * (miracleThreadHealCut > 0 ? 0.5 : 1);
  const before = target.hp; target.hp = EFFECTS_MATH_MIN(target.maxHP, target.hp + effective);
  return { source, input: amount, healed: target.hp - before, hpBefore: before, hpAfter: target.hp };
}
// Read only own data properties from caller-supplied Heal option records.
// Ordinary accessors are never invoked; Proxy reflection traps may execute,
// but thrown reflection exceptions are normalized to the helper's fixed error.
function readOwnHealOption(options, field, fail, descriptor) {
  let resolvedDescriptor = descriptor;
  if (arguments.length < 4) {
    try {
      resolvedDescriptor = Object.getOwnPropertyDescriptor(options, field);
    } catch (_reflectionError) {
      fail(field);
    }
  }
  if (!resolvedDescriptor) {
    let inherited;
    try {
      inherited = field in options;
    } catch (_reflectionError) {
      fail(field);
    }
    if (inherited) fail(field);
    return { present: false, value: undefined };
  }
  if (!effectsHasOwnProperty(resolvedDescriptor, 'value')) {
    fail(field);
  }
  return { present: true, value: resolvedDescriptor.value };
}
function applyLoggedHeal(target, options = {}) {
  const failLoggedHealInput = (code, message, field = undefined) => {
    const error = new TypeError(message);
    error.code = code;
    if (field !== undefined) error.field = field;
    throw error;
  };

  if (!options || typeof options !== 'object' || EFFECTS_ARRAY_IS_ARRAY(options)) {
    failLoggedHealInput('STRATEGY_LOGGED_HEAL_INPUT_INCOMPLETE',
      'Logged heal requires an explicit input or already-applied healed amount');
  }

  const read = field => readOwnHealOption(options, field, invalidField);
  const invalidField = field => failLoggedHealInput(
    'STRATEGY_LOGGED_HEAL_INPUT_INVALID',
    'Logged heal option ' + field + ' must be an own data property', field);
  // Keep the original incomplete/ambiguous precedence before reading values.
  // Descriptor inspection identifies own representations without executing getters.
  let inputDescriptor;
  let healedDescriptor;
  try {
    inputDescriptor = Object.getOwnPropertyDescriptor(options, 'input');
    healedDescriptor = Object.getOwnPropertyDescriptor(options, 'healed');
  } catch (_reflectionError) {
    invalidField('input|healed');
  }
  const hasInput = !!inputDescriptor;
  const hasHealed = !!healedDescriptor;
  if (hasInput && hasHealed) {
    failLoggedHealInput('STRATEGY_LOGGED_HEAL_INPUT_AMBIGUOUS',
      'Logged heal must use exactly one input representation: input or healed');
  }
  if (!hasInput && !hasHealed) {
    failLoggedHealInput('STRATEGY_LOGGED_HEAL_INPUT_INCOMPLETE',
      'Logged heal requires exactly one explicit input or healed amount');
  }

  const inputOption = readOwnHealOption(options, 'input', invalidField, inputDescriptor);
  const healedOption = readOwnHealOption(options, 'healed', invalidField, healedDescriptor);
  const sourceOption = read('source');
  const input = inputOption.value;
  const healed = healedOption.value;
  const source = sourceOption.value === undefined ? 'logged-heal' : sourceOption.value;
  const amount = hasInput ? input : healed;
  if (typeof amount !== 'number' || !EFFECTS_NUMBER_IS_FINITE(amount) || amount < 0) {
    failLoggedHealInput('STRATEGY_LOGGED_HEAL_INPUT_INVALID',
      'Logged ' + (hasInput ? 'input' : 'already-applied healed') + ' amount must be a finite non-negative number',
      hasInput ? 'input' : 'healed');
  }

  if (hasInput) return applyHeal(target, input, { source });
  if (!target.alive) return { source, input: healed, healed: 0, ignored: true };
  const before = target.hp; target.hp = EFFECTS_MATH_MIN(target.maxHP, target.hp + healed);
  return { source, input: healed, healed: target.hp - before, hpBefore: before, hpAfter: target.hp, observedAppliedAmount: true };
}

// Captured Heal skill formula has a stable 5% target-max-HP base, but the
// observed actual/raw ratio varies materially across combatants (for example
// 1.30x without Poison and 1.5625x before Poison's 50% reduction). Therefore
// the native caller must supply a complete state-derived composite multiplier;
// the engine must never silently assume 1.0. Generic passive/lifesteal healing
// continues to use applyHeal instead.
function applySkillHeal(target, options = undefined) {
  const failSkillHealOption = field => {
    const error = new TypeError('Skill Heal option ' + field + ' must be an own data property');
    error.code = 'STRATEGY_HEAL_OPTIONS_INVALID';
    error.field = field;
    throw error;
  };
  if (options === undefined) options = {};
  else if (options === null) failSkillHealOption('options');
  else if (typeof options !== 'object' && typeof options !== 'function') options = Object(options);
  const rateOption = readOwnHealOption(options, 'rate', failSkillHealOption);
  const multiplierOption = readOwnHealOption(options, 'healMultiplier', failSkillHealOption);
  const completeOption = readOwnHealOption(options, 'healMultiplierComplete', failSkillHealOption);
  const stageOption = readOwnHealOption(options, 'healMultiplierStage', failSkillHealOption);
  const sourceOption = readOwnHealOption(options, 'source', failSkillHealOption);
  const rate = rateOption.value === undefined ? 0.05 : rateOption.value;
  const healMultiplier = multiplierOption.value;
  const healMultiplierComplete = completeOption.value === undefined ? false : completeOption.value;
  const healMultiplierStage = stageOption.value;
  const source = sourceOption.value === undefined ? 'Heal' : sourceOption.value;
  assertRealCombatantTarget(target, 'skill healing');
  if (!target || typeof target !== 'object') throw new TypeError('Skill Heal requires a target');
  if (!(target.maxHP > 0) || !EFFECTS_NUMBER_IS_FINITE(target.maxHP) || !EFFECTS_NUMBER_IS_FINITE(target.hp)
      || target.hp < 0 || target.hp > target.maxHP || target.alive !== (target.hp > 0)) {
    throw new TypeError('Skill Heal requires valid target HP state');
  }
  if (typeof rate !== 'number' || !(rate > 0) || !EFFECTS_NUMBER_IS_FINITE(rate) || rate > 1) {
    throw new TypeError('Skill Heal rate must be in (0,1]');
  }
  // Use the shared descriptor-safe reader so own accessors and inherited
  // Poison fields fail closed without executing caller-controlled getters.
  // Preserve Heal's public error contract at this boundary.
  let poisonStatus;
  try {
    poisonStatus = inspectPoisonStatus(target);
  } catch (error) {
    const mapped = new Error('Skill Heal requires valid recipient Poison state');
    mapped.code = error?.code === 'STRATEGY_POISON_STATUS_STATE_CONFLICT'
      ? 'STRATEGY_HEAL_STATUS_STATE_CONFLICT'
      : error?.reason === 'untrusted_missing_own_data'
        ? 'STRATEGY_HEAL_STATUS_STATE_INCOMPLETE'
        : 'STRATEGY_HEAL_STATUS_STATE_INVALID';
    mapped.field = 'poisonTurns|poisoned';
    throw mapped;
  }
  if (!poisonStatus.hasTurnCounter && !poisonStatus.hasLegacyFlag) {
    const error = new Error('Skill Heal requires explicit recipient Poison state (poisonTurns or poisoned)');
    error.code = 'STRATEGY_HEAL_STATUS_STATE_INCOMPLETE';
    error.field = 'poisonTurns|poisoned';
    throw error;
  }
  const miracleThreadHealCut = inspectMiracleThreadHealCut(target, {
    required: true, writable: false, rejectInherited: true,
    errorCode: 'STRATEGY_HEAL_STATUS_STATE_INVALID',
    missingCode: 'STRATEGY_HEAL_STATUS_STATE_INCOMPLETE',
    errorMessage: 'Heal requires a safe-integer own-data Miracle Thread reduction counter',
    errorConstructor: Error,
    missingMessage: 'Skill Heal requires explicit recipient Miracle Thread reduction state'
  });
  if (typeof healMultiplier !== 'number' || !EFFECTS_NUMBER_IS_FINITE(healMultiplier) || healMultiplier <= 0
      || healMultiplierComplete !== true || healMultiplierStage !== 'pre_poison') {
    const error = new Error('Skill Heal requires a complete positive state-derived pre_poison healMultiplier; no neutral default is assumed');
    error.code = 'STRATEGY_HEAL_MULTIPLIER_INCOMPLETE';
    throw error;
  }
  if (!target.alive) return { source, status: 'target_not_alive', rawHeal: 0, healed: 0, ignored: true };
  const rawHeal = jsRound(target.maxHP * rate);
  const amplifiedHeal = jsRound(rawHeal * healMultiplier);
  const poisoned = poisonStatus.hasTurnCounter
    ? poisonStatus.turns > 0 : poisonStatus.poisoned === true;
  const miracleThreadReduced = miracleThreadHealCut > 0;
  const afterPoison = poisoned ? jsRound(amplifiedHeal * 0.5) : amplifiedHeal;
  const appliedInput = miracleThreadReduced ? jsRound(afterPoison * 0.5) : afterPoison;
  const applied = applyLoggedHeal(target, { healed: appliedInput, source });
  return { ...applied, rate, rawHeal, healMultiplier, healMultiplierStage, amplifiedHeal, afterPoison, appliedInput,
    poisonReduced: poisoned, miracleThreadReduced };
}

function addPoison(target, turns = 3) {
  assertRealCombatantTarget(target, 'Poison');
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 1) {
    throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Poison duration must be a positive safe integer number of owner turns');
  }
  const status = inspectPoisonStatus(target);
  const currentTurns = status.hasTurnCounter ? status.turns : 0;
  writePoisonTurns(target, EFFECTS_MATH_MAX(currentTurns, turns), status);
}
function bleedStatusFailure(reason, field, message) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(message || 'Bleed counters must be own writable data properties');
  error.code = 'STRATEGY_BLEED_STATUS_STATE_INVALID';
  error.field = field;
  error.reason = reason;
  throw error;
}

function inspectBleedStatus(target) {
  let stacksDescriptor, turnsDescriptor;
  try {
    stacksDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'bleedStacks');
    turnsDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'bleedTurns');
  } catch (_reflectionError) {
    bleedStatusFailure('reflection_failure', 'bleedStacks/bleedTurns');
  }
  if (!stacksDescriptor) bleedStatusFailure('missing_own_data', 'bleedStacks');
  if (!turnsDescriptor) bleedStatusFailure('missing_own_data', 'bleedTurns');
  if (!effectsHasOwnProperty(stacksDescriptor, 'value')) {
    bleedStatusFailure('accessor', 'bleedStacks');
  }
  if (!effectsHasOwnProperty(turnsDescriptor, 'value')) {
    bleedStatusFailure('accessor', 'bleedTurns');
  }

  const stacks = stacksDescriptor.value;
  const turns = turnsDescriptor.value;
  if (!EFFECTS_NUMBER_IS_INTEGER(stacks) || stacks < 0 || stacks > 3) {
    bleedStatusFailure('invalid_value', 'bleedStacks');
  }
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0) {
    bleedStatusFailure('invalid_value', 'bleedTurns');
  }
  if ((stacks === 0) !== (turns === 0)) {
    bleedStatusFailure('inconsistent_pair', 'bleedStacks/bleedTurns',
      'Bleed stacks and owner-turn duration must both be zero or both be positive');
  }
  if (stacksDescriptor.writable !== true) {
    bleedStatusFailure('not_writable', 'bleedStacks');
  }
  if (turnsDescriptor.writable !== true) {
    bleedStatusFailure('not_writable', 'bleedTurns');
  }
  return {
    stacks, turns,
    stacksDescriptor, turnsDescriptor
  };
}

function sameBleedOwnDataDescriptor(actual, expected) {
  return !!actual && !!expected
    && effectsHasOwnProperty(actual, 'value')
    && effectsHasOwnProperty(expected, 'value')
    && EFFECTS_OBJECT_IS(actual.value, expected.value)
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable;
}

function restoreBleedWrite(target, write) {
  let restored = false;
  try {
    restored = EFFECTS_REFLECT_DEFINE_PROPERTY(target, write.field, write.beforeDescriptor);
  } catch (_rollbackError) {
    return false;
  }
  if (!restored) return false;
  let after;
  try {
    after = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, write.field);
  } catch (_reflectionError) {
    return false;
  }
  return sameBleedOwnDataDescriptor(after, write.beforeDescriptor);
}

function writeBleedDataFields(target, writes) {
  const attemptedWrites = [];
  let failedWrite = null;
  let failureReason = 'write_failure';

  function postconditionFailure(write) {
    let after;
    try {
      after = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, write.field);
    } catch (_reflectionError) {
      return 'reflection_failure';
    }
    const expected = {
      value: write.value,
      writable: write.beforeDescriptor.writable,
      enumerable: write.beforeDescriptor.enumerable,
      configurable: write.beforeDescriptor.configurable
    };
    return sameBleedOwnDataDescriptor(after, expected) ? null : 'write_failure';
  }

  for (let writeIndex = 0; writeIndex < writes.length; writeIndex += 1) {
    const write = writes[writeIndex];
    effectsAppendArrayValue(attemptedWrites, write);
    let committed = false;
    try {
      committed = EFFECTS_REFLECT_SET(target, write.field, write.value);
    } catch (_writeError) {
      failedWrite = write;
      break;
    }
    if (!committed) {
      failedWrite = write;
      break;
    }
    const postcondition = postconditionFailure(write);
    if (postcondition !== null) {
      failedWrite = write;
      failureReason = postcondition;
      break;
    }
  }

  if (!failedWrite) {
    for (let writeIndex = 0; writeIndex < writes.length; writeIndex += 1) {
      const write = writes[writeIndex];
      const postcondition = postconditionFailure(write);
      if (postcondition !== null) {
        failedWrite = write;
        failureReason = postcondition;
        break;
      }
    }
  }

  if (failedWrite) {
    for (let writeIndex = attemptedWrites.length - 1; writeIndex >= 0; writeIndex -= 1) {
      restoreBleedWrite(target, attemptedWrites[writeIndex]);
    }
    let rollbackFailureField = null;
    for (let writeIndex = 0; writeIndex < writes.length; writeIndex += 1) {
      const write = writes[writeIndex];
      let after;
      try {
        after = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, write.field);
      } catch (_reflectionError) {
        rollbackFailureField = write.field;
        break;
      }
      if (!sameBleedOwnDataDescriptor(after, write.beforeDescriptor)) {
        rollbackFailureField = write.field;
        break;
      }
    }
    if (rollbackFailureField !== null) {
      bleedStatusFailure('rollback_failure', rollbackFailureField,
        `Bleed ${failedWrite.field} write failed and rollback of ${rollbackFailureField} failed`);
    }
    bleedStatusFailure(failureReason, failedWrite.field,
      `Bleed ${failedWrite.field} write failed`);
  }
}
function addBleed(target, stacks = 1, turns = 2) {
  assertRealCombatantTarget(target, 'Bleed');
  if (!EFFECTS_NUMBER_IS_INTEGER(stacks) || stacks < 1) throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Bleed stacks must be a positive integer');
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 1) {
    throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Bleed duration must be a positive safe integer number of owner turns');
  }
  const current = inspectBleedStatus(target);
  const nextStacks = clamp(current.stacks + stacks, 0, 3);
  const nextTurns = EFFECTS_MATH_MAX(current.turns, turns);

  // Commit the paired counters as one verified transition. A successful
  // Proxy set trap is not proof that the requested state was stored, and a
  // later setter must not be allowed to invalidate the earlier counter.
  writeBleedDataFields(target, [
    { field: 'bleedStacks', value: nextStacks, beforeDescriptor: current.stacksDescriptor },
    { field: 'bleedTurns', value: nextTurns, beforeDescriptor: current.turnsDescriptor }
  ]);
}
// Capture Burn transaction primitives before any caller-owned status Proxy can run a trap.
const BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const BURN_STATUS_CREATE = Object.create;
const BURN_STATUS_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const BURN_STATUS_OBJECT_IS = Object.is;
const BURN_STATUS_ARRAY_INCLUDES = Array.prototype.includes;
const BURN_STATUS_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const BURN_STATUS_NUMBER_IS_FINITE = Number.isFinite;
const BURN_STATUS_STRING_CONSTRUCTOR = String;
const BURN_STATUS_ERROR_CONSTRUCTOR = Error;
const BURN_STATUS_TYPE_ERROR_CONSTRUCTOR = TypeError;
const BURN_STATUS_REFLECT_APPLY = Reflect.apply;
const BURN_STATUS_REFLECT_SET = Reflect.set;
const BURN_STATUS_REFLECT_DEFINE_PROPERTY = Reflect.defineProperty;

function burnStatusHasOwn(value, key) {
  return BURN_STATUS_REFLECT_APPLY(BURN_STATUS_HAS_OWN_PROPERTY, value, [key]);
}
function burnStatusArrayIncludes(values, value) {
  return BURN_STATUS_REFLECT_APPLY(BURN_STATUS_ARRAY_INCLUDES, values, [value]);
}

function burnStatusFailure(reason, field) {
  const error = new BURN_STATUS_TYPE_ERROR_CONSTRUCTOR('Burn state requires own writable data fields and a safe-integer owner-turn clock');
  error.code = 'STRATEGY_BURN_STATUS_STATE_INVALID';
  error.field = field;
  error.reason = reason;
  throw error;
}

function inspectBurnStatus(target, {
  failure = burnStatusFailure,
  writableFields = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending']
} = {}) {
  const fields = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
  const descriptors = BURN_STATUS_CREATE(null);
  for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
    const field = fields[fieldIndex];
    let descriptor;
    try {
      descriptor = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(target, field);
    } catch (_reflectionError) {
      failure('reflection_failure', field);
    }
    if (!descriptor) failure('missing_own_data', field);
    if (!burnStatusHasOwn(descriptor, 'value')) {
      failure('accessor', field);
    }
    if (burnStatusArrayIncludes(writableFields, field) && descriptor.writable !== true) {
      failure('not_writable', field);
    }
    descriptors[field] = descriptor;
  }

  const turns = descriptors.burnTurns.value;
  if (!BURN_STATUS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0) {
    failure('invalid_value', 'burnTurns');
  }
  for (let fieldIndex = 1; fieldIndex < fields.length; fieldIndex += 1) {
    const field = fields[fieldIndex];
    if (typeof descriptors[field].value !== 'boolean') {
      failure('invalid_value', field);
    }
  }
  return {
    turns,
    outgoingDamagePenaltyActive: descriptors.burnDamagePenaltyActive.value,
    actionPending: descriptors.burnActionPending.value,
    descriptors,
    failure
  };
}

function sameBurnOwnDataDescriptor(actual, expected) {
  if (actual == null || expected == null) return actual == null && expected == null;
  return burnStatusHasOwn(actual, 'value')
    && burnStatusHasOwn(expected, 'value')
    && BURN_STATUS_OBJECT_IS(actual.value, expected.value)
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable;
}

function writeBurnStatusFields(target, updates, status, failure = status.failure, transactionGuard = null) {
  const fields = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
  const expected = BURN_STATUS_CREATE(null);
  for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
    const field = fields[fieldIndex];
    const before = status.descriptors[field];
    expected[field] = burnStatusHasOwn(updates, field)
      ? { ...before, value: updates[field] }
      : before;
  }

  let failureField = null;
  let failureReason = null;
  const markFailure = (field, reason) => {
    if (failureField === null) {
      failureField = field;
      failureReason = reason;
    }
  };
  const matchesDescriptor = (field, descriptor) => {
    let actual;
    try {
      actual = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(target, field);
    } catch (_reflectionError) {
      markFailure(field, 'reflection_failure');
      return false;
    }
    if (!sameBurnOwnDataDescriptor(actual, descriptor)) {
      markFailure(field, 'write_failure');
      return false;
    }
    // Receipt identity is a transaction input too. Revalidate it immediately
    // after every callback-capable status descriptor read so a Proxy write or
    // reflection trap cannot publish a different recipient while the latches
    // commit under the original identity.
    if (transactionGuard !== null) {
      let identityUnchanged = false;
      try {
        identityUnchanged = transactionGuard() === true;
      } catch (_identityReflectionError) {
        identityUnchanged = false;
      }
      if (!identityUnchanged) {
        markFailure('id', 'identity_changed_after_preflight');
        return false;
      }
    }
    return true;
  };

  const rollbackAndFail = () => {
    let rollbackFailureField = null;
    for (let index = fields.length - 1; index >= 0; index -= 1) {
      const field = fields[index];
      try {
        BURN_STATUS_REFLECT_DEFINE_PROPERTY(target, field, status.descriptors[field]);
      } catch (_rollbackError) {
        // The descriptor postcondition below is authoritative.
      }
      // A Proxy may report false after applying the exact original
      // descriptor. The descriptor postcondition, not the trap's boolean
      // result, decides whether this field was actually restored.
      let actual;
      try {
        actual = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(target, field);
      } catch (_reflectionError) {
        if (rollbackFailureField === null) rollbackFailureField = field;
        continue;
      }
      if (!sameBurnOwnDataDescriptor(actual, status.descriptors[field])
          && rollbackFailureField === null) {
        rollbackFailureField = field;
      }
    }

    // A later Proxy restoration trap may mutate a field whose individual
    // rollback postcondition already passed. Verify the complete original
    // Burn tuple only after every restoration trap has completed.
    for (let pass = 0; pass < 2; pass += 1) {
      for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
        const field = fields[fieldIndex];
        let actual;
        try {
          actual = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(target, field);
        } catch (_reflectionError) {
          if (rollbackFailureField === null) rollbackFailureField = field;
          continue;
        }
        if (!sameBurnOwnDataDescriptor(actual, status.descriptors[field])
            && rollbackFailureField === null) {
          rollbackFailureField = field;
        }
      }
    }

    if (rollbackFailureField !== null) {
      failure('rollback_failure', rollbackFailureField);
    }
    failure(failureReason || 'write_failure', failureField || fields[0]);
  };

  // Recheck the complete source tuple twice before the first write. Descriptor
  // traps can re-enter and mutate a field that an earlier read just validated.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      if (!matchesDescriptor(field, status.descriptors[field])) {
        if (failureReason !== 'reflection_failure') {
          failureReason = 'destination_changed_after_preflight';
        }
        rollbackAndFail();
      }
    }
  }

  for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {

    const field = fields[fieldIndex];
    if (!burnStatusHasOwn(updates, field)) continue;
    let accepted = false;
    try {
      accepted = BURN_STATUS_REFLECT_SET(target, field, updates[field]);
    } catch (_writeError) {
      markFailure(field, 'write_failure');
      rollbackAndFail();
    }
    if (!accepted) {
      markFailure(field, 'write_failure');
      rollbackAndFail();
    }
    if (!matchesDescriptor(field, expected[field])) {
      rollbackAndFail();
    }
  }

  // A later set trap or descriptor trap can invalidate a field after its
  // individual postcondition passed. Require two complete tuple scans after
  // every setter and first-pass reflection trap has returned.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let fieldIndex = 0; fieldIndex < fields.length; fieldIndex += 1) {
      const field = fields[fieldIndex];
      if (!matchesDescriptor(field, expected[field])) {
        rollbackAndFail();
      }
    }
  }
}

function burnCleanseStatusFailure(reason, field) {
  if (field !== 'burnTurns') {
    // Latch failures keep the shared Burn status diagnostic; only the clock
    // preserves the long-standing cleanse-specific error contract.
    burnStatusFailure(reason, field);
  }
  const error = new BURN_STATUS_ERROR_CONSTRUCTOR(
    'Burn damage-penalty cleanse requires an explicit nonnegative burnTurns counter'
  );
  error.code = 'STRATEGY_BURN_CLEANSE_STATE_INVALID';
  error.field = 'burnTurns';
  error.reason = reason;
  throw error;
}

function addBurn(target, turns) {
  assertRealCombatantTarget(target, 'Burn');
  if (!BURN_STATUS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 1) {
    throw new BURN_STATUS_TYPE_ERROR_CONSTRUCTOR('Burn duration must be explicitly supplied');
  }
  const current = inspectBurnStatus(target);
  const nextTurns = current.turns > turns ? current.turns : turns;

  // Preflight every destination before the first write. Burn's turn clock and
  // one-action penalty latches are updated together; a bad descriptor must not
  // leave a refreshed clock with stale penalty state (or vice versa).
  writeBurnStatusFields(target, {
    burnTurns: nextTurns,
    burnDamagePenaltyActive: true,
    burnActionPending: false
  }, current, burnStatusFailure);
  return { turns: nextTurns, outgoingDamagePenaltyActive: true };
}

function snapshotBurnCleanseRecipientIdentity(target) {
  // Bind receipt identity before latch writes; never re-read caller-owned
  // identity through Proxy [[Get]] on the post-commit path. Retain the exact
  // own-data descriptor as a transaction guard so a nested latch callback
  // cannot make the receipt refer to a different recipient than the commit.
  let descriptor;
  try {
    descriptor = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(target, 'id');
  } catch (_reflectionError) {
    return { recipientId: null, descriptor: null };
  }
  if (!descriptor || !burnStatusHasOwn(descriptor, 'value')) {
    return { recipientId: null, descriptor: null };
  }
  const value = descriptor.value;
  const recipientId = typeof value === 'string' ? value
    : (typeof value === 'number' && BURN_STATUS_NUMBER_IS_FINITE(value)
      ? BURN_STATUS_STRING_CONSTRUCTOR(value) : null);
  return {
    recipientId,
    descriptor: {
      value: descriptor.value,
      writable: descriptor.writable === true,
      enumerable: descriptor.enumerable === true,
      configurable: descriptor.configurable === true
    }
  };
}

function cleanseBurnDamagePenalty(target, { source = 'unknown' } = {}) {
  if (!target || typeof target !== 'object') throw new BURN_STATUS_TYPE_ERROR_CONSTRUCTOR('Burn damage-penalty cleanse requires a combatant');
  const current = inspectBurnStatus(target, {
    failure: burnCleanseStatusFailure,
    writableFields: ['burnDamagePenaltyActive', 'burnActionPending']
  });
  // Resolve receipt identity before commit. A caller-owned id getter must
  // not be invoked after the latch writes have succeeded.
  const recipientIdentity = snapshotBurnCleanseRecipientIdentity(target);
  const recipientIdentityGuard = recipientIdentity.descriptor === null ? null : () => {
    let actual;
    try {
      actual = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(target, 'id');
    } catch (_reflectionError) {
      return false;
    }
    return sameBurnOwnDataDescriptor(actual, recipientIdentity.descriptor);
  };
  const burnTurns = current.turns;
  const beforeActive = burnTurns > 0
    ? current.outgoingDamagePenaltyActive
    : current.actionPending;
  const pendingBefore = current.actionPending;
  // Both latch destinations have been proven writable own data properties
  // before either state update; the clock remains unchanged by a cleanse.
  writeBurnStatusFields(target, {
    burnDamagePenaltyActive: false,
    burnActionPending: false
  }, current, current.failure, recipientIdentityGuard);
  return {
    type: 'cleanse', source, effect: 'burn_outgoing_damage_penalty',
    recipientId: recipientIdentity.recipientId,
    removed: beforeActive || pendingBefore,
    burnTurnsRemaining: burnTurns,
    stateAfter: { burnDamagePenaltyActive: false, burnActionPending: false }
  };
}

function stunStatusFailure(reason) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Stun status requires an own writable data counter with a safe-integer owner-turn clock'
  );
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGY_STUN_STATUS_STATE_INVALID',
    writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
    value: 'stunTurns',
    writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
    value: reason,
    writable: true, enumerable: true, configurable: true
  });
  throw error;
}

function inspectStunStatus(target, preflightDescriptor = null) {
  let descriptor;
  try {
    descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'stunTurns');
  } catch (_reflectionError) {
    stunStatusFailure('reflection_failure');
  }
  if (!descriptor) stunStatusFailure('missing_own_data');
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    stunStatusFailure('accessor');
  }
  if (descriptor.writable !== true) stunStatusFailure('not_writable');
  // The Engine may supply an earlier exact own-data snapshot for a recipient
  // whose proc can commit after other exchange effects. Do not silently adopt
  // a later descriptor as a new Stun baseline.
  if (preflightDescriptor !== null
      && !sameOwnerTurnOwnDataDescriptor(descriptor, preflightDescriptor)) {
    stunStatusFailure('source_changed_after_preflight');
  }
  const capturedDescriptor = preflightDescriptor ?? descriptor;
  const turns = capturedDescriptor.value;
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0) {
    stunStatusFailure('invalid_value');
  }
  return { turns, descriptor: { ...capturedDescriptor } };
}

function writeStunTurns(target, beforeDescriptor, nextTurns) {
  const expectedDescriptor = { ...beforeDescriptor, value: nextTurns };
  const readCurrentDescriptor = () => {
    try {
      return {
        available: true,
        descriptor: EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'stunTurns') || null
      };
    } catch (_reflectionError) {
      return { available: false, descriptor: null };
    }
  };
  const restoreIfOwned = () => {
    const observed = readCurrentDescriptor();
    if (!observed.available) stunStatusFailure('rollback_failure');
    const actual = observed.descriptor;
    if (sameOwnerTurnOwnDataDescriptor(actual, beforeDescriptor)) return;
    // Restore only the exact value this transition attempted. A different
    // value is a caller-published update and must remain visible on rejection.
    if (!sameOwnerTurnOwnDataDescriptor(actual, expectedDescriptor)) {
      stunStatusFailure('rollback_failure');
    }
    let restored = false;
    try {
      restored = EFFECTS_REFLECT_DEFINE_PROPERTY(target, 'stunTurns', beforeDescriptor);
    } catch (_rollbackError) {
      stunStatusFailure('rollback_failure');
    }
    if (!restored) stunStatusFailure('rollback_failure');
    for (let pass = 0; pass < 2; pass += 1) {
      const verified = readCurrentDescriptor();
      if (!verified.available
          || !sameOwnerTurnOwnDataDescriptor(verified.descriptor, beforeDescriptor)) {
        stunStatusFailure('rollback_failure');
      }
    }
  };

  // Recheck after the snapshot and immediately before the write. A Proxy
  // descriptor callback may have changed the counter during preflight.
  for (let pass = 0; pass < 2; pass += 1) {
    const observed = readCurrentDescriptor();
    if (!observed.available) stunStatusFailure('reflection_failure');
    if (!sameOwnerTurnOwnDataDescriptor(observed.descriptor, beforeDescriptor)) {
      stunStatusFailure('source_changed_after_preflight');
    }
  }

  let accepted = false;
  try {
    accepted = EFFECTS_REFLECT_SET(target, 'stunTurns', nextTurns);
  } catch (_writeError) {
    restoreIfOwned();
    stunStatusFailure('write_failure');
  }
  if (!accepted) {
    restoreIfOwned();
    stunStatusFailure('write_failure');
  }

  // Proxy [[Set]] acknowledgement does not prove the max-refresh was stored.
  // Verify the exact own-data descriptor twice, and undo only this transition's
  // attempted value if a callback rejects or corrupts its postcondition.
  for (let pass = 0; pass < 2; pass += 1) {
    const observed = readCurrentDescriptor();
    if (!observed.available) {
      restoreIfOwned();
      stunStatusFailure('reflection_failure');
    }
    if (!sameOwnerTurnOwnDataDescriptor(observed.descriptor, expectedDescriptor)) {
      restoreIfOwned();
      stunStatusFailure('write_failure');
    }
  }
}

function addStun(target, turns = 1, preflightDescriptor = null) {
  assertRealCombatantTarget(target, 'Stun');
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 1) {
    // Keep the existing public diagnostic and its Engine proc-preflight
    // precedence while excluding clocks that cannot be decremented exactly.
    throw new TypeError('Stun duration must be a positive integer');
  }
  const current = inspectStunStatus(target, preflightDescriptor);
  const nextTurns = EFFECTS_MATH_MAX(current.turns, turns);
  writeStunTurns(target, current.descriptor, nextTurns);
  return nextTurns;
}
function frostfireCounterStateError(index, field, reason) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Frostfire status counters must be own nonnegative safe-integer data');
  error.code = 'FROSTFIRE_STATUS_STATE_INVALID';
  error.index = index;
  error.field = field;
  error.reason = reason;
  return error;
}

// Liveness is a decision-time input, not a convenience property read. A
// caller-owned Proxy get trap or accessor must not decide whether an owner-start
// tick runs; use the same own-data boundary as the status and damage snapshots.
function readOwnerStartAliveDescriptor(unit, onFailure) {
  let descriptor;
  try {
    descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'alive') || null;
  } catch (_reflectionError) {
    onFailure('alive', 'reflection_failure');
  }
  if (!descriptor) {
    const inherited = effectsHasInheritedOwnDescriptor(unit, 'alive');
    if (inherited.status === 'reflection_failure') {
      onFailure('alive', 'reflection_failure');
    }
    if (inherited.present) onFailure('alive', 'inherited_value');
    // Preserve the historic no-op for a record with no liveness field.
    return null;
  }
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    onFailure('alive', 'accessor');
  }
  return descriptor;
}

function readOwnerStartAliveOwnData(unit, onFailure) {
  const descriptor = readOwnerStartAliveDescriptor(unit, onFailure);
  return descriptor === null ? false : !!descriptor.value;
}

// Bind standalone Burn/Frostfire liveness to the exact transaction snapshot.
// Snapshot construction invokes caller-owned descriptor traps, so a Boolean
// captured before it must not authorize a tick against the later snapshot.
// Reconfirm the bounded root/layer descriptor set after the post-snapshot
// liveness read to reject any mixed HP/alive/shield state before damage.
function bindOwnerStartAliveToTransaction(unit, snapshot) {
  let aliveEntry = null;
  for (let index = 0; index < snapshot.rootEntries.length; index += 1) {
    if (snapshot.rootEntries[index].key === 'alive') {
      aliveEntry = snapshot.rootEntries[index];
      break;
    }
  }
  const expectedDescriptor = aliveEntry ? aliveEntry.descriptor : null;
  const latestDescriptor = readOwnerStartAliveDescriptor(unit,
    (field, reason) => dotOwnerStartStateFailure(field, reason));
  if (!sameDotOwnerStartDescriptor(latestDescriptor, expectedDescriptor)) {
    dotOwnerStartStateFailure('alive', 'read_set_changed_after_preflight',
      'Standalone DoT liveness changed while binding to its transaction snapshot',
      latestDescriptor);
  }

  const rootCount = snapshot.rootEntries.length;
  const layerCount = snapshot.layerEntries.length;
  const total = rootCount + layerCount;
  // Alternate directions so a descriptor callback cannot mutate a field that
  // was already confirmed earlier in the same sweep and still authorize tick.
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass !== 1;
    for (let offset = 0; offset < total; offset += 1) {
      const combinedIndex = reverse ? total - 1 - offset : offset;
      const entry = combinedIndex < rootCount
        ? snapshot.rootEntries[combinedIndex]
        : snapshot.layerEntries[combinedIndex - rootCount];
      let actual;
      try {
        actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.owner, entry.key) || null;
      } catch (_reflectionError) {
        dotOwnerStartStateFailure(entry.field, 'reflection_failure');
      }
      if (!sameDotOwnerStartDescriptor(actual, entry.descriptor)) {
        dotOwnerStartStateFailure(entry.field, 'read_set_changed_after_preflight',
          'Standalone DoT transaction input changed while binding liveness: ' + entry.field,
          actual);
      }
    }
  }
  return latestDescriptor === null ? false : !!latestDescriptor.value;
}

function frostfireParentIsInherited(target) {
  const visited = new EFFECTS_SET_CONSTRUCTOR();
  let prototype;
  try {
    prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(target);
  } catch {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'reflection_failure');
  }

  for (let depth = 0; prototype !== null; depth += 1) {
    if (depth >= 32 || effectsSetHas(visited, prototype)) {
      throw frostfireCounterStateError(null, 'frostfireEffects', 'prototype_chain_invalid');
    }
    effectsSetAdd(visited, prototype);

    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, 'frostfireEffects');
    } catch {
      throw frostfireCounterStateError(null, 'frostfireEffects', 'reflection_failure');
    }
    if (descriptor) return true;

    try {
      prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(prototype);
    } catch {
      throw frostfireCounterStateError(null, 'frostfireEffects', 'reflection_failure');
    }
  }
  return false;
}

function assertFrostfireParentUnchanged(target, descriptor) {
  // Proxy callbacks on retained Frostfire rows can re-enter and replace the
  // target-scoped parent after its initial snapshot. Check twice before any
  // mutation so both replacement and in-place append paths reject stale state.
  for (let pass = 0; pass < 2; pass += 1) {
    let current;
    try {
      current = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'frostfireEffects');
    } catch {
      throw frostfireCounterStateError(null, 'frostfireEffects', 'reflection_failure');
    }
    if (!current || !effectsHasOwnProperty(current, 'value')
        || !EFFECTS_OBJECT_IS(current.value, descriptor.value)
        || current.writable !== descriptor.writable
        || current.enumerable !== descriptor.enumerable
        || current.configurable !== descriptor.configurable) {
      throw frostfireCounterStateError(null, 'frostfireEffects', 'destination_changed_after_preflight');
    }
  }
}

function replaceFrostfireParent(target, descriptor, nextEffects) {
  if (!descriptor || !effectsHasOwnProperty(descriptor, 'value')
      || descriptor.writable !== true) {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'not_writable');
  }

  assertFrostfireParentUnchanged(target, descriptor);

  let committed;
  try {
    committed = EFFECTS_REFLECT_DEFINE_PROPERTY(target, 'frostfireEffects', {
      value: nextEffects,
      writable: descriptor.writable,
      enumerable: descriptor.enumerable,
      configurable: descriptor.configurable
    });
  } catch {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'write_failure');
  }
  if (!committed) {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'write_failure');
  }

  let after;
  try {
    after = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'frostfireEffects');
  } catch {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'reflection_failure');
  }
  if (!after || !effectsHasOwnProperty(after, 'value')
      || after.value !== nextEffects) {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'not_committed');
  }
}

function inspectFrostfireCounterPair(effect, index) {
  if (!effect || typeof effect !== 'object' || EFFECTS_ARRAY_IS_ARRAY(effect)) {
    throw frostfireCounterStateError(index, 'effect', 'invalid_record');
  }
  const values = {};
  for (let fieldIndex = 0; fieldIndex < 2; fieldIndex += 1) {
    const field = fieldIndex === 0 ? 'remainingDamage' : 'turnsRemaining';
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(effect, field);
    } catch {
      throw frostfireCounterStateError(index, field, 'reflection_failure');
    }
    if (!descriptor) throw frostfireCounterStateError(index, field, 'missing_own_data');
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      throw frostfireCounterStateError(index, field, 'accessor');
    }
    if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(descriptor.value) || descriptor.value < 0) {
      throw frostfireCounterStateError(index, field, 'invalid_value');
    }
    values[field] = descriptor.value;
    values[field + 'Writable'] = descriptor.writable === true;
  }
  return values;
}

function snapshotFrostfireRecord(effect, index) {
  if (!effect || typeof effect !== 'object' || EFFECTS_ARRAY_IS_ARRAY(effect)) {
    throw frostfireCounterStateError(index, 'effect', 'invalid_record');
  }
  let keys;
  try {
    keys = EFFECTS_REFLECT_OWN_KEYS(effect);
  } catch {
    throw frostfireCounterStateError(index, 'effect', 'reflection_failure');
  }

  const descriptors = [];
  const byKey = [];
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(effect, key);
    } catch {
      throw frostfireCounterStateError(index, typeof key === 'symbol' ? EFFECTS_STRING_CONSTRUCTOR(key) : key, 'reflection_failure');
    }
    if (!descriptor) {
      throw frostfireCounterStateError(index, typeof key === 'symbol' ? EFFECTS_STRING_CONSTRUCTOR(key) : key, 'missing_own_data');
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      throw frostfireCounterStateError(index, typeof key === 'symbol' ? EFFECTS_STRING_CONSTRUCTOR(key) : key, 'accessor');
    }
    effectsAppendArrayValue(descriptors, { key, descriptor });
    effectsAppendArrayValue(byKey, { key, descriptor });
  }

  const descriptorForKey = key => {
    for (let index = 0; index < byKey.length; index += 1) {
      if (byKey[index].key === key) return byKey[index].descriptor;
    }
    return undefined;
  };
  const values = {};
  for (let fieldIndex = 0; fieldIndex < 2; fieldIndex += 1) {
    const field = fieldIndex === 0 ? 'remainingDamage' : 'turnsRemaining';
    const descriptor = descriptorForKey(field);
    if (!descriptor) throw frostfireCounterStateError(index, field, 'missing_own_data');
    if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(descriptor.value) || descriptor.value < 0) {
      throw frostfireCounterStateError(index, field, 'invalid_value');
    }
    values[field] = descriptor.value;
    values[field + 'Writable'] = descriptor.writable === true;
  }
  const totalDamage = descriptorForKey('totalDamage');
  if (totalDamage && !effectsHasOwnProperty(totalDamage, 'value')) {
    throw frostfireCounterStateError(index, 'totalDamage', 'accessor');
  }
  return {
    ...values,
    totalDamage: totalDamage ? totalDamage.value : undefined,
    descriptors
  };
}

function copyFrostfireRecordWithCounters(snapshot, index, remainingDamage, turnsRemaining) {
  const copy = {};
  for (let descriptorIndex = 0; descriptorIndex < snapshot.descriptors.length; descriptorIndex += 1) {
    const { key, descriptor } = snapshot.descriptors[descriptorIndex];
    const value = key === 'remainingDamage' ? remainingDamage
      : key === 'turnsRemaining' ? turnsRemaining
      : descriptor.value;
    try {
      EFFECTS_OBJECT_DEFINE_PROPERTY(copy, key, {
        value,
        writable: descriptor.writable,
        enumerable: descriptor.enumerable,
        configurable: descriptor.configurable
      });
    } catch {
      throw frostfireCounterStateError(index, typeof key === 'symbol' ? EFFECTS_STRING_CONSTRUCTOR(key) : key, 'copy_failure');
    }
  }
  return copy;
}

function addFrostfire(target, totalDamage, turns = 2) {
  assertRealCombatantTarget(target, 'Frostfire');
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(totalDamage) || !(totalDamage > 0)
      || !EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 1) {
    throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Frostfire requires a positive safe-integer total and duration');
  }
  // Read the target-owned status container only through its own data
  // descriptor. An accessor or inherited array must not execute or become
  // mutable application state through an ordinary [[Get]].
  let effectsDescriptor;
  try {
    effectsDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'frostfireEffects');
  } catch {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'reflection_failure');
  }
  if (!effectsDescriptor) {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'missing_own_data');
  }
  if (!effectsHasOwnProperty(effectsDescriptor, 'value')) {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'accessor');
  }
  const originalEffects = effectsDescriptor.value;
  const existingEffects = EFFECTS_ARRAY_IS_ARRAY(originalEffects) ? originalEffects : [];
  let lengthDescriptor;
  try {
    lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(existingEffects, 'length');
  } catch {
    throw frostfireCounterStateError(null, 'length', 'reflection_failure');
  }
  if (!lengthDescriptor
      || !effectsHasOwnProperty(lengthDescriptor, 'value')
      || !EFFECTS_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value) || lengthDescriptor.value < 0) {
    throw frostfireCounterStateError(null, 'length', 'invalid_value');
  }
  const effectRecords = [];
  const activeIndexes = [];

  // Capture every retained row through its own array-slot descriptor. The
  // detached record list is reused for refresh so a later [[Get]] cannot
  // replace a row after its counters have been validated.
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    let slot;
    try {
      slot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(existingEffects, EFFECTS_STRING_CONSTRUCTOR(index));
    } catch {
      throw frostfireCounterStateError(index, 'effect', 'reflection_failure');
    }
    if (!slot || !effectsHasOwnProperty(slot, 'value')) {
      throw frostfireCounterStateError(index, 'effect', 'missing_own_data');
    }
    const record = slot.value;
    const counters = inspectFrostfireCounterPair(record, index);
    effectsAppendArrayValue(effectRecords, record);
    if (counters.remainingDamage > 0 && counters.turnsRemaining > 0) {
      effectsAppendArrayValue(activeIndexes, index);
    }
  }

  // Refresh and non-array initialization replace the parent property. Check
  // that destination before creating a replacement so a read-only field
  // cannot fail after any status mutation.
  const replacesParentEffects = activeIndexes.length > 0 || existingEffects !== originalEffects;
  if (replacesParentEffects && effectsDescriptor.writable !== true) {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'not_writable');
  }

  const effect = { remainingDamage: totalDamage, turnsRemaining: turns, totalDamage, turns };
  const refreshed = activeIndexes.length > 0;
  if (refreshed) {
    // R65 establishes one target-scoped Frostfire effect: new applications
    // replace the active status, including cross-source refresh. A new cast is
    // authoritative even when imported legacy state contains duplicate active
    // records. Preserve inactive historical bookkeeping in its original order.
    const firstActiveIndex = activeIndexes[0];
    const activeSet = effectsSetFromArray(activeIndexes);
    const next = [];
    for (let index = 0; index < effectRecords.length; index += 1) {
      if (index === firstActiveIndex) effectsAppendArrayValue(next, effect);
      if (!effectsSetHas(activeSet, index)) effectsAppendArrayValue(next, effectRecords[index]);
    }
    replaceFrostfireParent(target, effectsDescriptor, next);
  } else {
    if (existingEffects === originalEffects) {
      assertFrostfireParentUnchanged(target, effectsDescriptor);
    }
    effectsArrayPush(existingEffects, effect);
    if (existingEffects === originalEffects) {
      assertFrostfireParentUnchanged(target, effectsDescriptor);
    } else {
      replaceFrostfireParent(target, effectsDescriptor, existingEffects);
    }
  }
  return {
    applied: true, refreshed, replacedActiveCount: activeIndexes.length,
    totalDamage, turns, activeEffects: 1
  };
}

function applyBlessedRecoveryCleanseOutcome(owner, recipient, effectName) {
  // This is a deterministic outcome primitive, not a proc or target selector.
  // Capture rows explicitly name the same-side recipient and named status;
  // selection probability/priority remains caller-owned. Every caller-owned
  // identity, parent array and effect row is read through own data descriptors.
  const reject = (code, message, details = null) => {
    const error = new EFFECTS_ERROR_CONSTRUCTOR(message);
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
      value: code, enumerable: true, configurable: true, writable: true
    });
    if (details) {
      const fields = ['field', 'index', 'reason', 'recipientId', 'effectName'];
      for (let index = 0; index < fields.length; index += 1) {
        const field = fields[index];
        if (!effectsHasOwnProperty(details, field)) continue;
        const value = details[field];
        EFFECTS_OBJECT_DEFINE_PROPERTY(error, field, {
          value, enumerable: true, configurable: true, writable: true
        });
      }
    }
    throw error;
  };

  const readSet = new EFFECTS_ARRAY_CONSTRUCTOR();
  const sameDescriptor = (left, right) => {
    if (left === null || right === null) return left === right;
    const leftData = effectsHasOwnProperty(left, 'value');
    const rightData = effectsHasOwnProperty(right, 'value');
    return leftData === rightData
      && left.enumerable === right.enumerable
      && left.configurable === right.configurable
      && (leftData
        ? left.writable === right.writable && EFFECTS_OBJECT_IS(left.value, right.value)
        : left.get === right.get && left.set === right.set);
  };
  const rememberRead = (record, field, descriptor) => {
    const expected = descriptor || null;
    for (let index = 0; index < readSet.length; index += 1) {
      const entry = readSet[index];
      if (entry.record !== record || entry.field !== field) continue;
      if (!sameDescriptor(entry.descriptor, expected)) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
          'A cleanse input changed while its read set was being captured',
          { field: EFFECTS_STRING_CONSTRUCTOR(field), reason: 'snapshot_changed' });
      }
      return;
    }
    if (readSet.length >= EFFECTS_NATIVE_SNAPSHOT_MAX_ARRAY_LENGTH
        * EFFECTS_NATIVE_SNAPSHOT_MAX_MEMBERS) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'Blessed Recovery cleanse read set exceeded its bound',
        { field: EFFECTS_STRING_CONSTRUCTOR(field), reason: 'read_set_limit' });
    }
    effectsAppendArrayValue(readSet, {
      record, field, descriptor: expected
    });
  };
  const validateReadSet = () => {
    // Proxy reflection traps are callbacks. Alternate scan direction so a
    // one-shot mutation published by the final descriptor read of one sweep
    // is observed by the next sweep. A stable read set must survive four
    // complete passes, not a single fixed-order walk.
    for (let pass = 0; pass < 4; pass += 1) {
      for (let offset = 0; offset < readSet.length; offset += 1) {
        const index = pass % 2 === 0 ? offset : readSet.length - 1 - offset;
        const entry = readSet[index];
        let current;
        try {
          current = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.record, entry.field) || null;
        } catch (_reflectionError) {
          return false;
        }
        if (!sameDescriptor(current, entry.descriptor)) return false;
      }
    }
    return true;
  };
  const advanceReadExpectation = (record, field, previousDescriptor, nextDescriptor) => {
    let matched = false;
    for (let index = 0; index < readSet.length; index += 1) {
      const entry = readSet[index];
      if (entry.record !== record || entry.field !== field) continue;
      if (!sameDescriptor(entry.descriptor, previousDescriptor)) return false;
      entry.descriptor = nextDescriptor;
      matched = true;
    }
    return matched;
  };
  // Poison writers already own their field rollback. Let the cleanse supply
  // its wider identity/read-set postcondition so a callback during the write
  // cannot leave a committed status change with stale owner/recipient identity.
  const commitPoisonWrites = (writes, commit) => {
    if (!validateReadSet()) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'Blessed Recovery cleanse inputs changed before the Poison commit',
        { field: 'poisonTurns|poisoned', reason: 'read_set_changed' });
    }
    const expectedAfter = [];
    for (let index = 0; index < writes.length; index += 1) {
      const write = writes[index];
      const before = write.beforeDescriptor;
      if (!before || !effectsHasOwnProperty(before, 'value')) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
          'Blessed Recovery Poison write lacks a captured own-data descriptor',
          { field: write.field, reason: 'missing_own_data' });
      }
      effectsAppendArrayValue(expectedAfter, {
        configurable: before.configurable,
        enumerable: before.enumerable,
        writable: before.writable,
        value: write.value
      });
    }
    let enclosingReadSetRejected = false;
    const validateCommittedReadSet = () => {
      for (let index = 0; index < writes.length; index += 1) {
        const write = writes[index];
        let current;
        try {
          current = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, write.field) || null;
        } catch (_reflectionError) {
          enclosingReadSetRejected = true;
          return false;
        }
        if (!sameDescriptor(current, expectedAfter[index])
            || !advanceReadExpectation(recipient, write.field, write.beforeDescriptor, current)) {
          enclosingReadSetRejected = true;
          return false;
        }
      }
      if (!validateReadSet()) {
        enclosingReadSetRejected = true;
        return false;
      }
      return true;
    };
    try {
      commit(validateCommittedReadSet);
    } catch (error) {
      // The low-level Poison writer owns exact rollback and may report its own
      // status error after the enclosing validator declines the commit. Map
      // that completed rollback back to the cleanse transaction's public
      // identity/read-set contract, but never mask an actual rollback failure.
      if (enclosingReadSetRejected && !(error && error.reason === 'rollback_failure')) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
          'Blessed Recovery owner, recipient or Poison state changed during commit',
          { field: 'poisonTurns|poisoned', reason: 'read_set_changed' });
      }
      throw error;
    }
  };
  const rememberPoisonStatus = status => {
    rememberRead(recipient, 'poisonTurns', status.turnsDescriptor);
    rememberRead(recipient, 'poisoned', status.poisonedDescriptor);
  };


  const ownData = (record, field, label, required = true, track = true) => {
    if (!record || (typeof record !== 'object' && typeof record !== 'function')) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        label + ' must be an object with own data fields', { field });
    }
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
    } catch (_reflectionError) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        label + '.' + field + ' could not be inspected', { field, reason: 'reflection_failure' });
    }
    if (!descriptor) {
      const inherited = effectsHasInheritedOwnDescriptor(record, field);
      if (inherited.status !== 'absent') {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
          label + '.' + field + ' must not be inherited or uninspectable',
          { field, reason: inherited.status === 'present' ? 'inherited' : 'reflection_failure' });
      }
      if (!required) {
        if (track) rememberRead(record, field, null);
        return { present: false, value: undefined, descriptor: null };
      }
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        label + '.' + field + ' requires an own data property', { field, reason: 'missing_own_data' });
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        label + '.' + field + ' must be an own data property', { field, reason: 'accessor' });
    }
    if (track) rememberRead(record, field, descriptor);
    return { present: true, value: descriptor.value, descriptor };
  };

  const identityString = (value, field) => {
    if (typeof value === 'string') return value;
    if (typeof value === 'number' && EFFECTS_NUMBER_IS_FINITE(value)) {
      return EFFECTS_STRING_CONSTRUCTOR(value);
    }
    reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_INPUT_INVALID',
      'Blessed Recovery requires primitive owner and recipient identities/sides', { field });
  };

  if (!owner || typeof owner !== 'object' || !recipient || typeof recipient !== 'object') {
    reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_INPUT_INVALID',
      'Blessed Recovery cleanse requires owner and recipient objects');
  }

  const ownerIdValue = ownData(owner, 'id', 'owner').value;
  const ownerSideValue = ownData(owner, 'side', 'owner').value;
  const recipientIdValue = ownData(recipient, 'id', 'recipient').value;
  const recipientSideValue = ownData(recipient, 'side', 'recipient').value;
  if (ownerIdValue == null || ownerSideValue == null
      || recipientIdValue == null || recipientSideValue == null) {
    reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_INPUT_INVALID',
      'Blessed Recovery cleanse requires explicit owner and recipient identities/sides');
  }
  const ownerId = identityString(ownerIdValue, 'owner.id');
  const recipientId = identityString(recipientIdValue, 'recipient.id');
  const ownerSide = identityString(ownerSideValue, 'owner.side');
  const recipientSide = identityString(recipientSideValue, 'recipient.side');
  if (ownerSide !== recipientSide) {
    reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_CROSS_SIDE',
      'Blessed Recovery may only cleanse a recipient on the owner side',
      { recipientId, effectName, field: 'side', reason: 'cross_side' });
  }
  if (typeof effectName !== 'string'
      || EFFECTS_REFLECT_APPLY(EFFECTS_STRING_TRIM, effectName, []).length === 0) {
    reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_EFFECT_INVALID',
      'Blessed Recovery requires an explicit named cleanse outcome');
  }

  const snapshotParentArray = (field, label, sparsePolicy) => {
    // The destination parent is part of the same transaction read set as the
    // source rows/array slots. The validator alternates forward and reverse
    // sweeps so a source Proxy callback cannot replace this parent after it
    // was checked, nor can a parent Proxy callback mutate an earlier source
    // after the last source check.
    const parent = ownData(recipient, field, 'recipient', true, true);
    const array = parent.value;
    let isArray;
    try {
      isArray = EFFECTS_ARRAY_IS_ARRAY(array);
    } catch (_reflectionError) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        label + ' array could not be inspected', { field, reason: 'reflection_failure' });
    }
    if (!isArray) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        label + ' must be an explicit array', { field, reason: 'invalid_array' });
    }
    let lengthDescriptor;
    try {
      lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(array, 'length');
    } catch (_reflectionError) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        label + ' length could not be inspected', { field, reason: 'reflection_failure' });
    }
    if (!lengthDescriptor || !effectsHasOwnProperty(lengthDescriptor, 'value')
        || !EFFECTS_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
        || lengthDescriptor.value < 0
        || lengthDescriptor.value > EFFECTS_NATIVE_SNAPSHOT_MAX_ARRAY_LENGTH) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        label + ' length must be an own bounded safe integer', { field, reason: 'invalid_length' });
    }
    // The cleanse replaces the parent pointer but never writes this source
    // array. Preserve caller-published length/slot changes if a later reflection
    // trap mutates the original array during commit and forces parent rollback.
    rememberRead(array, 'length', lengthDescriptor);
    const entries = new EFFECTS_ARRAY_CONSTRUCTOR();
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      let slot;
      try {
        slot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(array, EFFECTS_STRING_CONSTRUCTOR(index));
      } catch (_reflectionError) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
          label + '[' + index + '] could not be inspected',
          { field, index, reason: 'reflection_failure' });
      }
      if (!slot) {
        const indexKey = EFFECTS_STRING_CONSTRUCTOR(index);
        const inherited = effectsHasInheritedOwnDescriptor(array, indexKey);
        if (inherited.status !== 'absent') {
          reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
            label + '[' + index + '] must not be inherited or uninspectable',
            { field, index, reason: inherited.status === 'present' ? 'inherited' : 'reflection_failure' });
        }
        rememberRead(array, indexKey, null);
        if (sparsePolicy === 'skip') continue;
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
          label + '[' + index + '] must be a dense own-data entry',
          { field, index, reason: 'missing_own_data' });
      }
      if (!effectsHasOwnProperty(slot, 'value')) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
          label + '[' + index + '] must be an own data property',
          { field, index, reason: 'accessor' });
      }
      rememberRead(array, EFFECTS_STRING_CONSTRUCTOR(index), slot);
      effectsAppendArrayValue(entries, { index, value: slot.value });
    }
    return { field, label, parentDescriptor: parent.descriptor, array, entries };
  };

  const sameParentDescriptor = (actual, expected, expectedValue) => !!actual
    && effectsHasOwnProperty(actual, 'value')
    && actual.value === expectedValue
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable;

  const commitParentArray = (snapshot, retainedValues) => {
    if (snapshot.parentDescriptor.writable !== true) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'recipient.' + snapshot.field + ' must be writable for a named cleanse',
        { field: snapshot.field, reason: 'not_writable' });
    }
    const nextArray = new EFFECTS_ARRAY_CONSTRUCTOR();
    for (let index = 0; index < retainedValues.length; index += 1) {
      effectsAppendArrayValue(nextArray, retainedValues[index]);
    }

    const sameParentDescriptor = (actual, expected, expectedValue) => !!actual
      && effectsHasOwnProperty(actual, 'value')
      && actual.value === expectedValue
      && actual.writable === expected.writable
      && actual.enumerable === expected.enumerable
      && actual.configurable === expected.configurable;

    const restoreOriginalParent = () => {
      try {
        EFFECTS_REFLECT_DEFINE_PROPERTY(recipient, snapshot.field, snapshot.parentDescriptor);
      } catch (_rollbackError) {
        // Verify the descriptor below; a rejecting Proxy trap may still have
        // left the original parent untouched.
      }
      let restoredDescriptor;
      try {
        restoredDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, snapshot.field);
      } catch (_reflectionError) {
        restoredDescriptor = null;
      }
      if (!sameParentDescriptor(
        restoredDescriptor, snapshot.parentDescriptor, snapshot.array
      )) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_ROLLBACK_FAILED',
          'recipient.' + snapshot.field + ' could not be restored after a rejected cleanse commit',
          { field: snapshot.field, reason: 'rollback_failed' });
      }
    };
    // The cleanse never mutates source rows/arrays; callback-published changes
    // belong to the caller and must remain intact. Only restore the parent
    // pointer when it still points at the exact replacement array we wrote.
    const rollbackOwnedParent = () => {
      let current;
      try {
        current = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, snapshot.field);
      } catch (_reflectionError) {
        current = null;
      }
      if (sameParentDescriptor(current, snapshot.parentDescriptor, nextArray)) {
        restoreOriginalParent();
      }
    };

    let current;
    try {
      current = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, snapshot.field);
    } catch (_reflectionError) {
      rollbackOwnedParent();
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'recipient.' + snapshot.field + ' destination could not be revalidated',
        { field: snapshot.field, reason: 'reflection_failure' });
    }
    if (!sameParentDescriptor(current, snapshot.parentDescriptor, snapshot.array)) {
      rollbackOwnedParent();
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'recipient.' + snapshot.field + ' changed during cleanse preflight',
        { field: snapshot.field, reason: 'destination_changed' });
    }
    // The destination descriptor trap itself is caller-controlled. Verify all
    // source rows, counters, identities and array slots again after that trap
    // has returned, not just the parent-array identity.
    if (!validateReadSet()) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'Blessed Recovery cleanse source rows changed after preflight',
        { field: snapshot.field, reason: 'read_set_changed' });
    }

    let committed;
    try {
      committed = EFFECTS_REFLECT_DEFINE_PROPERTY(recipient, snapshot.field, {
        value: nextArray,
        writable: snapshot.parentDescriptor.writable,
        enumerable: snapshot.parentDescriptor.enumerable,
        configurable: snapshot.parentDescriptor.configurable
      });
    } catch (_writeError) {
      rollbackOwnedParent();
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'recipient.' + snapshot.field + ' could not be replaced safely',
        { field: snapshot.field, reason: 'write_failure' });
    }
    if (!committed) {
      rollbackOwnedParent();
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'recipient.' + snapshot.field + ' rejected the cleanse replacement',
        { field: snapshot.field, reason: 'write_failure' });
    }
    let after;
    try {
      after = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, snapshot.field);
    } catch (_reflectionError) {
      after = null;
    }
    if (!sameParentDescriptor(after, snapshot.parentDescriptor, nextArray)) {
      rollbackOwnedParent();
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'recipient.' + snapshot.field + ' did not retain the requested cleanse replacement',
        { field: snapshot.field, reason: 'commit_mismatch' });
    }
    // The parent write is the transaction's one expected source-state
    // transition. Advance only that read-set descriptor after the committed
    // descriptor has been independently verified; all other source reads
    // remain pinned to their original values during post-commit validation.
    if (!advanceReadExpectation(
      recipient, snapshot.field, snapshot.parentDescriptor, after
    )) {
      rollbackOwnedParent();
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'recipient.' + snapshot.field + ' read-set expectation could not be advanced',
        { field: snapshot.field, reason: 'read_set_transition_invalid' });
    }
    if (!validateReadSet()) {
      rollbackOwnedParent();
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        'Blessed Recovery cleanse source rows changed during commit',
        { field: snapshot.field, reason: 'read_set_changed' });
    }
    return nextArray;
  };

  const readOptionalRowField = (record, field, label) => {
    if (!record || (typeof record !== 'object' && typeof record !== 'function')) {
      return { present: false, value: undefined };
    }
    return ownData(record, field, label, false);
  };

  const snapshotEnumerableRecord = (record, label) => {
    if (!record || (typeof record !== 'object' && typeof record !== 'function')) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        label + ' must be an own-data record', { field: label, reason: 'invalid_record' });
    }
    let keys;
    try {
      keys = EFFECTS_REFLECT_OWN_KEYS(record);
    } catch (_reflectionError) {
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
        label + ' keys could not be inspected', { field: label, reason: 'reflection_failure' });
    }
    const copy = {};
    for (let index = 0; index < keys.length; index += 1) {
      const key = keys[index];
      let descriptor;
      try {
        descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
      } catch (_reflectionError) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
          label + ' field could not be inspected', { field: label, reason: 'reflection_failure' });
      }
      if (!descriptor) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
          label + ' field disappeared during snapshot', { field: label, reason: 'descriptor_changed' });
      }
      rememberRead(record, key, descriptor);
      if (!descriptor.enumerable) continue;
      if (!effectsHasOwnProperty(descriptor, 'value')) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
          label + ' enumerable fields must be own data properties',
          { field: label, reason: 'accessor' });
      }
      EFFECTS_OBJECT_DEFINE_PROPERTY(copy, key, {
        value: descriptor.value, enumerable: true, writable: true, configurable: true
      });
    }
    return copy;
  };

  switch (effectName) {
    case 'Poison': {
      const poisonStatus = inspectPoisonStatus(recipient);
      rememberPoisonStatus(poisonStatus);
      if (!poisonStatus.hasTurnCounter) {
        if (!poisonStatus.hasLegacyFlag) {
          reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
            recipientId + ' requires explicit Poison state for a cleanse',
            { recipientId, effectName, field: 'poisoned' });
        }
        if (poisonStatus.poisoned !== true) {
          reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATUS_INACTIVE',
            'Cannot replay a Poison cleanse for ' + recipientId + ' without active Poison',
            { recipientId, effectName });
        }
        if (poisonStatus.poisonedDescriptor.writable !== true) {
          reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
            recipientId + '.poisoned must be writable for an event-time cleanse',
            { recipientId, effectName, field: 'poisoned', reason: 'not_writable' });
        }
        // The caller names a status cleanse, not a duration. Clear the
        // explicit legacy flag but never synthesize poisonTurns or an
        // invented "turns removed" count.
        commitPoisonWrites([{
          field: 'poisoned', value: false,
          beforeDescriptor: poisonStatus.poisonedDescriptor
        }], validate => writePoisonLegacyFlag(recipient, false, poisonStatus, validate));
        return {
          type: 'cleanse', source: 'Blessed Recovery', actorId: ownerId,
          recipientId, effectName,
          removed: { turns: null, durationKnown: false },
          stateAfter: { poisoned: false, poisonTurns: null, durationKnown: false }
        };
      }
      if (poisonStatus.turns === 0) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATUS_INACTIVE',
          'Cannot replay a Poison cleanse for ' + recipientId + ' without active Poison',
          { recipientId, effectName });
      }
      const turnsBefore = poisonStatus.turns;
      const writes = [{
        field: 'poisonTurns', value: 0,
        beforeDescriptor: poisonStatus.turnsDescriptor
      }];
      if (poisonStatus.hasLegacyFlag) {
        effectsAppendArrayValue(writes, {
          field: 'poisoned', value: false,
          beforeDescriptor: poisonStatus.poisonedDescriptor
        });
      }
      commitPoisonWrites(writes,
        validate => writePoisonTurns(recipient, 0, poisonStatus, validate));
      return {
        type: 'cleanse', source: 'Blessed Recovery', actorId: ownerId,
        recipientId, effectName, removed: { turns: turnsBefore }, stateAfter: 0
      };
    }

    case 'Frostfire': {
      const snapshot = snapshotParentArray('frostfireEffects',
        recipientId + '.frostfireEffects', 'reject');
      const retained = new EFFECTS_ARRAY_CONSTRUCTOR();
      const removed = new EFFECTS_ARRAY_CONSTRUCTOR();
      for (let index = 0; index < snapshot.entries.length; index += 1) {
        const entry = snapshot.entries[index];
        let counters;
        try {
          counters = snapshotFrostfireRecord(entry.value, entry.index);
          for (let descriptorIndex = 0; descriptorIndex < counters.descriptors.length; descriptorIndex += 1) {
            const descriptorRow = counters.descriptors[descriptorIndex];
            rememberRead(entry.value, descriptorRow.key, descriptorRow.descriptor);
          }
        } catch (_snapshotError) {
          reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
            recipientId + '.frostfireEffects[' + entry.index + '] is malformed',
            { recipientId, effectName, field: 'frostfireEffects', index: entry.index });
        }
        if (counters.remainingDamage > 0 && counters.turnsRemaining > 0) {
          effectsAppendArrayValue(removed, {
            remainingDamage: counters.remainingDamage,
            turnsRemaining: counters.turnsRemaining
          });
        } else {
          effectsAppendArrayValue(retained, entry.value);
        }
      }
      if (removed.length === 0) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATUS_INACTIVE',
          'Cannot replay a Frostfire cleanse for ' + recipientId + ' without active Frostfire',
          { recipientId, effectName });
      }
      const next = commitParentArray(snapshot, retained);
      return {
        type: 'cleanse', source: 'Blessed Recovery', actorId: ownerId,
        recipientId, effectName, removed, stateAfter: next.length
      };
    }

    case 'Elemental Dominion': {
      const snapshot = snapshotParentArray('effects', recipientId + '.effects', 'skip');
      const retained = new EFFECTS_ARRAY_CONSTRUCTOR();
      const active = new EFFECTS_ARRAY_CONSTRUCTOR();
      for (let index = 0; index < snapshot.entries.length; index += 1) {
        const entry = snapshot.entries[index];
        const row = entry.value;
        if (!row || (typeof row !== 'object' && typeof row !== 'function')) {
          effectsAppendArrayValue(retained, row);
          continue;
        }
        const source = readOptionalRowField(row, 'source',
          recipientId + '.effects[' + entry.index + ']');
        if (!source.present || source.value !== 'Elemental Dominion') {
          effectsAppendArrayValue(retained, row);
          continue;
        }
        const label = recipientId + '.effects[' + entry.index + ']';
        const key = ownData(row, 'key', label).value;
        const turns = ownData(row, 'turns', label).value;
        const applierId = ownData(row, 'applierId', label).value;
        const multiplier = ownData(row, 'multiplier', label).value;
        effectsAppendArrayValue(active, {
          index: entry.index,
          key,
          turns,
          applierId,
          multiplier,
          removed: snapshotEnumerableRecord(row, label)
        });
      }
      let outgoing = null;
      let sourceTaken = null;
      for (let index = 0; index < active.length; index += 1) {
        const row = active[index];
        if (row.key === 'outgoing_damage' && outgoing === null) outgoing = row;
        else if (row.key === 'source_damage_taken' && sourceTaken === null) sourceTaken = row;
      }
      const validPair = active.length === 2 && outgoing !== null && sourceTaken !== null
        && EFFECTS_NUMBER_IS_INTEGER(outgoing.turns) && outgoing.turns > 0
        && EFFECTS_NUMBER_IS_INTEGER(sourceTaken.turns) && sourceTaken.turns > 0
        && outgoing.turns === sourceTaken.turns
        && outgoing.applierId != null && sourceTaken.applierId != null
        && identityString(outgoing.applierId, 'effects.applierId')
          === identityString(sourceTaken.applierId, 'effects.applierId')
        && outgoing.multiplier === 0.85
        && sourceTaken.multiplier === 1.20;
      if (!validPair) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_ELEMENTAL_DOMINION_UNRESOLVED',
          'Cannot safely remove an incomplete, overlapping or modified Elemental Dominion pair from ' + recipientId,
          { recipientId, effectName });
      }
      const removed = new EFFECTS_ARRAY_CONSTRUCTOR();
      for (let index = 0; index < active.length; index += 1) {
        effectsAppendArrayValue(removed, active[index].removed);
      }
      const next = commitParentArray(snapshot, retained);
      return {
        type: 'cleanse', source: 'Blessed Recovery', actorId: ownerId,
        recipientId, effectName, removed, stateAfter: next.length
      };
    }

    case 'Death Mark': {
      const snapshot = snapshotParentArray('targetMarks', recipientId + '.targetMarks', 'skip');
      const active = new EFFECTS_ARRAY_CONSTRUCTOR();
      for (let index = 0; index < snapshot.entries.length; index += 1) {
        const entry = snapshot.entries[index];
        const mark = entry.value;
        if (!mark || (typeof mark !== 'object' && typeof mark !== 'function')) {
          continue;
        }
        const source = readOptionalRowField(mark, 'source',
          recipientId + '.targetMarks[' + entry.index + ']');
        if (!source.present || source.value !== 'Death Mark') {
          continue;
        }
        const label = recipientId + '.targetMarks[' + entry.index + ']';
        const turns = ownData(mark, 'turns', label).value;
        const multiplier = ownData(mark, 'multiplier', label).value;
        const applierId = ownData(mark, 'applierId', label).value;
        if (!EFFECTS_NUMBER_IS_INTEGER(turns) || turns < 0
            || typeof multiplier !== 'number' || !EFFECTS_NUMBER_IS_FINITE(multiplier)
            || applierId == null) {
          reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATE_INVALID',
            label + ' is a malformed Death Mark', { recipientId, effectName, field: 'targetMarks', index: entry.index });
        }
        if (turns > 0) {
          effectsAppendArrayValue(active, {
            index: entry.index,
            turns,
            multiplier,
            removed: snapshotEnumerableRecord(mark, label)
          });
        }
      }
      if (active.length === 0) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATUS_INACTIVE',
          'Cannot replay a Death Mark cleanse for ' + recipientId + ' without an active Death Mark',
          { recipientId, effectName });
      }
      if (active.length !== 1 || active[0].multiplier !== 1.25 || active[0].turns !== 1) {
        reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STACKING_UNRESOLVED',
          'Cannot safely cleanse ' + recipientId + ' non-canonical or concurrent Death Mark contributions',
          { recipientId, effectName });
      }
      const nextValues = new EFFECTS_ARRAY_CONSTRUCTOR();
      for (let index = 0; index < snapshot.entries.length; index += 1) {
        const entry = snapshot.entries[index];
        if (entry.index !== active[0].index) effectsAppendArrayValue(nextValues, entry.value);
      }
      const next = commitParentArray(snapshot, nextValues);
      const removed = new EFFECTS_ARRAY_CONSTRUCTOR();
      effectsAppendArrayValue(removed, active[0].removed);
      return {
        type: 'cleanse', source: 'Blessed Recovery', actorId: ownerId,
        recipientId, effectName, removed, stateAfter: next.length
      };
    }

    default:
      reject('STRATEGY_BLESSED_RECOVERY_CLEANSE_STATUS_UNMODELED',
        'Unsupported Blessed Recovery cleanse status: ' + effectName,
        { recipientId, effectName });
  }
}

function tickFrostfireWhenDueInternal(unit, subsequentOwnerStartDamage = 0) {

  let effectsDescriptor;
  try {
    effectsDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'frostfireEffects');
  } catch {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'reflection_failure');
  }
  if (!effectsDescriptor) {
    if (frostfireParentIsInherited(unit)) {
      throw frostfireCounterStateError(null, 'frostfireEffects', 'missing_own_data');
    }
    return [];
  }
  if (!effectsHasOwnProperty(effectsDescriptor, 'value')) {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'accessor');
  }
  const effects = effectsDescriptor.value;
  if (!EFFECTS_ARRAY_IS_ARRAY(effects)) return [];

  let lengthDescriptor;
  try {
    lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(effects, 'length');
  } catch {
    throw frostfireCounterStateError(null, 'length', 'reflection_failure');
  }
  if (!lengthDescriptor
      || !effectsHasOwnProperty(lengthDescriptor, 'value')
      || !EFFECTS_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value) || lengthDescriptor.value < 0) {
    throw frostfireCounterStateError(null, 'length', 'invalid_value');
  }
  if (lengthDescriptor.value === 0) return [];
  // The tick rebuilds this array after damage to remove expired rows. A
  // read-only own destination must therefore be rejected before any HP or
  // counter mutation, rather than throwing at the final assignment.
  if (effectsDescriptor.writable !== true) {
    throw frostfireCounterStateError(null, 'frostfireEffects', 'not_writable');
  }

  const records = [];
  const counterSnapshots = [];
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    let slot;
    try {
      slot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(effects, EFFECTS_STRING_CONSTRUCTOR(index));
    } catch {
      throw frostfireCounterStateError(index, 'effect', 'reflection_failure');
    }
    if (!slot || !effectsHasOwnProperty(slot, 'value')) {
      throw frostfireCounterStateError(index, 'effect', 'missing_own_data');
    }
    const record = slot.value;
    // Capture every own data descriptor once. An active row Proxy's [[Set]]
    // trap is never used to consume its clocks; the tick replaces the row with
    // a plain data snapshot before the first HP mutation.
    const snapshot = snapshotFrostfireRecord(record, index);
    effectsAppendArrayValue(records, record);
    effectsAppendArrayValue(counterSnapshots, snapshot);
  }

  let activeCount = 0;
  for (let index = 0; index < counterSnapshots.length; index += 1) {
    const row = counterSnapshots[index];
    if (row.turnsRemaining > 0 && row.remainingDamage > 0) activeCount += 1;
  }
  if (activeCount > 1) {
    const error = new EFFECTS_ERROR_CONSTRUCTOR('Cannot resolve Frostfire owner-start with multiple active effects');
    error.code = 'FROSTFIRE_ACTIVE_STACK_STATE_UNSUPPORTED';
    error.activeEffects = activeCount;
    throw error;
  }
  let activeIndex = -1;
  for (let index = 0; index < counterSnapshots.length; index += 1) {
    const row = counterSnapshots[index];
    if (row.turnsRemaining > 0 && row.remainingDamage > 0) { activeIndex = index; break; }
  }
  if (activeIndex >= 0) {
    // Inactive rows are retained historical bookkeeping, not an ordering
    // barrier. Preflight the one active target-scoped row wherever it appears.
    const active = counterSnapshots[activeIndex];
    if (!active.remainingDamageWritable) {
      throw frostfireCounterStateError(activeIndex, 'remainingDamage', 'not_writable');
    }
    if (!active.turnsRemainingWritable) {
      throw frostfireCounterStateError(activeIndex, 'turnsRemaining', 'not_writable');
    }
  }

  const updatedSnapshots = [];
  const updatedRecords = [];
  for (let index = 0; index < counterSnapshots.length; index += 1) {
    const row = counterSnapshots[index];
    effectsAppendArrayValue(updatedSnapshots, {
      remainingDamage: row.remainingDamage,
      turnsRemaining: row.turnsRemaining
    });
    effectsAppendArrayValue(updatedRecords, records[index]);
  }
  const pendingTicks = [];
  for (let index = 0; index < records.length; index += 1) {
    const counters = counterSnapshots[index];
    if (!(counters.turnsRemaining > 0) || !(counters.remainingDamage > 0)) continue;
    // Captured split: round the remaining integer total over remaining ticks,
    // carrying any rounding remainder forward (22,375 -> 11,188 + 11,187).
    const amount = counters.turnsRemaining === 1
      ? counters.remainingDamage : jsRound(counters.remainingDamage / counters.turnsRemaining);
    const remainingDamage = EFFECTS_MATH_MAX(0, counters.remainingDamage - amount);
    const turnsRemaining = counters.turnsRemaining - 1;
    // Stage a detached own-data row before the first HP write. The original
    // row may be a Proxy whose set trap rejects or silently swallows a counter
    // assignment even while its descriptors report writable data properties.
    updatedRecords[index] = copyFrostfireRecordWithCounters(
      counters, index, remainingDamage, turnsRemaining);
    updatedSnapshots[index] = { remainingDamage, turnsRemaining };
    effectsAppendArrayValue(pendingTicks, { index, amount, totalDamage: counters.totalDamage, turnsRemaining });
  }

  // Damage itself must be resolvable before consuming any Frostfire clock.
  // applyDamage() performs this same shield-source preflight, but doing it only
  // after the parent replacement would consume the scheduled tick if the
  // target has two otherwise-valid positive shield sources with no captured
  // absorption order. The parent/counters and Native owner-start marker must
  // remain retryable on that failure.
  let hasPositivePendingTick = false;
  for (let index = 0; index < pendingTicks.length; index += 1) {
    if (pendingTicks[index].amount > 0) { hasPositivePendingTick = true; break; }
  }
  let pendingDamage = 0;
  for (let index = 0; index < pendingTicks.length; index += 1) {
    pendingDamage += pendingTicks[index].amount;
  }
  if (typeof subsequentOwnerStartDamage !== 'number'
      || !EFFECTS_NUMBER_IS_FINITE(subsequentOwnerStartDamage)
      || subsequentOwnerStartDamage < 0) {
    throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'subsequent owner-start damage must be finite and nonnegative'
    );
  }
  if (hasPositivePendingTick) {
    // Include the later Poison/Burn/Bleed ticks in the lethal-state preflight.
    // If their cumulative total will require Saint/Revive cleanup, validate
    // those destinations before this earlier Frostfire parent is consumed.
    preflightOwnerStartDamage(unit, pendingDamage + subsequentOwnerStartDamage, {
      source: 'Frostfire Bite',
      tag: 'frostfire_tick'
    });
  }

  // Build and verify the retained parent replacement before the first HP
  // write. A caller-owned unit Proxy may reject or swallow [[Set]] even when
  // its own descriptor reports a writable data property.
  const retainedEffects = [];
  for (let index = 0; index < records.length; index += 1) {
    if (updatedSnapshots[index].turnsRemaining > 0
        && updatedSnapshots[index].remainingDamage > 0) {
      effectsAppendArrayValue(retainedEffects, updatedRecords[index]);
    }
  }
  replaceFrostfireParent(unit, effectsDescriptor, retainedEffects);

  // Parent replacement itself may invoke a caller Proxy defineProperty trap.
  // Re-run the damage preflight after that callback and roll the parent back
  // if it invalidated an HP/alive/shield/Miracle Thread destination. This
  // keeps the scheduled Frostfire tick retryable without applying damage.
  if (hasPositivePendingTick) {
    try {
      preflightOwnerStartDamage(unit, pendingDamage + subsequentOwnerStartDamage, {
        source: 'Frostfire Bite',
        tag: 'frostfire_tick'
      });
    } catch (preflightError) {
      const committedParentDescriptor = {
        ...effectsDescriptor,
        value: retainedEffects
      };
      let currentParentDescriptor;
      try {
        currentParentDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          unit, 'frostfireEffects'
        );
      } catch (_reflectionError) {
        currentParentDescriptor = null;
      }
      if (sameOwnerTurnOwnDataDescriptor(currentParentDescriptor, committedParentDescriptor)) {
        try {
          EFFECTS_REFLECT_DEFINE_PROPERTY(unit, 'frostfireEffects', effectsDescriptor);
        } catch (_rollbackError) {
          // The descriptor postcondition below is authoritative.
        }
      }
      let restoredParentDescriptor;
      try {
        restoredParentDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          unit, 'frostfireEffects'
        );
      } catch (_reflectionError) {
        restoredParentDescriptor = null;
      }
      if (!sameOwnerTurnOwnDataDescriptor(restoredParentDescriptor, effectsDescriptor)) {
        const rollbackError = new EFFECTS_ERROR_CONSTRUCTOR(
          'Frostfire parent rollback failed after owner-start damage preflight was invalidated'
        );
        rollbackError.code = 'STRATEGY_OWNER_START_ROLLBACK_FAILED';
        rollbackError.field = 'frostfireEffects';
        rollbackError.cause = preflightError;
        throw rollbackError;
      }
      throw preflightError;
    }
  }

  const events = [];
  for (let tickIndex = 0; tickIndex < pendingTicks.length; tickIndex += 1) {
    const tick = pendingTicks[tickIndex];
    const damageEvent = applyDamage(unit, tick.amount, { source: 'Frostfire Bite', tag: 'frostfire_tick' });
    effectsAppendArrayValue(events, { ...damageEvent,
      totalDamage: tick.totalDamage, tickTurnsRemaining: tick.turnsRemaining });
  }
  return events;
}

function tickFrostfireWhenDue(unit) {
  if (!readOwnerStartAliveOwnData(unit, (field, reason) => {
    throw frostfireCounterStateError(null, field, reason);
  })) return [];
  const ownerStartSnapshot = captureDotOwnerStartTransaction(unit);
  try {
    const snapshotAlive = bindOwnerStartAliveToTransaction(unit, ownerStartSnapshot);
    if (!snapshotAlive) return [];
    return tickFrostfireWhenDueInternal(unit, 0);
  } catch (frostfireError) {
    rollbackDotOwnerStartTransaction(ownerStartSnapshot, frostfireError);
    throw frostfireError;
  }
}

var DOT_OWNER_START_ROOT_FIELDS = [
  'hp', 'alive', 'shield', 'reviveShieldAmount', 'reviveShieldTurns',
  'oathShieldLayer', 'manaShieldLayer', 'manaShieldTurns', 'divineBarrierLayer',
  'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
  'radiantGuardShieldLayer', 'sacredOathShieldLayer', 'radiantGuardSacredOathBundle',
  'miracleThreadUsed', 'miracleThreadHealCut', 'frostfireEffects',
  'dotOwnerStartTicksApplied', 'burnActionPending'
];
var DOT_OWNER_START_LAYER_FIELDS = [
  'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
  'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
  'radiantGuardShieldLayer', 'sacredOathShieldLayer', 'radiantGuardSacredOathBundle'
];

function dotOwnerStartStateFailure(field, reason, message, observedDescriptor) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    message || 'Owner-start DoT transaction could not safely snapshot target state: ' + field
  );
  // These failures can be raised after a caller-owned Proxy callback. Define
  // metadata directly so inherited Error/TypeError setters cannot intercept
  // the typed lifecycle rejection.
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGY_DOT_OWNER_START_STATE_INVALID',
    writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
    value: field, writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
    value: reason, writable: true, enumerable: true, configurable: true
  });
  if (arguments.length >= 4) {
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'hasObservedDescriptor', {
      value: true, writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'observedDescriptor', {
      value: observedDescriptor, writable: true, enumerable: true, configurable: true
    });
  }
  throw error;
}

function sameDotOwnerStartDescriptor(actual, expected) {
  if (actual === null || expected === null) return actual === expected;
  if (!actual || !expected) return false;
  const actualData = effectsHasOwnProperty(actual, 'value');
  const expectedData = effectsHasOwnProperty(expected, 'value');
  if (actualData !== expectedData
      || actual.enumerable !== expected.enumerable
      || actual.configurable !== expected.configurable) return false;
  if (actualData) {
    return EFFECTS_OBJECT_IS(actual.value, expected.value)
      && actual.writable === expected.writable;
  }
  return EFFECTS_OBJECT_IS(actual.get, expected.get)
    && EFFECTS_OBJECT_IS(actual.set, expected.set);
}

function readDotOwnerStartDescriptor(owner, key, field) {
  try {
    return EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(owner, key) || null;
  } catch (_reflectionError) {
    dotOwnerStartStateFailure(field, 'reflection_failure');
  }
}

function readDotOwnerStartEntry(entry) {
  return readDotOwnerStartDescriptor(entry.owner, entry.key, entry.field);
}

function assertDotOwnerStartSnapshotUnchanged(snapshot) {
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < snapshot.rootEntries.length; index += 1) {
      const entry = snapshot.rootEntries[index];
      const actual = readDotOwnerStartEntry(entry);
      if (!sameDotOwnerStartDescriptor(actual, entry.descriptor)) {
        dotOwnerStartStateFailure(entry.field, 'destination_changed_after_preflight');
      }
    }
    for (let index = 0; index < snapshot.layerEntries.length; index += 1) {
      const entry = snapshot.layerEntries[index];
      const actual = readDotOwnerStartEntry(entry);
      if (!sameDotOwnerStartDescriptor(actual, entry.descriptor)) {
        dotOwnerStartStateFailure(entry.field, 'destination_changed_after_preflight');
      }
    }
  }
}

// Owner-start tick amounts are derived from these immutable source fields.
// They are a read set, not part of the transaction write set: if a caller Proxy
// publishes a newer input during preflight, preserve that input and abort the
// stale owner-start rather than restoring it with our own HP/shield rollback.
function captureDotOwnerStartReadSet(unit, poisonStatus, burnStatus, bleedStatus) {
  const entries = [
    { owner: unit, key: 'poisonTurns', field: 'poisonTurns', descriptor: poisonStatus.turnsDescriptor || null },
    { owner: unit, key: 'poisoned', field: 'poisoned', descriptor: poisonStatus.poisonedDescriptor || null },
    { owner: unit, key: 'burnTurns', field: 'burnTurns', descriptor: burnStatus.descriptors.burnTurns },
    { owner: unit, key: 'burnDamagePenaltyActive', field: 'burnDamagePenaltyActive', descriptor: burnStatus.descriptors.burnDamagePenaltyActive },
    { owner: unit, key: 'burnActionPending', field: 'burnActionPending', descriptor: burnStatus.descriptors.burnActionPending },
    { owner: unit, key: 'bleedStacks', field: 'bleedStacks', descriptor: bleedStatus.stacksDescriptor },
    { owner: unit, key: 'bleedTurns', field: 'bleedTurns', descriptor: bleedStatus.turnsDescriptor }
  ];
  const maxHPDescriptor = readDotOwnerStartDescriptor(unit, 'maxHP', 'maxHP');
  if (!maxHPDescriptor || !effectsHasOwnProperty(maxHPDescriptor, 'value')
      || typeof maxHPDescriptor.value !== 'number'
      || !EFFECTS_NUMBER_IS_FINITE(maxHPDescriptor.value) || maxHPDescriptor.value <= 0) {
    dotOwnerStartStateFailure('maxHP', 'invalid_read_set_value',
      'Owner-start DoT damage requires a finite positive own-data maxHP snapshot');
  }
  effectsAppendArrayValue(entries, {
    owner: unit, key: 'maxHP', field: 'maxHP', descriptor: maxHPDescriptor
  });
  const snapshot = { entries, maxHP: maxHPDescriptor.value };
  assertDotOwnerStartReadSetUnchanged(snapshot);
  return snapshot;
}

function assertDotOwnerStartReadSetUnchanged(snapshot, ignoredFields = []) {
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < snapshot.entries.length; index += 1) {
      const entry = snapshot.entries[index];
      let ignored = false;
      for (let ignoredIndex = 0; ignoredIndex < ignoredFields.length; ignoredIndex += 1) {
        if (ignoredFields[ignoredIndex] === entry.field) {
          ignored = true;
          break;
        }
      }
      if (ignored) continue;
      const actual = readDotOwnerStartDescriptor(entry.owner, entry.key, entry.field);
      if (!sameDotOwnerStartDescriptor(actual, entry.descriptor)) {
        dotOwnerStartStateFailure(entry.field, 'read_set_changed_after_preflight',
          'Owner-start DoT input changed after its tick snapshot: ' + entry.field, actual);
      }
    }
  }
}

function captureDotOwnerStartTransaction(unit) {
  const rootEntries = [];
  const layerEntries = [];
  for (let index = 0; index < DOT_OWNER_START_ROOT_FIELDS.length; index += 1) {
    const key = DOT_OWNER_START_ROOT_FIELDS[index];
    const descriptor = readDotOwnerStartDescriptor(unit, key, key);
    effectsAppendArrayValue(rootEntries, { owner: unit, key, field: key, descriptor });
  }
  for (let index = 0; index < DOT_OWNER_START_LAYER_FIELDS.length; index += 1) {
    const key = DOT_OWNER_START_LAYER_FIELDS[index];
    let parent = null;
    for (let rootIndex = 0; rootIndex < rootEntries.length; rootIndex += 1) {
      if (rootEntries[rootIndex].key === key) {
        parent = rootEntries[rootIndex];
        break;
      }
    }
    if (!parent || !parent.descriptor
        || !effectsHasOwnProperty(parent.descriptor, 'value')
        || !parent.descriptor.value || typeof parent.descriptor.value !== 'object') continue;
    const record = parent.descriptor.value;
    const descriptor = readDotOwnerStartDescriptor(record, 'remaining', key + '.remaining');
    effectsAppendArrayValue(layerEntries, {
      owner: record, key: 'remaining', field: key + '.remaining', descriptor
    });
  }
  const snapshot = { rootEntries, layerEntries };
  assertDotOwnerStartSnapshotUnchanged(snapshot);
  return snapshot;
}

function dotOwnerStartPreservedEntry(entry, preservedReadSetEntries) {
  for (let index = 0; index < preservedReadSetEntries.length; index += 1) {
    const preserved = preservedReadSetEntries[index];
    if (entry.owner === preserved.owner && entry.key === preserved.key) return preserved;
  }
  return null;
}

function dotOwnerStartExpectedDescriptor(entry, preservedReadSetEntries) {
  const preserved = dotOwnerStartPreservedEntry(entry, preservedReadSetEntries);
  return preserved ? preserved.descriptor : entry.descriptor;
}

function dotOwnerStartSnapshotMatches(snapshot, preservedReadSetEntries = []) {
  let matches = true;
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < snapshot.rootEntries.length; index += 1) {
      const entry = snapshot.rootEntries[index];
      let actual;
      try { actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.owner, entry.key) || null; }
      catch (_reflectionError) { matches = false; continue; }
      if (!sameDotOwnerStartDescriptor(
        actual, dotOwnerStartExpectedDescriptor(entry, preservedReadSetEntries)
      )) matches = false;
    }
    for (let index = 0; index < snapshot.layerEntries.length; index += 1) {
      const entry = snapshot.layerEntries[index];
      let actual;
      try { actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.owner, entry.key) || null; }
      catch (_reflectionError) { matches = false; continue; }
      if (!sameDotOwnerStartDescriptor(
        actual, dotOwnerStartExpectedDescriptor(entry, preservedReadSetEntries)
      )) matches = false;
    }
  }
  return matches;
}

function restoreDotOwnerStartEntry(entry) {
  try {
    return entry.descriptor === null
      ? EFFECTS_REFLECT_DELETE_PROPERTY(entry.owner, entry.key)
      : EFFECTS_REFLECT_DEFINE_PROPERTY(entry.owner, entry.key, entry.descriptor);
  } catch (_restoreError) {
    return false;
  }
}

function rollbackDotOwnerStartTransaction(snapshot, cause) {
  // Frostfire's own read-side snapshot contract deliberately preserves a
  // newer target parent installed by a re-entrant row descriptor callback.
  // That typed stale-parent rejection occurs before any owner-start write;
  // restoring the transaction's older parent here would undo the callback's
  // legitimate replacement and violate the existing Frostfire contract.
  if (cause?.code === 'FROSTFIRE_STATUS_STATE_INVALID'
      && cause?.field === 'frostfireEffects'
      && cause?.reason === 'destination_changed_after_preflight') return;

  const preservedReadSetEntries = [];
  const reportedConflicts = cause?.blackSkyRainTargetReadSetConflicts;
  if (cause?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && cause?.reason === 'read_set_changed_after_preflight'
      && EFFECTS_ARRAY_IS_ARRAY(reportedConflicts)) {
    for (let conflictIndex = 0; conflictIndex < reportedConflicts.length; conflictIndex += 1) {
      const conflict = reportedConflicts[conflictIndex];
      if (!conflict || typeof conflict.field !== 'string'
          || !conflict.owner || typeof conflict.key !== 'string') continue;
      const entrySets = [snapshot.rootEntries, snapshot.layerEntries];
      for (let setIndex = 0; setIndex < entrySets.length; setIndex += 1) {
        const entries = entrySets[setIndex];
        for (let index = 0; index < entries.length; index += 1) {
          const entry = entries[index];
          if (entry.owner === conflict.owner && entry.key === conflict.key
              && entry.field === conflict.field) {
            let alreadyPreserved = false;
            for (let prior = 0; prior < preservedReadSetEntries.length; prior += 1) {
              if (preservedReadSetEntries[prior].owner === entry.owner
                  && preservedReadSetEntries[prior].key === entry.key) {
                alreadyPreserved = true;
                break;
              }
            }
            if (!alreadyPreserved) {
              effectsAppendArrayValue(preservedReadSetEntries, {
                owner: entry.owner,
                key: entry.key,
                field: entry.field,
                descriptor: conflict.descriptor
              });
            }
            break;
          }
        }
      }
    }
  } else if (cause?.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
      && cause?.reason === 'read_set_changed_after_preflight'
      && cause?.hasObservedDescriptor === true
      && typeof cause.field === 'string') {
    const entrySets = [snapshot.rootEntries, snapshot.layerEntries];
    for (let setIndex = 0; setIndex < entrySets.length; setIndex += 1) {
      const entries = entrySets[setIndex];
      for (let index = 0; index < entries.length; index += 1) {
        const entry = entries[index];
        if (entry.field === cause.field) {
          effectsAppendArrayValue(preservedReadSetEntries, {
            owner: entry.owner,
            key: entry.key,
            field: entry.field,
            descriptor: cause.observedDescriptor
          });
          break;
        }
      }
      if (preservedReadSetEntries.length > 0) break;
    }
  }

  if (dotOwnerStartSnapshotMatches(snapshot, preservedReadSetEntries)) return;
  let rollbackFailureField = null;

  // Restore nested layer balances before restoring their parent references.
  for (let index = snapshot.layerEntries.length - 1; index >= 0; index -= 1) {
    const entry = snapshot.layerEntries[index];
    if (dotOwnerStartPreservedEntry(entry, preservedReadSetEntries)) continue;
    if (!restoreDotOwnerStartEntry(entry) && rollbackFailureField === null) {
      rollbackFailureField = entry.field;
    }
  }
  for (let index = snapshot.rootEntries.length - 1; index >= 0; index -= 1) {
    const entry = snapshot.rootEntries[index];
    if (dotOwnerStartPreservedEntry(entry, preservedReadSetEntries)) continue;
    if (!restoreDotOwnerStartEntry(entry) && rollbackFailureField === null) {
      rollbackFailureField = entry.field;
    }
  }
  // Caller-published descriptors are retained after every sibling restoration
  // trap has returned, so one rollback trap cannot erase another publication.
  for (let index = 0; index < preservedReadSetEntries.length; index += 1) {
    const preserved = preservedReadSetEntries[index];
    if (!restoreDotOwnerStartEntry(preserved) && rollbackFailureField === null) {
      rollbackFailureField = preserved.field;
    }
  }

  // Proxy restoration traps may mutate a sibling already restored. Verify the
  // complete root and nested write set only after every trap has returned.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < snapshot.rootEntries.length; index += 1) {
      const entry = snapshot.rootEntries[index];
      let actual;
      try { actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.owner, entry.key) || null; }
      catch (_reflectionError) {
        if (rollbackFailureField === null) rollbackFailureField = entry.field;
        continue;
      }
      if (!sameDotOwnerStartDescriptor(
        actual, dotOwnerStartExpectedDescriptor(entry, preservedReadSetEntries)
      ) && rollbackFailureField === null) rollbackFailureField = entry.field;
    }
    for (let index = 0; index < snapshot.layerEntries.length; index += 1) {
      const entry = snapshot.layerEntries[index];
      let actual;
      try { actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.owner, entry.key) || null; }
      catch (_reflectionError) {
        if (rollbackFailureField === null) rollbackFailureField = entry.field;
        continue;
      }
      if (!sameDotOwnerStartDescriptor(
        actual, dotOwnerStartExpectedDescriptor(entry, preservedReadSetEntries)
      ) && rollbackFailureField === null) rollbackFailureField = entry.field;
    }
  }

  if (rollbackFailureField !== null) {
    const error = new EFFECTS_ERROR_CONSTRUCTOR(
      'Owner-start DoT transaction failed and rollback could not be verified'
    );
    error.code = 'STRATEGY_DOT_OWNER_START_ROLLBACK_FAILED';
    error.field = rollbackFailureField;
    error.rollbackVerified = false;
    error.cause = cause;
    throw error;
  }
}


function tickStartOfOwnerTurn(unit, { burnOutgoingPenaltyForAction = false } = {}) {
  if (unit === null || (typeof unit !== 'object' && typeof unit !== 'function')) {
    throw new TypeError('DoT owner-start requires a combatant object');
  }
  // The durable phase marker rejects sequential duplicate calls. This private
  // identity guard also rejects a Proxy callback that re-enters this public
  // entrypoint before the first invocation can publish that marker.
  if (EFFECTS_OWNER_TURN_LIFECYCLE_IN_PROGRESS
      || effectsWeakSetHas(EFFECTS_DOT_OWNER_START_IN_PROGRESS, unit)
      || effectsWeakSetHas(EFFECTS_OWNER_TURN_ADVANCE_IN_PROGRESS, unit)) {
    dotOwnerStartStateFailure(
      'dotOwnerStartTicksApplied',
      'in_progress',
      'Owner-turn lifecycle is already executing for this combatant'
    );
  }
  EFFECTS_OWNER_TURN_LIFECYCLE_IN_PROGRESS = true;
  effectsWeakSetAdd(EFFECTS_DOT_OWNER_START_IN_PROGRESS, unit);
  try {
  const events = [];
  if (!readOwnerStartAliveOwnData(unit, dotOwnerStartStateFailure)) return events;
  // Reject duplicate entry before invoking any status descriptor/Proxy hooks;
  // the Native lifecycle uses the same marker to enforce one owner-start phase.
  const ownerStartPhase = inspectDotOwnerStartTicksApplied(unit, { requireWritable: true });
  if (ownerStartPhase.value === true) {
    dotOwnerStartStateFailure(
      'dotOwnerStartTicksApplied',
      'already_applied',
      'DoT owner-start phase has already been applied for this owner turn'
    );
  }
  const poisonStatus = inspectPoisonStatus(unit);
  // Capture all target-owned DoT clocks before any owner-start effect can
  // mutate HP, shields, counters or the phase marker.
  const burnStatus = inspectBurnStatus(unit);
  const bleedStatus = inspectBleedStatus(unit);
  const ownerStartReadSet = captureDotOwnerStartReadSet(
    unit, poisonStatus, burnStatus, bleedStatus
  );

  const poisonTickAmount = poisonStatus.hasTurnCounter && poisonStatus.turns > 0
    ? jsRound(ownerStartReadSet.maxHP * 0.01) : 0;
  const burnTickAmount = burnStatus.turns > 0
    ? jsRound(ownerStartReadSet.maxHP * 0.01) : 0;
  const bleedTickAmount = bleedStatus.stacks > 0 && bleedStatus.turns > 0
    ? jsRound(ownerStartReadSet.maxHP * 0.01 * bleedStatus.stacks) : 0;
  const subsequentOwnerStartDamage = poisonTickAmount + burnTickAmount + bleedTickAmount;

  // Snapshot before the no-commit preflight as well as the first tick. Besides
  // catching later cross-tick commit failures, this lets rollback detect a
  // hostile descriptor callback that mutates a sibling destination mid-check.
  const ownerStartSnapshot = captureDotOwnerStartTransaction(unit);
  try {
    // The transaction snapshot and its verification invoke Proxy descriptor
    // traps. Revalidate the input read set before using the captured amounts.
    assertDotOwnerStartReadSetUnchanged(ownerStartReadSet);
    if (subsequentOwnerStartDamage > 0) {
      preflightOwnerStartDamage(unit, subsequentOwnerStartDamage, {
        source: 'owner-start DoT sequence',
        tag: 'owner_start_dot_preflight'
      });
      // Damage destination preflight is callback-capable. Do not let a changed
      // status clock or maxHP silently reuse the earlier tick amount.
      assertDotOwnerStartReadSetUnchanged(ownerStartReadSet);
    }

    // Include later Poison/Burn/Bleed damage in Frostfire's own preflight,
    // then keep every committed tick inside the same rollback boundary.
    // The earlier status snapshot callbacks may have changed liveness.
    // Re-read the own-data decision at Frostfire's actual commit boundary, as
    // the previous internal property guard did, without invoking [[Get]].
    const aliveBeforeFrostfire = readOwnerStartAliveOwnData(unit, dotOwnerStartStateFailure);
    const frostfireEvents = aliveBeforeFrostfire
      ? tickFrostfireWhenDueInternal(unit, subsequentOwnerStartDamage)
      : [];
    // Frostfire row/parent publication may execute Proxy traps. Any changed
    // DoT source input aborts before the next ordered tick is committed.
    assertDotOwnerStartReadSetUnchanged(ownerStartReadSet);
    for (let index = 0; index < frostfireEvents.length; index += 1) {
      effectsAppendArrayValue(events, frostfireEvents[index]);
    }
    unit.dotOwnerStartTicksApplied = true;
    assertDotOwnerStartReadSetUnchanged(ownerStartReadSet);

    // Captured target-owned DoT order: Frostfire → Poison → Burn → Bleed.
    // Black Sky rain is caster-owned and resolved separately.
    if (readOwnerStartAliveOwnData(unit, dotOwnerStartStateFailure)
        && poisonStatus.hasTurnCounter && poisonStatus.turns > 0) {
      effectsAppendArrayValue(events,
        applyDamage(unit, poisonTickAmount, { source: 'poison', tag: 'poison_tick' }));
    }
    // Poison damage callbacks cannot rebind the later Burn/Bleed source clocks.
    assertDotOwnerStartReadSetUnchanged(ownerStartReadSet);
    const aliveBeforeBurn = readOwnerStartAliveOwnData(unit, dotOwnerStartStateFailure);
    if (aliveBeforeBurn && burnStatus.turns > 0) {
      const burnEvent = tickBurnWhenDueWithSnapshot(unit, {
        outgoingPenaltyForAction: burnOutgoingPenaltyForAction,
        statusSnapshot: burnStatus,
        damageAmount: burnTickAmount,
        aliveSnapshot: aliveBeforeBurn,
        hasAliveSnapshot: true
      });
      effectsAppendArrayValue(events, burnEvent);
      // The private Burn helper may set only this one validated latch for the
      // upcoming action. Advance the captured descriptor to that exact value;
      // all later callbacks must still match the new read-set expectation.
      if (burnEvent !== null && burnOutgoingPenaltyForAction === true
          && burnStatus.turns === 1 && burnStatus.outgoingDamagePenaltyActive) {
        const before = burnStatus.descriptors.burnActionPending;
        const expected = { ...before, value: true };
        for (let index = 0; index < ownerStartReadSet.entries.length; index += 1) {
          const entry = ownerStartReadSet.entries[index];
          if (entry.field === 'burnActionPending') {
            entry.descriptor = expected;
            break;
          }
        }
      }
    }
    // The exact expected Burn latch write is now part of the read-set. Check
    // all inputs again before the final Bleed tick can commit.
    assertDotOwnerStartReadSetUnchanged(ownerStartReadSet);
    if (readOwnerStartAliveOwnData(unit, dotOwnerStartStateFailure)
        && bleedStatus.stacks > 0 && bleedStatus.turns > 0) {
      effectsAppendArrayValue(events,
        applyDamage(unit, bleedTickAmount, { source: 'bleed', tag: 'bleed_tick' }));
    }
    // Bleed is the final ordered tick. Revalidate the entire read set after
    // its damage transaction; the exact expected Burn action-latch descriptor
    // was advanced above, so late callbacks cannot rebind it or any other input.
    assertDotOwnerStartReadSetUnchanged(ownerStartReadSet);
    return events;
  } catch (ownerStartError) {
    rollbackDotOwnerStartTransaction(ownerStartSnapshot, ownerStartError);
    throw ownerStartError;
  }
  } finally {
    effectsWeakSetDelete(EFFECTS_DOT_OWNER_START_IN_PROGRESS, unit);
    EFFECTS_OWNER_TURN_LIFECYCLE_IN_PROGRESS = false;
  }
}
function tickBurnWhenDueWithSnapshot(unit, {
  outgoingPenaltyForAction = false,
  statusSnapshot,
  damageAmount,
  aliveSnapshot,
  hasAliveSnapshot = false
} = {}) {
  const burnStatus = statusSnapshot;
  // Both public callers pass one descriptor-captured liveness decision;
  // retain an own-data fallback for any future private call site.
  const isAlive = hasAliveSnapshot
    ? aliveSnapshot
    : readOwnerStartAliveOwnData(unit, (field, reason) =>
      dotOwnerStartStateFailure(field, reason));
  if (!isAlive || burnStatus.turns <= 0) return null;
  const turnsRemainingAtTick = burnStatus.turns;
  // Owner-start passes the preflighted maxHP-derived scalar so a Proxy get
  // trap cannot change Burn damage after the descriptor read-set was checked.
  if (damageAmount === undefined) {
    burnStatusFailure('missing_read_set', 'maxHP');
  }
  const resolvedDamageAmount = damageAmount;
  const e = applyDamage(unit, resolvedDamageAmount, { source: 'burn', tag: 'burn_tick' });
  // R338: this duration remains active through the upcoming action.
  const outgoingPenaltyActive = burnStatus.outgoingDamagePenaltyActive;
  if (outgoingPenaltyForAction === true && turnsRemainingAtTick === 1 && outgoingPenaltyActive) {
    writeBurnStatusFields(unit, { burnActionPending: true }, burnStatus);
  }
  return { ...e, turnsRemaining: turnsRemainingAtTick,
    turnsRemainingClock: 'recipient_owner_turn_end',
    outgoingDamageReduction: outgoingPenaltyActive ? 0.1 : 0,
    outgoingDamagePenaltyActive: outgoingPenaltyActive };
}

// The standalone Burn helper has no outer owner-start read set to bind
// damage to. Capture maxHP as own data before its rollback snapshot, then
// revalidate the exact descriptor after every callback-capable snapshot/tick
// boundary. The computed scalar is passed into the private helper so no
// caller-owned maxHP getter can change the damage after preflight.
function snapshotStandaloneBurnDamageAmount(unit) {
  let descriptor;
  try {
    descriptor = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'maxHP');
  } catch (_reflectionError) {
    burnStatusFailure('reflection_failure', 'maxHP');
  }
  if (!descriptor) burnStatusFailure('missing_own_data', 'maxHP');
  if (!burnStatusHasOwn(descriptor, 'value')) {
    burnStatusFailure('accessor', 'maxHP');
  }
  const maxHP = descriptor.value;
  if (typeof maxHP !== 'number' || !EFFECTS_NUMBER_IS_FINITE(maxHP) || maxHP <= 0) {
    burnStatusFailure('invalid_value', 'maxHP');
  }
  return { descriptor, damageAmount: jsRound(maxHP * 0.01) };
}

function assertStandaloneBurnDamageAmountUnchanged(unit, snapshot) {
  let actual;
  try {
    actual = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'maxHP') || null;
  } catch (_reflectionError) {
    dotOwnerStartStateFailure('maxHP', 'reflection_failure');
  }
  if (!sameDotOwnerStartDescriptor(actual, snapshot.descriptor)) {
    dotOwnerStartStateFailure(
      'maxHP',
      'read_set_changed_after_preflight',
      'Standalone Burn maxHP changed while binding to its transaction snapshot',
      actual
    );
  }
}

// The private snapshot path is used only by the owner-start transaction.
// External Effects callers cannot forge a validated Burn duration/penalty
// tuple; the public helper always inspects the actual target descriptors.
function tickBurnWhenDue(unit, { outgoingPenaltyForAction = false } = {}) {
  const statusSnapshot = inspectBurnStatus(unit);
  // Capture the caller-facing liveness decision once. The private helper must
  // not re-read a Proxy/getter after the rollback snapshot has been captured.
  const aliveSnapshot = readOwnerStartAliveOwnData(unit, (field, reason) =>
    burnStatusFailure(reason, field));
  if (!aliveSnapshot || statusSnapshot.turns <= 0) return null;
  const damageSnapshot = snapshotStandaloneBurnDamageAmount(unit);

  // The standalone helper has the same damage-before-final-action-latch order
  // as the private owner-start path, but it is not called inside that outer
  // transaction. Retain the HP/shield/layer snapshot locally so a rejected
  // Burn latch write cannot leave its already-applied tick damage committed.
  const ownerStartSnapshot = captureDotOwnerStartTransaction(unit);
  try {
    const snapshotAlive = bindOwnerStartAliveToTransaction(unit, ownerStartSnapshot);
    assertStandaloneBurnDamageAmountUnchanged(unit, damageSnapshot);
    if (!snapshotAlive || statusSnapshot.turns <= 0) return null;
    const event = tickBurnWhenDueWithSnapshot(unit, {
      outgoingPenaltyForAction,
      statusSnapshot,
      damageAmount: damageSnapshot.damageAmount,
      aliveSnapshot: snapshotAlive,
      hasAliveSnapshot: true
    });
    // Shield/HP and Burn-latch Proxy callbacks occur during the tick. A newer
    // maxHP descriptor invalidates the old scalar and causes the surrounding
    // transaction to restore only the tick's HP/shield writes.
    assertStandaloneBurnDamageAmountUnchanged(unit, damageSnapshot);
    return event;
  } catch (burnError) {
    rollbackDotOwnerStartTransaction(ownerStartSnapshot, burnError);
    throw burnError;
  }
}

function captureFinalWishMaxHPSnapshot(target) {
  let descriptor;
  try {
    descriptor = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(target, 'maxHP');
  } catch (_reflectionError) {
    finalWishMaxHPFailure('reflection_failure');
  }
  if (!descriptor) finalWishMaxHPFailure('missing_own_data');
  if (!burnStatusHasOwn(descriptor, 'value')) finalWishMaxHPFailure('accessor');
  const value = descriptor.value;
  if (typeof value !== 'number' || !BURN_STATUS_NUMBER_IS_FINITE(value) || value <= 0) {
    finalWishMaxHPFailure('invalid_value');
  }
  const capability = EFFECTS_OBJECT_FREEZE(EFFECTS_OBJECT_CREATE(null));
  effectsWeakMapSet(FINAL_WISH_MAX_HP_SNAPSHOT_CAPABILITIES, capability, {
    target,
    value,
    writable: descriptor.writable === true,
    enumerable: descriptor.enumerable === true,
    configurable: descriptor.configurable === true
  });
  return capability;
}

function consumeFinalWishMaxHPSnapshot(target, capability) {
  const captured = effectsWeakMapGet(FINAL_WISH_MAX_HP_SNAPSHOT_CAPABILITIES, capability);
  if (!captured || captured.target !== target) {
    finalWishMaxHPFailure('snapshot_capability_invalid');
  }
  let descriptor;
  try {
    descriptor = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(target, 'maxHP');
  } catch (_reflectionError) {
    effectsWeakMapDelete(FINAL_WISH_MAX_HP_SNAPSHOT_CAPABILITIES, capability);
    finalWishMaxHPFailure('reflection_failure');
  }
  if (!descriptor || !burnStatusHasOwn(descriptor, 'value')
      || descriptor.value !== captured.value
      || (descriptor.writable === true) !== captured.writable
      || (descriptor.enumerable === true) !== captured.enumerable
      || (descriptor.configurable === true) !== captured.configurable) {
    effectsWeakMapDelete(FINAL_WISH_MAX_HP_SNAPSHOT_CAPABILITIES, capability);
    finalWishMaxHPFailure('source_changed');
  }
  effectsWeakMapDelete(FINAL_WISH_MAX_HP_SNAPSHOT_CAPABILITIES, capability);
  return captured.value;
}

function finalWishMaxHPFailure(reason) {
  const error = new BURN_STATUS_TYPE_ERROR_CONSTRUCTOR(
    'Final Wish requires a finite positive own-data maxHP snapshot');
  error.code = 'STRATEGY_FINAL_WISH_STATE_INVALID';
  error.field = 'maxHP';
  error.reason = reason;
  throw error;
}

function snapshotFinalWishMaxHP(target) {
  let descriptor;
  try {
    descriptor = BURN_STATUS_GET_OWN_PROPERTY_DESCRIPTOR(target, 'maxHP');
  } catch (_reflectionError) {
    finalWishMaxHPFailure('reflection_failure');
  }
  if (!descriptor) finalWishMaxHPFailure('missing_own_data');
  if (!burnStatusHasOwn(descriptor, 'value')) finalWishMaxHPFailure('accessor');
  const value = descriptor.value;
  if (typeof value !== 'number' || !BURN_STATUS_NUMBER_IS_FINITE(value) || value <= 0) {
    finalWishMaxHPFailure('invalid_value');
  }
  return value;
}

function finalWishBurst(target, { evaded = false } = {}) {
  if (evaded) return { triggered: false, reason: 'attack_evaded' };
  if (!isPoisonActive(target)) return { triggered: false, reason: 'target_not_poisoned' };
  // The public Effects API always derives damage from the target's own-data
  // maxHP. Engine callers use a separate opaque, target-bound capability when
  // they must carry a pre-hit snapshot across preview and commit.
  const resolvedMaxHP = snapshotFinalWishMaxHP(target);
  return { triggered: true, ...applyDamage(target, resolvedMaxHP * 0.02, { ignoreShield: true, source: 'Final Wish', tag: 'poison_burst' }) };
}

// Meteor stores its chosen target and resolves its base from the caster's current
// stats on the caster's next turn, before poison/bleed ticks. It is not AoE.
function meteorCast(owner, target, fullBar = false) {
  if (!owner || !target || !target.id) throw new TypeError('Meteor requires owner and selected target');
  const count = fullBar ? 2 : 1;
  for (let i = 0; i < count; i++) owner.meteorQueue.push({ targetId: String(target.id), multiplier: 3, due: 'next_owner_turn_start' });
  return { queued: count, targetId: String(target.id), multiplier: 3 };
}
function meteorTargetStateFailure(targetId, reason) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Meteor delayed target liveness must be own non-accessor data');
  // This helper may run after caller-owned Proxy descriptor callbacks. Publish
  // every diagnostic as an own data property through the captured primitive;
  // inherited Error/TypeError setters must never intercept typed failures.
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGY_METEOR_TARGET_STATE_INVALID',
    enumerable: true, writable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
    value: 'alive', enumerable: true, writable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
    value: reason, enumerable: true, writable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'targetId', {
    value: typeof targetId === 'string' ? targetId : null,
    enumerable: true, writable: true, configurable: true
  });
  throw error;
}

function readMeteorTargetAliveSnapshot(target, targetId) {
  let descriptor;
  try {
    descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'alive') || null;
  } catch (_reflectionError) {
    meteorTargetStateFailure(targetId, 'reflection_failure');
  }
  if (!descriptor) {
    const inherited = effectsHasInheritedOwnDescriptor(target, 'alive');
    if (inherited.status === 'reflection_failure') {
      meteorTargetStateFailure(targetId, 'reflection_failure');
    }
    if (inherited.present) meteorTargetStateFailure(targetId, 'inherited_value');
    // Preserve the existing skip behavior when an otherwise valid target has
    // no own liveness field at all.
    return { alive: false, descriptor: null };
  }
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    meteorTargetStateFailure(targetId, 'accessor');
  }
  if (typeof descriptor.value !== 'boolean') {
    meteorTargetStateFailure(targetId, 'invalid_value');
  }
  return { alive: descriptor.value, descriptor };
}

function sameMeteorTargetAliveDescriptor(left, right) {
  if (left === null || right === null) return left === right;
  return effectsHasOwnProperty(left, 'value')
    && effectsHasOwnProperty(right, 'value')
    && left.configurable === right.configurable
    && left.enumerable === right.enumerable
    && left.writable === right.writable
    && EFFECTS_OBJECT_IS(left.value, right.value);
}

function snapshotMeteorTargetAliveOwnData(target, targetId) {
  const snapshot = readMeteorTargetAliveSnapshot(target, targetId);
  if (!snapshot.descriptor) {
    meteorTargetStateFailure(targetId, 'missing_own_data');
  }
  if (typeof snapshot.descriptor.value !== 'boolean') {
    meteorTargetStateFailure(targetId, 'invalid_value');
  }
  const descriptor = {
    value: snapshot.descriptor.value,
    writable: snapshot.descriptor.writable === true,
    enumerable: snapshot.descriptor.enumerable === true,
    configurable: snapshot.descriptor.configurable === true
  };
  return EFFECTS_OBJECT_FREEZE({
    alive: descriptor.value,
    descriptor: EFFECTS_OBJECT_FREEZE(descriptor)
  });
}

function confirmMeteorTargetAliveOwnData(target, targetId, expectedSnapshot) {
  const current = snapshotMeteorTargetAliveOwnData(target, targetId);
  if (!expectedSnapshot
      || !sameMeteorTargetAliveDescriptor(current.descriptor, expectedSnapshot.descriptor)) {
    meteorTargetStateFailure(targetId, 'read_set_changed');
  }
  return current.alive;
}

function meteorQueueRowStateFailure(field, reason, targetId = null) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Meteor queued targetId and multiplier must remain own data descriptors');
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGY_METEOR_QUEUE_ROW_STATE_INVALID',
    enumerable: true, writable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
    value: field, enumerable: true, writable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
    value: reason, enumerable: true, writable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'targetId', {
    value: typeof targetId === 'string' ? targetId : null,
    enumerable: true, writable: true, configurable: true
  });
  throw error;
}

function readMeteorQueueRowOwnDataField(row, field, required = true) {
  let descriptor;
  try {
    descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(row, field) || null;
  } catch (_reflectionError) {
    meteorQueueRowStateFailure(field, 'reflection_failure');
  }
  if (!descriptor) {
    if (required) meteorQueueRowStateFailure(field, 'missing_own_data');
    return null;
  }
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    meteorQueueRowStateFailure(field, 'accessor');
  }
  return EFFECTS_OBJECT_FREEZE({
    value: descriptor.value,
    writable: descriptor.writable === true,
    enumerable: descriptor.enumerable === true,
    configurable: descriptor.configurable === true
  });
}

function sameMeteorQueueRowOwnDataField(left, right) {
  return Boolean(left && right
    && EFFECTS_OBJECT_IS(left.value, right.value)
    && left.writable === right.writable
    && left.enumerable === right.enumerable
    && left.configurable === right.configurable);
}

function snapshotMeteorQueueRowOwnData(row) {
  if (!row || typeof row !== 'object' || EFFECTS_ARRAY_IS_ARRAY(row)) {
    meteorQueueRowStateFailure('row', 'invalid_row');
  }
  const targetIdDescriptor = readMeteorQueueRowOwnDataField(row, 'targetId');
  if (typeof targetIdDescriptor.value !== 'string'
      || EFFECTS_REFLECT_APPLY(EFFECTS_STRING_TRIM, targetIdDescriptor.value, []).length === 0) {
    meteorQueueRowStateFailure('targetId', 'invalid_value');
  }
  const multiplierDescriptor = readMeteorQueueRowOwnDataField(row, 'multiplier');
  if (typeof multiplierDescriptor.value !== 'number'
      || !EFFECTS_NUMBER_IS_FINITE(multiplierDescriptor.value)
      || multiplierDescriptor.value < 0) {
    meteorQueueRowStateFailure('multiplier', 'invalid_value', targetIdDescriptor.value);
  }
  // Native also validates the due phase. Keep it optional for the legacy
  // direct Effects adapter, but snapshot its own-data descriptor whenever
  // present so neither consumer can silently rebind it across the drain.
  const dueDescriptor = readMeteorQueueRowOwnDataField(row, 'due', false);
  return EFFECTS_OBJECT_FREEZE({
    targetId: targetIdDescriptor.value,
    multiplier: multiplierDescriptor.value,
    due: dueDescriptor ? dueDescriptor.value : undefined,
    targetIdDescriptor,
    multiplierDescriptor,
    dueDescriptor
  });
}

function confirmMeteorQueueRowOwnData(row, expectedSnapshot) {
  if (!expectedSnapshot) {
    meteorQueueRowStateFailure('row', 'missing_preflight_snapshot');
  }
  const currentTargetId = readMeteorQueueRowOwnDataField(row, 'targetId');
  if (!sameMeteorQueueRowOwnDataField(
    currentTargetId, expectedSnapshot.targetIdDescriptor)) {
    meteorQueueRowStateFailure(
      'targetId', 'read_set_changed', expectedSnapshot.targetId);
  }
  const currentMultiplier = readMeteorQueueRowOwnDataField(row, 'multiplier');
  if (!sameMeteorQueueRowOwnDataField(
    currentMultiplier, expectedSnapshot.multiplierDescriptor)) {
    meteorQueueRowStateFailure(
      'multiplier', 'read_set_changed', expectedSnapshot.targetId);
  }
  const currentDue = readMeteorQueueRowOwnDataField(row, 'due', false);
  if (expectedSnapshot.dueDescriptor === null
      ? currentDue !== null
      : !sameMeteorQueueRowOwnDataField(currentDue, expectedSnapshot.dueDescriptor)) {
    meteorQueueRowStateFailure('due', 'read_set_changed', expectedSnapshot.targetId);
  }
  return true;
}

function createMeteorUnresolvedQueueRowEvents(owner, pending, reason, field) {
  const events = [];
  const actorId = EFFECTS_STRING_CONSTRUCTOR(owner.id);
  for (let index = 0; index < pending.length; index += 1) {
    const item = pending[index];
    effectsArrayPush(events, {
      source: 'Meteor Sigil',
      tag: 'delayed_explosion',
      status: 'unresolved_queue_row',
      actorId,
      targetId: item.targetId,
      input: 0,
      blocked: 0,
      dealt: 0,
      ignored: true,
      errorCode: 'STRATEGY_METEOR_QUEUE_ROW_STATE_INVALID',
      field: field || 'row',
      reason
    });
  }
  return events;
}

function createMeteorUnresolvedTargetEvents(owner, pending, reason) {
  const events = [];
  const actorId = EFFECTS_STRING_CONSTRUCTOR(owner.id);
  for (let index = 0; index < pending.length; index += 1) {
    const item = pending[index];
    effectsArrayPush(events, {
      source: 'Meteor Sigil',
      tag: 'delayed_explosion',
      status: 'unresolved_target_liveness',
      actorId,
      targetId: item.targetId,
      input: 0,
      blocked: 0,
      dealt: 0,
      ignored: true,
      errorCode: 'STRATEGY_METEOR_TARGET_STATE_INVALID',
      field: 'alive',
      reason
    });
  }
  return events;
}

function resolveMeteorAtTurnStart(owner, units, preparedTargetAliveReadSet = null) {
  const queue = owner.meteorQueue;
  const queueLength = queue.length;
  const pending = [];
  let preDrainFailureReason = null;
  let preDrainQueueRowFailure = null;
  if (preparedTargetAliveReadSet !== null
      && (!EFFECTS_ARRAY_IS_ARRAY(preparedTargetAliveReadSet)
        || preparedTargetAliveReadSet.length !== queueLength
        || (preparedTargetAliveReadSet.length > 0
          && (preparedTargetAliveReadSet.meteorQueue !== queue
            || preparedTargetAliveReadSet.meteorQueueLength !== queueLength)))) {
    preDrainFailureReason = 'prepared_read_set_mismatch';
  }

  // Use preflighted values when Native supplied them. Never re-read queued
  // targetId/multiplier through [[Get]]: a Proxy get trap must not replace the
  // decision-time multiplier after Native has prepared the turn.
  for (let index = 0; index < queueLength; index += 1) {
    const queueRow = queue[index];
    const preparedEntry = preparedTargetAliveReadSet === null
      ? null : preparedTargetAliveReadSet[index];
    const meteor = preparedEntry ? preparedEntry.meteor : queueRow;
    let rowSnapshot = preparedEntry ? preparedEntry.rowSnapshot : null;

    if (preparedTargetAliveReadSet !== null && !preparedEntry) {
      preDrainFailureReason = preDrainFailureReason || 'prepared_read_set_mismatch';
    }
    if (preparedEntry) {
      if (queueRow !== preparedEntry.meteor) {
        preDrainFailureReason = preDrainFailureReason || 'prepared_read_set_mismatch';
      }
      if (!rowSnapshot
          || !EFFECTS_OBJECT_IS(preparedEntry.targetId, rowSnapshot.targetId)
          || !EFFECTS_OBJECT_IS(preparedEntry.multiplier, rowSnapshot.multiplier)) {
        preDrainQueueRowFailure = preDrainQueueRowFailure
          || { field: 'row', reason: 'prepared_read_set_mismatch' };
      } else {
        try {
          confirmMeteorQueueRowOwnData(meteor, rowSnapshot);
        } catch (rowError) {
          preDrainQueueRowFailure = preDrainQueueRowFailure || {
            field: rowError?.field || 'row',
            reason: rowError?.reason || 'prepared_read_set_mismatch'
          };
        }
      }
    } else {
      try {
        rowSnapshot = snapshotMeteorQueueRowOwnData(meteor);
      } catch (rowError) {
        if (preparedTargetAliveReadSet === null) throw rowError;
        preDrainQueueRowFailure = preDrainQueueRowFailure || {
          field: rowError?.field || 'row',
          reason: rowError?.reason || 'invalid_row'
        };
      }
    }

    const targetId = preparedEntry ? preparedEntry.targetId : rowSnapshot?.targetId;
    const multiplier = preparedEntry ? preparedEntry.multiplier : rowSnapshot?.multiplier;
    const targetFromRoster = typeof targetId === 'string'
      ? (() => {
        for (let unitIndex = 0; unitIndex < units.length; unitIndex += 1) {
          const candidate = units[unitIndex];
          if (candidate && String(candidate.id) === targetId) return candidate;
        }
        return null;
      })()
      : null;
    const target = preparedEntry ? preparedEntry.target : targetFromRoster;
    if (preparedEntry && targetFromRoster !== preparedEntry.target) {
      preDrainFailureReason = preDrainFailureReason || 'prepared_read_set_mismatch';
    }

    let aliveSnapshot = { alive: false, descriptor: null };
    const preparedSnapshot = preparedEntry ? preparedEntry.snapshot : null;
    if (target) {
      try {
        if (preparedSnapshot && preparedTargetAliveReadSet !== null) {
          const alive = confirmMeteorTargetAliveOwnData(target, targetId, preparedSnapshot);
          aliveSnapshot = { alive, descriptor: preparedSnapshot.descriptor };
        } else {
          aliveSnapshot = readMeteorTargetAliveSnapshot(target, targetId);
        }
      } catch (readError) {
        if (preparedTargetAliveReadSet === null) throw readError;
        preDrainFailureReason = preDrainFailureReason
          || (readError?.reason || 'prepared_liveness_unverified');
        if (preparedSnapshot) {
          aliveSnapshot = {
            alive: preparedSnapshot.alive,
            descriptor: preparedSnapshot.descriptor
          };
        }
      }
    }
    effectsArrayPush(pending, {
      meteor, target, targetId, multiplier, aliveSnapshot, preparedSnapshot, rowSnapshot
    });
  }

  if (preparedTargetAliveReadSet !== null) {
    // A queue callback can remove a preflighted row before Effects reads the
    // current queue. Keep an explicit unresolved receipt for every prepared
    // row that is no longer present, rather than returning an empty result.
    for (let preparedIndex = 0; preparedIndex < preparedTargetAliveReadSet.length; preparedIndex += 1) {
      const entry = preparedTargetAliveReadSet[preparedIndex];
      let found = false;
      for (let pendingIndex = 0; pendingIndex < pending.length; pendingIndex += 1) {
        const item = pending[pendingIndex];
        if (item.meteor === entry.meteor && item.target === entry.target
            && item.targetId === entry.targetId) {
          found = true;
          break;
        }
      }
      if (!found) {
        preDrainFailureReason = preDrainFailureReason || 'queue_changed_after_native_preflight';
        effectsArrayPush(pending, {
          meteor: entry.meteor,
          target: entry.target,
          targetId: entry.targetId,
          multiplier: entry.multiplier,
          aliveSnapshot: {
            alive: !!(entry.snapshot && entry.snapshot.alive === true),
            descriptor: entry.snapshot ? entry.snapshot.descriptor : null
          },
          preparedSnapshot: entry.snapshot,
          rowSnapshot: entry.rowSnapshot
        });
      }
    }
  }

  // Alternate full read-set sweeps. Row descriptor callbacks can mutate a
  // target already inspected, and target callbacks can mutate a queued row.
  // Confirm both bindings together before any queue consumption.
  for (let pass = 0; pass < 3; pass += 1) {
    for (let offset = 0; offset < pending.length; offset += 1) {
      const index = pass % 2 === 0 ? offset : pending.length - 1 - offset;
      const item = pending[index];
      if (item.target) {
        try {
          if (item.preparedSnapshot && preparedTargetAliveReadSet !== null) {
            confirmMeteorTargetAliveOwnData(
              item.target, item.targetId, item.preparedSnapshot
            );
          } else {
            const current = readMeteorTargetAliveSnapshot(item.target, item.targetId);
            if (!sameMeteorTargetAliveDescriptor(item.aliveSnapshot.descriptor, current.descriptor)) {
              if (preparedTargetAliveReadSet === null) {
                meteorTargetStateFailure(item.targetId, 'read_set_changed');
              }
              preDrainFailureReason = preDrainFailureReason || 'read_set_changed';
            }
          }
        } catch (readError) {
          if (preparedTargetAliveReadSet === null) throw readError;
          preDrainFailureReason = preDrainFailureReason
            || (readError?.reason || 'prepared_liveness_unverified');
        }
      }
      if (item.rowSnapshot) {
        try {
          confirmMeteorQueueRowOwnData(item.meteor, item.rowSnapshot);
        } catch (rowError) {
          preDrainQueueRowFailure = preDrainQueueRowFailure || {
            field: rowError?.field || 'row',
            reason: rowError?.reason || 'read_set_changed'
          };
        }
      }
    }
  }

  // The queue itself must still be the exact sequence that was preflighted.
  if (owner.meteorQueue !== queue || queue.length !== queueLength) {
    if (preparedTargetAliveReadSet === null) {
      meteorTargetStateFailure(null, 'queue_changed');
    }
    preDrainFailureReason = preDrainFailureReason || 'queue_changed';
  }
  for (let index = 0; index < queueLength; index += 1) {
    const item = pending[index];
    if (queue[index] !== item.meteor) {
      if (preparedTargetAliveReadSet === null) {
        meteorTargetStateFailure(item.targetId, 'queue_changed');
      }
      preDrainFailureReason = preDrainFailureReason || 'queue_changed';
    }
    if (item.rowSnapshot) {
      try {
        confirmMeteorQueueRowOwnData(item.meteor, item.rowSnapshot);
      } catch (rowError) {
        preDrainQueueRowFailure = preDrainQueueRowFailure || {
          field: rowError?.field || 'row',
          reason: rowError?.reason || 'read_set_changed'
        };
      }
    }
  }

  // Queue-row own-descriptor reads above are callback-capable. Reconfirm both
  // target liveness and row descriptors after the queue-slot sweep.
  for (let pass = 0; pass < 3; pass += 1) {
    for (let offset = 0; offset < pending.length; offset += 1) {
      const index = pass % 2 === 0 ? offset : pending.length - 1 - offset;
      const item = pending[index];
      if (item.target) {
        try {
          if (item.preparedSnapshot && preparedTargetAliveReadSet !== null) {
            confirmMeteorTargetAliveOwnData(item.target, item.targetId, item.preparedSnapshot);
          } else {
            const current = readMeteorTargetAliveSnapshot(item.target, item.targetId);
            if (!sameMeteorTargetAliveDescriptor(item.aliveSnapshot.descriptor, current.descriptor)) {
              if (preparedTargetAliveReadSet === null) {
                meteorTargetStateFailure(item.targetId, 'read_set_changed');
              }
              preDrainFailureReason = preDrainFailureReason || 'read_set_changed';
            }
          }
        } catch (readError) {
          if (preparedTargetAliveReadSet === null) throw readError;
          preDrainFailureReason = preDrainFailureReason
            || (readError?.reason || 'prepared_liveness_unverified');
        }
      }
      if (item.rowSnapshot) {
        try {
          confirmMeteorQueueRowOwnData(item.meteor, item.rowSnapshot);
        } catch (rowError) {
          preDrainQueueRowFailure = preDrainQueueRowFailure || {
            field: rowError?.field || 'row',
            reason: rowError?.reason || 'read_set_changed'
          };
        }
      }
    }
  }

  if (preDrainFailureReason !== null || preDrainQueueRowFailure !== null) {
    const unresolved = [];
    if (preDrainFailureReason !== null) {
      const targetEvents = createMeteorUnresolvedTargetEvents(owner, pending, preDrainFailureReason);
      for (let eventIndex = 0; eventIndex < targetEvents.length; eventIndex += 1) {
        effectsArrayPush(unresolved, targetEvents[eventIndex]);
      }
    }
    if (preDrainQueueRowFailure !== null) {
      const queueEvents = createMeteorUnresolvedQueueRowEvents(owner, pending,
        preDrainQueueRowFailure.reason, preDrainQueueRowFailure.field);
      for (let eventIndex = 0; eventIndex < queueEvents.length; eventIndex += 1) {
        effectsArrayPush(unresolved, queueEvents[eventIndex]);
      }
    }
    return unresolved;
  }

  EFFECTS_REFLECT_APPLY(EFFECTS_ARRAY_SPLICE, queue, [0, queueLength]);

  // Queue truncation can mutate both target descriptors and queued row data.
  // Once drained, any newly uninspectable or changed field yields an explicit
  // unresolved receipt and the staged batch receives no partial damage.
  let postDrainFailureReason = null;
  let postDrainQueueRowFailure = null;
  for (let index = 0; index < pending.length; index += 1) {
    const item = pending[index];
    if (item.target) {
      try {
        if (item.preparedSnapshot && preparedTargetAliveReadSet !== null) {
          const alive = confirmMeteorTargetAliveOwnData(
            item.target, item.targetId, item.preparedSnapshot
          );
          item.aliveSnapshot = {
            alive,
            descriptor: item.preparedSnapshot.descriptor
          };
        } else {
          item.aliveSnapshot = readMeteorTargetAliveSnapshot(item.target, item.targetId);
        }
      } catch (_postDrainError) {
        postDrainFailureReason = 'post_drain_liveness_unverified';
        break;
      }
    }
    if (item.rowSnapshot) {
      try {
        confirmMeteorQueueRowOwnData(item.meteor, item.rowSnapshot);
      } catch (rowError) {
        postDrainQueueRowFailure = postDrainQueueRowFailure || {
          field: rowError?.field || 'row',
          reason: 'post_drain_row_unverified'
        };
      }
    }
  }

  // Bounded alternating post-drain sweeps catch cross-row/target callbacks
  // before damage is applied. The multiplier used below remains the captured
  // Native-prepared numeric value, never a fresh property read.
  if (postDrainFailureReason === null) {
    outer: for (let pass = 0; pass < 3; pass += 1) {
      for (let offset = 0; offset < pending.length; offset += 1) {
        const index = pass % 2 === 0 ? offset : pending.length - 1 - offset;
        const item = pending[index];
        if (item.target) {
          let current;
          try {
            if (item.preparedSnapshot && preparedTargetAliveReadSet !== null) {
              const alive = confirmMeteorTargetAliveOwnData(
                item.target, item.targetId, item.preparedSnapshot
              );
              current = {
                alive,
                descriptor: item.preparedSnapshot.descriptor
              };
            } else {
              current = readMeteorTargetAliveSnapshot(item.target, item.targetId);
            }
          } catch (_postDrainError) {
            postDrainFailureReason = 'post_drain_liveness_unverified';
            break outer;
          }
          if (!sameMeteorTargetAliveDescriptor(item.aliveSnapshot.descriptor, current.descriptor)) {
            postDrainFailureReason = 'read_set_changed_after_queue_drain';
            break outer;
          }
          item.aliveSnapshot = current;
        }
        if (item.rowSnapshot) {
          try {
            confirmMeteorQueueRowOwnData(item.meteor, item.rowSnapshot);
          } catch (rowError) {
            postDrainQueueRowFailure = postDrainQueueRowFailure || {
              field: rowError?.field || 'row',
              reason: 'post_drain_row_unverified'
            };
          }
        }
      }
      if (postDrainQueueRowFailure !== null) break;
    }
  }

  if (postDrainFailureReason !== null || postDrainQueueRowFailure !== null) {
    const unresolved = [];
    if (postDrainFailureReason !== null) {
      const targetEvents = createMeteorUnresolvedTargetEvents(owner, pending, postDrainFailureReason);
      for (let eventIndex = 0; eventIndex < targetEvents.length; eventIndex += 1) {
        effectsArrayPush(unresolved, targetEvents[eventIndex]);
      }
    }
    if (postDrainQueueRowFailure !== null) {
      const queueEvents = createMeteorUnresolvedQueueRowEvents(owner, pending,
        postDrainQueueRowFailure.reason, postDrainQueueRowFailure.field);
      for (let eventIndex = 0; eventIndex < queueEvents.length; eventIndex += 1) {
        effectsArrayPush(unresolved, queueEvents[eventIndex]);
      }
    }
    return unresolved;
  }

  const events = [];
  for (let index = 0; index < pending.length; index += 1) {
    const item = pending[index];
    const target = item.target;
    if (!target || !item.aliveSnapshot.alive) continue;
    const attackerWins = clashScore(owner.attackCore, owner.attackEquipment) > clashScore(target.defenseCore, target.defenseEquipment);
    const base = exchangeBase({ family: 'std', attacker: owner, defender: target, attackerWins }).targetBase;
    events.push({
      ...applyDamage(target, base * item.multiplier, { source: 'Meteor Sigil', tag: 'delayed_explosion' }),
      actorId: String(owner.id), targetId: String(target.id)
    });
  }
  return events;
}

function fireballSplash(mainDamage, secondaryTargets, splashRate) {
  if (splashRate === undefined) {
    const error = new TypeError('Fireball splash requires an explicit configured splashRate');
    error.code = 'STRATEGY_FIREBALL_SPLASH_RATE_REQUIRED';
    error.field = 'splashRate';
    throw error;
  }
  if (typeof splashRate !== 'number' || !EFFECTS_NUMBER_IS_FINITE(splashRate) || splashRate < 0) {
    const error = new TypeError('Fireball splashRate must be a finite nonnegative number');
    error.code = 'STRATEGY_FIREBALL_SPLASH_RATE_INVALID';
    error.field = 'splashRate';
    throw error;
  }
  if (splashRate === 0) return [];
  const perTarget = mainDamage * splashRate;
  return secondaryTargets.filter(u => u.alive).map(u => ({
    ...applyDamage(u, perTarget, { source: 'Fireball', tag: 'splash' }),
    targetId: String(u.id)
  }));
}

// Chaos Eruption is marked by the owner's non-evaded attack count. Once nine
// marks are reached, it resolves at the next owner turn start against each enemy.
function markChaos(owner, { evaded = false } = {}) {
  if (!owner || typeof owner !== 'object' || EFFECTS_ARRAY_IS_ARRAY(owner)) {
    throw new TypeError('Chaos mark owner must be a combatant object');
  }
  if (typeof evaded !== 'boolean') {
    throw new TypeError('Chaos mark evaded flag must be an explicit boolean');
  }
  if (!effectsHasOwnProperty(owner, 'chaosMarks')
      || typeof owner.chaosMarks !== 'number' || !EFFECTS_NUMBER_IS_FINITE(owner.chaosMarks)
      || owner.chaosMarks < 0 || !EFFECTS_NUMBER_IS_SAFE_INTEGER(owner.chaosMarks)) {
    const error = new TypeError(`${owner.id || 'combatant'}.chaosMarks must be an explicit nonnegative safe integer`);
    error.code = 'STRATEGY_CHAOS_MARK_STATE_INVALID';
    error.unitId = owner.id == null ? null : String(owner.id);
    error.value = owner.chaosMarks;
    throw error;
  }
  if (!evaded && owner.chaosMarks >= Number.MAX_SAFE_INTEGER) {
    const error = new RangeError(`${owner.id || 'combatant'}.chaosMarks cannot be incremented beyond the safe integer range`);
    error.code = 'STRATEGY_CHAOS_MARK_OVERFLOW';
    error.unitId = owner.id == null ? null : String(owner.id);
    error.value = owner.chaosMarks;
    throw error;
  }
  if (!evaded) owner.chaosMarks += 1;
  return owner.chaosMarks;
}
function resolveChaosEruption(owner, enemies, slashBase, turnBonus = 1, { evasionRolls = {} } = {}) {
  if (owner.chaosMarks < 9) return { fired: false, marks: owner.chaosMarks, events: [] };
  if (!EFFECTS_ARRAY_IS_ARRAY(enemies)) {
    throw new TypeError('Chaos Eruption requires an enemy array');
  }
  const liveEnemies = enemies.filter(enemy => enemy.alive);
  const seenTargetIds = new Set();
  for (const [index, enemy] of liveEnemies.entries()) {
    const targetId = enemy?.id == null ? '' : String(enemy.id);
    if (!targetId.trim() || seenTargetIds.has(targetId)) {
      const error = new TypeError('Chaos Eruption recipients require unique nonempty IDs');
      error.code = 'STRATEGY_CHAOS_ERUPTION_TARGET_ID_INVALID';
      error.targetIndex = index;
      error.identityIssue = targetId.trim() ? 'duplicate' : 'missing';
      throw error;
    }
    seenTargetIds.add(targetId);
  }

  const raw = 10 * slashBase * turnBonus * 0.5;
  owner.chaosMarks = 0;
  owner.chaosRecoveryTurns = EFFECTS_MATH_MAX(owner.chaosRecoveryTurns || 0, 10);
  owner.chaosRecoveryChains = owner.chaosRecoveryChains || [];
  owner.chaosRecoveryChains.push({ turns: 10, rate: owner.chaosRecoveryRate == null ? null : owner.chaosRecoveryRate });
  const events = [];
  for (const enemy of liveEnemies) {
    const targetId = String(enemy.id);
    if (resolveCombatClass(enemy) === 'Assassin' && evasionRolls[targetId] === true) {
      events.push({
        source: 'Chaos Eruption', tag: 'eruption', input: raw,
        blocked: 0, dealt: 0, evaded: true, targetId
      });
    } else {
      events.push({
        ...applyDamage(enemy, raw, { source: 'Chaos Eruption', tag: 'eruption' }),
        targetId
      });
    }
  }
  return { fired: true, raw, events };
}
function chaosRecoveryTicks(owner, rate = null, { healMultipliers = null } = {}) {
  owner.chaosRecoveryChains = owner.chaosRecoveryChains || [];
  if (!owner.alive || !owner.chaosRecoveryChains.length) return [];
  const events = [];
  let miracleThreadHealCut = 0;
  let miracleThreadSnapshotCaptured = false;
  for (const [chainIndex, chain] of owner.chaosRecoveryChains.entries()) {
    if (chain.turns <= 0) continue;
    const selectedRate = rate == null ? chain.rate : rate;
    const turnsBefore = chain.turns;
    if (!(selectedRate > 0) || !EFFECTS_NUMBER_IS_FINITE(selectedRate)) {
      events.push({ status: 'unknown_owner_rate', healed: 0, chainIndex,
        turnsRemainingBefore: turnsBefore, turnsRemainingAfter: turnsBefore });
      continue;
    }
    const selectedMultiplier = EFFECTS_ARRAY_IS_ARRAY(healMultipliers) ? healMultipliers[chainIndex] : null;
    if (!(selectedMultiplier > 0) || !EFFECTS_NUMBER_IS_FINITE(selectedMultiplier)) {
      // Captures show Chaos Recovery healed/raw ratios both above and below
      // 1.0. The rate alone is only the raw base; it is not a complete heal.
      // Never silently assume a neutral amplification multiplier.
      events.push({ status: 'unknown_owner_heal_multiplier', healed: 0, chainIndex,
        rate: selectedRate, turnsRemainingBefore: turnsBefore, turnsRemainingAfter: turnsBefore });
      continue;
    }

    const rawHeal = jsRound(owner.maxHP * selectedRate);
    const amplifiedHeal = jsRound(rawHeal * selectedMultiplier);
    const poisonReduced = isPoisonActive(owner);
    const afterPoison = poisonReduced ? jsRound(amplifiedHeal * 0.5) : amplifiedHeal;
    // Snapshot the read-only counter before the first HP/chain write and reuse
    // the detached value across every eligible chain in this tick.
    if (!miracleThreadSnapshotCaptured) {
      miracleThreadHealCut = inspectMiracleThreadHealCut(owner, {
        required: false, writable: false, rejectInherited: true,
        errorCode: 'STRATEGY_HEAL_STATUS_STATE_INVALID',
        errorMessage: 'Heal requires a safe-integer own-data Miracle Thread reduction counter',
    errorConstructor: Error
      });
      miracleThreadSnapshotCaptured = true;
    }
    const miracleThreadReduced = miracleThreadHealCut > 0;
    const appliedInput = miracleThreadReduced ? jsRound(afterPoison * 0.5) : afterPoison;
    const healed = applyLoggedHeal(owner, { healed: appliedInput, source: 'Chaos Recovery' });
    chain.turns--;
    events.push({ ...healed, chainIndex, rate: selectedRate, rawHeal,
      healMultiplier: selectedMultiplier, amplifiedHeal, afterPoison, appliedInput,
      poisonReduced, miracleThreadReduced,
      turnsRemainingBefore: turnsBefore, turnsRemainingAfter: chain.turns });
  }
  owner.chaosRecoveryChains = owner.chaosRecoveryChains.filter(x => x.turns > 0);
  owner.chaosRecoveryTurns = owner.chaosRecoveryChains.reduce((m, x) => EFFECTS_MATH_MAX(m, x.turns), 0);
  return events;
}
function chaosRecoveryTick(owner, rate = null, options = {}) {
  const events = chaosRecoveryTicks(owner, rate, options);
  return events.length <= 1 ? (events[0] || null) : events;
}

function witchHuntFieldError(field, reason) {
  const error = new TypeError('Witch Hunt requires an own, valid data field before owner-turn mutation');
  error.code = field === 'witchMarks'
    ? 'STRATEGY_WITCH_HUNT_MARK_STATE_UNRESOLVED'
    : 'STRATEGY_WITCH_HUNT_TARGET_STATE_INVALID';
  error.field = field;
  error.reason = reason;
  throw error;
}

function readWitchHuntOwnData(target, field, { writable = false } = {}) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(target, field);
  } catch (_reflectionError) {
    witchHuntFieldError(field, 'reflection_failure');
  }
  if (!descriptor) witchHuntFieldError(field, 'missing_own_data');
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    witchHuntFieldError(field, 'accessor');
  }
  if (writable && descriptor.writable !== true) {
    witchHuntFieldError(field, 'not_writable');
  }
  return { value: descriptor.value, descriptor };
}

function readWitchHuntOptionalOwnData(target, field) {
  let descriptor;
  try { descriptor = Object.getOwnPropertyDescriptor(target, field); }
  catch (_reflectionError) { witchHuntFieldError(field, 'reflection_failure'); }
  if (!descriptor) {
    let inherited;
    try { inherited = field in target; }
    catch (_reflectionError) { witchHuntFieldError(field, 'reflection_failure'); }
    if (inherited) witchHuntFieldError(field, 'inherited_value');
    return undefined;
  }
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    witchHuntFieldError(field, 'accessor');
  }
  return descriptor.value;
}

function inspectWitchHuntCombatClass(unit) {
  for (const field of ['advanced_class_name', 'advancedClassName', 'class', 'role']) {
    const value = readWitchHuntOptionalOwnData(unit, field);
    if (value) return value;
  }
  return null;
}

function inspectWitchHuntSlotVacant(unit) {
  return readWitchHuntOptionalOwnData(unit, 'slotVacant') === true;
}

function inspectWitchHuntAlive(unit) {
  return readWitchHuntOwnData(unit, 'alive').value;
}

function inspectWitchHuntParticipantState(unit) {
  const state = {
    id: readWitchHuntOwnData(unit, 'id').value,
    side: readWitchHuntOwnData(unit, 'side').value,
    alive: readWitchHuntOwnData(unit, 'alive').value,
    hp: readWitchHuntOwnData(unit, 'hp').value,
    maxHP: readWitchHuntOwnData(unit, 'maxHP').value,
    shield: readWitchHuntOwnData(unit, 'shield').value,
    combatClass: inspectWitchHuntCombatClass(unit),
    slotVacant: inspectWitchHuntSlotVacant(unit),
    miracleThreadUsed: readWitchHuntOwnData(unit, 'miracleThreadUsed').value,
    reviveShieldAmount: readWitchHuntOwnData(unit, 'reviveShieldAmount').value,
    reviveShieldTurns: readWitchHuntOwnData(unit, 'reviveShieldTurns').value,
    manaShieldTurns: readWitchHuntOwnData(unit, 'manaShieldTurns').value,
    oathShieldLayer: readWitchHuntOwnData(unit, 'oathShieldLayer').value,
    manaShieldLayer: readWitchHuntOwnData(unit, 'manaShieldLayer').value,
    divineBarrierLayer: readWitchHuntOwnData(unit, 'divineBarrierLayer').value,
    runicMomentumLayer: readWitchHuntOwnData(unit, 'runicMomentumLayer').value,
    runeboundSlashLayer: readWitchHuntOwnData(unit, 'runeboundSlashLayer').value,
    coGrantShieldBundle: readWitchHuntOwnData(unit, 'coGrantShieldBundle').value,
    radiantGuardShieldLayer: readWitchHuntOwnData(unit, 'radiantGuardShieldLayer').value,
    sacredOathShieldLayer: readWitchHuntOwnData(unit, 'sacredOathShieldLayer').value,
    radiantGuardSacredOathBundle: readWitchHuntOwnData(unit, 'radiantGuardSacredOathBundle').value
  };
  return state;
}

function validateWitchHuntMarkState(target) {
  const counter = readWitchHuntOwnData(target, 'witchMarks', { writable: true });
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(counter.value) || counter.value < 0 || counter.value > 9) {
    witchHuntFieldError('witchMarks', 'invalid_value');
  }
  return { marks: counter.value, descriptor: counter.descriptor };
}

const WITCH_HUNT_DAMAGE_PRECONDITION_FIELDS = Object.freeze([
  'id', 'side', 'maxHP', 'shield',
  'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
  'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
  'radiantGuardShieldLayer', 'sacredOathShieldLayer',
  'radiantGuardSacredOathBundle',
  'manaShieldTurns', 'reviveShieldAmount', 'reviveShieldTurns',
  'miracleThreadUsed',
  'advanced_class_name', 'advancedClassName', 'class', 'role', 'slotVacant'
]);
const WITCH_HUNT_OPTIONAL_DAMAGE_PRECONDITION_FIELDS = effectsSetFromArray([
  'advanced_class_name', 'advancedClassName', 'class', 'role', 'slotVacant'
]);

function snapshotWitchHuntDamagePreconditions(target) {
  return WITCH_HUNT_DAMAGE_PRECONDITION_FIELDS.map(field => {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(target, field);
    } catch (_reflectionError) {
      witchHuntFieldError(field, 'reflection_failure');
    }
    if (!descriptor && !WITCH_HUNT_OPTIONAL_DAMAGE_PRECONDITION_FIELDS.has(field)) {
      witchHuntFieldError(field, 'missing_own_data');
    }
    if (descriptor && !effectsHasOwnProperty(descriptor, 'value')) {
      witchHuntFieldError(field, 'accessor');
    }
    return {
      target,
      field,
      beforeDescriptor: descriptor ? { ...descriptor } : null,
      expectedValue: descriptor ? descriptor.value : null,
      preconditionOnly: true
    };
  });
}

function preflightWitchHuntDamage(target, damage, targetId) {
  const aliveState = readWitchHuntOwnData(target, 'alive', { writable: true });
  const hpState = readWitchHuntOwnData(target, 'hp', { writable: true });
  const alive = aliveState.value;
  const hp = hpState.value;
  const maxHP = readWitchHuntOwnData(target, 'maxHP').value;
  readWitchHuntOwnData(target, 'shield');
  if (alive !== true || typeof hp !== 'number' || !EFFECTS_NUMBER_IS_FINITE(hp) || hp <= 0
      || typeof maxHP !== 'number' || !EFFECTS_NUMBER_IS_FINITE(maxHP) || maxHP <= 0 || hp > maxHP) {
    witchHuntFieldError('hp/alive/maxHP', 'invalid_value');
  }

  // Witch Hunt's current native path admits only an unshielded recipient.
  // Check every existing shield ledger as own data before the threshold hit;
  // a different shield interaction remains unsupported, not guessed.
  const shield = readWitchHuntOwnData(target, 'shield').value;
  const shieldLayers = [
    'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
    'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
    'radiantGuardShieldLayer', 'sacredOathShieldLayer',
    'radiantGuardSacredOathBundle'
  ];
  if (typeof shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(shield) || shield !== 0) {
    witchHuntFieldError('shield', 'unsupported_overlap');
  }
  for (const field of shieldLayers) {
    const value = readWitchHuntOwnData(target, field).value;
    if (value != null) witchHuntFieldError(field, 'unsupported_overlap');
  }
  if (readWitchHuntOwnData(target, 'manaShieldTurns').value !== 0) {
    witchHuntFieldError('manaShieldTurns', 'unsupported_overlap');
  }

  // These are the exact aliases read by resolveCombatClass(). A missing
  // own field must not fall through to an inherited value/getter at damage time.
  const classFields = ['advanced_class_name', 'advancedClassName', 'class', 'role'];
  let targetClass = null;
  for (const field of classFields) {
    const value = readWitchHuntOptionalOwnData(target, field);
    if (value && targetClass == null) targetClass = value;
  }
  // applyDamage's combatant guard reads slotVacant before any damage write.
  if (readWitchHuntOptionalOwnData(target, 'slotVacant') === true) {
    witchHuntFieldError('slotVacant', 'unsupported_target');
  }
  const miracleThreadUsed = readWitchHuntOwnData(target, 'miracleThreadUsed').value;
  const reviveShieldAmount = readWitchHuntOwnData(target, 'reviveShieldAmount').value;
  const reviveShieldTurns = readWitchHuntOwnData(target, 'reviveShieldTurns').value;
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(reviveShieldTurns) || reviveShieldTurns < 0
      || !EFFECTS_NUMBER_IS_FINITE(reviveShieldAmount) || reviveShieldAmount < 0) {
    witchHuntFieldError('reviveShieldAmount/reviveShieldTurns', 'invalid_value');
  }
  if (reviveShieldTurns > 0 || reviveShieldAmount > 0) {
    witchHuntFieldError('reviveShieldAmount/reviveShieldTurns', 'unsupported_overlap');
  }
  if (targetClass === 'Saint' && damage >= hp && miracleThreadUsed !== true) {
    witchHuntFieldError('miracleThreadUsed', 'lethal_saint_interaction_unresolved');
  }
  // applyDamage writes HP and alive even when the hit is fully absorbed.
  // Their destinations were checked above before any counter is advanced.
  return {
    damage, targetId, hpBefore: hp, aliveBefore: alive,
    hpDescriptor: hpState.descriptor, aliveDescriptor: aliveState.descriptor,
    preconditionWrites: snapshotWitchHuntDamagePreconditions(target)
  };
}

function sameWitchHuntOwnDataDescriptor(left, right) {
  // Object.getOwnPropertyDescriptor() returns undefined for an absent field,
  // while transaction snapshots normalize absence to null. Both represent
  // the same no-own-descriptor state and must compare equal during rollback.
  if (left == null || right == null) return left == null && right == null;
  return effectsHasOwnProperty(left, 'value')
    && effectsHasOwnProperty(right, 'value')
    && Object.is(left.value, right.value)
    && left.writable === right.writable
    && left.enumerable === right.enumerable
    && left.configurable === right.configurable;
}

function inspectWitchHuntExpectedWrite(write) {
  let after;
  try {
    after = Object.getOwnPropertyDescriptor(write.target, write.field);
  } catch (_reflectionError) {
    return { field: write.field, reason: 'reflection_failure' };
  }
  if (write.beforeDescriptor === null) {
    return after == null ? null : { field: write.field, reason: 'write_failure' };
  }
  if (!after || !effectsHasOwnProperty(after, 'value')
      || !Object.is(after.value, write.expectedValue)
      || after.writable !== write.beforeDescriptor.writable
      || after.enumerable !== write.beforeDescriptor.enumerable
      || after.configurable !== write.beforeDescriptor.configurable) {
    return { field: write.field, reason: 'write_failure' };
  }
  return null;
}

function findWitchHuntWriteFailure(writes) {
  for (const write of writes) {
    const failure = inspectWitchHuntExpectedWrite(write);
    if (failure) return failure;
  }
  return null;
}

function restoreWitchHuntWriteSet(writes) {
  let rollbackFailed = false;
  for (const write of writes.slice().reverse()) {
    let beforeIsRestored = false;
    try {
      beforeIsRestored = sameWitchHuntOwnDataDescriptor(
        Object.getOwnPropertyDescriptor(write.target, write.field),
        write.beforeDescriptor
      );
    } catch (_reflectionError) {
      // Still attempt the exact descriptor restore; the final complete-set
      // verification below determines whether rollback actually succeeded.
    }
    if (beforeIsRestored) continue;

    let restored = false;
    try {
      restored = write.beforeDescriptor === null
        ? Reflect.deleteProperty(write.target, write.field)
        : Reflect.defineProperty(write.target, write.field, write.beforeDescriptor);
    } catch (_rollbackError) {
      restored = false;
    }
    if (!restored) rollbackFailed = true;

    let after;
    try {
      after = Object.getOwnPropertyDescriptor(write.target, write.field);
    } catch (_reflectionError) {
      rollbackFailed = true;
      continue;
    }
    if (!sameWitchHuntOwnDataDescriptor(after, write.beforeDescriptor)) {
      rollbackFailed = true;
    }
  }

  // A later Proxy defineProperty trap can mutate a field whose rollback
  // postcondition was already checked. Verify the entire original write set
  // only after every restoration trap has completed.
  for (const write of writes) {
    let after;
    try {
      after = Object.getOwnPropertyDescriptor(write.target, write.field);
    } catch (_reflectionError) {
      rollbackFailed = true;
      continue;
    }
    if (!sameWitchHuntOwnDataDescriptor(after, write.beforeDescriptor)) {
      rollbackFailed = true;
    }
  }
  return !rollbackFailed;
}

function failWitchHuntTransition(writes, field, reason) {
  if (!restoreWitchHuntWriteSet(writes)) {
    witchHuntFieldError('witchMarks', 'rollback_failure');
  }
  witchHuntFieldError(field, reason);
}

// Each enemy receives its own ten-turn mark counter; the wielder's turn start
// advances those counters. This is not a stack counter on the wielder.
function witchHuntOwnerTurn(owner, enemies) {
  if (!owner || typeof owner !== 'object') return { events: [], marks: [] };
  let enabledDescriptor;
  try { enabledDescriptor = Object.getOwnPropertyDescriptor(owner, 'witchHuntEnabled'); }
  catch (_reflectionError) { witchHuntFieldError('witchHuntEnabled', 'reflection_failure'); }
  if (!enabledDescriptor) return { events: [], marks: [] };
  if (!effectsHasOwnProperty(enabledDescriptor, 'value')) {
    witchHuntFieldError('witchHuntEnabled', 'accessor');
  }
  if (enabledDescriptor.value !== true) return { events: [], marks: [] };
  if (!EFFECTS_ARRAY_IS_ARRAY(enemies)) throw new TypeError('Witch Hunt requires an enemy array');
  const ownerSide = readWitchHuntOwnData(owner, 'side').value;
  if (!['ally', 'enemy'].includes(ownerSide)) {
    witchHuntFieldError('side', 'invalid_value');
  }
  const ownerId = readWitchHuntOwnData(owner, 'id').value;
  // Event identity is part of the transaction result. Validate it before
  // damage/mark writes so event construction never coerces a caller object
  // after a threshold hit has already mutated the recipient.
  if (ownerId == null || ownerId === ''
      || (typeof ownerId !== 'string' && typeof ownerId !== 'number')
      || (typeof ownerId === 'number' && !EFFECTS_NUMBER_IS_FINITE(ownerId))) {
    witchHuntFieldError('id', 'invalid_value');
  }
  const ownerEventId = String(ownerId);

  const eligible = [];
  for (const target of enemies) {
    if (target == null) continue;
    const alive = readWitchHuntOwnData(target, 'alive').value;
    if (alive !== true) continue;
    const side = readWitchHuntOwnData(target, 'side').value;
    // A side mismatch is not proof of an opposing participant when the
    // source side itself is missing or malformed. Validate the identity
    // before admitting the target to this all-enemy mark transaction.
    if (!['ally', 'enemy'].includes(side)) {
      witchHuntFieldError('side', 'invalid_value');
    }
    if (side !== ownerSide) eligible.push(target);
  }

  // Stage every counter and every threshold-hit precondition before the first
  // write. A malformed/read-only later target cannot leave earlier marks
  // advanced, and damage is applied before its counter is reset. The public
  // helper also rejects duplicate target identities so one owner-start cannot
  // create multiple plans from the same original counter snapshot.
  const plannedTargetIds = new Set();
  const plans = eligible.map(target => {
    const counter = validateWitchHuntMarkState(target);
    const id = readWitchHuntOwnData(target, 'id').value;
    if (id == null || id === '' || (typeof id !== 'string' && typeof id !== 'number')
        || (typeof id === 'number' && !EFFECTS_NUMBER_IS_FINITE(id))) {
      witchHuntFieldError('id', 'invalid_value');
    }
    const targetKey = String(id);
    if (plannedTargetIds.has(targetKey)) witchHuntFieldError('id', 'duplicate');
    plannedTargetIds.add(targetKey);
    const maxHP = readWitchHuntOwnData(target, 'maxHP').value;
    if (typeof maxHP !== 'number' || !EFFECTS_NUMBER_IS_FINITE(maxHP) || maxHP <= 0) {
      witchHuntFieldError('maxHP', 'invalid_value');
    }
    const marksBefore = counter.marks;
    const triggered = marksBefore === 9;
    const damage = triggered ? jsRound(maxHP * 0.30) : 0;
    const damagePreflight = triggered
      ? preflightWitchHuntDamage(target, damage, String(id)) : null;
    const hpAfter = triggered ? EFFECTS_MATH_MAX(0, damagePreflight.hpBefore - damage) : null;
    return {
      target, id, marksBefore, triggered, damage,
      markDescriptor: counter.descriptor,
      hpBefore: damagePreflight?.hpBefore ?? null,
      hpDescriptor: damagePreflight?.hpDescriptor ?? null,
      aliveDescriptor: damagePreflight?.aliveDescriptor ?? null,
      preconditionWrites: damagePreflight?.preconditionWrites ?? [],
      hpAfter,
      aliveAfter: triggered ? hpAfter > 0 : null
    };
  });

  // The mark counter and (on the tenth mark) the damage result form one Engine
  // transition. Capture the original descriptors for every field that may
  // change, then verify the complete intended state after all Proxy traps run.
  const transactionWrites = plans.flatMap(plan => {
    const writes = [...plan.preconditionWrites];
    if (plan.triggered) {
      writes.push({
        target: plan.target, field: 'hp',
        beforeDescriptor: plan.hpDescriptor, expectedValue: plan.hpAfter
      });
      writes.push({
        target: plan.target, field: 'alive',
        beforeDescriptor: plan.aliveDescriptor, expectedValue: plan.aliveAfter
      });
    }
    writes.push({
      target: plan.target, field: 'witchMarks',
      beforeDescriptor: plan.markDescriptor,
      expectedValue: plan.triggered ? 0 : plan.marksBefore + 1
    });
    return writes;
  });

  const events = [], marks = [];
  for (let planIndex = 0; planIndex < plans.length; planIndex += 1) {
    const plan = plans[planIndex];
    if (plan.triggered) {
      let damageEvent;
      try {
        damageEvent = applyDamage(plan.target, plan.damage, {
          source: 'Witch Hunt', tag: 'execution'
        });
      } catch (_damageError) {
        failWitchHuntTransition(transactionWrites, 'hp', 'write_failure');
      }
      // applyDamage() can invoke Proxy/setter traps on the current target.
      // Revalidate every damage precondition and the current mark snapshot
      // before committing the tenth-mark reset; a same-target HP setter must
      // not change the decision from which this threshold execution was made.
      const damageFailure = findWitchHuntWriteFailure([
        ...plan.preconditionWrites,
        ...transactionWrites.filter(write => write.target === plan.target
          && (write.field === 'hp' || write.field === 'alive'))
      ]) || inspectWitchHuntExpectedWrite({
        target: plan.target,
        field: 'witchMarks',
        beforeDescriptor: plan.markDescriptor,
        expectedValue: plan.marksBefore
      });
      const expectedDamage = EFFECTS_MATH_MIN(plan.hpBefore, plan.damage);
      if (damageFailure
          || !damageEvent
          || damageEvent.hpBefore !== plan.hpBefore
          || damageEvent.hpAfter !== plan.hpAfter
          || damageEvent.hpDelta !== plan.hpAfter - plan.hpBefore
          || damageEvent.dealt !== expectedDamage
          || damageEvent.blocked !== 0
          || damageEvent.postShieldDamage !== plan.damage
          || damageEvent.killed !== !plan.aliveAfter
          || damageEvent.revived !== false) {
        failWitchHuntTransition(
          transactionWrites,
          damageFailure?.field || 'hp',
          damageFailure?.reason || 'write_failure'
        );
      }
      events.push({ ...damageEvent, actorId: ownerEventId, targetId: String(plan.id) });
    }

    const markWrite = transactionWrites.find(write =>
      write.target === plan.target && write.field === 'witchMarks');
    let committed = false;
    try {
      committed = Reflect.defineProperty(plan.target, 'witchMarks', {
        ...plan.markDescriptor, value: markWrite.expectedValue
      });
    } catch (_writeError) {
      failWitchHuntTransition(transactionWrites, 'witchMarks', 'write_failure');
    }
    if (!committed) {
      failWitchHuntTransition(transactionWrites, 'witchMarks', 'write_failure');
    }
    const markFailure = inspectWitchHuntExpectedWrite(markWrite);
    if (markFailure) {
      failWitchHuntTransition(
        transactionWrites, markFailure.field, markFailure.reason
      );
    }
    marks.push({ targetId: plan.id, marksBefore: plan.marksBefore,
      marks: plan.triggered ? 0 : plan.marksBefore + 1, triggered: plan.triggered });

    // Revalidate all threshold targets' damage preconditions after each
    // recipient's Proxy traps. A prior target must not silently turn a later
    // unshielded target into an unsupported shielded target after preflight.
    const preconditionFailure = findWitchHuntWriteFailure(
      plans.flatMap(candidate => candidate.preconditionWrites)
    );
    if (preconditionFailure) {
      failWitchHuntTransition(
        transactionWrites, preconditionFailure.field, preconditionFailure.reason
      );
    }

    // A plan's original mark counter remains a precondition until that plan
    // is reached. An earlier recipient's Proxy must not change a later
    // target from (or to) a threshold count after planning, otherwise the
    // stale `triggered` decision could apply or skip the 30% execution.
    const futureMarkFailure = plans.slice(planIndex + 1).map(candidate => ({
      target: candidate.target,
      field: 'witchMarks',
      beforeDescriptor: candidate.markDescriptor,
      expectedValue: candidate.marksBefore
    })).map(inspectWitchHuntExpectedWrite).find(Boolean);
    if (futureMarkFailure) {
      failWitchHuntTransition(
        transactionWrites, futureMarkFailure.field, futureMarkFailure.reason
      );
    }
  }

  const finalFailure = findWitchHuntWriteFailure(transactionWrites);
  if (finalFailure) {
    failWitchHuntTransition(
      transactionWrites, finalFailure.field, finalFailure.reason
    );
  }
  return { events, marks };
}
function clericPassive(defender, attacker, options) {
  const failContext = (code, message, field = null) => {
    const error = new TypeError(message);
    error.code = code;
    if (field != null) error.field = field;
    throw error;
  };
  if (options == null) {
    failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INCOMPLETE',
      'Cleric Passive requires explicit mirror and incomingDamage context');
  }
  let optionsAreArray;
  try {
    optionsAreArray = EFFECTS_ARRAY_IS_ARRAY(options);
  } catch (_reflectionError) {
    failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
      'Cleric Passive context must be an inspectable object with own mirror and incomingDamage values');
  }
  if (typeof options !== 'object' || optionsAreArray) {
    failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
      'Cleric Passive context must be an object with own mirror and incomingDamage values');
  }
  const isInherited = field => {
    // Avoid `field in options`: a Proxy has trap is caller-controlled code
    // and must not run while checking an absent required context operand.
    let prototype;
    try {
      prototype = Object.getPrototypeOf(options);
    } catch (_reflectionError) {
      failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
        `Cleric Passive ${field} prototype must be inspectable`, field);
    }
    // Cycle detection alone does not bound a Proxy that synthesizes a fresh
    // prototype object on each reflection. Cap descriptor traversal as well.
    const MAX_PROTOTYPE_DEPTH = 64;
    const visited = new Set();
    while (prototype !== null) {
      if (visited.has(prototype) || visited.size >= MAX_PROTOTYPE_DEPTH) {
        failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
          `Cleric Passive ${field} prototype chain must be inspectable`, field);
      }
      visited.add(prototype);
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(prototype, field);
      } catch (_reflectionError) {
        failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
          `Cleric Passive ${field} prototype must be inspectable`, field);
      }
      if (descriptor) return true;
      try {
        prototype = Object.getPrototypeOf(prototype);
      } catch (_reflectionError) {
        failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
          `Cleric Passive ${field} prototype must be inspectable`, field);
      }
    }
    return false;
  };
  const readOwnData = field => {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(options, field);
    } catch (_reflectionError) {
      failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
        `Cleric Passive ${field} must be an inspectable own data property`, field);
    }
    if (!descriptor) {
      if (isInherited(field)) {
        failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
          `Cleric Passive ${field} must be an own data property; inherited values are not accepted`, field);
      }
      failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INCOMPLETE',
        `Cleric Passive requires an explicit ${field} value`, field);
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
        `Cleric Passive ${field} must be an own data property; accessors are not accepted`, field);
    }
    return descriptor.value;
  };
  const mirror = readOwnData('mirror');
  const incomingDamage = readOwnData('incomingDamage');
  if (typeof mirror !== 'boolean') {
    failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
      'Cleric Passive mirror must be an explicit boolean', 'mirror');
  }
  if (typeof incomingDamage !== 'number' || !EFFECTS_NUMBER_IS_FINITE(incomingDamage) || incomingDamage < 0) {
    failContext('STRATEGY_CLERIC_PASSIVE_CONTEXT_INVALID',
      'Cleric Passive incomingDamage must be a finite nonnegative number', 'incomingDamage');
  }

  const role = resolveCombatClass(defender);
  const attackerRole = resolveCombatClass(attacker);
  if (incomingDamage <= 0 || mirror || !['Cleric', 'Saint', 'Inquisitor'].includes(role)
      || ['Cleric', 'Saint', 'Inquisitor'].includes(attackerRole) || !defender.alive) return null;
  return applyHeal(defender, defender.maxHP * 0.015, { source: 'Cleric Passive' });
}

// Captured Last Dawn formula: round(retaliation base × owner rate × global
// damage multiplier × recipient damage-taken multiplier). The observed
// retaliation_base is an explicit input; it is not the recipient's max HP.
function kaelanHealRetaliation(target, options = {}) {
  const unknown = () => ({ status: 'unknown_retaliation_inputs', damage: 0 });
  if (!options || typeof options !== 'object' || EFFECTS_ARRAY_IS_ARRAY(options)) return unknown();

  // Last Dawn's two event-time operands are required. Read every option through
  // an own data descriptor so inherited values and getters cannot masquerade
  // as same-event formula evidence. Optional modifiers retain their historical
  // defaults only when genuinely absent (or explicitly undefined) on the input.
  const readOwnInput = (field, { required = false, defaultValue } = {}) => {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(options, field);
    } catch (_reflectionError) {
      return { valid: false };
    }
    if (!descriptor) {
      // Inspect inherited property descriptors without the `in` operator,
      // which invokes caller-controlled Proxy has traps. Reject repeated
      // prototype objects and chains deeper than the fixed inspection budget.
      let prototype;
      try {
        prototype = Object.getPrototypeOf(options);
      } catch (_reflectionError) {
        return { valid: false };
      }
      const seen = effectsSetFromArray([options]);
      const maxPrototypeDepth = 64;
      let depth = 0;
      let inherited = false;
      while (prototype !== null) {
        if (seen.has(prototype) || depth >= maxPrototypeDepth) {
          return { valid: false };
        }
        seen.add(prototype);
        depth += 1;
        let inheritedDescriptor;
        try {
          inheritedDescriptor = Object.getOwnPropertyDescriptor(prototype, field);
        } catch (_reflectionError) {
          return { valid: false };
        }
        if (inheritedDescriptor) {
          inherited = true;
          break;
        }
        try {
          prototype = Object.getPrototypeOf(prototype);
        } catch (_reflectionError) {
          return { valid: false };
        }
      }
      if (inherited || required) return { valid: false };
      return { valid: true, value: defaultValue };
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      return { valid: false };
    }
    const value = descriptor.value;
    if (value === undefined && !required) {
      return { valid: true, value: defaultValue };
    }
    return { valid: true, value };
  };

  const operands = {
    retaliationBase: readOwnInput('retaliationBase', { required: true }),
    retaliationRate: readOwnInput('retaliationRate', { required: true }),
    globalDamageMultiplier: readOwnInput('globalDamageMultiplier', { defaultValue: 0.5 }),
    targetDamageTakenMultiplier: readOwnInput('targetDamageTakenMultiplier', { defaultValue: 1 })
  };
  const inputs = Object.values(operands);
  if (inputs.some(input => !input.valid)) return unknown();

  const {
    retaliationBase, retaliationRate, globalDamageMultiplier, targetDamageTakenMultiplier
  } = Object.fromEntries(Object.entries(operands).map(([key, input]) => [key, input.value]));
  const numericInputs = [
    retaliationBase, retaliationRate, globalDamageMultiplier, targetDamageTakenMultiplier
  ];
  if (numericInputs.some(value =>
    typeof value !== 'number' || !EFFECTS_NUMBER_IS_FINITE(value) || value < 0)) {
    return unknown();
  }

  const raw = jsRound(
    retaliationBase * retaliationRate * globalDamageMultiplier * targetDamageTakenMultiplier
  );
  if (!EFFECTS_NUMBER_IS_FINITE(raw) || raw < 0) return unknown();

  return { ...applyDamage(target, raw, { source: "Kaelan's Last Dawn", tag: 'heal_retaliation' }),
    formula: { retaliationBase, retaliationRate, globalDamageMultiplier, targetDamageTakenMultiplier, roundedDamage: raw } };
}

function palladionReflect(absorbed, attacker) {
  if (typeof absorbed !== 'number' || !EFFECTS_NUMBER_IS_FINITE(absorbed) || absorbed < 0) {
    const error = new TypeError('Palladion reflect requires a finite nonnegative absorbed amount');
    error.code = 'STRATEGY_PALLADION_REFLECT_INPUT_INVALID';
    throw error;
  }
  return applyDamage(attacker, absorbed * 0.50, { source: 'Palladion', tag: 'shield_reflect' });
}

// Mirror Aegis has two capture rows where a mathematically exact decimal
// half-integer (30,621.50) becomes 30,621.499999999996 in binary Number
// multiplication. Decimalize each explicit Number input through its shortest
// round-trippable decimal representation, multiply as integer fractions, and
// round half up for this effect only. This deliberately does not alter jsRound
// or any other combat formula.
function decimalFractionFromNumber(value) {
  if (typeof value !== 'number' || !EFFECTS_NUMBER_IS_FINITE(value) || value < 0) {
    throw new TypeError('Mirror Aegis factors must be finite non-negative numbers');
  }
  const text = value.toString().toLowerCase();
  const match = /^(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/.exec(text);
  if (!match) throw new TypeError(`Invalid decimal factor: ${text}`);
  const integerPart = match[1];
  const fractionPart = match[2] || '';
  const exponent = Number(match[3] || 0);
  const digits = `${integerPart}${fractionPart}`;
  let numerator = BigInt(digits || '0');
  const scale = fractionPart.length - exponent;
  let denominator = 1n;
  if (scale > 0) denominator = 10n ** BigInt(scale);
  else if (scale < 0) numerator *= 10n ** BigInt(-scale);
  return { numerator, denominator };
}

function decimalProductRoundHalfUp(...factors) {
  let numerator = 1n;
  let denominator = 1n;
  for (const factor of factors) {
    const part = decimalFractionFromNumber(factor);
    numerator *= part.numerator;
    denominator *= part.denominator;
  }
  const whole = numerator / denominator;
  const remainder = numerator % denominator;
  const rounded = whole + (remainder * 2n >= denominator ? 1n : 0n);
  if (rounded > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('Mirror Aegis rounded damage exceeds the safe integer range');
  }
  return Number(rounded);
}

function mirrorAegisCounter(options) {
  if (!options || typeof options !== 'object' || EFFECTS_ARRAY_IS_ARRAY(options)) {
    throw new TypeError('Mirror Aegis requires an options object with an explicit counterMultiplier');
  }
  const rejectInput = (field, message, code = 'STRATEGY_MIRROR_AEGIS_INPUT_INVALID') => {
    const error = new TypeError(message);
    error.code = code;
    error.field = field;
    throw error;
  };
  const ownDescriptor = field => {
    try {
      return Object.getOwnPropertyDescriptor(options, field);
    } catch (_reflectionError) {
      rejectInput(field, 'Mirror Aegis ' + field + ' must be an inspectable own data property');
    }
  };
  const isInherited = field => {
    // Do not use `field in options`: a Proxy has trap is arbitrary caller
    // code and can run during validation before the counter is rejected or
    // applied. Walk prototype descriptors without reading inherited values.
    let prototype;
    try {
      prototype = Object.getPrototypeOf(options);
    } catch (_reflectionError) {
      rejectInput(field, 'Mirror Aegis ' + field + ' must be an inspectable own data property');
    }
    const visited = new Set();
    const maxPrototypeDepth = 64;
    let prototypeDepth = 0;
    while (prototype !== null) {
      if (visited.has(prototype) || prototypeDepth >= maxPrototypeDepth) {
        rejectInput(field, 'Mirror Aegis ' + field + ' prototype chain is not inspectable');
      }
      visited.add(prototype);
      prototypeDepth += 1;
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(prototype, field);
      } catch (_reflectionError) {
        rejectInput(field, 'Mirror Aegis ' + field + ' must be an inspectable own data property');
      }
      if (descriptor) return true;
      try {
        prototype = Object.getPrototypeOf(prototype);
      } catch (_reflectionError) {
        rejectInput(field, 'Mirror Aegis ' + field + ' must be an inspectable own data property');
      }
    }
    return false;
  };

  // The counter multiplier is a required, actor/event-specific operand. Keep
  // its established error codes while rejecting inheritance and accessors.
  const counterMultiplierDescriptor = ownDescriptor('counterMultiplier');
  if (!counterMultiplierDescriptor) {
    if (isInherited('counterMultiplier')) {
      rejectInput('counterMultiplier',
        'Mirror Aegis requires an explicit own counterMultiplier data property',
        'STRATEGY_MIRROR_AEGIS_COUNTER_MULTIPLIER_REQUIRED');
    }
    rejectInput('counterMultiplier',
      'Mirror Aegis requires an explicit own counterMultiplier data property',
      'STRATEGY_MIRROR_AEGIS_COUNTER_MULTIPLIER_REQUIRED');
  }
  if (!effectsHasOwnProperty(counterMultiplierDescriptor, 'value')) {
    rejectInput('counterMultiplier', 'Mirror Aegis counterMultiplier must be an own data property',
      'STRATEGY_MIRROR_AEGIS_COUNTER_MULTIPLIER_INVALID');
  }
  const counterMultiplier = counterMultiplierDescriptor.value;
  if (typeof counterMultiplier !== 'number' || !EFFECTS_NUMBER_IS_FINITE(counterMultiplier)
      || counterMultiplier < 0) {
    rejectInput('counterMultiplier',
      'Mirror Aegis counterMultiplier must be a finite nonnegative number',
      'STRATEGY_MIRROR_AEGIS_COUNTER_MULTIPLIER_INVALID');
  }

  // Snapshot every other consumed option through an own data descriptor too.
  // Missing/own-undefined optional modifiers preserve the historical helper
  // defaults, but inherited values and accessors never execute.
  const readOwnInput = (field, { required = false, defaultValue } = {}) => {
    const descriptor = ownDescriptor(field);
    if (!descriptor) {
      if (isInherited(field)) {
        rejectInput(field, 'Mirror Aegis ' + field + ' must be an own data property');
      }
      if (required) {
        rejectInput(field, 'Mirror Aegis requires an explicit own ' + field + ' data property',
          'STRATEGY_MIRROR_AEGIS_INPUT_REQUIRED');
      }
      return defaultValue;
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      rejectInput(field, 'Mirror Aegis ' + field + ' must be an own data property');
    }
    const value = descriptor.value;
    return value === undefined && !required ? defaultValue : value;
  };

  const balancedDamageBase = readOwnInput('balancedDamageBase', { required: true });
  const outgoingMultiplier = readOwnInput('outgoingMultiplier', { defaultValue: 1 });
  const targetDamageTakenMultiplier = readOwnInput('targetDamageTakenMultiplier', { defaultValue: 1 });
  const globalDamageMultiplier = readOwnInput('globalDamageMultiplier', { defaultValue: 0.5 });
  const target = readOwnInput('target', { required: true });
  if (!target || typeof target !== 'object') {
    rejectInput('target', 'Mirror Aegis requires a target combatant',
      'STRATEGY_MIRROR_AEGIS_INPUT_INVALID');
  }

  // Capture the recipient identity before applyDamage mutates HP/shield.
  // Reading target.id after the hit could invoke a caller-controlled getter
  // after the exchange has already committed.
  const invalidTargetId = () => {
    const error = new TypeError('Mirror Aegis target requires an own nonempty string or safe-integer id');
    error.code = 'STRATEGY_MIRROR_AEGIS_TARGET_ID_INVALID';
    error.field = 'target.id';
    throw error;
  };
  let targetIdDescriptor;
  try {
    targetIdDescriptor = Object.getOwnPropertyDescriptor(target, 'id');
  } catch (_reflectionError) {
    // Proxy reflection may execute, but the thrown value is never inspected.
    invalidTargetId();
  }
  if (!targetIdDescriptor
      || !effectsHasOwnProperty(targetIdDescriptor, 'value')) {
    invalidTargetId();
  }
  const rawTargetId = targetIdDescriptor.value;
  const targetId = typeof rawTargetId === 'string' && rawTargetId.trim()
    ? rawTargetId
    : EFFECTS_NUMBER_IS_SAFE_INTEGER(rawTargetId) ? String(rawTargetId) : null;
  if (targetId === null) invalidTargetId();

  const damageInput = decimalProductRoundHalfUp(
    balancedDamageBase, counterMultiplier, outgoingMultiplier,
    targetDamageTakenMultiplier, globalDamageMultiplier
  );
  return { ...applyDamage(target, damageInput, { source: 'Mirror Aegis', tag: 'counter' }),
    targetId,
    formula: { balancedDamageBase, counterMultiplier, outgoingMultiplier,
      targetDamageTakenMultiplier, globalDamageMultiplier, damageInput } };
}
// Keraunion's observed chain amount is 10 x the supplied base x turn bonus x 0.5.
// The trigger rate is not established; this helper resolves amount only and never rolls it.
function keraunionThunderChain(target, options = {}) {
  const unresolved = () => ({ status: 'unknown_keraunion_inputs', damage: 0,
    required: ['baseDamage', 'turnBonusMultiplier'] });

  let isArray;
  try {
    isArray = EFFECTS_ARRAY_IS_ARRAY(options);
  } catch (_reflectionError) {
    return unresolved();
  }
  if (options === null || typeof options !== 'object' || isArray) return unresolved();

  // Formula operands are observations, not arbitrary property reads. Snapshot
  // own data descriptors only; inherited/accessor or uninspectable inputs stay
  // unresolved and cannot execute caller code before the damage transition.
  const readOwnInput = field => {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(options, field);
    } catch (_reflectionError) {
      return { valid: false };
    }
    if (!descriptor) {
      // Missing and inherited operands share the same unresolved disposition.
      // Do not issue a second reflective query: the Proxy "has" trap would add
      // caller-controlled behavior without changing the result.
      return { valid: true, value: null };
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) return { valid: false };
    return { valid: true, value: descriptor.value };
  };

  const baseInput = readOwnInput('baseDamage');
  const turnBonusInput = readOwnInput('turnBonusMultiplier');
  if (!baseInput.valid || !turnBonusInput.valid) return unresolved();
  const baseDamage = baseInput.value;
  const turnBonusMultiplier = turnBonusInput.value;
  if (typeof baseDamage !== 'number' || !EFFECTS_NUMBER_IS_FINITE(baseDamage) || baseDamage < 0
      || typeof turnBonusMultiplier !== 'number' || !EFFECTS_NUMBER_IS_FINITE(turnBonusMultiplier)
      || turnBonusMultiplier < 0) {
    return unresolved();
  }
  const damageInput = 10 * baseDamage * turnBonusMultiplier * 0.5;
  if (!EFFECTS_NUMBER_IS_FINITE(damageInput) || damageInput < 0) return unresolved();

  return { ...applyDamage(target, damageInput, { source: 'Keraunion thunder chain', tag: 'passive_chain' }),
    formula: { baseDamage, turnBonusMultiplier, fixedMultiplier: 10, globalMultiplier: 0.5, damageInput } };
}
function manaShieldAmount(coreAttackUsed, rate, flatBonus = 1) {
  const inputs = [coreAttackUsed, rate, flatBonus];
  if (!inputs.every(value =>
    typeof value === 'number' && EFFECTS_NUMBER_IS_FINITE(value) && value >= 0)) {
    const error = new TypeError('Invalid Mana Shield inputs: expected finite nonnegative numbers');
    error.code = 'STRATEGY_MANA_SHIELD_INPUT_INVALID';
    throw error;
  }
  const amount = coreAttackUsed * rate + flatBonus;
  if (!EFFECTS_NUMBER_IS_FINITE(amount)) {
    const error = new RangeError('Invalid Mana Shield amount: computed grant is not finite');
    error.code = 'STRATEGY_MANA_SHIELD_INPUT_INVALID';
    throw error;
  }
  return amount;
}
const SHIELD_EPSILON = 1e-9;

function validateOathShieldLayerState(unit, { allowAbsent = true } = {}) {
  if (!unit || typeof unit !== 'object') throw new TypeError('Shield-layer state requires a combatant');
  if (!effectsHasOwnProperty(unit, 'oathShieldLayer')) {
    if (allowAbsent) return null;
    const error = new Error(`${unit.id || 'unit'}.oathShieldLayer must be explicitly null or a complete layer ledger`);
    error.code = 'STRATEGY_OATHSHIELD_LAYER_STATE_REQUIRED';
    throw error;
  }
  const layer = unit.oathShieldLayer;
  if (layer == null) return null;
  if (typeof layer !== 'object' || EFFECTS_ARRAY_IS_ARRAY(layer)
      || typeof layer.remaining !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.remaining) || layer.remaining < 0
      || typeof layer.capacity !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.capacity) || layer.capacity <= 0
      || layer.remaining - layer.capacity > SHIELD_EPSILON
      || !EFFECTS_NUMBER_IS_INTEGER(layer.turnsRemaining) || layer.turnsRemaining < 1 || layer.turnsRemaining > 2) {
    const error = new Error(`${unit.id || 'unit'}.oathShieldLayer requires remaining, capacity and 1–2 turnsRemaining`);
    error.code = 'STRATEGY_OATHSHIELD_LAYER_STATE_INVALID';
    error.unitId = unit.id;
    error.layer = layer;
    throw error;
  }
  if (typeof unit.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
      || unit.shield + SHIELD_EPSILON < layer.remaining) {
    const error = new Error(`${unit.id || 'unit'} aggregate shield is below its Oathshield remaining amount`);
    error.code = 'STRATEGY_OATHSHIELD_AGGREGATE_MISMATCH';
    error.unitId = unit.id;
    error.shield = unit.shield;
    error.oathShieldRemaining = layer.remaining;
    throw error;
  }
  const reviveAmount = EFFECTS_MATH_MAX(0, Number(unit.reviveShieldAmount) || 0);
  if (layer.remaining > 0 && reviveAmount > 0) {
    const error = new Error(`${unit.id || 'unit'} has unresolved Oathshield/Revive layer overlap`);
    error.code = 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED';
    error.unitId = unit.id;
    error.layers = ['oathshield', 'revive'];
    throw error;
  }
  return {
    layer,
    remaining: layer.remaining,
    capacity: layer.capacity,
    turnsRemaining: layer.turnsRemaining,
    otherShield: EFFECTS_MATH_MAX(0, unit.shield - layer.remaining - reviveAmount),
  };
}

function assertOathShieldAbsorptionResolvable(unit, state = validateOathShieldLayerState(unit)) {
  const oathShieldRemaining = state ? state.remaining : 0;
  // With no Oathshield ledger, the existing aggregate is wholly unattributed
  // here. Do not treat "no current Oathshield" as proof that a new layer can
  // safely be stacked over a generic shield source.
  const otherShieldRemaining = state
    ? state.otherShield
    : EFFECTS_MATH_MAX(0, Number(unit?.shield) || 0);
  if (otherShieldRemaining <= SHIELD_EPSILON) return true;
  const error = new Error(`${unit.id || 'unit'} has an unattributed shield source; Oathshield absorption priority is not established`);
  error.code = 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED';
  error.unitId = unit.id;
  error.layers = ['oathshield', 'other'];
  error.oathShieldRemaining = oathShieldRemaining;
  error.otherShieldRemaining = otherShieldRemaining;
  throw error;
}

function validateManaShieldLayerState(unit, { allowAbsent = true } = {}) {
  if (!unit || typeof unit !== 'object') throw new TypeError('Mana Shield-layer state requires a combatant');
  const hasLayer = effectsHasOwnProperty(unit, 'manaShieldLayer');
  const hasCounter = effectsHasOwnProperty(unit, 'manaShieldTurns');
  const counter = unit.manaShieldTurns;
  if (!hasLayer) {
    if (!allowAbsent) {
      const error = new Error(`${unit.id || 'unit'}.manaShieldLayer must be explicitly null or a complete layer ledger`);
      error.code = 'STRATEGY_MANA_SHIELD_LAYER_STATE_REQUIRED'; error.unitId = unit.id; throw error;
    }
    if (hasCounter && counter !== 0) {
      const error = new Error(`${unit.id || 'unit'} has a Mana Shield duration counter without a layer ledger`);
      error.code = 'STRATEGY_MANA_SHIELD_LAYER_STATE_REQUIRED'; error.unitId = unit.id; error.manaShieldTurns = counter; throw error;
    }
    return null;
  }
  if (!hasCounter || !EFFECTS_NUMBER_IS_INTEGER(counter) || counter < 0 || counter > 5) {
    const error = new Error(`${unit.id || 'unit'}.manaShieldTurns must be an explicit integer from 0 through 5`);
    error.code = 'STRATEGY_MANA_SHIELD_LAYER_STATE_INVALID'; error.unitId = unit.id; error.manaShieldTurns = counter; throw error;
  }
  const layer = unit.manaShieldLayer;
  if (layer == null) {
    if (counter !== 0) {
      const error = new Error(`${unit.id || 'unit'} has manaShieldTurns without a Mana Shield layer`);
      error.code = 'STRATEGY_MANA_SHIELD_LAYER_STATE_INVALID'; error.unitId = unit.id; error.manaShieldTurns = counter; throw error;
    }
    return null;
  }
  if (typeof layer !== 'object' || EFFECTS_ARRAY_IS_ARRAY(layer)
      || typeof layer.remaining !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.remaining) || layer.remaining < 0
      || typeof layer.grantedTotal !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.grantedTotal) || layer.grantedTotal <= 0
      || layer.remaining - layer.grantedTotal > SHIELD_EPSILON
      || !EFFECTS_NUMBER_IS_INTEGER(layer.turnsRemaining) || layer.turnsRemaining < 1 || layer.turnsRemaining > 5
      || layer.turnsRemaining !== counter) {
    const error = new Error(`${unit.id || 'unit'}.manaShieldLayer requires remaining, grantedTotal and a matching 1–5 turn counter`);
    error.code = 'STRATEGY_MANA_SHIELD_LAYER_STATE_INVALID'; error.unitId = unit.id; error.layer = layer; error.manaShieldTurns = counter; throw error;
  }
  if (typeof unit.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
      || unit.shield + SHIELD_EPSILON < layer.remaining) {
    const error = new Error(`${unit.id || 'unit'} aggregate shield is below its Mana Shield remaining amount`);
    error.code = 'STRATEGY_MANA_SHIELD_AGGREGATE_MISMATCH'; error.unitId = unit.id;
    error.shield = unit.shield; error.manaShieldRemaining = layer.remaining; throw error;
  }
  const reviveAmount = EFFECTS_MATH_MAX(0, Number(unit.reviveShieldAmount) || 0);
  const oathRemaining = EFFECTS_MATH_MAX(0, Number(unit.oathShieldLayer?.remaining) || 0);
  if (layer.remaining > 0 && (reviveAmount > 0 || oathRemaining > 0)) {
    const error = new Error(`${unit.id || 'unit'} has Mana Shield overlapping Oathshield or Revive; layer interaction is unresolved`);
    error.code = 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'; error.unitId = unit.id;
    error.layers = ['mana_shield', ...(oathRemaining > 0 ? ['oathshield'] : []), ...(reviveAmount > 0 ? ['revive'] : [])];
    throw error;
  }
  return { layer, remaining: layer.remaining, grantedTotal: layer.grantedTotal, turnsRemaining: layer.turnsRemaining,
    otherShield: EFFECTS_MATH_MAX(0, unit.shield - layer.remaining - reviveAmount) };
}

function assertManaShieldAbsorptionResolvable(unit, state = validateManaShieldLayerState(unit)) {
  if (!state || state.remaining <= 0) return true;
  if (state.otherShield > SHIELD_EPSILON) {
    const error = new Error(`${unit.id || 'unit'} has Mana Shield and another shield layer; absorption priority is not established`);
    error.code = 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'; error.unitId = unit.id;
    error.layers = ['mana_shield', 'other']; error.manaShieldRemaining = state.remaining;
    error.otherShieldRemaining = state.otherShield; throw error;
  }
  return true;
}

// A Native Stun skip finalizes its owner turn inside prepareActorTurn().
// Reuse the same residual-expiry diagnostic before that path commits any
// owner-start clocks or consumes Stun; advanceOwnerTurn() calls this too.
function assertManaShieldResidualExpiryResolved(unitId, state, policy = null) {
  if (state && state.turnsRemaining === 1 && state.remaining > SHIELD_EPSILON
      && policy === null) {
    const safeUnitId = unitId == null ? null
      : (typeof unitId === 'string' || typeof unitId === 'number'
        || typeof unitId === 'bigint' || typeof unitId === 'boolean')
        ? EFFECTS_STRING_CONSTRUCTOR(unitId) : null;
    const error = new Error(`${safeUnitId === null ? 'unit' : safeUnitId} Mana Shield reaches expiry with residual shield; residual expiry semantics are unresolved`);
    error.code = 'STRATEGY_MANA_SHIELD_RESIDUAL_EXPIRY_UNRESOLVED';
    error.unitId = safeUnitId;
    error.manaShieldRemaining = state.remaining;
    throw error;
  }
  return true;
}

function validateDivineBarrierLayerState(unit, { allowAbsent = true } = {}) {
  if (!unit || typeof unit !== 'object') throw new TypeError('Divine Barrier layer state requires a combatant');
  if (!effectsHasOwnProperty(unit, 'divineBarrierLayer')) {
    if (allowAbsent) return null;
    const error = new Error(`${unit.id || 'unit'}.divineBarrierLayer must be explicitly null or a complete layer ledger`);
    error.code = 'STRATEGY_DIVINE_BARRIER_LAYER_STATE_REQUIRED';
    error.unitId = unit.id;
    throw error;
  }
  const layer = unit.divineBarrierLayer;
  if (layer == null) return null;
  if (typeof layer !== 'object' || EFFECTS_ARRAY_IS_ARRAY(layer)
      || typeof layer.remaining !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.remaining) || layer.remaining <= 0
      || typeof layer.grantedTotal !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.grantedTotal) || layer.grantedTotal <= 0
      || layer.remaining - layer.grantedTotal > SHIELD_EPSILON
      || typeof layer.applierId !== 'string' || !layer.applierId.trim()
      || !EFFECTS_NUMBER_IS_INTEGER(layer.recipientOwnerTurnsRemaining)
      || ![1, 2].includes(layer.recipientOwnerTurnsRemaining)
      || (layer.applierId === String(unit.id) && layer.recipientOwnerTurnsRemaining !== 1)
      || layer.expiryClock !== 'recipient_owner_turn_start') {
    const error = new Error(`${unit.id || 'unit'}.divineBarrierLayer requires remaining, grantedTotal, a valid applierId, recipientOwnerTurnsRemaining (self starts at 1; teammates start at 2), and recipient_owner_turn_start expiry`);
    error.code = 'STRATEGY_DIVINE_BARRIER_LAYER_STATE_INVALID';
    error.unitId = unit.id;
    error.layer = layer;
    throw error;
  }
  if (typeof unit.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
      || unit.shield + SHIELD_EPSILON < layer.remaining) {
    const error = new Error(`${unit.id || 'unit'} aggregate shield is below its Divine Barrier remaining amount`);
    error.code = 'STRATEGY_DIVINE_BARRIER_AGGREGATE_MISMATCH';
    error.unitId = unit.id;
    error.shield = unit.shield;
    error.divineBarrierRemaining = layer.remaining;
    throw error;
  }
  const oathRemaining = EFFECTS_MATH_MAX(0, Number(unit.oathShieldLayer?.remaining) || 0);
  const manaRemaining = EFFECTS_MATH_MAX(0, Number(unit.manaShieldLayer?.remaining) || 0);
  const reviveAmount = EFFECTS_MATH_MAX(0, Number(unit.reviveShieldAmount) || 0);
  const otherShield = EFFECTS_MATH_MAX(0, unit.shield - layer.remaining);
  if (oathRemaining > SHIELD_EPSILON || manaRemaining > SHIELD_EPSILON
      || reviveAmount > SHIELD_EPSILON || otherShield > SHIELD_EPSILON) {
    const error = new Error(`${unit.id || 'unit'} has Divine Barrier overlapping another shield layer; absorption priority is unresolved`);
    error.code = 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED';
    error.unitId = unit.id;
    error.layers = ['divine_barrier',
      ...(oathRemaining > SHIELD_EPSILON ? ['oathshield'] : []),
      ...(manaRemaining > SHIELD_EPSILON ? ['mana_shield'] : []),
      ...(reviveAmount > SHIELD_EPSILON ? ['revive'] : []),
      ...(otherShield > SHIELD_EPSILON ? ['other'] : [])];
    throw error;
  }
  return { layer, remaining: layer.remaining, grantedTotal: layer.grantedTotal,
    otherShield, applierId: layer.applierId,
    recipientOwnerTurnsRemaining: layer.recipientOwnerTurnsRemaining, expiryClock: layer.expiryClock };
}

function shieldLedgerInputFailure(unit, field, reason, knownUnitId) {
  let unitId = null;
  if (arguments.length >= 4) {
    // Prefer the exact validated snapshot identity when a caller Proxy has
    // already been inspected. Error reporting must not trigger another own
    // descriptor trap after the source read set has failed validation.
    if (knownUnitId == null) unitId = null;
    else if (typeof knownUnitId === 'string' || typeof knownUnitId === 'number') {
      unitId = EFFECTS_STRING_CONSTRUCTOR(knownUnitId);
    }
  } else {
    try {
      const descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'id');
      if (descriptor && effectsHasOwnProperty(descriptor, 'value')) {
        const value = descriptor.value;
        // Diagnostics must never coerce a caller-owned object identity. Primitive
        // values are safe to stringify; invalid object identities remain opaque.
        if (value == null) unitId = null;
        else if (typeof value === 'string' || typeof value === 'number'
            || typeof value === 'bigint' || typeof value === 'symbol'
            || typeof value === 'boolean') unitId = EFFECTS_STRING_CONSTRUCTOR(value);
      }
    } catch (_reflectionError) {}
  }
  const error = new TypeError('Shield ledger input must use own data properties');
  error.code = 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID';
  error.unitId = unitId;
  error.field = field;
  error.reason = reason;
  throw error;
}

function shieldGrantIdentityFailure(field) {
  const error = new TypeError('Shield grant identities must be nonempty string or finite numeric own-data values');
  error.code = 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID';
  error.unitId = null;
  error.field = field;
  error.reason = 'invalid_identity';
  throw error;
}

function normalizeShieldGrantIdentity(value, field) {
  const validString = typeof value === 'string'
    && EFFECTS_REFLECT_APPLY(EFFECTS_STRING_TRIM, value, []).length > 0
    && value !== 'undefined';
  if (!(validString
      || (typeof value === 'number' && EFFECTS_NUMBER_IS_FINITE(value)))) {
    shieldGrantIdentityFailure(field);
  }
  return EFFECTS_STRING_CONSTRUCTOR(value);
}
function resolveShieldGrantIdentity(snapshotId, suppliedApplierId) {
  const recipientId = normalizeShieldGrantIdentity(snapshotId, 'id');
  const resolvedApplierId = suppliedApplierId === undefined ? snapshotId : suppliedApplierId;
  const applierId = normalizeShieldGrantIdentity(resolvedApplierId, 'applierId');
  return { recipientId, applierId, isSelf: recipientId === applierId };
}

function hasInheritedShieldLedgerField(unit, field) {
  let prototype;
  try {
    prototype = Object.getPrototypeOf(unit);
  } catch (_reflectionError) {
    shieldLedgerInputFailure(unit, field, 'reflection_failure');
  }
  const visited = new Set();
  const MAX_PROTOTYPE_DEPTH = 64;
  while (prototype !== null) {
    if (visited.has(prototype) || visited.size >= MAX_PROTOTYPE_DEPTH) {
      shieldLedgerInputFailure(unit, field, 'reflection_failure');
    }
    visited.add(prototype);
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(prototype, field);
    } catch (_reflectionError) {
      shieldLedgerInputFailure(unit, field, 'reflection_failure');
    }
    if (descriptor) return true;
    try {
      prototype = Object.getPrototypeOf(prototype);
    } catch (_reflectionError) {
      shieldLedgerInputFailure(unit, field, 'reflection_failure');
    }
  }
  return false;
}

function captureShieldLedgerShape(sourceReadSet, target, fieldPath, prototype, names) {
  if (!sourceReadSet) return;
  if (sourceReadSet.length >= 4096) {
    shieldLedgerInputFailure(null, fieldPath, 'source_read_set_too_large');
  }
  const capturedNames = new Array(names.length);
  for (let index = 0; index < names.length; index += 1) capturedNames[index] = names[index];
  effectsAppendArrayValue(sourceReadSet, {
    kind: 'shape',
    target,
    fieldPath,
    prototype,
    names: capturedNames
  });
}

function captureShieldLedgerDescriptor(sourceReadSet, target, field, fieldPath, descriptor) {
  if (!sourceReadSet) return;
  if (sourceReadSet.length >= 4096) {
    shieldLedgerInputFailure(null, fieldPath, 'source_read_set_too_large');
  }
  effectsAppendArrayValue(sourceReadSet, {
    kind: 'descriptor',
    target,
    field,
    fieldPath,
    descriptor: descriptor || null
  });
}

function snapshotShieldLedgerRecord(value, fieldPath, sourceReadSet = null) {
  if (value == null || typeof value !== 'object' || EFFECTS_ARRAY_IS_ARRAY(value)) return value;
  let prototype;
  let names;
  try {
    prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(value);
    names = EFFECTS_OBJECT_GET_OWN_PROPERTY_NAMES(value);
  } catch (_reflectionError) {
    shieldLedgerInputFailure(null, fieldPath, 'reflection_failure');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    shieldLedgerInputFailure(null, fieldPath, 'non_plain_record');
  }
  if (names.length > 128) shieldLedgerInputFailure(null, fieldPath, 'record_too_large');
  captureShieldLedgerShape(sourceReadSet, value, fieldPath, prototype, names);
  const snapshot = Object.create(null);
  for (const key of names) {
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
    } catch (_reflectionError) {
      shieldLedgerInputFailure(null, fieldPath + '.' + key, 'reflection_failure');
    }
    captureShieldLedgerDescriptor(sourceReadSet, value, key, fieldPath + '.' + key, descriptor);
    if (!descriptor || !effectsHasOwnProperty(descriptor, 'value')) {
      shieldLedgerInputFailure(null, fieldPath + '.' + key, 'own_accessor');
    }
    let entry = descriptor.value;
    if (key === 'components' && EFFECTS_ARRAY_IS_ARRAY(entry)) {
      entry = snapshotShieldLedgerComponents(entry, fieldPath + '.components', sourceReadSet);
    }
    Object.defineProperty(snapshot, key, {
      value: entry, enumerable: true, writable: true, configurable: true
    });
  }
  return snapshot;
}

function snapshotShieldLedgerComponents(value, fieldPath, sourceReadSet = null) {
  let prototype;
  let names;
  let lengthDescriptor;
  try {
    prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(value);
    names = EFFECTS_OBJECT_GET_OWN_PROPERTY_NAMES(value);
    lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
  } catch (_reflectionError) {
    shieldLedgerInputFailure(null, fieldPath, 'reflection_failure');
  }
  if (prototype !== EFFECTS_ARRAY_PROTOTYPE || !lengthDescriptor
      || !effectsHasOwnProperty(lengthDescriptor, 'value')
      || !EFFECTS_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value) || lengthDescriptor.value < 0
      || lengthDescriptor.value > 16 || names.length > 18) {
    shieldLedgerInputFailure(null, fieldPath, 'invalid_array');
  }
  captureShieldLedgerShape(sourceReadSet, value, fieldPath, prototype, names);
  captureShieldLedgerDescriptor(sourceReadSet, value, 'length', fieldPath + '.length', lengthDescriptor);
  const snapshot = new Array(lengthDescriptor.value);
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, EFFECTS_STRING_CONSTRUCTOR(index));
    } catch (_reflectionError) {
      shieldLedgerInputFailure(null, fieldPath + '[' + index + ']', 'reflection_failure');
    }
    captureShieldLedgerDescriptor(
      sourceReadSet, value, EFFECTS_STRING_CONSTRUCTOR(index),
      fieldPath + '[' + index + ']', descriptor
    );
    if (!descriptor) continue;
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      shieldLedgerInputFailure(null, fieldPath + '[' + index + ']', 'own_accessor');
    }
    const entry = descriptor.value;
    snapshot[index] = entry && typeof entry === 'object' && !EFFECTS_ARRAY_IS_ARRAY(entry)
      ? snapshotShieldLedgerRecord(entry, fieldPath + '[' + index + ']', sourceReadSet)
      : entry;
  }
  return snapshot;
}

// Validate a descriptor-only snapshot so no shield source, aggregate or nested
// bundle getter can execute while a grant preflights a possibly unhit recipient.
// Keep each source validator in its established order so malformed typed layers
// retain their source-specific error codes.
function snapshotCombatantIdentityState(unit) {
  if (!unit || typeof unit !== 'object' || EFFECTS_ARRAY_IS_ARRAY(unit)) {
    shieldLedgerInputFailure(unit, 'combatant', 'object_required');
  }
  const snapshot = Object.create(null);
  const fields = [
    'id', 'side', 'alive', 'hp', 'maxHP',
    'advanced_class_name', 'advancedClassName', 'class', 'role'
  ];
  for (const field of fields) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(unit, field);
    } catch (_reflectionError) {
      shieldLedgerInputFailure(unit, field, 'reflection_failure');
    }
    if (!descriptor) continue;
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      shieldLedgerInputFailure(unit, field, 'own_accessor');
    }
    Object.defineProperty(snapshot, field, {
      value: descriptor.value, enumerable: true, writable: true, configurable: true
    });
  }
  return snapshot;
}

function shieldSourceDescriptorMatches(current, expected) {
  if (current == null || expected == null) return current == null && expected == null;
  const currentHasValue = effectsHasOwnProperty(current, 'value');
  const expectedHasValue = effectsHasOwnProperty(expected, 'value');
  if (currentHasValue !== expectedHasValue
      || current.enumerable !== expected.enumerable
      || current.configurable !== expected.configurable) return false;
  if (currentHasValue) {
    return current.writable === expected.writable
      && EFFECTS_OBJECT_IS(current.value, expected.value);
  }
  return EFFECTS_OBJECT_IS(current.get, expected.get)
    && EFFECTS_OBJECT_IS(current.set, expected.set);
}

function shieldLedgerOwnNamesMatch(current, expected) {
  if (!current || current.length !== expected.length) return false;
  for (let index = 0; index < expected.length; index += 1) {
    if (current[index] !== expected[index]) return false;
  }
  return true;
}

function assertShieldLedgerSourceStable(unit, sourceReadSet, knownUnitId = undefined) {
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass === 1;
    for (let offset = 0; offset < sourceReadSet.length; offset += 1) {
      const index = reverse ? sourceReadSet.length - 1 - offset : offset;
      const entry = sourceReadSet[index];
      const target = entry.target || unit;
      const fieldPath = entry.fieldPath || entry.field;
      if (entry.kind === 'shape') {
        let prototype;
        let names;
        try {
          prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(target);
          names = EFFECTS_OBJECT_GET_OWN_PROPERTY_NAMES(target);
        } catch (_reflectionError) {
          shieldLedgerInputFailure(unit, fieldPath, 'source_revalidation_failed', knownUnitId);
        }
        if (prototype !== entry.prototype || !shieldLedgerOwnNamesMatch(names, entry.names)) {
          shieldLedgerInputFailure(unit, fieldPath, 'source_changed_during_snapshot', knownUnitId);
        }
        continue;
      }
      let current;
      try {
        current = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, entry.field);
      } catch (_reflectionError) {
        shieldLedgerInputFailure(unit, fieldPath, 'source_revalidation_failed', knownUnitId);
      }
      if (!shieldSourceDescriptorMatches(current, entry.descriptor)) {
        shieldLedgerInputFailure(unit, fieldPath, 'source_changed_during_snapshot', knownUnitId);
      }
    }
  }
}

function validateCompleteShieldLedgerState(unit, {
  deferReviveOverlap = false, verifyIdentityStability = false
} = {}) {
  if (!unit || typeof unit !== 'object' || EFFECTS_ARRAY_IS_ARRAY(unit)) {
    shieldLedgerInputFailure(unit, 'combatant', 'object_required');
  }
  // Reject absent, accessor-backed or non-primitive recipient identities before
  // any layer validator or inspectShieldLedger() can format unit.id. The latter
  // is a shared diagnostic projection and stringifies valid IDs.
  let identityDescriptor;
  try {
    identityDescriptor = Object.getOwnPropertyDescriptor(unit, 'id');
  } catch (_reflectionError) {
    shieldLedgerInputFailure(unit, 'id', 'reflection_failure');
  }
  if (!identityDescriptor
      || !effectsHasOwnProperty(identityDescriptor, 'value')) {
    shieldGrantIdentityFailure('id');
  }
  normalizeShieldGrantIdentity(identityDescriptor.value, 'id');

  const snapshot = Object.create(null);
  const sourceReadSet = [];
  const ledgerFields = [
    'oathShieldLayer',
    'manaShieldLayer',
    'divineBarrierLayer',
    'runicMomentumLayer',
    'runeboundSlashLayer',
    'radiantGuardShieldLayer',
    'sacredOathShieldLayer',
    'radiantGuardSacredOathBundle',
    'coGrantShieldBundle'
  ];
  const scalarFields = [
    'id', 'side', 'alive', 'hp', 'maxHP',
    'advanced_class_name', 'advancedClassName', 'class', 'role',
    'shield', 'manaShieldTurns', 'reviveShieldAmount', 'reviveShieldTurns'
  ];
  for (const field of [...scalarFields, ...ledgerFields]) {
    // Reuse the exact own-data identity descriptor validated above. Re-reading
    // a caller Proxy's descriptor could swap a primitive ID for an object ID
    // between preflight and the shared ledger inspection.
    let descriptor = field === 'id' ? identityDescriptor : null;
    if (field !== 'id') {
      try {
        descriptor = Object.getOwnPropertyDescriptor(unit, field);
      } catch (_reflectionError) {
        shieldLedgerInputFailure(unit, field, 'reflection_failure', identityDescriptor.value);
      }
    }
    // Preserve the established one-read identity contract for older
    // Divine Barrier consumers. Only the three legacy self-attributed support
    // grants opt into post-snapshot ID verification.
    if (field !== 'id' || verifyIdentityStability) {
      effectsAppendArrayValue(sourceReadSet, {
        field,
        descriptor: descriptor || null
      });
    }
    if (!descriptor) {
      // Required shield ledgers/counters are deliberately left absent so their
      // existing validators emit the established source-specific missing-state
      // error. Inherited optional Revive fields are not treated as zero.
      if (['reviveShieldAmount', 'reviveShieldTurns', 'id'].includes(field)) {
        const inherited = hasInheritedShieldLedgerField(unit, field);
        if (inherited && field !== 'id') {
          shieldLedgerInputFailure(unit, field, 'inherited');
        }
      }
      continue;
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      shieldLedgerInputFailure(unit, field, 'own_accessor', identityDescriptor.value);
    }
    const value = ledgerFields.includes(field)
      ? snapshotShieldLedgerRecord(descriptor.value, field, sourceReadSet)
      : descriptor.value;
    Object.defineProperty(snapshot, field, {
      value, enumerable: true, writable: true, configurable: true
    });
  }

  validateOathShieldLayerState(snapshot, { allowAbsent: false });
  validateManaShieldLayerState(snapshot, { allowAbsent: false });
  validateDivineBarrierLayerState(snapshot, { allowAbsent: false });
  validateRunicMomentumLayerState(snapshot, { allowAbsent: false });
  validateRuneboundSlashLayerState(snapshot, { allowAbsent: false });
  validateRadiantGuardShieldLayerState(snapshot, { allowAbsent: false });
  validateSacredOathShieldLayerState(snapshot, { allowAbsent: false });

  const reviveShieldAmount = snapshot.reviveShieldAmount == null ? 0 : snapshot.reviveShieldAmount;
  const reviveShieldTurns = snapshot.reviveShieldTurns == null ? 0 : snapshot.reviveShieldTurns;
  let ledgerSnapshot = snapshot;
  if (deferReviveOverlap && typeof reviveShieldAmount === 'number'
      && EFFECTS_NUMBER_IS_FINITE(reviveShieldAmount) && reviveShieldAmount > SHIELD_EPSILON) {
    // The direct Runic grants have an explicit Revive-overlap disposition.
    // Preserve the captured scalar for that helper-level rejection while
    // validating the other typed layers and bundle structure against a detached
    // projection that excludes only the deferred Revive overlap.
    ledgerSnapshot = Object.assign(Object.create(null), snapshot);
    Object.defineProperty(ledgerSnapshot, 'reviveShieldAmount', {
      value: 0, enumerable: true, writable: true, configurable: true
    });
    if (effectsHasOwnProperty(ledgerSnapshot, 'reviveShieldTurns')) {
      Object.defineProperty(ledgerSnapshot, 'reviveShieldTurns', {
        value: 0, enumerable: true, writable: true, configurable: true
      });
    }
  }
  validateRadiantGuardSacredOathBundleState(ledgerSnapshot, { allowAbsent: false });
  validateRunicSkillCoGrantBundleState(ledgerSnapshot, { allowAbsent: false });
  const inspectedLedger = inspectShieldLedger(ledgerSnapshot);

  // Nested layer snapshots and scalar fields must remain one coherent
  // recipient snapshot before the detached ledger is used for a grant.
  assertShieldLedgerSourceStable(unit, sourceReadSet, snapshot.id);
  return {
    ...inspectedLedger,
    reviveShieldAmount,
    reviveShieldTurns,
    sourceSnapshot: ledgerSnapshot,
    sourceReadSet
  };
}

function assertShieldGrantWriteDestinations(owner, fields, shieldLedger = null) {
  for (const field of fields) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(owner, field);
    } catch (_reflectionError) {
      shieldLedgerInputFailure(owner, field, 'write_target_reflection_failure', shieldLedger?.sourceSnapshot?.id);
    }
    if (!descriptor) shieldLedgerInputFailure(owner, field, 'write_target_missing', shieldLedger?.sourceSnapshot?.id);
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      shieldLedgerInputFailure(owner, field, 'write_target_accessor', shieldLedger?.sourceSnapshot?.id);
    }
    if (descriptor.writable !== true) {
      shieldLedgerInputFailure(owner, field, 'write_target_not_writable', shieldLedger?.sourceSnapshot?.id);
    }
  }
  // Destination descriptor traps run after the readiness snapshot. Reconfirm
  // the complete source read set after those callbacks and before any writes.
  if (shieldLedger && shieldLedger.sourceReadSet) {
    assertShieldLedgerSourceStable(owner, shieldLedger.sourceReadSet, shieldLedger.sourceSnapshot.id);
  }
  return true;
}

function assertDivineBarrierGrantReady(recipient, validatedState = null) {
  if (!recipient || typeof recipient !== 'object' || EFFECTS_ARRAY_IS_ARRAY(recipient)) {
    throw new TypeError('Divine Barrier grant requires a recipient combatant');
  }
  // All ledger and identity decisions are made against the detached, already
  // validated data snapshot. The original object is only a later write target.
  const shieldLedger = validatedState || validateCompleteShieldLedgerState(recipient);
  const snapshot = shieldLedger.sourceSnapshot;
  assertNoActiveRunicMomentumShieldLayer(snapshot, 'Divine Barrier');
  assertNoActiveRuneboundSlashShieldLayer(snapshot, 'Divine Barrier');
  if (!effectsHasOwnProperty(snapshot, 'shield')
      || typeof snapshot.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(snapshot.shield) || snapshot.shield !== 0
      || snapshot.divineBarrierLayer !== null
      || !effectsHasOwnProperty(snapshot, 'oathShieldLayer') || snapshot.oathShieldLayer !== null
      || !effectsHasOwnProperty(snapshot, 'manaShieldLayer') || snapshot.manaShieldLayer !== null
      || !effectsHasOwnProperty(snapshot, 'manaShieldTurns') || snapshot.manaShieldTurns !== 0
      || Number(snapshot.reviveShieldAmount || 0) !== 0 || Number(snapshot.reviveShieldTurns || 0) !== 0) {
    const error = new Error(`${snapshot.id || 'unit'} requires zero aggregate shield and no active tracked shield layer before Divine Barrier`);
    error.code = 'STRATEGY_DIVINE_BARRIER_PREEXISTING_SHIELD_UNRESOLVED';
    error.unitId = snapshot.id;
    throw error;
  }
  return true;
}

function applyDivineBarrierShield(recipient, targetDamageDealt, { applierId } = {}) {
  if (!recipient || typeof recipient !== 'object' || EFFECTS_ARRAY_IS_ARRAY(recipient)) {
    throw new TypeError('Divine Barrier requires a combatant recipient');
  }
  const shieldLedger = validateCompleteShieldLedgerState(recipient);
  const snapshot = shieldLedger.sourceSnapshot;
  const identity = resolveShieldGrantIdentity(snapshot.id, applierId);
  if (resolveCombatClass(snapshot) !== 'Saint' || snapshot.alive !== true
      || !(snapshot.hp > 0) || !EFFECTS_NUMBER_IS_FINITE(snapshot.hp)
      || !(targetDamageDealt > 0) || !EFFECTS_NUMBER_IS_FINITE(targetDamageDealt)
      || !identity.isSelf) {
    throw new TypeError('Divine Barrier requires a living Saint recipient, positive target HP damage, and the recipient as applier');
  }
  const amount = jsRound(targetDamageDealt * 0.20);
  if (!(amount > 0) || !EFFECTS_NUMBER_IS_INTEGER(amount)) {
    const error = new RangeError('Divine Barrier target damage does not produce a positive integer 20% shield grant');
    error.code = 'STRATEGY_DIVINE_BARRIER_GRANT_AMOUNT_UNRESOLVED';
    error.targetDamageDealt = targetDamageDealt;
    error.shieldAmount = amount;
    throw error;
  }
  assertDivineBarrierGrantReady(recipient, shieldLedger);
  const layer = {
    remaining: amount,
    grantedTotal: amount,
    applierId: identity.applierId,
    recipientOwnerTurnsRemaining: 1,
    expiryClock: 'recipient_owner_turn_start'
  };
  assertShieldGrantWriteDestinations(recipient, ['shield', 'divineBarrierLayer'], shieldLedger);
  recipient.shield = amount;
  recipient.divineBarrierLayer = layer;
  return { shieldAdded: amount, shieldAfter: amount,
    targetDamageDealt, rate: 0.20,
    layer: { ...layer }, expiryClock: 'recipient_owner_turn_start' };
}

// 5v5 Divine Barrier is outcome-driven: captures establish the grant amount
// and recipient-relative lifetime, but not automatic recipient selection.
// Callers must provide the observed recipient set. The full set is preflighted
// before any shield state changes, preventing partial batch grants.
function applyDivineBarrierShieldToRecipients(recipients, targetDamageDealt, {
  applier, minimumOne = false, zeroDamageBlocked = false
} = {}) {
  if (!EFFECTS_ARRAY_IS_ARRAY(recipients) || recipients.length < 1 || recipients.length > 5
      || !applier || typeof applier !== 'object' || EFFECTS_ARRAY_IS_ARRAY(applier)
      || !EFFECTS_NUMBER_IS_FINITE(targetDamageDealt) || targetDamageDealt < 0
      || typeof minimumOne !== 'boolean' || typeof zeroDamageBlocked !== 'boolean') {
    throw new TypeError('Divine Barrier team grant requires a living Saint applier, 1-5 explicit recipients, nonnegative target damage, and explicit minimum-one/blocked-hit policies');
  }

  // Capture every recipient before any identity/readiness/ledger decision.
  // Reuse that exact snapshot where the applier is also a recipient.
  const recipientStates = recipients.map(recipient => {
    if (!recipient || typeof recipient !== 'object' || EFFECTS_ARRAY_IS_ARRAY(recipient)) {
      shieldLedgerInputFailure(recipient, 'combatant', 'object_required');
    }
    return validateCompleteShieldLedgerState(recipient);
  });
  const applierState = recipients.indexOf(applier) >= 0
    ? recipientStates[recipients.indexOf(applier)]
    : snapshotCombatantIdentityState(applier);
  const applierSnapshot = applierState.sourceSnapshot || applierState;

  if (resolveCombatClass(applierSnapshot) !== 'Saint'
      || applierSnapshot.alive !== true || !(applierSnapshot.hp > 0)
      || !EFFECTS_NUMBER_IS_FINITE(applierSnapshot.hp)) {
    throw new TypeError('Divine Barrier team grant requires a living Saint applier, 1-5 explicit recipients, nonnegative target damage, and explicit minimum-one/blocked-hit policies');
  }

  // Keep the one-point zero-HP-damage exception inside the shared mutation
  // primitive too: only the Engine can establish that a positive, non-evaded
  // hit was completely absorbed by the target pre-existing shield.
  const supportedZeroDamageGrant = minimumOne === true && zeroDamageBlocked === true && targetDamageDealt === 0;
  if ((targetDamageDealt === 0 && !supportedZeroDamageGrant)
      || (zeroDamageBlocked && !supportedZeroDamageGrant)) {
    const error = new Error('A zero-damage Divine Barrier grant requires an explicit positive hit fully blocked by the target pre-existing shield');
    error.code = 'STRATEGY_DIVINE_BARRIER_ZERO_DAMAGE_CAUSE_UNRESOLVED';
    error.targetDamageDealt = targetDamageDealt;
    error.minimumOne = minimumOne;
    error.zeroDamageBlocked = zeroDamageBlocked;
    throw error;
  }

  const snapshots = recipientStates.map(state => state.sourceSnapshot);
  const recipientIds = snapshots.map(snapshot => normalizeShieldGrantIdentity(snapshot.id, 'id'));
  const applierId = normalizeShieldGrantIdentity(applierSnapshot.id, 'applierId');
  if (recipientIds.some(id => !id || id === 'undefined') || effectsSetFromArray(recipientIds).size !== recipients.length) {
    const error = new Error('Divine Barrier recipient set must contain unique, identified combatants');
    error.code = 'STRATEGY_DIVINE_BARRIER_RECIPIENT_SET_INVALID'; throw error;
  }
  if (snapshots.some(snapshot => String(snapshot.side) !== String(applierSnapshot.side)
      || snapshot.alive !== true || !(snapshot.hp > 0) || !EFFECTS_NUMBER_IS_FINITE(snapshot.hp))) {
    const error = new Error('Every Divine Barrier recipient must be a living ally of the Saint applier');
    error.code = 'STRATEGY_DIVINE_BARRIER_RECIPIENT_SET_INVALID'; throw error;
  }

  const rounded = jsRound(targetDamageDealt * 0.20);
  const amount = minimumOne ? EFFECTS_MATH_MAX(1, rounded) : rounded;
  if (!EFFECTS_NUMBER_IS_INTEGER(amount) || amount <= 0) {
    const error = new RangeError('Divine Barrier target damage does not produce a positive integer shield grant');
    error.code = 'STRATEGY_DIVINE_BARRIER_GRANT_AMOUNT_UNRESOLVED';
    error.targetDamageDealt = targetDamageDealt; error.shieldAmount = amount; throw error;
  }

  // All semantic checks now consume the same snapshots that were descriptor-
  // captured above. No original recipient is read between capture and commit.
  for (let index = 0; index < recipients.length; index += 1) {
    assertDivineBarrierGrantReady(recipients[index], recipientStates[index]);
  }
  const plans = recipients.map((recipient, index) => ({
    recipient,
    shieldLedger: recipientStates[index],
    snapshot: snapshots[index],
    ownerTurns: recipientIds[index] === applierId ? 1 : 2,
    layer: {
      remaining: amount,
      grantedTotal: amount,
      applierId,
      recipientOwnerTurnsRemaining: recipientIds[index] === applierId ? 1 : 2,
      expiryClock: 'recipient_owner_turn_start'
    }
  }));
  for (const { recipient, shieldLedger } of plans) {
    assertShieldGrantWriteDestinations(recipient, ['shield', 'divineBarrierLayer'], shieldLedger);
  }
  // A later recipient's Proxy descriptor callback can mutate an earlier row
  // after that row's individual destination preflight. Reconfirm all rows as
  // a batch after every destination has been inspected and before any writes.
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass === 1;
    for (let offset = 0; offset < plans.length; offset += 1) {
      const index = reverse ? plans.length - 1 - offset : offset;
      const plan = plans[index];
      assertShieldLedgerSourceStable(plan.recipient, plan.shieldLedger.sourceReadSet);
    }
  }
  for (const { recipient, layer } of plans) {
    recipient.shield = amount;
    recipient.divineBarrierLayer = layer;
  }
  return { shieldAdded: amount, targetDamageDealt, rate: 0.20, minimumOne, zeroDamageBlocked,
    recipients: plans.map(({ layer }, index) => ({
      recipientId: recipientIds[index], shieldAfter: amount, layer: { ...layer }
    })) };
}

function expireDivineBarrierAtOwnerTurnStart(unit) {
  const state = validateDivineBarrierLayerState(unit, { allowAbsent: false });
  if (!state) return { expired: false, shieldRemoved: 0, shieldAfter: Number(unit.shield) || 0 };
  // Recipient-relative clock: the caster's grant expires at its next owner
  // start (1); a teammate's grant survives their first upcoming owner turn and
  // expires at the following owner start (2 -> 1 -> expire).
  if (state.recipientOwnerTurnsRemaining > 1) {
    state.layer.recipientOwnerTurnsRemaining -= 1;
    return { expired: false, decremented: true, shieldRemoved: 0,
      shieldAfter: Number(unit.shield) || 0, applierId: state.applierId,
      recipientOwnerTurnsRemaining: state.layer.recipientOwnerTurnsRemaining,
      expiryClock: 'recipient_owner_turn_start' };
  }
  const shieldRemoved = state.remaining;
  if (Math.abs(unit.shield - shieldRemoved) > SHIELD_EPSILON) {
    const error = new Error(`${unit.id || 'unit'} Divine Barrier residual cannot be isolated at owner-turn start`);
    error.code = 'STRATEGY_DIVINE_BARRIER_OWNER_START_RESIDUAL_UNRESOLVED';
    error.unitId = unit.id;
    error.shield = unit.shield;
    error.divineBarrierRemaining = shieldRemoved;
    throw error;
  }
  unit.shield = 0;
  unit.divineBarrierLayer = null;
  return { expired: true, decremented: false, shieldRemoved, shieldAfter: unit.shield,
    applierId: state.applierId, recipientOwnerTurnsRemaining: 0,
    expiryClock: 'recipient_owner_turn_start' };
}

function assertNoActiveDivineBarrierShieldLayer(unit, source) {
  const state = validateDivineBarrierLayerState(unit);
  if (state && state.remaining > SHIELD_EPSILON) {
    const error = new Error(`${source} cannot add or replace a shield while a Divine Barrier layer is active; overlap is not capture-validated`);
    error.code = 'STRATEGY_DIVINE_BARRIER_SHIELD_OVERLAP_UNRESOLVED';
    error.unitId = unit.id;
    throw error;
  }
}

function validateRunicMomentumLayerState(unit, { allowAbsent = true } = {}) {
  if (!unit || typeof unit !== 'object') throw new TypeError('Runic Momentum layer state requires a combatant');
  const hasLayer = effectsHasOwnProperty(unit, 'runicMomentumLayer');
  if (!hasLayer) {
    if (allowAbsent) return null;
    const error = new Error(`${unit.id || 'unit'}.runicMomentumLayer must be explicitly null or a complete layer ledger`);
    error.code = 'STRATEGY_RUNIC_MOMENTUM_LAYER_STATE_REQUIRED'; error.unitId = unit.id; throw error;
  }
  const layer = unit.runicMomentumLayer;
  if (layer == null) return null;
  if (typeof layer !== 'object' || EFFECTS_ARRAY_IS_ARRAY(layer)
      || typeof layer.remaining !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.remaining) || layer.remaining <= 0
      || typeof layer.grantedTotal !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.grantedTotal) || layer.grantedTotal <= 0
      || layer.remaining - layer.grantedTotal > SHIELD_EPSILON
      || typeof layer.applierId !== 'string' || !layer.applierId.trim()
      || String(layer.applierId) !== String(unit.id)
      || layer.expiryClock !== 'unresolved_at_recipient_owner_turn_start') {
    const error = new Error(`${unit.id || 'unit'}.runicMomentumLayer requires positive remaining/grantedTotal, self applierId and explicit unresolved owner-turn expiry`);
    error.code = 'STRATEGY_RUNIC_MOMENTUM_LAYER_STATE_INVALID'; error.unitId = unit.id; error.layer = layer; throw error;
  }
  if (typeof unit.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
      || unit.shield + SHIELD_EPSILON < layer.remaining) {
    const error = new Error(`${unit.id || 'unit'} aggregate shield is below its Runic Momentum remaining amount`);
    error.code = 'STRATEGY_RUNIC_MOMENTUM_AGGREGATE_MISMATCH'; error.unitId = unit.id;
    error.shield = unit.shield; error.runicMomentumRemaining = layer.remaining; throw error;
  }
  return { layer, remaining: layer.remaining, grantedTotal: layer.grantedTotal,
    applierId: layer.applierId, expiryClock: layer.expiryClock };
}

function assertNoActiveRunicMomentumShieldLayer(unit, source = 'shield grant') {
  const state = validateRunicMomentumLayerState(unit);
  if (state && state.remaining > SHIELD_EPSILON) {
    const error = new Error(`${source} cannot overlap an active Runic Momentum shield; source interaction is unresolved`);
    error.code = 'STRATEGY_RUNIC_MOMENTUM_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = unit.id;
    error.runicMomentumRemaining = state.remaining; throw error;
  }
  return true;
}

function runicMomentumShieldAmount(targetDamageDealt) {
  if (!(targetDamageDealt >= 0) || !EFFECTS_NUMBER_IS_FINITE(targetDamageDealt)) {
    throw new TypeError('Runic Momentum requires finite nonnegative target HP damage');
  }
  return EFFECTS_MATH_MAX(1, jsRound(targetDamageDealt * 0.30));
}

function applyRunicMomentumShield(owner, targetDamageDealt, {
  applierId, fullRunicEnergyConsumed = false, connectedHit = false
} = {}) {
  if (!owner || typeof owner !== 'object' || EFFECTS_ARRAY_IS_ARRAY(owner)) {
    const error = new Error('Runic Momentum requires a living Magic Knight, explicit full Runic Energy consumption, a connected non-evaded hit, and self attribution');
    error.code = 'STRATEGY_RUNIC_MOMENTUM_OUTCOME_UNRESOLVED'; throw error;
  }
  const shieldLedger = validateCompleteShieldLedgerState(owner, { deferReviveOverlap: true });
  const snapshot = shieldLedger.sourceSnapshot;
  const identity = resolveShieldGrantIdentity(snapshot.id, applierId);
  if (resolveCombatClass(snapshot) !== 'Magic Knight'
      || snapshot.alive !== true || !(snapshot.hp > 0) || !EFFECTS_NUMBER_IS_FINITE(snapshot.hp)
      || !identity.isSelf || fullRunicEnergyConsumed !== true || connectedHit !== true) {
    const error = new Error('Runic Momentum requires a living Magic Knight, explicit full Runic Energy consumption, a connected non-evaded hit, and self attribution');
    error.code = 'STRATEGY_RUNIC_MOMENTUM_OUTCOME_UNRESOLVED'; throw error;
  }
  if (snapshot.runeboundSlashLayer !== null) {
    const error = new Error('Runic Momentum cannot overlap an active Runebound Slash layer');
    error.code = 'STRATEGY_RUNIC_MOMENTUM_SHIELD_OVERLAP_UNRESOLVED';
    error.unitId = snapshot.id; throw error;
  }
  if (!effectsHasOwnProperty(snapshot, 'shield')
      || typeof snapshot.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(snapshot.shield) || snapshot.shield !== 0
      || snapshot.runicMomentumLayer !== null || shieldLedger.aggregate !== 0
      || shieldLedger.trackedTotal > SHIELD_EPSILON || shieldLedger.genericRemaining > SHIELD_EPSILON
      || snapshot.oathShieldLayer !== null || snapshot.manaShieldLayer !== null
      || snapshot.divineBarrierLayer !== null || snapshot.runeboundSlashLayer !== null
      || snapshot.coGrantShieldBundle !== null || snapshot.radiantGuardShieldLayer !== null
      || snapshot.sacredOathShieldLayer !== null || snapshot.radiantGuardSacredOathBundle !== null
      || shieldLedger.reviveShieldAmount !== 0 || shieldLedger.reviveShieldTurns !== 0) {
    const error = new Error('Runic Momentum shield grant requires zero pre-existing aggregate shield and no other active shield source');
    error.code = 'STRATEGY_RUNIC_MOMENTUM_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = snapshot.id;
    throw error;
  }
  const amount = runicMomentumShieldAmount(targetDamageDealt);
  const layer = { remaining: amount, grantedTotal: amount, applierId: identity.applierId,
    expiryClock: 'unresolved_at_recipient_owner_turn_start' };
  assertShieldGrantWriteDestinations(owner, ['shield', 'runicMomentumLayer'], shieldLedger);
  owner.shield = amount;
  owner.runicMomentumLayer = layer;
  return { status: 'granted', shieldAdded: amount, shieldAfter: amount,
    targetDamageDealt, rate: 0.30, minimumOne: true,
    expiryClock: 'unresolved_at_recipient_owner_turn_start', layer: { ...layer } };
}

function validateRuneboundSlashLayerState(unit, { allowAbsent = true } = {}) {
  if (!unit || typeof unit !== 'object') throw new TypeError('Runebound Slash layer state requires a combatant');
  const hasLayer = effectsHasOwnProperty(unit, 'runeboundSlashLayer');
  if (!hasLayer) {
    if (allowAbsent) return null;
    const error = new Error(`${unit.id || 'unit'}.runeboundSlashLayer must be explicitly null or a complete layer ledger`);
    error.code = 'STRATEGY_RUNEBOUND_SLASH_LAYER_STATE_REQUIRED'; error.unitId = unit.id; throw error;
  }
  const layer = unit.runeboundSlashLayer;
  if (layer == null) return null;
  if (typeof layer !== 'object' || EFFECTS_ARRAY_IS_ARRAY(layer)
      || typeof layer.remaining !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.remaining) || layer.remaining <= 0
      || typeof layer.grantedTotal !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.grantedTotal) || layer.grantedTotal <= 0
      || layer.remaining - layer.grantedTotal > SHIELD_EPSILON
      || typeof layer.applierId !== 'string' || !layer.applierId.trim()
      || String(layer.applierId) !== String(unit.id)
      || layer.expiryClock !== 'unresolved_at_recipient_owner_turn_start') {
    const error = new Error(`${unit.id || 'unit'}.runeboundSlashLayer requires positive remaining/grantedTotal, self applierId and explicit unresolved owner-turn expiry`);
    error.code = 'STRATEGY_RUNEBOUND_SLASH_LAYER_STATE_INVALID'; error.unitId = unit.id; error.layer = layer; throw error;
  }
  if (typeof unit.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
      || unit.shield + SHIELD_EPSILON < layer.remaining) {
    const error = new Error(`${unit.id || 'unit'} aggregate shield is below its Runebound Slash remaining amount`);
    error.code = 'STRATEGY_RUNEBOUND_SLASH_AGGREGATE_MISMATCH'; error.unitId = unit.id;
    error.shield = unit.shield; error.runeboundSlashRemaining = layer.remaining; throw error;
  }
  return { layer, remaining: layer.remaining, grantedTotal: layer.grantedTotal,
    applierId: layer.applierId, expiryClock: layer.expiryClock };
}

function assertNoActiveRuneboundSlashShieldLayer(unit, source = 'shield grant') {
  const state = validateRuneboundSlashLayerState(unit);
  if (state && state.remaining > SHIELD_EPSILON) {
    const error = new Error(`${source} cannot overlap an active Runebound Slash shield; source interaction is unresolved`);
    error.code = 'STRATEGY_RUNEBOUND_SLASH_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = unit.id;
    error.runeboundSlashRemaining = state.remaining; throw error;
  }
  return true;
}

function runeboundSlashShieldAmount(targetDamageDealt) {
  if (!(targetDamageDealt >= 0) || !EFFECTS_NUMBER_IS_FINITE(targetDamageDealt)) {
    throw new TypeError('Runebound Slash requires finite nonnegative target HP damage');
  }
  return EFFECTS_MATH_MAX(1, jsRound(targetDamageDealt * 0.25));
}

function assertRuneboundSlashGrantReady(owner, validatedState = null) {
  if (!owner || typeof owner !== 'object' || EFFECTS_ARRAY_IS_ARRAY(owner)) {
    const error = new Error('Runebound Slash shield grant requires zero pre-existing aggregate shield');
    error.code = 'STRATEGY_RUNEBOUND_SLASH_PREEXISTING_SHIELD_UNRESOLVED';
    throw error;
  }
  const shieldLedger = validatedState || validateCompleteShieldLedgerState(owner, { deferReviveOverlap: true });
  const snapshot = shieldLedger.sourceSnapshot;
  if (shieldLedger.reviveShieldAmount > SHIELD_EPSILON) {
    const error = new Error('Runebound Slash shield grant cannot overlap a positive Revive shield amount');
    error.code = 'STRATEGY_RUNEBOUND_SLASH_SHIELD_OVERLAP_UNRESOLVED';
    error.unitId = snapshot.id;
    error.layers = ['runebound_slash', 'revive'];
    throw error;
  }
  if (!effectsHasOwnProperty(snapshot, 'shield') || shieldLedger.aggregate !== 0) {
    const error = new Error('Runebound Slash shield grant requires zero pre-existing aggregate shield');
    error.code = 'STRATEGY_RUNEBOUND_SLASH_PREEXISTING_SHIELD_UNRESOLVED';
    error.unitId = snapshot.id; throw error;
  }
  const occupied = shieldLedger.activeLayers
    .filter(layer => layer.key !== 'runebound_slash')
    .map(layer => layer.key);
  if (snapshot.runeboundSlashLayer !== null || occupied.length || shieldLedger.genericRemaining > SHIELD_EPSILON) {
    const error = new Error('Runebound Slash shield grant requires no other active source-owned shield');
    error.code = 'STRATEGY_RUNEBOUND_SLASH_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = snapshot.id;
    error.layers = ['runebound_slash', ...occupied]; throw error;
  }
  return true;
}

function applyRuneboundSlashShield(owner, targetDamageDealt, {
  applierId, connectedHit = false
} = {}) {
  if (!owner || typeof owner !== 'object' || EFFECTS_ARRAY_IS_ARRAY(owner)) {
    const error = new Error('Runebound Slash requires a living Magic Knight, connected non-evaded hit and self attribution');
    error.code = 'STRATEGY_RUNEBOUND_SLASH_OUTCOME_UNRESOLVED'; throw error;
  }
  const shieldLedger = validateCompleteShieldLedgerState(owner, { deferReviveOverlap: true });
  const snapshot = shieldLedger.sourceSnapshot;
  const identity = resolveShieldGrantIdentity(snapshot.id, applierId);
  if (resolveCombatClass(snapshot) !== 'Magic Knight'
      || snapshot.alive !== true || !(snapshot.hp > 0) || !EFFECTS_NUMBER_IS_FINITE(snapshot.hp)
      || !identity.isSelf || connectedHit !== true) {
    const error = new Error('Runebound Slash requires a living Magic Knight, connected non-evaded hit and self attribution');
    error.code = 'STRATEGY_RUNEBOUND_SLASH_OUTCOME_UNRESOLVED'; throw error;
  }
  assertRuneboundSlashGrantReady(owner, shieldLedger);
  const amount = runeboundSlashShieldAmount(targetDamageDealt);
  const layer = { remaining: amount, grantedTotal: amount, applierId: identity.applierId,
    expiryClock: 'unresolved_at_recipient_owner_turn_start' };
  assertShieldGrantWriteDestinations(owner, ['shield', 'runeboundSlashLayer'], shieldLedger);
  owner.shield = amount;
  owner.runeboundSlashLayer = layer;
  return { status: 'granted', shieldAdded: amount, shieldAfter: amount, targetDamageDealt,
    rate: 0.25, minimumOne: true, expiryClock: 'unresolved_at_recipient_owner_turn_start',
    layer: { ...layer } };
}

function assertNoActiveRunicSkillShieldCoGrantBundle(unit, source = 'shield grant') {
  const ledger = inspectShieldLedger(unit);
  const bundle = ledger.layers.find(layer => layer.key === 'runic_skill_cogrant_bundle' && layer.remaining > SHIELD_EPSILON);
  if (bundle) {
    const error = new Error(`${source} cannot overlap an active Runic/skill co-grant shield bundle; component allocation and expiry are unresolved`);
    error.code = 'STRATEGY_SHIELD_COGRANT_OVERLAP_UNRESOLVED'; error.unitId = unit.id;
    error.remaining = bundle.remaining; error.kind = bundle.kind; throw error;
  }
  return true;
}

function runicSkillCoGrantSpec(skillName) {
  if (skillName === 'Eclipse Sever') return { kind: 'runic_eclipse_sever', skillSource: 'eclipse_sever', skillRate: 0.30 };
  if (skillName === 'Runebound Slash') return { kind: 'runic_runebound_slash', skillSource: 'runebound_slash', skillRate: 0.25 };
  return null;
}

function applyRunicSkillShieldCoGrantBundle(owner, targetDamageDealt, {
  skillName, applierId, fullRunicEnergyConsumed = false, connectedHit = false
} = {}) {
  if (!owner || typeof owner !== 'object' || EFFECTS_ARRAY_IS_ARRAY(owner)) {
    const error = new Error('Runic skill co-grant requires a living Magic Knight, a supported skill, full Runic Energy consumption, a connected non-evaded hit and self attribution');
    error.code = 'STRATEGY_RUNIC_SKILL_COGRANT_OUTCOME_UNRESOLVED'; throw error;
  }
  const existing = validateCompleteShieldLedgerState(owner);
  const snapshot = existing.sourceSnapshot;
  const spec = runicSkillCoGrantSpec(skillName);
  const identity = resolveShieldGrantIdentity(snapshot.id, applierId);
  if (!spec || resolveCombatClass(snapshot) !== 'Magic Knight'
      || snapshot.alive !== true || !(snapshot.hp > 0) || !EFFECTS_NUMBER_IS_FINITE(snapshot.hp)
      || !identity.isSelf || fullRunicEnergyConsumed !== true || connectedHit !== true
      || !(targetDamageDealt >= 0) || !EFFECTS_NUMBER_IS_FINITE(targetDamageDealt)) {
    const error = new Error('Runic skill co-grant requires a living Magic Knight, a supported skill, full Runic Energy consumption, a connected non-evaded hit and self attribution');
    error.code = 'STRATEGY_RUNIC_SKILL_COGRANT_OUTCOME_UNRESOLVED'; throw error;
  }
  if (!effectsHasOwnProperty(snapshot, 'coGrantShieldBundle')) {
    const error = new Error(`${snapshot.id}.coGrantShieldBundle must be explicitly null or a complete composite shield ledger`);
    error.code = 'STRATEGY_SHIELD_COGRANT_BUNDLE_STATE_REQUIRED'; error.unitId = snapshot.id; throw error;
  }
  if (snapshot.shield !== 0 || existing.trackedTotal > SHIELD_EPSILON
      || existing.genericRemaining > SHIELD_EPSILON || snapshot.coGrantShieldBundle !== null) {
    const error = new Error('Runic skill co-grant requires zero pre-existing aggregate shield and no other active shield source');
    error.code = 'STRATEGY_SHIELD_COGRANT_PREEXISTING_SHIELD_UNRESOLVED'; error.unitId = snapshot.id;
    error.layers = existing.activeLayers.map(layer => layer.key); throw error;
  }
  const runicAmount = EFFECTS_MATH_MAX(1, jsRound(targetDamageDealt * 0.30));
  const skillAmount = EFFECTS_MATH_MAX(1, jsRound(targetDamageDealt * spec.skillRate));
  const total = runicAmount + skillAmount;
  const components = [
    { source: 'runic_momentum', rate: 0.30, granted: runicAmount },
    { source: spec.skillSource, rate: spec.skillRate, granted: skillAmount }
  ];
  const bundle = {
    kind: spec.kind, remaining: total, grantedTotal: total, applierId: identity.applierId,
    components, componentAllocation: 'unresolved',
    expiryClock: 'unresolved_at_recipient_owner_turn_start'
  };
  // A composite grant updates two coupled destinations. Validate both
  // before the aggregate write so a rejected source-layer destination cannot
  // leave the owner with a shield that has no matching source ledger.
  assertShieldGrantWriteDestinations(owner, ['shield', 'coGrantShieldBundle'], existing);
  owner.shield = total;
  owner.coGrantShieldBundle = bundle;
  return {
    status: 'granted_as_composite_bundle', skillName, targetDamageDealt,
    shieldAdded: total, shieldAfter: total, rateTotal: 0.30 + spec.skillRate,
    minimumOnePerComponent: true, componentAllocation: 'unresolved',
    expiryClock: 'unresolved_at_recipient_owner_turn_start',
    bundle: { ...bundle, components: components.map(component => ({ ...component })) }
  };
}

function validateRunicSkillCoGrantBundleState(unit, { allowAbsent = true } = {}) {
  if (!unit || typeof unit !== 'object') throw new TypeError('Co-grant shield state requires a combatant');
  const hasBundle = effectsHasOwnProperty(unit, 'coGrantShieldBundle');
  if (!hasBundle && !allowAbsent) {
    const error = new Error(`${unit.id || 'unit'}.coGrantShieldBundle must be explicit`);
    error.code = 'STRATEGY_SHIELD_COGRANT_BUNDLE_STATE_REQUIRED'; error.unitId = unit.id; throw error;
  }
  const ledger = inspectShieldLedger(unit);
  const layer = ledger.layers.find(item => item.key === 'runic_skill_cogrant_bundle');
  return layer ? { layer: unit.coGrantShieldBundle, remaining: layer.remaining,
    grantedTotal: layer.grantedTotal, kind: layer.kind, expiryClock: layer.expiryClock } : null;
}

function validateRadiantGuardShieldLayerState(unit, { allowAbsent = true } = {}) {
  if (!unit || typeof unit !== 'object') throw new TypeError('Radiant Guard shield state requires a combatant');
  if (!effectsHasOwnProperty(unit, 'radiantGuardShieldLayer')) {
    if (allowAbsent) return null;
    const error = new Error(`${unit.id || 'unit'}.radiantGuardShieldLayer must be explicitly null or a complete layer ledger`);
    error.code = 'STRATEGY_RADIANT_GUARD_SHIELD_LAYER_STATE_REQUIRED'; error.unitId = unit.id; throw error;
  }
  const layer = unit.radiantGuardShieldLayer;
  if (layer == null) return null;
  if (typeof layer !== 'object' || EFFECTS_ARRAY_IS_ARRAY(layer)
      || typeof layer.remaining !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.remaining) || layer.remaining <= 0
      || typeof layer.grantedTotal !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.grantedTotal) || layer.grantedTotal <= 0
      || layer.remaining - layer.grantedTotal > SHIELD_EPSILON
      || layer.rate !== 0.12 || typeof layer.applierId !== 'string'
      || String(layer.applierId) !== String(unit.id)
      || !['unresolved_at_recipient_owner_turn_start', 'recipient_owner_turn_start'].includes(layer.expiryClock)
      || !(unit.maxHP > 0) || !EFFECTS_NUMBER_IS_FINITE(unit.maxHP)
      || layer.grantedTotal !== jsRound(unit.maxHP * 0.12)) {
    const error = new Error(`${unit.id || 'unit'}.radiantGuardShieldLayer requires the exact 12% max-HP grant, self attribution and a recognized owner-turn expiry clock`);
    error.code = 'STRATEGY_RADIANT_GUARD_SHIELD_LAYER_STATE_INVALID'; error.unitId = unit.id; error.layer = layer; throw error;
  }
  if (typeof unit.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
      || unit.shield + SHIELD_EPSILON < layer.remaining) {
    const error = new Error(`${unit.id || 'unit'} aggregate shield is below its Radiant Guard remaining amount`);
    error.code = 'STRATEGY_RADIANT_GUARD_SHIELD_AGGREGATE_MISMATCH'; error.unitId = unit.id;
    error.shield = unit.shield; error.radiantGuardRemaining = layer.remaining; throw error;
  }
  return { layer, remaining: layer.remaining, grantedTotal: layer.grantedTotal,
    applierId: layer.applierId, rate: layer.rate, expiryClock: layer.expiryClock };
}

function validateSacredOathShieldLayerState(unit, { allowAbsent = true } = {}) {
  if (!unit || typeof unit !== 'object') throw new TypeError('Sacred Oath shield state requires a combatant');
  if (!effectsHasOwnProperty(unit, 'sacredOathShieldLayer')) {
    if (allowAbsent) return null;
    const error = new Error(`${unit.id || 'unit'}.sacredOathShieldLayer must be explicitly null or a complete layer ledger`);
    error.code = 'STRATEGY_SACRED_OATH_SHIELD_LAYER_STATE_REQUIRED'; error.unitId = unit.id; throw error;
  }
  const layer = unit.sacredOathShieldLayer;
  if (layer == null) return null;
  if (typeof layer !== 'object' || EFFECTS_ARRAY_IS_ARRAY(layer)
      || typeof layer.remaining !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.remaining) || layer.remaining <= 0
      || typeof layer.grantedTotal !== 'number' || !EFFECTS_NUMBER_IS_FINITE(layer.grantedTotal) || layer.grantedTotal <= 0
      || layer.remaining - layer.grantedTotal > SHIELD_EPSILON
      || layer.rate !== 0.18 || typeof layer.applierId !== 'string'
      || String(layer.applierId) !== String(unit.id)
      || layer.recipientOwnerTurnsRemaining !== 1
      || layer.expiryClock !== 'recipient_owner_turn_start'
      || !(unit.maxHP > 0) || !EFFECTS_NUMBER_IS_FINITE(unit.maxHP)
      || layer.grantedTotal !== jsRound(unit.maxHP * 0.18)) {
    const error = new Error(`${unit.id || 'unit'}.sacredOathShieldLayer requires the exact 18% max-HP self grant and one recipient-owner-turn expiry`);
    error.code = 'STRATEGY_SACRED_OATH_SHIELD_LAYER_STATE_INVALID'; error.unitId = unit.id; error.layer = layer; throw error;
  }
  if (typeof unit.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
      || unit.shield + SHIELD_EPSILON < layer.remaining) {
    const error = new Error(`${unit.id || 'unit'} aggregate shield is below its Sacred Oath remaining amount`);
    error.code = 'STRATEGY_SACRED_OATH_SHIELD_AGGREGATE_MISMATCH'; error.unitId = unit.id;
    error.shield = unit.shield; error.sacredOathRemaining = layer.remaining; throw error;
  }
  return { layer, remaining: layer.remaining, grantedTotal: layer.grantedTotal,
    applierId: layer.applierId, rate: layer.rate,
    recipientOwnerTurnsRemaining: layer.recipientOwnerTurnsRemaining, expiryClock: layer.expiryClock };
}

function validateRadiantGuardSacredOathBundleState(unit, { allowAbsent = true } = {}) {
  if (!unit || typeof unit !== 'object') throw new TypeError('Radiant Guard/Sacred Oath composite requires a combatant');
  if (!effectsHasOwnProperty(unit, 'radiantGuardSacredOathBundle')) {
    if (allowAbsent) return null;
    const error = new Error(`${unit.id || 'unit'}.radiantGuardSacredOathBundle must be explicit`);
    error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_BUNDLE_STATE_REQUIRED'; error.unitId = unit.id; throw error;
  }
  const bundle = unit.radiantGuardSacredOathBundle;
  if (bundle == null) return null;
  const ledger = inspectShieldLedger(unit);
  const layer = ledger.layers.find(item => item.key === 'radiant_guard_sacred_oath_bundle');
  if (!layer || !EFFECTS_ARRAY_IS_ARRAY(bundle.components) || bundle.components.length !== 2
      || bundle.components[0].granted !== jsRound(unit.maxHP * 0.12)
      || bundle.components[1].granted !== jsRound(unit.maxHP * 0.18)
      || bundle.grantedTotal !== jsRound(unit.maxHP * 0.12) + jsRound(unit.maxHP * 0.18)
      || unit.radiantGuardShieldLayer !== null || unit.sacredOathShieldLayer !== null) {
    const error = new Error(`${unit.id || 'unit'} Radiant Guard/Sacred Oath bundle must reconcile both exact max-HP components as one opaque source`);
    error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_BUNDLE_INVALID'; error.unitId = unit.id;
    error.bundle = bundle; throw error;
  }
  return { layer: bundle, remaining: bundle.remaining, grantedTotal: bundle.grantedTotal,
    applierId: bundle.applierId, expiryClock: bundle.expiryClock,
    componentAllocation: bundle.componentAllocation };
}

function assertSupportShieldGrantReady(owner, source = 'Support shield') {
  if (!owner || typeof owner !== 'object' || owner.alive !== true
      || !(owner.hp > 0) || !EFFECTS_NUMBER_IS_FINITE(owner.hp)
      || !(owner.maxHP > 0) || !EFFECTS_NUMBER_IS_FINITE(owner.maxHP)
      || typeof owner.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(owner.shield) || owner.shield !== 0) {
    const error = new Error(`${source} requires a living self-recipient with zero pre-existing aggregate shield`);
    error.code = 'STRATEGY_SUPPORT_SHIELD_PREEXISTING_UNRESOLVED'; error.unitId = owner?.id; throw error;
  }
  validateOathShieldLayerState(owner); validateManaShieldLayerState(owner);
  validateDivineBarrierLayerState(owner); validateRunicMomentumLayerState(owner);
  validateRuneboundSlashLayerState(owner); validateRunicSkillCoGrantBundleState(owner);
  validateRadiantGuardShieldLayerState(owner); validateSacredOathShieldLayerState(owner);
  validateRadiantGuardSacredOathBundleState(owner);
  const ledger = inspectShieldLedger(owner);
  if (ledger.trackedTotal > SHIELD_EPSILON || ledger.genericRemaining > SHIELD_EPSILON
      || Number(owner.reviveShieldAmount || 0) > SHIELD_EPSILON
      || Number(owner.reviveShieldTurns || 0) > 0) {
    const error = new Error(`${source} cannot overlap any pre-existing tracked, generic, or Revive shield source`);
    error.code = 'STRATEGY_SUPPORT_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = owner.id;
    error.layers = ledger.activeLayers.map(layer => layer.key); throw error;
  }
  return true;
}

function radiantGuardShieldAmount(maxHP) {
  if (!(maxHP > 0) || !EFFECTS_NUMBER_IS_FINITE(maxHP)) throw new TypeError('Radiant Guard requires positive finite maxHP');
  return jsRound(maxHP * 0.12);
}
function sacredOathShieldAmount(maxHP) {
  if (!(maxHP > 0) || !EFFECTS_NUMBER_IS_FINITE(maxHP)) throw new TypeError('Sacred Oath requires positive finite maxHP');
  return jsRound(maxHP * 0.18);
}

function applyRadiantGuardShield(owner, { applierId, connectedHit = false } = {}) {
  if (!owner || typeof owner !== 'object') {
    const error = new Error('Radiant Guard shield requires a living Paladin, connected non-evaded hit, and self attribution');
    error.code = 'STRATEGY_RADIANT_GUARD_SHIELD_OUTCOME_UNRESOLVED'; throw error;
  }
  const shieldLedger = validateCompleteShieldLedgerState(owner, { verifyIdentityStability: true });
  const snapshot = shieldLedger.sourceSnapshot;
  const identity = resolveShieldGrantIdentity(snapshot.id, applierId);
  if (resolveCombatClass(snapshot) !== 'Paladin'
      || snapshot.alive !== true || !(snapshot.hp > 0) || !EFFECTS_NUMBER_IS_FINITE(snapshot.hp)
      || !identity.isSelf || connectedHit !== true) {
    const error = new Error('Radiant Guard shield requires a living Paladin, connected non-evaded hit, and self attribution');
    error.code = 'STRATEGY_RADIANT_GUARD_SHIELD_OUTCOME_UNRESOLVED'; throw error;
  }
  assertSupportShieldGrantReady(snapshot, 'Radiant Guard');
  const amount = radiantGuardShieldAmount(snapshot.maxHP);
  if (!(amount > 0) || !EFFECTS_NUMBER_IS_INTEGER(amount)) {
    const error = new RangeError('Radiant Guard 12% max-HP shield does not produce a positive integer grant');
    error.code = 'STRATEGY_RADIANT_GUARD_SHIELD_AMOUNT_UNRESOLVED'; error.amount = amount; throw error;
  }
  assertShieldGrantWriteDestinations(owner, ['shield', 'radiantGuardShieldLayer'], shieldLedger);
  owner.shield = amount;
  owner.radiantGuardShieldLayer = { remaining: amount, grantedTotal: amount, rate: 0.12,
    applierId: identity.applierId, expiryClock: 'recipient_owner_turn_start' };
  inspectShieldLedger(owner);
  return { status: 'granted', shieldAdded: amount, shieldAfter: owner.shield,
    recipientId: identity.recipientId, rate: 0.12, base: snapshot.maxHP,
    expiryClock: 'recipient_owner_turn_start', layer: { ...owner.radiantGuardShieldLayer } };
}
function expireRadiantGuardShieldAtOwnerTurnStart(unit) {
  const state = validateRadiantGuardShieldLayerState(unit, { allowAbsent: false });
  if (!state) return { expired: false, shieldRemoved: 0, shieldAfter: Number(unit.shield) || 0 };

  const ledger = inspectShieldLedger(unit);
  const otherActive = ledger.activeLayers.filter(layer => layer.key !== 'radiant_guard');
  if (otherActive.length || ledger.genericRemaining > SHIELD_EPSILON
      || Math.abs(ledger.aggregate - ledger.trackedTotal) > SHIELD_EPSILON
      || Math.abs(unit.shield - state.remaining) > SHIELD_EPSILON
      || Number(unit.reviveShieldAmount || 0) > SHIELD_EPSILON
      || Number(unit.reviveShieldTurns || 0) > 0) {
    const error = new Error(`${unit.id || 'unit'} Radiant Guard residual cannot be isolated at recipient owner-turn start`);
    error.code = 'STRATEGY_RADIANT_GUARD_OWNER_START_RESIDUAL_UNRESOLVED';
    error.unitId = unit.id;
    error.shield = unit.shield;
    error.radiantGuardRemaining = state.remaining;
    error.otherLayers = otherActive.map(layer => layer.key);
    error.genericRemaining = ledger.genericRemaining;
    error.reviveShieldAmount = Number(unit.reviveShieldAmount || 0);
    error.reviveShieldTurns = Number(unit.reviveShieldTurns || 0);
    throw error;
  }

  const shieldRemoved = state.remaining;
  unit.shield = 0;
  unit.radiantGuardShieldLayer = null;
  return { expired: true, shieldRemoved, shieldAfter: 0, applierId: state.applierId,
    expiryClock: 'recipient_owner_turn_start' };
}

function applySacredOathShield(owner, { applierId, connectedHit = false } = {}) {
  if (!owner || typeof owner !== 'object') {
    const error = new Error('Sacred Oath shield requires a living Paladin, connected non-evaded hit, and explicit self attribution');
    error.code = 'STRATEGY_SACRED_OATH_SHIELD_OUTCOME_UNRESOLVED'; throw error;
  }
  const shieldLedger = validateCompleteShieldLedgerState(owner, { verifyIdentityStability: true });
  const snapshot = shieldLedger.sourceSnapshot;
  const identity = resolveShieldGrantIdentity(snapshot.id, applierId);
  if (resolveCombatClass(snapshot) !== 'Paladin'
      || snapshot.alive !== true || !(snapshot.hp > 0) || !EFFECTS_NUMBER_IS_FINITE(snapshot.hp)
      || !identity.isSelf || connectedHit !== true) {
    const error = new Error('Sacred Oath shield requires a living Paladin, connected non-evaded hit, and explicit self attribution');
    error.code = 'STRATEGY_SACRED_OATH_SHIELD_OUTCOME_UNRESOLVED'; throw error;
  }
  assertSupportShieldGrantReady(snapshot, 'Sacred Oath');
  const amount = sacredOathShieldAmount(snapshot.maxHP);
  if (!(amount > 0) || !EFFECTS_NUMBER_IS_INTEGER(amount)) {
    const error = new RangeError('Sacred Oath 18% max-HP shield does not produce a positive integer grant');
    error.code = 'STRATEGY_SACRED_OATH_SHIELD_AMOUNT_UNRESOLVED'; error.amount = amount; throw error;
  }
  assertShieldGrantWriteDestinations(owner, ['shield', 'sacredOathShieldLayer'], shieldLedger);
  owner.shield = amount;
  owner.sacredOathShieldLayer = { remaining: amount, grantedTotal: amount, rate: 0.18,
    applierId: identity.applierId, recipientOwnerTurnsRemaining: 1,
    expiryClock: 'recipient_owner_turn_start' };
  inspectShieldLedger(owner);
  return { status: 'granted', shieldAdded: amount, shieldAfter: owner.shield,
    recipientId: identity.recipientId, rate: 0.18, base: snapshot.maxHP,
    recipientOwnerTurnsRemaining: 1, expiryClock: 'recipient_owner_turn_start',
    layer: { ...owner.sacredOathShieldLayer } };
}
function applyRadiantGuardSacredOathBundle(owner, { applierId, connectedHit = false } = {}) {
  if (!owner || typeof owner !== 'object') {
    const error = new Error('Radiant Guard/Sacred Oath composite requires a living Paladin, connected hit, and self attribution');
    error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_OUTCOME_UNRESOLVED'; throw error;
  }
  const shieldLedger = validateCompleteShieldLedgerState(owner, { verifyIdentityStability: true });
  const snapshot = shieldLedger.sourceSnapshot;
  const identity = resolveShieldGrantIdentity(snapshot.id, applierId);
  if (resolveCombatClass(snapshot) !== 'Paladin'
      || snapshot.alive !== true || !(snapshot.hp > 0) || !EFFECTS_NUMBER_IS_FINITE(snapshot.hp)
      || !identity.isSelf || connectedHit !== true) {
    const error = new Error('Radiant Guard/Sacred Oath composite requires a living Paladin, connected hit, and self attribution');
    error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_OUTCOME_UNRESOLVED'; throw error;
  }
  assertSupportShieldGrantReady(snapshot, 'Radiant Guard/Sacred Oath');
  const radiant = radiantGuardShieldAmount(snapshot.maxHP);
  const sacred = sacredOathShieldAmount(snapshot.maxHP);
  if (!(radiant > 0 && sacred > 0) || !EFFECTS_NUMBER_IS_INTEGER(radiant) || !EFFECTS_NUMBER_IS_INTEGER(sacred)) {
    const error = new RangeError('Radiant Guard/Sacred Oath components must each produce a positive integer grant');
    error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_AMOUNT_UNRESOLVED'; throw error;
  }
  const components = [
    { source: 'radiant_guard', rate: 0.12, granted: radiant },
    { source: 'sacred_oath', rate: 0.18, granted: sacred }
  ];
  const amount = radiant + sacred;
  assertShieldGrantWriteDestinations(owner, ['shield', 'radiantGuardSacredOathBundle'], shieldLedger);
  owner.shield = amount;
  owner.radiantGuardSacredOathBundle = { remaining: amount, grantedTotal: amount,
    applierId: identity.applierId, components, componentAllocation: 'unresolved',
    expiryClock: 'recipient_owner_turn_start' };
  inspectShieldLedger(owner);
  return { status: 'granted_as_composite_bundle', shieldAdded: amount, shieldAfter: owner.shield,
    recipientId: identity.recipientId, components, componentAllocation: 'unresolved',
    expiryClock: 'recipient_owner_turn_start',
    bundle: { ...owner.radiantGuardSacredOathBundle, components: components.map(component => ({ ...component })) } };
}
function expireSacredOathAtOwnerTurnStart(unit) {
  const state = validateSacredOathShieldLayerState(unit, { allowAbsent: false });
  if (!state) return { expired: false, shieldRemoved: 0, shieldAfter: Number(unit.shield) || 0 };
  if (Math.abs(unit.shield - state.remaining) > SHIELD_EPSILON) {
    const error = new Error(`${unit.id || 'unit'} Sacred Oath residual cannot be isolated at recipient owner-turn start`);
    error.code = 'STRATEGY_SACRED_OATH_OWNER_START_RESIDUAL_UNRESOLVED'; error.unitId = unit.id;
    error.shield = unit.shield; error.sacredOathRemaining = state.remaining; throw error;
  }
  const removed = state.remaining;
  unit.shield = 0;
  unit.sacredOathShieldLayer = null;
  return { expired: true, shieldRemoved: removed, shieldAfter: 0,
    applierId: state.applierId, expiryClock: 'recipient_owner_turn_start' };
}

function expireRadiantGuardSacredOathBundleAtOwnerTurnStart(unit) {
  const state = validateRadiantGuardSacredOathBundleState(unit, { allowAbsent: false });
  if (!state) return { expired: false, shieldRemoved: 0, shieldAfter: Number(unit.shield) || 0 };

  const ledger = inspectShieldLedger(unit);
  const otherActive = ledger.activeLayers.filter(layer => layer.key !== 'radiant_guard_sacred_oath_bundle');
  const unsupported = otherActive.filter(layer => layer.key !== 'oathshield');
  if (unsupported.length || ledger.genericRemaining > SHIELD_EPSILON
      || Math.abs(ledger.aggregate - ledger.trackedTotal) > SHIELD_EPSILON) {
    const error = new Error(`${unit.id || 'unit'} Radiant Guard/Sacred Oath composite cannot be isolated from unsupported shield sources at owner-turn start`);
    error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_OWNER_START_OVERLAP_UNRESOLVED';
    error.unitId = unit.id;
    error.layers = otherActive.map(layer => layer.key);
    error.genericRemaining = ledger.genericRemaining;
    error.aggregateShield = ledger.aggregate;
    error.trackedShield = ledger.trackedTotal;
    throw error;
  }

  // Research.95 supports preservation of a separately tracked Oathshield after
  // the opaque 12%+18% composite expires. Do not split the composite into its
  // components and do not assign absorption to either component.
  const oath = otherActive.find(layer => layer.key === 'oathshield');
  const otherTracked = oath ? oath.remaining : 0;
  if (Math.abs(unit.shield - (state.remaining + otherTracked)) > SHIELD_EPSILON) {
    const error = new Error(`${unit.id || 'unit'} composite residual does not equal the aggregate shield after separately tracked Oathshield`);
    error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_OWNER_START_RESIDUAL_UNRESOLVED';
    error.unitId = unit.id;
    error.shield = unit.shield;
    error.compositeRemaining = state.remaining;
    error.otherTrackedShield = otherTracked;
    throw error;
  }

  const shieldRemoved = state.remaining;
  const shieldAfter = unit.shield - shieldRemoved;
  if (shieldAfter < -SHIELD_EPSILON || (oath && Math.abs(shieldAfter - oath.remaining) > SHIELD_EPSILON)) {
    const error = new Error(`${unit.id || 'unit'} composite expiry would not preserve the independent Oathshield balance`);
    error.code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_OWNER_START_RESIDUAL_UNRESOLVED';
    error.unitId = unit.id;
    error.shieldAfter = shieldAfter;
    error.oathShieldRemaining = oath ? oath.remaining : 0;
    throw error;
  }

  unit.shield = EFFECTS_MATH_MAX(0, shieldAfter);
  unit.radiantGuardSacredOathBundle = null;
  return {
    expired: true,
    shieldRemoved,
    shieldAfter: unit.shield,
    applierId: state.applierId,
    preservedLayers: oath ? [{ key: 'oathshield', remaining: oath.remaining }] : [],
    expiryClock: 'recipient_owner_turn_start'
  };
}

const SHIELD_DAMAGE_LAYER_PROPERTIES = EFFECTS_OBJECT_FREEZE({
  oathshield: 'oathShieldLayer',
  mana_shield: 'manaShieldLayer',
  divine_barrier: 'divineBarrierLayer',
  runic_momentum: 'runicMomentumLayer',
  runebound_slash: 'runeboundSlashLayer',
  runic_skill_cogrant_bundle: 'coGrantShieldBundle',
  radiant_guard: 'radiantGuardShieldLayer',
  sacred_oath: 'sacredOathShieldLayer',
  radiant_guard_sacred_oath_bundle: 'radiantGuardSacredOathBundle'
});
const SHIELD_DAMAGE_CLEAR_ON_EMPTY = (() => {
  const values = new EFFECTS_SET_CONSTRUCTOR();
  effectsSetAdd(values, 'divine_barrier');
  effectsSetAdd(values, 'runic_momentum');
  effectsSetAdd(values, 'runebound_slash');
  effectsSetAdd(values, 'runic_skill_cogrant_bundle');
  effectsSetAdd(values, 'radiant_guard');
  effectsSetAdd(values, 'sacred_oath');
  effectsSetAdd(values, 'radiant_guard_sacred_oath_bundle');
  return values;
})();

function shieldDamageReadCapturedValue(descriptor, field, unitId) {
  if (!descriptor) return { present: false, value: undefined };
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'Shield damage snapshot requires an own data property: ' + field);
    error.code = 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID';
    error.unitId = unitId;
    error.field = field;
    error.reason = 'own_accessor';
    throw error;
  }
  return { present: true, value: descriptor.value };
}

function createShieldDamageValidationSnapshot(snapshot) {
  const source = snapshot.sourceReferences;
  const rootDescriptors = source.rootDescriptors;
  const validation = EFFECTS_OBJECT_CREATE(null);
  const id = shieldDamageReadCapturedValue(rootDescriptors.id, 'id', snapshot.unitId);
  if (id.present) validation.id = id.value;
  const shield = shieldDamageReadCapturedValue(rootDescriptors.shield, 'shield', snapshot.unitId);
  if (shield.present) validation.shield = shield.value;

  const rootLayerProperties = [
    'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
    'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
    'radiantGuardShieldLayer', 'sacredOathShieldLayer',
    'radiantGuardSacredOathBundle'
  ];
  for (let index = 0; index < rootLayerProperties.length; index += 1) {
    const property = rootLayerProperties[index];
    if (rootDescriptors[property]) validation[property] = null;
  }
  for (let index = 0; index < snapshot.layers.length; index += 1) {
    const layer = snapshot.layers[index];
    const property = SHIELD_DAMAGE_LAYER_PROPERTIES[layer.key];
    if (!property) continue;
    const detachedLayer = EFFECTS_OBJECT_CREATE(null);
    const keys = EFFECTS_REFLECT_OWN_KEYS(layer);
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      if (typeof key === 'string' && key !== 'key' && key !== 'active') {
        detachedLayer[key] = layer[key];
      }
    }
    validation[property] = detachedLayer;
  }

  const reviveAmount = shieldDamageReadCapturedValue(
    rootDescriptors.reviveShieldAmount, 'reviveShieldAmount', snapshot.unitId);
  const reviveTurns = shieldDamageReadCapturedValue(
    rootDescriptors.reviveShieldTurns, 'reviveShieldTurns', snapshot.unitId);
  if (reviveAmount.present) validation.reviveShieldAmount = reviveAmount.value;
  if (reviveTurns.present) validation.reviveShieldTurns = reviveTurns.value;

  const manaTurns = shieldDamageReadCapturedValue(
    rootDescriptors.manaShieldTurns, 'manaShieldTurns', snapshot.unitId);
  if (manaTurns.present) validation.manaShieldTurns = manaTurns.value;

  if (rootDescriptors.maxHP) {
    const maxHP = shieldDamageReadCapturedValue(rootDescriptors.maxHP, 'maxHP', snapshot.unitId);
    if (maxHP.present) validation.maxHP = maxHP.value;
  }
  return validation;
}

function validateShieldDamageSourceDescriptor(descriptor, expectedValue, field, unitId) {
  if (!descriptor || !effectsHasOwnProperty(descriptor, 'value')) {
    const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'Shield damage commit requires an own data property: ' + field);
    error.code = 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID';
    error.unitId = unitId;
    error.field = field;
    error.reason = descriptor ? 'own_accessor' : 'missing_own_data';
    throw error;
  }
  if (!descriptor.writable) {
    const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'Shield damage commit requires a writable own data property: ' + field);
    error.code = 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID';
    error.unitId = unitId;
    error.field = field;
    error.reason = 'not_writable';
    throw error;
  }
  if (!EFFECTS_OBJECT_IS(descriptor.value, expectedValue)) {
    const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'Shield damage source changed after its own-data snapshot: ' + field);
    error.code = 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID';
    error.unitId = unitId;
    error.field = field;
    error.reason = 'snapshot_changed';
    throw error;
  }
}

function stageShieldDamageSourceWrite(writes, owner, key, descriptor,
  expectedValue, nextValue, field, unitId) {
  validateShieldDamageSourceDescriptor(descriptor, expectedValue, field, unitId);
  effectsAppendArrayValue(writes, { owner, key, descriptor, nextValue });
}

function consumeShieldDamageFromSnapshot(snapshot, allocation, amount, transactionGuard = null) {
  if (!(amount >= 0) || !EFFECTS_NUMBER_IS_FINITE(amount)) {
    throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR('Shield consumption requires finite nonnegative damage');
  }
  const activeSource = allocation.activeSource;
  let layer = null;
  for (let index = 0; index < allocation.layers.length; index += 1) {
    if (allocation.layers[index].key === activeSource) {
      layer = allocation.layers[index];
      break;
    }
  }
  const remaining = activeSource === 'generic'
    ? allocation.genericRemaining : layer?.remaining || 0;
  const blocked = EFFECTS_MATH_MIN(remaining, amount);
  if (blocked <= 0) return { blocked: 0, source: activeSource || 'none' };

  const sourceReferences = snapshot.sourceReferences;
  const rootDescriptors = sourceReferences.rootDescriptors;
  const writes = [];
  if (activeSource && activeSource !== 'generic') {
    if (activeSource === 'revive') {
      stageShieldDamageSourceWrite(writes, sourceReferences.root, 'reviveShieldAmount',
        rootDescriptors.reviveShieldAmount, layer.remaining,
        EFFECTS_MATH_MAX(0, layer.remaining - blocked),
        'reviveShieldAmount', snapshot.unitId);
    } else {
      const property = SHIELD_DAMAGE_LAYER_PROPERTIES[activeSource];
      const layerReference = property ? sourceReferences.layerReferences[property] : null;
      if (!layerReference || !layerReference.record || !layerReference.remainingDescriptor) {
        const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
          'Shield damage source is missing its captured layer descriptor: ' + activeSource);
        error.code = 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID';
        error.unitId = snapshot.unitId;
        error.field = property || activeSource;
        error.reason = 'missing_own_data';
        throw error;
      }
      const nextRemaining = EFFECTS_MATH_MAX(0, layer.remaining - blocked);
      stageShieldDamageSourceWrite(writes, layerReference.record, 'remaining',
        layerReference.remainingDescriptor, layer.remaining, nextRemaining,
        property + '.remaining', snapshot.unitId);
      if (nextRemaining <= SHIELD_EPSILON
          && effectsSetHas(SHIELD_DAMAGE_CLEAR_ON_EMPTY, activeSource)) {
        stageShieldDamageSourceWrite(writes, sourceReferences.root, property,
          rootDescriptors[property], layerReference.record, null, property, snapshot.unitId);
      }
    }
  }

  stageShieldDamageSourceWrite(writes, sourceReferences.root, 'shield',
    rootDescriptors.shield, allocation.aggregate,
    EFFECTS_MATH_MAX(0, allocation.aggregate - blocked), 'shield', snapshot.unitId);

  // A Proxy may acknowledge a write without storing it, or throw after an
  // earlier destination has already changed. Commit the captured descriptors
  // as one verified transaction: check every applied postcondition, then
  // restore all attempted destinations in reverse order if any check fails.
  let commitFailure = null;
  const expectedDescriptor = (descriptor, value) => ({
    value,
    writable: descriptor.writable,
    enumerable: descriptor.enumerable,
    configurable: descriptor.configurable
  });
  const descriptorMatches = (actual, expected) => Boolean(actual && expected
    && effectsHasOwnProperty(actual, 'value')
    && effectsHasOwnProperty(expected, 'value')
    && EFFECTS_OBJECT_IS(actual.value, expected.value)
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable);
  const readDescriptorMatches = (write, expected) => {
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(write.owner, write.key);
    } catch (_reflectionError) {
      return false;
    }
    return descriptorMatches(actual, expected);
  };

  for (let index = 0; index < writes.length && !commitFailure; index += 1) {
    const write = writes[index];
    const nextDescriptor = expectedDescriptor(write.descriptor, write.nextValue);
    try {
      EFFECTS_OBJECT_DEFINE_PROPERTY(write.owner, write.key, nextDescriptor);
    } catch (cause) {
      // Keep only internally authored metadata. Never inspect properties on
      // the arbitrary value thrown by a caller-controlled Proxy trap.
      commitFailure = {
        field: write.key,
        reason: 'write_failed',
        cause,
        causePresent: true
      };
      break;
    }

    // Verify the complete committed prefix after each operation. This catches
    // a later destination trap mutating an earlier layer behind our back.
    for (let committed = 0; committed <= index; committed += 1) {
      const prior = writes[committed];
      if (!readDescriptorMatches(prior,
        expectedDescriptor(prior.descriptor, prior.nextValue))) {
        commitFailure = { field: prior.key, reason: 'postcondition_mismatch', cause: null };
        break;
      }
    }
  }

  if (!commitFailure) {
    // A descriptor trap during a later read can mutate an earlier destination
    // after it was checked in this sweep; repeat the complete postcondition set.
    for (let sweep = 0; sweep < 2 && !commitFailure; sweep += 1) {
      for (let index = 0; index < writes.length; index += 1) {
        const write = writes[index];
        if (!readDescriptorMatches(write,
          expectedDescriptor(write.descriptor, write.nextValue))) {
          commitFailure = { field: write.key, reason: 'final_postcondition_mismatch', cause: null };
          break;
        }
      }
    }
  }

  let transactionGuardFailure = null;
  if (!commitFailure && typeof transactionGuard === 'function') {
    try {
      transactionGuard(writes);
    } catch (cause) {
      transactionGuardFailure = cause;
      commitFailure = {
        field: 'transaction_context',
        reason: 'external_destination_changed',
        cause,
        causePresent: true
      };
    }
  }

  if (commitFailure) {
    // Any descriptor trap can affect a different staged destination, including
    // one whose own write has not yet been attempted. Restore the entire
    // captured destination set in reverse order.
    for (let index = writes.length - 1; index >= 0; index -= 1) {
      const write = writes[index];
      try {
        EFFECTS_OBJECT_DEFINE_PROPERTY(write.owner, write.key, write.descriptor);
      } catch (_restoreError) {
        // Continue restoring other destinations; verification below decides.
      }
    }

    // Verify the complete original descriptor set twice. A later Proxy
    // descriptor trap must not silently invalidate an earlier checked value.
    let rollbackVerified = true;
    for (let sweep = 0; sweep < 2; sweep += 1) {
      for (let index = 0; index < writes.length; index += 1) {
        const write = writes[index];
        if (!readDescriptorMatches(write, write.descriptor)) rollbackVerified = false;
      }
    }

    const failure = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      rollbackVerified
        ? 'Shield damage commit failed; all captured descriptors were restored'
        : 'Shield damage commit failed and rollback could not be verified');
    EFFECTS_OBJECT_DEFINE_PROPERTY(failure, 'code', {
      value: rollbackVerified
        ? 'STRATEGY_SHIELD_DAMAGE_COMMIT_FAILED'
        : 'STRATEGY_SHIELD_DAMAGE_COMMIT_ROLLBACK_FAILED',
      writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(failure, 'unitId', {
      value: snapshot.unitId, writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(failure, 'field', {
      value: commitFailure.field, writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(failure, 'reason', {
      value: commitFailure.reason, writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(failure, 'rollbackVerified', {
      value: rollbackVerified, writable: true, enumerable: true, configurable: true
    });
    if (commitFailure.causePresent === true) {
      EFFECTS_OBJECT_DEFINE_PROPERTY(failure, 'cause', {
        value: commitFailure.cause, writable: true, enumerable: true, configurable: true
      });
    }
    if (rollbackVerified && transactionGuardFailure) throw transactionGuardFailure;
    throw failure;
  }

  return { blocked, source: activeSource || 'none' };
}

function validateShieldDamageProjection(unit) {
  validateOathShieldLayerState(unit);
  validateManaShieldLayerState(unit);
  validateDivineBarrierLayerState(unit);
  validateRunicMomentumLayerState(unit);
  validateRuneboundSlashLayerState(unit);
  validateRadiantGuardShieldLayerState(unit);
  validateSacredOathShieldLayerState(unit);
  validateRadiantGuardSacredOathBundleState(unit);
}

function assertShieldDamageResolvable(unit) {
  validateOathShieldLayerState(unit);
  validateManaShieldLayerState(unit);
  validateDivineBarrierLayerState(unit);
  validateRunicMomentumLayerState(unit);
  validateRuneboundSlashLayerState(unit);
  validateRadiantGuardShieldLayerState(unit);
  validateSacredOathShieldLayerState(unit);
  validateRadiantGuardSacredOathBundleState(unit);
  const ledger = inspectShieldLedger(unit);
  const active = [];
  for (let index = 0; index < ledger.layers.length; index += 1) {
    const layer = ledger.layers[index];
    if (layer.remaining > SHIELD_EPSILON) effectsAppendArrayValue(active, layer);
  }
  if (ledger.genericRemaining > SHIELD_EPSILON) {
    effectsAppendArrayValue(active, { key: 'generic', remaining: ledger.genericRemaining });
  }
  if (active.length > 1) {
    const error = new Error(`${unit.id || 'unit'} has multiple positive shield sources and no capture-established absorption priority`);
    error.code = 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED';
    error.unitId = unit.id;
    const layers = [];
    const shieldSources = [];
    // Preserve the historical diagnostic fields consumed by existing audits,
    // without Array#map, Array#push or Array iteration after descriptor traps.
    for (let index = 0; index < active.length; index += 1) {
      const layer = active[index];
      effectsAppendArrayValue(layers, layer.key);
      effectsAppendArrayValue(shieldSources, { key: layer.key, remaining: layer.remaining });
      if (layer.key === 'oathshield') error.oathShieldRemaining = layer.remaining;
      else if (layer.key === 'mana_shield') error.manaShieldRemaining = layer.remaining;
      else if (layer.key === 'divine_barrier') error.divineBarrierRemaining = layer.remaining;
      else if (layer.key === 'runebound_slash') error.runeboundSlashRemaining = layer.remaining;
      else if (layer.key === 'radiant_guard') error.radiantGuardRemaining = layer.remaining;
      else if (layer.key === 'sacred_oath') error.sacredOathRemaining = layer.remaining;
      else if (layer.key === 'radiant_guard_sacred_oath_bundle') error.supportShieldBundleRemaining = layer.remaining;
      else if (layer.key === 'revive') error.reviveShieldRemaining = layer.remaining;
      else if (layer.key === 'generic') error.otherShieldRemaining = layer.remaining;
    }
    error.layers = layers;
    error.shieldSources = shieldSources;
    error.aggregateShield = ledger.aggregate;
    throw error;
  }
  return { ...ledger, activeSource: active.length > 0 ? active[0].key : null };
}

function consumeShieldDamage(unit, amount, preflight = null) {
  if (!(amount >= 0) || !EFFECTS_NUMBER_IS_FINITE(amount)) throw new TypeError('Shield consumption requires finite nonnegative damage');
  const allocation = preflight || assertShieldDamageResolvable(unit);
  const remaining = allocation.activeSource === 'generic'
    ? allocation.genericRemaining
    : allocation.layers.find(layer => layer.key === allocation.activeSource)?.remaining || 0;
  const blocked = EFFECTS_MATH_MIN(remaining, amount);
  if (blocked <= 0) return { blocked: 0, source: allocation.activeSource || 'none' };
  switch (allocation.activeSource) {
    case 'oathshield':
      unit.oathShieldLayer.remaining = EFFECTS_MATH_MAX(0, unit.oathShieldLayer.remaining - blocked);
      break;
    case 'mana_shield':
      unit.manaShieldLayer.remaining = EFFECTS_MATH_MAX(0, unit.manaShieldLayer.remaining - blocked);
      break;
    case 'divine_barrier':
      unit.divineBarrierLayer.remaining = EFFECTS_MATH_MAX(0, unit.divineBarrierLayer.remaining - blocked);
      if (unit.divineBarrierLayer.remaining <= SHIELD_EPSILON) unit.divineBarrierLayer = null;
      break;
    case 'runic_momentum':
      unit.runicMomentumLayer.remaining = EFFECTS_MATH_MAX(0, unit.runicMomentumLayer.remaining - blocked);
      if (unit.runicMomentumLayer.remaining <= SHIELD_EPSILON) unit.runicMomentumLayer = null;
      break;
    case 'runebound_slash':
      unit.runeboundSlashLayer.remaining = EFFECTS_MATH_MAX(0, unit.runeboundSlashLayer.remaining - blocked);
      if (unit.runeboundSlashLayer.remaining <= SHIELD_EPSILON) unit.runeboundSlashLayer = null;
      break;
    case 'runic_skill_cogrant_bundle':
      unit.coGrantShieldBundle.remaining = EFFECTS_MATH_MAX(0, unit.coGrantShieldBundle.remaining - blocked);
      if (unit.coGrantShieldBundle.remaining <= SHIELD_EPSILON) unit.coGrantShieldBundle = null;
      break;
    case 'radiant_guard':
      unit.radiantGuardShieldLayer.remaining = EFFECTS_MATH_MAX(0, unit.radiantGuardShieldLayer.remaining - blocked);
      if (unit.radiantGuardShieldLayer.remaining <= SHIELD_EPSILON) unit.radiantGuardShieldLayer = null;
      break;
    case 'sacred_oath':
      unit.sacredOathShieldLayer.remaining = EFFECTS_MATH_MAX(0, unit.sacredOathShieldLayer.remaining - blocked);
      if (unit.sacredOathShieldLayer.remaining <= SHIELD_EPSILON) unit.sacredOathShieldLayer = null;
      break;
    case 'radiant_guard_sacred_oath_bundle':
      unit.radiantGuardSacredOathBundle.remaining = EFFECTS_MATH_MAX(0, unit.radiantGuardSacredOathBundle.remaining - blocked);
      if (unit.radiantGuardSacredOathBundle.remaining <= SHIELD_EPSILON) unit.radiantGuardSacredOathBundle = null;
      break;
    case 'revive':
      unit.reviveShieldAmount = EFFECTS_MATH_MAX(0, unit.reviveShieldAmount - blocked);
      break;
    case 'generic':
    case null:
      break;
    default:
      throw new Error(`Unsupported shield source ${allocation.activeSource}`);
  }
  unit.shield = EFFECTS_MATH_MAX(0, unit.shield - blocked);
  return { blocked, source: allocation.activeSource || 'none' };
}

function assertNoActiveReviveShieldLayer(unit, source) {
  if ((Number(unit?.reviveShieldTurns) || 0) > 0 && (Number(unit?.reviveShieldAmount) || 0) > 0) {
    const error = new Error(`${source} cannot add a shield while a Revive shield layer is active; overlapping shield expiry is unresolved`);
    error.code = 'STRATEGY_REVIVE_SHIELD_LAYER_OVERLAP_UNRESOLVED';
    error.unitId = unit.id;
    throw error;
  }
}
function addShield(unit, amount, { source = 'unknown' } = {}) {
  assertRealCombatantTarget(unit, 'shield grant');
  if (!unit || typeof unit !== 'object' || !(amount >= 0) || !EFFECTS_NUMBER_IS_FINITE(amount)) {
    throw new TypeError('addShield requires a unit and finite nonnegative amount');
  }
  validateOathShieldLayerState(unit);
  validateManaShieldLayerState(unit);
  assertNoActiveRunicMomentumShieldLayer(unit, source);
  assertNoActiveRuneboundSlashShieldLayer(unit, source);
  assertNoActiveRunicSkillShieldCoGrantBundle(unit, source);
  const radiantGuard = validateRadiantGuardShieldLayerState(unit);
  const sacredOath = validateSacredOathShieldLayerState(unit);
  const supportBundle = validateRadiantGuardSacredOathBundleState(unit);
  if (radiantGuard?.remaining > SHIELD_EPSILON || sacredOath?.remaining > SHIELD_EPSILON || supportBundle?.remaining > SHIELD_EPSILON) {
    const error = new Error(`${source} cannot overlap an active Radiant Guard/Sacred Oath shield source`);
    error.code = 'STRATEGY_SUPPORT_SHIELD_OVERLAP_UNRESOLVED'; error.unitId = unit.id; throw error;
  }
  assertNoActiveReviveShieldLayer(unit, source);
  assertNoActiveDivineBarrierShieldLayer(unit, source);
  unit.shield = EFFECTS_MATH_MAX(0, Number(unit.shield) || 0) + amount;
  return { shieldAdded: amount, shieldAfter: unit.shield, source };
}

function stripShield(unit, rate, { source = 'unknown', rounding = 'exact' } = {}) {
  assertRealCombatantTarget(unit, 'shield strip');
  if (!unit || typeof unit !== 'object' || !(rate >= 0 && rate <= 1) || !EFFECTS_NUMBER_IS_FINITE(rate)
      || typeof unit.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
      || !['exact', 'floor_removed'].includes(rounding)) {
    throw new TypeError('stripShield requires a unit, a rate in [0,1], a valid aggregate shield, and a supported rounding mode');
  }
  const before = unit.shield;
  validateOathShieldLayerState(unit);
  validateManaShieldLayerState(unit);
  const divineBarrier = validateDivineBarrierLayerState(unit);
  const runicMomentum = validateRunicMomentumLayerState(unit);
  const runeboundSlash = validateRuneboundSlashLayerState(unit);
  const coGrantBundle = validateRunicSkillCoGrantBundleState(unit);
  const radiantGuardLayer = validateRadiantGuardShieldLayerState(unit);
  const sacredOathLayer = validateSacredOathShieldLayerState(unit);
  const supportBundle = validateRadiantGuardSacredOathBundleState(unit);
  if ((radiantGuardLayer?.remaining > 0 || sacredOathLayer?.remaining > 0 || supportBundle?.remaining > 0) && rate > 0) {
    const error = new Error('Shield stripping while a Radiant Guard/Sacred Oath layer is active is not capture-validated');
    error.code = 'STRATEGY_SUPPORT_SHIELD_STRIP_UNRESOLVED'; error.unitId = unit.id; throw error;
  }
  if (coGrantBundle && coGrantBundle.remaining > 0 && rate > 0) {
    const error = new Error('Shield stripping while a Runic/skill co-grant bundle is active is not capture-validated');
    error.code = 'STRATEGY_SHIELD_COGRANT_STRIP_UNRESOLVED'; error.unitId = unit.id; throw error;
  }
  if (runeboundSlash && runeboundSlash.remaining > 0 && rate > 0) {
    const error = new Error('Shield stripping while a Runebound Slash layer is active is not capture-validated');
    error.code = 'STRATEGY_RUNEBOUND_SLASH_SHIELD_STRIP_UNRESOLVED'; error.unitId = unit.id; throw error;
  }
  if (runicMomentum && runicMomentum.remaining > 0 && rate > 0) {
    const error = new Error('Shield stripping while a Runic Momentum layer is active is not capture-validated');
    error.code = 'STRATEGY_RUNIC_MOMENTUM_SHIELD_STRIP_UNRESOLVED'; error.unitId = unit.id; throw error;
  }
  if (divineBarrier && divineBarrier.remaining > 0 && rate > 0) {
    const error = new Error('Shield stripping while a Divine Barrier layer is active is not capture-validated');
    error.code = 'STRATEGY_DIVINE_BARRIER_SHIELD_STRIP_UNRESOLVED'; error.unitId = unit.id;
    throw error;
  }
  if (rate === 0) return { shieldRemoved: 0, shieldRemaining: before, source };
  const allocation = assertShieldDamageResolvable(unit);
  // Most callers retain exact arithmetic. Mana Collapse's captured 50%
  // removal floors the removed portion, leaving the odd remainder on the
  // target (e.g. 177045 -> 88522 removed + 88523 remaining).
  const removed = rounding === 'floor_removed' ? Math.floor(before * rate) : before * rate;
  const after = before - removed;
  unit.shield = after;
  switch (allocation.activeSource) {
    case 'oathshield': unit.oathShieldLayer.remaining = after; break;
    case 'mana_shield': unit.manaShieldLayer.remaining = after; break;
    case 'revive': unit.reviveShieldAmount = EFFECTS_MATH_MIN(Number(unit.reviveShieldAmount) || 0, after); break;
    case 'generic':
    case null: break;
    case 'divine_barrier': {
      const error = new Error('Shield stripping while a Divine Barrier layer is active is not capture-validated');
      error.code = 'STRATEGY_DIVINE_BARRIER_SHIELD_STRIP_UNRESOLVED'; error.unitId = unit.id; throw error;
    }
    default: throw new Error(`Unsupported shield source ${allocation.activeSource}`);
  }
  return { shieldRemoved: removed, shieldRemaining: after, source };
}

function activateManaShield(owner, coreAttackUsed, rate, flatBonus = 1) {
  if (!owner || typeof owner !== 'object') throw new TypeError('Mana Shield requires an owner combatant');
  const amount = manaShieldAmount(coreAttackUsed, rate, flatBonus);
  const prior = validateManaShieldLayerState(owner);
  assertNoActiveRunicMomentumShieldLayer(owner, 'Mana Shield');
  assertNoActiveRuneboundSlashShieldLayer(owner, 'Mana Shield');
  assertNoActiveRunicSkillShieldCoGrantBundle(owner, 'Mana Shield');
  assertNoActiveDivineBarrierShieldLayer(owner, 'Mana Shield');
  const oath = validateOathShieldLayerState(owner);
  if (oath && oath.remaining > 0) {
    const error = new Error('Mana Shield cannot be activated over an active Oathshield layer; cross-layer priority is unresolved');
    error.code = 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'; error.unitId = owner.id;
    error.layers = ['mana_shield', 'oathshield']; throw error;
  }
  assertNoActiveReviveShieldLayer(owner, 'Mana Shield');
  if (typeof owner.shield !== 'number' || !EFFECTS_NUMBER_IS_FINITE(owner.shield) || owner.shield < 0) {
    throw new TypeError('Mana Shield requires an explicit finite nonnegative aggregate shield');
  }

  const previousRemaining = prior ? prior.remaining : 0;
  const otherShield = EFFECTS_MATH_MAX(0, owner.shield - previousRemaining);
  // Captures show Mana Shield grants do not safely identify how to combine
  // with a pre-existing generic source (Runic Momentum is one observed case).
  // Keep this as an unresolved no-mutation outcome instead of adding both.
  if (otherShield > SHIELD_EPSILON) {
    return { status: 'mana_shield_generic_overlap_unresolved', shieldAdded: 0,
      grantAmount: amount, duration: 5,
      manaShieldLayer: prior ? { ...prior.layer } : null,
      unresolvedLayers: ['mana_shield', 'generic'],
      reason: 'pre-existing untracked shield prevents source attribution' };
  }

  // Six clean capture windows have positive prior Mana Shield residuals and
  // each observes the next shield at exactly the new grant amount, not the
  // sum. No clean capture proves a lower reapplication grant preserves a
  // larger old Mana Shield residual, so that case remains explicitly blocked.
  if (prior && previousRemaining - amount > SHIELD_EPSILON) {
    return { status: 'mana_shield_refresh_lower_grant_unresolved', shieldAdded: 0,
      grantAmount: amount, previousRemaining, duration: 5,
      manaShieldLayer: { ...prior.layer },
      unresolvedLayers: ['mana_shield_reapplication'] };
  }

  const aggregateDelta = amount - previousRemaining;
  owner.shield = EFFECTS_MATH_MAX(0, owner.shield - previousRemaining) + amount;
  owner.manaShieldLayer = { remaining: amount, grantedTotal: amount, turnsRemaining: 5 };
  owner.manaShieldTurns = 5;
  return { status: prior ? 'refreshed' : 'activated',
    refreshMode: prior ? 'replace_prior_mana_shield_residual' : null,
    grantAmount: amount,
    shieldAdded: EFFECTS_MATH_MAX(0, aggregateDelta),
    shieldRemovedByRefresh: EFFECTS_MATH_MAX(0, -aggregateDelta),
    aggregateShieldDelta: aggregateDelta,
    duration: 5, manaShieldLayer: { ...owner.manaShieldLayer },
    unresolvedLayers: [] };
}
const OATHSHIELD_BALANCE_PROFILES = Object.freeze({
  capture_era: Object.freeze({ maxLevelRate: 0.15, durationOwnerTurns: 2, rateAdjustment: 0 }),
  current: Object.freeze({ maxLevelRate: 0.10, durationOwnerTurns: 1, rateAdjustment: -0.05 })
});

function readOwnOathshieldOption(options, key, fallback, validate) {
  const descriptor = Object.getOwnPropertyDescriptor(options, key);
  if (!descriptor) {
    if (key in options) {
      const error = new TypeError(`Oathshield ${key} must be an own data-property option`);
      error.code = 'STRATEGY_OATHSHIELD_OPTIONS_INVALID';
      throw error;
    }
    return fallback;
  }
  if (!effectsHasOwnProperty(descriptor, 'value') || !validate(descriptor.value)) {
    const error = new TypeError(`Oathshield ${key} option is invalid`);
    error.code = 'STRATEGY_OATHSHIELD_OPTIONS_INVALID';
    throw error;
  }
  return descriptor.value;
}

function oathshieldTransactionFailure(field, reason) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Oathshield grant transaction requires a stable recipient identity and writable own-data destinations'
  );
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGY_OATHSHIELD_TRANSACTION_INVALID',
    writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
    value: field, writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
    value: reason, writable: true, enumerable: true, configurable: true
  });
  throw error;
}

function sameOathshieldOwnDataDescriptor(actual, expected) {
  if (actual == null || expected == null) return actual == null && expected == null;
  return effectsHasOwnProperty(actual, 'value')
    && effectsHasOwnProperty(expected, 'value')
    && EFFECTS_OBJECT_IS(actual.value, expected.value)
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable;
}

function snapshotOathshieldPropertyDescriptor(descriptor) {
  if (descriptor == null) return null;
  if (effectsHasOwnProperty(descriptor, 'value')) {
    return {
      value: descriptor.value,
      writable: descriptor.writable === true,
      enumerable: descriptor.enumerable === true,
      configurable: descriptor.configurable === true
    };
  }
  return {
    get: descriptor.get,
    set: descriptor.set,
    enumerable: descriptor.enumerable === true,
    configurable: descriptor.configurable === true
  };
}

function sameOathshieldPropertyDescriptor(actual, expected) {
  if (actual == null || expected == null) return actual == null && expected == null;
  const actualData = effectsHasOwnProperty(actual, 'value')
    || effectsHasOwnProperty(actual, 'writable');
  const expectedData = effectsHasOwnProperty(expected, 'value')
    || effectsHasOwnProperty(expected, 'writable');
  if (actualData !== expectedData
      || actual.enumerable !== expected.enumerable
      || actual.configurable !== expected.configurable) return false;
  if (actualData) {
    return effectsHasOwnProperty(actual, 'value')
      && effectsHasOwnProperty(expected, 'value')
      && EFFECTS_OBJECT_IS(actual.value, expected.value)
      && actual.writable === expected.writable;
  }
  return effectsHasOwnProperty(actual, 'get')
    && effectsHasOwnProperty(expected, 'get')
    && effectsHasOwnProperty(actual, 'set')
    && effectsHasOwnProperty(expected, 'set')
    && EFFECTS_OBJECT_IS(actual.get, expected.get)
    && EFFECTS_OBJECT_IS(actual.set, expected.set);
}


// The Oathshield receipt identity and all three grant destinations form one
// transaction read-set. In particular, recipient Proxy writes must not be
// able to change who the returned success receipt names after the shield has
// been granted.
function commitOathshieldGrant(owner, recipient, recipientIdDescriptor, expectedShield,
  expectedLayer, expectedCooldown, nextShield, nextLayer, nextCooldown) {
  const identitySnapshot = {
    value: recipientIdDescriptor.value,
    writable: recipientIdDescriptor.writable === true,
    enumerable: recipientIdDescriptor.enumerable === true,
    configurable: recipientIdDescriptor.configurable === true
  };
  const entries = [];
  const assertIdentity = () => {
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'id');
    } catch (_reflectionError) {
      oathshieldTransactionFailure('id', 'reflection_failure');
    }
    if (!sameOathshieldOwnDataDescriptor(actual, identitySnapshot)) {
      oathshieldTransactionFailure('id', 'identity_changed_after_preflight');
    }
  };
  const capture = (target, field, expectedValue, nextValue,
    { allowAbsent = false, allowNullish = false } = {}) => {
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, field);
    } catch (_reflectionError) {
      oathshieldTransactionFailure(field, 'reflection_failure');
    }
    if (!descriptor) {
      if (!allowAbsent) oathshieldTransactionFailure(field, 'missing_own_data');
      const inherited = effectsHasInheritedOwnDescriptor(target, field);
      if (inherited.status !== 'absent') {
        oathshieldTransactionFailure(field,
          inherited.status === 'reflection_failure' ? 'reflection_failure' : 'inherited_property');
      }
      let extensible = false;
      try {
        extensible = EFFECTS_OBJECT_IS_EXTENSIBLE(target);
      } catch (_reflectionError) {
        oathshieldTransactionFailure(field, 'reflection_failure');
      }
      assertIdentity();
      if (!extensible) oathshieldTransactionFailure(field, 'not_extensible');
      // Assignment to an absent own field creates the ordinary data
      // descriptor. Rollback deletes only this transaction-created property.
      const expected = {
        value: nextValue, writable: true, enumerable: true, configurable: true
      };
      effectsAppendArrayValue(entries, { target, field, before: null, expected, writeAttempted: false });
      return;
    }
    if (!effectsHasOwnProperty(descriptor, 'value')) {
      oathshieldTransactionFailure(field, 'accessor');
    }
    if (descriptor.writable !== true) {
      oathshieldTransactionFailure(field, 'not_writable');
    }
    const valueMatches = allowNullish
      ? descriptor.value == null
      : EFFECTS_OBJECT_IS(descriptor.value, expectedValue);
    if (!valueMatches) {
      oathshieldTransactionFailure(field, 'destination_changed_after_preflight');
    }
    const before = {
      value: descriptor.value,
      writable: descriptor.writable === true,
      enumerable: descriptor.enumerable === true,
      configurable: descriptor.configurable === true
    };
    const expected = { ...before, value: nextValue };
    effectsAppendArrayValue(entries, { target, field, before, expected, writeAttempted: false });
    // A descriptor trap is caller code too: bind the identity again before
    // accepting the captured destination as part of this transaction.
    assertIdentity();
  };
  const inspect = (entry, expectedDescriptor, failureReason) => {
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.target, entry.field);
    } catch (_reflectionError) {
      oathshieldTransactionFailure(entry.field, 'reflection_failure');
    }
    if (!sameOathshieldOwnDataDescriptor(actual, expectedDescriptor)) {
      oathshieldTransactionFailure(entry.field, failureReason);
    }
    assertIdentity();
  };

  let writeAttempted = false;
  try {
    capture(recipient, 'shield', expectedShield, nextShield);
    capture(recipient, 'oathShieldLayer', expectedLayer, nextLayer, {
      allowAbsent: true, allowNullish: expectedLayer == null
    });
    capture(owner, 'oathShieldCooldown', expectedCooldown, nextCooldown);

    // Recheck the complete read-set twice before the first write. A later
    // Proxy descriptor callback must not invalidate an earlier snapshot.
    for (let pass = 0; pass < 2; pass += 1) {
      for (let index = 0; index < entries.length; index += 1) {
        inspect(entries[index], entries[index].before, 'destination_changed_after_preflight');
      }
    }

    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      // Recheck each destination immediately before its own write. A prior
      // caller-controlled setter may have changed this entry after the global
      // preflight sweeps; never overwrite that competing publication.
      inspect(entry, entry.before, 'destination_changed_after_preflight');
      writeAttempted = true;
      entry.writeAttempted = true;
      let accepted = false;
      try {
        accepted = EFFECTS_REFLECT_SET(entry.target, entry.field,
          entry.expected.value, entry.target);
      } catch (_writeError) {
        oathshieldTransactionFailure(entry.field, 'write_failure');
      }
      if (!accepted) oathshieldTransactionFailure(entry.field, 'write_failure');
      inspect(entry, entry.expected, 'write_failure');

      // Revalidate every destination that has not yet been committed. If the
      // shield setter publishes a competing layer or cooldown descriptor,
      // abort before a later stale write can be applied.
      for (let remainingIndex = index + 1;
        remainingIndex < entries.length; remainingIndex += 1) {
        inspect(entries[remainingIndex], entries[remainingIndex].before,
          'destination_changed_after_preflight');
      }
    }

    // A later setter or descriptor callback may mutate an earlier field.
    // Two whole-set scans establish the final postcondition before receipt.
    for (let pass = 0; pass < 2; pass += 1) {
      for (let index = 0; index < entries.length; index += 1) {
        inspect(entries[index], entries[index].expected, 'write_failure');
      }
    }
  } catch (error) {
    if (writeAttempted) {
      let rollbackFailureField = null;
      // Decide ownership from the live descriptor before restoring anything.
      // Only a destination that still contains this transaction's expected
      // value is ours to roll back. Unwritten or caller-republished descriptors
      // are snapshotted and preserved, including multiple concurrent conflicts.
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        const entry = entries[index];
        let actual;
        try {
          actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.target, entry.field);
        } catch (_reflectionError) {
          if (rollbackFailureField === null) rollbackFailureField = entry.field;
          entry.rollbackExpected = undefined;
          continue;
        }
        const transactionStillOwnsValue = entry.writeAttempted
          && sameOathshieldOwnDataDescriptor(actual, entry.expected);
        const alreadyAtPreState = sameOathshieldPropertyDescriptor(actual, entry.before);
        if (transactionStillOwnsValue) {
          entry.rollbackExpected = entry.before;
          entry.rollbackPreserve = false;
          try {
            if (entry.before === null) {
              EFFECTS_REFLECT_DELETE_PROPERTY(entry.target, entry.field);
            } else {
              EFFECTS_REFLECT_DEFINE_PROPERTY(entry.target, entry.field, entry.before);
            }
          } catch (_rollbackError) {
            // The complete descriptor postcondition below decides whether a
            // Proxy trap threw before or after restoring the transaction write.
          }
        } else {
          entry.rollbackExpected = snapshotOathshieldPropertyDescriptor(actual);
          entry.rollbackPreserve = !alreadyAtPreState;
        }
      }

      // Restoring an earlier transaction-owned field can itself invoke a
      // caller Proxy callback that rewrites a previously captured conflict.
      // Reapply every such descriptor after all owned writes have rolled back.
      // Opposing sweep directions reduce order-dependent cross-destination
      // callbacks; any instability left after these passes fails closed below.
      for (let pass = 0; pass < 2; pass += 1) {
        const reverse = pass === 0;
        for (let offset = 0; offset < entries.length; offset += 1) {
          const index = reverse ? entries.length - 1 - offset : offset;
          const entry = entries[index];
          if (entry.rollbackPreserve !== true) continue;
          let actual;
          try {
            actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.target, entry.field);
          } catch (_reflectionError) {
            if (rollbackFailureField === null) rollbackFailureField = entry.field;
            continue;
          }
          if (sameOathshieldPropertyDescriptor(actual, entry.rollbackExpected)) continue;
          try {
            const restored = entry.rollbackExpected === null
              ? EFFECTS_REFLECT_DELETE_PROPERTY(entry.target, entry.field)
              : EFFECTS_REFLECT_DEFINE_PROPERTY(entry.target, entry.field, entry.rollbackExpected);
            if (restored !== true && rollbackFailureField === null) {
              rollbackFailureField = entry.field;
            }
          } catch (_reapplyError) {
            if (rollbackFailureField === null) rollbackFailureField = entry.field;
          }
        }
      }

      // Verify both the transaction-owned rollback and every preserved
      // caller-published descriptor. Never "repair" a conflict with stale
      // preflight state. Identity drift is intentionally excluded here: the
      // caller-published identity that caused the abort must remain preserved.
      for (let pass = 0; pass < 3; pass += 1) {
        for (let index = 0; index < entries.length; index += 1) {
          const entry = entries[index];
          if (entry.rollbackExpected === undefined) continue;
          let actual;
          try {
            actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.target, entry.field);
          } catch (_reflectionError) {
            if (rollbackFailureField === null) rollbackFailureField = entry.field;
            continue;
          }
          if (!sameOathshieldPropertyDescriptor(actual, entry.rollbackExpected)
              && rollbackFailureField === null) {
            rollbackFailureField = entry.field;
          }
        }
      }
      if (rollbackFailureField !== null) {
        oathshieldTransactionFailure(rollbackFailureField, 'rollback_failure');
      }
    }

    throw error;
  }
}

function oathshieldOnStun(owner, recipient, rate, cooldownOwnerTurns = 3, options = {}) {
  if (!options || typeof options !== 'object' || EFFECTS_ARRAY_IS_ARRAY(options)) {
    const error = new TypeError('Oathshield options must be an object');
    error.code = 'STRATEGY_OATHSHIELD_OPTIONS_INVALID';
    throw error;
  }
  if (!owner || !recipient) return { activated: false, reason: 'recipient_required' };
  // Bind the success-receipt identity through an own-data descriptor.
  // Do not invoke a caller-owned [[Get]] merely to identify the recipient.
  let recipientIdDescriptor;
  try {
    recipientIdDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(recipient, 'id');
  } catch (_identityReflectionError) {
    return { activated: false, reason: 'recipient_required' };
  }
  if (!recipientIdDescriptor || !effectsHasOwnProperty(recipientIdDescriptor, 'value')) {
    return { activated: false, reason: 'recipient_required' };
  }
  const recipientReceiptId = recipientIdDescriptor.value;
  if ((typeof recipientReceiptId !== 'string' && !(typeof recipientReceiptId === 'number'
      && EFFECTS_NUMBER_IS_FINITE(recipientReceiptId)))
      || !recipientReceiptId || !(recipient.maxHP > 0)) {
    return { activated: false, reason: 'recipient_required' };
  }
  if (owner.side !== recipient.side) return { activated: false, reason: 'recipient_must_be_ally' };
  const ownerCooldownBefore = owner.oathShieldCooldown;
  if (ownerCooldownBefore > 0) return { activated: false, reason: 'cooldown' };
  // Absence preserves the historical defaults; explicit, inherited or accessor
  // options cannot silently select a different profile or max-level grant.
  const balanceProfile = readOwnOathshieldOption(options, 'balanceProfile', 'capture_era',
    value => typeof value === 'string' && effectsHasOwnProperty(OATHSHIELD_BALANCE_PROFILES, value));
  const maxLevel = readOwnOathshieldOption(options, 'maxLevel', false,
    value => typeof value === 'boolean');
  const profile = OATHSHIELD_BALANCE_PROFILES[balanceProfile];
  if (!profile) throw new TypeError(`Unknown Oathshield balance profile: ${balanceProfile}`);
  if (!(rate >= 0.10 && rate <= 0.15) || !EFFECTS_NUMBER_IS_FINITE(rate)) throw new TypeError('Oathshield pre-adjustment rate must be an observed per-unit value between 0.10 and 0.15');
  const effectiveRate = maxLevel && balanceProfile === 'current' ? profile.maxLevelRate : rate + profile.rateAdjustment;
  if (!(effectiveRate > 0 && effectiveRate <= 0.15) || !EFFECTS_NUMBER_IS_FINITE(effectiveRate)) throw new TypeError('Oathshield effective rate must be finite and positive');
  if (!EFFECTS_NUMBER_IS_INTEGER(cooldownOwnerTurns) || cooldownOwnerTurns < 1) throw new TypeError('Oathshield cooldown must be a positive integer number of owner turns');
  if ((Number(recipient.reviveShieldTurns) || 0) > 0 && (Number(recipient.reviveShieldAmount) || 0) > 0) {
    const error = new Error('Oathshield cannot be granted over an active Revive shield; overlapping expiry is unresolved');
    error.code = 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED';
    error.unitId = recipient.id;
    error.layers = ['oathshield', 'revive'];
    throw error;
  }
  const prior = validateOathShieldLayerState(recipient);
  assertNoActiveRunicMomentumShieldLayer(recipient, 'Oathshield');
  assertNoActiveRuneboundSlashShieldLayer(recipient, 'Oathshield');
  assertNoActiveRunicSkillShieldCoGrantBundle(recipient, 'Oathshield');
  assertNoActiveDivineBarrierShieldLayer(recipient, 'Oathshield');
  const mana = validateManaShieldLayerState(recipient);
  if (mana && mana.remaining > 0) {
    const error = new Error('Oathshield cannot be granted over an active Mana Shield layer; cross-layer priority is unresolved');
    error.code = 'STRATEGY_SHIELD_LAYER_ABSORPTION_UNRESOLVED'; error.unitId = recipient.id;
    error.layers = ['oathshield', 'mana_shield']; throw error;
  }
  if (!prior && (recipient.effects || []).some(effect => effect && effect.key === 'oathshield' && Number(effect.turns) > 0)) {
    const error = new Error(`${recipient.id} has an Oathshield status but no explicit Oathshield layer ledger`);
    error.code = 'STRATEGY_OATHSHIELD_LAYER_STATE_REQUIRED';
    error.unitId = recipient.id;
    throw error;
  }
  const recipientShieldBefore = recipient.shield;
  if (typeof recipientShieldBefore !== 'number' || !EFFECTS_NUMBER_IS_FINITE(recipientShieldBefore)
      || recipientShieldBefore < 0) {
    throw new TypeError('Oathshield recipient requires an explicit finite nonnegative aggregate shield');
  }
  // A generic pre-existing shield has no source priority relative to Oathshield.
  // Reject before either the aggregate/layer or owner cooldown can be changed.
  assertOathShieldAbsorptionResolvable(recipient, prior);
  const capacity = jsRound(recipient.maxHP * effectiveRate);
  if (!(capacity > 0) || !EFFECTS_NUMBER_IS_FINITE(capacity)) throw new RangeError('Oathshield capacity must round to a positive finite amount');
  const previousRemaining = prior ? prior.remaining : 0;
  if (previousRemaining - capacity > SHIELD_EPSILON) {
    const error = new Error('Oathshield refresh would lower an existing layer; captured refresh evidence only establishes top-up-to-capacity');
    error.code = 'STRATEGY_OATHSHIELD_REFRESH_OVER_CAPACITY';
    error.unitId = recipient.id;
    error.previousRemaining = previousRemaining;
    error.newCapacity = capacity;
    throw error;
  }
  const added = capacity - previousRemaining;
  const shieldAfter = EFFECTS_MATH_MAX(0, recipientShieldBefore) + added;
  const nextLayer = { remaining: capacity, capacity, turnsRemaining: profile.durationOwnerTurns };
  commitOathshieldGrant(owner, recipient, recipientIdDescriptor, recipientShieldBefore,
    prior ? prior.layer : null, ownerCooldownBefore, shieldAfter, nextLayer, cooldownOwnerTurns);
  return { activated: true, shieldAdded: added, shieldAfter,
    oathShieldRemaining: capacity, oathShieldCapacity: capacity, oathShieldTurnsRemaining: profile.durationOwnerTurns,
    requestedRate: rate, effectiveRate, balanceProfile, duration: profile.durationOwnerTurns,
    cooldown: cooldownOwnerTurns, recipientId: recipientReceiptId };
}
function partyArmorPenStateError(unitId, field, reason) {
  const error = new TypeError(`Party armor penetration recipient ${unitId} has an unsafe ${field} destination: ${reason}`);
  error.code = 'STRATEGY_PARTY_AP_STATE_INVALID';
  error.unitId = PARTY_AP_STRING(unitId);
  error.field = field;
  error.reason = reason;
  return error;
}

// Capture the Party AP transaction's reflection and primitive helpers before
// any caller-owned recipient/options Proxy can run a trap. These references
// are shared by grant preflight, writes, postcondition sweeps and rollback.
const PARTY_AP_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const PARTY_AP_DEFINE_PROPERTY = Object.defineProperty;
const PARTY_AP_IS_EXTENSIBLE = Object.isExtensible;
const PARTY_AP_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const PARTY_AP_OBJECT_IS = Object.is;
const PARTY_AP_REFLECT_DEFINE_PROPERTY = Reflect.defineProperty;
const PARTY_AP_REFLECT_DELETE_PROPERTY = Reflect.deleteProperty;
const PARTY_AP_REFLECT_APPLY = Reflect.apply;
const PARTY_AP_ARRAY_IS_ARRAY = Array.isArray;
const PARTY_AP_ARRAY = Array;
const PARTY_AP_ARRAY_FILL = Array.prototype.fill;
const PARTY_AP_OBJECT_ENTRIES = Object.entries;
const PARTY_AP_OBJECT_KEYS = Object.keys;
const PARTY_AP_STRING = String;
const PARTY_AP_STRING_TRIM = String.prototype.trim;
const PARTY_AP_NUMBER_IS_FINITE = Number.isFinite;
const PARTY_AP_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;

function partyApHasOwn(value, property) {
  return PARTY_AP_REFLECT_APPLY(PARTY_AP_HAS_OWN_PROPERTY, value, [property]);
}

function partyApIsNonBlankString(value) {
  return typeof value === 'string'
    && PARTY_AP_REFLECT_APPLY(PARTY_AP_STRING_TRIM, value, []) !== '';
}

// Capture every descriptor primitive used by the Party AP transaction before
// caller-owned option/recipient Proxy traps can replace shared Object/Reflect
// methods. The transaction passes this private operation table into all staged
// read/write/compare/rollback helpers; no post-trap global lookup can forge a
// successful postcondition or suppress a rollback.
function createPartyArmorPenDescriptorOps() {
  const ObjectConstructor = Object;
  const ReflectObject = Reflect;
  const NumberConstructor = Number;
  const ArrayConstructor = Array;
  const apply = ReflectObject.apply;
  const getOwnPropertyDescriptor = ObjectConstructor.getOwnPropertyDescriptor;
  const defineProperty = ObjectConstructor.defineProperty;
  const hasOwnProperty = ObjectConstructor.prototype.hasOwnProperty;
  const isExtensible = ObjectConstructor.isExtensible;
  const is = ObjectConstructor.is;
  const entries = ObjectConstructor.entries;
  const keys = ObjectConstructor.keys;
  const arrayIsArray = ArrayConstructor.isArray;
  const numberIsFinite = NumberConstructor.isFinite;
  const numberIsSafeInteger = NumberConstructor.isSafeInteger;
  const reflectDefineProperty = ReflectObject.defineProperty;
  const reflectDeleteProperty = ReflectObject.deleteProperty;
  return {
    getOwnPropertyDescriptor(target, key) {
      return apply(getOwnPropertyDescriptor, ObjectConstructor, [target, key]);
    },
    defineProperty(target, key, descriptor) {
      return apply(defineProperty, ObjectConstructor, [target, key, descriptor]);
    },
    reflectDefineProperty(target, key, descriptor) {
      return apply(reflectDefineProperty, ReflectObject, [target, key, descriptor]);
    },
    reflectDeleteProperty(target, key) {
      return apply(reflectDeleteProperty, ReflectObject, [target, key]);
    },
    hasOwn(target, key) {
      return apply(hasOwnProperty, target, [key]);
    },
    isExtensible(target) {
      return apply(isExtensible, ObjectConstructor, [target]);
    },
    is(left, right) {
      return apply(is, ObjectConstructor, [left, right]);
    },
    entries(target) {
      return apply(entries, ObjectConstructor, [target]);
    },
    keys(target) {
      return apply(keys, ObjectConstructor, [target]);
    },
    arrayIsArray(value) {
      return apply(arrayIsArray, ArrayConstructor, [value]);
    },
    numberIsFinite(value) {
      return apply(numberIsFinite, NumberConstructor, [value]);
    },
    numberIsSafeInteger(value) {
      return apply(numberIsSafeInteger, NumberConstructor, [value]);
    }
  };
}

// Shared by the Party AP grant and owner-turn expiry paths. Capture these
// intrinsics once at module initialization so every helper remains safe even
// when a caller Proxy later poisons the shared Object/Reflect methods.
const PARTY_AP_DESCRIPTOR_OPS = createPartyArmorPenDescriptorOps();

/**
 * Snapshot one party-AP destination without invoking getters or inherited
 * setters. Configurable fields can be normalized to writable own data fields;
 * non-configurable fields must already be writable.
 */
function preparePartyArmorPenField(
  unit, unitId, field, defaultValue, descriptorOps = PARTY_AP_DESCRIPTOR_OPS
) {
  let descriptor;
  try {
    descriptor = descriptorOps.getOwnPropertyDescriptor(unit, field);
  } catch (_reflectionError) {
    throw partyArmorPenStateError(unitId, field, 'reflection_failure');
  }

  if (!descriptor) {
    let inherited;
    let extensible;
    try {
      inherited = field in unit;
      extensible = descriptorOps.isExtensible(unit);
    } catch (_reflectionError) {
      throw partyArmorPenStateError(unitId, field, 'reflection_failure');
    }
    if (inherited || !extensible) {
      throw partyArmorPenStateError(unitId, field, inherited ? 'inherited_property' : 'not_extensible');
    }
    return {
      value: defaultValue,
      descriptor: null,
      validate() {
        let current;
        let inheritedNow;
        let extensibleNow;
        try {
          current = descriptorOps.getOwnPropertyDescriptor(unit, field);
          inheritedNow = field in unit;
          extensibleNow = descriptorOps.isExtensible(unit);
        } catch (_reflectionError) {
          throw partyArmorPenStateError(unitId, field, 'reflection_failure');
        }
        if (current || inheritedNow || !extensibleNow) {
          throw partyArmorPenStateError(unitId, field, 'destination_changed_after_preflight');
        }
      },
      write(value) {
        descriptorOps.defineProperty(unit, field, {
          value, enumerable: true, configurable: true, writable: true
        });
      }
    };
  }

  if (!descriptorOps.hasOwn(descriptor, 'value')) {
    throw partyArmorPenStateError(unitId, field, 'accessor');
  }
  if (descriptor.writable !== true && descriptor.configurable !== true) {
    throw partyArmorPenStateError(unitId, field, 'not_replaceable');
  }

  return {
    value: descriptor.value,
    descriptor: { ...descriptor },
    validate() {
      let current;
      try {
        current = PARTY_AP_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
      } catch (_reflectionError) {
        throw partyArmorPenStateError(unitId, field, 'reflection_failure');
      }
      if (!current || !descriptorOps.hasOwn(current, 'value')
          || current.value !== descriptor.value
          || current.enumerable !== descriptor.enumerable
          || current.configurable !== descriptor.configurable
          || current.writable !== descriptor.writable) {
        throw partyArmorPenStateError(unitId, field, 'destination_changed_after_preflight');
      }
    },
    write(value) {
      if (descriptor.configurable) {
        PARTY_AP_DEFINE_PROPERTY(unit, field, {
          value, enumerable: descriptor.enumerable, configurable: true, writable: true
        });
      } else {
        PARTY_AP_DEFINE_PROPERTY(unit, field, { value });
      }
    }
  };
}

function samePartyArmorPenDescriptor(actual, expected, descriptorOps = PARTY_AP_DESCRIPTOR_OPS) {
  // PARTY_AP_GET_OWN_PROPERTY_DESCRIPTOR() reports an absent property as
  // undefined, while transaction snapshots normalize absence to null.
  // Both represent the same missing descriptor; present data descriptors
  // still require exact value and flag equality below.
  if (actual == null && expected == null) return true;
  if (actual == null || expected == null) return false;
  return descriptorOps.hasOwn(actual, 'value')
    && descriptorOps.hasOwn(expected, 'value')
    && descriptorOps.is(actual.value, expected.value)
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable;
}

function expectedPartyArmorPenDescriptor(prepared, value) {
  const original = prepared.descriptor;
  if (original === null) {
    return { value, writable: true, enumerable: true, configurable: true };
  }
  if (original.configurable) {
    return {
      value,
      writable: true,
      enumerable: original.enumerable,
      configurable: true
    };
  }
  return { ...original, value };
}

function partyArmorPenTransactionError(code, write, reason, cause = null) {
  const phase = code === 'STRATEGY_PARTY_AP_ROLLBACK_FAILED' ? 'rollback' : 'write';
  const error = new Error(
    `Party armor penetration ${phase} failed for recipient ${write.unitId} field ${write.field}: ${reason}`
  );
  error.code = code;
  error.unitId = write.unitId;
  error.field = write.field;
  error.reason = reason;
  if (cause) error.cause = cause;
  return error;
}

function partyArmorPenetration(units, buffRate = 0.10, duration = 1, options = {}) {
  const descriptorOps = PARTY_AP_DESCRIPTOR_OPS;
  // Snapshot the small identity-list primitives before any recipient
  // descriptor trap can poison their shared prototypes.
  const normalizePartyArmorPenId = PARTY_AP_STRING;
  const PartyArmorPenArray = PARTY_AP_ARRAY;
  const partyArmorPenArrayFill = PARTY_AP_ARRAY_FILL;
  const partyArmorPenReflectApply = PARTY_AP_REFLECT_APPLY;
  const partyArmorPenTrim = PARTY_AP_STRING_TRIM;
  if (!descriptorOps.arrayIsArray(units) || units.length === 0) throw new TypeError('Party armor penetration requires at least one recipient');
  if (options === null || (typeof options !== 'object' && typeof options !== 'function')) {
    throw partyArmorPenStateError('options', 'appliedById', 'invalid_options');
  }
  // Read options through an own data descriptor. Parameter destructuring or
  // ordinary property access would execute a caller-owned getter / Proxy trap
  // before the recipient batch has even been snapshotted.
  const appliedByIdSnapshot = readPartyArmorPenOwnerTurnField(
    options, 'options', 'appliedById', null
  );
  const appliedById = appliedByIdSnapshot.value;
  if (typeof buffRate !== 'number' || !descriptorOps.numberIsFinite(buffRate) || buffRate < 0) {
    throw new TypeError('Party armor penetration buffRate must be a primitive finite non-negative number');
  }
  if (!descriptorOps.numberIsSafeInteger(duration) || duration < 1) {
    throw new TypeError('Party armor penetration duration must be a positive safe integer');
  }
  const isValidPartyArmorPenId = value =>
    partyApIsNonBlankString(value)
    || (typeof value === 'number' && descriptorOps.numberIsFinite(value))
    || typeof value === 'bigint';
  if (appliedById != null && !isValidPartyArmorPenId(appliedById)) {
    throw new TypeError('Party armor penetration applier id must be a primitive recipient id');
  }
  const normalizedApplierId = appliedById == null ? null : normalizePartyArmorPenId(appliedById);

  const fields = {
    armorPenBuff: 0,
    partyArmorPenBuff: 0,
    partyArmorPenTurns: 0,
    partyArmorPenApplierId: null,
    partyArmorPenSkipNextOwnerEnd: false
  };
  // The combat roster is bounded and already has a dense indexed shape.
  // Pre-fill this fixed-size ID table before recipient Proxy traps begin, then
  // use only indexed reads/writes for duplicate and applier membership checks.
  const ids = new PartyArmorPenArray(units.length);
  partyArmorPenReflectApply(partyArmorPenArrayFill, ids, [null]);
  let idCount = 0;
  const staged = [];
  let stagedCount = 0;
  const fieldEntries = descriptorOps.entries(fields);
  const fieldNames = descriptorOps.keys(fields);
  for (let index = 0; index < units.length; index += 1) {
    const slot = descriptorOps.getOwnPropertyDescriptor(units, normalizePartyArmorPenId(index));
    if (!slot || !descriptorOps.hasOwn(slot, 'value')) {
      throw new TypeError('Party armor penetration recipients must be a dense array of own data slots');
    }
    const unit = slot.value;
    if (!unit || typeof unit !== 'object') {
      throw new TypeError('Every party armor penetration recipient requires an id');
    }
    let idDescriptor;
    try {
      idDescriptor = descriptorOps.getOwnPropertyDescriptor(unit, 'id');
    } catch (_reflectionError) {
      throw partyArmorPenStateError('unknown', 'id', 'reflection_failure');
    }
    if (!idDescriptor) throw partyArmorPenStateError('unknown', 'id', 'missing_own_data');
    if (!descriptorOps.hasOwn(idDescriptor, 'value')) {
      throw partyArmorPenStateError('unknown', 'id', 'accessor');
    }
    const rawId = idDescriptor.value;
    if (!isValidPartyArmorPenId(rawId)) {
      throw partyArmorPenStateError('unknown', 'id', 'invalid_value');
    }
    const id = normalizePartyArmorPenId(rawId);
    let duplicateId = false;
    for (let idIndex = 0; idIndex < idCount; idIndex += 1) {
      if (ids[idIndex] === id) {
        duplicateId = true;
        break;
      }
    }
    if (duplicateId) throw new TypeError(`Duplicate party armor penetration recipient ${id}`);
    ids[idCount] = id;
    idCount += 1;

    const prepared = {};
    for (let fieldIndex = 0; fieldIndex < fieldEntries.length; fieldIndex += 1) {
      const fieldEntry = fieldEntries[fieldIndex];
      const field = fieldEntry[0];
      const fallback = fieldEntry[1];
      prepared[field] = preparePartyArmorPenField(unit, id, field, fallback, descriptorOps);
    }
    // Validate the captured own-data values before arithmetic. Do not coerce
    // malformed client state or invoke valueOf/Symbol.toPrimitive hooks.
    const currentTurns = prepared.partyArmorPenTurns.value;
    if (typeof currentTurns !== 'number' || !descriptorOps.numberIsSafeInteger(currentTurns) || currentTurns < 0) {
      throw partyArmorPenStateError(id, 'partyArmorPenTurns', 'invalid_value');
    }
    const currentPartyBuff = prepared.partyArmorPenBuff.value;
    if (typeof currentPartyBuff !== 'number' || !descriptorOps.numberIsFinite(currentPartyBuff) || currentPartyBuff < 0) {
      throw partyArmorPenStateError(id, 'partyArmorPenBuff', 'invalid_value');
    }
    const currentArmorBuff = prepared.armorPenBuff.value;
    if (typeof currentArmorBuff !== 'number' || !descriptorOps.numberIsFinite(currentArmorBuff)) {
      throw partyArmorPenStateError(id, 'armorPenBuff', 'invalid_value');
    }
    const currentApplierId = prepared.partyArmorPenApplierId.value;
    if (currentApplierId !== null && !isValidPartyArmorPenId(currentApplierId)) {
      throw partyArmorPenStateError(id, 'partyArmorPenApplierId', 'invalid_value');
    }
    const skipNextOwnerEnd = prepared.partyArmorPenSkipNextOwnerEnd.value;
    if (typeof skipNextOwnerEnd !== 'boolean') {
      throw partyArmorPenStateError(id, 'partyArmorPenSkipNextOwnerEnd', 'invalid_value');
    }

    // Preserve the established fail-closed stacking decision.
    if (currentTurns > 0 || currentPartyBuff > 0 || skipNextOwnerEnd) {
      const error = new Error(`Party armor penetration is already active on recipient ${id}; stacking/refresh is unresolved`);
      error.code = 'STRATEGY_PARTY_AP_STACKING_UNRESOLVED';
      error.recipientId = id;
      throw error;
    }
    const nextArmorPenBuff = currentArmorBuff + buffRate;
    if (!descriptorOps.numberIsFinite(nextArmorPenBuff)) {
      throw partyArmorPenStateError(id, 'armorPenBuff', 'result_not_finite');
    }
    staged[stagedCount] = {
      unit,
      id,
      // Recipient identity is a transaction precondition just like the AP
      // ledger. Retain its complete own-data descriptor so later recipient
      // Proxy traps cannot change the caster/recipient relationship unseen.
      idDescriptor: { ...idDescriptor },
      prepared,
      next: {
        armorPenBuff: nextArmorPenBuff,
        partyArmorPenBuff: buffRate,
        partyArmorPenTurns: duration,
        partyArmorPenApplierId: normalizedApplierId,
        partyArmorPenSkipNextOwnerEnd: normalizedApplierId != null && id === normalizedApplierId
      }
    };
    stagedCount += 1;
  }

  let applierIsRecipient = normalizedApplierId === null;
  for (let idIndex = 0; idIndex < idCount; idIndex += 1) {
    if (ids[idIndex] === normalizedApplierId) applierIsRecipient = true;
  }
  if (!applierIsRecipient) {
    const error = new Error(`Party armor penetration applier ${normalizedApplierId} must be one of the recipients`);
    error.code = 'STRATEGY_PARTY_AP_APPLIER_NOT_RECIPIENT';
    throw error;
  }

  for (let rowIndex = 0; rowIndex < stagedCount; rowIndex += 1) {
    const row = staged[rowIndex];
    for (let fieldIndex = 0; fieldIndex < fieldNames.length; fieldIndex += 1) {
      row.prepared[fieldNames[fieldIndex]].validate();
    }
  }

  // A party grant is one multi-recipient ledger transaction. A Proxy on a
  // later recipient may acknowledge a no-op write or mutate a field already
  // written on an earlier recipient, so do not publish success until the
  // complete descriptor set has reached its intended state.
  const writeSet = [];
  let writeCount = 0;
  for (let rowIndex = 0; rowIndex < stagedCount; rowIndex += 1) {
    const row = staged[rowIndex];
    // Identity is not a mutation target, but it is a no-change member of the
    // same transaction: verify and, if a trap changed it, restore it exactly.
    writeSet[writeCount] = {
      unit: row.unit,
      unitId: row.id,
      field: 'id',
      prepared: null,
      value: undefined,
      beforeDescriptor: row.idDescriptor,
      afterDescriptor: row.idDescriptor,
      preconditionOnly: true
    };
    writeCount += 1;
    for (let fieldIndex = 0; fieldIndex < fieldNames.length; fieldIndex += 1) {
      const field = fieldNames[fieldIndex];
      const prepared = row.prepared[field];
      writeSet[writeCount] = {
        unit: row.unit,
        unitId: row.id,
        field,
        prepared,
        value: row.next[field],
        beforeDescriptor: prepared.descriptor,
        afterDescriptor: expectedPartyArmorPenDescriptor(prepared, row.next[field])
      };
      writeCount += 1;
    }
  }

  let writeFailure = null;
  for (let writeIndex = 0; writeIndex < writeCount; writeIndex += 1) {
    const write = writeSet[writeIndex];
    if (write.preconditionOnly) continue;
    try {
      write.prepared.write(write.value);
    } catch (error) {
      writeFailure = { write, reason: 'write_threw', cause: error };
      break;
    }
  }
  if (!writeFailure) {
    for (let writeIndex = 0; writeIndex < writeCount; writeIndex += 1) {
      const write = writeSet[writeIndex];
      let actual;
      try {
        actual = descriptorOps.getOwnPropertyDescriptor(write.unit, write.field);
      } catch (error) {
        writeFailure = { write, reason: 'post_write_reflection_failed', cause: error };
        break;
      }
      if (!samePartyArmorPenDescriptor(actual, write.afterDescriptor, descriptorOps)) {
        writeFailure = { write, reason: 'postcondition_mismatch' };
        break;
      }
    }
  }
  if (!writeFailure) {
    // Descriptor inspection is itself an external Proxy trap boundary. A
    // later recipient can mutate an earlier recipient after its row passed
    // the first verification loop, so verify the entire batch once more after
    // every first-pass inspection trap has completed.
    for (let writeIndex = 0; writeIndex < writeCount; writeIndex += 1) {
      const write = writeSet[writeIndex];
      let actual;
      try {
        actual = descriptorOps.getOwnPropertyDescriptor(write.unit, write.field);
      } catch (error) {
        writeFailure = { write, reason: 'final_post_write_reflection_failed', cause: error };
        break;
      }
      if (!samePartyArmorPenDescriptor(actual, write.afterDescriptor, descriptorOps)) {
        writeFailure = { write, reason: 'final_batch_postcondition_mismatch' };
        break;
      }
    }
  }

  if (writeFailure) {
    let rollbackFailure = null;
    // Restore every descriptor in the original recipient batch, not only
    // fields reached before the failed write. Proxy traps may mutate another
    // recipient or a field that the application path did not need to change.
    for (let writeIndex = writeCount - 1; writeIndex >= 0; writeIndex -= 1) {
      const write = writeSet[writeIndex];
      let alreadyRestored = false;
      try {
        alreadyRestored = samePartyArmorPenDescriptor(
          descriptorOps.getOwnPropertyDescriptor(write.unit, write.field),
          write.beforeDescriptor
        );
      } catch (_reflectionError) {
        // Attempt the exact descriptor restore; the complete final pass below
        // decides whether rollback actually succeeded.
      }
      if (alreadyRestored) continue;

      try {
        if (write.beforeDescriptor === null) {
          descriptorOps.reflectDeleteProperty(write.unit, write.field);
        } else {
          descriptorOps.reflectDefineProperty(write.unit, write.field, write.beforeDescriptor);
        }
      } catch (_restoreError) {
        // The complete final descriptor pass is authoritative. A trap may
        // throw or return false after applying the requested restoration; if
        // it did not restore the target, the final pass reports that residue.
      }
    }

    // Verify the entire original descriptor set after every rollback trap has
    // run. A later defineProperty trap must not silently corrupt a field whose
    // individual restore appeared successful earlier in the reverse pass.
    // Descriptor reads are external Proxy traps too: a later recipient can
    // mutate an earlier recipient after its row passed this first sweep.
    // Repeat the complete sweep so those one-shot re-entrant mutations are
    // reported as residual rollback failures on the second pass.
    for (let pass = 0; pass < 2; pass += 1) {
      for (let writeIndex = 0; writeIndex < writeCount; writeIndex += 1) {
        const write = writeSet[writeIndex];
        let actual;
        try {
          actual = descriptorOps.getOwnPropertyDescriptor(write.unit, write.field);
        } catch (error) {
          if (rollbackFailure === null) {
            rollbackFailure = { write, reason: 'final_restore_reflection_failed', cause: error };
          }
          continue;
        }
        if (!samePartyArmorPenDescriptor(actual, write.beforeDescriptor, descriptorOps)
            && rollbackFailure === null) {
          rollbackFailure = { write, reason: 'final_restore_postcondition_mismatch' };
        }
      }
    }

    if (rollbackFailure) {
      throw partyArmorPenTransactionError(
        'STRATEGY_PARTY_AP_ROLLBACK_FAILED',
        rollbackFailure.write,
        rollbackFailure.reason,
        rollbackFailure.cause || null
      );
    }
    throw partyArmorPenTransactionError(
      'STRATEGY_PARTY_AP_WRITE_FAILED',
      writeFailure.write,
      writeFailure.reason,
      writeFailure.cause || null
    );
  }

  const targetIds = new PartyArmorPenArray(stagedCount);
  for (let targetIndex = 0; targetIndex < stagedCount; targetIndex += 1) {
    targetIds[targetIndex] = staged[targetIndex].id;
  }
  return { targets: targetIds, buffRate, duration, appliedById,
    expiryClock: 'recipient_owner_turn' };
}
function readPartyArmorPenOwnerTurnField(unit, unitId, field, fallback) {
  let descriptor;
  try {
    descriptor = PARTY_AP_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
  } catch (_reflectionError) {
    throw partyArmorPenStateError(unitId, field, 'reflection_failure');
  }
  if (!descriptor) {
    let inherited;
    try {
      inherited = field in unit;
    } catch (_reflectionError) {
      throw partyArmorPenStateError(unitId, field, 'reflection_failure');
    }
    if (inherited) throw partyArmorPenStateError(unitId, field, 'inherited_property');
    return { value: fallback, descriptor: null };
  }
  if (!partyApHasOwn(descriptor, 'value')) {
    throw partyArmorPenStateError(unitId, field, 'accessor');
  }
  return { value: descriptor.value, descriptor };
}

/**
 * Stage the recipient-owned Party AP expiry before any owner-turn state moves.
 * The captured one-turn grant keeps its existing clock and skip-latch rules;
 * this plan only makes its coupled writes atomic with respect to the rest of
 * advanceOwnerTurn().
 */
function preparePartyArmorPenOwnerTurnPlan(unit, additionalSourceSnapshots = []) {
  // This planner runs on every owner turn, including units with no Party AP
  // grant. Capture descriptor operations before the first participant read so
  // its staged destinations use the same hostile-Proxy boundary as grants.
  const descriptorOps = createPartyArmorPenDescriptorOps();
  if (!unit || typeof unit !== 'object' || PARTY_AP_ARRAY_IS_ARRAY(unit)) {
    throw partyArmorPenStateError('unknown', 'partyArmorPenTurns', 'invalid_recipient');
  }
  const idSnapshot = readPartyArmorPenOwnerTurnField(unit, 'unknown', 'id', null);
  const idValue = idSnapshot.value;
  if (idValue !== null
      && !(partyApIsNonBlankString(idValue)
        || (typeof idValue === 'number' && PARTY_AP_NUMBER_IS_FINITE(idValue))
        || typeof idValue === 'bigint')) {
    throw partyArmorPenStateError('unknown', 'id', 'invalid_identity');
  }
  const unitId = idValue == null ? 'unknown' : PARTY_AP_STRING(idValue);
  const turns = readPartyArmorPenOwnerTurnField(unit, unitId, 'partyArmorPenTurns', 0);
  const partyBuff = readPartyArmorPenOwnerTurnField(unit, unitId, 'partyArmorPenBuff', 0);
  const applierId = readPartyArmorPenOwnerTurnField(unit, unitId, 'partyArmorPenApplierId', null);
  const skipNextOwnerEnd = readPartyArmorPenOwnerTurnField(
    unit, unitId, 'partyArmorPenSkipNextOwnerEnd', false
  );
  const armorPenBuff = readPartyArmorPenOwnerTurnField(unit, unitId, 'armorPenBuff', 0);
  const sourceSnapshots = [
    ['id', idSnapshot, null],
    ['partyArmorPenTurns', turns, 0],
    ['partyArmorPenBuff', partyBuff, 0],
    ['partyArmorPenApplierId', applierId, null],
    ['partyArmorPenSkipNextOwnerEnd', skipNextOwnerEnd, false],
    ['armorPenBuff', armorPenBuff, 0]
  ];
  for (let additionalIndex = 0; additionalIndex < additionalSourceSnapshots.length; additionalIndex += 1) {
    sourceSnapshots[sourceSnapshots.length] = additionalSourceSnapshots[additionalIndex];
  }
  const validateSourceSnapshots = () => {
    for (let snapshotIndex = 0; snapshotIndex < sourceSnapshots.length; snapshotIndex += 1) {
      const sourceSnapshot = sourceSnapshots[snapshotIndex];
      const field = sourceSnapshot[0];
      const snapshot = sourceSnapshot[1];
      const fallback = sourceSnapshot[2];
      const customValidation = sourceSnapshot[3];
      if (typeof customValidation === 'function') {
        customValidation();
        continue;
      }
      const current = readPartyArmorPenOwnerTurnField(unit, unitId, field, fallback);
      const expected = snapshot.descriptor;
      const actual = current.descriptor;
      const unchanged = expected === null || actual === null
        ? expected === actual
        : partyApHasOwn(expected, 'value')
          && partyApHasOwn(actual, 'value')
          && PARTY_AP_OBJECT_IS(expected.value, actual.value)
          && expected.enumerable === actual.enumerable
          && expected.configurable === actual.configurable
          && expected.writable === actual.writable;
      if (!unchanged) {
        throw partyArmorPenStateError(unitId, field, 'destination_changed_after_preflight');
      }
    }
  };

  if (typeof turns.value !== 'number' || !PARTY_AP_NUMBER_IS_SAFE_INTEGER(turns.value) || turns.value < 0) {
    throw partyArmorPenStateError(unitId, 'partyArmorPenTurns', 'invalid_value');
  }
  if (typeof partyBuff.value !== 'number' || !PARTY_AP_NUMBER_IS_FINITE(partyBuff.value) || partyBuff.value < 0) {
    throw partyArmorPenStateError(unitId, 'partyArmorPenBuff', 'invalid_value');
  }
  if (applierId.value !== null
      && !(partyApIsNonBlankString(applierId.value)
        || (typeof applierId.value === 'number' && PARTY_AP_NUMBER_IS_FINITE(applierId.value))
        || typeof applierId.value === 'bigint')) {
    throw partyArmorPenStateError(unitId, 'partyArmorPenApplierId', 'invalid_value');
  }
  if (typeof skipNextOwnerEnd.value !== 'boolean') {
    throw partyArmorPenStateError(unitId, 'partyArmorPenSkipNextOwnerEnd', 'invalid_value');
  }
  // The one-owner-end skip is a caster-only latch. A recipient cannot
  // extend a Party AP grant by supplying a true latch whose captured applier
  // identity is missing or belongs to another combatant.
  if (turns.value > 0 && skipNextOwnerEnd.value === true) {
    const normalizedApplierId = applierId.value == null ? null : PARTY_AP_STRING(applierId.value);
    if (idValue === null || normalizedApplierId === null
        || normalizedApplierId !== unitId) {
      throw partyArmorPenStateError(
        unitId, 'partyArmorPenSkipNextOwnerEnd', 'applier_mismatch'
      );
    }
  }
  if (typeof armorPenBuff.value !== 'number' || !PARTY_AP_NUMBER_IS_FINITE(armorPenBuff.value)) {
    throw partyArmorPenStateError(unitId, 'armorPenBuff', 'invalid_value');
  }

  let nextTurns = turns.value;
  let nextPartyBuff = partyBuff.value;
  let nextApplierId = applierId.value;
  let nextSkip = skipNextOwnerEnd.value;
  let nextArmorPenBuff = armorPenBuff.value;
  const writes = [];
  let writeCount = 0;
  const stage = (field, fallback, nextValue, force = false) => {
    const current = field === 'partyArmorPenTurns' ? turns
      : field === 'partyArmorPenBuff' ? partyBuff
        : field === 'partyArmorPenApplierId' ? applierId
          : field === 'partyArmorPenSkipNextOwnerEnd' ? skipNextOwnerEnd
            : armorPenBuff;
    if (force || !PARTY_AP_OBJECT_IS(current.value, nextValue)) {
      writes[writeCount] = {
        field,
        destination: preparePartyArmorPenField(unit, unitId, field, fallback, descriptorOps),
        value: nextValue
      };
      writeCount += 1;
    }
  };

  // Stage additional fields first, so a later Party AP Proxy callback cannot
  // silently overwrite a cross-field cooldown mutation before verification.
  for (let additionalIndex = 0; additionalIndex < additionalSourceSnapshots.length; additionalIndex += 1) {
    const additional = additionalSourceSnapshots[additionalIndex];
    if (additional.length <= 4
        || PARTY_AP_OBJECT_IS(additional[1].value, additional[4])) continue;
    writes[writeCount] = {
      field: additional[0],
      destination: preparePartyArmorPenField(
        unit, unitId, additional[0], additional[2], descriptorOps
      ),
      value: additional[4]
    };
    writeCount += 1;
  }

  if (turns.value > 0) {
    if (skipNextOwnerEnd.value === true) {
      // The casting action owns this first owner-end; consume only its skip latch.
      nextSkip = false;
      stage('partyArmorPenSkipNextOwnerEnd', false, nextSkip);
    } else {
      nextTurns = turns.value - 1;
      stage('partyArmorPenTurns', 0, nextTurns);
      if (nextTurns === 0) {
        const remainingArmorPenBuff = armorPenBuff.value - partyBuff.value;
        nextArmorPenBuff = remainingArmorPenBuff > 0 ? remainingArmorPenBuff : 0;
        nextPartyBuff = 0;
        nextApplierId = null;
        stage('armorPenBuff', 0, nextArmorPenBuff);
        stage('partyArmorPenBuff', 0, nextPartyBuff);
        stage('partyArmorPenApplierId', null, nextApplierId);
      }
    }
  } else {
    // Preserve the existing owner-end normalization of the skip latch.
    nextSkip = false;
    stage('partyArmorPenSkipNextOwnerEnd', false, nextSkip, true);
  }

  // Staging the destinations uses another set of reflection calls. Recheck
  // the original source snapshot after those calls so a later Proxy trap
  // cannot silently change an earlier Party AP value between read and stage.
  validateSourceSnapshots();

  return {
    commit() {
      // Other owner-turn preflights run before this transition point. Preserve
      // the original read snapshot across that interval as well.
      validateSourceSnapshots();
      for (let writeIndex = 0; writeIndex < writeCount; writeIndex += 1) {
        writes[writeIndex].destination.validate();
      }
      // Destination reflection can re-enter the unit through a Proxy trap.
      // Revalidate the original source snapshot after the complete destination
      // pass, immediately before the separate write pass.
      validateSourceSnapshots();

      // The recipient-owner-end clock is a coupled ledger transition too:
      // expiry can decrement the clock and clear the applied buff, applier id
      // and aggregate contribution. A Proxy may acknowledge a no-op write or
      // mutate an already-written field from a later setter, so snapshot and
      // verify every source field, including fields not scheduled for change.
      const transactionSet = [];
      let transactionCount = 0;
      for (let snapshotIndex = 0; snapshotIndex < sourceSnapshots.length; snapshotIndex += 1) {
        const field = sourceSnapshots[snapshotIndex][0];
        const snapshot = sourceSnapshots[snapshotIndex][1];
        let write = null;
        let writeIndexForField = -1;
        for (let writeIndex = 0; writeIndex < writeCount; writeIndex += 1) {
          const candidate = writes[writeIndex];
          if (candidate.field === field) {
            write = candidate;
            writeIndexForField = writeIndex;
            break;
          }
        }
        const beforeDescriptor = snapshot.descriptor
          ? { ...snapshot.descriptor } : null;
        transactionSet[transactionCount] = {
          unit,
          unitId,
          field,
          writeIndex: writeIndexForField,
          beforeDescriptor,
          expectedDescriptor: write
            ? expectedPartyArmorPenDescriptor(write.destination, write.value)
            : beforeDescriptor,
          customValidationAfterWrite: sourceSnapshots[snapshotIndex][5]
        };
        transactionCount += 1;
      }

      const inspectTransaction = (completedWriteCount = writeCount) => {
        // Run callback-capable cross-state validation before reading this
        // transaction's descriptor set. The callback may re-enter the unit
        // Proxy; the complete Party AP read set below must observe any field it
        // republishes, including fields that appear earlier in transactionSet.
        for (let transactionIndex = 0; transactionIndex < transactionCount; transactionIndex += 1) {
          const row = transactionSet[transactionIndex];
          if (typeof row.customValidationAfterWrite !== 'function') continue;
          try {
            row.customValidationAfterWrite();
          } catch (cause) {
            return { write: row, reason: 'postcondition_mismatch', cause };
          }
        }

        for (let transactionIndex = 0; transactionIndex < transactionCount; transactionIndex += 1) {
          const row = transactionSet[transactionIndex];
          let actual;
          try {
            actual = PARTY_AP_GET_OWN_PROPERTY_DESCRIPTOR(unit, row.field);
          } catch (error) {
            return { write: row, reason: 'post_write_reflection_failed', cause: error };
          }
          // A write callback may mutate a different field that is still
          // scheduled later in this same transaction. Compare completed
          // writes with their next descriptors, but keep every not-yet-written
          // field pinned to its original read snapshot so the following write
          // cannot silently overwrite a cross-field callback mutation.
          const expectedDescriptor = row.writeIndex >= 0
              && row.writeIndex < completedWriteCount
            ? row.expectedDescriptor : row.beforeDescriptor;
          if (!samePartyArmorPenDescriptor(actual, expectedDescriptor)) {
            return { write: row, reason: 'postcondition_mismatch' };
          }
        }
        return null;
      };

      let writeFailure = null;
      for (let writeIndex = 0; writeIndex < writeCount; writeIndex += 1) {
        const write = writes[writeIndex];
        try {
          write.destination.write(write.value);
        } catch (error) {
          writeFailure = { write: { unitId, field: write.field }, reason: 'write_threw', cause: error };
          break;
        }
        // Inspect the mixed before/after read-set twice after each write.
        // The second pass catches a one-shot mutation caused by a later
        // descriptor trap during the first verification pass.
        writeFailure = inspectTransaction(writeIndex + 1);
        if (!writeFailure) writeFailure = inspectTransaction(writeIndex + 1);
        if (writeFailure) break;
      }

      // Retain the final complete two-pass postcondition sweep as a guard for
      // callbacks raised by the transaction's last write and verification.
      if (!writeFailure) writeFailure = inspectTransaction();
      if (!writeFailure) {
        writeFailure = inspectTransaction();
      }

      if (writeFailure) {
        let rollbackFailure = null;
        for (let transactionIndex = transactionCount - 1; transactionIndex >= 0; transactionIndex -= 1) {
          const row = transactionSet[transactionIndex];
          let alreadyRestored = false;
          try {
            alreadyRestored = samePartyArmorPenDescriptor(
              PARTY_AP_GET_OWN_PROPERTY_DESCRIPTOR(unit, row.field),
              row.beforeDescriptor
            );
          } catch (_reflectionError) {
            // An unavailable descriptor is not evidence of restoration. Still
            // attempt the original descriptor/delete; the final sweeps decide.
          }
          if (alreadyRestored) continue;

          try {
            if (row.beforeDescriptor === null) {
              PARTY_AP_REFLECT_DELETE_PROPERTY(unit, row.field);
            } else {
              PARTY_AP_REFLECT_DEFINE_PROPERTY(unit, row.field, row.beforeDescriptor);
            }
          } catch (_restoreError) {
            // The complete post-rollback sweeps are authoritative.
          }
        }

        // Verify the entire original source snapshot after every restoration
        // trap has completed. A second pass catches cross-field mutations
        // triggered by a descriptor trap in the first verification pass.
        for (let pass = 0; pass < 2; pass += 1) {
          for (let transactionIndex = 0; transactionIndex < transactionCount; transactionIndex += 1) {
            const row = transactionSet[transactionIndex];
            let actual;
            try {
              actual = PARTY_AP_GET_OWN_PROPERTY_DESCRIPTOR(unit, row.field);
            } catch (error) {
              if (rollbackFailure === null) {
                rollbackFailure = { write: row, reason: 'final_restore_reflection_failed', cause: error };
              }
              continue;
            }
            if (!samePartyArmorPenDescriptor(actual, row.beforeDescriptor)
                && rollbackFailure === null) {
              rollbackFailure = { write: row, reason: 'final_restore_postcondition_mismatch' };
            }
          }
        }

        if (rollbackFailure) {
          throw partyArmorPenTransactionError(
            'STRATEGY_PARTY_AP_ROLLBACK_FAILED',
            rollbackFailure.write,
            rollbackFailure.reason,
            rollbackFailure.cause || null
          );
        }
        if (writeFailure.write.field === 'oathShieldCooldown'
            || writeFailure.write.field === 'miracleThreadHealCut') {
          const failureReason = writeFailure.reason === 'post_write_reflection_failed'
            ? 'reflection_failure'
            : writeFailure.reason === 'write_threw' ? 'write_failure'
              : 'source_changed_during_snapshot';
          if (writeFailure.write.field === 'miracleThreadHealCut') {
            ownerTurnMiracleThreadHealCutFailure(failureReason);
          }
          ownerTurnOathShieldCooldownFailure(failureReason);
        }
        throw partyArmorPenTransactionError(
          'STRATEGY_PARTY_AP_WRITE_FAILED',
          writeFailure.write,
          writeFailure.reason,
          writeFailure.cause || null
        );
      }

      return {
        partyArmorPenTurns: nextTurns,
        partyArmorPenBuff: nextPartyBuff,
        partyArmorPenApplierId: nextApplierId,
        partyArmorPenSkipNextOwnerEnd: nextSkip,
        armorPenBuff: nextArmorPenBuff
      };
    }
  };
}

function inspectStunOwnerTurnCounter(unit, { requireWritableWhenPositive = true } = {}) {
  const field = 'stunTurns';
  const fail = reason => {
    const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'Stun owner-turn counter must be an own nonnegative safe-integer data property'
    );
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
      value: 'STRATEGY_STUN_STATUS_STATE_INVALID',
      writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
      value: field, writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
      value: reason, writable: true, enumerable: true, configurable: true
    });
    throw error;
  };
  if (!unit || typeof unit !== 'object') fail('invalid_record');
  let descriptor;
  try {
    descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
  } catch (_reflectionError) {
    fail('reflection_failure');
  }
  if (!descriptor) fail('missing_own_data');
  if (!effectsHasOwnProperty(descriptor, 'value')) fail('accessor');
  const turns = descriptor.value;
  if (typeof turns !== 'number' || !EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0) {
    fail('invalid_value');
  }
  if (requireWritableWhenPositive && turns > 0 && descriptor.writable !== true) {
    fail('not_writable');
  }
  return { turns, writable: descriptor.writable === true, descriptor };
}

function consumeStunOnOwnerTurn(unit) {
  const status = inspectStunOwnerTurnCounter(unit);
  if (status.turns === 0) return { skipped: false, remaining: 0 };
  const remaining = status.turns - 1;
  const expected = { ...status.descriptor, value: remaining };
  const fail = reason => {
    const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'Stun owner-turn counter write did not commit its captured decrement'
    );
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
      value: 'STRATEGY_STUN_STATUS_STATE_INVALID',
      writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
      value: 'stunTurns', writable: true, enumerable: true, configurable: true
    });
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
      value: reason, writable: true, enumerable: true, configurable: true
    });
    throw error;
  };
  const restoreIfOwned = () => {
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'stunTurns');
    } catch (_reflectionError) {
      fail('rollback_failure');
    }
    if (sameOwnerTurnOwnDataDescriptor(actual, status.descriptor)) return;
    // Do not overwrite a competing caller-published value. Roll back only
    // when the live descriptor is exactly the value this transition attempted.
    if (!sameOwnerTurnOwnDataDescriptor(actual, expected)) fail('rollback_failure');
    let restored = false;
    try {
      restored = EFFECTS_REFLECT_DEFINE_PROPERTY(unit, 'stunTurns', status.descriptor);
    } catch (_rollbackError) {
      fail('rollback_failure');
    }
    if (!restored) fail('rollback_failure');
    for (let pass = 0; pass < 2; pass += 1) {
      try {
        actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'stunTurns');
      } catch (_reflectionError) {
        fail('rollback_failure');
      }
      if (!sameOwnerTurnOwnDataDescriptor(actual, status.descriptor)) {
        fail('rollback_failure');
      }
    }
  };

  let accepted = false;
  try {
    accepted = EFFECTS_REFLECT_SET(unit, 'stunTurns', remaining);
  } catch (_writeError) {
    restoreIfOwned();
    fail('write_failure');
  }
  if (!accepted) {
    restoreIfOwned();
    fail('write_failure');
  }

  // A successful Proxy [[Set]] acknowledgement is not evidence that the Stun
  // clock was consumed. Verify the exact own-data postcondition twice so a
  // callback cannot silently preserve an extra skipped action.
  for (let pass = 0; pass < 2; pass += 1) {
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'stunTurns');
    } catch (_reflectionError) {
      restoreIfOwned();
      fail('write_failure');
    }
    if (!sameOwnerTurnOwnDataDescriptor(actual, expected)) {
      restoreIfOwned();
      fail('write_failure');
    }
  }
  return { skipped: true, remaining };
}
function inspectDotOwnerStartTicksApplied(unit, {
  requireWritable = false,
  requireWritableWhenTrue = false,
  errorCode = 'STRATEGY_DOT_OWNER_PHASE_STATE_INVALID'
} = {}) {
  const field = 'dotOwnerStartTicksApplied';
  const fail = reason => {
    const error = new TypeError('DoT owner-start phase marker must be an own boolean data property');
    error.code = errorCode;
    error.field = field;
    error.reason = reason;
    throw error;
  };
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(unit, field);
  } catch (_reflectionError) {
    fail('reflection_failure');
  }
  if (!descriptor) fail('missing_own_data');
  if (!effectsHasOwnProperty(descriptor, 'value')) fail('accessor');
  const value = descriptor.value;
  if (typeof value !== 'boolean') fail('invalid_value');
  const writable = descriptor.writable === true;
  if ((requireWritable || (requireWritableWhenTrue && value === true)) && !writable) {
    fail('not_writable');
  }
  return { value, writable, descriptor };
}
function inspectMiracleThreadHealCut(unit, {
  required = true,
  writable = true,
  rejectInherited = false,
  errorCode = 'STRATEGY_MIRACLE_THREAD_HEAL_CUT_STATE_INVALID',
  missingCode = errorCode,
  errorMessage = 'Miracle Thread reduction counter must be an own writable nonnegative safe-integer data property',
  missingMessage = errorMessage,
  errorConstructor = TypeError,
  returnSnapshot = false
} = {}) {
  const field = 'miracleThreadHealCut';
  const fail = reason => {
    const missing = reason === 'missing_own_data' && required;
    const error = new errorConstructor(missing ? missingMessage : errorMessage);
    error.code = missing ? missingCode : errorCode;
    error.field = field;
    error.reason = reason;
    throw error;
  };
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(unit, field);
  } catch (_reflectionError) {
    fail('reflection_failure');
  }
  if (!descriptor && rejectInherited) {
    let prototype;
    try {
      prototype = Object.getPrototypeOf(unit);
    } catch (_prototypeError) {
      fail('reflection_failure');
    }
    const seen = new Set();
    while (prototype) {
      if (seen.has(prototype)) fail('reflection_failure');
      seen.add(prototype);
      let inherited;
      try {
        inherited = Object.getOwnPropertyDescriptor(prototype, field);
      } catch (_descriptorError) {
        fail('reflection_failure');
      }
      if (inherited) fail('inherited_value');
      try {
        prototype = Object.getPrototypeOf(prototype);
      } catch (_prototypeError) {
        fail('reflection_failure');
      }
    }
  }
  if (!descriptor) {
    if (!required) return 0;
    fail('missing_own_data');
  }
  if (!effectsHasOwnProperty(descriptor, 'value')) fail('accessor');
  if (writable && descriptor.writable !== true) fail('not_writable');
  const value = descriptor.value;
  if (typeof value !== 'number' || !EFFECTS_NUMBER_IS_SAFE_INTEGER(value) || value < 0) {
    fail('invalid_value');
  }
  return returnSnapshot ? { value, descriptor } : value;
}

function ownerTurnMiracleThreadHealCutFailure(reason) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Miracle Thread reduction counter must be an own writable nonnegative safe-integer data property'
  );
  error.code = 'STRATEGY_MIRACLE_THREAD_HEAL_CUT_STATE_INVALID';
  error.field = 'miracleThreadHealCut';
  error.reason = reason;
  throw error;
}

function assertOwnerTurnMiracleThreadHealCutStable(unit, snapshot) {
  let actual;
  try {
    actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'miracleThreadHealCut') || null;
  } catch (_reflectionError) {
    ownerTurnMiracleThreadHealCutFailure('reflection_failure');
  }
  if (!sameOwnerTurnOwnDataDescriptor(actual, snapshot.descriptor)) {
    ownerTurnMiracleThreadHealCutFailure('source_changed_during_snapshot');
  }
}

function ownerTurnOathShieldCooldownFailure(reason) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Oath Shield cooldown must be an own nonnegative safe-integer data property'
  );
  error.code = 'STRATEGY_OATHSHIELD_COOLDOWN_STATE_INVALID';
  error.field = 'oathShieldCooldown';
  error.reason = reason;
  throw error;
}

function inspectOwnerTurnOathShieldCooldown(unit) {
  const field = 'oathShieldCooldown';
  let descriptor;
  try {
    descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
  } catch (_reflectionError) {
    ownerTurnOathShieldCooldownFailure('reflection_failure');
  }
  if (!descriptor) {
    const inherited = effectsHasInheritedOwnDescriptor(unit, field);
    if (inherited.status !== 'absent') {
      ownerTurnOathShieldCooldownFailure(
        inherited.status === 'present' ? 'inherited_property' : 'reflection_failure'
      );
    }
    // Preserve the legacy absent-field receipt; no decrement is needed.
    return { value: undefined, descriptor: null };
  }
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    ownerTurnOathShieldCooldownFailure('accessor');
  }
  const value = descriptor.value;
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(value) || value < 0) {
    ownerTurnOathShieldCooldownFailure('invalid_value');
  }
  if (value > 0 && descriptor.writable !== true) {
    ownerTurnOathShieldCooldownFailure('not_writable');
  }
  return { value, descriptor };
}

function assertOwnerTurnOathShieldCooldownStable(unit, snapshot) {
  let actual;
  try {
    actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'oathShieldCooldown') || null;
  } catch (_reflectionError) {
    ownerTurnOathShieldCooldownFailure('reflection_failure');
  }
  if (!sameOwnerTurnOwnDataDescriptor(actual, snapshot.descriptor)) {
    ownerTurnOathShieldCooldownFailure('source_changed_during_snapshot');
  }
}

// Taunt and Bleed each commit their own verified tuple. Owner-end also
// commits the Party AP ledger, whose final source recheck can still reject
// after either tuple has been written (for example, a later Proxy descriptor
// trap can change the Party AP source). Keep those earlier lifecycle writes
// inside the same failure boundary: if the following ledger commit rejects,
// restore both tuples to their exact pre-owner-end descriptors.
function sameOwnerTurnOwnDataDescriptor(actual, expected) {
  if (actual == null || expected == null) return actual == null && expected == null;
  return effectsHasOwnProperty(actual, 'value')
    && effectsHasOwnProperty(expected, 'value')
    && EFFECTS_OBJECT_IS(actual.value, expected.value)
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable;
}

function restoreOwnerTurnStatusDescriptors(
  unit, tauntState, bleedStatus, poisonStatus, burnStatus,
  dotOwnerPhase, oathShieldCooldownState, miracleThreadHealCutState, cause,
  expectedAfterDescriptors = null
) {
  let rollbackFailureField = null;
  const originalDescriptors = ownerTurnStatusDescriptorEntries(
    tauntState, bleedStatus, poisonStatus, burnStatus,
    dotOwnerPhase, oathShieldCooldownState, miracleThreadHealCutState
  );
  const expectedAfter = expectedAfterDescriptors || originalDescriptors;
  const rollbackRows = [];
  const expectedAfterFor = field => {
    for (let index = 0; index < expectedAfter.length; index += 1) {
      if (expectedAfter[index][0] === field) return expectedAfter[index][1] || null;
    }
    ownerTurnStatusDescriptorFailure(field, 'missing_after_snapshot');
  };
  const markConflict = field => {
    if (rollbackFailureField === null) rollbackFailureField = field;
  };
  const readDescriptor = field => {
    try {
      return EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field) || null;
    } catch (_reflectionError) {
      markConflict(field);
      return null;
    }
  };

  // Do not blindly restore a value that a caller callback changed to something
  // other than both the original descriptor and this transaction's planned
  // postcondition. That value belongs to the caller; preserve it and report the
  // conflict instead of silently overwriting it during rollback.
  for (let index = 0; index < originalDescriptors.length; index += 1) {
    const field = originalDescriptors[index][0];
    const beforeDescriptor = originalDescriptors[index][1];
    const actual = readDescriptor(field);
    const afterDescriptor = expectedAfterFor(field);
    const isBefore = sameOwnerTurnOwnDataDescriptor(actual, beforeDescriptor);
    const isAfter = sameOwnerTurnOwnDataDescriptor(actual, afterDescriptor);
    effectsAppendArrayValue(rollbackRows, {
      field,
      beforeDescriptor,
      afterDescriptor,
      expectedFinal: isBefore ? beforeDescriptor : isAfter ? beforeDescriptor : actual,
      shouldRestore: !isBefore && isAfter,
      protected: !isBefore && !isAfter
    });
    if (!isBefore && !isAfter) markConflict(field);
  }

  // Descriptor traps during the first read sweep can mutate fields already
  // visited. Reconcile a complete second sweep before deciding which writes
  // are still transaction-owned and safe to reverse.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < rollbackRows.length; index += 1) {
      const row = rollbackRows[index];
      const actual = readDescriptor(row.field);
      if (row.shouldRestore && !row.protected) {
        // A transaction-owned field is still expected to hold its planned
        // post-value until the reverse write below. Comparing it with the
        // original descriptor here would misclassify every ordinary planned
        // decrement/clear (for example a fresh Taunt skip latch true -> false)
        // as callback-published drift and skip the rollback itself.
        if (sameOwnerTurnOwnDataDescriptor(actual, row.afterDescriptor)) continue;
        if (sameOwnerTurnOwnDataDescriptor(actual, row.beforeDescriptor)) {
          // Another callback may already have restored the exact original
          // descriptor. Treat that as completed rollback, not a conflict.
          row.expectedFinal = row.beforeDescriptor;
          row.shouldRestore = false;
          continue;
        }
      } else if (sameOwnerTurnOwnDataDescriptor(actual, row.expectedFinal)) {
        continue;
      }

      // Only a descriptor which is neither this transaction's postcondition
      // nor its original value is a competing caller-published update. Keep
      // that value reachable and surface a rollback conflict rather than
      // overwriting it.
      row.expectedFinal = actual;
      row.shouldRestore = false;
      row.protected = true;
      markConflict(row.field);
    }
  }

  for (let index = rollbackRows.length - 1; index >= 0; index -= 1) {
    const row = rollbackRows[index];
    if (!row.shouldRestore || row.protected) continue;
    const actual = readDescriptor(row.field);
    if (sameOwnerTurnOwnDataDescriptor(actual, row.beforeDescriptor)) {
      row.expectedFinal = row.beforeDescriptor;
      row.shouldRestore = false;
      continue;
    }
    if (!sameOwnerTurnOwnDataDescriptor(actual, row.afterDescriptor)) {
      row.expectedFinal = actual;
      row.shouldRestore = false;
      row.protected = true;
      markConflict(row.field);
      continue;
    }
    try {
      if (row.beforeDescriptor === null) {
        EFFECTS_REFLECT_DELETE_PROPERTY(unit, row.field);
      } else {
        EFFECTS_REFLECT_DEFINE_PROPERTY(unit, row.field, row.beforeDescriptor);
      }
    } catch (_rollbackError) {
      // The complete descriptor sweeps below decide whether restoration
      // actually succeeded; a Proxy's Boolean acknowledgement is insufficient.
    }
    row.expectedFinal = row.beforeDescriptor;
  }

  // Restoration traps can mutate earlier fields. Verify both the restored
  // descriptors and any deliberately preserved caller-published descriptors
  // only after every callback-capable restoration has returned.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < rollbackRows.length; index += 1) {
      const row = rollbackRows[index];
      const actual = readDescriptor(row.field);
      if (!sameOwnerTurnOwnDataDescriptor(actual, row.expectedFinal)) {
        markConflict(row.field);
      }
    }
  }

  if (rollbackFailureField !== null) {
    const error = new EFFECTS_ERROR_CONSTRUCTOR(
      'Owner-turn status rollback found a callback-published descriptor conflict'
    );
    error.code = 'STRATEGY_OWNER_TURN_ROLLBACK_FAILED';
    error.field = rollbackFailureField;
    error.reason = 'rollback_failure';
    error.cause = cause;
    throw error;
  }
}

function ownerTurnStatusDescriptorFailure(field, reason = 'rollback_failure') {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Owner-turn status descriptors changed across a later lifecycle callback'
  );
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGY_OWNER_TURN_ROLLBACK_FAILED',
    writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
    value: field, writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
    value: reason, writable: true, enumerable: true, configurable: true
  });
  throw error;
}

function ownerTurnStatusDescriptorEntries(
  tauntState, bleedStatus, poisonStatus, burnStatus,
  dotOwnerPhase, oathShieldCooldownState, miracleThreadHealCutState
) {
  return [
    ['tauntTurnsRemaining', tauntState.descriptors.tauntTurnsRemaining],
    ['tauntSkipNextOwnerEnd', tauntState.descriptors.tauntSkipNextOwnerEnd],
    ['tauntSource', tauntState.descriptors.tauntSource],
    ['bleedStacks', bleedStatus.stacksDescriptor],
    ['bleedTurns', bleedStatus.turnsDescriptor],
    ['poisonTurns', poisonStatus.turnsDescriptor],
    ['poisoned', poisonStatus.poisonedDescriptor],
    ['burnTurns', burnStatus.descriptors.burnTurns],
    ['burnDamagePenaltyActive', burnStatus.descriptors.burnDamagePenaltyActive],
    ['burnActionPending', burnStatus.descriptors.burnActionPending],
    ['dotOwnerStartTicksApplied', dotOwnerPhase.descriptor],
    ['miracleThreadHealCut', miracleThreadHealCutState.descriptor],
    ['oathShieldCooldown', oathShieldCooldownState.descriptor]
  ];
}

function setOwnerTurnStatusDescriptorValue(expectedEntries, field, beforeDescriptor, afterValue) {
  for (let index = 0; index < expectedEntries.length; index += 1) {
    if (expectedEntries[index][0] !== field) continue;
    if (beforeDescriptor === null || beforeDescriptor === undefined) {
      if (afterValue !== undefined) ownerTurnStatusDescriptorFailure(field, 'missing_after_destination');
      return;
    }
    expectedEntries[index][1] = { ...beforeDescriptor, value: afterValue };
    return;
  }
  ownerTurnStatusDescriptorFailure(field, 'missing_snapshot');
}

function assertOwnerTurnStatusDescriptorEntries(unit, expectedEntries, { allowPendingPartyApFields = false } = {}) {
  for (let index = 0; index < expectedEntries.length; index += 1) {
    const field = expectedEntries[index][0];
    const expected = expectedEntries[index][1];
    // Party AP commits Oath cooldown and Miracle Thread as part of one
    // transaction. Its own read set verifies partial write progress; during
    // that commit, this cross-state check covers every other owner status.
    if (allowPendingPartyApFields
        && (field === 'oathShieldCooldown' || field === 'miracleThreadHealCut')) continue;
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
    } catch (_reflectionError) {
      ownerTurnStatusDescriptorFailure(field);
    }
    if (!sameOwnerTurnOwnDataDescriptor(actual, expected)) {
      ownerTurnStatusDescriptorFailure(field);
    }
  }
}

function writeDotOwnerStartPhaseMarker(unit, status) {
  if (!status.value) return;
  const before = status.descriptor;
  const expected = { ...before, value: false };
  const fail = reason => {
    const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'DoT owner-start phase marker could not be committed as part of the owner-turn prelude'
    );
    error.code = 'STRATEGY_DOT_OWNER_PHASE_STATE_INVALID';
    error.field = 'dotOwnerStartTicksApplied';
    error.reason = reason;
    throw error;
  };
  const verify = (expectedDescriptor, reason) => {
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'dotOwnerStartTicksApplied');
    } catch (_reflectionError) {
      fail('reflection_failure');
    }
    if (!sameOwnerTurnOwnDataDescriptor(actual, expectedDescriptor)) fail(reason);
  };

  // The phase marker participates in the same DoT transaction as its clocks.
  // Recheck before and after the write because descriptor traps may re-enter.
  verify(before, 'destination_changed_after_preflight');
  verify(before, 'destination_changed_after_preflight');
  let accepted = false;
  try {
    accepted = EFFECTS_REFLECT_SET(unit, 'dotOwnerStartTicksApplied', false);
  } catch (_writeError) {
    fail('write_failure');
  }
  if (!accepted) fail('write_failure');
  verify(expected, 'postcondition_mismatch');
  verify(expected, 'postcondition_mismatch');
}
function ownerTurnAdvanceReentryFailure() {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Owner-turn advancement is already executing for this combatant'
  );
  // This rejection can occur from inside a caller-owned Proxy callback.
  // Publish typed metadata as own data rather than using inherited setters.
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGY_OWNER_TURN_ADVANCE_REENTRANT',
    writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
    value: 'ownerTurnAdvance',
    writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
    value: 'in_progress',
    writable: true, enumerable: true, configurable: true
  });
  throw error;
}
function ownerTurnShieldStateFailure(field, reason, cause = null) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Owner-turn shield transition could not be committed from its captured own-data state'
  );
  error.code = 'STRATEGY_OWNER_TURN_SHIELD_STATE_INVALID';
  error.field = field;
  error.reason = reason;
  if (cause) error.cause = cause;
  throw error;
}

function ownerTurnShieldDescriptorMatches(actual, expected) {
  return timedModifierDescriptorMatches(actual || null, expected || null);
}

function prepareOwnerTurnShieldTransitionPlan(unit, shieldLedger, oath, mana, reviveShieldState, {
  manaShieldTurnsBefore,
  manaShieldLayerForReceipt,
  oathShieldLayerForReceipt,
  manaShieldResidualExpiryPolicy = null
} = {}) {
  const references = shieldLedger && shieldLedger.sourceReferences;
  const rootDescriptors = references && references.rootDescriptors;
  if (!rootDescriptors) ownerTurnShieldStateFailure('shieldLedger', 'missing_source_references');

  const readSet = [];
  const root = EFFECTS_OBJECT_CREATE(null);
  const nested = EFFECTS_OBJECT_CREATE(null);
  const addRead = (target, field, descriptor, label, expectedValue, checkValue = false) => {
    const beforeDescriptor = descriptor || null;
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, field);
    } catch (cause) {
      ownerTurnShieldStateFailure(label || field, 'reflection_failure', cause);
    }
    if (!ownerTurnShieldDescriptorMatches(actual, beforeDescriptor)) {
      ownerTurnShieldStateFailure(label || field, 'source_changed_during_preflight');
    }
    if (beforeDescriptor) {
      if (!effectsHasOwnProperty(beforeDescriptor, 'value')) {
        ownerTurnShieldStateFailure(label || field, 'accessor');
      }
      if (checkValue && !EFFECTS_OBJECT_IS(beforeDescriptor.value, expectedValue)) {
        ownerTurnShieldStateFailure(label || field, 'source_changed_during_preflight');
      }
    } else {
      const inherited = effectsHasInheritedOwnDescriptor(target, field);
      if (inherited.status !== 'absent') {
        ownerTurnShieldStateFailure(label || field,
          inherited.status === 'reflection_failure' ? 'reflection_failure' : 'inherited_property');
      }
    }
    const entry = {
      target, field, label: label || field,
      beforeDescriptor, afterDescriptor: beforeDescriptor, writeIndex: -1
    };
    effectsAppendArrayValue(readSet, entry);
    return entry;
  };

  const rootFields = [
    // inspectShieldLedger normalizes nullish aggregate/Revive fields to zero.
    // Pin their exact descriptors and identity, not the normalized numeric view.
    ['shield', false, undefined],
    ['manaShieldTurns', manaShieldTurnsBefore !== undefined, manaShieldTurnsBefore],
    ['manaShieldLayer', Boolean(mana), mana ? mana.layer : undefined],
    ['oathShieldLayer', Boolean(oath), oath ? oath.layer : undefined],
    ['reviveShieldTurns', false, undefined],
    ['reviveShieldAmount', false, undefined]
  ];
  for (let index = 0; index < rootFields.length; index += 1) {
    const field = rootFields[index][0];
    const checkValue = rootFields[index][1];
    const expectedValue = rootFields[index][2];
    root[field] = addRead(unit, field, rootDescriptors[field], field, expectedValue, checkValue);
  }

  const addLayerReads = (key, layer, fields) => {
    if (!layer) return;
    const rows = EFFECTS_OBJECT_CREATE(null);
    for (let index = 0; index < fields.length; index += 1) {
      const field = fields[index][0];
      const expectedValue = fields[index][1];
      let descriptor;
      try {
        descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(layer, field);
      } catch (cause) {
        ownerTurnShieldStateFailure(key + '.' + field, 'reflection_failure', cause);
      }
      if (!descriptor) ownerTurnShieldStateFailure(key + '.' + field, 'missing_own_data');
      if (!effectsHasOwnProperty(descriptor, 'value')) {
        ownerTurnShieldStateFailure(key + '.' + field, 'accessor');
      }
      if (!EFFECTS_OBJECT_IS(descriptor.value, expectedValue)) {
        ownerTurnShieldStateFailure(key + '.' + field, 'source_changed_during_preflight');
      }
      rows[field] = addRead(layer, field, descriptor, key + '.' + field, expectedValue, true);
    }
    nested[key] = rows;
  };

  addLayerReads('manaShieldLayer', mana && mana.layer, [
    ['remaining', mana && mana.remaining],
    ['grantedTotal', mana && mana.grantedTotal],
    ['turnsRemaining', mana && mana.turnsRemaining]
  ]);
  addLayerReads('oathShieldLayer', oath && oath.layer, [
    ['remaining', oath && oath.remaining],
    ['capacity', oath && oath.capacity],
    ['turnsRemaining', oath && oath.turnsRemaining]
  ]);

  const writes = [];
  let shieldRemainingAfterOwnerTurn = shieldLedger.aggregate;
  let shieldAggregateStaged = false;
  let manaShieldResidualExpired = 0;
  let manaShieldResidualRetainedAsGeneric = 0;
  const stage = (entry, value) => {
    if (!entry) ownerTurnShieldStateFailure('destination', 'missing_snapshot');
    const before = entry.beforeDescriptor;
    if (before) {
      if (!effectsHasOwnProperty(before, 'value')) {
        ownerTurnShieldStateFailure(entry.label, 'accessor');
      }
      if (before.writable !== true) ownerTurnShieldStateFailure(entry.label, 'not_writable');
      if (EFFECTS_OBJECT_IS(before.value, value)) return;
      entry.afterDescriptor = { ...before, value };
    } else {
      const inherited = effectsHasInheritedOwnDescriptor(entry.target, entry.field);
      if (inherited.status !== 'absent') {
        ownerTurnShieldStateFailure(entry.label,
          inherited.status === 'reflection_failure' ? 'reflection_failure' : 'inherited_property');
      }
      let extensible;
      try {
        extensible = EFFECTS_OBJECT_IS_EXTENSIBLE(entry.target);
      } catch (cause) {
        ownerTurnShieldStateFailure(entry.label, 'reflection_failure', cause);
      }
      if (!extensible) ownerTurnShieldStateFailure(entry.label, 'not_extensible');
      entry.afterDescriptor = { value, writable: true, enumerable: true, configurable: true };
    }
    entry.writeIndex = writes.length;
    effectsAppendArrayValue(writes, {
      target: entry.target, field: entry.field, label: entry.label,
      beforeDescriptor: before, afterDescriptor: entry.afterDescriptor, value
    });
  };

  const manaShieldTurnsAfter = mana ? mana.turnsRemaining - 1 : manaShieldTurnsBefore;
  let manaShieldLayerAfter = manaShieldLayerForReceipt;
  if (mana) {
    stage(root.manaShieldTurns, manaShieldTurnsAfter);
    stage(nested.manaShieldLayer.turnsRemaining, manaShieldTurnsAfter);
    if (manaShieldTurnsAfter === 0) {
      stage(root.manaShieldLayer, null);
      manaShieldLayerAfter = null;
      if (mana.remaining > 0) {
        if (manaShieldResidualExpiryPolicy === 'discard_residual') {
          manaShieldResidualExpired = mana.remaining;
          shieldRemainingAfterOwnerTurn = EFFECTS_MATH_MAX(
            0, shieldRemainingAfterOwnerTurn - manaShieldResidualExpired
          );
          stage(root.shield, shieldRemainingAfterOwnerTurn);
          shieldAggregateStaged = true;
        } else if (manaShieldResidualExpiryPolicy === 'retain_as_generic_shield') {
          manaShieldResidualRetainedAsGeneric = mana.remaining;
        }
      }
    } else {
      manaShieldLayerAfter = { ...manaShieldLayerForReceipt, turnsRemaining: manaShieldTurnsAfter };
    }
  }

  const oathTurnsAfter = oath ? oath.turnsRemaining - 1 : null;
  let oathShieldExpired = 0;
  let oathShieldLayerAfter = oathShieldLayerForReceipt;
  if (oath) {
    stage(nested.oathShieldLayer.turnsRemaining, oathTurnsAfter);
    if (oathTurnsAfter === 0) {
      oathShieldExpired = oath.remaining;
      shieldRemainingAfterOwnerTurn = EFFECTS_MATH_MAX(
        0, shieldRemainingAfterOwnerTurn - oathShieldExpired
      );
      // Preserve the established expiry order: remove the Oath contribution
      // from aggregate shield before publishing a null source layer.
      if (oathShieldExpired > 0) {
        stage(root.shield, shieldRemainingAfterOwnerTurn);
        shieldAggregateStaged = true;
      }
      stage(root.oathShieldLayer, null);
      oathShieldLayerAfter = null;
    } else {
      oathShieldLayerAfter = { ...oathShieldLayerForReceipt, turnsRemaining: oathTurnsAfter };
    }
  }

  let reviveShieldExpired = 0;
  const reviveTurnsBefore = reviveShieldState ? reviveShieldState.turnsRemaining : 0;
  if (reviveTurnsBefore > 0) {
    const reviveTurnsAfter = reviveTurnsBefore - 1;
    stage(root.reviveShieldTurns, reviveTurnsAfter);
    if (reviveTurnsAfter === 0) {
      reviveShieldExpired = reviveShieldState.remaining;
      if (reviveShieldExpired > 0) {
        shieldRemainingAfterOwnerTurn = EFFECTS_MATH_MAX(
          0, shieldRemainingAfterOwnerTurn - reviveShieldExpired
        );
        if (!shieldAggregateStaged) {
          stage(root.shield, shieldRemainingAfterOwnerTurn);
          shieldAggregateStaged = true;
        }
      }
      stage(root.reviveShieldAmount, 0);
    }
  }
  if (!shieldAggregateStaged
      && !EFFECTS_OBJECT_IS(shieldRemainingAfterOwnerTurn, shieldLedger.aggregate)) {
    stage(root.shield, shieldRemainingAfterOwnerTurn);
  }

  return {
    unit, readSet, writes,
    manaShieldTurnsAfter, manaShieldLayerAfter,
    manaShieldResidualExpiryPolicy,
    manaShieldResidualExpired,
    manaShieldResidualRetainedAsGeneric,
    oathShieldLayerAfter, oathShieldExpired, reviveShieldExpired,
    shieldRemainingAfterOwnerTurn
  };
}

function assertOwnerTurnShieldTransitionState(plan, phase, completedWriteCount = plan.writes.length) {
  for (let index = 0; index < plan.readSet.length; index += 1) {
    const row = plan.readSet[index];
    const expected = phase === 'before'
      ? row.beforeDescriptor
      : row.writeIndex >= 0 && row.writeIndex < completedWriteCount
        ? row.afterDescriptor : row.beforeDescriptor;
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(row.target, row.field);
    } catch (cause) {
      ownerTurnShieldStateFailure(row.label, 'reflection_failure', cause);
    }
    if (!ownerTurnShieldDescriptorMatches(actual, expected)) {
      ownerTurnShieldStateFailure(row.label,
        phase === 'before' ? 'source_changed_after_preflight' : 'postcondition_mismatch');
    }
    if (!expected) {
      const inherited = effectsHasInheritedOwnDescriptor(row.target, row.field);
      if (inherited.status !== 'absent') {
        ownerTurnShieldStateFailure(row.label,
          inherited.status === 'reflection_failure' ? 'reflection_failure' : 'inherited_property');
      }
    }
  }
}

function restoreOwnerTurnShieldTransition(plan, attemptedWriteCount) {
  let failure = null;
  for (let index = attemptedWriteCount - 1; index >= 0; index -= 1) {
    const write = plan.writes[index];
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(write.target, write.field);
    } catch (cause) {
      if (!failure) failure = { field: write.label, cause };
      continue;
    }
    if (ownerTurnShieldDescriptorMatches(actual, write.beforeDescriptor)) continue;
    if (!ownerTurnShieldDescriptorMatches(actual, write.afterDescriptor)) {
      if (!failure) failure = { field: write.label };
      continue;
    }
    try {
      if (write.beforeDescriptor) {
        EFFECTS_REFLECT_DEFINE_PROPERTY(write.target, write.field, write.beforeDescriptor);
      } else {
        EFFECTS_REFLECT_DELETE_PROPERTY(write.target, write.field);
      }
    } catch (cause) {
      if (!failure) failure = { field: write.label, cause };
    }
  }

  for (let pass = 0; pass < 4; pass += 1) {
    try {
      assertOwnerTurnShieldTransitionState(plan, 'before');
    } catch (cause) {
      if (!failure) failure = { field: cause.field || 'shield', cause };
    }
  }
  if (failure) ownerTurnShieldStateFailure(failure.field, 'rollback_failure', failure.cause || null);
}

function commitOwnerTurnShieldTransition(plan) {
  for (let pass = 0; pass < 4; pass += 1) {
    assertOwnerTurnShieldTransitionState(plan, 'before');
  }

  let attemptedWriteCount = 0;
  let commitFailure = null;
  for (let index = 0; index < plan.writes.length; index += 1) {
    const write = plan.writes[index];
    attemptedWriteCount = index + 1;
    let accepted = false;
    try {
      accepted = EFFECTS_REFLECT_SET(write.target, write.field, write.value);
    } catch (cause) {
      commitFailure = { field: write.label, reason: 'write_failure', cause };
      break;
    }
    if (!accepted) {
      commitFailure = { field: write.label, reason: 'write_failure' };
      break;
    }
    try {
      for (let pass = 0; pass < 2; pass += 1) {
        assertOwnerTurnShieldTransitionState(plan, 'mixed', attemptedWriteCount);
      }
    } catch (cause) {
      commitFailure = { field: cause.field || write.label, reason: 'write_failure', cause };
      break;
    }
  }

  if (!commitFailure) {
    try {
      for (let pass = 0; pass < 4; pass += 1) {
        assertOwnerTurnShieldTransitionState(plan, 'after');
      }
    } catch (cause) {
      commitFailure = { field: cause.field || 'shield', reason: 'write_failure', cause };
    }
  }

  if (commitFailure) {
    try {
      restoreOwnerTurnShieldTransition(plan, attemptedWriteCount);
    } catch (rollbackError) {
      ownerTurnShieldStateFailure(rollbackError.field || commitFailure.field, 'rollback_failure', rollbackError);
    }
    ownerTurnShieldStateFailure(commitFailure.field, commitFailure.reason, commitFailure.cause || null);
  }

  let rolledBack = false;
  return {
    rollback() {
      if (rolledBack) return;
      for (let pass = 0; pass < 4; pass += 1) {
        assertOwnerTurnShieldTransitionState(plan, 'after');
      }
      restoreOwnerTurnShieldTransition(plan, plan.writes.length);
      rolledBack = true;
    }
  };
}

function advanceOwnerTurn(unit, manaShieldResidualExpiryPolicy = null) {
  if (manaShieldResidualExpiryPolicy !== null
      && manaShieldResidualExpiryPolicy !== 'discard_residual'
      && manaShieldResidualExpiryPolicy !== 'retain_as_generic_shield') {
    throw new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'Mana Shield residual-expiry policy must be discard_residual, retain_as_generic_shield, or null'
    );
  }
  const canTrackOwnerTurnAdvance = unit !== null
    && (typeof unit === 'object' || typeof unit === 'function');
  if (canTrackOwnerTurnAdvance) {
    if (EFFECTS_OWNER_TURN_LIFECYCLE_IN_PROGRESS
        || effectsWeakSetHas(EFFECTS_OWNER_TURN_ADVANCE_IN_PROGRESS, unit)
        || effectsWeakSetHas(EFFECTS_DOT_OWNER_START_IN_PROGRESS, unit)) {
      ownerTurnAdvanceReentryFailure();
    }
    // A Proxy trap receives its raw target, not this wrapper. Install the
    // synchronous context guard before the first reflection-capable preflight.
    EFFECTS_OWNER_TURN_LIFECYCLE_IN_PROGRESS = true;
    effectsWeakSetAdd(EFFECTS_OWNER_TURN_ADVANCE_IN_PROGRESS, unit);
  }
  try {
  // Preflight the complete shield ledger before any owner-turn field changes.
  // In particular, a positive Revive shield is an isolated one-turn layer:
  // expiry must not clamp away another source or hide a malformed aggregate.
  const shieldLedger = inspectShieldLedger(unit, true);
  const reviveLayer = shieldLedger.activeLayers.find(layer => layer.key === 'revive');
  const reviveShieldState = shieldLedger.layers.find(layer => layer.key === 'revive') || null;
  if (reviveLayer && (shieldLedger.genericRemaining > SHIELD_EPSILON
      || shieldLedger.activeLayers.some(layer => layer.key !== 'revive'))) {
    const error = new Error(`${unit.id || 'unit'} active Revive shield overlaps another tracked or generic shield source; expiry allocation is unresolved`);
    error.code = 'STRATEGY_REVIVE_SHIELD_LAYER_OVERLAP_UNRESOLVED';
    error.unitId = unit.id;
    error.reviveShieldRemaining = reviveLayer.remaining;
    error.genericShieldRemaining = shieldLedger.genericRemaining;
    error.otherLayers = shieldLedger.activeLayers.filter(layer => layer.key !== 'revive').map(layer => layer.key);
    throw error;
  }
  // Called after the unit's action/skip; turn-duration effects lose time here,
  // after the upcoming action has had the full remaining duration.
  const oath = validateOathShieldLayerState(unit);
  const mana = validateManaShieldLayerState(unit);
  const oathShieldCooldownState = inspectOwnerTurnOathShieldCooldown(unit);
  const shieldRootDescriptors = shieldLedger.sourceReferences.rootDescriptors;

  // validateMana/Oath preserve their existing field/range diagnostics, but
  // they read the original nested layer objects through ordinary [[Get]].
  // Reconcile every consumed value and reference back to inspectShieldLedger's
  // earlier descriptor-only snapshot before any owner-turn write can occur.
  const findShieldLayerSnapshot = key => {
    for (let index = 0; index < shieldLedger.layers.length; index += 1) {
      if (shieldLedger.layers[index].key === key) return shieldLedger.layers[index];
    }
    return null;
  };
  const capturedManaLayer = findShieldLayerSnapshot('mana_shield');
  const capturedOathLayer = findShieldLayerSnapshot('oathshield');
  const capturedReviveLayer = findShieldLayerSnapshot('revive');
  const capturedManaRoot = shieldRootDescriptors.manaShieldLayer;
  const capturedOathRoot = shieldRootDescriptors.oathShieldLayer;
  if (Boolean(mana) !== Boolean(capturedManaLayer)
      || (mana && (!capturedManaRoot || !effectsHasOwnProperty(capturedManaRoot, 'value')
        || mana.layer !== capturedManaRoot.value
        || !EFFECTS_OBJECT_IS(mana.remaining, capturedManaLayer.remaining)
        || !EFFECTS_OBJECT_IS(mana.grantedTotal, capturedManaLayer.grantedTotal)
        || !EFFECTS_OBJECT_IS(mana.turnsRemaining, capturedManaLayer.turnsRemaining)))) {
    ownerTurnShieldStateFailure('manaShieldLayer', 'source_changed_after_preflight');
  }
  if (Boolean(oath) !== Boolean(capturedOathLayer)
      || (oath && (!capturedOathRoot || !effectsHasOwnProperty(capturedOathRoot, 'value')
        || oath.layer !== capturedOathRoot.value
        || !EFFECTS_OBJECT_IS(oath.remaining, capturedOathLayer.remaining)
        || !EFFECTS_OBJECT_IS(oath.capacity, capturedOathLayer.capacity)
        || !EFFECTS_OBJECT_IS(oath.turnsRemaining, capturedOathLayer.turnsRemaining)))) {
    ownerTurnShieldStateFailure('oathShieldLayer', 'source_changed_after_preflight');
  }
  const capturedReviveRemaining = capturedReviveLayer ? capturedReviveLayer.remaining : 0;
  if ((mana && mana.remaining > 0
      && ((capturedOathLayer && capturedOathLayer.remaining > 0) || capturedReviveRemaining > 0))
      || (oath && oath.remaining > 0 && capturedReviveRemaining > 0)) {
    ownerTurnShieldStateFailure('shieldLayers', 'overlap_unresolved');
  }
  const manaShieldTurnsDescriptor = shieldRootDescriptors.manaShieldTurns;
  if (manaShieldTurnsDescriptor
      && !effectsHasOwnProperty(manaShieldTurnsDescriptor, 'value')) {
    const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
      'Mana Shield duration counter must be an own data property'
    );
    error.code = 'STRATEGY_MANA_SHIELD_LAYER_STATE_INVALID';
    error.field = 'manaShieldTurns';
    error.reason = 'accessor';
    throw error;
  }
  const manaShieldTurnsBefore = manaShieldTurnsDescriptor
    ? manaShieldTurnsDescriptor.value : undefined;
  // Build receipts only from descriptor-derived shield-ledger values. Never
  // re-enumerate or spread the caller-owned nested Proxy layer after validation.
  const manaShieldLayerForReceipt = capturedManaLayer ? {
    remaining: capturedManaLayer.remaining,
    grantedTotal: capturedManaLayer.grantedTotal,
    turnsRemaining: capturedManaLayer.turnsRemaining
  } : null;
  const oathShieldLayerForReceipt = capturedOathLayer ? {
    remaining: capturedOathLayer.remaining,
    capacity: capturedOathLayer.capacity,
    turnsRemaining: capturedOathLayer.turnsRemaining
  } : null;
  // Captures establish a five-turn Mana Shield duration, but do not establish
  // what happens to a positive residual at expiry. Never silently delete it or
  // reclassify it as generic shield. Reject before changing any owner-turn state.
  assertManaShieldResidualExpiryResolved(shieldLedger.unitId, mana, manaShieldResidualExpiryPolicy);

  const ownerTurnShieldPlan = prepareOwnerTurnShieldTransitionPlan(
    unit, shieldLedger, oath, mana, reviveShieldState, {
      manaShieldTurnsBefore, manaShieldLayerForReceipt, oathShieldLayerForReceipt,
      manaShieldResidualExpiryPolicy
    }
  );
  let ownerTurnShieldExpectedPhase = 'before';
  const validateOwnerTurnShieldCurrent = () =>
    assertOwnerTurnShieldTransitionState(ownerTurnShieldPlan, ownerTurnShieldExpectedPhase);
  const validateOwnerTurnShieldAfter = () =>
    assertOwnerTurnShieldTransitionState(ownerTurnShieldPlan, 'after');
  const validateOwnerTurnShieldBefore = () =>
    assertOwnerTurnShieldTransitionState(ownerTurnShieldPlan, 'before');
  const poisonStatus = inspectPoisonStatus(unit);
  // Burn is consumed by both its owner-turn countdown and its outgoing-action
  // penalty latch. Capture all three fields once from own writable data before
  // any owner-turn mutation; unsafe clocks cannot silently survive decrement.
  const burnStatus = inspectBurnStatus(unit);
  const burnTurnsBefore = burnStatus.turns;
  // Bleed's clock and stack count form one lifecycle pair. Snapshot both
  // through the shared validator before any owner-end mutation or diagnostics.
  const bleedStatus = inspectBleedStatus(unit);
  const bleedTurnsBefore = bleedStatus.turns;
  const bleedStacksBefore = bleedStatus.stacks;
  // Miracle Thread is another owner-turn countdown. A safe own-data snapshot
  // prevents coercive reads and precision-loss decrements before any owner-end
  // field is mutated.
  const miracleThreadHealCutState = inspectMiracleThreadHealCut(unit, {
    returnSnapshot: true
  });
  const miracleThreadHealCutBefore = miracleThreadHealCutState.value;
  const miracleThreadHealCutAfter = miracleThreadHealCutBefore > 0
    ? miracleThreadHealCutBefore - 1 : miracleThreadHealCutBefore;
  const dotDurationBefore = {
    poisonTurns: poisonStatus.hasTurnCounter ? poisonStatus.turns : 0,
    burnTurns: burnTurnsBefore,
    bleedTurns: bleedTurnsBefore,
    bleedStacks: bleedStacksBefore
  };
  // Owner-end consumes only the detached phase value. A prepared marker also
  // needs a writable own destination before any counter/latch is changed.
  const dotOwnerPhase = inspectDotOwnerStartTicksApplied(unit, { requireWritableWhenTrue: true });
  const dotOwnerTurnWasPrepared = dotOwnerPhase.value;
  const burnTurnsAfter = dotOwnerTurnWasPrepared && burnTurnsBefore > 0
    ? burnTurnsBefore - 1 : burnTurnsBefore;
  const bleedTurnsAfter = dotOwnerTurnWasPrepared && bleedTurnsBefore > 0
    ? bleedTurnsBefore - 1 : bleedTurnsBefore;
  const bleedStacksAfter = dotOwnerTurnWasPrepared && bleedTurnsBefore > 0 && bleedTurnsAfter === 0
    ? 0 : bleedStacksBefore;
  const poisonTurnsAfter = poisonStatus.hasTurnCounter
    ? (dotOwnerTurnWasPrepared && poisonStatus.turns > 0
      ? EFFECTS_MATH_MAX(0, poisonStatus.turns - 1) : poisonStatus.turns)
    : 0;
  const tauntStateBefore = inspectTauntState(unit, `combatant ${unit.id || 'unknown'}`);
  const tauntStateAfter = {
    turns: tauntStateBefore.turns,
    skip: tauntStateBefore.skip,
    source: tauntStateBefore.source
  };
  if (tauntStateBefore.turns > 0) {
    if (tauntStateBefore.skip) {
      // Preserve the freshly applied aura through the casting action's end.
      tauntStateAfter.skip = false;
    } else {
      tauntStateAfter.turns = EFFECTS_MATH_MAX(0, tauntStateBefore.turns - 1);
      if (tauntStateAfter.turns === 0) tauntStateAfter.source = null;
    }
  }
  const tauntUpdates = EFFECTS_OBJECT_CREATE(null);
  if (tauntStateBefore.turns > 0) {
    if (tauntStateBefore.skip) {
      tauntUpdates.tauntSkipNextOwnerEnd = false;
    } else {
      tauntUpdates.tauntTurnsRemaining = tauntStateAfter.turns;
      if (tauntStateAfter.turns === 0) tauntUpdates.tauntSource = null;
    }
  }
  // Recipient-owned timed modifiers (including direct curse rows) expire at
  // this owner-end boundary. Validate the parent, slots and clocks before
  // Poison/Burn/Bleed/Miracle Thread/taunt/shield state is mutated.
  const recipientTimedEffectPlan = prepareRecipientOwnedTimedEffectPlan(unit);
  // The owner-turn DoT / Taunt / Bleed / Party AP prelude is one failure
  // boundary. Each existing writer keeps its own source validation and timing;
  // if a later tuple or Party AP reflection pass rejects, restore every exact
  // pre-prelude descriptor so no subset of these clocks consumes the turn.
  const burnUpdates = BURN_STATUS_CREATE(null);
  burnUpdates.burnActionPending = false;
  if (dotOwnerTurnWasPrepared && burnTurnsBefore > 0) {
    burnUpdates.burnTurns = burnTurnsAfter;
  }
  if (burnTurnsAfter === 0) {
    burnUpdates.burnDamagePenaltyActive = false;
  }
  const oathShieldCooldownAfter = oathShieldCooldownState.value > 0
    ? oathShieldCooldownState.value - 1 : oathShieldCooldownState.value;
  const ownerTurnStatusBeforeDescriptors = ownerTurnStatusDescriptorEntries(
    tauntStateBefore, bleedStatus, poisonStatus, burnStatus,
    dotOwnerPhase, oathShieldCooldownState, miracleThreadHealCutState
  );
  const ownerTurnStatusAfterDescriptors = ownerTurnStatusDescriptorEntries(
    tauntStateBefore, bleedStatus, poisonStatus, burnStatus,
    dotOwnerPhase, oathShieldCooldownState, miracleThreadHealCutState
  );
  // Derive the intended post-prelude values from the original descriptor
  // snapshots and the same plan used by the status writers. Never adopt the
  // live descriptors after callback-capable writes as their own baseline.
  if (tauntStateBefore.turns > 0) {
    if (tauntStateBefore.skip) {
      setOwnerTurnStatusDescriptorValue(
        ownerTurnStatusAfterDescriptors, 'tauntSkipNextOwnerEnd',
        tauntStateBefore.descriptors.tauntSkipNextOwnerEnd, false
      );
    } else {
      setOwnerTurnStatusDescriptorValue(
        ownerTurnStatusAfterDescriptors, 'tauntTurnsRemaining',
        tauntStateBefore.descriptors.tauntTurnsRemaining, tauntStateAfter.turns
      );
      if (tauntStateAfter.turns === 0) {
        setOwnerTurnStatusDescriptorValue(
          ownerTurnStatusAfterDescriptors, 'tauntSource',
          tauntStateBefore.descriptors.tauntSource, null
        );
      }
    }
  }
  if (dotOwnerTurnWasPrepared && bleedTurnsBefore > 0) {
    setOwnerTurnStatusDescriptorValue(
      ownerTurnStatusAfterDescriptors, 'bleedTurns',
      bleedStatus.turnsDescriptor, bleedTurnsAfter
    );
    if (bleedTurnsAfter === 0) {
      setOwnerTurnStatusDescriptorValue(
        ownerTurnStatusAfterDescriptors, 'bleedStacks',
        bleedStatus.stacksDescriptor, bleedStacksAfter
      );
    }
  }
  if (dotOwnerTurnWasPrepared && poisonStatus.hasTurnCounter && poisonStatus.turns > 0) {
    setOwnerTurnStatusDescriptorValue(
      ownerTurnStatusAfterDescriptors, 'poisonTurns',
      poisonStatus.turnsDescriptor, poisonTurnsAfter
    );
    if (poisonStatus.hasLegacyFlag) {
      setOwnerTurnStatusDescriptorValue(
        ownerTurnStatusAfterDescriptors, 'poisoned',
        poisonStatus.poisonedDescriptor, poisonTurnsAfter > 0
      );
    }
  }
  setOwnerTurnStatusDescriptorValue(
    ownerTurnStatusAfterDescriptors, 'burnActionPending',
    burnStatus.descriptors.burnActionPending, false
  );
  if (dotOwnerTurnWasPrepared && burnTurnsBefore > 0) {
    setOwnerTurnStatusDescriptorValue(
      ownerTurnStatusAfterDescriptors, 'burnTurns',
      burnStatus.descriptors.burnTurns, burnTurnsAfter
    );
  }
  if (burnTurnsAfter === 0) {
    setOwnerTurnStatusDescriptorValue(
      ownerTurnStatusAfterDescriptors, 'burnDamagePenaltyActive',
      burnStatus.descriptors.burnDamagePenaltyActive, false
    );
  }
  if (dotOwnerTurnWasPrepared) {
    setOwnerTurnStatusDescriptorValue(
      ownerTurnStatusAfterDescriptors, 'dotOwnerStartTicksApplied',
      dotOwnerPhase.descriptor, false
    );
  }
  const validateOwnerTurnStatusBefore = () =>
    assertOwnerTurnStatusDescriptorEntries(unit, ownerTurnStatusBeforeDescriptors);
  const validateOwnerTurnStatusAfter = () =>
    assertOwnerTurnStatusDescriptorEntries(unit, ownerTurnStatusAfterDescriptors);
  const validateOwnerTurnStatusAfterPartyApPartial = () =>
    assertOwnerTurnStatusDescriptorEntries(
      unit, ownerTurnStatusAfterDescriptors, { allowPendingPartyApFields: true }
    );
  const validateOwnerTurnShieldAndStatusBefore = () => {
    validateOwnerTurnShieldBefore();
    validateOwnerTurnStatusBefore();
  };
  const validateOwnerTurnShieldAndStatusAfter = () => {
    validateOwnerTurnShieldAfter();
    validateOwnerTurnStatusAfter();
  };
  const validateOwnerTurnShieldAndStatusAfterPartyApPartial = () => {
    validateOwnerTurnShieldAfter();
    validateOwnerTurnStatusAfterPartyApPartial();
  };

  let partyArmorPenTurnAfter = null;
  let recipientTimedEffectCommit = null;
  let ownerTurnShieldCommit = null;
  try {
    const partyArmorPenOwnerTurnPlan = preparePartyArmorPenOwnerTurnPlan(unit, [
      ['oathShieldCooldown', oathShieldCooldownState, null,
        () => assertOwnerTurnOathShieldCooldownStable(unit, oathShieldCooldownState),
        oathShieldCooldownAfter],
      ['miracleThreadHealCut', miracleThreadHealCutState, 0,
        () => assertOwnerTurnMiracleThreadHealCutStable(unit, miracleThreadHealCutState),
        miracleThreadHealCutAfter],
      ['ownerTurnShieldTransition', { descriptor: null, value: undefined }, null,
        validateOwnerTurnShieldCurrent, undefined, validateOwnerTurnShieldAndStatusAfterPartyApPartial]
    ]);
    if (tauntStateBefore.turns > 0) {
      writeTauntStatusFields(unit, tauntUpdates, tauntStateBefore);
    }
    if (dotOwnerTurnWasPrepared && bleedTurnsBefore > 0) {
      const bleedWrites = [{
        field: 'bleedTurns',
        value: bleedTurnsAfter,
        beforeDescriptor: bleedStatus.turnsDescriptor
      }];
      if (bleedTurnsAfter === 0) {
        effectsAppendArrayValue(bleedWrites, {
          field: 'bleedStacks',
          value: bleedStacksAfter,
          beforeDescriptor: bleedStatus.stacksDescriptor
        });
      }
      writeBleedDataFields(unit, bleedWrites);
    }
    if (dotOwnerTurnWasPrepared && poisonStatus.hasTurnCounter && poisonStatus.turns > 0) {
      writePoisonTurns(unit, poisonTurnsAfter, poisonStatus);
    }
    writeBurnStatusFields(unit, burnUpdates, burnStatus);
    if (dotOwnerTurnWasPrepared) {
      writeDotOwnerStartPhaseMarker(unit, dotOwnerPhase);
    }

    // The expected post-prelude set was derived from source snapshots above.
    // Two complete reads after the final callback-capable phase write ensure
    // that no earlier status was silently changed by that callback.
    validateOwnerTurnStatusAfter();
    validateOwnerTurnStatusAfter();
    ownerTurnShieldCommit = commitOwnerTurnShieldTransition(ownerTurnShieldPlan);
    ownerTurnShieldExpectedPhase = 'after';
    validateOwnerTurnShieldAndStatusAfter();

    if (recipientTimedEffectPlan) {
      recipientTimedEffectCommit = commitTimedModifierPlans(
        [recipientTimedEffectPlan], {
          retainRollback: true,
          additionalCommitValidation: validateOwnerTurnShieldAndStatusAfter,
          additionalRollbackValidation: validateOwnerTurnShieldAndStatusBefore
        }
      );
    }
    partyArmorPenTurnAfter = partyArmorPenOwnerTurnPlan.commit();
    // preparePartyArmorPenOwnerTurnPlan.commit() already performs its complete
    // transaction-set postcondition sweeps and invokes the shield/status
    // validator after each callback-capable write. Do not issue another
    // descriptor read after it returns: that would run outside the Party AP
    // rollback boundary and could mutate the committed ledger after its own
    // final verification.
  } catch (ownerTurnCommitError) {
    let statusRollbackError = null;
    try {
      restoreOwnerTurnStatusDescriptors(
        unit, tauntStateBefore, bleedStatus, poisonStatus, burnStatus,
        dotOwnerPhase, oathShieldCooldownState, miracleThreadHealCutState,
        ownerTurnCommitError,
        ownerTurnStatusAfterDescriptors
      );
    } catch (rollbackError) {
      statusRollbackError = rollbackError;
    }

    let shieldRollbackError = null;
    if (ownerTurnShieldCommit) {
      try {
        ownerTurnShieldCommit.rollback();
      } catch (rollbackError) {
        shieldRollbackError = rollbackError;
      }
    }
    ownerTurnShieldExpectedPhase = 'before';

    let timedEffectRollbackError = null;
    if (recipientTimedEffectCommit) {
      try {
        recipientTimedEffectCommit.rollback();
      } catch (rollbackError) {
        timedEffectRollbackError = rollbackError;
      }
    }
    // commitTimedModifierPlans may reject before returning a retained rollback
    // handle. Recheck the entire pre-owner-end status/shield descriptor set
    // after every rollback callback regardless of which inner commit failed.
    let finalStateRollbackError = null;
    try {
      validateOwnerTurnShieldAndStatusBefore();
    } catch (rollbackError) {
      finalStateRollbackError = rollbackError;
    }

    // Prefer the first rollback failure produced by the owner-status restore:
    // it already carries the original Party AP/inner-commit error as its cause.
    // The final cross-state sweep can report the same conflict again, but must
    // not replace that causal error with a later, secondary rollback exception.
    const rollbackError = statusRollbackError || finalStateRollbackError
      || shieldRollbackError || timedEffectRollbackError;
    if (rollbackError) {
      const secondaryRollbackErrors = [];
      if (statusRollbackError && statusRollbackError !== rollbackError) {
        effectsAppendArrayValue(secondaryRollbackErrors, statusRollbackError);
      }
      if (finalStateRollbackError && finalStateRollbackError !== rollbackError) {
        effectsAppendArrayValue(secondaryRollbackErrors, finalStateRollbackError);
      }
      if (shieldRollbackError && shieldRollbackError !== rollbackError) {
        effectsAppendArrayValue(secondaryRollbackErrors, shieldRollbackError);
      }
      if (timedEffectRollbackError && timedEffectRollbackError !== rollbackError) {
        effectsAppendArrayValue(secondaryRollbackErrors, timedEffectRollbackError);
      }
      if (secondaryRollbackErrors.length > 0) {
        EFFECTS_OBJECT_DEFINE_PROPERTY(rollbackError, 'rollbackFailures', {
          value: secondaryRollbackErrors,
          writable: true, enumerable: false, configurable: true
        });
      }
      // Preserve rollbackError.cause: the primary status error points at the
      // original failed Party AP transaction, not a secondary rollback check.
      throw rollbackError;
    }
    throw ownerTurnCommitError;
  }
  const dotDurationAfter = {
    poisonTurns: poisonTurnsAfter,
    burnTurns: burnTurnsAfter,
    bleedTurns: bleedTurnsAfter,
    bleedStacks: bleedStacksAfter
  };
  const manaShieldTurnsAfter = ownerTurnShieldPlan.manaShieldTurnsAfter;
  const manaShieldLayerAfter = ownerTurnShieldPlan.manaShieldLayerAfter;
  const manaShieldResidualExpired = ownerTurnShieldPlan.manaShieldResidualExpired;
  const manaShieldResidualRetainedAsGeneric = ownerTurnShieldPlan.manaShieldResidualRetainedAsGeneric;
  const oathShieldExpired = ownerTurnShieldPlan.oathShieldExpired;
  const oathShieldLayerAfter = ownerTurnShieldPlan.oathShieldLayerAfter;
  const reviveShieldExpired = ownerTurnShieldPlan.reviveShieldExpired;
  return { oathShieldCooldown: oathShieldCooldownAfter, manaShieldTurns: manaShieldTurnsAfter,
    manaShieldLayer: manaShieldLayerAfter,
    manaShieldResidualExpiryPolicy,
    manaShieldResidualExpired,
    manaShieldResidualRetainedAsGeneric,
    oathShieldExpired, reviveShieldExpired,
    oathShieldLayer: oathShieldLayerAfter,
    // Use the Burn tuple's committed snapshot; its dedicated regression and
    // lifecycle receipt fix are consolidated here from the narrow Burn PR.
    burnActionPending: burnUpdates.burnActionPending,
    dotDurationClock: dotOwnerTurnWasPrepared ? 'recipient_owner_turn_end' : 'owner_start_not_applied',
    dotDurationBefore, dotDurationAfter, dotOwnerStartTicksApplied: dotOwnerTurnWasPrepared ? false : dotOwnerPhase.value,
    partyArmorPenTurns: partyArmorPenTurnAfter.partyArmorPenTurns,
    partyArmorPenSkipNextOwnerEnd: partyArmorPenTurnAfter.partyArmorPenSkipNextOwnerEnd,
    partyArmorPenApplierId: partyArmorPenTurnAfter.partyArmorPenApplierId,
    tauntTurnsRemaining: tauntStateAfter.turns,
    tauntSkipNextOwnerEnd: tauntStateAfter.skip,
    tauntSource: tauntStateAfter.source,
    effects: recipientTimedEffectPlan ? recipientTimedEffectPlan.nextEffects.length : 0 };
  } finally {
    if (canTrackOwnerTurnAdvance) {
      effectsWeakSetDelete(EFFECTS_OWNER_TURN_ADVANCE_IN_PROGRESS, unit);
      EFFECTS_OWNER_TURN_LIFECYCLE_IN_PROGRESS = false;
    }
  }
}
function isValidTimedModifierApplierId(value) {
  return (typeof value === 'string'
      && EFFECTS_REFLECT_APPLY(EFFECTS_STRING_TRIM, value, []).length > 0)
    || (typeof value === 'number' && EFFECTS_NUMBER_IS_FINITE(value));
}

function assertTimedModifierApplierId(value) {
  if (isValidTimedModifierApplierId(value)) return value;
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(
    'Timed modifier applier ID must be a nonempty string or finite number'
  );
  error.code = 'STRATEGY_TIMED_MODIFIER_APPLIER_ID_INVALID';
  error.field = 'applierId';
  error.reason = 'invalid_identity';
  throw error;
}

function timedModifierApplierIdKey(value) {
  return typeof value === 'string' ? value : EFFECTS_STRING_CONSTRUCTOR(value);
}

function applyTimedModifier(unit, key, multiplier, turns, source = 'unknown', applierId = null) {
  if (!key || (!key.endsWith('_add') && !(multiplier >= 0)) || !EFFECTS_NUMBER_IS_FINITE(multiplier) || !EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 1) throw new TypeError('Invalid timed modifier');
  if (applierId != null) assertTimedModifierApplierId(applierId);
  unit.effects = unit.effects || [];
  unit.effects.push({ key, multiplier, turns, source, applierId });
  return unit.effects[unit.effects.length - 1];
}
function activeModifier(unit, key) {
  if (key === 'outgoing_damage') return activeOutgoingDamageModifier(unit);
  if (key === 'damage_taken') return activeDamageTakenModifier(unit);
  return (unit.effects || []).filter(fx => fx.key === key && fx.turns > 0).reduce((v, fx) => v * fx.multiplier, 1);
}

/**
 * Resolve the combat outgoing-status lane.
 *
 * Captured timelines show that outgoing_damage effects are competing status
 * values, not independent multipliers: repeated Varkhoryn -10% applications
 * remain 0.90; Elemental Dominion -15% plus Burn -10% remains 0.85; equal
 * Varkhoryn/Burn -10% remains 0.90; and Burn suppresses an active +16% Arcane
 * Sacrifice grant. Penalties take precedence and the strongest penalty wins.
 * When no penalty is active, the strongest active boost wins. Unknown source
 * names are ordinary members of this lane; source identity does not gate math.
 *
 * `outgoingMultiplier` is deliberately NOT included here. Capture formulas
 * expose it as a separate additive contribution (e.g. combat lane 0.90 plus
 * Kuraihong +0.0875 gives total outgoing 0.9875).
 */
function activeOutgoingDamageModifier(unit) {
  if (!unit || typeof unit !== 'object') return 1;
  const values = [];
  const effectRows = EFFECTS_ARRAY_IS_ARRAY(unit.effects) ? unit.effects : [];
  for (let effectIndex = 0; effectIndex < effectRows.length; effectIndex += 1) {
    const effect = effectRows[effectIndex];
    if (!effect || effect.key !== 'outgoing_damage' || !(Number(effect.turns) > 0)) continue;
    const multiplier = Number(effect.multiplier);
    if (!EFFECTS_NUMBER_IS_FINITE(multiplier) || multiplier < 0) {
      throw new TypeError(`Invalid active outgoing_damage multiplier: ${String(effect.multiplier)}`);
    }
    values.push(multiplier);
  }
  if (unit.combatOutgoingMultiplier != null) {
    const multiplier = Number(unit.combatOutgoingMultiplier);
    if (!EFFECTS_NUMBER_IS_FINITE(multiplier) || multiplier < 0) {
      throw new TypeError(`Invalid combatOutgoingMultiplier: ${String(unit.combatOutgoingMultiplier)}`);
    }
    values.push(multiplier);
  }
  const burnPenaltyActive = (Number(unit.burnTurns || 0) > 0 && unit.burnDamagePenaltyActive !== false)
    || unit.burnActionPending === true;
  if (burnPenaltyActive) values.push(0.90);

  const penalties = values.filter(value => value < 1);
  if (penalties.length) return EFFECTS_MATH_MIN(...penalties);
  const boosts = values.filter(value => value > 1);
  return boosts.length ? EFFECTS_MATH_MAX(...boosts) : 1;
}
/**
 * Resolve competing incoming-damage status effects with a deterministic
 * source-agnostic fallback. R131's selected captures establish Rampage's
 * recipient/value/duration branches, but do not calibrate simultaneous
 * reduction/vulnerability precedence. The current policy chooses the strongest
 * vulnerability first, otherwise the strongest reduction. Unknown source
 * names do not change the arithmetic.
 */
function activeDamageTakenModifier(unit) {
  if (!unit || typeof unit !== 'object') return 1;
  const values = [];
  const effectRows = EFFECTS_ARRAY_IS_ARRAY(unit.effects) ? unit.effects : [];
  for (let effectIndex = 0; effectIndex < effectRows.length; effectIndex += 1) {
    const effect = effectRows[effectIndex];
    if (!effect || effect.key !== 'damage_taken' || !(Number(effect.turns) > 0)) continue;
    const multiplier = Number(effect.multiplier);
    if (!EFFECTS_NUMBER_IS_FINITE(multiplier) || multiplier < 0) {
      throw new TypeError(`Invalid active damage_taken multiplier: ${String(effect.multiplier)}`);
    }
    values.push(multiplier);
  }
  const vulnerabilities = values.filter(value => value > 1);
  if (vulnerabilities.length) return EFFECTS_MATH_MAX(...vulnerabilities);
  const reductions = values.filter(value => value < 1);
  return reductions.length ? EFFECTS_MATH_MIN(...reductions) : 1;
}
function activeAdditiveModifier(unit, key) {
  return (unit.effects || []).filter(fx => fx.key === key && fx.turns > 0).reduce((v, fx) => v + fx.multiplier, 0);
}
function activeModifierFrom(unit, key, applierId) {
  return (unit.effects || []).filter(fx => fx.key === key && fx.turns > 0 && String(fx.applierId) === String(applierId)).reduce((v, fx) => v * fx.multiplier, 1);
}
function timedModifierStateError(unitIndex, effectIndex, field, reason) {
  const error = new TypeError('Timed modifier state is invalid');
  error.code = 'STRATEGY_TIMED_MODIFIER_STATE_INVALID';
  error.unitIndex = unitIndex;
  error.effectIndex = effectIndex;
  error.field = field;
  error.reason = reason;
  return error;
}

function timedModifierDescriptorMatches(actual, expected) {
  // Descriptor APIs represent an absent own slot as undefined; our staged
  // write set normalizes that same absence to null.
  if (!actual || !expected) return !actual && !expected;
  const actualHasValue = effectsHasOwnProperty(actual, 'value');
  const expectedHasValue = effectsHasOwnProperty(expected, 'value');
  if (actualHasValue !== expectedHasValue) return false;
  const payloadMatches = actualHasValue
    ? EFFECTS_OBJECT_IS(actual.value, expected.value)
    : actual.get === expected.get && actual.set === expected.set;
  return payloadMatches
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable;
}

function inspectTimedModifierCommitDestination(write, expectedDescriptor, mismatchReason) {
  let actual;
  try {
    actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(write.target, write.field);
  } catch (_reflectionError) {
    return { write, reason: 'reflection_failure' };
  }
  // Object.getOwnPropertyDescriptor returns undefined for an absent own
  // field; the preflight plan uses null as its internal absence sentinel.
  // Normalize only that sentinel pair so ordinary combatants without an
  // effects array can still enter the transaction.
  if (actual === undefined) actual = null;
  if (!timedModifierDescriptorMatches(actual, expectedDescriptor)) {
    return { write, reason: mismatchReason };
  }
  if (write.kind === 'effects' && expectedDescriptor === null) {
    const inherited = effectsHasInheritedOwnDescriptor(write.target, write.field);
    if (inherited.status !== 'absent') {
      return { write, reason: inherited.status === 'reflection_failure'
        ? 'reflection_failure' : mismatchReason };
    }
    let extensible;
    try {
      extensible = EFFECTS_OBJECT_IS_EXTENSIBLE(write.target);
    } catch (_reflectionError) {
      return { write, reason: 'reflection_failure' };
    }
    if (!extensible) return { write, reason: mismatchReason };
  }
  return null;
}

function inspectTimedModifierSourceArrays(plans, mismatchReason) {
  for (let planIndex = 0; planIndex < plans.length; planIndex += 1) {
    const plan = plans[planIndex];
    if (!plan.sourceEffectsArray) continue;
    let lengthDescriptor;
    try {
      lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        plan.sourceEffectsArray, 'length'
      );
    } catch (_reflectionError) {
      return {
        write: { unitIndex: plan.unitIndex, effectIndex: null, field: 'effects.length' },
        reason: mismatchReason
      };
    }
    if (!timedModifierDescriptorMatches(lengthDescriptor, plan.sourceEffectsLengthDescriptor)) {
      return {
        write: { unitIndex: plan.unitIndex, effectIndex: null, field: 'effects.length' },
        reason: mismatchReason
      };
    }
    for (let slotIndex = 0; slotIndex < plan.sourceEffectsSlots.length; slotIndex += 1) {
      const expected = plan.sourceEffectsSlots[slotIndex];
      let current;
      try {
        current = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          plan.sourceEffectsArray, expected.field
        );
      } catch (_reflectionError) {
        return {
          write: { unitIndex: plan.unitIndex, effectIndex: expected.effectIndex, field: 'effects[' + expected.field + ']' },
          reason: mismatchReason
        };
      }
      if (!timedModifierDescriptorMatches(current, expected.descriptor)) {
        return {
          write: { unitIndex: plan.unitIndex, effectIndex: expected.effectIndex, field: 'effects[' + expected.field + ']' },
          reason: mismatchReason
        };
      }
    }

    // Filter decisions also depend on row fields that may not be write targets
    // (for example, a zero-turn row is omitted, and a positive applier-owned
    // row is retained). Pin those consumed descriptors too, otherwise a later
    // callback could reactivate an omitted row or reclassify an owner clock
    // without changing the source array's indexed slot.
    const sourceEffectFields = plan.sourceEffectFields || [];
    for (let fieldIndex = 0; fieldIndex < sourceEffectFields.length; fieldIndex += 1) {
      const expected = sourceEffectFields[fieldIndex];
      let current;
      try {
        current = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(expected.effect, expected.field);
      } catch (_reflectionError) {
        return {
          write: { unitIndex: plan.unitIndex, effectIndex: expected.effectIndex, field: expected.field },
          reason: mismatchReason
        };
      }
      if (!timedModifierDescriptorMatches(current, expected.descriptor)) {
        return {
          write: { unitIndex: plan.unitIndex, effectIndex: expected.effectIndex, field: expected.field },
          reason: mismatchReason
        };
      }
      if (expected.descriptor === null) {
        const inherited = effectsHasInheritedOwnDescriptor(expected.effect, expected.field);
        if (inherited.status !== 'absent') {
          return {
            write: { unitIndex: plan.unitIndex, effectIndex: expected.effectIndex, field: expected.field },
            reason: mismatchReason
          };
        }
      }
    }
  }
  return null;
}

function inspectTimedModifierWriteDestinations(allWrites, expectedKey, mismatchReason) {
  for (let index = 0; index < allWrites.length; index += 1) {
    const write = allWrites[index];
    const failure = inspectTimedModifierCommitDestination(
      write, write[expectedKey], mismatchReason
    );
    if (failure) return failure;
  }
  return null;
}

function commitTimedModifierPlans(plans, { retainRollback = false, additionalCommitValidation = null, additionalRollbackValidation = null } = {}) {
  const counterWrites = [];
  const parentWrites = [];
  for (let planIndex = 0; planIndex < plans.length; planIndex += 1) {
    const plan = plans[planIndex];
    for (let updateIndex = 0; updateIndex < plan.counterUpdates.length; updateIndex += 1) {
      const update = plan.counterUpdates[updateIndex];
      effectsAppendArrayValue(counterWrites, {
        kind: 'counter',
        target: update.effect,
        field: 'turns',
        beforeDescriptor: update.beforeDescriptor,
        nextDescriptor: { ...update.beforeDescriptor, value: update.nextTurns },
        unitIndex: update.unitIndex,
        effectIndex: update.effectIndex
      });
    }

    // A duplicate combatant reference can appear in a caller-supplied list.
    // Its own-data snapshot produces the same replacement array; commit that
    // parent slot once rather than invalidating the second plan's old descriptor.
    let duplicateParent = false;
    for (let priorIndex = 0; priorIndex < parentWrites.length; priorIndex += 1) {
      if (parentWrites[priorIndex].target === plan.unit) {
        duplicateParent = true;
        break;
      }
    }
    if (duplicateParent) continue;
    const beforeDescriptor = plan.effectsDescriptor;
    effectsAppendArrayValue(parentWrites, {
      kind: 'effects',
      target: plan.unit,
      field: 'effects',
      beforeDescriptor: beforeDescriptor || null,
      nextDescriptor: beforeDescriptor
        ? { ...beforeDescriptor, value: plan.nextEffects }
        : { value: plan.nextEffects, writable: true, enumerable: true, configurable: true },
      unitIndex: plan.unitIndex,
      effectIndex: null
    });
  }

  const allWrites = [];
  for (let index = 0; index < counterWrites.length; index += 1) {
    effectsAppendArrayValue(allWrites, counterWrites[index]);
  }
  for (let index = 0; index < parentWrites.length; index += 1) {
    effectsAppendArrayValue(allWrites, parentWrites[index]);
  }
  const inspectWritesAndSources = (
    expectedKey, writeMismatchReason, sourceMismatchReason = writeMismatchReason,
    sourceFirst = false
  ) => {
    // Both reflection surfaces are caller-controlled callbacks. The
    // alternating sweeps provide bounded drift detection around commit and
    // rollback; they do not make arbitrary cross-object Proxy side effects
    // atomic. A trap on the terminal reflection can still mutate a source or
    // destination already inspected in that phase. Supported runtime state
    // is JSON-derived own-data input; accessors, inherited and malformed
    // fields are rejected, while drift observed by these checks aborts or
    // rolls back the transition.
    if (sourceFirst) {
      const sourceFailure = inspectTimedModifierSourceArrays(plans, sourceMismatchReason);
      if (sourceFailure) return sourceFailure;
      return inspectTimedModifierWriteDestinations(allWrites, expectedKey, writeMismatchReason);
    }
    const writeFailure = inspectTimedModifierWriteDestinations(
      allWrites, expectedKey, writeMismatchReason
    );
    if (writeFailure) return writeFailure;
    return inspectTimedModifierSourceArrays(plans, sourceMismatchReason);
  };

  // Reflection traps used during the snapshot phase may have changed an
  // earlier row or parent after it was first inspected. Recheck the complete
  // write set before its first mutation.
  for (let pass = 0; pass < 4; pass += 1) {
    const failure = inspectWritesAndSources(
      'beforeDescriptor', 'source_changed_after_preflight', 'source_changed_after_preflight',
      pass % 2 === 1
    );
    if (failure) {
      throw timedModifierStateError(
        failure.write.unitIndex, failure.write.effectIndex,
        failure.write.field, failure.reason
      );
    }
    if (typeof additionalCommitValidation === 'function') {
      try {
        additionalCommitValidation();
      } catch (cause) {
        throw timedModifierStateError(
          0, null, 'ownerTurnShield', 'additional_state_changed'
        );
      }
    }
  }

  let commitFailure = null;
  const applyWrites = writes => {
    for (let index = 0; index < writes.length; index += 1) {
      const write = writes[index];
      let accepted = false;
      try {
        accepted = EFFECTS_REFLECT_SET(write.target, write.field, write.nextDescriptor.value);
      } catch (_writeError) {
        commitFailure = { write, reason: 'write_failure' };
        return;
      }
      if (!accepted) {
        commitFailure = { write, reason: 'write_failure' };
        return;
      }
      const mismatch = inspectTimedModifierCommitDestination(
        write, write.nextDescriptor, 'write_failure'
      );
      if (mismatch) {
        commitFailure = mismatch;
        return;
      }
    }
  };

  applyWrites(counterWrites);
  if (!commitFailure) applyWrites(parentWrites);
  if (!commitFailure) {
    for (let pass = 0; pass < 4; pass += 1) {
      commitFailure = inspectWritesAndSources(
        'nextDescriptor', 'write_failure', 'source_changed_during_commit',
        pass % 2 === 1
      );
      if (!commitFailure && typeof additionalCommitValidation === 'function') {
        try {
          additionalCommitValidation();
        } catch (cause) {
          commitFailure = {
            write: { unitIndex: 0, effectIndex: null, field: 'ownerTurnShield' },
            reason: 'additional_state_changed',
            cause
          };
        }
      }
      if (commitFailure) break;
    }
  }
  if (!commitFailure) {
    if (!retainRollback) return undefined;
    let rolledBack = false;
    return {
      rollback() {
        if (rolledBack) return;

        // The owner-turn prelude can still fail after timed rows have committed
        // (for example, the coupled Party AP transaction can reject). Restore
        // only while every destination still contains this transaction's exact
        // postcondition and the original source arrays remain unchanged.
        let preconditionFailure = null;
        for (let pass = 0; pass < 4; pass += 1) {
          preconditionFailure = inspectWritesAndSources(
            'nextDescriptor',
            'rollback_destination_changed',
            'rollback_source_changed',
            pass % 2 === 1
          );
          if (preconditionFailure) break;
        }
        if (preconditionFailure) {
          throw timedModifierStateError(
            preconditionFailure.write.unitIndex,
            preconditionFailure.write.effectIndex,
            preconditionFailure.write.field,
            'rollback_failure'
          );
        }

        for (let index = parentWrites.length - 1; index >= 0; index -= 1) {
          const write = parentWrites[index];
          try {
            if (write.beforeDescriptor) {
              EFFECTS_REFLECT_DEFINE_PROPERTY(write.target, write.field, write.beforeDescriptor);
            } else {
              EFFECTS_REFLECT_DELETE_PROPERTY(write.target, write.field);
            }
          } catch (_rollbackError) {
            // The full post-rollback read set below is authoritative.
          }
        }
        for (let index = counterWrites.length - 1; index >= 0; index -= 1) {
          const write = counterWrites[index];
          try {
            EFFECTS_REFLECT_DEFINE_PROPERTY(write.target, write.field, write.beforeDescriptor);
          } catch (_rollbackError) {
            // The full post-rollback read set below is authoritative.
          }
        }

        let rollbackFailure = null;
        for (let pass = 0; pass < 4; pass += 1) {
          rollbackFailure = inspectWritesAndSources(
            'beforeDescriptor',
            'rollback_failure',
            'source_changed_during_rollback',
            pass % 2 === 1
          );
          if (!rollbackFailure && typeof additionalRollbackValidation === 'function') {
            try {
              additionalRollbackValidation();
            } catch (cause) {
              rollbackFailure = {
                write: { unitIndex: 0, effectIndex: null, field: 'ownerTurnShield' },
                reason: 'rollback_failure',
                cause
              };
            }
          }
          if (rollbackFailure) break;
        }
        if (rollbackFailure) {
          throw timedModifierStateError(
            rollbackFailure.write.unitIndex,
            rollbackFailure.write.effectIndex,
            rollbackFailure.write.field,
            'rollback_failure'
          );
        }
        rolledBack = true;
      }
    };
  }

  // A later Proxy write can invalidate an earlier row or parent. Restore every
  // captured destination, not just the last attempted write, then verify the
  // complete original set after all rollback traps have run.
  for (let index = parentWrites.length - 1; index >= 0; index -= 1) {
    const write = parentWrites[index];
    try {
      if (write.beforeDescriptor) {
        EFFECTS_REFLECT_DEFINE_PROPERTY(write.target, write.field, write.beforeDescriptor);
      } else {
        EFFECTS_REFLECT_DELETE_PROPERTY(write.target, write.field);
      }
    } catch (_rollbackError) {
      // Final descriptor verification classifies rollback success.
    }
  }
  for (let index = counterWrites.length - 1; index >= 0; index -= 1) {
    const write = counterWrites[index];
    try {
      EFFECTS_REFLECT_DEFINE_PROPERTY(write.target, write.field, write.beforeDescriptor);
    } catch (_rollbackError) {
      // Final descriptor verification classifies rollback success.
    }
  }
  let rollbackFailure = null;
  let sourceRollbackFailure = null;
  for (let pass = 0; pass < 4; pass += 1) {
    const rollbackCheck = inspectWritesAndSources(
      'beforeDescriptor',
      'rollback_failure',
      'source_changed_during_rollback',
      pass % 2 === 1
    );
    if (rollbackCheck) {
      if (rollbackCheck.reason === 'source_changed_during_rollback') {
        sourceRollbackFailure = rollbackCheck;
      } else {
        rollbackFailure = rollbackCheck;
      }
      break;
    }
  }
  const alreadyReportedSourceChange = commitFailure.reason === 'source_changed_during_commit';
  const failure = rollbackFailure
    || (sourceRollbackFailure && !alreadyReportedSourceChange ? sourceRollbackFailure : null)
    || commitFailure;
  const failureReason = rollbackFailure ? 'rollback_failure'
    : failure === sourceRollbackFailure ? sourceRollbackFailure.reason
      : commitFailure.reason;
  throw timedModifierStateError(
    failure.write.unitIndex,
    failure.write.effectIndex,
    failure.write.field,
    failureReason
  );
}


function readTimedModifierOwnField(record, field, unitIndex, effectIndex) {
  let descriptor;
  try {
    descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(record, field);
  } catch (_reflectionError) {
    throw timedModifierStateError(unitIndex, effectIndex, field, 'reflection_failure');
  }
  if (!descriptor) {
    const inherited = effectsHasInheritedOwnDescriptor(record, field);
    if (inherited.status === 'reflection_failure') {
      throw timedModifierStateError(unitIndex, effectIndex, field, 'reflection_failure');
    }
    if (inherited.status === 'present') {
      throw timedModifierStateError(unitIndex, effectIndex, field, 'inherited');
    }
    return { present: false, descriptor: null, value: undefined };
  }
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    throw timedModifierStateError(unitIndex, effectIndex, field, 'accessor');
  }
  return { present: true, descriptor, value: descriptor.value };
}

function prepareRecipientOwnedTimedEffectPlan(unit) {
  const unitIndex = 0;
  const effectsField = readTimedModifierOwnField(unit, 'effects', unitIndex, null);
  if (!effectsField.present || effectsField.value == null) return null;
  if (!EFFECTS_ARRAY_IS_ARRAY(effectsField.value)) {
    throw timedModifierStateError(unitIndex, null, 'effects', 'invalid_value');
  }
  if (effectsField.descriptor.writable !== true) {
    throw timedModifierStateError(unitIndex, null, 'effects', 'not_writable');
  }

  const effectRows = effectsField.value;
  let lengthDescriptor;
  try {
    lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(effectRows, 'length');
  } catch (_reflectionError) {
    throw timedModifierStateError(unitIndex, null, 'effects.length', 'reflection_failure');
  }
  if (!lengthDescriptor || !effectsHasOwnProperty(lengthDescriptor, 'value')
      || !EFFECTS_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value) || lengthDescriptor.value < 0) {
    throw timedModifierStateError(unitIndex, null, 'effects.length', 'invalid_value');
  }

  const nextEffects = [];
  const counterUpdates = [];
  const sourceEffectsSlots = [];
  const sourceEffectFields = [];
  for (let effectIndex = 0; effectIndex < lengthDescriptor.value; effectIndex += 1) {
    const slot = readTimedModifierOwnField(effectRows, EFFECTS_STRING_CONSTRUCTOR(effectIndex), unitIndex, effectIndex);
    if (!slot.present) {
      throw timedModifierStateError(unitIndex, effectIndex, 'effects', 'missing_array_slot');
    }
    effectsAppendArrayValue(sourceEffectsSlots, {
      field: EFFECTS_STRING_CONSTRUCTOR(effectIndex),
      effectIndex,
      descriptor: slot.descriptor
    });
    const effect = slot.value;
    if (!effect || typeof effect !== 'object' || EFFECTS_ARRAY_IS_ARRAY(effect)) {
      throw timedModifierStateError(unitIndex, effectIndex, 'effect', 'invalid_value');
    }

    const turnsField = readTimedModifierOwnField(effect, 'turns', unitIndex, effectIndex);
    if (!turnsField.present) {
      // Preserve the old filter behavior for rows with no duration; inherited
      // duration values are rejected by readTimedModifierOwnField().
      effectsAppendArrayValue(sourceEffectFields, {
        effect, effectIndex, field: 'turns', descriptor: turnsField.descriptor
      });
      continue;
    }
    const turns = turnsField.value;
    if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0) {
      throw timedModifierStateError(unitIndex, effectIndex, 'turns', 'not_nonnegative_safe_integer');
    }
    if (turns === 0) {
      effectsAppendArrayValue(sourceEffectFields, {
        effect, effectIndex, field: 'turns', descriptor: turnsField.descriptor
      });
      continue;
    }

    const applierField = readTimedModifierOwnField(effect, 'applierId', unitIndex, effectIndex);
    effectsAppendArrayValue(sourceEffectFields, {
      effect, effectIndex, field: 'applierId', descriptor: applierField.descriptor
    });
    if (applierField.value != null) {
      if (!isValidTimedModifierApplierId(applierField.value)) {
        throw timedModifierStateError(unitIndex, effectIndex, 'applierId', 'invalid_identity');
      }
      effectsAppendArrayValue(sourceEffectFields, {
        effect, effectIndex, field: 'turns', descriptor: turnsField.descriptor
      });
      effectsAppendArrayValue(nextEffects, effect);
      continue;
    }
    if (turnsField.descriptor.writable !== true) {
      throw timedModifierStateError(unitIndex, effectIndex, 'turns', 'not_writable');
    }

    const nextTurns = turns - 1;
    effectsAppendArrayValue(counterUpdates, {
      effect,
      nextTurns,
      beforeDescriptor: turnsField.descriptor,
      unitIndex,
      effectIndex
    });
    if (nextTurns > 0) effectsAppendArrayValue(nextEffects, effect);
  }

  // Retain the source container and every indexed slot in the same transaction
  // as the row counters and replacement parent. A later owner-end callback
  // must not append/replace a timed row after this snapshot and have the stale
  // filtered array discard the caller-published change.
  return {
    unit,
    unitIndex,
    nextEffects,
    counterUpdates,
    effectsDescriptor: effectsField.descriptor,
    sourceEffectsArray: effectRows,
    sourceEffectsLengthDescriptor: lengthDescriptor,
    sourceEffectsSlots,
    sourceEffectFields
  };
}

function advanceApplierAction(units, applierId, {
  eligibleEffectRows = null,
  advanceAegis = true
} = {}) {
  if (eligibleEffectRows !== null && !(eligibleEffectRows instanceof EFFECTS_WEAKSET_CONSTRUCTOR)) {
    throw new TypeError('eligibleEffectRows must be a WeakSet when supplied');
  }
  if (typeof advanceAegis !== 'boolean') {
    throw new TypeError('advanceAegis must be boolean');
  }
  assertTimedModifierApplierId(applierId);
  let unitList;
  if (EFFECTS_ARRAY_IS_ARRAY(units)) {
    unitList = [];
    for (let index = 0; index < units.length; index += 1) {
      effectsWriteArrayIndex(unitList, index, units[index]);
    }
  } else {
    unitList = EFFECTS_ARRAY_FROM(units || []);
  }
  const expired = [];
  const plans = [];
  const applierKey = timedModifierApplierIdKey(applierId);

  // Validate every stored timer and every destination before changing the
  // first row. This also covers imported/legacy rows that bypassed
  // applyTimedModifier(); an unsafe integer such as 2 ** 53 cannot be
  // decremented reliably and must not silently remain active forever.
  for (let unitIndex = 0; unitIndex < unitList.length; unitIndex += 1) {
    const unit = unitList[unitIndex];
    if (!unit || typeof unit !== 'object' || EFFECTS_ARRAY_IS_ARRAY(unit)) {
      throw timedModifierStateError(unitIndex, null, 'effects', 'invalid_unit');
    }
    const effectsField = readTimedModifierOwnField(unit, 'effects', unitIndex, null);
    const effects = effectsField.present ? effectsField.value : [];
    if (effects != null && !EFFECTS_ARRAY_IS_ARRAY(effects)) {
      throw timedModifierStateError(unitIndex, null, 'effects', 'invalid_value');
    }
    const effectRows = effects || [];
    if (effectsField.present && effectsField.descriptor.writable !== true) {
      throw timedModifierStateError(unitIndex, null, 'effects', 'not_writable');
    }
    if (!effectsField.present) {
      let extensible;
      try {
        extensible = Object.isExtensible(unit);
      } catch (_reflectionError) {
        throw timedModifierStateError(unitIndex, null, 'effects', 'reflection_failure');
      }
      if (!extensible) {
        throw timedModifierStateError(unitIndex, null, 'effects', 'not_extensible');
      }
    }

    let lengthDescriptor;
    try {
      lengthDescriptor = Object.getOwnPropertyDescriptor(effectRows, 'length');
    } catch (_reflectionError) {
      throw timedModifierStateError(unitIndex, null, 'effects.length', 'reflection_failure');
    }
    if (!lengthDescriptor || !effectsHasOwnProperty(lengthDescriptor, 'value')
        || !EFFECTS_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value) || lengthDescriptor.value < 0) {
      throw timedModifierStateError(unitIndex, null, 'effects.length', 'invalid_value');
    }

    const nextEffects = [];
    const counterUpdates = [];
    const sourceEffectsSlots = [];
    const sourceEffectsArray = effects != null && EFFECTS_ARRAY_IS_ARRAY(effects)
      ? effectRows : null;
    for (let effectIndex = 0; effectIndex < lengthDescriptor.value; effectIndex += 1) {
      const slot = readTimedModifierOwnField(effectRows, String(effectIndex), unitIndex, effectIndex);
      effectsAppendArrayValue(sourceEffectsSlots, {
        field: String(effectIndex), effectIndex, descriptor: slot.descriptor
      });
      if (!slot.present) {
        throw timedModifierStateError(unitIndex, effectIndex, 'effects', 'missing_array_slot');
      }
      const effect = slot.value;
      if (!effect || typeof effect !== 'object' || EFFECTS_ARRAY_IS_ARRAY(effect)) {
        throw timedModifierStateError(unitIndex, effectIndex, 'effect', 'invalid_value');
      }

      const turnsField = readTimedModifierOwnField(effect, 'turns', unitIndex, effectIndex);
      if (!turnsField.present) {
        // The old filter discarded rows with no duration. Keep that cleanup
        // behavior, but do not accept a duration inherited from a prototype.
        continue;
      }
      const turns = turnsField.value;
      if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 0) {
        throw timedModifierStateError(unitIndex, effectIndex, 'turns', 'not_nonnegative_safe_integer');
      }
      if (turns === 0) continue;

      const applierField = readTimedModifierOwnField(effect, 'applierId', unitIndex, effectIndex);
      const ownerId = applierField.value;
      if (ownerId != null && !isValidTimedModifierApplierId(ownerId)) {
        throw timedModifierStateError(unitIndex, effectIndex, 'applierId', 'invalid_identity');
      }
      // Native non-attack resolvers may create a new timed modifier during
      // this action. Their caller can restrict advancement to the exact row
      // objects present before resolver execution so a new grant keeps its
      // full first-action duration.
      const existedBeforeAction = eligibleEffectRows === null || eligibleEffectRows.has(effect);
      const advances = existedBeforeAction && ownerId != null
        && timedModifierApplierIdKey(ownerId) === applierKey;
      if (!advances) {
        effectsAppendArrayValue(nextEffects, effect);
        continue;
      }
      if (turnsField.descriptor.writable !== true) {
        throw timedModifierStateError(unitIndex, effectIndex, 'turns', 'not_writable');
      }

      const nextTurns = turns - 1;
      effectsAppendArrayValue(counterUpdates, {
        effect, nextTurns, beforeDescriptor: turnsField.descriptor,
        unitIndex, effectIndex
      });
      if (nextTurns > 0) {
        effectsAppendArrayValue(nextEffects, effect);
      } else {
        const targetField = readTimedModifierOwnField(unit, 'id', unitIndex, effectIndex);
        const sourceField = readTimedModifierOwnField(effect, 'source', unitIndex, effectIndex);
        const keyField = readTimedModifierOwnField(effect, 'key', unitIndex, effectIndex);
        effectsAppendArrayValue(expired, {
          targetId: targetField.value,
          source: sourceField.value,
          key: keyField.value
        });
      }
    }
    effectsAppendArrayValue(plans, {
      unit, unitIndex, nextEffects, counterUpdates,
      effectsDescriptor: effectsField.present ? effectsField.descriptor : null,
      sourceEffectsArray,
      sourceEffectsLengthDescriptor: sourceEffectsArray ? lengthDescriptor : null,
      sourceEffectsSlots
    });
  }

  // Commit only after the entire roster passed validation. Counter and parent
  // writes share one descriptor-verified transaction: a Proxy may acknowledge a
  // no-op write or mutate a sibling after that sibling's local check.
  commitTimedModifierPlans(plans);

  // Keep the established owner-action Aegis lifecycle invocation. The
  // transaction itself recognizes only privately branded empty ledgers as
  // no-op participants; all nonempty/untrusted ledgers retain full validation.
  const aegisOwnedParticipants = [];
  if (advanceAegis) {
    for (let index = 0; index < unitList.length; index += 1) {
      const unit = unitList[index];
      if (unit && typeof unit === 'object'
          && effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, unit)) {
        effectsAppendArrayValue(aegisOwnedParticipants, unit);
      }
    }
  }
  if (aegisOwnedParticipants.length) {
    const aegisExpired = advanceAegisProtectionAction(aegisOwnedParticipants, applierId);
    for (let aegisIndex = 0; aegisIndex < aegisExpired.length; aegisIndex += 1) {
      const link = aegisExpired[aegisIndex];
      effectsAppendArrayValue(expired, {
        targetId: link.recipientId,
        source: link.source,
        key: 'aegis_protection',
        protectorId: link.protectorId
      });
    }
  }
  return expired;
}

function readReviveRateOption(options, key, defaultValue, minimumExclusive) {
  const descriptor = Object.getOwnPropertyDescriptor(options, key);
  if (!descriptor) {
    // Defaults apply only when the option is truly absent, not when a value
    // is inherited from the caller's prototype.
    if (key in options) return null;
    return defaultValue;
  }
  // Only own data properties with actual finite numeric values are accepted.
  // Inspect the descriptor so accessors cannot coerce or side-effect the call.
  if (!effectsHasOwnProperty(descriptor, 'value')
      || typeof descriptor.value !== 'number' || !EFFECTS_NUMBER_IS_FINITE(descriptor.value)) {
    return null;
  }
  const value = descriptor.value;
  if ((minimumExclusive ? value <= 0 : value < 0) || value > 1) return null;
  return value;
}

function reviveUnit(target, options = {}) {
  if (!options || typeof options !== 'object' || EFFECTS_ARRAY_IS_ARRAY(options)) {
    throw new TypeError('Revive options must be an object');
  }
  const { source = 'Revive' } = options;
  const hpRate = readReviveRateOption(options, 'hpRate', 0.10, true);
  const shieldRate = readReviveRateOption(options, 'shieldRate', 0.10, false);
  if (target && typeof target === 'object' && target.slotVacant === true) {
    const error = new Error('a vacant initiative slot is not a defeated combatant and cannot be Revived');
    error.code = 'STRATEGY_REVIVE_VACANT_SLOT';
    throw error;
  }
  if (!target || typeof target !== 'object' || EFFECTS_ARRAY_IS_ARRAY(target)) {
    return { revived: false, reason: 'target_not_dead_or_invalid_rates' };
  }
  // The native legal-action catalog requires an explicit defeated state
  // (alive=false, hp=0). Keep the public effect primitive at the same trust
  // boundary: a malformed imported target must not be revived merely because
  // its alive flag is false or missing while positive HP remains.
  const targetStateValid = typeof target.maxHP === 'number' && EFFECTS_NUMBER_IS_FINITE(target.maxHP)
    && target.maxHP > 0
    && typeof target.hp === 'number' && EFFECTS_NUMBER_IS_FINITE(target.hp)
    && target.hp >= 0 && target.hp <= target.maxHP
    && typeof target.alive === 'boolean'
    && target.alive === (target.hp > 0);
  if (!targetStateValid) {
    const error = new Error('Revive target requires finite in-range HP/maxHP and an alive flag consistent with HP');
    error.code = 'STRATEGY_REVIVE_TARGET_STATE_INVALID';
    error.unitId = target.id == null ? null : String(target.id);
    error.hp = target.hp;
    error.maxHP = target.maxHP;
    error.alive = target.alive;
    throw error;
  }
  // A direct effect call must not overwrite a malformed imported shield
  // ledger. Native transitions also validate this state, but reviveUnit is a
  // public effect primitive and must enforce the same precondition itself.
  inspectShieldLedger(target);
  validateOathShieldLayerState(target);
  validateManaShieldLayerState(target);
  validateDivineBarrierLayerState(target);
  validateRunicMomentumLayerState(target);
  validateRuneboundSlashLayerState(target);
  validateRadiantGuardShieldLayerState(target);
  validateSacredOathShieldLayerState(target);
  validateRadiantGuardSacredOathBundleState(target);
  if (target.alive === true || hpRate === null || shieldRate === null) {
    return { revived: false, reason: 'target_not_dead_or_invalid_rates' };
  }
  // A depleted Revive shield still owns its one-turn clock. Reapplying Revive
  // before that recipient clock expires would silently refresh/reset an
  // unobserved duration. Keep this edge fail-closed; a new Revive is allowed
  // after the prior recipient-owner-turn clock reaches zero.
  if (target.reviveShieldTurns > 0 && Number(target.reviveShieldAmount || 0) <= SHIELD_EPSILON) {
    const error = new Error('Revive cannot regrant while a depleted prior Revive shield clock is still active; refresh semantics are unresolved');
    error.code = 'STRATEGY_REVIVE_REGRANT_UNRESOLVED';
    error.unitId = target.id == null ? null : String(target.id);
    error.reviveShieldTurns = target.reviveShieldTurns;
    error.reviveShieldAmount = target.reviveShieldAmount;
    throw error;
  }
  // Captured Revive formula rows store integer-rounded 10% HP and shield.
  // The target must be dead; the revive shield is isolated from concurrent
  // shield grants until its one full recipient owner turn has elapsed.
  if ((Number(target.shield) || 0) > 0 || (Number(target.reviveShieldAmount) || 0) > 0
      || (target.oathShieldLayer && target.oathShieldLayer.turnsRemaining > 0)
      || (target.manaShieldLayer && target.manaShieldLayer.turnsRemaining > 0)
      || (target.runicMomentumLayer && target.runicMomentumLayer.remaining > 0)
      || (target.runeboundSlashLayer && target.runeboundSlashLayer.remaining > 0)
      || (target.coGrantShieldBundle && target.coGrantShieldBundle.remaining > 0)
      || (target.radiantGuardShieldLayer && target.radiantGuardShieldLayer.remaining > 0)
      || (target.sacredOathShieldLayer && target.sacredOathShieldLayer.remaining > 0)
      || (target.radiantGuardSacredOathBundle && target.radiantGuardSacredOathBundle.remaining > 0)) {
    const error = new Error('Revive target retains a shield or an active revive-shield clock before revival; shield replacement/stacking is not established');
    error.code = 'STRATEGY_REVIVE_PREEXISTING_SHIELD_UNRESOLVED';
    throw error;
  }
  target.hp = jsRound(target.maxHP * hpRate);
  target.shield = jsRound(target.maxHP * shieldRate);
  target.reviveShieldAmount = target.shield;
  target.reviveShieldTurns = 1;
  target.alive = target.hp > 0;
  return { revived: target.alive, hpAdded: target.hp, shieldAdded: target.shield,
    hpRate, shieldRate, shieldDurationFullTurns: 1, expiryClock: 'recipient_owner_turn', source };
}
function hasInheritedCriticalCurseOption(options, key) {
  // Do not use `key in options` here: a Proxy has trap is arbitrary caller
  // code. Walk the prototype chain through descriptors only, with a hard
  // bound and cycle detection so hostile getPrototypeOf traps cannot loop.
  const maxPrototypeDepth = 32;
  const seenPrototypes = effectsSetFromArray([options]);
  let prototype;
  try {
    prototype = Object.getPrototypeOf(options);
  } catch (_reflectionError) {
    throw new TypeError('Invalid critical curse');
  }
  let depth = 0;
  while (prototype !== null) {
    if (seenPrototypes.has(prototype) || depth >= maxPrototypeDepth) {
      throw new TypeError('Invalid critical curse');
    }
    seenPrototypes.add(prototype);
    depth += 1;
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(prototype, key);
    } catch (_reflectionError) {
      throw new TypeError('Invalid critical curse');
    }
    if (descriptor) return true;
    try {
      prototype = Object.getPrototypeOf(prototype);
    } catch (_reflectionError) {
      throw new TypeError('Invalid critical curse');
    }
  }
  return false;
}

function readOwnCriticalCurseOption(options, key, fallback, { defaultOnUndefined = true } = {}) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(options, key);
  } catch (_reflectionError) {
    throw new TypeError('Invalid critical curse');
  }
  if (!descriptor) {
    if (hasInheritedCriticalCurseOption(options, key)) {
      throw new TypeError('Invalid critical curse');
    }
    return fallback;
  }
  if (!effectsHasOwnProperty(descriptor, 'value')) {
    throw new TypeError('Invalid critical curse');
  }
  return defaultOnUndefined && descriptor.value === undefined ? fallback : descriptor.value;
}

function readOwnCriticalCursePenalty(options, key, fallback, maximum = null) {
  const value = readOwnCriticalCurseOption(options, key, fallback, { defaultOnUndefined: false });
  if (typeof value !== 'number' || !EFFECTS_NUMBER_IS_FINITE(value) || value < 0
      || (maximum !== null && value > maximum)) {
    throw new TypeError('Invalid critical curse');
  }
  return value;
}

function applyCritCurse(target, options = {}) {
  if (options === null || (typeof options !== 'object' && typeof options !== 'function')) {
    throw new TypeError('Invalid critical curse');
  }
  // Snapshot every consumed option from own data descriptors before either
  // timed modifier is appended. Inherited/accessor/proxy [[Get]] values cannot
  // alter the applied duration, penalty or diagnostic source.
  const chancePenalty = readOwnCriticalCursePenalty(options, 'chancePenalty', 0.30, 1);
  const damagePenalty = readOwnCriticalCursePenalty(options, 'damagePenalty', 0.60);
  const turns = readOwnCriticalCurseOption(options, 'turns', 1);
  const source = readOwnCriticalCurseOption(options, 'source', 'Varkhoryn');
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 1) throw new TypeError('Invalid critical curse');
  if (source != null && typeof source !== 'string') throw new TypeError('Invalid critical curse');
  applyTimedModifier(target, 'crit_chance_add', -chancePenalty, turns, source);
  applyTimedModifier(target, 'crit_damage_add', -damagePenalty, turns, source);
  return { applied: true, chancePenalty, damagePenalty, turns, source };
}

// Varkhoryn has eight separately logged outcomes. The named outcome is
// supplied by the caller; the engine does not invent an 1-in-8 draw.
function applyVarkhorynCurse(target, options = {}) {
  if (options === null || (typeof options !== 'object' && typeof options !== 'function')) {
    throw new TypeError('Varkhoryn curse options must be an object');
  }
  // Match the critical-curse own-data boundary: direct callers, not only the
  // Engine's detached proc snapshots, must not execute option getters.
  const curse = readOwnCriticalCurseOption(options, 'curse', null);
  const turns = readOwnCriticalCurseOption(options, 'turns', 1);
  const source = readOwnCriticalCurseOption(options, 'source', 'Varkhoryn');
  if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(turns) || turns < 1) throw new TypeError('Varkhoryn duration must be a positive safe integer');
  if (curse != null && typeof curse !== 'string') throw new TypeError('Varkhoryn curse outcome must be a string or nullish');
  if (source != null && typeof source !== 'string') throw new TypeError('Varkhoryn curse source must be a string or nullish');
  const known = effectsSetFromArray(['attack_down', 'defense_down', 'final_damage_down',
    'crit_rate_down', 'crit_damage_down', 'poison', 'bleed', 'burn']);
  if (!known.has(curse)) return { applied: false, status: 'unknown_curse_outcome', curse: curse || null };
  switch (curse) {
    case 'attack_down': applyTimedModifier(target, 'attack_core', 0.80, turns, source); break;
    case 'defense_down': applyTimedModifier(target, 'defense_core', 0.80, turns, source); break;
    case 'final_damage_down': applyTimedModifier(target, 'outgoing_damage', 0.90, turns, source); break;
    case 'crit_rate_down': applyTimedModifier(target, 'crit_chance_add', -0.30, turns, source); break;
    case 'crit_damage_down': applyTimedModifier(target, 'crit_damage_add', -0.60, turns, source); break;
    case 'poison': addPoison(target, turns); break;
    case 'bleed': addBleed(target, 1, turns); break;
    case 'burn': addBurn(target, turns); break;
  }
  return { applied: true, curse, turns, source };
}
function assertEngineOwnedBlackSkyRainParticipant(participant, label) {
  // Engine-only identity capability prevents Proxy wrappers from intercepting
  // the post-damage queue publication or the participant preflight.
  if (!participant || typeof participant !== 'object'
      || EFFECTS_ARRAY_IS_ARRAY(participant)
      || !effectsWeakSetHas(ENGINE_OWNED_AEGIS_COMBATANTS, participant)) {
    blackSkyRainQueueFailure('participant_untrusted',
      'Black Sky rain ' + label + ' must be an Engine-owned combatant');
  }
  let prototype;
  try {
    prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(participant);
  } catch (_reflectionError) {
    blackSkyRainQueueFailure('participant_reflection_failure',
      'Black Sky rain ' + label + ' prototype could not be inspected');
  }
  if (prototype !== EFFECTS_OBJECT_PROTOTYPE && prototype !== null) {
    blackSkyRainQueueFailure('participant_prototype_invalid',
      'Black Sky rain ' + label + ' must retain its Engine-owned ordinary prototype');
  }
}
function blackSkyRainQueueFailure(reason, message, field = null) {
  const error = new EFFECTS_TYPE_ERROR_CONSTRUCTOR(message);
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'code', {
    value: 'STRATEGY_BLACK_SKY_RAIN_QUEUE_INPUT_INVALID',
    writable: true, enumerable: true, configurable: true
  });
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'reason', {
    value: reason, writable: true, enumerable: true, configurable: true
  });
  if (field !== null) {
    EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'field', {
      value: field, writable: true, enumerable: true, configurable: true
    });
  }
  throw error;
}
const BLACK_SKY_RAIN_ROW_FIELDS = [
  'targetId', 'damage', 'turnsRemaining', 'poisonedMultiplier'
];
function prepareBlackSkyRainQueueCommit(owner, targetId, effect) {
  // Queue publication happens after immediate damage, so the only possible
  // post-damage write is to this exact Engine-owned, non-Proxy combatant.
  assertEngineOwnedBlackSkyRainParticipant(owner, 'owner');

  const field = 'blackSkyRainQueue';
  let ownerDescriptor;
  try {
    ownerDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(owner, field);
  } catch (_reflectionError) {
    blackSkyRainQueueFailure('owner_reflection_failure',
      'Black Sky rain owner queue destination could not be inspected');
  }
  if (ownerDescriptor) {
    if (!effectsHasOwnProperty(ownerDescriptor, 'value')) {
      blackSkyRainQueueFailure('owner_accessor',
        'Black Sky rain owner queue destination must be an own data property');
    }
    if (ownerDescriptor.writable !== true) {
      blackSkyRainQueueFailure('owner_not_writable',
        'Black Sky rain owner queue destination must be writable before target damage');
    }
  } else {
    const inherited = effectsHasInheritedOwnDescriptor(owner, field);
    if (inherited.status !== 'absent') {
      blackSkyRainQueueFailure('owner_inherited_or_uninspectable',
        'Black Sky rain owner queue destination must not be inherited or uninspectable');
    }
    let extensible;
    try {
      extensible = EFFECTS_OBJECT_IS_EXTENSIBLE(owner);
    } catch (_reflectionError) {
      blackSkyRainQueueFailure('owner_reflection_failure',
        'Black Sky rain owner extensibility could not be inspected');
    }
    if (!extensible) {
      blackSkyRainQueueFailure('owner_not_extensible',
        'Black Sky rain owner must be extensible before creating its queue');
    }
  }

  if (ownerDescriptor && !EFFECTS_ARRAY_IS_ARRAY(ownerDescriptor.value)) {
    blackSkyRainQueueFailure('queue_shape_invalid',
      'An existing Black Sky rain queue destination must contain an ordinary array');
  }
  const originalQueue = ownerDescriptor ? ownerDescriptor.value : null;
  const stagedQueue = new EFFECTS_ARRAY_CONSTRUCTOR();
  let prior = null;
  let priorDescriptors = null;
  let matchedPrior = false;
  let effectStaged = false;
  const stagedRows = new EFFECTS_ARRAY_CONSTRUCTOR();
  if (originalQueue) {
    let queuePrototype;
    let lengthDescriptor;
    try {
      queuePrototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(originalQueue);
      lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(originalQueue, 'length');
    } catch (_reflectionError) {
      blackSkyRainQueueFailure('queue_reflection_failure',
        'Black Sky rain queue structure could not be inspected');
    }
    if (queuePrototype !== EFFECTS_ARRAY_CONSTRUCTOR.prototype
        || !lengthDescriptor || !effectsHasOwnProperty(lengthDescriptor, 'value')
        || !EFFECTS_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
        || lengthDescriptor.value < 0
        || lengthDescriptor.value > EFFECTS_NATIVE_SNAPSHOT_MAX_ARRAY_LENGTH) {
      blackSkyRainQueueFailure('queue_shape_invalid',
        'Black Sky rain queue must be a bounded ordinary array');
    }

    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      let slot;
      try {
        slot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          originalQueue, EFFECTS_STRING_CONSTRUCTOR(index));
      } catch (_reflectionError) {
        blackSkyRainQueueFailure('queue_reflection_failure',
          'Black Sky rain queue row could not be inspected');
      }
      if (!slot || !effectsHasOwnProperty(slot, 'value')) {
        blackSkyRainQueueFailure('queue_row_invalid',
          'Black Sky rain queue rows must be dense own-data entries');
      }
      const row = slot.value;
      if (!row || typeof row !== 'object' || EFFECTS_ARRAY_IS_ARRAY(row)) {
        blackSkyRainQueueFailure('queue_row_invalid',
          'Black Sky rain queue rows must be ordinary own-data records');
      }
      let rowPrototype;
      try {
        rowPrototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(row);
      } catch (_reflectionError) {
        blackSkyRainQueueFailure('queue_row_reflection_failure',
          'Black Sky rain queue row prototype could not be inspected');
      }
      if (rowPrototype !== EFFECTS_OBJECT_PROTOTYPE && rowPrototype !== null) {
        blackSkyRainQueueFailure('queue_row_shape_invalid',
          'Black Sky rain queue rows must have an ordinary or null prototype');
      }

      const rowDescriptors = EFFECTS_OBJECT_CREATE(null);
      for (let fieldIndex = 0; fieldIndex < BLACK_SKY_RAIN_ROW_FIELDS.length; fieldIndex += 1) {
        const rowField = BLACK_SKY_RAIN_ROW_FIELDS[fieldIndex];
        let rowDescriptor;
        try {
          rowDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(row, rowField);
        } catch (_reflectionError) {
          blackSkyRainQueueFailure('queue_row_reflection_failure',
            'Black Sky rain queue row fields could not be inspected');
        }
        if (!rowDescriptor || rowDescriptor.enumerable !== true
            || !effectsHasOwnProperty(rowDescriptor, 'value')) {
          blackSkyRainQueueFailure('queue_row_invalid',
            'Black Sky rain queue rows require enumerable own-data fields');
        }
        rowDescriptors[rowField] = rowDescriptor;
      }
      const rowTargetId = rowDescriptors.targetId.value;
      if (typeof rowTargetId !== 'string'
          || !(rowDescriptors.damage.value >= 0)
          || !EFFECTS_NUMBER_IS_FINITE(rowDescriptors.damage.value)
          || !EFFECTS_NUMBER_IS_SAFE_INTEGER(rowDescriptors.turnsRemaining.value)
          || rowDescriptors.turnsRemaining.value < 0
          || !(rowDescriptors.poisonedMultiplier.value >= 0)
          || !EFFECTS_NUMBER_IS_FINITE(rowDescriptors.poisonedMultiplier.value)) {
        blackSkyRainQueueFailure('queue_row_invalid',
          'Black Sky rain queue row values do not satisfy the lifecycle contract');
      }

      if (!matchedPrior && rowTargetId === targetId) {
        matchedPrior = true;
        // Preserve reference identity only for exact rows issued by this
        // module. A restored/caller-owned row may be a Proxy: never pass it to
        // defineProperty. Replace its slot in the staged queue with the new
        // Engine-issued row, leaving the original queue/row untouched.
        if (effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_ROWS, row)) {
          for (let fieldIndex = 0; fieldIndex < BLACK_SKY_RAIN_ROW_FIELDS.length; fieldIndex += 1) {
            const rowField = BLACK_SKY_RAIN_ROW_FIELDS[fieldIndex];
            if (rowDescriptors[rowField].writable !== true) {
              blackSkyRainQueueFailure('queue_row_not_writable',
                'A matching Engine-issued Black Sky rain row must be writable before target damage');
            }
          }
          prior = row;
          priorDescriptors = rowDescriptors;
          effectsAppendArrayValue(stagedQueue, row);
        } else {
          effectsAppendArrayValue(stagedQueue, effect);
          effectStaged = true;
        }
      } else if (effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_ROWS, row)) {
        // Exact module-issued rows are immutable by external aliasing policy
        // and may safely retain identity in the next staged queue.
        effectsAppendArrayValue(stagedQueue, row);
      } else {
        // Reflection above captured all four values without property reads.
        // Detach restored/caller-owned rows so later ticks cannot execute
        // Proxy get/set traps or observe mutations through external aliases.
        const stagedRow = {
          targetId: rowDescriptors.targetId.value,
          damage: rowDescriptors.damage.value,
          turnsRemaining: rowDescriptors.turnsRemaining.value,
          poisonedMultiplier: rowDescriptors.poisonedMultiplier.value
        };
        effectsAppendArrayValue(stagedQueue, stagedRow);
        effectsAppendArrayValue(stagedRows, stagedRow);
      }
    }
  }
  if (!matchedPrior) {
    effectsAppendArrayValue(stagedQueue, effect);
    effectStaged = true;
  }
  return {
    ownerDescriptor,
    stagedQueue,
    prior,
    priorDescriptors,
    effect,
    effectStaged,
    stagedRows,
    refreshed: matchedPrior,
    updatedFields: [],
    ownerCommitted: false
  };
}
function assertBlackSkyRainQueueDestinationUnchanged(owner, prepared) {
  const field = 'blackSkyRainQueue';
  const expected = prepared.ownerDescriptor;
  let actual;
  try {
    actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(owner, field);
  } catch (_reflectionError) {
    blackSkyRainQueueFailure('owner_reflection_failure',
      'Black Sky rain owner queue destination could not be revalidated');
  }
  if (expected) {
    if (!actual || !effectsHasOwnProperty(actual, 'value')
        || actual.value !== expected.value
        || actual.writable !== expected.writable
        || actual.enumerable !== expected.enumerable
        || actual.configurable !== expected.configurable) {
      blackSkyRainQueueFailure('owner_destination_changed',
        'Black Sky rain owner queue destination changed during preflight');
    }
    return;
  }
  if (actual) {
    blackSkyRainQueueFailure('owner_destination_changed',
      'Black Sky rain owner queue destination was created during preflight');
  }
  const inherited = effectsHasInheritedOwnDescriptor(owner, field);
  if (inherited.status !== 'absent') {
    blackSkyRainQueueFailure('owner_destination_changed',
      'Black Sky rain owner queue destination became inherited or uninspectable');
  }
  let extensible;
  try {
    extensible = EFFECTS_OBJECT_IS_EXTENSIBLE(owner);
  } catch (_reflectionError) {
    blackSkyRainQueueFailure('owner_reflection_failure',
      'Black Sky rain owner extensibility could not be revalidated');
  }
  if (!extensible) {
    blackSkyRainQueueFailure('owner_destination_changed',
      'Black Sky rain owner became non-extensible during preflight');
  }
}
function restoreBlackSkyRainPriorRow(prepared) {
  if (!prepared.prior) return;
  for (let index = prepared.updatedFields.length - 1; index >= 0; index -= 1) {
    const field = prepared.updatedFields[index];
    try {
      EFFECTS_OBJECT_DEFINE_PROPERTY(prepared.prior, field, prepared.priorDescriptors[field]);
    } catch (_rollbackError) {
      blackSkyRainQueueFailure('queue_row_rollback_failed',
        'Black Sky rain row refresh could not be rolled back after rejected target damage');
    }
  }
  prepared.updatedFields.length = 0;
}
function updateBlackSkyRainPriorRow(prepared) {
  if (!prepared.prior) return;
  for (let index = 0; index < BLACK_SKY_RAIN_ROW_FIELDS.length; index += 1) {
    const field = BLACK_SKY_RAIN_ROW_FIELDS[index];
    const descriptor = prepared.priorDescriptors[field];
    try {
      EFFECTS_OBJECT_DEFINE_PROPERTY(prepared.prior, field, {
        ...descriptor,
        value: prepared.effect[field]
      });
      prepared.updatedFields.push(field);
    } catch (_writeError) {
      restoreBlackSkyRainPriorRow(prepared);
      blackSkyRainQueueFailure('queue_row_commit_failed',
        'Black Sky rain matching row could not be safely refreshed');
    }
  }
  // Do not trust a Proxy trap's successful return alone: verify the exact
  // descriptor/value set that will be retained by the staged queue.
  for (let index = 0; index < BLACK_SKY_RAIN_ROW_FIELDS.length; index += 1) {
    const field = BLACK_SKY_RAIN_ROW_FIELDS[index];
    const actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prepared.prior, field);
    const expected = { ...prepared.priorDescriptors[field], value: prepared.effect[field] };
    if (!actual || !effectsHasOwnProperty(actual, 'value')
        || actual.value !== expected.value || actual.writable !== expected.writable
        || actual.enumerable !== expected.enumerable
        || actual.configurable !== expected.configurable) {
      restoreBlackSkyRainPriorRow(prepared);
      blackSkyRainQueueFailure('queue_row_commit_mismatch',
        'Black Sky rain matching row did not retain the exact refreshed own-data descriptors');
    }
  }
}
function commitBlackSkyRainQueue(owner, prepared) {
  assertBlackSkyRainQueueDestinationUnchanged(owner, prepared);
  const field = 'blackSkyRainQueue';
  const descriptor = prepared.ownerDescriptor;
  const nextDescriptor = descriptor
    ? { ...descriptor, value: prepared.stagedQueue }
    : { value: prepared.stagedQueue, writable: true, enumerable: true, configurable: true };
  // prepareBlackSkyRainQueueCommit proved owner is a plain Engine-owned
  // participant and this own slot is writable (or safely creatable). The
  // captured defineProperty therefore has no caller Proxy/setter path.
  EFFECTS_OBJECT_DEFINE_PROPERTY(owner, field, nextDescriptor);
  effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_OWNERS, owner);
  effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUES, prepared.stagedQueue);
  prepared.ownerCommitted = true;
  if (prepared.effectStaged) {
    effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_ROWS, prepared.effect);
  }
  for (let index = 0; index < prepared.stagedRows.length; index += 1) {
    effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_ROWS, prepared.stagedRows[index]);
  }
}
function addRain(owner, target, amount, { turns = 2, poisonedMultiplier = 1.5, applyImmediately = true } = {}) {
  if (!owner || !target) {
    throw new TypeError('Black Sky rain requires an owner and a target');
  }
  assertEngineOwnedBlackSkyRainParticipant(target, 'target');
  const targetIdDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'id');
  if (!targetIdDescriptor || !effectsHasOwnProperty(targetIdDescriptor, 'value')
      || (typeof targetIdDescriptor.value !== 'string'
        && !(typeof targetIdDescriptor.value === 'number' && EFFECTS_NUMBER_IS_FINITE(targetIdDescriptor.value)))) {
    blackSkyRainQueueFailure('target_identity_invalid',
      'Black Sky rain requires an own data target identity');
  }
  if (!(amount >= 0) || !EFFECTS_NUMBER_IS_FINITE(amount) || !EFFECTS_NUMBER_IS_INTEGER(turns) || turns < 1
      || !(poisonedMultiplier >= 0) || !EFFECTS_NUMBER_IS_FINITE(poisonedMultiplier)) throw new TypeError('Invalid rain input');
  const targetPoisoned = isPoisonActive(target);
  const targetId = EFFECTS_STRING_CONSTRUCTOR(targetIdDescriptor.value);
  const effect = { targetId, damage: amount, turnsRemaining: turns, poisonedMultiplier };
  effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_ROWS, effect);
  const preparedQueue = prepareBlackSkyRainQueueCommit(owner, targetId, effect);
  let immediate = null;
  try {
    // Row descriptor/prototype inspection may execute caller Proxy traps.
    // Revalidate the owner commit destination after that entire phase.
    assertBlackSkyRainQueueDestinationUnchanged(owner, preparedQueue);
    updateBlackSkyRainPriorRow(preparedQueue);
    immediate = applyImmediately
      ? applyDamageInternal(target, amount * (targetPoisoned ? poisonedMultiplier : 1),
        { source: 'Black Sky Volley', tag: 'rain' },
        () => assertBlackSkyRainQueueDestinationUnchanged(owner, preparedQueue))
      : null;
  } catch (error) {
    restoreBlackSkyRainPriorRow(preparedQueue);
    throw error;
  }
  commitBlackSkyRainQueue(owner, preparedQueue);
  return { rainDamage: amount, turns, queued: true, refreshed: preparedQueue.refreshed, immediate };
}
function inspectBlackSkyRainQueue(owner) {
  if (!owner || typeof owner !== 'object' || EFFECTS_ARRAY_IS_ARRAY(owner)) return null;
  let ownerDescriptor;
  try {
    ownerDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(owner, 'blackSkyRainQueue');
  } catch (_reflectionError) {
    blackSkyRainQueueFailure('owner_reflection_failure',
      'Black Sky rain owner queue destination could not be inspected', 'blackSkyRainQueue');
  }
  if (!ownerDescriptor) return null;
  if (!effectsHasOwnProperty(ownerDescriptor, 'value')) {
    blackSkyRainQueueFailure('owner_accessor',
      'Black Sky rain owner queue destination must be an own data property', 'blackSkyRainQueue');
  }
  EFFECTS_OBJECT_FREEZE(ownerDescriptor);
  if (!EFFECTS_ARRAY_IS_ARRAY(ownerDescriptor.value)) {
    blackSkyRainQueueFailure('queue_shape_invalid',
      'An existing Black Sky rain queue destination must contain an array', 'blackSkyRainQueue');
  }
  const queue = ownerDescriptor.value;
  let queuePrototype, lengthDescriptor;
  try {
    queuePrototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(queue);
    lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(queue, 'length');
  } catch (_reflectionError) {
    blackSkyRainQueueFailure('queue_reflection_failure',
      'Black Sky rain queue structure could not be inspected', 'blackSkyRainQueue');
  }
  if (queuePrototype !== EFFECTS_ARRAY_PROTOTYPE
      || !lengthDescriptor || !effectsHasOwnProperty(lengthDescriptor, 'value')
      || !EFFECTS_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0
      || lengthDescriptor.value > EFFECTS_NATIVE_SNAPSHOT_MAX_ARRAY_LENGTH) {
    blackSkyRainQueueFailure('queue_shape_invalid',
      'Black Sky rain queue must be a bounded ordinary array', 'blackSkyRainQueue');
  }
  EFFECTS_OBJECT_FREEZE(lengthDescriptor);

  // Ordinary combatants without a Black Sky queue are valid owner-start actors.
  // An empty unmarked queue is likewise inert. Once addRain publishes a queue,
  // however, both its owner and exact queue identity are privately branded.
  const queueOwnerBranded = effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_OWNERS, owner);
  const queueBranded = effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUES, queue);
  if (lengthDescriptor.value === 0 && !queueOwnerBranded) {
    const snapshot = EFFECTS_OBJECT_FREEZE({
      owner, ownerDescriptor, queue, queuePrototype, lengthDescriptor, rows: EFFECTS_OBJECT_FREEZE([])
    });
    effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_SNAPSHOTS, snapshot);
    assertBlackSkyRainQueueSnapshotUnchanged(owner, snapshot);
    return snapshot;
  }
  if (!queueOwnerBranded || !queueBranded) {
    blackSkyRainQueueFailure('queue_untrusted',
      'An active Black Sky rain queue must retain its exact Engine-owned owner/queue identity',
      'blackSkyRainQueue');
  }
  let ownerPrototype;
  try {
    ownerPrototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(owner);
  } catch (_reflectionError) {
    blackSkyRainQueueFailure('owner_reflection_failure',
      'Black Sky rain owner prototype could not be inspected', 'blackSkyRainQueue');
  }
  if (ownerPrototype !== EFFECTS_OBJECT_PROTOTYPE && ownerPrototype !== null) {
    blackSkyRainQueueFailure('participant_prototype_invalid',
      'Black Sky rain owner must retain its ordinary Engine-owned prototype', 'blackSkyRainQueue');
  }

  const rows = [];
  const seenTargetIds = [];
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    const fieldPrefix = 'blackSkyRainQueue[' + EFFECTS_STRING_CONSTRUCTOR(index) + ']';
    let slotDescriptor;
    try {
      slotDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
        queue, EFFECTS_STRING_CONSTRUCTOR(index));
    } catch (_reflectionError) {
      blackSkyRainQueueFailure('queue_reflection_failure',
        'Black Sky rain queue row could not be inspected', fieldPrefix);
    }
    if (!slotDescriptor || slotDescriptor.enumerable !== true
        || !effectsHasOwnProperty(slotDescriptor, 'value')) {
      blackSkyRainQueueFailure('queue_row_invalid',
        'Black Sky rain queue rows must be dense enumerable own-data entries', fieldPrefix);
    }
    EFFECTS_OBJECT_FREEZE(slotDescriptor);
    const row = slotDescriptor.value;
    if (!row || typeof row !== 'object' || EFFECTS_ARRAY_IS_ARRAY(row)
        || !effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_ROWS, row)) {
      blackSkyRainQueueFailure('queue_row_invalid',
        'Black Sky rain queue rows must be Engine-owned own-data records', fieldPrefix);
    }
    let rowPrototype;
    try {
      rowPrototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(row);
    } catch (_reflectionError) {
      blackSkyRainQueueFailure('queue_row_reflection_failure',
        'Black Sky rain queue row prototype could not be inspected', fieldPrefix);
    }
    if (rowPrototype !== EFFECTS_OBJECT_PROTOTYPE && rowPrototype !== null) {
      blackSkyRainQueueFailure('queue_row_shape_invalid',
        'Black Sky rain queue rows must have an ordinary or null prototype', fieldPrefix);
    }

    const descriptors = EFFECTS_OBJECT_CREATE(null);
    const values = EFFECTS_OBJECT_CREATE(null);
    for (let fieldIndex = 0; fieldIndex < BLACK_SKY_RAIN_ROW_FIELDS.length; fieldIndex += 1) {
      const field = BLACK_SKY_RAIN_ROW_FIELDS[fieldIndex];
      let descriptor;
      try {
        descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(row, field);
      } catch (_reflectionError) {
        blackSkyRainQueueFailure('queue_row_reflection_failure',
          'Black Sky rain queue row fields could not be inspected', fieldPrefix + '.' + field);
      }
      if (!descriptor || descriptor.enumerable !== true
          || !effectsHasOwnProperty(descriptor, 'value')) {
        blackSkyRainQueueFailure('queue_row_invalid',
          'Black Sky rain queue rows require enumerable own-data fields', fieldPrefix + '.' + field);
      }
      EFFECTS_OBJECT_FREEZE(descriptor);
      EFFECTS_OBJECT_DEFINE_PROPERTY(descriptors, field, {
        value: descriptor, enumerable: true, configurable: false, writable: false
      });
      EFFECTS_OBJECT_DEFINE_PROPERTY(values, field, {
        value: descriptor.value, enumerable: true, configurable: false, writable: false
      });
    }

    const targetId = values.targetId;
    if (typeof targetId !== 'string'
        || EFFECTS_REFLECT_APPLY(EFFECTS_STRING_TRIM, targetId, []).length === 0) {
      blackSkyRainQueueFailure('queue_row_invalid',
        'Black Sky rain targetId must be an own nonempty string', fieldPrefix + '.targetId');
    }
    if (typeof values.damage !== 'number' || !EFFECTS_NUMBER_IS_FINITE(values.damage)
        || values.damage < 0) {
      blackSkyRainQueueFailure('queue_row_invalid',
        'Black Sky rain damage must be a finite nonnegative number', fieldPrefix + '.damage');
    }
    if (!EFFECTS_NUMBER_IS_SAFE_INTEGER(values.turnsRemaining) || values.turnsRemaining < 0) {
      blackSkyRainQueueFailure('queue_row_invalid',
        'Black Sky rain turnsRemaining must be a nonnegative safe integer', fieldPrefix + '.turnsRemaining');
    }
    if (typeof values.poisonedMultiplier !== 'number'
        || !EFFECTS_NUMBER_IS_FINITE(values.poisonedMultiplier)
        || values.poisonedMultiplier < 0) {
      blackSkyRainQueueFailure('queue_row_invalid',
        'Black Sky rain poisonedMultiplier must be a finite nonnegative number',
        fieldPrefix + '.poisonedMultiplier');
    }
    if (values.turnsRemaining > 0) {
      for (let priorIndex = 0; priorIndex < seenTargetIds.length; priorIndex += 1) {
        if (seenTargetIds[priorIndex] === targetId) {
          blackSkyRainQueueFailure('duplicate_target',
            'Black Sky rain queue cannot contain duplicate pending target IDs',
            fieldPrefix + '.targetId');
        }
      }
      effectsAppendArrayValue(seenTargetIds, targetId);
    }
    EFFECTS_OBJECT_FREEZE(descriptors);
    EFFECTS_OBJECT_FREEZE(values);
    effectsAppendArrayValue(rows, EFFECTS_OBJECT_FREEZE({
      index, row, rowPrototype, slotDescriptor, descriptors, values
    }));
  }
  EFFECTS_OBJECT_FREEZE(rows);
  const snapshot = EFFECTS_OBJECT_FREEZE({
    owner, ownerDescriptor, queue, queuePrototype, lengthDescriptor, rows
  });
  effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_SNAPSHOTS, snapshot);
  assertBlackSkyRainQueueSnapshotUnchanged(owner, snapshot);
  return snapshot;
}

function assertBlackSkyRainQueueSnapshotUnchanged(owner, snapshot) {
  if (!snapshot || !effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_SNAPSHOTS, snapshot)
      || snapshot.owner !== owner) {
    blackSkyRainQueueFailure('queue_snapshot_invalid',
      'Black Sky rain queue snapshot is not bound to this owner', 'blackSkyRainQueue');
  }
  for (let pass = 0; pass < 2; pass += 1) {
    let actualOwnerDescriptor, actualPrototype, actualLengthDescriptor;
    try {
      actualOwnerDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(owner, 'blackSkyRainQueue');
      actualPrototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(snapshot.queue);
      actualLengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(snapshot.queue, 'length');
    } catch (_reflectionError) {
      blackSkyRainQueueFailure('queue_reflection_failure',
        'Black Sky rain queue changed or became uninspectable during its tick', 'blackSkyRainQueue');
    }
    if (!sameOwnerTurnOwnDataDescriptor(actualOwnerDescriptor, snapshot.ownerDescriptor)
        || snapshot.ownerDescriptor.value !== snapshot.queue
        || actualPrototype !== snapshot.queuePrototype
        || !sameOwnerTurnOwnDataDescriptor(actualLengthDescriptor, snapshot.lengthDescriptor)) {
      blackSkyRainQueueFailure('queue_source_changed',
        'Black Sky rain queue changed after the tick snapshot', 'blackSkyRainQueue');
    }
    for (let index = 0; index < snapshot.rows.length; index += 1) {
      const rowSnapshot = snapshot.rows[index];
      let actualSlot, actualRowPrototype;
      try {
        actualSlot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(
          snapshot.queue, EFFECTS_STRING_CONSTRUCTOR(rowSnapshot.index));
        actualRowPrototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(rowSnapshot.row);
      } catch (_reflectionError) {
        blackSkyRainQueueFailure('queue_reflection_failure',
          'Black Sky rain row changed or became uninspectable during its tick',
          'blackSkyRainQueue[' + EFFECTS_STRING_CONSTRUCTOR(rowSnapshot.index) + ']');
      }
      if (!sameOwnerTurnOwnDataDescriptor(actualSlot, rowSnapshot.slotDescriptor)
          || rowSnapshot.slotDescriptor.value !== rowSnapshot.row
          || actualRowPrototype !== rowSnapshot.rowPrototype) {
        blackSkyRainQueueFailure('queue_source_changed',
          'Black Sky rain queue row changed after the tick snapshot',
          'blackSkyRainQueue[' + EFFECTS_STRING_CONSTRUCTOR(rowSnapshot.index) + ']');
      }
      for (let fieldIndex = 0; fieldIndex < BLACK_SKY_RAIN_ROW_FIELDS.length; fieldIndex += 1) {
        const field = BLACK_SKY_RAIN_ROW_FIELDS[fieldIndex];
        let actualDescriptor;
        try {
          actualDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(rowSnapshot.row, field);
        } catch (_reflectionError) {
          blackSkyRainQueueFailure('queue_row_reflection_failure',
            'Black Sky rain queue row field became uninspectable',
            'blackSkyRainQueue[' + EFFECTS_STRING_CONSTRUCTOR(rowSnapshot.index) + '].' + field);
        }
        if (!sameOwnerTurnOwnDataDescriptor(actualDescriptor, rowSnapshot.descriptors[field])) {
          blackSkyRainQueueFailure('queue_source_changed',
            'Black Sky rain queue row field changed after the tick snapshot',
            'blackSkyRainQueue[' + EFFECTS_STRING_CONSTRUCTOR(rowSnapshot.index) + '].' + field);
        }
      }
    }
  }
}

function captureBlackSkyRainPoisonReadSet(target) {
  const entries = [];
  const fields = ['poisonTurns', 'poisoned'];
  for (let index = 0; index < fields.length; index += 1) {
    const field = fields[index];
    let descriptor;
    try {
      descriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, field) || null;
    } catch (_reflectionError) {
      blackSkyRainQueueFailure('target_reflection_failure',
        'Black Sky rain target Poison state could not be inspected', field);
    }
    effectsAppendArrayValue(entries, { field, descriptor });
  }
  return entries;
}

function assertBlackSkyRainPoisonReadSet(target, entries) {
  for (let pass = 0; pass < 2; pass += 1) {
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      let actual;
      try {
        actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, entry.field) || null;
      } catch (_reflectionError) {
        blackSkyRainQueueFailure('target_reflection_failure',
          'Black Sky rain target Poison state could not be revalidated', entry.field);
      }
      if (!sameOwnerTurnOwnDataDescriptor(actual, entry.descriptor)) {
        blackSkyRainQueueFailure('target_source_changed',
          'Black Sky rain target Poison state changed after the tick snapshot', entry.field);
      }
    }
  }
}

function assertBlackSkyRainTickIdentityReadSet(plan) {
  // Queue ownership is bound to the exact caster object, but that alone does
  // not prove the caster's identity or captured roster membership stayed fixed
  // while shield-layer Proxy callbacks ran during target damage.
  const ownerId = 'id';
  const roster = plan.combatants;
  const assertOwnerId = () => {
    let actual;
    try {
      actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(plan.owner, ownerId) || null;
    } catch (_reflectionError) {
      blackSkyRainQueueFailure('owner_reflection_failure',
        'Black Sky rain owner identity could not be revalidated', ownerId);
    }
    if (!sameOwnerTurnOwnDataDescriptor(actual, plan.ownerIdDescriptor)) {
      blackSkyRainQueueFailure('owner_identity_changed',
        'Black Sky rain owner identity changed after tick preflight', ownerId);
    }
  };
  const assertRoster = () => {
    let prototype;
    let lengthDescriptor;
    try {
      prototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(roster);
      lengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(roster, 'length') || null;
    } catch (_reflectionError) {
      blackSkyRainQueueFailure('combatants_reflection_failure',
        'Black Sky rain combatant roster could not be revalidated', 'combatants');
    }
    if (prototype !== plan.rosterPrototype) {
      blackSkyRainQueueFailure('combatants_changed',
        'Black Sky rain combatant roster prototype changed after tick preflight',
        'combatants.prototype');
    }
    if (!sameOwnerTurnOwnDataDescriptor(lengthDescriptor, plan.rosterLengthDescriptor)) {
      blackSkyRainQueueFailure('combatants_changed',
        'Black Sky rain combatant roster length changed after tick preflight',
        'combatants.length');
    }
    for (let index = 0; index < plan.rosterRows.length; index += 1) {
      const row = plan.rosterRows[index];
      const slotField = EFFECTS_STRING_CONSTRUCTOR(row.index);
      let slotDescriptor;
      let idDescriptor;
      try {
        slotDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(roster, slotField) || null;
        idDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(row.unit, 'id') || null;
      } catch (_reflectionError) {
        blackSkyRainQueueFailure('combatants_reflection_failure',
          'Black Sky rain roster slot or participant identity could not be revalidated',
          'combatants[' + EFFECTS_STRING_CONSTRUCTOR(row.index) + ']');
      }
      if (!sameOwnerTurnOwnDataDescriptor(slotDescriptor, row.slotDescriptor)
          || slotDescriptor.value !== row.unit) {
        blackSkyRainQueueFailure('combatants_changed',
          'Black Sky rain roster slot no longer identifies the preflight participant',
          'combatants[' + EFFECTS_STRING_CONSTRUCTOR(row.index) + ']');
      }
      if (!sameOwnerTurnOwnDataDescriptor(idDescriptor, row.idDescriptor)) {
        blackSkyRainQueueFailure('participant_identity_changed',
          'Black Sky rain participant identity changed after tick preflight',
          'combatants[' + EFFECTS_STRING_CONSTRUCTOR(row.index) + '].id');
      }
    }
  };

  // Repeat the complete identity read-set. A late descriptor callback in the
  // first pass must not mutate an earlier owner/roster field after it was read.
  for (let pass = 0; pass < 2; pass += 1) {
    assertOwnerId();
    assertRoster();
  }
}

function buildBlackSkyRainTickPlan(owner, combatants, queueSnapshot = undefined) {
  if (!owner) return null;
  const snapshot = queueSnapshot === undefined
    ? inspectBlackSkyRainQueue(owner) : queueSnapshot;
  if (!snapshot) return null;
  assertBlackSkyRainQueueSnapshotUnchanged(owner, snapshot);
  if (snapshot.rows.length === 0) return null;
  if (!effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_OWNERS, owner)
      || !effectsWeakSetHas(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUES, snapshot.queue)) {
    blackSkyRainQueueFailure('queue_untrusted',
      'Active Black Sky rain ticks require the exact Engine-owned owner and queue', 'blackSkyRainQueue');
  }
  if (!EFFECTS_ARRAY_IS_ARRAY(combatants)) {
    blackSkyRainQueueFailure('combatants_invalid',
      'Black Sky rain requires the current combatant list', 'combatants');
  }
  if (snapshot.rows.length > 0 && snapshot.ownerDescriptor.writable !== true) {
    blackSkyRainQueueFailure('owner_not_writable',
      'Black Sky rain owner queue must be writable before target damage', 'blackSkyRainQueue');
  }

  let ownerIdDescriptor;
  try {
    ownerIdDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(owner, 'id');
  } catch (_reflectionError) {
    blackSkyRainQueueFailure('owner_reflection_failure',
      'Black Sky rain owner identity could not be inspected', 'id');
  }
  if (!ownerIdDescriptor || !effectsHasOwnProperty(ownerIdDescriptor, 'value')
      || (typeof ownerIdDescriptor.value !== 'string'
        && !(typeof ownerIdDescriptor.value === 'number'
          && EFFECTS_NUMBER_IS_FINITE(ownerIdDescriptor.value)))) {
    blackSkyRainQueueFailure('owner_identity_invalid',
      'Black Sky rain owner requires an own string or finite numeric identity', 'id');
  }

  let rosterPrototype;
  try {
    rosterPrototype = EFFECTS_OBJECT_GET_PROTOTYPE_OF(combatants);
  } catch (_reflectionError) {
    blackSkyRainQueueFailure('combatants_invalid',
      'Black Sky rain combatant list prototype could not be inspected', 'combatants.prototype');
  }
  const rosterLengthDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(combatants, 'length');
  if (!rosterLengthDescriptor || !effectsHasOwnProperty(rosterLengthDescriptor, 'value')
      || !EFFECTS_NUMBER_IS_SAFE_INTEGER(rosterLengthDescriptor.value)
      || rosterLengthDescriptor.value < 0
      || rosterLengthDescriptor.value > EFFECTS_NATIVE_SNAPSHOT_MAX_ARRAY_LENGTH) {
    blackSkyRainQueueFailure('combatants_invalid',
      'Black Sky rain combatant list must be a bounded dense array', 'combatants.length');
  }
  const rosterRows = [];
  for (let index = 0; index < rosterLengthDescriptor.value; index += 1) {
    const field = 'combatants[' + EFFECTS_STRING_CONSTRUCTOR(index) + ']';
    const slot = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(combatants, EFFECTS_STRING_CONSTRUCTOR(index));
    if (!slot || !effectsHasOwnProperty(slot, 'value') || !slot.value
        || typeof slot.value !== 'object' || EFFECTS_ARRAY_IS_ARRAY(slot.value)) {
      blackSkyRainQueueFailure('combatants_invalid',
        'Black Sky rain combatant rows must be dense own-data records', field);
    }
    const unit = slot.value;
    const idDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'id');
    if (!idDescriptor || !effectsHasOwnProperty(idDescriptor, 'value')
        || (typeof idDescriptor.value !== 'string'
          && !(typeof idDescriptor.value === 'number'
            && EFFECTS_NUMBER_IS_FINITE(idDescriptor.value)))) {
      blackSkyRainQueueFailure('target_identity_invalid',
        'Black Sky rain combatant requires an own string or finite numeric identity', field + '.id');
    }
    const id = EFFECTS_STRING_CONSTRUCTOR(idDescriptor.value);
    for (let priorIndex = 0; priorIndex < rosterRows.length; priorIndex += 1) {
      if (rosterRows[priorIndex].id === id) {
        blackSkyRainQueueFailure('target_identity_ambiguous',
          'Black Sky rain combatant list must not contain duplicate identities', field + '.id');
      }
    }
    effectsAppendArrayValue(rosterRows, {
      index, unit, id, slotDescriptor: slot, idDescriptor
    });
  }

  const targetPlans = [];
  const outcomes = [];
  const remainingQueue = [];
  for (let index = 0; index < snapshot.rows.length; index += 1) {
    const rowSnapshot = snapshot.rows[index];
    const values = rowSnapshot.values;
    if (values.turnsRemaining <= 0) continue;
    const targetId = values.targetId;
    let targetRow = null;
    for (let rosterIndex = 0; rosterIndex < rosterRows.length; rosterIndex += 1) {
      if (rosterRows[rosterIndex].id === targetId) {
        targetRow = rosterRows[rosterIndex];
        break;
      }
    }
    const remainingTurns = values.turnsRemaining - 1;
    if (remainingTurns > 0) {
      effectsAppendArrayValue(remainingQueue, {
        targetId, damage: values.damage,
        turnsRemaining: remainingTurns, poisonedMultiplier: values.poisonedMultiplier
      });
    }

    if (!targetRow) {
      effectsAppendArrayValue(outcomes, {
        target: null, targetId, remainingTurns, reason: 'target_missing',
        input: 0
      });
      continue;
    }
    const target = targetRow.unit;
    assertEngineOwnedBlackSkyRainParticipant(target, 'target');
    let aliveDescriptor;
    try {
      aliveDescriptor = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(target, 'alive');
    } catch (_reflectionError) {
      blackSkyRainQueueFailure('target_reflection_failure',
        'Black Sky rain target life state could not be inspected', 'alive');
    }
    if (!aliveDescriptor || !effectsHasOwnProperty(aliveDescriptor, 'value')
        || typeof aliveDescriptor.value !== 'boolean') {
      blackSkyRainQueueFailure('target_life_state_invalid',
        'Black Sky rain target alive must be an own data boolean', 'alive');
    }
    if (aliveDescriptor.value !== true) {
      effectsAppendArrayValue(outcomes, {
        target: null, targetId, remainingTurns, reason: 'target_not_alive',
        input: 0
      });
      continue;
    }

    const targetStateSnapshot = captureDotOwnerStartTransaction(target);
    const poisonReadSet = captureBlackSkyRainPoisonReadSet(target);
    const poisoned = isPoisonActive(target);
    assertBlackSkyRainPoisonReadSet(target, poisonReadSet);
    const input = values.damage * (poisoned ? values.poisonedMultiplier : 1);
    if (input > 0) preflightOwnerStartDamage(target, input, {
      source: 'Black Sky Volley', tag: 'rain_tick'
    });
    if (!dotOwnerStartSnapshotMatches(targetStateSnapshot)) {
      blackSkyRainQueueFailure('target_source_changed',
        'Black Sky rain target state changed during damage preflight', 'target');
    }
    assertBlackSkyRainPoisonReadSet(target, poisonReadSet);
    const targetPlan = {
      planIndex: targetPlans.length,
      target, targetId, targetIdDescriptor: targetRow.idDescriptor,
      remainingTurns, input, targetStateSnapshot,
      expectedTargetStateSnapshot: targetStateSnapshot,
      poisonReadSet
    };
    effectsAppendArrayValue(targetPlans, targetPlan);
    effectsAppendArrayValue(outcomes, { targetPlan, targetId, remainingTurns, input });
  }

  assertBlackSkyRainQueueSnapshotUnchanged(owner, snapshot);
  const plan = {
    owner, combatants, ownerIdDescriptor,
    rosterPrototype, rosterLengthDescriptor, rosterRows,
    queueSnapshot: snapshot, targetPlans, outcomes, remainingQueue
  };
  assertBlackSkyRainTickIdentityReadSet(plan);
  return plan;
}

function preflightBlackSkyRainTick(owner, combatants, queueSnapshot = undefined) {
  const plan = buildBlackSkyRainTickPlan(owner, combatants, queueSnapshot);
  if (!plan) return null;
  const token = EFFECTS_OBJECT_FREEZE({});
  effectsWeakMapSet(ENGINE_OWNED_BLACK_SKY_RAIN_TICK_PLANS, token, plan);
  return token;
}

function attachBlackSkyRainTargetPlanIndex(error, targetPlanIndex) {
  EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'blackSkyRainTargetPlanIndex', {
    value: targetPlanIndex,
    writable: false,
    enumerable: false,
    configurable: false
  });
  throw error;
}

// Every target is part of one owner-start transaction. Before a target begins
// damage it is compared with its preflight/committed snapshot; during another
// target's callback-capable Shield writes, all siblings are compared with their
// own current expected snapshot. A drift receipt is scoped to the affected
// target so rollback can preserve only the caller-published descriptor there
// while undoing this tick's earlier damage on the other targets.
function blackSkyRainExpectedTargetDescriptor(entry, targetPlanIndex,
  currentTargetPlanIndex, currentTargetShieldWrites) {
  if (targetPlanIndex === currentTargetPlanIndex
      && EFFECTS_ARRAY_IS_ARRAY(currentTargetShieldWrites)) {
    for (let index = 0; index < currentTargetShieldWrites.length; index += 1) {
      const write = currentTargetShieldWrites[index];
      if (write && write.owner === entry.owner && write.key === entry.key) {
        return {
          value: write.nextValue,
          writable: write.descriptor.writable,
          enumerable: write.descriptor.enumerable,
          configurable: write.descriptor.configurable
        };
      }
    }
  }
  return entry.descriptor;
}

function assertBlackSkyRainTargetStateReadSet(plan,
  currentTargetPlanIndex = -1, currentTargetShieldWrites = null) {
  let firstConflictTargetIndex = -1;
  let finalPassConflicts = [];
  for (let pass = 0; pass < 2; pass += 1) {
    const passConflicts = [];
    for (let targetPlanIndex = 0; targetPlanIndex < plan.targetPlans.length; targetPlanIndex += 1) {
      const targetPlan = plan.targetPlans[targetPlanIndex];
      const snapshot = targetPlan.expectedTargetStateSnapshot || targetPlan.targetStateSnapshot;
      for (let setIndex = 0; setIndex < 2; setIndex += 1) {
        const entries = setIndex === 0 ? snapshot.rootEntries : snapshot.layerEntries;
        for (let entryIndex = 0; entryIndex < entries.length; entryIndex += 1) {
          const entry = entries[entryIndex];
          let actual;
          try {
            actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(entry.owner, entry.key) || null;
          } catch (_reflectionError) {
            dotOwnerStartStateFailure(entry.field, 'reflection_failure');
          }
          const expected = blackSkyRainExpectedTargetDescriptor(
            entry, targetPlanIndex, currentTargetPlanIndex, currentTargetShieldWrites
          );
          if (!sameDotOwnerStartDescriptor(actual, expected)) {
            effectsAppendArrayValue(passConflicts, {
              targetPlanIndex,
              owner: entry.owner,
              key: entry.key,
              field: entry.field,
              descriptor: actual
            });
          }
        }
      }
    }
    finalPassConflicts = passConflicts;
  }

  if (finalPassConflicts.length > 0) {
    firstConflictTargetIndex = finalPassConflicts[0].targetPlanIndex;
    const targetConflicts = [];
    for (let index = 0; index < finalPassConflicts.length; index += 1) {
      effectsAppendArrayValue(targetConflicts, {
        targetPlanIndex: finalPassConflicts[index].targetPlanIndex,
        owner: finalPassConflicts[index].owner,
        key: finalPassConflicts[index].key,
        field: finalPassConflicts[index].field,
        descriptor: finalPassConflicts[index].descriptor
      });
    }
    try {
      const first = targetConflicts[0];
      dotOwnerStartStateFailure(
        first.field,
        'read_set_changed_after_preflight',
        'Black Sky rain target changed during the owner-start tick: ' + first.field,
        first.descriptor
      );
    } catch (error) {
      // Attach the complete conflict receipt before the identity helper throws
      // the same typed error back to the transaction rollback boundary.
      EFFECTS_OBJECT_DEFINE_PROPERTY(error, 'blackSkyRainTargetReadSetConflicts', {
        value: targetConflicts,
        writable: false,
        enumerable: false,
        configurable: false
      });
      attachBlackSkyRainTargetPlanIndex(error, firstConflictTargetIndex);
    }
  }
}

function rollbackBlackSkyRainTickTargets(plan, cause) {
  let rollbackFailure = null;
  const scopedTargetPlanIndex = cause
    && cause.code === 'STRATEGY_DOT_OWNER_START_STATE_INVALID'
    && cause.reason === 'read_set_changed_after_preflight'
    && EFFECTS_NUMBER_IS_SAFE_INTEGER(cause.blackSkyRainTargetPlanIndex)
    && cause.blackSkyRainTargetPlanIndex >= 0
    && cause.blackSkyRainTargetPlanIndex < plan.targetPlans.length
      ? cause.blackSkyRainTargetPlanIndex : -1;
  for (let index = plan.targetPlans.length - 1; index >= 0; index -= 1) {
    try {
      const hasTargetConflictSet = cause
        && EFFECTS_ARRAY_IS_ARRAY(cause.blackSkyRainTargetReadSetConflicts);
      const rollbackCause = hasTargetConflictSet
        ? cause
        : (scopedTargetPlanIndex >= 0 && scopedTargetPlanIndex !== index ? null : cause);
      rollbackDotOwnerStartTransaction(plan.targetPlans[index].targetStateSnapshot, rollbackCause);
    } catch (error) {
      if (rollbackFailure === null) rollbackFailure = error;
    }
  }
  if (rollbackFailure !== null) {
    if (cause && typeof cause === 'object') {
      try {
        EFFECTS_OBJECT_DEFINE_PROPERTY(rollbackFailure, 'cause', {
          value: cause, writable: true, enumerable: true, configurable: true
        });
      } catch (_metadataError) { /* preserve the verified rollback error */ }
    }
    throw rollbackFailure;
  }
}

function tickBlackSkyRainWhenDue(owner, combatants, preparedPlanToken = undefined) {
  if (!owner) return [];
  let plan;
  if (preparedPlanToken === undefined) {
    plan = buildBlackSkyRainTickPlan(owner, combatants);
  } else {
    plan = effectsWeakMapGet(ENGINE_OWNED_BLACK_SKY_RAIN_TICK_PLANS, preparedPlanToken);
    if (!plan || plan.owner !== owner || plan.combatants !== combatants) {
      blackSkyRainQueueFailure('tick_plan_invalid',
        'Black Sky rain execution requires the matching single-use Native preflight plan',
        'blackSkyRainQueue');
    }
    effectsWeakMapDelete(ENGINE_OWNED_BLACK_SKY_RAIN_TICK_PLANS, preparedPlanToken);
  }
  if (!plan) return [];
  assertBlackSkyRainQueueSnapshotUnchanged(owner, plan.queueSnapshot);
  assertBlackSkyRainTickIdentityReadSet(plan);
  for (let index = 0; index < plan.targetPlans.length; index += 1) {
    const targetPlan = plan.targetPlans[index];
    assertBlackSkyRainPoisonReadSet(targetPlan.target, targetPlan.poisonReadSet);
    const actualId = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(targetPlan.target, 'id');
    if (!sameOwnerTurnOwnDataDescriptor(actualId, targetPlan.targetIdDescriptor)) {
      blackSkyRainQueueFailure('target_identity_changed',
        'Black Sky rain target identity changed after Native owner-start preflight', 'id');
    }
  }
  assertBlackSkyRainTargetStateReadSet(plan);
  const events = [];
  try {
    for (let index = 0; index < plan.outcomes.length; index += 1) {
      const outcome = plan.outcomes[index];
      if (!outcome.targetPlan) {
        effectsAppendArrayValue(events, {
          source: 'Black Sky Volley', tag: 'rain_tick',
          actorId: plan.ownerIdDescriptor.value,
          targetId: outcome.targetId,
          input: 0, dealt: 0, ignored: true,
          reason: outcome.reason,
          turnsRemaining: outcome.remainingTurns
        });
        continue;
      }
      const targetPlan = outcome.targetPlan;
      assertBlackSkyRainQueueSnapshotUnchanged(owner, plan.queueSnapshot);
      assertBlackSkyRainTickIdentityReadSet(plan);
      assertBlackSkyRainTargetStateReadSet(plan);
      const result = applyDamageInternal(targetPlan.target, targetPlan.input, {
        source: 'Black Sky Volley', tag: 'rain_tick'
      }, shieldWrites => {
        assertBlackSkyRainQueueSnapshotUnchanged(owner, plan.queueSnapshot);
        assertBlackSkyRainTickIdentityReadSet(plan);
        assertBlackSkyRainPoisonReadSet(targetPlan.target, targetPlan.poisonReadSet);
        const actualId = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(targetPlan.target, 'id');
        if (!sameOwnerTurnOwnDataDescriptor(actualId, targetPlan.targetIdDescriptor)) {
          blackSkyRainQueueFailure('target_identity_changed',
            'Black Sky rain target identity changed before damage commit', 'id');
        }
        assertBlackSkyRainTargetStateReadSet(plan, targetPlan.planIndex, shieldWrites);
      });
      // Advance only this target's expected state after its damage and shield
      // writes have committed. Subsequent sibling callbacks must preserve that
      // committed projection until the complete queue transaction publishes.
      targetPlan.expectedTargetStateSnapshot = captureDotOwnerStartTransaction(targetPlan.target);
      assertBlackSkyRainTargetStateReadSet(plan);
      effectsAppendArrayValue(events, {
        ...result,
        actorId: plan.ownerIdDescriptor.value,
        targetId: targetPlan.targetIdDescriptor.value,
        turnsRemaining: targetPlan.remainingTurns
      });
    }

    assertBlackSkyRainQueueSnapshotUnchanged(owner, plan.queueSnapshot);
    assertBlackSkyRainTickIdentityReadSet(plan);
    // No target callback may silently rewrite an earlier committed result or
    // a later target's pending state before the caster queue advances.
    assertBlackSkyRainTargetStateReadSet(plan);
    const nextDescriptor = {
      ...plan.queueSnapshot.ownerDescriptor,
      value: plan.remainingQueue
    };
    EFFECTS_OBJECT_DEFINE_PROPERTY(owner, 'blackSkyRainQueue', nextDescriptor);
    for (let pass = 0; pass < 2; pass += 1) {
      const actual = EFFECTS_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(owner, 'blackSkyRainQueue');
      if (!sameOwnerTurnOwnDataDescriptor(actual, nextDescriptor)) {
        blackSkyRainQueueFailure('queue_commit_mismatch',
          'Black Sky rain queue did not retain its exact staged descriptor', 'blackSkyRainQueue');
      }
    }
    effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUES, plan.remainingQueue);
    for (let index = 0; index < plan.remainingQueue.length; index += 1) {
      effectsWeakSetAdd(ENGINE_OWNED_BLACK_SKY_RAIN_QUEUE_ROWS, plan.remainingQueue[index]);
    }
  } catch (error) {
    rollbackBlackSkyRainTickTargets(plan, error);
    throw error;
  }
  return events;
}

function stochasticProc(stream, procChance, effectName) { return trigger(stream, procChance, effectName); }

module.exports = { resolveCombatClass, makeCombatant, cloneAegisEngineOwnedCombatants, cloneNativeSnapshotCombatants, cloneCombatantsPreservingExistingOwnership, snapshotCombatantsPreservingExistingOwnership, isEngineOwnedAegisProtectionLedger, applyDamage, applyAegisInterventionRedirect, validateAegisProtectionState, applyAegisProtection, applyAegisProtectionToRecipients, prepareAegisProtectionBatch, advanceAegisProtectionAction, applyLoggedDamage, applyHeal, applyLoggedHeal, applySkillHeal,
  addPoison, addBleed, addBurn, cleanseBurnDamagePenalty, addStun, addFrostfire, applyBlessedRecoveryCleanseOutcome, tickFrostfireWhenDue, inspectDotOwnerStartTicksApplied, tickStartOfOwnerTurn, tickBurnWhenDue,
  validateWitchHuntMarkState, inspectWitchHuntCombatClass, inspectWitchHuntSlotVacant,
  inspectWitchHuntParticipantState, inspectWitchHuntAlive,
  finalWishBurst, captureFinalWishMaxHPSnapshot, consumeFinalWishMaxHPSnapshot, meteorCast, resolveMeteorAtTurnStart,
  snapshotMeteorTargetAliveOwnData, confirmMeteorTargetAliveOwnData,
  snapshotMeteorQueueRowOwnData, confirmMeteorQueueRowOwnData, fireballSplash,
  markChaos, resolveChaosEruption, chaosRecoveryTick, chaosRecoveryTicks, witchHuntOwnerTurn,
  clericPassive, kaelanHealRetaliation, palladionReflect, mirrorAegisCounter,
  manaShieldAmount, addShield, stripShield, validateOathShieldLayerState, assertOathShieldAbsorptionResolvable,
  validateManaShieldLayerState, assertManaShieldAbsorptionResolvable, assertManaShieldResidualExpiryResolved,
  assertShieldDamageResolvable, inspectShieldLedger,
  validateRunicMomentumLayerState, assertNoActiveRunicMomentumShieldLayer, runicMomentumShieldAmount, applyRunicMomentumShield,
  validateCompleteShieldLedgerState,
  assertShieldLedgerSourceSnapshotStable: assertShieldLedgerSourceStable,
  validateRuneboundSlashLayerState, assertNoActiveRuneboundSlashShieldLayer, runeboundSlashShieldAmount,
  assertRuneboundSlashGrantReady, applyRuneboundSlashShield,
  runicSkillCoGrantSpec, applyRunicSkillShieldCoGrantBundle, validateRunicSkillCoGrantBundleState,
  assertNoActiveRunicSkillShieldCoGrantBundle,
  assertNoActiveReviveShieldLayer, assertNoActiveDivineBarrierShieldLayer, assertDivineBarrierGrantReady,
  validateDivineBarrierLayerState, applyDivineBarrierShield, applyDivineBarrierShieldToRecipients,
  expireDivineBarrierAtOwnerTurnStart,
  validateRadiantGuardShieldLayerState, validateSacredOathShieldLayerState, validateRadiantGuardSacredOathBundleState,
  assertSupportShieldGrantReady, radiantGuardShieldAmount, sacredOathShieldAmount,
  applyRadiantGuardShield, expireRadiantGuardShieldAtOwnerTurnStart, applySacredOathShield, applyRadiantGuardSacredOathBundle, expireSacredOathAtOwnerTurnStart,
  expireRadiantGuardSacredOathBundleAtOwnerTurnStart,
  activateManaShield, oathshieldOnStun, OATHSHIELD_BALANCE_PROFILES, partyArmorPenetration, inspectBlackSkyRainQueue, preflightBlackSkyRainTick, tickBlackSkyRainWhenDue, keraunionThunderChain,
  consumeStunOnOwnerTurn, advanceOwnerTurn, applyTaunt, validateTauntState, applyTimedModifier, activeModifier, activeOutgoingDamageModifier, activeDamageTakenModifier, activeAdditiveModifier, activeModifierFrom, advanceApplierAction,
  reviveUnit, applyCritCurse, applyVarkhorynCurse, addRain, isPoisonActive, stochasticProc };

