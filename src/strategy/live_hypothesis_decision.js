'use strict';

const HYPOTHESIS_SET_SCHEMA = 'veyra.live_mechanics_hypothesis_set.v1';
const LIVE_RANKING_SCHEMA = 'veyra.live_hypothesis_candidate_ranking.v2';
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
  delete material.outcomeStatus;
  delete material.outcomeReasonCode;
  delete material.outcomeUnresolvedInputs;
  delete material.outcomeEvidence;
  delete material.hypothesisCandidateEvidence;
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
    const normalized = {
      mechanic: item.mechanic,
      recipientId: item.recipientId,
      ...(item.sourceActorId == null ? {} : { sourceActorId: item.sourceActorId }),
      disposition: item.disposition,
      rationale: item.rationale,
      eventLogIds: [...new Set(item.eventLogIds)].sort((a, b) => a - b),
      evidenceRefs: [...new Set(item.evidenceRefs)].sort()
    };
    if (item.sourceObservations != null) {
      if (!Array.isArray(item.sourceObservations) || item.sourceObservations.length === 0) {
        throw new TypeError('unmodeled sourceObservations must be a nonempty array');
      }
      normalized.sourceObservations = item.sourceObservations.map((observation, observationIndex) => {
        record(observation, 'unmodeledMechanics[' + index + '].sourceObservations[' + observationIndex + ']');
        const logId = observation.logId;
        const field = observation.effectField;
        const paths = observation.sourcePaths;
        const prefix = 'new_logs[id=' + logId + '].details.';
        if (!Number.isSafeInteger(logId) || logId < 1 || !normalized.eventLogIds.includes(logId)
            || !['passive', 'status'].includes(observation.kind)
            || observation.source !== 'pvp_battle_state.php'
            || !['effect', 'curse', 'status'].includes(field)
            || observation.effectFieldState !== 'nonempty_string'
            || observation.temporalScope !== 'event_application_or_refresh_requires_lifecycle_reducer'
            || observation.actorRole !== 'logged_event_actor'
            || observation.targetRole !== 'logged_event_target_only_not_confirmed_taunt_aura_holder'
            || observation.applicationOutcome !== 'not_established'
            || !paths || typeof paths !== 'object' || Array.isArray(paths)
            || paths.actor !== prefix + 'actor'
            || paths.target !== prefix + 'target'
            || paths.effect !== prefix + 'formula.' + field) {
          throw new TypeError('unmodeled source observations require exact R246 Taunt actor/target/effect source paths');
        }
        return {
          logId,
          kind: observation.kind,
          source: observation.source,
          sourcePaths: {
            actor: paths.actor,
            target: paths.target,
            effect: paths.effect
          },
          effectField: field,
          effectFieldState: observation.effectFieldState,
          temporalScope: observation.temporalScope,
          actorRole: observation.actorRole,
          targetRole: observation.targetRole,
          applicationOutcome: observation.applicationOutcome
        };
      }).sort((a, b) => a.logId - b.logId);
    }
    return normalized;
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

function scoreLiveCandidatesAcrossHypotheses({
  hypothesisSet,
  actorId,
  legalActions,
  legalActionsForScenario = null,
  scoreScenario
} = {}) {
  if (!hypothesisSet || !Array.isArray(hypothesisSet.scenarios) || hypothesisSet.scenarios.length < 1) {
    throw new TypeError('hypothesisSet must contain at least one live decision world');
  }
  if (!Array.isArray(legalActions) || legalActions.length === 0) {
    throw new TypeError('legalActions must be the nonempty current-viewer candidate set');
  }
  if (legalActionsForScenario != null && typeof legalActionsForScenario !== 'function') {
    throw new TypeError('legalActionsForScenario must be a synchronous per-world candidate provider');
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
  function ownDecisionMetadata(actions) {
    const descriptor = Object.getOwnPropertyDescriptor(actions, '_nativeDecisionMetadata');
    return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? descriptor.value : null;
  }
  function candidateDispositionForWorld(action, metadata, available) {
    if (!metadata || !Array.isArray(metadata.skillDispositionReport)) return null;
    const skillName = typeof action?.skill === 'string'
      ? action.skill : action?.skill?.name;
    const rows = metadata.skillDispositionReport.filter(row =>
      String(row?.skillName ?? '') === String(skillName ?? ''));
    if (rows.length !== 1) return { status: 'unresolved_provider_disposition' };
    const row = rows[0];
    const targetId = action?.targetId == null ? null : String(action.targetId);
    const coverage = row.targetCoverage;
    const eligibleTargets = Array.isArray(coverage?.eligibleUnitIds)
      ? coverage.eligibleUnitIds.map(String) : [];
    const excludedTargets = Array.isArray(coverage?.excludedUnits)
      ? coverage.excludedUnits : [];
    const excludedTarget = targetId == null ? null : excludedTargets.find(item =>
      String(item?.unitId ?? '') === targetId);
    const targetDisposition = targetId == null ? null
      : eligibleTargets.includes(targetId) ? { status: 'eligible' }
        : excludedTarget ? {
          status: 'excluded',
          reasonCode: excludedTarget.reasonCode ?? null,
          reason: excludedTarget.reason ?? null
        } : { status: 'not_materialized' };
    if (!available) {
      return {
        status: 'not_available',
        skillStatus: row.status ?? null,
        reasonCode: row.reasonCode ?? null,
        reason: row.reason ?? null,
        unresolvedGates: Array.isArray(row.unresolvedGates)
          ? row.unresolvedGates.slice() : [],
        targetDisposition
      };
    }
    const gates = action?.legalityEvidence?.availabilityGates;
    const gateStatus = gates && typeof gates === 'object' && !Array.isArray(gates)
      ? Object.fromEntries(Object.entries(gates).map(([name, gate]) => [name, {
        status: gate?.status ?? null,
        reasonCode: gate?.reasonCode ?? null,
        reason: gate?.reason ?? null
      }]))
      : null;
    return {
      status: action?.outcomeStatus === 'unresolved' ? 'outcome_unresolved' : 'available',
      legalityStatus: 'verified_current_viewer_provider',
      skillStatus: row.status ?? null,
      targetDisposition,
      availabilityGates: gateStatus,
      ...(action?.outcomeStatus === 'unresolved' ? {
        outcomeReasonCode: action.outcomeReasonCode,
        outcomeUnresolvedInputs: Array.isArray(action.outcomeUnresolvedInputs)
          ? action.outcomeUnresolvedInputs.slice() : []
      } : {})
    };
  }
  const baselineCandidateKeys = legalActions.map(candidateIdentity);
  if (new Set(baselineCandidateKeys).size !== baselineCandidateKeys.length) {
    throw new TypeError('live legal-action set contains duplicate stable execution identities');
  }
  const baselineCandidateKeySet = new Set(baselineCandidateKeys);
  const candidateByKey = new Map();
  const perCandidate = new Map();
  const worldBestHandles = [];
  const worldCandidateKeys = [];
  const worldCandidateCounts = [];
  const worldCandidateMetadata = [];
  function retainCandidate(key, action) {
    let aggregate = perCandidate.get(key);
    if (!aggregate) {
      const handle = 'candidate:' + perCandidate.size;
      aggregate = {
        handle,
        inputOrder: perCandidate.size,
        baselinePresent: baselineCandidateKeySet.has(key),
        scores: [],
        ranks: [],
        availabilityByWorld: worldCandidateCounts.map((world, priorIndex) => ({
          scenarioId: world.scenarioId,
          status: 'not_available',
          hypothesisTrace: clone(hypothesisSet.scenarios[priorIndex].hypothesisTrace || []),
          candidateDisposition: candidateDispositionForWorld(
            action, worldCandidateMetadata[priorIndex], false)
        }))
      };
      perCandidate.set(key, aggregate);
      candidateByKey.set(key, { handle, action });
    }
    return aggregate;
  }
  baselineCandidateKeys.forEach((key, index) => retainCandidate(key, legalActions[index]));

  for (const [worldIndex, scenario] of hypothesisSet.scenarios.entries()) {
    const initialState = clone(scenario.initialState);
    const worldActions = legalActionsForScenario == null
      ? clone(legalActions)
      : legalActionsForScenario({
        initialState: clone(initialState),
        legalActions: clone(legalActions),
        scenario: Object.freeze({
          scenarioId: String(scenario.scenarioId),
          hypothesisTrace: clone(scenario.hypothesisTrace || []),
          hypothesisOnly: true
        }),
        worldIndex
      });
    if (worldActions && typeof worldActions.then === 'function') {
      throw new TypeError('live hypothesis legalActionsForScenario must be synchronous');
    }
    if (!Array.isArray(worldActions)) {
      throw new TypeError('live hypothesis world did not return a candidate array');
    }
    const worldKeys = worldActions.map((action, index) => {
      if (action?.actorId != null && String(action.actorId) !== String(actorId)) {
        throw new TypeError('live hypothesis world candidate belongs to another actor');
      }
      return candidateIdentity(action);
    });
    if (new Set(worldKeys).size !== worldKeys.length) {
      throw new TypeError('live hypothesis world contains duplicate stable candidate identities');
    }
    const worldKeySet = new Set(worldKeys);
    const worldActionByKey = new Map(worldKeys.map((key, index) => [key, worldActions[index]]));
    const worldMetadata = ownDecisionMetadata(worldActions);
    worldCandidateKeys.push(worldKeys);
    worldActions.forEach((action, index) => retainCandidate(worldKeys[index], action));
    worldCandidateMetadata.push(worldMetadata);

    const outcomeUnresolvedByKey = new Map();
    worldActions.forEach((action, index) => {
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
      outcomeUnresolvedByKey.set(worldKeys[index], {
        reasonCode: action.outcomeReasonCode,
        unresolvedInputs: inputs.slice()
      });
    });
    const worldAvailabilityByKey = new Map();
    for (const [key, aggregate] of perCandidate.entries()) {
      const unresolvedOutcome = outcomeUnresolvedByKey.get(key);
      const availability = {
        scenarioId: String(scenario.scenarioId),
        status: !worldKeySet.has(key) ? 'not_available'
          : unresolvedOutcome ? 'outcome_unresolved' : 'available',
        hypothesisTrace: clone(scenario.hypothesisTrace || []),
        candidateDisposition: candidateDispositionForWorld(
          worldActionByKey.get(key) || candidateByKey.get(key).action,
          worldMetadata, worldKeySet.has(key)),
        ...(unresolvedOutcome ? {
          reasonCode: unresolvedOutcome.reasonCode,
          unresolvedInputs: unresolvedOutcome.unresolvedInputs.slice()
        } : {})
      };
      aggregate.availabilityByWorld.push(availability);
      if (worldKeySet.has(key)) worldAvailabilityByKey.set(key, availability);
    }
    const scoreableCandidateKeys = worldKeys.filter(key => !outcomeUnresolvedByKey.has(key));
    const scoreableCandidateKeySet = new Set(scoreableCandidateKeys);
    const scoreableActions = worldActions.filter((action, index) =>
      !outcomeUnresolvedByKey.has(worldKeys[index]));
    const worldCount = {
      scenarioId: String(scenario.scenarioId),
      candidateCount: worldActions.length,
      scoreableCandidateCount: scoreableActions.length,
      scoredCandidateCount: 0,
      engineUnscorableCandidateCount: 0,
      outcomeUnresolvedCandidateCount: outcomeUnresolvedByKey.size
    };
    worldCandidateCounts.push(worldCount);
    if (scoreableCandidateKeys.length === 0) {
      worldBestHandles.push(null);
      continue;
    }
    const result = scoreScenario({
      initialState,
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
      throw new TypeError('live hypothesis world did not score its complete outcome-resolvable candidate set');
    }
    const seen = new Set();
    const rows = result.rankedActions.map(row => {
      if (!row || !row.action) {
        throw new TypeError('live hypothesis world returned a malformed candidate score row');
      }
      const key = candidateIdentity(row.action);
      if (!scoreableCandidateKeySet.has(key) || seen.has(key)) {
        throw new TypeError('live hypothesis world changed its outcome-resolvable candidate set');
      }
      seen.add(key);
      if (row.rankingEligible === false) {
        const availability = worldAvailabilityByKey.get(key);
        if (!availability) throw new Error('live hypothesis candidate is missing its world availability receipt');
        const decisionBasis = typeof row.decisionBasis === 'string' && row.decisionBasis.trim()
          ? row.decisionBasis : null;
        const inputValidationCode = typeof row.inputValidation?.code === 'string'
          ? row.inputValidation.code : null;
        const reasonCode = inputValidationCode
          || (typeof row.deterministic?.reasonCode === 'string' ? row.deterministic.reasonCode : null)
          || decisionBasis || 'engine_outcome_not_rankable';
        const unresolvedSource = Array.isArray(row.procResolutionUncertainty)
          ? row.procResolutionUncertainty
          : (Array.isArray(row.deterministic?.unresolvedInputs)
              ? row.deterministic.unresolvedInputs : []);
        const unresolvedInputs = [...new Set(unresolvedSource.map(item =>
          typeof item === 'string' ? item
            : (item && typeof item.field === 'string' ? item.field : null)
        ).filter(value => typeof value === 'string' && value.trim()))].sort();
        availability.status = 'outcome_unresolved';
        availability.reasonCode = reasonCode;
        availability.unresolvedInputs = unresolvedInputs;
        availability.scoringDisposition = {
          status: 'unscorable_engine_outcome',
          reasonCode,
          ...(decisionBasis ? { decisionBasis } : {}),
          ...(inputValidationCode ? { inputValidationCode } : {})
        };
        worldCount.engineUnscorableCandidateCount += 1;
        return null;
      }
      if (!Number.isFinite(row.decisionScore)) {
        throw new TypeError('live hypothesis world returned an invalid candidate score');
      }
      return { key, score: row.decisionScore };
    });
    if (seen.size !== scoreableCandidateKeys.length) {
      throw new TypeError('live hypothesis world did not score its complete outcome-resolvable candidate set');
    }
    const scoredRows = rows.filter(Boolean)
      .sort((a, b) => b.score - a.score || a.key.localeCompare(b.key));
    worldCount.scoredCandidateCount = scoredRows.length;
    const bestScore = scoredRows[0]?.score ?? null;
    const bestRows = bestScore == null ? [] : scoredRows.filter(row => row.score === bestScore);
    worldBestHandles.push(bestRows.length === 1 ? candidateByKey.get(bestRows[0].key).handle : null);
    scoredRows.forEach((row, rankIndex) => {
      const aggregate = perCandidate.get(row.key);
      aggregate.scores.push(row.score);
      aggregate.ranks.push(rankIndex + 1);
    });
  }

  const availabilitySetsEqual = worldCandidateKeys.length === hypothesisSet.scenarios.length
    && worldCandidateKeys.every(keys => stableJson([...keys].sort())
      === stableJson([...worldCandidateKeys[0]].sort()));
  const rankedCandidates = [...perCandidate.entries()].map(([key, row]) => {
    const availableWorldCount = row.availabilityByWorld.filter(world =>
      world.status !== 'not_available').length;
    const outcomeUnresolvedWorldCount = row.availabilityByWorld.filter(world =>
      world.status === 'outcome_unresolved').length;
    const availabilityStatus = availableWorldCount === hypothesisSet.scenarios.length
      ? 'always_available'
      : availableWorldCount > 0 ? 'conditionally_available' : 'not_available_in_enumerated_worlds';
    const allAvailableOutcomesUnresolved = availableWorldCount > 0
      && outcomeUnresolvedWorldCount === availableWorldCount;
    const status = row.scores.length > 0 ? 'ranked'
      : allAvailableOutcomesUnresolved ? 'outcome_unresolved' : 'not_scored';
    const scoreMin = row.scores.length ? Math.min(...row.scores) : null;
    const scoreMax = row.scores.length ? Math.max(...row.scores) : null;
    const rankMin = row.ranks.length ? Math.min(...row.ranks) : null;
    const rankMax = row.ranks.length ? Math.max(...row.ranks) : null;
    const presentInEveryWorld = availabilityStatus === 'always_available'
      && row.scores.length === hypothesisSet.scenarios.length
      && outcomeUnresolvedWorldCount === 0;
    return {
      candidateHandle: row.handle,
      status,
      candidateOrigin: row.baselinePresent ? 'baseline_current_viewer_candidate' : 'hypothesis_derived_candidate',
      availabilityStatus,
      availableWorldCount,
      unavailableWorldCount: hypothesisSet.scenarios.length - availableWorldCount,
      outcomeUnresolvedWorldCount,
      scoreRange: scoreMin == null ? null : { min: scoreMin, max: scoreMax },
      evaluatedMinimumScore: scoreMin,
      worstCaseScore: robustCoverageComplete && presentInEveryWorld ? scoreMin : null,
      bestCaseScore: scoreMax,
      rankRange: rankMin == null ? null : { best: rankMin, worst: rankMax },
      worstRank: rankMax,
      worldCount: row.scores.length,
      availabilityByWorld: row.availabilityByWorld,
      inputOrder: row.inputOrder
    };
  }).sort((a, b) => {
    const statusOrder = { ranked: 0, outcome_unresolved: 1, not_scored: 2 };
    if (statusOrder[a.status] !== statusOrder[b.status]) {
      return statusOrder[a.status] - statusOrder[b.status];
    }
    if (a.availabilityStatus !== b.availabilityStatus) {
      return a.availabilityStatus === 'always_available' ? -1
        : b.availabilityStatus === 'always_available' ? 1 : 0;
    }
    if (a.status !== 'ranked') return a.inputOrder - b.inputOrder;
    return b.evaluatedMinimumScore - a.evaluatedMinimumScore || a.inputOrder - b.inputOrder;
  });
  const scoredCandidates = rankedCandidates.filter(candidate => candidate.status === 'ranked');
  const robustCandidates = scoredCandidates.filter(candidate =>
    candidate.availabilityStatus === 'always_available'
      && candidate.worldCount === hypothesisSet.scenarios.length
      && candidate.outcomeUnresolvedWorldCount === 0);
  const best = robustCandidates[0] || null;
  const second = robustCandidates[1] || null;
  const uniqueMaximin = robustCoverageComplete
    && Boolean(best && (!second || best.worstCaseScore > second.worstCaseScore));
  const uniqueModeledMaximin = Boolean(best
    && (!second || best.evaluatedMinimumScore > second.evaluatedMinimumScore));
  const bestAcrossWorlds = worldBestHandles.length === hypothesisSet.scenarios.length
    && worldBestHandles.every(handle => handle != null && handle === worldBestHandles[0]);
  const hasUnresolvedOutcomes = rankedCandidates.some(candidate =>
    candidate.outcomeUnresolvedWorldCount > 0);
  const recommendation = hasUnresolvedOutcomes ? {
    status: 'withheld_unresolved_action_outcomes',
    candidateHandle: null,
    unresolvedCandidates: rankedCandidates.filter(candidate =>
      candidate.outcomeUnresolvedWorldCount > 0).map(candidate => ({
      candidateHandle: candidate.candidateHandle,
      unresolvedWorldCount: candidate.outcomeUnresolvedWorldCount,
      availabilityByWorld: candidate.availabilityByWorld.filter(world =>
        world.status === 'outcome_unresolved').map(world => ({
        scenarioId: world.scenarioId,
        reasonCode: world.reasonCode,
        unresolvedInputs: world.unresolvedInputs,
        ...(world.scoringDisposition ? { scoringDisposition: world.scoringDisposition } : {})
      }))
    })),
    liveSubmissionAuthorized: false
  } : !scenarioCoverageComplete ? {
    status: 'withheld_incomplete_hypothesis_scenario_coverage',
    candidateHandle: null,
    liveSubmissionAuthorized: false
  } : !robustCandidates.length ? {
    status: 'withheld_no_candidate_available_in_every_world',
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
    candidateSetSource: legalActionsForScenario == null
      ? 'caller_verified_current_viewer_legal_action_set'
      : 'current_viewer_provider_per_world_candidate_union',
    candidateSetUnchangedAcrossWorlds: availabilitySetsEqual,
    candidateSetUnionCount: perCandidate.size,
    worldCandidateCounts,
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
module.exports = { buildLiveHypothesisSet, scoreLiveCandidatesAcrossHypotheses, candidateIdentity };
