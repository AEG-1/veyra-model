'use strict';

// Canonical projection over the Engine's source-specific shield ledgers.
// This module deliberately does not choose an absorption order. A damage or
// strip transaction may proceed only when exactly one positive source can be
// identified (including the unclassified aggregate remainder).
const SHIELD_EPSILON = 1e-9;

// Capture reflection and collection primitives before inspecting caller-owned
// records. Inspection is read-only: it never invokes page-supplied getters,
// spreads caller objects, or re-reads a field after taking its snapshot.
const SHIELD_MATH_MAX = Math.max;
const SHIELD_MATH_ABS = Math.abs;
const SHIELD_STRING = String;
const SHIELD_NUMBER_IS_FINITE = Number.isFinite;
const SHIELD_NUMBER_IS_INTEGER = Number.isInteger;
const SHIELD_ARRAY_IS_ARRAY = Array.isArray;
const SHIELD_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const SHIELD_OBJECT_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const SHIELD_OBJECT_DEFINE_PROPERTY = Object.defineProperty;
const SHIELD_OBJECT_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const SHIELD_REFLECT_APPLY = Reflect.apply;
const SHIELD_ARRAY_PUSH = Array.prototype.push;
const SHIELD_ERROR = Error;
const SHIELD_MAX_PROTOTYPE_DEPTH = 64;

function shieldDefineErrorField(error, key, value) {
  SHIELD_OBJECT_DEFINE_PROPERTY(error, key, {
    value,
    configurable: true,
    enumerable: true,
    writable: true
  });
}

function shieldError(message, code, fields = {}) {
  const error = new SHIELD_ERROR(message);
  shieldDefineErrorField(error, 'code', code);
  const fieldKeys = ['unitId', 'field', 'reason', 'cause', 'aggregateShield', 'trackedTotal',
    'componentTotal', 'grantedTotal', 'layers', 'reviveShieldAmount', 'reviveShieldTurns', 'value'];
  for (let index = 0; index < fieldKeys.length; index += 1) {
    const key = fieldKeys[index];
    if (SHIELD_REFLECT_APPLY(SHIELD_OBJECT_HAS_OWN_PROPERTY, fields, [key])) {
      shieldDefineErrorField(error, key, fields[key]);
    }
  }
  return error;
}

function rejectShieldInput(unitId, field, reason, cause) {
  throw shieldError(
    'Shield ledger input ' + field + ' is not a trusted own-data observation (' + reason + ')',
    'STRATEGY_SHIELD_LEDGER_INPUT_INVALID',
    { unitId, field, reason, cause }
  );
}

function rejectShieldBundle(code, unitId, field, message, fields = {}) {
  throw shieldError(message, code, { unitId, field, ...fields });
}

function shieldArrayPush(array, value) {
  SHIELD_REFLECT_APPLY(SHIELD_ARRAY_PUSH, array, [value]);
}

function shieldIsArray(value, field, unitId) {
  try {
    return SHIELD_ARRAY_IS_ARRAY(value);
  } catch (cause) {
    rejectShieldInput(unitId, field, 'reflection_failure', cause);
  }
}

function shieldRecord(value, field, unitId) {
  if (!value || typeof value !== 'object' || shieldIsArray(value, field, unitId)) {
    rejectShieldInput(unitId, field, 'expected_record');
  }
  return value;
}

// Missing optional fields remain undefined, but inherited values are not
// treated as observations. Descriptor failures and accessors fail closed.
function readOwnData(value, key, field, unitId, capture = null) {
  let descriptor;
  try {
    descriptor = SHIELD_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
  } catch (cause) {
    rejectShieldInput(unitId, field, 'reflection_failure', cause);
  }

  if (capture) capture.descriptor = descriptor || null;
  if (!descriptor) {
    let prototype;
    try {
      prototype = SHIELD_OBJECT_GET_PROTOTYPE_OF(value);
    } catch (cause) {
      rejectShieldInput(unitId, field, 'reflection_failure', cause);
    }
    for (let depth = 0; prototype !== null; depth += 1) {
      if (depth >= SHIELD_MAX_PROTOTYPE_DEPTH) {
        rejectShieldInput(unitId, field, 'prototype_chain_unbounded');
      }
      let inherited;
      try {
        inherited = SHIELD_OBJECT_GET_OWN_PROPERTY_DESCRIPTOR(prototype, key);
      } catch (cause) {
        rejectShieldInput(unitId, field, 'reflection_failure', cause);
      }
      if (inherited) rejectShieldInput(unitId, field, 'inherited_property');
      try {
        prototype = SHIELD_OBJECT_GET_PROTOTYPE_OF(prototype);
      } catch (cause) {
        rejectShieldInput(unitId, field, 'reflection_failure', cause);
      }
    }
    return undefined;
  }

  if (!SHIELD_REFLECT_APPLY(SHIELD_OBJECT_HAS_OWN_PROPERTY, descriptor, ['value'])) {
    rejectShieldInput(unitId, field, 'own_accessor');
  }
  return descriptor.value;
}

function normalizeUnitId(value) {
  if (value == null) return null;
  const kind = typeof value;
  if (kind !== 'string' && kind !== 'number' && kind !== 'boolean'
      && kind !== 'bigint' && kind !== 'symbol') {
    rejectShieldInput(null, 'id', 'unsupported_identity_type');
  }
  return SHIELD_STRING(value);
}

function numericAmount(value, field, unitId) {
  if (typeof value !== 'number' || !SHIELD_NUMBER_IS_FINITE(value) || value < 0) {
    throw shieldError(
      (unitId || 'unit') + ' shield field ' + field + ' must be finite and nonnegative',
      'STRATEGY_SHIELD_LEDGER_STATE_INVALID',
      { unitId, field, value }
    );
  }
  return value;
}

function addLayer(layers, key, recordValue, metadataKeys, unitId, fieldPath = key, sourceCapture = null) {
  const record = shieldRecord(recordValue, fieldPath, unitId);
  const remainingCapture = {};
  const remaining = numericAmount(
    readOwnData(record, 'remaining', fieldPath + '.remaining', unitId, remainingCapture),
    fieldPath + '.remaining',
    unitId
  );
  if (sourceCapture) {
    sourceCapture.record = record;
    sourceCapture.remainingDescriptor = remainingCapture.descriptor;
  }
  const layer = { key, remaining, active: remaining > SHIELD_EPSILON };
  for (let index = 0; index < metadataKeys.length; index += 1) {
    const metadataKey = metadataKeys[index];
    layer[metadataKey] = readOwnData(record, metadataKey, fieldPath + '.' + metadataKey, unitId);
  }
  shieldArrayPush(layers, layer);
}

function readBundleComponents(value, field, unitId, errorCode, expected) {
  if (!shieldIsArray(value, field + '.components', unitId)) {
    rejectShieldBundle(errorCode, unitId, field, field + ' components must be an array');
  }
  const length = readOwnData(value, 'length', field + '.components.length', unitId);
  if (length !== 2) {
    rejectShieldBundle(errorCode, unitId, field, field + ' must contain exactly two components');
  }

  const components = [];
  let componentTotal = 0;
  for (let index = 0; index < 2; index += 1) {
    const componentField = field + '.components[' + index + ']';
    const componentValue = readOwnData(value, String(index), componentField, unitId);
    const component = shieldRecord(componentValue, componentField, unitId);
    const source = readOwnData(component, 'source', componentField + '.source', unitId);
    const rate = readOwnData(component, 'rate', componentField + '.rate', unitId);
    const granted = readOwnData(component, 'granted', componentField + '.granted', unitId);
    const expectedComponent = expected[index];
    const expectedSource = expectedComponent[0];
    const expectedRate = expectedComponent[1];
    if (source !== expectedSource || rate !== expectedRate
        || typeof granted !== 'number' || !SHIELD_NUMBER_IS_FINITE(granted) || granted <= 0) {
      rejectShieldBundle(errorCode, unitId, componentField,
        componentField + ' does not match its canonical shield component');
    }
    componentTotal += granted;
    shieldArrayPush(components, { source, rate, granted });
  }
  return { components, componentTotal };
}

function validPositiveNumber(value) {
  return typeof value === 'number' && SHIELD_NUMBER_IS_FINITE(value) && value > 0;
}

function inspectRadiantGuardSacredOathBundle(value, aggregateRaw, unitId, unitIdText, layers, sourceCapture = null) {
  const field = 'radiantGuardSacredOathBundle';
  const code = 'STRATEGY_SUPPORT_SHIELD_COGRANT_BUNDLE_INVALID';
  const bundle = shieldRecord(value, field, unitId);
  const remainingCapture = {};
  const remaining = readOwnData(bundle, 'remaining', field + '.remaining', unitId, remainingCapture);
  if (sourceCapture) {
    sourceCapture.record = bundle;
    sourceCapture.remainingDescriptor = remainingCapture.descriptor;
  }
  const grantedTotal = readOwnData(bundle, 'grantedTotal', field + '.grantedTotal', unitId);
  const applierId = readOwnData(bundle, 'applierId', field + '.applierId', unitId);
  const expiryClock = readOwnData(bundle, 'expiryClock', field + '.expiryClock', unitId);
  const componentAllocation = readOwnData(bundle, 'componentAllocation', field + '.componentAllocation', unitId);
  const rawComponents = readOwnData(bundle, 'components', field + '.components', unitId);

  if (!validPositiveNumber(remaining) || !validPositiveNumber(grantedTotal)
      || remaining - grantedTotal > SHIELD_EPSILON
      || typeof applierId !== 'string' || applierId !== unitIdText
      || (expiryClock !== 'unresolved_at_recipient_owner_turn_start'
        && expiryClock !== 'recipient_owner_turn_start')
      || componentAllocation !== 'unresolved') {
    rejectShieldBundle(code, unitId, field, (unitId || 'unit') + ' radiantGuardSacredOathBundle is malformed');
  }

  const expected = [['radiant_guard', 0.12], ['sacred_oath', 0.18]];
  const snapshot = readBundleComponents(rawComponents, field, unitId, code, expected);
  if (SHIELD_MATH_ABS(snapshot.componentTotal - grantedTotal) > SHIELD_EPSILON
      || typeof aggregateRaw !== 'number' || !SHIELD_NUMBER_IS_FINITE(aggregateRaw)
      || aggregateRaw + SHIELD_EPSILON < remaining) {
    rejectShieldBundle(code, unitId, field,
      (unitId || 'unit') + ' support shield bundle does not reconcile to component grants/aggregate shield',
      { aggregateShield: aggregateRaw, componentTotal: snapshot.componentTotal, grantedTotal });
  }

  addLayer(layers, 'radiant_guard_sacred_oath_bundle', {
    remaining,
    grantedTotal,
    applierId,
    components: snapshot.components,
    componentAllocation,
    expiryClock
  }, ['grantedTotal', 'applierId', 'components', 'componentAllocation', 'expiryClock'], unitId, field);
}

function inspectRunicSkillCoGrantBundle(value, aggregateRaw, unitId, unitIdText, layers, sourceCapture = null) {
  const field = 'coGrantShieldBundle';
  const code = 'STRATEGY_SHIELD_COGRANT_BUNDLE_INVALID';
  const bundle = shieldRecord(value, field, unitId);
  const kind = readOwnData(bundle, 'kind', field + '.kind', unitId);
  const remainingCapture = {};
  const remaining = readOwnData(bundle, 'remaining', field + '.remaining', unitId, remainingCapture);
  if (sourceCapture) {
    sourceCapture.record = bundle;
    sourceCapture.remainingDescriptor = remainingCapture.descriptor;
  }
  const grantedTotal = readOwnData(bundle, 'grantedTotal', field + '.grantedTotal', unitId);
  const applierId = readOwnData(bundle, 'applierId', field + '.applierId', unitId);
  const expiryClock = readOwnData(bundle, 'expiryClock', field + '.expiryClock', unitId);
  const componentAllocation = readOwnData(bundle, 'componentAllocation', field + '.componentAllocation', unitId);
  const rawComponents = readOwnData(bundle, 'components', field + '.components', unitId);

  let expected;
  if (kind === 'runic_eclipse_sever') {
    expected = [['runic_momentum', 0.30], ['eclipse_sever', 0.30]];
  } else if (kind === 'runic_runebound_slash') {
    expected = [['runic_momentum', 0.30], ['runebound_slash', 0.25]];
  } else {
    rejectShieldBundle(code, unitId, field + '.kind',
      (unitId || 'unit') + ' coGrantShieldBundle has an unsupported kind');
  }

  if (!validPositiveNumber(remaining) || !validPositiveNumber(grantedTotal)
      || remaining - grantedTotal > SHIELD_EPSILON
      || typeof applierId !== 'string' || applierId !== unitIdText
      || expiryClock !== 'unresolved_at_recipient_owner_turn_start'
      || componentAllocation !== 'unresolved') {
    rejectShieldBundle(code, unitId, field, (unitId || 'unit') + ' coGrantShieldBundle is malformed');
  }

  const snapshot = readBundleComponents(rawComponents, field, unitId, code, expected);
  if (SHIELD_MATH_ABS(snapshot.componentTotal - grantedTotal) > SHIELD_EPSILON
      || typeof aggregateRaw !== 'number' || !SHIELD_NUMBER_IS_FINITE(aggregateRaw)
      || aggregateRaw + SHIELD_EPSILON < remaining) {
    rejectShieldBundle(code, unitId, field,
      (unitId || 'unit') + ' coGrantShieldBundle does not reconcile to component grants/aggregate shield',
      { aggregateShield: aggregateRaw, componentTotal: snapshot.componentTotal, grantedTotal });
  }

  addLayer(layers, 'runic_skill_cogrant_bundle', {
    remaining,
    grantedTotal,
    applierId,
    kind,
    components: snapshot.components,
    componentAllocation,
    expiryClock
  }, ['grantedTotal', 'applierId', 'kind', 'components', 'componentAllocation', 'expiryClock'], unitId, field);
}

function inspectShieldLedger(unit, includeSourceReferences = false) {
  if (!unit || typeof unit !== 'object' || shieldIsArray(unit, 'unit', null)) {
    throw new SHIELD_ERROR('Shield ledger inspection requires a combatant record');
  }

  const rootDescriptors = includeSourceReferences ? Object.create(null) : null;
  const layerReferences = includeSourceReferences ? Object.create(null) : null;
  const idCapture = {};
  const idValue = readOwnData(unit, 'id', 'id', null, includeSourceReferences ? idCapture : null);
  if (includeSourceReferences) rootDescriptors.id = idCapture.descriptor;
  const unitId = normalizeUnitId(idValue);
  const unitIdText = unitId;
  const shieldCapture = {};
  const shieldValue = readOwnData(unit, 'shield', 'shield', unitId,
    includeSourceReferences ? shieldCapture : null);
  if (includeSourceReferences) rootDescriptors.shield = shieldCapture.descriptor;
  const aggregate = numericAmount(shieldValue == null ? 0 : shieldValue, 'shield', unitId);
  if (includeSourceReferences) {
    const manaTurnsCapture = {};
    readOwnData(unit, 'manaShieldTurns', 'manaShieldTurns', unitId, manaTurnsCapture);
    rootDescriptors.manaShieldTurns = manaTurnsCapture.descriptor;
  }
  const layers = [];

  const layerFields = [
    ['oathShieldLayer', 'oathshield', ['turnsRemaining', 'capacity']],
    ['manaShieldLayer', 'mana_shield', ['turnsRemaining', 'grantedTotal']],
    ['divineBarrierLayer', 'divine_barrier',
      ['recipientOwnerTurnsRemaining', 'applierId', 'expiryClock']],
    ['runicMomentumLayer', 'runic_momentum',
      ['grantedTotal', 'applierId', 'expiryClock']],
    ['runeboundSlashLayer', 'runebound_slash',
      ['grantedTotal', 'applierId', 'expiryClock']],
    ['radiantGuardShieldLayer', 'radiant_guard',
      ['grantedTotal', 'rate', 'applierId', 'expiryClock']],
    ['sacredOathShieldLayer', 'sacred_oath',
      ['grantedTotal', 'rate', 'applierId', 'recipientOwnerTurnsRemaining', 'expiryClock']]
  ];
  for (let index = 0; index < layerFields.length; index += 1) {
    const layerField = layerFields[index];
    const field = layerField[0];
    const key = layerField[1];
    const metadataKeys = layerField[2];
    const fieldCapture = {};
    const value = readOwnData(unit, field, field, unitId,
      includeSourceReferences ? fieldCapture : null);
    if (includeSourceReferences) rootDescriptors[field] = fieldCapture.descriptor;
    if (value != null) {
      const layerCapture = includeSourceReferences ? {} : null;
      addLayer(layers, key, value, metadataKeys, unitId, field, layerCapture);
      if (includeSourceReferences) layerReferences[field] = layerCapture;
    }
  }

  const radiantBundleCapture = {};
  const radiantBundle = readOwnData(
    unit, 'radiantGuardSacredOathBundle', 'radiantGuardSacredOathBundle', unitId,
    includeSourceReferences ? radiantBundleCapture : null);
  if (includeSourceReferences) rootDescriptors.radiantGuardSacredOathBundle = radiantBundleCapture.descriptor;
  if (radiantBundle != null) {
    const bundleCapture = includeSourceReferences ? {} : null;
    inspectRadiantGuardSacredOathBundle(
      radiantBundle, shieldValue, unitId, unitIdText, layers, bundleCapture);
    if (includeSourceReferences) layerReferences.radiantGuardSacredOathBundle = bundleCapture;
  }

  const runicBundleCapture = {};
  const runicBundle = readOwnData(unit, 'coGrantShieldBundle', 'coGrantShieldBundle', unitId,
    includeSourceReferences ? runicBundleCapture : null);
  if (includeSourceReferences) rootDescriptors.coGrantShieldBundle = runicBundleCapture.descriptor;
  if (runicBundle != null) {
    const bundleCapture = includeSourceReferences ? {} : null;
    inspectRunicSkillCoGrantBundle(runicBundle, shieldValue, unitId, unitIdText, layers, bundleCapture);
    if (includeSourceReferences) layerReferences.coGrantShieldBundle = bundleCapture;
  }

  const reviveTurnsCapture = {};
  const reviveTurnsRaw = readOwnData(unit, 'reviveShieldTurns', 'reviveShieldTurns', unitId,
    includeSourceReferences ? reviveTurnsCapture : null);
  if (includeSourceReferences) rootDescriptors.reviveShieldTurns = reviveTurnsCapture.descriptor;
  const reviveAmountCapture = {};
  const reviveAmountRaw = readOwnData(unit, 'reviveShieldAmount', 'reviveShieldAmount', unitId,
    includeSourceReferences ? reviveAmountCapture : null);
  if (includeSourceReferences) rootDescriptors.reviveShieldAmount = reviveAmountCapture.descriptor;
  const reviveTurns = reviveTurnsRaw == null ? 0 : reviveTurnsRaw;
  const reviveAmount = reviveAmountRaw == null ? 0 : reviveAmountRaw;
  if (!SHIELD_NUMBER_IS_INTEGER(reviveTurns) || reviveTurns < 0) {
    throw shieldError((unitId || 'unit') + ' reviveShieldTurns must be a nonnegative integer',
      'STRATEGY_SHIELD_LEDGER_STATE_INVALID', { unitId, field: 'reviveShieldTurns' });
  }
  numericAmount(reviveAmount, 'reviveShieldAmount', unitId);
  if (reviveAmount > SHIELD_EPSILON && reviveTurns < 1) {
    throw shieldError((unitId || 'unit') + ' has Revive shield remaining without an active duration clock',
      'STRATEGY_SHIELD_LEDGER_REVIVE_CLOCK_INVALID',
      { unitId, reviveShieldAmount: reviveAmount, reviveShieldTurns: reviveTurns });
  }
  if (reviveTurns > 0 || reviveAmount > 0) {
    addLayer(layers, 'revive', { remaining: reviveAmount, turnsRemaining: reviveTurns },
      ['turnsRemaining'], unitId, 'revive');
  }

  let trackedTotal = 0;
  const activeLayers = [];
  for (let index = 0; index < layers.length; index += 1) {
    const layer = layers[index];
    trackedTotal += layer.remaining;
    if (layer.active) shieldArrayPush(activeLayers, layer);
  }
  if (trackedTotal - aggregate > SHIELD_EPSILON) {
    const layerSummary = [];
    for (let index = 0; index < layers.length; index += 1) {
      const layer = layers[index];
      shieldArrayPush(layerSummary, { key: layer.key, remaining: layer.remaining });
    }
    throw shieldError((unitId || 'unit') + ' tracked shield layers exceed the aggregate shield',
      'STRATEGY_SHIELD_LEDGER_AGGREGATE_MISMATCH',
      { unitId, aggregateShield: aggregate, trackedTotal, layers: layerSummary });
  }
  const genericRemaining = SHIELD_MATH_MAX(0, aggregate - trackedTotal);
  const snapshot = {
    unitId,
    aggregate,
    trackedTotal,
    genericRemaining,
    layers,
    activeLayers,
    reconciled: SHIELD_MATH_ABS(aggregate - trackedTotal - genericRemaining) <= SHIELD_EPSILON
  };
  if (includeSourceReferences) {
    let hasSupportLayers = radiantBundle != null;
    for (let index = 0; index < layers.length; index += 1) {
      if (layers[index].key === 'radiant_guard' || layers[index].key === 'sacred_oath') {
        hasSupportLayers = true;
        break;
      }
    }
    if (hasSupportLayers) {
      const maxHPCapture = {};
      readOwnData(unit, 'maxHP', 'maxHP', unitId, maxHPCapture);
      rootDescriptors.maxHP = maxHPCapture.descriptor;
    }
    snapshot.sourceReferences = {
      root: unit,
      rootDescriptors,
      layerReferences
    };
  }
  return snapshot;
}

module.exports = { SHIELD_EPSILON, inspectShieldLedger };
