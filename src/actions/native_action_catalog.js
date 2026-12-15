
'use strict';

const { sha256Hex } = __require("src/core/sha256.js");

// Catalog-driven V4 legal-action assembly. Ultimate full-meter readiness and
// the evidenced non-ultimate zero-meter exceptions are derived natively. Other
// cooldown/charge/status/mode/target gates remain explicit provider responsibilities.

const { getSkill, skillBook, skillCostEvidence } = __require("src/core/skill_rules.js");
const { readAdvancedResource } = __require("src/core/advanced_resource.js");
const { validateAegisProtectionState } = __require("src/core/effects.js");
const currentViewerSkillDescriptorMetadataR422 = __require("src/actions/current_viewer_skill_descriptor_metadata.js");
const { composeCaptureBackedActionResolvers, createNativeStochasticSearchRuntime } = __require("src/core/native_transition.js");
const NON_ULTIMATE_RESOURCE_RULE_SETS = Object.freeze([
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
const FIVE_V_FIVE_ONLY_RESOURCE_EVIDENCE = new Set([
  'NONULTIMATE-ZERO-ADVANCED-RESOURCE-ACTION-PAIRING-R182',
  'SANCTIFIED-BREACH-POST-ACTION-ZERO-METER-READINESS-R187'
]);
for (const ruleSet of NON_ULTIMATE_RESOURCE_RULE_SETS) {
  const defaultFiveVFiveScope = FIVE_V_FIVE_ONLY_RESOURCE_EVIDENCE.has(ruleSet.researchId);
  for (const [skillName, rule] of Object.entries(ruleSet.skills || {})) {
    const current = NON_ULTIMATE_RESOURCE_SKILLS.get(skillName) || { scopesByResource: new Map() };
    for (const resourceName of rule.resourceNames || []) {
      const scopes = current.scopesByResource.get(resourceName) || [];
      scopes.push({
        evidence: ruleSet.evidence,
        modes: Array.isArray(rule.modes) ? rule.modes.slice()
          : (rule.mode ? [rule.mode] : (defaultFiveVFiveScope ? ['team', '5v5'] : null)),
        rosterCombatantsPerSide: rule.rosterCombatantsPerSide
          || (defaultFiveVFiveScope ? 5 : null),
        supportedCurrentResourceValues: Array.isArray(rule.supportedCurrentResourceValues)
          ? rule.supportedCurrentResourceValues.slice() : null,
        explicitCurrentResourceRequired: rule.explicitCurrentResourceRequired === true,
        explicitResourceMaxRequired: rule.explicitResourceMaxRequired === true,
        resourceMax: rule.resourceMax == null ? null : rule.resourceMax
      });
      current.scopesByResource.set(resourceName, scopes);
    }
    NON_ULTIMATE_RESOURCE_SKILLS.set(skillName, current);
  }
}

const ADVANCED_RESOURCE_NAME_KEYS = Object.freeze(['advancedResourceName', 'advanced_resource_name']);


function hasCapturedNoAdvancedResourceReadinessRule(skillName, skill) {
  const rule = NO_ADVANCED_RESOURCE_READINESS_SKILLS[skillName];
  if (!rule || !skill || skill.ultimate !== false
      || skill.kind !== rule.kind || skill.cost !== rule.tokenCost) return null;
  return NO_ADVANCED_RESOURCE_READINESS_RULES.evidence;
}

function hasCapturedNonUltimateResourceReadinessRule(skillName, actor, context = {}, roster = []) {
  const rule = NON_ULTIMATE_RESOURCE_SKILLS.get(skillName);
  if (!rule) return null;
  const declaredNames = ADVANCED_RESOURCE_NAME_KEYS
    .filter(key => Object.prototype.hasOwnProperty.call(actor, key) && actor[key] != null)
    .map(key => actor[key]);
  if (!declaredNames.length || declaredNames.some(name => typeof name !== 'string' || !name.trim())) return null;
  if (declaredNames.some(name => name !== declaredNames[0])) return null;
  const resourceName = declaredNames[0];
  const scopes = rule.scopesByResource.get(resourceName) || [];
  for (const scope of scopes) {
    if (scope.modes && !scope.modes.includes(context.mode)) continue;
    if (scope.rosterCombatantsPerSide != null) {
      if (!Array.isArray(roster) || roster.length !== scope.rosterCombatantsPerSide * 2) continue;
      const sideCounts = new Map();
      for (const unit of roster) {
        if (!unit || unit.side == null) { sideCounts.clear(); break; }
        const side = String(unit.side);
        sideCounts.set(side, (sideCounts.get(side) || 0) + 1);
      }
      if (sideCounts.size !== 2 || [...sideCounts.values()].some(count => count !== scope.rosterCombatantsPerSide)) continue;
    }
    if (scope.explicitCurrentResourceRequired || scope.explicitResourceMaxRequired
        || scope.supportedCurrentResourceValues) {
      const hasCurrent = ['resource', 'advancedResource', 'advanced_resource']
        .some(key => Object.prototype.hasOwnProperty.call(actor, key) && actor[key] != null);
      const hasMax = ['resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max']
        .some(key => Object.prototype.hasOwnProperty.call(actor, key) && actor[key] != null);
      if ((scope.explicitCurrentResourceRequired && !hasCurrent)
          || (scope.explicitResourceMaxRequired && !hasMax)) continue;
      let state;
      try { state = readAdvancedResource(actor); } catch (_) { continue; }
      if (scope.resourceMax != null && state.max !== scope.resourceMax) continue;
      if (scope.supportedCurrentResourceValues
          && !scope.supportedCurrentResourceValues.includes(state.value)) continue;
    }
    return scope.evidence;
  }
  return null;
}

const REQUIRED_TOKEN_FIELDS = Object.freeze([
  'cost', 'gain', 'max', 'costPhase', 'gainPhase', 'gainOnlyIfActorAlive'
]);
const AVAILABILITY_GATES = Object.freeze([
  'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
  'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
]);
const AVAILABILITY_GATE_STATUSES = new Set(['satisfied', 'blocked', 'not_applicable', 'unknown']);
const RESERVED_ENVELOPE_FIELDS = new Set([
  'actorId', 'targetId', 'targetIds', 'targetCount', 'skill', 'legalityEvidence', 'catalogSource'
]);

function fail(code, message, details = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, details);
  throw error;
}

function sourceNumericStateAllows(unit, field, allowedStates) {
  // R244 includes an HP source state for every roster row (including an
  // explicit "absent" state). Other callers may carry a partial
  // sourceFieldStates object for a different contract, such as offline token
  // provenance; do not mistake that for browser wire-type evidence.
  const states = unit?.sourceFieldStates;
  if (!states || typeof states !== 'object' || Array.isArray(states)
      || !Object.prototype.hasOwnProperty.call(states, 'hp')) return true;
  return Object.prototype.hasOwnProperty.call(states, field)
    && allowedStates.includes(states[field]);
}

function inspectInheritedDataDescriptor(value, field) {
  let prototype;
  try {
    prototype = Object.getPrototypeOf(value);
  } catch (_reflectionError) {
    return { status: 'invalid', reason: 'reflection_failure' };
  }
  const seen = new Set();
  let depth = 0;
  while (prototype !== null) {
    if (depth >= 32 || seen.has(prototype)) {
      return { status: 'invalid', reason: 'reflection_failure' };
    }
    seen.add(prototype);
    depth += 1;
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(prototype, field);
    } catch (_reflectionError) {
      return { status: 'invalid', reason: 'reflection_failure' };
    }
    if (descriptor) return { status: 'present' };
    try {
      prototype = Object.getPrototypeOf(prototype);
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
    evidenceDescriptor = Object.getOwnPropertyDescriptor(envelope, 'evidence');
  } catch (_reflectionError) {
    return empty('reflection_failure');
  }
  if (!evidenceDescriptor) return empty('missing');
  if (!Object.prototype.hasOwnProperty.call(evidenceDescriptor, 'value')) {
    return empty('non_data');
  }
  const source = evidenceDescriptor.value;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return empty('malformed');

  const value = {};
  let keys;
  try {
    keys = Reflect.ownKeys(source);
  } catch (_reflectionError) {
    return empty('reflection_failure');
  }
  for (const key of keys) {
    if (typeof key !== 'string') continue;
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(source, key);
    } catch (_reflectionError) {
      continue;
    }
    if (!descriptor || !descriptor.enumerable
        || !Object.prototype.hasOwnProperty.call(descriptor, 'value')) continue;
    const fieldValue = descriptor.value;
    if (fieldValue === null || ['string', 'number', 'boolean'].includes(typeof fieldValue)) {
      value[key] = fieldValue;
    }
  }

  let healDescriptor;
  try {
    healDescriptor = Object.getOwnPropertyDescriptor(source, 'healMultiplier');
  } catch (_reflectionError) {
    return { value, healMultiplierStatus: 'reflection_failure', healMultiplier: null };
  }
  if (!healDescriptor) return { value, healMultiplierStatus: 'missing', healMultiplier: null };
  if (!Object.prototype.hasOwnProperty.call(healDescriptor, 'value')) {
    return { value, healMultiplierStatus: 'non_data', healMultiplier: null };
  }
  if (typeof healDescriptor.value !== 'string' || !healDescriptor.value.trim()) {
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
    descriptor = Object.getOwnPropertyDescriptor(unit, 'reviveShieldTurns');
  } catch (_reflectionError) {
    return { status: 'invalid', reason: 'reflection_failure' };
  }
  if (!descriptor) {
    const inherited = inspectInheritedDataDescriptor(unit, 'reviveShieldTurns');
    if (inherited.status === 'invalid') return inherited;
    return inherited.status === 'present'
      ? { status: 'invalid', reason: 'inherited_property' }
      : { status: 'absent' };
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
    return { status: 'invalid', reason: 'own_accessor' };
  }
  const value = descriptor.value;
  if (typeof value !== 'number' || !Number.isFinite(value)
      || !Number.isSafeInteger(value) || value < 0) {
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
function snapshotReviveShieldClockBeforeRosterClone(rosterInput) {
  return rosterInput.map((unit, unitIndex) => {
    if (!unit || typeof unit !== 'object' || Array.isArray(unit)) return unit;
    const clock = inspectOptionalReviveShieldTurns(unit);
    if (clock.status !== 'invalid') return unit;

    const failSnapshot = () => fail(
      'STRATEGY_REVIVE_CLOCK_SNAPSHOT_REFLECTION_FAILED',
      'Revive shield clock state could not be safely inspected before native roster cloning',
      { unitIndex }
    );
    // Enumerate keys without asking the Proxy for property descriptors.
    // The optional clock descriptor was already inspected and may have failed;
    // exclude that key before any later descriptor lookup so the failure is
    // quarantined to Revive rather than retried by Object.keys().
    let ownKeys;
    try {
      ownKeys = Reflect.ownKeys(unit);
    } catch (_reflectionError) {
      failSnapshot();
    }
    const safeUnit = {};
    for (const key of ownKeys) {
      if (key === 'reviveShieldTurns' || typeof key !== 'string') continue;
      let propertyDescriptor;
      try {
        propertyDescriptor = Object.getOwnPropertyDescriptor(unit, key);
      } catch (_reflectionError) {
        failSnapshot();
      }
      if (!propertyDescriptor || propertyDescriptor.enumerable !== true) continue;
      try {
        Object.defineProperty(safeUnit, key, propertyDescriptor);
      } catch (_reflectionError) {
        failSnapshot();
      }
    }
    Object.defineProperty(safeUnit, 'reviveShieldTurns', {
      value: null,
      enumerable: true,
      configurable: true,
      writable: true
    });
    return safeUnit;
  });
}

function unitMap(roster) {
  const map = new Map();
  for (const [index, unit] of roster.entries()) {
    if (!unit || typeof unit !== 'object' || unit.id == null || unit.side == null) {
      throw new TypeError(`roster unit ${index} requires id and side`);
    }
    const id = String(unit.id);
    if (map.has(id)) throw new TypeError(`duplicate combatant id ${id}`);
    if (Object.prototype.hasOwnProperty.call(unit, 'slotVacant') && typeof unit.slotVacant !== 'boolean') {
      fail('STRATEGY_ROSTER_VACANCY_FLAG_INVALID', `roster unit ${id} slotVacant must be boolean when supplied`, { unitId: id });
    }
    if (unit.slotVacant === true && (unit.alive !== false || unit.hp !== 0)) {
      fail('STRATEGY_ROSTER_VACANCY_STATE_INVALID',
        `vacant roster unit ${id} must remain explicitly defeated with hp=0`, { unitId: id, alive: unit.alive, hp: unit.hp });
    }
    map.set(id, unit);
  }
  return map;
}

const ULTIMATE_RESOURCE_KEYS = Object.freeze(['resource', 'advancedResource', 'advanced_resource']);
const ULTIMATE_RESOURCE_MAX_KEYS = Object.freeze(['resourceMax', 'resource_max', 'advancedResourceMax', 'advanced_resource_max']);
const ULTIMATE_READINESS_EVIDENCE = 'research/ultimate_resource_readiness_research169_parts18-20.json';
const TOKEN_AFFORDABILITY_EVIDENCE = Object.freeze([
  'data/skill_cost_reference_2026-11-06.json',
  'research/token_proc_semantics_research171_parts18-20.json'
]);

const STUN_OWNER_START_EVIDENCE = Object.freeze([
  'research/owner_start_dot_stun_cohort_research63.json',
  'research/revive_stun_skip_research117.json'
]);

function validateActorStunActionBoundary(actor, actorId) {
  // A present value remains authoritative and must be well-formed. An absent
  // spectator field is not a game state: defer it to the required native
  // availability status gate, which uses same-response current-account turn
  // ownership and living actor state; observer can_act is not action authority.
  if (!Object.prototype.hasOwnProperty.call(actor, 'stunTurns') || actor.stunTurns == null) {
    return { status: 'deferred_to_native_status_gate', evidence: STUN_OWNER_START_EVIDENCE.slice() };
  }
  if (typeof actor.stunTurns !== 'number' || !Number.isFinite(actor.stunTurns)
      || !Number.isInteger(actor.stunTurns) || actor.stunTurns < 0) {
    fail('STRATEGY_STUN_STATE_INVALID',
      `actor ${actorId} has a malformed supplied stunTurns value`,
      { actorId: String(actorId), stunTurns: actor.stunTurns, evidence: STUN_OWNER_START_EVIDENCE.slice() });
  }
  if (actor.stunTurns > 0) {
    fail('STRATEGY_ACTOR_STUNNED_OWNER_START_REQUIRED',
      `actor ${actorId} still has ${actor.stunTurns} Stun charge(s); native owner-start preparation must process DOTs and consume/skip Stun before legal actions`,
      { actorId: String(actorId), stunTurns: actor.stunTurns, evidence: STUN_OWNER_START_EVIDENCE.slice(), preparation: 'src/core/native_turn_preparation.js' });
  }
  return { status: 'satisfied', evidence: STUN_OWNER_START_EVIDENCE.slice() };
}

function validateCanonicalSkillTokenCost(skill) {
  const canonicalCost = skillBook().skills?.[skill.name]?.cost;
  if (!Number.isSafeInteger(canonicalCost) || canonicalCost < 0) {
    fail('STRATEGY_SKILL_COST_RULE_MISSING', `${skill.name} has no fixed token cost in the canonical skill book`);
  }
  if (skill.cost !== canonicalCost) {
    fail('STRATEGY_SKILL_COST_RULE_MISMATCH', `${skill.name} catalog cost conflicts with data/skill_book.json`, {
      canonicalCost, suppliedCost: skill.cost
    });
  }
  return Object.freeze({ source: 'data/skill_book.json', baseCost: canonicalCost,
    effectiveCost: canonicalCost, costMultiplier: 1, scaledCost: canonicalCost });
}

function deriveTokenAffordabilityPreflight(actor, skill, actorId) {
  const costRef = validateCanonicalSkillTokenCost(skill);
  if (!Object.prototype.hasOwnProperty.call(actor, 'tokens')
      || typeof actor.tokens !== 'number' || !Number.isFinite(actor.tokens) || actor.tokens < 0) {
    fail('STRATEGY_TOKEN_STATE_INVALID',
      `actor ${actorId} requires an explicit finite nonnegative token balance before legal-action generation`,
      { actorId: String(actorId), tokens: actor.tokens, evidence: TOKEN_AFFORDABILITY_EVIDENCE.slice() });
  }
  const requiredTokens = costRef.effectiveCost;
  const affordable = actor.tokens >= requiredTokens;
  return {
    status: affordable ? 'satisfied' : 'blocked',
    currentTokens: actor.tokens,
    requiredTokens,
    remainingAfterCost: affordable ? actor.tokens - requiredTokens : null,
    evidence: TOKEN_AFFORDABILITY_EVIDENCE.slice()
  };
}

function deriveUltimateReadinessGate(actor, skill, actorId) {
  const currentFields = ULTIMATE_RESOURCE_KEYS.filter(key => Object.prototype.hasOwnProperty.call(actor, key)
    && actor[key] != null);
  const maxFields = ULTIMATE_RESOURCE_MAX_KEYS.filter(key => Object.prototype.hasOwnProperty.call(actor, key)
    && actor[key] != null);
  if (!currentFields.length || !maxFields.length) {
    fail('STRATEGY_ULTIMATE_RESOURCE_STATE_MISSING',
      `${skill.name} requires explicit current and maximum advanced-resource fields for ${actorId}`,
      { actorId: String(actorId), currentFields, maxFields, requiredCurrentFields: ULTIMATE_RESOURCE_KEYS, requiredMaxFields: ULTIMATE_RESOURCE_MAX_KEYS });
  }
  const declaredMaxima = maxFields.map(key => actor[key]);
  if (declaredMaxima.some(value => typeof value !== 'number' || !Number.isFinite(value) || value < 0)
      || declaredMaxima.some(value => value !== declaredMaxima[0])) {
    fail('STRATEGY_ULTIMATE_RESOURCE_STATE_INVALID',
      `advanced-resource maximum aliases for ${actorId}:${skill.name} are invalid or disagree`,
      { actorId: String(actorId), maxFields: Object.fromEntries(maxFields.map(key => [key, actor[key]])) });
  }
  let state;
  try {
    state = readAdvancedResource(actor);
  } catch (cause) {
    fail('STRATEGY_ULTIMATE_RESOURCE_STATE_INVALID',
      `advanced-resource state for ${actorId}:${skill.name} is invalid or inconsistent`,
      { actorId: String(actorId), causeCode: cause.code || null, cause: cause.message });
  }
  if (state.max !== 100) {
    fail('STRATEGY_ULTIMATE_RESOURCE_MAX_UNSUPPORTED',
      `${skill.name} full-meter readiness is only capture-certified on a 100-point advanced-resource scale`,
      { actorId: String(actorId), resource: state.value, max: state.max, supportedMax: 100 });
  }
  const ready = state.value === 100;
  return {
    status: ready ? 'satisfied' : 'blocked',
    evidence: ULTIMATE_READINESS_EVIDENCE,
    ...(ready ? {} : { reason: `advanced resource is ${state.value}/100; ultimate requires 100/100` })
  };
}

function validateStatus(result, skill, actorId, actor, context = {}, roster = [], unresolvedAvailabilityPolicy = 'error') {
  if (!['error', 'exclude_skill'].includes(unresolvedAvailabilityPolicy)) {
    throw new TypeError("unresolvedAvailabilityPolicy must be 'error' or 'exclude_skill'");
  }
  const skillName = skill.name;
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    fail('STRATEGY_SKILL_AVAILABILITY_UNDECLARED', `availability provider must return a status for ${actorId}:${skillName}`);
  }
  const allowedTopLevel = new Set(['status', 'evidence', 'gates']);
  const unknownTopLevel = Object.keys(result).filter(key => !allowedTopLevel.has(key));
  if (unknownTopLevel.length) {
    fail('STRATEGY_SKILL_AVAILABILITY_FIELDS_INVALID',
      `availability for ${actorId}:${skillName} contains unsupported fields: ${unknownTopLevel.sort().join(', ')}`,
      { fields: unknownTopLevel.sort() });
  }
  if (!['available', 'unavailable', 'unknown'].includes(result.status)) {
    fail('STRATEGY_SKILL_AVAILABILITY_INVALID', `availability for ${actorId}:${skillName} must be available, unavailable, or unknown`);
  }
  if (typeof result.evidence !== 'string' || !result.evidence.trim()) {
    fail('STRATEGY_SKILL_AVAILABILITY_EVIDENCE_MISSING', `availability for ${actorId}:${skillName} requires top-level evidence`);
  }
  if (!result.gates || typeof result.gates !== 'object' || Array.isArray(result.gates)) {
    fail('STRATEGY_SKILL_AVAILABILITY_GATES_MISSING',
      `availability for ${actorId}:${skillName} requires explicit assessments for all eligibility gates`,
      { requiredGates: AVAILABILITY_GATES.slice() });
  }
  const missingGates = AVAILABILITY_GATES.filter(key => !Object.prototype.hasOwnProperty.call(result.gates, key));
  const unknownGates = Object.keys(result.gates).filter(key => !AVAILABILITY_GATES.includes(key));
  if (missingGates.length || unknownGates.length) {
    fail('STRATEGY_SKILL_AVAILABILITY_GATES_INVALID',
      `availability gates for ${actorId}:${skillName} must contain the exact required gate set`,
      { missingGates, unknownGates: unknownGates.sort() });
  }

  const gates = {};
  for (const gateName of AVAILABILITY_GATES) {
    const gate = result.gates[gateName];
    if (!gate || typeof gate !== 'object' || Array.isArray(gate)) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_INVALID',
        `availability gate ${gateName} for ${actorId}:${skillName} must be an object`, { gate: gateName });
    }
    const allowedGateFields = new Set(['status', 'evidence', 'reason']);
    const extraGateFields = Object.keys(gate).filter(key => !allowedGateFields.has(key));
    if (extraGateFields.length) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_FIELDS_INVALID',
        `availability gate ${gateName} for ${actorId}:${skillName} contains unsupported fields`,
        { gate: gateName, fields: extraGateFields.sort() });
    }
    if (!AVAILABILITY_GATE_STATUSES.has(gate.status)) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_STATUS_INVALID',
        `availability gate ${gateName} for ${actorId}:${skillName} has an invalid status`,
        { gate: gateName, status: gate.status });
    }
    if (typeof gate.evidence !== 'string' || !gate.evidence.trim()) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_EVIDENCE_MISSING',
        `availability gate ${gateName} for ${actorId}:${skillName} requires evidence`, { gate: gateName });
    }
    if (gate.reason != null && (typeof gate.reason !== 'string' || !gate.reason.trim())) {
      fail('STRATEGY_SKILL_AVAILABILITY_GATE_REASON_INVALID',
        `availability gate ${gateName} for ${actorId}:${skillName} reason must be a nonempty string when supplied`,
        { gate: gateName });
    }
    if (['blocked', 'unknown'].includes(gate.status) && !gate.reason) {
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
          && ['STRATEGY_ULTIMATE_RESOURCE_STATE_MISSING', 'STRATEGY_ULTIMATE_RESOURCE_MAX_UNSUPPORTED'].includes(cause?.code)) {
        gates.ultimateReadiness = {
          status: 'unknown', evidence: ULTIMATE_READINESS_EVIDENCE,
          reason: `native ultimate readiness cannot be derived: ${cause.message}`
        };
      } else {
        throw cause;
      }
    }
  }

  const providerOwnedGates = AVAILABILITY_GATES.filter(name => name !== 'ultimateReadiness');
  const providerBlocked = providerOwnedGates.filter(name => gates[name].status === 'blocked');
  const providerUnresolved = providerOwnedGates.filter(name => gates[name].status === 'unknown');
  const statusWasBasedOnlyOnNativeResourceGate = nativeNonUltimateResourceRule
    && ['blocked', 'unknown'].includes(declaredResourceReadiness)
    && providerBlocked.length === 0 && providerUnresolved.length === 0
    && ['unknown', 'unavailable'].includes(result.status);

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
      `availability for ${actorId}:${skillName} has unresolved eligibility gates: ${providerUnresolved.join(', ')}`,
      { unresolvedGates: providerUnresolved, reasons: Object.fromEntries(providerUnresolved.map(name => [name, gates[name].reason])) });
  }
  const nativeUltimateBlocked = Boolean(skill.ultimate && gates.ultimateReadiness.status === 'blocked');
  const nativeUltimateUnknown = Boolean(skill.ultimate && gates.ultimateReadiness.status === 'unknown');
  const allBlocked = providerBlocked.length > 0 || nativeUltimateBlocked;
  const unresolvedGates = [
    ...providerUnresolved,
    ...(nativeUltimateUnknown ? ['ultimateReadiness'] : [])
  ];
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

function validateTargetSpec(spec, skill, actor, byId, evidence) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new TypeError(`${skill.name} target provider entries must be objects`);
  }
  const allowedFields = new Set(['targetId', 'targetIds', 'targetCount', 'metadata']);
  const unknownFields = Object.keys(spec).filter(key => !allowedFields.has(key));
  if (unknownFields.length) {
    fail('STRATEGY_TARGET_SPEC_FIELDS_INVALID',
      `${skill.name} target spec contains unsupported fields: ${unknownFields.sort().join(', ')}`,
      { fields: unknownFields.sort() });
  }

  const hasTargetId = Object.prototype.hasOwnProperty.call(spec, 'targetId') && spec.targetId != null;
  const hasTargetIds = Object.prototype.hasOwnProperty.call(spec, 'targetIds') && spec.targetIds != null;
  if (hasTargetId && hasTargetIds) {
    fail('STRATEGY_TARGET_SPEC_AMBIGUOUS', `${skill.name} target spec cannot declare both targetId and targetIds`);
  }
  const targetId = hasTargetId ? String(spec.targetId) : null;
  if (targetId != null && !targetId.trim()) {
    fail('STRATEGY_TARGET_SPEC_ID_INVALID', `${skill.name} targetId must be a nonempty identifier`);
  }
  if (hasTargetIds && !Array.isArray(spec.targetIds)) {
    throw new TypeError(`${skill.name} targetIds must be an array`);
  }
  const targetIds = hasTargetIds ? spec.targetIds.map(String) : [];
  if (hasTargetIds && targetIds.length === 0) {
    fail('STRATEGY_TARGET_SPEC_IDS_EMPTY', `${skill.name} targetIds must not be empty; omit it for an untargeted candidate`);
  }
  if (targetIds.some(id => !id.trim())) {
    fail('STRATEGY_TARGET_SPEC_ID_INVALID', `${skill.name} targetIds must contain only nonempty identifiers`);
  }
  if (new Set(targetIds).size !== targetIds.length) {
    fail('STRATEGY_TARGET_SPEC_DUPLICATE_IDS', `${skill.name} targetIds contains duplicates`);
  }

  const hasTargetCount = Object.prototype.hasOwnProperty.call(spec, 'targetCount') && spec.targetCount != null;
  const targetCount = hasTargetCount ? spec.targetCount : undefined;
  if (hasTargetCount && (!Number.isInteger(targetCount) || targetCount < 1 || targetCount > byId.size)) {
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

  if (spec.metadata != null && (typeof spec.metadata !== 'object' || Array.isArray(spec.metadata))) {
    fail('STRATEGY_TARGET_METADATA_INVALID', `${skill.name} target metadata must be an object when supplied`);
  }
  if (skill.name === 'Aegis Intervention') {
    const metadata = spec.metadata;
    if (!metadata || Object.keys(metadata).sort().join('|') !== 'aegisRecipientIds'
        || !Array.isArray(metadata.aegisRecipientIds)) {
      fail('STRATEGY_AEGIS_RECIPIENT_CANDIDATE_METADATA_MISSING',
        'Aegis Intervention target specs require metadata.aegisRecipientIds for each recipient-set alternative');
    }
    const supplied = metadata.aegisRecipientIds.map(String);
    const expected = listAegisRecipientSets([...byId.values()], actor);
    const expectedKeys = new Set(expected.map(aegisRecipientSetKey));
    if (supplied.length < 1 || supplied.length > 2
        || supplied.some(id => !id || id === String(actor.id))
        || new Set(supplied).size !== supplied.length
        || !expectedKeys.has(aegisRecipientSetKey(supplied))) {
      fail('STRATEGY_AEGIS_RECIPIENT_CANDIDATE_INVALID',
        'Aegis Intervention recipient metadata must name one or two currently shield-resolvable living allies', {
          actorId: String(actor.id), suppliedRecipientIds: supplied, expectedRecipientSets: expected
        });
    }
  }
  if (targetId != null && !byId.has(targetId)) throw new RangeError(`${skill.name} target ${targetId} is not in roster`);
  for (const id of targetIds) if (!byId.has(id)) throw new RangeError(`${skill.name} target ${id} is not in roster`);

  // Research.167 vacancies are inactive initiative positions, not defeated
  // characters. Reject them before kind-specific life/side checks so Revive
  // cannot mistake a vacant slot for an actual dead ally.
  const declaredTargetIds = [...(targetId == null ? [] : [targetId]), ...targetIds];
  const vacantTargetIds = declaredTargetIds.filter(id => byId.get(id)?.slotVacant === true);
  if (vacantTargetIds.length) {
    fail('STRATEGY_TARGET_VACANT_SLOT_INVALID',
      `${skill.name} cannot target vacant initiative slot(s): ${vacantTargetIds.join(', ')}`,
      { skillName: skill.name, vacantTargetIds });
  }

  if (skill.kind === 'atk') {
    if (targetId == null || targetIds.length) throw new TypeError(`${skill.name} attack candidates require one targetId and no targetIds`);
    const target = byId.get(targetId);
    if (target.alive !== true || !(Number(target.hp) > 0)) throw new RangeError(`${skill.name} attack target ${targetId} is not alive`);
    if (String(target.side) === String(actor.side)) throw new TypeError(`${skill.name} attack target ${targetId} is not an opponent`);
  } else if (skill.kind === 'heal') {
    if (targetId == null || targetIds.length) throw new TypeError(`${skill.name} heal candidates require one targetId and no targetIds`);
    const target = byId.get(targetId);
    if (target.alive !== true || !(Number(target.hp) > 0)) throw new RangeError(`${skill.name} heal target ${targetId} is not alive`);
    if (String(target.side) !== String(actor.side)) throw new TypeError(`${skill.name} heal target ${targetId} is not an ally`);
  } else if (skill.kind === 'revive') {
    if (targetId == null || targetIds.length) throw new TypeError(`${skill.name} revive candidates require one targetId and no targetIds`);
    const target = byId.get(targetId);
    if (target.alive !== false || typeof target.hp !== 'number' || !Number.isFinite(target.hp) || target.hp !== 0) {
      throw new RangeError(`${skill.name} revive target ${targetId} must have explicit defeated state (alive=false, hp=0)`);
    }
    if (String(target.side) !== String(actor.side)) throw new TypeError(`${skill.name} revive target ${targetId} is not an ally`);
  } else if (skill.kind === 'support') {
    if (targetId != null && !byId.has(targetId)) throw new RangeError(`${skill.name} support target is not in roster`);
  } else {
    throw new TypeError(`${skill.name} has unsupported action kind ${skill.kind}`);
  }

  const targetMetadata = spec.metadata == null ? undefined : structuredClone(spec.metadata);
  if (skill.name === 'Aegis Intervention' && targetMetadata) {
    targetMetadata.aegisRecipientIds = targetMetadata.aegisRecipientIds.map(String).sort();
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
  if (!Array.isArray(roster)) throw new TypeError(`${skill.name} target coverage requires a roster array`);
  for (const unit of roster) {
    if (!unit || typeof unit !== 'object') throw new TypeError(`${skill.name} target coverage roster entries must be objects`);
    if (Object.prototype.hasOwnProperty.call(unit, 'slotVacant') && typeof unit.slotVacant !== 'boolean') {
      fail('STRATEGY_ROSTER_VACANCY_FLAG_INVALID', `${skill.name} roster unit ${unit.id} slotVacant must be boolean when supplied`, { unitId: String(unit.id) });
    }
    if (unit.slotVacant === true && (unit.alive !== false || unit.hp !== 0)) {
      fail('STRATEGY_ROSTER_VACANCY_STATE_INVALID', `${skill.name} vacant roster unit ${unit.id} must remain explicitly defeated with hp=0`, { unitId: String(unit.id) });
    }
  }
  const coverage = targetSet && targetSet.coverage;
  if (!coverage || typeof coverage !== 'object' || Array.isArray(coverage)) {
    fail('STRATEGY_TARGET_COVERAGE_MISSING',
      `${skill.name} targetProvider requires coverage for every roster member`);
  }
  const allowedFields = ['evaluatedUnitIds', 'eligibleUnitIds', 'excludedUnits'];
  const unknownFields = Object.keys(coverage).filter(key => !allowedFields.includes(key));
  const missingFields = allowedFields.filter(key => !Object.prototype.hasOwnProperty.call(coverage, key));
  if (unknownFields.length || missingFields.length) {
    fail('STRATEGY_TARGET_COVERAGE_SCHEMA_INVALID',
      `${skill.name} target coverage must contain exactly evaluatedUnitIds, eligibleUnitIds and excludedUnits`,
      { missingFields, unknownFields: unknownFields.sort() });
  }
  for (const field of allowedFields) {
    if (!Array.isArray(coverage[field])) {
      fail('STRATEGY_TARGET_COVERAGE_SCHEMA_INVALID',
        `${skill.name} target coverage ${field} must be an array`, { field });
    }
  }

  const rosterIds = roster.map(unit => String(unit.id));
  const rosterSet = new Set(rosterIds);
  const evaluated = coverage.evaluatedUnitIds.map(String);
  if (evaluated.some(id => !id.trim()) || new Set(evaluated).size !== evaluated.length
      || evaluated.length !== rosterIds.length || evaluated.some(id => !rosterSet.has(id))
      || rosterIds.some(id => !evaluated.includes(id))) {
    fail('STRATEGY_TARGET_COVERAGE_ROSTER_INCOMPLETE',
      `${skill.name} target coverage must evaluate every roster ID exactly once`,
      { rosterIds, evaluatedUnitIds: evaluated });
  }

  const eligible = coverage.eligibleUnitIds.map(String);
  if (eligible.some(id => !id.trim()) || new Set(eligible).size !== eligible.length
      || eligible.some(id => !rosterSet.has(id))) {
    fail('STRATEGY_TARGET_COVERAGE_ELIGIBLE_INVALID',
      `${skill.name} eligibleUnitIds must contain unique IDs from the evaluated roster`,
      { eligibleUnitIds: eligible });
  }
  const eligibleSet = new Set(eligible);
  const vacantIds = roster.filter(unit => unit.slotVacant === true).map(unit => String(unit.id));
  const wronglyEligibleVacancies = vacantIds.filter(id => eligibleSet.has(id));
  if (wronglyEligibleVacancies.length) {
    fail('STRATEGY_TARGET_VACANT_SLOT_INVALID',
      `${skill.name} target coverage cannot classify vacant initiative slots as eligible`,
      { skillName: skill.name, vacantTargetIds: wronglyEligibleVacancies });
  }

  const excluded = new Map();
  for (const row of coverage.excludedUnits) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      fail('STRATEGY_TARGET_COVERAGE_EXCLUSION_INVALID',
        `${skill.name} excluded-unit assessments must be objects`);
    }
    const keys = Object.keys(row).sort();
    if (keys.length !== 3 || keys[0] !== 'evidence' || keys[1] !== 'reason' || keys[2] !== 'unitId') {
      fail('STRATEGY_TARGET_COVERAGE_EXCLUSION_INVALID',
        `${skill.name} exclusions must contain exactly unitId, reason and evidence`, { fields: keys });
    }
    const id = String(row.unitId);
    if (!id.trim() || !rosterSet.has(id) || eligibleSet.has(id) || excluded.has(id)) {
      fail('STRATEGY_TARGET_COVERAGE_EXCLUSION_INVALID',
        `${skill.name} exclusion ${id || '(blank)'} is unknown, duplicated or also eligible`, { unitId: id });
    }
    if (typeof row.reason !== 'string' || !row.reason.trim()
        || typeof row.evidence !== 'string' || !row.evidence.trim()) {
      fail('STRATEGY_TARGET_COVERAGE_EXCLUSION_EVIDENCE_MISSING',
        `${skill.name} excluded unit ${id} requires a reason and evidence`, { unitId: id });
    }
    excluded.set(id, { reason: row.reason, evidence: row.evidence });
  }

  const incorrectlyClassifiedVacancies = vacantIds.filter(id => excluded.get(id)?.reason !== 'vacant_slot');
  const realCombatantsMarkedVacant = roster.filter(unit => unit.slotVacant !== true)
    .map(unit => String(unit.id)).filter(id => excluded.get(id)?.reason === 'vacant_slot');
  if (incorrectlyClassifiedVacancies.length || realCombatantsMarkedVacant.length) {
    fail('STRATEGY_TARGET_VACANCY_EXCLUSION_INVALID',
      `${skill.name} target coverage must exclude every vacancy as vacant_slot and must not label a real combatant vacant`,
      { incorrectlyClassifiedVacancies, realCombatantsMarkedVacant });
  }

  const uncovered = rosterIds.filter(id => !eligibleSet.has(id) && !excluded.has(id));
  const overclassified = [...excluded.keys()].filter(id => !rosterSet.has(id));
  if (uncovered.length || overclassified.length || eligible.length + excluded.size !== rosterIds.length) {
    fail('STRATEGY_TARGET_COVERAGE_PARTITION_INCOMPLETE',
      `${skill.name} coverage must classify each roster member as eligible or explicitly excluded`,
      { uncovered, overclassified, rosterCount: rosterIds.length, eligibleCount: eligible.length, excludedCount: excluded.size });
  }

  const candidateIds = validatedSpecs.flatMap(spec => [
    ...(spec.targetId == null ? [] : [String(spec.targetId)]),
    ...spec.targetIds.map(String)
  ]);
  if (skill.kind === 'support') {
    if (candidateIds.some(id => !eligibleSet.has(id))) {
      fail('STRATEGY_TARGET_COVERAGE_CANDIDATE_NOT_ELIGIBLE',
        `${skill.name} target candidates include a unit not declared eligible`,
        { candidateIds, eligibleUnitIds: eligible });
    }
    const countOnly = validatedSpecs.filter(spec => spec.targetId == null && spec.targetIds.length === 0
      && spec.targetCount != null);
    if (countOnly.length) {
      if (validatedSpecs.length !== 1 || countOnly.length !== 1 || countOnly[0].targetCount !== eligible.length) {
        fail('STRATEGY_TARGET_COVERAGE_CANDIDATES_MISMATCH',
          `${skill.name} count-only support candidate must represent the complete declared eligible set`,
          { targetCount: countOnly[0]?.targetCount, eligibleCount: eligible.length });
      }
    } else if (candidateIds.length && (candidateIds.length !== eligibleSet.size
        || new Set(candidateIds).size !== candidateIds.length
        || candidateIds.some(id => !eligibleSet.has(id))
        || eligible.some(id => !candidateIds.includes(id)))) {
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
    const expectedSetKeys = expectedRecipientSets.map(aegisRecipientSetKey);
    const expectedPairs = new Set();
    for (const targetId of eligible) for (const recipientKey of expectedSetKeys) {
      expectedPairs.add(`${targetId}\u0000${recipientKey}`);
    }
    const seenPairs = new Set();
    for (const spec of validatedSpecs) {
      if (spec.targetId == null || spec.targetIds.length) {
        fail('STRATEGY_AEGIS_TARGET_SPEC_UNSUPPORTED',
          'Aegis Intervention requires an enemy targetId plus recipient-set metadata');
      }
      const recipientKey = aegisRecipientSetKey(spec.targetMetadata?.aegisRecipientIds);
      const key = `${String(spec.targetId)}\u0000${recipientKey}`;
      if (!expectedPairs.has(key) || seenPairs.has(key)) {
        fail('STRATEGY_AEGIS_RECIPIENT_CANDIDATE_COVERAGE_INVALID',
          'Aegis target provider supplied an unknown or duplicate enemy/recipient-set combination', {
            targetId: String(spec.targetId), recipientIds: spec.targetMetadata?.aegisRecipientIds || []
          });
      }
      seenPairs.add(key);
    }
    if (seenPairs.size !== expectedPairs.size) {
      fail('STRATEGY_AEGIS_RECIPIENT_CANDIDATE_COVERAGE_INCOMPLETE',
        'Aegis target provider must enumerate every legal one- or two-recipient combination for every eligible enemy', {
          expectedCount: expectedPairs.size, actualCount: seenPairs.size,
          missing: [...expectedPairs].filter(key => !seenPairs.has(key)).slice(0, 50)
        });
    }
  } else {
    if (candidateIds.length !== eligible.length || new Set(candidateIds).size !== candidateIds.length
        || candidateIds.some(id => !eligibleSet.has(id)) || eligible.some(id => !candidateIds.includes(id))) {
      fail('STRATEGY_TARGET_COVERAGE_CANDIDATES_MISMATCH',
        `${skill.name} target candidates must enumerate every eligible unit exactly once`,
        { candidateIds, eligibleUnitIds: eligible });
    }
  }

  return {
    evaluatedUnitIds: evaluated,
    eligibleUnitIds: eligible,
    excludedUnits: rosterIds.filter(id => excluded.has(id)).map(unitId => ({ unitId, ...excluded.get(unitId) }))
  };
}

function createTargetCoverage(roster, eligibleUnitIds, evidence, reason = 'not eligible under supplied target rule') {
  const eligible = new Set(eligibleUnitIds.map(String));
  return {
    evaluatedUnitIds: roster.map(unit => String(unit.id)),
    eligibleUnitIds: [...eligible],
    excludedUnits: roster.filter(unit => !eligible.has(String(unit.id))).map(unit => ({
      unitId: String(unit.id),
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
  if (typeof transition !== 'object' || Array.isArray(transition)) {
    invalid('must be null or an object');
  }

  const keys = Object.keys(transition).sort();
  if (Object.prototype.hasOwnProperty.call(transition, 'formula')) {
    if (keys.length !== 1 || keys[0] !== 'formula') {
      invalid('cannot mix a captured formula with action-gain fields or unknown fields', { fields: keys });
    }
    const formula = transition.formula;
    if (!formula || typeof formula !== 'object' || Array.isArray(formula)) {
      invalid('formula must be an object');
    }
    const required = ['after', 'before', 'consumed_before_gain', 'max'];
    const formulaKeys = Object.keys(formula).sort();
    const missing = required.filter(key => !Object.prototype.hasOwnProperty.call(formula, key));
    const unknown = formulaKeys.filter(key => !required.includes(key));
    if (missing.length || unknown.length) {
      invalid('formula must contain exactly before, after, max and consumed_before_gain', { missing, unknown });
    }
    for (const key of ['before', 'after', 'max']) {
      if (typeof formula[key] !== 'number' || !Number.isFinite(formula[key]) || formula[key] < 0) {
        invalid(`formula.${key} must be finite and nonnegative`, { field: key, value: formula[key] });
      }
    }
    if (formula.max <= 0 || formula.before > formula.max || formula.after > formula.max || formula.after < formula.before) {
      invalid('formula balances must satisfy 0 <= before <= after <= max and max > 0', {
        before: formula.before, after: formula.after, max: formula.max
      });
    }
    const consumed = formula.consumed_before_gain;
    if (![false, true, 0, 1].includes(consumed)) {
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
  const missing = required.filter(key => !Object.prototype.hasOwnProperty.call(transition, key));
  const unknown = keys.filter(key => !required.includes(key));
  if (missing.length || unknown.length) {
    invalid('action-gain form must contain exactly gain, max, consumeAtMax and gainOnlyIfAlive', { missing, unknown });
  }
  if (typeof transition.gain !== 'number' || !Number.isFinite(transition.gain) || transition.gain < 0) {
    invalid('gain must be finite and nonnegative', { gain: transition.gain });
  }
  if (transition.max !== null && (typeof transition.max !== 'number' || !Number.isFinite(transition.max) || transition.max <= 0)) {
    invalid('max must be null (use explicit actor state) or a finite positive number', { max: transition.max });
  }
  if (typeof transition.consumeAtMax !== 'boolean' || typeof transition.gainOnlyIfAlive !== 'boolean') {
    invalid('consumeAtMax and gainOnlyIfAlive must be explicit booleans', {
      consumeAtMax: transition.consumeAtMax, gainOnlyIfAlive: transition.gainOnlyIfAlive
    });
  }
}

function validateEnvelope(envelope, skill, actor, actionResolvers, roster) {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    fail('STRATEGY_ACTION_ENVELOPE_MISSING', `action envelope missing for ${actor.id}:${skill.name}`);
  }
  for (const field of RESERVED_ENVELOPE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(envelope, field)) {
      throw new TypeError(`action envelope may not override reserved field ${field}`);
    }
  }
  if (!Object.prototype.hasOwnProperty.call(envelope, 'turnBonus')
      || typeof envelope.turnBonus !== 'number' || !Number.isFinite(envelope.turnBonus) || envelope.turnBonus < 0) {
    fail('STRATEGY_TURN_BONUS_UNDECLARED', `${skill.name} requires an explicit nonnegative turnBonus`);
  }
  if (!Object.prototype.hasOwnProperty.call(envelope, 'resourceTransition')) {
    fail('STRATEGY_RESOURCE_TRANSITION_UNDECLARED', `${skill.name} requires an explicit resourceTransition object or null`);
  }
  validateResourceTransition(envelope.resourceTransition, skill.name);
  const ledger = envelope.tokenTransition;
  if (!ledger || typeof ledger !== 'object' || Array.isArray(ledger)) {
    fail('STRATEGY_TOKEN_TRANSITION_MISSING', `${skill.name} requires an explicit tokenTransition`);
  }
  const missing = REQUIRED_TOKEN_FIELDS.filter(key => !Object.prototype.hasOwnProperty.call(ledger, key));
  if (missing.length) throw new TypeError(`${skill.name} tokenTransition missing ${missing.join(', ')}`);
  for (const key of ['cost', 'gain', 'max']) {
    if (typeof ledger[key] !== 'number' || !Number.isFinite(ledger[key]) || ledger[key] < 0) {
      throw new TypeError(`${skill.name} tokenTransition.${key} must be finite and nonnegative`);
    }
  }
  if (ledger.max <= 0 || !['before_action', 'after_action'].includes(ledger.costPhase)
      || ledger.gainPhase !== 'after_action' || typeof ledger.gainOnlyIfActorAlive !== 'boolean') {
    throw new TypeError(`${skill.name} tokenTransition phases/cap/survival policy are invalid`);
  }
  // Captured reference-cost invariant. Parts 18-20 show one stable base/effective
  // cost for every skill in the shipped catalog. This is not a dynamic discount
  // model: a changed effective cost must be separately capture-audited first.
  const costRef = validateCanonicalSkillTokenCost(skill);
  if (ledger.cost !== costRef.effectiveCost) {
    fail('STRATEGY_SKILL_COST_MISMATCH', `${skill.name} action token cost ${ledger.cost} does not match captured effective cost ${costRef.effectiveCost}`, {
      expectedCost: costRef.effectiveCost, actualCost: ledger.cost, observations: costRef.observations
    });
  }
  if (typeof actor.tokens !== 'number' || !Number.isFinite(actor.tokens) || actor.tokens < 0 || actor.tokens > ledger.max) {
    fail('STRATEGY_TOKEN_STATE_INVALID', `actor ${actor.id} requires a token balance compatible with ${skill.name}`);
  }
  if (actor.tokensMax != null && actor.tokensMax !== ledger.max) {
    fail('STRATEGY_TOKEN_MAX_MISMATCH', `actor ${actor.id} token maximum conflicts with ${skill.name} ledger`);
  }
  if (ledger.cost > actor.tokens) return { affordable: false };

  const evidence = envelope.evidence;
  if (!evidence || typeof evidence !== 'object'
      || !['turnBonus', 'resourceTransition', 'tokenTransition'].every(key => typeof evidence[key] === 'string' && evidence[key].trim())) {
    fail('STRATEGY_ACTION_LEDGER_EVIDENCE_MISSING', `${skill.name} requires evidence for turnBonus, resourceTransition and tokenTransition`);
  }

  if (skill.name === 'Aegis Intervention') {
    const outcomes = envelope.riderOutcomes;
    const aegis = outcomes && typeof outcomes === 'object' && !Array.isArray(outcomes)
      ? outcomes.aegisProtection : null;
    const keys = aegis && typeof aegis === 'object' && !Array.isArray(aegis)
      ? Object.keys(aegis).sort() : [];
    if (!outcomes || typeof outcomes !== 'object' || Array.isArray(outcomes)
        || !aegis || typeof aegis !== 'object' || Array.isArray(aegis)
        || keys.length !== 1 || keys[0] !== 'recipientIds'
        || !Array.isArray(aegis.recipientIds) || aegis.recipientIds.length < 1 || aegis.recipientIds.length > 2) {
      fail('STRATEGY_AEGIS_ACTIVATION_OUTCOME_UNRESOLVED',
        'Aegis Intervention candidate requires envelope.riderOutcomes.aegisProtection.recipientIds with 1–2 explicit allies');
    }
    const ids = aegis.recipientIds.map(String);
    if (ids.some(id => !id || id === 'undefined' || id === String(actor.id)) || new Set(ids).size !== ids.length) {
      fail('STRATEGY_AEGIS_RECIPIENT_SET_INVALID', 'Aegis recipient IDs must be unique allies other than the Paladin');
    }
    const rosterById = new Map((roster || []).map(unit => [String(unit.id), unit]));
    const recipients = ids.map(id => rosterById.get(id));
    if (recipients.some(unit => !unit || String(unit.side) !== String(actor.side)
        || unit.alive !== true || !(Number(unit.hp) > 0))) {
      fail('STRATEGY_AEGIS_RECIPIENT_SET_INVALID', 'Aegis candidate recipients must be living same-team combatants in the current roster');
    }
    if (outcomes.sacredOathShield != null) {
      const oath = outcomes.sacredOathShield;
      if (!oath || typeof oath !== 'object' || Array.isArray(oath)
          || Object.keys(oath).length !== 1 || !Object.prototype.hasOwnProperty.call(oath, 'recipientId')
          || String(oath.recipientId) !== String(actor.id)) {
        fail('STRATEGY_SACRED_OATH_SHIELD_OUTCOME_UNRESOLVED', 'Aegis co-grant must explicitly identify the Paladin as the Sacred Oath shield recipient');
      }
    }
  }
  if (skill.kind === 'atk') {
    if (envelope.procCatalogComplete !== true || !Array.isArray(envelope.procConfig)) {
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
      if (typeof evidence.expiryClock !== 'string' || !evidence.expiryClock.trim()) {
        fail('STRATEGY_REVIVE_EXPIRY_EVIDENCE_MISSING', 'Revive requires evidence for its recipient owner-turn shield expiry');
      }
    }
  }
  return { affordable: true };
}


function stableDecisionValue(value, active = new WeakSet()) {
  if (value === undefined) return { $veyraType: 'undefined' };
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
        'runtime roster and decision context cannot contain non-finite numbers');
    }
    return value;
  }
  if (typeof value !== 'object') {
    fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
      `runtime roster and decision context contain unsupported ${typeof value} value`);
  }
  if (active.has(value)) {
    fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
      'runtime roster and decision context cannot contain circular references');
  }
  const prototype = Object.getPrototypeOf(value);
  if (!Array.isArray(value) && prototype !== Object.prototype && prototype !== null) {
    fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
      'runtime roster and decision context must use plain objects and arrays');
  }
  active.add(value);
  let normalized;
  if (Array.isArray(value)) {
    normalized = value.map(item => stableDecisionValue(item, active));
  } else {
    normalized = Object.fromEntries(Object.keys(value).sort().map(key => [key, stableDecisionValue(value[key], active)]));
  }
  active.delete(value);
  return normalized;
}

function hashRuntimeDecisionState(roster, actorId, context) {
  // Bind every enumerable scheduler/runtime field, not a hand-maintained allowlist.
  // This catches new branch, queue, initiative or turn-position fields without
  // silently leaving them outside the decision fingerprint.
  const payload = stableDecisionValue({ actorId: String(actorId), roster, context: context ?? {} });
  let serialized;
  try {
    serialized = JSON.stringify(payload);
  } catch (cause) {
    fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
      'runtime roster and decision context must be JSON-serializable for decision binding',
      { cause: cause && cause.message ? cause.message : String(cause) });
  }
  if (typeof serialized !== 'string') {
    fail('STRATEGY_RUNTIME_DECISION_STATE_NOT_SERIALIZABLE',
      'runtime roster and decision context did not produce a JSON decision binding');
  }
  return sha256Hex(serialized);
}

const DECISION_BINDING_FIELDS = Object.freeze([
  'decisionKey', 'decisionStateSha256', 'invocation', 'providerId', 'providerConfigSha256',
  'callbackKind', 'callbackInvocation', 'requestSha256'
]);

function buildProviderCallbackBinding(decisionBinding, callbackKind, request, callbackInvocation) {
  const canonicalRequest = stableDecisionValue({ callbackKind, request });
  const serialized = JSON.stringify(canonicalRequest);
  return {
    ...structuredClone(decisionBinding),
    callbackKind,
    callbackInvocation,
    requestSha256: sha256Hex(serialized)
  };
}

function cloneRuntimeDecisionContext(context) {
  const {
    gameClientState: _sourcePayload,
    gameClientSourceResponseIdentity,
    gameClientSkillInventoryObservation,
    gameClientNormalizedStateSnapshot,
    ...cloneableContext
  } = context || {};
  const cloned = structuredClone(cloneableContext);
  if (Object.prototype.hasOwnProperty.call(context || {}, 'gameClientSourceResponseIdentity')) {
    cloned.gameClientSourceResponseIdentity = gameClientSourceResponseIdentity;
  }
  if (Object.prototype.hasOwnProperty.call(context || {}, 'gameClientSkillInventoryObservation')) {
    cloned.gameClientSkillInventoryObservation = gameClientSkillInventoryObservation;
  }
  if (Object.prototype.hasOwnProperty.call(context || {}, 'gameClientNormalizedStateSnapshot')) {
    cloned.gameClientNormalizedStateSnapshot = gameClientNormalizedStateSnapshot;
  }
  return cloned;
}

function providerCallbackContext(decisionContext, callbackBinding) {
  return {
    ...cloneRuntimeDecisionContext(decisionContext),
    runtimeProviderCallbackBinding: structuredClone(callbackBinding)
  };
}

function assertDecisionBindingEcho(result, expected, providerName, actorId, skillName) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    fail('STRATEGY_PROVIDER_DECISION_BINDING_RESULT_INVALID',
      `${providerName} must return an object carrying the current decision binding`,
      { providerName, actorId: String(actorId), skillName: skillName || null });
  }
  const supplied = result.decisionBinding;
  if (!supplied || typeof supplied !== 'object' || Array.isArray(supplied)) {
    fail('STRATEGY_PROVIDER_DECISION_BINDING_MISSING',
      `${providerName} must echo context.runtimeDecisionBinding when strict decision binding is enabled`,
      { providerName, actorId: String(actorId), skillName: skillName || null });
  }
  const keys = Object.keys(supplied);
  const missing = DECISION_BINDING_FIELDS.filter(key => !Object.prototype.hasOwnProperty.call(supplied, key));
  const unknown = keys.filter(key => !DECISION_BINDING_FIELDS.includes(key));
  const mismatched = DECISION_BINDING_FIELDS.filter(key => Object.prototype.hasOwnProperty.call(supplied, key)
    && supplied[key] !== expected[key]);
  if (missing.length || unknown.length || mismatched.length) {
    fail('STRATEGY_PROVIDER_DECISION_BINDING_MISMATCH',
      `${providerName} returned a stale or malformed decision binding for ${actorId}:${skillName || '(decision)'}`,
      {
        providerName, actorId: String(actorId), skillName: skillName || null,
        missingFields: missing, unknownFields: unknown.sort(), mismatchedFields: mismatched,
        expected: structuredClone(expected), supplied: structuredClone(supplied)
      });
  }
  return true;
}

function withoutDecisionBinding(result) {
  const { decisionBinding, ...payload } = result;
  return payload;
}


function snapshotRuntimeSkillInventoryDataGraph(value, path = 'runtimeSkillInventoryProvider result') {
  const descriptorsByObject = new WeakMap();
  const seen = new WeakSet();
  const active = new WeakSet();

  function capture(node, nodePath, depth = 0) {
    if (node === null || typeof node !== 'object') {
      if (typeof node === 'function' || typeof node === 'symbol' || typeof node === 'bigint') {
        fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_DATA_INVALID',
          nodePath + ' contains a non-data source value', { path: nodePath });
      }
      return;
    }
    if (active.has(node)) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_CYCLE_INVALID',
        nodePath + ' contains a cyclic source reference', { path: nodePath });
    }
    if (seen.has(node)) return;
    if (depth >= 128) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_DEPTH_LIMIT',
        nodePath + ' exceeds the bounded source-data depth', { path: nodePath });
    }
    seen.add(node);
    active.add(node);

    let isArray;
    let prototype;
    let descriptors;
    try {
      isArray = Array.isArray(node);
      prototype = Object.getPrototypeOf(node);
      descriptors = Object.getOwnPropertyDescriptors(node);
    } catch (_) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_REFLECTION_INVALID',
        nodePath + ' could not be captured through own data descriptors', { path: nodePath });
    }
    descriptorsByObject.set(node, descriptors);

    // Cross-realm plain records/arrays are valid browser data. A custom
    // prototype chain is not: the normalized inventory contract is own-data
    // only, and projection must never acquire inherited source values.
    let prototypeDepth = 0;
    let currentPrototype = prototype;
    while (currentPrototype !== null) {
      prototypeDepth += 1;
      let thenDescriptor;
      try {
        thenDescriptor = Object.getOwnPropertyDescriptor(currentPrototype, 'then');
        currentPrototype = Object.getPrototypeOf(currentPrototype);
      } catch (_) {
        fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_REFLECTION_INVALID',
          nodePath + ' prototype chain could not be inspected', { path: nodePath });
      }
      if (thenDescriptor) {
        if (!Object.prototype.hasOwnProperty.call(thenDescriptor, 'value')) {
          fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_ACCESSOR_INVALID',
            nodePath + '.then must be a data property; accessors are never invoked',
            { path: nodePath + '.then' });
        }
        if (typeof thenDescriptor.value === 'function') {
          fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_ASYNC_UNSUPPORTED',
            'runtimeSkillInventoryProvider must return a synchronous own-data result');
        }
      }
    }
    const maxPrototypeDepth = isArray ? 2 : 1;
    if (prototypeDepth > maxPrototypeDepth) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_PROTOTYPE_INVALID',
        nodePath + ' must be a plain cross-realm JSON record or array', { path: nodePath });
    }

    if (isArray) {
      const lengthDescriptor = descriptors.length;
      if (!lengthDescriptor
          || !Object.prototype.hasOwnProperty.call(lengthDescriptor, 'value')
          || !Number.isSafeInteger(lengthDescriptor.value)
          || lengthDescriptor.value < 0) {
        fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_ARRAY_INVALID',
          nodePath + ' must have an own safe-integer array length', { path: nodePath });
      }
      for (let index = 0; index < lengthDescriptor.value; index += 1) {
        if (!Object.prototype.hasOwnProperty.call(descriptors, String(index))) {
          fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_ARRAY_SLOT_INVALID',
            nodePath + '[' + index + '] is a missing array slot',
            { path: nodePath, index });
        }
      }
    }

    for (const key of Reflect.ownKeys(descriptors)) {
      if (typeof key === 'symbol') {
        fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_SYMBOL_KEY_INVALID',
          nodePath + ' contains a symbol-keyed property', { path: nodePath });
      }
      if (isArray && key === 'length') continue;
      const descriptor = descriptors[key];
      if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
        fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_ACCESSOR_INVALID',
          nodePath + '.' + key + ' must be an own data property; getters/setters are never invoked',
          { path: nodePath + '.' + key });
      }
      if (key === 'then' && typeof descriptor.value === 'function') {
        fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_ASYNC_UNSUPPORTED',
          'runtimeSkillInventoryProvider must return a synchronous own-data result');
      }
      if (!isArray && descriptor.enumerable !== true) {
        fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_PROPERTY_INVALID',
          nodePath + '.' + key + ' must be enumerable normalized data', { path: nodePath + '.' + key });
      }
      if (isArray && (descriptor.enumerable !== true
          || !/^(0|[1-9][0-9]*)$/.test(key)
          || Number(key) >= descriptors.length.value)) {
        fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_ARRAY_PROPERTY_INVALID',
          nodePath + '.' + key + ' is not a dense array element', { path: nodePath + '.' + key });
      }
      capture(descriptor.value, nodePath + '.' + key, depth + 1);
    }
    active.delete(node);
  }

  capture(value, path);

  // Native structuredClone rejects Proxy objects without consulting their get
  // traps. The descriptor walk above already rejected all source accessors;
  // materialization below uses only the captured descriptor values.
  if (typeof structuredClone !== 'function') {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_SNAPSHOT_UNSUPPORTED',
      'this runtime cannot verify the reader result as ordinary own-data input');
  }
  try {
    structuredClone(value);
  } catch (_) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_PROXY_UNSUPPORTED',
      path + ' contains a Proxy-backed or uncloneable value; no inventory was consumed',
      { path });
  }

  const materialized = new WeakMap();
  function copy(node) {
    if (node === null || typeof node !== 'object') return node;
    if (materialized.has(node)) return materialized.get(node);
    const descriptors = descriptorsByObject.get(node);
    if (!descriptors) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_SNAPSHOT_INVALID',
        'a reader source object was not present in the captured descriptor graph');
    }
    const isArray = Array.isArray(node);
    const output = isArray ? [] : Object.create(null);
    materialized.set(node, output);
    for (const key of Reflect.ownKeys(descriptors)) {
      if (isArray && key === 'length') continue;
      Object.defineProperty(output, key, {
        value: copy(descriptors[key].value),
        enumerable: descriptors[key].enumerable,
        writable: true,
        configurable: true
      });
    }
    return output;
  }
  return copy(value);
}

function validateR244SkillInventorySourceObservation(observation, skillNames) {
  if (!observation || typeof observation !== 'object' || Array.isArray(observation)) {
    fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_INVALID',
      'R244 source observation must be a normalized object');
  }
  observation = snapshotRuntimeSkillInventoryDataGraph(
    observation, 'runtimeSkillInventoryProvider result.sourceObservation');
  const expectedFields = [
    'schemaVersion', 'source', 'sourceEndpoint', 'sourcePath', 'temporalScope',
    'bindingStatus', 'matchId', 'turnNo', 'lastLogId', 'actorUnitKey',
    'actorSide', 'sourceFieldState', 'skills', 'inventoryRevision'
  ];
  const keys = Object.keys(observation);
  const missing = expectedFields.filter(key => !Object.prototype.hasOwnProperty.call(observation, key));
  const unknown = keys.filter(key => !expectedFields.includes(key));
  if (missing.length || unknown.length) {
    fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_SCHEMA_INVALID',
      'R244 source observation must contain exactly the versioned response, actor and descriptor fields',
      { missingFields: missing, unknownFields: unknown.sort() });
  }
  if (observation.schemaVersion !== '1.0.0'
      || observation.source !== 'r244_normalized_me_skills'
      || observation.sourceEndpoint !== 'pvp_battle_state.php'
      || observation.sourcePath !== 'me.skills'
      || observation.temporalScope !== 'current_same_response_actor_inventory'
      || observation.bindingStatus !== 'r244_current_page_account_living_turn_owner') {
    fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_SOURCE_INVALID',
      'R244 source observation must identify the exact normalizer-owned current-viewer state path');
  }
  if (!Number.isSafeInteger(observation.matchId) || observation.matchId < 1
      || !Number.isSafeInteger(observation.turnNo) || observation.turnNo < 0
      || !Number.isSafeInteger(observation.lastLogId) || observation.lastLogId < 0
      || typeof observation.actorUnitKey !== 'string' || !observation.actorUnitKey.trim()
      || !['ally', 'enemy'].includes(observation.actorSide)) {
    fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_BINDING_INVALID',
      'R244 source observation requires positive match identity and same-response turn/log/actor/side bindings');
  }
  if (!Array.isArray(observation.skills)) {
    fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_SKILLS_INVALID',
      'R244 source observation skills must be an array');
  }
  const expectedState = observation.skills.length === 0 ? 'empty_array' : 'nonempty_array';
  if (observation.sourceFieldState !== expectedState) {
    fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_STATE_MISMATCH',
      'R244 me.skills source-field state must distinguish explicit empty from nonempty inventory');
  }
  const ids = new Set();
  const observedNames = [];
  for (let index = 0; index < observation.skills.length; index += 1) {
    const skill = observation.skills[index];
    if (!skill || typeof skill !== 'object' || Array.isArray(skill)
        || skill.index !== index
        || typeof skill.id !== 'string' || !skill.id.trim()
        || typeof skill.name !== 'string' || !skill.name.trim()
        || typeof skill.targetType !== 'string' || !skill.targetType.trim()
        || typeof skill.panel !== 'string' || !skill.panel.trim()
        || typeof skill.tokenCost !== 'number' || !Number.isFinite(skill.tokenCost) || skill.tokenCost < 0
        || !(skill.resourceCost === null
          || (typeof skill.resourceCost === 'number' && Number.isFinite(skill.resourceCost) && skill.resourceCost >= 0))
        || typeof skill.tokenCostFallbackApplied !== 'boolean'
        || typeof skill.resourceCostFallbackApplied !== 'boolean'
        || typeof skill.requiresFullResource !== 'boolean'
        || typeof skill.advancedSkillId !== 'number' || !Number.isFinite(skill.advancedSkillId)
        || typeof skill.isAdvanced !== 'boolean'
        || !skill.costEvidence || typeof skill.costEvidence !== 'object' || Array.isArray(skill.costEvidence)
        || !skill.descriptorMetadata || typeof skill.descriptorMetadata !== 'object' || Array.isArray(skill.descriptorMetadata)
        || !skill.sourceFieldsPresent || typeof skill.sourceFieldsPresent !== 'object' || Array.isArray(skill.sourceFieldsPresent)) {
      fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_DESCRIPTOR_INVALID',
        'R244 source observation contains an invalid normalized skill descriptor', { index });
    }
    if (ids.has(skill.id)) {
      fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_DUPLICATE_ID',
        'R244 source observation skill IDs must be unique', { index });
    }
    ids.add(skill.id);
    const sourceFields = ['id', 'name', 'target', 'cost', 'resource_cost',
      'requires_full_resource', 'advanced_skill_id'];
    const sourceFieldKeys = Object.keys(skill.sourceFieldsPresent);
    if (sourceFields.some(field => typeof skill.sourceFieldsPresent[field] !== 'boolean')
        || sourceFieldKeys.length !== sourceFields.length
        || sourceFieldKeys.some(field => !sourceFields.includes(field))) {
      fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_SOURCE_FIELDS_INVALID',
        'R244 source-field presence map must contain the seven normalized descriptor fields', { index });
    }
    observedNames.push(skill.name);
  }
  if (observedNames.length !== skillNames.length
      || observedNames.some((name, index) => name !== skillNames[index])) {
    fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_NAME_MISMATCH',
      'R244 source descriptor names must exactly match the runtime inventory sequence');
  }
  if (new Set(observedNames).size !== observedNames.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_OBSERVATION_DUPLICATE',
      'R244 source observation has duplicate skill display names');
  }
  const { inventoryRevision, ...sourceObservationCore } = observation;
  if (typeof inventoryRevision !== 'string' || !/^[0-9a-f]{64}$/i.test(inventoryRevision)
      || sha256Hex(JSON.stringify(sourceObservationCore)) !== inventoryRevision.toLowerCase()) {
    fail('STRATEGY_R244_SKILL_INVENTORY_OBSERVATION_REVISION_INVALID',
      'R244 source observation revision must hash its exact normalized response/descriptor projection');
  }
  return structuredClone(observation);
}

function validateRuntimeSkillInventoryReaderResult(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INVALID',
      'runtimeSkillInventoryProvider must return a synchronous object');
  }
  result = snapshotRuntimeSkillInventoryDataGraph(
    result, 'runtimeSkillInventoryProvider result');
  const expected = ['complete', 'evidence', 'skillNames'];
  const allowed = [...expected, 'sourceObservation'];
  const keys = Object.keys(result);
  const missing = expected.filter(key => !Object.prototype.hasOwnProperty.call(result, key));
  const unknown = keys.filter(key => !allowed.includes(key));
  if (missing.length || unknown.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SCHEMA_INVALID',
      'runtimeSkillInventoryProvider must return complete, evidence and skillNames with only the optional R244 source observation',
      { missingFields: missing, unknownFields: unknown.sort() });
  }
  if (result.complete !== true) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_INCOMPLETE',
      'runtimeSkillInventoryProvider must explicitly return complete:true');
  }
  if (typeof result.evidence !== 'string' || !result.evidence.trim()) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_EVIDENCE_MISSING',
      'runtimeSkillInventoryProvider requires a nonempty source evidence reference');
  }
  if (!Array.isArray(result.skillNames)) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILLS_INVALID',
      'runtimeSkillInventoryProvider.skillNames must be an array');
  }
  const skillNames = result.skillNames.map((name, index) => {
    if (typeof name !== 'string' || !name.trim()) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_SKILL_NAME_INVALID',
        'runtimeSkillInventoryProvider skill names must be nonempty strings', { index });
    }
    return name.trim();
  });
  if (new Set(skillNames).size !== skillNames.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_DUPLICATE_SKILL',
      'runtimeSkillInventoryProvider skill names must be unique');
  }
  return {
    complete: true,
    evidence: result.evidence.trim(),
    skillNames,
    ...(Object.prototype.hasOwnProperty.call(result, 'sourceObservation')
      ? { sourceObservation: validateR244SkillInventorySourceObservation(result.sourceObservation, skillNames) }
      : {})
  };
}

function actorKnownSkillNames(skills) {
  if (!Array.isArray(skills)) throw new TypeError('actorKnownSkills must be an array');
  return skills.map((skill, index) => {
    if (typeof skill === 'string') return skill.trim();
    if (!skill || typeof skill !== 'object' || Array.isArray(skill)) {
      throw new TypeError(`actorKnownSkills[${index}] must be a skill name or object with name`);
    }
    const name = typeof skill.name === 'string' ? skill.name : skill.skillName;
    if (typeof name !== 'string' || !name.trim()) {
      throw new TypeError(`actorKnownSkills[${index}] must be a skill name or object with name`);
    }
    return name.trim();
  });
}

function assertActorKnownSkillsMatchInventory(actorKnownSkills, inventory, actorId) {
  const projectedNames = actorKnownSkillNames(actorKnownSkills);
  if (new Set(projectedNames).size !== projectedNames.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_OBSERVATION_DUPLICATE',
      `actorKnownSkills contains duplicate names for actor ${actorId}`);
  }
  const expected = inventory.skillNames.slice().sort();
  const actual = projectedNames.slice().sort();
  if (expected.length !== actual.length || expected.some((name, index) => name !== actual[index])) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_OBSERVATION_MISMATCH',
      `actorKnownSkills must exactly match the decision-bound runtime skill inventory for actor ${actorId}`,
      { actorId: String(actorId), inventorySkillNames: expected, observationSkillNames: actual });
  }
  return true;
}

function resolveRuntimeSkillInventory(actor, actorId, context, classKitSkillNames, required, inventoryOverride = null) {
  let inventoryInput = inventoryOverride;
  if (inventoryInput == null && context && typeof context === 'object' && !Array.isArray(context)) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(context, 'actorSkillInventory');
    } catch (_) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_REFLECTION_INVALID',
        'context.actorSkillInventory could not be inspected through its own property descriptor',
        { path: 'context.actorSkillInventory' });
    }
    if (descriptor && !Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SOURCE_ACCESSOR_INVALID',
        'context.actorSkillInventory must be an own data property; getters/setters are never invoked',
        { path: 'context.actorSkillInventory' });
    }
    inventoryInput = descriptor ? descriptor.value : null;
  }
  const inventory = inventoryInput == null ? null
    : snapshotRuntimeSkillInventoryDataGraph(inventoryInput, 'actorSkillInventory');
  if (inventory == null) {
    if (required) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_REQUIRED',
        `actor ${actorId} requires a complete decision-bound runtime skill inventory`,
        { actorId: String(actorId), decisionKey: context && context.decisionKey != null ? String(context.decisionKey) : null });
    }
    return {
      skillNames: classKitSkillNames.slice(),
      evidence: null,
      mode: 'legacy_class_kit_fallback'
    };
  }
  if (!inventory || typeof inventory !== 'object' || Array.isArray(inventory)) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_INVALID', 'actorSkillInventory must be an object');
  }
  const requiredFields = ['complete', 'evidence', 'actorId', 'decisionKey', 'skillNames'];
  const allowedFields = [...requiredFields, 'sourceObservation'];
  const unknownFields = Object.keys(inventory).filter(key => !allowedFields.includes(key));
  const missingFields = requiredFields.filter(key => !Object.prototype.hasOwnProperty.call(inventory, key));
  if (unknownFields.length || missingFields.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SCHEMA_INVALID',
      'actorSkillInventory must contain complete, evidence, actorId, decisionKey and skillNames, with only the optional R244 source observation',
      { missingFields, unknownFields: unknownFields.sort() });
  }
  if (inventory.complete !== true) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_INCOMPLETE', 'actorSkillInventory must explicitly declare complete:true');
  }
  if (typeof inventory.evidence !== 'string' || !inventory.evidence.trim()) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_EVIDENCE_MISSING', 'actorSkillInventory requires nonempty source evidence');
  }
  if (String(inventory.actorId) !== String(actorId) || actor == null || String(actor.id) !== String(actorId)) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_ACTOR_MISMATCH',
      'actorSkillInventory actorId must match the current decision actor',
      { expectedActorId: String(actorId), suppliedActorId: inventory.actorId == null ? null : String(inventory.actorId) });
  }
  if (typeof context?.decisionKey !== 'string' || !context.decisionKey.trim()
      || typeof inventory.decisionKey !== 'string' || !inventory.decisionKey.trim()
      || inventory.decisionKey !== context.decisionKey) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_DECISION_MISMATCH',
      'actorSkillInventory decisionKey must exactly match the current provider decisionKey',
      { contextDecisionKey: context?.decisionKey ?? null, inventoryDecisionKey: inventory.decisionKey ?? null });
  }
  if (!Array.isArray(inventory.skillNames)) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SKILLS_INVALID', 'actorSkillInventory.skillNames must be an array');
  }
  const skillNames = inventory.skillNames.map((name, index) => {
    if (typeof name !== 'string' || !name.trim()) {
      fail('STRATEGY_RUNTIME_SKILL_INVENTORY_SKILL_NAME_INVALID',
        `actorSkillInventory.skillNames[${index}] must be a nonempty string`, { index });
    }
    return name.trim();
  });
  if (new Set(skillNames).size !== skillNames.length) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_DUPLICATE_SKILL', 'actorSkillInventory.skillNames must not contain duplicates');
  }
  const classKit = new Set(classKitSkillNames);
  const outsideClassKitSkillNames = skillNames.filter(name => !classKit.has(name));
  // The skill-book class kits are reference data for most class/skill pairs.
  // A normalizer-owned R244 same-response inventory is stronger actor-specific
  // evidence: retain and evaluate known canonical skills even when that
  // reference mapping does not list them. Without the R244 source observation,
  // keep the legacy fail-closed class-kit boundary.
  const sourceObservation = Object.prototype.hasOwnProperty.call(inventory, 'sourceObservation')
    ? validateR244SkillInventorySourceObservation(inventory.sourceObservation, skillNames) : null;
  if (outsideClassKitSkillNames.length && !sourceObservation) {
    fail('STRATEGY_RUNTIME_SKILL_INVENTORY_OUTSIDE_CLASS_KIT',
      `runtime skill inventory contains skills outside ${actor.class}'s reference class kit without a bound R244 source observation: ${outsideClassKitSkillNames.join(', ')}`,
      { actorClass: actor.class, unknownSkills: outsideClassKitSkillNames });
  }
  if (sourceObservation) {
    const root = context.rootConstruction;
    const checks = [
      ['matchId', String(sourceObservation.matchId), String(root?.matchId ?? '')],
      ['turnNo', sourceObservation.turnNo, Number(root?.turnNo)],
      ['lastLogId', sourceObservation.lastLogId, Number(root?.lastLogId)],
      ['actorUnitKey', sourceObservation.actorUnitKey, String(context.gameClientActorBattleKey ?? '')],
      ['actorSide', sourceObservation.actorSide, String(context.gameClientBattleSide ?? '')],
      ['rootActorBattleKey', sourceObservation.actorUnitKey, String(root?.actorBattleKey ?? '')],
      ['rootViewerSide', sourceObservation.actorSide, String(root?.viewerSide ?? '')]
    ];
    const mismatched = checks.filter(([, expected, actual]) => expected !== actual)
      .map(([field]) => field);
    if (mismatched.length) {
      fail('STRATEGY_R244_SKILL_INVENTORY_RESPONSE_BINDING_MISMATCH',
        'R244 source inventory match/turn/log/actor/side must match the exact Native decision root',
        { mismatchedFields: mismatched });
    }

    // Transport captures this R420 binding from the normalized response before
    // invoking the page-owned native-input callback. The callback receives the
    // raw payload and may mutate it in place while preserving its WeakMap object
    // identity. Therefore the later R244 inventory must match the entire
    // pre-callback descriptor sequence, not merely the selected skill or the
    // same-response object token. This rejects silent omission/reordering of
    // unselected skills before an incomplete inventory can be marked complete.
    const suppliedBinding = context.currentViewerSkillDescriptorBinding;
    if (suppliedBinding == null) {
      fail('STRATEGY_R244_SKILL_INVENTORY_DESCRIPTOR_BINDING_MISSING',
        'R244 Native inventory requires the pre-callback current-viewer descriptor binding');
    }
    const descriptorBinding = snapshotRuntimeSkillInventoryDataGraph(
      suppliedBinding, 'context.currentViewerSkillDescriptorBinding');
    if (!descriptorBinding || descriptorBinding.schema
        !== 'veyra.current_viewer_skill_descriptor_binding.r420.v1'
        || !descriptorBinding.identity || typeof descriptorBinding.identity !== 'object'
        || Array.isArray(descriptorBinding.identity)
        || !Array.isArray(descriptorBinding.skills)) {
      fail('STRATEGY_R244_SKILL_INVENTORY_DESCRIPTOR_BINDING_INVALID',
        'pre-callback current-viewer descriptor binding must use the exact R420 schema');
    }
    const bindingIdentity = descriptorBinding.identity;
    const identityMismatches = [
      ['matchId', bindingIdentity.matchId, String(sourceObservation.matchId)],
      ['lastLogId', bindingIdentity.lastLogId, sourceObservation.lastLogId],
      ['turnNo', bindingIdentity.turnNo, sourceObservation.turnNo],
      ['actorBattleKey', bindingIdentity.actorBattleKey, sourceObservation.actorUnitKey],
      ['viewerUserId', bindingIdentity.viewerUserId, String(context.gameClientActorUserId ?? '')],
      ['viewerSide', bindingIdentity.viewerSide, sourceObservation.actorSide],
      ['pageUserId', bindingIdentity.pageUserId, String(context.gameClientPageUserId ?? '')],
      ['pageUserIdType', bindingIdentity.pageUserIdType, typeof context.gameClientPageUserId]
    ].filter(([, expected, actual]) => expected !== actual)
      .map(([field]) => field);
    if (identityMismatches.length) {
      fail('STRATEGY_R244_SKILL_INVENTORY_DESCRIPTOR_BINDING_IDENTITY_MISMATCH',
        'pre-callback R420 inventory binding must match the same R244 viewer/turn identity',
        { mismatchedFields: identityMismatches });
    }

    const bindingRows = descriptorBinding.skills;
    const sourceRows = sourceObservation.skills;
    const descriptorMismatches = [];
    if (bindingRows.length !== sourceRows.length) {
      descriptorMismatches.push('skills.length');
    }
    const comparedLength = Math.min(bindingRows.length, sourceRows.length);
    for (let index = 0; index < comparedLength; index += 1) {
      const bound = bindingRows[index];
      const observed = sourceRows[index];
      if (!bound || typeof bound !== 'object' || Array.isArray(bound)
          || !observed || typeof observed !== 'object' || Array.isArray(observed)) {
        descriptorMismatches.push('skills[' + index + '].record');
        continue;
      }
      for (const field of ['id', 'name', 'targetType', 'tokenCost', 'resourceCost', 'requiresFullResource']) {
        if (bound[field] !== observed[field]) {
          descriptorMismatches.push('skills[' + index + '].' + field);
        }
      }
      if (JSON.stringify(bound.descriptorMetadata) !== JSON.stringify(observed.descriptorMetadata)) {
        descriptorMismatches.push('skills[' + index + '].descriptorMetadata');
      }
    }
    if (descriptorMismatches.length) {
      fail('STRATEGY_R244_SKILL_INVENTORY_DESCRIPTOR_BINDING_MISMATCH',
        'post-callback R244 inventory must exactly match every pre-callback current-viewer skill descriptor',
        { mismatchedFields: descriptorMismatches });
    }
  }
  const inventoryEvidence = {
    complete: true,
    source: inventory.evidence,
    actorId: String(actorId),
    decisionKey: inventory.decisionKey,
    skillNames: skillNames.slice(),
    ...(sourceObservation ? { sourceObservation: structuredClone(sourceObservation) } : {})
  };
  return {
    skillNames,
    outsideClassKitSkillNames,
    evidence: inventoryEvidence,
    sourceObservation: sourceObservation ? structuredClone(sourceObservation) : null,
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
  const projectionFields = [
    'schema', 'completeness', 'descriptorBindingSha256', 'responseIdentitySha256',
    'turnIdentitySha256', 'actorIdentitySha256', 'actorSide', 'actorSideSourcePath',
    'targetSide', 'targetSideSourcePath', 'targetCount', 'unresolvedFields', 'recipients', 'evidence'
  ].sort();
  const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  if (!projection || typeof projection !== 'object' || Array.isArray(projection)
      || Object.keys(projection).sort().join('|') !== projectionFields.join('|')
      || projection.schema !== 'veyra.current_viewer_r244_revive_recipient_projection.r423.v2'
      || !['complete', 'incomplete'].includes(projection.completeness)
      || typeof projection.evidence !== 'string' || !projection.evidence.trim()
      || !isDigest(projection.descriptorBindingSha256)
      || projection.descriptorBindingSha256 !== sha256Hex(skillBook().skills[skill.name])
      || !isDigest(projection.responseIdentitySha256)
      || !isDigest(projection.turnIdentitySha256)
      || !isDigest(projection.actorIdentitySha256)
      || !['ally', 'enemy'].includes(projection.actorSide)
      || projection.actorSideSourcePath !== 'turn.side'
      || projection.targetSide !== projection.actorSide
      || projection.targetSideSourcePath !== 'teams.' + projection.targetSide + '.players_by_num'
      || !Array.isArray(projection.recipients) || projection.recipients.length === 0
      || projection.targetCount !== projection.recipients.length
      || !Array.isArray(projection.unresolvedFields)) {
    invalid();
  }
  const recipientFields = [
    'targetKey', 'hpSourceState', 'aliveSourceState', 'maxHpSourceState',
    'shieldSourceState', 'reviveShieldAmountSourceState', 'reviveShieldTurnsSourceState',
    'targetSide', 'targetSideSourcePath', 'sameSideAsActor'
  ].sort();
  const keys = new Set();
  const unresolved = [];
  const allowedStates = {
    hpSourceState: new Set(['number_zero', 'number_positive']),
    aliveSourceState: new Set(['boolean_true', 'boolean_false', 'number_zero', 'number_one']),
    maxHpSourceState: new Set(['number_positive']),
    shieldSourceState: new Set(['number_zero', 'number_positive'])
  };
  for (const row of projection.recipients) {
    if (!row || typeof row !== 'object' || Array.isArray(row)
        || Object.keys(row).sort().join('|') !== recipientFields.join('|')
        || !isDigest(row.targetKey) || keys.has(row.targetKey)
        || row.targetSide !== projection.actorSide
        || row.targetSideSourcePath !== projection.targetSideSourcePath
        || row.sameSideAsActor !== true) {
      invalid();
    }
    keys.add(row.targetKey);
    for (const [field, allowed] of Object.entries(allowedStates)) {
      if (typeof row[field] !== 'string' || !row[field]) invalid();
      if (!allowed.has(row[field])) unresolved.push(row.targetKey + ':' + field + '=' + row[field]);
    }
    if (typeof row.reviveShieldAmountSourceState !== 'string'
        || !row.reviveShieldAmountSourceState
        || typeof row.reviveShieldTurnsSourceState !== 'string'
        || !row.reviveShieldTurnsSourceState) invalid();
    const defeated = ['boolean_false', 'number_zero'].includes(row.aliveSourceState)
      && row.hpSourceState === 'number_zero';
    if (defeated) {
      for (const field of ['reviveShieldAmountSourceState', 'reviveShieldTurnsSourceState']) {
        if (!['number_zero', 'number_positive'].includes(row[field])) {
          unresolved.push(row.targetKey + ':' + field + '=' + row[field]);
        }
      }
    }
  }
  if (projection.unresolvedFields.includes('currentViewerIdentity:unresolved')) {
    unresolved.push('currentViewerIdentity:unresolved');
  }
  unresolved.sort();
  if (projection.unresolvedFields.some(value => typeof value !== 'string' || !value.trim())
      || new Set(projection.unresolvedFields).size !== projection.unresolvedFields.length
      || projection.unresolvedFields.slice().sort().join('|') !== unresolved.join('|')
      || projection.completeness !== (unresolved.length === 0 ? 'complete' : 'incomplete')) {
    invalid();
  }
  return structuredClone(projection);
}

function createReviveRecipientStateCoverageR489(projection) {
  if (!projection || projection.completeness !== 'complete'
      || !Array.isArray(projection.unresolvedFields) || projection.unresolvedFields.length !== 0
      || !Array.isArray(projection.recipients) || projection.recipients.length === 0
      || !projection.recipients.some(row => row && row.sameSideAsActor === true
        && ['boolean_false', 'number_zero'].includes(row.aliveSourceState)
        && row.hpSourceState === 'number_zero')) return null;
  const rows = projection.recipients.map(recipient => ({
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
  rows.sort((left, right) => left.targetKey.localeCompare(right.targetKey));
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
    targets: rows.map(row => ({ ...row, recipientBindingSha256: recipientSetSha256 }))
  };
}

function reviveRecipientStateDiagnosticFields(projection) {
  if (!projection) return {};
  const coverage = createReviveRecipientStateCoverageR489(projection);
  return {
    reviveRecipientStateProjection: structuredClone(projection),
    ...(coverage ? { reviveRecipientStateCoverage: coverage } : {})
  };
}

function validateUnresolvedTargetSet(targetSet, skillName, skill = null) {
  if (!targetSet || typeof targetSet !== 'object' || Array.isArray(targetSet)
      || !Object.prototype.hasOwnProperty.call(targetSet, 'status')) return null;
  const expected = ['evidence', 'reasonCode', 'status', 'unresolvedInputs'];
  const hasReviveProjection = skillName === 'Revive'
    && Object.prototype.hasOwnProperty.call(targetSet, 'reviveRecipientStateProjection');
  const fields = Object.keys(targetSet).sort();
  const missing = expected.filter(key => !Object.prototype.hasOwnProperty.call(targetSet, key));
  const unknown = fields.filter(key => !expected.includes(key)
    && !(hasReviveProjection && key === 'reviveRecipientStateProjection'));
  if (missing.length || unknown.length || targetSet.status !== 'unresolved'
      || targetSet.reasonCode !== 'target_set_input_unknown'
      || !Array.isArray(targetSet.unresolvedInputs) || targetSet.unresolvedInputs.length === 0
      || targetSet.unresolvedInputs.some(value => typeof value !== 'string' || !value.trim())
      || new Set(targetSet.unresolvedInputs).size !== targetSet.unresolvedInputs.length
      || typeof targetSet.evidence !== 'string' || !targetSet.evidence.trim()) {
    fail('STRATEGY_TARGET_SET_UNRESOLVED_SCHEMA_INVALID',
      `${skillName} unresolved target set must contain exactly status, reasonCode, unresolvedInputs and evidence (plus an optional Revive diagnostic projection)`,
      { missingFields: missing, unknownFields: unknown, status: targetSet.status, reasonCode: targetSet.reasonCode });
  }
  return {
    reasonCode: targetSet.reasonCode,
    unresolvedInputs: targetSet.unresolvedInputs.slice().sort(),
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
  unresolvedAvailabilityPolicy = 'exclude_skill'
} = {}) {
  if (typeof availabilityProvider !== 'function') throw new TypeError('availabilityProvider is required and must return explicit evidence-bearing assessments for all seven eligibility gates');
  if (typeof actionEnvelopeProvider !== 'function') throw new TypeError('actionEnvelopeProvider is required');
  const configuredActionResolvers = composeCaptureBackedActionResolvers(actionResolvers);
  const resolvedActionResolverTables = new WeakSet();
  const resolveActionResolvers = overrides => {
    const resolved = composeCaptureBackedActionResolvers(configuredActionResolvers, overrides);
    resolvedActionResolverTables.add(resolved);
    return resolved;
  };
  if (!catalog || !catalog.kits || !catalog.skills) throw new TypeError('catalog must contain skills and kits');
  // The legal-action catalog is part of the deterministic ruleset. Snapshot it
  // at provider construction so caller mutation cannot change actions halfway
  // through a search/replay.
  const catalogSnapshot = structuredClone(catalog);
  if (typeof rulesetId !== 'string' || !rulesetId.trim()) throw new TypeError('rulesetId must be a nonempty string');
  if (!Number.isInteger(maxActions) || maxActions < 1 || maxActions > 10000) throw new RangeError('maxActions must be in [1,10000]');
  if (typeof requireRuntimeSkillInventory !== 'boolean') throw new TypeError('requireRuntimeSkillInventory must be boolean');
  if (typeof requireDecisionBindingEcho !== 'boolean') throw new TypeError('requireDecisionBindingEcho must be boolean');
  if (!['error', 'exclude_skill'].includes(unresolvedAvailabilityPolicy)) {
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
    if (typeof runtimeSkillInventoryProviderId !== 'string' || !runtimeSkillInventoryProviderId.trim()) {
      throw new TypeError('runtimeSkillInventoryProviderId is required when runtimeSkillInventoryProvider is configured');
    }
    if (typeof runtimeSkillInventoryProviderConfigHash !== 'string'
        || !/^[0-9a-f]{64}$/i.test(runtimeSkillInventoryProviderConfigHash)) {
      throw new TypeError('runtimeSkillInventoryProviderConfigHash must be a 64-character SHA-256 digest');
    }
  } else if (runtimeSkillInventoryProviderId != null || runtimeSkillInventoryProviderConfigHash != null) {
    throw new TypeError('runtime skill inventory provider identity/hash cannot be supplied without the provider');
  }

  let runtimeInventoryInvocation = 0;
  let runtimeProviderCallbackInvocation = 0;

  const legalActionsProvider = function legalActionsProvider(rosterInput, actorId, context = {}, actionResolversOverride = null) {
    const decisionActionResolvers = actionResolversOverride == null
      ? configuredActionResolvers
      : (resolvedActionResolverTables.has(actionResolversOverride)
        ? actionResolversOverride
        : composeCaptureBackedActionResolvers(configuredActionResolvers, actionResolversOverride));
    if (!Array.isArray(rosterInput)) throw new TypeError('roster must be an array');
    const safeRosterInput = snapshotReviveShieldClockBeforeRosterClone(rosterInput);
    const roster = structuredClone(safeRosterInput);
    const byId = unitMap(roster);
    const actor = byId.get(String(actorId));
    if (!actor) throw new RangeError(`actor ${actorId} is not in roster`);
    if (actor.slotVacant === true) {
      fail('STRATEGY_ACTOR_VACANT_SLOT_INVALID', `vacant initiative slot ${actorId} cannot act`, { actorId: String(actorId) });
    }
    if (actor.alive !== true || !(Number(actor.hp) > 0)) throw new RangeError(`actor ${actorId} is not alive`);
    // Research.63/117 establish that Stun is consumed during owner-start after
    // target-owned DOT processing. The catalog must never create actions while
    // that scheduled skip is still pending; it does not consume Stun itself.
    validateActorStunActionBoundary(actor, actorId);
    if (typeof actor.class !== 'string' || !Array.isArray(catalogSnapshot.kits[actor.class])) {
      fail('STRATEGY_CLASS_KIT_MISSING', `no skill kit exists for actor class ${actor.class || '(missing)'}`);
    }

    const classKitSkillNames = catalogSnapshot.kits[actor.class];
    let decisionContext = context;
    let inventoryOverride = null;
    let decisionBinding = null;
    if (runtimeSkillInventoryProvider) {
      if (Object.prototype.hasOwnProperty.call(context, 'runtimeDecisionBinding')) {
        fail('STRATEGY_RUNTIME_DECISION_BINDING_CONTEXT_CONFLICT',
          'runtimeDecisionBinding is engine-owned and must not be supplied by caller context');
      }
      if (Object.prototype.hasOwnProperty.call(context, 'actorSkillInventory')) {
        fail('STRATEGY_RUNTIME_SKILL_INVENTORY_READER_CONTEXT_CONFLICT',
          'do not combine runtimeSkillInventoryProvider with caller-supplied context.actorSkillInventory');
      }
      runtimeInventoryInvocation += 1;
      // Keep the raw response out of context fingerprints and generic clones.
      // The pre-callback inventory sidecar and opaque response token are
      // reattached unchanged, while the raw payload is passed only to the
      // Native reader for a WeakMap identity check (never nested traversal).
      const {
        gameClientState: exactSourceResponsePayload,
        gameClientSourceResponseIdentity: exactSourceResponseIdentity,
        gameClientSkillInventoryObservation: exactSourceSkillInventoryObservation,
        ...cloneableRuntimeInventoryContext
      } = context;
      const decisionStateContext = cloneRuntimeDecisionContext(context);
      const decisionStateSha256 = hashRuntimeDecisionState(roster, actorId, decisionStateContext);
      const decisionKey = `${rulesetId}:decision:${runtimeInventoryInvocation}:${String(actorId)}:${decisionStateSha256.slice(0, 24)}`;
      const runtimeInventoryContext = cloneRuntimeDecisionContext(context);
      if (Object.prototype.hasOwnProperty.call(context, 'gameClientState')) {
        runtimeInventoryContext.gameClientState = exactSourceResponsePayload;
      }
      const readerResult = runtimeSkillInventoryProvider({
        roster: structuredClone(roster),
        actor: structuredClone(actor),
        actorId: String(actorId),
        context: runtimeInventoryContext,
        decisionKey,
        decisionStateSha256
      });
      const normalizedReaderResult = validateRuntimeSkillInventoryReaderResult(readerResult);
      inventoryOverride = {
        ...normalizedReaderResult,
        actorId: String(actorId),
        decisionKey
      };
      decisionBinding = {
        decisionKey,
        decisionStateSha256,
        invocation: runtimeInventoryInvocation,
        providerId: runtimeSkillInventoryProviderId,
        providerConfigSha256: runtimeSkillInventoryProviderConfigHash.toLowerCase()
      };
      // Every action-source callback receives the same engine-created binding.
      // In strict mode it must echo that binding in its result, preventing a
      // stale cached response from silently crossing decision/branch boundaries.
      decisionContext = {
        ...cloneRuntimeDecisionContext(context),
        decisionKey,
        runtimeDecisionBinding: structuredClone(decisionBinding)
      };
    }
    const runtimeInventory = resolveRuntimeSkillInventory(
      actor, actorId, decisionContext, classKitSkillNames, requireRuntimeSkillInventory, inventoryOverride
    );
    if (decisionBinding) runtimeInventory.sourceBinding = structuredClone(decisionBinding);
    const legal = [];
    const skillNames = runtimeInventory.skillNames;
    // Preserve why every class-kit skill entered or did not enter the native
    // legal set. The paired counterfactual adapter consumes this report; it
    // must never infer an exclusion from a missing action alone.
    const skillDispositionByName = new Map();
    for (const skillName of classKitSkillNames) {
      if (!skillNames.includes(skillName)) {
        const row = catalogSnapshot.skills[skillName];
        skillDispositionByName.set(skillName, {
          skillName,
          kind: row?.kind || 'unknown',
          status: 'excluded',
          reasonCode: 'not_in_runtime_skill_inventory',
          reason: 'skill is absent from the complete decision-bound runtime inventory',
          evidence: {
            source: 'runtime_skill_inventory',
            inventoryMode: runtimeInventory.mode,
            inventoryEvidence: runtimeInventory.evidence ? structuredClone(runtimeInventory.evidence) : null,
            decisionBinding: decisionBinding ? structuredClone(decisionBinding) : null
          }
        });
      }
    }
    if (new Set(skillNames).size !== skillNames.length) {
      fail('STRATEGY_SKILL_CATALOG_DUPLICATE_KIT_ENTRY', `class kit ${actor.class} contains duplicate skill entries`);
    }
    for (const skillName of skillNames) {
      const row = catalogSnapshot.skills[skillName];
      if (!row || !['atk', 'heal', 'revive', 'support'].includes(row.kind)) {
        if (runtimeInventory.sourceObservation
            && runtimeInventory.outsideClassKitSkillNames.includes(skillName)) {
          skillDispositionByName.set(skillName, {
            skillName,
            kind: row?.kind || 'unknown',
            status: 'unresolved',
            reasonCode: 'runtime_skill_not_in_native_catalog',
            reason: 'the same-response viewer inventory contains this skill, but the maintained Native catalog has no supported canonical action definition',
            evidence: {
              source: 'r244_current_viewer_skill_inventory',
              inventoryEvidence: structuredClone(runtimeInventory.evidence),
              referenceClassKitContainsSkill: false,
              policy: 'preserve_observed_skill_without_emitting_a_native_candidate'
            },
            legalActionCount: 0,
            targetCandidateCountKnown: false
          });
          continue;
        }
        fail('STRATEGY_SKILL_CATALOG_INVALID', `class kit references unknown/unsupported skill ${skillName}`);
      }
      let skill;
      try {
        skill = getSkill(skillName);
      } catch (cause) {
        fail('STRATEGY_SKILL_CATALOG_CANONICAL_SKILL_MISSING', `catalog skill ${skillName} has no canonical skill definition`, {
          cause: cause && cause.message ? cause.message : String(cause)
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
        skillDispositionByName.set(skillName, {
          skillName, kind: skill.kind, status: 'excluded',
          reasonCode: 'token_affordability_blocked',
          reason: `actor has ${tokenReadiness.currentTokens} tokens; ${skillName} requires ${tokenReadiness.requiredTokens}`,
          evidence: { tokenReadiness: structuredClone(tokenReadiness) },
          ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
            availability: null, target: null, actionEnvelopes: []
          } } : {})
        });
        continue;
      }

      const currentViewerSkillDescriptor = currentViewerSkillDescriptorMetadataR422.resolveCurrentViewerSkillDescriptorBinding(
        decisionContext, actorId, skillName
      );
      const availabilityRequest = {
        roster: structuredClone(roster), actor: structuredClone(actor), skill: structuredClone(skill),
        currentViewerSkillDescriptor: currentViewerSkillDescriptor ? structuredClone(currentViewerSkillDescriptor) : null
      };
      const availabilityCallbackBinding = requireDecisionBindingEcho
        ? buildProviderCallbackBinding(decisionBinding, 'availabilityProvider', availabilityRequest,
          ++runtimeProviderCallbackInvocation)
        : null;
      const availabilityResult = availabilityProvider({
        ...availabilityRequest,
        context: availabilityCallbackBinding
          ? providerCallbackContext(decisionContext, availabilityCallbackBinding)
          : cloneRuntimeDecisionContext(decisionContext)
      });
      if (requireDecisionBindingEcho) {
        assertDecisionBindingEcho(availabilityResult, availabilityCallbackBinding, 'availabilityProvider', actorId, skillName);
      }
      const availability = validateStatus(
        requireDecisionBindingEcho ? withoutDecisionBinding(availabilityResult) : availabilityResult,
        skill, actorId, actor, decisionContext, roster, unresolvedAvailabilityPolicy
      );
      if (availability.status === 'unknown') {
        const unresolvedGates = availability.unresolvedGates.slice();
        skillDispositionByName.set(skillName, {
          skillName, kind: skill.kind, status: 'unresolved',
          reasonCode: 'unknown_availability_gate',
          reason: `one or more eligibility gates for ${skillName} cannot be established from this decision state`,
          unresolvedGates,
          evidence: {
            availabilityEvidence: availability.evidence,
            gates: structuredClone(availability.gates),
            unresolvedGateDetails: unresolvedGates.map(gateName => ({
              gateName, reason: availability.gates[gateName].reason, evidence: availability.gates[gateName].evidence
            })),
            policy: 'exclude_this_skill_keep_other_independently_validated_actions'
          },
          ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
            availability: structuredClone(availabilityCallbackBinding), target: null, actionEnvelopes: []
          } } : {})
        });
        continue;
      }
      if (availability.status === 'unavailable') {
        const blockedGates = Object.entries(availability.gates)
          .filter(([, gate]) => gate.status === 'blocked')
          .map(([gateName, gate]) => ({ gateName, reason: gate.reason, evidence: gate.evidence }));
        skillDispositionByName.set(skillName, {
          skillName, kind: skill.kind, status: 'excluded',
          reasonCode: 'availability_gate_blocked',
          reason: `one or more explicit availability gates block ${skillName}`,
          evidence: {
            availabilityEvidence: availability.evidence,
            gates: structuredClone(availability.gates),
            blockedGates
          },
          ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
            availability: structuredClone(availabilityCallbackBinding), target: null, actionEnvelopes: []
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
          roster: structuredClone(roster), actor: structuredClone(actor), skill: structuredClone(skill)
        };
        targetCallbackBinding = requireDecisionBindingEcho
          ? buildProviderCallbackBinding(decisionBinding, 'targetProvider', targetRequest,
            ++runtimeProviderCallbackInvocation)
          : null;
        targetSet = targetProvider({
          ...targetRequest,
          context: targetCallbackBinding
            ? providerCallbackContext(decisionContext, targetCallbackBinding)
            : cloneRuntimeDecisionContext(decisionContext)
        });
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
            || typeof targetSet.evidence !== 'string' || !targetSet.evidence.trim()
            || !Array.isArray(targetSet.targets)) {
          fail('STRATEGY_TARGET_SET_INCOMPLETE', 'Revive targetProvider must return { complete:true, evidence, targets:[], coverage }');
        }
        const unknownTargetSetFields = Object.keys(targetSet)
          .filter(key => !['complete', 'evidence', 'targets', 'coverage', 'reviveRecipientStateProjection'].includes(key));
        if (unknownTargetSetFields.length) {
          fail('STRATEGY_TARGET_SET_FIELDS_INVALID', 'Revive targetProvider returned unsupported target-set fields',
            { fields: unknownTargetSetFields.sort() });
        }
        reviveRecipientStateProjection = Object.prototype.hasOwnProperty.call(targetSet, 'reviveRecipientStateProjection')
          ? validateReviveRecipientStateProjection(targetSet.reviveRecipientStateProjection, skill)
          : null;
      };
      if (skillName === 'Sanctified Breach') {
        const hasCurrentViewerR244Binding = Boolean(decisionContext
          && decisionContext.gameClientSkillInventoryObservation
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
            roster: structuredClone(roster), actor: structuredClone(actor), skill: structuredClone(skill)
          };
          targetCallbackBinding = requireDecisionBindingEcho
            ? buildProviderCallbackBinding(decisionBinding, 'targetProvider', targetRequest,
              ++runtimeProviderCallbackInvocation)
            : null;
          targetSet = targetProvider({
            ...targetRequest,
            context: targetCallbackBinding
              ? providerCallbackContext(decisionContext, targetCallbackBinding)
              : cloneRuntimeDecisionContext(decisionContext)
          });
          if (requireDecisionBindingEcho) {
            assertDecisionBindingEcho(targetSet, targetCallbackBinding, 'targetProvider', actorId, skillName);
            targetSet = withoutDecisionBinding(targetSet);
          }
          const unresolvedTargetSet = validateUnresolvedTargetSet(targetSet, skillName);
          if (unresolvedTargetSet) {
            skillDispositionByName.set(skillName, {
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
                availability: structuredClone(availabilityCallbackBinding),
                target: targetCallbackBinding ? structuredClone(targetCallbackBinding) : null,
                actionEnvelopes: []
              } } : {})
            });
            continue;
          }
          if (!targetSet || typeof targetSet !== 'object' || targetSet.complete !== true
              || typeof targetSet.evidence !== 'string' || !targetSet.evidence.trim()
              || !Array.isArray(targetSet.targets)) {
            fail('STRATEGY_TARGET_SET_INCOMPLETE',
              'current-viewer Sanctified Breach targetProvider must return { complete:true, evidence, targets:[], coverage }');
          }
          const unknownTargetSetFields = Object.keys(targetSet)
            .filter(key => !['complete', 'evidence', 'targets', 'coverage'].includes(key));
          if (unknownTargetSetFields.length) {
            fail('STRATEGY_TARGET_SET_FIELDS_INVALID',
              'current-viewer Sanctified Breach targetProvider returned unsupported target-set fields',
              { fields: unknownTargetSetFields.sort() });
          }
        } else {
          // This local recipient set is retained for the offline/simulator
          // contract only. It must not stand in for live R244 target evidence.
          const recipients = roster.filter(unit => String(unit.side) === String(actor.side)
            && unit.alive === true && Number(unit.hp) > 0);
          if (!recipients.length || recipients.length > 5) {
            skillDispositionByName.set(skillName, {
              skillName, kind: skill.kind, status: 'excluded',
              reasonCode: 'support_recipient_count_out_of_scope',
              reason: 'Sanctified Breach requires one to five living same-side recipients',
              evidence: { recipientIds: recipients.map(unit => String(unit.id)), count: recipients.length },
              ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
                availability: structuredClone(availabilityCallbackBinding), target: null, actionEnvelopes: []
              } } : {})
            });
            continue;
          }
          if (recipients.some(unit => Number(unit.partyArmorPenTurns) > 0)) {
            skillDispositionByName.set(skillName, {
              skillName, kind: skill.kind, status: 'excluded',
              reasonCode: 'support_recipient_refresh_unresolved',
              reason: 'Sanctified Breach recipient refresh/stacking is outside the native catalog contract',
              evidence: { recipientIds: recipients.filter(unit => Number(unit.partyArmorPenTurns) > 0).map(unit => String(unit.id)) },
              ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
                availability: structuredClone(availabilityCallbackBinding), target: null, actionEnvelopes: []
              } } : {})
            });
            continue;
          }
          const targetEvidence = 'captured party support action: targets living same-side recipients; native resolver enforces this recipient set';
          const eligibleUnitIds = recipients.map(unit => String(unit.id));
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
        const sameSideRoster = roster.filter(unit => String(unit.side) === String(actor.side)
          && unit.slotVacant !== true);
        // The R244 current-viewer path is invoked before local Revive preflight
        // so a malformed recipient still yields a source-only incomplete
        // diagnostic. Its candidate set is never used on either early return.
        const hasCurrentViewerR244Binding = decisionContext
          && decisionContext.gameClientSkillInventoryObservation
          && decisionContext.gameClientNativeIdToBattleKey
          && decisionContext.currentViewerSkillDescriptorBinding;
        if (hasCurrentViewerR244Binding) invokeReviveTargetProvider();
        const invalidLifeState = sameSideRoster.filter(unit => typeof unit.alive !== 'boolean'
          || typeof unit.hp !== 'number' || !Number.isFinite(unit.hp) || unit.hp < 0
          || unit.alive !== (unit.hp > 0));
        if (invalidLifeState.length) {
          skillDispositionByName.set(skillName, {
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
              availability: structuredClone(availabilityCallbackBinding),
              target: targetCallbackBinding ? structuredClone(targetCallbackBinding) : null,
              actionEnvelopes: []
            } } : {})
          });
          continue;
        }
        const deadAllies = sameSideRoster.filter(unit => unit.alive === false && unit.hp === 0);
        const validReviveMaxHpWireType = unit => sourceNumericStateAllows(
          unit, 'hp_max', ['number_positive']);
        const validReviveShieldWireType = unit => sourceNumericStateAllows(
          unit, 'shield', ['number_zero', 'number_positive']);
        reviveShieldClockStates = new Map(deadAllies.map(unit => [
          unit, inspectOptionalReviveShieldTurns(unit)
        ]));
        const invalidDeadTargetState = deadAllies.filter(unit => typeof unit.maxHP !== 'number'
          || !Number.isFinite(unit.maxHP) || unit.maxHP <= 0
          || !validReviveMaxHpWireType(unit)
          || typeof unit.shield !== 'number' || !Number.isFinite(unit.shield) || unit.shield < 0
          || !validReviveShieldWireType(unit)
          || (unit.reviveShieldAmount != null && (typeof unit.reviveShieldAmount !== 'number'
            || !Number.isFinite(unit.reviveShieldAmount) || unit.reviveShieldAmount < 0))
          || reviveShieldClockStates.get(unit).status === 'invalid');
        if (invalidDeadTargetState.length) {
          const unresolvedInputs = [
            ...(deadAllies.some(unit => typeof unit.maxHP !== 'number' || !Number.isFinite(unit.maxHP) || unit.maxHP <= 0
              || !validReviveMaxHpWireType(unit))
              ? ['sameSideRoster.maxHP'] : []),
            ...(deadAllies.some(unit => typeof unit.shield !== 'number' || !Number.isFinite(unit.shield) || unit.shield < 0
              || !validReviveShieldWireType(unit))
              ? ['sameSideRoster.shield'] : []),
            ...(deadAllies.some(unit => unit.reviveShieldAmount != null
              && (typeof unit.reviveShieldAmount !== 'number' || !Number.isFinite(unit.reviveShieldAmount) || unit.reviveShieldAmount < 0))
              ? ['sameSideRoster.reviveShieldAmount'] : []),
            ...(deadAllies.some(unit => reviveShieldClockStates.get(unit).status === 'invalid')
              ? ['sameSideRoster.reviveShieldTurns'] : [])
          ];
          skillDispositionByName.set(skillName, {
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
              availability: structuredClone(availabilityCallbackBinding),
              target: targetCallbackBinding ? structuredClone(targetCallbackBinding) : null,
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
          skillDispositionByName.set(skillName, {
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
              availability: structuredClone(availabilityCallbackBinding),
              target: targetCallbackBinding ? structuredClone(targetCallbackBinding) : null,
              actionEnvelopes: []
            } } : {})
          });
          continue;
        }
        if (!targetSet || typeof targetSet !== 'object' || targetSet.complete !== true
            || typeof targetSet.evidence !== 'string' || !targetSet.evidence.trim()
            || !Array.isArray(targetSet.targets)) {
          fail('STRATEGY_TARGET_SET_INCOMPLETE', 'Revive targetProvider must return { complete:true, evidence, targets:[], coverage }');
        }
        const unknownTargetSetFields = Object.keys(targetSet)
          .filter(key => !['complete', 'evidence', 'targets', 'coverage', 'reviveRecipientStateProjection'].includes(key));
        if (unknownTargetSetFields.length) {
          fail('STRATEGY_TARGET_SET_FIELDS_INVALID', 'Revive targetProvider returned unsupported target-set fields',
            { fields: unknownTargetSetFields.sort() });
        }
      } else {
        if (typeof targetProvider !== 'function') {
          fail('STRATEGY_TARGET_PROVIDER_MISSING', `targetProvider is required for ${skillName}`);
        }
        const targetRequest = {
          roster: structuredClone(roster), actor: structuredClone(actor), skill: structuredClone(skill)
        };
        targetCallbackBinding = requireDecisionBindingEcho
          ? buildProviderCallbackBinding(decisionBinding, 'targetProvider', targetRequest,
            ++runtimeProviderCallbackInvocation)
          : null;
        targetSet = targetProvider({
          ...targetRequest,
          context: targetCallbackBinding
            ? providerCallbackContext(decisionContext, targetCallbackBinding)
            : cloneRuntimeDecisionContext(decisionContext)
        });
        if (requireDecisionBindingEcho) {
          assertDecisionBindingEcho(targetSet, targetCallbackBinding, 'targetProvider', actorId, skillName);
          targetSet = withoutDecisionBinding(targetSet);
        }
        const unresolvedTargetSet = validateUnresolvedTargetSet(targetSet, skillName);
        if (unresolvedTargetSet) {
          skillDispositionByName.set(skillName, {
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
              availability: structuredClone(availabilityCallbackBinding),
              target: targetCallbackBinding ? structuredClone(targetCallbackBinding) : null,
              actionEnvelopes: []
            } } : {})
          });
          continue;
        }
        if (!targetSet || typeof targetSet !== 'object' || targetSet.complete !== true
            || typeof targetSet.evidence !== 'string' || !targetSet.evidence.trim()
            || !Array.isArray(targetSet.targets)) {
          fail('STRATEGY_TARGET_SET_INCOMPLETE', `${skillName} targetProvider must return { complete:true, evidence, targets:[], coverage }`);
        }
        const unknownTargetSetFields = Object.keys(targetSet).filter(key => !['complete', 'evidence', 'targets', 'coverage'].includes(key));
        if (unknownTargetSetFields.length) {
          fail('STRATEGY_TARGET_SET_FIELDS_INVALID', `${skillName} targetProvider returned unsupported target-set fields`,
            { fields: unknownTargetSetFields.sort() });
        }
      }

      const validatedSpecs = targetSet.targets.map(rawSpec => validateTargetSpec(rawSpec, skill, actor, byId, targetSet.evidence));
      const targetCoverage = validateTargetCoverage(targetSet, validatedSpecs, skill, roster, actor);
      if (skill.kind === 'revive') {
        const shieldRejections = validatedSpecs.map(spec => byId.get(spec.targetId))
          .filter(target => {
            const clock = reviveShieldClockStates.get(target);
            return Number(target.shield) > 0
              || Number(target.reviveShieldAmount) > 0
              || (clock?.status === 'valid' && clock.value > 0);
          })
          .map(target => {
            const clock = reviveShieldClockStates.get(target);
            return {
              targetId: String(target.id),
              shield: Number(target.shield),
              reviveShieldAmount: Number(target.reviveShieldAmount || 0),
              reviveShieldClockState: clock?.status === 'valid'
                ? (clock.value > 0 ? 'active' : 'zero')
                : 'unobserved',
              reasonCode: 'revive_target_existing_shield_unresolved',
              evidence: 'target is an exhaustively enumerated defeated same-side Revive candidate, but existing aggregate/Revive shield state or an active prior recipient-owner-turn Revive clock prevents proving a safe regrant'
            };
          });
        if (shieldRejections.length) {
          const unresolvedTargetIds = shieldRejections.map(row => row.targetId).sort();
          skillDispositionByName.set(skillName, {
            skillName, kind: skill.kind, status: 'unresolved',
            reasonCode: 'revive_target_shield_state_unknown',
            reason: 'Revive candidate enumeration is complete, but one or more eligible defeated recipients retain shield state or an active prior Revive clock whose regrant behavior is unresolved; quarantine this native action while preserving independent sibling actions',
            legalActionCount: 0,
            targetCandidateCount: validatedSpecs.length,
            unresolvedTargetIds,
            shieldRejections,
            targetCoverage: structuredClone(targetCoverage),
            ...reviveRecipientStateDiagnosticFields(reviveRecipientStateProjection),
            evidence: {
              targetSetEvidence: targetSet.evidence,
              policy: 'quarantine_revive_action_only_keep_other_independently_validated_actions',
              unresolvedRule: 'existing aggregate shield, positive Revive shield amount, or active recipient-owner-turn Revive clock is present on an enumerated defeated same-side target; no layer or clock is cleared or refreshed here'
            },
            ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
              availability: structuredClone(availabilityCallbackBinding),
              target: targetCallbackBinding ? structuredClone(targetCallbackBinding) : null,
              actionEnvelopes: []
            } } : {})
          });
          continue;
        }
      }
      const targetSignatures = new Set();
      const actionStartIndex = legal.length;
      const envelopeRejections = [];
      const envelopeCallbackBindings = [];
      let unresolvedActionEnvelope = false;
      let healOutcomeState = null;
      for (const spec of validatedSpecs) {
        const targetSignature = JSON.stringify([spec.targetId, spec.targetIds, spec.targetCount ?? null,
          skillName === 'Aegis Intervention' ? spec.targetMetadata?.aegisRecipientIds || null : null]);
        if (targetSignatures.has(targetSignature)) {
          fail('STRATEGY_TARGET_SET_DUPLICATE', `${skillName} target provider returned a duplicate target candidate`);
        }
        targetSignatures.add(targetSignature);
        const target = spec.targetId == null ? null : byId.get(spec.targetId);
        const envelopeRequest = {
          roster: structuredClone(roster), actor: structuredClone(actor), skill: structuredClone(skill),
          target: target ? structuredClone(target) : null,
          targetSpec: structuredClone(spec),
          currentViewerSkillDescriptor: currentViewerSkillDescriptor ? structuredClone(currentViewerSkillDescriptor) : null
        };
        const envelopeCallbackBinding = requireDecisionBindingEcho
          ? buildProviderCallbackBinding(decisionBinding, 'actionEnvelopeProvider', envelopeRequest,
            ++runtimeProviderCallbackInvocation)
          : null;
        const envelopeResult = actionEnvelopeProvider({
          ...envelopeRequest,
          context: envelopeCallbackBinding
            ? providerCallbackContext(decisionContext, envelopeCallbackBinding)
            : cloneRuntimeDecisionContext(decisionContext)
        });
        if (requireDecisionBindingEcho) {
          assertDecisionBindingEcho(envelopeResult, envelopeCallbackBinding, 'actionEnvelopeProvider', actorId, skillName);
          envelopeCallbackBindings.push({
            targetId: spec.targetId == null ? null : String(spec.targetId),
            targetIds: spec.targetIds.map(String),
            targetCount: spec.targetCount ?? null,
            binding: structuredClone(envelopeCallbackBinding)
          });
        }
        const envelope = requireDecisionBindingEcho ? withoutDecisionBinding(envelopeResult) : envelopeResult;
        if (envelope && typeof envelope === 'object' && !Array.isArray(envelope)
            && Object.prototype.hasOwnProperty.call(envelope, 'status')) {
          const expectedFields = ['evidence', 'reasonCode', 'status', 'unresolvedInputs'];
          const fields = Object.keys(envelope).sort();
          const missing = expectedFields.filter(key => !Object.prototype.hasOwnProperty.call(envelope, key));
          const unknown = fields.filter(key => !expectedFields.includes(key));
          if (missing.length || unknown.length || envelope.status !== 'unresolved'
              || envelope.reasonCode !== 'action_envelope_input_unknown'
              || !Array.isArray(envelope.unresolvedInputs) || envelope.unresolvedInputs.length === 0
              || envelope.unresolvedInputs.some(value => typeof value !== 'string' || !value.trim())
              || new Set(envelope.unresolvedInputs).size !== envelope.unresolvedInputs.length
              || typeof envelope.evidence !== 'string' || !envelope.evidence.trim()) {
            fail('STRATEGY_ACTION_ENVELOPE_UNRESOLVED_SCHEMA_INVALID',
              `${skillName} unresolved action envelope must contain exactly status, reasonCode, unresolvedInputs and evidence`,
              { missingFields: missing, unknownFields: unknown, status: envelope.status, reasonCode: envelope.reasonCode });
          }
          envelopeRejections.push({
            targetId: spec.targetId == null ? null : String(spec.targetId),
            targetIds: spec.targetIds.map(String),
            targetCount: spec.targetCount ?? null,
            reasonCode: 'action_envelope_input_unknown',
            unresolvedInputs: envelope.unresolvedInputs.slice().sort(),
            evidence: envelope.evidence,
            ...(requireDecisionBindingEcho ? { providerCallbackBinding: structuredClone(envelopeCallbackBinding) } : {})
          });
          unresolvedActionEnvelope = true;
          break;
        }
        const envelopeCheck = validateEnvelope(envelope, skill, actor, decisionActionResolvers, roster);
        if (skillName === 'Aegis Intervention') {
          const specRecipients = (spec.targetMetadata?.aegisRecipientIds || []).map(String).sort();
          const envelopeRecipients = envelope.riderOutcomes?.aegisProtection?.recipientIds;
          if (!Array.isArray(envelopeRecipients)
              || envelopeRecipients.map(String).sort().join('|') !== specRecipients.join('|')) {
            fail('STRATEGY_AEGIS_ENVELOPE_RECIPIENT_MISMATCH',
              'Aegis action envelope recipients must exactly match the enumerated target-spec recipient alternative', {
                targetId: spec.targetId, specRecipients,
                envelopeRecipients: Array.isArray(envelopeRecipients) ? envelopeRecipients.map(String).sort() : null
              });
          }
        }
        if (!envelopeCheck.affordable) {
          envelopeRejections.push({
            targetId: spec.targetId == null ? null : String(spec.targetId),
            targetIds: spec.targetIds.map(String),
            targetCount: spec.targetCount ?? null,
            reasonCode: 'action_envelope_unaffordable',
            tokenCost: envelope.tokenTransition?.cost ?? null,
            actorTokens: actor.tokens,
            evidence: envelope.evidence?.tokenTransition || 'validated native action envelope affordability',
            ...(requireDecisionBindingEcho ? { providerCallbackBinding: structuredClone(envelopeCallbackBinding) } : {})
          });
          continue;
        }

        const envelopeEvidenceSnapshot = snapshotActionEnvelopeEvidence(envelope);
        if (skillName === 'Heal') {
          const unresolvedInputs = [];
          if (!(typeof envelope.healMultiplier === 'number' && Number.isFinite(envelope.healMultiplier)
              && envelope.healMultiplier > 0)) unresolvedInputs.push('healMultiplier');
          if (envelope.healMultiplierComplete !== true) unresolvedInputs.push('healMultiplierComplete');
          if (envelope.healMultiplierStage !== 'pre_poison') unresolvedInputs.push('healMultiplierStage');
          if (envelopeEvidenceSnapshot.healMultiplierStatus !== 'valid') {
            unresolvedInputs.push('healMultiplierSourceEvidence');
          }

          if (envelope.outcomeStatus === 'unresolved') {
            const outcomeInputs = envelope.outcomeUnresolvedInputs;
            const allowedOutcomeInputs = new Set([
              'eventTimeHealMultiplier',
              'healMultiplierCompleteness',
              'healMultiplierSourceEvidence',
              'healMultiplierStagePrePoison'
            ]);
            if (envelope.outcomeReasonCode !== 'heal_multiplier_incomplete'
                || !Array.isArray(outcomeInputs) || outcomeInputs.length === 0
                || outcomeInputs.some(value => typeof value !== 'string' || !allowedOutcomeInputs.has(value))
                || new Set(outcomeInputs).size !== outcomeInputs.length
                || typeof envelope.outcomeEvidence !== 'string' || !envelope.outcomeEvidence.trim()
                || unresolvedInputs.length === 0) {
              fail('STRATEGY_HEAL_OUTCOME_UNRESOLVED_SCHEMA_INVALID',
                'Heal outcome-unresolved metadata must identify the exact missing pre-Poison multiplier inputs');
            }
            const normalizedInputs = outcomeInputs.slice().sort();
            const outcomeRecord = {
              status: 'unresolved',
              reasonCode: 'heal_multiplier_incomplete',
              unresolvedInputs: normalizedInputs,
              evidence: envelope.outcomeEvidence
            };
            if (healOutcomeState && JSON.stringify(healOutcomeState) !== JSON.stringify(outcomeRecord)) {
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
            if (healOutcomeState && JSON.stringify(healOutcomeState) !== JSON.stringify(completeOutcomeState)) {
              fail('STRATEGY_HEAL_OUTCOME_SCOPE_INCONSISTENT',
                'every target in one Heal action set must carry the same actor-bound outcome completeness state');
            }
            healOutcomeState = completeOutcomeState;
            if (unresolvedInputs.length) {
              const rejection = {
                targetId: spec.targetId == null ? null : String(spec.targetId),
                targetIds: spec.targetIds.map(String),
                targetCount: spec.targetCount ?? null,
                reasonCode: 'heal_multiplier_incomplete',
                unresolvedInputs,
                evidence: envelopeEvidenceSnapshot.healMultiplierStatus === 'valid'
                  ? envelopeEvidenceSnapshot.healMultiplier
                  : 'actionEnvelopeProvider did not supply the complete event-time state-derived pre_poison Heal multiplier'
              };
              envelopeRejections.push(rejection);
              unresolvedActionEnvelope = true;
              // Legacy/custom envelope providers that do not separate outcome
              // and legality retain the former fail-closed behavior.
              break;
            }
          }
        }
        if (skillName === 'Sanctified Breach') {
          if (envelope.expiryClock !== 'recipient_owner_turn') {
            fail('STRATEGY_SANCTIFIED_BREACH_EXPIRY_CLOCK_UNDECLARED', 'Sanctified Breach requires recipient_owner_turn expiryClock');
          }
          if (envelope.tokenTransition.cost !== 3) {
            fail('STRATEGY_SANCTIFIED_BREACH_TOKEN_COST_MISMATCH', 'Sanctified Breach requires captured token cost 3');
          }
        }

        const reserved = new Set(['actorId', 'targetId', 'targetIds', 'skill', 'targetCount', 'turnBonus', 'resourceTransition', 'tokenTransition', 'procConfig', 'evidence']);
        const extra = {};
        for (const [key, value] of Object.entries(envelope)) if (!reserved.has(key)) extra[key] = structuredClone(value);
        extra.evidence = envelopeEvidenceSnapshot.value;
        const action = {
          ...extra,
          actorId: actor.id,
          targetId: spec.targetId,
          targetIds: skillName === 'Sanctified Breach' ? [] : spec.targetIds,
          targetCount: spec.targetCount,
          skill,
          ...(currentViewerSkillDescriptor ? { currentViewerSkillDescriptor: structuredClone(currentViewerSkillDescriptor) } : {}),
          turnBonus: envelope.turnBonus,
          resourceTransition: structuredClone(envelope.resourceTransition),
          tokenTransition: structuredClone(envelope.tokenTransition),
          procConfig: structuredClone(envelope.procConfig || []),
          ...(skill.kind === 'atk' ? { procCatalogComplete: true } : {}),
          legalityEvidence: {
            rulesetId,
            availability: availability.evidence,
            availabilityGates: structuredClone(availability.gates),
            targets: spec.targetEvidence,
            targetCoverage: structuredClone(targetCoverage),
            turnBonus: envelopeEvidenceSnapshot.value.turnBonus,
            resourceTransition: envelopeEvidenceSnapshot.value.resourceTransition,
            tokenTransition: envelopeEvidenceSnapshot.value.tokenTransition,
            catalogSkill: 'data/skill_book.json',
            ...(currentViewerSkillDescriptor ? { currentViewerSkillDescriptor: {
              source: currentViewerSkillDescriptor.source, identity: structuredClone(currentViewerSkillDescriptor.identity),
              descriptorSchema: currentViewerSkillDescriptor.descriptor.descriptorMetadata.descriptorSchema,
              sourceFieldsPresent: currentViewerSkillDescriptor.descriptor.descriptorMetadata.sourceFieldsPresent
            } } : {}),
            tokenCost: { source: 'data/skill_book.json', authority: 'canonical_fixed_game_rule',
              historicalCaptureDiagnostics: skill.costEvidence ? { observations: skill.costEvidence.observations ?? null, baseCost: skill.costEvidence.baseCost ?? null, effectiveCost: skill.costEvidence.effectiveCost ?? null } : null,
              readiness: structuredClone(tokenReadiness) },
            ...(healOutcomeState?.status === 'unresolved' ? { outcome: structuredClone(healOutcomeState) } : {}),
            ...(runtimeInventory.evidence ? { runtimeSkillInventory: structuredClone(runtimeInventory.evidence) } : {}),
            ...(runtimeInventory.sourceBinding ? {
              runtimeSkillInventoryDecisionBinding: structuredClone(runtimeInventory.sourceBinding)
            } : {}),
            ...(decisionBinding ? {
              runtimeDecisionBinding: structuredClone(decisionBinding),
              providerCallbackBindingEchoRequired: requireDecisionBindingEcho,
              ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
                availability: structuredClone(availabilityCallbackBinding),
                target: structuredClone(targetCallbackBinding),
                actionEnvelope: structuredClone(envelopeCallbackBinding)
              } } : {})
            } : {})
          }
        };
        if (legal.length >= maxActions) fail('STRATEGY_LEGAL_ACTION_LIMIT', `legal action count exceeds configured limit ${maxActions}`);
        legal.push(action);
      }
      if (unresolvedActionEnvelope) {
        // A previously emitted Heal candidate may have had a complete envelope,
        // but the skill's exhaustive target set is not fully usable until every
        // eligible recipient has a complete multiplier. Remove only this skill's
        // candidates; all other independently validated actions remain intact.
        legal.splice(actionStartIndex);
        const unresolvedInputs = [...new Set(envelopeRejections
          .filter(row => ['heal_multiplier_incomplete', 'action_envelope_input_unknown'].includes(row.reasonCode))
          .flatMap(row => row.unresolvedInputs || []))].sort();
        skillDispositionByName.set(skillName, {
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
          targetCoverage: structuredClone(targetCoverage),
          ...reviveRecipientStateDiagnosticFields(reviveRecipientStateProjection),
          envelopeRejections,
          ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
            availability: structuredClone(availabilityCallbackBinding),
            target: targetCallbackBinding ? structuredClone(targetCallbackBinding) : null,
            actionEnvelopes: structuredClone(envelopeCallbackBindings)
          } } : {})
        });
        continue;
      }
      const generatedCount = legal.length - actionStartIndex;
      const unresolvedHealOutcome = healOutcomeState?.status === 'unresolved'
        ? healOutcomeState : null;
      if (unresolvedHealOutcome && generatedCount !== validatedSpecs.length) {
        fail('STRATEGY_HEAL_OUTCOME_CANDIDATE_SET_PARTIAL',
          'an outcome-unresolved Heal action set must retain every independently validated eligible target');
      }
      const outcomeUnresolved = unresolvedHealOutcome !== null;
      const disposition = {
        skillName, kind: skill.kind,
        status: outcomeUnresolved && generatedCount === validatedSpecs.length ? 'legal_candidates_outcome_unresolved'
          : generatedCount === 0 ? 'excluded'
            : generatedCount === validatedSpecs.length ? 'legal_candidates' : 'partial_candidates',
        reasonCode: outcomeUnresolved ? 'heal_multiplier_incomplete'
          : generatedCount === 0
            ? (validatedSpecs.length === 0 ? 'no_target_candidates' : 'no_affordable_action_envelopes')
            : generatedCount === validatedSpecs.length ? null : 'partial_action_candidate_set',
        reason: outcomeUnresolved
          ? 'every target has an independently validated legal Heal candidate; its HP outcome is unrankable until the source-backed pre-Poison multiplier is available'
          : generatedCount === 0
            ? (validatedSpecs.length === 0 ? 'the exhaustive target provider returned no candidates' : 'no target candidate passed the action envelope')
            : generatedCount === validatedSpecs.length ? 'all declared target candidates produced native legal actions'
              : 'only a strict subset of declared target candidates produced native legal actions',
        legalActionCount: generatedCount,
        targetCandidateCount: validatedSpecs.length,
        ...(outcomeUnresolved ? {
          outcomeStatus: 'unresolved',
          outcomeReasonCode: unresolvedHealOutcome.reasonCode,
          outcomeUnresolvedInputs: unresolvedHealOutcome.unresolvedInputs.slice(),
          outcomeEvidence: unresolvedHealOutcome.evidence,
          evidence: {
            targetSetEvidence: targetSet.evidence,
            policy: 'retain_all_legal_candidates_but_withhold_outcome_ranking_until_multiplier_is_source_backed'
          }
        } : {}),
        targetSetEvidence: targetSet.evidence,
        targetCoverage: structuredClone(targetCoverage),
        ...reviveRecipientStateDiagnosticFields(reviveRecipientStateProjection),
        envelopeRejections,
        ...(requireDecisionBindingEcho ? { providerCallbackBindings: {
          availability: structuredClone(availabilityCallbackBinding),
          target: targetCallbackBinding ? structuredClone(targetCallbackBinding) : null,
          actionEnvelopes: structuredClone(envelopeCallbackBindings)
        } } : {})
      };
      skillDispositionByName.set(skillName, disposition);
    }
    Object.defineProperty(legal, '_nativeDecisionMetadata', {
      enumerable: false,
      configurable: false,
      writable: false,
      value: Object.freeze({
        actorId: String(actorId),
        decisionKey: decisionBinding?.decisionKey ?? runtimeInventory.evidence?.decisionKey ?? null,
        decisionBinding: decisionBinding ? Object.freeze(structuredClone(decisionBinding)) : null,
        providerCallbackBindingEchoRequired: requireDecisionBindingEcho,
        runtimeInventory: Object.freeze({
          skillNames: Object.freeze(runtimeInventory.skillNames.slice()),
          outsideClassKitSkillNames: Object.freeze((runtimeInventory.outsideClassKitSkillNames || []).slice()),
          evidence: runtimeInventory.evidence ? Object.freeze(structuredClone(runtimeInventory.evidence)) : null,
          sourceObservation: runtimeInventory.sourceObservation
            ? Object.freeze(structuredClone(runtimeInventory.sourceObservation)) : null,
          mode: runtimeInventory.mode
        }),
        skillDispositionReport: Object.freeze([
          ...classKitSkillNames,
          ...(runtimeInventory.outsideClassKitSkillNames || [])
        ].map(skillName => {
          const entry = skillDispositionByName.get(skillName);
          if (!entry) {
            return Object.freeze({
              skillName,
              kind: catalogSnapshot.skills[skillName]?.kind || 'unknown',
              status: 'unresolved',
              reasonCode: 'native_disposition_missing',
              reason: 'native provider did not record a disposition for this class-kit skill',
              evidence: null
            });
          }
          return Object.freeze(structuredClone(entry));
        }))
      })
    });
    return legal;
  };

  // Bridge a native candidate set into the public value-observation contract.
  // The legacy class-kit fallback is useful for diagnostics and compatibility,
  // but it is not proof of the actor's decision-time known/equipped skill set.
  // Such a set must never be projected as a complete strategic decision.
  // Even a decision-bound inventory remains integration-supplied and unauthenticated;
  // this bridge certifies binding/schema, not server truth or callback correctness.
  Object.defineProperty(legalActionsProvider, 'forValueObservation', {
    enumerable: false,
    configurable: false,
    writable: false,
    value(rosterInput, actorId, perspectiveSide, context = {}, actorKnownSkills = []) {
      if (!Array.isArray(rosterInput)) throw new TypeError('roster must be an array');
      if (perspectiveSide == null || String(perspectiveSide).trim() === '') {
        throw new TypeError('perspectiveSide is required for a public value observation');
      }
      if (!Array.isArray(actorKnownSkills)) throw new TypeError('actorKnownSkills must be an array');
      const actor = rosterInput.find(unit => unit && String(unit.id) === String(actorId));
      if (!actor) throw new RangeError(`actor ${actorId} is not in roster`);
      if (String(actor.side) !== String(perspectiveSide)) {
        const error = new RangeError('only the perspective-side actor legal set can be projected');
        error.code = 'STRATEGY_PRIVATE_OPPONENT_ACTION_CONTEXT';
        throw error;
      }
      const generated = legalActionsProvider(rosterInput, actorId, context);
      const decisionMetadata = generated._nativeDecisionMetadata || null;
      const decisionSkillInventory = decisionMetadata
        ? {
          skillNames: decisionMetadata.runtimeInventory.skillNames.slice(),
          evidence: decisionMetadata.runtimeInventory.evidence ? structuredClone(decisionMetadata.runtimeInventory.evidence) : null,
          sourceObservation: decisionMetadata.runtimeInventory.sourceObservation
            ? structuredClone(decisionMetadata.runtimeInventory.sourceObservation) : null,
          mode: decisionMetadata.runtimeInventory.mode
        }
        : resolveRuntimeSkillInventory(actor, actorId, context, catalogSnapshot.kits[actor.class], requireRuntimeSkillInventory);
      const inventoryDecisionBound = decisionSkillInventory.mode === 'decision_bound_runtime_inventory';
      // Inventory provenance establishes which skills were observed, not
      // whether every retained candidate has a complete event-time outcome.
      // A Heal row can contain a complete target/candidate partition while its
      // state-derived multiplier remains unresolved; value observation must
      // not promote that row to a complete evaluable action set.
      const unresolvedActionDispositions = (decisionMetadata?.skillDispositionReport || [])
        .filter(row => ['unresolved', 'partial_candidates', 'partial_action_candidates'].includes(row.status)
          || row.outcomeStatus === 'unresolved');
      const unresolvedActionOutcomeSkillNames = unresolvedActionDispositions
        .filter(row => row.outcomeStatus === 'unresolved')
        .map(row => String(row.skillName ?? ''));
      const completeActionSet = inventoryDecisionBound && unresolvedActionDispositions.length === 0;
      if (requireRuntimeSkillInventory) {
        assertActorKnownSkillsMatchInventory(actorKnownSkills, decisionSkillInventory, actorId);
      }
      if (generated.length > 256) {
        throw new RangeError('native legal action set exceeds the public value observation limit of 256');
      }
      const legalActions = generated.map(action => {
        const skill = action.skill || {};
        const coverageEligible = action.legalityEvidence?.targetCoverage?.eligibleUnitIds;
        // Team support actions such as Sanctified Breach carry a declared
        // recipient count but intentionally no single targetId. Their already
        // validated exhaustive eligible set is the appropriate public target
        // set. Single-target candidates always retain their explicit targetId.
        const targetIds = Array.isArray(action.targetIds) && action.targetIds.length
          ? action.targetIds.map(String)
          : (action.targetId == null && Number(action.targetCount) > 1 && Array.isArray(coverageEligible)
              ? coverageEligible.map(String) : undefined);
        const projected = {
          actorId: String(action.actorId),
          skill: String(skill.name || ''),
          kind: String(skill.kind || 'other'),
          targetCount: action.targetCount,
          cost: Number.isFinite(skill.cost) ? skill.cost : undefined,
          tokenCost: Number.isFinite(action.tokenTransition?.cost) ? action.tokenTransition.cost : undefined,
          ...(action.targetId != null ? { targetId: String(action.targetId) } : {}),
          ...(targetIds ? { targetIds } : {}),
          ...(typeof action.mode === 'string' ? { mode: action.mode } : {}),
          ...(typeof action.variant === 'string' ? { variant: action.variant } : {}),
          ...(action.outcomeStatus === 'unresolved' ? {
            outcomeStatus: 'unresolved',
            outcomeReasonCode: typeof action.outcomeReasonCode === 'string' ? action.outcomeReasonCode : null,
            outcomeUnresolvedInputs: Array.isArray(action.outcomeUnresolvedInputs)
              ? action.outcomeUnresolvedInputs.slice() : []
          } : {})
        };
        if (Number.isFinite(action.resourceCost)) projected.resourceCost = action.resourceCost;
        return projected;
      });
      const evidence = Object.freeze({
        kind: 'native_legal_action_provider',
        rulesetId,
        actorClass: String(actor.class),
        enumeratedCatalogSkillNames: Object.freeze(catalogSnapshot.kits[actor.class].slice()),
        enumeratedDecisionSkillNames: Object.freeze(decisionSkillInventory.skillNames.slice()),
        runtimeSkillInventoryMode: decisionSkillInventory.mode,
        runtimeSkillInventoryEvidence: decisionSkillInventory.evidence ? Object.freeze(structuredClone(decisionSkillInventory.evidence)) : null,
        runtimeSkillInventoryObservation: decisionSkillInventory.sourceObservation
          ? Object.freeze(structuredClone(decisionSkillInventory.sourceObservation)) : null,
        ...(decisionMetadata?.decisionBinding ? {
          runtimeSkillInventoryDecisionBinding: Object.freeze(structuredClone(decisionMetadata.decisionBinding)),
          runtimeDecisionBinding: Object.freeze(structuredClone(decisionMetadata.decisionBinding)),
          providerCallbackBindingEchoRequired: decisionMetadata.providerCallbackBindingEchoRequired === true
        } : {}),
        ...(decisionMetadata?.skillDispositionReport ? {
          // Preserve rejected/excluded skill candidates alongside legal actions.
          // This is necessary for accepted/rejected parity audits: a validated
          // callback echo must remain traceable even when it produced no action.
          skillDispositionReport: Object.freeze(structuredClone(decisionMetadata.skillDispositionReport))
        } : {}),
        // Complete is deliberately false when the provider substituted the
        // canonical class kit for a missing decision-time inventory. That list
        // is not an observed actor loadout and may omit or invent alternatives.
        completeActionSet,
        actionSetCompleteness: completeActionSet ? 'complete'
          : unresolvedActionDispositions.length ? 'known_candidates_with_unresolved_action_exclusions'
            : 'decision_time_skill_inventory_unbound',
        unresolvedActionOutcomeSkillNames: Object.freeze(unresolvedActionOutcomeSkillNames.slice()),
        unresolvedActionDispositions: Object.freeze(unresolvedActionDispositions.map(row => ({
          skillName: row.skillName, status: row.status, reasonCode: row.reasonCode || null,
          reason: row.reason || null,
          ...(Array.isArray(row.unresolvedInputs) ? { unresolvedInputs: Object.freeze(row.unresolvedInputs.slice()) } : {}),
          ...(Array.isArray(row.unresolvedTargetIds) ? { unresolvedTargetIds: Object.freeze(row.unresolvedTargetIds.slice()) } : {}),
          ...(row.outcomeStatus === 'unresolved' ? {
            outcomeStatus: 'unresolved',
            outcomeReasonCode: row.outcomeReasonCode || null,
            ...(Array.isArray(row.outcomeUnresolvedInputs)
              ? { outcomeUnresolvedInputs: Object.freeze(row.outcomeUnresolvedInputs.slice()) } : {})
          } : {}),
          ...(Number.isSafeInteger(row.targetCandidateCount) ? { targetCandidateCount: row.targetCandidateCount } : {})
        }))),
        catalogEnumerationComplete: true,
        skillInventoryBinding: inventoryDecisionBound ? 'decision_bound' : 'class_kit_fallback',
        sourceAuthentication: 'integration_unverified',
        gateContract: 'seven explicit availability gates plus native token-affordability preflight',
        targetContract: 'each generated candidate passed exhaustive evidence-bearing target coverage validation',
        actionCount: legalActions.length
      });
      return Object.freeze({
        actorId: String(actorId),
        complete: completeActionSet,
        evidence,
        legalActions: Object.freeze(legalActions),
        actorKnownSkills: structuredClone(actorKnownSkills)
      });
    }
  });
  Object.defineProperty(legalActionsProvider, 'resolveActionResolvers', {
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
  return createNativeStochasticSearchRuntime({
    ...runtimeOptions,
    legalActionsProvider,
    actionResolvers: effectiveActionResolvers
  });
}

module.exports = {
  createNativeLegalActionProvider,
  createNativeCatalogStochasticSearchRuntime,
  // Export the pure schema validator so its support-target multiset contract
  // can be regression-tested independently of currently catalogued skills.
  validateNativeTargetCoverage: validateTargetCoverage
};

