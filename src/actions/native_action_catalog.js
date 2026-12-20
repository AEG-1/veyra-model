
'use strict';

const TOKEN_BOUNDARY_ARRAY_IS_ARRAY = Array.isArray;
const TOKEN_BOUNDARY_ARRAY_PROTOTYPE = Array.prototype;
const TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const TOKEN_BOUNDARY_GET_PROTOTYPE_OF = Object.getPrototypeOf;
const TOKEN_BOUNDARY_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const TOKEN_BOUNDARY_REFLECT_APPLY = Reflect.apply;
const TOKEN_BOUNDARY_REFLECT_OWN_KEYS = Reflect.ownKeys;
const TOKEN_BOUNDARY_NUMBER = Number;
const TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const TOKEN_BOUNDARY_NUMBER_IS_INTEGER = Number.isInteger;
const TOKEN_BOUNDARY_NUMBER_IS_FINITE = Number.isFinite;
const TOKEN_BOUNDARY_STRING = String;
const TOKEN_BOUNDARY_STRING_TRIM = String.prototype.trim;
const TOKEN_BOUNDARY_STRING_INCLUDES = String.prototype.includes;
const TOKEN_BOUNDARY_STRING_ENDS_WITH = String.prototype.endsWith;
const TOKEN_BOUNDARY_STRING_LOCALE_COMPARE = String.prototype.localeCompare;
const TOKEN_BOUNDARY_STRING_SLICE = String.prototype.slice;
const TOKEN_BOUNDARY_STRING_TO_LOWER_CASE = String.prototype.toLowerCase;
const TOKEN_BOUNDARY_ARRAY_CONSTRUCTOR = Array;
const TOKEN_BOUNDARY_OBJECT_CREATE = Object.create;
const TOKEN_BOUNDARY_OBJECT_PROTOTYPE = Object.prototype;
const TOKEN_BOUNDARY_DEFINE_PROPERTY = Object.defineProperty;
const TOKEN_BOUNDARY_OBJECT_KEYS = Object.keys;
const TOKEN_BOUNDARY_ERROR = Error;
const TOKEN_BOUNDARY_TYPE_ERROR = TypeError;
const TOKEN_BOUNDARY_ARRAY_SLICE = Array.prototype.slice;
const TOKEN_BOUNDARY_ARRAY_MAP = Array.prototype.map;
const TOKEN_BOUNDARY_ARRAY_FILTER = Array.prototype.filter;
const TOKEN_BOUNDARY_ARRAY_INCLUDES = Array.prototype.includes;
const TOKEN_BOUNDARY_ARRAY_SORT = Array.prototype.sort;
const TOKEN_BOUNDARY_ARRAY_JOIN = Array.prototype.join;
const TOKEN_BOUNDARY_ARRAY_SOME = Array.prototype.some;
const TOKEN_BOUNDARY_ARRAY_EVERY = Array.prototype.every;
const TOKEN_BOUNDARY_ARRAY_FIND = Array.prototype.find;
const TOKEN_BOUNDARY_ARRAY_FLAT_MAP = Array.prototype.flatMap;
const TOKEN_BOUNDARY_ARRAY_PUSH = Array.prototype.push;
const TOKEN_BOUNDARY_ARRAY_SPLICE = Array.prototype.splice;
const TOKEN_BOUNDARY_OBJECT_ENTRIES = Object.entries;
const TOKEN_BOUNDARY_JSON_STRINGIFY = JSON.stringify;
const TOKEN_BOUNDARY_OBJECT_FROM_ENTRIES = Object.fromEntries;
const TOKEN_BOUNDARY_MAP_GET = Map.prototype.get;
const TOKEN_BOUNDARY_MAP_HAS = Map.prototype.has;
const TOKEN_BOUNDARY_MAP_SET = Map.prototype.set;
const TOKEN_BOUNDARY_OBJECT_FREEZE = Object.freeze;
const TOKEN_BOUNDARY_OBJECT_IS_FROZEN = Object.isFrozen;
const TOKEN_BOUNDARY_STRUCTURED_CLONE = typeof globalThis.structuredClone === 'function'
  ? globalThis.structuredClone : null;
const TOKEN_BOUNDARY_SET_CONSTRUCTOR = Set;
const TOKEN_BOUNDARY_SET_ADD = Set.prototype.add;
const TOKEN_BOUNDARY_SET_HAS = Set.prototype.has;
const TOKEN_BOUNDARY_WEAK_MAP_CONSTRUCTOR = WeakMap;
const TOKEN_BOUNDARY_WEAK_MAP_GET = WeakMap.prototype.get;
const TOKEN_BOUNDARY_WEAK_MAP_SET = WeakMap.prototype.set;
const TOKEN_BOUNDARY_WEAK_SET_CONSTRUCTOR = WeakSet;
const TOKEN_BOUNDARY_WEAK_SET_ADD = WeakSet.prototype.add;
const TOKEN_BOUNDARY_WEAK_SET_HAS = WeakSet.prototype.has;
const TOKEN_BOUNDARY_WEAK_SET_DELETE = WeakSet.prototype.delete;
const TOKEN_BOUNDARY_NATIVE_ISSUED_ACTION_SETS = new TOKEN_BOUNDARY_WEAK_MAP_CONSTRUCTOR();
const TOKEN_BOUNDARY_NATIVE_HYPOTHESIS_ONLY_TOKEN_CANDIDATES = new TOKEN_BOUNDARY_WEAK_MAP_CONSTRUCTOR();
const TOKEN_BOUNDARY_CURRENT_VIEWER_SKILL_PROVIDER_ID = 'veyra-r244-current-viewer-me-skills-v1';
const TOKEN_BOUNDARY_EMPTY_HYPOTHESIS_TOKEN_CANDIDATES = TOKEN_BOUNDARY_OBJECT_FREEZE([]);

function tokenBoundaryWeakMapGet(map, key) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_WEAK_MAP_GET, map, [key]);
}

function tokenBoundaryWeakMapSet(map, key, value) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_WEAK_MAP_SET, map, [key, value]);
}

function tokenBoundaryWeakSetAdd(set, value) {
  TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_WEAK_SET_ADD, set, [value]);
}

function tokenBoundaryWeakSetHas(set, value) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_WEAK_SET_HAS, set, [value]);
}

function tokenBoundaryWeakSetDelete(set, value) {
  TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_WEAK_SET_DELETE, set, [value]);
}

function tokenBoundaryArrayMap(array, callback) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_MAP, array, [callback]);
}

function tokenBoundaryArrayFilter(array, callback) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_FILTER, array, [callback]);
}
function tokenBoundaryArrayIncludes(array, value) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_INCLUDES, array, [value]);
}
function tokenBoundaryArraySort(array, compare) {
  const args = arguments.length > 1 ? [compare] : [];
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_SORT, array, args);
}
function tokenBoundaryArrayJoin(array, separator) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_JOIN, array, [separator]);
}
function tokenBoundaryArraySome(array, callback) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_SOME, array, [callback]);
}
function tokenBoundaryArrayEvery(array, callback) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_EVERY, array, [callback]);
}
function tokenBoundaryArrayFind(array, callback) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_FIND, array, [callback]);
}
function tokenBoundaryArrayFlatMap(array, callback) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_FLAT_MAP, array, [callback]);
}
function tokenBoundaryArraySplice(array, start) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_SPLICE, array, [start]);
}
function tokenBoundaryArrayPush(array, value) {
  // Array.prototype.push uses [[Set]] for its indexed write, so capturing the
  // method does not prevent a page-installed Array.prototype[n] setter from
  // swallowing a newly published row. Define the next own slot directly with
  // the captured Object.defineProperty intrinsic instead. Passing the numeric
  // index lets the intrinsic perform property-key conversion without consulting
  // a replaceable page-realm String binding.
  const index = array.length;
  TOKEN_BOUNDARY_DEFINE_PROPERTY(array, index, {
    value,
    enumerable: true,
    configurable: true,
    writable: true
  });
  return array.length;
}

function tokenBoundaryJsonStringify(value) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_JSON_STRINGIFY, JSON, [value]);
}

function tokenBoundaryObjectEntries(object) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_OBJECT_ENTRIES, Object, [object]);
}
function tokenBoundaryObjectFromEntries(entries) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_OBJECT_FROM_ENTRIES, Object, [entries]);
}
function tokenBoundaryMapGet(map, key) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_MAP_GET, map, [key]);
}

function tokenBoundaryMapHas(map, key) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_MAP_HAS, map, [key]);
}

function tokenBoundaryMapSet(map, key, value) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_MAP_SET, map, [key, value]);
}
function tokenBoundaryArrayPush(array, value) {
  TOKEN_BOUNDARY_DEFINE_PROPERTY(array, array.length, {
    value, configurable: true, enumerable: true, writable: true
  });
}

function tokenBoundarySetAdd(set, value) {
  TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_SET_ADD, set, [value]);
}

function tokenBoundarySetHas(set, value) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_SET_HAS, set, [value]);
}

function tokenBoundaryStringTrim(value) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_STRING_TRIM, value, []);
}

function tokenBoundaryStringIncludes(value, search) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_STRING_INCLUDES, value, [search]);
}

function tokenBoundaryStringEndsWith(value, search) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_STRING_ENDS_WITH, value, [search]);
}

function tokenBoundaryStringLocaleCompare(value, other) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_STRING_LOCALE_COMPARE, value, [other]);
}

function tokenBoundaryStringSlice(value, start, end) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_STRING_SLICE, value,
    end === undefined ? [start] : [start, end]);
}

function tokenBoundaryStringToLowerCase(value) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_STRING_TO_LOWER_CASE, value, []);
}

function tokenBoundaryArrayIndexFromKey(key, length) {
  if (typeof key !== 'string' || key.length === 0) return -1;
  if (key === '0') return length > 0 ? 0 : -1;
  if (key[0] < '1' || key[0] > '9') return -1;
  for (let index = 1; index < key.length; index += 1) {
    if (key[index] < '0' || key[index] > '9') return -1;
  }
  const numericIndex = TOKEN_BOUNDARY_NUMBER(key);
  if (!TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(numericIndex)
      || numericIndex >= length || TOKEN_BOUNDARY_STRING(numericIndex) !== key) return -1;
  return numericIndex;
}

function tokenBoundaryIsSha256Hex(value, allowUpperCase = false) {
  if (typeof value !== 'string' || value.length !== 64) return false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    const decimal = character >= '0' && character <= '9';
    const lowerHex = character >= 'a' && character <= 'f';
    const upperHex = allowUpperCase && character >= 'A' && character <= 'F';
    if (!decimal && !lowerHex && !upperHex) return false;
  }
  return true;
}

function tokenBoundaryStripTrailingArrayIndex(value) {
  if (typeof value !== 'string' || value.length < 3
      || value[value.length - 1] !== ']') return value;
  let index = value.length - 2;
  while (index >= 0 && value[index] >= '0' && value[index] <= '9') index -= 1;
  if (index === value.length - 2 || value[index] !== '[') return value;
  return tokenBoundaryStringSlice(value, 0, index);
}

function tokenBoundarySetFromArray(values) {
  const result = new TOKEN_BOUNDARY_SET_CONSTRUCTOR();
  for (let index = 0; index < values.length; index += 1) {
    tokenBoundarySetAdd(result, values[index]);
  }
  return result;
}

function tokenBoundaryUniqueArray(values) {
  const seen = new TOKEN_BOUNDARY_SET_CONSTRUCTOR();
  const unique = [];
  for (let index = 0; index < values.length; index += 1) {
    if (tokenBoundarySetHas(seen, values[index])) continue;
    tokenBoundarySetAdd(seen, values[index]);
    tokenBoundaryArrayPush(unique, values[index]);
  }
  return unique;
}

function tokenBoundaryHasOwn(target, key) {
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_HAS_OWN_PROPERTY, target, [key]);
}

function tokenBoundaryArraySlice(values, start, end) {
  const args = [];
  if (arguments.length > 1) tokenBoundaryArrayPush(args, start);
  if (arguments.length > 2) tokenBoundaryArrayPush(args, end);
  return TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_ARRAY_SLICE, values, args);
}

function tokenBoundaryCopyArray(values) {
  return tokenBoundaryArraySlice(values);
}

const { sha256Hex } = __require("src/core/sha256.js");

// Catalog-driven V4 legal-action assembly. Ultimate full-meter readiness and
// the evidenced non-ultimate zero-meter exceptions are derived natively. Other
// cooldown/charge/status/mode/target gates remain explicit provider responsibilities.

const { getSkill, skillBook, skillCostEvidence } = __require("src/core/skill_rules.js");
const NativeTokenTransitionContract = __require("src/core/native_token_transition_contract.js");
const { readAdvancedResource, readAdvancedResourceName, readAdvancedResourceNameAndState } = __require("src/core/advanced_resource.js");
const { validateAegisProtectionState } = __require("src/core/effects.js");
const currentViewerSkillDescriptorMetadataR422 = __require("src/actions/current_viewer_skill_descriptor_metadata.js");
const { composeCaptureBackedActionResolvers, createNativeStochasticSearchRuntime } = __require("src/core/native_transition.js");
const NON_ULTIMATE_RESOURCE_RULE_SETS = TOKEN_BOUNDARY_OBJECT_FREEZE([
  __require("data/nonultimate_advanced_resource_readiness_rules_research182.json"),
  __require("data/nonultimate_advanced_resource_readiness_rules_research187.json"),
  __require("data/nonultimate_advanced_resource_readiness_rules_research188.json"),
  __require("data/nonultimate_advanced_resource_readiness_rules_research190.json")
]);
const NO_ADVANCED_RESOURCE_READINESS_RULES = __require("data/nonultimate_no_advanced_resource_readiness_rules_research189.json");
const NO_ADVANCED_RESOURCE_READINESS_SKILLS = NO_ADVANCED_RESOURCE_READINESS_RULES.skills || {};

const NON_ULTIMATE_RESOURCE_SKILLS = new Map();
// R182 and R187 are five-versus-five-only evidence sets. Their normalized
// skill rows list exact resource names but omit a per-skill mode field; do not
// widen those observed pairs into solo 1v1 readiness waivers. R188/R190 carry
// their own explicit, distinct solo/team scopes and are not changed here.
const FIVE_V_FIVE_ONLY_RESOURCE_EVIDENCE = tokenBoundarySetFromArray([
  'NONULTIMATE-ZERO-ADVANCED-RESOURCE-ACTION-PAIRING-R182',
  'SANCTIFIED-BREACH-POST-ACTION-ZERO-METER-READINESS-R187'
]);
// This catalog is imported lazily in the page realm. Module initialization
// must not invoke the page Array iterator while expanding the captured
// readiness-rule allowlists.
for (let ruleSetIndex = 0; ruleSetIndex < NON_ULTIMATE_RESOURCE_RULE_SETS.length; ruleSetIndex += 1) {
  const ruleSet = NON_ULTIMATE_RESOURCE_RULE_SETS[ruleSetIndex];
  const defaultFiveVFiveScope = tokenBoundarySetHas(FIVE_V_FIVE_ONLY_RESOURCE_EVIDENCE, ruleSet.researchId);
  const skillNames = TOKEN_BOUNDARY_OBJECT_KEYS(ruleSet.skills || {});
  for (let skillIndex = 0; skillIndex < skillNames.length; skillIndex += 1) {
    const skillName = skillNames[skillIndex];
    const rule = ruleSet.skills[skillName];
    const current = tokenBoundaryMapGet(NON_ULTIMATE_RESOURCE_SKILLS, skillName) || { scopesByResource: new Map() };
    const resourceNames = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(rule.resourceNames)
      ? rule.resourceNames : [];
    for (let resourceIndex = 0; resourceIndex < resourceNames.length; resourceIndex += 1) {
      const resourceName = resourceNames[resourceIndex];
      const scopes = tokenBoundaryMapGet(current.scopesByResource, resourceName) || [];
      tokenBoundaryArrayPush(scopes, {
        evidence: ruleSet.evidence,
        modes: TOKEN_BOUNDARY_ARRAY_IS_ARRAY(rule.modes) ? tokenBoundaryArraySlice(rule.modes)
          : (rule.mode ? [rule.mode] : (defaultFiveVFiveScope ? ['team', '5v5'] : null)),
        rosterCombatantsPerSide: rule.rosterCombatantsPerSide
          || (defaultFiveVFiveScope ? 5 : null),
        supportedCurrentResourceValues: TOKEN_BOUNDARY_ARRAY_IS_ARRAY(rule.supportedCurrentResourceValues)
          ? tokenBoundaryArraySlice(rule.supportedCurrentResourceValues) : null,
        explicitCurrentResourceRequired: rule.explicitCurrentResourceRequired === true,
        explicitResourceMaxRequired: rule.explicitResourceMaxRequired === true,
        resourceMax: rule.resourceMax == null ? null : rule.resourceMax
      });
      tokenBoundaryMapSet(current.scopesByResource, resourceName, scopes);
    }
    tokenBoundaryMapSet(NON_ULTIMATE_RESOURCE_SKILLS, skillName, current);
  }
}

const CONDITIONAL_ATTACK_OUTCOME_CONTRACTS = TOKEN_BOUNDARY_OBJECT_FREEZE({
  'Spellbreaker Cut': TOKEN_BOUNDARY_OBJECT_FREEZE({
    hypothesisId: 'spellbreaker_cut_buff_removal',
    hypothesisStatus: 'bounded_symbolic_not_scored',
    hypothesisOptions: TOKEN_BOUNDARY_OBJECT_FREEZE([
      TOKEN_BOUNDARY_OBJECT_FREEZE({ id: 'bonus_not_applied', bonusApplied: false, evidenceClass: 'simulator_assumption' }),
      TOKEN_BOUNDARY_OBJECT_FREEZE({ id: 'bonus_applied', bonusApplied: true, bonusWhenBuffRemoved: 0.5,
        evidenceClass: 'simulator_assumption' })
    ]),
    reasonCode: 'spellbreaker_cut_outcome_unresolved',
    inputs: TOKEN_BOUNDARY_OBJECT_FREEZE(['eventTimeSpellbreakerCutBonusAppliedOutcome'])
  }),
  'Blessed Recovery': TOKEN_BOUNDARY_OBJECT_FREEZE({
    hypothesisId: 'blessed_recovery_cleanse_and_heal',
    hypothesisStatus: 'symbolic_numeric_outcome_unbounded',
    hypothesisOptions: TOKEN_BOUNDARY_OBJECT_FREEZE([
      TOKEN_BOUNDARY_OBJECT_FREEZE({ id: 'no_cleanse', cleanse: null, recipientHealAmounts: 'unresolved' }),
      TOKEN_BOUNDARY_OBJECT_FREEZE({ id: 'one_supported_cleanse', cleanseEffect: 'one_of_Poison_Frostfire_Elemental_Dominion_Death_Mark',
        cleanseRecipient: 'unresolved', recipientHealAmounts: 'unresolved' })
    ]),
    reasonCode: 'blessed_recovery_outcome_unresolved',
    inputs: TOKEN_BOUNDARY_OBJECT_FREEZE(['eventTimeBlessedRecoveryCleanseAndAppliedHealOutcome'])
  }),
  'Heaven Mercy': TOKEN_BOUNDARY_OBJECT_FREEZE({
    hypothesisId: 'heaven_mercy_caster_and_recipient_heals',
    hypothesisStatus: 'numeric_outcome_unbounded',
    hypothesisOptions: TOKEN_BOUNDARY_OBJECT_FREEZE([
      TOKEN_BOUNDARY_OBJECT_FREEZE({ id: 'no_heal_application', casterHealApplied: 0, recipientHeals: TOKEN_BOUNDARY_OBJECT_FREEZE([]) }),
      TOKEN_BOUNDARY_OBJECT_FREEZE({ id: 'heal_application_unbounded', casterHealApplied: 'unknown_positive_amount',
        recipientHealAmounts: 'unknown_zero_to_five_positive_amounts' })
    ]),
    reasonCode: 'heaven_mercy_outcome_unresolved',
    inputs: TOKEN_BOUNDARY_OBJECT_FREEZE(['completeRecipientHealAmounts', 'healMultiplierAndApplicationTiming'])
  })
});
function hasCapturedNoAdvancedResourceReadinessRule(skillName, skill) {
  const rule = NO_ADVANCED_RESOURCE_READINESS_SKILLS[skillName];
  if (!rule || !skill || skill.ultimate !== false
      || skill.kind !== rule.kind || skill.cost !== rule.tokenCost) return null;
  return NO_ADVANCED_RESOURCE_READINESS_RULES.evidence;
}

function hasCapturedNonUltimateResourceReadinessRule(skillName, actor, context = {}, roster = []) {
  const rule = tokenBoundaryMapGet(NON_ULTIMATE_RESOURCE_SKILLS, skillName);
  if (!rule) return null;
  // Use the Engine's canonical own-data identity contract. A null or
  // conflicting secondary alias is unknown rather than silently discarded
  // while a populated alias grants an R182/R187 readiness exception.
  let resourceName;
  try {
    resourceName = readAdvancedResourceName(actor);
  } catch (_unknownOrConflictingResourceIdentity) {
    return null;
  }
  const scopes = tokenBoundaryMapGet(rule.scopesByResource, resourceName) || [];
  for (let scopeIndex = 0; scopeIndex < scopes.length; scopeIndex += 1) {
    const scope = scopes[scopeIndex];
    if (scope.modes && !tokenBoundaryArrayIncludes(scope.modes, context.mode)) continue;
    if (scope.rosterCombatantsPerSide != null) {
      if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(roster)
          || roster.length !== scope.rosterCombatantsPerSide * 2) continue;
      let allyCount = 0;
      let enemyCount = 0;
      let rosterKnown = true;
      for (let unitIndex = 0; unitIndex < roster.length; unitIndex += 1) {
        const unit = roster[unitIndex];
        if (!unit || (unit.side !== 'ally' && unit.side !== 'enemy')) {
          rosterKnown = false;
          break;
        }
        if (unit.side === 'ally') allyCount += 1;
        else enemyCount += 1;
      }
      if (!rosterKnown || allyCount !== scope.rosterCombatantsPerSide
          || enemyCount !== scope.rosterCombatantsPerSide) continue;
    }
    if (scope.explicitCurrentResourceRequired || scope.explicitResourceMaxRequired
        || scope.supportedCurrentResourceValues) {
      let state;
      try {
        const resourceSnapshot = readAdvancedResourceNameAndState(actor);
        // The identity used to select this evidence scope must be the same
        // identity captured atomically with its numeric meter. A Proxy callback
        // between the initial name dispatch and this read cannot switch the
        // candidate to a different resource's readiness rule.
        if (resourceSnapshot.name !== resourceName) return null;
        state = resourceSnapshot;
      } catch (_unknownOrChangedResourceSnapshot) {
        continue;
      }
      if (scope.resourceMax != null && state.max !== scope.resourceMax) continue;
      if (scope.supportedCurrentResourceValues
          && !tokenBoundaryArrayIncludes(scope.supportedCurrentResourceValues, state.value)) continue;
    }
    return scope.evidence;
  }
  return null;
}

const AVAILABILITY_GATES = TOKEN_BOUNDARY_OBJECT_FREEZE([
  'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
  'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
]);
const AVAILABILITY_GATE_STATUSES = tokenBoundarySetFromArray(['satisfied', 'blocked', 'not_applicable', 'unknown']);
const RESERVED_ENVELOPE_FIELDS = tokenBoundarySetFromArray([
  'actorId', 'targetId', 'targetIds', 'targetCount', 'skill', 'legalityEvidence', 'catalogSource'
]);

function fail(code, message, details = {}) {
  const error = new TOKEN_BOUNDARY_ERROR(message);
  // Failure metadata is written onto a new Error only through captured own-data
  // definitions. Caller-controlled Proxy traps may have installed setters on
  // Error.prototype between module initialization and this rejection path.
  TOKEN_BOUNDARY_DEFINE_PROPERTY(error, 'code', {
    value: code, enumerable: true, writable: true, configurable: true
  });
  // All callers supply internal object literals, never caller-owned records.
  // Preserve Object.assign's enumerable own-data semantics without invoking
  // inherited setters or any accessor that might be introduced later.
  const detailKeys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(details);
  const detailLimit = detailKeys.length < 64 ? detailKeys.length : 64;
  for (let detailIndex = 0; detailIndex < detailLimit; detailIndex += 1) {
    const key = detailKeys[detailIndex];
    const descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(details, key);
    if (!descriptor || descriptor.enumerable !== true
        || !tokenBoundaryHasOwn(descriptor, 'value')) continue;
    TOKEN_BOUNDARY_DEFINE_PROPERTY(error, key, {
      value: descriptor.value, enumerable: true, writable: true, configurable: true
    });
  }
  throw error;
}

function tokenBoundaryDeepFreeze(value, seen = new TOKEN_BOUNDARY_WEAK_MAP_CONSTRUCTOR()) {
  if (value === null || typeof value !== 'object') return value;
  if (tokenBoundaryWeakMapGet(seen, value)) return value;
  tokenBoundaryWeakMapSet(seen, value, true);
  const keys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(value);
  for (let index = 0; index < keys.length; index += 1) {
    const descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(value, keys[index]);
    if (descriptor && tokenBoundaryHasOwn(descriptor, 'value')) {
      tokenBoundaryDeepFreeze(descriptor.value, seen);
    }
  }
  return TOKEN_BOUNDARY_OBJECT_FREEZE(value);
}

function tokenBoundaryClone(value) {
  if (typeof TOKEN_BOUNDARY_STRUCTURED_CLONE !== 'function') {
    fail('STRATEGY_NATIVE_ROSTER_CLONE_UNAVAILABLE',
      'native action admission requires a captured structuredClone implementation');
  }
  return TOKEN_BOUNDARY_STRUCTURED_CLONE(value);
}

function sourceNumericStateAllows(unit, field, allowedStates) {
  // R244 includes an HP source state for every roster row (including an
  // explicit "absent" state). Other callers may carry a partial
  // sourceFieldStates object for a different contract, such as offline token
  // provenance; do not mistake that for browser wire-type evidence.
  const states = unit?.sourceFieldStates;
  if (!states || typeof states !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(states)
      || !tokenBoundaryHasOwn(states, 'hp')) return true;
  return tokenBoundaryHasOwn(states, field)
    && tokenBoundaryArrayIncludes(allowedStates, states[field]);
}

function inspectInheritedDataDescriptor(value, field) {
  let prototype;
  try {
    prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(value);
  } catch (_reflectionError) {
    return { status: 'invalid', reason: 'reflection_failure' };
  }
  const seen = new TOKEN_BOUNDARY_SET_CONSTRUCTOR();
  let depth = 0;
  while (prototype !== null) {
    if (depth >= 32 || tokenBoundarySetHas(seen, prototype)) {
      return { status: 'invalid', reason: 'reflection_failure' };
    }
    tokenBoundarySetAdd(seen, prototype);
    depth += 1;
    let descriptor;
    try {
      descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(prototype, field);
    } catch (_reflectionError) {
      return { status: 'invalid', reason: 'reflection_failure' };
    }
    if (descriptor) return { status: 'present' };
    try {
      prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(prototype);
    } catch (_reflectionError) {
      return { status: 'invalid', reason: 'reflection_failure' };
    }
  }
  return { status: 'absent' };
}

/**
 * Snapshot action-envelope evidence without evaluating accessor-backed fields.
 * Evidence is descriptive metadata, not permission to execute caller getters.
 * Heal's source-evidence marker must be an own, nonempty string before its
 * effect outcome can be treated as complete.
 */
function snapshotActionEnvelopeEvidence(envelope) {
  const empty = status => ({
    value: {},
    healMultiplierStatus: status,
    healMultiplier: null
  });
  let evidenceDescriptor;
  try {
    evidenceDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(envelope, 'evidence');
  } catch (_reflectionError) {
    return empty('reflection_failure');
  }
  if (!evidenceDescriptor) return empty('missing');
  if (!tokenBoundaryHasOwn(evidenceDescriptor, 'value')) {
    return empty('non_data');
  }
  const source = evidenceDescriptor.value;
  if (!source || typeof source !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(source)) return empty('malformed');

  const value = {};
  let keys;
  try {
    keys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(source);
  } catch (_reflectionError) {
    return empty('reflection_failure');
  }
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    if (typeof key !== 'string') continue;
    let descriptor;
    try {
      descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(source, key);
    } catch (_reflectionError) {
      continue;
    }
    if (!descriptor || !descriptor.enumerable
        || !tokenBoundaryHasOwn(descriptor, 'value')) continue;
    const fieldValue = descriptor.value;
    if (fieldValue === null || tokenBoundaryArrayIncludes(['string', 'number', 'boolean'], typeof fieldValue)) {
      value[key] = fieldValue;
    }
  }

  let healDescriptor;
  try {
    healDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(source, 'healMultiplier');
  } catch (_reflectionError) {
    return { value, healMultiplierStatus: 'reflection_failure', healMultiplier: null };
  }
  if (!healDescriptor) return { value, healMultiplierStatus: 'missing', healMultiplier: null };
  if (!tokenBoundaryHasOwn(healDescriptor, 'value')) {
    return { value, healMultiplierStatus: 'non_data', healMultiplier: null };
  }
  if (typeof healDescriptor.value !== 'string' || !tokenBoundaryStringTrim(healDescriptor.value)) {
    return { value, healMultiplierStatus: 'blank_or_malformed', healMultiplier: null };
  }
  value.healMultiplier = healDescriptor.value;
  return { value, healMultiplierStatus: 'valid', healMultiplier: healDescriptor.value };
}

// A prior Revive shield clock is an optional native-state observation. Read
// only own/inherited descriptors: never invoke a getter or Proxy has trap.
// Missing remains unobserved and is not synthesized as zero.
function inspectOptionalReviveShieldTurns(unit) {
  let descriptor;
  try {
    descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'reviveShieldTurns');
  } catch (_reflectionError) {
    return { status: 'invalid', reason: 'reflection_failure' };
  }
  if (!descriptor) {
    const inherited = inspectInheritedTokenLedgerField(unit, 'reviveShieldTurns');
    if (inherited.status === 'invalid') return inherited;
    return inherited.status === 'present'
      ? { status: 'invalid', reason: 'inherited_property' }
      : { status: 'absent' };
  }
  if (!tokenBoundaryHasOwn(descriptor, 'value')) {
    return { status: 'invalid', reason: 'own_accessor' };
  }
  const value = descriptor.value;
  if (typeof value !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(value) || value < 0) {
    return { status: 'invalid', reason: 'malformed_value' };
  }
  return { status: 'valid', value };
}

/**
 * Preserve an invalid optional clock observation across the roster clone.
 *
 * structuredClone reads enumerable own accessors and drops non-enumerable and
 * inherited properties. Inspect the clock before cloning; replace only an
 * invalid clock descriptor with an inert own-data sentinel on a shallow
 * enumerable-property snapshot. This keeps the later catalog preflight
 * skill-local without executing the source getter or mistaking omission for
 * zero. Other roster fields retain their existing clone semantics.
 */
// Tokens and their optional maximum are consumed after the roster clone by the
// native candidate and transition ledgers. structuredClone reads enumerable
// own accessors and drops non-enumerable values. Inspect descriptors without
// executing getters or consulting page-owned reflection/iteration methods.
function inspectInheritedTokenLedgerField(record, field) {
  let prototype;
  try {
    prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(record);
  } catch (_reflectionError) {
    return { status: 'invalid', reason: 'reflection_failure' };
  }
  const visited = new TOKEN_BOUNDARY_ARRAY_CONSTRUCTOR();
  let depth = 0;
  while (prototype !== null) {
    if (depth >= 32) return { status: 'invalid', reason: 'reflection_failure' };
    for (let index = 0; index < visited.length; index += 1) {
      if (visited[index] === prototype) {
        return { status: 'invalid', reason: 'prototype_cycle' };
      }
    }
    TOKEN_BOUNDARY_DEFINE_PROPERTY(visited, TOKEN_BOUNDARY_STRING(depth), {
      value: prototype, enumerable: true, configurable: true, writable: true
    });
    let descriptor;
    try {
      descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(prototype, field);
    } catch (_reflectionError) {
      return { status: 'invalid', reason: 'reflection_failure' };
    }
    if (descriptor) return { status: 'present' };
    try {
      prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(prototype);
    } catch (_reflectionError) {
      return { status: 'invalid', reason: 'reflection_failure' };
    }
    depth += 1;
  }
  return { status: 'absent' };
}

function validateTokenLedgerDescriptorsBeforeRosterClone(rosterInput) {
  let lengthDescriptor;
  try {
    lengthDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(rosterInput, 'length');
  } catch (_reflectionError) {
    fail('STRATEGY_TOKEN_STATE_INVALID',
      'roster length descriptor could not be inspected before token-ledger validation',
      { field: 'roster', reason: 'reflection_failure' });
  }
  const length = lengthDescriptor?.value;
  if (!lengthDescriptor || !tokenBoundaryHasOwn(lengthDescriptor, 'value')
      || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(length) || length < 0 || length > 10000) {
    fail('STRATEGY_TOKEN_STATE_INVALID',
      'roster requires a bounded own-data length before token-ledger validation',
      { field: 'roster', reason: 'invalid_length' });
  }
  for (let unitIndex = 0; unitIndex < length; unitIndex += 1) {
    let unitDescriptor;
    try {
      unitDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(
        rosterInput, TOKEN_BOUNDARY_STRING(unitIndex)
      );
    } catch (_reflectionError) {
      fail('STRATEGY_TOKEN_STATE_INVALID',
        'roster token-ledger unit descriptor could not be inspected before cloning',
        { unitIndex, field: 'roster', reason: 'reflection_failure' });
    }
    if (!unitDescriptor || !tokenBoundaryHasOwn(unitDescriptor, 'value')) {
      fail('STRATEGY_TOKEN_STATE_INVALID',
        'roster token-ledger unit must remain an own data element before cloning',
        { unitIndex, field: 'roster', reason: 'missing_own_data' });
    }
    const unit = unitDescriptor.value;
    for (let fieldIndex = 0; fieldIndex < 2; fieldIndex += 1) {
      const field = fieldIndex === 0 ? 'tokens' : 'tokensMax';
      let descriptor;
      try {
        descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(unit, field);
      } catch (_reflectionError) {
        fail('STRATEGY_TOKEN_STATE_INVALID',
          'roster token-ledger field could not be inspected before cloning',
          { unitIndex, field, reason: 'reflection_failure' });
      }
      if (descriptor && !tokenBoundaryHasOwn(descriptor, 'value')) {
        fail('STRATEGY_TOKEN_STATE_INVALID',
          'roster token-ledger fields must be own data properties before cloning',
          { unitIndex, field, reason: 'accessor' });
      }
      if (descriptor && descriptor.enumerable !== true) {
        fail('STRATEGY_TOKEN_STATE_INVALID',
          'roster token-ledger fields must be enumerable so cloning preserves their values',
          { unitIndex, field, reason: 'non_enumerable' });
      }
      if (!descriptor) {
        const inherited = inspectInheritedTokenLedgerField(unit, field);
        if (inherited.status !== 'absent') {
          fail('STRATEGY_TOKEN_STATE_INVALID',
            'roster token-ledger fields must not be inherited before cloning',
            {
              unitIndex, field,
              reason: inherited.status === 'present' ? 'inherited' : 'reflection_failure'
            });
        }
      }
    }
  }
}

function snapshotReviveShieldClockBeforeRosterClone(rosterInput) {
  // Always detach the roster from caller Proxy objects before structuredClone.
  // Preserve enumerable own descriptors exactly except that an invalid or
  // inherited Revive clock is replaced by the established own-null sentinel.
  // All reflection and definition operations are module-captured because the
  // preceding token/identity inspections may have triggered page Proxy traps.
  let lengthDescriptor;
  try {
    lengthDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(rosterInput, 'length');
  } catch (_reflectionError) {
    fail('STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
      'native roster length could not be inspected while snapshotting Revive clock state');
  }
  const length = lengthDescriptor?.value;
  if (!lengthDescriptor || !tokenBoundaryHasOwn(lengthDescriptor, 'value')
      || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(length) || length < 0 || length > 10000) {
    fail('STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
      'native roster requires a bounded own-data length while snapshotting Revive clock state');
  }

  const safeRoster = new TOKEN_BOUNDARY_ARRAY_CONSTRUCTOR(length);
  for (let unitIndex = 0; unitIndex < length; unitIndex += 1) {
    let unitDescriptor;
    try {
      unitDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(
        rosterInput, TOKEN_BOUNDARY_STRING(unitIndex)
      );
    } catch (_reflectionError) {
      fail('STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
        'native roster unit could not be inspected while snapshotting Revive clock state',
        { unitIndex });
    }
    if (!unitDescriptor || !tokenBoundaryHasOwn(unitDescriptor, 'value')
        || unitDescriptor.enumerable !== true) {
      fail('STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
        'native roster unit must remain an own enumerable data element while snapshotting Revive clock state',
        { unitIndex });
    }
    const unit = unitDescriptor.value;
    if (!unit || typeof unit !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(unit)) {
      fail('STRATEGY_ROSTER_ID_INVALID',
        `roster unit ${unitIndex} must be a combatant record before cloning`);
    }
    // Revive-clock uncertainty is skill-local: quarantine that field with
    // the established null sentinel, but do not reject an otherwise valid
    // simulator combatant merely because it was created by the maintained
    // Engine constructor. Copy only own enumerable data into a fresh ordinary
    // record so custom prototypes and inherited properties never enter the
    // detached roster or structuredClone.
    const clock = inspectOptionalReviveShieldTurns(unit);
    const safeUnit = TOKEN_BOUNDARY_OBJECT_CREATE(TOKEN_BOUNDARY_OBJECT_PROTOTYPE);
    let ownKeys;
    try {
      ownKeys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(unit);
    } catch (_reflectionError) {
      fail('STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
        'native roster unit keys could not be inspected while snapshotting Revive clock state',
        { unitIndex });
    }
    for (let keyIndex = 0; keyIndex < ownKeys.length; keyIndex += 1) {
      const key = ownKeys[keyIndex];
      if (typeof key !== 'string') continue;
      // An invalid clock may be an accessor or inherited value. Do not retry
      // its descriptor after the initial inspection; replace it with null.
      if (clock.status === 'invalid' && key === 'reviveShieldTurns') continue;
      let propertyDescriptor;
      try {
        propertyDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(unit, key);
      } catch (_reflectionError) {
        fail('STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
          'native roster unit property could not be inspected while snapshotting Revive clock state',
          { unitIndex, field: key });
      }
      if (!propertyDescriptor || propertyDescriptor.enumerable !== true) continue;
      // Do not carry accessors onto the detached roster. structuredClone reads
      // enumerable getters, so descriptor-copying an accessor would defer a
      // caller-controlled read until after this boundary appears complete.
      if (!tokenBoundaryHasOwn(propertyDescriptor, 'value')) {
        fail('STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
          'native roster enumerable properties must be own data properties before cloning',
          { unitIndex, field: key });
      }
      try {
        TOKEN_BOUNDARY_DEFINE_PROPERTY(safeUnit, key, {
          value: propertyDescriptor.value,
          enumerable: true,
          configurable: true,
          writable: true
        });
      } catch (_reflectionError) {
        fail('STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
          'native roster unit property could not be copied while snapshotting Revive clock state',
          { unitIndex, field: key });
      }
    }
    if (clock.status === 'invalid') {
      TOKEN_BOUNDARY_DEFINE_PROPERTY(safeUnit, 'reviveShieldTurns', {
        value: null,
        enumerable: true,
        configurable: true,
        writable: true
      });
    }
    TOKEN_BOUNDARY_DEFINE_PROPERTY(safeRoster, TOKEN_BOUNDARY_STRING(unitIndex), {
      value: safeUnit,
      enumerable: true,
      configurable: true,
      writable: true
    });
  }
  return safeRoster;
}

function unitMap(roster) {
  const map = new Map();
  for (let index = 0; index < roster.length; index += 1) {
    const unit = roster[index];
    if (!unit || typeof unit !== 'object' || unit.id == null || unit.side == null) {
      throw new TypeError(`roster unit ${index} requires id and side`);
    }
    const id = normalizeNativeTargetIdentity(
      unit.id, `roster unit ${index} ID`, 'STRATEGY_ROSTER_ID_INVALID');
    if (tokenBoundaryMapHas(map, id)) throw new TypeError(`duplicate combatant id ${id}`);
    if (tokenBoundaryHasOwn(unit, 'slotVacant') && typeof unit.slotVacant !== 'boolean') {
      fail('STRATEGY_ROSTER_VACANCY_FLAG_INVALID', `roster unit ${id} slotVacant must be boolean when supplied`, { unitId: id });
    }
    if (unit.slotVacant === true && (unit.alive !== false || unit.hp !== 0)) {
      fail('STRATEGY_ROSTER_VACANCY_STATE_INVALID',
        `vacant roster unit ${id} must remain explicitly defeated with hp=0`, { unitId: id, alive: unit.alive, hp: unit.hp });
    }
    tokenBoundaryMapSet(map, id, unit);
  }
  return map;
}

const ULTIMATE_RESOURCE_KEYS = TOKEN_BOUNDARY_OBJECT_FREEZE(['resource', 'advancedResource', 'advanced_resource']);
const ULTIMATE_RESOURCE_MAX_KEYS = TOKEN_BOUNDARY_OBJECT_FREEZE(['resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max']);
const ULTIMATE_READINESS_EVIDENCE = 'research/ultimate_resource_readiness_research169_parts18-20.json';
// The skill book is the canonical fixed-cost runtime authority; the named-skill
// cohort is an independent historical cross-check. Token-proc/refund lifecycle
// semantics are a separate unresolved mechanic and are not evidence for this gate.
const TOKEN_AFFORDABILITY_EVIDENCE = TOKEN_BOUNDARY_OBJECT_FREEZE([
  'data/skill_book.json',
  'data/skill_cost_reference_2026-11-06.json'
]);

const STUN_OWNER_START_EVIDENCE = TOKEN_BOUNDARY_OBJECT_FREEZE([
  'research/owner_start_dot_stun_cohort_research63.json',
  'research/revive_stun_skip_research117.json'
]);

function validateActorStunActionBoundary(actor, actorId) {
  // A present value remains authoritative and must be well-formed. An absent
  // spectator field is not a game state: defer it to the required native
  // availability status gate, which uses same-response current-account turn
  // ownership and living actor state; observer can_act is not action authority.
  // This boundary can run after caller Proxy traps replaced page intrinsics,
  // so use the captured own-data, numeric and String operations.
  if (!tokenBoundaryHasOwn(actor, 'stunTurns') || actor.stunTurns == null) {
    return { status: 'deferred_to_native_status_gate', evidence: tokenBoundaryCopyArray(STUN_OWNER_START_EVIDENCE) };
  }
  if (typeof actor.stunTurns !== 'number'
      || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(actor.stunTurns)
      || actor.stunTurns < 0) {
    fail('STRATEGY_STUN_STATE_INVALID',
      `actor ${actorId} has a malformed supplied stunTurns value`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), stunTurns: actor.stunTurns, evidence: tokenBoundaryCopyArray(STUN_OWNER_START_EVIDENCE) });
  }
  if (actor.stunTurns > 0) {
    fail('STRATEGY_ACTOR_STUNNED_OWNER_START_REQUIRED',
      `actor ${actorId} still has ${actor.stunTurns} Stun charge(s); native owner-start preparation must process DOTs and consume/skip Stun before legal actions`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), stunTurns: actor.stunTurns, evidence: tokenBoundaryCopyArray(STUN_OWNER_START_EVIDENCE), preparation: 'src/core/native_turn_preparation.js' });
  }
  return { status: 'satisfied', evidence: tokenBoundaryCopyArray(STUN_OWNER_START_EVIDENCE) };
}

function validateCanonicalSkillTokenCost(skill) {
  const canonicalCost = skillBook().skills?.[skill.name]?.cost;
  if (!TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(canonicalCost) || canonicalCost < 0) {
    fail('STRATEGY_SKILL_COST_RULE_MISSING', `${skill.name} has no fixed token cost in the canonical skill book`);
  }
  if (skill.cost !== canonicalCost) {
    fail('STRATEGY_SKILL_COST_RULE_MISMATCH', `${skill.name} catalog cost conflicts with data/skill_book.json`, {
      canonicalCost, suppliedCost: skill.cost
    });
  }
  return TOKEN_BOUNDARY_OBJECT_FREEZE({ source: 'data/skill_book.json', baseCost: canonicalCost,
    effectiveCost: canonicalCost, costMultiplier: 1, scaledCost: canonicalCost });
}

function validateNativeActorTokenLedgerStateBeforeProviders(actor, actorId) {
  let tokensDescriptor;
  try {
    tokensDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(actor, 'tokens');
  } catch (_reflectionError) {
    fail('STRATEGY_TOKEN_STATE_INVALID',
      `actor ${actorId} token balance descriptor could not be inspected before provider callbacks`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), field: 'tokens', reason: 'reflection_failure' });
  }
  if (!tokensDescriptor || !tokenBoundaryHasOwn(tokensDescriptor, 'value')
      || tokensDescriptor.enumerable !== true) {
    fail('STRATEGY_TOKEN_STATE_INVALID',
      `actor ${actorId} requires an own enumerable token balance before provider callbacks`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), field: 'tokens',
        reason: tokensDescriptor ? 'not_own_enumerable_data' : 'missing_own_data' });
  }
  const tokens = tokensDescriptor.value;
  if (typeof tokens !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(tokens) || tokens < 0) {
    fail('STRATEGY_TOKEN_STATE_INVALID',
      `actor ${actorId} requires a nonnegative safe-integer token balance before provider callbacks`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), field: 'tokens',
        reason: 'not_nonnegative_safe_integer' });
  }

  let tokensMaxDescriptor;
  try {
    tokensMaxDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(actor, 'tokensMax');
  } catch (_reflectionError) {
    fail('STRATEGY_TOKEN_STATE_INVALID',
      `actor ${actorId} token maximum descriptor could not be inspected before provider callbacks`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), field: 'tokensMax', reason: 'reflection_failure' });
  }
  // A truly absent maximum and the established own-null sentinel may be
  // completed by an explicit validated transition cap. Other present values
  // must already describe a valid positive integer cap.
  if (tokensMaxDescriptor) {
    if (!tokenBoundaryHasOwn(tokensMaxDescriptor, 'value') || tokensMaxDescriptor.enumerable !== true) {
      fail('STRATEGY_TOKEN_STATE_INVALID',
        `actor ${actorId} token maximum must be an own enumerable data property`,
        { actorId: TOKEN_BOUNDARY_STRING(actorId), field: 'tokensMax',
          reason: 'not_own_enumerable_data' });
    }
    const tokensMax = tokensMaxDescriptor.value;
    if (tokensMax === undefined) {
      fail('STRATEGY_TOKEN_STATE_INVALID',
        `actor ${actorId} token maximum is present as undefined rather than a valid value or nullable sentinel`,
        { actorId: TOKEN_BOUNDARY_STRING(actorId), field: 'tokensMax',
          reason: 'undefined_own_data' });
    }
    if (tokensMax !== null) {
      if (typeof tokensMax !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(tokensMax)
          || tokensMax <= 0) {
        fail('STRATEGY_TOKEN_STATE_INVALID',
          `actor ${actorId} token maximum must be a positive safe integer or the established null sentinel`,
          { actorId: TOKEN_BOUNDARY_STRING(actorId), field: 'tokensMax',
            reason: 'not_positive_safe_integer' });
      }
      if (tokens > tokensMax) {
        fail('STRATEGY_TOKEN_STATE_INVALID',
          `actor ${actorId} token balance exceeds its declared maximum`,
          { actorId: TOKEN_BOUNDARY_STRING(actorId), field: 'tokensMax',
            reason: 'balance_exceeds_max', tokens, tokensMax });
      }
    }
  }
}

function deriveTokenAffordabilityPreflight(actor, skill, actorId) {
  const costRef = validateCanonicalSkillTokenCost(skill);
  if (!tokenBoundaryHasOwn(actor, 'tokens')
      || typeof actor.tokens !== 'number'
      || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(actor.tokens)
      || actor.tokens < 0) {
    fail('STRATEGY_TOKEN_STATE_INVALID',
      `actor ${actorId} requires an explicit nonnegative safe-integer token balance before legal-action generation`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), tokens: actor.tokens, evidence: tokenBoundaryCopyArray(TOKEN_AFFORDABILITY_EVIDENCE) });
  }
  const requiredTokens = costRef.effectiveCost;
  const affordable = actor.tokens >= requiredTokens;
  return {
    status: affordable ? 'satisfied' : 'blocked',
    currentTokens: actor.tokens,
    requiredTokens,
    remainingAfterCost: affordable ? actor.tokens - requiredTokens : null,
    evidence: tokenBoundaryCopyArray(TOKEN_AFFORDABILITY_EVIDENCE)
  };
}

function deriveUltimateReadinessGate(actor, skill, actorId) {
  const currentFields = tokenBoundaryArrayFilter(ULTIMATE_RESOURCE_KEYS, key => tokenBoundaryHasOwn(actor, key)
    && actor[key] != null);
  const maxFields = tokenBoundaryArrayFilter(ULTIMATE_RESOURCE_MAX_KEYS, key => tokenBoundaryHasOwn(actor, key)
    && actor[key] != null);
  if (!currentFields.length || !maxFields.length) {
    fail('STRATEGY_ULTIMATE_RESOURCE_STATE_MISSING',
      `${skill.name} requires explicit current and maximum advanced-resource fields for ${actorId}`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), currentFields, maxFields, requiredCurrentFields: ULTIMATE_RESOURCE_KEYS, requiredMaxFields: ULTIMATE_RESOURCE_MAX_KEYS });
  }
  const declaredMaxima = tokenBoundaryArrayMap(maxFields, key => actor[key]);
  if (tokenBoundaryArraySome(declaredMaxima, value => typeof value !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(value) || value < 0)
      || tokenBoundaryArraySome(declaredMaxima, value => value !== declaredMaxima[0])) {
    fail('STRATEGY_ULTIMATE_RESOURCE_STATE_INVALID',
      `advanced-resource maximum aliases for ${actorId}:${skill.name} are invalid or disagree`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), maxFields: tokenBoundaryObjectFromEntries(tokenBoundaryArrayMap(maxFields, key => [key, actor[key]])) });
  }
  let state;
  try {
    state = readAdvancedResource(actor);
  } catch (cause) {
    fail('STRATEGY_ULTIMATE_RESOURCE_STATE_INVALID',
      `advanced-resource state for ${actorId}:${skill.name} is invalid or inconsistent`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), causeCode: cause.code || null, cause: cause.message });
  }
  if (state.max !== 100) {
    fail('STRATEGY_ULTIMATE_RESOURCE_MAX_UNSUPPORTED',
      `${skill.name} full-meter readiness is only capture-certified on a 100-point advanced-resource scale`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), resource: state.value, max: state.max, supportedMax: 100 });
  }
  const ready = state.value === 100;
  return {
    status: ready ? 'satisfied' : 'blocked',
    evidence: ULTIMATE_READINESS_EVIDENCE,
    ...(ready ? {} : { reason: `advanced resource is ${state.value}/100; ultimate requires 100/100` })
  };
}

function snapshotAvailabilityOwnDataRecord(value, label, code, { allowMissing = false } = {}) {
  if (value == null && allowMissing) return value;
  if (!value || typeof value !== 'object') {
    fail(code, label + ' must be an ordinary or null-prototype own-data record');
  }

  let isArray;
  try {
    isArray = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(value);
  } catch (_reflectionError) {
    fail(code, label + ' array identity could not be inspected');
  }
  if (isArray) fail(code, label + ' must be an ordinary or null-prototype own-data record');

  let prototype;
  let keys;
  try {
    prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(value);
    keys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(value);
  } catch (_reflectionError) {
    fail(code, label + ' could not be inspected without executing property access');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    fail(code, label + ' must be an ordinary or null-prototype own-data record');
  }
  if (keys.length > 64) {
    fail(code, label + ' exceeds the own-property count limit');
  }

  const detached = TOKEN_BOUNDARY_OBJECT_CREATE(null);
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    if (typeof key !== 'string') {
      fail(code, label + ' may not contain symbol-keyed fields');
    }
    let descriptor;
    try {
      descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
    } catch (_reflectionError) {
      fail(code, label + '.' + key + ' descriptor could not be inspected');
    }
    if (!descriptor
        || !tokenBoundaryHasOwn(descriptor, 'value')
        || descriptor.enumerable !== true) {
      fail(code, label + '.' + key + ' must be an own enumerable data property');
    }
    TOKEN_BOUNDARY_DEFINE_PROPERTY(detached, key, {
      value: descriptor.value, enumerable: true, writable: true, configurable: true
    });
  }
  return detached;
}

// Availability callback output is read by both the strict decision-binding
// verifier and the seven-gate validator. Snapshot every record they consume
// before either path reads it; otherwise an accessor/Proxy can return different
// status, gate or binding values to each consumer.
function snapshotAvailabilityProviderResult(value, { includeDecisionBinding = false } = {}) {
  const code = 'STRATEGY_SKILL_AVAILABILITY_RESULT_INVALID';
  const result = snapshotAvailabilityOwnDataRecord(
    value, 'availability provider result', code);
  if (!result || typeof result !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(result)) return result;

  let snapshot = result;
  if (tokenBoundaryHasOwn(result, 'gates')) {
    const gates = snapshotAvailabilityOwnDataRecord(
      result.gates, 'availability provider gates', code);
    if (gates && typeof gates === 'object' && !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(gates)) {
      const gateSnapshot = { ...gates };
      for (let gateIndex = 0; gateIndex < AVAILABILITY_GATES.length; gateIndex += 1) {
    const gateName = AVAILABILITY_GATES[gateIndex];
        if (!tokenBoundaryHasOwn(gates, gateName)) continue;
        gateSnapshot[gateName] = snapshotAvailabilityOwnDataRecord(
          gates[gateName], 'availability provider gate ' + gateName, code);
      }
      snapshot = { ...snapshot, gates: gateSnapshot };
    } else {
      snapshot = { ...snapshot, gates };
    }
  }

  if (includeDecisionBinding
      && tokenBoundaryHasOwn(snapshot, 'decisionBinding')) {
    snapshot = {
      ...snapshot,
      decisionBinding: snapshotAvailabilityOwnDataRecord(
        snapshot.decisionBinding, 'availability provider decision binding', code,
        { allowMissing: true })
    };
  }
  return snapshot;
}

function validateStatus(result, skill, actorId, actor, context = {}, roster = [], unresolvedAvailabilityPolicy = 'error') {
  if (!tokenBoundaryArrayIncludes(['error', 'exclude_skill'], unresolvedAvailabilityPolicy)) {
    throw new TypeError("unresolvedAvailabilityPolicy must be 'error' or 'exclude_skill'");
  }
  const skillName = skill.name;
  if (!result || typeof result !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(result)) {
    fail('STRATEGY_SKILL_AVAILABILITY_UNDECLARED', `availability provider must return a status for ${actorId}:${skillName}`);
  }
  const allowedTopLevel = tokenBoundarySetFromArray(['status', 'evidence', 'gates']);
  const unknownTopLevel = tokenBoundaryArrayFilter(TOKEN_BOUNDARY_OBJECT_KEYS(result), key => !tokenBoundarySetHas(allowedTopLevel, key));
  if (unknownTopLevel.length) {
    fail('STRATEGY_SKILL_AVAILABILITY_FIELDS_INVALID',
      `availability for ${actorId}:${skillName} contains unsupported fields: ${tokenBoundaryArrayJoin(tokenBoundaryArraySort(unknownTopLevel), ', ')}`,
      { fields: tokenBoundaryArraySort(unknownTopLevel) });
  }
  if (!tokenBoundaryArrayIncludes(['available', 'unavailable', 'unknown'], result.status)) {
    fail('STRATEGY_SKILL_AVAILABILITY_INVALID', `availability for ${actorId}:${skillName} must be available, unavailable, or unknown`);
  }
  if (typeof result.evidence !== 'string' || !tokenBoundaryStringTrim(result.evidence)) {
    fail('STRATEGY_SKILL_AVAILABILITY_EVIDENCE_MISSING', `availability for ${actorId}:${skillName} requires top-level evidence`);
  }
  if (!result.gates || typeof result.gates !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(result.gates)) {
    fail('STRATEGY_SKILL_AVAILABILITY_GATES_MISSING',
      `availability for ${actorId}:${skillName} requires explicit assessments for all eligibility gates`,
      { requiredGates: tokenBoundaryArraySlice(AVAILABILITY_GATES) });
  }
  const missingGates = tokenBoundaryArrayFilter(AVAILABILITY_GATES, key => !tokenBoundaryHasOwn(result.gates, key));
  const unknownGates = tokenBoundaryArrayFilter(TOKEN_BOUNDARY_OBJECT_KEYS(result.gates), key => !tokenBoundaryArrayIncludes(AVAILABILITY_GATES, key));
  if (missingGates.length || unknownGates.length) {
    fail('STRATEGY_SKILL_AVAILABILITY_GATES_INVALID',
      `availability gates for ${actorId}:${skillName} must contain the exact required gate set`,
      { missingGates, unknownGates: tokenBoundaryArraySort(unknownGates) });
  }

  const gates = {};
  for (let gateIndex = 0; gateIndex < AVAILABILITY_GATES.length; gateIndex += 1) {
    const gateName = AVAILABILITY_GATES[gateIndex];
    const gate = result.gates[gateName];
    if (!gate || typeof gate !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(gate)) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_INVALID',
        `availability gate ${gateName} for ${actorId}:${skillName} must be an object`, { gate: gateName });
    }
    const allowedGateFields = tokenBoundarySetFromArray(['status', 'evidence', 'reason']);
    const extraGateFields = tokenBoundaryArrayFilter(TOKEN_BOUNDARY_OBJECT_KEYS(gate), key => !tokenBoundarySetHas(allowedGateFields, key));
    if (extraGateFields.length) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_FIELDS_INVALID',
        `availability gate ${gateName} for ${actorId}:${skillName} contains unsupported fields`,
        { gate: gateName, fields: tokenBoundaryArraySort(extraGateFields) });
    }
    if (!tokenBoundarySetHas(AVAILABILITY_GATE_STATUSES, gate.status)) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_STATUS_INVALID',
        `availability gate ${gateName} for ${actorId}:${skillName} has an invalid status`,
        { gate: gateName, status: gate.status });
    }
    if (typeof gate.evidence !== 'string' || !tokenBoundaryStringTrim(gate.evidence)) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_EVIDENCE_MISSING',
        `availability gate ${gateName} for ${actorId}:${skillName} requires evidence`, { gate: gateName });
    }
    if (gate.reason != null && (typeof gate.reason !== 'string' || !tokenBoundaryStringTrim(gate.reason))) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_REASON_INVALID',
        `availability gate ${gateName} for ${actorId}:${skillName} reason must be a nonempty string when supplied`,
        { gate: gateName });
    }
    if (tokenBoundaryArrayIncludes(['blocked', 'unknown'], gate.status) && !gate.reason) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_REASON_MISSING',
        `availability gate ${gateName} for ${actorId}:${skillName} requires a reason when blocked or unknown`,
        { gate: gateName, status: gate.status });
    }
    gates[gateName] = { status: gate.status, evidence: gate.evidence, ...(gate.reason ? { reason: gate.reason } : {}) };
  }

  if (!skill.ultimate && gates.ultimateReadiness.status !== 'not_applicable') {
    fail('STRATEGY_SKILL_ULTIMATE_GATE_UNEXPECTED',
      `${skillName} is not marked ultimate but its ultimateReadiness gate must be not_applicable`,
      { status: gates.ultimateReadiness.status });
  }

  // The native catalog owns the observed full-meter precondition for
  // ultimates. R182/R187 non-ultimate exceptions are scoped to exact
  // (skill, advanced-resource name) pairs observed at zero before consumption
  // or with an immediately preceding support action before the grant row. R188's
  // Judgment Bash/Oath exception is additionally restricted to explicit solo
  // context and an exact 1v1 roster. The actor must explicitly identify its
  // resource; absent, conflicting, or unobserved names remain provider-owned.
  // This never waives cooldown, charges, status, mode, target, or skill-specific
  // restrictions. R189 separately marks Heal/Revive advanced-resource readiness
  // not applicable because the action rows themselves carry only fixed token
  // costs and no advanced-resource fields; this does not infer their other gates.
  const declaredResourceReadiness = gates.resourceReadiness.status;
  const nonUltimateResourceEvidence = !skill.ultimate
    ? hasCapturedNonUltimateResourceReadinessRule(skillName, actor, context, roster) : null;
  const noAdvancedResourceEvidence = !skill.ultimate
    ? hasCapturedNoAdvancedResourceReadinessRule(skillName, skill) : null;
  const nativeNonUltimateResourceRule = Boolean(nonUltimateResourceEvidence || noAdvancedResourceEvidence);
  if (nativeNonUltimateResourceRule) {
    const evidence = noAdvancedResourceEvidence || nonUltimateResourceEvidence;
    gates.resourceReadiness = {
      status: 'not_applicable',
      evidence: `${evidence}#skills/${skillName}`
    };
  }
  if (skill.ultimate) {
    try {
      gates.ultimateReadiness = deriveUltimateReadinessGate(actor, skill, actorId);
    } catch (cause) {
      // Missing advanced-resource identity/state, or a non-100 maximum, makes
      // this ultimate's readiness unobservable. In the opt-in partial mode we
      // quarantine this skill only; malformed/conflicting numeric state still
      // remains a hard error.
      if (unresolvedAvailabilityPolicy === 'exclude_skill'
          && tokenBoundaryArrayIncludes(['STRATEGY_ULTIMATE_RESOURCE_STATE_MISSING', 'STRATEGY_ULTIMATE_RESOURCE_MAX_UNSUPPORTED'], cause?.code)) {
        gates.ultimateReadiness = {
          status: 'unknown', evidence: ULTIMATE_READINESS_EVIDENCE,
          reason: `native ultimate readiness cannot be derived: ${cause.message}`
        };
      } else {
        throw cause;
      }
    }
  }

  const providerOwnedGates = tokenBoundaryArrayFilter(AVAILABILITY_GATES, name => name !== 'ultimateReadiness');
  const providerBlocked = tokenBoundaryArrayFilter(providerOwnedGates, name => gates[name].status === 'blocked');
  const providerUnresolved = tokenBoundaryArrayFilter(providerOwnedGates, name => gates[name].status === 'unknown');
  const statusWasBasedOnlyOnNativeResourceGate = nativeNonUltimateResourceRule
    && tokenBoundaryArrayIncludes(['blocked', 'unknown'], declaredResourceReadiness)
    && providerBlocked.length === 0 && providerUnresolved.length === 0
    && tokenBoundaryArrayIncludes(['unknown', 'unavailable'], result.status);

  // The callback owns six gates. Ultimate readiness is derived from the
  // Engine's exact current/max resource state and is intentionally excluded
  // from callback aggregate-status parity. A proven block on either source
  // dominates uncertainty; otherwise any unresolved gate quarantines only
  // this skill in opt-in mode.
  const expectedProviderStatus = providerBlocked.length ? 'unavailable'
    : providerUnresolved.length ? 'unknown' : 'available';
  if (result.status !== expectedProviderStatus && !statusWasBasedOnlyOnNativeResourceGate) {
    fail('STRATEGY_SKILL_AVAILABILITY_STATUS_MISMATCH',
      `availability status for ${actorId}:${skillName} must be ${expectedProviderStatus} based on provider-owned gates`,
      { declaredStatus: result.status, derivedStatus: expectedProviderStatus, blockedGates: providerBlocked, unresolvedGates: providerUnresolved });
  }
  if (providerUnresolved.length && unresolvedAvailabilityPolicy !== 'exclude_skill' && providerBlocked.length === 0) {
    fail('STRATEGY_SKILL_AVAILABILITY_UNRESOLVED',
      `availability for ${actorId}:${skillName} has unresolved eligibility gates: ${tokenBoundaryArrayJoin(providerUnresolved, ', ')}`,
      { unresolvedGates: providerUnresolved, reasons: tokenBoundaryObjectFromEntries(tokenBoundaryArrayMap(providerUnresolved, name => [name, gates[name].reason])) });
  }
  const nativeUltimateBlocked = Boolean(skill.ultimate && gates.ultimateReadiness.status === 'blocked');
  const nativeUltimateUnknown = Boolean(skill.ultimate && gates.ultimateReadiness.status === 'unknown');
  const allBlocked = providerBlocked.length > 0 || nativeUltimateBlocked;
  const unresolvedGates = tokenBoundaryArraySlice(providerUnresolved);
  if (nativeUltimateUnknown) tokenBoundaryArrayPush(unresolvedGates, 'ultimateReadiness');
  if (nativeUltimateUnknown && unresolvedAvailabilityPolicy !== 'exclude_skill' && !allBlocked) {
    fail('STRATEGY_SKILL_AVAILABILITY_UNRESOLVED',
      `native ultimate readiness for ${actorId}:${skillName} is unresolved`,
      { unresolvedGates, reason: gates.ultimateReadiness.reason });
  }
  return {
    status: allBlocked ? 'unavailable' : unresolvedGates.length ? 'unknown' : 'available',
    evidence: result.evidence, gates, unresolvedGates
  };
}

const { aegisRecipientSetKey, listAegisRecipientSets } = __require('src/actions/aegis_recipient_sets_shared.js');

function normalizeNativeTargetIdentity(value, label, code = 'STRATEGY_TARGET_SPEC_ID_INVALID') {
  if (typeof value === 'string') {
    if (TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_STRING_TRIM, value, [])) return value;
  } else if (typeof value === 'number' && TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(value)) {
    // Preserve legacy primitive numeric IDs used by offline Native callers.
    // Never coerce caller objects or boxed primitives: conversion may execute
    // attacker-controlled Symbol.toPrimitive/valueOf/toString code.
    return TOKEN_BOUNDARY_STRING(value);
  }
  fail(code, label + ' must be a nonempty primitive string or safe-integer numeric identity');
}

function validateNativeRosterIdentitiesBeforeClone(roster, options = {}) {
  const requirePlainUnitRecords = options.requirePlainUnitRecords !== false;
  let isArray;
  try {
    isArray = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(roster);
  } catch (_) {
    fail('STRATEGY_ROSTER_ID_INVALID', 'roster array identity could not be inspected before cloning');
  }
  if (!isArray) fail('STRATEGY_ROSTER_ID_INVALID', 'roster must be an array before cloning');

  let lengthDescriptor;
  try {
    lengthDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(roster, 'length');
  } catch (_) {
    fail('STRATEGY_ROSTER_ID_INVALID', 'roster length descriptor could not be inspected before cloning');
  }
  if (!lengthDescriptor
      || !tokenBoundaryHasOwn(lengthDescriptor, 'value')
      || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0
      || lengthDescriptor.value > 10000
      || lengthDescriptor.enumerable !== false
      || lengthDescriptor.configurable !== false) {
    fail('STRATEGY_ROSTER_ID_INVALID', 'roster must have a bounded own array length before cloning');
  }
  const length = lengthDescriptor.value;

  let prototype;
  let keys;
  try {
    prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(roster);
    keys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(roster);
  } catch (_) {
    fail('STRATEGY_ROSTER_ID_INVALID', 'roster prototype or own keys could not be inspected before cloning');
  }
  if (prototype !== TOKEN_BOUNDARY_ARRAY_PROTOTYPE || keys.length !== length + 1) {
    fail('STRATEGY_ROSTER_ID_INVALID', 'roster must be a dense ordinary array before cloning');
  }
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    if (key === 'length') continue;
    if (typeof key !== 'string') {
      fail('STRATEGY_ROSTER_ID_INVALID', 'roster must contain only dense in-range indexes before cloning');
    }
    const numericIndex = TOKEN_BOUNDARY_NUMBER(key);
    if (!TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(numericIndex)
        || numericIndex < 0
        || TOKEN_BOUNDARY_STRING(numericIndex) !== key
        || numericIndex >= length) {
      fail('STRATEGY_ROSTER_ID_INVALID', 'roster must contain only dense in-range indexes before cloning');
    }
  }

  for (let index = 0; index < length; index += 1) {
    let unitDescriptor;
    try {
      unitDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(roster, TOKEN_BOUNDARY_STRING(index));
    } catch (_) {
      fail('STRATEGY_ROSTER_ID_INVALID', `roster unit ${index} descriptor could not be inspected before cloning`);
    }
    if (!unitDescriptor || !tokenBoundaryHasOwn(unitDescriptor, 'value')
        || unitDescriptor.enumerable !== true) {
      fail('STRATEGY_ROSTER_ID_INVALID', `roster unit ${index} must be an own enumerable data element before cloning`);
    }
    const unit = unitDescriptor.value;
    if (!unit || typeof unit !== 'object') {
      fail('STRATEGY_ROSTER_ID_INVALID', `roster unit ${index} must be a combatant record before cloning`);
    }
    if (requirePlainUnitRecords) {
      let isPlainRecord = false;
      try {
        const unitIsArray = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(unit);
        if (!unitIsArray) {
          const unitPrototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(unit);
          if (unitPrototype === null) {
            isPlainRecord = true;
          } else {
            // Accept ordinary records from another JavaScript realm (for
            // example, an isolated userscript host) without accepting class
            // instances or records with arbitrary custom prototypes.
            const prototypeParent = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(unitPrototype);
            const constructorDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(unitPrototype, 'constructor');
            if (prototypeParent === null
                && constructorDescriptor
                && tokenBoundaryHasOwn(constructorDescriptor, 'value')
                && typeof constructorDescriptor.value === 'function') {
              const constructorPrototypeDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(
                constructorDescriptor.value, 'prototype');
              isPlainRecord = Boolean(constructorPrototypeDescriptor
                && tokenBoundaryHasOwn(constructorPrototypeDescriptor, 'value')
                && constructorPrototypeDescriptor.value === unitPrototype);
            }
          }
        }
      } catch (_) {
        fail('STRATEGY_ROSTER_ID_INVALID',
          `roster unit ${index} record identity could not be inspected before cloning`);
      }
      if (!isPlainRecord) {
        fail('STRATEGY_ROSTER_ID_INVALID',
          `roster unit ${index} must be a plain combatant record before cloning`);
      }
    }
    let idDescriptor;
    try {
      idDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(unit, 'id');
    } catch (_) {
      fail('STRATEGY_ROSTER_ID_INVALID', `roster unit ${index} ID descriptor could not be inspected before cloning`);
    }
    if (!idDescriptor || !tokenBoundaryHasOwn(idDescriptor, 'value')
        || idDescriptor.enumerable !== true || idDescriptor.value == null) {
      fail('STRATEGY_ROSTER_ID_INVALID',
        `roster unit ${index} requires an own enumerable data ID before cloning`);
    }
    normalizeNativeTargetIdentity(
      idDescriptor.value, `roster unit ${index} ID`, 'STRATEGY_ROSTER_ID_INVALID');
  }
}

const MAX_NATIVE_TARGET_RECORD_PROPERTIES = 64;
const MAX_NATIVE_TARGET_ARRAY_LENGTH = 10000;

function readOwnDataTargetRecord(value, label, code) {
  if (!value || typeof value !== 'object') {
    fail(code, label + ' must be a plain own-data record');
  }
  let isArray;
  let prototype;
  let keys;
  try {
    isArray = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(value);
    if (!isArray) prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(value);
  } catch (_) {
    fail(code, label + ' record identity or prototype could not be inspected');
  }
  if (isArray || (prototype !== Object.prototype && prototype !== null)) {
    fail(code, label + ' must be a plain own-data record');
  }
  try {
    keys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(value);
  } catch (_) {
    fail(code, label + ' own keys could not be inspected');
  }
  if (keys.length > MAX_NATIVE_TARGET_RECORD_PROPERTIES) {
    fail(code, label + ' exceeds the own-property count limit');
  }
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    if (typeof key !== 'string') fail(code, label + ' may not contain symbol-keyed fields');
    if (key.length > 256) fail(code, label + ' property names must not exceed 256 characters');
  }
  const result = TOKEN_BOUNDARY_OBJECT_CREATE(null);
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    let descriptor;
    try {
      descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(value, key);
    } catch (_) {
      fail(code, label + '.' + key + ' descriptor could not be inspected');
    }
    if (!descriptor || !tokenBoundaryHasOwn(descriptor, 'value')
        || descriptor.enumerable !== true) {
      fail(code, label + '.' + key + ' must be an own enumerable data property');
    }
    TOKEN_BOUNDARY_DEFINE_PROPERTY(result, key, {
      value: descriptor.value, enumerable: true, writable: false, configurable: false
    });
  }
  return result;
}

function readOwnDataTargetArray(value, label, code, maxLength = MAX_NATIVE_TARGET_ARRAY_LENGTH, primitiveIdentity = false) {
  let isArray;
  try {
    isArray = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(value);
  } catch (_) {
    fail(code, label + ' array identity could not be inspected');
  }
  if (!isArray) fail(code, label + ' must be an array');

  let lengthDescriptor;
  try {
    lengthDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
  } catch (_) {
    fail(code, label + ' array length descriptor could not be inspected');
  }
  if (!lengthDescriptor
      || !tokenBoundaryHasOwn(lengthDescriptor, 'value')
      || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0
      || lengthDescriptor.value > maxLength
      || lengthDescriptor.enumerable !== false
      || lengthDescriptor.configurable !== false) {
    fail(code, label + ' must have a bounded own array length');
  }
  const length = lengthDescriptor.value;

  let prototype;
  let keys;
  try {
    prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(value);
    keys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(value);
  } catch (_) {
    fail(code, label + ' array prototype or own keys could not be inspected');
  }
  if (prototype !== Array.prototype) {
    fail(code, label + ' must be an ordinary array');
  }
  if (keys.length > length + 1) {
    fail(code, label + ' own-key count exceeds its dense-array length');
  }
  if (keys.length !== length + 1) {
    fail(code, label + ' must be a dense array without extra properties');
  }
  for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
    if (key === 'length') continue;
    const index = tokenBoundaryArrayIndexFromKey(key, length);
    if (index < 0) fail(code, label + ' must not contain non-index array properties');
    if (!TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(index) || index >= length) {
      fail(code, label + ' must contain only in-range array indexes');
    }
  }

  const rows = [];
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try {
      descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(value, TOKEN_BOUNDARY_STRING(index));
    } catch (_) {
      fail(code, label + '[' + index + '] descriptor could not be inspected');
    }
    if (!descriptor || !tokenBoundaryHasOwn(descriptor, 'value')
        || descriptor.enumerable !== true) {
      fail(code, label + '[' + index + '] must be an own enumerable data element');
    }
    if (primitiveIdentity
        && !((typeof descriptor.value === 'string' && tokenBoundaryStringTrim(descriptor.value))
          || (typeof descriptor.value === 'number' && TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(descriptor.value)))) {
      fail(code, label + '[' + index + '] must be a nonempty primitive string or safe-integer numeric identity');
    }
    tokenBoundaryArrayPush(rows, descriptor.value);
  }
  if (primitiveIdentity) {
    // Once all slots are primitive, this check rejects Proxy arrays without
    // allowing structured cloning to execute getters on object-valued IDs.
    try {
      tokenBoundaryClone(value);
    } catch (_) {
      fail(code, label + ' must be an ordinary cloneable own-data array');
    }
  }
  return rows;
}

function snapshotTargetProviderResult(value, skillName) {
  const code = 'STRATEGY_TARGET_PROVIDER_RESULT_INVALID';
  const failResult = (path, detail) => {
    // The provider-result snapshot is the first trust boundary for metadata.
    // Preserve metadata's typed contract even when its nested accessor or
    // malformed graph is rejected before validateTargetSpec() is reached.
    const metadataCode = tokenBoundaryStringIncludes(path,'.metadata')
      ? 'STRATEGY_TARGET_METADATA_INVALID' : code;
    fail(metadataCode, skillName + ' target provider result ' + path + ' ' + detail);
  };
  if (!value || typeof value !== 'object') {
    fail('STRATEGY_TARGET_SET_INCOMPLETE',
      skillName + ' targetProvider must return an own-data result record');
  }
  let rootIsArray;
  try {
    rootIsArray = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(value);
  } catch (_reflectionError) {
    fail(code, skillName + ' target provider result root could not be inspected');
  }
  if (rootIsArray) {
    fail('STRATEGY_TARGET_SET_INCOMPLETE',
      skillName + ' targetProvider must return an own-data result record');
  }

  const active = new TOKEN_BOUNDARY_WEAK_SET_CONSTRUCTOR();
  const metadataGraphRoots = [];
  let nodeCount = 0;
  const maxNodes = 4096;
  const maxDepth = 32;
  const maxArrayLength = 10000;
  const maxRecordProperties = 4096;
  const maxTotalProperties = 16384;
  const maxStringLength = 8192;
  const maxTotalStringLength = 1024 * 1024;
  let totalProperties = 0;
  let totalStringLength = 0;

  function snapshotText(text, path) {
    if (text.length > maxStringLength) {
      failResult(path, 'exceeds the per-string length limit');
    }
    totalStringLength += text.length;
    if (totalStringLength > maxTotalStringLength) {
      failResult(path, 'exceeds the aggregate string budget');
    }
    return text;
  }

  function identityErrorCode(path) {
    if (tokenBoundaryStringEndsWith(path,'.targetId')
        || (tokenBoundaryStringIncludes(path,'.targetIds[') && tokenBoundaryStringEndsWith(path,']'))) {
      return 'STRATEGY_TARGET_SPEC_ID_INVALID';
    }
    if ((tokenBoundaryStringIncludes(path,'.coverage.evaluatedUnitIds[')
          || tokenBoundaryStringIncludes(path,'.coverage.eligibleUnitIds[')) && tokenBoundaryStringEndsWith(path,']')
        || (tokenBoundaryStringIncludes(path,'.coverage.excludedUnits[') && tokenBoundaryStringEndsWith(path,'.unitId'))) {
      return 'STRATEGY_TARGET_COVERAGE_ID_INVALID';
    }
    if (tokenBoundaryStringIncludes(path,'.metadata.aegisRecipientIds[') && tokenBoundaryStringEndsWith(path,']')) {
      return 'STRATEGY_AEGIS_RECIPIENT_CANDIDATE_INVALID';
    }
    return null;
  }

  // Preserve the pre-snapshot typed identity contract for malformed identity
  // arrays themselves (for example, a sparse targetIds array) as well as for
  // their individual elements.
  function identityArrayErrorCode(path) {
    // Element-descriptor failures are reported at parent[index]; normalize
    // that suffix back to the semantic identity-array field.
    const arrayPath = tokenBoundaryStripTrailingArrayIndex(path);
    if (tokenBoundaryStringEndsWith(arrayPath,'.targetIds')) return 'STRATEGY_TARGET_SPEC_ID_INVALID';
    if (tokenBoundaryStringEndsWith(arrayPath,'.coverage.evaluatedUnitIds')
        || tokenBoundaryStringEndsWith(arrayPath,'.coverage.eligibleUnitIds')
        || tokenBoundaryStringEndsWith(arrayPath,'.coverage.excludedUnits')) {
      return 'STRATEGY_TARGET_COVERAGE_ID_INVALID';
    }
    if (tokenBoundaryStringEndsWith(arrayPath,'.metadata.aegisRecipientIds')) {
      return 'STRATEGY_AEGIS_RECIPIENT_CANDIDATE_INVALID';
    }
    return null;
  }

  function failArray(path, detail) {
    const identityCode = identityArrayErrorCode(path);
    if (identityCode) fail(identityCode, path + ' ' + detail);
    failResult(path, detail);
  }

  function snapshot(node, path, depth) {
    if (tokenBoundaryStringEndsWith(path,'.metadata') && node && typeof node === 'object') {
      tokenBoundaryArrayPush(metadataGraphRoots, node);
    }
    const identityCode = identityErrorCode(path);
    if (identityCode) {
      if (node == null || node === undefined) return node;
      if (typeof node === 'string') {
        const text = snapshotText(node, path);
        if (tokenBoundaryStringTrim(text)) return text;
      }
      if (typeof node === 'number' && TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(node)) return node;
      fail(identityCode,
        path + ' must be a nonempty primitive string or safe-integer numeric identity');
    }
    if (node === null || typeof node === 'boolean') return node;
    if (typeof node === 'string') return snapshotText(node, path);
    if (typeof node === 'number' && TOKEN_BOUNDARY_NUMBER_IS_FINITE(node)) return node;
    if (typeof node !== 'object') failResult(path, 'must contain only JSON-safe primitive values and own-data records/arrays');
    if (depth > maxDepth) failResult(path, 'exceeds the descriptor-graph depth limit');
    nodeCount += 1;
    if (nodeCount > maxNodes) failResult(path, 'exceeds the descriptor-graph node limit');
    if (tokenBoundaryWeakSetHas(active, node)) failResult(path, 'contains a cyclic data graph');
    tokenBoundaryWeakSetAdd(active, node);

    let isArray;
    try {
      isArray = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(node);
    } catch (_reflectionError) {
      const identityCode = identityArrayErrorCode(path);
      if (identityCode) {
        fail(identityCode, path + ' identity array could not be inspected');
      }
      failResult(path, 'array identity could not be inspected');
    }

    // An array's own length descriptor is the only bounded way to know how
    // much key materialization can follow. Enforce that budget before invoking
    // Proxy getPrototypeOf/ownKeys traps or allocating the complete key list.
    let arrayLength = null;
    if (isArray) {
      let lengthDescriptor;
      try {
        lengthDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(node, 'length');
      } catch (_reflectionError) {
        failArray(path, 'array length descriptor could not be inspected');
      }
      if (!lengthDescriptor
          || !tokenBoundaryHasOwn(lengthDescriptor, 'value')
          || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
          || lengthDescriptor.value < 0
          || lengthDescriptor.value > maxArrayLength) {
        failArray(path, 'must have a bounded own safe-integer length');
      }
      arrayLength = lengthDescriptor.value;
    }

    let prototype;
    let keys;
    try {
      prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(node);
      // The own-key inventory is now bounded for arrays. Collect it before
      // individual descriptors so sparse arrays and extra properties can be
      // rejected without materializing a partial snapshot.
      keys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(node);
    } catch (_reflectionError) {
      const identityCode = identityArrayErrorCode(path);
      if (identityCode) {
        fail(identityCode, path + ' identity array could not be inspected');
      }
      failResult(path, 'own keys or prototype could not be inspected');
    }
    // Bound the caller-reported key inventory before aggregate accounting,
    // key iteration, or any per-key descriptor reads. Arrays must report
    // exactly their dense slots plus the non-enumerable length key.
    if (isArray && keys.length !== arrayLength + 1) {
      failArray(path, 'must be dense and contain no extra properties');
    }
    if (!isArray && keys.length > maxRecordProperties) {
      failResult(path, 'record exceeds the per-record property-count limit');
    }
    totalProperties += keys.length;
    if (totalProperties > maxTotalProperties) {
      failResult(path, 'exceeds the aggregate property-count budget');
    }

    let result;
    if (isArray) {
      if (prototype !== Array.prototype) failArray(path, 'must use the ordinary Array prototype');
      const length = arrayLength;
      const rows = [];
      for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
        if (key === 'length') continue;
        if (tokenBoundaryArrayIndexFromKey(key, length) < 0) {
          failArray(path, 'must contain only in-range numeric indexes');
        }
      }
      for (let index = 0; index < length; index += 1) {
        let descriptor;
        try {
          descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(node, TOKEN_BOUNDARY_STRING(index));
        } catch (_reflectionError) {
          failArray(path + '[' + index + ']', 'array element descriptor could not be inspected');
        }
        if (!descriptor || !tokenBoundaryHasOwn(descriptor, 'value')
            || descriptor.enumerable !== true) {
          const identityCode = identityErrorCode(path + '[' + index + ']') || identityArrayErrorCode(path);
          if (identityCode) {
            fail(identityCode,
              path + '[' + index + '] must be an own enumerable primitive identity data element');
          }
          failArray(path + '[' + index + ']', 'must be an own enumerable data element');
        }
        tokenBoundaryArrayPush(rows, snapshot(descriptor.value, path + '[' + index + ']', depth + 1));
      }
      result = rows;
    } else {
      if (prototype !== Object.prototype && prototype !== null) {
        failResult(path, 'record must use the ordinary Object or null prototype');
      }
      result = TOKEN_BOUNDARY_OBJECT_CREATE(null);
      for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
    const key = keys[keyIndex];
        if (typeof key !== 'string') failResult(path, 'record may not contain symbol-keyed fields');
        const boundedKey = snapshotText(key, path + '.<property>');
        let descriptor;
        try {
          descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(node, key);
        } catch (_reflectionError) {
          failResult(path + '.' + boundedKey, 'property descriptor could not be inspected');
        }
        if (!descriptor || !tokenBoundaryHasOwn(descriptor, 'value')
            || descriptor.enumerable !== true) {
          // The provider-result graph is an outer boundary around target
          // specs. Keep the existing target-spec identity error contract even
          // when an accessor is rejected before validateTargetSpec runs.
          const propertyPath = path + '.' + boundedKey;
          const identityCode = key === 'targetId' || key === 'targetIds'
            ? 'STRATEGY_TARGET_SPEC_ID_INVALID'
            : identityErrorCode(propertyPath) || identityArrayErrorCode(propertyPath);
          if (identityCode) {
            fail(identityCode,
              path + '.' + boundedKey + ' must be an own enumerable primitive identity data property');
          }
          failResult(path + '.' + boundedKey, 'must be an own enumerable data property');
        }
        TOKEN_BOUNDARY_DEFINE_PROPERTY(result, boundedKey, {
          value: snapshot(descriptor.value, path + '.' + boundedKey, depth + 1),
          enumerable: true,
          writable: false,
          configurable: false
        });
      }
    }

    tokenBoundaryWeakSetDelete(active, node);
    return result;
  }

  const result = snapshot(value, 'root', 0);
  // Accessors have already been rejected by the descriptor walk. The native
  // cloneability check additionally rejects Proxy-backed graphs, whose
  // descriptor traps can otherwise fabricate a mixed-version snapshot.
  try {
    tokenBoundaryClone(value);
  } catch (_cloneError) {
    // Locate a failed clone within target metadata so the boundary keeps its
    // typed metadata error contract without rereading any caller property.
    // structuredClone rejects Proxy graphs without invoking their traps.
    for (let metadataIndex = 0; metadataIndex < metadataGraphRoots.length; metadataIndex += 1) {
      const metadata = metadataGraphRoots[metadataIndex];
      try {
        tokenBoundaryClone(metadata);
      } catch (_metadataCloneError) {
        fail('STRATEGY_TARGET_METADATA_INVALID',
          skillName + ' target metadata must be an ordinary cloneable own-data graph');
      }
    }
    failResult('root', 'must be an ordinary cloneable own-data graph, not a Proxy or unsupported host object');
  }
  return result;
}



function validateTargetSpec(spec, skill, actor, byId, evidence, roster) {
  const targetSpec = readOwnDataTargetRecord(
    spec, skill.name + ' target spec', 'STRATEGY_TARGET_SPEC_FIELDS_INVALID');
  const allowedFields = tokenBoundarySetFromArray(['targetId', 'targetIds', 'targetCount', 'metadata']);
  const unknownFields = tokenBoundaryArrayFilter(TOKEN_BOUNDARY_OBJECT_KEYS(targetSpec), key => !tokenBoundarySetHas(allowedFields, key));
  if (unknownFields.length) {
    fail('STRATEGY_TARGET_SPEC_FIELDS_INVALID',
      `${skill.name} target spec contains unsupported fields: ${tokenBoundaryArrayJoin(tokenBoundaryArraySort(unknownFields), ', ')}`,
      { fields: tokenBoundaryArraySort(unknownFields) });
  }

  const hasTargetId = tokenBoundaryHasOwn(targetSpec, 'targetId') && targetSpec.targetId != null;
  const hasTargetIds = tokenBoundaryHasOwn(targetSpec, 'targetIds') && targetSpec.targetIds != null;
  if (hasTargetId && hasTargetIds) {
    fail('STRATEGY_TARGET_SPEC_AMBIGUOUS', `${skill.name} target spec cannot declare both targetId and targetIds`);
  }
  const targetId = hasTargetId
    ? normalizeNativeTargetIdentity(targetSpec.targetId, skill.name + ' targetId') : null;
  if (targetId != null && !TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_STRING_TRIM, targetId, [])) {
    fail('STRATEGY_TARGET_SPEC_ID_INVALID', `${skill.name} targetId must be a nonempty identifier`);
  }
  const rawTargetIds = hasTargetIds
    ? readOwnDataTargetArray(targetSpec.targetIds, skill.name + ' targetIds',
      'STRATEGY_TARGET_SPEC_ID_INVALID', byId.size, true)
    : [];
  const targetIds = tokenBoundaryArrayMap(rawTargetIds, (id, index) =>
    normalizeNativeTargetIdentity(id, skill.name + ' targetIds[' + index + ']'));
  if (hasTargetIds && targetIds.length === 0) {
    fail('STRATEGY_TARGET_SPEC_IDS_EMPTY', `${skill.name} targetIds must not be empty; omit it for an untargeted candidate`);
  }
  if (tokenBoundaryArraySome(targetIds, id => !TOKEN_BOUNDARY_REFLECT_APPLY(TOKEN_BOUNDARY_STRING_TRIM, id, []))) {
    fail('STRATEGY_TARGET_SPEC_ID_INVALID', `${skill.name} targetIds must contain only nonempty identifiers`);
  }
  if (tokenBoundarySetFromArray(targetIds).size !== targetIds.length) {
    fail('STRATEGY_TARGET_SPEC_DUPLICATE_IDS', `${skill.name} targetIds contains duplicates`);
  }

  const hasTargetCount = tokenBoundaryHasOwn(targetSpec, 'targetCount') && targetSpec.targetCount != null;
  const targetCount = hasTargetCount ? targetSpec.targetCount : undefined;
  if (hasTargetCount && (!TOKEN_BOUNDARY_NUMBER_IS_INTEGER(targetCount) || targetCount < 1 || targetCount > byId.size)) {
    fail('STRATEGY_TARGET_COUNT_INVALID',
      `${skill.name} targetCount must be an integer from 1 through roster size (${byId.size})`,
      { targetCount, rosterSize: byId.size });
  }
  if (targetId != null && hasTargetCount && targetCount !== 1) {
    fail('STRATEGY_TARGET_COUNT_MISMATCH', `${skill.name} single-target candidate must declare targetCount 1 when count is supplied`);
  }
  if (targetIds.length && hasTargetCount && targetCount !== targetIds.length) {
    fail('STRATEGY_TARGET_COUNT_MISMATCH',
      `${skill.name} targetCount ${targetCount} does not match ${targetIds.length} explicit targetIds`,
      { targetCount, explicitTargetCount: targetIds.length });
  }
  if (hasTargetCount && targetId == null && targetIds.length === 0 && skill.kind !== 'support') {
    fail('STRATEGY_TARGET_COUNT_UNBOUND', `${skill.name} may declare targetCount without explicit IDs only for a support candidate`);
  }

  // snapshotTargetProviderResult() has already captured the complete nested
  // target-provider graph through bounded own-data descriptors and rejected
  // accessors/Proxy-backed inputs. Reuse that exact detached metadata value.
  const metadataData = targetSpec.metadata;
  if (metadataData != null && (typeof metadataData !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(metadataData))) {
    fail('STRATEGY_TARGET_METADATA_INVALID', `${skill.name} target metadata must be an object when supplied`);
  }
  let normalizedAegisRecipients = null;
  if (skill.name === 'Aegis Intervention') {
    if (!metadataData || typeof metadataData !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(metadataData)) {
      fail('STRATEGY_AEGIS_RECIPIENT_CANDIDATE_METADATA_MISSING',
        'Aegis Intervention target specs require metadata.aegisRecipientIds for each recipient-set alternative');
    }
    if (tokenBoundaryArrayJoin(tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(metadataData)), '|') !== 'aegisRecipientIds'
        || !tokenBoundaryHasOwn(metadataData, 'aegisRecipientIds')
        || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(metadataData.aegisRecipientIds)) {
      fail('STRATEGY_AEGIS_RECIPIENT_CANDIDATE_METADATA_MISSING',
        'Aegis Intervention target specs require metadata.aegisRecipientIds for each recipient-set alternative');
    }
    const supplied = tokenBoundaryArrayMap(metadataData.aegisRecipientIds, (id, index) => normalizeNativeTargetIdentity(
      id, 'Aegis Intervention metadata.aegisRecipientIds[' + index + ']',
      'STRATEGY_AEGIS_RECIPIENT_CANDIDATE_INVALID'));
    const expected = listAegisRecipientSets(roster, actor);
    const expectedKeys = tokenBoundarySetFromArray(tokenBoundaryArrayMap(expected, aegisRecipientSetKey));
    if (supplied.length < 1 || supplied.length > 2
        || tokenBoundaryArraySome(supplied, id => id === normalizeNativeTargetIdentity(
          actor.id, 'Aegis actor ID', 'STRATEGY_AEGIS_RECIPIENT_CANDIDATE_INVALID'))
        || tokenBoundarySetFromArray(supplied).size !== supplied.length
        || !tokenBoundarySetHas(expectedKeys, aegisRecipientSetKey(supplied))) {
      fail('STRATEGY_AEGIS_RECIPIENT_CANDIDATE_INVALID',
        'Aegis Intervention recipient metadata must name one or two currently shield-resolvable living allies', {
          actorId: TOKEN_BOUNDARY_STRING(actor.id), suppliedRecipientIds: supplied, expectedRecipientSets: expected
        });
    }
    normalizedAegisRecipients = tokenBoundaryArraySort(tokenBoundaryArraySlice(supplied));
  }
  if (targetId != null && !tokenBoundaryMapHas(byId, targetId)) throw new RangeError(`${skill.name} target ${targetId} is not in roster`);
  for (let targetIndex = 0; targetIndex < targetIds.length; targetIndex += 1) {
    const id = targetIds[targetIndex];
    if (!tokenBoundaryMapHas(byId, id)) throw new RangeError(`${skill.name} target ${id} is not in roster`);
  }

  // Research.167 vacancies are inactive initiative positions, not defeated
  // characters. Reject them before kind-specific life/side checks so Revive
  // cannot mistake a vacant slot for an actual dead ally.
  const declaredTargetIds = [];
  if (targetId != null) tokenBoundaryArrayPush(declaredTargetIds, targetId);
  for (let targetIndex = 0; targetIndex < targetIds.length; targetIndex += 1) {
    tokenBoundaryArrayPush(declaredTargetIds, targetIds[targetIndex]);
  }
  const vacantTargetIds = tokenBoundaryArrayFilter(declaredTargetIds,
    id => tokenBoundaryMapGet(byId, id)?.slotVacant === true);
  if (vacantTargetIds.length) {
    fail('STRATEGY_TARGET_VACANT_SLOT_INVALID',
      `${skill.name} cannot target vacant initiative slot(s): ${tokenBoundaryArrayJoin(vacantTargetIds, ', ')}`,
      { skillName: skill.name, vacantTargetIds });
  }

  if (skill.kind === 'atk') {
    if (targetId == null || targetIds.length) throw new TypeError(`${skill.name} attack candidates require one targetId and no targetIds`);
    const target = tokenBoundaryMapGet(byId, targetId);
    if (target.alive !== true || !(TOKEN_BOUNDARY_NUMBER(target.hp) > 0)) throw new RangeError(`${skill.name} attack target ${targetId} is not alive`);
    if (TOKEN_BOUNDARY_STRING(target.side) === TOKEN_BOUNDARY_STRING(actor.side)) throw new TypeError(`${skill.name} attack target ${targetId} is not an opponent`);
  } else if (skill.kind === 'heal') {
    if (targetId == null || targetIds.length) throw new TypeError(`${skill.name} heal candidates require one targetId and no targetIds`);
    const target = tokenBoundaryMapGet(byId, targetId);
    if (target.alive !== true || !(TOKEN_BOUNDARY_NUMBER(target.hp) > 0)) throw new RangeError(`${skill.name} heal target ${targetId} is not alive`);
    if (TOKEN_BOUNDARY_STRING(target.side) !== TOKEN_BOUNDARY_STRING(actor.side)) throw new TypeError(`${skill.name} heal target ${targetId} is not an ally`);
  } else if (skill.kind === 'revive') {
    if (targetId == null || targetIds.length) throw new TypeError(`${skill.name} revive candidates require one targetId and no targetIds`);
    const target = tokenBoundaryMapGet(byId, targetId);
    if (target.alive !== false || typeof target.hp !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(target.hp) || target.hp !== 0) {
      throw new RangeError(`${skill.name} revive target ${targetId} must have explicit defeated state (alive=false, hp=0)`);
    }
    if (TOKEN_BOUNDARY_STRING(target.side) !== TOKEN_BOUNDARY_STRING(actor.side)) throw new TypeError(`${skill.name} revive target ${targetId} is not an ally`);
  } else if (skill.kind === 'support') {
    if (targetId != null && !tokenBoundaryMapHas(byId, targetId)) throw new RangeError(`${skill.name} support target is not in roster`);
  } else {
    throw new TypeError(`${skill.name} has unsupported action kind ${skill.kind}`);
  }

  const targetMetadata = metadataData;
  if (skill.name === 'Aegis Intervention' && targetMetadata) {
    // This array is inside the detached snapshot, not caller-owned input.
    // Normalize it in place so validation and output retain one capture graph.
    targetMetadata.aegisRecipientIds.length = 0;
    for (let recipientIndex = 0; recipientIndex < normalizedAegisRecipients.length; recipientIndex += 1) {
      tokenBoundaryArrayPush(targetMetadata.aegisRecipientIds, normalizedAegisRecipients[recipientIndex]);
    }
  }
  return {
    targetId,
    targetIds,
    targetCount,
    targetEvidence: evidence,
    targetMetadata
  };
}

/**
 * Validate an exhaustive roster partition supplied with each target set. This
 * does not decide which units are legal targets; it makes the provider account
 * for every roster member and ensures its candidate list agrees with its own
 * eligible-unit declaration. Per-skill/mode eligibility still needs evidence.
 */
function validateTargetCoverage(targetSet, validatedSpecs, skill, roster, actor) {
  if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(roster)) throw new TypeError(`${skill.name} target coverage requires a roster array`);
  for (let unitIndex = 0; unitIndex < roster.length; unitIndex += 1) {
    const unit = roster[unitIndex];
    if (!unit || typeof unit !== 'object') throw new TypeError(`${skill.name} target coverage roster entries must be objects`);
    if (tokenBoundaryHasOwn(unit, 'slotVacant') && typeof unit.slotVacant !== 'boolean') {
      fail('STRATEGY_ROSTER_VACANCY_FLAG_INVALID', `${skill.name} roster unit ${unit.id} slotVacant must be boolean when supplied`, { unitId: TOKEN_BOUNDARY_STRING(unit.id) });
    }
    if (unit.slotVacant === true && (unit.alive !== false || unit.hp !== 0)) {
      fail('STRATEGY_ROSTER_VACANCY_STATE_INVALID', `${skill.name} vacant roster unit ${unit.id} must remain explicitly defeated with hp=0`, { unitId: TOKEN_BOUNDARY_STRING(unit.id) });
    }
  }
  const coverage = targetSet && targetSet.coverage;
  if (!coverage || typeof coverage !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(coverage)) {
    fail('STRATEGY_TARGET_COVERAGE_MISSING',
      `${skill.name} targetProvider requires coverage for every roster member`);
  }
  const coverageData = readOwnDataTargetRecord(
    coverage, skill.name + ' target coverage', 'STRATEGY_TARGET_COVERAGE_SCHEMA_INVALID');
  const allowedFields = ['evaluatedUnitIds', 'eligibleUnitIds', 'excludedUnits'];
  const unknownFields = tokenBoundaryArrayFilter(TOKEN_BOUNDARY_OBJECT_KEYS(coverageData), key => !tokenBoundaryArrayIncludes(allowedFields, key));
  const missingFields = tokenBoundaryArrayFilter(allowedFields, key => !tokenBoundaryHasOwn(coverageData, key));
  if (unknownFields.length || missingFields.length) {
    fail('STRATEGY_TARGET_COVERAGE_SCHEMA_INVALID',
      `${skill.name} target coverage must contain exactly evaluatedUnitIds, eligibleUnitIds and excludedUnits`,
      { missingFields, unknownFields: tokenBoundaryArraySort(unknownFields) });
  }
  const evaluatedRaw = readOwnDataTargetArray(
    coverageData.evaluatedUnitIds, skill.name + ' evaluatedUnitIds', 'STRATEGY_TARGET_COVERAGE_ID_INVALID', roster.length, true);
  const eligibleRaw = readOwnDataTargetArray(
    coverageData.eligibleUnitIds, skill.name + ' eligibleUnitIds', 'STRATEGY_TARGET_COVERAGE_ID_INVALID', roster.length, true);
  const excludedRaw = readOwnDataTargetArray(
    coverageData.excludedUnits, skill.name + ' excludedUnits', 'STRATEGY_TARGET_COVERAGE_EXCLUSION_INVALID', roster.length);

  const rosterIds = tokenBoundaryArrayMap(roster, (unit, index) => normalizeNativeTargetIdentity(
    unit.id, skill.name + ' roster[' + index + '].id', 'STRATEGY_TARGET_COVERAGE_ID_INVALID'));
  const rosterSet = tokenBoundarySetFromArray(rosterIds);
  const evaluated = tokenBoundaryArrayMap(evaluatedRaw, (id, index) => normalizeNativeTargetIdentity(
    id, skill.name + ' evaluatedUnitIds[' + index + ']', 'STRATEGY_TARGET_COVERAGE_ID_INVALID'));
  if (tokenBoundaryArraySome(evaluated, id => !tokenBoundaryStringTrim(id)) || tokenBoundarySetFromArray(evaluated).size !== evaluated.length
      || evaluated.length !== rosterIds.length || tokenBoundaryArraySome(evaluated, id => !tokenBoundarySetHas(rosterSet, id))
      || tokenBoundaryArraySome(rosterIds, id => !tokenBoundaryArrayIncludes(evaluated, id))) {
    fail('STRATEGY_TARGET_COVERAGE_ROSTER_INCOMPLETE',
      `${skill.name} target coverage must evaluate every roster ID exactly once`,
      { rosterIds, evaluatedUnitIds: evaluated });
  }

  const eligible = tokenBoundaryArrayMap(eligibleRaw, (id, index) => normalizeNativeTargetIdentity(
    id, skill.name + ' eligibleUnitIds[' + index + ']', 'STRATEGY_TARGET_COVERAGE_ID_INVALID'));
  if (tokenBoundaryArraySome(eligible, id => !tokenBoundaryStringTrim(id)) || tokenBoundarySetFromArray(eligible).size !== eligible.length
      || tokenBoundaryArraySome(eligible, id => !tokenBoundarySetHas(rosterSet, id))) {
    fail('STRATEGY_TARGET_COVERAGE_ELIGIBLE_INVALID',
      `${skill.name} eligibleUnitIds must contain unique IDs from the evaluated roster`,
      { eligibleUnitIds: eligible });
  }
  const eligibleSet = tokenBoundarySetFromArray(eligible);
  const vacantIds = tokenBoundaryArrayMap(tokenBoundaryArrayFilter(roster, unit => unit.slotVacant === true),
    unit => normalizeNativeTargetIdentity(
      unit.id, skill.name + ' vacant roster ID', 'STRATEGY_TARGET_COVERAGE_ID_INVALID'));
  const wronglyEligibleVacancies = tokenBoundaryArrayFilter(vacantIds, id => tokenBoundarySetHas(eligibleSet, id));
  if (wronglyEligibleVacancies.length) {
    fail('STRATEGY_TARGET_VACANT_SLOT_INVALID',
      `${skill.name} target coverage cannot classify vacant initiative slots as eligible`,
      { skillName: skill.name, vacantTargetIds: wronglyEligibleVacancies });
  }

  const excluded = new Map();
  const excludedIds = [];
  for (let index = 0; index < excludedRaw.length; index += 1) {
    const rawRow = excludedRaw[index];
    const row = readOwnDataTargetRecord(
      rawRow, skill.name + ' excludedUnits[' + index + ']',
      'STRATEGY_TARGET_COVERAGE_EXCLUSION_INVALID');
    const keys = tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(row));
    if (keys.length !== 3 || keys[0] !== 'evidence' || keys[1] !== 'reason' || keys[2] !== 'unitId') {
      fail('STRATEGY_TARGET_COVERAGE_EXCLUSION_INVALID',
        `${skill.name} exclusions must contain exactly unitId, reason and evidence`, { fields: keys });
    }
    const id = normalizeNativeTargetIdentity(
      row.unitId, skill.name + ' excludedUnits[' + index + '].unitId',
      'STRATEGY_TARGET_COVERAGE_ID_INVALID');
    if (!tokenBoundaryStringTrim(id) || !tokenBoundarySetHas(rosterSet, id) || tokenBoundarySetHas(eligibleSet, id) || tokenBoundaryMapHas(excluded, id)) {
      fail('STRATEGY_TARGET_COVERAGE_EXCLUSION_INVALID',
        `${skill.name} exclusion ${id || '(blank)'} is unknown, duplicated or also eligible`, { unitId: id });
    }
    if (typeof row.reason !== 'string' || !tokenBoundaryStringTrim(row.reason)
        || typeof row.evidence !== 'string' || !tokenBoundaryStringTrim(row.evidence)) {
      fail('STRATEGY_TARGET_COVERAGE_EXCLUSION_EVIDENCE_MISSING',
        `${skill.name} excluded unit ${id} requires a reason and evidence`, { unitId: id });
    }
    tokenBoundaryMapSet(excluded, id, { reason: row.reason, evidence: row.evidence });
    tokenBoundaryArrayPush(excludedIds, id);
  }

  const incorrectlyClassifiedVacancies = tokenBoundaryArrayFilter(vacantIds, id => tokenBoundaryMapGet(excluded, id)?.reason !== 'vacant_slot');
  const realCombatantsMarkedVacant = tokenBoundaryArrayFilter(tokenBoundaryArrayMap(tokenBoundaryArrayFilter(roster, unit => unit.slotVacant !== true),
    unit => normalizeNativeTargetIdentity(
      unit.id, skill.name + ' roster unit ID', 'STRATEGY_TARGET_COVERAGE_ID_INVALID')),
    id => tokenBoundaryMapGet(excluded, id)?.reason === 'vacant_slot');
  if (incorrectlyClassifiedVacancies.length || realCombatantsMarkedVacant.length) {
    fail('STRATEGY_TARGET_VACANCY_EXCLUSION_INVALID',
      `${skill.name} target coverage must exclude every vacancy as vacant_slot and must not label a real combatant vacant`,
      { incorrectlyClassifiedVacancies, realCombatantsMarkedVacant });
  }

  const uncovered = tokenBoundaryArrayFilter(rosterIds, id => !tokenBoundarySetHas(eligibleSet, id) && !tokenBoundaryMapHas(excluded, id));
  const overclassified = tokenBoundaryArrayFilter(excludedIds, id => !tokenBoundarySetHas(rosterSet, id));
  if (uncovered.length || overclassified.length || eligible.length + excluded.size !== rosterIds.length) {
    fail('STRATEGY_TARGET_COVERAGE_PARTITION_INCOMPLETE',
      `${skill.name} coverage must classify each roster member as eligible or explicitly excluded`,
      { uncovered, overclassified, rosterCount: rosterIds.length, eligibleCount: eligible.length, excludedCount: excluded.size });
  }

  const candidateIds = [];
  for (let specIndex = 0; specIndex < validatedSpecs.length; specIndex += 1) {
    const spec = validatedSpecs[specIndex];
    if (spec.targetId != null) tokenBoundaryArrayPush(candidateIds, spec.targetId);
    for (let targetIndex = 0; targetIndex < spec.targetIds.length; targetIndex += 1) {
      tokenBoundaryArrayPush(candidateIds, spec.targetIds[targetIndex]);
    }
  }
  if (skill.kind === 'support') {
    if (tokenBoundaryArraySome(candidateIds, id => !tokenBoundarySetHas(eligibleSet, id))) {
      fail('STRATEGY_TARGET_COVERAGE_CANDIDATE_NOT_ELIGIBLE',
        `${skill.name} target candidates include a unit not declared eligible`,
        { candidateIds, eligibleUnitIds: eligible });
    }
    const countOnly = tokenBoundaryArrayFilter(validatedSpecs, spec => spec.targetId == null && spec.targetIds.length === 0
      && spec.targetCount != null);
    if (countOnly.length) {
      if (validatedSpecs.length !== 1 || countOnly.length !== 1 || countOnly[0].targetCount !== eligible.length) {
        fail('STRATEGY_TARGET_COVERAGE_CANDIDATES_MISMATCH',
          `${skill.name} count-only support candidate must represent the complete declared eligible set`,
          { targetCount: countOnly[0]?.targetCount, eligibleCount: eligible.length });
      }
    } else if (candidateIds.length && (candidateIds.length !== eligibleSet.size
        || tokenBoundarySetFromArray(candidateIds).size !== candidateIds.length
        || tokenBoundaryArraySome(candidateIds, id => !tokenBoundarySetHas(eligibleSet, id))
        || tokenBoundaryArraySome(eligible, id => !tokenBoundaryArrayIncludes(candidateIds, id)))) {
      // Compare the ordered candidate multiset, not only its distinct values.
      // A duplicate recipient used to pass when the Set size happened to equal
      // the eligible-set size (for example [A, B, B] against {A, B}).
      fail('STRATEGY_TARGET_COVERAGE_CANDIDATES_MISMATCH',
        `${skill.name} explicit support candidate IDs must cover each declared eligible unit exactly once`,
        { candidateIds, eligibleUnitIds: eligible });
    } else if (!candidateIds.length && eligible.length) {
      fail('STRATEGY_TARGET_COVERAGE_CANDIDATES_MISMATCH',
        `${skill.name} has eligible support recipients but no candidate representation`,
        { eligibleUnitIds: eligible });
    }
  } else if (skill.name === 'Aegis Intervention') {
    const expectedRecipientSets = listAegisRecipientSets(roster, actor);
    const expectedSetKeys = tokenBoundaryArrayMap(expectedRecipientSets, aegisRecipientSetKey);
    const expectedPairs = new TOKEN_BOUNDARY_SET_CONSTRUCTOR();
    const expectedPairsList = [];
    for (let targetIndex = 0; targetIndex < eligible.length; targetIndex += 1) {
      const targetId = eligible[targetIndex];
      for (let recipientIndex = 0; recipientIndex < expectedSetKeys.length; recipientIndex += 1) {
        const recipientKey = expectedSetKeys[recipientIndex];
      const pairKey = TOKEN_BOUNDARY_STRING(targetId) + '\u0000' + TOKEN_BOUNDARY_STRING(recipientKey);
      if (!tokenBoundarySetHas(expectedPairs, pairKey)) {
        tokenBoundarySetAdd(expectedPairs, pairKey);
        tokenBoundaryArrayPush(expectedPairsList, pairKey);
        }
      }
    }
    const seenPairs = new TOKEN_BOUNDARY_SET_CONSTRUCTOR();
    for (let specIndex = 0; specIndex < validatedSpecs.length; specIndex += 1) {
      const spec = validatedSpecs[specIndex];
      if (spec.targetId == null || spec.targetIds.length) {
        fail('STRATEGY_AEGIS_TARGET_SPEC_UNSUPPORTED',
          'Aegis Intervention requires an enemy targetId plus recipient-set metadata');
      }
      const recipientKey = aegisRecipientSetKey(spec.targetMetadata?.aegisRecipientIds);
      const key = `${TOKEN_BOUNDARY_STRING(spec.targetId)}\u0000${recipientKey}`;
      if (!tokenBoundarySetHas(expectedPairs, key) || tokenBoundarySetHas(seenPairs, key)) {
        fail('STRATEGY_AEGIS_RECIPIENT_CANDIDATE_COVERAGE_INVALID',
          'Aegis target provider supplied an unknown or duplicate enemy/recipient-set combination', {
            targetId: spec.targetId, recipientIds: spec.targetMetadata?.aegisRecipientIds || []
          });
      }
      tokenBoundarySetAdd(seenPairs, key);
    }
    if (seenPairs.size !== expectedPairs.size) {
      fail('STRATEGY_AEGIS_RECIPIENT_CANDIDATE_COVERAGE_INCOMPLETE',
        'Aegis target provider must enumerate every legal one- or two-recipient combination for every eligible enemy', {
          expectedCount: expectedPairs.size, actualCount: seenPairs.size,
          missing: tokenBoundaryArraySlice(tokenBoundaryArrayFilter(expectedPairsList, key => !tokenBoundarySetHas(seenPairs, key)), 0, 50)
        });
    }
  } else {
    if (candidateIds.length !== eligible.length || tokenBoundarySetFromArray(candidateIds).size !== candidateIds.length
        || tokenBoundaryArraySome(candidateIds, id => !tokenBoundarySetHas(eligibleSet, id)) || tokenBoundaryArraySome(eligible, id => !tokenBoundaryArrayIncludes(candidateIds, id))) {
      fail('STRATEGY_TARGET_COVERAGE_CANDIDATES_MISMATCH',
        `${skill.name} target candidates must enumerate every eligible unit exactly once`,
        { candidateIds, eligibleUnitIds: eligible });
    }
  }

  return {
    evaluatedUnitIds: evaluated,
    eligibleUnitIds: eligible,
    excludedUnits: tokenBoundaryArrayMap(tokenBoundaryArrayFilter(rosterIds, id => tokenBoundaryMapHas(excluded, id)),
      unitId => ({ unitId, ...tokenBoundaryMapGet(excluded, unitId) }))
  };
}

function createTargetCoverage(roster, eligibleUnitIds, evidence, reason = 'not eligible under supplied target rule') {
  const eligibleIds = tokenBoundaryUniqueArray(tokenBoundaryArrayMap(eligibleUnitIds, String));
  const eligible = tokenBoundarySetFromArray(eligibleIds);
  return {
    evaluatedUnitIds: tokenBoundaryArrayMap(roster, unit => TOKEN_BOUNDARY_STRING(unit.id)),
    eligibleUnitIds: eligibleIds,
    excludedUnits: tokenBoundaryArrayMap(tokenBoundaryArrayFilter(roster, unit => !tokenBoundarySetHas(eligible, TOKEN_BOUNDARY_STRING(unit.id))), unit => ({
      unitId: TOKEN_BOUNDARY_STRING(unit.id),
      // Vacancy identity is structural and takes precedence over a generic
      // target-exclusion reason supplied by the built-in catalog path.
      reason: unit.slotVacant === true ? 'vacant_slot' : reason,
      evidence: unit.slotVacant === true
        ? `${evidence}; fixed five-slot vacancy is structurally non-targetable`
        : evidence
    }))
  };
}

function validateResourceTransition(transition, skillName) {
  if (transition == null) return;
  const invalid = (message, details = {}) => fail(
    'STRATEGY_RESOURCE_TRANSITION_INVALID', `${skillName} resourceTransition ${message}`, details
  );
  if (typeof transition !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(transition)) {
    invalid('must be null or an object');
  }

  const keys = tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(transition));
  if (tokenBoundaryHasOwn(transition, 'formula')) {
    if (keys.length !== 1 || keys[0] !== 'formula') {
      invalid('cannot mix a captured formula with action-gain fields or unknown fields', { fields: keys });
    }
    const formula = transition.formula;
    if (!formula || typeof formula !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(formula)) {
      invalid('formula must be an object');
    }
    const required = ['after', 'before', 'consumed_before_gain', 'max'];
    const formulaKeys = tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(formula));
    const missing = tokenBoundaryArrayFilter(required, key => !tokenBoundaryHasOwn(formula, key));
    const unknown = tokenBoundaryArrayFilter(formulaKeys, key => !tokenBoundaryArrayIncludes(required, key));
    if (missing.length || unknown.length) {
      invalid('formula must contain exactly before, after, max and consumed_before_gain', { missing, unknown });
    }
    for (let fieldIndex = 0, fields = ['before', 'after', 'max']; fieldIndex < fields.length; fieldIndex += 1) {
      const key = fields[fieldIndex];
      if (typeof formula[key] !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(formula[key]) || formula[key] < 0) {
        invalid(`formula.${key} must be finite and nonnegative`, { field: key, value: formula[key] });
      }
    }
    if (formula.max <= 0 || formula.before > formula.max || formula.after > formula.max || formula.after < formula.before) {
      invalid('formula balances must satisfy 0 <= before <= after <= max and max > 0', {
        before: formula.before, after: formula.after, max: formula.max
      });
    }
    const consumed = formula.consumed_before_gain;
    if (!tokenBoundaryArrayIncludes([false, true, 0, 1], consumed)) {
      invalid('formula.consumed_before_gain must be boolean or 0/1', { value: consumed });
    }
    const consumedBeforeGain = consumed === true || consumed === 1;
    if (consumedBeforeGain && formula.before !== 0) {
      invalid('formula.before must be zero after a full-meter pre-action consumption', { before: formula.before });
    }
    const expectedAfter = Math.min(formula.max, formula.before + 25);
    if (formula.after !== expectedAfter) {
      invalid('formula.after must reconcile to the captured +25 gain and cap', {
        expectedAfter, actualAfter: formula.after, requestedGain: 25
      });
    }
    return;
  }

  const required = ['consumeAtMax', 'gain', 'gainOnlyIfAlive', 'max'];
  const missing = tokenBoundaryArrayFilter(required, key => !tokenBoundaryHasOwn(transition, key));
  const unknown = tokenBoundaryArrayFilter(keys, key => !tokenBoundaryArrayIncludes(required, key));
  if (missing.length || unknown.length) {
    invalid('action-gain form must contain exactly gain, max, consumeAtMax and gainOnlyIfAlive', { missing, unknown });
  }
  if (typeof transition.gain !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(transition.gain) || transition.gain < 0) {
    invalid('gain must be finite and nonnegative', { gain: transition.gain });
  }
  if (transition.max !== null && (typeof transition.max !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(transition.max) || transition.max <= 0)) {
    invalid('max must be null (use explicit actor state) or a finite positive number', { max: transition.max });
  }
  if (typeof transition.consumeAtMax !== 'boolean' || typeof transition.gainOnlyIfAlive !== 'boolean') {
    invalid('consumeAtMax and gainOnlyIfAlive must be explicit booleans', {
      consumeAtMax: transition.consumeAtMax, gainOnlyIfAlive: transition.gainOnlyIfAlive
    });
  }
}

const TOKEN_LIFECYCLE_OBSERVATION_SCHEMA = 'veyra.current_viewer_token_lifecycle_observation.v1';
const TOKEN_LIFECYCLE_FREE_PROC_FIELDS = TOKEN_BOUNDARY_OBJECT_FREEZE([
  'freeTokenProc', 'free_token_proc', 'freeTokenChance', 'free_token_chance',
  'freeTokenChanceMode', 'free_token_chance_mode'
]);
const TOKEN_LIFECYCLE_ALL_FIELDS = TOKEN_BOUNDARY_OBJECT_FREEZE([
  'tokenGain', 'token_gain', 'freeTokenProc', 'free_token_proc',
  'freeTokenChance', 'free_token_chance', 'freeTokenChanceMode', 'free_token_chance_mode',
  'tokenRefund', 'token_refund', 'tokenReward', 'token_reward'
]);
const TOKEN_LIFECYCLE_EXPECTED_OBSERVATION_KEYS = TOKEN_BOUNDARY_OBJECT_FREEZE([
  'authority', 'fields', 'probabilitiesAssigned', 'schema', 'source', 'status'
]);

function tokenLifecycleOwnData(target, key) {
  if (target === null || (typeof target !== 'object' && typeof target !== 'function')) {
    return { present: false, valid: false, value: undefined };
  }
  let descriptor;
  try {
    descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(target, key);
  } catch (_reflectionError) {
    return { present: false, valid: false, value: undefined };
  }
  if (descriptor === undefined) return { present: false, valid: true, value: undefined };
  if (!tokenBoundaryHasOwn(descriptor, 'value')) {
    return { present: true, valid: false, value: undefined };
  }
  return { present: true, valid: true, value: descriptor.value };
}

function tokenLifecycleStateFromDescriptor(descriptor) {
  if (!descriptor || !tokenBoundaryHasOwn(descriptor, 'value')) return 'accessor';
  if (descriptor.enumerable !== true) return 'non_enumerable';
  const value = descriptor.value;
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'boolean') return value ? 'boolean_true' : 'boolean_false';
  if (typeof value === 'number') {
    if (!TOKEN_BOUNDARY_NUMBER_IS_FINITE(value)) return 'number_nonfinite';
    return value === 0 ? 'number_zero' : value > 0 ? 'number_positive' : 'number_negative';
  }
  if (typeof value === 'string') return value.length === 0 ? 'string_empty' : 'string_nonempty';
  if (TOKEN_BOUNDARY_ARRAY_IS_ARRAY(value)) return 'array';
  if (typeof value === 'object') return 'object';
  return 'other';
}

function validateTokenLifecycleObservation(
  observation, skill, currentViewerSkillDescriptor, allowLifecycleHypothesis = false
) {
  if (observation == null) return null;
  if (allowLifecycleHypothesis !== true) {
    fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_UNAUTHORIZED',
      'token lifecycle observation is accepted only inside the strict Native current-viewer hypothesis path');
  }

  // Take one bounded own-data snapshot before reading any schema or field leaf.
  // This rejects accessor-backed records and prevents later consumer reads from
  // revisiting provider-owned getters or mutable Proxy-backed arrays.
  const normalizedObservation = readOwnDataTargetRecord(
    observation, 'tokenLifecycleObservation', 'STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_INVALID');
  const observationKeys = tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(normalizedObservation));
  const expectedKeys = tokenBoundaryArraySort(tokenBoundaryArraySlice(TOKEN_LIFECYCLE_EXPECTED_OBSERVATION_KEYS));
  if (observationKeys.length !== expectedKeys.length
      || tokenBoundaryArrayJoin(observationKeys, '|') !== tokenBoundaryArrayJoin(expectedKeys, '|')
      || normalizedObservation.schema !== TOKEN_LIFECYCLE_OBSERVATION_SCHEMA
      || normalizedObservation.status !== 'observed_unmodeled'
      || normalizedObservation.source !== 'same_response_me_skills'
      || normalizedObservation.authority !== 'field_presence_and_type_only_not_settlement_authority'
      || normalizedObservation.probabilitiesAssigned !== false) {
    fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_INVALID',
      'token lifecycle observation schema, authority or bounded field inventory is invalid');
  }
  const observationFields = readOwnDataTargetArray(
    normalizedObservation.fields, 'tokenLifecycleObservation.fields',
    'STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_INVALID', TOKEN_LIFECYCLE_FREE_PROC_FIELDS.length);
  if (observationFields.length < 1
      || observationFields.length > TOKEN_LIFECYCLE_FREE_PROC_FIELDS.length) {
    fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_INVALID',
      'token lifecycle observation must contain a bounded nonempty free-proc field inventory');
  }

  const descriptorEnvelope = tokenLifecycleOwnData(currentViewerSkillDescriptor, 'descriptor');
  const descriptorBody = descriptorEnvelope.valid && descriptorEnvelope.present
    ? tokenLifecycleOwnData(descriptorEnvelope.value, 'descriptorMetadata') : { valid: false };
  const metadata = descriptorBody.valid && descriptorBody.present ? descriptorBody.value : null;
  const rawDescriptorField = tokenLifecycleOwnData(metadata, 'rawDescriptor');
  const sourceFieldsField = tokenLifecycleOwnData(metadata, 'sourceFieldsPresent');
  if (!metadata || !rawDescriptorField.valid || !rawDescriptorField.present
      || !rawDescriptorField.value || typeof rawDescriptorField.value !== 'object'
      || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(rawDescriptorField.value)
      || !sourceFieldsField.valid || !sourceFieldsField.present) {
    fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_SOURCE_INVALID',
      'token lifecycle observation requires the exact R420 same-response raw descriptor and field-presence binding');
  }
  const rawDescriptor = readOwnDataTargetRecord(
    rawDescriptorField.value, 'currentViewerSkillDescriptor.rawDescriptor',
    'STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_SOURCE_INVALID');
  const sourceFields = readOwnDataTargetArray(
    sourceFieldsField.value, 'currentViewerSkillDescriptor.sourceFieldsPresent',
    'STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_SOURCE_INVALID', 1024, true);
  const sourceFieldSet = tokenBoundarySetFromArray(sourceFields);

  // Live descriptor observations cannot override a static catalog/rider rule.
  const catalogRidersField = tokenLifecycleOwnData(skill, 'riders');
  if (!catalogRidersField.valid) {
    fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_SOURCE_INVALID',
      'catalog lifecycle declarations must be inspectable own-data');
  }
  const catalogRiders = catalogRidersField.present ? catalogRidersField.value : null;
  for (let index = 0; index < TOKEN_LIFECYCLE_ALL_FIELDS.length; index += 1) {
    const field = TOKEN_LIFECYCLE_ALL_FIELDS[index];
    const staticSkillField = tokenLifecycleOwnData(skill, field);
    const staticRiderField = catalogRiders && typeof catalogRiders === 'object'
      ? tokenLifecycleOwnData(catalogRiders, field) : { present: false, valid: true };
    if (!staticSkillField.valid || !staticRiderField.valid
        || staticSkillField.present || staticRiderField.present) {
      fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_STATIC_RULE_CONFLICT',
        'same-response free-proc observations cannot override catalog-authored lifecycle rules');
    }
  }

  const observedNames = new TOKEN_BOUNDARY_SET_CONSTRUCTOR();
  const normalizedFields = [];
  for (let index = 0; index < observationFields.length; index += 1) {
    const row = readOwnDataTargetRecord(
      observationFields[index], 'tokenLifecycleObservation.fields[' + index + ']',
      'STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_INVALID');
    const rowKeys = tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(row));
    if (rowKeys.length !== 2 || rowKeys[0] !== 'name' || rowKeys[1] !== 'valueState'
        || typeof row.name !== 'string' || typeof row.valueState !== 'string'
        || !tokenBoundarySetHas(tokenBoundarySetFromArray(TOKEN_LIFECYCLE_FREE_PROC_FIELDS), row.name)
        || tokenBoundarySetHas(observedNames, row.name)
        || !tokenBoundarySetHas(sourceFieldSet, row.name)) {
      fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_INVALID',
        'token lifecycle observation may contain only unique same-response free-proc field names and type states');
    }
    const rawField = tokenLifecycleOwnData(rawDescriptor, row.name);
    if (!rawField.valid || !rawField.present) {
      fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_SOURCE_INVALID',
        'observed free-proc field does not exist as an own same-response descriptor field');
    }
    let rawDescriptorFieldValue;
    try {
      rawDescriptorFieldValue = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(rawDescriptor, row.name);
    } catch (_reflectionError) {
      fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_SOURCE_INVALID',
        'free-proc field descriptor could not be verified against the same response');
    }
    if (!rawDescriptorFieldValue || tokenLifecycleStateFromDescriptor(rawDescriptorFieldValue) !== row.valueState) {
      fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_STATE_MISMATCH',
        'token lifecycle type-state does not match the exact R420 same-response field descriptor');
    }
    tokenBoundarySetAdd(observedNames, row.name);
    tokenBoundaryArrayPush(normalizedFields, { name: row.name, valueState: row.valueState });
  }

  // Every lifecycle field present in the raw descriptor must be observed in
  // the supported free-proc family. Gain/refund/reward remain quarantined.
  for (let index = 0; index < TOKEN_LIFECYCLE_ALL_FIELDS.length; index += 1) {
    const field = TOKEN_LIFECYCLE_ALL_FIELDS[index];
    const rawField = tokenLifecycleOwnData(rawDescriptor, field);
    if (!rawField.valid) {
      fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_SOURCE_INVALID',
        'token lifecycle source field presence could not be inspected');
    }
    if (!rawField.present) continue;
    let supported = false;
    for (let freeIndex = 0; freeIndex < TOKEN_LIFECYCLE_FREE_PROC_FIELDS.length; freeIndex += 1) {
      if (TOKEN_LIFECYCLE_FREE_PROC_FIELDS[freeIndex] === field) supported = true;
    }
    if (!supported || !tokenBoundarySetHas(observedNames, field)) {
      fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_UNSUPPORTED_FIELD',
        'gain, refund and reward fields remain quarantined outside the free-proc hypothesis family');
    }
  }

  return TOKEN_BOUNDARY_OBJECT_FREEZE({
    schema: TOKEN_LIFECYCLE_OBSERVATION_SCHEMA,
    status: 'observed_unmodeled',
    source: 'same_response_me_skills',
    authority: 'field_presence_and_type_only_not_settlement_authority',
    probabilitiesAssigned: false,
    fields: TOKEN_BOUNDARY_OBJECT_FREEZE(normalizedFields)
  });
}

function validateEnvelope(envelope, skill, actor, actionResolvers, roster, allowUnaffordable = false, currentViewerSkillDescriptor = null, allowLifecycleHypothesis = false) {
  if (!envelope || typeof envelope !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(envelope)) {
    fail('STRATEGY_ACTION_ENVELOPE_MISSING', `action envelope missing for ${actor.id}:${skill.name}`);
  }
  for (let fieldIndex = 0; fieldIndex < RESERVED_ENVELOPE_FIELDS.length; fieldIndex += 1) {
    const field = RESERVED_ENVELOPE_FIELDS[fieldIndex];
    if (tokenBoundaryHasOwn(envelope, field)) {
      throw new TypeError(`action envelope may not override reserved field ${field}`);
    }
  }
  if (!tokenBoundaryHasOwn(envelope, 'turnBonus')
      || typeof envelope.turnBonus !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(envelope.turnBonus) || envelope.turnBonus < 0) {
    fail('STRATEGY_TURN_BONUS_UNDECLARED', `${skill.name} requires an explicit nonnegative turnBonus`);
  }
  if (!tokenBoundaryHasOwn(envelope, 'resourceTransition')) {
    fail('STRATEGY_RESOURCE_TRANSITION_UNDECLARED', `${skill.name} requires an explicit resourceTransition object or null`);
  }
  validateResourceTransition(envelope.resourceTransition, skill.name);
  const tokenLifecycleObservationDescriptor = tokenLifecycleOwnData(envelope, 'tokenLifecycleObservation');
  if (!tokenLifecycleObservationDescriptor.valid) {
    fail('STRATEGY_TOKEN_LIFECYCLE_OBSERVATION_INVALID',
      'tokenLifecycleObservation must be an inspectable own data property');
  }
  const tokenLifecycleObservation = tokenLifecycleObservationDescriptor.present
    ? validateTokenLifecycleObservation(
      tokenLifecycleObservationDescriptor.value, skill, currentViewerSkillDescriptor, allowLifecycleHypothesis
    ) : null;
  // Snapshot the envelope slot as an own data descriptor before reading it.
  // A provider-supplied getter must not execute during candidate admission.
  let tokenTransitionDescriptor;
  try {
    tokenTransitionDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(envelope, 'tokenTransition');
  } catch (_reflectionError) {
    fail('STRATEGY_TOKEN_TRANSITION_INVALID',
      `${skill.name} tokenTransition descriptor could not be inspected`);
  }
  if (!tokenTransitionDescriptor
      || !tokenBoundaryHasOwn(tokenTransitionDescriptor, 'value')) {
    fail('STRATEGY_TOKEN_TRANSITION_INVALID',
      `${skill.name} tokenTransition must be an own data property`);
  }
  const ledgerRaw = tokenTransitionDescriptor.value;
  if (!ledgerRaw || typeof ledgerRaw !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(ledgerRaw)) {
    fail('STRATEGY_TOKEN_TRANSITION_MISSING', `${skill.name} requires an explicit tokenTransition`);
  }
  // Normalize nested values from own descriptors once. This rejects nested
  // accessors without calling them and prevents later consumers from reading
  // the provider's original object again.
  let ledger = readOwnDataTargetRecord(
    ledgerRaw, skill.name + ' tokenTransition', 'STRATEGY_TOKEN_TRANSITION_INVALID');
  // Keep the catalog's evidence-rich canonical skill-cost proof at this
  // boundary, then delegate the shared ledger, phase, cap and affordability
  // contract to the same validator used by the current-viewer producer and
  // Native Engine transaction path.
  const costRef = validateCanonicalSkillTokenCost(skill);
  const actorTokensMaxDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(actor, 'tokensMax');
  let prepared;
  try {
    prepared = NativeTokenTransitionContract.prepareNativeTokenTransition({
      transition: ledger,
      skillName: skill.name,
      canonicalCost: costRef.effectiveCost,
      suppliedSkillCost: skill.cost,
      suppliedSkillCostDeclared: true,
      actorId: actor.id,
      actorTokens: actor.tokens,
      actorTokensMaxPresent: actorTokensMaxDescriptor !== undefined,
      actorTokensMaxValue: actorTokensMaxDescriptor && tokenBoundaryHasOwn(actorTokensMaxDescriptor, 'value')
        ? actorTokensMaxDescriptor.value : undefined,
      tokenLedgerStateErrorCode: 'STRATEGY_TOKEN_STATE_INVALID',
      tokenTransitionErrorLabel: skill.name + ' tokenTransition'
    });
  } catch (error) {
    if (error && error.code === 'STRATEGY_SKILL_COST_MISMATCH') {
      fail('STRATEGY_SKILL_COST_MISMATCH',
        skill.name + ' action token cost ' + ledger.cost
          + ' does not match captured effective cost ' + costRef.effectiveCost, {
          expectedCost: costRef.effectiveCost,
          actualCost: ledger.cost,
          observations: costRef.observations
        });
    }
    // Preserve the catalog's established caller-facing TypeError contract
    // while the shared helper owns the underlying schema validation.
    if (error instanceof TOKEN_BOUNDARY_TYPE_ERROR && typeof error.message === 'string') {
      const message = error.message;
      const numericPrefix = 'tokenTransition.';
      const numericSuffix = ' must be a nonnegative safe integer';
      if (tokenBoundaryStringSlice(message, 0, numericPrefix.length) === numericPrefix
          && tokenBoundaryStringEndsWith(message, numericSuffix)) {
        const field = tokenBoundaryStringSlice(
          message, numericPrefix.length, message.length - numericSuffix.length);
        if (field === 'cost' || field === 'gain' || field === 'max') {
          throw new TOKEN_BOUNDARY_TYPE_ERROR(skill.name + ' tokenTransition.' + field
            + ' must be a nonnegative safe integer');
        }
      }
      const costPhasePrefix = 'tokenTransition.costPhase must be ';
      const gainPhasePrefix = 'tokenTransition.gainPhase must be ';
      if (message === 'tokenTransition.max must be greater than zero'
          || tokenBoundaryStringSlice(message, 0, costPhasePrefix.length) === costPhasePrefix
          || tokenBoundaryStringSlice(message, 0, gainPhasePrefix.length) === gainPhasePrefix
          || message === 'tokenTransition.gainOnlyIfActorAlive must be boolean') {
        throw new TOKEN_BOUNDARY_TYPE_ERROR(skill.name + ' tokenTransition phases/cap/survival policy are invalid');
      }
    }
    throw error;
  }
  ledger = prepared.tokenTransition;
  if (!prepared.affordable && !allowUnaffordable) {
    return { affordable: false, tokenTransition: ledger };
  }

  const evidence = envelope.evidence;
  if (!evidence || typeof evidence !== 'object'
      || !tokenBoundaryArrayEvery(['turnBonus', 'resourceTransition', 'tokenTransition'], key => typeof evidence[key] === 'string' && tokenBoundaryStringTrim(evidence[key]))) {
    fail('STRATEGY_ACTION_LEDGER_EVIDENCE_MISSING', `${skill.name} requires evidence for turnBonus, resourceTransition and tokenTransition`);
  }

  if (skill.name === 'Aegis Intervention') {
    let outcomesDescriptor;
    try {
      outcomesDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(envelope, 'riderOutcomes');
    } catch (_) {
      fail('STRATEGY_AEGIS_ACTIVATION_OUTCOME_UNRESOLVED',
        'Aegis Intervention riderOutcomes descriptor could not be inspected');
    }
    if (!outcomesDescriptor
        || !tokenBoundaryHasOwn(outcomesDescriptor, 'value')) {
      fail('STRATEGY_AEGIS_ACTIVATION_OUTCOME_UNRESOLVED',
        'Aegis Intervention candidate requires an own-data riderOutcomes record');
    }
    const outcomesRaw = outcomesDescriptor.value;
    if (!outcomesRaw || typeof outcomesRaw !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(outcomesRaw)) {
      fail('STRATEGY_AEGIS_ACTIVATION_OUTCOME_UNRESOLVED',
        'Aegis Intervention candidate requires envelope.riderOutcomes.aegisProtection.recipientIds with 1–2 explicit allies');
    }
    const outcomes = readOwnDataTargetRecord(
      outcomesRaw, 'Aegis Intervention riderOutcomes', 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID');
    const outcomeKeys = tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(outcomes));
    if (outcomeKeys.length < 1 || outcomeKeys.length > 2
        || outcomeKeys[0] !== 'aegisProtection'
        || (outcomeKeys.length === 2 && outcomeKeys[1] !== 'sacredOathShield')) {
      fail('STRATEGY_AEGIS_ACTIVATION_OUTCOME_UNRESOLVED',
        'Aegis Intervention riderOutcomes may contain only aegisProtection and optional sacredOathShield');
    }
    const aegisRaw = outcomes.aegisProtection;
    if (!aegisRaw || typeof aegisRaw !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(aegisRaw)) {
      fail('STRATEGY_AEGIS_ACTIVATION_OUTCOME_UNRESOLVED',
        'Aegis Intervention candidate requires envelope.riderOutcomes.aegisProtection.recipientIds with 1–2 explicit allies');
    }
    const aegis = readOwnDataTargetRecord(
      aegisRaw, 'Aegis Intervention aegisProtection', 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID');
    const keys = tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(aegis));
    if (keys.length !== 1 || keys[0] !== 'recipientIds') {
      fail('STRATEGY_AEGIS_ACTIVATION_OUTCOME_UNRESOLVED',
        'Aegis Intervention candidate requires only an explicit recipientIds outcome');
    }
    const ids = tokenBoundaryArrayMap(readOwnDataTargetArray(
      aegis.recipientIds, 'Aegis Intervention envelope recipientIds',
      'STRATEGY_AEGIS_RECIPIENT_SET_INVALID', 2, true
    ), (id, index) => normalizeNativeTargetIdentity(
      id, 'Aegis Intervention envelope recipientIds[' + index + ']',
      'STRATEGY_AEGIS_RECIPIENT_SET_INVALID'));
    const actorIdentity = normalizeNativeTargetIdentity(
      actor.id, 'Aegis actor ID', 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID');
    if (ids.length < 1 || ids.length > 2
        || tokenBoundaryArraySome(ids, id => id === actorIdentity) || tokenBoundarySetFromArray(ids).size !== ids.length) {
      fail('STRATEGY_AEGIS_RECIPIENT_SET_INVALID', 'Aegis recipient IDs must be unique allies other than the Paladin');
    }
    const rosterById = new Map(tokenBoundaryArrayMap(roster || [], unit => [
      normalizeNativeTargetIdentity(unit.id, 'Aegis roster unit ID', 'STRATEGY_AEGIS_RECIPIENT_SET_INVALID'),
      unit
    ]));
    const recipients = tokenBoundaryArrayMap(ids, id => tokenBoundaryMapGet(rosterById, id));
    if (tokenBoundaryArraySome(recipients, unit => !unit || TOKEN_BOUNDARY_STRING(unit.side) !== TOKEN_BOUNDARY_STRING(actor.side)
        || unit.alive !== true || !(TOKEN_BOUNDARY_NUMBER(unit.hp) > 0))) {
      fail('STRATEGY_AEGIS_RECIPIENT_SET_INVALID', 'Aegis candidate recipients must be living same-team combatants in the current roster');
    }
    if (outcomes.sacredOathShield != null) {
      const oath = readOwnDataTargetRecord(
        outcomes.sacredOathShield, 'Aegis Sacred Oath co-grant outcome',
        'STRATEGY_SACRED_OATH_SHIELD_OUTCOME_UNRESOLVED');
      const oathRecipient = tokenBoundaryHasOwn(oath, 'recipientId')
        ? normalizeNativeTargetIdentity(
          oath.recipientId, 'Aegis Sacred Oath recipientId',
          'STRATEGY_SACRED_OATH_SHIELD_OUTCOME_UNRESOLVED')
        : null;
      if (TOKEN_BOUNDARY_OBJECT_KEYS(oath).length !== 1 || oathRecipient !== actorIdentity) {
        fail('STRATEGY_SACRED_OATH_SHIELD_OUTCOME_UNRESOLVED', 'Aegis co-grant must explicitly identify the Paladin as the Sacred Oath shield recipient');
      }
      try {
        tokenBoundaryClone(oath);
      } catch (_) {
        fail('STRATEGY_SACRED_OATH_SHIELD_OUTCOME_UNRESOLVED',
          'Aegis Sacred Oath outcome must be an ordinary cloneable own-data record');
      }
    }
    // Exact schema plus primitive-array validation means this cloneability
    // check cannot traverse unvalidated objects or execute their accessors.
    try {
      tokenBoundaryClone(outcomesRaw);
    } catch (_) {
      fail('STRATEGY_AEGIS_RECIPIENT_SET_INVALID',
        'Aegis rider outcomes must be an ordinary cloneable own-data graph');
    }
  }
  if (skill.kind === 'atk') {
    if (envelope.procCatalogComplete !== true || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(envelope.procConfig)) {
      fail('STRATEGY_PROC_CATALOG_INCOMPLETE', `${skill.name} attack must declare a complete proc catalog and procConfig array`);
    }
  } else {
    const resolvers = actionResolvers;
    if (typeof resolvers[skill.name] !== 'function' && typeof resolvers[skill.kind] !== 'function') {
      fail('STRATEGY_ACTION_RESOLVER_MISSING', `${skill.name} (${skill.kind}) has no registered native resolver`);
    }
    if (skill.name === 'Revive') {
      if (envelope.expiryClock !== 'recipient_owner_turn') {
        fail('STRATEGY_REVIVE_EXPIRY_CLOCK_UNDECLARED', 'Revive requires recipient_owner_turn shield expiry');
      }
      if (typeof evidence.expiryClock !== 'string' || !tokenBoundaryStringTrim(evidence.expiryClock)) {
        fail('STRATEGY_REVIVE_EXPIRY_EVIDENCE_MISSING', 'Revive requires evidence for its recipient owner-turn shield expiry');
      }
    }
  }
  return { affordable: prepared.affordable, tokenTransition: ledger, tokenLifecycleObservation };
}


function stableDecisionValue(value, active = new TOKEN_BOUNDARY_WEAK_SET_CONSTRUCTOR()) {
  if (value === undefined) return { $veyraType: 'undefined' };
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!TOKEN_BOUNDARY_NUMBER_IS_FINITE(value)) {
      fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
        'runtime roster and decision context cannot contain non-finite numbers');
    }
    return value;
  }
  if (typeof value !== 'object') {
    fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
      `runtime roster and decision context contain unsupported ${typeof value} value`);
  }
  if (tokenBoundaryWeakSetHas(active, value)) {
    fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
      'runtime roster and decision context cannot contain circular references');
  }
  const prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(value);
  if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(value) && prototype !== Object.prototype && prototype !== null) {
    fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
      'runtime roster and decision context must use plain objects and arrays');
  }
  tokenBoundaryWeakSetAdd(active, value);
  let normalized;
  if (TOKEN_BOUNDARY_ARRAY_IS_ARRAY(value)) {
    normalized = tokenBoundaryArrayMap(value, item => stableDecisionValue(item, active));
  } else {
    normalized = tokenBoundaryObjectFromEntries(tokenBoundaryArrayMap(tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(value)), key => [key, stableDecisionValue(value[key], active)]));
  }
  tokenBoundaryWeakSetDelete(active, value);
  return normalized;
}

function hashRuntimeDecisionState(roster, actorId, context) {
  // Bind every enumerable scheduler/runtime field, not a hand-maintained allowlist.
  // This catches new branch, queue, initiative or turn-position fields without
  // silently leaving them outside the decision fingerprint. The raw response
  // object is excluded only when its exact pre-callback R244 normalized snapshot
  // is present; the detached snapshot itself remains in the fingerprint.
  let hashContext = context ?? {};
  if (hashContext && hashContext.gameClientNormalizedState) {
    hashContext = { ...hashContext };
    delete hashContext.gameClientState;
  }
  const payload = stableDecisionValue({ actorId: TOKEN_BOUNDARY_STRING(actorId), roster, context: hashContext });
  let serialized;
  try {
    serialized = JSON.stringify(payload);
  } catch (cause) {
    fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
      'runtime roster and decision context must be JSON-serializable for decision binding',
      { cause: cause && cause.message ? cause.message : TOKEN_BOUNDARY_STRING(cause) });
  }
  if (typeof serialized !== 'string') {
    fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
      'runtime roster and decision context did not produce a JSON decision binding');
  }
  return sha256Hex(serialized);
}

const DECISION_BINDING_FIELDS = TOKEN_BOUNDARY_OBJECT_FREEZE([
  'decisionKey', 'decisionStateSha256', 'invocation', 'providerId', 'providerConfigSha256',
  'callbackKind', 'callbackInvocation', 'requestSha256'
]);

function buildProviderCallbackBinding(decisionBinding, callbackKind, request, callbackInvocation) {
  const canonicalRequest = stableDecisionValue({ callbackKind, request });
  const serialized = JSON.stringify(canonicalRequest);
  return {
    ...tokenBoundaryClone(decisionBinding),
    callbackKind,
    callbackInvocation,
    requestSha256: sha256Hex(serialized)
  };
}

function cloneDecisionContext(decisionContext) {
  if (!decisionContext || typeof decisionContext !== 'object'
      || !decisionContext.gameClientNormalizedState) {
    return tokenBoundaryClone(decisionContext);
  }
  const normalizedState = decisionContext.gameClientNormalizedState;
  const cloneInput = { ...decisionContext };
  // The mutable raw Response.json() graph is not a provider input once its
  // normalizer-issued R244 snapshot exists. In particular, do not clone or
  // traverse a page-adapter-mutated response after the callback boundary.
  delete cloneInput.gameClientState;
  delete cloneInput.gameClientNormalizedState;
  const cloned = tokenBoundaryClone(cloneInput);
  cloned.gameClientNormalizedState = normalizedState;
  return cloned;
}

function providerCallbackContext(decisionContext, callbackBinding) {
  return {
    ...cloneDecisionContext(decisionContext),
    runtimeProviderCallbackBinding: tokenBoundaryClone(callbackBinding)
  };
}

function decisionBindingDiagnosticSummary(supplied) {
  const summary = TOKEN_BOUNDARY_OBJECT_CREATE(null);
  for (let fieldIndex = 0; fieldIndex < DECISION_BINDING_FIELDS.length; fieldIndex += 1) {
    const key = DECISION_BINDING_FIELDS[fieldIndex];
    if (!tokenBoundaryHasOwn(supplied, key)) continue;
    const value = supplied[key];
    if (value === null || tokenBoundaryArrayIncludes(['string', 'number', 'boolean', 'undefined'], typeof value)) {
      summary[key] = value;
    } else {
      // A callback may place an object/Proxy in a scalar binding leaf. Keep
      // diagnostics useful without walking or cloning any caller-owned graph.
      summary[key] = '[non-primitive:' + typeof value + ']';
    }
  }
  return summary;
}

function assertDecisionBindingEcho(result, expected, providerName, actorId, skillName) {
  if (!result || typeof result !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(result)) {
    fail('STRATEGY_PROVIDER_DECISION_BINDING_RESULT_INVALID',
      `${providerName} must return an object carrying the current decision binding`,
      { providerName, actorId: TOKEN_BOUNDARY_STRING(actorId), skillName: skillName || null });
  }
  const supplied = result.decisionBinding;
  if (!supplied || typeof supplied !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(supplied)) {
    fail('STRATEGY_PROVIDER_DECISION_BINDING_MISSING',
      `${providerName} must echo context.runtimeDecisionBinding when strict decision binding is enabled`,
      { providerName, actorId: TOKEN_BOUNDARY_STRING(actorId), skillName: skillName || null });
  }
  const keys = TOKEN_BOUNDARY_OBJECT_KEYS(supplied);
  const missing = tokenBoundaryArrayFilter(DECISION_BINDING_FIELDS, key => !tokenBoundaryHasOwn(supplied, key));
  const unknown = tokenBoundaryArrayFilter(keys, key => !tokenBoundaryArrayIncludes(DECISION_BINDING_FIELDS, key));
  const mismatched = tokenBoundaryArrayFilter(DECISION_BINDING_FIELDS, key => tokenBoundaryHasOwn(supplied, key)
    && supplied[key] !== expected[key]);
  if (missing.length || unknown.length || mismatched.length) {
    fail('STRATEGY_PROVIDER_DECISION_BINDING_MISMATCH',
      `${providerName} returned a stale or malformed decision binding for ${actorId}:${skillName || '(decision)'}`,
      {
        providerName, actorId: TOKEN_BOUNDARY_STRING(actorId), skillName: skillName || null,
        missingFields: missing, unknownFields: tokenBoundaryArraySort(unknown), mismatchedFields: mismatched,
        expected: tokenBoundaryClone(expected), supplied: decisionBindingDiagnosticSummary(supplied)
      });
  }
  return true;
}

function withoutDecisionBinding(result) {
  const { decisionBinding, ...payload } = result;
  return payload;
}

const MAX_RUNTIME_SKILL_INVENTORY_SKILLS = 1024;
const MAX_RUNTIME_SKILL_INVENTORY_NAME_LENGTH = 256;
const MAX_RUNTIME_SKILL_INVENTORY_EVIDENCE_LENGTH = 4096;

// Callback output is part of the decision-time inventory trust boundary. Take
// one bounded descriptor snapshot and use only detached primitives afterwards;
// Object.keys, direct property reads and Array#slice would execute caller
// accessors on this callback result.
function snapshotRuntimeSkillInventoryNames(value) {
  let isArray;
  try {
    isArray = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(value);
  } catch (_error) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
      'runtimeSkillInventoryProvider.skillNames must be an inspectable ordinary array');
  }
  if (!isArray) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
      'runtimeSkillInventoryProvider.skillNames must be an array');
  }

  let lengthDescriptor;
  try {
    // Read and bound the own length descriptor before prototype/key reflection.
    // Over-limit arrays can be rejected without invoking either remaining
    // caller-controlled Proxy reflection trap or materializing a key list.
    lengthDescriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(value, 'length');
  } catch (_error) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
      'runtimeSkillInventoryProvider.skillNames length must be inspectable');
  }
  if (!lengthDescriptor
      || !tokenBoundaryHasOwn(lengthDescriptor, 'value')
      || !TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(lengthDescriptor.value)
      || lengthDescriptor.value < 0
      || lengthDescriptor.value > MAX_RUNTIME_SKILL_INVENTORY_SKILLS
      || lengthDescriptor.enumerable !== false) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
      'runtimeSkillInventoryProvider.skillNames must be a bounded ordinary dense array');
  }

  const length = lengthDescriptor.value;
  let prototype;
  let keys;
  try {
    prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(value);
    keys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(value);
  } catch (_error) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
      'runtimeSkillInventoryProvider.skillNames prototype and keys must be inspectable');
  }
  // An extensible Proxy array may report arbitrary configurable phantom keys
  // while retaining its valid non-configurable length descriptor. Reject the
  // oversized key inventory before filter/includes work or element reflection.
  if (keys.length > length + 1) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
      'runtimeSkillInventoryProvider.skillNames own-key count exceeds its bounded dense-array shape');
  }
  if (prototype !== Array.prototype) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
      'runtimeSkillInventoryProvider.skillNames must be an ordinary dense array');
  }
  const expectedKeys = tokenBoundarySetFromArray(['length']);
  for (let index = 0; index < length; index += 1) tokenBoundarySetAdd(expectedKeys, TOKEN_BOUNDARY_STRING(index));
  const unknownKeys = tokenBoundaryArrayFilter(keys, key => typeof key !== 'string' || !tokenBoundarySetHas(expectedKeys, key));
  const missingIndexes = [];
  for (let index = 0; index < length; index += 1) {
    if (!tokenBoundaryArrayIncludes(keys, TOKEN_BOUNDARY_STRING(index))) tokenBoundaryArrayPush(missingIndexes, index);
  }
  if (unknownKeys.length || missingIndexes.length || keys.length !== length + 1) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
      'runtimeSkillInventoryProvider.skillNames must contain only dense indexed elements',
      { missingIndexes, unknownFields: tokenBoundaryArrayMap(unknownKeys, key => typeof key === 'symbol' ? '[symbol]' : key) });
  }

  const names = [];
  for (let index = 0; index < length; index += 1) {
    let descriptor;
    try {
      descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(value, TOKEN_BOUNDARY_STRING(index));
    } catch (_error) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
        'runtimeSkillInventoryProvider.skillNames element descriptors must be inspectable',
        { index });
    }
    if (!descriptor || !tokenBoundaryHasOwn(descriptor, 'value')
        || descriptor.enumerable !== true
        || typeof descriptor.value !== 'string'
        || descriptor.value.length > MAX_RUNTIME_SKILL_INVENTORY_NAME_LENGTH) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
        'runtimeSkillInventoryProvider.skillNames elements must be bounded nonempty own-data strings',
        { index });
    }
    const name = tokenBoundaryStringTrim(descriptor.value);
    if (!name) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
        'runtimeSkillInventoryProvider.skillNames elements must be bounded nonempty own-data strings',
        { index });
    }
    tokenBoundaryArrayPush(names, name);
  }
  return names;
}

function validateRuntimeSkillInventoryReaderResult(result) {
  if (!result || typeof result !== 'object') {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INVALID',
      'runtimeSkillInventoryProvider must return a synchronous own-data record');
  }
  let isArray;
  try {
    isArray = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(result);
  } catch (_error) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INVALID',
      'runtimeSkillInventoryProvider result must be an inspectable own-data record');
  }
  if (isArray) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INVALID',
      'runtimeSkillInventoryProvider must return a synchronous own-data record');
  }

  let prototype;
  let keys;
  const expected = ['complete', 'evidence', 'skillNames'];
  try {
    prototype = TOKEN_BOUNDARY_GET_PROTOTYPE_OF(result);
    keys = TOKEN_BOUNDARY_REFLECT_OWN_KEYS(result);
  } catch (_error) {
    // A Proxy may throw an arbitrary object/value here. Never inspect that
    // value's properties: even reading error.code could invoke another trap.
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INVALID',
      'runtimeSkillInventoryProvider result descriptors must be inspectable');
  }
  // The outer record has an exact three-field schema. Bound a Proxy-reported
  // key inventory before Promise/prototype classification, filtering, or any
  // field descriptor read.
  if (keys.length > expected.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SCHEMA_INVALID',
      'runtimeSkillInventoryProvider result own-key count exceeds its exact three-field schema');
  }
  // Classify real Promises only after reflection has completed successfully;
  // this keeps the catch path independent of caller-controlled thrown values.
  if (prototype === Promise.prototype) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_ASYNC_UNSUPPORTED',
      'runtimeSkillInventoryProvider must be synchronous so inventory and action enumeration share one decision boundary');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INVALID',
      'runtimeSkillInventoryProvider must return an ordinary or null-prototype record');
  }

  const missing = tokenBoundaryArrayFilter(expected, key => !tokenBoundaryArrayIncludes(keys, key));
  const unknown = tokenBoundaryArrayFilter(keys, key => typeof key !== 'string' || !tokenBoundaryArrayIncludes(expected, key));
  if (missing.length || unknown.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SCHEMA_INVALID',
      'runtimeSkillInventoryProvider must return exactly complete, evidence and skillNames as own-data fields',
      { missingFields: missing, unknownFields: tokenBoundaryArrayMap(unknown, key => typeof key === 'symbol' ? '[symbol]' : key) });
  }

  const values = TOKEN_BOUNDARY_OBJECT_CREATE(null);
  for (let fieldIndex = 0; fieldIndex < expected.length; fieldIndex += 1) {
    const field = expected[fieldIndex];
    let descriptor;
    try {
      descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(result, field);
    } catch (_error) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INVALID',
        'runtimeSkillInventoryProvider field descriptors must be inspectable',
        { field });
    }
    if (!descriptor || !tokenBoundaryHasOwn(descriptor, 'value')
        || descriptor.enumerable !== true) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SCHEMA_INVALID',
        'runtimeSkillInventoryProvider fields must be enumerable own data properties',
        { field });
    }
    values[field] = descriptor.value;
  }

  if (values.complete !== true) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INCOMPLETE',
      'runtimeSkillInventoryProvider must explicitly return complete:true');
  }
  if (typeof values.evidence !== 'string'
      || values.evidence.length > MAX_RUNTIME_SKILL_INVENTORY_EVIDENCE_LENGTH) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_EVIDENCE_MISSING',
      'runtimeSkillInventoryProvider requires a bounded nonempty primitive source evidence reference');
  }
  const evidence = tokenBoundaryStringTrim(values.evidence);
  if (!evidence) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_EVIDENCE_MISSING',
      'runtimeSkillInventoryProvider requires a bounded nonempty primitive source evidence reference');
  }

  return {
    complete: true,
    evidence,
    skillNames: snapshotRuntimeSkillInventoryNames(values.skillNames)
  };
}

function actorKnownSkillNames(skills) {
  if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(skills)) throw new TypeError('actorKnownSkills must be an array');
  return tokenBoundaryArrayMap(skills, (skill, index) => {
    if (typeof skill === 'string') return tokenBoundaryStringTrim(skill);
    if (!skill || typeof skill !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(skill)) {
      throw new TypeError(`actorKnownSkills[${index}] must be a skill name or object with name`);
    }
    const name = typeof skill.name === 'string' ? skill.name : skill.skillName;
    if (typeof name !== 'string' || !tokenBoundaryStringTrim(name)) {
      throw new TypeError(`actorKnownSkills[${index}] must be a skill name or object with name`);
    }
    return tokenBoundaryStringTrim(name);
  });
}

function assertActorKnownSkillsMatchInventory(actorKnownSkills, inventory, actorId) {
  const projectedNames = actorKnownSkillNames(actorKnownSkills);
  if (tokenBoundarySetFromArray(projectedNames).size !== projectedNames.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_OBSERVATION_DUPLICATE',
      `actorKnownSkills contains duplicate names for actor ${actorId}`);
  }
  const expected = tokenBoundaryArraySort(tokenBoundaryArraySlice(inventory.skillNames));
  const actual = tokenBoundaryArraySort(tokenBoundaryArraySlice(projectedNames));
  if (expected.length !== actual.length || tokenBoundaryArraySome(expected, (name, index) => name !== actual[index])) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_OBSERVATION_MISMATCH',
      `actorKnownSkills must exactly match the decision-bound runtime skill inventory for actor ${actorId}`,
      { actorId: TOKEN_BOUNDARY_STRING(actorId), inventorySkillNames: expected, observationSkillNames: actual });
  }
  return true;
}

function resolveRuntimeSkillInventory(actor, actorId, context, classKitSkillNames, required, inventoryOverride = null) {
  const inventory = inventoryOverride ?? (context && typeof context === 'object' && !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(context)
    ? context.actorSkillInventory : null);
  if (inventory == null) {
    if (required) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_REQUIRED',
        `actor ${actorId} requires a complete decision-bound runtime skill inventory`,
        { actorId: TOKEN_BOUNDARY_STRING(actorId), decisionKey: context && context.decisionKey != null ? TOKEN_BOUNDARY_STRING(context.decisionKey) : null });
    }
    return {
      skillNames: tokenBoundaryArraySlice(classKitSkillNames),
      candidateSkillNames: tokenBoundaryArraySlice(classKitSkillNames),
      unrecognizedSkillNames: [],
      unrecognizedSkillDispositions: [],
      evidence: null,
      mode: 'legacy_class_kit_fallback'
    };
  }
  if (!inventory || typeof inventory !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(inventory)) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_INVALID', 'actorSkillInventory must be an object');
  }
  const allowedFields = ['complete', 'evidence', 'actorId', 'decisionKey', 'skillNames'];
  const unknownFields = tokenBoundaryArrayFilter(TOKEN_BOUNDARY_OBJECT_KEYS(inventory), key => !tokenBoundaryArrayIncludes(allowedFields, key));
  const missingFields = tokenBoundaryArrayFilter(allowedFields, key => !tokenBoundaryHasOwn(inventory, key));
  if (unknownFields.length || missingFields.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SCHEMA_INVALID',
      'actorSkillInventory must contain exactly complete, evidence, actorId, decisionKey and skillNames',
      { missingFields, unknownFields: tokenBoundaryArraySort(unknownFields) });
  }
  if (inventory.complete !== true) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_INCOMPLETE', 'actorSkillInventory must explicitly declare complete:true');
  }
  if (typeof inventory.evidence !== 'string' || !tokenBoundaryStringTrim(inventory.evidence)) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_EVIDENCE_MISSING', 'actorSkillInventory requires nonempty source evidence');
  }
  if (TOKEN_BOUNDARY_STRING(inventory.actorId) !== TOKEN_BOUNDARY_STRING(actorId) || actor == null || TOKEN_BOUNDARY_STRING(actor.id) !== TOKEN_BOUNDARY_STRING(actorId)) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_ACTOR_MISMATCH',
      'actorSkillInventory actorId must match the current decision actor',
      { expectedActorId: TOKEN_BOUNDARY_STRING(actorId), suppliedActorId: inventory.actorId == null ? null : TOKEN_BOUNDARY_STRING(inventory.actorId) });
  }
  if (typeof context?.decisionKey !== 'string' || !tokenBoundaryStringTrim(context.decisionKey)
      || typeof inventory.decisionKey !== 'string' || !tokenBoundaryStringTrim(inventory.decisionKey)
      || inventory.decisionKey !== context.decisionKey) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_DECISION_MISMATCH',
      'actorSkillInventory decisionKey must exactly match the current provider decisionKey',
      { contextDecisionKey: context?.decisionKey ?? null, inventoryDecisionKey: inventory.decisionKey ?? null });
  }
  if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(inventory.skillNames)) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SKILLS_INVALID', 'actorSkillInventory.skillNames must be an array');
  }
  const skillNames = tokenBoundaryArrayMap(inventory.skillNames, (name, index) => {
    if (typeof name !== 'string' || !tokenBoundaryStringTrim(name)) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SKILL_NAME_INVALID',
        `actorSkillInventory.skillNames[${index}] must be a nonempty string`, { index });
    }
    return tokenBoundaryStringTrim(name);
  });
  if (tokenBoundarySetFromArray(skillNames).size !== skillNames.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_DUPLICATE_SKILL', 'actorSkillInventory.skillNames must not contain duplicates');
  }
  const classKit = tokenBoundarySetFromArray(classKitSkillNames);
  const candidateSkillNames = tokenBoundaryArrayFilter(skillNames, name => tokenBoundarySetHas(classKit, name));
  const unrecognizedSkillNames = tokenBoundaryArrayFilter(skillNames, name => !tokenBoundarySetHas(classKit, name));
  const unrecognizedSkillDispositions = tokenBoundaryArrayMap(unrecognizedSkillNames, skillName => ({
    skillName,
    status: 'unresolved',
    reasonCode: 'STRATEGY_RUNTIME_SKILL_INVENTORY_OUTSIDE_CLASS_KIT',
    reason: `runtime inventory contains ${skillName}, but it has no mapping in ${actor.class}'s canonical class kit`
  }));
  return {
    // Preserve the complete exact same-response inventory for reconciliation
    // and strict completeness checks. Candidate generation consumes only the
    // independently mapped subset; unknown entries remain visible, never
    // silently converted into canonical actions.
    skillNames,
    candidateSkillNames,
    unrecognizedSkillNames,
    unrecognizedSkillDispositions,
    evidence: {
      complete: true,
      source: inventory.evidence,
      actorId: TOKEN_BOUNDARY_STRING(actorId),
      decisionKey: inventory.decisionKey,
      skillNames: tokenBoundaryArraySlice(skillNames)
    },
    mode: 'decision_bound_runtime_inventory'
  };
}

/**
 * Build a legal-action provider from the V4 skill catalog plus explicit rule providers.
 *
 * availabilityProvider({roster, actor, skill, context}) ->
 *   { status: 'available'|'unavailable', evidence, gates: { cooldown, charges, ultimateReadiness, resourceReadiness, statusRestrictions, modeRestrictions, skillSpecificRestrictions } }
 *
 * Native evidence overrides resourceReadiness only for R169 full-meter
 * ultimates, R182/R187-listed (skill, explicit advancedResourceName) pairs,
 * the R188 Judgment Bash/Oath pair in explicit solo 1v1 context, and the R190
 * Judgment Bash/Oath pair only at captured resource values in an exact 5v5 roster, and
 * the R189 canonical Heal/Revive actions whose complete captured action rows
 * use fixed token costs and contain no advanced-resource transition.
 * Each gate is { status: 'satisfied'|'blocked'|'not_applicable'|'unknown', evidence, reason? }.
 * Unknown provider-owned gates fail closed. The ultimateReadiness slot is replaced by a
 * native 100/100 derivation for catalogued ultimates; providers should mark it not_applicable.
 * An 'available' aggregate is valid only when every gate is satisfied or explicitly not_applicable;
 * an 'unavailable' aggregate must agree with at least one blocked gate.
 *
 * targetProvider({roster, actor, skill, context}) ->
 *   { complete: true, evidence, targets: [{targetId?, targetIds?, targetCount?, metadata?}],
 *     coverage: { evaluatedUnitIds, eligibleUnitIds, excludedUnits: [{unitId, reason, evidence}] } }
 * Coverage must partition the complete roster; attack/heal/revive candidates must equal
 * the eligible IDs exactly. This audits provider completeness, not the underlying game rule.
 *
 * actionEnvelopeProvider({roster, actor, skill, target, targetSpec, context}) ->
 *   { turnBonus, resourceTransition, tokenTransition, evidence, ...native-action fields }
 *
 * The generator derives only the observed 100/100 ultimate precondition; it does not infer cooldowns, target restrictions,
 * Heal thresholds, dynamic cost modifications or proc opportunities. Captured Revive is
 * a repeatable Cleric-line action, but readiness/cooldown remains a provider responsibility.
 */
function validateReviveRecipientStateProjection(projection, skill) {
  const invalid = () => fail(
    'STRATEGY_REVIVE_RECIPIENT_PROJECTION_INVALID',
    'R423 Revive recipient projection must retain the exact same-response typed same-side roster without raw identifiers'
  );
  const projectionFields = tokenBoundaryArraySort([
    'schema', 'completeness', 'descriptorBindingSha256', 'responseIdentitySha256',
    'turnIdentitySha256', 'actorIdentitySha256', 'actorSide', 'actorSideSourcePath',
    'targetSide', 'targetSideSourcePath', 'targetCount', 'unresolvedFields', 'recipients', 'evidence'
  ]);
  const isDigest = value => tokenBoundaryIsSha256Hex(value);
  if (!projection || typeof projection !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(projection)
      || tokenBoundaryArrayJoin(tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(projection)), '|')
        !== tokenBoundaryArrayJoin(projectionFields, '|')
      || projection.schema !== 'veyra.current_viewer_r244_revive_recipient_projection.r423.v2'
      || !tokenBoundaryArrayIncludes(['complete', 'incomplete'], projection.completeness)
      || typeof projection.evidence !== 'string' || !tokenBoundaryStringTrim(projection.evidence)
      || !isDigest(projection.descriptorBindingSha256)
      || projection.descriptorBindingSha256 !== sha256Hex(skillBook().skills[skill.name])
      || !isDigest(projection.responseIdentitySha256)
      || !isDigest(projection.turnIdentitySha256)
      || !isDigest(projection.actorIdentitySha256)
      || !tokenBoundaryArrayIncludes(['ally', 'enemy'], projection.actorSide)
      || projection.actorSideSourcePath !== 'turn.side'
      || projection.targetSide !== projection.actorSide
      || projection.targetSideSourcePath !== 'teams.' + projection.targetSide + '.players_by_num'
      || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(projection.recipients) || projection.recipients.length === 0
      || projection.targetCount !== projection.recipients.length
      || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(projection.unresolvedFields)) {
    invalid();
  }
  const recipientFields = tokenBoundaryArraySort([
    'targetKey', 'hpSourceState', 'aliveSourceState', 'maxHpSourceState',
    'shieldSourceState', 'reviveShieldAmountSourceState', 'reviveShieldTurnsSourceState',
    'targetSide', 'targetSideSourcePath', 'sameSideAsActor'
  ]);
  const keys = new TOKEN_BOUNDARY_SET_CONSTRUCTOR();
  const unresolved = [];
  const allowedStates = {
    hpSourceState: tokenBoundarySetFromArray(['number_zero', 'number_positive']),
    aliveSourceState: tokenBoundarySetFromArray(['boolean_true', 'boolean_false', 'number_zero', 'number_one']),
    maxHpSourceState: tokenBoundarySetFromArray(['number_positive']),
    shieldSourceState: tokenBoundarySetFromArray(['number_zero', 'number_positive'])
  };
  for (let rowIndex = 0; rowIndex < projection.recipients.length; rowIndex += 1) {
    const row = projection.recipients[rowIndex];
    if (!row || typeof row !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(row)
        || tokenBoundaryArrayJoin(tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(row)), '|')
          !== tokenBoundaryArrayJoin(recipientFields, '|')
        || !isDigest(row.targetKey) || tokenBoundarySetHas(keys, row.targetKey)
        || row.targetSide !== projection.actorSide
        || row.targetSideSourcePath !== projection.targetSideSourcePath
        || row.sameSideAsActor !== true) {
      invalid();
    }
    tokenBoundarySetAdd(keys, row.targetKey);
    const allowedStateEntries = tokenBoundaryObjectEntries(allowedStates);
    for (let stateIndex = 0; stateIndex < allowedStateEntries.length; stateIndex += 1) {
      const field = allowedStateEntries[stateIndex][0];
      const allowed = allowedStateEntries[stateIndex][1];
      if (typeof row[field] !== 'string' || !row[field]) invalid();
      if (!tokenBoundarySetHas(allowed, row[field])) tokenBoundaryArrayPush(unresolved, row.targetKey + ':' + field + '=' + row[field]);
    }
    if (typeof row.reviveShieldAmountSourceState !== 'string'
        || !row.reviveShieldAmountSourceState
        || typeof row.reviveShieldTurnsSourceState !== 'string'
        || !row.reviveShieldTurnsSourceState) invalid();
    const defeated = tokenBoundaryArrayIncludes(['boolean_false', 'number_zero'], row.aliveSourceState)
      && row.hpSourceState === 'number_zero';
    if (defeated) {
      const shieldFields = ['reviveShieldAmountSourceState', 'reviveShieldTurnsSourceState'];
      for (let fieldIndex = 0; fieldIndex < shieldFields.length; fieldIndex += 1) {
        const field = shieldFields[fieldIndex];
        if (!tokenBoundaryArrayIncludes(['number_zero', 'number_positive'], row[field])) {
          tokenBoundaryArrayPush(unresolved, row.targetKey + ':' + field + '=' + row[field]);
        }
      }
    }
  }
  if (tokenBoundaryArrayIncludes(projection.unresolvedFields, 'currentViewerIdentity:unresolved')) {
    tokenBoundaryArrayPush(unresolved, 'currentViewerIdentity:unresolved');
  }
  tokenBoundaryArraySort(unresolved);
  if (tokenBoundaryArraySome(projection.unresolvedFields, value => typeof value !== 'string' || !tokenBoundaryStringTrim(value))
      || tokenBoundarySetFromArray(projection.unresolvedFields).size !== projection.unresolvedFields.length
      || tokenBoundaryArrayJoin(tokenBoundaryArraySort(tokenBoundaryArraySlice(projection.unresolvedFields)), '|') !== tokenBoundaryArrayJoin(unresolved, '|')
      || projection.completeness !== (unresolved.length === 0 ? 'complete' : 'incomplete')) {
    invalid();
  }
  return tokenBoundaryClone(projection);
}

function createReviveRecipientStateCoverageR489(projection) {
  if (!projection || projection.completeness !== 'complete'
      || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(projection.unresolvedFields) || projection.unresolvedFields.length !== 0
      || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(projection.recipients) || projection.recipients.length === 0
      || !tokenBoundaryArraySome(projection.recipients, row => row && row.sameSideAsActor === true
        && tokenBoundaryArrayIncludes(['boolean_false', 'number_zero'], row.aliveSourceState)
        && row.hpSourceState === 'number_zero')) return null;
  const rows = tokenBoundaryArrayMap(projection.recipients, recipient => ({
    targetKey: recipient.targetKey,
    hpSourceState: recipient.hpSourceState,
    aliveSourceState: recipient.aliveSourceState,
    maxHpSourceState: recipient.maxHpSourceState,
    shieldSourceState: recipient.shieldSourceState,
    reviveShieldAmountSourceState: recipient.reviveShieldAmountSourceState,
    reviveShieldTurnsSourceState: recipient.reviveShieldTurnsSourceState,
    descriptorBindingSha256: projection.descriptorBindingSha256,
    responseIdentitySha256: projection.responseIdentitySha256,
    turnIdentitySha256: projection.turnIdentitySha256,
    actorIdentitySha256: projection.actorIdentitySha256,
    actorSide: projection.actorSide,
    actorSideSourcePath: 'turn.side',
    targetSide: recipient.targetSide,
    targetSideSourcePath: recipient.targetSideSourcePath,
    sameSideAsActor: true
  }));
  tokenBoundaryArraySort(rows, (left, right) => tokenBoundaryStringLocaleCompare(left.targetKey, right.targetKey));
  const recipientSetSha256 = sha256Hex(rows);
  return {
    schema: 'veyra.r489.revive_recipient_state_coverage.v3',
    completeness: 'complete',
    descriptorBindingSha256: projection.descriptorBindingSha256,
    responseIdentitySha256: projection.responseIdentitySha256,
    turnIdentitySha256: projection.turnIdentitySha256,
    actorIdentitySha256: projection.actorIdentitySha256,
    actorSide: projection.actorSide,
    actorSideSourcePath: 'turn.side',
    targetCount: rows.length,
    recipientSetSha256,
    targets: tokenBoundaryArrayMap(rows, row => ({ ...row, recipientBindingSha256: recipientSetSha256 }))
  };
}

function reviveRecipientStateDiagnosticFields(projection) {
  if (!projection) return {};
  const coverage = createReviveRecipientStateCoverageR489(projection);
  return {
    reviveRecipientStateProjection: tokenBoundaryClone(projection),
    ...(coverage ? { reviveRecipientStateCoverage: coverage } : {})
  };
}

function validateUnresolvedTargetSet(targetSet, skillName, skill = null) {
  if (!targetSet || typeof targetSet !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(targetSet)
      || !tokenBoundaryHasOwn(targetSet, 'status')) return null;
  const expected = ['evidence', 'reasonCode', 'status', 'unresolvedInputs'];
  const hasReviveProjection = skillName === 'Revive'
    && tokenBoundaryHasOwn(targetSet, 'reviveRecipientStateProjection');
  const fields = tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(targetSet));
  const missing = tokenBoundaryArrayFilter(expected, key => !tokenBoundaryHasOwn(targetSet, key));
  const unknown = tokenBoundaryArrayFilter(fields, key => !tokenBoundaryArrayIncludes(expected, key)
    && !(hasReviveProjection && key === 'reviveRecipientStateProjection'));
  if (missing.length || unknown.length || targetSet.status !== 'unresolved'
      || targetSet.reasonCode !== 'target_set_input_unknown'
      || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(targetSet.unresolvedInputs) || targetSet.unresolvedInputs.length === 0
      || tokenBoundaryArraySome(targetSet.unresolvedInputs, value => typeof value !== 'string' || !tokenBoundaryStringTrim(value))
      || tokenBoundarySetFromArray(targetSet.unresolvedInputs).size !== targetSet.unresolvedInputs.length
      || typeof targetSet.evidence !== 'string' || !tokenBoundaryStringTrim(targetSet.evidence)) {
    fail('STRATEGY_TARGET_SET_UNRESOLVED_SCHEMA_INVALID',
      `${skillName} unresolved target set must contain exactly status, reasonCode, unresolvedInputs and evidence (plus an optional Revive diagnostic projection)`,
      { missingFields: missing, unknownFields: unknown, status: targetSet.status, reasonCode: targetSet.reasonCode });
  }
  return {
    reasonCode: targetSet.reasonCode,
    unresolvedInputs: tokenBoundaryArraySort(tokenBoundaryArraySlice(targetSet.unresolvedInputs)),
    evidence: targetSet.evidence,
    ...(hasReviveProjection
      ? { reviveRecipientStateProjection: validateReviveRecipientStateProjection(
        targetSet.reviveRecipientStateProjection, skill
      ) } : {})
  };
}

function createNativeLegalActionProvider({
  availabilityProvider,
  targetProvider,
  actionEnvelopeProvider,
  actionResolvers = {},
  catalog = skillBook(),
  rulesetId = 'v4-explicit-rule-providers',
  maxActions = 256,
  requireRuntimeSkillInventory = false,
  runtimeSkillInventoryProvider = null,
  runtimeSkillInventoryProviderId = null,
  runtimeSkillInventoryProviderConfigHash = null,
  requireDecisionBindingEcho = false,
  unresolvedAvailabilityPolicy = 'exclude_skill',
  collectHypothesisOnlyTokenCandidates = false
} = {}) {
  if (typeof availabilityProvider !== 'function') throw new TypeError('availabilityProvider is required and must return explicit evidence-bearing assessments for all seven eligibility gates');
  if (typeof actionEnvelopeProvider !== 'function') throw new TypeError('actionEnvelopeProvider is required');
  const configuredActionResolvers = composeCaptureBackedActionResolvers(actionResolvers);
  const resolvedActionResolverTables = new TOKEN_BOUNDARY_WEAK_SET_CONSTRUCTOR();
  const resolveActionResolvers = overrides => {
    const resolved = composeCaptureBackedActionResolvers(configuredActionResolvers, overrides);
    tokenBoundaryWeakSetAdd(resolvedActionResolverTables, resolved);
    return resolved;
  };
  if (!catalog || !catalog.kits || !catalog.skills) throw new TypeError('catalog must contain skills and kits');
  // The legal-action catalog is part of the deterministic ruleset. Snapshot it
  // at provider construction so caller mutation cannot change actions halfway
  // through a search/replay.
  const catalogSnapshot = tokenBoundaryClone(catalog);
  if (typeof rulesetId !== 'string' || !tokenBoundaryStringTrim(rulesetId)) throw new TypeError('rulesetId must be a nonempty string');
  if (!TOKEN_BOUNDARY_NUMBER_IS_INTEGER(maxActions) || maxActions < 1 || maxActions > 10000) throw new RangeError('maxActions must be in [1,10000]');
  if (typeof requireRuntimeSkillInventory !== 'boolean') throw new TypeError('requireRuntimeSkillInventory must be boolean');
  if (typeof requireDecisionBindingEcho !== 'boolean') throw new TypeError('requireDecisionBindingEcho must be boolean');
  if (typeof collectHypothesisOnlyTokenCandidates !== 'boolean') {
    throw new TypeError('collectHypothesisOnlyTokenCandidates must be boolean');
  }
  if (!tokenBoundaryArrayIncludes(['error', 'exclude_skill'], unresolvedAvailabilityPolicy)) {
    throw new TypeError("unresolvedAvailabilityPolicy must be 'error' or 'exclude_skill'");
  }
  if (requireDecisionBindingEcho && (!requireRuntimeSkillInventory || typeof runtimeSkillInventoryProvider !== 'function')) {
    throw new TypeError('requireDecisionBindingEcho=true requires a decision-bound runtimeSkillInventoryProvider');
  }
  if (runtimeSkillInventoryProvider != null && typeof runtimeSkillInventoryProvider !== 'function') {
    throw new TypeError('runtimeSkillInventoryProvider must be a synchronous function');
  }
  if (runtimeSkillInventoryProvider != null && !requireRuntimeSkillInventory) {
    throw new TypeError('runtimeSkillInventoryProvider requires requireRuntimeSkillInventory=true');
  }
  if (runtimeSkillInventoryProvider != null) {
    if (typeof runtimeSkillInventoryProviderId !== 'string' || !tokenBoundaryStringTrim(runtimeSkillInventoryProviderId)) {
      throw new TypeError('runtimeSkillInventoryProviderId is required when runtimeSkillInventoryProvider is configured');
    }
    if (typeof runtimeSkillInventoryProviderConfigHash !== 'string'
        || !tokenBoundaryIsSha256Hex(runtimeSkillInventoryProviderConfigHash, true)) {
      throw new TypeError('runtimeSkillInventoryProviderConfigHash must be a 64-character SHA-256 digest');
    }
  } else if (runtimeSkillInventoryProviderId != null || runtimeSkillInventoryProviderConfigHash != null) {
    throw new TypeError('runtime skill inventory provider identity/hash cannot be supplied without the provider');
  }

  let runtimeInventoryInvocation = 0;
  let runtimeProviderCallbackInvocation = 0;

  const legalActionsProvider = function legalActionsProvider(rosterInput, actorId, context = {}, actionResolversOverride = null) {
    actorId = normalizeNativeTargetIdentity(
      actorId, 'native action actorId', 'STRATEGY_ACTOR_ID_INVALID');
    const decisionActionResolvers = actionResolversOverride == null
      ? configuredActionResolvers
      : (tokenBoundaryWeakSetHas(resolvedActionResolverTables, actionResolversOverride)
        ? actionResolversOverride
        : composeCaptureBackedActionResolvers(configuredActionResolvers, actionResolversOverride));
    if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(rosterInput)) throw new TypeError('roster must be an array');
    // Check the token ledger first: this pre-clone gate is the earliest
    // consumer of actor tokens, and must reject accessor/inherited state before
    // any other descriptor inspection can trigger caller-owned Proxy traps.
    // It uses its own captured reflection surface and bounded indexed reads.
    validateTokenLedgerDescriptorsBeforeRosterClone(rosterInput);
    // Validate primitive own-data identities before touching the optional
    // Revive clock. Clock inspection may deliberately quarantine a malformed
    // or hostile Proxy record into a detached plain snapshot; validate the
    // resulting records strictly before structuredClone.
    validateNativeRosterIdentitiesBeforeClone(rosterInput, { requirePlainUnitRecords: false });
    const safeRosterInput = snapshotReviveShieldClockBeforeRosterClone(rosterInput);
    validateNativeRosterIdentitiesBeforeClone(safeRosterInput);
    const roster = tokenBoundaryClone(safeRosterInput);
    const byId = unitMap(roster);
    const actor = tokenBoundaryMapGet(byId, actorId);
    if (!actor) throw new RangeError(`actor ${actorId} is not in roster`);
    // Token-ledger values are required by the current candidate path. Validate
    // the controlled actor's own source state before invoking runtime inventory,
    // availability, target or action-envelope providers. Opponent token state
    // remains irrelevant to the owner's affordability decision.
    validateNativeActorTokenLedgerStateBeforeProviders(actor, actorId);
    if (actor.slotVacant === true) {
      fail('STRATEGY_ACTOR_VACANT_SLOT_INVALID', `vacant initiative slot ${actorId} cannot act`, { actorId: TOKEN_BOUNDARY_STRING(actorId) });
    }
    if (actor.alive !== true || !(TOKEN_BOUNDARY_NUMBER(actor.hp) > 0)) throw new RangeError(`actor ${actorId} is not alive`);
    // Research.63/117 establish that Stun is consumed during owner-start after
    // target-owned DOT processing. The catalog must never create actions while
    // that scheduled skip is still pending; it does not consume Stun itself.
    validateActorStunActionBoundary(actor, actorId);
    if (typeof actor.class !== 'string' || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(catalogSnapshot.kits[actor.class])) {
      fail('STRATEGY_CLASS_KIT_MISSING', `no skill kit exists for actor class ${actor.class || '(missing)'}`);
    }

    const classKitSkillNames = catalogSnapshot.kits[actor.class];
    let decisionContext = context;
    let inventoryOverride = null;
    let decisionBinding = null;
    if (runtimeSkillInventoryProvider) {
      if (tokenBoundaryHasOwn(context, 'runtimeDecisionBinding')) {
        fail('STRATEGY_RUNTIME_DECISION_BINDING_CONTEXT_CONFLICT',
          'runtimeDecisionBinding is engine-owned and must not be supplied by caller context');
      }
      if (tokenBoundaryHasOwn(context, 'actorSkillInventory')) {
        fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_CONTEXT_CONFLICT',
          'do not combine runtimeSkillInventoryProvider with caller-supplied context.actorSkillInventory');
      }
      runtimeInventoryInvocation += 1;
      const decisionStateSha256 = hashRuntimeDecisionState(roster, actorId, context);
      const decisionKey = `${rulesetId}:decision:${runtimeInventoryInvocation}:${TOKEN_BOUNDARY_STRING(actorId)}:${tokenBoundaryStringSlice(decisionStateSha256, 0, 24)}`;
      const readerResult = runtimeSkillInventoryProvider({
        roster: tokenBoundaryClone(roster),
        actor: tokenBoundaryClone(actor),
        actorId: TOKEN_BOUNDARY_STRING(actorId),
        context: cloneDecisionContext(context),
        decisionKey,
        decisionStateSha256
      });
      // The descriptor validator classifies native Promises from their
      // prototype after successful reflection. Do not probe the then property
      // here: caller-owned Proxies (including revoked ones) must never receive
      // an ordinary property read before the fixed reader-error boundary.
      const normalizedReaderResult = validateRuntimeSkillInventoryReaderResult(readerResult);
      inventoryOverride = {
        ...normalizedReaderResult,
        actorId: TOKEN_BOUNDARY_STRING(actorId),
        decisionKey
      };
      decisionBinding = {
        decisionKey,
        decisionStateSha256,
        invocation: runtimeInventoryInvocation,
        providerId: runtimeSkillInventoryProviderId,
        providerConfigSha256: tokenBoundaryStringToLowerCase(runtimeSkillInventoryProviderConfigHash)
      };
      // Every action-source callback receives the same engine-created binding.
      // In strict mode it must echo that binding in its result, preventing a
      // stale cached response from silently crossing decision/branch boundaries.
      decisionContext = {
        ...cloneDecisionContext(context),
        decisionKey,
        runtimeDecisionBinding: tokenBoundaryClone(decisionBinding)
      };
    }
    const runtimeInventory = resolveRuntimeSkillInventory(
      actor, actorId, decisionContext, classKitSkillNames, requireRuntimeSkillInventory, inventoryOverride
    );
    if (decisionBinding) runtimeInventory.sourceBinding = tokenBoundaryClone(decisionBinding);
    currentViewerSkillDescriptorMetadataR422.assertCurrentViewerSkillInventoryBinding(
      decisionContext, actorId, runtimeInventory.skillNames
    );
    const legal = [];
    const hypothesisOnlyTokenCandidates = [];
    const skillNames = runtimeInventory.candidateSkillNames || runtimeInventory.skillNames;
    // Preserve why every class-kit skill entered or did not enter the native
    // legal set. The paired counterfactual adapter consumes this report; it
    // must never infer an exclusion from a missing action alone.
    const skillDispositionByName = new Map();
    for (let classKitIndex = 0; classKitIndex < classKitSkillNames.length; classKitIndex += 1) {
      const skillName = classKitSkillNames[classKitIndex];
      if (!tokenBoundaryArrayIncludes(skillNames, skillName)) {
        const row = catalogSnapshot.skills[skillName];
        tokenBoundaryMapSet(skillDispositionByName, skillName, {
          skillName,
          kind: row?.kind || 'unknown',
          status: 'excluded',
          reasonCode: 'not_in_runtime_skill_inventory',
          reason: 'skill is absent from the complete decision-bound runtime inventory',
          evidence: {
            source: 'runtime_skill_inventory',
            inventoryMode: runtimeInventory.mode,
            inventoryEvidence: runtimeInventory.evidence ? tokenBoundaryClone(runtimeInventory.evidence) : null,
            decisionBinding: decisionBinding ? tokenBoundaryClone(decisionBinding) : null
          }
        });
      }
    }
    if (tokenBoundarySetFromArray(skillNames).size !== skillNames.length) {
      fail('STRATEGY_SKILL_CATALOG_DUPLICATE_KIT_ENTRY', `class kit ${actor.class} contains duplicate skill entries`);
    }
    for (let skillIndex = 0; skillIndex < skillNames.length; skillIndex += 1) {
      const skillName = skillNames[skillIndex];
      const row = catalogSnapshot.skills[skillName];
      if (!row || !tokenBoundaryArrayIncludes(['atk', 'heal', 'revive', 'support'], row.kind)) {
        fail('STRATEGY_SKILL_CATALOG_INVALID', `class kit references unknown/unsupported skill ${skillName}`);
      }
      let skill;
      try {
        skill = getSkill(skillName);
      } catch (cause) {
        fail('STRATEGY_SKILL_CATALOG_CANONICAL_SKILL_MISSING', `catalog skill ${skillName} has no canonical skill definition`, {
          cause: cause && cause.message ? cause.message : TOKEN_BOUNDARY_STRING(cause)
        });
      }
      if (row.kind !== skill.kind || row.cost !== skill.cost || row.ult !== skill.ultimate) {
        fail('STRATEGY_SKILL_CATALOG_ROW_MISMATCH',
          `catalog row for ${skillName} conflicts with canonical kind/cost/ultimate definition`, {
            catalog: { kind: row.kind, cost: row.cost, ultimate: row.ult },
            canonical: { kind: skill.kind, cost: skill.cost, ultimate: skill.ultimate }
          });
      }
      // Settle canonical fixed-token affordability before any caller provider
      // or target enumeration. The later envelope ledger remains independent.
      const tokenReadiness = deriveTokenAffordabilityPreflight(actor, skill, actorId);
      if (tokenReadiness.status === 'blocked') {
        tokenBoundaryMapSet(skillDispositionByName, skillName, {
          skillName, kind: skill.kind, status: 'excluded',
          reasonCode: 'token_affordability_blocked',
          reason: `actor has ${tokenReadiness.currentTokens} tokens; ${skillName} requires ${tokenReadiness.requiredTokens}`,
          evidence: { tokenReadiness: tokenBoundaryClone(tokenReadiness) },
          ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
            availability: null, target: null, actionEnvelopes: []
          } } : {})
        });
        if (!collectHypothesisOnlyTokenCandidates) continue;
      }

      const currentViewerSkillDescriptor = currentViewerSkillDescriptorMetadataR422.resolveCurrentViewerSkillDescriptorBinding(
        decisionContext, actorId, skillName
      );
      const availabilityRequest = {
        roster: tokenBoundaryClone(roster), actor: tokenBoundaryClone(actor), skill: tokenBoundaryClone(skill),
        currentViewerSkillDescriptor: currentViewerSkillDescriptor ? tokenBoundaryClone(currentViewerSkillDescriptor) : null
      };
      const availabilityCallbackBinding = requireDecisionBindingEcho
        ? buildProviderCallbackBinding(decisionBinding, 'availabilityProvider', availabilityRequest,
          ++runtimeProviderCallbackInvocation)
        : null;
      const availabilityResultRaw = availabilityProvider({
        ...availabilityRequest,
        context: availabilityCallbackBinding
          ? providerCallbackContext(decisionContext, availabilityCallbackBinding)
          : cloneDecisionContext(decisionContext)
      });
      const availabilityResult = snapshotAvailabilityProviderResult(
        availabilityResultRaw, { includeDecisionBinding: requireDecisionBindingEcho });
      if (requireDecisionBindingEcho) {
        assertDecisionBindingEcho(availabilityResult, availabilityCallbackBinding, 'availabilityProvider', actorId, skillName);
      }
      const availability = validateStatus(
        requireDecisionBindingEcho ? withoutDecisionBinding(availabilityResult) : availabilityResult,
        skill, actorId, actor, decisionContext, roster, unresolvedAvailabilityPolicy
      );
      if (availability.status === 'unknown') {
        const unresolvedGates = tokenBoundaryArraySlice(availability.unresolvedGates);
        const availabilityDiagnosticEvidence = {
          availabilityEvidence: availability.evidence,
          gates: tokenBoundaryClone(availability.gates),
          unresolvedGateDetails: tokenBoundaryArrayMap(unresolvedGates, gateName => ({
            gateName, reason: availability.gates[gateName].reason, evidence: availability.gates[gateName].evidence
          })),
          policy: 'exclude_this_skill_keep_other_independently_validated_actions'
        };
        if (tokenReadiness.status === 'blocked') {
          // Keep the established primary disposition for a canonical token
          // affordability failure. The opt-in conditional path may inspect
          // other gates, but an unresolved non-token gate must not rewrite the
          // original Native token-readiness diagnosis.
          const tokenBlockedDisposition = tokenBoundaryMapGet(skillDispositionByName, skillName);
          tokenBoundaryMapSet(skillDispositionByName, skillName, {
            ...tokenBlockedDisposition,
            unresolvedGates,
            evidence: {
              ...tokenBlockedDisposition.evidence,
              availability: availabilityDiagnosticEvidence
            },
            ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
              availability: tokenBoundaryClone(availabilityCallbackBinding), target: null, actionEnvelopes: []
            } } : {})
          });
        } else {
          tokenBoundaryMapSet(skillDispositionByName, skillName, {
            skillName, kind: skill.kind, status: 'unresolved',
            reasonCode: 'unknown_availability_gate',
            reason: `one or more eligibility gates for ${skillName} cannot be established from this decision state`,
            unresolvedGates,
            evidence: availabilityDiagnosticEvidence,
            ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
              availability: tokenBoundaryClone(availabilityCallbackBinding), target: null, actionEnvelopes: []
            } } : {})
          });
        }
        continue;
      }
      if (availability.status === 'unavailable') {
        const blockedGates = [];
        const availabilityGateEntries = tokenBoundaryObjectEntries(availability.gates);
        for (let gateIndex = 0; gateIndex < availabilityGateEntries.length; gateIndex += 1) {
          const entry = availabilityGateEntries[gateIndex];
          const gateName = entry[0];
          const gate = entry[1];
          if (gate.status === 'blocked') {
            tokenBoundaryArrayPush(blockedGates, { gateName, reason: gate.reason, evidence: gate.evidence });
          }
        }
        tokenBoundaryMapSet(skillDispositionByName, skillName, {
          skillName, kind: skill.kind, status: 'excluded',
          reasonCode: 'availability_gate_blocked',
          reason: `one or more explicit availability gates block ${skillName}`,
          evidence: {
            availabilityEvidence: availability.evidence,
            gates: tokenBoundaryClone(availability.gates),
            blockedGates
          },
          ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
            availability: tokenBoundaryClone(availabilityCallbackBinding), target: null, actionEnvelopes: []
          } } : {})
        });
        continue;
      }

      let targetSet;
      let targetCallbackBinding = null;
      let reviveRecipientStateProjection = null;
      // Shared with the post-enumeration shield-rejection check below.
      let reviveShieldClockStates = new Map();
      let reviveTargetSetUnresolved = null;
      let reviveTargetProviderInvoked = false;
      const invokeReviveTargetProvider = () => {
        if (reviveTargetProviderInvoked) return;
        if (typeof targetProvider !== 'function') {
          fail('STRATEGY_TARGET_PROVIDER_MISSING', 'Revive requires an evidence-bearing exhaustive targetProvider');
        }
        const targetRequest = {
          roster: tokenBoundaryClone(roster), actor: tokenBoundaryClone(actor), skill: tokenBoundaryClone(skill)
        };
        targetCallbackBinding = requireDecisionBindingEcho
          ? buildProviderCallbackBinding(decisionBinding, 'targetProvider', targetRequest,
            ++runtimeProviderCallbackInvocation)
          : null;
        targetSet = targetProvider({
          ...targetRequest,
          context: targetCallbackBinding
            ? providerCallbackContext(decisionContext, targetCallbackBinding)
            : cloneDecisionContext(decisionContext)
        });
        targetSet = snapshotTargetProviderResult(targetSet, skillName);
        if (requireDecisionBindingEcho) {
          assertDecisionBindingEcho(targetSet, targetCallbackBinding, 'targetProvider', actorId, skillName);
          targetSet = withoutDecisionBinding(targetSet);
        }
        reviveTargetProviderInvoked = true;
        reviveTargetSetUnresolved = validateUnresolvedTargetSet(targetSet, skillName, skill);
        if (reviveTargetSetUnresolved) {
          reviveRecipientStateProjection = reviveTargetSetUnresolved.reviveRecipientStateProjection || null;
          return;
        }
        if (!targetSet || typeof targetSet !== 'object' || targetSet.complete !== true
            || typeof targetSet.evidence !== 'string' || !tokenBoundaryStringTrim(targetSet.evidence)
            || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(targetSet.targets)) {
          fail('STRATEGY_TARGET_SET_INCOMPLETE', 'Revive targetProvider must return { complete:true, evidence, targets:[], coverage }');
        }
        const unknownTargetSetFields = tokenBoundaryArrayFilter(TOKEN_BOUNDARY_OBJECT_KEYS(targetSet),
          key => !tokenBoundaryArrayIncludes(['complete', 'evidence', 'targets', 'coverage', 'reviveRecipientStateProjection'], key));
        if (unknownTargetSetFields.length) {
          fail('STRATEGY_TARGET_SET_FIELDS_INVALID', 'Revive targetProvider returned unsupported target-set fields',
            { fields: tokenBoundaryArraySort(unknownTargetSetFields) });
        }
        reviveRecipientStateProjection = tokenBoundaryHasOwn(targetSet, 'reviveRecipientStateProjection')
          ? validateReviveRecipientStateProjection(targetSet.reviveRecipientStateProjection, skill)
          : null;
      };
      if (skillName === 'Sanctified Breach') {
        const hasCurrentViewerR244Binding = Boolean(decisionContext
          && (decisionContext.gameClientNormalizedState || decisionContext.gameClientState)
          && decisionContext.gameClientNativeIdToBattleKey
          && decisionContext.currentViewerSkillDescriptorBinding);
        if (hasCurrentViewerR244Binding) {
          // The offline R187 support recipient rule is not a live target
          // contract. Current-viewer Support must pass through the same
          // same-response R423 target provider as other skill families; until
          // that provider establishes the runtime target mapping, do not
          // synthesize a complete party recipient set from Engine-side
          // alive/HP projections alone.
          if (typeof targetProvider !== 'function') {
            fail('STRATEGY_TARGET_PROVIDER_MISSING',
              'current-viewer Sanctified Breach requires an evidence-bearing R423 targetProvider');
          }
          const targetRequest = {
            roster: tokenBoundaryClone(roster), actor: tokenBoundaryClone(actor), skill: tokenBoundaryClone(skill)
          };
          targetCallbackBinding = requireDecisionBindingEcho
            ? buildProviderCallbackBinding(decisionBinding, 'targetProvider', targetRequest,
              ++runtimeProviderCallbackInvocation)
            : null;
          targetSet = targetProvider({
            ...targetRequest,
            context: targetCallbackBinding
              ? providerCallbackContext(decisionContext, targetCallbackBinding)
              : cloneDecisionContext(decisionContext)
          });
          targetSet = snapshotTargetProviderResult(targetSet, skillName);
          if (requireDecisionBindingEcho) {
            assertDecisionBindingEcho(targetSet, targetCallbackBinding, 'targetProvider', actorId, skillName);
            targetSet = withoutDecisionBinding(targetSet);
          }
          const unresolvedTargetSet = validateUnresolvedTargetSet(targetSet, skillName);
          if (unresolvedTargetSet) {
            tokenBoundaryMapSet(skillDispositionByName, skillName, {
              skillName, kind: skill.kind, status: 'unresolved',
              reasonCode: unresolvedTargetSet.reasonCode,
              reason: 'current-viewer Sanctified Breach target semantics are not established by the same-response skill descriptor',
              unresolvedInputs: unresolvedTargetSet.unresolvedInputs,
              legalActionCount: 0,
              targetCandidateCount: 0,
              targetCandidateCountKnown: false,
              targetSetProbe: true,
              evidence: {
                targetSetEvidence: unresolvedTargetSet.evidence,
                policy: 'quarantine_this_skill_keep_other_independently_validated_sibling_actions',
                backendLegalityAuthenticated: false
              },
              ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
                availability: tokenBoundaryClone(availabilityCallbackBinding),
                target: targetCallbackBinding ? tokenBoundaryClone(targetCallbackBinding) : null,
                actionEnvelopes: []
              } } : {})
            });
            continue;
          }
          if (!targetSet || typeof targetSet !== 'object' || targetSet.complete !== true
              || typeof targetSet.evidence !== 'string' || !tokenBoundaryStringTrim(targetSet.evidence)
              || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(targetSet.targets)) {
            fail('STRATEGY_TARGET_SET_INCOMPLETE',
              'current-viewer Sanctified Breach targetProvider must return { complete:true, evidence, targets:[], coverage }');
          }
          const unknownTargetSetFields = tokenBoundaryArrayFilter(TOKEN_BOUNDARY_OBJECT_KEYS(targetSet),
            key => !tokenBoundaryArrayIncludes(['complete', 'evidence', 'targets', 'coverage'], key));
          if (unknownTargetSetFields.length) {
            fail('STRATEGY_TARGET_SET_FIELDS_INVALID',
              'current-viewer Sanctified Breach targetProvider returned unsupported target-set fields',
              { fields: tokenBoundaryArraySort(unknownTargetSetFields) });
          }
        } else {
          // This local recipient set is retained for the offline/simulator
          // contract only. It must not stand in for live R244 target evidence.
          const recipients = tokenBoundaryArrayFilter(roster, unit => TOKEN_BOUNDARY_STRING(unit.side) === TOKEN_BOUNDARY_STRING(actor.side)
            && unit.alive === true && TOKEN_BOUNDARY_NUMBER(unit.hp) > 0);
          if (!recipients.length || recipients.length > 5) {
            tokenBoundaryMapSet(skillDispositionByName, skillName, {
              skillName, kind: skill.kind, status: 'excluded',
              reasonCode: 'support_recipient_count_out_of_scope',
              reason: 'Sanctified Breach requires one to five living same-side recipients',
              evidence: { recipientIds: tokenBoundaryArrayMap(recipients, unit => TOKEN_BOUNDARY_STRING(unit.id)), count: recipients.length },
              ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
                availability: tokenBoundaryClone(availabilityCallbackBinding), target: null, actionEnvelopes: []
              } } : {})
            });
            continue;
          }
          if (tokenBoundaryArraySome(recipients, unit => TOKEN_BOUNDARY_NUMBER(unit.partyArmorPenTurns) > 0)) {
            tokenBoundaryMapSet(skillDispositionByName, skillName, {
              skillName, kind: skill.kind, status: 'excluded',
              reasonCode: 'support_recipient_refresh_unresolved',
              reason: 'Sanctified Breach recipient refresh/stacking is outside the native catalog contract',
              evidence: { recipientIds: tokenBoundaryArrayMap(tokenBoundaryArrayFilter(recipients, unit => TOKEN_BOUNDARY_NUMBER(unit.partyArmorPenTurns) > 0), unit => TOKEN_BOUNDARY_STRING(unit.id)) },
              ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
                availability: tokenBoundaryClone(availabilityCallbackBinding), target: null, actionEnvelopes: []
              } } : {})
            });
            continue;
          }
          const targetEvidence = 'captured party support action: targets living same-side recipients; native resolver enforces this recipient set';
          const eligibleUnitIds = tokenBoundaryArrayMap(recipients, unit => TOKEN_BOUNDARY_STRING(unit.id));
          targetSet = {
            complete: true,
            evidence: targetEvidence,
            targets: [{ targetCount: recipients.length }],
            coverage: createTargetCoverage(roster, eligibleUnitIds, targetEvidence, 'not a living same-side party recipient')
          };
        }
      } else if (skill.kind === 'revive') {
        // Captured Revive actions target defeated same-side roster members.
        // Availability (including any current cooldown/charge gate) remains
        // supplied independently; repeated casts in one match are observed.
        // A dead target retaining shield state is not silently declared legal:
        // the capture payload does not establish how Revive stacks/replaces it.
        const sameSideRoster = tokenBoundaryArrayFilter(roster, unit => TOKEN_BOUNDARY_STRING(unit.side) === TOKEN_BOUNDARY_STRING(actor.side)
          && unit.slotVacant !== true);
        // The R244 current-viewer path is invoked before local Revive preflight
        // so a malformed recipient still yields a source-only incomplete
        // diagnostic. Its candidate set is never used on either early return.
        const hasCurrentViewerR244Binding = decisionContext
          && (decisionContext.gameClientNormalizedState || decisionContext.gameClientState)
          && decisionContext.gameClientNativeIdToBattleKey
          && decisionContext.currentViewerSkillDescriptorBinding;
        if (hasCurrentViewerR244Binding) invokeReviveTargetProvider();
        const invalidLifeState = tokenBoundaryArrayFilter(sameSideRoster, unit => typeof unit.alive !== 'boolean'
          || typeof unit.hp !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(unit.hp) || unit.hp < 0
          || unit.alive !== (unit.hp > 0));
        if (invalidLifeState.length) {
          tokenBoundaryMapSet(skillDispositionByName, skillName, {
            skillName, kind: skill.kind, status: 'unresolved',
            reasonCode: 'revive_target_life_state_unknown',
            reason: 'Revive candidate completeness cannot be established because one or more same-side combatants have absent, null, or inconsistent life/HP state; independently validated sibling actions remain available',
            unresolvedInputs: ['sameSideRoster.alive', 'sameSideRoster.hp'],
            legalActionCount: 0,
            targetCandidateCount: 0,
            targetCandidateCountKnown: false,
            evidence: {
              policy: 'quarantine_this_skill_keep_other_independently_validated_sibling_actions',
              requiredState: 'every non-vacant same-side combatant must have explicit boolean alive and finite nonnegative numeric hp with alive === (hp > 0)'
            },
            ...reviveRecipientStateDiagnosticFields(reviveRecipientStateProjection),
            ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
              availability: tokenBoundaryClone(availabilityCallbackBinding),
              target: targetCallbackBinding ? tokenBoundaryClone(targetCallbackBinding) : null,
              actionEnvelopes: []
            } } : {})
          });
          continue;
        }
        const deadAllies = tokenBoundaryArrayFilter(sameSideRoster, unit => unit.alive === false && unit.hp === 0);
        const validReviveMaxHpWireType = unit => sourceNumericStateAllows(
          unit, 'hp_max', ['number_positive']);
        const validReviveShieldWireType = unit => sourceNumericStateAllows(
          unit, 'shield', ['number_zero', 'number_positive']);
        reviveShieldClockStates = new Map(tokenBoundaryArrayMap(deadAllies, unit => [
          unit, inspectOptionalReviveShieldTurns(unit)
        ]));
        const invalidDeadTargetState = tokenBoundaryArrayFilter(deadAllies, unit => typeof unit.maxHP !== 'number'
          || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(unit.maxHP) || unit.maxHP <= 0
          || !validReviveMaxHpWireType(unit)
          || typeof unit.shield !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
          || !validReviveShieldWireType(unit)
          || (unit.reviveShieldAmount != null && (typeof unit.reviveShieldAmount !== 'number'
            || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(unit.reviveShieldAmount) || unit.reviveShieldAmount < 0))
          || tokenBoundaryMapGet(reviveShieldClockStates, unit).status === 'invalid');
        if (invalidDeadTargetState.length) {
          const unresolvedInputs = [
            ...(tokenBoundaryArraySome(deadAllies, unit => typeof unit.maxHP !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(unit.maxHP) || unit.maxHP <= 0
              || !validReviveMaxHpWireType(unit))
              ? ['sameSideRoster.maxHP'] : []),
            ...(tokenBoundaryArraySome(deadAllies, unit => typeof unit.shield !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(unit.shield) || unit.shield < 0
              || !validReviveShieldWireType(unit))
              ? ['sameSideRoster.shield'] : []),
            ...(tokenBoundaryArraySome(deadAllies, unit => unit.reviveShieldAmount != null
              && (typeof unit.reviveShieldAmount !== 'number' || !TOKEN_BOUNDARY_NUMBER_IS_FINITE(unit.reviveShieldAmount) || unit.reviveShieldAmount < 0))
              ? ['sameSideRoster.reviveShieldAmount'] : []),
            ...(tokenBoundaryArraySome(deadAllies, unit => tokenBoundaryMapGet(reviveShieldClockStates, unit).status === 'invalid')
              ? ['sameSideRoster.reviveShieldTurns'] : [])
          ];
          tokenBoundaryMapSet(skillDispositionByName, skillName, {
            skillName, kind: skill.kind, status: 'unresolved',
            reasonCode: 'revive_target_state_unknown',
            reason: 'Revive recipients are identifiable, but defeated-target HP-maximum/shield values or a supplied prior Revive shield clock lack complete valid state; independently validated sibling actions remain available',
            unresolvedInputs,
            legalActionCount: 0,
            targetCandidateCount: 0,
            targetCandidateCountKnown: false,
            evidence: {
              policy: 'quarantine_this_skill_keep_other_independently_validated_sibling_actions',
              requiredState: 'every defeated same-side Revive candidate needs finite positive maxHP and explicit finite nonnegative shield; R244 current-viewer rows additionally require number_positive hp_max and number_zero/number_positive shield source states; offline/simulator rows without sourceFieldStates retain the numeric contract; supplied reviveShieldAmount must be finite and nonnegative; any supplied reviveShieldTurns must be an own finite nonnegative safe integer data property; inherited/accessor/malformed values are invalid and omission remains unobserved rather than zero'
            },
            ...reviveRecipientStateDiagnosticFields(reviveRecipientStateProjection),
            ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
              availability: tokenBoundaryClone(availabilityCallbackBinding),
              target: targetCallbackBinding ? tokenBoundaryClone(targetCallbackBinding) : null,
              actionEnvelopes: []
            } } : {})
          });
          continue;
        }
        // Existing shield state is evaluated against the provider's exhaustive
        // Revive candidates below. An unresolved shield on one Revive target
        // must quarantine Revive, not abort unrelated native/attack siblings.
        // Capture rows prove that selected targets are defeated same-side
        // allies, but do not encode the complete candidate set or mode-specific
        // target restrictions. Keep enumeration with an explicit provider.
        invokeReviveTargetProvider();
        const unresolvedTargetSet = reviveTargetSetUnresolved;
        if (unresolvedTargetSet) {
          tokenBoundaryMapSet(skillDispositionByName, skillName, {
            skillName, kind: skill.kind, status: 'unresolved',
            reasonCode: unresolvedTargetSet.reasonCode,
            reason: `target candidate enumeration for ${skillName} contains inputs that are not established by the current response`,
            unresolvedInputs: unresolvedTargetSet.unresolvedInputs,
            legalActionCount: 0,
            targetCandidateCount: 0,
            targetCandidateCountKnown: false,
            targetSetProbe: true,
            evidence: {
              targetSetEvidence: unresolvedTargetSet.evidence,
              policy: 'quarantine_this_skill_keep_other_independently_validated_sibling_actions',
              backendLegalityAuthenticated: false
            },
            ...reviveRecipientStateDiagnosticFields(unresolvedTargetSet.reviveRecipientStateProjection),
            ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
              availability: tokenBoundaryClone(availabilityCallbackBinding),
              target: targetCallbackBinding ? tokenBoundaryClone(targetCallbackBinding) : null,
              actionEnvelopes: []
            } } : {})
          });
          continue;
        }
        if (!targetSet || typeof targetSet !== 'object' || targetSet.complete !== true
            || typeof targetSet.evidence !== 'string' || !tokenBoundaryStringTrim(targetSet.evidence)
            || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(targetSet.targets)) {
          fail('STRATEGY_TARGET_SET_INCOMPLETE', 'Revive targetProvider must return { complete:true, evidence, targets:[], coverage }');
        }
        const unknownTargetSetFields = tokenBoundaryArrayFilter(TOKEN_BOUNDARY_OBJECT_KEYS(targetSet),
          key => !tokenBoundaryArrayIncludes(['complete', 'evidence', 'targets', 'coverage', 'reviveRecipientStateProjection'], key));
        if (unknownTargetSetFields.length) {
          fail('STRATEGY_TARGET_SET_FIELDS_INVALID', 'Revive targetProvider returned unsupported target-set fields',
            { fields: tokenBoundaryArraySort(unknownTargetSetFields) });
        }
      } else {
        if (typeof targetProvider !== 'function') {
          fail('STRATEGY_TARGET_PROVIDER_MISSING', `targetProvider is required for ${skillName}`);
        }
        const targetRequest = {
          roster: tokenBoundaryClone(roster), actor: tokenBoundaryClone(actor), skill: tokenBoundaryClone(skill)
        };
        targetCallbackBinding = requireDecisionBindingEcho
          ? buildProviderCallbackBinding(decisionBinding, 'targetProvider', targetRequest,
            ++runtimeProviderCallbackInvocation)
          : null;
        targetSet = targetProvider({
          ...targetRequest,
          context: targetCallbackBinding
            ? providerCallbackContext(decisionContext, targetCallbackBinding)
            : cloneDecisionContext(decisionContext)
        });
        targetSet = snapshotTargetProviderResult(targetSet, skillName);
        if (requireDecisionBindingEcho) {
          assertDecisionBindingEcho(targetSet, targetCallbackBinding, 'targetProvider', actorId, skillName);
          targetSet = withoutDecisionBinding(targetSet);
        }
        const unresolvedTargetSet = validateUnresolvedTargetSet(targetSet, skillName);
        if (unresolvedTargetSet) {
          tokenBoundaryMapSet(skillDispositionByName, skillName, {
            skillName, kind: skill.kind, status: 'unresolved',
            reasonCode: unresolvedTargetSet.reasonCode,
            reason: `target candidate enumeration for ${skillName} contains inputs that are not established by the current response`,
            unresolvedInputs: unresolvedTargetSet.unresolvedInputs,
            legalActionCount: 0,
            targetCandidateCount: 0,
            targetCandidateCountKnown: false,
            targetSetProbe: true,
            evidence: {
              targetSetEvidence: unresolvedTargetSet.evidence,
              policy: 'quarantine_this_skill_keep_other_independently_validated_sibling_actions',
              backendLegalityAuthenticated: false
            },
            ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
              availability: tokenBoundaryClone(availabilityCallbackBinding),
              target: targetCallbackBinding ? tokenBoundaryClone(targetCallbackBinding) : null,
              actionEnvelopes: []
            } } : {})
          });
          continue;
        }
        if (!targetSet || typeof targetSet !== 'object' || targetSet.complete !== true
            || typeof targetSet.evidence !== 'string' || !tokenBoundaryStringTrim(targetSet.evidence)
            || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(targetSet.targets)) {
          fail('STRATEGY_TARGET_SET_INCOMPLETE', `${skillName} targetProvider must return { complete:true, evidence, targets:[], coverage }`);
        }
        const unknownTargetSetFields = tokenBoundaryArrayFilter(TOKEN_BOUNDARY_OBJECT_KEYS(targetSet),
          key => !tokenBoundaryArrayIncludes(['complete', 'evidence', 'targets', 'coverage'], key));
        if (unknownTargetSetFields.length) {
          fail('STRATEGY_TARGET_SET_FIELDS_INVALID', `${skillName} targetProvider returned unsupported target-set fields`,
            { fields: tokenBoundaryArraySort(unknownTargetSetFields) });
        }
      }

      const validatedSpecs = tokenBoundaryArrayMap(targetSet.targets, rawSpec => validateTargetSpec(rawSpec, skill, actor, byId, targetSet.evidence, roster));
      const targetCoverage = validateTargetCoverage(targetSet, validatedSpecs, skill, roster, actor);
      if (skill.kind === 'revive') {
        const shieldRejections = tokenBoundaryArrayMap(tokenBoundaryArrayFilter(
          tokenBoundaryArrayMap(validatedSpecs, spec => tokenBoundaryMapGet(byId, spec.targetId)), target => {
            const clock = tokenBoundaryMapGet(reviveShieldClockStates, target);
            return TOKEN_BOUNDARY_NUMBER(target.shield) > 0
              || TOKEN_BOUNDARY_NUMBER(target.reviveShieldAmount) > 0
              || (clock?.status === 'valid' && clock.value > 0);
          }), target => {
            const clock = tokenBoundaryMapGet(reviveShieldClockStates, target);
            return {
              targetId: TOKEN_BOUNDARY_STRING(target.id),
              shield: TOKEN_BOUNDARY_NUMBER(target.shield),
              reviveShieldAmount: TOKEN_BOUNDARY_NUMBER(target.reviveShieldAmount || 0),
              reviveShieldClockState: clock?.status === 'valid'
                ? (clock.value > 0 ? 'active' : 'zero')
                : 'unobserved',
              reasonCode: 'revive_target_existing_shield_unresolved',
              evidence: 'target is an exhaustively enumerated defeated same-side Revive candidate, but existing aggregate/Revive shield state or an active prior recipient-owner-turn Revive clock prevents proving a safe regrant'
            };
          });
        if (shieldRejections.length) {
          const unresolvedTargetIds = tokenBoundaryArraySort(tokenBoundaryArrayMap(shieldRejections, row => row.targetId));
          tokenBoundaryMapSet(skillDispositionByName, skillName, {
            skillName, kind: skill.kind, status: 'unresolved',
            reasonCode: 'revive_target_shield_state_unknown',
            reason: 'Revive candidate enumeration is complete, but one or more eligible defeated recipients retain shield state or an active prior Revive clock whose regrant behavior is unresolved; quarantine this native action while preserving independent sibling actions',
            legalActionCount: 0,
            targetCandidateCount: validatedSpecs.length,
            unresolvedTargetIds,
            shieldRejections,
            targetCoverage: tokenBoundaryClone(targetCoverage),
            ...reviveRecipientStateDiagnosticFields(reviveRecipientStateProjection),
            evidence: {
              targetSetEvidence: targetSet.evidence,
              policy: 'quarantine_revive_action_only_keep_other_independently_validated_actions',
              unresolvedRule: 'existing aggregate shield, positive Revive shield amount, or active recipient-owner-turn Revive clock is present on an enumerated defeated same-side target; no layer or clock is cleared or refreshed here'
            },
            ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
              availability: tokenBoundaryClone(availabilityCallbackBinding),
              target: targetCallbackBinding ? tokenBoundaryClone(targetCallbackBinding) : null,
              actionEnvelopes: []
            } } : {})
          });
          continue;
        }
      }
      const targetSignatures = new TOKEN_BOUNDARY_SET_CONSTRUCTOR();
      const actionStartIndex = legal.length;
      const hypothesisOnlyTokenStartIndex = hypothesisOnlyTokenCandidates.length;
      const envelopeRejections = [];
      const envelopeCallbackBindings = [];
      let unresolvedActionEnvelope = false;
      let healOutcomeState = null;
      let conditionalOutcomeState = null;
      for (let specIndex = 0; specIndex < validatedSpecs.length; specIndex += 1) {
      const spec = validatedSpecs[specIndex];
        const targetSignature = JSON.stringify([spec.targetId, spec.targetIds, spec.targetCount ?? null,
          skillName === 'Aegis Intervention' ? spec.targetMetadata?.aegisRecipientIds || null : null]);
        if (tokenBoundarySetHas(targetSignatures, targetSignature)) {
          fail('STRATEGY_TARGET_SET_DUPLICATE', `${skillName} target provider returned a duplicate target candidate`);
        }
        tokenBoundarySetAdd(targetSignatures, targetSignature);
        const target = spec.targetId == null ? null : tokenBoundaryMapGet(byId, spec.targetId);
        const envelopeRequest = {
          roster: tokenBoundaryClone(roster), actor: tokenBoundaryClone(actor), skill: tokenBoundaryClone(skill),
          target: target ? tokenBoundaryClone(target) : null,
          targetSpec: tokenBoundaryClone(spec),
          currentViewerSkillDescriptor: currentViewerSkillDescriptor ? tokenBoundaryClone(currentViewerSkillDescriptor) : null
        };
        const envelopeCallbackBinding = requireDecisionBindingEcho
          ? buildProviderCallbackBinding(decisionBinding, 'actionEnvelopeProvider', envelopeRequest,
            ++runtimeProviderCallbackInvocation)
          : null;
        const envelopeContext = envelopeCallbackBinding
          ? providerCallbackContext(decisionContext, envelopeCallbackBinding)
          : cloneDecisionContext(decisionContext);
        // The mode is Native-owned, never caller-selected. Only a strict R244
        // same-response decision binding may ask the envelope provider to emit
        // the type-state-only free-proc observation used by simulator worlds.
        TOKEN_BOUNDARY_DEFINE_PROPERTY(envelopeContext, 'tokenLifecycleHypothesisMode', {
          value: collectHypothesisOnlyTokenCandidates && requireDecisionBindingEcho
            && decisionBinding?.providerId === TOKEN_BOUNDARY_CURRENT_VIEWER_SKILL_PROVIDER_ID,
          enumerable: true, writable: false, configurable: false
        });
        const envelopeResult = actionEnvelopeProvider({
          ...envelopeRequest,
          context: envelopeContext
        });
        if (requireDecisionBindingEcho) {
          assertDecisionBindingEcho(envelopeResult, envelopeCallbackBinding, 'actionEnvelopeProvider', actorId, skillName);
          tokenBoundaryArrayPush(envelopeCallbackBindings, {
            targetId: spec.targetId == null ? null : TOKEN_BOUNDARY_STRING(spec.targetId),
            targetIds: tokenBoundaryArrayMap(spec.targetIds, String),
            targetCount: spec.targetCount ?? null,
            binding: tokenBoundaryClone(envelopeCallbackBinding)
          });
        }
        const envelope = requireDecisionBindingEcho ? withoutDecisionBinding(envelopeResult) : envelopeResult;
        if (envelope && typeof envelope === 'object' && !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(envelope)
            && tokenBoundaryHasOwn(envelope, 'status')) {
          const expectedFields = ['evidence', 'reasonCode', 'status', 'unresolvedInputs'];
          const fields = tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(envelope));
          const missing = tokenBoundaryArrayFilter(expectedFields, key => !tokenBoundaryHasOwn(envelope, key));
          const unknown = tokenBoundaryArrayFilter(fields, key => !tokenBoundaryArrayIncludes(expectedFields, key));
          if (missing.length || unknown.length || envelope.status !== 'unresolved'
              || envelope.reasonCode !== 'action_envelope_input_unknown'
              || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(envelope.unresolvedInputs) || envelope.unresolvedInputs.length === 0
              || tokenBoundaryArraySome(envelope.unresolvedInputs, value => typeof value !== 'string' || !tokenBoundaryStringTrim(value))
              || tokenBoundarySetFromArray(envelope.unresolvedInputs).size !== envelope.unresolvedInputs.length
              || typeof envelope.evidence !== 'string' || !tokenBoundaryStringTrim(envelope.evidence)) {
            fail('STRATEGY_ACTION_ENVELOPE_UNRESOLVED_SCHEMA_INVALID',
              `${skillName} unresolved action envelope must contain exactly status, reasonCode, unresolvedInputs and evidence`,
              { missingFields: missing, unknownFields: unknown, status: envelope.status, reasonCode: envelope.reasonCode });
          }
          tokenBoundaryArrayPush(envelopeRejections, {
            targetId: spec.targetId == null ? null : TOKEN_BOUNDARY_STRING(spec.targetId),
            targetIds: tokenBoundaryArrayMap(spec.targetIds, String),
            targetCount: spec.targetCount ?? null,
            reasonCode: 'action_envelope_input_unknown',
            unresolvedInputs: tokenBoundaryArraySort(tokenBoundaryArraySlice(envelope.unresolvedInputs)),
            evidence: envelope.evidence,
            ...(requireDecisionBindingEcho ? { providerCallbackBinding: tokenBoundaryClone(envelopeCallbackBinding) } : {})
          });
          unresolvedActionEnvelope = true;
          break;
        }
        const allowLifecycleHypothesis = collectHypothesisOnlyTokenCandidates
          && requireDecisionBindingEcho
          && decisionBinding?.providerId === TOKEN_BOUNDARY_CURRENT_VIEWER_SKILL_PROVIDER_ID;
        const envelopeCheck = validateEnvelope(envelope, skill, actor, decisionActionResolvers, roster,
          collectHypothesisOnlyTokenCandidates && tokenReadiness.status === 'blocked',
          currentViewerSkillDescriptor, allowLifecycleHypothesis);
        const tokenTransition = envelopeCheck.tokenTransition;
        if (skillName === 'Aegis Intervention') {
          const specRecipients = tokenBoundaryArraySort(tokenBoundaryArrayMap(spec.targetMetadata?.aegisRecipientIds || [], value => TOKEN_BOUNDARY_STRING(value)));
          const envelopeRecipients = envelope.riderOutcomes?.aegisProtection?.recipientIds;
          if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(envelopeRecipients)
              || tokenBoundaryArrayJoin(tokenBoundaryArraySort(tokenBoundaryArrayMap(envelopeRecipients, value => TOKEN_BOUNDARY_STRING(value))), '|') !== tokenBoundaryArrayJoin(specRecipients, '|')) {
            fail('STRATEGY_AEGIS_ENVELOPE_RECIPIENT_MISMATCH',
              'Aegis action envelope recipients must exactly match the enumerated target-spec recipient alternative', {
                targetId: spec.targetId, specRecipients,
                envelopeRecipients: TOKEN_BOUNDARY_ARRAY_IS_ARRAY(envelopeRecipients) ? tokenBoundaryArraySort(tokenBoundaryArrayMap(envelopeRecipients, value => TOKEN_BOUNDARY_STRING(value))) : null
              });
          }
        }
        if (!envelopeCheck.affordable && !collectHypothesisOnlyTokenCandidates) {
          tokenBoundaryArrayPush(envelopeRejections, {
            targetId: spec.targetId == null ? null : TOKEN_BOUNDARY_STRING(spec.targetId),
            targetIds: tokenBoundaryArrayMap(spec.targetIds, String),
            targetCount: spec.targetCount ?? null,
            reasonCode: 'action_envelope_unaffordable',
            tokenCost: tokenTransition?.cost ?? null,
            actorTokens: actor.tokens,
            evidence: envelope.evidence?.tokenTransition || 'validated native action envelope affordability',
            ...(requireDecisionBindingEcho ? { providerCallbackBinding: tokenBoundaryClone(envelopeCallbackBinding) } : {})
          });
          continue;
        }
        if (envelopeCheck.affordable !== (tokenReadiness.status === 'satisfied')) {
          fail('STRATEGY_TOKEN_HYPOTHESIS_CANDIDATE_AFFORDABILITY_MISMATCH',
            `${skillName} token readiness changed between Native preflight and its validated action envelope`);
        }

        const envelopeEvidenceSnapshot = snapshotActionEnvelopeEvidence(envelope);
        if (skillName === 'Heal') {
          const unresolvedInputs = [];
          if (!(typeof envelope.healMultiplier === 'number' && TOKEN_BOUNDARY_NUMBER_IS_FINITE(envelope.healMultiplier)
              && envelope.healMultiplier > 0)) tokenBoundaryArrayPush(unresolvedInputs, 'healMultiplier');
          if (envelope.healMultiplierComplete !== true) tokenBoundaryArrayPush(unresolvedInputs, 'healMultiplierComplete');
          if (envelope.healMultiplierStage !== 'pre_poison') tokenBoundaryArrayPush(unresolvedInputs, 'healMultiplierStage');
          if (envelopeEvidenceSnapshot.healMultiplierStatus !== 'valid') {
            tokenBoundaryArrayPush(unresolvedInputs, 'healMultiplierSourceEvidence');
          }

          if (envelope.outcomeStatus === 'unresolved') {
            const outcomeInputs = envelope.outcomeUnresolvedInputs;
            const allowedOutcomeInputs = tokenBoundarySetFromArray([
              'eventTimeHealMultiplier',
              'healMultiplierCompleteness',
              'healMultiplierSourceEvidence',
              'healMultiplierStagePrePoison'
            ]);
            if (envelope.outcomeReasonCode !== 'heal_multiplier_incomplete'
                || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(outcomeInputs) || outcomeInputs.length === 0
                || tokenBoundaryArraySome(outcomeInputs, value => typeof value !== 'string' || !tokenBoundarySetHas(allowedOutcomeInputs, value))
                || tokenBoundarySetFromArray(outcomeInputs).size !== outcomeInputs.length
                || typeof envelope.outcomeEvidence !== 'string' || !tokenBoundaryStringTrim(envelope.outcomeEvidence)
                || unresolvedInputs.length === 0) {
              fail('STRATEGY_HEAL_OUTCOME_UNRESOLVED_SCHEMA_INVALID',
                'Heal outcome-unresolved metadata must identify the exact missing pre-Poison multiplier inputs');
            }
            const normalizedInputs = tokenBoundaryArraySort(tokenBoundaryArraySlice(outcomeInputs));
            const outcomeRecord = {
              status: 'unresolved',
              reasonCode: 'heal_multiplier_incomplete',
              unresolvedInputs: normalizedInputs,
              evidence: envelope.outcomeEvidence
            };
            if (healOutcomeState && tokenBoundaryJsonStringify(healOutcomeState) !== tokenBoundaryJsonStringify(outcomeRecord)) {
              fail('STRATEGY_HEAL_OUTCOME_SCOPE_INCONSISTENT',
                'every target in one Heal action set must carry the same actor-bound outcome completeness state');
            }
            healOutcomeState = outcomeRecord;
          } else {
            if (envelope.outcomeStatus != null || envelope.outcomeReasonCode != null
                || envelope.outcomeUnresolvedInputs != null || envelope.outcomeEvidence != null) {
              fail('STRATEGY_HEAL_OUTCOME_STATUS_INVALID',
                'Heal outcome metadata must use the exact unresolved status schema or be absent for a fully resolved envelope');
            }
            const completeOutcomeState = { status: 'complete' };
            if (healOutcomeState && tokenBoundaryJsonStringify(healOutcomeState) !== tokenBoundaryJsonStringify(completeOutcomeState)) {
              fail('STRATEGY_HEAL_OUTCOME_SCOPE_INCONSISTENT',
                'every target in one Heal action set must carry the same actor-bound outcome completeness state');
            }
            healOutcomeState = completeOutcomeState;
            if (unresolvedInputs.length) {
              const rejection = {
                targetId: spec.targetId == null ? null : TOKEN_BOUNDARY_STRING(spec.targetId),
                targetIds: tokenBoundaryArrayMap(spec.targetIds, String),
                targetCount: spec.targetCount ?? null,
                reasonCode: 'heal_multiplier_incomplete',
                unresolvedInputs,
                evidence: envelopeEvidenceSnapshot.healMultiplierStatus === 'valid'
                  ? envelopeEvidenceSnapshot.healMultiplier
                  : 'actionEnvelopeProvider did not supply the complete event-time state-derived pre_poison Heal multiplier'
              };
              tokenBoundaryArrayPush(envelopeRejections, rejection);
              unresolvedActionEnvelope = true;
              // Legacy/custom envelope providers that do not separate outcome
              // and legality retain the former fail-closed behavior.
              break;
            }
          }
        }
        const hasOutcomeMetadata = tokenBoundaryArraySome(['outcomeStatus', 'outcomeReasonCode', 'outcomeUnresolvedInputs', 'outcomeEvidence', 'outcomeHypotheses'],
          field => tokenBoundaryHasOwn(envelope, field));
        if (skillName !== 'Heal' && hasOutcomeMetadata) {
          const contract = CONDITIONAL_ATTACK_OUTCOME_CONTRACTS[skillName];
          const unresolvedInputs = envelope.outcomeUnresolvedInputs;
          if (!contract || envelope.outcomeStatus !== 'unresolved'
              || envelope.outcomeReasonCode !== contract.reasonCode
              || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(unresolvedInputs)
              || unresolvedInputs.length !== contract.inputs.length
              || tokenBoundaryArraySome(contract.inputs, value => !tokenBoundaryArrayIncludes(unresolvedInputs, value))
              || tokenBoundaryArraySome(unresolvedInputs, value => !tokenBoundaryArrayIncludes(contract.inputs, value))
              || tokenBoundarySetFromArray(unresolvedInputs).size !== unresolvedInputs.length
              || typeof envelope.outcomeEvidence !== 'string' || !tokenBoundaryStringTrim(envelope.outcomeEvidence)) {
            fail('STRATEGY_ACTION_OUTCOME_UNRESOLVED_SCHEMA_INVALID',
              skillName + ' conditional rider outcome must match its exact unresolved-input contract');
          }
          const hypotheses = envelope.outcomeHypotheses;
          if (!hypotheses || hypotheses.schema !== 'veyra.r445.conditional_attack_outcome_hypotheses.v1'
              || hypotheses.hypothesisId !== contract.hypothesisId
              || hypotheses.status !== contract.hypothesisStatus
              || hypotheses.probabilitiesAssigned !== false
              || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(hypotheses.options)
              || hypotheses.options.length !== contract.hypothesisOptions.length
              || tokenBoundaryArraySome(contract.hypothesisOptions, (expected, index) => {
                const option = hypotheses.options[index];
                return !option || typeof option !== 'object' || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(option)
                  || tokenBoundaryArrayJoin(tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(option)), '|') !== tokenBoundaryArrayJoin(tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(expected)), '|')
                  || tokenBoundaryArraySome(TOKEN_BOUNDARY_OBJECT_KEYS(expected), key => TOKEN_BOUNDARY_ARRAY_IS_ARRAY(expected[key])
                    ? tokenBoundaryJsonStringify(option[key]) !== tokenBoundaryJsonStringify(expected[key])
                    : option[key] !== expected[key]);
              })
              || tokenBoundaryArrayJoin(tokenBoundaryArraySort(TOKEN_BOUNDARY_OBJECT_KEYS(hypotheses)), '|')
                !== 'hypothesisId|options|probabilitiesAssigned|schema|status|unresolvedInputs'
              || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(hypotheses.unresolvedInputs)
              || tokenBoundaryJsonStringify(tokenBoundaryArraySort(tokenBoundaryArraySlice(hypotheses.unresolvedInputs)))
                !== tokenBoundaryJsonStringify(tokenBoundaryArraySort(tokenBoundaryArraySlice(contract.inputs)))) {
            fail('STRATEGY_ACTION_OUTCOME_HYPOTHESIS_SCHEMA_INVALID',
              skillName + ' requires two explicit, probability-free outcome alternatives bound to its missing inputs');
          }
          const outcomeRecord = {
            status: 'unresolved',
            reasonCode: contract.reasonCode,
            unresolvedInputs: tokenBoundaryArraySort(tokenBoundaryArraySlice(unresolvedInputs)),
            evidence: envelope.outcomeEvidence,
            hypotheses: tokenBoundaryClone(hypotheses)
          };
          if (conditionalOutcomeState && JSON.stringify(conditionalOutcomeState) !== JSON.stringify(outcomeRecord)) {
            fail('STRATEGY_ACTION_OUTCOME_SCOPE_INCONSISTENT',
              'every target in one ' + skillName + ' action set must carry the same outcome-completeness state');
          }
          conditionalOutcomeState = outcomeRecord;
        }

        if (skillName === 'Sanctified Breach') {
          if (envelope.expiryClock !== 'recipient_owner_turn') {
            fail('STRATEGY_SANCTIFIED_BREACH_EXPIRY_CLOCK_UNDECLARED', 'Sanctified Breach requires recipient_owner_turn expiryClock');
          }
          if (tokenTransition.cost !== 3) {
            fail('STRATEGY_SANCTIFIED_BREACH_TOKEN_COST_MISMATCH', 'Sanctified Breach requires captured token cost 3');
          }
        }

        const reserved = tokenBoundarySetFromArray(['actorId', 'targetId', 'targetIds', 'skill', 'targetCount', 'turnBonus', 'resourceTransition', 'tokenTransition', 'procConfig', 'evidence', 'outcomeHypotheses', 'tokenLifecycleObservation']);
        const extra = {};
        const envelopeKeys = TOKEN_BOUNDARY_OBJECT_KEYS(envelope);
        for (let keyIndex = 0; keyIndex < envelopeKeys.length; keyIndex += 1) {
          const key = envelopeKeys[keyIndex];
          if (tokenBoundarySetHas(reserved, key)) continue;
          extra[key] = tokenBoundaryClone(envelope[key]);
        }
        extra.evidence = envelopeEvidenceSnapshot.value;
        const action = {
          ...extra,
          ...(envelopeCheck.tokenLifecycleObservation ? {
            tokenLifecycleObservation: tokenBoundaryClone(envelopeCheck.tokenLifecycleObservation)
          } : {}),
          actorId: TOKEN_BOUNDARY_STRING(actorId),
          targetId: spec.targetId,
          targetIds: skillName === 'Sanctified Breach' ? [] : spec.targetIds,
          targetCount: spec.targetCount,
          skill: tokenBoundaryClone(skill),
          ...(currentViewerSkillDescriptor ? { currentViewerSkillDescriptor: tokenBoundaryClone(currentViewerSkillDescriptor) } : {}),
          turnBonus: envelope.turnBonus,
          resourceTransition: tokenBoundaryClone(envelope.resourceTransition),
          tokenTransition: tokenBoundaryClone(tokenTransition),
          procConfig: tokenBoundaryClone(envelope.procConfig || []),
          ...(skill.kind === 'atk' ? { procCatalogComplete: true } : {}),
          legalityEvidence: {
            rulesetId,
            availability: availability.evidence,
            availabilityGates: tokenBoundaryClone(availability.gates),
            targets: spec.targetEvidence,
            targetCoverage: tokenBoundaryClone(targetCoverage),
            turnBonus: envelopeEvidenceSnapshot.value.turnBonus,
            resourceTransition: envelopeEvidenceSnapshot.value.resourceTransition,
            tokenTransition: envelopeEvidenceSnapshot.value.tokenTransition,
            ...(envelopeCheck.tokenLifecycleObservation ? {
              tokenLifecycleObservation: tokenBoundaryClone(envelopeCheck.tokenLifecycleObservation),
              ...(tokenTransition.cost > 0 ? {
                hypothesisOnlyTokenCandidateKind: 'token_lifecycle_unresolved'
              } : {})
            } : {}),
            catalogSkill: 'data/skill_book.json',
            ...(currentViewerSkillDescriptor ? { currentViewerSkillDescriptor: {
              source: currentViewerSkillDescriptor.source, identity: tokenBoundaryClone(currentViewerSkillDescriptor.identity),
              descriptorSchema: currentViewerSkillDescriptor.descriptor.descriptorMetadata.descriptorSchema,
              sourceFieldsPresent: currentViewerSkillDescriptor.descriptor.descriptorMetadata.sourceFieldsPresent
            } } : {}),
            tokenCost: { source: 'data/skill_book.json', authority: 'canonical_fixed_game_rule',
              historicalCaptureDiagnostics: skill.costEvidence ? { observations: skill.costEvidence.observations ?? null, baseCost: skill.costEvidence.baseCost ?? null, effectiveCost: skill.costEvidence.effectiveCost ?? null } : null,
              readiness: tokenBoundaryClone(tokenReadiness) },
            ...(conditionalOutcomeState?.status === 'unresolved'
              ? { outcome: tokenBoundaryClone(conditionalOutcomeState) }
              : healOutcomeState?.status === 'unresolved' ? { outcome: tokenBoundaryClone(healOutcomeState) } : {}),
            ...(runtimeInventory.evidence ? { runtimeSkillInventory: tokenBoundaryClone(runtimeInventory.evidence) } : {}),
            ...(runtimeInventory.sourceBinding ? {
              runtimeSkillInventoryDecisionBinding: tokenBoundaryClone(runtimeInventory.sourceBinding)
            } : {}),
            ...(decisionBinding ? {
              runtimeDecisionBinding: tokenBoundaryClone(decisionBinding),
              providerCallbackBindingEchoRequired: requireDecisionBindingEcho,
              ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
                availability: tokenBoundaryClone(availabilityCallbackBinding),
                target: tokenBoundaryClone(targetCallbackBinding),
                actionEnvelope: tokenBoundaryClone(envelopeCallbackBinding)
              } } : {})
            } : {})
          }
        };
        if (currentViewerSkillDescriptor) {
          currentViewerSkillDescriptorMetadataR422.copyCurrentViewerSkillReadinessCapability(
            currentViewerSkillDescriptor, action
          );
        }
        if (legal.length + hypothesisOnlyTokenCandidates.length >= maxActions) {
          fail('STRATEGY_LEGAL_ACTION_LIMIT', `native candidate count exceeds configured limit ${maxActions}`);
        }
        // A free-proc lifecycle world only changes the policy when the
        // canonical action has a positive token debit. A zero-cost action is
        // already identical in paid/no-debit worlds, so keep it in the ordinary
        // legal set rather than creating a hypothesis-only candidate that the
        // token transition runner would correctly skip (cost=0,gain=0).
        const hypothesisOnlyCandidateKind = tokenReadiness.status === 'blocked'
          ? 'token_affordability_blocked'
          : envelopeCheck.tokenLifecycleObservation && tokenTransition.cost > 0
            ? 'token_lifecycle_unresolved' : null;
        if (hypothesisOnlyCandidateKind !== null) {
          action.legalityEvidence.hypothesisOnlyTokenCandidateKind = hypothesisOnlyCandidateKind;
          tokenBoundaryArrayPush(hypothesisOnlyTokenCandidates, action);
        } else {
          tokenBoundaryArrayPush(legal, action);
        }
      }
      if (unresolvedActionEnvelope) {
        // A previously emitted Heal candidate may have had a complete envelope,
        // but the skill's exhaustive target set is not fully usable until every
        // eligible recipient has a complete multiplier. Remove only this skill's
        // candidates; all other independently validated actions remain intact.
        legal.length = actionStartIndex;
        hypothesisOnlyTokenCandidates.length = hypothesisOnlyTokenStartIndex;
        const unresolvedInputs = tokenBoundaryArraySort(tokenBoundaryUniqueArray(
          tokenBoundaryArrayFlatMap(tokenBoundaryArrayFilter(envelopeRejections,
            row => tokenBoundaryArrayIncludes(['heal_multiplier_incomplete', 'action_envelope_input_unknown'], row.reasonCode)),
          row => row.unresolvedInputs || [])));
        tokenBoundaryMapSet(skillDispositionByName, skillName, {
          skillName, kind: skill.kind, status: 'unresolved',
          reasonCode: 'action_envelope_input_unknown',
          reason: `the exhaustive ${skillName} candidate set was quarantined because at least one action envelope contains explicitly unresolved event-time inputs`,
          unresolvedInputs,
          evidence: {
            targetSetEvidence: targetSet.evidence,
            policy: 'exclude_this_native_action_keep_independently_validated_sibling_actions',
            actionEnvelopeProtocol: 'an explicit unresolved envelope suppresses every candidate for this skill; it does not supply defaults or authorize partial target sets',
            ...(skillName === 'Heal' ? { healFormula: 'base 5% target max HP; state-derived multiplier precedes Poison and Miracle Thread reductions; no neutral fallback' } : {})
          },
          legalActionCount: 0,
          targetCandidateCount: validatedSpecs.length,
          targetSetEvidence: targetSet.evidence,
          targetCoverage: tokenBoundaryClone(targetCoverage),
          ...reviveRecipientStateDiagnosticFields(reviveRecipientStateProjection),
          envelopeRejections,
          ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
            availability: tokenBoundaryClone(availabilityCallbackBinding),
            target: targetCallbackBinding ? tokenBoundaryClone(targetCallbackBinding) : null,
            actionEnvelopes: tokenBoundaryClone(envelopeCallbackBindings)
          } } : {})
        });
        continue;
      }
      const generatedCount = legal.length - actionStartIndex;
      const hypothesisOnlyGeneratedCount = hypothesisOnlyTokenCandidates.length - hypothesisOnlyTokenStartIndex;
      const unresolvedHealOutcome = healOutcomeState?.status === 'unresolved' ? healOutcomeState : null;
      const unresolvedConditionalOutcome = conditionalOutcomeState?.status === 'unresolved' ? conditionalOutcomeState : null;
      // Simulator-only token-blocked proposals are independently validated
      // candidates too, but deliberately live outside the ordinary legal array.
      // Count both destinations for the exhaustive target-set invariant.
      const retainedCandidateCount = generatedCount + hypothesisOnlyGeneratedCount;
      if (unresolvedHealOutcome && retainedCandidateCount !== validatedSpecs.length) {
        fail('STRATEGY_HEAL_OUTCOME_CANDIDATE_SET_PARTIAL',
          'an outcome-unresolved Heal action set must retain every independently validated eligible target');
      }
      if (unresolvedConditionalOutcome && retainedCandidateCount !== validatedSpecs.length) {
        fail('STRATEGY_ACTION_OUTCOME_CANDIDATE_SET_PARTIAL',
          'an outcome-unresolved action set must retain every independently validated eligible target');
      }
      const unresolvedOutcome = unresolvedConditionalOutcome || unresolvedHealOutcome;
      const outcomeUnresolved = unresolvedOutcome !== null;
      const lifecycleHypothesisOnlyGeneratedCount = tokenBoundaryArrayFilter(
        tokenBoundaryArraySlice(hypothesisOnlyTokenCandidates, hypothesisOnlyTokenStartIndex),
        candidate => candidate.legalityEvidence?.hypothesisOnlyTokenCandidateKind === 'token_lifecycle_unresolved'
      ).length;
      const disposition = tokenReadiness.status === 'blocked' ? {
        skillName, kind: skill.kind,
        status: 'excluded',
        reasonCode: 'token_affordability_blocked',
        reason: `actor has ${tokenReadiness.currentTokens} tokens; ${skillName} requires ${tokenReadiness.requiredTokens}`,
        legalActionCount: 0,
        hypothesisOnlyTokenCandidateCount: hypothesisOnlyGeneratedCount,
        targetCandidateCount: validatedSpecs.length,
        targetSetEvidence: targetSet.evidence,
        targetCoverage: tokenBoundaryClone(targetCoverage),
        ...reviveRecipientStateDiagnosticFields(reviveRecipientStateProjection),
        envelopeRejections,
        evidence: {
          tokenReadiness: tokenBoundaryClone(tokenReadiness),
          candidatePool: 'Native-issued-simulator-only; never part of the ordinary legal-action set',
          nonTokenGates: 'availability, exhaustive target coverage and action-envelope validation completed before the candidate was retained'
        },
        ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
          availability: tokenBoundaryClone(availabilityCallbackBinding),
          target: targetCallbackBinding ? tokenBoundaryClone(targetCallbackBinding) : null,
          actionEnvelopes: tokenBoundaryClone(envelopeCallbackBindings)
        } } : {})
      } : lifecycleHypothesisOnlyGeneratedCount > 0 ? {
        skillName, kind: skill.kind,
        status: 'excluded',
        reasonCode: 'token_lifecycle_unresolved',
        reason: 'same-response free-proc lifecycle fields are observed by type only; one bounded unweighted no-debit alternative is retained outside ordinary legal actions',
        hypothesisOnlyDisposition: 'token_lifecycle_unresolved',
        legalActionCount: 0,
        hypothesisOnlyTokenCandidateCount: lifecycleHypothesisOnlyGeneratedCount,
        targetCandidateCount: validatedSpecs.length,
        targetSetEvidence: targetSet.evidence,
        targetCoverage: tokenBoundaryClone(targetCoverage),
        ...reviveRecipientStateDiagnosticFields(reviveRecipientStateProjection),
        envelopeRejections,
        evidence: {
          candidatePool: 'Native-issued-simulator-only; never part of the ordinary legal-action set',
          nonTokenGates: 'availability, exhaustive target coverage and action-envelope validation completed before the candidate was retained',
          lifecycleObservationAuthority: 'field_presence_and_type_only_not_settlement_authority',
          lifecycleProbabilitiesAssigned: false,
          lifecycleRawValuesConsumed: false,
          tokenReadiness: tokenBoundaryClone(tokenReadiness)
        },
        ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
          availability: tokenBoundaryClone(availabilityCallbackBinding),
          target: targetCallbackBinding ? tokenBoundaryClone(targetCallbackBinding) : null,
          actionEnvelopes: tokenBoundaryClone(envelopeCallbackBindings)
        } } : {})
      } : {
        skillName, kind: skill.kind,
        status: outcomeUnresolved && generatedCount === validatedSpecs.length ? 'legal_candidates_outcome_unresolved'
          : generatedCount === 0 ? 'excluded'
            : generatedCount === validatedSpecs.length ? 'legal_candidates' : 'partial_candidates',
        reasonCode: outcomeUnresolved ? unresolvedOutcome.reasonCode
          : generatedCount === 0
            ? (validatedSpecs.length === 0 ? 'no_target_candidates' : 'no_affordable_action_envelopes')
            : generatedCount === validatedSpecs.length ? null : 'partial_action_candidate_set',
        reason: unresolvedConditionalOutcome
          ? 'every declared target has an independently validated legal ' + skillName + ' candidate; a conditional outcome remains unresolved'
          : unresolvedHealOutcome
            ? 'every target has an independently validated legal Heal candidate; its HP outcome is unrankable until the source-backed pre-Poison multiplier is available'
            : generatedCount === 0
              ? (validatedSpecs.length === 0 ? 'the exhaustive target provider returned no candidates' : 'no target candidate passed the action envelope')
              : generatedCount === validatedSpecs.length ? 'all declared target candidates produced native legal actions'
                : 'only a strict subset of declared target candidates produced native legal actions',
        legalActionCount: generatedCount,
        targetCandidateCount: validatedSpecs.length,
        ...(outcomeUnresolved ? {
          outcomeStatus: 'unresolved',
          outcomeReasonCode: unresolvedOutcome.reasonCode,
          outcomeUnresolvedInputs: tokenBoundaryArraySlice(unresolvedOutcome.unresolvedInputs),
          outcomeEvidence: unresolvedOutcome.evidence,
          ...(unresolvedConditionalOutcome
            ? { outcomeHypotheses: tokenBoundaryClone(unresolvedConditionalOutcome.hypotheses) } : {}),
          evidence: {
            targetSetEvidence: targetSet.evidence,
            policy: unresolvedConditionalOutcome
              ? 'retain_all_legal_candidates_but_withhold_outcome_ranking_until_conditional_rider_evidence_is_source_backed'
              : 'retain_all_legal_candidates_but_withhold_outcome_ranking_until_multiplier_is_source_backed'
          }
        } : {}),
        targetSetEvidence: targetSet.evidence,
        targetCoverage: tokenBoundaryClone(targetCoverage),
        ...reviveRecipientStateDiagnosticFields(reviveRecipientStateProjection),
        envelopeRejections,
        ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
          availability: tokenBoundaryClone(availabilityCallbackBinding),
          target: targetCallbackBinding ? tokenBoundaryClone(targetCallbackBinding) : null,
          actionEnvelopes: tokenBoundaryClone(envelopeCallbackBindings)
        } } : {})
      };
      tokenBoundaryMapSet(skillDispositionByName, skillName, disposition);
    }
    // The private issuer brand is meaningful only while every decision-bearing
    // action value remains exactly the value that Native validated. Freeze each
    // complete own-data action tree after enumeration/reconciliation is finished.
    for (let actionIndex = 0; actionIndex < legal.length; actionIndex += 1) {
      tokenBoundaryDeepFreeze(legal[actionIndex]);
    }
    for (let actionIndex = 0; actionIndex < hypothesisOnlyTokenCandidates.length; actionIndex += 1) {
      const candidate = hypothesisOnlyTokenCandidates[actionIndex];
      tokenBoundaryDeepFreeze(candidate);
      const legalityEvidenceField = tokenLifecycleOwnData(candidate, 'legalityEvidence');
      const legalityEvidence = legalityEvidenceField.valid && legalityEvidenceField.present
        ? legalityEvidenceField.value : null;
      const candidateKindField = tokenLifecycleOwnData(
        legalityEvidence, 'hypothesisOnlyTokenCandidateKind'
      );
      const candidateKind = candidateKindField.valid && candidateKindField.present
        ? candidateKindField.value : null;
      if (!['token_affordability_blocked', 'token_lifecycle_unresolved'].includes(candidateKind)) {
        fail('STRATEGY_NATIVE_TOKEN_CANDIDATE_ISSUER_KIND_INVALID',
          'Native hypothesis-only token candidates require an explicit own-data candidate kind');
      }
      let lifecycleFieldNames = TOKEN_BOUNDARY_EMPTY_HYPOTHESIS_TOKEN_CANDIDATES;
      if (candidateKind === 'token_lifecycle_unresolved') {
        const observationField = tokenLifecycleOwnData(legalityEvidence, 'tokenLifecycleObservation');
        const observation = observationField.valid && observationField.present
          ? observationField.value : null;
        const fieldsField = tokenLifecycleOwnData(observation, 'fields');
        if (!fieldsField.valid || !fieldsField.present
            || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(fieldsField.value)
            || fieldsField.value.length < 1
            || fieldsField.value.length > TOKEN_LIFECYCLE_FREE_PROC_FIELDS.length) {
          fail('STRATEGY_NATIVE_TOKEN_CANDIDATE_ISSUER_FIELDS_INVALID',
            'Native lifecycle candidate requires the validated same-response lifecycle field inventory');
        }
        const names = [];
        for (let fieldIndex = 0; fieldIndex < fieldsField.value.length; fieldIndex += 1) {
          const nameField = tokenLifecycleOwnData(fieldsField.value[fieldIndex], 'name');
          const valueStateField = tokenLifecycleOwnData(fieldsField.value[fieldIndex], 'valueState');
          if (!nameField.valid || !nameField.present
              || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(TOKEN_LIFECYCLE_FREE_PROC_FIELDS)
              || !tokenBoundaryArrayIncludes(TOKEN_LIFECYCLE_FREE_PROC_FIELDS, nameField.value)
              || !valueStateField.valid || !valueStateField.present
              || typeof valueStateField.value !== 'string') {
            fail('STRATEGY_NATIVE_TOKEN_CANDIDATE_ISSUER_FIELDS_INVALID',
              'Native lifecycle candidate field names must come from validated same-response own-data type states');
          }
          tokenBoundaryArrayPush(names, nameField.value);
        }
        lifecycleFieldNames = TOKEN_BOUNDARY_OBJECT_FREEZE(names);
      }
      tokenBoundaryWeakMapSet(TOKEN_BOUNDARY_NATIVE_HYPOTHESIS_ONLY_TOKEN_CANDIDATES, candidate,
        TOKEN_BOUNDARY_OBJECT_FREEZE({
          actorId: TOKEN_BOUNDARY_STRING(actorId),
          actorTokens: actor.tokens,
          actorTokensMax: actor.tokensMax,
          canonicalCost: candidate.skill.cost,
          decisionKey: decisionBinding?.decisionKey ?? runtimeInventory.evidence?.decisionKey ?? null,
          candidateKind,
          lifecycleFieldNames
        }));
    }
    const nativeDecisionMetadata = tokenBoundaryDeepFreeze({
      actorId: TOKEN_BOUNDARY_STRING(actorId),
      decisionKey: decisionBinding?.decisionKey ?? runtimeInventory.evidence?.decisionKey ?? null,
      decisionBinding: decisionBinding ? TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryClone(decisionBinding)) : null,
      providerCallbackBindingEchoRequired: requireDecisionBindingEcho,
      hypothesisOnlyTokenCandidates: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryArraySlice(hypothesisOnlyTokenCandidates)),
      runtimeInventory: TOKEN_BOUNDARY_OBJECT_FREEZE({
        skillNames: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryArraySlice(runtimeInventory.skillNames)),
        candidateSkillNames: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryArraySlice(runtimeInventory.candidateSkillNames || runtimeInventory.skillNames)),
        unrecognizedSkillNames: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryArraySlice(runtimeInventory.unrecognizedSkillNames || [])),
        unrecognizedSkillDispositions: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryClone(runtimeInventory.unrecognizedSkillDispositions || [])),
        evidence: runtimeInventory.evidence ? TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryClone(runtimeInventory.evidence)) : null,
        mode: runtimeInventory.mode
      }),
      skillDispositionReport: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryArrayMap(classKitSkillNames, skillName => {
        const entry = tokenBoundaryMapGet(skillDispositionByName, skillName);
        if (!entry) {
          return TOKEN_BOUNDARY_OBJECT_FREEZE({
            skillName,
            kind: catalogSnapshot.skills[skillName]?.kind || 'unknown',
            status: 'unresolved',
            reasonCode: 'native_disposition_missing',
            reason: 'native provider did not record a disposition for this class-kit skill',
            evidence: null
          });
        }
        return TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryClone(entry));
      }))
    });
    TOKEN_BOUNDARY_DEFINE_PROPERTY(legal, '_nativeDecisionMetadata', {
      enumerable: false,
      configurable: false,
      writable: false,
      value: nativeDecisionMetadata
    });
    // The sidecar is defined before freezing the array so its non-enumerable
    // issuer descriptor is part of the immutable issued candidate set.
    TOKEN_BOUNDARY_OBJECT_FREEZE(legal);
    tokenBoundaryWeakMapSet(TOKEN_BOUNDARY_NATIVE_ISSUED_ACTION_SETS, legal, TOKEN_BOUNDARY_OBJECT_FREEZE({
      actionCount: legal.length,
      metadata: nativeDecisionMetadata
    }));
    return legal;
  };

  // Bridge a native candidate set into the public value-observation contract.
  // The legacy class-kit fallback is useful for diagnostics and compatibility,
  // but it is not proof of the actor's decision-time known/equipped skill set.
  // Such a set must never be projected as a complete strategic decision.
  // Even a decision-bound inventory remains integration-supplied and unauthenticated;
  // this bridge certifies binding/schema, not server truth or callback correctness.
  TOKEN_BOUNDARY_DEFINE_PROPERTY(legalActionsProvider, 'forValueObservation', {
    enumerable: false,
    configurable: false,
    writable: false,
    value(rosterInput, actorId, perspectiveSide, context = {}, actorKnownSkills = []) {
      if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(rosterInput)) throw new TypeError('roster must be an array');
      if (perspectiveSide == null || tokenBoundaryStringTrim(TOKEN_BOUNDARY_STRING(perspectiveSide)) === '') {
        throw new TypeError('perspectiveSide is required for a public value observation');
      }
      if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(actorKnownSkills)) throw new TypeError('actorKnownSkills must be an array');
      const actor = tokenBoundaryArrayFind(rosterInput, unit => unit && TOKEN_BOUNDARY_STRING(unit.id) === TOKEN_BOUNDARY_STRING(actorId));
      if (!actor) throw new RangeError(`actor ${actorId} is not in roster`);
      if (TOKEN_BOUNDARY_STRING(actor.side) !== TOKEN_BOUNDARY_STRING(perspectiveSide)) {
        const error = new RangeError('only the perspective-side actor legal set can be projected');
        error.code = 'STRATEGY_PRIVATE_OPPONENT_ACTION_CONTEXT';
        throw error;
      }
      const generated = legalActionsProvider(rosterInput, actorId, context);
      const decisionMetadata = generated._nativeDecisionMetadata || null;
      const decisionSkillInventory = decisionMetadata
        ? {
          skillNames: tokenBoundaryArraySlice(decisionMetadata.runtimeInventory.skillNames),
          evidence: decisionMetadata.runtimeInventory.evidence ? tokenBoundaryClone(decisionMetadata.runtimeInventory.evidence) : null,
          mode: decisionMetadata.runtimeInventory.mode
        }
        : resolveRuntimeSkillInventory(actor, actorId, context, catalogSnapshot.kits[actor.class], requireRuntimeSkillInventory);
      const inventoryDecisionBound = decisionSkillInventory.mode === 'decision_bound_runtime_inventory';
      const unrecognizedRuntimeSkillDispositions =
        decisionMetadata?.runtimeInventory?.unrecognizedSkillDispositions || [];
      const unresolvedActionDispositions = [
        ...tokenBoundaryArrayFilter(decisionMetadata?.skillDispositionReport || [],
          row => tokenBoundaryArrayIncludes(['unresolved', 'partial_candidates', 'partial_action_candidates'], row.status)),
        ...unrecognizedRuntimeSkillDispositions
      ];
      const completeActionSet = inventoryDecisionBound && unresolvedActionDispositions.length === 0;
      if (requireRuntimeSkillInventory) {
        assertActorKnownSkillsMatchInventory(actorKnownSkills, decisionSkillInventory, actorId);
      }
      if (generated.length > 256) {
        throw new RangeError('native legal action set exceeds the public value observation limit of 256');
      }
      const legalActions = tokenBoundaryArrayMap(generated, action => {
        const skill = action.skill || {};
        const coverageEligible = action.legalityEvidence?.targetCoverage?.eligibleUnitIds;
        // Team support actions such as Sanctified Breach carry a declared
        // recipient count but intentionally no single targetId. Their already
        // validated exhaustive eligible set is the appropriate public target
        // set. Single-target candidates always retain their explicit targetId.
        const targetIds = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(action.targetIds) && action.targetIds.length
          ? tokenBoundaryArrayMap(action.targetIds, String)
          : (action.targetId == null && TOKEN_BOUNDARY_NUMBER(action.targetCount) > 1 && TOKEN_BOUNDARY_ARRAY_IS_ARRAY(coverageEligible)
              ? tokenBoundaryArrayMap(coverageEligible, String) : undefined);
        const projected = {
          actorId: TOKEN_BOUNDARY_STRING(action.actorId),
          skill: TOKEN_BOUNDARY_STRING(skill.name || ''),
          kind: TOKEN_BOUNDARY_STRING(skill.kind || 'other'),
          targetCount: action.targetCount,
          cost: TOKEN_BOUNDARY_NUMBER_IS_FINITE(skill.cost) ? skill.cost : undefined,
          tokenCost: TOKEN_BOUNDARY_NUMBER_IS_FINITE(action.tokenTransition?.cost) ? action.tokenTransition.cost : undefined,
          ...(action.targetId != null ? { targetId: TOKEN_BOUNDARY_STRING(action.targetId) } : {}),
          ...(targetIds ? { targetIds } : {}),
          ...(typeof action.mode === 'string' ? { mode: action.mode } : {}),
          ...(typeof action.variant === 'string' ? { variant: action.variant } : {}),
          ...(action.outcomeStatus === 'unresolved' ? {
            outcomeStatus: 'unresolved',
            outcomeReasonCode: typeof action.outcomeReasonCode === 'string' ? action.outcomeReasonCode : null,
            outcomeUnresolvedInputs: TOKEN_BOUNDARY_ARRAY_IS_ARRAY(action.outcomeUnresolvedInputs)
              ? tokenBoundaryArraySlice(action.outcomeUnresolvedInputs) : []
          } : {})
        };
        if (TOKEN_BOUNDARY_NUMBER_IS_FINITE(action.resourceCost)) projected.resourceCost = action.resourceCost;
        return projected;
      });
      const evidence = TOKEN_BOUNDARY_OBJECT_FREEZE({
        kind: 'native_legal_action_provider',
        rulesetId,
        actorClass: TOKEN_BOUNDARY_STRING(actor.class),
        enumeratedCatalogSkillNames: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryArraySlice(catalogSnapshot.kits[actor.class])),
        enumeratedDecisionSkillNames: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryArraySlice(decisionSkillInventory.skillNames)),
        runtimeSkillInventoryMode: decisionSkillInventory.mode,
        runtimeSkillInventoryEvidence: decisionSkillInventory.evidence ? TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryClone(decisionSkillInventory.evidence)) : null,
        ...(decisionMetadata?.decisionBinding ? {
          runtimeSkillInventoryDecisionBinding: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryClone(decisionMetadata.decisionBinding)),
          runtimeDecisionBinding: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryClone(decisionMetadata.decisionBinding)),
          providerCallbackBindingEchoRequired: decisionMetadata.providerCallbackBindingEchoRequired === true
        } : {}),
        ...(decisionMetadata?.skillDispositionReport ? {
          // Preserve rejected/excluded skill candidates alongside legal actions.
          // This is necessary for accepted/rejected parity audits: a validated
          // callback echo must remain traceable even when it produced no action.
          skillDispositionReport: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryClone(decisionMetadata.skillDispositionReport))
        } : {}),
        // Complete is deliberately false when the provider substituted the
        // canonical class kit for a missing decision-time inventory. That list
        // is not an observed actor loadout and may omit or invent alternatives.
        completeActionSet,
        actionSetCompleteness: completeActionSet ? 'complete'
          : unrecognizedRuntimeSkillDispositions.length ? 'known_candidates_with_unrecognized_runtime_skills'
            : unresolvedActionDispositions.length ? 'known_candidates_with_unresolved_action_exclusions'
              : 'decision_time_skill_inventory_unbound',
        unresolvedActionDispositions: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryArrayMap(unresolvedActionDispositions, row => ({
          skillName: row.skillName, status: row.status, reasonCode: row.reasonCode || null,
          reason: row.reason || null,
          ...(TOKEN_BOUNDARY_ARRAY_IS_ARRAY(row.unresolvedInputs) ? { unresolvedInputs: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryArraySlice(row.unresolvedInputs)) } : {}),
          ...(TOKEN_BOUNDARY_ARRAY_IS_ARRAY(row.unresolvedTargetIds) ? { unresolvedTargetIds: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryArraySlice(row.unresolvedTargetIds)) } : {}),
          ...(TOKEN_BOUNDARY_NUMBER_IS_SAFE_INTEGER(row.targetCandidateCount) ? { targetCandidateCount: row.targetCandidateCount } : {})
        }))),
        unrecognizedRuntimeSkillDispositions: TOKEN_BOUNDARY_OBJECT_FREEZE(tokenBoundaryClone(unrecognizedRuntimeSkillDispositions)),
        catalogEnumerationComplete: true,
        skillInventoryBinding: inventoryDecisionBound ? 'decision_bound' : 'class_kit_fallback',
        sourceAuthentication: 'integration_unverified',
        gateContract: 'seven explicit availability gates plus native token-affordability preflight',
        targetContract: 'each generated candidate passed exhaustive evidence-bearing target coverage validation',
        actionCount: legalActions.length
      });
      return TOKEN_BOUNDARY_OBJECT_FREEZE({
        actorId: TOKEN_BOUNDARY_STRING(actorId),
        complete: completeActionSet,
        evidence,
        legalActions: TOKEN_BOUNDARY_OBJECT_FREEZE(legalActions),
        actorKnownSkills: tokenBoundaryClone(actorKnownSkills)
      });
    }
  });
  TOKEN_BOUNDARY_DEFINE_PROPERTY(legalActionsProvider, 'resolveActionResolvers', {
    value: resolveActionResolvers, enumerable: false, configurable: false, writable: false
  });
  return legalActionsProvider;
}

function createNativeCatalogStochasticSearchRuntime({
  availabilityProvider,
  targetProvider,
  actionEnvelopeProvider,
  actionResolvers = {},
  catalog = skillBook(),
  rulesetId = 'v4-explicit-rule-providers',
  maxActions = 256,
  // Strategic search must not silently substitute the canonical class kit
  // for the actor's decision-time skill inventory. Callers may explicitly opt
  // out for legacy diagnostics, but the default runtime is fail-closed.
  requireRuntimeSkillInventory = true,
  runtimeSkillInventoryProvider = null,
  runtimeSkillInventoryProviderId = null,
  runtimeSkillInventoryProviderConfigHash = null,
  requireDecisionBindingEcho = false,
  unresolvedAvailabilityPolicy = 'exclude_skill',
  ...runtimeOptions
} = {}) {
  const legalActionsProvider = createNativeLegalActionProvider({
    availabilityProvider, targetProvider, actionEnvelopeProvider,
    actionResolvers, catalog, rulesetId, maxActions, requireRuntimeSkillInventory,
    runtimeSkillInventoryProvider, runtimeSkillInventoryProviderId, runtimeSkillInventoryProviderConfigHash,
    requireDecisionBindingEcho, unresolvedAvailabilityPolicy
  });
  const effectiveActionResolvers = legalActionsProvider.resolveActionResolvers();
  // Diagnostic callers may retain mapped siblings beside unknown exact
  // inventory entries, but a multi-turn search must never rank that partial
  // action set as though it were exhaustive. Keep this completeness boundary
  // at the Native search adapter, not in the generic turn scheduler.
  const searchLegalActionsProvider = (roster, actorId, context, resolverOverride) => {
    const actions = legalActionsProvider(roster, actorId, context, resolverOverride);
    const inventory = actions?._nativeDecisionMetadata?.runtimeInventory;
    const unrecognizedSkillNames = TOKEN_BOUNDARY_ARRAY_IS_ARRAY(inventory?.unrecognizedSkillNames)
      ? tokenBoundaryArraySlice(inventory.unrecognizedSkillNames) : [];
    if (unrecognizedSkillNames.length) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_OUTSIDE_CLASS_KIT',
        `multi-turn search cannot rank an incomplete actor skill inventory: ${tokenBoundaryArrayJoin(unrecognizedSkillNames, ', ')}`,
        { unrecognizedSkillNames });
    }
    return actions;
  };
  return createNativeStochasticSearchRuntime({
    ...runtimeOptions,
    legalActionsProvider: searchLegalActionsProvider,
    actionResolvers: effectiveActionResolvers
  });
}

function verifyNativeDecisionMetadataForIssuedActionSet(actions, metadata) {
  if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(actions)
      || !TOKEN_BOUNDARY_OBJECT_IS_FROZEN(actions)) return false;
  const issuerRecord = tokenBoundaryWeakMapGet(
    TOKEN_BOUNDARY_NATIVE_ISSUED_ACTION_SETS, actions
  );
  if (!issuerRecord || actions.length !== issuerRecord.actionCount
      || metadata !== issuerRecord.metadata) return false;
  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index];
    if (action === null || typeof action !== 'object'
        || TOKEN_BOUNDARY_ARRAY_IS_ARRAY(action)
        || !TOKEN_BOUNDARY_OBJECT_IS_FROZEN(action)) return false;
  }
  const hypothesisCandidates = issuerRecord.metadata.hypothesisOnlyTokenCandidates;
  if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(hypothesisCandidates)
      || !TOKEN_BOUNDARY_OBJECT_IS_FROZEN(hypothesisCandidates)) return false;
  if (hypothesisCandidates.length > 0
      && (typeof issuerRecord.metadata.decisionKey !== 'string'
        || !tokenBoundaryStringTrim(issuerRecord.metadata.decisionKey))) return false;
  for (let index = 0; index < hypothesisCandidates.length; index += 1) {
    const candidate = hypothesisCandidates[index];
    const binding = candidate && typeof candidate === 'object'
      ? tokenBoundaryWeakMapGet(TOKEN_BOUNDARY_NATIVE_HYPOTHESIS_ONLY_TOKEN_CANDIDATES, candidate) : null;
    const evidenceField = tokenLifecycleOwnData(candidate, 'legalityEvidence');
    const evidence = evidenceField.valid && evidenceField.present ? evidenceField.value : null;
    const candidateKindField = tokenLifecycleOwnData(evidence, 'hypothesisOnlyTokenCandidateKind');
    const candidateKind = candidateKindField.valid && candidateKindField.present
      ? candidateKindField.value : null;
    const tokenCostField = tokenLifecycleOwnData(evidence, 'tokenCost');
    const tokenCost = tokenCostField.valid && tokenCostField.present ? tokenCostField.value : null;
    const readinessField = tokenLifecycleOwnData(tokenCost, 'readiness');
    const readiness = readinessField.valid && readinessField.present ? readinessField.value : null;
    const currentTokensField = tokenLifecycleOwnData(readiness, 'currentTokens');
    const currentTokens = currentTokensField.valid && currentTokensField.present
      ? currentTokensField.value : undefined;
    const lifecycleNames = binding && binding.lifecycleFieldNames;
    if (!candidate || typeof candidate !== 'object'
        || !TOKEN_BOUNDARY_OBJECT_IS_FROZEN(candidate)
        || !binding
        || binding.actorId !== issuerRecord.metadata.actorId
        || binding.decisionKey !== issuerRecord.metadata.decisionKey
        || binding.canonicalCost !== candidate.skill?.cost
        || binding.actorTokens !== currentTokens
        || !['token_affordability_blocked', 'token_lifecycle_unresolved'].includes(binding.candidateKind)
        || binding.candidateKind !== candidateKind
        || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(lifecycleNames)
        || !TOKEN_BOUNDARY_OBJECT_IS_FROZEN(lifecycleNames)) return false;
    if (binding.candidateKind === 'token_lifecycle_unresolved') {
      const observationField = tokenLifecycleOwnData(evidence, 'tokenLifecycleObservation');
      const observation = observationField.valid && observationField.present
        ? observationField.value : null;
      const fieldsField = tokenLifecycleOwnData(observation, 'fields');
      const fields = fieldsField.valid && fieldsField.present ? fieldsField.value : null;
      if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(fields)
          || fields.length < 1
          || fields.length !== lifecycleNames.length) return false;
      for (let fieldIndex = 0; fieldIndex < lifecycleNames.length; fieldIndex += 1) {
        const rowName = tokenLifecycleOwnData(fields[fieldIndex], 'name');
        const rowValueState = tokenLifecycleOwnData(fields[fieldIndex], 'valueState');
        if (!rowName.valid || !rowName.present || rowName.value !== lifecycleNames[fieldIndex]
            || !TOKEN_BOUNDARY_ARRAY_IS_ARRAY(TOKEN_LIFECYCLE_FREE_PROC_FIELDS)
            || !tokenBoundaryArrayIncludes(TOKEN_LIFECYCLE_FREE_PROC_FIELDS, rowName.value)
            || !rowValueState.valid || !rowValueState.present
            || typeof rowValueState.value !== 'string') return false;
      }
      const readinessStatus = tokenLifecycleOwnData(readiness, 'status');
      const remainingAfterCost = tokenLifecycleOwnData(readiness, 'remainingAfterCost');
      if (!readinessStatus.valid || !readinessStatus.present || readinessStatus.value !== 'satisfied'
          || binding.actorTokens < binding.canonicalCost
          || !remainingAfterCost.valid || !remainingAfterCost.present
          || remainingAfterCost.value !== binding.actorTokens - binding.canonicalCost) return false;
    } else {
      if (lifecycleNames.length !== 0) return false;
      const readinessStatus = tokenLifecycleOwnData(readiness, 'status');
      const remainingAfterCost = tokenLifecycleOwnData(readiness, 'remainingAfterCost');
      if (!readinessStatus.valid || !readinessStatus.present || readinessStatus.value !== 'blocked'
          || binding.actorTokens >= binding.canonicalCost
          || !remainingAfterCost.valid || !remainingAfterCost.present
          || remainingAfterCost.value !== null) return false;
    }
  }
  let descriptor;
  try {
    descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(actions, '_nativeDecisionMetadata');
  } catch (_reflectionError) {
    return false;
  }
  return Boolean(descriptor
    && descriptor.enumerable === false
    && tokenBoundaryHasOwn(descriptor, 'value')
    && descriptor.value === issuerRecord.metadata);
}

function getNativeDecisionMetadataForIssuedActionSet(actions) {
  if (!TOKEN_BOUNDARY_ARRAY_IS_ARRAY(actions)) return null;
  let descriptor;
  try {
    descriptor = TOKEN_BOUNDARY_GET_OWN_PROPERTY_DESCRIPTOR(actions, '_nativeDecisionMetadata');
  } catch (_reflectionError) {
    return null;
  }
  if (!descriptor || descriptor.enumerable !== false
      || !tokenBoundaryHasOwn(descriptor, 'value')
      || !verifyNativeDecisionMetadataForIssuedActionSet(actions, descriptor.value)) {
    return null;
  }
  return descriptor.value;
}

function getNativeHypothesisOnlyTokenCandidatesForIssuedActionSet(actions) {
  const metadata = getNativeDecisionMetadataForIssuedActionSet(actions);
  return metadata ? metadata.hypothesisOnlyTokenCandidates
    : TOKEN_BOUNDARY_EMPTY_HYPOTHESIS_TOKEN_CANDIDATES;
}

function getNativeHypothesisOnlyTokenCandidateBinding(action) {
  return action && typeof action === 'object'
    ? tokenBoundaryWeakMapGet(TOKEN_BOUNDARY_NATIVE_HYPOTHESIS_ONLY_TOKEN_CANDIDATES, action) || null
    : null;
}

function isNativeHypothesisOnlyTokenCandidate(
  action, actorId, actorTokens, actorTokensMax, canonicalCost, decisionKey, candidateKind
) {
  const binding = getNativeHypothesisOnlyTokenCandidateBinding(action);
  if (!binding) return false;
  return (actorId === undefined || binding.actorId === actorId)
    && (actorTokens === undefined || binding.actorTokens === actorTokens)
    && (actorTokensMax === undefined || binding.actorTokensMax === actorTokensMax)
    && (canonicalCost === undefined || binding.canonicalCost === canonicalCost)
    && (decisionKey === undefined || binding.decisionKey === decisionKey)
    && (candidateKind === undefined || binding.candidateKind === candidateKind);
}

module.exports = {
  createNativeLegalActionProvider,
  verifyNativeDecisionMetadataForIssuedActionSet,
  getNativeDecisionMetadataForIssuedActionSet,
  getNativeHypothesisOnlyTokenCandidatesForIssuedActionSet,
  getNativeHypothesisOnlyTokenCandidateBinding,
  isNativeHypothesisOnlyTokenCandidate,
  createNativeCatalogStochasticSearchRuntime,
  // Export the pure schema validator so its support-target multiset contract
  // can be regression-tested independently of currently catalogued skills.
  validateNativeTargetCoverage: validateTargetCoverage
};

