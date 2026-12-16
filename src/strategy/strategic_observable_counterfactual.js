
'use strict';

// Research267: root-level actor-observable counterfactual comparison.
// The transition simulator may use a supplied hidden-state completion to
// resolve mechanics, but the candidate set must be identical from the actor's
// observation across every completion. Action selection is based on maximin
// utility over the supplied completion set. Incomplete/synthetic sets can still
// produce exploratory research rankings and utility ranges, but never a
// qualified or live-action recommendation.

const {
  buildActorObservableSelectorInput,
  counterfactualActionExecutionKey,
  hashJson,
  runCounterfactualActionComparison,
  validateActionSet,
  applyR267ScenarioEngineTransitions
} = __require("src/strategy/strategic_counterfactual_runner.js");

function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${label} must be a nonempty string`);
  return value.trim();
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stableValue(value[key])]));
  }
  return value;
}

function stableJson(value) {
  return JSON.stringify(stableValue(value));
}

function validateHiddenStateSet(hiddenStateSet) {
  if (!hiddenStateSet || typeof hiddenStateSet !== 'object' || Array.isArray(hiddenStateSet)) {
    throw new TypeError('hiddenStateSet is required; incomplete is the only safe default');
  }
  const id = requireText(hiddenStateSet.id, 'hiddenStateSet.id');
  const version = requireText(hiddenStateSet.version, 'hiddenStateSet.version');
  if (typeof hiddenStateSet.complete !== 'boolean') {
    throw new TypeError('hiddenStateSet.complete must be an explicit boolean');
  }
  if (hiddenStateSet.complete) {
    requireText(hiddenStateSet.completenessEvidenceRef, 'hiddenStateSet.completenessEvidenceRef');
    if (typeof hiddenStateSet.completenessEvidenceSha256 !== 'string'
        || !/^[0-9a-f]{64}$/i.test(hiddenStateSet.completenessEvidenceSha256)) {
      throw new TypeError('a complete hiddenStateSet requires a 64-character completenessEvidenceSha256');
    }
  }
  return {
    id,
    version,
    complete: hiddenStateSet.complete,
    completenessEvidenceRef: hiddenStateSet.complete ? hiddenStateSet.completenessEvidenceRef : null,
    completenessEvidenceSha256: hiddenStateSet.complete ? hiddenStateSet.completenessEvidenceSha256.toLowerCase() : null
  };
}


const HYPOTHESIS_SCENARIO_SCHEMA = 'veyra.research.mechanics_hypothesis_scenario_set.r267.v1';
const R267_SCENARIO_ENGINE_TRANSITION_SCHEMA = 'veyra.r267.scenario_engine_transition.v1';
const HYPOTHESIS_EVIDENCE_CLASSES = new Set([
  'observed_context',
  'cross_source_inference',
  'historical_inference',
  'simulator_assumption'
]);
const FORBIDDEN_HYPOTHESIS_PATH_SEGMENTS = new Set([
  '__proto__', 'prototype', 'constructor', 'id', 'side', 'class', 'slotVacant',
  'userId', 'accountId', 'matchId', 'turnNo', 'logId'
]);

function hypothesisSlug(value) {
  return String(value).trim().replace(/[^a-zA-Z0-9_.-]+/g, '_').slice(0, 80);
}

function r267JudgmentSealApplierIdsFromBaseline(baselineScenario) {
  if (!baselineScenario || !Array.isArray(baselineScenario.initialState)) {
    throw new TypeError('scenario Engine transitions require a baseline initialState roster');
  }
  const read = (value, field, label, optional = false) => {
    const arrayIndexOrLength = Array.isArray(value)
      && (field === 'length' || /^(0|[1-9][0-9]*)$/.test(field));
    if (!value || typeof value !== 'object'
        || (Array.isArray(value) && !arrayIndexOrLength)) {
      throw new TypeError(label + ' must be an object or a descriptor-addressable array index');
    }
    let descriptor;
    try { descriptor = Object.getOwnPropertyDescriptor(value, field); }
    catch (_) { throw new TypeError(label + '.' + field + ' descriptor is unreadable'); }
    if (!descriptor) {
      if (optional) return undefined;
      throw new TypeError(label + '.' + field + ' must be an own data field');
    }
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      throw new TypeError(label + '.' + field + ' must be own data');
    }
    return descriptor.value;
  };
  const readArray = (value, field, label) => {
    let isArray = false;
    try { isArray = Array.isArray(value); }
    catch (_) { throw new TypeError(label + ' must be a safely inspectable array'); }
    if (!isArray) throw new TypeError(label + ' must be an array');
    let descriptor;
    try { descriptor = Object.getOwnPropertyDescriptor(value, String(field)); }
    catch (_) { throw new TypeError(label + '[' + field + '] descriptor is unreadable'); }
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || (String(field) !== 'length' && descriptor.enumerable !== true)) {
      throw new TypeError(label + '[' + field + '] must be an own enumerable data element');
    }
    return descriptor.value;
  };
  const byId = new Map();
  for (const [index, unit] of baselineScenario.initialState.entries()) {
    const id = read(unit, 'id', 'baseline unit ' + index);
    if (typeof id !== 'string' || !id.trim() || byId.has(id)) {
      throw new TypeError('baseline roster must have unique string actor IDs for scenario Engine transitions');
    }
    byId.set(id, unit);
  }
  const applierIds = new Set();
  for (const [unitIndex, unit] of baselineScenario.initialState.entries()) {
    const effects = read(unit, 'effects', 'baseline unit ' + unitIndex, true);
    if (effects == null) continue;
    const length = readArray(effects, 'length', 'baseline source effects');
    if (!Number.isSafeInteger(length) || length < 0) {
      throw new TypeError('baseline source effects length must be a nonnegative safe integer');
    }
    for (let index = 0; index < length; index += 1) {
      const effect = readArray(effects, String(index), 'baseline effect');
      if (read(effect, 'source', 'baseline effect', true) !== 'Judgment Seal'
          || read(effect, 'key', 'Judgment Seal effect', true) !== 'damage_taken') continue;
      const applierId = read(effect, 'applierId', 'Judgment Seal effect', true);
      const turns = read(effect, 'turns', 'Judgment Seal effect', true);
      if (typeof applierId !== 'string' || !applierId.trim()
          || !Number.isSafeInteger(turns) || turns < 1) {
        throw new TypeError('Judgment Seal scenario transition requires an explicit applier and positive action clock');
      }
      const applier = byId.get(applierId);
      if (!applier || read(applier, 'alive', 'Judgment Seal applier') !== true
          || !Number.isFinite(read(applier, 'hp', 'Judgment Seal applier'))
          || read(applier, 'hp', 'Judgment Seal applier') <= 0) {
        throw new TypeError('Judgment Seal scenario transition requires a living same-roster applier');
      }
      applierIds.add(applierId);
    }
  }
  if (!applierIds.size) throw new TypeError('Judgment Seal scenario transition requires an active source-owned effect');
  return [...applierIds].sort();
}

function normalizeR267ScenarioEngineTransitions(transitions, {
  groupId, optionId, assumption, evidenceClass, evidenceRefs, baselineScenario
} = {}) {
  if (transitions == null) return [];
  if (!Array.isArray(transitions)) {
    throw new TypeError('hypothesis engineTransitions must be an array when supplied');
  }
  if (transitions.length && evidenceClass !== 'simulator_assumption') {
    throw new TypeError('scenario Engine transitions must remain explicitly labelled simulator_assumption');
  }
  const seen = new Set();
  return transitions.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      throw new TypeError('scenario Engine transition ' + index + ' must be an object');
    }
    let descriptors;
    try {
      descriptors = Object.getOwnPropertyDescriptors(row);
    } catch (_) {
      throw new TypeError('scenario Engine transition ' + index + ' descriptors are unreadable');
    }
    const keys = Reflect.ownKeys(descriptors);
    if (keys.length !== 3 || keys.some(key => typeof key !== 'string')
        || !['mechanic', 'schema', 'transition'].every(key =>
          Object.prototype.hasOwnProperty.call(descriptors, key)
          && Object.prototype.hasOwnProperty.call(descriptors[key], 'value'))) {
      throw new TypeError('scenario Engine transition ' + index + ' requires exactly three own data fields');
    }
    const schema = descriptors.schema.value;
    const mechanic = descriptors.mechanic.value;
    const transition = descriptors.transition.value;
    if (schema !== R267_SCENARIO_ENGINE_TRANSITION_SCHEMA
        || mechanic !== 'Judgment Seal'
        || !['preserve_applier_action_clock_after_death', 'expire_on_applier_death'].includes(transition)) {
      throw new TypeError('scenario Engine transition ' + index + ' uses an unsupported mechanic rule');
    }
    const applierIds = r267JudgmentSealApplierIdsFromBaseline(baselineScenario);
    const key = mechanic + ':' + transition;
    if (seen.has(key)) throw new TypeError('scenario Engine transition duplicates ' + key);
    seen.add(key);
    return {
      schema,
      mechanic,
      transition,
      applierIds,
      hypothesisGroupId: groupId,
      hypothesisOptionId: optionId,
      assumption,
      evidenceClass,
      evidenceRefs: evidenceRefs.slice()
    };
  });
}

function snapshotOwnStringDataRecord(record, groupId, optionId, mechanic) {
  let isArray = false;
  let prototype;
  let keys;
  try {
    isArray = Array.isArray(record);
    if (!isArray) prototype = Object.getPrototypeOf(record);
    if (record && typeof record === 'object' && !isArray) keys = Reflect.ownKeys(record);
  } catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect ${mechanic} sourceFieldStates provenance`);
  }
  if (!record || typeof record !== 'object' || isArray
      || (prototype !== Object.prototype && prototype !== null)
      || !keys || keys.length > 128 || keys.some(key => typeof key !== 'string')) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has malformed ${mechanic} sourceFieldStates provenance`);
  }

  const sourceStates = Object.create(null);
  for (const key of keys) {
    let descriptor;
    try { descriptor = Object.getOwnPropertyDescriptor(record, key); }
    catch (_reflectionError) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect ${mechanic} sourceFieldStates field ${key}`);
    }
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || descriptor.enumerable !== true || typeof descriptor.value !== 'string') {
      if (mechanic === 'Frostfire' && key === 'frostfireEffects') {
        throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect accessor-backed or non-enumerable Frostfire provenance for frostfireEffects`);
      }
      throw new TypeError(`hypothesis ${groupId}/${optionId} requires own enumerable string data in ${mechanic} sourceFieldStates for ${key}`);
    }
    sourceStates[key] = descriptor.value;
  }
  try {
    // A Proxy cannot provide a stable clone. Every ordinary own member has
    // already been proven enumerable data, so this rejects Proxy records
    // without invoking a caller accessor.
    structuredClone(record);
  } catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} requires an ordinary cloneable ${mechanic} sourceFieldStates record`);
  }
  return sourceStates;
}

function assertBleedProvenanceDescriptorsSafe(unit, groupId, optionId) {
  const expectedPath = ['bleedStacks', 'bleedTurns'];
  for (const field of expectedPath) {
    const ownDescriptor = ownDescriptorForR267State(unit, field, groupId, optionId);
    if (ownDescriptor && (!Object.prototype.hasOwnProperty.call(ownDescriptor, 'value')
        || !ownDescriptor.enumerable)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect accessor-backed or non-enumerable Bleed state ${field}`);
    }
    if (!ownDescriptor && inheritedDescriptorForR267State(unit, field, groupId, optionId)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot trust inherited Bleed state ${field}`);
    }
  }

  const ledgerDescriptor = ownDescriptorForR267State(unit, 'sourceFieldStates', groupId, optionId);
  if (!ledgerDescriptor) {
    if (inheritedDescriptorForR267State(unit, 'sourceFieldStates', groupId, optionId)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot trust inherited sourceFieldStates provenance for Bleed`);
    }
    return null;
  }
  if (!Object.prototype.hasOwnProperty.call(ledgerDescriptor, 'value')
      || !ledgerDescriptor.enumerable) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect accessor-backed or non-enumerable sourceFieldStates provenance for Bleed`);
  }

  return snapshotOwnStringDataRecord(ledgerDescriptor.value, groupId, optionId, 'Bleed');
}

function validateBleedSourceProvenance(unit, groupId, optionId) {
  const sourceStates = assertBleedProvenanceDescriptorsSafe(unit, groupId, optionId);
  for (const field of ['bleedStacks', 'bleedTurns']) {
    if (ownDescriptorForR267State(unit, field, groupId, optionId)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot overwrite source-present Bleed state ${field}`);
    }
  }
  if (!sourceStates) return;
  for (const field of ['bleedStacks', 'bleedTurns']) {
    if (!Object.prototype.hasOwnProperty.call(sourceStates, field)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} requires own-data absent Bleed provenance for ${field}`);
    }
    if (sourceStates[field] !== 'absent') {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot overwrite source-present Bleed provenance for ${field}`);
    }
  }
}

function applyBleedStatePairPatch(unit, patch, groupId, optionId) {
  if (patch.op !== 'set' || patch.path.length !== 2
      || patch.path[0] !== 'bleedStacks' || patch.path[1] !== 'bleedTurns'
      || !Object.prototype.hasOwnProperty.call(patch, 'value')) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} must set the Bleed pair atomically`);
  }
  validateBleedSourceProvenance(unit, groupId, optionId);

  let isArray = false;
  let prototype;
  let keys;
  try {
    isArray = Array.isArray(patch.value);
    if (!isArray) prototype = Object.getPrototypeOf(patch.value);
    if (patch.value && typeof patch.value === 'object' && !isArray) keys = Reflect.ownKeys(patch.value);
  } catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has unreadable Bleed state descriptors`);
  }
  if (!patch.value || typeof patch.value !== 'object' || isArray
      || (prototype !== Object.prototype && prototype !== null)
      || !keys || keys.length !== 2 || keys.some(key => typeof key !== 'string')) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} requires exactly two own-data Bleed fields`);
  }
  keys.sort();
  if (keys[0] !== 'bleedStacks' || keys[1] !== 'bleedTurns') {
    throw new TypeError(`hypothesis ${groupId}/${optionId} requires exactly two own-data Bleed fields`);
  }

  const valueByField = Object.create(null);
  for (const field of keys) {
    let descriptor;
    try { descriptor = Object.getOwnPropertyDescriptor(patch.value, field); }
    catch (_reflectionError) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} has unreadable Bleed state descriptor for ${field}`);
    }
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || descriptor.enumerable !== true) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} requires own enumerable data for Bleed field ${field}`);
    }
    valueByField[field] = descriptor.value;
  }
  try {
    // Proxy values are not stable snapshots. Descriptors above have already
    // ruled out ordinary accessors before the cloneability check.
    structuredClone(patch.value);
  } catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} requires an ordinary cloneable Bleed state pair`);
  }

  const stacks = valueByField.bleedStacks;
  const turns = valueByField.bleedTurns;
  if (!Number.isSafeInteger(stacks) || stacks < 0 || stacks > 3
      || !Number.isSafeInteger(turns) || turns < 0 || turns > 20
      || !((stacks === 0 && turns === 0) || (stacks > 0 && turns > 0))) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has an incoherent Bleed state pair`);
  }
  Object.defineProperties(unit, {
    bleedStacks: { configurable: true, enumerable: true, writable: true, value: stacks },
    bleedTurns: { configurable: true, enumerable: true, writable: true, value: turns }
  });
}

function ownDescriptorForR267State(target, field, groupId, optionId) {
  try { return Object.getOwnPropertyDescriptor(target, field); }
  catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has unreadable mechanics-state descriptors for ${field}`);
  }
}

function ownDescriptorForBurnProvenance(target, field, groupId, optionId) {
  try { return ownDescriptorForR267State(target, field, groupId, optionId); }
  catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has unreadable Burn provenance descriptors for ${field}`);
  }
}

function indexR267PrecloneRosterByOwnEnumerableId(baselineScenario, groupId, optionId) {
  let rosterIsArray = false;
  try {
    rosterIsArray = Array.isArray(baselineScenario?.initialState);
  } catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect the roster before cloning`);
  }
  if (!rosterIsArray) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} requires an array roster before cloning`);
  }

  const roster = baselineScenario.initialState;
  let lengthDescriptor;
  try {
    lengthDescriptor = Object.getOwnPropertyDescriptor(roster, 'length');
  } catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect the roster length before cloning`);
  }
  const length = lengthDescriptor?.value;
  if (!lengthDescriptor
      || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
      || !Number.isSafeInteger(length) || length < 1 || length > 10) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} requires an own-data roster length from 1 through 10 before cloning`);
  }

  const unitsById = new Map();
  for (let index = 0; index < length; index += 1) {
    let elementDescriptor;
    try {
      elementDescriptor = Object.getOwnPropertyDescriptor(roster, String(index));
    } catch (_reflectionError) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect roster element ${index} before cloning`);
    }
    if (!elementDescriptor
        || !Object.prototype.hasOwnProperty.call(elementDescriptor, 'value')
        || elementDescriptor.enumerable !== true) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} requires own enumerable data roster elements before cloning`);
    }
    const unit = elementDescriptor.value;
    let unitIsArray = false;
    try {
      unitIsArray = Array.isArray(unit);
    } catch (_reflectionError) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect roster unit ${index} before cloning`);
    }
    if (!unit || typeof unit !== 'object' || unitIsArray) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} requires each roster unit to expose an own enumerable data id before cloning`);
    }

    const idDescriptor = ownDescriptorForBurnProvenance(unit, 'id', groupId, optionId);
    if (!idDescriptor
        || !Object.prototype.hasOwnProperty.call(idDescriptor, 'value')
        || idDescriptor.enumerable !== true) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} requires each roster unit to expose an own enumerable data id before cloning`);
    }
    const unitId = idDescriptor.value;
    if (typeof unitId !== 'string' || !unitId.trim()) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} requires each roster unit id to be a nonempty primitive string before cloning`);
    }
    if (unitsById.has(unitId)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} requires unique own enumerable data id values before cloning`);
    }
    unitsById.set(unitId, unit);
  }
  return unitsById;
}

function inheritedDescriptorForR267State(target, field, groupId, optionId) {
  let prototype;
  try { prototype = Object.getPrototypeOf(target); }
  catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has unreadable inherited mechanics state for ${field}`);
  }
  const seen = new Set();
  let depth = 0;
  while (prototype !== null) {
    if (seen.has(prototype) || depth >= 64) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} has cyclic or excessively deep inherited mechanics state for ${field}`);
    }
    seen.add(prototype);
    depth += 1;
    let descriptor;
    try { descriptor = Object.getOwnPropertyDescriptor(prototype, field); }
    catch (_reflectionError) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} has unreadable inherited mechanics state for ${field}`);
    }
    if (descriptor) return descriptor;
    try { prototype = Object.getPrototypeOf(prototype); }
    catch (_reflectionError) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} has unreadable inherited mechanics state for ${field}`);
    }
  }
  return null;
}

function inheritedDescriptorForBurnProvenance(target, field, groupId, optionId) {
  try { return inheritedDescriptorForR267State(target, field, groupId, optionId); }
  catch (error) {
    const message = String(error?.message || '');
    const detail = message.includes('cyclic or excessively deep')
      ? `cyclic or excessively deep inherited Burn provenance for ${field}`
      : `unreadable inherited Burn provenance for ${field}`;
    throw new TypeError(`hypothesis ${groupId}/${optionId} has ${detail}`);
  }
}

function assertBurnProvenanceDescriptorsSafe(unit, groupId, optionId) {
  const expectedPath = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
  for (const field of expectedPath) {
    const ownDescriptor = ownDescriptorForBurnProvenance(unit, field, groupId, optionId);
    if (ownDescriptor && (!Object.prototype.hasOwnProperty.call(ownDescriptor, 'value')
        || !ownDescriptor.enumerable)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect accessor-backed or non-enumerable Burn state ${field}`);
    }
    if (!ownDescriptor && inheritedDescriptorForBurnProvenance(unit, field, groupId, optionId)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot trust inherited Burn state ${field}`);
    }
  }

  const sourceStatesDescriptor = ownDescriptorForBurnProvenance(unit, 'sourceFieldStates', groupId, optionId);
  if (!sourceStatesDescriptor) {
    if (inheritedDescriptorForBurnProvenance(unit, 'sourceFieldStates', groupId, optionId)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot trust inherited sourceFieldStates provenance`);
    }
    return;
  }
  if (!Object.prototype.hasOwnProperty.call(sourceStatesDescriptor, 'value')
      || !sourceStatesDescriptor.enumerable) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect accessor-backed or non-enumerable sourceFieldStates provenance`);
  }
  const sourceFieldStates = sourceStatesDescriptor.value;
  if (!sourceFieldStates || typeof sourceFieldStates !== 'object' || Array.isArray(sourceFieldStates)) {
    return; // The semantic validator below rejects malformed own-data ledgers.
  }
  for (const field of expectedPath) {
    const descriptor = ownDescriptorForBurnProvenance(sourceFieldStates, field, groupId, optionId);
    if (descriptor && (!Object.prototype.hasOwnProperty.call(descriptor, 'value') || !descriptor.enumerable)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect accessor-backed or non-enumerable Burn provenance for ${field}`);
    }
    if (!descriptor && inheritedDescriptorForBurnProvenance(sourceFieldStates, field, groupId, optionId)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot trust inherited Burn provenance for ${field}`);
    }
  }
}

function ownDescriptorForFrostfireProvenance(target, field, groupId, optionId) {
  try {
    return ownDescriptorForBurnProvenance(target, field, groupId, optionId);
  } catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has unreadable Frostfire provenance descriptors for ${field}`);
  }
}

function inheritedDescriptorForFrostfireProvenance(target, field, groupId, optionId) {
  try {
    return inheritedDescriptorForBurnProvenance(target, field, groupId, optionId);
  } catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has unreadable or unbounded inherited Frostfire provenance for ${field}`);
  }
}

function assertFrostfireProvenanceDescriptorsSafe(unit, groupId, optionId) {
  const ownEffect = ownDescriptorForFrostfireProvenance(unit, 'frostfireEffects', groupId, optionId);
  if (ownEffect) {
    if (!Object.prototype.hasOwnProperty.call(ownEffect, 'value') || !ownEffect.enumerable) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect accessor-backed or non-enumerable Frostfire state`);
    }
    throw new TypeError(`hypothesis ${groupId}/${optionId} cannot overwrite source-present Frostfire state`);
  }
  if (inheritedDescriptorForFrostfireProvenance(unit, 'frostfireEffects', groupId, optionId)) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} cannot trust inherited Frostfire state`);
  }

  const ledgerDescriptor = ownDescriptorForFrostfireProvenance(unit, 'sourceFieldStates', groupId, optionId);
  if (!ledgerDescriptor) {
    if (inheritedDescriptorForFrostfireProvenance(unit, 'sourceFieldStates', groupId, optionId)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot trust inherited Frostfire sourceFieldStates provenance`);
    }
    return; // A synthetic baseline with no source ledger may explore a conditional hypothesis.
  }
  if (!Object.prototype.hasOwnProperty.call(ledgerDescriptor, 'value') || !ledgerDescriptor.enumerable) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} cannot inspect accessor-backed or non-enumerable Frostfire sourceFieldStates`);
  }
  const ledger = ledgerDescriptor.value;
  const sourceStates = snapshotOwnStringDataRecord(ledger, groupId, optionId, 'Frostfire');
  if (!Object.prototype.hasOwnProperty.call(sourceStates, 'frostfireEffects')) {
    if (inheritedDescriptorForFrostfireProvenance(ledger, 'frostfireEffects', groupId, optionId)) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot trust inherited Frostfire provenance for frostfireEffects`);
    }
    throw new TypeError(`hypothesis ${groupId}/${optionId} requires own-data absent Frostfire provenance for frostfireEffects`);
  }
  if (sourceStates.frostfireEffects !== 'absent') {
    throw new TypeError(`hypothesis ${groupId}/${optionId} requires explicit absent Frostfire provenance`);
  }
}

function validateBurnSourceProvenance(unit, groupId, optionId) {
  assertBurnProvenanceDescriptorsSafe(unit, groupId, optionId);
  const expectedPath = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
  for (const field of expectedPath) {
    const ownDescriptor = ownDescriptorForBurnProvenance(unit, field, groupId, optionId);
    if (ownDescriptor) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot overwrite source-present Burn state ${field}`);
    }
  }

  const sourceStatesDescriptor = ownDescriptorForBurnProvenance(unit, 'sourceFieldStates', groupId, optionId);
  if (!sourceStatesDescriptor) {
    // A synthetic baseline without any source-field ledger remains an explicit
    // unobserved starting point. Once a ledger exists, missing Burn entries are
    // unknown, not proof that the corresponding source fields were absent.
    return;
  }
  const sourceFieldStates = sourceStatesDescriptor.value;
  if (!sourceFieldStates || typeof sourceFieldStates !== 'object' || Array.isArray(sourceFieldStates)) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has malformed source-field provenance`);
  }

  for (const field of expectedPath) {
    const descriptor = ownDescriptorForBurnProvenance(sourceFieldStates, field, groupId, optionId);
    if (!descriptor) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} requires own-data absent provenance for ${field}`);
    }
    if (descriptor.value !== 'absent') {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot overwrite source-present Burn provenance for ${field}`);
    }
  }
}

function applyBurnStateTuplePatch(unit, patch, groupId, optionId) {
  const expectedPath = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
  if (patch.op !== 'set' || patch.path.length !== expectedPath.length
      || expectedPath.some((field, index) => patch.path[index] !== field)
      || !Object.prototype.hasOwnProperty.call(patch, 'value')) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} must set the Burn clock and both penalty latches atomically`);
  }
  validateBurnSourceProvenance(unit, groupId, optionId);

  let valueDescriptors;
  let isArray;
  try {
    isArray = Array.isArray(patch.value);
    if (patch.value && typeof patch.value === 'object' && !isArray) {
      valueDescriptors = Object.getOwnPropertyDescriptors(patch.value);
    }
  } catch (_reflectionError) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has unreadable Burn state descriptors`);
  }
  if (!patch.value || typeof patch.value !== 'object' || isArray || !valueDescriptors) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} requires an own-data Burn state tuple`);
  }
  const keys = Reflect.ownKeys(valueDescriptors);
  if (keys.length !== expectedPath.length || keys.some(key =>
    typeof key !== 'string' || !expectedPath.includes(key))) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} requires exactly three own Burn state fields`);
  }
  for (const field of expectedPath) {
    if (!Object.prototype.hasOwnProperty.call(valueDescriptors[field], 'value')) {
      throw new TypeError(`hypothesis ${groupId}/${optionId} requires own data for Burn field ${field}`);
    }
  }
  const turns = valueDescriptors.burnTurns.value;
  const penaltyActive = valueDescriptors.burnDamagePenaltyActive.value;
  const actionPending = valueDescriptors.burnActionPending.value;
  if (!Number.isSafeInteger(turns) || turns < 0
      || typeof penaltyActive !== 'boolean' || typeof actionPending !== 'boolean'
      || (turns === 0 && penaltyActive)
      || (actionPending && turns > 0 && (turns !== 1 || penaltyActive !== true))) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} has an incoherent Burn state tuple`);
  }
  Object.defineProperties(unit, {
    burnTurns: { configurable: true, enumerable: true, writable: true, value: turns },
    burnDamagePenaltyActive: { configurable: true, enumerable: true, writable: true, value: penaltyActive },
    burnActionPending: { configurable: true, enumerable: true, writable: true, value: actionPending }
  });
}

function applyFrostfireStatePatch(unit, patch, groupId, optionId) {
  if (patch.op !== 'set' || patch.path.length !== 1 || patch.path[0] !== 'frostfireEffects' || !Object.hasOwn(patch, 'value')) {
    throw new TypeError('Frostfire hypothesis must set the complete effect record');
  }
  assertFrostfireProvenanceDescriptorsSafe(unit, groupId, optionId);
  let isArray, length, slot;
  try { isArray = Array.isArray(patch.value); if (isArray) { length = Object.getOwnPropertyDescriptor(patch.value, 'length'); slot = Object.getOwnPropertyDescriptor(patch.value, '0'); } }
  catch (_error) { throw new TypeError('Frostfire effect array descriptors are unreadable'); }
  if (!isArray || !length || length.value !== 1 || !slot || !Object.hasOwn(slot, 'value')) throw new TypeError('Frostfire patch requires exactly one own-data record');
  const row = slot.value;
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw new TypeError('Frostfire record is malformed');
  const descriptors = Object.getOwnPropertyDescriptors(row);
  const expected = ['remainingDamage','totalDamage','turns','turnsRemaining'];
  const keys = Reflect.ownKeys(descriptors);
  if (keys.length !== 4 || keys.some(key => typeof key !== 'string' || !expected.includes(key)) || expected.some(key => !Object.hasOwn(descriptors[key], 'value'))) throw new TypeError('Frostfire record must contain exactly four own-data fields');
  const v = Object.fromEntries(expected.map(key => [key, descriptors[key].value]));
  if (!Number.isSafeInteger(v.remainingDamage) || v.remainingDamage <= 0 || v.totalDamage !== v.remainingDamage || v.turns !== 2 || v.turnsRemaining !== 2) throw new TypeError('Frostfire hypothesis must represent a fresh positive two-turn application');
  Object.defineProperty(unit, 'frostfireEffects', {configurable:true,enumerable:true,writable:true,value:[{remainingDamage:v.remainingDamage,totalDamage:v.totalDamage,turns:2,turnsRemaining:2}]});
}

function applyHypothesisStatePatch(initialState, patch, groupId, optionId) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)
      || typeof patch.unitId !== 'string' || !patch.unitId.trim()
      || !Array.isArray(patch.path) || patch.path.length === 0
      || patch.path.some(segment => typeof segment !== 'string' || !segment.trim()
        || FORBIDDEN_HYPOTHESIS_PATH_SEGMENTS.has(segment))
      || !['set', 'delete'].includes(patch.op)) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} contains a malformed state patch`);
  }
  const units = initialState.filter(unit => String(unit?.id ?? '') === patch.unitId);
  if (units.length !== 1) {
    throw new RangeError(`hypothesis ${groupId}/${optionId} references a missing or duplicate context unit`);
  }
  const burnStateFields = ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'];
  if (patch.path.some(field => burnStateFields.includes(field))) {
    if (patch.path.length === burnStateFields.length
        && burnStateFields.every((field, index) => patch.path[index] === field)
        && patch.op === 'set') {
      applyBurnStateTuplePatch(units[0], patch, groupId, optionId);
      return;
    }
    throw new TypeError(`hypothesis ${groupId}/${optionId} may only set the Burn clock and both penalty latches together`);
  }
  if (patch.path.includes('frostfireEffects')) {
    if (patch.path.length === 1 && patch.path[0] === 'frostfireEffects' && patch.op === 'set') {
      applyFrostfireStatePatch(units[0], patch, groupId, optionId);
      return;
    }
    throw new TypeError(`hypothesis ${groupId}/${optionId} may only set the complete top-level Frostfire effect record`);
  }
  if (patch.path.some(field => field === 'bleedStacks' || field === 'bleedTurns')) {
    if (patch.path.length === 2 && patch.path[0] === 'bleedStacks'
        && patch.path[1] === 'bleedTurns' && patch.op === 'set') {
      applyBleedStatePairPatch(units[0], patch, groupId, optionId);
      return;
    }
    throw new TypeError(`hypothesis ${groupId}/${optionId} may only set the top-level Bleed pair together`);
  }
  let parent = units[0];
  for (const segment of patch.path.slice(0, -1)) {
    const descriptor = Object.getOwnPropertyDescriptor(parent, segment);
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, 'value')
        || !descriptor.value || typeof descriptor.value !== 'object') {
      throw new TypeError(`hypothesis ${groupId}/${optionId} cannot traverse missing/accessor state at ${segment}`);
    }
    parent = descriptor.value;
  }
  const leaf = patch.path[patch.path.length - 1];
  const existing = Object.getOwnPropertyDescriptor(parent, leaf);
  if (existing && !Object.prototype.hasOwnProperty.call(existing, 'value')) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} cannot overwrite accessor state at ${leaf}`);
  }
  if (patch.op === 'delete') {
    if (existing) delete parent[leaf];
    return;
  }
  if (!Object.prototype.hasOwnProperty.call(patch, 'value')) {
    throw new TypeError(`hypothesis ${groupId}/${optionId} set patch requires an explicit value`);
  }
  Object.defineProperty(parent, leaf, {
    configurable: true, enumerable: true, writable: true, value: structuredClone(patch.value)
  });
}

function assertR267SpecialStatePatchPath(patch, groupId, optionId) {
  const path = Array.isArray(patch?.path) ? patch.path : null;
  if (!path) return;
  const specialPaths = [
    { fields: ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'], label: 'Burn state tuple' },
    { fields: ['bleedStacks', 'bleedTurns'], label: 'Bleed state pair' },
    { fields: ['frostfireEffects'], label: 'Frostfire effect record' }
  ];
  for (const rule of specialPaths) {
    if (!path.some(segment => rule.fields.includes(segment))) continue;
    const exactPath = path.length === rule.fields.length
      && rule.fields.every((field, index) => path[index] === field);
    if (!exactPath || patch.op !== 'set') {
      throw new TypeError(`hypothesis ${groupId}/${optionId} may only patch the exact atomic top-level ${rule.label}`);
    }
  }
}

function buildHypothesisCompletionSetR267({
  hypothesisSetId,
  baselineScenario,
  hypothesisGroups,
  maxScenarioCount = 64,
  completenessEvidence = null
} = {}) {
  const id = requireText(hypothesisSetId, 'hypothesisSetId');
  if (!baselineScenario || typeof baselineScenario !== 'object' || Array.isArray(baselineScenario)
      || !Array.isArray(baselineScenario.initialState) || baselineScenario.initialState.length === 0) {
    throw new TypeError('baselineScenario must carry the observed initialState roster');
  }
  if (!Array.isArray(hypothesisGroups)) {
    throw new TypeError('hypothesisGroups must be an array; an empty/incomplete set is valid');
  }
  if (!Number.isSafeInteger(maxScenarioCount) || maxScenarioCount < 2 || maxScenarioCount > 512) {
    throw new RangeError('maxScenarioCount must be an integer from 2 through 512');
  }

  const groupRows = [];
  const unmodeledGroups = [];
  const sortedGroups = hypothesisGroups.slice().sort((a, b) =>
    String(a?.id ?? '').localeCompare(String(b?.id ?? '')));
  const seenGroupIds = new Set();
  for (const [index, group] of sortedGroups.entries()) {
    const groupId = typeof group?.id === 'string' ? group.id.trim() : '';
    const groupRationale = typeof group?.rationale === 'string' ? group.rationale.trim() : '';
    const groupEvidenceRefs = Array.isArray(group?.evidenceRefs) ? group.evidenceRefs : [];
    if (!groupId || seenGroupIds.has(groupId) || !Array.isArray(group.options)
        || !groupRationale || groupEvidenceRefs.length === 0
        || !groupEvidenceRefs.every(ref => typeof ref === 'string' && ref.trim())) {
      unmodeledGroups.push({
        groupId: groupId || `unidentified_${index}`,
        disposition: 'not_modeled_invalid_group_or_missing_context',
        rationalePresent: Boolean(groupRationale),
        evidenceRefCount: groupEvidenceRefs.length
      });
      continue;
    }
    seenGroupIds.add(groupId);
    const options = group.options.slice().sort((a, b) =>
      String(a?.id ?? '').localeCompare(String(b?.id ?? '')));
    const validOptions = [];
    const rejectedOptions = [];
    const optionIds = new Set();
    for (const [optionIndex, option] of options.entries()) {
      const optionId = typeof option?.id === 'string' ? option.id.trim() : '';
      const assumption = typeof option?.assumption === 'string' ? option.assumption.trim() : '';
      const evidenceClass = option?.evidenceClass || group.evidenceClass || 'simulator_assumption';
      const patches = option?.patches;
      const evidenceRefs = Array.isArray(option?.evidenceRefs) ? option.evidenceRefs
        : (Array.isArray(group.evidenceRefs) ? group.evidenceRefs : []);
      if (!optionId || optionIds.has(optionId) || !assumption
          || !HYPOTHESIS_EVIDENCE_CLASSES.has(evidenceClass)
          || !Array.isArray(patches) || evidenceRefs.length === 0
          || !evidenceRefs.every(ref => typeof ref === 'string' && ref.trim())) {
        rejectedOptions.push({
          optionId: optionId || `unidentified_${optionIndex}`,
          disposition: 'not_modeled_invalid_option'
        });
        continue;
      }
      let engineTransitions;
      try {
        engineTransitions = normalizeR267ScenarioEngineTransitions(option?.engineTransitions, {
          groupId,
          optionId,
          assumption,
          evidenceClass,
          evidenceRefs: evidenceRefs.map(ref => ref.trim()).sort(),
          baselineScenario
        });
      } catch (error) {
        rejectedOptions.push({
          optionId,
          disposition: 'not_modeled_invalid_engine_transition',
          reason: String(error.message || error).slice(0, 220)
        });
        continue;
      }
      optionIds.add(optionId);
      validOptions.push({
        id: optionId,
        assumption,
        evidenceClass,
        evidenceRefs: evidenceRefs.map(ref => ref.trim()).sort(),
        confidenceBand: ['low', 'medium', 'high'].includes(option?.confidenceBand)
          ? option.confidenceBand : 'unrated',
        patches,
        engineTransitions
      });
    }
    if (!validOptions.length) {
      unmodeledGroups.push({
        groupId,
        disposition: 'not_modeled_no_valid_options',
        rejectedOptions
      });
      continue;
    }
    groupRows.push({
      id: groupId,
      rationale: groupRationale,
      options: validOptions,
      rejectedOptions
    });
  }

  let theoreticalScenarioCount = groupRows.length ? 1 : 0;
  for (const group of groupRows) theoreticalScenarioCount *= group.options.length;
  const combinations = groupRows.length ? [[]] : [];
  for (const group of groupRows) {
    const next = [];
    for (const prefix of combinations) {
      for (const option of group.options) {
        if (next.length >= maxScenarioCount) break;
        next.push([...prefix, { group, option }]);
      }
      if (next.length >= maxScenarioCount) break;
    }
    combinations.splice(0, combinations.length, ...next);
  }

  // Validate descriptor shape on the original baseline before structuredClone:
  // cloning an enumerable getter would execute it and erase the accessor
  // provenance that the Burn patch guard must reject.
  const burnPatchTargets = new Map();
  const bleedPatchTargets = new Map();
  const frostfirePatchTargets = new Map();
  for (const group of groupRows) {
    for (const option of group.options) {
      for (const patch of option.patches) {
        const path = Array.isArray(patch?.path) ? patch.path : null;
        const touchesBurnState = path
          && path.some(field => ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'].includes(field));
        const touchesBleedState = path
          && path.some(field => field === 'bleedStacks' || field === 'bleedTurns');
        const touchesFrostfireState = path && path.includes('frostfireEffects');
        if (!touchesBurnState && !touchesBleedState && !touchesFrostfireState) continue;
        if (typeof patch.unitId !== 'string' || !patch.unitId.trim()) {
          throw new TypeError(`hypothesis ${group.id}/${option.id} requires a nonempty primitive target unitId before cloning`);
        }
        if (touchesBurnState && !burnPatchTargets.has(patch.unitId)) {
          burnPatchTargets.set(patch.unitId, { groupId: group.id, optionId: option.id });
        }
        if (touchesBleedState && !bleedPatchTargets.has(patch.unitId)) {
          bleedPatchTargets.set(patch.unitId, { groupId: group.id, optionId: option.id });
        }
        if (touchesFrostfireState && !frostfirePatchTargets.has(patch.unitId)) {
          frostfirePatchTargets.set(patch.unitId, { groupId: group.id, optionId: option.id });
        }
      }
    }
  }

  const precloneTargets = new Map([...burnPatchTargets, ...bleedPatchTargets, ...frostfirePatchTargets]);
  if (precloneTargets.size > 0) {
    const provenanceContext = precloneTargets.values().next().value;
    const unitsById = indexR267PrecloneRosterByOwnEnumerableId(
      baselineScenario, provenanceContext.groupId, provenanceContext.optionId);
    for (const [unitId, targetContext] of burnPatchTargets) {
      const target = unitsById.get(unitId);
      if (!target) {
        throw new TypeError(`hypothesis ${targetContext.groupId}/${targetContext.optionId} references a missing Burn target with an own enumerable data id`);
      }
      assertBurnProvenanceDescriptorsSafe(
        target, targetContext.groupId, targetContext.optionId);
    }
    for (const [unitId, targetContext] of bleedPatchTargets) {
      const target = unitsById.get(unitId);
      if (!target) {
        throw new TypeError(`hypothesis ${targetContext.groupId}/${targetContext.optionId} references a missing Bleed target with an own enumerable data id`);
      }
      assertBleedProvenanceDescriptorsSafe(
        target, targetContext.groupId, targetContext.optionId);
    }
    for (const [unitId, targetContext] of frostfirePatchTargets) {
      const target = unitsById.get(unitId);
      if (!target) {
        throw new TypeError(`hypothesis ${targetContext.groupId}/${targetContext.optionId} references a missing Frostfire target with an own enumerable data id`);
      }
      assertFrostfireProvenanceDescriptorsSafe(
        target, targetContext.groupId, targetContext.optionId);
    }
  }

  const scenarios = [];
  const rejectedCombinations = [];
  for (const combination of combinations) {
    const patchPaths = new Set();
    const trace = [];
    try {
      for (const item of combination) {
        for (const patch of item.option.patches) {
          assertR267SpecialStatePatchPath(patch, item.group.id, item.option.id);
        }
      }
      const scenario = structuredClone(baselineScenario);
      for (const item of combination) {
        const pathKeys = item.option.patches.map(patch =>
          `${patch.unitId}:${(patch.path || []).join('.')}`);
        for (const key of pathKeys) {
          if (patchPaths.has(key)) throw new Error(`overlapping hypotheses patch the same state path: ${key}`);
          patchPaths.add(key);
        }
        for (const patch of item.option.patches) {
          applyHypothesisStatePatch(scenario.initialState, patch, item.group.id, item.option.id);
        }
        trace.push({
          groupId: item.group.id,
          optionId: item.option.id,
          assumption: item.option.assumption,
          evidenceClass: item.option.evidenceClass,
          evidenceRefs: item.option.evidenceRefs,
          confidenceBand: item.option.confidenceBand,
          rationale: item.group.rationale,
          engineTransitions: structuredClone(item.option.engineTransitions || [])
        });
      }
      const scenarioEngineTransitions = trace.flatMap(row => row.engineTransitions || []);
      const suffix = trace.map(row => `${hypothesisSlug(row.groupId)}=${hypothesisSlug(row.optionId)}`).join('__')
        || 'baseline_observation_only';
      const transitionSuffix = scenarioEngineTransitions.length
        ? '__engine_' + hashJson(scenarioEngineTransitions).slice(0, 12) : '';
      scenario.sourceScenarioId = scenario.scenarioId;
      scenario.scenarioId = `${scenario.scenarioId}::hypothesis::${suffix}${transitionSuffix}`;
      scenario.syntheticOnly = baselineScenario.syntheticOnly === true;
      scenario.hypothesisOnly = true;
      scenario.hypothesisTrace = trace;
      scenario.engineTransitions = scenarioEngineTransitions;
      scenarios.push(scenario);
    } catch (error) {
      rejectedCombinations.push({
        hypothesisIds: trace.map(row => `${row.groupId}=${row.optionId}`),
        disposition: 'not_modeled_patch_conflict_or_invalid_path',
        reason: String(error.message || error).slice(0, 280)
      });
    }
  }

  const requestedComplete = completenessEvidence?.complete === true
    && typeof completenessEvidence.evidenceRef === 'string' && completenessEvidence.evidenceRef.trim()
    && typeof completenessEvidence.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(completenessEvidence.sha256);
  const truncated = theoreticalScenarioCount > maxScenarioCount;
  const rejectedOptionCount = groupRows.reduce((count, group) => count + group.rejectedOptions.length, 0);
  const complete = Boolean(requestedComplete && !truncated
    && unmodeledGroups.length === 0 && rejectedOptionCount === 0
    && rejectedCombinations.length === 0
    && scenarios.length === theoreticalScenarioCount);
  const hiddenStateSet = {
    id,
    version: HYPOTHESIS_SCENARIO_SCHEMA,
    complete,
    completenessEvidenceRef: complete ? completenessEvidence.evidenceRef.trim() : null,
    completenessEvidenceSha256: complete ? completenessEvidence.sha256.toLowerCase() : null
  };
  return {
    schema: HYPOTHESIS_SCENARIO_SCHEMA,
    hypothesisSetId: id,
    hiddenStateSet,
    scenarios,
    coverage: {
      declaredGroupCount: hypothesisGroups.length,
      modeledGroupCount: groupRows.length,
      unmodeledGroups,
      rejectedOptionCount,
      theoreticalScenarioCount,
      generatedScenarioCount: scenarios.length,
      maxScenarioCount,
      truncated,
      rejectedCombinations,
      complete,
      probabilitiesAssigned: false
    },
    limitations: [
      'Every generated scenario is a hypothesis-only cloned state completion; no source row is changed.',
      'An option is a scenario assumption or inference, not an observed field unless its evidence class explicitly says observed_context.',
      'Scenario count/frequency is not a probability or confidence estimate.',
      'Incomplete or truncated hypothesis sets still produce exploratory comparisons but cannot establish exhaustive robustness or live legality.'
    ]
  };
}

/**
 * Score the exact current-viewer legal-action set in each live hypothesis world.
 * The callback supplies the maintained policy scorer; this layer verifies that
 * every world returned scores every same action and publishes only bounded
 * score/rank ranges, never scenario state or hidden branch traces.
 */
function scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet,
  legalActions,
  scoreScenario
} = {}) {
  if (!hypothesisSet || !Array.isArray(hypothesisSet.scenarios)
      || hypothesisSet.scenarios.length < 2) {
    throw new TypeError('hypothesisSet must contain at least two live decision worlds');
  }
  if (!Array.isArray(legalActions) || legalActions.length === 0) {
    throw new TypeError('legalActions must be the nonempty current-viewer candidate set');
  }
  if (typeof scoreScenario !== 'function') throw new TypeError('scoreScenario must be the maintained policy scorer');
  const hiddenStateSet = validateHiddenStateSet(hypothesisSet.hiddenStateSet);
  const scenarios = hypothesisSet.scenarios;
  validateOneDecisionSet(scenarios);
  const candidateKeys = legalActions.map(counterfactualActionExecutionKey);
  if (candidateKeys.some(key => typeof key !== 'string' || !key)
      || new Set(candidateKeys).size !== candidateKeys.length) {
    throw new TypeError('live legalActions must have unique stable execution identities');
  }
  const candidateByKey = new Map(candidateKeys.map((key, index) => [key, {
    handle: 'candidate:' + index,
    action: legalActions[index],
    inputOrder: index
  }]));
  const outcomeUnresolvedByKey = new Map();
  legalActions.forEach((action, index) => {
    const outcomeStatus = action?.outcomeStatus;
    if (outcomeStatus == null) return;
    if (outcomeStatus !== 'unresolved') {
      throw new TypeError('legal action has an unsupported outcome status');
    }
    const inputs = action.outcomeUnresolvedInputs;
    if (typeof action.outcomeReasonCode !== 'string' || !action.outcomeReasonCode.trim()
        || !Array.isArray(inputs) || inputs.length === 0
        || inputs.some(value => typeof value !== 'string' || !value.trim())
        || new Set(inputs).size !== inputs.length
        || typeof action.outcomeEvidence !== 'string' || !action.outcomeEvidence.trim()) {
      throw new TypeError('legal action has malformed unresolved-outcome metadata');
    }
    outcomeUnresolvedByKey.set(candidateKeys[index], {
      reasonCode: action.outcomeReasonCode,
      unresolvedInputs: inputs.slice(),
      evidence: action.outcomeEvidence
    });
  });
  const scoreableCandidateKeys = candidateKeys.filter(key => !outcomeUnresolvedByKey.has(key));
  const scoreableActions = scoreableCandidateKeys.map(key => candidateByKey.get(key).action);
  const perCandidate = new Map(scoreableCandidateKeys.map(key => [key, {
    handle: candidateByKey.get(key).handle,
    inputOrder: candidateByKey.get(key).inputOrder,
    scores: [],
    ranks: []
  }]));
  const uniqueBestByWorld = [];
  for (const [worldIndex, scenario] of scenarios.entries()) {
    if (!scenario || !Array.isArray(scenario.initialState) || !scenario.initialState.length) {
      throw new TypeError(`hypothesis scenario ${worldIndex} must carry an initialState roster`);
    }
    const identity = roster => roster.map(unit => ({
      id: String(unit?.id ?? ''),
      side: String(unit?.side ?? ''),
      position: unit?.position ?? unit?.slot ?? null
    })).sort((a, b) => a.id.localeCompare(b.id));
    if (stableJson(identity(scenario.initialState)) !== stableJson(identity(scenarios[0].initialState))) {
      const error = new Error('live hypothesis worlds cannot change actor identity, side or roster position');
      error.code = 'LIVE_HYPOTHESIS_ACTOR_IDENTITY_MISMATCH';
      throw error;
    }
    // The full verified candidate identity map stays inside this consumer.
    // The generic scorer receives only outcome-resolvable action objects;
    // unresolved candidates are represented in the returned opaque-handle rows.
    if (scoreableCandidateKeys.length === 0) {
      uniqueBestByWorld.push(null);
      continue;
    }
    const result = scoreScenario({
      initialState: structuredClone(scenario.initialState),
      legalActions: structuredClone(scoreableActions),
      scenario: Object.freeze({
        scenarioId: String(scenario.scenarioId),
        hypothesisTrace: structuredClone(scenario.hypothesisTrace || []),
        hypothesisOnly: true
      }),
      worldIndex
    });
    if (!result || !Array.isArray(result.rankedActions)
        || result.rankedActions.length !== scoreableCandidateKeys.length) {
      throw new TypeError(`live hypothesis world ${worldIndex} did not score the complete current candidate set of outcome-resolvable actions`);
    }
    const seen = new Set();
    const rows = result.rankedActions.map(row => {
      if (!row || !row.action || !Number.isFinite(row.decisionScore)) {
        throw new TypeError(`live hypothesis world ${worldIndex} returned an invalid candidate score`);
      }
      const key = counterfactualActionExecutionKey(row.action);
      if (!scoreableCandidateKeys.includes(key) || seen.has(key)) {
        throw new TypeError(`live hypothesis world ${worldIndex} attempted to score an unresolved or non-candidate action`);
      }
      seen.add(key);
      return { key, score: row.decisionScore };
    });
    if (seen.size !== scoreableCandidateKeys.length) {
      throw new TypeError(`live hypothesis world ${worldIndex} omitted an outcome-resolvable legal candidate`);
    }
    rows.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
    const bestScore = rows[0]?.score ?? null;
    const bestRows = bestScore == null ? [] : rows.filter(row => row.score === bestScore);
    uniqueBestByWorld.push(bestRows.length === 1 ? bestRows[0].key : null);
    rows.forEach((row, rankIndex) => {
      const aggregate = perCandidate.get(row.key);
      aggregate.scores.push(row.score);
      aggregate.ranks.push(rankIndex + 1);
    });
  }
  const ranked = [...candidateKeys].map(key => {
    const unresolvedOutcome = outcomeUnresolvedByKey.get(key);
    const candidate = candidateByKey.get(key);
    if (unresolvedOutcome) {
      return {
        candidateHandle: candidate.handle,
        status: 'outcome_unresolved',
        reasonCode: unresolvedOutcome.reasonCode,
        unresolvedInputs: unresolvedOutcome.unresolvedInputs.slice(),
        evidence: unresolvedOutcome.evidence,
        scoreRange: null,
        worstCaseScore: null,
        bestCaseScore: null,
        rankRange: null,
        worstRank: null,
        worldCount: 0,
        actionKey: key,
        inputOrder: candidate.inputOrder
      };
    }
    const row = perCandidate.get(key);
    const scoreMin = Math.min(...row.scores);
    const scoreMax = Math.max(...row.scores);
    const rankMin = Math.min(...row.ranks);
    const rankMax = Math.max(...row.ranks);
    return {
      candidateHandle: row.handle,
      status: 'ranked',
      scoreRange: { min: scoreMin, max: scoreMax },
      worstCaseScore: scoreMin,
      bestCaseScore: scoreMax,
      rankRange: { best: rankMin, worst: rankMax },
      worstRank: rankMax,
      meanScore: row.scores.reduce((sum, value) => sum + value, 0) / row.scores.length,
      worldCount: row.scores.length,
      actionKey: key,
      inputOrder: row.inputOrder
    };
  }).sort((a, b) => {
    if (a.status !== b.status) return a.status === 'ranked' ? -1 : 1;
    if (a.status !== 'ranked') return a.inputOrder - b.inputOrder;
    return b.worstCaseScore - a.worstCaseScore
      || b.meanScore - a.meanScore || a.worstRank - b.worstRank
      || a.candidateHandle.localeCompare(b.candidateHandle);
  });
  const rankedCandidates = ranked.filter(row => row.status === 'ranked');
  const maximinLeaders = rankedCandidates.length
    ? rankedCandidates.filter(row => row.worstCaseScore === rankedCandidates[0].worstCaseScore)
    : [];
  const best = rankedCandidates[0] || null;
  const maximinCandidate = !outcomeUnresolvedByKey.size && maximinLeaders.length === 1
    ? maximinLeaders[0].candidateHandle : null;
  const allSynthetic = scenarios.every(scenario => scenario.syntheticOnly === true);
  const sameUniqueWinnerEveryWorld = !outcomeUnresolvedByKey.size
    && uniqueBestByWorld.length === scenarios.length
    && uniqueBestByWorld.every(key => key != null && key === uniqueBestByWorld[0]);
  let recommendation;
  if (outcomeUnresolvedByKey.size) {
    recommendation = {
      status: 'withheld_unresolved_action_outcomes',
      candidateHandle: null,
      unresolvedCandidates: [...outcomeUnresolvedByKey.entries()].map(([key, value]) => ({
        candidateHandle: candidateByKey.get(key).handle,
        reasonCode: value.reasonCode,
        unresolvedInputs: value.unresolvedInputs.slice()
      })),
      liveSubmissionAuthorized: false
    };
  } else if (allSynthetic) {
    recommendation = {
      status: 'withheld_synthetic_baseline',
      candidateHandle: null,
      liveSubmissionAuthorized: false
    };
  } else if (!maximinCandidate) {
    recommendation = {
      status: 'withheld_maximin_tie',
      candidateHandle: null,
      liveSubmissionAuthorized: false
    };
  } else {
    recommendation = {
      status: hiddenStateSet.complete
        ? 'conditional_live_candidate_not_qualified'
        : 'conditional_live_candidate_in_incomplete_hypothesis_set',
      candidateHandle: best.candidateHandle,
      worstCaseScore: best.worstCaseScore,
      uniquelyBestInEveryWorld: sameUniqueWinnerEveryWorld,
      hypothesisSetComplete: hiddenStateSet.complete,
      modeledWorldCount: scenarios.length,
      qualification: 'not_qualified_source_and_legality_authentication_still_required',
      liveSubmissionAuthorized: false
    };
  }
  const researchAssessment = summarizeHypothesisResearchR267({
    rankedActions: rankedCandidates,
    hiddenStateSet,
    scenarioCount: scenarios.length
  });
  return {
    schema: 'veyra.live_hypothesis_candidate_ranking.v1',
    status: 'conditional_live_analysis',
    rankingStatus: outcomeUnresolvedByKey.size
      ? 'partial_outcome_unresolved' : 'complete',
    candidateSetSource: 'caller_verified_current_viewer_legal_action_set',
    candidateSetUnchangedAcrossWorlds: true,
    candidateCount: candidateKeys.length,
    scoredCandidateCount: scoreableCandidateKeys.length,
    unresolvedOutcomeCandidateCount: outcomeUnresolvedByKey.size,
    hiddenStateSet,
    worldCount: scenarios.length,
    probabilitiesAssigned: false,
    rankedCandidates: ranked,
    recommendation,
    liveSubmissionAuthorized: false
  };
}

function summarizeHypothesisResearchR267({ rankedActions, hiddenStateSet, scenarioCount } = {}) {
  if (!Array.isArray(rankedActions)) throw new TypeError('rankedActions must be an array');
  const best = rankedActions[0] || null;
  return {
    status: 'hypothesis_conditioned_decision_analysis',
    bestExploratoryCandidateHandle: best?.handle ?? null,
    terminalUtilityRange: best?.terminalUtilityRange ?? null,
    scenarioCount: Number.isSafeInteger(scenarioCount) ? scenarioCount : 0,
    hypothesisSetComplete: hiddenStateSet?.complete === true,
    probabilitiesAssigned: false,
    qualification: 'not_qualified',
    liveSubmissionAuthorized: false
  };
}
function projectSortedActorObservableActions({ roster, actorId, legalActions, perspectiveSide, ply = 0 } = {}) {
  if (!Array.isArray(roster) || !Array.isArray(legalActions) || legalActions.length === 0) {
    throw new TypeError('R267 sorted projection requires a roster and complete nonempty legal action array');
  }
  const projection = buildActorObservableSelectorInput({ roster, actorId: String(actorId), legalActions, perspectiveSide, ply });
  const rows = projection.candidates.map((candidate, index) => {
    const view = { ...candidate }; delete view.handle;
    return { view, key: stableJson(view), action: legalActions[index] };
  }).sort((a, b) => a.key.localeCompare(b.key));
  for (let index = 1; index < rows.length; index += 1) {
    if (rows[index - 1].key === rows[index].key) {
      const error = new Error('distinct legal actions collapse to the same actor-observable candidate view');
      error.code = 'OBSERVABLE_ROOT_ACTION_VIEW_COLLISION'; throw error;
    }
  }
  const actionKeys = rows.map(row => counterfactualActionExecutionKey(row.action));
  if (new Set(actionKeys).size !== actionKeys.length) {
    const error = new Error('root action execution identities collide after observable candidate sorting');
    error.code = 'OBSERVABLE_ROOT_ACTION_EXECUTION_COLLISION'; throw error;
  }
  return { projection, actions: rows.map(row => row.action), actionKeys,
    candidateViews: rows.map(row => row.view), candidateKeys: rows.map(row => row.key),
    visibleProjectionKey: stableJson({ observation: projection.observation, candidates: rows.map(row => row.view) }) };
}

function projectAndSortRootActions(scenario, legalActionsProvider, perspectiveSide) {
  const actorId = String(scenario.initialActorId);
  const context = {
    scenarioId: scenario.scenarioId,
    phase: 'counterfactual_root_preflight',
    ply: 0,
    branchId: `${scenario.scenarioId}:counterfactual:root-preflight`
  };
  const provided = legalActionsProvider(structuredClone(scenario.initialState), actorId, context);
  const afterActionScenarioTransition = scenario.engineTransitions?.length
    ? (beforeRoster, afterRoster, triggerEventId) => applyR267ScenarioEngineTransitions({
      scenario, beforeRoster, afterRoster, triggerEventId
    })
    : null;
  const validated = validateActionSet(scenario.initialState, actorId, provided, {
    afterActionScenarioTransition
  });
  if (validated.some(action => action?.outcomeStatus === 'unresolved')) {
    const error = new Error('R267 branch comparison cannot simulate a legal action with unresolved outcome mechanics');
    error.code = 'STRATEGY_ACTION_OUTCOME_UNRESOLVED';
    throw error;
  }
  const initialProjection = buildActorObservableSelectorInput({
    roster: scenario.initialState,
    actorId,
    legalActions: validated,
    perspectiveSide,
    ply: 0
  });
  const projectedRows = initialProjection.candidates.map((candidate, index) => {
    const view = { ...candidate };
    delete view.handle;
    return { action: validated[index], view, key: stableJson(view) };
  });
  projectedRows.sort((a, b) => a.key.localeCompare(b.key));
  const duplicateProjection = projectedRows.find((row, index) => index > 0 && row.key === projectedRows[index - 1].key);
  if (duplicateProjection) {
    const error = new Error('two distinct legal actions collapse to the same actor-observable candidate view');
    error.code = 'OBSERVABLE_ROOT_ACTION_VIEW_COLLISION';
    throw error;
  }
  const actions = projectedRows.map(row => row.action);
  const actionKeys = actions.map(counterfactualActionExecutionKey);
  if (new Set(actionKeys).size !== actionKeys.length) {
    const error = new Error('root action execution identities collide after observable candidate sorting');
    error.code = 'OBSERVABLE_ROOT_ACTION_EXECUTION_COLLISION';
    throw error;
  }
  const projection = buildActorObservableSelectorInput({ roster: scenario.initialState, actorId,
    legalActions: actions, perspectiveSide, ply: 0 });
  const actionKeyToHandle = new Map(actionKeys.map((key, index) => [key, projection.candidates[index].handle]));
  return {
    actorId,
    provided: { ...structuredClone(provided), actions: structuredClone(actions) },
    actions,
    actionKeys,
    actionKeyToHandle,
    projection,
    visibleProjectionKey: stableJson({ observation: projection.observation, candidates: projection.candidates })
  };
}

function validateOneDecisionSet(scenarios) {
  const first = scenarios[0];
  const fields = ['sourceMatchId', 'sourceMatchStartedAtMs', 'sourceMatchFinalAtMs', 'scenarioStartedAtMs', 'randomSeed', 'initialActorId', 'syntheticOnly', 'sourceEvidenceRef', 'initialStateEvidenceRef', 'sourceEvidenceSha256'];
  for (let index = 1; index < scenarios.length; index += 1) {
    const scenario = scenarios[index];
    for (const field of fields) {
      if (scenario[field] !== first[field]) {
        const error = new Error(`hidden-state completions must share one decision context; ${field} differs`);
        error.code = 'OBSERVABLE_DECISION_CONTEXT_MISMATCH';
        error.field = field;
        error.scenarioId = String(scenario.scenarioId);
        throw error;
      }
    }
    if (stableJson(scenario.initiativeOrder) !== stableJson(first.initiativeOrder)) {
      const error = new Error('hidden-state completions must share the same scheduled actor order');
      error.code = 'OBSERVABLE_DECISION_SCHEDULER_MISMATCH';
      throw error;
    }
  }
}

function validateHiddenStateCompletionContext({ informationSetId, hiddenStateSet, scenarios, perspectiveSide = 'ally' } = {}) {
  requireText(informationSetId, 'informationSetId');
  const set = validateHiddenStateSet(hiddenStateSet);
  if (!Array.isArray(scenarios) || scenarios.length < 2) throw new TypeError('scenarios must contain at least two hidden-state completions');
  if (!['ally', 'enemy'].includes(perspectiveSide)) throw new TypeError('perspectiveSide must be ally or enemy');
  const scenarioIds = scenarios.map((scenario, index) => requireText(scenario?.scenarioId, `scenarios[${index}].scenarioId`));
  if (new Set(scenarioIds).size !== scenarioIds.length) throw new RangeError('hidden-state completion scenarioIds must be unique');
  validateOneDecisionSet(scenarios);
  return { informationSetId, hiddenStateSet: set, scenarioIds, perspectiveSide, scenarioCount: scenarios.length };
}


/**
 * Compare every root legal action across actor-observation-equivalent hidden
 * state completions. Candidate ranking is maximin terminal utility across the
 * supplied set. No probability is assigned to the completions, and no branch
 * trace/full state is returned. A candidate is withheld as a recommendation
 * unless the caller supplies a completeness evidence record; even then the
 * result remains unqualified until legality and source authentication pass.
 */
function runActorObservableCounterfactualRobustness({
  informationSetId,
  hiddenStateSet,
  scenarios,
  legalActionsProvider,
  perspectiveSide = 'ally',
  ...comparisonOptions
} = {}) {
  requireText(informationSetId, 'informationSetId');
  const set = validateHiddenStateSet(hiddenStateSet);
  if (!Array.isArray(scenarios) || scenarios.length < 2) {
    throw new TypeError('scenarios must contain at least two hidden-state completions');
  }
  if (typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required');
  if (!['ally', 'enemy'].includes(perspectiveSide)) throw new TypeError('perspectiveSide must be ally or enemy');
  if (comparisonOptions.informationMode !== 'full_information_diagnostic') {
    throw new TypeError('the underlying branch simulator must be explicitly labelled full_information_diagnostic');
  }
  if (comparisonOptions.continuationPolicy !== 'actor_observable_policy') {
    throw new TypeError('root-observable robustness requires actor_observable_policy continuation');
  }
  const scenarioIds = scenarios.map((scenario, index) => requireText(scenario?.scenarioId, `scenarios[${index}].scenarioId`));
  if (new Set(scenarioIds).size !== scenarioIds.length) throw new RangeError('hidden-state completion scenarioIds must be unique');
  validateOneDecisionSet(scenarios);

  const rootSets = new Map();
  let referenceProjection = null;
  let referenceProjectionKey = null;
  for (const scenario of scenarios) {
    const root = projectAndSortRootActions(scenario, legalActionsProvider, perspectiveSide);
    if (referenceProjectionKey == null) {
      referenceProjection = root.projection;
      referenceProjectionKey = root.visibleProjectionKey;
    } else if (root.visibleProjectionKey !== referenceProjectionKey) {
      const error = new Error(`scenario ${scenario.scenarioId} does not share the same actor-visible state and legal alternatives`);
      error.code = 'OBSERVABLE_INFORMATION_SET_MISMATCH';
      error.scenarioId = String(scenario.scenarioId);
      throw error;
    }
    rootSets.set(String(scenario.scenarioId), root);
  }

  // Reuse the exact preflight legal-action response above. Subsequent branch
  // re-enumerations still call the underlying provider and must match the
  // forced action by R265's execution identity.
  const wrappedLegalActionsProvider = (roster, actorId, context = {}) => {
    if (context.phase === 'counterfactual_root_preflight') {
      const cached = rootSets.get(String(context.scenarioId));
      if (!cached) throw new Error(`missing preflight legal-action cache for ${context.scenarioId}`);
      if (String(actorId) !== cached.actorId) throw new Error(`root actor changed for ${context.scenarioId}`);
      return structuredClone(cached.provided);
    }
    return legalActionsProvider(roster, actorId, context);
  };

  const comparison = runCounterfactualActionComparison({
    scenarios,
    legalActionsProvider: wrappedLegalActionsProvider,
    perspectiveSide,
    ...comparisonOptions
  });
  const candidateViews = referenceProjection.candidates.map(candidate => ({ ...candidate }));
  const perCandidate = new Map(candidateViews.map(candidate => [candidate.handle, {
    ...candidate,
    worldUtilities: [],
    wins: 0,
    draws: 0,
    losses: 0
  }]));
  const worldBestHandles = [];

  for (const decision of comparison.decisions) {
    const root = rootSets.get(String(decision.scenarioId));
    if (!root) throw new Error(`counterfactual result has an unknown scenario ${decision.scenarioId}`);
    const scenarioRows = decision.rankedActions.map(row => {
      const handle = root.actionKeyToHandle.get(row.actionKey);
      if (!handle || !perCandidate.has(handle)) {
        const error = new Error(`counterfactual result cannot be mapped to actor-observable candidate for ${decision.scenarioId}`);
        error.code = 'OBSERVABLE_RESULT_ACTION_MAPPING_FAILED';
        throw error;
      }
      return { handle, utility: row.terminalUtility };
    });
    if (scenarioRows.length !== perCandidate.size || new Set(scenarioRows.map(row => row.handle)).size !== perCandidate.size) {
      throw new Error(`counterfactual branch coverage is incomplete for hidden-state completion ${decision.scenarioId}`);
    }
    const worldBestUtility = Math.max(...scenarioRows.map(row => row.utility));
    const winners = scenarioRows.filter(row => row.utility === worldBestUtility).map(row => row.handle).sort();
    worldBestHandles.push(winners.length === 1 ? winners[0] : null);
    for (const row of scenarioRows) {
      const aggregate = perCandidate.get(row.handle);
      aggregate.worldUtilities.push(row.utility);
      if (row.utility === 1) aggregate.wins += 1;
      else if (row.utility === 0.5) aggregate.draws += 1;
      else aggregate.losses += 1;
    }
  }

  const ranked = [...perCandidate.values()].map(row => {
    const worstCaseUtility = Math.min(...row.worldUtilities);
    const bestCaseUtility = Math.max(...row.worldUtilities);
    return {
      handle: row.handle,
      skill: row.skill,
      kind: row.kind,
      target: row.target,
      ...(row.mode !== undefined ? { mode: row.mode } : {}),
      ...(row.variant !== undefined ? { variant: row.variant } : {}),
      ...(row.targetCount !== undefined ? { targetCount: row.targetCount } : {}),
      ...(row.cost !== undefined ? { cost: row.cost } : {}),
      ...(row.tokenCost !== undefined ? { tokenCost: row.tokenCost } : {}),
      ...(row.resourceCost !== undefined ? { resourceCost: row.resourceCost } : {}),
      worldCount: row.worldUtilities.length,
      wins: row.wins,
      draws: row.draws,
      losses: row.losses,
      worstCaseTerminalUtility: worstCaseUtility,
      bestCaseTerminalUtility: bestCaseUtility,
      terminalUtilityRange: { min: worstCaseUtility, max: bestCaseUtility }
    };
  }).sort((a, b) => b.worstCaseTerminalUtility - a.worstCaseTerminalUtility || a.handle.localeCompare(b.handle));

  const bestWorstCase = ranked[0].worstCaseTerminalUtility;
  const maximinLeaders = ranked.filter(row => row.worstCaseTerminalUtility === bestWorstCase);
  const sameUniqueWinnerEveryWorld = worldBestHandles.length === scenarios.length
    && worldBestHandles.every(handle => handle != null && handle === worldBestHandles[0]);
  const maximinCandidate = maximinLeaders.length === 1 ? maximinLeaders[0].handle : null;
  const allSynthetic = scenarios.every(scenario => scenario.syntheticOnly === true);
  let recommendation;
  if (allSynthetic) {
    recommendation = { status: 'withheld_synthetic_baseline', candidateHandle: null,
      liveSubmissionAuthorized: false };
  } else if (!maximinCandidate) {
    recommendation = { status: 'withheld_maximin_tie', candidateHandle: null,
      liveSubmissionAuthorized: false };
  } else {
    recommendation = {
      status: set.complete ? 'conditional_live_candidate_not_qualified'
        : 'conditional_live_candidate_in_incomplete_hypothesis_set',
      candidateHandle: maximinCandidate,
      uniquelyBestInEveryWorld: sameUniqueWinnerEveryWorld,
      hypothesisSetComplete: set.complete,
      modeledWorldCount: scenarios.length,
      qualification: 'not_qualified_source_and_legality_authentication_still_required',
      liveSubmissionAuthorized: false
    };
  }

  const researchAssessment = summarizeHypothesisResearchR267({
    rankedActions: ranked,
    hiddenStateSet: set,
    scenarioCount: scenarios.length
  });

  return {
    metadata: {
      generatedBy: 'strategic_observable_counterfactual_research267',
      task: 'actor_observable_root_action_robustness',
      informationSetId,
      hiddenStateSet: set,
      hiddenStateSetCompleteClaim: set.complete ? 'caller_asserted_with_evidence_reference_not_independently_authenticated' : 'incomplete',
      scenarioCount: scenarios.length,
      allScenariosSynthetic: allSynthetic,
      actorObservableProjectionSha256: hashJson({ observation: referenceProjection.observation, candidates: referenceProjection.candidates }),
      rootLegalActionCount: candidateViews.length,
      rootActionProviderContractValidatedForEveryCompletion: true,
      sameActorVisibleObservationAndActionViewsAcrossCompletions: true,
      branchResolverMode: 'full_information_diagnostic_over_each_supplied_hidden_state_completion',
      aggregation: 'maximin_terminal_utility_over_supplied_hidden_state_completions; no probability assigned; deterministic_no_luck',
      commonUniqueWinnerAcrossEveryCompletion: sameUniqueWinnerEveryWorld,
      maximinLeaderCount: maximinLeaders.length,
      noHiddenStateOrBranchTraceReturned: true,
      qualification: {
        hiddenStateSetCompletenessIndependentlyAuthenticated: false,
        sourceEvidenceReferencesPresent: scenarios.every(scenario => scenario.syntheticOnly === false),
        sourceDecisionStateAuthenticated: false,
        serverLegalActionParityAuthenticated: false,
        continuationSelectorInputActorObservable: true,
        rootRankingUsesOnlyActorObservableInformationSetAndSuppliedCompletionSet: true,
        transitionResolverUsesFullModeledState: true,
        stochasticLuckModeled: false,
        deterministicTransitionParityFullyEstablished: false,
        strategicPolicyQualified: false,
        humanFacingRecommendationQualified: false
      }
    },
    observation: referenceProjection.observation,
    candidates: candidateViews,
    rankedActions: ranked,
    diagnostic: {
      maximinCandidateHandle: maximinCandidate,
      maximinCandidateIsUnique: maximinCandidate != null,
      commonUniqueWinnerEveryCompletion: sameUniqueWinnerEveryWorld
    },
    recommendation,
    researchAssessment
  };
}

module.exports = {
  buildHypothesisCompletionSetR267,
  summarizeHypothesisResearchR267,
  runActorObservableCounterfactualRobustness,
  scoreLiveCandidatesAcrossHypotheses,
  validateHiddenStateCompletionContext,
  projectSortedActorObservableActions
};

