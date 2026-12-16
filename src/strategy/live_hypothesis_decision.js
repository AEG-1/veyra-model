'use strict';

const HYPOTHESIS_SET_SCHEMA = 'veyra.live_mechanics_hypothesis_set.v1';
const LIVE_RANKING_SCHEMA = 'veyra.live_hypothesis_candidate_ranking.v1';
const LIVE_WORLD_CANDIDATE_SET_SCHEMA = 'veyra.live_mechanics_world_candidate_set.r267.v1';
const LIVE_WORLD_CANDIDATE_PROVIDER_IDENTITY_SCHEMA = 'veyra.live_mechanics_world_candidate_provider_identity.r267.v1';
const MAX_LIVE_WORLD_CANDIDATES = 256;
const MAX_LIVE_UNION_CANDIDATES = 512;
const { sha256Hex } = __require('src/core/sha256.js');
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
  // Outcome-knownness is world-dependent; it changes scoreability, not action identity.
  delete material.outcomeStatus;
  delete material.outcomeReasonCode;
  delete material.outcomeUnresolvedInputs;
  delete material.outcomeEvidence;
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
  if (Object.prototype.hasOwnProperty.call(recipient, 'aegisProtections')) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a hypothesis may not overwrite an explicitly observed Aegis ledger, including null or an empty array');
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

function validatePoisonTurnsPatch({ roster, unitId, path, op, value }) {
  if (!Array.isArray(path) || path.length !== 1 || path[0] !== 'poisonTurns' || op !== 'set') {
    fail('LIVE_HYPOTHESIS_PATCH_FIELD_UNSUPPORTED',
      'Poison hypothesis patches may only set the missing poisonTurns counter');
  }
  const recipient = roster.find(unit => String(unit.id) === String(unitId));
  if (!recipient) throw new TypeError('Poison hypothesis patch requires an existing recipient');
  const sourceFieldStates = recipient.sourceFieldStates;
  const poisonSourcePresent = ['poisonTurns', 'poisoned'].some(field =>
    Object.prototype.hasOwnProperty.call(recipient, field)
    || (sourceFieldStates && Object.prototype.hasOwnProperty.call(sourceFieldStates, field)
      && sourceFieldStates[field] !== 'absent'));
  if (poisonSourcePresent) {
    fail('LIVE_HYPOTHESIS_SOURCE_FIELD_ALREADY_PRESENT',
      'a Poison hypothesis may not overwrite any source-present poisonTurns or legacy poisoned field');
  }
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new TypeError('Poison hypothesis poisonTurns must be a nonnegative safe integer');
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
  const sourceFieldStates = recipient.sourceFieldStates;
  const bleedSourcePresent = ['bleedStacks', 'bleedTurns'].some(field =>
    Object.prototype.hasOwnProperty.call(recipient, field)
    || (sourceFieldStates && Object.prototype.hasOwnProperty.call(sourceFieldStates, field)
      && sourceFieldStates[field] !== 'absent'));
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
  const baseline = clone(baselineState);
  const baselineIdentity = rosterIdentity(baseline);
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
      for (const patch of option.patches) {
        record(patch, 'hypothesis patch');
        validateHypothesisPatch({ ...patch, roster: baseline });
      }
      return clone(option);
    });
    return { id: group.id, rationale: group.rationale, evidenceRefs: group.evidenceRefs.slice(), options };
  });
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
      hypothesisTrace: trace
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


function candidateOutcomeDisposition(action, label) {
  const outcomeStatus = action?.outcomeStatus;
  if (outcomeStatus == null) return null;
  if (outcomeStatus !== 'unresolved') {
    throw new TypeError(label + ' has an unsupported outcome status');
  }
  const inputs = action.outcomeUnresolvedInputs;
  if (typeof action.outcomeReasonCode !== 'string' || !action.outcomeReasonCode.trim()
      || !Array.isArray(inputs) || inputs.length === 0
      || inputs.some(value => typeof value !== 'string' || !value.trim())
      || new Set(inputs).size !== inputs.length) {
    throw new TypeError(label + ' has malformed unresolved-outcome metadata');
  }
  return {
    reasonCode: action.outcomeReasonCode,
    unresolvedInputs: inputs.slice(),
    evidence: typeof action.outcomeEvidence === 'string' && action.outcomeEvidence.trim()
      ? action.outcomeEvidence : null
  };
}

function validateWorldCandidateProviderIdentity(value, label) {
  record(value, label);
  if (value.schema !== LIVE_WORLD_CANDIDATE_PROVIDER_IDENTITY_SCHEMA
      || typeof value.id !== 'string' || !value.id.trim()
      || typeof value.version !== 'string' || !value.version.trim()
      || typeof value.configSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(value.configSha256)) {
    throw new TypeError(label + ' must bind an exact maintained Engine candidate-provider identity');
  }
  return {
    schema: value.schema,
    id: value.id,
    version: value.version,
    configSha256: value.configSha256.toLowerCase()
  };
}

function validateWorldCandidateSet({
  provided, scenario, worldIndex, actorId, providerIdentity
}) {
  record(provided, 'world candidate provider result');
  if (provided.schema !== LIVE_WORLD_CANDIDATE_SET_SCHEMA
      || provided.candidateDomain !== 'maintained_engine_supported_subset'
      || typeof provided.complete !== 'boolean'
      || typeof provided.evidence !== 'string' || !provided.evidence.trim()
      || !EVIDENCE_CLASSES.has(provided.evidenceClass)
      || !Array.isArray(provided.evidenceRefs) || provided.evidenceRefs.length === 0
      || provided.evidenceRefs.some(ref => typeof ref !== 'string' || !ref.trim())
      || new Set(provided.evidenceRefs).size !== provided.evidenceRefs.length
      || !Array.isArray(provided.actions)
      || provided.actions.length > MAX_LIVE_WORLD_CANDIDATES) {
    throw new TypeError('world candidate provider must return an explicit, bounded maintained-Engine subset with evidence');
  }
  const identity = validateWorldCandidateProviderIdentity(
    provided.providerIdentity, 'world candidate provider identity'
  );
  if (providerIdentity && stableJson(identity) !== stableJson(providerIdentity)) {
    fail('LIVE_HYPOTHESIS_WORLD_CANDIDATE_PROVIDER_MISMATCH',
      'every hypothesis world must use the same exact candidate-provider identity');
  }
  record(provided.coverage, 'world candidate provider coverage');
  const expectedEnumerationStatus = provided.complete ? 'complete' : 'incomplete';
  if (provided.coverage.completenessScope !== 'maintained_engine_supported_subset'
      || provided.coverage.enumerationStatus !== expectedEnumerationStatus) {
    throw new TypeError('world candidate coverage must state completeness only for the maintained supported subset');
  }
  const rosterIds = new Set(scenario.initialState.map(unit => String(unit.id)));
  const actionRows = provided.actions.map((action, index) => {
    record(action, 'world candidate action ' + index);
    if (String(action.actorId ?? '') !== actorId) {
      fail('LIVE_HYPOTHESIS_WORLD_CANDIDATE_ACTOR_MISMATCH',
        'a mechanics-world candidate must remain bound to the original decision actor');
    }
    const targetIds = action.targetIds == null
      ? (action.targetId == null ? [] : [action.targetId])
      : action.targetIds;
    if (!Array.isArray(targetIds)
        || targetIds.some(id => !rosterIds.has(String(id)))
        || new Set(targetIds.map(String)).size !== targetIds.length) {
      throw new TypeError('world candidate target references must be unique members of the unchanged roster');
    }
    const key = candidateIdentity(action);
    return { key, action };
  });
  if (new Set(actionRows.map(row => row.key)).size !== actionRows.length) {
    throw new TypeError('world candidate set contains duplicate execution-equivalent actions');
  }
  return {
    complete: provided.complete,
    evidence: provided.evidence,
    evidenceClass: provided.evidenceClass,
    evidenceRefs: provided.evidenceRefs.slice(),
    providerIdentity: identity,
    coverage: {
      completenessScope: provided.coverage.completenessScope,
      enumerationStatus: provided.coverage.enumerationStatus,
      unresolvedMechanics: Array.isArray(provided.coverage.unresolvedMechanics)
        ? provided.coverage.unresolvedMechanics.map(String) : []
    },
    actionRows
  };
}

function publicCandidateView(action, roster) {
  const positionById = new Map(roster.map((unit, index) => [
    String(unit.id),
    String(unit.side) + ':' + String(unit.position ?? unit.slot ?? index + 1)
  ]));
  const skill = typeof action.skill === 'string' ? action.skill : action.skill?.name;
  const targetIds = action.targetIds == null
    ? (action.targetId == null ? [] : [action.targetId]) : action.targetIds;
  const result = {
    skill: String(skill),
    kind: String(action.kind ?? action.skill?.kind ?? 'other'),
    targetRefs: targetIds.map(id => positionById.get(String(id)))
  };
  if (result.targetRefs.length === 1) result.targetRef = result.targetRefs[0];
  for (const field of ['mode', 'variant', 'targetCount', 'cost', 'tokenCost', 'resourceCost']) {
    const value = action[field] ?? action.skill?.[field];
    if (typeof value === 'string' || typeof value === 'boolean'
        || (typeof value === 'number' && Number.isFinite(value))) result[field] = value;
  }
  return result;
}

function scoreWorldSpecificLiveCandidateUnion({
  hypothesisSet, actorId, legalActions, scoreScenario, worldLegalActionsProvider,
  scoreBasis = 'caller_supplied_maintained_engine_scorer'
} = {}) {
  if (typeof worldLegalActionsProvider !== 'function') {
    throw new TypeError('worldLegalActionsProvider must enumerate supported candidates independently in each mechanics world');
  }
  if (typeof scoreBasis !== 'string' || !scoreBasis.trim()) {
    throw new TypeError('scoreBasis must identify the maintained per-world scoring basis');
  }
  const coverage = hypothesisSet.coverage;
  const hiddenStateSet = hypothesisSet.hiddenStateSet;
  const scenarioCoverageComplete = coverage.truncated === false
    && coverage.optionCoverageComplete !== false;
  const mechanicCoverageComplete = coverage.mechanicCoverageComplete !== false;
  const baselineState = hypothesisSet.scenarios[0].initialState;
  const baselineIdentity = rosterIdentity(baselineState);
  const baselineActor = baselineIdentity.find(unit => unit.id === actorId);
  if (!baselineActor) throw new TypeError('current actor is absent from the hypothesis baseline');
  const rootCandidateKeys = legalActions.map(candidateIdentity);
  if (new Set(rootCandidateKeys).size !== rootCandidateKeys.length) {
    throw new TypeError('caller-verified root candidate set contains duplicate stable execution identities');
  }
  for (const action of legalActions) {
    if (String(action.actorId ?? '') !== actorId) {
      fail('LIVE_HYPOTHESIS_ROOT_CANDIDATE_ACTOR_MISMATCH',
        'the caller-verified root candidate set must belong to the original decision actor');
    }
  }
  const rootOutcomeUnresolvedByKey = new Map();
  legalActions.forEach((action, index) => {
    const disposition = candidateOutcomeDisposition(action, 'root legal action ' + index);
    if (disposition) rootOutcomeUnresolvedByKey.set(rootCandidateKeys[index], disposition);
  });

  const candidateByKey = new Map();
  legalActions.forEach((action, index) => {
    const key = rootCandidateKeys[index];
    candidateByKey.set(key, {
      key,
      rootVerified: true,
      rootCandidateIndex: index,
      candidateHandle: 'candidate:' + index,
      actionView: publicCandidateView(action, baselineState),
      worldRows: [],
      scores: [],
      ranks: []
    });
  });

  const worldResults = [];
  let commonProviderIdentity = null;
  let totalWorldCandidateCells = 0;
  for (const [worldIndex, scenario] of hypothesisSet.scenarios.entries()) {
    const identity = rosterIdentity(scenario.initialState);
    if (stableJson(identity) !== stableJson(baselineIdentity)) {
      fail('LIVE_HYPOTHESIS_ACTOR_IDENTITY_MISMATCH',
        'live hypothesis worlds cannot change actor identity, side or roster position');
    }
    const providerRoster = clone(scenario.initialState);
    const beforeProviderState = stableJson(providerRoster);
    const provided = worldLegalActionsProvider({
      initialState: providerRoster,
      actorId,
      scenario: Object.freeze({
        scenarioId: String(scenario.scenarioId),
        hypothesisTrace: clone(scenario.hypothesisTrace || []),
        hypothesisOnly: true
      }),
      worldIndex
    });
    if (provided && typeof provided.then === 'function') {
      throw new TypeError('worldLegalActionsProvider must be synchronous');
    }
    if (stableJson(providerRoster) !== beforeProviderState) {
      fail('LIVE_HYPOTHESIS_WORLD_PROVIDER_MUTATED_STATE',
        'world candidate enumeration must be read-only; mechanics changes belong in the hypothesis clone');
    }
    const normalized = validateWorldCandidateSet({
      provided,
      scenario,
      worldIndex,
      actorId,
      providerIdentity: commonProviderIdentity
    });
    if (commonProviderIdentity == null) commonProviderIdentity = normalized.providerIdentity;
    totalWorldCandidateCells += normalized.actionRows.length;
    if (totalWorldCandidateCells > 32768) {
      throw new RangeError('live hypothesis world-candidate workload exceeds 32,768 world/action cells');
    }

    const worldCandidateMap = new Map();
    for (const { key, action } of normalized.actionRows) {
      if (!candidateByKey.has(key)) {
        if (candidateByKey.size >= MAX_LIVE_UNION_CANDIDATES) {
          throw new RangeError('live hypothesis candidate union exceeds 512 distinct action possibilities');
        }
        candidateByKey.set(key, {
          key,
          rootVerified: false,
          rootCandidateIndex: null,
          candidateHandle: null,
          actionView: publicCandidateView(action, scenario.initialState),
          worldRows: [],
          scores: [],
          ranks: []
        });
      }
      worldCandidateMap.set(key, {
        action,
        outcome: candidateOutcomeDisposition(action, 'world candidate ' + worldIndex),
        status: null,
        score: null,
        rank: null,
        reasonCode: null
      });
    }

    const worldActions = normalized.actionRows.map(row => row.action);
    const scoreableActions = worldActions.filter(action =>
      candidateOutcomeDisposition(action, 'world candidate ' + worldIndex) == null);
    const worldScores = [];
    if (scoreableActions.length > 0) {
      const scoreResult = scoreScenario({
        initialState: clone(scenario.initialState),
        legalActions: clone(scoreableActions),
        scenario: Object.freeze({
          scenarioId: String(scenario.scenarioId),
          hypothesisTrace: clone(scenario.hypothesisTrace || []),
          hypothesisOnly: true
        }),
        worldIndex
      });
      if (scoreResult && typeof scoreResult.then === 'function') {
        throw new TypeError('live hypothesis scoreScenario must be synchronous');
      }
      if (!scoreResult || !Array.isArray(scoreResult.rankedActions)
          || scoreResult.rankedActions.length !== scoreableActions.length) {
        throw new TypeError('live hypothesis world did not score every outcome-resolvable action in its own candidate set');
      }
      const scoreableKeySet = new Set(scoreableActions.map(candidateIdentity));
      const seen = new Set();
      for (const row of scoreResult.rankedActions) {
        if (!row || !row.action) throw new TypeError('live hypothesis world returned a malformed candidate score row');
        const key = candidateIdentity(row.action);
        if (!scoreableKeySet.has(key) || seen.has(key)) {
          throw new TypeError('live hypothesis scorer changed its world-specific candidate set');
        }
        seen.add(key);
        const target = worldCandidateMap.get(key);
        if (row.rankingEligible === false || !Number.isFinite(row.decisionScore)) {
          target.status = 'present_but_unscorable';
          target.reasonCode = typeof row.decisionBasis === 'string' && row.decisionBasis.trim()
            ? row.decisionBasis : 'engine_outcome_not_rankable';
        } else {
          target.status = 'present_and_scored';
          target.score = row.decisionScore;
          worldScores.push({ key, score: row.decisionScore });
        }
      }
      if (seen.size !== scoreableActions.length) {
        throw new TypeError('live hypothesis scorer omitted an action from its own world-specific candidate set');
      }
    }
    for (const entry of worldCandidateMap.values()) {
      if (entry.outcome) {
        entry.status = 'present_outcome_unresolved';
        entry.reasonCode = entry.outcome.reasonCode;
      } else if (entry.status == null) {
        entry.status = 'present_but_unscorable';
        entry.reasonCode = 'engine_world_score_missing';
      }
    }
    worldScores.sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
    const rankByKey = new Map(worldScores.map((row, index) => [row.key, index + 1]));
    for (const [key, row] of worldCandidateMap) {
      if (row.status === 'present_and_scored') row.rank = rankByKey.get(key) ?? null;
    }
    const bestScore = worldScores[0]?.score ?? null;
    const bestRows = bestScore == null ? [] : worldScores.filter(row => row.score === bestScore);
    worldResults.push({
      scenarioId: String(scenario.scenarioId),
      worldIndex,
      complete: normalized.complete,
      providerIdentity: normalized.providerIdentity,
      evidence: normalized.evidence,
      evidenceClass: normalized.evidenceClass,
      evidenceRefs: normalized.evidenceRefs,
      coverage: normalized.coverage,
      assumptions: (scenario.hypothesisTrace || []).map(row => ({
        groupId: String(row.groupId),
        optionId: String(row.optionId),
        assumption: String(row.assumption),
        evidenceClass: String(row.evidenceClass),
        evidenceRefs: Array.isArray(row.evidenceRefs) ? row.evidenceRefs.slice() : []
      })),
      candidateCount: worldActions.length,
      scoredCandidateCount: worldScores.length,
      bestCandidateKey: bestRows.length === 1 ? bestRows[0].key : null,
      worldSetKey: [...worldCandidateMap.keys()].sort().join('\n'),
      candidateMap: worldCandidateMap
    });
  }

  const worldCandidateSetsComplete = worldResults.every(world => world.complete);
  const robustCoverageComplete = scenarioCoverageComplete
    && mechanicCoverageComplete && worldCandidateSetsComplete;
  const allKeys = [...candidateByKey.keys()];
  const derivedKeys = allKeys.filter(key => !candidateByKey.get(key).rootVerified)
    .sort((a, b) => a.localeCompare(b));
  const orderedKeys = [
    ...rootCandidateKeys,
    ...derivedKeys
  ];
  derivedKeys.forEach((key, index) => {
    candidateByKey.get(key).candidateHandle = 'hypothesis-candidate:' + index;
  });

  const rankedCandidates = orderedKeys.map(key => {
    const candidate = candidateByKey.get(key);
    const perWorld = worldResults.map(world => {
      const row = world.candidateMap.get(key);
      if (row) {
        return {
          scenarioId: world.scenarioId,
          status: row.status,
          availabilityStatus: 'present_in_maintained_engine_supported_subset',
          legalityAuthority: 'engine_hypothesis_candidate_not_server_authenticated',
          score: row.score,
          rank: row.rank,
          reasonCode: row.reasonCode,
          evidenceClass: world.evidenceClass,
          evidenceRefs: world.evidenceRefs.slice(),
          assumptions: world.assumptions
        };
      }
      return {
        scenarioId: world.scenarioId,
        status: world.complete
          ? 'not_returned_by_complete_supported_subset'
          : 'unknown_not_enumerated_in_incomplete_subset',
        availabilityStatus: world.complete
          ? 'not_returned_in_supported_engine_subset'
          : 'unknown_due_to_incomplete_enumeration',
        legalityAuthority: 'not_established',
        score: null,
        rank: null,
        reasonCode: null,
        evidenceClass: world.evidenceClass,
        evidenceRefs: world.evidenceRefs.slice(),
        assumptions: world.assumptions
      };
    });
    const scored = perWorld.filter(row => row.status === 'present_and_scored');
    const scoreMin = scored.length ? Math.min(...scored.map(row => row.score)) : null;
    const scoreMax = scored.length ? Math.max(...scored.map(row => row.score)) : null;
    const rankValues = scored.map(row => row.rank).filter(Number.isSafeInteger);
    const allWorldsScored = perWorld.length === worldResults.length
      && perWorld.every(row => row.status === 'present_and_scored');
    const rootOutcome = rootOutcomeUnresolvedByKey.get(key) || null;
    const resultRow = {
      candidateHandle: candidate.candidateHandle,
      rootVerified: candidate.rootVerified,
      rootCandidateIndex: candidate.rootCandidateIndex,
      action: candidate.actionView,
      rootOutcomeUnresolved: rootOutcome != null,
      presenceByWorld: perWorld,
      presentWorldCount: perWorld.filter(row => row.status.startsWith('present_')).length,
      scoredWorldCount: scored.length,
      scoreRange: scored.length ? { min: scoreMin, max: scoreMax } : null,
      evaluatedMinimumScore: scoreMin,
      worstCaseScore: robustCoverageComplete && allWorldsScored ? scoreMin : null,
      bestCaseScore: scoreMax,
      rankRange: rankValues.length ? {
        best: Math.min(...rankValues),
        worst: Math.max(...rankValues)
      } : null,
      worldCount: scored.length,
      robustlyAvailableAndScoredInEveryWorld: robustCoverageComplete
        && allWorldsScored && rootOutcome == null,
      evidenceClasses: [...new Set(perWorld.map(row => row.evidenceClass))],
      evidenceRefs: [...new Set(perWorld.flatMap(row => row.evidenceRefs))].sort()
    };
    return resultRow;
  }).sort((a, b) => {
    if (a.robustlyAvailableAndScoredInEveryWorld !== b.robustlyAvailableAndScoredInEveryWorld) {
      return a.robustlyAvailableAndScoredInEveryWorld ? -1 : 1;
    }
    const left = a.worstCaseScore ?? a.evaluatedMinimumScore ?? -Infinity;
    const right = b.worstCaseScore ?? b.evaluatedMinimumScore ?? -Infinity;
    return right - left
      || Number(b.rootVerified) - Number(a.rootVerified)
      || a.candidateHandle.localeCompare(b.candidateHandle);
  });
  const robustUnion = rankedCandidates.filter(row => row.robustlyAvailableAndScoredInEveryWorld);
  const bestRobustUnion = robustUnion[0] || null;
  const secondRobustUnion = robustUnion[1] || null;
  const uniqueRobustUnionLeader = Boolean(bestRobustUnion
    && (!secondRobustUnion || bestRobustUnion.worstCaseScore > secondRobustUnion.worstCaseScore));
  const bestEvaluated = rankedCandidates.find(row => row.scoredWorldCount > 0) || null;
  const unresolvedRoot = rootOutcomeUnresolvedByKey.size > 0;
  let recommendation;
  if (!scenarioCoverageComplete) {
    recommendation = {
      status: 'withheld_incomplete_hypothesis_scenario_coverage',
      candidateHandle: null,
      liveSubmissionAuthorized: false
    };
  } else if (!worldCandidateSetsComplete) {
    recommendation = {
      status: 'withheld_incomplete_world_candidate_enumeration',
      candidateHandle: null,
      liveSubmissionAuthorized: false
    };
  } else if (unresolvedRoot) {
    recommendation = {
      status: 'withheld_unresolved_root_candidate_outcomes',
      candidateHandle: null,
      unresolvedCandidates: [...rootOutcomeUnresolvedByKey.entries()].map(([key, value]) => ({
        candidateHandle: candidateByKey.get(key).candidateHandle,
        reasonCode: value.reasonCode,
        unresolvedInputs: value.unresolvedInputs.slice()
      })),
      liveSubmissionAuthorized: false
    };
  } else if (!uniqueRobustUnionLeader) {
    recommendation = {
      status: 'withheld_no_unique_robust_union_leader',
      candidateHandle: null,
      liveSubmissionAuthorized: false
    };
  } else if (!bestRobustUnion.rootVerified) {
    recommendation = {
      status: 'withheld_non_root_candidate_union_leader',
      candidateHandle: null,
      bestConditionalUnionCandidateHandle: bestRobustUnion.candidateHandle,
      liveSubmissionAuthorized: false
    };
  } else if (!mechanicCoverageComplete) {
    recommendation = {
      status: 'conditional_root_candidate_with_unmodeled_mechanics',
      candidateHandle: bestRobustUnion.candidateHandle,
      worstCaseScore: bestRobustUnion.worstCaseScore,
      unmodeledMechanics: coverage.unmodeledMechanics || [],
      qualification: 'conditional_on_unmodeled_mechanics_remaining',
      liveSubmissionAuthorized: false
    };
  } else {
    recommendation = {
      status: 'conditional_root_candidate_in_incomplete_hypothesis_set',
      candidateHandle: bestRobustUnion.candidateHandle,
      worstCaseScore: bestRobustUnion.worstCaseScore,
      uniquelyBestInEveryWorld: worldResults.every(world =>
        world.bestCandidateKey === worldResults[0]?.bestCandidateKey),
      qualification: 'not_qualified_source_and_server_legality_authentication_still_required',
      liveSubmissionAuthorized: false
    };
  }

  const core = {
    schema: LIVE_RANKING_SCHEMA,
    candidateAnalysis: 'world_specific_mechanics_candidate_union',
    status: 'conditional_live_analysis',
    candidateSetSource: 'caller_verified_root_set_plus_per_world_maintained_engine_supported_subset',
    rootCandidateSetUnchanged: true,
    candidateSetUnchangedAcrossWorlds: false,
    candidateDomain: 'maintained_engine_supported_subset',
    providerIdentity: commonProviderIdentity,
    rootCandidateCount: legalActions.length,
    candidateUnionCount: rankedCandidates.length,
    worldCount: worldResults.length,
    worldCandidateSetsComplete,
    scenarioCoverageComplete,
    mechanicCoverageComplete,
    robustCoverageComplete,
    totalWorldCandidateCells,
    probabilitiesAssigned: false,
    sourceDecisionBinding: {
      actorId,
      side: baselineActor.side,
      rootStateSha256: sha256Hex(baselineState),
      rootCandidateSetSha256: sha256Hex(legalActions),
      rootCandidateCount: legalActions.length
    },
    scoreBasis,
    worldCandidateSets: worldResults.map(world => ({
      scenarioId: world.scenarioId,
      complete: world.complete,
      candidateCount: world.candidateCount,
      scoredCandidateCount: world.scoredCandidateCount,
      providerIdentity: world.providerIdentity,
      evidence: world.evidence,
      evidenceClass: world.evidenceClass,
      evidenceRefs: world.evidenceRefs.slice(),
      coverage: world.coverage,
      assumptions: world.assumptions
    })),
    rankedCandidates,
    diagnostics: {
      bestEvaluatedCandidateHandle: bestEvaluated?.candidateHandle ?? null,
      bestRobustUnionCandidateHandle: bestRobustUnion?.candidateHandle ?? null,
      bestRobustUnionCandidateIsRootVerified: bestRobustUnion?.rootVerified === true
    },
    recommendation,
    legalityQualification: {
      rootCandidateSetServerAuthenticated: false,
      hypothesisWorldCandidateSetsServerAuthenticated: false,
      perWorldAbsenceMeansNotReturnedBySupportedEngineSubsetOnly: true,
      liveSubmissionAuthorized: false
    },
    liveSubmissionAuthorized: false
  };
  return { ...core, analysisSha256: sha256Hex(core) };
}

function scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet,
  actorId,
  legalActions,
  scoreScenario,
  worldLegalActionsProvider = null,
  scoreBasis
} = {}) {
  if (!hypothesisSet || !Array.isArray(hypothesisSet.scenarios) || hypothesisSet.scenarios.length < 1) {
    throw new TypeError('hypothesisSet must contain at least one live decision world');
  }
  if (!Array.isArray(legalActions) || legalActions.length === 0) {
    throw new TypeError('legalActions must be the nonempty current-viewer candidate set');
  }
  if (typeof scoreScenario !== 'function') throw new TypeError('scoreScenario must be the maintained policy scorer');
  if (worldLegalActionsProvider != null) {
    if (typeof worldLegalActionsProvider !== 'function') {
      throw new TypeError('worldLegalActionsProvider must be a synchronous per-world Engine candidate enumerator');
    }
    const coverage = hypothesisSet.coverage;
    if (!coverage || coverage.truncated !== false
        || coverage.generatedScenarioCount !== hypothesisSet.scenarios.length
        || coverage.theoreticalScenarioCount !== coverage.generatedScenarioCount) {
      fail('LIVE_HYPOTHESIS_SCENARIO_COVERAGE_INCOMPLETE',
        'world-specific candidate union refuses truncated or inconsistent scenario coverage');
    }
    const hiddenStateSet = hypothesisSet.hiddenStateSet;
    if (!hiddenStateSet || hiddenStateSet.schema !== 'veyra.research.hidden_state_completion_set.r267.v1'
        || hiddenStateSet.complete !== false || hiddenStateSet.probabilitiesAssigned !== false) {
      throw new TypeError('live hypothesis set must remain explicitly incomplete and probability-free');
    }
    const baselineIdentity = rosterIdentity(hypothesisSet.scenarios[0].initialState);
    const baselineActor = baselineIdentity.find(unit => unit.id === String(actorId));
    if (!baselineActor) throw new TypeError('current actor is absent from the hypothesis baseline');
    return scoreWorldSpecificLiveCandidateUnion({
      hypothesisSet,
      actorId: String(actorId),
      legalActions,
      scoreScenario,
      worldLegalActionsProvider,
      scoreBasis: scoreBasis || 'caller_supplied_maintained_engine_scorer'
    });
  }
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
    const result = scoreScenario({
      initialState: clone(scenario.initialState),
      legalActions: clone(scoreableActions),
      scenario: Object.freeze({
        scenarioId: String(scenario.scenarioId),
        hypothesisTrace: clone(scenario.hypothesisTrace || []),
        hypothesisOnly: true
      }),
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
