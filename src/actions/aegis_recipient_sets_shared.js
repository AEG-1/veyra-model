'use strict';

const { validateAegisProtectionState, isEngineOwnedAegisProtectionLedger } = __require('src/core/effects.js');

// The current-viewer action provider can call this helper after a page-owned
// Proxy trap has poisoned the same realm. Capture the small intrinsic surface
// used here, then traverse all caller-derived arrays by own indexed descriptors.
const AEGIS_ARRAY = Array;
const AEGIS_ARRAY_IS_ARRAY = Array.isArray;
const AEGIS_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const AEGIS_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const AEGIS_CREATE = Object.create;
const AEGIS_DEFINE_PROPERTY = Object.defineProperty;
const AEGIS_HAS_OWN = Object.prototype.hasOwnProperty;
const AEGIS_REFLECT_APPLY = Reflect.apply;
const AEGIS_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const AEGIS_NUMBER_IS_FINITE = Number.isFinite;
const AEGIS_STRING = String;
const AEGIS_STRING_TRIM = String.prototype.trim;
const AEGIS_TYPE_ERROR = TypeError;
const AEGIS_OBJECT_IS = Object.is;
const AEGIS_MAX_ROSTER_LENGTH = 10;
const AEGIS_MAX_LEDGER_LENGTH = 256;
const AEGIS_MAX_KEY_LENGTH = 10000;
const AEGIS_MAX_SOURCE_READ_SET = AEGIS_MAX_ROSTER_LENGTH * (80 + AEGIS_MAX_LEDGER_LENGTH * 8);

function hasOwn(descriptor, key) {
  return AEGIS_REFLECT_APPLY(AEGIS_HAS_OWN, descriptor, [key]);
}

function fail(field, reason, message, recipientId = null) {
  const error = new AEGIS_TYPE_ERROR(message);
  error.code = 'STRATEGY_AEGIS_STATE_INVALID';
  error.field = field;
  error.reason = reason;
  if (recipientId != null) error.recipientId = recipientId;
  throw error;
}

function rememberSourceRead(readSet, kind, target, field, descriptor, label, recipientId = null) {
  if (readSet == null) return;
  if (readSet.length >= AEGIS_MAX_SOURCE_READ_SET) {
    fail('aegisProtections', 'read_set_limit',
      'Aegis recipient source read set exceeded its bounded limit');
  }
  appendOwn(readSet, readSet.length, {
    kind, target, field, descriptor: descriptor || null, prototype: null, label, recipientId
  });
}

function ownDescriptor(target, field, label, recipientId = null, readSet = null) {
  let descriptor;
  try {
    descriptor = AEGIS_GET_OWN_PROPERTY_DESCRIPTOR(target, field);
  } catch (_reflectionError) {
    fail(field, 'reflection_failure',
      label + '.' + field + ' descriptor inspection failed', recipientId);
  }
  rememberSourceRead(readSet, 'descriptor', target, field, descriptor, label, recipientId);
  return descriptor;
}

function readOwnData(
  target, field, label, { required = true, recipientId = null } = {}, readSet = null
) {
  const descriptor = ownDescriptor(target, field, label, recipientId, readSet);
  if (!descriptor) {
    if (!required) return { present: false, value: undefined };
    fail(field, 'missing_own_data',
      label + '.' + field + ' must be an explicit own data property', recipientId);
  }
  if (!hasOwn(descriptor, 'value')) {
    fail(field, 'accessor',
      label + '.' + field + ' must be an own data property', recipientId);
  }
  return { present: true, value: descriptor.value };
}

function readArrayLength(value, label, maxLength, readSet = null) {
  let isArray;
  try {
    isArray = AEGIS_ARRAY_IS_ARRAY(value);
  } catch (_reflectionError) {
    fail(label, 'reflection_failure', label + ' array identity could not be inspected');
  }
  if (!isArray) fail(label, 'not_array', label + ' must be an array');

  const descriptor = ownDescriptor(value, 'length', label, null, readSet);
  if (!descriptor || !hasOwn(descriptor, 'value')
      || !AEGIS_NUMBER_IS_SAFE_INTEGER(descriptor.value)
      || descriptor.value < 0 || descriptor.value > maxLength) {
    fail(label, 'invalid_length', label + ' must have a bounded own-data length');
  }
  return descriptor.value;
}

function rememberSourcePrototype(readSet, target, prototype, label, recipientId = null) {
  if (readSet == null) return;
  rememberSourceRead(readSet, 'prototype', target, null, null, label, recipientId);
  readSet[readSet.length - 1].prototype = prototype;
}

function sourceDescriptorMatches(actual, expected) {
  if (actual === undefined) actual = null;
  if (expected === undefined) expected = null;
  if (actual === null || expected === null) return actual === expected;
  return actual.configurable === expected.configurable
    && actual.enumerable === expected.enumerable
    && actual.writable === expected.writable
    && actual.get === expected.get
    && actual.set === expected.set
    && AEGIS_OBJECT_IS(actual.value, expected.value);
}

function validateSourceReadSet(readSet) {
  // Proxy descriptor traps can mutate a field already inspected earlier in
  // the same validation sweep. Two forward sweeps catch changes triggered
  // during the original snapshot; a reverse-order confirmation sweep also
  // catches a one-shot mutation triggered by the final field read of sweep 2.
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass === 2;
    for (let step = 0; step < readSet.length; step += 1) {
      const index = reverse ? readSet.length - 1 - step : step;
      const entry = readSet[index];
      let current;
      try {
        current = entry.kind === 'prototype'
          ? AEGIS_GET_PROTOTYPE_OF(entry.target)
          : AEGIS_GET_OWN_PROPERTY_DESCRIPTOR(entry.target, entry.field);
      } catch (_reflectionError) {
        fail('aegisProtections', 'read_set_changed',
          'Aegis recipient source read set could not be revalidated');
      }
      if (entry.kind === 'prototype') {
        if (current !== entry.prototype) {
          fail('aegisProtections', 'read_set_changed',
            'Aegis recipient source prototype changed during enumeration');
        }
      } else if (!sourceDescriptorMatches(current, entry.descriptor)) {
        fail('aegisProtections', 'read_set_changed',
          'Aegis recipient source field changed during enumeration');
      }
    }
  }
}

function appendOwn(array, index, value) {
  AEGIS_DEFINE_PROPERTY(array, AEGIS_STRING(index), {
    value, enumerable: true, writable: true, configurable: true
  });
}

function hasInheritedField(target, field, label, recipientId = null, readSet = null) {
  let prototype;
  try {
    prototype = AEGIS_GET_PROTOTYPE_OF(target);
  } catch (_reflectionError) {
    fail(field, 'reflection_failure',
      label + '.' + field + ' prototype inspection failed', recipientId);
  }
  rememberSourcePrototype(readSet, target, prototype, label, recipientId);
  const visited = new AEGIS_ARRAY();
  while (prototype !== null) {
    if (visited.length >= 64) {
      fail(field, 'prototype_chain_invalid',
        label + '.' + field + ' prototype chain is too deep', recipientId);
    }
    for (let index = 0; index < visited.length; index += 1) {
      if (visited[index] === prototype) {
        fail(field, 'prototype_chain_invalid',
          label + '.' + field + ' prototype chain contains a cycle', recipientId);
      }
    }
    appendOwn(visited, visited.length, prototype);
    const descriptor = ownDescriptor(prototype, field, label, recipientId, readSet);
    if (descriptor) return true;
    const preceding = prototype;
    try {
      prototype = AEGIS_GET_PROTOTYPE_OF(prototype);
    } catch (_reflectionError) {
      fail(field, 'reflection_failure',
        label + '.' + field + ' prototype inspection failed', recipientId);
    }
    rememberSourcePrototype(readSet, preceding, prototype, label, recipientId);
  }
  return false;
}

function primitiveIdentity(value, field, label) {
  if (typeof value === 'string') {
    if (AEGIS_REFLECT_APPLY(AEGIS_STRING_TRIM, value, []).length > 0) return value;
  } else if (typeof value === 'number' && AEGIS_NUMBER_IS_FINITE(value)) {
    return AEGIS_STRING(value);
  } else if (typeof value === 'bigint') {
    return AEGIS_STRING(value);
  }
  fail(field, 'invalid_value',
    label + '.' + field + ' must be a nonempty primitive identity');
}

function sortStrings(values) {
  for (let index = 1; index < values.length; index += 1) {
    const current = values[index];
    let destination = index;
    while (destination > 0 && values[destination - 1] > current) {
      appendOwn(values, destination, values[destination - 1]);
      destination -= 1;
    }
    appendOwn(values, destination, current);
  }
  return values;
}

function joinStrings(values, separator) {
  let result = '';
  for (let index = 0; index < values.length; index += 1) {
    if (index > 0) result += separator;
    result += values[index];
  }
  return result;
}

function compareSets(left, right) {
  if (left.length !== right.length) return left.length - right.length;
  const leftKey = joinStrings(left, '|');
  const rightKey = joinStrings(right, '|');
  // Preserve Array#sort's former UTF-16 code-unit ordering. Locale-sensitive
  // collation makes legal candidate enumeration vary with browser locale.
  if (leftKey < rightKey) return -1;
  if (leftKey > rightKey) return 1;
  return 0;
}

function sortRecipientSets(sets) {
  for (let index = 1; index < sets.length; index += 1) {
    const current = sets[index];
    let destination = index;
    while (destination > 0 && compareSets(sets[destination - 1], current) > 0) {
      appendOwn(sets, destination, sets[destination - 1]);
      destination -= 1;
    }
    appendOwn(sets, destination, current);
  }
  return sets;
}

function aegisRecipientSetKey(ids) {
  const source = ids || [];
  const length = readArrayLength(source, 'Aegis recipient IDs', AEGIS_MAX_KEY_LENGTH);
  const values = new AEGIS_ARRAY();
  for (let index = 0; index < length; index += 1) {
    const descriptor = ownDescriptor(source, AEGIS_STRING(index), 'Aegis recipient IDs');
    if (!descriptor) {
      fail('recipientIds', 'missing_own_data',
        'Aegis recipient IDs must be explicit own data elements');
    }
    if (!hasOwn(descriptor, 'value')) {
      fail('recipientIds', 'accessor', 'Aegis recipient IDs must be own data elements');
    }
    const value = descriptor.value;
    if (value != null && (typeof value === 'object' || typeof value === 'function')) {
      fail('recipientIds', 'invalid_value', 'Aegis recipient IDs must be primitive values');
    }
    appendOwn(values, values.length, AEGIS_STRING(value));
  }
  sortStrings(values);
  return joinStrings(values, '|');
}

function listAegisRecipientSets(roster, actor) {
  const sourceReadSet = new AEGIS_ARRAY();
  const rosterLength = readArrayLength(
    roster, 'Aegis roster', AEGIS_MAX_ROSTER_LENGTH, sourceReadSet
  );
  if (!actor || typeof actor !== 'object' || AEGIS_ARRAY_IS_ARRAY(actor)) {
    throw new AEGIS_TYPE_ERROR('Aegis recipient enumeration requires an explicit actor record');
  }
  const actorId = primitiveIdentity(
    readOwnData(actor, 'id', 'Aegis actor', {}, sourceReadSet).value, 'id', 'Aegis actor'
  );
  const actorSide = primitiveIdentity(
    readOwnData(actor, 'side', 'Aegis actor', {}, sourceReadSet).value, 'side', 'Aegis actor'
  );

  const candidates = new AEGIS_ARRAY();
  for (let index = 0; index < rosterLength; index += 1) {
    const slot = ownDescriptor(roster, AEGIS_STRING(index), 'Aegis roster', null, sourceReadSet);
    if (!slot) {
      fail('roster[' + index + ']', 'missing_own_data',
        'Aegis roster entries must be explicit own data elements');
    }
    if (!hasOwn(slot, 'value')) {
      fail('roster[' + index + ']', 'accessor',
        'Aegis roster entries must be own data elements');
    }
    const unit = slot.value;
    if (!unit || typeof unit !== 'object' || AEGIS_ARRAY_IS_ARRAY(unit)) {
      fail('roster[' + index + ']', 'invalid_record',
        'Aegis roster entries must be combatant records');
    }
    const label = 'Aegis roster[' + index + ']';
    const id = primitiveIdentity(readOwnData(unit, 'id', label, {}, sourceReadSet).value, 'id', label);
    const side = primitiveIdentity(readOwnData(unit, 'side', label, {}, sourceReadSet).value, 'side', label);
    const alive = readOwnData(unit, 'alive', label, { required: false }, sourceReadSet);
    const hp = readOwnData(unit, 'hp', label, { required: false }, sourceReadSet);
    // A roster entry must carry an explicit vacancy disposition. Do not
    // infer "not vacant" from a Proxy-reported prototype: an extensible Proxy
    // can legally report null while its target inherits slotVacant=true.
    const slotVacant = readOwnData(unit, 'slotVacant', label, { recipientId: id }, sourceReadSet);
    if (typeof slotVacant.value !== 'boolean') {
      fail('slotVacant', 'invalid_value', label + '.slotVacant must be boolean', id);
    }
    if (slotVacant.value) continue;

    const ledgerDescriptor = readOwnData(unit, 'aegisProtections', label, { recipientId: id }, sourceReadSet);
    // Snapshot caller-owned links before invoking the canonical Engine
    // validator. No Proxy or mutable page array reaches that downstream
    // consumer after the first descriptor trap.
    const sourceLedgerLength = readArrayLength(
      ledgerDescriptor.value, label + '.aegisProtections', AEGIS_MAX_LEDGER_LENGTH, sourceReadSet
    );
    const ledger = new AEGIS_ARRAY();
    for (let linkIndex = 0; linkIndex < sourceLedgerLength; linkIndex += 1) {
      const linkDescriptor = ownDescriptor(
        ledgerDescriptor.value, AEGIS_STRING(linkIndex), label + '.aegisProtections', id, sourceReadSet
      );
      if (!linkDescriptor || !hasOwn(linkDescriptor, 'value')) {
        fail('aegisProtections', 'invalid_element',
          label + '.aegisProtections[' + linkIndex + '] must be an own data element', id);
      }
      const sourceLink = linkDescriptor.value;
      if (!sourceLink || typeof sourceLink !== 'object' || AEGIS_ARRAY_IS_ARRAY(sourceLink)) {
        fail('aegisProtections', 'invalid_element',
          label + '.aegisProtections[' + linkIndex + '] must be a record', id);
      }
      const link = AEGIS_CREATE(null);
      let field = 'protectorId';
      for (let fieldIndex = 0; fieldIndex < 3; fieldIndex += 1) {
        if (fieldIndex === 1) field = 'actionsRemaining';
        else if (fieldIndex === 2) field = 'sacredOathExtended';
        const value = readOwnData(sourceLink, field,
          label + '.aegisProtections[' + linkIndex + ']', { recipientId: id }, sourceReadSet);
        AEGIS_DEFINE_PROPERTY(link, field, {
          value: value.value, enumerable: true, writable: true, configurable: true
        });
      }
      const source = readOwnData(sourceLink, 'source',
        label + '.aegisProtections[' + linkIndex + ']', { required: false, recipientId: id }, sourceReadSet);
      if (source.present) {
        AEGIS_DEFINE_PROPERTY(link, 'source', {
          value: source.value, enumerable: true, writable: true, configurable: true
        });
      } else if (!isEngineOwnedAegisProtectionLedger(ledgerDescriptor.value)) {
        // Only an exact Engine-owned frozen ledger proves that an omitted
        // optional source field is genuinely absent. Caller link Proxies may
        // lie about their reported prototype.
        fail('source', 'untrusted_missing_own_data',
          label + '.aegisProtections[' + linkIndex + '].source absence is not trusted', id);
      } else if (hasInheritedField(sourceLink, 'source',
        label + '.aegisProtections[' + linkIndex + ']', id, sourceReadSet)) {
        fail('source', 'inherited_property',
          label + '.aegisProtections[' + linkIndex + '].source must not be inherited', id);
      }
      appendOwn(ledger, ledger.length, link);
    }
    const validatorInput = AEGIS_CREATE(null);
    AEGIS_DEFINE_PROPERTY(validatorInput, 'aegisProtections', {
      value: ledger, enumerable: true, writable: true, configurable: true
    });
    validateAegisProtectionState(validatorInput);

    // Recipient eligibility is decision-bearing state, not a display
    // fallback. Unknown, malformed or contradictory life state must remain
    // unresolved instead of being coerced to a dead/zero-HP recipient.
    const isSameSideNonActor = side === actorSide && id !== actorId;
    if (isSameSideNonActor) {
      if (!alive.present || typeof alive.value !== 'boolean') {
        fail('alive', 'invalid_value',
          label + '.alive must be an explicit boolean for Aegis recipient enumeration', id);
      }
      if (!hp.present || typeof hp.value !== 'number'
          || !AEGIS_NUMBER_IS_FINITE(hp.value) || hp.value < 0) {
        fail('hp', 'invalid_value',
          label + '.hp must be an explicit finite nonnegative JSON number for Aegis recipient enumeration', id);
      }
      if (alive.value !== (hp.value > 0)) {
        fail('alive', 'inconsistent_value',
          label + '.alive must agree with its explicit hp value', id);
      }
    }
    if (!isSameSideNonActor || alive.value !== true || hp.value <= 0) continue;

    let available = true;
    const ledgerLength = readArrayLength(ledger, label + '.aegisProtections', AEGIS_MAX_LEDGER_LENGTH);
    for (let linkIndex = 0; linkIndex < ledgerLength; linkIndex += 1) {
      const linkSlot = ownDescriptor(ledger, AEGIS_STRING(linkIndex), label + '.aegisProtections', id);
      if (!linkSlot || !hasOwn(linkSlot, 'value')) {
        fail('aegisProtections', 'invalid_element',
          label + '.aegisProtections[' + linkIndex + '] must be an own data element', id);
      }
      const link = linkSlot.value;
      const remaining = readOwnData(link, 'actionsRemaining',
        label + '.aegisProtections[' + linkIndex + ']', { recipientId: id }).value;
      const protectorId = readOwnData(link, 'protectorId',
        label + '.aegisProtections[' + linkIndex + ']', { recipientId: id }).value;
      if (remaining > 0 && AEGIS_STRING(protectorId) !== actorId) {
        available = false;
        break;
      }
    }
    if (available) appendOwn(candidates, candidates.length, id);
  }

  sortStrings(candidates);
  const sets = new AEGIS_ARRAY();
  for (let index = 0; index < candidates.length; index += 1) {
    const single = new AEGIS_ARRAY();
    appendOwn(single, 0, candidates[index]);
    appendOwn(sets, sets.length, single);
  }
  for (let left = 0; left < candidates.length; left += 1) {
    for (let right = left + 1; right < candidates.length; right += 1) {
      const pair = new AEGIS_ARRAY();
      appendOwn(pair, 0, candidates[left]);
      appendOwn(pair, 1, candidates[right]);
      appendOwn(sets, sets.length, pair);
    }
  }
  const sortedSets = sortRecipientSets(sets);
  // Detached link records are decision inputs, not permission to ignore later
  // caller-owned Proxy changes. Revalidate the original roster, participant,
  // parent ledger, array length/slots and decision-bearing link fields before
  // returning any recipient set. Changed evidence is mapped to unresolved.
  validateSourceReadSet(sourceReadSet);
  return sortedSets;
}

module.exports = Object.freeze({ aegisRecipientSetKey, listAegisRecipientSets });
