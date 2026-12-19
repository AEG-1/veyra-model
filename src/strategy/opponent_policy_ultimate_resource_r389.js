'use strict';

const R389_SHA256_HEX = __require('src/core/sha256.js').sha256Hex;
const SkillRules = __require('src/core/skill_rules.js');

// Pin the frozen canonical catalog before any caller-controlled candidate reflection.
const R389_SKILL_BOOK = SkillRules.skillBook();

const R389_POLICY_VERSION = 'r389-full-meter-ultimate-discharge-v1';

// Capture builtins before caller-controlled descriptor reflection. A candidate
// Proxy can mutate same-realm methods while this module is snapshotting inputs.
const R389_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const R389_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const R389_ARRAY_IS_ARRAY = Array.isArray;
const R389_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const R389_NUMBER_IS_FINITE = Number.isFinite;
const R389_OBJECT_FREEZE = Object.freeze;
const R389_OBJECT_IS = Object.is;
const R389_MAX_SOURCE_READ_SET = 2048;
const R389_REFLECT_APPLY = Reflect.apply;
const R389_TYPE_ERROR = TypeError;
const R389_DEFINE_PROPERTY = Object.defineProperty;
const R389_OBJECT_KEYS = Object.keys;
const R389_STRING = String;
const R389_STRING_TRIM = String.prototype.trim;
const R389_REGEXP_EXEC = RegExp.prototype.exec;
const R389_SET_CONSTRUCTOR = Set;
const R389_SET_HAS = R389_SET_CONSTRUCTOR.prototype.has;
const R389_JSON = JSON;
const R389_JSON_STRINGIFY = R389_JSON.stringify;

const R389_SUPPORTED_ULTIMATES = R389_OBJECT_FREEZE([
  'Astral Cataclysm',
  'Eclipse Sever',
  'Final Sentence',
  'Final Wish',
  'Piercing Starshot',
  'Ragnarok Cleave',
  'Sanctified Verdict',
  'Heaven Mercy'
]);
const R389_SUPPORTED_ULTIMATE_SET = new R389_SET_CONSTRUCTOR(R389_SUPPORTED_ULTIMATES);

function r389HasOwn(value, key) {
  return R389_REFLECT_APPLY(R389_HAS_OWN_PROPERTY, value, [key]);
}

function r389String(value) {
  return R389_STRING(value);
}

function r389HasNonWhitespace(value) {
  return R389_REFLECT_APPLY(R389_STRING_TRIM, value, []).length > 0;
}

function r389RegexMatches(expression, value) {
  // Native RegExp#test performs an ordinary Get(regexp, "exec"). Invoke the
  // captured native exec directly so a Proxy trap cannot replace that lookup.
  return R389_REFLECT_APPLY(R389_REGEXP_EXEC, expression, [value]) !== null;
}

function r389SupportedUltimateHas(skillName) {
  return R389_REFLECT_APPLY(R389_SET_HAS, R389_SUPPORTED_ULTIMATE_SET, [skillName]) === true;
}

function r389AppendSourceRead(readSet, target, field, descriptor) {
  if (!readSet) return true;
  if (readSet.length >= R389_MAX_SOURCE_READ_SET) return false;
  const hasValue = descriptor !== undefined && descriptor !== null
    && r389HasOwn(descriptor, 'value');
  const snapshot = descriptor == null
    ? { present: false }
    : {
      present: true,
      enumerable: descriptor.enumerable,
      configurable: descriptor.configurable,
      hasValue,
      writable: descriptor.writable,
      value: hasValue ? descriptor.value : undefined,
      get: hasValue ? undefined : descriptor.get,
      set: hasValue ? undefined : descriptor.set
    };
  R389_DEFINE_PROPERTY(readSet, r389String(readSet.length), {
    value: { target, field, snapshot },
    configurable: true,
    enumerable: true,
    writable: true
  });
  return true;
}

function r389OwnEnumerableDataValue(record, key, readSet = null) {
  if (!record || typeof record !== 'object') {
    return { known: false, value: undefined };
  }
  let descriptor;
  try {
    descriptor = R389_GET_OWN_PROPERTY_DESCRIPTOR(record, key);
  } catch (_reflectionError) {
    return { known: false, value: undefined };
  }
  if (!r389AppendSourceRead(readSet, record, key, descriptor)) {
    return { known: false, value: undefined };
  }
  if (!descriptor || descriptor.enumerable !== true || !r389HasOwn(descriptor, 'value')) {
    return { known: false, value: undefined };
  }
  return { known: true, value: descriptor.value };
}

function r389SourceDescriptorMatches(target, field, expected) {
  let actual;
  try {
    actual = R389_GET_OWN_PROPERTY_DESCRIPTOR(target, field);
  } catch (_reflectionError) {
    return false;
  }
  if (actual == null || expected == null || !expected.present) {
    return actual == null && expected != null && !expected.present;
  }
  const hasValue = r389HasOwn(actual, 'value');
  if (actual.enumerable !== expected.enumerable
      || actual.configurable !== expected.configurable
      || hasValue !== expected.hasValue) return false;
  if (hasValue) {
    return actual.writable === expected.writable
      && R389_OBJECT_IS(actual.value, expected.value);
  }
  return R389_OBJECT_IS(actual.get, expected.get)
    && R389_OBJECT_IS(actual.set, expected.set);
}

function r389ValidateSourceReadSet(readSet) {
  // Proxy descriptor callbacks can mutate a field copied earlier in the
  // snapshot. Recheck the complete decision read set more than once, including
  // a reverse-order pass, after candidate and actor-state reads have finished.
  for (let pass = 0; pass < 3; pass += 1) {
    const reverse = pass === 2;
    for (let step = 0; step < readSet.length; step += 1) {
      const index = reverse ? readSet.length - 1 - step : step;
      const entry = readSet[index];
      if (!r389SourceDescriptorMatches(entry.target, entry.field, entry.snapshot)) {
        return false;
      }
    }
  }
  return true;
}

function r389InspectArray(value) {
  try {
    return { known: true, isArray: R389_ARRAY_IS_ARRAY(value) };
  } catch (_reflectionError) {
    return { known: false, isArray: false };
  }
}

function r389OwnArrayLength(array, maximumLength, label, readSet = null) {
  const arrayState = r389InspectArray(array);
  if (!arrayState.known || !arrayState.isArray) return null;
  let descriptor;
  try {
    descriptor = R389_GET_OWN_PROPERTY_DESCRIPTOR(array, 'length');
  } catch (_reflectionError) {
    return null;
  }
  if (!r389AppendSourceRead(readSet, array, 'length', descriptor)) return null;
  if (!descriptor || descriptor.enumerable !== false
      || !r389HasOwn(descriptor, 'value')
      || !R389_NUMBER_IS_SAFE_INTEGER(descriptor.value)
      || descriptor.value < 0 || descriptor.value > maximumLength) {
    return null;
  }
  return descriptor.value;
}

function r389PolicyError(code, message, details = {}) {
  const error = new R389_TYPE_ERROR(message);
  R389_DEFINE_PROPERTY(error, 'code', {
    value: code,
    configurable: true,
    enumerable: true,
    writable: true
  });
  const keys = R389_OBJECT_KEYS(details);
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index];
    R389_DEFINE_PROPERTY(error, key, {
      value: details[key],
      configurable: true,
      enumerable: true,
      writable: true
    });
  }
  return error;
}

function r389SnapshotCandidates(input, sourceReadSet = null) {
  const candidateEntry = r389OwnEnumerableDataValue(input, 'candidates', sourceReadSet);
  const candidates = candidateEntry.known ? candidateEntry.value : null;
  const candidateCount = r389OwnArrayLength(candidates, 256, 'candidates', sourceReadSet);
  if (candidateCount === null || candidateCount === 0) {
    throw r389PolicyError(
      'R389_CANDIDATE_SET_INVALID',
      'R389 requires a nonempty bounded Engine-projected candidate array with an own-data length'
    );
  }

  const rows = [];
  for (let index = 0; index < candidateCount; index += 1) {
    const candidateEntry = r389OwnEnumerableDataValue(candidates, r389String(index), sourceReadSet);
    if (!candidateEntry.known) {
      throw r389PolicyError(
        'R389_CANDIDATE_SET_INVALID',
        'R389 candidate array must be dense own-data entries',
        { candidateIndex: index }
      );
    }
    const candidate = candidateEntry.value;
    const candidateArrayState = r389InspectArray(candidate);
    if (!candidate || typeof candidate !== 'object'
        || !candidateArrayState.known || candidateArrayState.isArray) {
      throw r389PolicyError(
        'R389_CANDIDATE_SET_INVALID',
        'R389 candidates must be own-data records',
        { candidateIndex: index }
      );
    }
    const handle = r389OwnEnumerableDataValue(candidate, 'handle', sourceReadSet);
    const skillName = r389OwnEnumerableDataValue(candidate, 'skill', sourceReadSet);
    if (!handle.known || handle.value !== 'candidate:' + r389String(index)
        || !skillName.known || typeof skillName.value !== 'string'
        || !r389HasNonWhitespace(skillName.value)) {
      throw r389PolicyError(
        'R389_CANDIDATE_SET_INVALID',
        'R389 candidates must preserve their exact ordered identity and own-data skill name',
        { candidateIndex: index }
      );
    }

    const skillEntry = r389OwnEnumerableDataValue(R389_SKILL_BOOK.skills, skillName.value);
    if (!skillEntry.known || !skillEntry.value || typeof skillEntry.value !== 'object') {
      throw r389PolicyError(
        'R389_CANDIDATE_SET_INVALID',
        'R389 cannot resolve a candidate skill in the canonical skill book',
        { candidateIndex: index, skillName: skillName.value }
      );
    }
    const ultimateEntry = r389OwnEnumerableDataValue(skillEntry.value, 'ult');
    if (!ultimateEntry.known || typeof ultimateEntry.value !== 'boolean') {
      throw r389PolicyError(
        'R389_CANDIDATE_SET_INVALID',
        'R389 requires an explicit canonical ultimate flag for every candidate skill',
        { candidateIndex: index, skillName: skillName.value }
      );
    }

    R389_DEFINE_PROPERTY(rows, r389String(rows.length), {
      value: {
        handle: handle.value,
        skillName: skillName.value,
        isSupportedUltimate: ultimateEntry.value === true
          && r389SupportedUltimateHas(skillName.value),
        index
      },
      configurable: true,
      enumerable: true,
      writable: true
    });
  }
  return rows;
}

function r389ActorHasFullResource(input, sourceReadSet = null) {
  const observationEntry = r389OwnEnumerableDataValue(input, 'observation', sourceReadSet);
  if (!observationEntry.known || !observationEntry.value) return false;

  const observation = observationEntry.value;
  const observationArrayState = r389InspectArray(observation);
  if (typeof observation !== 'object'
      || !observationArrayState.known || observationArrayState.isArray) return false;
  const perspectiveEntry = r389OwnEnumerableDataValue(observation, 'perspective', sourceReadSet);
  const unitsEntry = r389OwnEnumerableDataValue(observation, 'units', sourceReadSet);
  const perspectiveArrayState = r389InspectArray(perspectiveEntry.value);
  if (!perspectiveEntry.known || !perspectiveEntry.value
      || typeof perspectiveEntry.value !== 'object'
      || !perspectiveArrayState.known || perspectiveArrayState.isArray) return false;

  const units = unitsEntry.known ? unitsEntry.value : null;
  const unitCount = r389OwnArrayLength(units, 64, 'observation.units', sourceReadSet);
  if (unitCount === null) return false;

  const actorRefEntry = r389OwnEnumerableDataValue(perspectiveEntry.value, 'actorRef', sourceReadSet);
  if (!actorRefEntry.known || typeof actorRefEntry.value !== 'string'
      || !actorRefEntry.value) return false;

  let matchingUnit = null;
  let matchingUnitCount = 0;
  for (let index = 0; index < unitCount; index += 1) {
    const unitEntry = r389OwnEnumerableDataValue(units, r389String(index), sourceReadSet);
    if (!unitEntry.known) return false;
    const unit = unitEntry.value;
    const unitArrayState = r389InspectArray(unit);
    if (!unit || typeof unit !== 'object'
        || !unitArrayState.known || unitArrayState.isArray) return false;
    const refEntry = r389OwnEnumerableDataValue(unit, 'ref', sourceReadSet);
    if (!refEntry.known) return false;
    if (refEntry.value !== actorRefEntry.value) continue;

    matchingUnitCount += 1;
    if (matchingUnitCount > 1) return false;
    matchingUnit = unit;
  }
  if (matchingUnitCount !== 1 || matchingUnit === null) return false;

  const publicEntry = r389OwnEnumerableDataValue(matchingUnit, 'public', sourceReadSet);
  const publicArrayState = r389InspectArray(publicEntry.value);
  if (!publicEntry.known || !publicEntry.value
      || typeof publicEntry.value !== 'object'
      || !publicArrayState.known || publicArrayState.isArray) return false;
  const resource = r389OwnEnumerableDataValue(publicEntry.value, 'resource', sourceReadSet);
  const resourceMax = r389OwnEnumerableDataValue(publicEntry.value, 'resourceMax', sourceReadSet);
  return resource.known && resourceMax.known
    && typeof resource.value === 'number'
    && typeof resourceMax.value === 'number'
    && R389_NUMBER_IS_FINITE(resource.value)
    && R389_NUMBER_IS_FINITE(resourceMax.value)
    && resource.value === 100
    && resourceMax.value === 100;
}

function createR389FullMeterUltimateDischargePolicyDescriptor(options = {}) {
  const optionsArrayState = r389InspectArray(options);
  if (!options || typeof options !== 'object'
      || !optionsArrayState.known || optionsArrayState.isArray) {
    throw new R389_TYPE_ERROR('R389 descriptor options must be an own-data record');
  }
  const idEntry = r389OwnEnumerableDataValue(options, 'id');
  if (!idEntry.known || typeof idEntry.value !== 'string'
      || !r389RegexMatches(/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/, idEntry.value)) {
    throw new R389_TYPE_ERROR('R389 descriptor requires a short stable own-data id');
  }
  const optionKeys = R389_OBJECT_KEYS(options);
  if (optionKeys.length !== 1 || optionKeys[0] !== 'id') {
    throw new R389_TYPE_ERROR('R389 descriptor accepts only its stable id');
  }

  const id = idEntry.value;
  const identity = R389_OBJECT_FREEZE({
    schema: 'veyra.r389.full_meter_ultimate_discharge_policy.v1',
    id,
    version: R389_POLICY_VERSION,
    supportedUltimateSkills: R389_SUPPORTED_ULTIMATES,
    readiness: 'own_data_actor_public_resource_equals_100_of_100',
    candidateAuthority: 'exact_current_engine_projected_candidate_set',
    selectionRule: 'first_supported_full_meter_ultimate_else_first_current_candidate',
    tieBreak: 'lowest_current_candidate_index',
    fallback: 'first_current_candidate',
    evidenceClass: 'simulator_assumption',
    worldProbabilitiesAssigned: false,
    observedOpponentBehaviorClaimed: false
  });
  const configSha256 = R389_SHA256_HEX(R389_REFLECT_APPLY(R389_JSON_STRINGIFY, R389_JSON, [identity]));

  function createPolicy() {
    let decisionCount = 0;
    return R389_OBJECT_FREEZE({
      id,
      version: R389_POLICY_VERSION,
      configSha256,
      selectAction(input) {
        const sourceReadSet = [];
        const candidates = r389SnapshotCandidates(input, sourceReadSet);
        const resourceReady = r389ActorHasFullResource(input, sourceReadSet);
        // Candidate identity and actor readiness must come from one stable
        // decision snapshot. If any later descriptor callback changed an
        // earlier source field, discard the special-policy ranking entirely.
        if (!r389ValidateSourceReadSet(sourceReadSet)) {
          decisionCount += 1;
          return 'candidate:0';
        }
        if (resourceReady) {
          for (let index = 0; index < candidates.length; index += 1) {
            if (candidates[index].isSupportedUltimate) {
              decisionCount += 1;
              return candidates[index].handle;
            }
          }
        }
        decisionCount += 1;
        return candidates[0].handle;
      },
      snapshotState() {
        return { decisionCount };
      },
      restoreState(snapshot) {
        const snapshotArrayState = r389InspectArray(snapshot);
        if (!snapshot || typeof snapshot !== 'object'
            || !snapshotArrayState.known || snapshotArrayState.isArray) {
          throw r389PolicyError(
            'R389_POLICY_STATE_INVALID',
            'R389 snapshot must be an own-data record'
          );
        }
        const count = r389OwnEnumerableDataValue(snapshot, 'decisionCount');
        if (!count.known || !R389_NUMBER_IS_SAFE_INTEGER(count.value) || count.value < 0) {
          throw r389PolicyError(
            'R389_POLICY_STATE_INVALID',
            'R389 snapshot must contain a nonnegative own-data decisionCount'
          );
        }
        decisionCount = count.value;
      },
      describe() {
        return {
          ...identity,
          configSha256,
          policyFamily: 'r389_full_meter_ultimate_discharge',
          qualification: 'unweighted_simulator_policy_alternative_not_observed_behavior',
          liveActionAuthority: false
        };
      }
    });
  }

  return R389_OBJECT_FREEZE({
    id,
    version: R389_POLICY_VERSION,
    configSha256,
    createPolicy,
    describe() {
      return {
        ...identity,
        configSha256,
        policyFamily: 'r389_full_meter_ultimate_discharge',
        qualification: 'unweighted_simulator_policy_alternative_not_observed_behavior',
        liveActionAuthority: false
      };
    }
  });
}

module.exports = {
  R389_POLICY_VERSION,
  R389_SUPPORTED_ULTIMATES,
  createR389FullMeterUltimateDischargePolicyDescriptor
};
