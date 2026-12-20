
'use strict';

const effects = __require("src/core/effects.js");
const advancedResource = __require("src/core/advanced_resource.js");
const { jsRound } = __require("src/core/combat_math.js");

const NATIVE_REFLECT_APPLY = Reflect.apply;
const NATIVE_OBJECT_CONSTRUCTOR = Object;
const NATIVE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const NATIVE_OBJECT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const NATIVE_OBJECT_IS = Object.is;
const NATIVE_OBJECT_CREATE = Object.create;
const NATIVE_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const NATIVE_ARRAY_IS_ARRAY = Array.isArray;
const NATIVE_NUMBER_CONSTRUCTOR = Number;
const NATIVE_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;

function nativeApply(fn, receiver, args) {
  return NATIVE_REFLECT_APPLY(fn, receiver, args);
}

function nativeGetOwnPropertyDescriptor(target, field) {
  return nativeApply(
    NATIVE_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR, NATIVE_OBJECT_CONSTRUCTOR, [target, field]
  );
}

function nativeHasOwnProperty(target, field) {
  return nativeApply(NATIVE_OBJECT_HAS_OWN_PROPERTY, target, [field]);
}

function nativeObjectIs(left, right) {
  return nativeApply(NATIVE_OBJECT_IS, NATIVE_OBJECT_CONSTRUCTOR, [left, right]);
}

function nativeCreateObject(prototype) {
  return nativeApply(NATIVE_OBJECT_CREATE, NATIVE_OBJECT_CONSTRUCTOR, [prototype]);
}

function nativeDefineProperty(target, field, descriptor) {
  return nativeApply(
    NATIVE_OBJECT_DEFINE_PROPERTY, NATIVE_OBJECT_CONSTRUCTOR, [target, field, descriptor]
  );
}

function nativeArrayIsArray(value) {
  return nativeApply(NATIVE_ARRAY_IS_ARRAY, NATIVE_OBJECT_CONSTRUCTOR, [value]);
}

function nativeNumberIsSafeInteger(value) {
  return nativeApply(NATIVE_NUMBER_IS_SAFE_INTEGER, NATIVE_NUMBER_CONSTRUCTOR, [value]);
}

function nativeArrayAppendData(array, value) {
  // Define the next own index directly. Array.prototype setters must never
  // intercept the post-Proxy publication of a captured read-set row.
  nativeDefineProperty(array, array.length, {
    value, enumerable: true, configurable: true, writable: true
  });
}

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function byId(roster, id) {
  const matches = [];
  for (let index = 0; index < roster.length; index += 1) {
    const unit = roster[index];
    if (!unit || typeof unit !== 'object') continue;
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(unit, 'id');
    } catch (_reflectionError) {
      fail('NATIVE_TURN_ACTOR_ID_INVALID',
        'Native actor identity must be an own data property', { field: 'id', reason: 'reflection_failure' });
    }
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      fail('NATIVE_TURN_ACTOR_ID_INVALID',
        'Native actor identity must be an own data property', { field: 'id', reason: 'missing_or_accessor' });
    }
    if (String(descriptor.value) === String(id)) matches.push(unit);
  }
  if (matches.length !== 1) {
    fail('NATIVE_TURN_ACTOR_ID_INVALID', `expected exactly one combatant for actor ${id}; found ${matches.length}`);
  }
  return matches[0];
}

function validateCounter(unit, key) {
  let descriptor;
  try {
    descriptor = nativeGetOwnPropertyDescriptor(unit, key);
  } catch (_reflectionError) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      'Native turn status counter must be an own nonnegative integer data property',
      { field: key, reason: 'reflection_failure' });
  }
  if (!descriptor) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      'Native turn status counter must be an own nonnegative integer data property',
      { field: key, reason: 'missing_own_data' });
  }
  if (!nativeHasOwnProperty(descriptor, 'value')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      'Native turn status counter must be an own nonnegative integer data property',
      { field: key, reason: 'accessor' });
  }
  const value = descriptor.value;
  if (typeof value !== 'number' || !nativeNumberIsSafeInteger(value) || value < 0) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      'Native turn status counter must be an own nonnegative integer data property',
      { field: key, reason: 'invalid_value' });
  }
  return { value, writable: descriptor.writable === true, descriptor };
}

function nativeTurnHasLiteralPrefix(value, prefix) {
  if (typeof value !== 'string' || value.length < prefix.length) return false;
  for (let index = 0; index < prefix.length; index += 1) {
    if (value[index] !== prefix[index]) return false;
  }
  return true;
}

function preflightOwnerShieldLedger(actor) {
  try {
    // This must be the first shield read on the owner-turn path. Legacy semantic
    // validators below retain their established codes, but they may only run
    // after every shield input has been proven to be own data.
    return effects.validateCompleteShieldLedgerState(actor, {
      verifyIdentityStability: true
    });
  } catch (error) {
    // Use only the descriptor reader's captured identity in this catch path.
    // Re-reading actorId/shield here could re-enter a Proxy get trap after the
    // snapshot rejected the caller-owned record.
    const actorId = typeof error?.unitId === 'string' ? error.unitId : null;
    const actorLabel = actorId || 'unit';
    const field = error && error.field;
    // The canonical shield projection also reads the Revive duration. Preserve
    // Native's established counter diagnostic (and its no-identity/no-value
    // privacy contract) when that descriptor is the first failing observation.
    if (field === 'reviveShieldTurns') {
      const reason = error.reason === 'own_accessor' ? 'accessor'
        : error.reason === 'inherited_property' ? 'missing_own_data'
          : error.reason || 'invalid_value';
      fail('NATIVE_TURN_STATUS_STATE_INVALID',
        'Native turn status counter must be an own nonnegative integer data property',
        { field, reason });
    }
    const shieldLayerFields = [
      'oathShieldLayer',
      'manaShieldLayer',
      'divineBarrierLayer',
      'runicMomentumLayer',
      'runeboundSlashLayer',
      'coGrantShieldBundle',
      'radiantGuardShieldLayer',
      'sacredOathShieldLayer',
      'radiantGuardSacredOathBundle'
    ];
    let shieldLayerField = false;
    if (typeof field === 'string') {
      for (let index = 0; index < shieldLayerFields.length; index += 1) {
        const root = shieldLayerFields[index];
        if (field === root || nativeTurnHasLiteralPrefix(field, root + '.')) {
          shieldLayerField = true;
          break;
        }
      }
    }
    const shieldLayerAccessor = error?.code === 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID'
      && error.reason === 'own_accessor'
      && shieldLayerField;
    if (shieldLayerAccessor) {
      fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED',
        actorLabel + '.' + field + ' must be an own data shield layer before owner-turn expiry',
        { actorId, field, reason: 'accessor', causeCode: error.code });
    }
    fail('NATIVE_TURN_STATUS_STATE_INVALID', actorLabel + ' has invalid canonical shield ledger state', {
      actorId, field: error.field || 'shieldLedger',
      reason: typeof error.reason === 'string' ? error.reason : null,
      causeCode: error.code || null
    });
  }
}

function sameNativeOwnDataDescriptor(actual, expected) {
  if (actual == null || expected == null) return actual == null && expected == null;
  return nativeHasOwnProperty(actual, 'value')
    && nativeHasOwnProperty(expected, 'value')
    && nativeObjectIs(actual.value, expected.value)
    && actual.writable === expected.writable
    && actual.enumerable === expected.enumerable
    && actual.configurable === expected.configurable;
}

function confirmNativeEffectStatusReadSet(readSet, actorId) {
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass === 1;
    for (let offset = 0; offset < readSet.length; offset += 1) {
      const index = reverse ? readSet.length - 1 - offset : offset;
      const entry = readSet[index];
      let current;
      try {
        current = nativeGetOwnPropertyDescriptor(entry.target, entry.field);
      } catch (_reflectionError) {
        fail('NATIVE_TURN_STATUS_STATE_INVALID',
          'Native owner-start effect read set became uninspectable', {
            actorId: String(actorId), field: entry.field, reason: 'reflection_failure'
          });
      }
      if (!sameNativeOwnDataDescriptor(current, entry.descriptor)) {
        fail('NATIVE_TURN_STATUS_STATE_INVALID',
          'Native owner-start effect state changed during descriptor capture', {
            actorId: String(actorId), field: entry.field, reason: 'read_set_changed'
          });
      }
    }
  }
}

function readNativeOwnBooleanStatus(actor, key, actorId) {
  let descriptor;
  try {
    descriptor = nativeGetOwnPropertyDescriptor(actor, key);
  } catch (_reflectionError) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      `${actorId}.${key} must be explicitly boolean`, {
        actorId: String(actorId), field: key, reason: 'reflection_failure'
      });
  }
  if (!descriptor || !nativeHasOwnProperty(descriptor, 'value')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      `${actorId}.${key} must be explicitly boolean`, {
        actorId: String(actorId), field: key,
        reason: descriptor ? 'accessor' : 'missing_own_data'
      });
  }
  if (typeof descriptor.value !== 'boolean') {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      `${actorId}.${key} must be explicitly boolean`, {
        actorId: String(actorId), field: key, reason: 'invalid_value'
      });
  }
  return { value: descriptor.value, descriptor };
}

function validateOwnerEndState(actor, actorId) {
  // One complete descriptor-only shield snapshot is the source of truth for
  // every shield check in this owner-turn preflight. Semantic validators below
  // run only against the detached own-data graph, never against a caller Proxy.
  const shieldValidation = preflightOwnerShieldLedger(actor);
  const shieldSnapshot = shieldValidation.sourceSnapshot;
  if (String(shieldSnapshot.id) !== String(actorId)) {
    fail('NATIVE_TURN_ACTOR_ID_INVALID',
      'Native actor identity changed between roster selection and owner-turn shield snapshot', {
        actorId: String(actorId), capturedActorId: String(shieldSnapshot.id), field: 'id'
      });
  }
  for (const key of ['miracleThreadHealCut', 'oathShieldCooldown', 'partyArmorPenTurns']) {
    validateCounter(actor, key);
  }
  for (const key of ['manaShieldTurns', 'reviveShieldTurns']) {
    validateCounter(shieldSnapshot, key);
  }

  for (const key of ['shield', 'reviveShieldAmount']) {
    const value = shieldSnapshot[key];
    if (!Object.prototype.hasOwnProperty.call(shieldSnapshot, key)
        || typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.${key} must be an explicit nonnegative number`, {
        actorId: String(actorId), field: key, value
      });
    }
  }
  if (!Object.prototype.hasOwnProperty.call(shieldSnapshot, 'oathShieldLayer')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.oathShieldLayer must be explicitly null or a complete layer ledger`, {
      actorId: String(actorId), field: 'oathShieldLayer'
    });
  }
  if (!Object.prototype.hasOwnProperty.call(shieldSnapshot, 'manaShieldLayer')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.manaShieldLayer must be explicitly null or a complete layer ledger`, {
      actorId: String(actorId), field: 'manaShieldLayer'
    });
  }
  if (!Object.prototype.hasOwnProperty.call(shieldSnapshot, 'divineBarrierLayer')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.divineBarrierLayer must be explicitly null or a complete layer ledger`, {
      actorId: String(actorId), field: 'divineBarrierLayer'
    });
  }
  if (!Object.prototype.hasOwnProperty.call(shieldSnapshot, 'runicMomentumLayer')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.runicMomentumLayer must be explicitly null or a complete layer ledger`, {
      actorId: String(actorId), field: 'runicMomentumLayer'
    });
  }
  if (!Object.prototype.hasOwnProperty.call(shieldSnapshot, 'runeboundSlashLayer')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.runeboundSlashLayer must be explicitly null or a complete layer ledger`, {
      actorId: String(actorId), field: 'runeboundSlashLayer'
    });
  }
  if (!Object.prototype.hasOwnProperty.call(shieldSnapshot, 'coGrantShieldBundle')) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.coGrantShieldBundle must be explicitly null or a complete composite layer ledger`, {
      actorId: String(actorId), field: 'coGrantShieldBundle'
    });
  }
  for (const field of ['radiantGuardShieldLayer', 'sacredOathShieldLayer', 'radiantGuardSacredOathBundle']) {
    if (!Object.prototype.hasOwnProperty.call(shieldSnapshot, field)) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.${field} must be explicitly null or a complete support shield ledger`, {
        actorId: String(actorId), field
      });
    }
  }
  try {
    effects.validateManaShieldLayerState(shieldSnapshot, { allowAbsent: false });
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.manaShieldLayer is invalid or inconsistent with aggregate shield`, {
      actorId: String(actorId), field: 'manaShieldLayer', causeCode: error.code || null,
      value: shieldSnapshot.manaShieldLayer, manaShieldTurns: shieldSnapshot.manaShieldTurns, shield: shieldSnapshot.shield
    });
  }
  try {
    effects.validateDivineBarrierLayerState(shieldSnapshot, { allowAbsent: false });
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.divineBarrierLayer is invalid or inconsistent with aggregate shield`, {
      actorId: String(actorId), field: 'divineBarrierLayer', causeCode: error.code || null,
      value: shieldSnapshot.divineBarrierLayer, shield: shieldSnapshot.shield
    });
  }
  try {
    effects.validateRunicMomentumLayerState(shieldSnapshot, { allowAbsent: false });
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.runicMomentumLayer is invalid or inconsistent with aggregate shield`, {
      actorId: String(actorId), field: 'runicMomentumLayer', causeCode: error.code || null,
      value: shieldSnapshot.runicMomentumLayer, shield: shieldSnapshot.shield
    });
  }
  try {
    effects.validateRuneboundSlashLayerState(shieldSnapshot, { allowAbsent: false });
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.runeboundSlashLayer is invalid or inconsistent with aggregate shield`, {
      actorId: String(actorId), field: 'runeboundSlashLayer', causeCode: error.code || null,
      value: shieldSnapshot.runeboundSlashLayer, shield: shieldSnapshot.shield
    });
  }
  if (shieldSnapshot.oathShieldLayer !== null) {
    const layer = shieldSnapshot.oathShieldLayer;
    if (!layer || typeof layer !== 'object' || Array.isArray(layer)
        || typeof layer.remaining !== 'number' || !Number.isFinite(layer.remaining) || layer.remaining < 0
        || typeof layer.capacity !== 'number' || !Number.isFinite(layer.capacity) || layer.capacity <= 0
        || layer.remaining > layer.capacity
        || !Number.isInteger(layer.turnsRemaining) || layer.turnsRemaining < 1 || layer.turnsRemaining > 2
        || shieldSnapshot.shield + 1e-9 < layer.remaining) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.oathShieldLayer is invalid or inconsistent with aggregate shield`, {
        actorId: String(actorId), field: 'oathShieldLayer', value: layer, shield: shieldSnapshot.shield
      });
    }
    if (layer.remaining > 0 && shieldSnapshot.reviveShieldAmount > 0) {
      fail('NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED', `${actorId} has overlapping Oathshield and Revive layers`, {
        actorId: String(actorId), pendingLayers: ['oathshield', 'revive']
      });
    }
  }
  try {
    effects.validateRadiantGuardShieldLayerState(shieldSnapshot, { allowAbsent: false });
    effects.validateSacredOathShieldLayerState(shieldSnapshot, { allowAbsent: false });
    effects.validateRadiantGuardSacredOathBundleState(shieldSnapshot, { allowAbsent: false });
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId} support shield ledger is invalid or inconsistent with aggregate shield`, {
      actorId: String(actorId), field: error.field || 'supportShieldLayer', causeCode: error.code || null,
      shield: shieldSnapshot.shield
    });
  }

  if (typeof actor.partyArmorPenSkipNextOwnerEnd !== 'boolean') {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.partyArmorPenSkipNextOwnerEnd must be explicitly boolean`, {
      actorId: String(actorId), field: 'partyArmorPenSkipNextOwnerEnd'
    });
  }
  const burnActionPending = readNativeOwnBooleanStatus(actor, 'burnActionPending', actorId);
  const burnDamagePenaltyActive = readNativeOwnBooleanStatus(actor, 'burnDamagePenaltyActive', actorId);
  try {
    effects.validateAegisProtectionState(actor);
  } catch (error) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.aegisProtections is invalid`, {
      actorId: String(actorId), field: 'aegisProtections', causeCode: error.code || null
    });
  }
  if (!Array.isArray(actor.effects)) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.effects must be an explicit array for owner-turn finalization`, {
      actorId: String(actorId), field: 'effects'
    });
  }
  for (const [index, timed] of actor.effects.entries()) {
    if (!timed || !Number.isInteger(timed.turns) || timed.turns < 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.effects[${index}].turns must be a nonnegative integer`, {
        actorId: String(actorId), field: `effects[${index}].turns`
      });
    }
  }
  if (actor.partyArmorPenTurns > 0) {
    for (const key of ['armorPenBuff', 'partyArmorPenBuff']) {
      if (typeof actor[key] !== 'number' || !Number.isFinite(actor[key]) || actor[key] < 0) {
        fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actorId}.${key} must be explicit while party AP is active`, {
          actorId: String(actorId), field: key, value: actor[key]
        });
      }
    }
  }
  return {
    snapshot: shieldSnapshot,
    sourceReadSet: shieldValidation.sourceReadSet,
    burnActionPending: burnActionPending.value,
    burnActionPendingDescriptor: burnActionPending.descriptor,
    burnDamagePenaltyActive: burnDamagePenaltyActive.value,
    burnDamagePenaltyActiveDescriptor: burnDamagePenaltyActive.descriptor
  };
}


function preflightTargetShieldLedger(actor, target, phase, actorId, targetId, targetIndex) {
  try {
    effects.inspectShieldLedger(target);
  } catch (error) {
    if (error?.code !== 'STRATEGY_SHIELD_LEDGER_INPUT_INVALID') {
      // Numeric and semantic errors retain the existing action-specific
      // validators below. This gate is specifically for untrusted reads:
      // accessors, inherited fields and reflection failures.
      return;
    }
    if (phase === 'Chaos Eruption') {
      failChaosEruptionPreflight('shieldDamageState', 'unresolved', targetIndex);
    }

    const field = typeof error.field === 'string' ? error.field : 'shieldLedger';
    if (phase === 'Black Sky rain'
        && (field === 'shield' || field === 'reviveShieldTurns' || field === 'reviveShieldAmount')) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        'Black Sky rain target shield and Revive state must be own data values',
        { actorId, targetId, field: 'shield/reviveShield', causeCode: error.code });
    }
    if (phase === 'Meteor Sigil' && field === 'shield') {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID',
        'Meteor Sigil target shield must be an own data value',
        { actorId, targetId, field: 'shield', causeCode: error.code });
    }
    if (phase === 'Meteor Sigil'
        && (field === 'reviveShieldTurns' || field === 'reviveShieldAmount')) {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID',
        'Meteor Sigil target Revive state must be own data values',
        { actorId, targetId, field: 'reviveShieldTurns/reviveShieldAmount', causeCode: error.code });
    }

    fail('NATIVE_TURN_SHIELD_LAYER_UNRESOLVED',
      targetId + ' shield state cannot be resolved before ' + phase,
      {
        actorId, targetId, phase, field,
        causeCode: error.code, reason: error.reason || null
      });
  }
}

function validateTargetShieldDamageState(actor, target, phase) {
  for (const field of ['oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer', 'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle', 'radiantGuardShieldLayer', 'sacredOathShieldLayer', 'radiantGuardSacredOathBundle']) {
    if (!Object.prototype.hasOwnProperty.call(target, field)) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${target.id}.${field} must be explicit before ${phase}`, {
        actorId: String(actor.id), targetId: String(target.id), field
      });
    }
  }
  try {
    effects.validateOathShieldLayerState(target, { allowAbsent: false });
    effects.validateManaShieldLayerState(target, { allowAbsent: false });
    effects.validateDivineBarrierLayerState(target, { allowAbsent: false });
    effects.validateRunicMomentumLayerState(target, { allowAbsent: false });
    effects.validateRuneboundSlashLayerState(target, { allowAbsent: false });
    effects.validateRadiantGuardShieldLayerState(target, { allowAbsent: false });
    effects.validateSacredOathShieldLayerState(target, { allowAbsent: false });
    effects.validateRadiantGuardSacredOathBundleState(target, { allowAbsent: false });
    effects.assertShieldDamageResolvable(target);
  } catch (error) {
    fail('NATIVE_TURN_SHIELD_LAYER_UNRESOLVED', `${target.id} shield state cannot be resolved before ${phase}`, {
      actorId: String(actor.id), targetId: String(target.id), phase,
      causeCode: error.code || null, layers: error.layers || null
    });
  }
}

function validateWitchHuntOwnerFlag(actor) {
  // Capture only the own Boolean after the independent Runebound residual
  // guard and before the shield-overlap phase checks that consume it.
  let descriptor;
  let failure = null;
  try {
    descriptor = Object.getOwnPropertyDescriptor(actor, 'witchHuntEnabled');
  } catch (_reflectionError) {
    failure = 'reflection_failure';
  }
  if (failure == null) {
    if (!descriptor) failure = 'missing_own_data';
    else if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) failure = 'accessor';
    else if (typeof descriptor.value !== 'boolean') failure = 'invalid_value';
  }
  if (failure != null) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      String(actor.id) + '.witchHuntEnabled must be an own data boolean', {
        actorId: String(actor.id), field: 'witchHuntEnabled', reason: failure
      });
  }
  return descriptor.value;
}

function validateOwnerStartLedgers(
  actor, hasWitchHuntAtStart = undefined, blackSkyRainQueueSnapshot = undefined, ownerStartStatusSnapshot = null
) {
  if (!ownerStartStatusSnapshot
      || !nativeNumberIsSafeInteger(ownerStartStatusSnapshot.chaosMarks)
      || ownerStartStatusSnapshot.chaosMarks < 0
      || !nativeNumberIsSafeInteger(ownerStartStatusSnapshot.chaosRecoveryTurns)
      || ownerStartStatusSnapshot.chaosRecoveryTurns < 0) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      'Native owner-start Chaos counters require the previously captured own-data snapshot', {
        field: 'chaosMarks/chaosRecoveryTurns', reason: 'missing_snapshot'
      });
  }
  const pending = [];

  if (!Array.isArray(actor.meteorQueue)) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.meteorQueue must be an explicit array`, {
      actorId: String(actor.id), field: 'meteorQueue'
    });
  }
  const meteorQueueAtOwnerStart = actor.meteorQueue;
  const meteorQueueLengthAtOwnerStart = meteorQueueAtOwnerStart.length;
  const meteorQueueRowSnapshots = new Array(meteorQueueLengthAtOwnerStart);
  for (let index = 0; index < meteorQueueLengthAtOwnerStart; index += 1) {
    const meteor = meteorQueueAtOwnerStart[index];
    let rowSnapshot;
    try {
      rowSnapshot = effects.snapshotMeteorQueueRowOwnData(meteor);
    } catch (error) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID',
        `${actor.id}.meteorQueue[${index}] must expose valid own-data targetId/multiplier/due fields`, {
          actorId: String(actor.id),
          field: `meteorQueue[${index}].${error.field || 'row'}`,
          reason: error.reason || 'invalid_row'
        });
    }
    if (rowSnapshot.due !== 'next_owner_turn_start'
        || typeof rowSnapshot.multiplier !== 'number'
        || !Number.isFinite(rowSnapshot.multiplier)
        || rowSnapshot.multiplier <= 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID',
        `${actor.id}.meteorQueue[${index}] is invalid`, {
          actorId: String(actor.id),
          field: `meteorQueue[${index}].${rowSnapshot.due !== 'next_owner_turn_start' ? 'due' : 'multiplier'}`
        });
    }
    meteorQueueRowSnapshots[index] = { meteor, rowSnapshot };
  }

  const hasChaosEruption = ownerStartStatusSnapshot.chaosMarks >= 9;
  if (!Array.isArray(actor.chaosRecoveryChains)) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.chaosRecoveryChains must be an explicit array`, {
      actorId: String(actor.id), field: 'chaosRecoveryChains'
    });
  }
  let activeChaosRecoveryTurns = 0;
  let hasChaosRecovery = false;
  for (const [index, chain] of actor.chaosRecoveryChains.entries()) {
    if (!chain || !Number.isInteger(chain.turns) || chain.turns < 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', `${actor.id}.chaosRecoveryChains[${index}].turns must be a nonnegative integer`, {
        actorId: String(actor.id), field: `chaosRecoveryChains[${index}].turns`
      });
    }
    if (chain.turns > 0) {
      hasChaosRecovery = true;
      activeChaosRecoveryTurns = Math.max(activeChaosRecoveryTurns, chain.turns);
      if (typeof chain.rate !== 'number' || !Number.isFinite(chain.rate) || chain.rate <= 0) {
        fail('NATIVE_TURN_CHAOS_RECOVERY_INPUT_INVALID',
          `${actor.id}.chaosRecoveryChains[${index}].rate must be explicit, finite and positive`, {
            actorId: String(actor.id), field: `chaosRecoveryChains[${index}].rate`, value: chain.rate
          });
      }
      const rawHealInput = actor.maxHP * chain.rate;
      if (!Number.isFinite(rawHealInput) || rawHealInput <= 0) {
        fail('NATIVE_TURN_CHAOS_RECOVERY_INPUT_INVALID',
          `${actor.id}.chaosRecoveryChains[${index}] raw heal input must remain finite and positive`, {
            actorId: String(actor.id), field: `chaosRecoveryChains[${index}].rawHealInput`, value: rawHealInput
          });
      }
    }
  }
  if (ownerStartStatusSnapshot.chaosRecoveryTurns !== activeChaosRecoveryTurns) {
    fail('NATIVE_TURN_CHAOS_RECOVERY_INPUT_INVALID',
      `${actor.id}.chaosRecoveryTurns must equal the maximum active chain duration`, {
        actorId: String(actor.id), field: 'chaosRecoveryTurns',
        value: ownerStartStatusSnapshot.chaosRecoveryTurns, expected: activeChaosRecoveryTurns
      });
  }

  const hasWitchHunt = typeof hasWitchHuntAtStart === 'boolean'
    ? hasWitchHuntAtStart : validateWitchHuntOwnerFlag(actor);

  const blackSkyRows = blackSkyRainQueueSnapshot
    ? blackSkyRainQueueSnapshot.rows : [];
  let hasBlackSkyRain = false;
  for (let index = 0; index < blackSkyRows.length; index += 1) {
    const rain = blackSkyRows[index].values;
    if (rain.turnsRemaining > 0) {
      hasBlackSkyRain = true;
      if (rain.damage <= 0) {
        fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
          `${actor.id}.blackSkyRainQueue[${index}].damage must be positive while active`, {
            actorId: String(actor.id),
            field: `blackSkyRainQueue[${index}].damage`, value: rain.damage
          });
      }
      if (rain.poisonedMultiplier <= 0) {
        fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
          `${actor.id}.blackSkyRainQueue[${index}].poisonedMultiplier must be positive while active`, {
            actorId: String(actor.id),
            field: `blackSkyRainQueue[${index}].poisonedMultiplier`,
            value: rain.poisonedMultiplier
          });
      }
    }
  }

  if (pending.length) {
    fail('NATIVE_TURN_OWNER_PHASE_UNRESOLVED',
      `actor ${actor.id} has caster-owned/delayed start effects whose phase ordering is not integrated: ${pending.join(', ')}`,
      { actorId: String(actor.id), pendingPhases: pending });
  }
  return {
    hasChaosRecovery,
    hasChaosEruption,
    hasWitchHunt,
    meteorQueueSnapshot: {
      queue: meteorQueueAtOwnerStart,
      length: meteorQueueLengthAtOwnerStart,
      rows: meteorQueueRowSnapshots
    }
  };
}

function validateBlackSkyRainResolutionInput(actor, roster, queueSnapshot) {
  const queueRows = queueSnapshot && queueSnapshot.rows;
  if (!Array.isArray(queueRows)) {
    fail('NATIVE_TURN_STATUS_STATE_INVALID',
      actor.id + '.blackSkyRainQueue must retain its descriptor-backed owner-start snapshot', {
        actorId: String(actor.id), field: 'blackSkyRainQueue'
      });
  }
  if (typeof actor.side !== 'string' || !actor.side.trim()) {
    fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
      actor.id + '.side must be explicit to resolve caster-owned Black Sky rain', {
        actorId: String(actor.id), field: 'side', value: actor.side
      });
  }
  for (let index = 0; index < queueRows.length; index += 1) {
    const effect = queueRows[index].values;
    if (effect.turnsRemaining <= 0) continue;
    let matchedTarget = null;
    let matchCount = 0;
    for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
      const unit = roster[rosterIndex];
      if (!unit || typeof unit !== 'object') continue;
      let idDescriptor;
      try {
        idDescriptor = Object.getOwnPropertyDescriptor(unit, 'id');
      } catch (_reflectionError) {
        fail('NATIVE_TURN_BLACK_SKY_TARGET_INVALID',
          'Black Sky rain target identity could not be inspected', {
            actorId: String(actor.id), targetId: effect.targetId,
            field: 'roster[' + rosterIndex + '].id'
          });
      }
      if (!idDescriptor || !Object.prototype.hasOwnProperty.call(idDescriptor, 'value')) {
        fail('NATIVE_TURN_BLACK_SKY_TARGET_INVALID',
          'Black Sky rain combatants require own-data identities', {
            actorId: String(actor.id), targetId: effect.targetId,
            field: 'roster[' + rosterIndex + '].id'
          });
      }
      if (String(idDescriptor.value) === effect.targetId) {
        matchedTarget = unit;
        matchCount += 1;
      }
    }
    if (matchCount !== 1 || matchedTarget === actor) {
      fail('NATIVE_TURN_BLACK_SKY_TARGET_INVALID',
        actor.id + '.blackSkyRainQueue target must resolve to exactly one other combatant', {
          actorId: String(actor.id), targetId: effect.targetId,
          field: 'blackSkyRainQueue[' + index + '].targetId', matchCount
        });
    }
    const target = matchedTarget;
    if (typeof target.side !== 'string' || !target.side.trim() || target.side === actor.side) {
      fail('NATIVE_TURN_BLACK_SKY_TARGET_INVALID',
        target.id + ' must be an explicitly identified enemy of the rain owner', {
          actorId: String(actor.id), targetId: String(target.id), field: 'side'
        });
    }
    if (typeof target.alive !== 'boolean') {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        target.id + '.alive must be explicit for Black Sky rain', {
          actorId: String(actor.id), targetId: String(target.id), field: 'alive', value: target.alive
        });
    }
    // A dead/missing target is not silently used to consume a caster-owned
    // duration. Its exact discard/retention behavior is not in this audit.
    if (!target.alive) {
      fail('NATIVE_TURN_BLACK_SKY_TARGET_UNRESOLVED',
        target.id + ' is not alive; Black Sky queue expiry for defeated targets is unresolved', {
          actorId: String(actor.id), targetId: String(target.id), field: 'alive', value: false
        });
    }
    if (typeof target.hp !== 'number' || !Number.isFinite(target.hp) || target.hp <= 0
        || typeof target.maxHP !== 'number' || !Number.isFinite(target.maxHP)
        || target.maxHP <= 0 || target.hp > target.maxHP) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        target.id + ' requires consistent positive HP/maxHP for Black Sky rain', {
          actorId: String(actor.id), targetId: String(target.id), field: 'hp/maxHP'
        });
    }
    const hasPoisonTurns = Object.prototype.hasOwnProperty.call(target, 'poisonTurns');
    const hasPoisonedFlag = Object.prototype.hasOwnProperty.call(target, 'poisoned');
    if (!hasPoisonTurns && !hasPoisonedFlag) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        target.id + ' requires explicit Poison state for the Black Sky rain multiplier', {
          actorId: String(actor.id), targetId: String(target.id), field: 'poisonTurns|poisoned'
        });
    }
    try {
      effects.isPoisonActive(target);
    } catch (error) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        target.id + ' has invalid or conflicting Poison state for the Black Sky rain multiplier', {
          actorId: String(actor.id), targetId: String(target.id), field: 'poisonTurns|poisoned',
          causeCode: error && error.code || null
        });
    }
    preflightTargetShieldLedger(
      actor, target, 'Black Sky rain', String(actor.id), String(effect.targetId), index);
    if (typeof target.shield !== 'number' || !Number.isFinite(target.shield) || target.shield < 0
        || !Number.isInteger(target.reviveShieldTurns) || target.reviveShieldTurns < 0
        || typeof target.reviveShieldAmount !== 'number' || !Number.isFinite(target.reviveShieldAmount)
        || target.reviveShieldAmount < 0) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        target.id + ' requires explicit shield and Revive-shield ledgers for Black Sky rain', {
          actorId: String(actor.id), targetId: String(target.id), field: 'shield/reviveShield'
        });
    }
    validateTargetShieldDamageState(actor, target, 'Black Sky rain');
    const targetClass = target.advanced_class_name || target.advancedClassName || target.class || target.role;
    if (typeof targetClass !== 'string' || !targetClass.trim()) {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        target.id + ' requires explicit combat class for Black Sky rain lethal-hit handling', {
          actorId: String(actor.id), targetId: String(target.id), field: 'class'
        });
    }
    if (targetClass === 'Saint' && typeof target.miracleThreadUsed !== 'boolean') {
      fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
        target.id + '.miracleThreadUsed must be explicit for a Saint Black Sky rain target', {
          actorId: String(actor.id), targetId: String(target.id), field: 'miracleThreadUsed'
        });
    }
  }
  try {
    return effects.preflightBlackSkyRainTick(actor, roster, queueSnapshot);
  } catch (error) {
    fail('NATIVE_TURN_BLACK_SKY_INPUT_INVALID',
      actor.id + ' Black Sky rain damage batch failed its all-target preflight', {
        actorId: String(actor.id),
        field: error && error.field || 'blackSkyRainQueue',
        causeCode: error && error.code || null,
        reason: error && error.reason || null
      });
  }
}

function chaosEruptionValueType(value) {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  try {
    if (Array.isArray(value)) return 'array';
  } catch (_) {
    return 'reflection_error';
  }
  return typeof value;
}

function failChaosEruptionPreflight(field, valueType, targetIndex) {
  const details = { field, valueType };
  if (Number.isSafeInteger(targetIndex) && targetIndex >= 0) {
    details.targetIndex = targetIndex;
  }
  fail('NATIVE_TURN_CHAOS_ERUPTION_INPUT_INVALID',
    'Chaos Eruption preflight input is invalid', details);
}

function readOwnChaosEruptionProviderField(source, field) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(source, field);
  } catch (_) {
    failChaosEruptionPreflight(field, 'reflection_error');
  }
  if (!descriptor) failChaosEruptionPreflight(field, 'missing');
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    failChaosEruptionPreflight(field, 'accessor');
  }
  return descriptor.value;
}

function validateChaosEruptionInput(actor, roster, context, provider, chaosMarksAtStart = null) {
  if (!nativeNumberIsSafeInteger(chaosMarksAtStart) || chaosMarksAtStart < 0) {
    failChaosEruptionPreflight('chaosMarksAtStart', 'invalid_value');
  }
  if (typeof provider !== 'function') {
    failChaosEruptionPreflight('chaosEruptionInputsProvider', 'missing');
  }

  let actorSide;
  let chaosRecoveryRate;
  let actorMaxHP;
  try {
    actorSide = actor.side;
    chaosRecoveryRate = actor.chaosRecoveryRate;
    actorMaxHP = actor.maxHP;
  } catch (_) {
    failChaosEruptionPreflight('actorState', 'reflection_error');
  }
  if (typeof actorSide !== 'string' || !actorSide.trim()) {
    failChaosEruptionPreflight('side', chaosEruptionValueType(actorSide));
  }
  if (typeof chaosRecoveryRate !== 'number' || !Number.isFinite(chaosRecoveryRate)
      || chaosRecoveryRate <= 0) {
    failChaosEruptionPreflight('chaosRecoveryRate', chaosEruptionValueType(chaosRecoveryRate));
  }

  let rawRecoveryInput;
  try {
    rawRecoveryInput = actorMaxHP * chaosRecoveryRate;
  } catch (_) {
    failChaosEruptionPreflight('chaosRecoveryRate', 'reflection_error');
  }
  if (!Number.isFinite(rawRecoveryInput) || rawRecoveryInput <= 0) {
    failChaosEruptionPreflight('chaosRecoveryRate', 'invalid_numeric_result');
  }

  // Build the provider projection while establishing the shield own-data
  // boundary for every living Chaos recipient. Dead opposing rows retain only
  // identity/liveness: their unused HP, shield and Revive accessors must never
  // be traversed by structuredClone() or treated as active damage recipients.
  const enemies = [];
  const providerRoster = [];
  const providerEnemies = [];
  for (let rosterIndex = 0; rosterIndex < roster.length; rosterIndex += 1) {
    const unit = roster[rosterIndex];
    if (!unit) {
      providerRoster[rosterIndex] = unit;
      continue;
    }

    let targetSide;
    try {
      targetSide = unit.side;
    } catch (_) {
      failChaosEruptionPreflight('recipientRoster', 'reflection_error');
    }
    let isEnemy;
    try {
      isEnemy = String(targetSide) !== actorSide;
    } catch (_) {
      failChaosEruptionPreflight('recipientRoster', 'reflection_error');
    }
    if (!isEnemy) {
      providerRoster[rosterIndex] = unit;
      continue;
    }

    const targetIndex = enemies.length;
    enemies[targetIndex] = unit;
    let targetId;
    let alive;
    try {
      targetId = unit.id;
      alive = unit.alive;
    } catch (_) {
      failChaosEruptionPreflight('recipientState', 'reflection_error', targetIndex);
    }
    let targetIdKey = '';
    try {
      targetIdKey = targetId == null ? '' : String(targetId).trim();
    } catch (_) {
      failChaosEruptionPreflight('side/id', 'reflection_error', targetIndex);
    }
    if (!targetIdKey) failChaosEruptionPreflight('side/id', 'invalid_identity', targetIndex);
    if (typeof alive !== 'boolean') {
      failChaosEruptionPreflight('alive', chaosEruptionValueType(alive), targetIndex);
    }

    if (!alive) {
      // The provider can still correlate roster order and identity, but it
      // cannot cause unused properties on a defeated recipient to execute.
      const deadRecipient = { id: targetId, side: targetSide, alive: false };
      providerRoster[rosterIndex] = deadRecipient;
      providerEnemies[providerEnemies.length] = deadRecipient;
      continue;
    }

    if (typeof targetSide !== 'string' || !targetSide.trim()) {
      failChaosEruptionPreflight('side/id', 'invalid_identity', targetIndex);
    }
    preflightTargetShieldLedger(
      actor, unit, 'Chaos Eruption', String(actor.id), targetIdKey, targetIndex);
    providerRoster[rosterIndex] = unit;
    providerEnemies[providerEnemies.length] = unit;
  }

  // Preserve a separate sanitized snapshot for the later Recovery projection.
  // That consumer also clones a roster after the Eruption provider returns;
  // cloning the original roster there would re-enter unused dead-recipient
  // shield accessors even though the first provider boundary was safe.
  const recoveryProjectionRoster = structuredClone(providerRoster);

  let supplied;
  try {
    supplied = provider({
      roster: structuredClone(providerRoster),
      actor: structuredClone(actor),
      enemies: structuredClone(providerEnemies),
      context: structuredClone(context)
    });
  } catch (_) {
    // Provider code and clone failures are caller-controlled. Never retain an
    // exception, message, stack, cause, or arbitrary property from that path.
    failChaosEruptionPreflight('chaosEruptionInputsProvider', 'provider_error');
  }
  const suppliedType = chaosEruptionValueType(supplied);
  if (!supplied || typeof supplied !== 'object' || suppliedType === 'array'
      || suppliedType === 'reflection_error') {
    failChaosEruptionPreflight('chaosEruptionInputsProvider', suppliedType);
  }

  // Read only own data fields. A provider getter must not become a second
  // diagnostic channel or execute as a side effect of input validation.
  const slashBase = readOwnChaosEruptionProviderField(supplied, 'slashBase');
  const turnBonus = readOwnChaosEruptionProviderField(supplied, 'turnBonus');
  const evasionRolls = readOwnChaosEruptionProviderField(supplied, 'evasionRolls');
  if (typeof slashBase !== 'number' || !Number.isFinite(slashBase) || slashBase <= 0) {
    failChaosEruptionPreflight('slashBase', chaosEruptionValueType(slashBase));
  }
  if (typeof turnBonus !== 'number' || !Number.isFinite(turnBonus) || turnBonus <= 0) {
    failChaosEruptionPreflight('turnBonus', chaosEruptionValueType(turnBonus));
  }
  const evasionRollsType = chaosEruptionValueType(evasionRolls);
  if (!evasionRolls || typeof evasionRolls !== 'object'
      || evasionRollsType === 'array' || evasionRollsType === 'reflection_error') {
    failChaosEruptionPreflight('evasionRolls', evasionRollsType);
  }
  const rawDamage = 10 * slashBase * turnBonus * 0.5;
  if (!Number.isFinite(rawDamage) || rawDamage <= 0) {
    failChaosEruptionPreflight('rawDamage', 'invalid_numeric_result');
  }

  // Pass only the own-data evasion outcomes required by living Assassins.
  // Never clone the provider-controlled map: unrelated enumerable getters and
  // inherited booleans must not execute or silently change after cloning.
  const copiedEvasionRolls = Object.create(null);
  for (let targetIndex = 0; targetIndex < enemies.length; targetIndex += 1) {
    const target = enemies[targetIndex];
    let targetSide;
    let targetId;
    let alive;
    let hp;
    let maxHP;
    let shield;
    let reviveShieldTurns;
    let reviveShieldAmount;
    try {
      targetSide = target.side;
      targetId = target.id;
      alive = target.alive;
    } catch (_) {
      failChaosEruptionPreflight('recipientState', 'reflection_error', targetIndex);
    }

    let targetIdKey = '';
    try {
      targetIdKey = targetId == null ? '' : String(targetId).trim();
    } catch (_) {
      failChaosEruptionPreflight('side/id', 'reflection_error', targetIndex);
    }
    if (typeof targetSide !== 'string' || !targetSide.trim() || !targetIdKey) {
      failChaosEruptionPreflight('side/id', 'invalid_identity', targetIndex);
    }
    if (typeof alive !== 'boolean') {
      failChaosEruptionPreflight('alive', chaosEruptionValueType(alive), targetIndex);
    }
    if (!alive) continue;

    // Dead recipients are excluded before any HP/shield ledger is inspected.
    // These fields are irrelevant to this action for a non-living target.
    try {
      hp = target.hp;
      maxHP = target.maxHP;
      shield = target.shield;
      reviveShieldTurns = target.reviveShieldTurns;
      reviveShieldAmount = target.reviveShieldAmount;
    } catch (_) {
      failChaosEruptionPreflight('recipientState', 'reflection_error', targetIndex);
    }

    if (typeof hp !== 'number' || !Number.isFinite(hp) || hp <= 0
        || typeof maxHP !== 'number' || !Number.isFinite(maxHP)
        || maxHP <= 0 || hp > maxHP) {
      failChaosEruptionPreflight('hp/maxHP', 'invalid_numeric_state', targetIndex);
    }
    if (typeof shield !== 'number' || !Number.isFinite(shield) || shield < 0
        || !Number.isInteger(reviveShieldTurns) || reviveShieldTurns < 0
        || typeof reviveShieldAmount !== 'number' || !Number.isFinite(reviveShieldAmount)
        || reviveShieldAmount < 0) {
      failChaosEruptionPreflight('shield/reviveShield', 'invalid_numeric_state', targetIndex);
    }

    try {
      validateTargetShieldDamageState(actor, target, 'Chaos Eruption');
    } catch (_) {
      // This shared validator serves other mechanics and includes IDs in its
      // current diagnostics. Collapse it to the stable recipient index.
      failChaosEruptionPreflight('shieldDamageState', 'unresolved', targetIndex);
    }

    let targetClass;
    try {
      targetClass = target.advanced_class_name || target.advancedClassName || target.class || target.role;
    } catch (_) {
      failChaosEruptionPreflight('class', 'reflection_error', targetIndex);
    }
    if (typeof targetClass !== 'string' || !targetClass.trim()) {
      failChaosEruptionPreflight('class', chaosEruptionValueType(targetClass), targetIndex);
    }
    if (targetClass === 'Saint') {
      let miracleThreadUsed;
      try {
        miracleThreadUsed = target.miracleThreadUsed;
      } catch (_) {
        failChaosEruptionPreflight('miracleThreadUsed', 'reflection_error', targetIndex);
      }
      if (typeof miracleThreadUsed !== 'boolean') {
        failChaosEruptionPreflight('miracleThreadUsed',
          chaosEruptionValueType(miracleThreadUsed), targetIndex);
      }
    }
    if (targetClass === 'Assassin') {
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(evasionRolls, targetIdKey);
      } catch (_) {
        failChaosEruptionPreflight('evasionRolls', 'reflection_error', targetIndex);
      }
      // An absent own descriptor is unresolved even if the prototype happens
      // to provide a Boolean. Accessors are rejected without invoking them.
      if (!descriptor) {
        failChaosEruptionPreflight('evasionRolls', 'missing', targetIndex);
      }
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        failChaosEruptionPreflight('evasionRolls', 'accessor', targetIndex);
      }
      const evasionOutcome = descriptor.value;
      if (typeof evasionOutcome !== 'boolean') {
        failChaosEruptionPreflight('evasionRolls', chaosEruptionValueType(evasionOutcome), targetIndex);
      }
      try {
        Object.defineProperty(copiedEvasionRolls, targetIdKey, {
          value: evasionOutcome,
          enumerable: true,
          configurable: true,
          writable: true
        });
      } catch (_) {
        failChaosEruptionPreflight('evasionRolls', 'reflection_error', targetIndex);
      }
    }
  }
  // The recovery projection must use the same owner-start Chaos counter that
  // selected the Eruption phase. The detached roster was captured before the
  // provider callback; reassert the Native snapshot after that callback too,
  // so later projection code never gates on an independently-read live value.
  const recoveryProjectionActor = byId(recoveryProjectionRoster, actor.id);
  const recoveryProjectionChaosMarks = nativeGetOwnPropertyDescriptor(
    recoveryProjectionActor, 'chaosMarks'
  );
  if (!recoveryProjectionChaosMarks
      || !nativeHasOwnProperty(recoveryProjectionChaosMarks, 'value')) {
    failChaosEruptionPreflight('recoveryProjection.chaosMarks', 'missing_or_accessor');
  }
  nativeDefineProperty(recoveryProjectionActor, 'chaosMarks', {
    ...recoveryProjectionChaosMarks,
    value: chaosMarksAtStart
  });
  return {
    slashBase, turnBonus, evasionRolls: copiedEvasionRolls, enemies,
    recoveryProjectionRoster,
    chaosMarksAtStart
  };
}

function validateChaosRecoveryMultiplierInputs(actor, roster, context, provider, {
  hasChaosRecovery, hasChaosEruption, chaosEruptionInput
} = {}) {
  if (!hasChaosRecovery && !hasChaosEruption) return null;

  // Build the exact owner-start projection on clones. The multiplier is
  // requested after target-owned DOTs (and after a due Eruption has created
  // its chain), but before the real branch has consumed any status or queue.
  const recoverySourceRoster = hasChaosEruption && chaosEruptionInput?.recoveryProjectionRoster
    ? chaosEruptionInput.recoveryProjectionRoster
    : roster;
  const projectedRoster = structuredClone(recoverySourceRoster);
  const projectedActor = byId(projectedRoster, actor.id);
  effects.tickStartOfOwnerTurn(projectedActor, { burnOutgoingPenaltyForAction: false });
  if (!projectedActor.alive || !(projectedActor.hp > 0)) return [];

  if (hasChaosEruption) {
    const capturedChaosMarks = chaosEruptionInput?.chaosMarksAtStart;
    if (!nativeNumberIsSafeInteger(capturedChaosMarks) || capturedChaosMarks < 0) {
      failChaosEruptionPreflight('recoveryProjection.chaosMarksAtStart', 'invalid_value');
    }
    const projectedChaosMarksDescriptor = nativeGetOwnPropertyDescriptor(
      projectedActor, 'chaosMarks'
    );
    if (!projectedChaosMarksDescriptor
        || !nativeHasOwnProperty(projectedChaosMarksDescriptor, 'value')) {
      failChaosEruptionPreflight('recoveryProjection.chaosMarks', 'missing_or_accessor');
    }
    nativeDefineProperty(projectedActor, 'chaosMarks', {
      ...projectedChaosMarksDescriptor,
      value: capturedChaosMarks
    });
    if (!chaosEruptionInput) {
      failChaosEruptionPreflight('chaosEruptionInputs', 'missing');
    }
    const projectedEnemies = projectedRoster.filter(unit => unit.side !== projectedActor.side);
    const expectedEventCount = projectedEnemies.filter(unit => unit.alive === true).length;
    const result = effects.resolveChaosEruption(projectedActor, projectedEnemies,
      chaosEruptionInput.slashBase, chaosEruptionInput.turnBonus,
      { evasionRolls: chaosEruptionInput.evasionRolls });
    if (!result || result.fired !== true || !Array.isArray(result.events)
        || result.events.length !== expectedEventCount) {
      fail('NATIVE_TURN_CHAOS_ERUPTION_RESOLUTION_INVARIANT',
        'Chaos Eruption did not return one event per live enemy in its validated owner-start projection', {
          expectedEventCount,
          observedEventCount: Array.isArray(result?.events) ? result.events.length : null,
          resolutionFired: result?.fired === true
        });
    }
  }

  const hasProjectedRecovery = projectedActor.chaosRecoveryChains.some(chain => chain.turns > 0);
  if (!hasProjectedRecovery) return [];
  if (typeof provider !== 'function') {
    fail('NATIVE_TURN_CHAOS_RECOVERY_INPUT_INVALID',
      'chaosRecoveryHealMultiplierProvider is required for every active Recovery chain', {
        actorId: String(actor.id), field: 'chaosRecoveryHealMultiplierProvider'
      });
  }

  const multipliers = [];
  for (const [chainIndex, chain] of projectedActor.chaosRecoveryChains.entries()) {
    if (chain.turns <= 0) continue;
    // Supply the same integer raw-heal amount the effect kernel will use;
    // callers must not derive a multiplier from an unrounded approximation.
    const rawHeal = jsRound(projectedActor.maxHP * chain.rate);
    const declared = provider({
      roster: structuredClone(projectedRoster),
      actor: structuredClone(projectedActor),
      chain: structuredClone(chain),
      chainIndex,
      rawHeal,
      context: structuredClone(context),
      stage: 'pre_poison'
    });
    if (!declared || typeof declared !== 'object' || Array.isArray(declared)
        || declared.complete !== true || declared.stage !== 'pre_poison'
        || typeof declared.multiplier !== 'number' || !Number.isFinite(declared.multiplier)
        || declared.multiplier <= 0) {
      fail('NATIVE_TURN_CHAOS_RECOVERY_INPUT_INVALID',
        'Chaos Recovery requires a complete positive current pre-Poison heal multiplier for every active chain', {
          actorId: String(actor.id), field: `chaosRecoveryHealMultiplierProvider[${chainIndex}]`, value: declared
        });
    }
    multipliers[chainIndex] = declared.multiplier;
  }
  return multipliers;
}

function validateMeteorResolutionInput(actor, roster, ownerStartMeteorQueueSnapshot) {
  const meteorQueueAtPreflight = ownerStartMeteorQueueSnapshot?.queue;
  const meteorQueueLengthAtPreflight = ownerStartMeteorQueueSnapshot?.length;
  const ownerStartRows = ownerStartMeteorQueueSnapshot?.rows;
  if (!meteorQueueAtPreflight || actor.meteorQueue !== meteorQueueAtPreflight
      || !Number.isSafeInteger(meteorQueueLengthAtPreflight)
      || meteorQueueAtPreflight.length !== meteorQueueLengthAtPreflight
      || !Array.isArray(ownerStartRows) || ownerStartRows.length !== meteorQueueLengthAtPreflight) {
    fail('NATIVE_TURN_METEOR_INPUT_INVALID',
      'Meteor queue identity/length changed after owner-start ledger snapshot', {
        actorId: String(actor.id), field: 'meteorQueue', reason: 'prepared_read_set_mismatch'
      });
  }
  if (!meteorQueueLengthAtPreflight) return [];
  const ownerFields = ['attackCore', 'attackEquipment', 'petAttackContribution'];
  const targetAliveReadSet = [];
  for (const field of ownerFields) {
    if (typeof actor[field] !== 'number' || !Number.isFinite(actor[field]) || actor[field] < 0) {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID', actor.id + '.' + field
        + ' must be explicit, finite and nonnegative for Meteor Sigil', {
        actorId: String(actor.id), field, value: actor[field]
      });
    }
  }
  for (let index = 0; index < meteorQueueLengthAtPreflight; index += 1) {
    const meteor = meteorQueueAtPreflight[index];
    const ownerStartRow = ownerStartRows[index];
    if (!ownerStartRow || ownerStartRow.meteor !== meteor || !ownerStartRow.rowSnapshot) {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID',
        'Meteor queue row identity changed after owner-start ledger validation', {
          actorId: String(actor.id), field: 'meteorQueue[' + index + ']', reason: 'prepared_read_set_mismatch'
        });
    }
    const rowSnapshot = ownerStartRow.rowSnapshot;
    const sourceTargetId = rowSnapshot.targetId;
    const targetId = sourceTargetId;
    const multiplier = rowSnapshot.multiplier;
    const target = roster.find(unit => String(unit.id) === targetId);
    if (!target || target === actor) {
      fail('NATIVE_TURN_METEOR_TARGET_INVALID',
        actor.id + '.meteorQueue[' + index + '] must reference one other combatant in the current roster', {
          actorId: String(actor.id), field: 'meteorQueue[' + index + '].targetId', targetId
        });
    }
    // Use the same descriptor-only trust boundary as the eventual Effects
    // resolver. This runs before the support-shield owner-start transaction;
    // an accessor or reflection failure must not pass preflight and fail only
    // after shield clocks have already committed.
    const aliveSnapshot = effects.snapshotMeteorTargetAliveOwnData(target, targetId);
    targetAliveReadSet.push({
      meteor,
      target,
      targetId,
      sourceTargetId,
      multiplier,
      rowSnapshot,
      snapshot: aliveSnapshot,
      index
    });
    if (!aliveSnapshot.alive) continue;

    preflightTargetShieldLedger(
      actor, target, 'Meteor Sigil', String(actor.id), targetId, index);
    for (const field of ['defenseCore', 'defenseEquipment', 'petDefenseContribution', 'shield']) {
      if (typeof target[field] !== 'number' || !Number.isFinite(target[field]) || target[field] < 0) {
        fail('NATIVE_TURN_METEOR_INPUT_INVALID', target.id + '.' + field
          + ' must be explicit, finite and nonnegative for Meteor Sigil', {
          actorId: String(actor.id), targetId: String(target.id), field, value: target[field]
        });
      }
    }
    if (typeof target.hp !== 'number' || !Number.isFinite(target.hp) || target.hp <= 0
        || typeof target.maxHP !== 'number' || !Number.isFinite(target.maxHP)
        || target.maxHP <= 0 || target.hp > target.maxHP) {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID',
        target.id + ' requires consistent positive HP/maxHP for Meteor Sigil', {
          actorId: String(actor.id), targetId: String(target.id), field: 'hp/maxHP'
        });
    }
    if (!Number.isInteger(target.reviveShieldTurns) || target.reviveShieldTurns < 0
        || typeof target.reviveShieldAmount !== 'number' || !Number.isFinite(target.reviveShieldAmount)
        || target.reviveShieldAmount < 0) {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID',
        target.id + ' requires explicit revive-shield ledgers for Meteor Sigil', {
          actorId: String(actor.id), targetId: String(target.id), field: 'reviveShieldTurns/reviveShieldAmount'
        });
    }
    validateTargetShieldDamageState(actor, target, 'Meteor Sigil');
    const targetClass = target.advanced_class_name || target.advancedClassName || target.class || target.role;
    if (targetClass === 'Saint' && typeof target.miracleThreadUsed !== 'boolean') {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID',
        target.id + '.miracleThreadUsed must be explicit for a Saint Meteor target', {
          actorId: String(actor.id), targetId: String(target.id), field: 'miracleThreadUsed'
        });
    }
    const attackerScore = actor.attackCore + 0.5 * actor.attackEquipment;
    const defenderScore = target.defenseCore + 0.5 * target.defenseEquipment;
    const attackerWins = attackerScore > defenderScore;
    const base = attackerWins
      ? actor.attackCore + actor.attackEquipment + actor.petAttackContribution
      : 0.5 * (actor.attackCore + actor.attackEquipment) + actor.petAttackContribution;
    const damageInput = base * multiplier;
    if (![attackerScore, defenderScore, base, damageInput].every(Number.isFinite) || damageInput < 0) {
      fail('NATIVE_TURN_METEOR_INPUT_INVALID',
        actor.id + ' Meteor damage arithmetic must remain finite and nonnegative', {
          actorId: String(actor.id), targetId: String(target.id), field: 'meteorQueue[' + index + '].damageInput'
        });
    }
  }

  // Descriptor reads may invoke Proxy callbacks. Reconfirm the complete row
  // and target read sets after all validation and before any owner-start work.
  // Alternating direction catches a later row callback mutating an earlier row.
  for (let pass = 0; pass < 3; pass += 1) {
    for (let offset = 0; offset < targetAliveReadSet.length; offset += 1) {
      const index = pass % 2 === 0
        ? offset : targetAliveReadSet.length - 1 - offset;
      const entry = targetAliveReadSet[index];
      effects.confirmMeteorTargetAliveOwnData(
        entry.target, entry.targetId, entry.snapshot
      );
      try {
        effects.confirmMeteorQueueRowOwnData(entry.meteor, entry.rowSnapshot);
      } catch (error) {
        fail('NATIVE_TURN_METEOR_INPUT_INVALID',
          'Meteor queue row changed during Native preflight', {
            actorId: String(actor.id),
            field: 'meteorQueue[' + entry.index + '].' + (error.field || 'row'),
            reason: error.reason || 'read_set_changed'
          });
      }
    }
  }
  // Bind the exact staged queue object and length to this decision. The
  // Effects resolver must not accept a replacement/truncated queue or lose a
  // prepared row simply because it disappeared before resolution.
  Object.defineProperty(targetAliveReadSet, 'meteorQueue', {
    value: meteorQueueAtPreflight, enumerable: false
  });
  Object.defineProperty(targetAliveReadSet, 'meteorQueueLength', {
    value: meteorQueueLengthAtPreflight, enumerable: false
  });
  return targetAliveReadSet;
}

function validateWitchHuntResolutionInput(actor, roster) {
  let actorState;
  try {
    // Snapshot the owner through own data descriptors before class/resource
    // resolution. This keeps an accessor/inherited class or slot flag from
    // running ahead of the owner-start preflight.
    actorState = effects.inspectWitchHuntParticipantState(actor);
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      'Witch Hunt owner fields must be own data values before owner-start work', {
        field: error.field || null, reason: error.reason || 'invalid_value'
      });
  }
  if (!['ally', 'enemy'].includes(actorState.side)) {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      'Witch Hunt owner side must be exactly ally or enemy before owner-start work',
      { actorId: String(actorState.id), field: 'side', reason: 'invalid_value' });
  }
  if (actorState.combatClass !== 'Inquisitor') {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      `Witch Hunt is only integrated for an explicitly identified Inquisitor owner; received ${actorState.combatClass || 'unknown class'}`,
      { actorId: String(actorState.id), field: 'class', value: actorState.combatClass });
  }
  try {
    advancedResource.previewInquisitorZealOwnerTurnGain(actor);
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_RESOURCE_INPUT_INVALID',
      `${actorState.id} requires a valid explicit Zeal ledger for the captured Inquisitor owner-turn gain`, {
        actorId: String(actorState.id), causeCode: error.code || null, cause: error.message,
        resourceNames: error.resourceNames || null, resource: error.resource, max: error.max
      });
  }

  // Read only the exact two real participants. Vacant padded initiative slots
  // are inspected through their optional own-data flag, never ordinary [[Get]].
  let realRoster;
  try {
    realRoster = roster.filter(unit => !effects.inspectWitchHuntSlotVacant(unit));
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      'Witch Hunt roster slot flags must be own data values before participant resolution', {
        field: error.field || 'slotVacant', reason: error.reason || 'invalid_value'
      });
  }
  if (!['ally', 'enemy'].includes(actorState.side)) {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      'Witch Hunt owner side must be exactly ally or enemy before owner-start work',
      { actorId: String(actorState.id), field: 'side', reason: 'invalid_value', side: actorState.side });
  }
  if (actorState.slotVacant || realRoster.length !== 2 || !realRoster.includes(actor)) {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      'Witch Hunt is capture-backed only for exactly one owner and one other real combatant; vacant initiative positions do not count as participants', {
        actorId: String(actorState.id), field: 'roster',
        rosterSize: realRoster.length, paddedRosterSize: roster.length
      });
  }
  const targetUnits = realRoster.filter(unit => unit !== actor);
  if (targetUnits.length !== 1) {
    fail('NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED',
      'Witch Hunt requires exactly one non-owner participant', {
        actorId: String(actorState.id), field: 'roster'
      });
  }
  let targetAlive;
  try {
    targetAlive = effects.inspectWitchHuntAlive(targetUnits[0]);
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED',
      'Witch Hunt target alive state must be an own data value before side or class inspection', {
        field: error.field || 'alive', reason: error.reason || 'invalid_value'
      });
  }
  if (targetAlive !== true) {
    fail('NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED',
      'Witch Hunt requires a live opposing target before participant side/class inspection', {
        actorId: String(actorState.id), field: 'alive', reason: 'invalid_value'
      });
  }
  let participantStates;
  try {
    participantStates = realRoster.map(unit => ({
      unit,
      state: unit === actor ? actorState : effects.inspectWitchHuntParticipantState(unit)
    }));
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED',
      'Witch Hunt participant state must be captured through own data descriptors before owner-start work', {
        field: error.field || null, reason: error.reason || 'invalid_value'
      });
  }
  const invalidSideParticipant = participantStates.find(row =>
    !['ally', 'enemy'].includes(row.state.side));
  if (invalidSideParticipant) {
    const isOwner = invalidSideParticipant.unit === actor;
    fail(isOwner ? 'NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED'
      : 'NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED',
    isOwner
      ? 'Witch Hunt owner side must be exactly ally or enemy before owner-start work'
      : 'Witch Hunt target side must be exactly ally or enemy before owner-start work',
    { field: 'side', reason: 'invalid_value' });
  }
  const allies = participantStates.filter(row => row.state.side === actorState.side);
  const opposingSide = actorState.side === 'ally' ? 'enemy' : 'ally';
  const enemies = participantStates.filter(row => row.state.side === opposingSide);
  if (allies.length !== 1 || allies[0].unit !== actor || enemies.length !== 1) {
    fail('NATIVE_TURN_WITCH_HUNT_INPUT_UNRESOLVED',
      'Witch Hunt target eligibility is only established for one owner versus one opposing combatant', {
        actorId: String(actorState.id), field: 'roster',
        allyCount: allies.length, enemyCount: enemies.length
      });
  }

  const { unit: target, state: targetState } = enemies[0];
  if (targetState.alive !== true || typeof targetState.hp !== 'number'
      || !Number.isFinite(targetState.hp) || targetState.hp <= 0
      || typeof targetState.maxHP !== 'number' || !Number.isFinite(targetState.maxHP)
      || targetState.maxHP <= 0 || targetState.hp > targetState.maxHP) {
    fail('NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED',
      `${targetState.id} requires a live, internally consistent target HP state`, {
        actorId: String(actorState.id), targetId: String(targetState.id), field: 'hp/maxHP/alive'
      });
  }
  try {
    // The counter must be an own writable data property before Zeal gain,
    // target DOTs or any other owner-start state can be mutated.
    effects.validateWitchHuntMarkState(target);
  } catch (error) {
    fail('NATIVE_TURN_WITCH_HUNT_MARK_STATE_UNRESOLVED',
      `${targetState.id}.witchMarks must be an own writable integer from 0 through 9 before the owner-start mark tick`, {
        actorId: String(actorState.id), targetId: String(targetState.id), field: 'witchMarks',
        reason: error.reason || 'invalid_value'
      });
  }

  const layerFields = [
    'oathShieldLayer', 'manaShieldLayer', 'divineBarrierLayer',
    'runicMomentumLayer', 'runeboundSlashLayer', 'coGrantShieldBundle',
    'radiantGuardShieldLayer', 'sacredOathShieldLayer',
    'radiantGuardSacredOathBundle'
  ];
  const activeLayerFields = layerFields.filter(field => targetState[field] != null);
  if (typeof targetState.shield !== 'number' || !Number.isFinite(targetState.shield)
      || targetState.shield !== 0 || activeLayerFields.length
      || targetState.manaShieldTurns !== 0
      || targetState.reviveShieldAmount !== 0 || targetState.reviveShieldTurns !== 0) {
    fail('NATIVE_TURN_WITCH_HUNT_SHIELD_UNRESOLVED',
      `${targetState.id} has a shield layer or nonzero shield state; Witch Hunt shield interaction is not capture-validated`, {
        actorId: String(actorState.id), targetId: String(targetState.id), field: 'shield/layers',
        activeLayerFields, shield: targetState.shield,
        manaShieldTurns: targetState.manaShieldTurns,
        reviveShieldAmount: targetState.reviveShieldAmount,
        reviveShieldTurns: targetState.reviveShieldTurns
      });
  }

  if (typeof targetState.combatClass !== 'string' || !targetState.combatClass.trim()) {
    fail('NATIVE_TURN_WITCH_HUNT_TARGET_UNRESOLVED',
      `${targetState.id} requires an explicit class for lethal-hit handling`, {
        actorId: String(actorState.id), targetId: String(targetState.id), field: 'class'
      });
  }
  const expectedDamage = jsRound(targetState.maxHP * 0.30);
  if (targetState.combatClass === 'Saint' && expectedDamage >= targetState.hp
      && targetState.miracleThreadUsed !== true) {
    fail('NATIVE_TURN_WITCH_HUNT_LETHAL_SAINT_UNRESOLVED',
      `${targetState.id} could trigger Miracle Thread from a lethal Witch Hunt; this interaction is not capture-validated`, {
        actorId: String(actorState.id), targetId: String(targetState.id), field: 'miracleThreadUsed',
        expectedDamage, targetHP: targetState.hp, miracleThreadUsed: targetState.miracleThreadUsed
      });
  }
  return target;
}

/**
 * Create a native target-owner turn lifecycle.
 *
 * The parts 19–20 audit (10,165 matches) and a separate 12-match complete-log
 * cohort both observe target-owned DOT rows before co-occurring stun_skip rows.
 * The 12-match cohort has 41 DOT/Stun overlaps with every DOT row before Stun,
 * and no reverse ordering among Frostfire -> Poison -> Burn -> Bleed. This
 * adapter resolves the capture-audited Meteor Sigil delayed explosion before
 * the target-owned DOT sequence, and adds a bounded 1v1 Inquisitor Witch Hunt
 * mark tick after those DOTs. Chaos and Black Sky retain their separately
 * gated paths. Witch Hunt is blocked with
 * Stun/Meteor/Black-Sky/Chaos overlap, any shielded target, lethal Saint
 * interaction, or larger rosters. Reactions and universal cleanup remain
 * caller-blocked.
 */
function createNativeTurnLifecycle({
  burnOutgoingPenaltyForActionProvider = null,
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  manaShieldResidualExpiryPolicy = null
} = {}) {
  if (burnOutgoingPenaltyForActionProvider != null
      && typeof burnOutgoingPenaltyForActionProvider !== 'function') {
    throw new TypeError('burnOutgoingPenaltyForActionProvider must be a function or null');
  }
  if (chaosEruptionInputsProvider != null && typeof chaosEruptionInputsProvider !== 'function') {
    throw new TypeError('chaosEruptionInputsProvider must be a function or null');
  }
  if (chaosRecoveryHealMultiplierProvider != null && typeof chaosRecoveryHealMultiplierProvider !== 'function') {
    throw new TypeError('chaosRecoveryHealMultiplierProvider must be a function or null');
  }
  if (manaShieldResidualExpiryPolicy !== null
      && manaShieldResidualExpiryPolicy !== 'discard_residual'
      && manaShieldResidualExpiryPolicy !== 'retain_as_generic_shield') {
    throw new TypeError(
      'manaShieldResidualExpiryPolicy must be discard_residual, retain_as_generic_shield, or null'
    );
  }

  function validateActorState(actor, actorId) {
    const dotOwnerStartTicksApplied = effects.inspectDotOwnerStartTicksApplied(actor, {
      requireWritable: true,
      errorCode: 'NATIVE_TURN_DOT_PHASE_STATE_INVALID'
    }).value;
    try {
      effects.validateTauntState(actor);
    } catch (error) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID',
        'Native Taunt clock requires an explicit, valid own-data tuple', {
          field: typeof error.field === 'string' ? error.field : 'tauntTurnsRemaining',
          reason: typeof error.reason === 'string' ? error.reason : 'invalid_value',
          causeCode: error.code || null
        });
    }
    if (typeof actor.alive !== 'boolean'
        || typeof actor.hp !== 'number' || !Number.isFinite(actor.hp)
        || typeof actor.maxHP !== 'number' || !Number.isFinite(actor.maxHP) || actor.maxHP <= 0
        || actor.hp < 0 || actor.hp > actor.maxHP || actor.alive !== (actor.hp > 0)) {
      fail('NATIVE_TURN_ACTOR_STATE_INVALID',
        `actor ${actorId} requires consistent explicit alive/HP/maxHP state`, { actorId: String(actorId) });
    }
    const counters = nativeCreateObject(null);
    const effectStatusReadSet = [];
    const effectCounterFields = [
      'poisonTurns', 'bleedStacks', 'bleedTurns', 'burnTurns', 'stunTurns',
      // Chaos counters decide the same owner-start phase set and must use the
      // same descriptor snapshot as the target-owned status overlap gates.
      'chaosMarks', 'chaosRecoveryTurns'
    ];
    for (let fieldIndex = 0; fieldIndex < effectCounterFields.length; fieldIndex += 1) {
      const key = effectCounterFields[fieldIndex];
      counters[key] = validateCounter(actor, key);
      nativeArrayAppendData(effectStatusReadSet, {
        target: actor, field: key, descriptor: counters[key].descriptor
      });
    }
    let frostfireDescriptor;
    try {
      frostfireDescriptor = nativeGetOwnPropertyDescriptor(actor, 'frostfireEffects');
    } catch (_reflectionError) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire state is invalid', {
        actorId: String(actorId), field: 'frostfireEffects'
      });
    }
    if (!frostfireDescriptor
        || !nativeHasOwnProperty(frostfireDescriptor, 'value')
        || !nativeArrayIsArray(frostfireDescriptor.value)) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire state must be an own array', {
        actorId: String(actorId), field: 'frostfireEffects'
      });
    }
    const frostfire = frostfireDescriptor.value;
    nativeArrayAppendData(effectStatusReadSet, {
      target: actor, field: 'frostfireEffects', descriptor: frostfireDescriptor
    });
    let frostfireLengthDescriptor;
    try {
      frostfireLengthDescriptor = nativeGetOwnPropertyDescriptor(frostfire, 'length');
    } catch (_reflectionError) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire array length is invalid', {
        actorId: String(actorId), field: 'frostfireEffects'
      });
    }
    if (!frostfireLengthDescriptor
        || !nativeHasOwnProperty(frostfireLengthDescriptor, 'value')
        || !nativeNumberIsSafeInteger(frostfireLengthDescriptor.value)
        || frostfireLengthDescriptor.value < 0) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire array length is invalid', {
        actorId: String(actorId), field: 'frostfireEffects'
      });
    }
    nativeArrayAppendData(effectStatusReadSet, {
      target: frostfire, field: 'length', descriptor: frostfireLengthDescriptor
    });
    const frostfireCounters = [];
    for (let index = 0; index < frostfireLengthDescriptor.value; index += 1) {
      let slot;
      try {
        slot = nativeGetOwnPropertyDescriptor(frostfire, index);
      } catch (_reflectionError) {
        fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire row is invalid', {
          actorId: String(actorId), field: 'frostfireEffects[' + index + ']'
        });
      }
      if (!slot || !nativeHasOwnProperty(slot, 'value')
          || !slot.value || typeof slot.value !== 'object' || nativeArrayIsArray(slot.value)) {
        fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire row is invalid', {
          actorId: String(actorId), field: 'frostfireEffects[' + index + ']'
        });
      }
      nativeArrayAppendData(effectStatusReadSet, {
        target: frostfire, field: index, descriptor: slot
      });
      const counters = nativeCreateObject(null);
      const frostfireCounterFields = ['remainingDamage', 'turnsRemaining'];
      for (let fieldIndex = 0; fieldIndex < frostfireCounterFields.length; fieldIndex += 1) {
        const field = frostfireCounterFields[fieldIndex];
        let descriptor;
        try {
          descriptor = nativeGetOwnPropertyDescriptor(slot.value, field);
        } catch (_reflectionError) {
          fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire row is invalid', {
            actorId: String(actorId), field: 'frostfireEffects[' + index + ']'
          });
        }
        if (!descriptor || !nativeHasOwnProperty(descriptor, 'value')
            || !nativeNumberIsSafeInteger(descriptor.value) || descriptor.value < 0) {
          fail('NATIVE_TURN_STATUS_STATE_INVALID', 'actor Frostfire row is invalid', {
            actorId: String(actorId), field: 'frostfireEffects[' + index + ']'
          });
        }
        nativeArrayAppendData(effectStatusReadSet, {
          target: slot.value, field, descriptor
        });
        nativeDefineProperty(counters, field, {
          value: descriptor.value, enumerable: true, configurable: true, writable: true
        });
      }
      nativeArrayAppendData(frostfireCounters, counters);
    }
    let pendingFrostfireCount = 0;
    let activeFrostfireCount = 0;
    for (let index = 0; index < frostfireCounters.length; index += 1) {
      const row = frostfireCounters[index];
      if (row.remainingDamage > 0) {
        pendingFrostfireCount += 1;
        if (row.turnsRemaining > 0) activeFrostfireCount += 1;
      }
    }
    if (activeFrostfireCount > 1) {
      fail('NATIVE_TURN_FROSTFIRE_STACK_STATE_UNSUPPORTED',
        'actor has multiple active Frostfire effects; captured reapplication behavior refreshes one target-scoped effect', {
          actorId: String(actorId), activeEffects: activeFrostfireCount
        });
    }
    const ownerShieldValidation = validateOwnerEndState(actor, actorId);
    nativeArrayAppendData(effectStatusReadSet, 
      {
        target: actor, field: 'burnActionPending',
        descriptor: ownerShieldValidation.burnActionPendingDescriptor
      },
      {
        target: actor, field: 'burnDamagePenaltyActive',
        descriptor: ownerShieldValidation.burnDamagePenaltyActiveDescriptor
      }
    );

    // Confirm the initial descriptor snapshot before it can be published.
    confirmNativeEffectStatusReadSet(effectStatusReadSet, actorId);
    return {
      dotOwnerStartTicksApplied,
      poisonTurns: counters.poisonTurns.value,
      bleedStacks: counters.bleedStacks.value,
      bleedTurns: counters.bleedTurns.value,
      burnTurns: counters.burnTurns.value,
      burnActionPending: ownerShieldValidation.burnActionPending,
      burnDamagePenaltyActive: ownerShieldValidation.burnDamagePenaltyActive,
      chaosMarks: counters.chaosMarks.value,
      chaosRecoveryTurns: counters.chaosRecoveryTurns.value,
      pendingFrostfireCount,
      activeFrostfireCount,
      stunTurns: counters.stunTurns.value,
      stunTurnsWritable: counters.stunTurns.writable,
      ownerShieldSnapshot: ownerShieldValidation.snapshot,
      ownerShieldReadSet: ownerShieldValidation.sourceReadSet,
      effectStatusReadSet
    };
  }

  function applySupportShieldOwnerStartTransaction(actor, {
    radiantGuard = null,
    supportBundle = null,
    sacredOath = null,
    divineBarrier = null,
    beforeCommitValidator = null
  } = {}) {
    const snapshotsByTarget = new WeakMap();
    const allReadSnapshots = [];
    const shapesByTarget = new WeakMap();
    const clonedValues = new WeakMap();
    const activeCloneValues = new WeakSet();
    let clonedNodeCount = 0;

    function snapshotFailure(message, metadata = {}) {
      fail('NATIVE_TURN_SHIELD_EXPIRY_PREFLIGHT_FAILED', message, metadata);
    }

    function assertNonReentrantPlainDataGraph(root, label) {
      const visited = new WeakSet();
      // Keep every encountered reference before invoking any descriptor or
      // ownKeys trap. A nested Proxy may detach itself from the root during
      // inspection; independently clone-checking every retained reference
      // still rejects that Proxy after it becomes unreachable from root.
      const discoveredObjects = [];
      let nodeCount = 0;

      function inspect(value, field, depth) {
        if (value === null || value === undefined
            || typeof value === 'string' || typeof value === 'boolean'
            || typeof value === 'number' || typeof value === 'bigint') return;
        if (typeof value !== 'object') {
          snapshotFailure('Support-shield owner-start state must contain only structured-cloneable data', {
            field, reason: 'unsupported_value_type'
          });
        }
        if (visited.has(value)) return;
        visited.add(value);
        discoveredObjects.push({ value, field });
        nodeCount += 1;
        if (nodeCount > 4096 || depth > 32) {
          snapshotFailure('Support-shield owner-start state exceeds the bounded plain-data inspection size', {
            field, reason: 'plain_data_size_limit'
          });
        }

        let prototype;
        let keys;
        try {
          prototype = Object.getPrototypeOf(value);
          keys = Reflect.ownKeys(value);
        } catch (_reflectionError) {
          snapshotFailure('Support-shield owner-start state must have an inspectable plain-data shape', {
            field, reason: 'plain_data_shape_reflection_failure'
          });
        }
        const isArray = Array.isArray(value);
        if ((isArray && prototype !== Array.prototype)
            || (!isArray && prototype !== Object.prototype && prototype !== null)) {
          snapshotFailure('Support-shield owner-start state must use plain objects and ordinary arrays', {
            field, reason: 'non_plain_prototype'
          });
        }
        for (const key of keys) {
          const childField = depth === 0 ? key : field + '.' + key;
          if (typeof key !== 'string') {
            snapshotFailure('Support-shield owner-start state must not contain symbol properties', {
              field, reason: 'symbol_property'
            });
          }
          let descriptor;
          try {
            descriptor = Object.getOwnPropertyDescriptor(value, key);
          } catch (_reflectionError) {
            snapshotFailure('Support-shield owner-start state must expose own data descriptors', {
              field: childField, reason: 'plain_data_descriptor_reflection_failure'
            });
          }
          if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
            snapshotFailure('Support-shield owner-start state must not contain accessors', {
              field: childField, reason: 'accessor'
            });
          }
          if (descriptor.value && typeof descriptor.value === 'object') {
            inspect(descriptor.value, childField, depth + 1);
          } else if (descriptor.value !== null && descriptor.value !== undefined
              && !['string', 'boolean', 'number', 'bigint'].includes(typeof descriptor.value)) {
            snapshotFailure('Support-shield owner-start state must contain only structured-cloneable data', {
              field: childField, reason: 'unsupported_value_type'
            });
          }
        }
      }

      // First inspect descriptors without executing accessors. Proxy traps may
      // still run during this discovery pass, but no Engine write or expiry has
      // happened yet. A nested Proxy can unlink itself from the root in ownKeys
      // or descriptor traps, so cloning only root (or only non-enumerable values)
      // is insufficient. Clone-check every retained reference independently
      // after traversal, including enumerable children that detached themselves.
      inspect(root, label, 0);
      try {
        structuredClone(root);
        for (const discovered of discoveredObjects) structuredClone(discovered.value);
      } catch (_cloneError) {
        snapshotFailure('Support-shield owner-start transaction requires privately supplied non-Proxy plain-data targets', {
          field: label, reason: 'proxy_target_rejected'
        });
      }
    }

    function rememberShape(target, label) {
      let prototype;
      let keys;
      try {
        prototype = Object.getPrototypeOf(target);
        keys = Reflect.ownKeys(target);
      } catch (_reflectionError) {
        snapshotFailure('Support-shield owner-start state must have an inspectable own-data shape', {
          field: label, reason: 'shape_reflection_failure'
        });
      }
      if (keys.some(key => typeof key !== 'string')) {
        snapshotFailure('Support-shield owner-start state must not contain symbol properties', {
          field: label, reason: 'symbol_property'
        });
      }
      const prior = shapesByTarget.get(target);
      if (prior) {
        if (prior.prototype !== prototype || prior.keys.length !== keys.length
            || prior.keys.some((key, index) => key !== keys[index])) {
          snapshotFailure('Support-shield owner-start object shape changed during capture', {
            field: label, reason: 'shape_changed_during_capture'
          });
        }
        return prior;
      }
      const shape = { target, label, prototype, keys: keys.slice() };
      shapesByTarget.set(target, shape);
      return shape;
    }

    function readOwnData(target, field, label, {
      required = true,
      requireWritable = false
    } = {}) {
      if (!target || typeof target !== 'object') {
        snapshotFailure('Support-shield owner-start destination must be an object', {
          field: label, reason: 'target_not_object'
        });
      }
      let fields = snapshotsByTarget.get(target);
      if (!fields) {
        fields = new Map();
        snapshotsByTarget.set(target, fields);
      }
      const existing = fields.get(field);
      if (existing) {
        if (requireWritable && (!existing.present || existing.writable !== true)) {
          snapshotFailure('Every support-shield owner-start write destination must be writable', {
            field: label, reason: 'not_writable'
          });
        }
        return existing;
      }

      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(target, field);
      } catch (_reflectionError) {
        snapshotFailure('Support-shield owner-start destination must be inspectable own data', {
          field: label, reason: 'reflection_failure'
        });
      }
      if (!descriptor) {
        const missing = {
          target, field, label, present: false, descriptor: null,
          value: undefined, writable: false, enumerable: false, configurable: false,
          requireWritable
        };
        fields.set(field, missing);
        allReadSnapshots.push(missing);
        if (required || requireWritable) {
          snapshotFailure('Support-shield owner-start destination must be an own data property', {
            field: label, reason: 'missing_own_data'
          });
        }
        return missing;
      }
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        snapshotFailure('Support-shield owner-start destination must not be accessor-backed', {
          field: label, reason: 'accessor'
        });
      }
      if (requireWritable && descriptor.writable !== true) {
        snapshotFailure('Every support-shield owner-start write destination must be writable', {
          field: label, reason: 'not_writable'
        });
      }
      const snapshot = {
        target, field, label, present: true, descriptor,
        value: descriptor.value,
        writable: descriptor.writable === true,
        enumerable: descriptor.enumerable === true,
        configurable: descriptor.configurable === true,
        requireWritable
      };
      fields.set(field, snapshot);
      allReadSnapshots.push(snapshot);
      return snapshot;
    }

    function cloneOwnData(value, label, depth = 0) {
      if (value === null || value === undefined
          || typeof value === 'string' || typeof value === 'boolean'
          || typeof value === 'number' || typeof value === 'bigint') {
        return value;
      }
      if (typeof value !== 'object') {
        snapshotFailure('Support-shield owner-start ledger contains an unsupported value', {
          field: label, reason: 'unsupported_value_type'
        });
      }
      if (activeCloneValues.has(value)) {
        snapshotFailure('Support-shield owner-start ledger must not contain a cycle', {
          field: label, reason: 'cyclic_ledger'
        });
      }
      if (clonedValues.has(value)) return clonedValues.get(value);
      clonedNodeCount += 1;
      if (clonedNodeCount > 512 || depth > 12) {
        snapshotFailure('Support-shield owner-start ledger exceeds the bounded snapshot size', {
          field: label, reason: 'snapshot_size_limit'
        });
      }
      const isArray = Array.isArray(value);
      const shape = rememberShape(value, label);
      if (isArray) {
        if (shape.prototype !== Array.prototype) {
          snapshotFailure('Support-shield component arrays must be ordinary arrays', {
            field: label, reason: 'array_prototype_invalid'
          });
        }
        const lengthSnapshot = readOwnData(value, 'length', label + '.length');
        const length = lengthSnapshot.value;
        if (!Number.isSafeInteger(length) || length < 0 || length > 32
            || shape.keys.length !== length + 1
            || shape.keys.some(key => key !== 'length'
              && (!/^(?:0|[1-9]\d*)$/.test(key) || Number(key) >= length))) {
          snapshotFailure('Support-shield component arrays must be bounded dense arrays', {
            field: label, reason: 'array_shape_invalid'
          });
        }
        const clone = new Array(length);
        clonedValues.set(value, clone);
        activeCloneValues.add(value);
        for (let index = 0; index < length; index += 1) {
          const item = readOwnData(value, String(index), label + '[' + index + ']');
          if (item.enumerable !== true) {
            snapshotFailure('Support-shield component rows must be enumerable own data', {
              field: label + '[' + index + ']', reason: 'non_enumerable_component'
            });
          }
          Object.defineProperty(clone, String(index), {
            value: cloneOwnData(item.value, label + '[' + index + ']', depth + 1),
            enumerable: true, configurable: true, writable: true
          });
        }
        activeCloneValues.delete(value);
        return clone;
      }
      if (shape.prototype !== Object.prototype && shape.prototype !== null) {
        snapshotFailure('Support-shield ledger rows must be plain own-data records', {
          field: label, reason: 'object_prototype_invalid'
        });
      }
      const clone = Object.create(shape.prototype === null ? null : Object.prototype);
      clonedValues.set(value, clone);
      activeCloneValues.add(value);
      for (const key of shape.keys) {
        const property = readOwnData(value, key, label + '.' + key);
        if (property.enumerable !== true
            || ['__proto__', 'prototype', 'constructor'].includes(key)) {
          snapshotFailure('Support-shield ledger rows must contain safe enumerable own-data fields', {
            field: label + '.' + key, reason: 'unsafe_record_field'
          });
        }
        Object.defineProperty(clone, key, {
          value: cloneOwnData(property.value, label + '.' + key, depth + 1),
          enumerable: true, configurable: true, writable: true
        });
      }
      activeCloneValues.delete(value);
      return clone;
    }

    function getSnapshot(target, field) {
      return snapshotsByTarget.get(target)?.get(field) || null;
    }

    function addWrite(writes, target, field, label, value) {
      const snapshot = getSnapshot(target, field);
      if (!snapshot || !snapshot.present || snapshot.writable !== true) {
        snapshotFailure('Support-shield owner-start mutation has no writable captured destination', {
          field: label, reason: 'write_destination_not_preflighted'
        });
      }
      if (!Object.is(snapshot.value, value)) {
        writes.push({ snapshot, value });
      }
    }

    const aggregateShieldWillChange = Boolean(
      radiantGuard?.remaining > 0 || supportBundle?.remaining > 0
        || sacredOath?.remaining > 0
        || (divineBarrier?.remaining > 0 && divineBarrier.recipientOwnerTurnsRemaining <= 1)
    );
    const activeExpiries = Boolean(
      aggregateShieldWillChange || divineBarrier?.remaining > 0
    );
    if (!activeExpiries) {
      const shieldAfter = Number(actor.shield) || 0;
      return {
        radiantGuardExpiry: { expired: false, shieldRemoved: 0, shieldAfter },
        supportBundleExpiry: { expired: false, shieldRemoved: 0, shieldAfter },
        sacredOathExpiry: { expired: false, shieldRemoved: 0, shieldAfter },
        divineBarrierExpiry: { expired: false, shieldRemoved: 0, shieldAfter }
      };
    }
    assertNonReentrantPlainDataGraph(actor, 'actor');
    const rootSpecs = [
      { field: 'id', required: true },
      { field: 'maxHP', required: true },
      { field: 'shield', required: true, requireWritable: aggregateShieldWillChange },
      { field: 'oathShieldLayer', required: false },
      { field: 'manaShieldLayer', required: false },
      { field: 'divineBarrierLayer', required: true,
        requireWritable: Boolean(divineBarrier?.remaining > 0
          && divineBarrier.recipientOwnerTurnsRemaining <= 1) },
      { field: 'runicMomentumLayer', required: false },
      { field: 'runeboundSlashLayer', required: false },
      { field: 'coGrantShieldBundle', required: false },
      { field: 'radiantGuardShieldLayer', required: true,
        requireWritable: Boolean(radiantGuard?.remaining > 0) },
      { field: 'sacredOathShieldLayer', required: true,
        requireWritable: Boolean(sacredOath?.remaining > 0) },
      { field: 'radiantGuardSacredOathBundle', required: true,
        requireWritable: Boolean(supportBundle?.remaining > 0) },
      { field: 'reviveShieldAmount', required: false },
      { field: 'reviveShieldTurns', required: false }
    ];
    const simulatedActor = {};
    const originalRootValues = new Map();
    for (const spec of rootSpecs) {
      const snapshot = readOwnData(actor, spec.field, spec.field, {
        required: spec.required,
        requireWritable: spec.requireWritable === true
      });
      originalRootValues.set(spec.field, snapshot.present ? snapshot.value : undefined);
      if (snapshot.present) {
        simulatedActor[spec.field] = cloneOwnData(snapshot.value, spec.field);
      }
    }

    // The teammate Divine Barrier path changes only its nested owner-turn
    // clock. Unlike self expiry it must not require aggregate shield writability,
    // but the exact nested clock destination still has to be writable.
    if (divineBarrier && divineBarrier.remaining > 0
        && divineBarrier.recipientOwnerTurnsRemaining > 1) {
      readOwnData(originalRootValues.get('divineBarrierLayer'),
        'recipientOwnerTurnsRemaining',
        'divineBarrierLayer.recipientOwnerTurnsRemaining',
        { required: true, requireWritable: true });
    }

    // The simulator helpers run only against the detached own-data ledger.
    // No expiry helper may re-read a live layer after a potentially re-entrant
    // descriptor lookup has changed the source state.
    for (const [field, state] of [
      ['radiantGuardShieldLayer', radiantGuard],
      ['radiantGuardSacredOathBundle', supportBundle],
      ['sacredOathShieldLayer', sacredOath],
      ['divineBarrierLayer', divineBarrier]
    ]) {
      const original = originalRootValues.get(field);
      if (state && (original !== state.layer
          || !simulatedActor[field]
          || simulatedActor[field].remaining !== state.remaining)) {
        snapshotFailure('Support-shield owner-start state changed after its validated phase snapshot', {
          field, reason: 'layer_changed_after_validation'
        });
      }
      if (!state && original !== null) {
        snapshotFailure('Support-shield owner-start inactive layer must remain explicitly null', {
          field, reason: 'inactive_layer_changed_after_validation'
        });
      }
    }

    // The actor and its complete data graph were clone-checked above. All
    // subsequent descriptor reads therefore target ordinary non-Proxy data
    // objects; detached expiry helpers cannot re-enter the live ledger.
    const noExpiry = () => ({
      expired: false, shieldRemoved: 0,
      shieldAfter: Number(simulatedActor.shield) || 0
    });
    const radiantGuardExpiry = radiantGuard && radiantGuard.remaining > 0
      ? effects.expireRadiantGuardShieldAtOwnerTurnStart(simulatedActor)
      : noExpiry();
    const supportBundleExpiry = supportBundle && supportBundle.remaining > 0
      ? effects.expireRadiantGuardSacredOathBundleAtOwnerTurnStart(simulatedActor)
      : noExpiry();
    const sacredOathExpiry = sacredOath && sacredOath.remaining > 0
      ? effects.expireSacredOathAtOwnerTurnStart(simulatedActor)
      : noExpiry();
    const divineBarrierExpiry = effects.expireDivineBarrierAtOwnerTurnStart(simulatedActor);

    const writes = [];
    const originalShield = originalRootValues.get('shield');
    if (!Object.is(originalShield, simulatedActor.shield)) {
      addWrite(writes, actor, 'shield', 'shield', simulatedActor.shield);
    }
    for (const field of [
      'radiantGuardShieldLayer',
      'radiantGuardSacredOathBundle',
      'sacredOathShieldLayer'
    ]) {
      const original = originalRootValues.get(field);
      if (original != null && simulatedActor[field] == null) {
        addWrite(writes, actor, field, field, null);
      }
    }

    const originalDivineBarrier = originalRootValues.get('divineBarrierLayer');
    const simulatedDivineBarrier = simulatedActor.divineBarrierLayer;
    if (originalDivineBarrier != null && simulatedDivineBarrier == null) {
      addWrite(writes, actor, 'divineBarrierLayer', 'divineBarrierLayer', null);
    } else if (originalDivineBarrier != null && simulatedDivineBarrier != null) {
      const originalClock = getSnapshot(
        originalDivineBarrier, 'recipientOwnerTurnsRemaining'
      );
      if (!originalClock || !originalClock.present) {
        snapshotFailure('Divine Barrier recipient clock must be an own captured data field', {
          field: 'divineBarrierLayer.recipientOwnerTurnsRemaining',
          reason: 'missing_clock_snapshot'
        });
      }
      const nextClock = simulatedDivineBarrier.recipientOwnerTurnsRemaining;
      if (!Object.is(originalClock.value, nextClock)) {
        addWrite(writes, originalDivineBarrier, 'recipientOwnerTurnsRemaining',
          'divineBarrierLayer.recipientOwnerTurnsRemaining', nextClock);
      }
    }

    // The helpers above touched only the detached copy. Before any source
    // write, run the caller's independent Meteor target read-set validator.
    // Those target descriptor traps may close over the actor and mutate one of
    // its captured shield destinations, so reconfirm every actor-side read
    // afterwards as part of this same pre-commit boundary.
    if (typeof beforeCommitValidator === 'function') {
      beforeCommitValidator();
      for (const snapshot of allReadSnapshots) {
        let current;
        try {
          current = Object.getOwnPropertyDescriptor(snapshot.target, snapshot.field);
        } catch (_reflectionError) {
          snapshotFailure('Support-shield owner-start read set became uninspectable before commit', {
            field: snapshot.label, reason: 'read_set_reflection_failure'
          });
        }
        if (!snapshot.present) {
          if (current !== undefined) {
            snapshotFailure('Support-shield owner-start read set changed before commit', {
              field: snapshot.label, reason: 'source_changed_before_commit'
            });
          }
          continue;
        }
        if (!current || !Object.prototype.hasOwnProperty.call(current, 'value')
            || !Object.is(current.value, snapshot.value)
            || current.enumerable !== snapshot.enumerable
            || current.configurable !== snapshot.configurable
            || current.writable !== snapshot.writable) {
          snapshotFailure('Support-shield owner-start read set changed before commit', {
            field: snapshot.label, reason: 'source_changed_before_commit'
          });
        }
      }
    }
    const committed = [];
    try {
      for (const write of writes) {
        const descriptor = write.snapshot.descriptor;
        const succeeded = Reflect.defineProperty(write.snapshot.target,
          write.snapshot.field, { ...descriptor, value: write.value });
        if (!succeeded) {
          snapshotFailure('Support-shield owner-start destination rejected its preflighted write', {
            field: write.snapshot.label, reason: 'write_rejected'
          });
        }
        committed.push(write);
      }
    } catch (_writeError) {
      for (let index = committed.length - 1; index >= 0; index -= 1) {
        const write = committed[index];
        try {
          Reflect.defineProperty(write.snapshot.target, write.snapshot.field,
            write.snapshot.descriptor);
        } catch (_rollbackError) {
          // Preserve the typed fail-closed transaction error below.
        }
      }
      snapshotFailure('Support-shield owner-start transaction could not commit its captured writes', {
        field: committed.length ? committed[committed.length - 1].snapshot.label : 'unknown',
        reason: 'write_commit_failed'
      });
    }

    return {
      radiantGuardExpiry,
      supportBundleExpiry,
      sacredOathExpiry,
      divineBarrierExpiry
    };
  }

  function prepareActorTurn(roster, actorId, context = {}) {
    if (!Array.isArray(roster)) throw new TypeError('native turn preparation requires a roster array');
    const ids = [];
    const actorMatches = [];
    for (let index = 0; index < roster.length; index += 1) {
      const unit = roster[index];
      if (!unit || typeof unit !== 'object') {
        fail('NATIVE_TURN_ROSTER_INVALID', 'native turn preparation requires object combatants with own IDs');
      }
      let idDescriptor;
      try {
        idDescriptor = Object.getOwnPropertyDescriptor(unit, 'id');
      } catch (_reflectionError) {
        fail('NATIVE_TURN_ROSTER_INVALID', 'native turn preparation requires readable own-data combatant IDs', {
          index, field: 'id', reason: 'reflection_failure'
        });
      }
      if (!idDescriptor || !Object.prototype.hasOwnProperty.call(idDescriptor, 'value')) {
        fail('NATIVE_TURN_ROSTER_INVALID', 'native turn preparation requires readable own-data combatant IDs', {
          index, field: 'id', reason: 'missing_or_accessor'
        });
      }
      const idValue = idDescriptor.value;
      if (idValue == null || (typeof idValue !== 'string' && typeof idValue !== 'number'
          && typeof idValue !== 'bigint' && typeof idValue !== 'boolean')) {
        fail('NATIVE_TURN_ROSTER_INVALID', 'native turn preparation requires primitive combatant IDs', {
          index, field: 'id', reason: 'invalid_value'
        });
      }
      const idText = String(idValue);
      ids.push(idText);
      if (idText === String(actorId)) actorMatches.push(unit);
    }
    if (new Set(ids).size !== roster.length) {
      fail('NATIVE_TURN_ROSTER_INVALID', 'native turn preparation requires unique combatant IDs');
    }
    if (actorMatches.length !== 1) {
      fail('NATIVE_TURN_ACTOR_ID_INVALID',
        `expected exactly one combatant for actor ${actorId}; found ${actorMatches.length}`);
    }
    const actor = actorMatches[0];
    const actorState = validateActorState(actor, actorId);
    const stunTurnsBefore = actorState.stunTurns;
    if (actorState.dotOwnerStartTicksApplied === true) {
      fail('NATIVE_TURN_DOT_OWNER_START_ALREADY_APPLIED',
        `actor ${actorId} already consumed owner-start DOT phase; finalize the current turn before preparing it again`,
        { actorId: String(actorId) });
    }
    if (!actor.alive) return { skip: true, afterState: roster, events: [], skipReason: 'actor_not_alive' };
    // Do not inspect an unrelated optional queue before the existing
    // owner-start residual preflights. Some valid non-Rain projections are
    // caller Proxies whose descriptor trap intentionally rejects unrelated
    // fields; they must retain the established shield/Stun error precedence.
    // A present Rain queue is still inspected strictly below, before any
    // owner-start mutation or candidate target planning.
    let blackSkyRainQueueSnapshot = null;
    let blackSkyRainQueueRows = [];
    let hasBlackSkyRainAtStart = false;
    // A positive Stun clock is consumed only after owner-start DoTs. Prove its
    // destination is writable now, before those effects can mutate HP/counters.
    if (stunTurnsBefore > 0 && !actorState.stunTurnsWritable) {
      fail('NATIVE_TURN_STATUS_STATE_INVALID',
        'Native turn status counter must be an own nonnegative integer data property',
        { field: 'stunTurns', reason: 'not_writable' });
    }
    const runeboundLayerAtStart = effects.validateRuneboundSlashLayerState(actor, { allowAbsent: false });
    if (runeboundLayerAtStart && runeboundLayerAtStart.remaining > 0) {
      fail('NATIVE_TURN_RUNEBOUND_SLASH_RESIDUAL_EXPIRY_UNRESOLVED',
        'Runebound Slash shield residual reached the recipient owner-turn start; capture evidence does not establish a universal expiry phase', {
          actorId: String(actor.id), remaining: runeboundLayerAtStart.remaining,
          expiryClock: runeboundLayerAtStart.expiryClock
        });
    }
    const hasWitchHuntAtStart = validateWitchHuntOwnerFlag(actor);
    const radiantGuardAtStart = effects.validateRadiantGuardShieldLayerState(actor, { allowAbsent: false });
    const supportBundleAtStart = effects.validateRadiantGuardSacredOathBundleState(actor, { allowAbsent: false });
    if (supportBundleAtStart && supportBundleAtStart.remaining > 0) {
      // Research.278: three exact composite grant timelines show a positive
      // balance after the last pre-boundary incoming attack, followed by the
      // recipient's next owner-turn marker and a Poison/Bleed status record
      // with shield_before=0 and shield_after=0:
      //   4975716 / 43: grant 1,649,953; log 47 leaves 1,641,531;
      //     owner marker 49; Poison tick 50 is 0 -> 0.
      //   4975926 / 225: grant 2,427,507; log 288 leaves 2,404,567;
      //     owner marker 290; Bleed tick 291 is 0 -> 0.
      //   4976014 / 78: grant 3,514,423; log 83 leaves 3,489,544;
      //     owner marker 84; Poison tick 85 is 0 -> 0.
      // The opaque composite is expired below before target-owned DOTs.
      // This does not establish any component allocation or standalone
      // Sacred Oath phase, and does not generalize to Burn/Frostfire/Stun.
      const compositePoisonPending = actorState.poisonTurns > 0;
      const compositeBleedStatePresent = actorState.bleedStacks > 0 || actorState.bleedTurns > 0;
      const compositeBleedPending = actorState.bleedStacks > 0 && actorState.bleedTurns > 0;
      const pendingCompositeBoundaryPhases = [
        ...(compositePoisonPending && compositeBleedStatePresent ? ['poison_bleed_cooccurrence'] : []),
        ...(compositeBleedStatePresent && !compositeBleedPending ? ['invalid_bleed_state'] : []),
        ...(actorState.burnTurns > 0 || actorState.burnActionPending === true ? ['burn'] : []),
        ...(stunTurnsBefore > 0 ? ['stun'] : []),
        ...actorState.activeFrostfireCount > 0 ? ['frostfire'] : [],
        ...(actor.meteorQueue || []).length > 0 ? ['meteor'] : [],
        ...(hasBlackSkyRainAtStart ? ['black_sky_rain'] : []),
        ...(actorState.chaosMarks >= 9 ? ['chaos_eruption'] : []),
        ...(actorState.chaosRecoveryTurns > 0 ? ['chaos_recovery'] : []),
        ...(hasWitchHuntAtStart ? ['witch_hunt'] : []),
        ...(actorState.ownerShieldSnapshot.reviveShieldAmount > 0 || actorState.ownerShieldSnapshot.reviveShieldTurns > 0 ? ['revive_shield'] : [])
      ];
      if (pendingCompositeBoundaryPhases.length) {
        fail('NATIVE_TURN_SUPPORT_SHIELD_BUNDLE_OWNER_START_PHASE_UNRESOLVED',
          'Radiant Guard/Sacred Oath composite expiry is integrated at a clean recipient owner-turn boundary only; overlapping owner-start phases remain unsupported', {
            actorId: String(actor.id), remaining: supportBundleAtStart.remaining,
            pendingPhases: pendingCompositeBoundaryPhases
          });
      }
    }
    const sacredOathAtStart = effects.validateSacredOathShieldLayerState(actor, { allowAbsent: false });
    if (sacredOathAtStart && sacredOathAtStart.remaining > 0) {
      const sacredOathPoisonPending = actorState.poisonTurns > 0;
      const sacredOathBleedStatePresent = actorState.bleedStacks > 0 || actorState.bleedTurns > 0;
      const sacredOathBleedPending = actorState.bleedStacks > 0 && actorState.bleedTurns > 0;
      const sacredOathFrostfirePendingCount = actorState.pendingFrostfireCount;
      const sacredOathActiveFrostfireCount = actorState.activeFrostfireCount;
      const ownerStartDamagePending = sacredOathPoisonPending || sacredOathBleedStatePresent || actorState.burnTurns > 0
        || actorState.burnActionPending === true || sacredOathFrostfirePendingCount > 0
        || (actor.meteorQueue || []).length > 0 || blackSkyRainQueueRows.length > 0
        || actorState.chaosMarks > 0 || actorState.chaosRecoveryTurns > 0;
      // R279/R280 support exactly one Poison or Bleed category. R281 adds a
      // separate Frostfire-only boundary tier; never combine these categories.
      const hasSupportedSacredOathDot = (sacredOathPoisonPending && !sacredOathBleedStatePresent)
        || (sacredOathBleedPending && !sacredOathPoisonPending);
      const hasSupportedSacredOathFrostfireOnly = sacredOathFrostfirePendingCount === 1
        && sacredOathActiveFrostfireCount === 1
        && !sacredOathPoisonPending && !sacredOathBleedStatePresent;
      const hasSupportedSacredOathOwnerStartPhase = hasSupportedSacredOathDot || hasSupportedSacredOathFrostfireOnly;
      const unsupportedSacredOathOwnerStartPhases = [
        ...(sacredOathPoisonPending && sacredOathBleedStatePresent ? ['poison_bleed_cooccurrence'] : []),
        ...(sacredOathBleedStatePresent && !sacredOathBleedPending ? ['invalid_bleed_state'] : []),
        ...(actorState.burnTurns > 0 || actorState.burnActionPending === true ? ['burn'] : []),
        ...(sacredOathFrostfirePendingCount > 0 && !hasSupportedSacredOathFrostfireOnly ? ['frostfire'] : []),
        ...(stunTurnsBefore > 0 ? ['stun'] : []),
        ...((actor.meteorQueue || []).length > 0 ? ['meteor'] : []),
        ...(blackSkyRainQueueRows.length > 0 ? ['black_sky_rain'] : []),
        ...(actorState.chaosMarks > 0 ? ['chaos_eruption'] : []),
        ...(actorState.chaosRecoveryTurns > 0 ? ['chaos_recovery'] : []),
        ...(hasWitchHuntAtStart ? ['witch_hunt'] : []),
        ...(Number(actorState.ownerShieldSnapshot.reviveShieldAmount || 0) > 0 || Number(actorState.ownerShieldSnapshot.reviveShieldTurns || 0) > 0 ? ['revive_shield'] : [])
      ];
      // Research.279: 52 strict isolated self-Sacred-Oath timelines support
      // expiry before a single immediately following Poison/Bleed tick.
      // Research.281 adds 3,748 independent boundary-to-first-action cases;
      // 241 contain one Frostfire tick at marker+1, each with blocked=0,
      // no intervening candidate-target hit/regrant, and a first own attack
      // at shield 0->0. The source audit does not expose event-time aggregate
      // shield fields or the client's internal microphase. In this runtime,
      // however, Frostfire uses shield-aware applyDamage, so a surviving
      // isolated Sacred Oath residual would have blocked part of its tick.
      // The expiry helper also requires the Sacred Oath layer to equal the
      // entire aggregate shield, rejecting any tracked or generic overlap.
      // Therefore allow the exact isolated one-Frostfire-only path and expire
      // Sacred Oath before the existing Frostfire tick, just as for Poison /
      // Bleed. No multiple Frostfire, mixed DOT, Burn, Stun, queued phase,
      // Witch Hunt, Revive, or mixed shield-source generalization is made.
      if (unsupportedSacredOathOwnerStartPhases.length
          || (ownerStartDamagePending && !hasSupportedSacredOathOwnerStartPhase)) {
        fail('NATIVE_TURN_SACRED_OATH_EXPIRY_PHASE_UNRESOLVED',
          'Sacred Oath expiry is supported only for an isolated single Poison/Bleed tick or a single Frostfire-only owner start; other overlapping phases remain unresolved', {
            actorId: String(actor.id), remaining: sacredOathAtStart.remaining,
            pendingOwnerStartPhases: unsupportedSacredOathOwnerStartPhases.length
              ? unsupportedSacredOathOwnerStartPhases : ['unsupported_owner_start_damage']
          });
      }
    }
    const runicLayerAtStart = effects.validateRunicMomentumLayerState(actor, { allowAbsent: false });
    if (runicLayerAtStart && runicLayerAtStart.remaining > 0) {
      fail('NATIVE_TURN_RUNIC_MOMENTUM_RESIDUAL_EXPIRY_UNRESOLVED',
        'Runic Momentum shield residual reached the recipient owner-turn start; capture evidence does not establish whether or when it expires', {
          actorId: String(actor.id), remaining: runicLayerAtStart.remaining,
          expiryClock: runicLayerAtStart.expiryClock
        });
    }
    const runicSkillBundleAtStart = effects.validateRunicSkillCoGrantBundleState(actor, { allowAbsent: false });
    if (runicSkillBundleAtStart && runicSkillBundleAtStart.remaining > 0) {
      fail('NATIVE_TURN_RUNIC_SKILL_COGRANT_RESIDUAL_EXPIRY_UNRESOLVED',
        'Runic/skill co-grant shield residual reached the recipient owner-turn start; component allocation and expiry remain unresolved', {
          actorId: String(actor.id), remaining: runicSkillBundleAtStart.remaining,
          kind: runicSkillBundleAtStart.kind, expiryClock: runicSkillBundleAtStart.expiryClock
        });
    }

    // Black Sky queue inspection follows the unrelated shield residual
    // preflights above, preserving their established precedence, but still
    // precedes every owner-start ledger validation, target plan and write.
    // Existing queues retain the strict own-data/Engine-ownership boundary.
    try {
      blackSkyRainQueueSnapshot = effects.inspectBlackSkyRainQueue(actor);
    } catch (error) {
      const field = error && error.field || 'blackSkyRainQueue';
      const code = /\.damage$|\.poisonedMultiplier$/.test(field)
        ? 'NATIVE_TURN_BLACK_SKY_INPUT_INVALID' : 'NATIVE_TURN_STATUS_STATE_INVALID';
      fail(code, actor.id + '.blackSkyRainQueue failed its own-data snapshot', {
        actorId: String(actor.id), field,
        causeCode: error && error.code || null, reason: error && error.reason || null
      });
    }
    blackSkyRainQueueRows = blackSkyRainQueueSnapshot
      ? blackSkyRainQueueSnapshot.rows : [];
    for (let index = 0; index < blackSkyRainQueueRows.length; index += 1) {
      if (blackSkyRainQueueRows[index].values.turnsRemaining > 0) {
        hasBlackSkyRainAtStart = true;
      }
    }
    if (hasBlackSkyRainAtStart && supportBundleAtStart && supportBundleAtStart.remaining > 0) {
      fail('NATIVE_TURN_SUPPORT_SHIELD_BUNDLE_OWNER_START_PHASE_UNRESOLVED',
        'Radiant Guard/Sacred Oath composite expiry cannot overlap an active Black Sky rain owner-start phase', {
          actorId: String(actor.id), remaining: supportBundleAtStart.remaining,
          pendingPhases: ['black_sky_rain']
        });
    }
    if (blackSkyRainQueueRows.length > 0 && sacredOathAtStart && sacredOathAtStart.remaining > 0) {
      fail('NATIVE_TURN_SACRED_OATH_EXPIRY_PHASE_UNRESOLVED',
        'Sacred Oath expiry cannot overlap a queued Black Sky rain owner-start phase', {
          actorId: String(actor.id), remaining: sacredOathAtStart.remaining,
          pendingOwnerStartPhases: ['black_sky_rain']
        });
    }

    // Validate every owner-start ledger before any queue or status is mutated.
    // Chaos Recovery requires explicit per-chain rates and a caller-supplied
    // current multiplier. Black Sky is permitted only on a non-overlap path:
    // capture rain-vs-DOT ordering is mixed, and competing Meteor/Chaos phases
    // have no direct co-occurrence evidence, so those combinations fail closed.
    const ownerStartLedgerSnapshot = validateOwnerStartLedgers(
      actor, hasWitchHuntAtStart, blackSkyRainQueueSnapshot, actorState
    );
    // Owner-start ledger inspection includes caller-controlled queue getters.
    // Reconfirm the already-captured effect/Chaos state before using any
    // subsequent phase classification or invoking a model/provider callback.
    confirmNativeEffectStatusReadSet(actorState.effectStatusReadSet, actorId);
    const {
      hasChaosRecovery: hasChaosRecoveryAtStart,
      hasChaosEruption: hasChaosEruptionAtStart
    } = ownerStartLedgerSnapshot;
    const meteorTargetAliveReadSet = validateMeteorResolutionInput(
      actor, roster, ownerStartLedgerSnapshot.meteorQueueSnapshot
    );
    const hasMeteorAtStart = actor.meteorQueue.length > 0;
    if (radiantGuardAtStart && radiantGuardAtStart.remaining > 0) {
      // Research.277: 55 isolated Radiant Guard timelines show a positive
      // residual before the recipient's next owner-turn marker and zero before
      // the first subsequent own attack, without a positive shield observation
      // that could explain the loss by absorption. Forty-one shield-bearing
      // post-boundary records (22 status, 19 passive) show shield 0 -> 0; the
      // status subset is 12 Poison and 10 Bleed observations. This supports
      // expiry before those observed effects. Frostfire has no equivalent
      // lifecycle trace and remains explicitly blocked below.
      const rgPoisonPending = actorState.poisonTurns > 0;
      const rgBleedStatePresent = actorState.bleedStacks > 0 || actorState.bleedTurns > 0;
      const rgBleedPending = actorState.bleedStacks > 0 && actorState.bleedTurns > 0;
      const unsupportedRadiantGuardPhases = [
        ...(rgPoisonPending && rgBleedStatePresent ? ['poison_bleed_cooccurrence'] : []),
        ...(rgBleedStatePresent && !rgBleedPending ? ['invalid_bleed_state'] : []),
        ...(actorState.activeFrostfireCount > 0 ? ['frostfire'] : []),
        ...(actorState.burnTurns > 0 || actorState.burnActionPending === true ? ['burn'] : []),
        ...(stunTurnsBefore > 0 ? ['stun'] : []),
        ...(hasMeteorAtStart ? ['meteor'] : []),
        ...(hasBlackSkyRainAtStart ? ['black_sky_rain'] : []),
        ...(hasChaosEruptionAtStart ? ['chaos_eruption'] : []),
        ...(hasChaosRecoveryAtStart ? ['chaos_recovery'] : []),
        ...(hasWitchHuntAtStart ? ['witch_hunt'] : []),
        ...(Number(actorState.ownerShieldSnapshot.reviveShieldAmount || 0) > 0 || Number(actorState.ownerShieldSnapshot.reviveShieldTurns || 0) > 0 ? ['revive_shield'] : [])
      ];
      if (unsupportedRadiantGuardPhases.length) {
        fail('NATIVE_TURN_RADIANT_GUARD_OWNER_START_PHASE_UNRESOLVED',
          'Isolated Radiant Guard expiry is supported on clean owner starts and before observed Poison/Bleed events; Frostfire, Burn, Stun, queued, Chaos, Witch Hunt and Revive overlaps remain unsupported', {
            actorId: String(actor.id), remaining: radiantGuardAtStart.remaining,
            pendingPhases: unsupportedRadiantGuardPhases
          });
      }
    }
    const hasTargetOwnedDotAtStart = actorState.poisonTurns > 0 || actorState.burnTurns > 0
      || (actorState.bleedStacks > 0 && actorState.bleedTurns > 0)
      || actorState.activeFrostfireCount > 0;
    const blackSkyRainTickPlan = hasBlackSkyRainAtStart
      ? validateBlackSkyRainResolutionInput(actor, roster, blackSkyRainQueueSnapshot) : null;
    const witchHuntTarget = hasWitchHuntAtStart
      ? validateWitchHuntResolutionInput(actor, roster)
      : null;

    const divineBarrierAtStart = effects.validateDivineBarrierLayerState(actor, { allowAbsent: false });
    if (divineBarrierAtStart) {
      const teammateLayerSurvivesThisTurn = divineBarrierAtStart.recipientOwnerTurnsRemaining > 1;
      const unsupportedOwnerStartPhases = [
        ...(stunTurnsBefore > 0 ? ['stun'] : []),
        ...(actorState.burnTurns > 0 ? ['burn'] : []),
        ...(actorState.bleedStacks > 0 && actorState.bleedTurns > 0 ? ['bleed'] : []),
        ...(actorState.activeFrostfireCount > 0 ? ['frostfire'] : []),
        // A remote teammate layer survives the first upcoming owner turn.
        // Opponent-directed queued effects do not touch that recipient's own
        // shield, so they can resolve during this clock-advance-only start.
        ...(!teammateLayerSurvivesThisTurn && hasMeteorAtStart ? ['meteor'] : []),
        ...(!teammateLayerSurvivesThisTurn && hasBlackSkyRainAtStart ? ['black_sky_rain'] : []),
        ...(!teammateLayerSurvivesThisTurn && hasChaosRecoveryAtStart ? ['chaos_recovery'] : []),
        ...(!teammateLayerSurvivesThisTurn && hasChaosEruptionAtStart ? ['chaos_eruption'] : []),
        ...(!teammateLayerSurvivesThisTurn && hasWitchHuntAtStart ? ['witch_hunt'] : []),
        ...(teammateLayerSurvivesThisTurn && actorState.poisonTurns > 0 ? ['poison_while_shield_survives'] : [])
      ];
      if (unsupportedOwnerStartPhases.length) {
        fail('NATIVE_TURN_DIVINE_BARRIER_OWNER_START_OVERLAP_UNRESOLVED',
          'Divine Barrier owner-start clock is only integrated on the isolated/Poison-expiry path and the bounded teammate clock-advance path; self-damaging or unresolved overlaps remain unsupported', {
            actorId: String(actor.id), pendingPhases: unsupportedOwnerStartPhases,
            recipientOwnerTurnsRemaining: divineBarrierAtStart.recipientOwnerTurnsRemaining
          });
      }
    }

    if (hasWitchHuntAtStart && (stunTurnsBefore > 0 || hasMeteorAtStart || hasBlackSkyRainAtStart
        || hasChaosRecoveryAtStart || hasChaosEruptionAtStart)) {
      fail('NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED',
        'Witch Hunt is only integrated after target-owned DOTs on the non-overlap path; its Stun/Meteor/Black-Sky/Chaos ordering is not capture-established', {
          actorId: String(actor.id), pendingPhases: [
            'witchHunt', ...(stunTurnsBefore > 0 ? ['stun'] : []),
            ...(hasMeteorAtStart ? ['meteorQueue'] : []),
            ...(hasBlackSkyRainAtStart ? ['blackSkyRainQueue'] : []),
            ...(hasChaosEruptionAtStart ? ['chaosEruption'] : []),
            ...(hasChaosRecoveryAtStart ? ['chaosRecovery'] : [])
          ]
        });
    }

    if (hasBlackSkyRainAtStart && hasTargetOwnedDotAtStart) {
      fail('NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED',
        'Black Sky rain and target-owned DOTs cannot be advanced in one owner start because their relative order is mixed in the capture cohort', {
          actorId: String(actor.id), pendingPhases: ['blackSkyRainQueue', 'target_owned_dots']
        });
    }
    if (hasBlackSkyRainAtStart && (hasMeteorAtStart || hasChaosRecoveryAtStart || hasChaosEruptionAtStart)) {
      fail('NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED',
        'Black Sky rain cannot be scheduled with Meteor or Chaos owner-start phases because their relative order is not directly established', {
          actorId: String(actor.id), pendingPhases: [
            'blackSkyRainQueue',
            ...(hasMeteorAtStart ? ['meteorQueue'] : []),
            ...(hasChaosEruptionAtStart ? ['chaosEruption'] : []),
            ...(hasChaosRecoveryAtStart ? ['chaosRecovery'] : [])
          ]
        });
    }
    if (hasMeteorAtStart && (hasChaosRecoveryAtStart || hasChaosEruptionAtStart)) {
      fail('NATIVE_TURN_OWNER_PHASE_ORDER_UNRESOLVED',
        'Meteor Sigil cannot be scheduled with Chaos Eruption/Recovery because their relative phase order is not directly established', {
          actorId: String(actor.id), pendingPhases: [
            'meteorQueue', ...(hasChaosEruptionAtStart ? ['chaosEruption'] : []),
            ...(hasChaosRecoveryAtStart ? ['chaosRecovery'] : [])
          ]
        });
    }
    const chaosEruptionInput = hasChaosEruptionAtStart
      ? validateChaosEruptionInput(
        actor, roster, context, chaosEruptionInputsProvider, actorState.chaosMarks
      )
      : null;
    // The Eruption input provider is caller-controlled and may close over the
    // live actor. Do not let it mutate a previously validated Chaos threshold
    // and then hand the resolver a contradictory live actor.
    confirmNativeEffectStatusReadSet(actorState.effectStatusReadSet, actorId);

    let burnOutgoingPenaltyForAction = false;
    if (actorState.burnTurns === 1 && stunTurnsBefore === 0 && actorState.burnDamagePenaltyActive === true) {
      // A final Burn tick only needs an outgoing-action decision if the actor
      // survives the complete target-owned DOT sequence. Probe on a clone so
      // a lethal Frostfire/Poison/Burn/Bleed sequence does not demand an
      // irrelevant action-penalty answer or mutate the real branch twice.
      const probe = structuredClone(actor);
      effects.tickStartOfOwnerTurn(probe, { burnOutgoingPenaltyForAction: false });
      if (probe.alive === true && probe.hp > 0) {
        // The captured Burn-only final-tick cohort carries the 10% outgoing
        // penalty through this upcoming action. A cleanse toggles the separate
        // burnDamagePenaltyActive flag off, so it never reaches this branch.
        burnOutgoingPenaltyForAction = true;
        // Keep the old provider as an optional assertion hook for callers that
        // still supply it; it may confirm the captured state but cannot override it.
        if (typeof burnOutgoingPenaltyForActionProvider === 'function') {
          const declared = burnOutgoingPenaltyForActionProvider({
            roster: structuredClone(roster), actor: structuredClone(actor), context: structuredClone(context)
          });
          if (declared !== true) {
            fail('NATIVE_TURN_BURN_FINAL_TICK_STATE_CONFLICT',
              'An active, non-cleansed final Burn tick must carry its outgoing penalty through the upcoming action',
              { actorId: String(actor.id), declared });
          }
        }
      }
    }

    const chaosRecoveryHealMultipliers = validateChaosRecoveryMultiplierInputs(
      actor, roster, context, chaosRecoveryHealMultiplierProvider, {
        hasChaosRecovery: hasChaosRecoveryAtStart,
        hasChaosEruption: hasChaosEruptionAtStart,
        chaosEruptionInput
      }
    );
    // Recovery multiplier callbacks are caller-controlled too; retain one
    // coherent preflight state through the final callback boundary.
    confirmNativeEffectStatusReadSet(actorState.effectStatusReadSet, actorId);

    // A Stun skip finalizes the owner turn inside this preparation call. If
    // Mana Shield has a positive residual on its final turn and no expiry
    // policy is selected, reject before the owner-start transaction can tick
    // DoTs or consume Stun. Ordinary action turns keep the decision at
    // finalizeActorTurn(), after their action has run.
    if (stunTurnsBefore > 0) {
      // validateActorState already captured and semantically validated the
      // complete shield ledger once. Reuse that exact detached snapshot instead
      // of inspecting the Proxy again or reading actor identity/ledger by [[Get]].
      try {
        effects.assertShieldLedgerSourceSnapshotStable(
          actor, actorState.ownerShieldReadSet, actorState.ownerShieldSnapshot.id
        );
      } catch (error) {
        fail('NATIVE_TURN_STATUS_STATE_INVALID',
          'Native shield source state changed after the owner-turn snapshot was validated', {
            actorId: String(actorState.ownerShieldSnapshot.id),
            field: error.field || 'shieldLedger',
            reason: error.reason || 'source_changed_after_snapshot',
            causeCode: error.code || null
          });
      }
      const manaShieldAtStart = effects.validateManaShieldLayerState(
        actorState.ownerShieldSnapshot, { allowAbsent: false }
      );
      effects.assertManaShieldResidualExpiryResolved(
        actorState.ownerShieldSnapshot.id, manaShieldAtStart, manaShieldResidualExpiryPolicy
      );
    }

    const {
      radiantGuardExpiry,
      supportBundleExpiry,
      sacredOathExpiry,
      divineBarrierExpiry
    } = applySupportShieldOwnerStartTransaction(actor, {
      radiantGuard: radiantGuardAtStart,
      supportBundle: supportBundleAtStart,
      sacredOath: sacredOathAtStart,
      divineBarrier: divineBarrierAtStart,
      beforeCommitValidator: () => {
        if (meteorTargetAliveReadSet.length > 0) {
          const expectedQueue = meteorTargetAliveReadSet.meteorQueue;
        for (let pass = 0; pass < 3; pass += 1) {
          for (let offset = 0; offset < meteorTargetAliveReadSet.length; offset += 1) {
            const index = pass % 2 === 0
              ? offset : meteorTargetAliveReadSet.length - 1 - offset;
            const entry = meteorTargetAliveReadSet[index];
            effects.confirmMeteorTargetAliveOwnData(
              entry.target, entry.targetId, entry.snapshot
            );
          }
          let lengthDescriptor;
          try {
            lengthDescriptor = Object.getOwnPropertyDescriptor(expectedQueue, 'length');
          } catch (_reflectionError) {
            fail('NATIVE_TURN_METEOR_INPUT_INVALID', 'Meteor queue length became uninspectable before support commit', {
              actorId: String(actor.id), field: 'meteorQueue.length', reason: 'queue_reflection_failure'
            });
          }
          if (actor.meteorQueue !== expectedQueue || !lengthDescriptor
              || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
              || lengthDescriptor.value !== meteorTargetAliveReadSet.meteorQueueLength) {
            fail('NATIVE_TURN_METEOR_INPUT_INVALID', 'Meteor queue changed before support-shield owner-start commit', {
              actorId: String(actor.id), field: 'meteorQueue', reason: 'queue_changed_before_support_commit'
            });
          }
          for (let offset = 0; offset < meteorTargetAliveReadSet.length; offset += 1) {
            const index = pass % 2 === 0
              ? offset : meteorTargetAliveReadSet.length - 1 - offset;
            const entry = meteorTargetAliveReadSet[index];
            let rowDescriptor;
            try {
              rowDescriptor = Object.getOwnPropertyDescriptor(expectedQueue, index);
              effects.confirmMeteorQueueRowOwnData(entry.meteor, entry.rowSnapshot);
            } catch (rowError) {
              fail('NATIVE_TURN_METEOR_INPUT_INVALID',
                'Meteor queue row changed before support-shield owner-start commit', {
                  actorId: String(actor.id), targetId: entry.targetId,
                  field: 'meteorQueue[' + entry.index + '].' + (rowError.field || 'row'),
                  reason: rowError.reason || 'queue_changed_before_support_commit'
                });
            }
            const rowIsOwnData = rowDescriptor
              && Object.prototype.hasOwnProperty.call(rowDescriptor, 'value');
            if (!rowIsOwnData || rowDescriptor.value !== entry.meteor) {
              fail('NATIVE_TURN_METEOR_INPUT_INVALID', 'Meteor queue row changed before support-shield owner-start commit', {
                actorId: String(actor.id), targetId: entry.targetId,
                field: 'meteorQueue row', reason: 'queue_changed_before_support_commit'
              });
            }
          }
        }
        }
        // The Meteor resolver's descriptor callbacks may close over and mutate
        // owner status fields. Confirm those source descriptors last, after its
        // complete read set, and before the support-shield transaction writes.
        confirmNativeEffectStatusReadSet(actorState.effectStatusReadSet, actorId);
      }
    });
    // The no-expiry path returns before its optional pre-commit hook. Recheck
    // here as well so callbacks from the remaining read-only preflight cannot
    // change a status before the first owner-start effect transition.
    confirmNativeEffectStatusReadSet(actorState.effectStatusReadSet, actorId);
    const radiantGuardEvents = radiantGuardExpiry.expired ? [{
      type: 'shield_expiry', phase: 'radiant_guard_shield_owner_turn_start_expiry',
      actorId: String(actor.id), applierId: radiantGuardExpiry.applierId,
      shieldRemoved: radiantGuardExpiry.shieldRemoved, shieldAfter: radiantGuardExpiry.shieldAfter,
      expiryClock: radiantGuardExpiry.expiryClock
    }] : [];
    const supportBundleEvents = supportBundleExpiry.expired ? [{
      type: 'shield_expiry', phase: 'radiant_guard_sacred_oath_bundle_owner_turn_start_expiry',
      actorId: String(actor.id), applierId: supportBundleExpiry.applierId,
      shieldRemoved: supportBundleExpiry.shieldRemoved, shieldAfter: supportBundleExpiry.shieldAfter,
      preservedLayers: supportBundleExpiry.preservedLayers,
      expiryClock: supportBundleExpiry.expiryClock
    }] : [];
    const sacredOathEvents = sacredOathExpiry.expired ? [{
      type: 'shield_expiry', phase: 'sacred_oath_recipient_owner_turn_start_expiry',
      actorId: String(actor.id), applierId: sacredOathExpiry.applierId,
      shieldRemoved: sacredOathExpiry.shieldRemoved, shieldAfter: sacredOathExpiry.shieldAfter,
      expiryClock: sacredOathExpiry.expiryClock
    }] : [];
    const divineBarrierEvents = divineBarrierExpiry.expired ? [{
      type: 'shield_expiry', phase: 'divine_barrier_owner_turn_start_expiry',
      actorId: String(actor.id), applierId: divineBarrierExpiry.applierId,
      shieldRemoved: divineBarrierExpiry.shieldRemoved, shieldAfter: divineBarrierExpiry.shieldAfter,
      expiryClock: divineBarrierExpiry.expiryClock
    }] : divineBarrierExpiry.decremented ? [{
      type: 'shield_duration_tick', phase: 'divine_barrier_recipient_turn_clock_advance',
      actorId: String(actor.id), applierId: divineBarrierExpiry.applierId,
      shieldRemoved: 0, shieldAfter: divineBarrierExpiry.shieldAfter,
      recipientOwnerTurnsRemaining: divineBarrierExpiry.recipientOwnerTurnsRemaining,
      expiryClock: divineBarrierExpiry.expiryClock
    }] : [];
    const meteorRawEvents = effects.resolveMeteorAtTurnStart(
      actor, roster, meteorTargetAliveReadSet
    );
    const meteorEvents = meteorRawEvents.map(event => {
      if (String(event.actorId) !== String(actor.id)
          || !roster.some(unit => String(unit.id) === String(event.targetId))) {
        fail('NATIVE_TURN_METEOR_RESOLUTION_INVARIANT',
          'Meteor resolver returned an event without a valid owner/target identity', {
            actorId: String(actor.id), targetId: event.targetId
          });
      }
      return { ...event, phase: 'meteor_delayed_explosion' };
    });
    const preDotOwnerStartEvents = [
      ...radiantGuardEvents, ...supportBundleEvents, ...sacredOathEvents,
      ...divineBarrierEvents, ...meteorEvents
    ];
    const preDotPhaseOrder = [
      ...(radiantGuardExpiry.expired ? ['radiant_guard_shield_owner_turn_start_expiry'] : []),
      ...(supportBundleExpiry.expired ? ['radiant_guard_sacred_oath_bundle_owner_turn_start_expiry'] : []),
      ...(sacredOathExpiry.expired ? ['sacred_oath_recipient_owner_turn_start_expiry'] : []),
      ...(divineBarrierExpiry.expired ? ['divine_barrier_owner_turn_start_expiry'] : []),
      ...(divineBarrierExpiry.decremented ? ['divine_barrier_recipient_turn_clock_advance'] : []),
      ...(hasMeteorAtStart ? ['meteor_delayed_explosion'] : [])
    ];
    const unresolvedMeteorEvents = meteorEvents.filter(event =>
      event.status === 'unresolved_target_liveness'
        || event.status === 'unresolved_queue_row'
    );
    if (unresolvedMeteorEvents.length > 0) {
      // The delayed event was consumed but its target state could not be
      // established. Do not publish an action-ready roster or proceed into
      // later owner-start ticks. The owner-turn consumption decision remains
      // unresolved; this result deliberately does not finalize the turn.
      const firstUnresolved = unresolvedMeteorEvents[0];
      return {
        skip: true,
        afterState: roster,
        events: preDotOwnerStartEvents,
        skipReason: firstUnresolved.status === 'unresolved_queue_row'
          ? 'meteor_queue_row_unresolved' : 'meteor_target_liveness_unresolved',
        status: 'unresolved',
        actionReady: false,
        ownerTurnFinalized: false,
        ownerTurnEndRequired: false,
        errorCode: 'NATIVE_TURN_METEOR_RESOLUTION_UNRESOLVED',
        field: firstUnresolved.field || 'alive',
        reason: firstUnresolved.reason,
        unresolvedMeteorEvents,
        statusPhaseOrder: preDotPhaseOrder
      };
    }
    const dotEvents = effects.tickStartOfOwnerTurn(actor, { burnOutgoingPenaltyForAction });
    const ownerStartEvents = [...preDotOwnerStartEvents, ...dotEvents];
    const phaseOrder = [...preDotPhaseOrder, 'target_owned_dots'];
    if (actor.alive !== true || !(actor.hp > 0)) {
      // Owner-start death forfeits the action, but the scheduler moves on to
      // the next actor. Finalize this turn now so recipient-owned clocks and
      // the one-shot phase marker cannot leak into a later Revive re-entry.
      const ownerTurnEnd = effects.advanceOwnerTurn(actor, manaShieldResidualExpiryPolicy);
      return {
        skip: true, afterState: roster, events: ownerStartEvents,
        skipReason: 'killed_by_owner_turn_dot', ownerTurnFinalized: true,
        ownerTurnEnd,
        statusPhaseOrder: [...phaseOrder, 'owner_turn_end']
      };
    }

    let witchHuntEvents = [];
    if (hasWitchHuntAtStart) {
      const resourceGain = advancedResource.applyInquisitorZealOwnerTurnGain(actor);
      ownerStartEvents.push({
        type: 'advanced_resource', phase: 'advanced_resource_owner_turn_gain',
        actorId: String(actor.id), resource: resourceGain.resource,
        before: resourceGain.before, after: resourceGain.after, max: resourceGain.max,
        requestedGain: resourceGain.requestedGain, appliedGain: resourceGain.appliedGain,
        overflow: resourceGain.overflow, consumedBeforeGain: resourceGain.consumedBeforeGain
      });
      phaseOrder.push('advanced_resource_owner_turn_gain');
      const result = effects.witchHuntOwnerTurn(actor, [witchHuntTarget]);
      const mark = result.marks[0];
      if (!mark || String(mark.targetId) !== String(witchHuntTarget.id)
          || mark.marks !== witchHuntTarget.witchMarks || typeof mark.triggered !== 'boolean') {
        fail('NATIVE_TURN_WITCH_HUNT_RESOLUTION_INVARIANT',
          'Witch Hunt mark resolver returned an incomplete or inconsistent target mark record', {
            actorId: String(actor.id), targetId: String(witchHuntTarget.id), result
          });
      }
      ownerStartEvents.push({
        type: 'witch_mark_tick', phase: 'witch_hunt_mark_tick', actorId: String(actor.id),
        targetId: String(witchHuntTarget.id), marksBefore: mark.marksBefore,
        marksAfter: mark.marks, triggered: mark.triggered
      });
      phaseOrder.push('witch_hunt_mark_tick');
      witchHuntEvents = result.events.map(event => ({
        ...event, actorId: String(actor.id), targetId: String(witchHuntTarget.id), phase: 'witch_hunt'
      }));
      if (witchHuntEvents.length) {
        ownerStartEvents.push(...witchHuntEvents);
        phaseOrder.push('witch_hunt');
      }
    }

    let blackSkyRainEvents = [];
    if (hasBlackSkyRainAtStart) {
      // This restricted path has already rejected overlapping target-owned
      // DOTs and Meteor/Chaos phases. It remains before stun, matching every
      // observed queued-rain/stun co-occurrence in the audited cohort.
      blackSkyRainEvents = effects.tickBlackSkyRainWhenDue(actor, roster, blackSkyRainTickPlan).map(event => {
        if (String(event.actorId) !== String(actor.id)
            || !roster.some(unit => String(unit.id) === String(event.targetId))) {
          fail('NATIVE_TURN_BLACK_SKY_RESOLUTION_INVARIANT',
            'Black Sky rain resolver returned an event without a valid owner/target identity', {
              actorId: String(actor.id), targetId: event.targetId
            });
        }
        return { ...event, phase: 'black_sky_rain_tick' };
      });
      ownerStartEvents.push(...blackSkyRainEvents);
      if (blackSkyRainEvents.length) phaseOrder.push('black_sky_rain_tick');
    }

    let chaosEruptionEvents = [];
    if (hasChaosEruptionAtStart) {
      const liveEnemies = chaosEruptionInput.enemies.filter(target => target.alive);
      const result = effects.resolveChaosEruption(actor, chaosEruptionInput.enemies,
        chaosEruptionInput.slashBase, chaosEruptionInput.turnBonus,
        { evasionRolls: chaosEruptionInput.evasionRolls });
      if (!result || result.fired !== true || !Array.isArray(result.events)
          || result.events.length !== liveEnemies.length) {
        fail('NATIVE_TURN_CHAOS_ERUPTION_RESOLUTION_INVARIANT',
          'Chaos Eruption did not return one event per live enemy after successful preflight', {
            expectedEventCount: liveEnemies.length,
            observedEventCount: Array.isArray(result?.events) ? result.events.length : null,
            resolutionFired: result?.fired === true
          });
      }
      const liveEnemyIds = new Set(liveEnemies.map(target => String(target.id)));
      const seenTargetIds = new Set();
      chaosEruptionEvents = result.events.map((event, eventIndex) => {
        const targetId = typeof event?.targetId === 'string' ? event.targetId : '';
        const identityIssue = !targetId ? 'missing'
          : !liveEnemyIds.has(targetId) ? 'unbound'
            : seenTargetIds.has(targetId) ? 'duplicate' : null;
        if (identityIssue) {
          fail('NATIVE_TURN_CHAOS_ERUPTION_RESOLUTION_INVARIANT',
            'Chaos Eruption returned a missing, duplicate or unbound recipient ID', {
              eventIndex,
              expectedEventCount: liveEnemyIds.size,
              observedEventCount: result.events.length,
              identityIssue
            });
        }
        seenTargetIds.add(targetId);
        return { ...event, actorId: String(actor.id), phase: 'chaos_eruption' };
      });
      if (seenTargetIds.size !== liveEnemyIds.size) {
        fail('NATIVE_TURN_CHAOS_ERUPTION_RESOLUTION_INVARIANT',
          'Chaos Eruption did not return an outcome for every living enemy recipient', {
            expectedEventCount: liveEnemyIds.size,
            observedEventCount: seenTargetIds.size
          });
      }
      ownerStartEvents.push(...chaosEruptionEvents);
      phaseOrder.push('chaos_eruption');
    }

    let chaosRecoveryEvents = [];
    if (hasChaosRecoveryAtStart || hasChaosEruptionAtStart) {
      chaosRecoveryEvents = effects.chaosRecoveryTicks(actor, null, {
        healMultipliers: chaosRecoveryHealMultipliers
      }).map(event => {
        if (event.status === 'unknown_owner_rate' || event.status === 'unknown_owner_heal_multiplier'
            || !Number.isFinite(event.input) || !Number.isFinite(event.healed)
            || !Number.isInteger(event.chainIndex)) {
          fail('NATIVE_TURN_CHAOS_RECOVERY_RESOLUTION_INVARIANT',
            'Chaos Recovery returned an unresolved or malformed chain event after successful preflight', {
              actorId: String(actor.id), event
            });
        }
        return { ...event, actorId: String(actor.id), phase: 'chaos_recovery_tick' };
      });
      ownerStartEvents.push(...chaosRecoveryEvents);
      if (chaosRecoveryEvents.length) phaseOrder.push('chaos_recovery_tick');
    }

    // Research.63: in the independently audited parts 19–20 cohort, all observed
    // target-owned DOT rows precede an owner-matched stun_skip. Lethal DOTs
    // return above without consuming Stun; otherwise consume one Stun charge
    // only after the full Frostfire -> Poison -> Burn -> Bleed sequence.
    const stunBefore = stunTurnsBefore;
    const stun = stunTurnsBefore > 0
      ? { skipped: true, remaining: stunTurnsBefore - 1 }
      : { skipped: false, remaining: 0 };
    if (stun.skipped) {
      // The positive destination was preflighted before owner-start effects.
      // Consume the exact captured value without a post-DOT [[Get]]/descriptor reread.
      actor.stunTurns = stun.remaining;
      const ownerTurnEnd = effects.advanceOwnerTurn(actor, manaShieldResidualExpiryPolicy);
      return {
        skip: true,
        afterState: roster,
        events: [...ownerStartEvents, {
          type: 'stun_skip', actorId: String(actor.id),
          turnsLeftBeforeConsumption: stunBefore,
          turnsLeftAfterConsumption: stun.remaining
        }],
        skipReason: 'stunned',
        ownerTurnFinalized: true,
        ownerTurnEnd,
        statusPhaseOrder: [...phaseOrder, 'stun_skip', 'owner_turn_end']
      };
    }

    return {
      skip: false, afterState: roster, events: ownerStartEvents,
      skipReason: null, ownerTurnFinalized: false,
      ownerTurnEndRequired: true,
      statusPhaseOrder: [...phaseOrder, 'action', 'owner_turn_end']
    };
  }

  function finalizeActorTurn(roster, actorId) {
    if (!Array.isArray(roster)) throw new TypeError('finalizeActorTurn requires a roster array');
    const actor = byId(roster, actorId);
    const actorState = validateActorState(actor, actorId);
    if (actorState.dotOwnerStartTicksApplied !== true) {
      fail('NATIVE_TURN_DOT_OWNER_START_NOT_APPLIED',
        `actor ${actorId} cannot finalize an owner turn before its owner-start phase`,
        { actorId: String(actorId) });
    }
    // A lethal resolved action still consumed the owner's turn; clocks that
    // are defined by owner turns must not be skipped merely because HP hit 0.
    const ownerTurnEnd = effects.advanceOwnerTurn(actor, manaShieldResidualExpiryPolicy);
    return { afterState: roster, actorId: String(actor.id), ownerTurnEnd, finalized: true };
  }

  return { prepareActorTurn, finalizeActorTurn };
}

module.exports = { createNativeTurnLifecycle };

