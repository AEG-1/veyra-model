'use strict';

const HYPOTHESIS_SET_SCHEMA = 'veyra.live_mechanics_hypothesis_set.v1';
const LIVE_RANKING_SCHEMA = 'veyra.live_hypothesis_candidate_ranking.v1';
const EVIDENCE_CLASSES = new Set(['observed_context', 'cross_source_inference', 'simulator_assumption']);

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function record(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(label + ' must be an object');
  return value;
}
function clone(value) {
  return structuredClone(value);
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
function candidateIdentity(action) {
  record(action, 'candidate action');
  const material = clone(action);
  delete material.actionId;
  delete material.legalityEvidence;
  delete material.tokenTransitionEvidence;
  const skillName = typeof material.skill === 'string' ? material.skill : material.skill?.name;
  if (typeof skillName !== 'string' || !skillName.trim()) {
    throw new TypeError('candidate action must have a stable skill name');
  }
  material.skill = skillName;
  return stableJson(material);
}
function rosterIdentity(roster) {
  if (!Array.isArray(roster) || roster.length === 0) throw new TypeError('hypothesis world requires a nonempty roster');
  const ids = new Set();
  return roster.map((unit, index) => {
    record(unit, 'world roster unit ' + index);
    const id = String(unit.id ?? '');
    const side = String(unit.side ?? '');
    if (!id || !['ally', 'enemy'].includes(side) || ids.has(id)) {
      throw new TypeError('hypothesis world roster requires unique ids and ally/enemy sides');
    }
    ids.add(id);
    return { id, side, position: unit.position ?? unit.slot ?? null };
  }).sort((a, b) => a.id.localeCompare(b.id));
}
function validateAegisPatch({ roster, unitId, path, op, value }) {
  if (!Array.isArray(path) || path.length !== 1 || path[0] !== 'aegisProtections' || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Aegis hypothesis patches may only set the modeled aegisProtections ledger');
  }
  const recipient = roster.find(unit => String(unit.id) === String(unitId));
  if (!recipient || !Array.isArray(value)) {
    throw new TypeError('Aegis hypothesis patch requires an existing recipient and an explicit ledger array');
  }
  let aegisDescriptor;
  try {
    aegisDescriptor = Object.getOwnPropertyDescriptor(recipient, 'aegisProtections');
  } catch (_) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
      'Aegis source-ledger presence must be safely inspectable through own descriptors');
  }
  if (aegisDescriptor || inheritedDescriptorExists(recipient, 'aegisProtections')) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a hypothesis may not overwrite an own or inherited Aegis ledger, including null or an empty array');
  }
  const ids = new Map(roster.map(unit => [String(unit.id), unit]));
  for (const [index, link] of value.entries()) {
    record(link, 'aegisProtections[' + index + ']');
    const protector = ids.get(String(link.protectorId ?? ''));
    if (!protector || protector.side !== recipient.side || String(protector.id) === String(recipient.id)
        || !Number.isSafeInteger(link.actionsRemaining) || link.actionsRemaining < 1
        || typeof link.sacredOathExtended !== 'boolean'
        || typeof link.source !== 'string' || !link.source.trim()) {
      throw new TypeError('Aegis hypothesis link must bind a distinct same-side protector and bounded action clock');
    }
  }
}

function inheritedDescriptorExists(value, field) {
  const visited = new Set();
  let prototype;
  let depth = 0;
  try {
    prototype = Object.getPrototypeOf(value);
    while (prototype !== null) {
      if (depth >= 32 || visited.has(prototype)) {
        fail('LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
          'source-field prototype ancestry exceeds the bounded descriptor contract');
      }
      visited.add(prototype);
      depth += 1;
      if (Object.getOwnPropertyDescriptor(prototype, field)) return true;
      prototype = Object.getPrototypeOf(prototype);
    }
  } catch (error) {
    if (error && error.code === 'LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID') throw error;
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
      'source-field provenance descriptors must be safely inspectable');
  }
  return false;
}

function sourceFieldPresentForHypothesis(recipient, field) {
  let valueDescriptor, sourceMapDescriptor;
  try {
    valueDescriptor = Object.getOwnPropertyDescriptor(recipient, field);
    sourceMapDescriptor = Object.getOwnPropertyDescriptor(recipient, 'sourceFieldStates');
  } catch (_) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
      'source-field provenance must be read through own data descriptors');
  }
  if (valueDescriptor) return true;
  if (inheritedDescriptorExists(recipient, field)) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a hypothesis may not shadow an inherited status field');
  }
  if (!sourceMapDescriptor) {
    if (inheritedDescriptorExists(recipient, 'sourceFieldStates')) {
      fail('LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
        'sourceFieldStates must be an own data property');
    }
    return false;
  }
  if (!Object.prototype.hasOwnProperty.call(sourceMapDescriptor, 'value')) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
      'sourceFieldStates must be an own data property');
  }
  const sourceFieldStates = sourceMapDescriptor.value;
  if (!sourceFieldStates || typeof sourceFieldStates !== 'object' || Array.isArray(sourceFieldStates)) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
      'sourceFieldStates must be an object of own field-state data');
  }
  let stateDescriptor;
  try {
    stateDescriptor = Object.getOwnPropertyDescriptor(sourceFieldStates, field);
  } catch (_) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
      'source-field state must be read through an own data descriptor');
  }
  if (!stateDescriptor) {
    if (inheritedDescriptorExists(sourceFieldStates, field)) {
      fail('LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
        'source-field state must not be inherited');
    }
    return false;
  }
  if (!Object.prototype.hasOwnProperty.call(stateDescriptor, 'value')
      || typeof stateDescriptor.value !== 'string') {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_STATE_INVALID',
      'source-field state must be an own string data value');
  }
  return stateDescriptor.value !== 'absent';
}

function validatePoisonTurnsPatch({ roster, unitId, path, op, value }) {
  if (!Array.isArray(path) || path.length !== 1 || path[0] !== 'poisonTurns' || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Poison hypothesis patches may only set the missing poisonTurns counter');
  }
  const recipient = roster.find(unit => String(unit.id) === String(unitId));
  if (!recipient) throw new TypeError('Poison hypothesis patch requires an existing recipient');
  const poisonSourcePresent = ['poisonTurns', 'poisoned'].some(field =>
    sourceFieldPresentForHypothesis(recipient, field));
  if (poisonSourcePresent) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Poison hypothesis may not overwrite any source-present poisonTurns or legacy poisoned field');
  }
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError('Live hypothesis poisonTurns must be a nonnegative safe integer');
  }
}

function validateBleedStatePatch({ roster, unitId, path, op, value }) {
  if (!Array.isArray(path) || path.length !== 2
      || path[0] !== 'bleedStacks' || path[1] !== 'bleedTurns' || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Bleed hypothesis patches must set bleedStacks and bleedTurns together');
  }
  const recipient = roster.find(unit => String(unit.id) === String(unitId));
  if (!recipient) throw new TypeError('Bleed hypothesis patch requires an existing recipient');
  const bleedSourcePresent = ['bleedStacks', 'bleedTurns'].some(field =>
    sourceFieldPresentForHypothesis(recipient, field));
  if (bleedSourcePresent) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Bleed hypothesis may not overwrite either source-present bleedStacks or bleedTurns field');
  }
  let descriptors;
  let isArray;
  try {
    isArray = Array.isArray(value);
    if (value && typeof value === 'object' && !isArray) {
      descriptors = Object.getOwnPropertyDescriptors(value);
    }
  } catch (_reflectionError) {
    throw new TypeError('Bleed hypothesis patch value descriptors must be safely readable');
  }
  if (!value || typeof value !== 'object' || isArray || !descriptors) {
    throw new TypeError('Bleed hypothesis patch value must be an own-data state pair');
  }
  const keys = Reflect.ownKeys(descriptors);
  if (keys.length !== 2 || keys.some(key => typeof key !== 'string')) {
    throw new TypeError('Bleed hypothesis patch value requires exactly two own data fields');
  }
  keys.sort();
  if (keys[0] !== 'bleedStacks' || keys[1] !== 'bleedTurns'
      || !Object.prototype.hasOwnProperty.call(descriptors.bleedStacks, 'value')
      || !Object.prototype.hasOwnProperty.call(descriptors.bleedTurns, 'value')) {
    throw new TypeError('Bleed hypothesis patch value requires exactly two own data fields');
  }
  const stacks = descriptors.bleedStacks.value;
  const turns = descriptors.bleedTurns.value;
  if (!Number.isSafeInteger(stacks) || stacks < 0 || stacks > 3
      || !Number.isSafeInteger(turns) || turns < 0 || turns > 20
      || !((stacks === 0 && turns === 0) || (stacks > 0 && turns > 0))) {
    throw new TypeError('Bleed hypothesis state must be expired (0,0) or active with 1-3 stacks and 1-20 turns');
  }
}

function validateHypothesisPatch(patch) {
  if (Array.isArray(patch.path) && patch.path.length === 2
      && patch.path[0] === 'bleedStacks' && patch.path[1] === 'bleedTurns'
      && patch.op === 'set') {
    return validateBleedStatePatch(patch);
  }
  if (!Array.isArray(patch.path) || patch.path.length !== 1 || patch.op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'live hypothesis patches permit only explicitly modeled single-field set operations');
  }
  if (patch.path[0] === 'aegisProtections') return validateAegisPatch(patch);
  if (patch.path[0] === 'poisonTurns') return validatePoisonTurnsPatch(patch);
  fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
    'live hypothesis patches permit only aegisProtections, missing poisonTurns, or a paired missing Bleed state');
}

const ALLOWED_AEGIS_OVERKILL_POLICIES = new Set([
  'cap_at_each_participant_hp',
  'redistribute_overflow_to_other_participant'
]);

// Only the Aegis allocation sensitivity knob is accepted here. Keep this
// allowlist narrower than a generic Engine-options bag, and read both wrapper
// and nested values through own data descriptors before scenario cloning.
function snapshotSimulationPolicies(source, label) {
  let descriptor;
  try {
    descriptor = Object.getOwnPropertyDescriptor(source, 'simulationPolicies');
  } catch (_) {
    fail('LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID',
      label + '.simulationPolicies must be safely inspectable');
  }
  if (!descriptor) {
    try {
      if (inheritedDescriptorExists(source, 'simulationPolicies')) {
        fail('LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID',
          label + '.simulationPolicies must be an own data property');
      }
    } catch (_) {
      fail('LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID',
        label + '.simulationPolicies prototype must be safely inspectable');
    }
    return null;
  }
  if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')
      || descriptor.enumerable !== true) {
    fail('LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID',
      label + '.simulationPolicies must be an enumerable own data property');
  }
  const policies = descriptor.value;
  if (!policies || typeof policies !== 'object' || Array.isArray(policies)) {
    fail('LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID',
      label + '.simulationPolicies must be a plain object');
  }
  let prototype, keys, policyDescriptor;
  try {
    prototype = Object.getPrototypeOf(policies);
    keys = Reflect.ownKeys(policies);
    policyDescriptor = Object.getOwnPropertyDescriptor(policies, 'aegisOverkillPolicy');
  } catch (_) {
    fail('LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID',
      label + '.simulationPolicies fields must be safely inspectable');
  }
  if ((prototype !== Object.prototype && prototype !== null)
      || keys.length !== 1 || keys[0] !== 'aegisOverkillPolicy'
      || !policyDescriptor
      || !Object.prototype.hasOwnProperty.call(policyDescriptor, 'value')
      || policyDescriptor.enumerable !== true
      || !ALLOWED_AEGIS_OVERKILL_POLICIES.has(policyDescriptor.value)) {
    fail('LIVE_HYPOTHESIS_SIMULATION_POLICY_INVALID',
      label + '.simulationPolicies may contain only a supported own-data aegisOverkillPolicy');
  }
  return Object.freeze({ aegisOverkillPolicy: policyDescriptor.value });
}

function buildLiveHypothesisSet({
  matchId,
  turnNo,
  actorId,
  baselineState,
  sourceCursor,
  hypothesisGroups,
  unmodeledMechanics = [],
  maxScenarioCount = 64
} = {}) {
  if (!Number.isSafeInteger(Number(matchId)) || Number(matchId) < 1
      || !Number.isSafeInteger(Number(turnNo)) || Number(turnNo) < 0
      || typeof actorId !== 'string' || !actorId.trim()) {
    throw new TypeError('live hypothesis identity requires a positive match, nonnegative turn and actor');
  }
  if (!Number.isSafeInteger(maxScenarioCount) || maxScenarioCount < 2 || maxScenarioCount > 256) {
    throw new RangeError('maxScenarioCount must be an integer in [2,256]');
  }
  if (!sourceCursor || sourceCursor.status !== 'contiguous_response_batch_only'
      || !Number.isSafeInteger(sourceCursor.sinceLogId) || !Number.isSafeInteger(sourceCursor.lastLogId)
      || sourceCursor.sinceLogId > sourceCursor.lastLogId) {
    throw new TypeError('live hypotheses require a contiguous same-response log cursor');
  }
  // Validate source-field provenance against the caller's original roster
  // before structuredClone normalizes custom prototypes. Patch application and
  // all subsequent simulation remain isolated on cloned baseline worlds.
  const baselineIdentity = rosterIdentity(baselineState);
  if (!baselineIdentity.some(unit => unit.id === actorId)) {
    throw new TypeError('live hypothesis actor must exist in the observed baseline roster');
  }
  if (!Array.isArray(unmodeledMechanics)) {
    throw new TypeError('unmodeledMechanics must be an array');
  }
  const normalizedUnmodeledMechanics = unmodeledMechanics.map((item, index) => {
    record(item, 'unmodeledMechanics[' + index + ']');
    if (typeof item.mechanic !== 'string' || !item.mechanic.trim()
        || typeof item.recipientId !== 'string' || !item.recipientId.trim()
        || typeof item.disposition !== 'string' || !item.disposition.trim()
        || typeof item.rationale !== 'string' || !item.rationale.trim()
        || !Array.isArray(item.eventLogIds) || item.eventLogIds.length === 0
        || !item.eventLogIds.every(id => Number.isSafeInteger(id) && id > 0)
        || !Array.isArray(item.evidenceRefs) || item.evidenceRefs.length === 0
        || !item.evidenceRefs.every(ref => typeof ref === 'string' && ref.trim())
        || (item.sourceActorId != null
          && (typeof item.sourceActorId !== 'string' || !item.sourceActorId.trim()))) {
      throw new TypeError('unmodeled mechanic entries require a typed identity, disposition, rationale, event ids and evidence refs');
    }
    return {
      mechanic: item.mechanic,
      recipientId: item.recipientId,
      ...(item.sourceActorId == null ? {} : { sourceActorId: item.sourceActorId }),
      disposition: item.disposition,
      rationale: item.rationale,
      eventLogIds: [...new Set(item.eventLogIds)].sort((a, b) => a - b),
      evidenceRefs: [...new Set(item.evidenceRefs)].sort()
    };
  });
  if (!Array.isArray(hypothesisGroups)
      || (hypothesisGroups.length === 0 && normalizedUnmodeledMechanics.length === 0)) return null;
  const groups = hypothesisGroups.map((group, groupIndex) => {
    record(group, 'hypothesisGroups[' + groupIndex + ']');
    if (typeof group.id !== 'string' || !group.id.trim()
        || typeof group.rationale !== 'string' || !group.rationale.trim()
        || !Array.isArray(group.evidenceRefs) || group.evidenceRefs.length === 0
        || !Array.isArray(group.options) || group.options.length < 2) {
      throw new TypeError('each live hypothesis group requires identity, rationale, evidence refs and at least two options');
    }
    const options = group.options.map((option, optionIndex) => {
      record(option, 'hypothesisGroups[' + groupIndex + '].options[' + optionIndex + ']');
      if (typeof option.id !== 'string' || !option.id.trim()
          || typeof option.assumption !== 'string' || !option.assumption.trim()
          || !EVIDENCE_CLASSES.has(option.evidenceClass)
          || !Array.isArray(option.patches)) {
        throw new TypeError('live hypothesis option identity, assumption, evidence class and patches are required');
      }
      const simulationPolicies = snapshotSimulationPolicies(option,
        'hypothesisGroups[' + groupIndex + '].options[' + optionIndex + ']');
      for (const patch of option.patches) {
        record(patch, 'hypothesis patch');
        validateHypothesisPatch({ ...patch, roster: baselineState });
      }
      const normalizedOption = clone(option);
      if (simulationPolicies) normalizedOption.simulationPolicies = simulationPolicies;
      return normalizedOption;
    });
    return { id: group.id, rationale: group.rationale, evidenceRefs: group.evidenceRefs.slice(), options };
  });
  // Keep the source roster immutable and use only the detached copy for
  // scenario construction after every patch has passed original-object checks.
  const baseline = clone(baselineState);
  let theoreticalCount = 1;
  for (const group of groups) {
    theoreticalCount *= group.options.length;
    if (!Number.isSafeInteger(theoreticalCount)) {
      theoreticalCount = Number.MAX_SAFE_INTEGER;
      break;
    }
  }
  // Never expose a deterministic Cartesian-product prefix as a
  // worst-case ranking. A truncated prefix is order-biased across mechanic
  // groups; callers receive no hypothesis set when complete enumeration
  // exceeds the fixed live-scenario ceiling.
  if (theoreticalCount > maxScenarioCount) return null;

  const scenarios = [];
  const selected = [];
  function emit() {
    const initialState = clone(baseline);
    for (const row of selected) {
      for (const patch of row.option.patches) {
        const recipient = initialState.find(unit => String(unit.id) === String(patch.unitId));
        if (patch.path.length === 2
            && patch.path[0] === 'bleedStacks' && patch.path[1] === 'bleedTurns') {
          const bleedState = clone(patch.value);
          Object.defineProperties(recipient, {
            bleedStacks: {
              value: bleedState.bleedStacks, enumerable: true, writable: true, configurable: true
            },
            bleedTurns: {
              value: bleedState.bleedTurns, enumerable: true, writable: true, configurable: true
            }
          });
        } else {
          recipient[patch.path[0]] = clone(patch.value);
        }
      }
    }
    const trace = selected.map(row => ({
      groupId: row.group.id,
      optionId: row.option.id,
      assumption: row.option.assumption,
      evidenceClass: row.option.evidenceClass,
      evidenceRefs: row.option.evidenceRefs || row.group.evidenceRefs
    }));
    const scenarioSimulationPolicies = {};
    for (const row of selected) {
      const policies = row.option.simulationPolicies;
      if (!policies) continue;
      for (const [key, value] of Object.entries(policies)) {
        if (Object.prototype.hasOwnProperty.call(scenarioSimulationPolicies, key)
            && scenarioSimulationPolicies[key] !== value) {
          fail('LIVE_HYPOTHESIS_SIMULATION_POLICY_CONFLICT',
            'selected hypothesis options request conflicting Engine simulation policies');
        }
        scenarioSimulationPolicies[key] = value;
      }
    }
    scenarios.push({
      scenarioId: 'live:' + String(matchId) + ':' + String(turnNo) + ':' + trace
        .map(row => row.groupId + '=' + row.optionId).join('+'),
      sourceMatchId: 'live-match:' + String(matchId),
      sourceMatchStartedAtMs: 0,
      sourceMatchFinalAtMs: 0,
      scenarioStartedAtMs: 0,
      randomSeed: 0,
      initialActorId: actorId,
      initiativeOrder: baselineIdentity.map(unit => unit.id),
      initialState,
      syntheticOnly: false,
      hypothesisOnly: true,
      hypothesisTrace: trace,
      ...(Object.keys(scenarioSimulationPolicies).length
        ? { simulationPolicies: Object.freeze(scenarioSimulationPolicies) } : {})
    });
  }
  function visit(index) {
    if (index === groups.length) {
      emit();
      return;
    }
    const group = groups[index];
    for (const option of group.options) {
      selected.push({ group, option });
      visit(index + 1);
      selected.pop();
    }
  }
  visit(0);
  const optionCoverageByGroup = Object.fromEntries(groups.map(group => {
    const represented = [...new Set(scenarios.flatMap(scenario =>
      scenario.hypothesisTrace.filter(row => row.groupId === group.id).map(row => row.optionId)))];
    return [group.id, represented];
  }));
  const optionCoverageComplete = groups.every(group =>
    group.options.every(option => optionCoverageByGroup[group.id].includes(option.id)));
  // A single unchanged baseline world is useful only as a diagnostic when a
  // known mechanic is explicitly unmodeled. The ranker withholds maximin in
  // that case; it is never promoted as a complete scenario comparison.
  if (scenarios.length < 2 && normalizedUnmodeledMechanics.length === 0) return null;
  const evidenceRefs = [...new Set([
    ...groups.flatMap(group => group.evidenceRefs.concat(...group.options.map(option => option.evidenceRefs || []))),
    ...normalizedUnmodeledMechanics.flatMap(item => item.evidenceRefs)
  ])].sort();
  return {
    schema: HYPOTHESIS_SET_SCHEMA,
    hypothesisSetId: 'live:' + String(matchId) + ':' + String(turnNo) + ':' + String(sourceCursor.lastLogId),
    hiddenStateSet: {
      schema: 'veyra.research.hidden_state_completion_set.r267.v1',
      setId: 'live:' + String(matchId) + ':' + String(turnNo) + ':' + String(sourceCursor.lastLogId),
      complete: false,
      completenessEvidence: null,
      probabilitiesAssigned: false,
      evidenceRefs
    },
    sourceCursor: clone(sourceCursor),
    coverage: {
      hypothesisGroupCount: groups.length,
      generatedScenarioCount: scenarios.length,
      theoreticalScenarioCount: theoreticalCount,
      truncated: scenarios.length < theoreticalCount,
      optionCoverageByGroup,
      optionCoverageComplete,
      mechanicCoverageComplete: normalizedUnmodeledMechanics.length === 0,
      unmodeledMechanics: normalizedUnmodeledMechanics,
      probabilitiesAssigned: false
    },
    scenarios
  };
}

function scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet,
  actorId,
  legalActions,
  scoreScenario
} = {}) {
  if (!hypothesisSet || !Array.isArray(hypothesisSet.scenarios) || hypothesisSet.scenarios.length < 1) {
    throw new TypeError('hypothesisSet must contain at least one live decision world');
  }
  if (!Array.isArray(legalActions) || legalActions.length === 0) {
    throw new TypeError('legalActions must be the nonempty current-viewer candidate set');
  }
  if (typeof scoreScenario !== 'function') throw new TypeError('scoreScenario must be the maintained policy scorer');
  const coverage = hypothesisSet.coverage;
  if (!coverage || coverage.truncated !== false
      || coverage.generatedScenarioCount !== hypothesisSet.scenarios.length
      || coverage.theoreticalScenarioCount !== coverage.generatedScenarioCount) {
    fail('LIVE_HYPOTHESIS_SCENARIO_COVERAGE_INCOMPLETE',
      'live candidate ranking refuses truncated or internally inconsistent scenario coverage');
  }
  const hiddenStateSet = hypothesisSet.hiddenStateSet;
  if (!hiddenStateSet || hiddenStateSet.schema !== 'veyra.research.hidden_state_completion_set.r267.v1'
      || hiddenStateSet.complete !== false || hiddenStateSet.probabilitiesAssigned !== false) {
    throw new TypeError('live hypothesis set must remain explicitly incomplete and probability-free');
  }
  const scenarioCoverageComplete = coverage.truncated === false
    && coverage.optionCoverageComplete !== false;
  const mechanicCoverageComplete = coverage.mechanicCoverageComplete !== false;
  const robustCoverageComplete = scenarioCoverageComplete && mechanicCoverageComplete;
  const candidateKeys = legalActions.map(candidateIdentity);
  if (new Set(candidateKeys).size !== candidateKeys.length) {
    throw new TypeError('live legal-action set contains duplicate stable execution identities');
  }
  const candidateByKey = new Map(candidateKeys.map((key, index) => [key, { handle: 'candidate:' + index }]));
  const perCandidate = new Map(candidateKeys.map((key, index) => [key, {
    handle: 'candidate:' + index, inputOrder: index, scores: [], ranks: []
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
        || new Set(inputs).size !== inputs.length) {
      throw new TypeError('legal action has malformed unresolved-outcome metadata');
    }
    outcomeUnresolvedByKey.set(candidateKeys[index], {
      reasonCode: action.outcomeReasonCode,
      unresolvedInputs: inputs.slice()
    });
  });
  const scoreableCandidateKeys = candidateKeys.filter(key => !outcomeUnresolvedByKey.has(key));
  const scoreableCandidateKeySet = new Set(scoreableCandidateKeys);
  const scoreableActions = legalActions.filter((action, index) =>
    !outcomeUnresolvedByKey.has(candidateKeys[index]));
  const baselineIdentity = rosterIdentity(hypothesisSet.scenarios[0].initialState);
  const baselineActor = baselineIdentity.find(unit => unit.id === actorId);
  if (!baselineActor) throw new TypeError('current actor is absent from the hypothesis baseline');
  const worldBestHandles = [];

  for (const [worldIndex, scenario] of hypothesisSet.scenarios.entries()) {
    const identity = rosterIdentity(scenario.initialState);
    if (stableJson(identity) !== stableJson(baselineIdentity)) {
      fail('LIVE_HYPOTHESIS_ACTOR_IDENTITY_MISMATCH', 'live hypothesis worlds cannot change actor identity, side or roster position');
    }
    if (scoreableCandidateKeys.length === 0) {
      // Preserve the complete candidate identity set in the result, but do
      // not invoke any generic scorer when every legal action lacks outcome
      // mechanics. A no-op score call would still cross the safety boundary.
      worldBestHandles.push(null);
      continue;
    }
    const scenarioSimulationPolicies = snapshotSimulationPolicies(scenario,
      'scenario[' + worldIndex + ']') || Object.freeze({});
    const result = scoreScenario({
      initialState: clone(scenario.initialState),
      legalActions: clone(scoreableActions),
      scenario: Object.freeze({
        scenarioId: String(scenario.scenarioId),
        hypothesisTrace: clone(scenario.hypothesisTrace || []),
        hypothesisOnly: true,
        simulationPolicies: scenarioSimulationPolicies
      }),
      simulationPolicies: scenarioSimulationPolicies,
      worldIndex
    });
    if (result && typeof result.then === 'function') {
      throw new TypeError('live hypothesis scoreScenario must be synchronous');
    }
    if (!result || !Array.isArray(result.rankedActions)
        || result.rankedActions.length !== scoreableCandidateKeys.length) {
      throw new TypeError('live hypothesis world did not score the complete outcome-resolvable candidate set');
    }
    const seen = new Set();
    const rows = result.rankedActions.map(row => {
      if (!row || !row.action) {
        throw new TypeError('live hypothesis world returned a malformed candidate score row');
      }
      const key = candidateIdentity(row.action);
      if (!scoreableCandidateKeySet.has(key) || seen.has(key)) {
        throw new TypeError('live hypothesis world changed the outcome-resolvable candidate set');
      }
      seen.add(key);
      if (!Number.isFinite(row.decisionScore)) {
        throw new TypeError('live hypothesis world returned an invalid candidate score');
      }
      return { key, score: row.decisionScore };
    });
    if (seen.size !== scoreableCandidateKeys.length) {
      throw new TypeError('live hypothesis world did not score the complete outcome-resolvable candidate set');
    }
    const scoredRows = rows.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
    const bestScore = scoredRows[0]?.score ?? null;
    const bestRows = bestScore == null ? [] : scoredRows.filter(row => row.score === bestScore);
    worldBestHandles.push(bestRows.length === 1 ? candidateByKey.get(bestRows[0].key).handle : null);
    scoredRows.forEach((row, rankIndex) => {
      const aggregate = perCandidate.get(row.key);
      aggregate.scores.push(row.score);
      aggregate.ranks.push(rankIndex + 1);
    });
  }
  const rankedCandidates = [...perCandidate.entries()].map(([key, row]) => {
    const unresolvedOutcome = outcomeUnresolvedByKey.get(key);
    if (unresolvedOutcome) {
      return {
        candidateHandle: row.handle,
        status: 'outcome_unresolved',
        scoreRange: null,
        evaluatedMinimumScore: null,
        worstCaseScore: null,
        bestCaseScore: null,
        rankRange: null,
        worstRank: null,
        worldCount: 0,
        reasonCode: unresolvedOutcome.reasonCode,
        unresolvedInputs: unresolvedOutcome.unresolvedInputs.slice(),
        inputOrder: row.inputOrder
      };
    }
    const scoreMin = Math.min(...row.scores);
    const scoreMax = Math.max(...row.scores);
    const rankMin = Math.min(...row.ranks);
    const rankMax = Math.max(...row.ranks);
    return {
      candidateHandle: row.handle,
      status: 'ranked',
      scoreRange: { min: scoreMin, max: scoreMax },
      // A minimum over a truncated subset is not a worst-case over the
      // declared hypothesis set. Keep it visible under an explicit name and
      // withhold the global worst-case field until every declared world exists.
      evaluatedMinimumScore: scoreMin,
      worstCaseScore: robustCoverageComplete ? scoreMin : null,
      bestCaseScore: scoreMax,
      rankRange: { best: rankMin, worst: rankMax },
      worstRank: rankMax,
      worldCount: row.scores.length,
      inputOrder: row.inputOrder
    };
  }).sort((a, b) => {
    if (a.status !== b.status) return a.status === 'ranked' ? -1 : 1;
    if (a.status !== 'ranked') return a.inputOrder - b.inputOrder;
    return b.evaluatedMinimumScore - a.evaluatedMinimumScore || a.inputOrder - b.inputOrder;
  });
  const scoredCandidates = rankedCandidates.filter(candidate => candidate.status === 'ranked');
  const best = scoredCandidates[0] || null;
  const second = scoredCandidates[1] || null;
  const uniqueMaximin = robustCoverageComplete
    && Boolean(best && (!second || best.worstCaseScore > second.worstCaseScore));
  const uniqueModeledMaximin = Boolean(best
    && (!second || best.evaluatedMinimumScore > second.evaluatedMinimumScore));
  const bestAcrossWorlds = worldBestHandles.length === hypothesisSet.scenarios.length
    && worldBestHandles.every(handle => handle != null && handle === worldBestHandles[0]);
  const recommendation = outcomeUnresolvedByKey.size ? {
    status: 'withheld_unresolved_action_outcomes',
    candidateHandle: null,
    unresolvedCandidates: [...outcomeUnresolvedByKey.entries()].map(([key, value]) => ({
      candidateHandle: candidateByKey.get(key).handle,
      reasonCode: value.reasonCode,
      unresolvedInputs: value.unresolvedInputs.slice()
    })),
    liveSubmissionAuthorized: false
  } : !scenarioCoverageComplete ? {
    status: 'withheld_incomplete_hypothesis_scenario_coverage',
    candidateHandle: null,
    liveSubmissionAuthorized: false
  } : !mechanicCoverageComplete && hypothesisSet.scenarios.length < 2 ? {
    status: 'baseline_diagnostic_only_unmodeled_mechanics',
    candidateHandle: null,
    modeledWorldCount: hypothesisSet.scenarios.length,
    unmodeledMechanics: coverage.unmodeledMechanics || [],
    liveSubmissionAuthorized: false
  } : !mechanicCoverageComplete && !uniqueModeledMaximin ? {
    status: 'withheld_conditional_maximin_tie_with_unmodeled_mechanics',
    candidateHandle: null,
    modeledWorldCount: hypothesisSet.scenarios.length,
    unmodeledMechanics: coverage.unmodeledMechanics || [],
    liveSubmissionAuthorized: false
  } : !mechanicCoverageComplete ? {
    status: 'conditional_candidate_with_unmodeled_mechanics',
    candidateHandle: best.candidateHandle,
    conditionalModeledScore: best.evaluatedMinimumScore,
    uniquelyBestInEveryModeledWorld: bestAcrossWorlds,
    mechanicCoverageComplete: false,
    modeledWorldCount: hypothesisSet.scenarios.length,
    unmodeledMechanics: coverage.unmodeledMechanics || [],
    qualification: 'conditional_on_enumerated_mechanics_unmodeled_states_remain',
    liveSubmissionAuthorized: false
  } : !uniqueMaximin ? {
    status: 'withheld_maximin_tie',
    candidateHandle: null,
    liveSubmissionAuthorized: false
  } : {
    status: 'conditional_live_candidate_in_incomplete_hypothesis_set',
    candidateHandle: best.candidateHandle,
    worstCaseScore: best.worstCaseScore,
    uniquelyBestInEveryWorld: bestAcrossWorlds,
    hypothesisSetComplete: false,
    modeledWorldCount: hypothesisSet.scenarios.length,
    qualification: 'not_qualified_source_and_legality_authorization_still_required',
    liveSubmissionAuthorized: false
  };
  return {
    schema: LIVE_RANKING_SCHEMA,
    status: 'conditional_live_analysis',
    candidateSetSource: 'caller_verified_current_viewer_legal_action_set',
    candidateSetUnchangedAcrossWorlds: true,
    hypothesisSet: {
      complete: false,
      probabilitiesAssigned: false,
      evidenceRefs: hiddenStateSet.evidenceRefs.slice(),
      scenarioCoverage: {
        complete: scenarioCoverageComplete,
        truncated: coverage.truncated === true,
        theoreticalScenarioCount: Number.isSafeInteger(coverage.theoreticalScenarioCount)
          ? coverage.theoreticalScenarioCount : hypothesisSet.scenarios.length,
        generatedScenarioCount: hypothesisSet.scenarios.length,
        optionCoverageComplete: coverage.optionCoverageComplete !== false,
        optionCoverageByGroup: coverage.optionCoverageByGroup || {}
      },
      mechanicCoverage: {
        complete: mechanicCoverageComplete,
        rankingScope: mechanicCoverageComplete ? 'all_enumerated_mechanics' : 'enumerated_mechanics_only_unmodeled_states_remain',
        unmodeledMechanics: coverage.unmodeledMechanics || []
      },
      assumptions: [...new Map(hypothesisSet.scenarios.flatMap(scenario =>
        (scenario.hypothesisTrace || []).map(row => [row.groupId + ':' + row.optionId, {
          assumption: String(row.assumption),
          evidenceClass: String(row.evidenceClass)
        }]))).values()]
    },
    worldCount: hypothesisSet.scenarios.length,
    probabilitiesAssigned: false,
    rankedCandidates,
    recommendation,
    liveSubmissionAuthorized: false
  };
}

module.exports = { buildLiveHypothesisSet, scoreLiveCandidatesAcrossHypotheses };
