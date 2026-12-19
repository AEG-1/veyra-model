'use strict';
const R173 = __require('src/strategy/strategic_counterfactual_runner.js');
const TerminalState = __require('src/core/terminal_state.js');
const StrategicObservation = __require('src/strategy/strategic_observation.js');
const SkillRules = __require('src/core/skill_rules.js');
const EngineSimulatorIdentity = __require('src/strategy/engine_simulator_identity.js');
const GameAI = __require('training/opponents/game_ai_behavior_policy_r376.js');
const Hybrid = __require('training/opponents/engine_hybrid_policy_r377.js');
const LiveHypothesis = __require('src/strategy/live_hypothesis_decision.js');
const EVALUATION_SCHEMA = 'veyra.strategic_move.multi_world_policy_evaluation.r558.v3';
const PER_WORLD_EVALUATION_SCHEMA = 'veyra.strategic_move.multi_world_policy_evaluation.r558.v4';
const DECISION_POINT_SCHEMA = 'veyra.strategic_move.decision_point_identity.r558.v1';
const CELL_ERROR_GET_OWN_PROPERTY_DESCRIPTOR = Object.getOwnPropertyDescriptor;
const CELL_ERROR_HAS_OWN_PROPERTY = Object.prototype.hasOwnProperty;
const CELL_ERROR_REFLECT_APPLY = Reflect.apply;
const CELL_ERROR_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;
const CELL_ERROR_STRING_SLICE = String.prototype.slice;

function safeCellErrorField(error, field) {
  if (!error || (typeof error !== 'object' && typeof error !== 'function')) return null;
  try {
    const descriptor = CELL_ERROR_GET_OWN_PROPERTY_DESCRIPTOR(error, field);
    if (!descriptor
        || !CELL_ERROR_REFLECT_APPLY(CELL_ERROR_HAS_OWN_PROPERTY, descriptor, ['value'])
        || typeof descriptor.value !== 'string') return null;
    return CELL_ERROR_REFLECT_APPLY(CELL_ERROR_STRING_SLICE, descriptor.value, [0, 120]);
  } catch (_reflectionError) {
    return null;
  }
}

function safeCellErrorIndex(error, field) {
  if (!error || (typeof error !== 'object' && typeof error !== 'function')) return null;
  try {
    const descriptor = CELL_ERROR_GET_OWN_PROPERTY_DESCRIPTOR(error, field);
    if (!descriptor
        || !CELL_ERROR_REFLECT_APPLY(CELL_ERROR_HAS_OWN_PROPERTY, descriptor, ['value'])
        || !CELL_ERROR_NUMBER_IS_SAFE_INTEGER(descriptor.value) || descriptor.value < -1) return null;
    return descriptor.value;
  } catch (_reflectionError) {
    return null;
  }
}
const EVIDENCE_CLASSES = new Set(['observed_context',
'cross_source_inference',
'historical_inference',
'simulator_assumption']);
const UTILITY_ID = 'r824-known-terminal-outcome-utility';
const UTILITY_VERSION = 'v1';
const UTILITY_SCALE = R173.TERMINAL_UTILITY_SCALE;
// Capture descriptor operations before caller-owned world-inventory inputs can
// run Proxy traps that mutate shared object intrinsics.
const WORLD_INVENTORY_INTRINSICS = Object.freeze({
  isArray: Array.isArray,
  getPrototypeOf: Object.getPrototypeOf,
  getOwnPropertyDescriptors: Object.getOwnPropertyDescriptors,
  getOwnPropertyDescriptor: Reflect.getOwnPropertyDescriptor,
  ownKeys: Reflect.ownKeys,
  reflectApply: Reflect.apply,
  objectCreate: Object.create,
  defineProperty: Object.defineProperty,
  hasOwnProperty: Object.prototype.hasOwnProperty,
  numberIsSafeInteger: Number.isSafeInteger,
  objectPrototype: Object.prototype
});
function isRecord(value) {
  return value !== null && typeof value === 'object' && ! Array.isArray(value);
}
function requiredText(value, label) {
  if (typeof value !== 'string' || ! value.trim())throw new TypeError(`${label} must be a nonempty string`);
  return value.trim();
}
function requiredDigest(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    throw new TypeError(`${label} must be a SHA-256 digest`);
  }
  return value.toLowerCase();
}
function clone(value) {
  return structuredClone(value);
}
function exactKeys(value, keys, label) {
  if (! isRecord(value) || Object.keys(value).sort().join('|') !== keys.slice().sort().join('|')) {
    throw new TypeError(`${label} must contain exactly: ${keys.join(', ')}`);
  }
}
function validateIdentity(value, fields, label) {
  exactKeys(value,
  fields,
  label);
  const result = {
    id: requiredText(value.id,
    `${label}.id`),
    version: requiredText(value.version,
    `${label}.version`)
  };
  for (const field of fields) {
    if (field === 'configSha256' || field === 'sourceSha256') {
      result[field] = requiredDigest(value[field],
      `${label}.${field}`);
    }
  }
  return result;
}
function validateDecisionPoint(value) {
  exactKeys(value,
  ['schema',
  'actorId',
  'side',
  'decisionCursor',
  'rootStateSha256',
  'candidateSetSha256',
  'candidateCount'],
  'decisionPointIdentity');
  if (value.schema !== DECISION_POINT_SCHEMA)throw new TypeError('decisionPointIdentity schema is unsupported');
  const actorId = requiredText(value.actorId,
  'decisionPointIdentity.actorId');
  if (!['ally',
  'enemy'].includes(value.side))throw new TypeError('decisionPointIdentity.side must be ally or enemy');
  exactKeys(value.decisionCursor,
  ['turnNo',
  'actionIndex',
  'eventOrder'],
  'decisionPointIdentity.decisionCursor');
  for (const field of ['turnNo',
  'actionIndex',
  'eventOrder']) {
    if (! Number.isSafeInteger(value.decisionCursor[field]) || value.decisionCursor[field] < 0) {
      throw new TypeError(`decisionPointIdentity.decisionCursor.${field} must be a nonnegative safe integer`);
    }
  }
  if (! Number.isSafeInteger(value.candidateCount) || value.candidateCount < 1 || value.candidateCount > 256) {
    throw new RangeError('decisionPointIdentity.candidateCount must be an integer in [1,256] for the maintained R173 runner');
  }
  return {
    schema: DECISION_POINT_SCHEMA,
    actorId,
    side: value.side,
    decisionCursor: clone(value.decisionCursor),
    rootStateSha256: requiredDigest(value.rootStateSha256,
    'decisionPointIdentity.rootStateSha256'),
    candidateSetSha256: requiredDigest(value.candidateSetSha256,
    'decisionPointIdentity.candidateSetSha256'),
    candidateCount: value.candidateCount
  };
}
const ROOT_CANDIDATE_SET_BINDING_SCHEMA = 'veyra.r824.verified_root_candidate_set_binding.v1';
const ROOT_CANDIDATE_EXECUTION_IDENTITY_SCHEMA = 'veyra.r824.root_candidate_execution_identity.v1';
const CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA = 'veyra.r824.root_candidate_set_binding_envelope.v2';

function candidateSetBindingError(message) {
  const error = new Error(message);
  error.code = 'R824_CANDIDATE_SET_BINDING_MISMATCH';
  return error;
}

function createRootCandidateSetBinding(decisionPoint, verifiedCandidateKeys) {
  const orderedCandidateExecutionIdentitySha256s = verifiedCandidateKeys.map(executionKey =>
    R173.hashJson({
      schema: ROOT_CANDIDATE_EXECUTION_IDENTITY_SCHEMA,
      executionKey
    })
  );
  if (new Set(orderedCandidateExecutionIdentitySha256s).size
      !== orderedCandidateExecutionIdentitySha256s.length) {
    throw candidateSetBindingError('verified root candidate execution identities are not unique');
  }
  const payload = {
    schema: ROOT_CANDIDATE_SET_BINDING_SCHEMA,
    decisionPointSha256: R173.hashJson(decisionPoint),
    candidateSetSha256: decisionPoint.candidateSetSha256,
    candidateCount: decisionPoint.candidateCount,
    orderedCandidateExecutionIdentitySha256s
  };
  return deepFreeze({ ...payload, bindingSha256: R173.hashJson(payload) });
}

function normalizePerWorldRootCandidateSets({
  suppliedSets,
  worlds,
  decisionPoint,
  verifiedRootActions,
  baselineWorldId
}) {
  if (!Array.isArray(suppliedSets) || suppliedSets.length !== worlds.length) {
    throw candidateSetBindingError('per-world root candidate sets must provide exactly one set for every mechanics world');
  }
  const byWorld = new Map();
  for (let index = 0; index < suppliedSets.length; index += 1) {
    const value = suppliedSets[index];
    exactKeys(value, ['worldId', 'legalActions', 'candidateSetSha256', 'hypothesisTrace'],
      'verifiedRootCandidateSetsByWorld[' + index + ']');
    const worldId = requiredText(value.worldId, 'verifiedRootCandidateSetsByWorld[' + index + '].worldId');
    if (byWorld.has(worldId)) {
      throw candidateSetBindingError('per-world root candidate sets contain a duplicate world identity');
    }
    if (!Array.isArray(value.legalActions) || value.legalActions.length < 1
        || value.legalActions.length > 256) {
      throw candidateSetBindingError('each per-world root candidate set must contain between one and 256 verified actions');
    }
    const legalActions = value.legalActions.map((action, actionIndex) => {
      const snapshot = clone(action);
      if (!isRecord(snapshot)) {
        throw new TypeError('verifiedRootCandidateSetsByWorld[' + index
          + '].legalActions[' + actionIndex + '] must be a structured action object');
      }
      return deepFreeze(snapshot);
    });
    const candidateSetSha256 = requiredDigest(value.candidateSetSha256,
      'verifiedRootCandidateSetsByWorld[' + index + '].candidateSetSha256');
    if (R173.hashJson(legalActions) !== candidateSetSha256) {
      throw candidateSetBindingError('per-world candidate-set digest does not match its exact ordered verified action payloads');
    }
    const executionKeys = legalActions.map(action => R173.counterfactualActionExecutionKey(action));
    if (new Set(executionKeys).size !== executionKeys.length) {
      throw candidateSetBindingError('per-world candidate set contains duplicate execution-equivalent actions');
    }
    if (!Array.isArray(value.hypothesisTrace)) {
      throw candidateSetBindingError('each per-world candidate set requires an explicit hypothesisTrace array');
    }
    const hypothesisTrace = value.hypothesisTrace.map((row, traceIndex) => {
      exactKeys(row, ['groupId', 'optionId', 'assumption', 'evidenceClass', 'evidenceRefs'],
        'verifiedRootCandidateSetsByWorld[' + index + '].hypothesisTrace[' + traceIndex + ']');
      const evidenceClass = requiredText(row.evidenceClass,
        'verifiedRootCandidateSetsByWorld[' + index + '].hypothesisTrace[' + traceIndex + '].evidenceClass');
      if (!EVIDENCE_CLASSES.has(evidenceClass)) {
        throw candidateSetBindingError('hypothesis candidate evidence class is unsupported');
      }
      if (!Array.isArray(row.evidenceRefs)
          || row.evidenceRefs.some(ref => typeof ref !== 'string' || !ref.trim())) {
        throw candidateSetBindingError('hypothesis candidate evidenceRefs must be an explicit string array');
      }
      return {
        groupId: requiredText(row.groupId, 'hypothesisTrace.groupId'),
        optionId: requiredText(row.optionId, 'hypothesisTrace.optionId'),
        assumption: requiredText(row.assumption, 'hypothesisTrace.assumption'),
        evidenceClass,
        evidenceRefs: [...new Set(row.evidenceRefs.map(ref => ref.trim()))].sort()
      };
    });
    byWorld.set(worldId, {
      worldId, legalActions, candidateSetSha256,
      candidateCount: legalActions.length,
      executionKeys,
      contractIdentities: legalActions.map(action => LiveHypothesis.candidateContractIdentity(action)),
      hypothesisTrace,
      hypothesisTraceSha256: R173.hashJson(hypothesisTrace)
    });
  }
  const worldIds = worlds.map(world => world.worldId);
  if (byWorld.size !== worldIds.length || worldIds.some(worldId => !byWorld.has(worldId))) {
    throw candidateSetBindingError('per-world root candidate sets do not match the exact normalized mechanics-world inventory');
  }
  const baselineId = baselineWorldId == null
    ? worldIds[0] : requiredText(baselineWorldId, 'baselineWorldId');
  if (!worldIds.includes(baselineId)) {
    throw candidateSetBindingError('baselineWorldId is not present in the mechanics-world inventory');
  }
  const baseline = byWorld.get(baselineId);
  if (R173.hashJson(baseline.legalActions) !== decisionPoint.candidateSetSha256
      || baseline.candidateCount !== decisionPoint.candidateCount
      || R173.hashJson(baseline.legalActions) !== R173.hashJson(verifiedRootActions)) {
    throw candidateSetBindingError('baseline world candidate set must exactly match the shared authenticated decision-point candidate set');
  }
  if (baseline.hypothesisTrace.length !== 0) {
    throw candidateSetBindingError('baseline current-response candidate set cannot carry a hypothesis assumption trace');
  }
  const baselineByExecution = new Map(baseline.legalActions.map((action, index) => [
    baseline.executionKeys[index], baseline.contractIdentities[index]
  ]));
  const baselineCandidateIdentities = new Set(baseline.legalActions.map((_action, index) =>
    JSON.stringify([baseline.executionKeys[index], baseline.contractIdentities[index]])));
  const output = worlds.map(world => {
    const row = byWorld.get(world.worldId);
    const currentCandidateIdentities = new Set(row.legalActions.map((_action, index) =>
      JSON.stringify([row.executionKeys[index], row.contractIdentities[index]])));
    const candidateInventoryChanged = currentCandidateIdentities.size !== baselineCandidateIdentities.size
      || [...baselineCandidateIdentities].some(key => !currentCandidateIdentities.has(key));
    if (world.worldId !== baselineId && candidateInventoryChanged && row.hypothesisTrace.length === 0) {
      throw candidateSetBindingError('per-world candidate additions, removals or action-contract changes require an explicit evidence-classified hypothesis trace');
    }
    const candidateOrigins = row.legalActions.map((_action, index) => {
      const previousContract = baselineByExecution.get(row.executionKeys[index]);
      const origin = previousContract == null
        ? 'hypothesis_generated_candidate'
        : previousContract !== row.contractIdentities[index]
          ? 'hypothesis_modified_candidate'
          : 'baseline_current_viewer_candidate';
      if (world.worldId !== baselineId && origin !== 'baseline_current_viewer_candidate'
          && row.hypothesisTrace.length === 0) {
        throw candidateSetBindingError('hypothesis-generated or modified candidates require an explicit evidence-classified trace');
      }
      return {
        candidateIndex: index,
        candidateOrigin: origin,
        candidateDerivedFromHypothesis: origin !== 'baseline_current_viewer_candidate',
        executionKey: row.executionKeys[index],
        contractIdentity: row.contractIdentities[index],
        hypothesisEvidenceClasses: [...new Set(row.hypothesisTrace.map(item => item.evidenceClass))].sort()
      };
    });
    const core = {
      schema: 'veyra.r824.per_world_root_candidate_set_binding.v1',
      baselineWorldId: baselineId,
      baselineDecisionPointSha256: R173.hashJson(decisionPoint),
      worldId: world.worldId,
      worldStateSha256: world.worldStateSha256,
      scenarioSha256: R173.hashJson(world.scenario),
      candidateSetSha256: row.candidateSetSha256,
      candidateCount: row.candidateCount,
      orderedCandidateExecutionKeys: row.executionKeys,
      orderedCandidateContractIdentities: row.contractIdentities,
      candidateOrigins,
      hypothesisTrace: row.hypothesisTrace,
      hypothesisTraceSha256: row.hypothesisTraceSha256
    };
    return deepFreeze({
      ...row,
      candidateOrigins,
      binding: deepFreeze({ ...core, bindingSha256: R173.hashJson(core) })
    });
  });
  return {
    baselineWorldId: baselineId,
    worlds: output,
    byWorldId: new Map(output.map(row => [row.worldId, row]))
  };
}
function buildPerWorldCandidateUnion(normalizedWorlds, perWorldSets) {
  const union = new Map();
  for (let worldIndex = 0; worldIndex < perWorldSets.worlds.length; worldIndex += 1) {
    const set = perWorldSets.worlds[worldIndex];
    for (const origin of set.candidateOrigins) {
      const unionKey = JSON.stringify([origin.executionKey, origin.contractIdentity]);
      let row = union.get(unionKey);
      if (!row) {
        row = {
          unionHandle: 'candidate-union:' + String(union.size),
          executionKey: origin.executionKey,
          contractIdentity: origin.contractIdentity,
          baselinePresent: false,
          worldAvailability: normalizedWorlds.map(world => ({
            worldId: world.worldId,
            status: 'not_present_in_world_candidate_set',
            candidateHandle: null,
            candidateIndex: null,
            action: null,
            candidateSetBindingSha256: perWorldSets.byWorldId.get(world.worldId).binding.bindingSha256,
            candidateOrigin: null,
            candidateDerivedFromHypothesis: null,
            hypothesisEvidenceClasses: []
          }))
        };
        union.set(unionKey, row);
      }
      const availability = row.worldAvailability[worldIndex];
      availability.status = 'available_in_world';
      availability.candidateHandle = 'candidate:' + String(origin.candidateIndex);
      availability.candidateIndex = origin.candidateIndex;
      availability.action = clone(set.legalActions[origin.candidateIndex]);
      availability.candidateOrigin = origin.candidateOrigin;
      availability.candidateDerivedFromHypothesis = origin.candidateDerivedFromHypothesis;
      availability.hypothesisEvidenceClasses = origin.hypothesisEvidenceClasses.slice();
      if (origin.candidateOrigin === 'baseline_current_viewer_candidate') row.baselinePresent = true;
    }
  }
  return [...union.values()].map(row => deepFreeze(row));
}
function projectOpponentResponseActionTrace(trace, rootSide) {
  const events = Array.isArray(trace?.events) ? trace.events : [];
  const actions = [];
  let unclassifiedActionEventCount = 0;
  for (let traceEventIndex = 0; traceEventIndex < events.length; traceEventIndex += 1) {
    const event = events[traceEventIndex];
    if (!isRecord(event)
        || (event.type !== 'attack_action' && event.type !== 'native_action')) continue;
    if (typeof event.actorId !== 'string' || !event.actorId.trim()
        || typeof event.skill !== 'string' || !event.skill.trim()
        || !Array.isArray(event.stateBeforeSnapshot)) {
      unclassifiedActionEventCount += 1;
      continue;
    }
    let actorSide = null;
    for (let unitIndex = 0; unitIndex < event.stateBeforeSnapshot.length; unitIndex += 1) {
      const unit = event.stateBeforeSnapshot[unitIndex];
      if (unit && String(unit.id) === event.actorId) {
        actorSide = unit.side;
        break;
      }
    }
    if (actorSide !== 'ally' && actorSide !== 'enemy') {
      unclassifiedActionEventCount += 1;
      continue;
    }
    if (actorSide === rootSide) continue;

    const action = {
      traceEventIndex,
      eventType: event.type,
      actorId: event.actorId,
      actorSide,
      skill: event.skill,
      targetId: typeof event.targetId === 'string' ? event.targetId : null
    };
    if (typeof event.eventId === 'string') action.eventId = event.eventId;
    if (typeof event.actionId === 'string') action.actionId = event.actionId;
    if (Array.isArray(event.targetIds)) {
      action.targetIds = event.targetIds.filter(targetId => typeof targetId === 'string');
    }
    if (typeof event.beforeStateHash === 'string' && /^[a-f0-9]{64}$/i.test(event.beforeStateHash)) {
      action.beforeStateSha256 = event.beforeStateHash.toLowerCase();
    }
    if (typeof event.afterStateHash === 'string' && /^[a-f0-9]{64}$/i.test(event.afterStateHash)) {
      action.afterStateSha256 = event.afterStateHash.toLowerCase();
    }
    actions.push(action);
  }
  return {
    schema: 'veyra.r824.opponent_response_action_trace.v1',
    evidenceClass: 'simulator_assumption',
    traceEventIndexBasis: 'zero_based_position_in_R173_trace_events_array',
    qualification: 'simulator_only_not_observed_opponent_behavior_or_authenticated_action_chronology',
    complete: unclassifiedActionEventCount === 0,
    unclassifiedActionEventCount,
    responseActionCount: actions.length,
    actions
  };
}

function opponentPolicyIdentityKey(identity) {
  return JSON.stringify([identity.id, identity.version, identity.configSha256]);
}

function policyDecisionPairKey(row) {
  if (!isRecord(row)
      || typeof row.branchId !== 'string' || !row.branchId.trim()
      || typeof row.rootCandidateActionKey !== 'string'
      || !/^[a-f0-9]{64}$/i.test(row.rootCandidateActionKey)
      || !Number.isSafeInteger(row.ply) || row.ply < 0
      || typeof row.actorRef !== 'string' || !row.actorRef.trim()
      || typeof row.actorSide !== 'string' || !row.actorSide.trim()
      || typeof row.observationSha256 !== 'string'
      || !/^[a-f0-9]{64}$/i.test(row.observationSha256)
      || typeof row.legalCandidateSetSha256 !== 'string'
      || !/^[a-f0-9]{64}$/i.test(row.legalCandidateSetSha256)
      || typeof row.selectedCandidateSha256 !== 'string'
      || !/^[a-f0-9]{64}$/i.test(row.selectedCandidateSha256)) return null;
  return JSON.stringify([
    row.branchId,
    row.rootCandidateActionKey.toLowerCase(),
    row.ply,
    row.actorRef,
    row.actorSide,
    row.observationSha256.toLowerCase(),
    row.legalCandidateSetSha256.toLowerCase()
  ]);
}

function requirePairedPolicyEquality(actual, expected, message) {
  if (actual !== expected) throw new TypeError(message);
}

function buildPairedOpponentPolicyDecisionComparisons({ worldCells, worlds, policies }) {
  const byWorldPolicy = new Map(worldCells.map(cell => [
    JSON.stringify([cell.worldId, opponentPolicyIdentityKey(cell.opponentPolicyIdentity)]),
    cell
  ]));
  const baselinePolicy = policies[0];
  const comparisons = [];

  for (const policy of policies.slice(1)) {
    let pairedWorldCount = 0;
    let missingWorldPairCount = 0;
    let matchedDecisionCount = 0;
    let agreedDecisionCount = 0;
    let disagreedDecisionCount = 0;
    let unmatchedBaselineDecisionCount = 0;
    let unmatchedComparisonDecisionCount = 0;
    let baselineDecisionCount = 0;
    let comparisonDecisionCount = 0;
    let baselineTraceComplete = true;
    let comparisonTraceComplete = true;
    const disagreementExamples = [];

    for (const world of worlds) {
      const baselineCell = byWorldPolicy.get(JSON.stringify([
        world.worldId, opponentPolicyIdentityKey(baselinePolicy)
      ]));
      const comparisonCell = byWorldPolicy.get(JSON.stringify([
        world.worldId, opponentPolicyIdentityKey(policy)
      ]));
      if (!baselineCell || !comparisonCell) {
        missingWorldPairCount += 1;
        continue;
      }

      pairedWorldCount += 1;
      requirePairedPolicyEquality(baselineCell.worldStateSha256, comparisonCell.worldStateSha256,
        'paired opponent decisions must consume the same producer-bound world state');
      requirePairedPolicyEquality(baselineCell.knownnessSha256, comparisonCell.knownnessSha256,
        'paired opponent decisions must consume the same typed-knownness identity');
      requirePairedPolicyEquality(baselineCell.candidateOutcomes.length, comparisonCell.candidateOutcomes.length,
        'paired policies must retain the same controlled-owner root candidate denominator');
      for (let index = 0; index < baselineCell.candidateOutcomes.length; index += 1) {
        requirePairedPolicyEquality(baselineCell.candidateOutcomes[index].candidateHandle,
          comparisonCell.candidateOutcomes[index].candidateHandle,
          'paired policies must retain the same ordered controlled-owner root candidate handles');
      }
      if (baselineCell.rootCandidateSetSha256 != null
          || comparisonCell.rootCandidateSetSha256 != null) {
        requirePairedPolicyEquality(baselineCell.rootCandidateSetSha256, comparisonCell.rootCandidateSetSha256,
          'paired policies must consume the same per-world root candidate set');
      }

      const baselineTrace = CELL_POLICY_DECISION_TRACE_CACHE.get(baselineCell) || null;
      const comparisonTrace = CELL_POLICY_DECISION_TRACE_CACHE.get(comparisonCell) || null;
      baselineTraceComplete = baselineTraceComplete && baselineTrace?.complete === true;
      comparisonTraceComplete = comparisonTraceComplete && comparisonTrace?.complete === true;
      const baselineRows = baselineTrace?.decisions || [];
      const comparisonRows = comparisonTrace?.decisions || [];
      baselineDecisionCount += baselineRows.length;
      comparisonDecisionCount += comparisonRows.length;

      const comparisonQueues = new Map();
      for (const row of comparisonRows) {
        const key = policyDecisionPairKey(row);
        if (key === null) {
          unmatchedComparisonDecisionCount += 1;
          continue;
        }
        if (!comparisonQueues.has(key)) comparisonQueues.set(key, []);
        comparisonQueues.get(key).push(row);
      }

      for (const row of baselineRows) {
        const key = policyDecisionPairKey(row);
        const queue = key === null ? null : comparisonQueues.get(key);
        const paired = queue?.shift() || null;
        if (!paired) {
          unmatchedBaselineDecisionCount += 1;
          continue;
        }

        matchedDecisionCount += 1;
        if (row.selectedCandidateSha256 === paired.selectedCandidateSha256) {
          agreedDecisionCount += 1;
        } else {
          disagreedDecisionCount += 1;
          if (disagreementExamples.length < 4) {
            disagreementExamples.push({
              worldId: world.worldId,
              branchId: row.branchId,
              rootCandidateActionKey: row.rootCandidateActionKey,
              ply: row.ply,
              actorRef: row.actorRef,
              actorSide: row.actorSide,
              observationSha256: row.observationSha256,
              legalCandidateSetSha256: row.legalCandidateSetSha256,
              baselineSelectedCandidateHandle: row.selectedCandidateHandle,
              comparisonSelectedCandidateHandle: paired.selectedCandidateHandle,
              baselineSelectedCandidateSkill: row.selectedCandidateSkill,
              comparisonSelectedCandidateSkill: paired.selectedCandidateSkill,
              baselineSelectedCandidateTarget: row.selectedCandidateTarget,
              comparisonSelectedCandidateTarget: paired.selectedCandidateTarget,
              baselineSelectedCandidateSha256: row.selectedCandidateSha256,
              comparisonSelectedCandidateSha256: paired.selectedCandidateSha256
            });
          }
        }
      }
      for (const queue of comparisonQueues.values()) {
        unmatchedComparisonDecisionCount += queue.length;
      }
    }

    comparisons.push({
      schema: 'veyra.r824.paired_opponent_policy_decision_comparison.v1',
      baselinePolicyIdentity: {
        id: baselinePolicy.id, version: baselinePolicy.version, configSha256: baselinePolicy.configSha256
      },
      comparisonPolicyIdentity: {
        id: policy.id, version: policy.version, configSha256: policy.configSha256
      },
      pairingRule: 'same_world_same_forced_root_candidate_same_actor_observation_same_ordered_legal_candidate_set_same_ply',
      expectedWorldCount: worlds.length,
      pairedWorldCount,
      missingWorldPairCount,
      baselineDecisionCount,
      comparisonDecisionCount,
      matchedDecisionCount,
      agreedDecisionCount,
      disagreedDecisionCount,
      unmatchedBaselineDecisionCount,
      unmatchedComparisonDecisionCount,
      baselineTraceComplete,
      comparisonTraceComplete,
      complete: missingWorldPairCount === 0 && baselineTraceComplete && comparisonTraceComplete,
      agreementRate: matchedDecisionCount > 0
        ? agreedDecisionCount / matchedDecisionCount : null,
      disagreementExamples,
      evidenceClass: 'simulator_assumption',
      probabilitiesAssigned: false,
      qualification: 'paired_simulator_policy_choice_behavior_only_not_observed_opponent_behavior_or_policy_quality_or_wpr'
    });
  }
  return comparisons;
}

function validateWorldCellCandidateRows(cell, candidateCount) {
  if (!isRecord(cell) || !Array.isArray(cell.candidateOutcomes)
      || cell.candidateOutcomes.length !== candidateCount) {
    throw candidateSetBindingError('completed world/policy cell does not contain one row per root candidate');
  }
  for (let index = 0; index < candidateCount; index += 1) {
    const row = cell.candidateOutcomes[index];
    if (!isRecord(row) || row.candidateHandle !== 'candidate:' + String(index)) {
      throw candidateSetBindingError(
        'completed world/policy candidate rows are missing or reordered at index ' + String(index)
      );
    }
  }
  return cell;
}

function normalizeWorldInventoryContract(value, label = 'worldInventory') {
  if (!value || typeof value !== 'object') {
    throw new TypeError(label + ' must be a plain own-data record');
  }
  let isArray;
  let prototype;
  let descriptors;
  try {
    isArray = WORLD_INVENTORY_INTRINSICS.isArray(value);
    prototype = WORLD_INVENTORY_INTRINSICS.getPrototypeOf(value);
    descriptors = WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptors(value);
  } catch (_error) {
    throw new TypeError(label + ' descriptors must be safely readable');
  }
  if (isArray
      || (prototype !== WORLD_INVENTORY_INTRINSICS.objectPrototype && prototype !== null)) {
    throw new TypeError(label + ' must be a plain own-data record');
  }
  const descriptorRecordEntry = WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptor(
    descriptors, 'complete'
  );
  const completePropertyDescriptor = descriptorRecordEntry?.value;
  const completeEnumerable = completePropertyDescriptor
    && WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptor(
      completePropertyDescriptor, 'enumerable'
    );
  const completeValueDescriptor = completePropertyDescriptor
    && WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptor(
      completePropertyDescriptor, 'value'
    );
  if (!descriptorRecordEntry || !completeEnumerable?.value || !completeValueDescriptor) {
    throw new TypeError(label + '.complete must be an enumerable own-data property');
  }
  const complete = completeValueDescriptor.value;
  if (typeof complete !== 'boolean') {
    throw new TypeError(label + '.complete must be explicit');
  }
  const expectedKeys = complete
    ? ['complete', 'completenessEvidenceRef', 'completenessEvidenceSha256']
    : ['complete'];
  const ownKeys = WORLD_INVENTORY_INTRINSICS.ownKeys(descriptors);
  if (ownKeys.length !== expectedKeys.length) {
    throw new TypeError(label + ' contains an unsupported own key');
  }
  for (let index = 0; index < ownKeys.length; index += 1) {
    const key = ownKeys[index];
    let expected = false;
    for (let expectedIndex = 0; expectedIndex < expectedKeys.length; expectedIndex += 1) {
      if (key === expectedKeys[expectedIndex]) expected = true;
    }
    if (typeof key !== 'string' || !expected) {
      throw new TypeError(label + ' contains an unsupported own key');
    }
  }
  const readOwnData = key => {
    const recordEntry = WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptor(descriptors, key);
    const propertyDescriptor = recordEntry?.value;
    const enumerableDescriptor = propertyDescriptor
      && WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptor(propertyDescriptor, 'enumerable');
    const dataValueDescriptor = propertyDescriptor
      && WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptor(propertyDescriptor, 'value');
    if (!recordEntry || !enumerableDescriptor?.value || !dataValueDescriptor) {
      throw new TypeError(label + '.' + key + ' must be an enumerable own-data property');
    }
    return dataValueDescriptor.value;
  };
  if (!complete) return { complete: false };
  return {
    complete: true,
    completenessEvidenceRef: requiredText(readOwnData('completenessEvidenceRef'),
      label + '.completenessEvidenceRef'),
    completenessEvidenceSha256: requiredDigest(readOwnData('completenessEvidenceSha256'),
      label + '.completenessEvidenceSha256')
  };
}

function createCandidateSetBindingReceipt(output, verifiedRootLegalActions, decisionPointIdentity) {
  const decisionPoint = validateDecisionPoint(decisionPointIdentity);
  if (!Array.isArray(verifiedRootLegalActions)
      || verifiedRootLegalActions.length !== decisionPoint.candidateCount) {
    throw candidateSetBindingError('candidate-binding receipt requires the exact verified root candidate array');
  }
  const verifiedRootActions = verifiedRootLegalActions.map((action, index) => {
    const snapshot = clone(action);
    if (!isRecord(snapshot)) {
      throw new TypeError('verifiedRootLegalActions[' + index + '] must be a structured action object');
    }
    return snapshot;
  });
  if (R173.hashJson(verifiedRootActions) !== decisionPoint.candidateSetSha256) {
    throw candidateSetBindingError('candidate-binding receipt input does not match the decision-point candidate digest');
  }
  const verifiedCandidateKeys = verifiedRootActions.map(action =>
    R173.counterfactualActionExecutionKey(action));
  if (new Set(verifiedCandidateKeys).size !== verifiedCandidateKeys.length) {
    throw candidateSetBindingError('candidate-binding receipt input contains duplicate execution identities');
  }
  const candidateSetBinding = createRootCandidateSetBinding(decisionPoint, verifiedCandidateKeys);
  const evaluation = output?.evaluation;
  if (!isRecord(evaluation) || evaluation.schema !== EVALUATION_SCHEMA
      || R173.hashJson(evaluation.decisionPoint) !== R173.hashJson(decisionPoint)
      || !Array.isArray(evaluation.worldCells)) {
    throw candidateSetBindingError('producer output does not contain the matching R558 v3 evaluation');
  }
  const worldInventorySha256 = R173.hashJson(normalizeWorldInventoryContract(
    evaluation.worldInventory, 'evaluation.worldInventory'
  ));
  const evaluationCoverageSha256 = R173.hashJson({
    coverage: evaluation.coverage,
    continuationReceiptCoverage: evaluation.continuationReceiptCoverage
  });
  const cells = evaluation.worldCells.map((cell, cellIndex) => {
    validateWorldCellCandidateRows(cell, decisionPoint.candidateCount);
    return {
      worldId: requiredText(cell.worldId, 'evaluation.worldCells[' + cellIndex + '].worldId'),
      opponentPolicyIdentity: clone(cell.opponentPolicyIdentity),
      cellSha256: R173.hashJson(cell),
      candidateSetBindingSha256: candidateSetBinding.bindingSha256,
      candidateRows: cell.candidateOutcomes.map((row, index) => ({
        candidateIndex: index,
        candidateHandle: row.candidateHandle,
        candidateExecutionIdentitySha256:
          candidateSetBinding.orderedCandidateExecutionIdentitySha256s[index],
        candidateOutcomeSha256: R173.hashJson(row)
      }))
    };
  });
  const payload = {
    schema: CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA,
    evaluationSchema: EVALUATION_SCHEMA,
    decisionPointSha256: candidateSetBinding.decisionPointSha256,
    worldInventorySha256,
    evaluationCoverageSha256,
    candidateSetBinding,
    cells
  };
  return deepFreeze({ ...payload, envelopeSha256: R173.hashJson(payload) });
}

function runOpponentPolicyEnsembleWithCandidateSetBinding(options = {}) {
  const output = runOpponentPolicyEnsemble(options);
  const receipt = createCandidateSetBindingReceipt(
    output,
    options.verifiedRootLegalActions,
    options.decisionPointIdentity
  );
  return Object.freeze({
    schema: CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA,
    output,
    receipt
  });
}

function validateCandidateSetBindingEnvelope(envelope, {
  verifiedRootLegalActions,
  decisionPointIdentity
} = {}) {
  try {
    exactKeys(envelope, ['schema', 'output', 'receipt'], 'candidateSetBindingEnvelope');
    if (envelope.schema !== CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA
        || !isRecord(envelope.output)) {
      throw candidateSetBindingError('candidate-binding envelope schema is invalid');
    }
    const evaluation = envelope.output.evaluation;
    exactKeys(evaluation, [
      'schema', 'decisionPoint', 'worldInventory', 'coverage',
      'continuationReceiptCoverage', 'worldCells'
    ], 'candidateSetBindingEnvelope.output.evaluation');
    if (evaluation.schema !== EVALUATION_SCHEMA || !Array.isArray(evaluation.worldCells)) {
      throw candidateSetBindingError('candidate-binding envelope must wrap an unchanged R558 v3 evaluation');
    }
    const decisionPoint = validateDecisionPoint(decisionPointIdentity);
    if (R173.hashJson(evaluation.decisionPoint) !== R173.hashJson(decisionPoint)) {
      throw candidateSetBindingError('wrapped evaluation does not match the caller decision point');
    }
    if (!Array.isArray(verifiedRootLegalActions)
        || verifiedRootLegalActions.length !== decisionPoint.candidateCount) {
      throw candidateSetBindingError('caller must supply the exact independently verified root candidate array');
    }
    const verifiedRootActions = verifiedRootLegalActions.map((action, index) => {
      const snapshot = clone(action);
      if (!isRecord(snapshot)) {
        throw new TypeError('verifiedRootLegalActions[' + index + '] must be a structured action object');
      }
      return snapshot;
    });
    if (R173.hashJson(verifiedRootActions) !== decisionPoint.candidateSetSha256) {
      throw candidateSetBindingError('caller candidate array does not match the decision-point candidate digest');
    }
    const verifiedCandidateKeys = verifiedRootActions.map(action =>
      R173.counterfactualActionExecutionKey(action));
    if (new Set(verifiedCandidateKeys).size !== verifiedCandidateKeys.length) {
      throw candidateSetBindingError('caller candidate array contains duplicate execution identities');
    }
    const expectedBinding = createRootCandidateSetBinding(decisionPoint, verifiedCandidateKeys);
    const receipt = envelope.receipt;
    const worldInventorySha256 = R173.hashJson(normalizeWorldInventoryContract(
      evaluation.worldInventory, 'evaluation.worldInventory'
    ));
    const evaluationCoverageSha256 = R173.hashJson({
      coverage: evaluation.coverage,
      continuationReceiptCoverage: evaluation.continuationReceiptCoverage
    });
    exactKeys(receipt, [
      'schema', 'evaluationSchema', 'decisionPointSha256',
      'worldInventorySha256', 'evaluationCoverageSha256',
      'candidateSetBinding', 'cells', 'envelopeSha256'
    ], 'candidateSetBindingEnvelope.receipt');
    if (receipt.schema !== CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA
        || receipt.evaluationSchema !== EVALUATION_SCHEMA
        || receipt.decisionPointSha256 !== expectedBinding.decisionPointSha256
        || receipt.worldInventorySha256 !== worldInventorySha256
        || receipt.evaluationCoverageSha256 !== evaluationCoverageSha256
        || R173.hashJson(receipt.candidateSetBinding) !== R173.hashJson(expectedBinding)
        || !Array.isArray(receipt.cells)
        || receipt.cells.length !== evaluation.worldCells.length) {
      throw candidateSetBindingError('candidate-binding receipt does not match the caller candidate set and wrapped evaluation');
    }
    const receiptPayload = {
      schema: receipt.schema,
      evaluationSchema: receipt.evaluationSchema,
      decisionPointSha256: receipt.decisionPointSha256,
      worldInventorySha256: receipt.worldInventorySha256,
      evaluationCoverageSha256: receipt.evaluationCoverageSha256,
      candidateSetBinding: receipt.candidateSetBinding,
      cells: receipt.cells
    };
    if (receipt.envelopeSha256 !== R173.hashJson(receiptPayload)) {
      throw candidateSetBindingError('candidate-binding receipt envelope digest is invalid');
    }
    const worldCellKeys = [
      'worldId', 'worldStateSha256', 'knownnessSha256', 'evidenceClass',
      'evidenceRef', 'evidenceSha256', 'beliefProviderIdentity', 'decisionCursor',
      'opponentPolicyIdentity', 'simulatorIdentity', 'utilityEvaluatorIdentity',
      'horizonPlies', 'candidateOutcomes'
    ];
    const candidateOutcomeKeys = [
      'candidateHandle', 'utility', 'complete', 'completedPlies', 'terminal',
      'finalStateSha256', 'trajectorySha256', 'terminalOutcome', 'continuationReceipt',
      'continuationReceiptStatus', 'continuationReceiptUnavailableReason'
    ];
    const seenCells = new Set();
    for (let cellIndex = 0; cellIndex < evaluation.worldCells.length; cellIndex += 1) {
      const cell = evaluation.worldCells[cellIndex];
      const cellBinding = receipt.cells[cellIndex];
      exactKeys(cell, worldCellKeys, 'evaluation.worldCells[' + cellIndex + ']');
      validateWorldCellCandidateRows(cell, decisionPoint.candidateCount);
      if (!Array.isArray(cell.candidateOutcomes)) {
        throw candidateSetBindingError('wrapped v3 cell candidate outcomes are missing');
      }
      for (let rowIndex = 0; rowIndex < cell.candidateOutcomes.length; rowIndex += 1) {
        exactKeys(cell.candidateOutcomes[rowIndex], candidateOutcomeKeys,
          'evaluation.worldCells[' + cellIndex + '].candidateOutcomes[' + rowIndex + ']');
      }
      exactKeys(cellBinding, [
        'worldId', 'opponentPolicyIdentity', 'cellSha256',
        'candidateSetBindingSha256', 'candidateRows'
      ], 'candidateSetBindingEnvelope.receipt.cells[' + cellIndex + ']');
      const cellKey = JSON.stringify([cell.worldId, cell.opponentPolicyIdentity]);
      if (seenCells.has(cellKey)
          || cellBinding.worldId !== cell.worldId
          || R173.hashJson(cellBinding.opponentPolicyIdentity)
            !== R173.hashJson(cell.opponentPolicyIdentity)
          || cellBinding.cellSha256 !== R173.hashJson(cell)
          || cellBinding.candidateSetBindingSha256 !== expectedBinding.bindingSha256
          || !Array.isArray(cellBinding.candidateRows)
          || cellBinding.candidateRows.length !== decisionPoint.candidateCount) {
        throw candidateSetBindingError('candidate-binding receipt cell identity or coverage does not match the wrapped evaluation');
      }
      seenCells.add(cellKey);
      for (let rowIndex = 0; rowIndex < decisionPoint.candidateCount; rowIndex += 1) {
        const rowBinding = cellBinding.candidateRows[rowIndex];
        const outputRow = cell.candidateOutcomes[rowIndex];
        exactKeys(rowBinding, [
          'candidateIndex', 'candidateHandle', 'candidateExecutionIdentitySha256',
          'candidateOutcomeSha256'
        ], 'candidateSetBindingEnvelope.receipt.cells[' + cellIndex
          + '].candidateRows[' + rowIndex + ']');
        if (rowBinding.candidateIndex !== rowIndex
            || rowBinding.candidateHandle !== 'candidate:' + String(rowIndex)
            || rowBinding.candidateHandle !== outputRow.candidateHandle
            || rowBinding.candidateExecutionIdentitySha256
              !== expectedBinding.orderedCandidateExecutionIdentitySha256s[rowIndex]
            || rowBinding.candidateOutcomeSha256 !== R173.hashJson(outputRow)) {
          throw candidateSetBindingError(
            'candidate-binding receipt row identity does not match the exact ordered v3 outcome at index '
              + String(rowIndex)
          );
        }
      }
    }
    return receipt.candidateSetBinding;
  } catch (error) {
    if (error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH') throw error;
    throw candidateSetBindingError(String(error?.message || error));
  }
}

function policyDescriptor(value, index) {
  if (! isRecord(value) || typeof value.createPolicy !== 'function') {
    throw new TypeError(`opponentPolicies[${index}] requires createPolicy()`);
  }
  return {
    id: requiredText(value.id,
    `opponentPolicies[${index}].id`),
    version: requiredText(value.version,
    `opponentPolicies[${index}].version`),
    configSha256: requiredDigest(value.configSha256,
    `opponentPolicies[${index}].configSha256`),
    createPolicy: value.createPolicy
  };
}
function policyInstance(descriptor, label) {
  const policy = descriptor.createPolicy();
  if (! isRecord(policy) || typeof policy.selectAction !== 'function') {
    throw new TypeError(`${label}.createPolicy() must return a synchronous actor-observable policy`);
  }
  const actual = {
    id: requiredText(policy.id,
    `${label}.instance.id`),
    version: requiredText(policy.version,
    `${label}.instance.version`),
    configSha256: requiredDigest(policy.configSha256,
    `${label}.instance.configSha256`)
  };
  if (actual.id !== descriptor.id || actual.version !== descriptor.version || actual.configSha256 !== descriptor.configSha256) {
    const error = new Error(`${label} factory returned a different immutable policy identity`);
    error.code = 'R824_POLICY_IDENTITY_MISMATCH';
    error.expected = {
      id: descriptor.id,
      version: descriptor.version,
      configSha256: descriptor.configSha256
    };
    error.actual = actual;
    throw error;
  }
  const hasSnapshot = typeof policy.snapshotState === 'function';
  const hasRestore = typeof policy.restoreState === 'function';
  if (hasSnapshot !== hasRestore) {
    throw new TypeError(`${label} must provide both snapshotState and restoreState, or neither`);
  }
  return policy;
}
function attachPolicyStateHooks(selector, policy, label) {
  const hasSnapshot = typeof policy.snapshotState === 'function';
  const hasRestore = typeof policy.restoreState === 'function';
  if (hasSnapshot !== hasRestore) {
    throw new TypeError(`${label} must provide both snapshotState and restoreState, or neither`);
  }
  if (hasSnapshot) {
    Object.defineProperties(selector,
    {
      snapshotState: {
        value: () => clone(policy.snapshotState())
      },
      restoreState: {
        value: snapshot => policy.restoreState(clone(snapshot))
      }
    });
  }
  return selector;
}
function createActorObservableOpponentSelector(policy, label, decisionTrace = null) {
  const selector = (actions,
  context) => {
    const input = context?.actorObservableInput;
    if (! isRecord(input) || ! Array.isArray(input.candidates) || input.candidates.length !== actions.length) {
      throw new TypeError(`${label} requires the R173 actor-observable projection for the current legal set`);
    }
    const selected = policy.selectAction(input);
    if (selected && typeof selected.then === 'function') {
      const error = new TypeError(`${label} must select synchronously`);
      error.code = 'R824_ASYNC_POLICY_NOT_SUPPORTED';
      throw error;
    }
    if (typeof selected !== 'string')throw new TypeError(`${label} must return a candidate handle`);
    const match = /^candidate:(0|[1-9][0-9]*)$/.exec(selected);
    if (! match)throw new TypeError(`${label} returned a malformed candidate handle`);
    const index = Number(match[1]);
    if (! Number.isSafeInteger(index) || index >= actions.length || input.candidates[index]?.handle !== selected) {
      const error = new RangeError(`${label} selected outside the current actor-observable legal set`);
      error.code = 'R824_POLICY_SELECTED_OUTSIDE_CANDIDATES';
      throw error;
    }
    if (decisionTrace && context?.phase === 'simulation') {
      if (decisionTrace.decisions.length < MAX_POLICY_DECISION_TRACE_ROWS_PER_CELL) {
        const selectedCandidate = input.candidates[index];
        decisionTrace.decisions.push({
          schema: POLICY_DECISION_TRACE_SCHEMA,
          evidenceClass: 'simulator_assumption',
          branchId: typeof context.branchId === 'string' ? context.branchId : null,
          rootCandidateActionKey: typeof context.rootCandidateActionKey === 'string'
            ? context.rootCandidateActionKey : null,
          ply: input.ply,
          actorRef: input.observation.perspective.actorRef,
          actorSide: input.observation.perspective.side,
          observationSha256: R173.hashJson(input.observation),
          legalCandidateSetSha256: R173.hashJson(input.candidates),
          candidateCount: input.candidates.length,
          selectedCandidateHandle: selected,
          selectedCandidateSkill: typeof selectedCandidate.skill === 'string'
            ? selectedCandidate.skill : selectedCandidate.skill?.name ?? null,
          selectedCandidateTarget: selectedCandidate.target ?? null,
          selectedCandidateSha256: R173.hashJson(selectedCandidate)
        });
      } else {
        decisionTrace.omittedDecisionCount += 1;
      }
    }
    return actions[index];
  };
  return attachPolicyStateHooks(selector,
  policy,
  label);
}
function createActorObservableContinuationSelector(policy, label) {
  return attachPolicyStateHooks(input => policy.selectAction(input),
  policy,
  label);
}
function snapshotR376ActorProfile(profile, label) {
  if (!isRecord(profile)) throw new TypeError(label + ' must be an actor behavior profile');
  let keys;
  try {
    keys = Reflect.ownKeys(profile);
  } catch (_error) {
    throw new TypeError(label + ' could not be safely inspected');
  }
  const snapshot = {};
  for (const key of keys) {
    if (typeof key !== 'string') {
      throw new TypeError(label + ' contains an unsupported symbol property');
    }
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(profile, key);
    } catch (_error) {
      if (key === 'targetPosterior') {
        const error = new TypeError(label + '.targetPosterior could not be safely inspected');
        error.code = 'R376_TARGET_POSTERIOR_INVALID';
        throw error;
      }
      throw new TypeError(label + '.' + key + ' could not be safely inspected');
    }
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true) {
      if (key === 'targetPosterior') {
        const error = new TypeError(label + '.targetPosterior must be an enumerable own-data property');
        error.code = 'R376_TARGET_POSTERIOR_INVALID';
        throw error;
      }
      throw new TypeError(label + '.' + key + ' must be an enumerable own-data property');
    }
    snapshot[key] = key === 'targetPosterior'
      ? GameAI.normalizeTargetPosterior(descriptor.value)
      : snapshotR824PolicyDescriptorValue(descriptor.value, label + '.' + key);
  }
  return snapshot;
}

function snapshotR376ActorProfiles(profiles, label) {
  if (!isRecord(profiles)) throw new TypeError(label + ' must be an actor profile map');
  let keys;
  try {
    keys = Reflect.ownKeys(profiles);
  } catch (_error) {
    throw new TypeError(label + ' could not be safely inspected');
  }
  const snapshot = {};
  for (const actorRef of keys) {
    if (typeof actorRef !== 'string') throw new TypeError(label + ' contains an unsupported symbol key');
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(profiles, actorRef);
    } catch (_error) {
      throw new TypeError(label + '.' + actorRef + ' could not be safely inspected');
    }
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true) {
      throw new TypeError(label + '.' + actorRef + ' must be an enumerable own-data profile');
    }
    snapshot[actorRef] = snapshotR376ActorProfile(descriptor.value, label + '.' + actorRef);
  }
  return snapshot;
}

function snapshotR376DescriptorOptions(options) {
  if (!isRecord(options)) throw new TypeError('R376 descriptor options must be an object');
  let keys;
  try {
    keys = Reflect.ownKeys(options);
  } catch (_error) {
    throw new TypeError('R376 descriptor options could not be safely inspected');
  }
  const snapshot = {};
  for (const key of keys) {
    if (typeof key !== 'string') throw new TypeError('R376 descriptor options contain an unsupported symbol key');
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(options, key);
    } catch (_error) {
      throw new TypeError('R376 descriptor option ' + key + ' could not be safely inspected');
    }
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true) {
      throw new TypeError('R376 descriptor option ' + key + ' must be an enumerable own-data property');
    }
    if (key === 'profiles') {
      snapshot.profiles = descriptor.value === undefined
        ? undefined : snapshotR376ActorProfiles(descriptor.value, 'profiles');
    } else if (key === 'defaultProfile') {
      snapshot.defaultProfile = descriptor.value === undefined
        ? undefined : snapshotR376ActorProfile(descriptor.value, 'defaultProfile');
    } else {
      snapshot[key] = snapshotR824PolicyDescriptorValue(descriptor.value, 'descriptor option ' + key);
    }
  }
  return snapshot;
}

function snapshotR824PolicyDescriptorValue(value, label, state = { nodes: 0 }, depth = 0) {
  state.nodes += 1;
  if (state.nodes > 20000 || depth > 16) throw new TypeError(label + ' exceeds the bounded policy configuration snapshot');
  if (value === null || value === undefined || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(label + ' must be finite');
    return value;
  }
  if (typeof value !== 'object') throw new TypeError(label + ' must be plain data');
  let prototype, keys;
  try { prototype = Object.getPrototypeOf(value); keys = Reflect.ownKeys(value); }
  catch (_error) { throw new TypeError(label + ' could not be safely inspected'); }
  if (Array.isArray(value)) {
    if (prototype !== Array.prototype) throw new TypeError(label + ' must be an ordinary array');
    let descriptors;
    try { descriptors = Object.getOwnPropertyDescriptors(value); }
    catch (_error) { throw new TypeError(label + ' could not be safely inspected'); }
    const lengthDescriptor = descriptors.length;
    if (!lengthDescriptor || !Object.hasOwn(lengthDescriptor, 'value')
        || !Number.isSafeInteger(lengthDescriptor.value) || lengthDescriptor.value < 0
        || lengthDescriptor.value > 10000 || keys.length !== lengthDescriptor.value + 1
        || keys.some(key => key !== 'length' && (typeof key !== 'string'
          || !/^(?:0|[1-9]\d*)$/.test(key) || Number(key) >= lengthDescriptor.value))) {
      throw new TypeError(label + ' must be a dense ordinary array');
    }
    const result = [];
    for (let index = 0; index < lengthDescriptor.value; index += 1) {
      const descriptor = descriptors[String(index)];
      if (!descriptor || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true) {
        throw new TypeError(label + '[' + index + '] must be an enumerable own-data item');
      }
      result.push(snapshotR824PolicyDescriptorValue(descriptor.value, label + '[' + index + ']', state, depth + 1));
    }
    return result;
  }
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError(label + ' must be a plain own-data record');
  let descriptors;
  try { descriptors = Object.getOwnPropertyDescriptors(value); }
  catch (_error) { throw new TypeError(label + ' could not be safely inspected'); }
  const result = {};
  for (const key of keys) {
    if (typeof key !== 'string' || ['__proto__', 'prototype', 'constructor'].includes(key)) {
      throw new TypeError(label + ' contains an unsupported property key');
    }
    const descriptor = descriptors[key];
    if (!descriptor || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true) {
      throw new TypeError(label + '.' + key + ' must be an enumerable own-data property');
    }
    result[key] = snapshotR824PolicyDescriptorValue(descriptor.value, label + '.' + key, state, depth + 1);
  }
  return result;
}

function snapshotR824ResponsePolicyDescriptorOptions(options, allowedKeys, label) {
  const fail = message => {
    const error = new TypeError(label + ' descriptor options are invalid: ' + message);
    error.code = 'R824_POLICY_DESCRIPTOR_OPTIONS_INVALID';
    throw error;
  };
  try {
    if (!isRecord(options)) fail('expected an ordinary object');
    const snapshot = {};
    for (const key of Reflect.ownKeys(options)) {
      if (typeof key !== 'string' || !allowedKeys.has(key)) fail('unsupported option ' + String(key));
      const descriptor = Object.getOwnPropertyDescriptor(options, key);
      if (!descriptor || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true) {
        fail(key + ' must be an enumerable own-data property');
      }
      if (key === 'profiles') snapshot.profiles = descriptor.value == null
        ? descriptor.value : snapshotR376ActorProfiles(descriptor.value, label + '.profiles');
      else if (key === 'defaultProfile') snapshot.defaultProfile = descriptor.value == null
        ? descriptor.value : snapshotR376ActorProfile(descriptor.value, label + '.defaultProfile');
      else if (key === 'configuration') snapshot.configuration = snapshotR824PolicyDescriptorValue(descriptor.value, label + '.configuration');
      else snapshot[key] = snapshotR824PolicyDescriptorValue(descriptor.value, label + '.' + key);
    }
    return snapshot;
  } catch (error) {
    if (error?.code === 'R824_POLICY_DESCRIPTOR_OPTIONS_INVALID'
        || error?.code === 'R376_TARGET_POSTERIOR_INVALID') throw error;
    fail(String(error?.message || 'could not be safely inspected'));
  }
}

function createR376OpponentPolicyDescriptor(options = {}) {
  const frozenOptions = snapshotR376DescriptorOptions(options);
  const first = GameAI.createGameAiBehaviorPolicy(frozenOptions);
  return Object.freeze({
    id: first.id,
    version: first.version,
    configSha256: first.configSha256,
    createPolicy: () => GameAI.createGameAiBehaviorPolicy(clone(frozenOptions))
  });
}

const R380_SUPPORT_TRIAGE_POLICY_VERSION = 'r380-public-health-support-triage-v1';
const R380_SUPPORT_TRIAGE_RULE = 'lowest_hp_fraction';
const R390_NOMINAL_BASE_HEAL_POLICY_VERSION = 'r390-nominal-base-heal-value-neutral-assumption-v2';
const R390_NOMINAL_BASE_HEAL_TARGET_RULE = 'highest_nominal_base_heal';
const R391_APPLIED_HEAL_POLICY_VERSION = GameAI.R391_APPLIED_HEAL_POLICY_VERSION;
const R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION = GameAI.R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION;

function normalizeR380SupportProfile(profile, label) {
  const normalized = snapshotR376ActorProfile(profile, label);
  if (normalized.supportTargetRule != null
      && normalized.supportTargetRule !== R380_SUPPORT_TRIAGE_RULE) {
    const error = new TypeError(label + '.supportTargetRule is fixed by the R380 support-triage policy');
    error.code = 'R380_SUPPORT_TARGET_RULE_INVALID';
    throw error;
  }
  // Bind the opt-in rule into the underlying R376 configuration digest as
  // well as the outer R380 versioned policy identity.
  normalized.supportTargetRule = R380_SUPPORT_TRIAGE_RULE;
  return normalized;
}

function createR380SupportTriagePolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(options,
    new Set(['id', 'profiles', 'defaultProfile', 'configuration', 'seed']), 'R380');
  const id = requiredText(supplied.id, 'R380 descriptor id');
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {};
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R380 profiles, defaultProfile and configuration must be objects');
  }
  const normalizedProfiles = {};
  for (const [actorRef, profile] of Object.entries(profiles)) {
    normalizedProfiles[actorRef] = normalizeR380SupportProfile(
      profile, 'profiles.' + actorRef);
  }
  const frozenOptions = {
    id,
    version: R380_SUPPORT_TRIAGE_POLICY_VERSION,
    seed: supplied.seed ?? 38001,
    profiles: normalizedProfiles,
    defaultProfile: normalizeR380SupportProfile(defaultProfile, 'defaultProfile'),
    configuration
  };
  const baseDescriptor = createR376OpponentPolicyDescriptor(frozenOptions);
  const createPolicy = () => {
    const base = baseDescriptor.createPolicy();
    return Object.freeze({
      id: base.id,
      version: base.version,
      configSha256: base.configSha256,
      selectAction(input) {
        const beforeSelection = base.snapshotState();
        try {
          // R380 selection is implemented in the maintained R376 profile path;
          // this descriptor adds the immutable policy identity only.
          return base.selectAction(input);
        } catch (error) {
          base.restoreState(beforeSelection);
          throw error;
        }
      },
      snapshotState: () => base.snapshotState(),
      restoreState: snapshot => base.restoreState(snapshot),
      describe: () => ({
        ...base.describe(),
        policyFamily: 'r380_public_health_support_triage',
        supportTargetRule: R380_SUPPORT_TRIAGE_RULE,
        targetInformation: 'same_side_actor_observable_hp_and_max_hp',
        tieBreak: 'lowest_structural_slot_then_candidate_index',
        qualification: 'explicit_simulator_assumption_policy_not_observed_behavior'
      })
    });
  };
  const first = createPolicy();
  return Object.freeze({
    id: first.id,
    version: first.version,
    configSha256: first.configSha256,
    createPolicy
  });
}

function normalizeR390NominalBaseHealProfile(profile, label) {
  const normalized = snapshotR376ActorProfile(profile, label);
  if (normalized.supportTargetRule != null
      && normalized.supportTargetRule !== R390_NOMINAL_BASE_HEAL_TARGET_RULE) {
    const error = new TypeError(label + '.supportTargetRule is fixed by the R390 nominal base-heal policy');
    error.code = 'R390_SUPPORT_TARGET_RULE_INVALID';
    throw error;
  }
  // The version and support rule are both part of the underlying R376 config digest.
  normalized.supportTargetRule = R390_NOMINAL_BASE_HEAL_TARGET_RULE;
  return normalized;
}

function createR390NominalBaseHealValuePolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(options,
    new Set(['id', 'profiles', 'defaultProfile', 'configuration', 'seed']), 'R390');
  const id = requiredText(supplied.id, 'R390 descriptor id');
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {};
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R390 profiles, defaultProfile and configuration must be objects');
  }
  const normalizedProfiles = {};
  for (const [actorRef, profile] of Object.entries(profiles)) {
    normalizedProfiles[actorRef] = normalizeR390NominalBaseHealProfile(
      profile, 'profiles.' + actorRef);
  }
  const frozenOptions = {
    id,
    version: R390_NOMINAL_BASE_HEAL_POLICY_VERSION,
    seed: supplied.seed ?? 39001,
    profiles: normalizedProfiles,
    defaultProfile: normalizeR390NominalBaseHealProfile(defaultProfile, 'defaultProfile'),
    configuration
  };
  const baseDescriptor = createR376OpponentPolicyDescriptor(frozenOptions);
  const createPolicy = () => {
    const base = baseDescriptor.createPolicy();
    return Object.freeze({
      id: base.id,
      version: base.version,
      configSha256: base.configSha256,
      selectAction(input) {
        const beforeSelection = base.snapshotState();
        try {
          return base.selectAction(input);
        } catch (error) {
          base.restoreState(beforeSelection);
          throw error;
        }
      },
      snapshotState: () => base.snapshotState(),
      restoreState: snapshot => base.restoreState(snapshot),
      describe: () => ({
        ...base.describe(),
        policyFamily: 'r390_nominal_base_heal_value',
        supportTargetRule: R390_NOMINAL_BASE_HEAL_TARGET_RULE,
        targetInformation: 'same_side_actor_observable_hp_and_max_hp_only',
        healValue: 'min(max_hp_minus_hp, round(max_hp_times_canonical_heal_rate))',
        healRateSource: 'src/core/skill_rules.js canonical Heal entry',
        healValueInterpretation: 'nominal_base_rate_estimate_only_not_engine_applied_heal',
        healValueAssumption: 'assumes_pre_poison_heal_multiplier_1_and_neutral_recipient_modifiers_for_synthetic_policy_scoring_only',
        healValueExcludedInputs: ['action.healMultiplier', 'recipient Poison reduction', 'recipient Miracle Thread heal cut'],
        healValueUnknowns: 'excluded inputs may be missing or unavailable; missing or unavailable inputs are unknown, not evidence of neutral state',
        tieBreak: 'highest_nominal_base_hp_restoration_estimate_then_lowest_hp_fraction_then_structural_slot_then_candidate_index',
        qualification: 'explicit_simulator_assumption_not_observed_behavior_or_native_applied_heal_prediction'
      })
    });
  };
  const first = createPolicy();
  return Object.freeze({
    id: first.id,
    version: first.version,
    configSha256: first.configSha256,
    createPolicy
  });
}


/**
 * Expose the maintained Engine-applied-Heal response policy through the
 * versioned R824 ensemble factory. The shared GameAI implementation owns all
 * target scoring and unknown-state handling; this adapter only applies the
 * ensemble's bounded option snapshot and pinned policy identity.
 */
function createR391AppliedHealValuePolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(options,
    new Set(['id', 'profiles', 'defaultProfile', 'configuration', 'seed']), 'R391');
  const id = requiredText(supplied.id, 'R391 descriptor id');
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {};
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R391 profiles, defaultProfile and configuration must be objects');
  }
  return GameAI.createR391AppliedHealValuePolicyDescriptor({
    id,
    version: R391_APPLIED_HEAL_POLICY_VERSION,
    seed: supplied.seed ?? 39101,
    profiles,
    defaultProfile,
    configuration
  });
}

/**
 * Expose the version-pinned R394 Revive recipient heuristic through the R824
 * ensemble. GameAI owns the descriptor-safe read set and deterministic target
 * ranking; this adapter binds the immutable R394 policy identity.
 */
function createR394ReviveResourceFractionPolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(options,
    new Set(['id', 'profiles', 'defaultProfile', 'configuration', 'seed']), 'R394');
  const id = requiredText(supplied.id, 'R394 descriptor id');
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {};
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R394 profiles, defaultProfile and configuration must be objects');
  }
  return GameAI.createR394ReviveResourceFractionPolicyDescriptor({
    id,
    version: R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION,
    seed: supplied.seed ?? 39401,
    profiles,
    defaultProfile,
    configuration
  });
}

const R381_TOKEN_CONSERVATION_POLICY_VERSION = 'r381-token-conservation-v1';

/**
 * A resource-conserving opponent archetype. It chooses the lowest fixed token
 * cost among the exact actor-observable candidates supplied by the Engine.
 * Costs must be projected as own data properties by a provider that has
 * already validated them against the canonical skill book; this policy never
 * treats an absent/invalid cost as zero and never creates a candidate.
 */
function createR381TokenConservationPolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(options, new Set(['id']), 'R381');
  const id = requiredText(supplied.id, 'R381 descriptor id');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
    throw new TypeError('R381 descriptor id must be a short stable identifier');
  }
  const version = R381_TOKEN_CONSERVATION_POLICY_VERSION;
  const identity = Object.freeze({
    schema: 'veyra.r381.token_conservation_policy.v1',
    id,
    version,
    selectionRule: 'minimum_nonnegative_safe_integer_token_cost',
    candidateCostField: 'cost',
    costAuthority: 'verified_against_src_core_skill_rules_data_skill_book_json',
    tieBreak: 'lowest_current_candidate_index',
    missingOrInvalidCost: 'reject',
    evidenceClass: 'simulator_assumption'
  });
  const configSha256 = R173.hashJson(identity);

  function selectAction(input) {
    if (!isRecord(input) || !Array.isArray(input.candidates) || input.candidates.length === 0) {
      const error = new TypeError('R381 requires a nonempty actor-observable legal candidate set');
      error.code = 'R381_CANDIDATE_SET_INVALID';
      throw error;
    }
    let selected = null;
    for (let index = 0; index < input.candidates.length; index += 1) {
      const candidate = input.candidates[index];
      if (!isRecord(candidate)) {
        const error = new TypeError('R381 candidate ' + index + ' must be an own-data record');
        error.code = 'R381_CANDIDATE_SET_INVALID';
        throw error;
      }
      let handleDescriptor;
      let skillDescriptor;
      let costDescriptor;
      try {
        handleDescriptor = Object.getOwnPropertyDescriptor(candidate, 'handle');
        skillDescriptor = Object.getOwnPropertyDescriptor(candidate, 'skill');
        costDescriptor = Object.getOwnPropertyDescriptor(candidate, 'cost');
      } catch (_error) {
        const error = new TypeError('R381 could not inspect candidate ' + index);
        error.code = 'R381_CANDIDATE_SET_INVALID';
        throw error;
      }
      const expectedHandle = 'candidate:' + index;
      if (!handleDescriptor || handleDescriptor.enumerable !== true
          || !Object.hasOwn(handleDescriptor, 'value')
          || handleDescriptor.value !== expectedHandle) {
        const error = new TypeError('R381 candidate handles must bind to the exact current ordered candidate set');
        error.code = 'R381_CANDIDATE_SET_INVALID';
        throw error;
      }
      if (!skillDescriptor || skillDescriptor.enumerable !== true
          || !Object.hasOwn(skillDescriptor, 'value')
          || typeof skillDescriptor.value !== 'string' || !skillDescriptor.value.trim()) {
        const error = new TypeError('R381 candidate skill name must be an explicit own-data string');
        error.code = 'R381_CANDIDATE_SET_INVALID';
        throw error;
      }
      const skillName = skillDescriptor.value;
      const canonicalCost = SkillRules.skillBook().skills?.[skillName]?.cost;
      if (!Number.isSafeInteger(canonicalCost) || canonicalCost < 0) {
        const error = new Error('R381 cannot resolve a fixed canonical token cost for candidate skill ' + skillName);
        error.code = 'R381_TOKEN_COST_UNKNOWN';
        error.candidateHandle = expectedHandle;
        throw error;
      }
      if (!costDescriptor || costDescriptor.enumerable !== true
          || !Object.hasOwn(costDescriptor, 'value')) {
        const error = new Error('R381 requires an explicit own-data token cost for every candidate');
        error.code = 'R381_TOKEN_COST_UNKNOWN';
        error.candidateHandle = expectedHandle;
        throw error;
      }
      const cost = costDescriptor.value;
      if (!Number.isSafeInteger(cost) || cost < 0) {
        const error = new TypeError('R381 candidate token cost must be a nonnegative safe integer');
        error.code = 'R381_TOKEN_COST_INVALID';
        error.candidateHandle = expectedHandle;
        throw error;
      }
      if (cost !== canonicalCost) {
        const error = new Error('R381 projected cost does not match the canonical skill-book token cost for ' + skillName);
        error.code = 'R381_TOKEN_COST_MISMATCH';
        error.candidateHandle = expectedHandle;
        error.canonicalCost = canonicalCost;
        error.projectedCost = cost;
        throw error;
      }
      if (selected === null || cost < selected.cost) {
        selected = { handle: expectedHandle, cost, index };
      }
    }
    return selected.handle;
  }

  const createPolicy = () => Object.freeze({
    id,
    version,
    configSha256,
    selectAction,
    describe() {
      return {
        schema: identity.schema,
        id,
        version,
        configSha256,
        policyFamily: 'r381_token_conservation',
        selectionRule: identity.selectionRule,
        candidateCostField: identity.candidateCostField,
        costAuthority: identity.costAuthority,
        tieBreak: identity.tieBreak,
        missingOrInvalidCost: identity.missingOrInvalidCost,
        worldProbabilitiesAssigned: false,
        qualification: 'explicit_simulator_assumption_policy_not_observed_behavior'
      };
    }
  });
  return Object.freeze({ id, version, configSha256, createPolicy });
}

const R382_STUN_FOCUS_POLICY_VERSION = 'r382-stun-focus-v1';

function createR382StunFocusPolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(
    options, new Set(['id', 'seed', 'profiles', 'defaultProfile', 'configuration']), 'R382');
  const id = requiredText(supplied.id, 'R382 descriptor id');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
    throw new TypeError('R382 descriptor id must be a short stable identifier');
  }
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {
    rotationSlots: ['Slash'],
    targetType: 'st_low'
  };
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R382 profiles, defaultProfile and configuration must be objects');
  }
  if (configuration.stunAwareTargetPreference != null
      && configuration.stunAwareTargetPreference !== true) {
    const error = new TypeError('R382 fixes stunAwareTargetPreference to true');
    error.code = 'R382_STUN_FOCUS_CONFIGURATION_INVALID';
    throw error;
  }
  const frozenOptions = {
    id,
    version: R382_STUN_FOCUS_POLICY_VERSION,
    seed: supplied.seed ?? 38201,
    profiles: snapshotR376ActorProfiles(profiles, 'R382 profiles'),
    defaultProfile: snapshotR376ActorProfile(defaultProfile, 'R382 defaultProfile'),
    configuration: {
      ...clone(configuration),
      stunAwareTargetPreference: true
    }
  };
  const baseDescriptor = createR376OpponentPolicyDescriptor(frozenOptions);
  const createPolicy = () => {
    const base = baseDescriptor.createPolicy();
    return Object.freeze({
      id: base.id,
      version: base.version,
      configSha256: base.configSha256,
      selectAction(input) {
        return base.selectAction(input);
      },
      snapshotState: () => base.snapshotState(),
      restoreState: snapshot => base.restoreState(snapshot),
      describe: () => ({
        ...base.describe(),
        policyFamily: 'r382_public_stun_focus',
        targetRule: 'prefer_known_active_stun_then_apply_configured_r376_target_type',
        targetStatusField: 'actor_observable_public.stunTurns',
        unknownStatus: 'not_treated_as_zero_or_active',
        targetDomain: 'current_engine_projected_legal_attack_candidates_only',
        worldProbabilitiesAssigned: false,
        qualification: 'explicit_simulator_assumption_policy_not_observed_behavior'
      })
    });
  };
  const first = createPolicy();
  return Object.freeze({
    id: first.id,
    version: first.version,
    configSha256: first.configSha256,
    createPolicy
  });
}

const R383_STUN_AVOIDANCE_POLICY_VERSION = 'r383-stun-avoidance-v1';

function createR383StunAvoidancePolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(
    options, new Set(['id', 'seed', 'profiles', 'defaultProfile', 'configuration']), 'R383');
  const id = requiredText(supplied.id, 'R383 descriptor id');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
    throw new TypeError('R383 descriptor id must be a short stable identifier');
  }
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {
    rotationSlots: ['Slash'],
    targetType: 'st_low'
  };
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R383 profiles, defaultProfile and configuration must be objects');
  }
  if (configuration.stunAvoidanceTargetPreference != null
      && configuration.stunAvoidanceTargetPreference !== true) {
    const error = new TypeError('R383 fixes stunAvoidanceTargetPreference to true');
    error.code = 'R383_STUN_AVOIDANCE_CONFIGURATION_INVALID';
    throw error;
  }
  if (configuration.stunAwareTargetPreference === true) {
    const error = new TypeError('R383 stun avoidance cannot be combined with R382 stun focus');
    error.code = 'R383_STUN_TARGET_PREFERENCE_CONFLICT';
    throw error;
  }
  const frozenOptions = {
    id,
    version: R383_STUN_AVOIDANCE_POLICY_VERSION,
    seed: supplied.seed ?? 38301,
    profiles: snapshotR376ActorProfiles(profiles, 'R383 profiles'),
    defaultProfile: snapshotR376ActorProfile(defaultProfile, 'R383 defaultProfile'),
    configuration: {
      ...clone(configuration),
      stunAvoidanceTargetPreference: true
    }
  };
  const baseDescriptor = createR376OpponentPolicyDescriptor(frozenOptions);
  const createPolicy = () => {
    const base = baseDescriptor.createPolicy();
    return Object.freeze({
      id: base.id,
      version: base.version,
      configSha256: base.configSha256,
      selectAction(input) {
        return base.selectAction(input);
      },
      snapshotState: () => base.snapshotState(),
      restoreState: snapshot => base.restoreState(snapshot),
      describe: () => ({
        ...base.describe(),
        policyFamily: 'r383_public_stun_avoidance',
        targetRule: 'exclude_known_active_stun_within_current_preference_subset_when_an_alternative_remains_then_apply_configured_r376_target_type',
        targetStatusField: 'actor_observable_public.stunTurns',
        unknownStatus: 'retained_as_unresolved_candidate_not_assumed_inactive',
        targetDomain: 'current_engine_projected_legal_attack_candidates_only',
        worldProbabilitiesAssigned: false,
        qualification: 'explicit_simulator_assumption_policy_not_observed_behavior'
      })
    });
  };
  const first = createPolicy();
  return Object.freeze({
    id: first.id,
    version: first.version,
    configSha256: first.configSha256,
    createPolicy
  });
}

function controlledSideGameplayStateDigest(initialState, side) {
  let arrayState = false;
  try {
    arrayState = WORLD_INVENTORY_INTRINSICS.isArray(initialState);
  } catch (_reflectionError) {
    arrayState = false;
  }
  if (!arrayState) throw new TypeError('controlled-side initial state must be an array');
  let lengthDescriptor;
  try {
    lengthDescriptor = WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptor(initialState, 'length');
  } catch (_reflectionError) {
    lengthDescriptor = null;
  }
  if (!lengthDescriptor
      || !WORLD_INVENTORY_INTRINSICS.reflectApply(
        WORLD_INVENTORY_INTRINSICS.hasOwnProperty, lengthDescriptor, ['value'])
      || !WORLD_INVENTORY_INTRINSICS.numberIsSafeInteger(lengthDescriptor.value)
      || lengthDescriptor.value < 0 || lengthDescriptor.value > 512) {
    const error = new TypeError('controlled-side initial state requires a bounded own-data array length');
    error.code = 'R824_CONTROLLED_SIDE_STATE_MISMATCH';
    throw error;
  }
  const ownSide = [];
  for (let index = 0; index < lengthDescriptor.value; index += 1) {
    let unitSlot;
    try {
      unitSlot = WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptor(initialState, String(index));
    } catch (_reflectionError) {
      unitSlot = null;
    }
    if (!unitSlot
        || !WORLD_INVENTORY_INTRINSICS.reflectApply(
          WORLD_INVENTORY_INTRINSICS.hasOwnProperty, unitSlot, ['value'])) {
      const error = new TypeError('controlled-side initial state must use dense own-data rows');
      error.code = 'R824_CONTROLLED_SIDE_STATE_MISMATCH';
      throw error;
    }
    const unit = unitSlot.value;
    let unitIsArray = false;
    try {
      unitIsArray = WORLD_INVENTORY_INTRINSICS.isArray(unit);
    } catch (_reflectionError) {
      unitIsArray = true;
    }
    if (!unit || typeof unit !== 'object' || unitIsArray) {
      const error = new TypeError('controlled-side combatants must be own-data records');
      error.code = 'R824_CONTROLLED_SIDE_STATE_MISMATCH';
      throw error;
    }
    let sideDescriptor;
    try {
      sideDescriptor = WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptor(unit, 'side');
    } catch (_reflectionError) {
      sideDescriptor = null;
    }
    if (!sideDescriptor || sideDescriptor.enumerable !== true
        || !WORLD_INVENTORY_INTRINSICS.reflectApply(
          WORLD_INVENTORY_INTRINSICS.hasOwnProperty, sideDescriptor, ['value'])) {
      const error = new TypeError('controlled-side combatants require enumerable own-data side identity');
      error.code = 'R824_CONTROLLED_SIDE_STATE_MISMATCH';
      throw error;
    }
    if (sideDescriptor.value !== side) continue;
    const row = WORLD_INVENTORY_INTRINSICS.objectCreate(null);
    let keys;
    try {
      keys = WORLD_INVENTORY_INTRINSICS.ownKeys(unit);
    } catch (_reflectionError) {
      const error = new TypeError('controlled-side combatant keys must be inspectable');
      error.code = 'R824_CONTROLLED_SIDE_STATE_MISMATCH';
      throw error;
    }
    for (let keyIndex = 0; keyIndex < keys.length; keyIndex += 1) {
      const key = keys[keyIndex];
      // R244 Frostfire knownness is provenance metadata, not gameplay state.
      // Retain the actual Frostfire ledger and every other gameplay field.
      if (key === 'frostfireEffectsFieldState' || typeof key !== 'string') continue;
      let descriptor;
      try {
        descriptor = WORLD_INVENTORY_INTRINSICS.getOwnPropertyDescriptor(unit, key);
      } catch (_reflectionError) {
        descriptor = null;
      }
      if (!descriptor) {
        const error = new TypeError('controlled-side combatant descriptors must be inspectable');
        error.code = 'R824_CONTROLLED_SIDE_STATE_MISMATCH';
        throw error;
      }
      if (descriptor.enumerable !== true) continue;
      if (!WORLD_INVENTORY_INTRINSICS.reflectApply(
        WORLD_INVENTORY_INTRINSICS.hasOwnProperty, descriptor, ['value'])) {
        const error = new Error('controlled-side combat state must use enumerable own-data fields');
        error.code = 'R824_CONTROLLED_SIDE_STATE_MISMATCH';
        throw error;
      }
      WORLD_INVENTORY_INTRINSICS.defineProperty(row, key, {
        value: descriptor.value, enumerable: true, configurable: true, writable: true
      });
    }
    ownSide[ownSide.length] = row;
  }
  return R173.hashJson(ownSide);
}

const R384_POISON_SYNERGY_POLICY_VERSION = GameAI.R384_POISON_SYNERGY_POLICY_VERSION;
const R386_SHIELD_SYNERGY_POLICY_VERSION = GameAI.R386_SHIELD_SYNERGY_POLICY_VERSION;
const R388_MAX_HP_RIDER_VALUE_POLICY_VERSION = GameAI.R388_MAX_HP_RIDER_VALUE_POLICY_VERSION;
const R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION = GameAI.R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION;
const R395_COMPOUND_TARGET_VALUE_POLICY_VERSION = GameAI.R395_COMPOUND_TARGET_VALUE_POLICY_VERSION;

function createR384PoisonSynergyPolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(
    options, new Set(['id', 'seed', 'profiles', 'defaultProfile', 'configuration']), 'R384');
  const id = requiredText(supplied.id, 'R384 descriptor id');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
    throw new TypeError('R384 descriptor id must be a short stable identifier');
  }
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {
    rotationSlots: ['Slash'],
    targetType: 'st_low'
  };
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R384 profiles, defaultProfile and configuration must be objects');
  }
  // The underlying GameAI descriptor pins the version and the required
  // poisonedTargetSynergyPreference=true rule. This public Ensemble factory
  // supplies the same bounded option snapshot and stable defaults as R382/R383.
  return GameAI.createR384PoisonSynergyPolicyDescriptor({
    id,
    version: R384_POISON_SYNERGY_POLICY_VERSION,
    seed: supplied.seed ?? 38401,
    profiles,
    defaultProfile,
    configuration
  });
}

function createR386ShieldSynergyPolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(options,
    new Set(['id', 'seed', 'profiles', 'defaultProfile', 'configuration']), 'R386');
  const id = requiredText(supplied.id, 'R386 descriptor id');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
    throw new TypeError('R386 descriptor id must be a short stable identifier');
  }
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {
    rotationSlots: ['Slash'],
    targetType: 'st_low'
  };
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R386 profiles, defaultProfile and configuration must be objects');
  }
  return GameAI.createR386ShieldSynergyPolicyDescriptor({
    id,
    version: R386_SHIELD_SYNERGY_POLICY_VERSION,
    seed: supplied.seed ?? 38601,
    profiles,
    defaultProfile,
    configuration
  });
}

function createR388MaxHpRiderValuePolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(options,
    new Set(['id', 'seed', 'profiles', 'defaultProfile', 'configuration']), 'R388');
  const id = requiredText(supplied.id, 'R388 descriptor id');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
    throw new TypeError('R388 descriptor id must be a short stable identifier');
  }
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {
    rotationSlots: ['Slash'],
    targetType: 'st_low'
  };
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R388 profiles, defaultProfile and configuration must be objects');
  }
  return GameAI.createR388MaxHpRiderValuePolicyDescriptor({
    id,
    version: R388_MAX_HP_RIDER_VALUE_POLICY_VERSION,
    seed: supplied.seed ?? 38801,
    profiles,
    defaultProfile,
    configuration
  });
}

/**
 * Expose the maintained R387 Final Sentence lifesteal target policy through
 * the R824 ensemble. The shared GameAI descriptor owns the cap-safe target
 * preference and rejects version/configuration overrides; this adapter only
 * snapshots the bounded ensemble options and pins the public policy identity.
 */
function createR387FinalSentencePoisonedLifestealPolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(options,
    new Set(['id', 'seed', 'profiles', 'defaultProfile', 'configuration']), 'R387');
  const id = requiredText(supplied.id, 'R387 descriptor id');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
    throw new TypeError('R387 descriptor id must be a short stable identifier');
  }
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {
    rotationSlots: ['Final Sentence'],
    targetType: 'st_low'
  };
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R387 profiles, defaultProfile and configuration must be objects');
  }
  return GameAI.createR387FinalSentencePoisonedLifestealPolicyDescriptor({
    id,
    version: R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION,
    seed: supplied.seed ?? 38701,
    profiles,
    defaultProfile,
    configuration
  });
}

/**
 * Expose the maintained compound target-value response policy through R824.
 * GameAI owns the conditional preference rules and immutable version pin;
 * this adapter validates bounded ensemble options and preserves one policy
 * identity across every world/policy rollout cell.
 */
function createR395CompoundTargetValuePolicyDescriptor(options = {}) {
  const supplied = snapshotR824ResponsePolicyDescriptorOptions(options,
    new Set(['id', 'seed', 'profiles', 'defaultProfile', 'configuration']), 'R395');
  const id = requiredText(supplied.id, 'R395 descriptor id');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(id)) {
    throw new TypeError('R395 descriptor id must be a short stable identifier');
  }
  const profiles = supplied.profiles ?? {};
  const defaultProfile = supplied.defaultProfile ?? {
    rotationSlots: ['Slash'],
    targetType: 'st_low'
  };
  const configuration = supplied.configuration ?? {};
  if (!isRecord(profiles) || !isRecord(defaultProfile) || !isRecord(configuration)) {
    throw new TypeError('R395 profiles, defaultProfile and configuration must be objects');
  }
  return GameAI.createR395CompoundTargetValuePolicyDescriptor({
    id,
    version: R395_COMPOUND_TARGET_VALUE_POLICY_VERSION,
    seed: supplied.seed ?? 39501,
    profiles,
    defaultProfile,
    configuration
  });
}

const R378_OBSERVED_POLICY_SCHEMA = 'veyra.r378.observed_timeout_ai_behavior_policy_set.v3';
const R378_POLICY_VERSION = 'r378-observed-timeout-ai-behavior-hypotheses-v5';
const R378_CONTROLLER_EVIDENCE = 'explicit_same_actor_same_turn_timeout_message';
const R378_ALLOWED_EVIDENCE_CLASSES = new Set(['historical_inference', 'simulator_assumption']);
const R378_MAX_OBSERVED_SKILLS = 6;
const R378_MAX_ROTATION_SLOTS = GameAI.MAX_ROTATION_SLOTS;
const R378_MAX_REPLAY_OBSERVATION_STEPS = 10000000;
const R378_MAX_POLICY_HYPOTHESES = 256;

function r378Error(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function snapshotR378PlainData(value, label, state = { nodes: 0 }, depth = 0) {
  state.nodes += 1;
  if (state.nodes > 20000 || depth > 16) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
      label + ' exceeds the bounded evidence snapshot size');
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
        label + ' contains a non-finite number');
    }
    return value;
  }
  if (Array.isArray(value)) {
    let descriptors;
    let prototype;
    try {
      prototype = Object.getPrototypeOf(value);
      descriptors = Object.getOwnPropertyDescriptors(value);
    } catch (_error) {
      throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
        label + ' could not be safely inspected');
    }
    if (prototype !== Array.prototype || !descriptors.length
        || !Number.isSafeInteger(descriptors.length.value)
        || descriptors.length.value < 0 || descriptors.length.value > 10000) {
      throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
        label + ' must be a bounded ordinary array');
    }
    const length = descriptors.length.value;
    const keys = Reflect.ownKeys(descriptors);
    if (keys.some(key => typeof key !== 'string')
        || keys.length !== length + 1
        || keys.some(key => key !== 'length'
          && (!/^(?:0|[1-9]\d*)$/.test(key) || Number(key) >= length))) {
      throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
        label + ' must be a dense array without extra properties');
    }
    const output = [];
    for (let index = 0; index < length; index += 1) {
      const descriptor = descriptors[String(index)];
      if (!descriptor || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true) {
        throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
          label + '[' + index + '] must be an enumerable own data property');
      }
      output.push(snapshotR378PlainData(descriptor.value,
        label + '[' + index + ']', state, depth + 1));
    }
    return output;
  }
  if (!isRecord(value)) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
      label + ' contains a non-plain value');
  }
  let prototype;
  let descriptors;
  try {
    prototype = Object.getPrototypeOf(value);
    descriptors = Object.getOwnPropertyDescriptors(value);
  } catch (_error) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
      label + ' could not be safely inspected');
  }
  if (prototype !== Object.prototype && prototype !== null) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
      label + ' must be an ordinary own-data record');
  }
  const keys = Reflect.ownKeys(descriptors);
  if (keys.some(key => typeof key !== 'string')) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
      label + ' must not contain symbol properties');
  }
  const output = {};
  for (const key of keys) {
    const descriptor = descriptors[key];
    if (['__proto__', 'prototype', 'constructor'].includes(key)
        || !Object.hasOwn(descriptor, 'value') || descriptor.enumerable !== true) {
      throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
        label + '.' + key + ' must be an enumerable own data property');
    }
    output[key] = snapshotR378PlainData(descriptor.value,
      label + '.' + key, state, depth + 1);
  }
  return output;
}

function r378RequiredText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
      label + ' must be a nonempty string');
  }
  return value.trim();
}

function r378RequiredSafeInteger(value, label, minimum = 0) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
      label + ' must be a safe integer at least ' + minimum);
  }
  return value;
}

function normalizeR378TargetObservation(value, row, index) {
  if (value == null) return null;
  const label = 'traceRows[' + index + '].targetObservation';
  const snapshot = snapshotR378PlainData(value, label);
  const requiredKeys = ['candidateSetSha256', 'candidates', 'schema', 'targetKey'];
  if (!isRecord(snapshot) || Object.keys(snapshot).sort().join('|')
      !== requiredKeys.sort().join('|')
      || snapshot.schema !== 'veyra.r378.observed_target_decision.v1') {
    throw r378Error('R378_OBSERVED_TARGET_OBSERVATION_INVALID',
      label + ' must match the exact versioned target-decision shape');
  }
  if (!['atk', 'attack'].includes(String(row.kind).toLowerCase())) {
    throw r378Error('R378_OBSERVED_TARGET_OBSERVATION_INVALID',
      label + ' is permitted only on an observed attack action');
  }
  if (!Array.isArray(snapshot.candidates)
      || snapshot.candidates.length < 1 || snapshot.candidates.length > 32) {
    throw r378Error('R378_OBSERVED_TARGET_CANDIDATES_INVALID',
      label + '.candidates must contain between one and 32 decision-time target alternatives');
  }
  const candidates = snapshot.candidates.map((candidate, candidateIndex) => {
    const candidateLabel = label + '.candidates[' + candidateIndex + ']';
    if (!isRecord(candidate)
        || Object.keys(candidate).sort().join('|') !== ['hp', 'key', 'role', 'slot'].sort().join('|')) {
      throw r378Error('R378_OBSERVED_TARGET_CANDIDATES_INVALID',
        candidateLabel + ' must contain exactly key, hp, slot and role');
    }
    const key = r378RequiredText(candidate.key, candidateLabel + '.key');
    if (key.length > 256 || typeof candidate.hp !== 'number'
        || !Number.isFinite(candidate.hp) || candidate.hp <= 0
        || !Number.isSafeInteger(candidate.slot) || candidate.slot < 1 || candidate.slot > 5
        || typeof candidate.role !== 'string') {
      throw r378Error('R378_OBSERVED_TARGET_CANDIDATES_INVALID',
        candidateLabel + ' contains an invalid key, HP, slot or role');
    }
    return { key, hp: candidate.hp, slot: candidate.slot, role: candidate.role };
  });
  if (new Set(candidates.map(candidate => candidate.key)).size !== candidates.length) {
    throw r378Error('R378_OBSERVED_TARGET_CANDIDATES_INVALID',
      label + '.candidates contains duplicate target keys');
  }
  const targetKey = r378RequiredText(snapshot.targetKey, label + '.targetKey');
  const targetId = r378RequiredText(row.targetId, 'traceRows[' + index + '].targetId');
  if (targetId !== targetKey || !candidates.some(candidate => candidate.key === targetKey)) {
    throw r378Error('R378_OBSERVED_TARGET_ACTION_BINDING_MISMATCH',
      label + ' must identify the target selected by the same observed action');
  }
  const candidateSetSha256 = requiredDigest(snapshot.candidateSetSha256,
    label + '.candidateSetSha256');
  if (candidateSetSha256 !== R173.hashJson(candidates)) {
    throw r378Error('R378_OBSERVED_TARGET_CANDIDATE_SET_DIGEST_MISMATCH',
      label + ' candidate-set digest does not match the normalized decision-time target alternatives');
  }
  return {
    schema: snapshot.schema,
    candidateSetSha256,
    candidates,
    targetKey
  };
}

function normalizeR378ObservedTraceRows(value) {
  const rows = snapshotR378PlainData(value, 'traceRows');
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > 10000) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
      'traceRows must contain between two and 10000 action observations');
  }
  const allowedKeys = new Set([
    'actionAutoFlag', 'explicitTimeoutMessage', 'controllerEvidence',
    'matchId', 'actorId', 'timeoutActorId', 'turnNo', 'timeoutTurnNo',
    'timeoutLogId', 'logId', 'timestamp', 'actorClass', 'mode',
    'skillName', 'tokensBefore', 'resourceBefore', 'resourceMax', 'kind',
    'targetId', 'targetObservation'
  ]);
  const normalized = rows.map((row, index) => {
    if (!isRecord(row) || Object.keys(row).some(key => !allowedKeys.has(key))) {
      throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
        'traceRows[' + index + '] has an unsupported evidence shape');
    }
    const required = [
      'explicitTimeoutMessage', 'controllerEvidence', 'matchId', 'actorId',
      'timeoutActorId', 'turnNo', 'timeoutTurnNo', 'timeoutLogId', 'logId',
      'timestamp', 'actorClass', 'mode', 'skillName', 'tokensBefore',
      'resourceBefore', 'resourceMax', 'kind'
    ];
    if (required.some(key => !Object.hasOwn(row, key))) {
      throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
        'traceRows[' + index + '] is missing a required per-action field');
    }
    if (row.actionAutoFlag !== undefined
        && row.actionAutoFlag !== null && typeof row.actionAutoFlag !== 'boolean') {
      throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
        'traceRows[' + index + '].actionAutoFlag must remain boolean or null');
    }
    const matchId = r378RequiredText(row.matchId, 'traceRows[' + index + '].matchId');
    const actorId = r378RequiredText(row.actorId, 'traceRows[' + index + '].actorId');
    const timeoutActorId = r378RequiredText(row.timeoutActorId,
      'traceRows[' + index + '].timeoutActorId');
    const actorClass = r378RequiredText(row.actorClass,
      'traceRows[' + index + '].actorClass');
    const mode = r378RequiredText(row.mode, 'traceRows[' + index + '].mode');
    const skillName = r378RequiredText(row.skillName,
      'traceRows[' + index + '].skillName');
    const kind = r378RequiredText(row.kind, 'traceRows[' + index + '].kind');
    const turnNo = r378RequiredSafeInteger(row.turnNo,
      'traceRows[' + index + '].turnNo');
    const timeoutTurnNo = r378RequiredSafeInteger(row.timeoutTurnNo,
      'traceRows[' + index + '].timeoutTurnNo');
    const timeoutLogId = r378RequiredSafeInteger(row.timeoutLogId,
      'traceRows[' + index + '].timeoutLogId', 1);
    const logId = r378RequiredSafeInteger(row.logId,
      'traceRows[' + index + '].logId', 1);
    if (timeoutActorId !== actorId || timeoutTurnNo !== turnNo
        || timeoutLogId >= logId || typeof row.timestamp !== 'number'
        || !Number.isFinite(row.timestamp) || row.timestamp < 0
        || !Number.isSafeInteger(row.tokensBefore) || row.tokensBefore < 0
        || typeof row.resourceBefore !== 'number' || !Number.isFinite(row.resourceBefore)
        || row.resourceBefore < 0 || typeof row.resourceMax !== 'number'
        || !Number.isFinite(row.resourceMax) || !(row.resourceMax > 0)) {
      throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
        'traceRows[' + index + '] has inconsistent actor/turn ordering or invalid action resources');
    }
    if (!['solo', 'team'].includes(mode)) {
      throw r378Error('R378_OBSERVED_POLICY_TRACE_INVALID',
        'traceRows[' + index + '].mode must be solo or team');
    }
    return {
      ...(row.actionAutoFlag !== undefined ? { actionAutoFlag: row.actionAutoFlag } : {}),
      explicitTimeoutMessage: row.explicitTimeoutMessage,
      controllerEvidence: row.controllerEvidence,
      matchId,
      actorId,
      timeoutActorId,
      turnNo,
      timeoutTurnNo,
      timeoutLogId,
      logId,
      timestamp: row.timestamp,
      actorClass,
      mode,
      skillName,
      tokensBefore: row.tokensBefore,
      resourceBefore: row.resourceBefore,
      resourceMax: row.resourceMax,
      kind,
      ...(row.targetId !== undefined ? { targetId: r378RequiredText(row.targetId,
        'traceRows[' + index + '].targetId') } : {}),
      ...(row.targetObservation !== undefined
        ? { targetObservation: normalizeR378TargetObservation(row.targetObservation, row, index) }
        : {})
    };
  });
  return normalized;
}

function enumerateR378MinimalRotationHypotheses(observations) {
  const names = [...new Set(observations.map(row => row.skillName))];
  if (names.length > R378_MAX_OBSERVED_SKILLS) {
    throw r378Error('R378_OBSERVED_POLICY_SKILL_SET_TOO_LARGE',
      'observed rotation inference supports at most six distinct skills');
  }
  if (!Number.isSafeInteger(R378_MAX_ROTATION_SLOTS)
      || R378_MAX_ROTATION_SLOTS < 1
      || R378_MAX_ROTATION_SLOTS > R378_MAX_OBSERVED_SKILLS) {
    throw r378Error('R378_OBSERVED_POLICY_ROTATION_LIMIT_INVALID',
      'R378 requires a supported R376 rotation-slot limit between one and six');
  }
  let accepted = [];
  let candidatesTested = 0;
  let skipVariantsTested = 0;
  let replayObservationSteps = 0;
  let selectedSlotCount = 0;
  for (let slotCount = 1; slotCount <= R378_MAX_ROTATION_SLOTS; slotCount += 1) {
    const atLength = [];
    function visit(prefix) {
      if (prefix.length === slotCount) {
        candidatesTested += 1;
        const eligible = [...new Set(prefix.filter(skillName =>
          Object.hasOwn(GameAI.SKIP_DURATION_OWN_ACTIONS, skillName)))];
        const variantCount = 1 << eligible.length;
        for (let mask = 0; mask < variantCount; mask += 1) {
          skipVariantsTested += 1;
          if (replayObservationSteps + observations.length
              > R378_MAX_REPLAY_OBSERVATION_STEPS) {
            throw r378Error('R378_OBSERVED_POLICY_SEARCH_BUDGET_EXCEEDED',
              'repeated-slot rotation inference exceeded its bounded replay-observation work limit');
          }
          replayObservationSteps += observations.length;
          const skipIfEffectActive = {};
          for (let bit = 0; bit < eligible.length; bit += 1) {
            if ((mask & (1 << bit)) !== 0) skipIfEffectActive[eligible[bit]] = true;
          }
          if (GameAI.replayRotation(observations, prefix, skipIfEffectActive)) {
            atLength.push({
              rotationSlots: prefix.slice(),
              skipIfEffectActive
            });
            if (atLength.length > R378_MAX_POLICY_HYPOTHESES) {
              throw r378Error('R378_OBSERVED_POLICY_HYPOTHESIS_SET_TOO_LARGE',
                'minimal consistent rotation set exceeds the all-or-nothing policy limit');
            }
          }
        }
        return;
      }
      // R376 supports repeated entries in its six saved slots. Enumerate words
      // with replacement, not permutations, so duplicate skills remain valid.
      for (const skillName of names) visit(prefix.concat(skillName));
    }
    visit([]);
    if (atLength.length) {
      accepted = atLength;
      selectedSlotCount = slotCount;
      break;
    }
  }
  if (!accepted.length) {
    throw r378Error('R378_OBSERVED_POLICY_NO_CONSISTENT_ROTATION',
      'no minimal R376 rotation exactly replays the admitted actor action trace');
  }
  return {
    hypotheses: accepted,
    search: {
      distinctObservedSkillCount: names.length,
      candidatesTested,
      skipVariantsTested,
      maxRotationSlots: R378_MAX_ROTATION_SLOTS,
      replayObservationStepLimit: R378_MAX_REPLAY_OBSERVATION_STEPS,
      replayObservationSteps,
      minimalSlotCount: selectedSlotCount,
      enumerationComplete: true
    }
  };
}

function createR378ObservedGameAiPolicyDescriptors({
  idPrefix,
  actorRef,
  traceRows,
  sourceEvidenceRef,
  sourceEvidenceSha256,
  sourceEvidenceClass = 'historical_inference',
  sourceTraceCutoff,
  side = 'foe',
  defaultProfile,
  configuration = {}
} = {}) {
  const prefix = requiredText(idPrefix, 'R378 idPrefix');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(prefix)) {
    throw r378Error('R378_OBSERVED_POLICY_INPUT_INVALID',
      'idPrefix must be a short stable identifier without source actor or match identifiers');
  }
  const simulatorActorRef = requiredText(actorRef, 'R378 actorRef');
  if (!/^self:[1-9]\d*$/.test(simulatorActorRef)) {
    throw r378Error('R378_OBSERVED_POLICY_ACTOR_MAPPING_INVALID',
      'actorRef must explicitly map the observed actor to a structural self:N simulator actor');
  }
  const evidenceRef = requiredText(sourceEvidenceRef, 'R378 sourceEvidenceRef');
  const evidenceSha256 = requiredDigest(sourceEvidenceSha256, 'R378 sourceEvidenceSha256');
  if (!R378_ALLOWED_EVIDENCE_CLASSES.has(sourceEvidenceClass)) {
    throw r378Error('R378_OBSERVED_POLICY_EVIDENCE_CLASS_INVALID',
      'observed rotation policies require historical_inference or simulator_assumption evidence');
  }
  if (!['foe', 'mine'].includes(side)) {
    throw r378Error('R378_OBSERVED_POLICY_INPUT_INVALID',
      'R378 side must be foe or mine');
  }
  const cutoff = snapshotR378PlainData(sourceTraceCutoff, 'sourceTraceCutoff');
  if (!isRecord(cutoff) || Object.keys(cutoff).sort().join('|')
      !== ['exclusiveLogId', 'timestamp', 'turnNo'].sort().join('|')
      || !Number.isSafeInteger(cutoff.exclusiveLogId) || cutoff.exclusiveLogId < 1
      || !Number.isSafeInteger(cutoff.turnNo) || cutoff.turnNo < 0
      || typeof cutoff.timestamp !== 'number' || !Number.isFinite(cutoff.timestamp)
      || cutoff.timestamp < 0) {
    throw r378Error('R378_OBSERVED_POLICY_CUTOFF_INVALID',
      'sourceTraceCutoff must bind an exclusive log watermark, turn number and timestamp');
  }
  const normalizedRows = normalizeR378ObservedTraceRows(traceRows);
  if (normalizedRows.some(row => row.logId >= cutoff.exclusiveLogId
      || row.turnNo > cutoff.turnNo || row.timestamp > cutoff.timestamp)) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_AFTER_CUTOFF',
      'every observed action must precede the exclusive decision-time source trace cutoff');
  }
  const matchIds = [...new Set(normalizedRows.map(row => row.matchId))];
  const actorIds = [...new Set(normalizedRows.map(row => row.actorId))];
  const actorClasses = [...new Set(normalizedRows.map(row => row.actorClass))];
  const modes = [...new Set(normalizedRows.map(row => row.mode))];
  if (matchIds.length !== 1 || actorIds.length !== 1
      || actorClasses.length !== 1 || modes.length !== 1) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_NOT_QUALIFIED',
      'rotation inference requires one match, one actor, one class and one mode');
  }
  if (normalizedRows.some(row => row.explicitTimeoutMessage !== true
      || row.controllerEvidence !== R378_CONTROLLER_EVIDENCE)) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_NOT_QUALIFIED',
      'actionAutoFlag or a partial timeout marker cannot qualify a game-managed action sequence');
  }
  const assessment = GameAI.assessRotationTraceSource(normalizedRows, {
    controllerMode: 'explicit_timeout_to_battle_ai'
  });
  if (assessment.status !== 'explicit_timeout_ai_action_candidate'
      || assessment.rotationInferenceEligible !== true
      || assessment.explicitTimeoutRows !== normalizedRows.length
      || assessment.traceOrder?.valid !== true) {
    throw r378Error('R378_OBSERVED_POLICY_TRACE_NOT_QUALIFIED',
      'R378 admission did not confirm a complete single-actor timeout-to-Battle-AI trace');
  }
  const defaultProfileSnapshot = snapshotR378PlainData(defaultProfile, 'defaultProfile');
  const configurationSnapshot = snapshotR378PlainData(configuration, 'configuration');
  if (!isRecord(defaultProfileSnapshot) || !isRecord(configurationSnapshot)) {
    throw r378Error('R378_OBSERVED_POLICY_INPUT_INVALID',
      'defaultProfile and configuration must be plain own-data records');
  }
  const first = normalizedRows[0];
  const sourceTraceSha256 = R173.hashJson({
    rows: normalizedRows,
    sourceTraceCutoff: cutoff
  });
  const sourceMatchIdentitySha256 = R173.hashJson({ matchId: first.matchId });
  const sourceActorIdentitySha256 = R173.hashJson({
    matchId: first.matchId,
    actorId: first.actorId,
    actorClass: first.actorClass,
    mode: first.mode
  });
  const sourceTraceCutoffSha256 = R173.hashJson(cutoff);
  const search = enumerateR378MinimalRotationHypotheses(normalizedRows);
  const targetedAttackRows = normalizedRows.filter(row =>
    ['atk', 'attack'].includes(String(row.kind).toLowerCase()) && row.targetId != null);
  const targetObservations = normalizedRows
    .filter(row => row.targetObservation)
    .map(row => ({
      candidates: row.targetObservation.candidates,
      targetKey: row.targetObservation.targetKey
    }));
  // Sticky-target inference is sequential. Do not compress missing targeted
  // attack decisions out of the trace and accidentally treat two nonadjacent
  // observations as consecutive decisions.
  const targetDecisionCoverageComplete =
    targetObservations.length === targetedAttackRows.length;
  const targetInference = targetObservations.length && targetDecisionCoverageComplete
    ? GameAI.inferTargetBehavior(targetObservations)
    : null;
  const targetInferenceInformative = targetInference != null
    && targetInference.informativeObservationCount > 0;
  const targetTypeRanking = targetInferenceInformative
    ? Object.entries(targetInference.posterior)
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .map(([targetType], index) => ({ targetType, rank: index + 1 }))
    : [];
  const targetPolicyAlternatives = targetTypeRanking.length
    ? targetTypeRanking
    : [{ targetType: null, rank: null }];
  const combinedHypothesisCount = search.hypotheses.length * targetPolicyAlternatives.length;
  if (combinedHypothesisCount > R378_MAX_POLICY_HYPOTHESES) {
    throw r378Error('R378_OBSERVED_POLICY_HYPOTHESIS_SET_TOO_LARGE',
      'complete rotation × target-policy alternative set exceeds the all-or-nothing policy limit');
  }
  const seedBase = Number.parseInt(sourceTraceSha256.slice(0, 8), 16) >>> 0;
  const hypotheses = [];
  for (let rotationHypothesisIndex = 0;
    rotationHypothesisIndex < search.hypotheses.length;
    rotationHypothesisIndex += 1) {
    const rotationHypothesis = search.hypotheses[rotationHypothesisIndex];
    for (const targetAlternative of targetPolicyAlternatives) {
      const index = hypotheses.length;
      const hypothesis = {
        rotationSlots: rotationHypothesis.rotationSlots,
        skipIfEffectActive: rotationHypothesis.skipIfEffectActive,
        targetType: targetAlternative.targetType
      };
      const hypothesisSha256 = R173.hashJson(hypothesis);
      const rotationInference = {
        schema: 'veyra.r378.observed_timeout_ai_behavior_hypothesis.v3',
        sourceEvidenceClass,
        sourceEvidenceRef: evidenceRef,
        sourceEvidenceSha256: evidenceSha256,
        sourceTraceSha256,
        sourceMatchIdentitySha256,
        sourceActorIdentitySha256,
        sourceTraceCutoffSha256,
        actorRef: simulatorActorRef,
        side,
        mode: first.mode,
        actorClass: first.actorClass,
        hypothesisIndex: index,
        rotationHypothesisIndex,
        targetType: targetAlternative.targetType,
        targetTypeRank: targetAlternative.rank,
        hypothesisCount: combinedHypothesisCount,
        hypothesisSha256,
        scope: targetInferenceInformative
          ? 'minimal_consistent_observed_skill_rotation_and_target_rule_alternative'
          : 'minimal_consistent_observed_skill_rotation',
        targetBehaviorEvidence: targetInferenceInformative ? {
          schema: targetInference.schema,
          evidenceClass: sourceEvidenceClass,
          observedDecisionCount: targetInference.observationCount,
          informativeDecisionCount: targetInference.informativeObservationCount,
          targetTypeRank: targetAlternative.rank,
          targetTypeAlternativeCount: targetTypeRanking.length,
          posteriorWeightsExposed: false
        } : null,
        unseenUltimateIncluded: false,
        initialState: 'reset_at_rollout_start'
      };
      const profile = {
        rotationSlots: rotationHypothesis.rotationSlots,
        skipIfEffectActive: rotationHypothesis.skipIfEffectActive,
        ...(targetAlternative.targetType ? { targetType: targetAlternative.targetType } : {}),
        pointer: 0,
        ownActionIndex: 0,
        lastUsed: {},
        rotationInference
      };
      const policyDescriptor = createR376OpponentPolicyDescriptor({
        id: prefix + '-h' + String(index + 1).padStart(3, '0')
          + '-' + hypothesisSha256.slice(0, 12),
        version: R378_POLICY_VERSION,
        seed: (seedBase + index) >>> 0,
        profiles: { [simulatorActorRef]: profile },
        defaultProfile: defaultProfileSnapshot,
        configuration: configurationSnapshot
      });
      hypotheses.push({
        hypothesisIndex: index,
        rotationHypothesisIndex,
        hypothesisSha256,
        rotationSlots: rotationHypothesis.rotationSlots.slice(),
        skipIfEffectActive: clone(rotationHypothesis.skipIfEffectActive),
        targetType: targetAlternative.targetType,
        targetTypeRank: targetAlternative.rank,
        policyDescriptor
      });
    }
  }
  return deepFreeze({
    schema: R378_OBSERVED_POLICY_SCHEMA,
    sourceEvidence: {
      evidenceClass: sourceEvidenceClass,
      evidenceRef,
      evidenceSha256
    },
    traceIdentity: {
      sourceTraceSha256,
      sourceMatchIdentitySha256,
      sourceActorIdentitySha256,
      sourceTraceCutoffSha256,
      rowCount: normalizedRows.length,
      targetedAttackCount: targetedAttackRows.length,
      targetDecisionCount: targetObservations.length,
      targetDecisionCoverageComplete
    },
    admission: {
      status: assessment.status,
      explicitTimeoutRows: assessment.explicitTimeoutRows,
      actionAutoFlagIsNonAuthoritative: true,
      traceOrderValid: true,
      sourceCutoffApplied: true
    },
    actorMapping: {
      actorRef: simulatorActorRef,
      side,
      actorClass: first.actorClass,
      mode: first.mode,
      otherActorsUseExplicitDefaultProfile: true
    },
    targetBehavior: targetInferenceInformative ? {
      status: 'observed_target_rule_alternatives',
      schema: targetInference.schema,
      evidenceClass: sourceEvidenceClass,
      targetedAttackCount: targetedAttackRows.length,
      observedDecisionCount: targetInference.observationCount,
      informativeDecisionCount: targetInference.informativeObservationCount,
      decisionCoverageComplete: true,
      alternatives: targetTypeRanking,
      rankSemantics: 'descending_r376_legacy_target_posterior_compatibility',
      posteriorWeightsExposed: false,
      worldProbabilitiesAssigned: false,
      qualification: targetInference.qualification
    } : {
      status: targetedAttackRows.length && !targetDecisionCoverageComplete
        ? 'incomplete_decision_observations'
        : targetObservations.length
          ? 'insufficient_informative_observations'
          : 'not_observed',
      targetedAttackCount: targetedAttackRows.length,
      observedDecisionCount: targetObservations.length,
      informativeDecisionCount: targetInference?.informativeObservationCount || 0,
      decisionCoverageComplete: targetDecisionCoverageComplete,
      alternatives: [],
      posteriorWeightsExposed: false,
      worldProbabilitiesAssigned: false,
      qualification: 'unresolved'
    },
    inference: {
      scope: targetInference
        ? 'minimal_consistent_observed_skill_rotation_and_target_rule_alternatives'
        : 'minimal_consistent_observed_skill_rotation',
      distinctObservedSkillCount: search.search.distinctObservedSkillCount,
      candidatesTested: search.search.candidatesTested,
      skipVariantsTested: search.search.skipVariantsTested,
      minimalSlotCount: search.search.minimalSlotCount,
      enumerationComplete: search.search.enumerationComplete,
      rotationHypothesisCount: search.hypotheses.length,
      targetPolicyAlternativeCount: targetTypeRanking.length,
      hypothesisCount: hypotheses.length,
      unseenUltimateIncluded: false,
      hypothesisWeightsExposed: false
    },
    qualification: 'hypothesis_only_observed_behavior_proxy',
    worldProbabilitiesAssigned: false,
    policies: hypotheses.map(row => row.policyDescriptor),
    hypotheses: hypotheses.map(row => ({
      hypothesisIndex: row.hypothesisIndex,
      rotationHypothesisIndex: row.rotationHypothesisIndex,
      hypothesisSha256: row.hypothesisSha256,
      rotationSlots: row.rotationSlots,
      skipIfEffectActive: row.skipIfEffectActive,
      targetType: row.targetType,
      targetTypeRank: row.targetTypeRank,
      policyId: row.policyDescriptor.id,
      configSha256: row.policyDescriptor.configSha256
    }))
  });
}

function createR377OpponentPolicyDescriptor({
  id,
  version,
  engineActorRef,
  rosterSize,
  enginePolicyFactory,
  gameManagedPolicyFactory
}
= {
}) {
  requiredText(id,
  'R377 descriptor id');
  requiredText(version,
  'R377 descriptor version');
  if (typeof enginePolicyFactory !== 'function' || typeof gameManagedPolicyFactory !== 'function') {
    throw new TypeError('R377 descriptor requires enginePolicyFactory and gameManagedPolicyFactory');
  }
  const createPolicy = () => Hybrid.createEnginePlusGameManagedSidePolicy({
    id,
    version,
    engineActorRef,
    rosterSize,
    enginePolicy: enginePolicyFactory(),
    gameManagedPolicy: gameManagedPolicyFactory()
  });
  const first = createPolicy();
  return Object.freeze({
    id: first.id,
    version: first.version,
    configSha256: first.configSha256,
    createPolicy
  });
}
const R824_SCENARIO_MATERIALIZATION_SCHEMA = 'veyra.opponent_runtime_state.engine_scenario_materialization.r824.v1';

function worldDescriptor(value, index, beliefProvider, decisionPoint) {
  if (!isRecord(value)) {
    throw new TypeError(`worlds[${index}] must be an opponent runtime-state world`);
  }

  // A real #823 world is usable only after its source-authenticated exclusive
  // decision point and complete controlled-actor Engine profile are available.
  // Reject the current v1.6 worlds before requiring a materialized scenario:
  // they intentionally have a null cursor/action index/event order and missing
  // actor combat operands, so no caller may fill these gaps with assumptions.
  const syntheticScenario = isRecord(value.scenario)
    && value.scenario.syntheticOnly === true;
  if (syntheticScenario && isRecord(value.worldIdentity)) {
    const error = new Error(`worlds[${index}] synthetic R173 fixtures cannot claim an upstream #823 worldIdentity`);
    error.code = 'R824_SYNTHETIC_WORLD_IDENTITY_FORBIDDEN';
    throw error;
  }
  if (syntheticScenario && value.knownnessSha256 != null) {
    const error = new Error(`worlds[${index}] synthetic R173 fixtures cannot claim an upstream knownness digest`);
    error.code = 'R824_SYNTHETIC_KNOWNNESS_FORBIDDEN';
    throw error;
  }
  const missingEngineFields = Array.isArray(value.controlledActorProfile?.missingEngineFields)
    ? value.controlledActorProfile.missingEngineFields.slice()
    : null;
  if (!syntheticScenario
      && (value.simulatable !== true || missingEngineFields === null || missingEngineFields.length !== 0)) {
    const error = new Error(`worlds[${index}] is not simulator-ready; controlled actor Engine inputs remain incomplete`);
    error.code = 'R824_WORLD_NOT_SIMULATABLE';
    error.missingEngineFields = missingEngineFields ?? [];
    throw error;
  }
  if (!syntheticScenario && value.decisionPointIdentity == null) {
    const error = new Error(`worlds[${index}] has no source-authenticated exclusive decision-point identity`);
    error.code = 'R824_WORLD_DECISION_POINT_NOT_READY';
    throw error;
  }
  if (!isRecord(value.scenario)) {
    throw new TypeError(`worlds[${index}] requires an Engine scenario materialized from its exact belief world`);
  }

  let worldId;
  let worldStateSha256;
  let evidenceClass;
  let evidenceRef;
  let evidenceSha256;
  let provenance;

  if (isRecord(value.worldIdentity) && !syntheticScenario) {
    exactKeys(value.worldIdentity, [
      'worldId', 'worldStateSha256', 'evidenceClass', 'evidenceRef',
      'evidenceSha256', 'beliefProviderIdentity', 'knownnessSha256'
    ], `worlds[${index}].worldIdentity`);
    const identity = value.worldIdentity;
    worldId = requiredText(identity.worldId, `worlds[${index}].worldIdentity.worldId`);
    worldStateSha256 = requiredDigest(identity.worldStateSha256,
      `worlds[${index}].worldIdentity.worldStateSha256`);
    if (!EVIDENCE_CLASSES.has(identity.evidenceClass)) {
      throw new TypeError(`worlds[${index}].worldIdentity.evidenceClass is unsupported`);
    }
    evidenceClass = identity.evidenceClass;
    evidenceRef = requiredText(identity.evidenceRef, `worlds[${index}].worldIdentity.evidenceRef`);
    evidenceSha256 = requiredDigest(identity.evidenceSha256,
      `worlds[${index}].worldIdentity.evidenceSha256`);
    const worldBeliefProvider = validateIdentity(identity.beliefProviderIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'],
      `worlds[${index}].worldIdentity.beliefProviderIdentity`);
    const exposedProvider = validateIdentity(value.provider,
      ['id', 'version', 'configSha256', 'sourceSha256'],
      `worlds[${index}].provider`);
    if (R173.hashJson(exposedProvider) !== R173.hashJson(worldBeliefProvider)) {
      const error = new Error(`worlds[${index}] provider and worldIdentity provider disagree`);
      error.code = 'R824_WORLD_BELIEF_PROVIDER_MISMATCH';
      throw error;
    }
    if (R173.hashJson(worldBeliefProvider) !== R173.hashJson(beliefProvider)) {
      const error = new Error(`worlds[${index}] belief provider identity differs from the ensemble provider identity`);
      error.code = 'R824_WORLD_BELIEF_PROVIDER_MISMATCH';
      throw error;
    }
    if (!isRecord(value.worldState) || !isRecord(value.knownnessMap)) {
      throw new TypeError(`worlds[${index}] must supply the exact #823 worldState and knownnessMap`);
    }
    if (R173.hashJson(value.worldState) !== worldStateSha256
        || value.worldStateSha256 !== worldStateSha256) {
      const error = new Error(`worlds[${index}] worldState does not match its #823 world identity digest`);
      error.code = 'R824_WORLD_STATE_DIGEST_MISMATCH';
      throw error;
    }
    const knownnessSha256 = requiredDigest(identity.knownnessSha256,
      `worlds[${index}].worldIdentity.knownnessSha256`);
    if (value.knownnessSha256 !== knownnessSha256
        || R173.hashJson(value.knownnessMap) !== knownnessSha256) {
      const error = new Error(`worlds[${index}] knownnessMap does not match its #823 knownness digest`);
      error.code = 'R824_KNOWNNESS_DIGEST_MISMATCH';
      throw error;
    }
    if (value.id != null && String(value.id) !== worldId) {
      throw new Error(`worlds[${index}] id does not match worldIdentity.worldId`);
    }
    if (value.matchId == null || String(value.matchId).trim() === ''
        || String(value.worldState.matchId) !== String(value.matchId)) {
      throw new Error(`worlds[${index}] match identity is not consistent with its worldState`);
    }
    if (String(value.worldState.controlledActorId) !== decisionPoint.actorId) {
      const error = new Error(`worlds[${index}] worldState controlled actor does not match the shared decision point`);
      error.code = 'R824_ROOT_ACTOR_MISMATCH';
      throw error;
    }
    const worldPoint = validateDecisionPoint(value.decisionPointIdentity);
    if (R173.hashJson(worldPoint) !== R173.hashJson(decisionPoint)) {
      const error = new Error(`worlds[${index}] decision point does not match the shared source-authenticated decision point`);
      error.code = 'R824_WORLD_DECISION_POINT_MISMATCH';
      throw error;
    }
    const cursor = value.decisionCursor;
    const stateCursor = value.worldState.decisionCursor;
    if (!isRecord(cursor) || !isRecord(stateCursor)
        || R173.hashJson(cursor) !== R173.hashJson(decisionPoint.decisionCursor)
        || R173.hashJson(stateCursor) !== R173.hashJson(decisionPoint.decisionCursor)) {
      const error = new Error(`worlds[${index}] exclusive decision cursor is incomplete or inconsistent`);
      error.code = 'R824_WORLD_DECISION_CURSOR_MISMATCH';
      throw error;
    }
    exactKeys(value.scenarioMaterializationIdentity, [
      'schema', 'id', 'version', 'configSha256', 'sourceSha256',
      'matchId', 'worldId', 'inputWorldStateSha256', 'scenarioSha256'
    ], `worlds[${index}].scenarioMaterializationIdentity`);
    const materialization = value.scenarioMaterializationIdentity;
    if (materialization.schema !== R824_SCENARIO_MATERIALIZATION_SCHEMA
        || String(materialization.matchId) !== String(value.matchId)
        || materialization.worldId !== worldId) {
      const error = new Error(`worlds[${index}] scenario materialization identity does not bind its match/world`);
      error.code = 'R824_SCENARIO_MATERIALIZATION_IDENTITY_MISMATCH';
      throw error;
    }
    const scenarioMaterializationIdentity = {
      schema: R824_SCENARIO_MATERIALIZATION_SCHEMA,
      id: requiredText(materialization.id, `worlds[${index}].scenarioMaterializationIdentity.id`),
      version: requiredText(materialization.version, `worlds[${index}].scenarioMaterializationIdentity.version`),
      configSha256: requiredDigest(materialization.configSha256,
        `worlds[${index}].scenarioMaterializationIdentity.configSha256`),
      sourceSha256: requiredDigest(materialization.sourceSha256,
        `worlds[${index}].scenarioMaterializationIdentity.sourceSha256`),
      matchId: String(materialization.matchId),
      worldId,
      inputWorldStateSha256: requiredDigest(materialization.inputWorldStateSha256,
        `worlds[${index}].scenarioMaterializationIdentity.inputWorldStateSha256`),
      scenarioSha256: requiredDigest(materialization.scenarioSha256,
        `worlds[${index}].scenarioMaterializationIdentity.scenarioSha256`)
    };
    if (scenarioMaterializationIdentity.inputWorldStateSha256 !== worldStateSha256) {
      const error = new Error(`worlds[${index}] scenario was not materialized from this exact #823 worldState`);
      error.code = 'R824_SCENARIO_INPUT_WORLD_MISMATCH';
      throw error;
    }
    if (scenarioMaterializationIdentity.scenarioSha256 !== R173.hashJson(value.scenario)) {
      const error = new Error(`worlds[${index}] scenario differs from its declared materialization digest`);
      error.code = 'R824_SCENARIO_MATERIALIZATION_SHA_MISMATCH';
      throw error;
    }
    if (String(value.scenario.sourceMatchId) !== String(value.matchId)
        || String(value.scenario.initialActorId) !== decisionPoint.actorId) {
      const error = new Error(`worlds[${index}] materialized scenario does not bind its source match and controlled actor`);
      error.code = 'R824_SCENARIO_ROOT_BINDING_MISMATCH';
      throw error;
    }
    provenance = {
      source: 'opponent_runtime_state_belief_r823',
      worldId,
      worldStateSha256,
      knownnessSha256,
      evidenceClass,
      evidenceRef,
      evidenceSha256,
      beliefProviderIdentity: worldBeliefProvider,
      decisionPointIdentity: worldPoint,
      decisionCursor: clone(decisionPoint.decisionCursor),
      scenarioMaterializationIdentity,
      scenarioSha256: scenarioMaterializationIdentity.scenarioSha256,
      status: 'source_world_materialized_for_r173'
    };
  } else {
    // Synthetic R173 fixtures remain available for deterministic simulator
    // contract tests. A non-synthetic scenario must carry the #823 identity
    // and explicit materialization receipt above.
    if (value.scenario.syntheticOnly !== true) {
      const error = new Error(`worlds[${index}] lacks the required #823 world identity/materialization receipt`);
      error.code = 'R824_WORLD_IDENTITY_REQUIRED';
      throw error;
    }
    worldId = requiredText(value.worldId, `worlds[${index}].worldId`);
    if (!EVIDENCE_CLASSES.has(value.evidenceClass)) {
      throw new TypeError(`worlds[${index}].evidenceClass is unsupported`);
    }
    evidenceClass = value.evidenceClass;
    evidenceRef = requiredText(value.evidenceRef, `worlds[${index}].evidenceRef`);
    evidenceSha256 = requiredDigest(value.evidenceSha256, `worlds[${index}].evidenceSha256`);
    worldStateSha256 = R173.hashJson(value.scenario.initialState);
    provenance = {
      source: 'synthetic_r173_test_scenario',
      worldId,
      worldStateSha256,
      knownnessSha256: null,
      evidenceClass,
      evidenceRef,
      evidenceSha256,
      beliefProviderIdentity: clone(beliefProvider),
      decisionPointIdentity: clone(decisionPoint),
      scenarioMaterializationIdentity: null,
      scenarioSha256: R173.hashJson(value.scenario),
      status: 'synthetic_test_only'
    };
  }

  R173.validateScenario(value.scenario, index);
  return {
    worldId,
    scenario: value.scenario,
    worldStateSha256,
    evidenceClass,
    evidenceRef,
    evidenceSha256,
    beliefProviderIdentity: beliefProvider,
    provenance
  };
}
function cellKey(worldId, policy) {
  return JSON.stringify([worldId,
  policy.id,
  policy.version,
  policy.configSha256]);
}
function scheduleCells(worlds, policies) {
  const pairs = [];
  const seen = new Set();
  const add = (worldIndex,
  policyIndex) => {
    const key = `${worldIndex}:${policyIndex}`;
    if (! seen.has(key)) {
      seen.add(key);
      pairs.push({
        worldIndex,
        policyIndex
      });
    }
  };
  for (let index = 0; index < Math.max(worlds.length,
  policies.length); index += 1) {
    add(index % worlds.length,
    index % policies.length);
  }
  const remainder = [];
  for (let worldIndex = 0; worldIndex < worlds.length; worldIndex += 1) {
    for (let policyIndex = 0; policyIndex < policies.length; policyIndex += 1) {
      if (seen.has(`${worldIndex}:${policyIndex}`))continue;
      remainder.push({
        worldIndex,
        policyIndex,
        round: (worldIndex + policyIndex) % Math.max(worlds.length,
        policies.length)
      });
    }
  }
  remainder.sort((a,
  b) => a.round - b.round || a.worldIndex - b.worldIndex || a.policyIndex - b.policyIndex);
  for (const item of remainder)add(item.worldIndex,
  item.policyIndex);
  return pairs;
}
const SCHEDULE_CURSOR_SCHEMA = 'veyra.r824.opponent_policy_ensemble_schedule_cursor.v1';

function schedulePairKey(pair, worlds, policies) {
  return cellKey(worlds[pair.worldIndex].worldId, policies[pair.policyIndex]);
}

function scheduleCursorPayload(scheduleSha256, nextIndex, pendingCellKeys) {
  return {
    schema: SCHEDULE_CURSOR_SCHEMA,
    scheduleSha256,
    nextIndex,
    pendingCellKeys: pendingCellKeys.slice()
  };
}

function createScheduleCursor(scheduleSha256, nextIndex, pendingCellKeys) {
  const payload = scheduleCursorPayload(scheduleSha256, nextIndex, pendingCellKeys);
  return Object.freeze({
    ...payload,
    pendingCellKeys: Object.freeze(payload.pendingCellKeys),
    checkpointSha256: R173.hashJson(payload)
  });
}

// This serializable checkpoint is a scheduler continuation hint, not an authorization token.
function validateScheduleCursor(value, scheduleSha256, schedulePairs, worlds, policies) {
  if (value == null) return { nextIndex: 0, pendingCellKeys: [] };
  const invalid = (message, code = 'R824_SCHEDULE_CURSOR_INVALID') => {
    const error = new Error(message);
    error.code = code;
    throw error;
  };
  try {
    exactKeys(value, [
      'schema', 'scheduleSha256', 'nextIndex', 'pendingCellKeys', 'checkpointSha256'
    ], 'resumeCursor');
  } catch (error) {
    invalid(error.message);
  }
  if (value.schema !== SCHEDULE_CURSOR_SCHEMA) {
    invalid('resumeCursor schema is unsupported');
  }
  if (value.scheduleSha256 !== scheduleSha256) {
    invalid('resumeCursor belongs to a different world/policy/candidate/simulator schedule',
      'R824_SCHEDULE_CURSOR_INPUT_MISMATCH');
  }
  if (!Number.isSafeInteger(value.nextIndex)
      || value.nextIndex < 0 || value.nextIndex > schedulePairs.length
      || !Array.isArray(value.pendingCellKeys)) {
    invalid('resumeCursor position or pending-cell inventory is invalid');
  }
  const orderedKeys = schedulePairs.map(pair => schedulePairKey(pair, worlds, policies));
  const processedKeys = new Set(orderedKeys.slice(0, value.nextIndex));
  const pendingSet = new Set();
  const pendingQueue = [];
  for (const key of value.pendingCellKeys) {
    if (typeof key !== 'string' || !processedKeys.has(key) || pendingSet.has(key)) {
      invalid('resumeCursor contains a duplicate, unknown, or not-yet-scheduled pending cell');
    }
    pendingSet.add(key);
    pendingQueue.push(key);
  }
  // Pending order is part of the checkpoint: failed attempts rotate to the
  // queue tail so one repeatedly failing cell cannot starve other retries.
  const payload = scheduleCursorPayload(scheduleSha256, value.nextIndex, pendingQueue);
  if (value.checkpointSha256 !== R173.hashJson(payload)) {
    invalid('resumeCursor checkpoint digest is invalid');
  }
  return {
    nextIndex: value.nextIndex,
    pendingCellKeys: pendingQueue
  };
}
function percentile(sorted, p) {
  if (! sorted.length)return null;
  const index = Math.min(sorted.length - 1,
  Math.max(0,
  Math.ceil(p * sorted.length) - 1));
  return sorted[index];
}
function safeRuntimeSnapshot() {
  if (typeof process !== 'object' || ! process || typeof process.memoryUsage !== 'function' || typeof process.cpuUsage !== 'function')return null;
  return {
    rss: process.memoryUsage().rss,
    cpu: process.cpuUsage()
  };
}
function runtimeDelta(before, after) {
  if (! before || ! after)return {
    rssDeltaBytes: null,
    cpuUserMs: null,
    cpuSystemMs: null
  };
  return {
    rssDeltaBytes: after.rss - before.rss,
    cpuUserMs: (after.cpu.user - before.cpu.user) / 1000,
    cpuSystemMs: (after.cpu.system - before.cpu.system) / 1000
  };
}
const CONTINUATION_RECEIPT_SCHEMA = 'veyra.strategic_move.candidate_continuation_receipt.r824.v3';
const CONTINUATION_TERMINAL_OUTCOME_SCHEMA = 'veyra.strategic_move.candidate_continuation_terminal_outcome.r824.v1';
const CONTINUATION_POINT_SCHEMA = 'veyra.r824.simulated_continuation_decision_point.v1';
const ACTION_EVENT_TYPES = new Set(['attack_action', 'native_action']);
const ISSUED_CONTINUATION_RECEIPTS = new WeakMap();

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}
const CELL_RESULT_CACHE_SCHEMA = 'veyra.r824.opponent_policy_ensemble_cell_result_cache.v1';
const CELL_RESULT_CACHE = new Map();
const CELL_RESPONSE_ACTION_TRACE_CACHE = new WeakMap();
const CELL_POLICY_DECISION_TRACE_CACHE = new WeakMap();
const POLICY_DECISION_TRACE_SCHEMA = 'veyra.r824.opponent_policy_decision_trace.v1';
const MAX_POLICY_DECISION_TRACE_ROWS_PER_CELL = 2048;
let CELL_RESULT_CACHE_BYTES = 0;

function removeCellResultCacheEntry(key) {
  const entry = CELL_RESULT_CACHE.get(key);
  if (!entry) return false;
  CELL_RESULT_CACHE.delete(key);
  CELL_RESULT_CACHE_BYTES = Math.max(0, CELL_RESULT_CACHE_BYTES - entry.estimatedBytes);
  return true;
}

function trimCellResultCache(maxEntries, maxBytes) {
  let evictions = 0;
  while (CELL_RESULT_CACHE.size > maxEntries || CELL_RESULT_CACHE_BYTES > maxBytes) {
    const oldestKey = CELL_RESULT_CACHE.keys().next().value;
    if (oldestKey === undefined) break;
    removeCellResultCacheEntry(oldestKey);
    evictions += 1;
  }
  return evictions;
}

function getCachedCellResult(key) {
  const entry = CELL_RESULT_CACHE.get(key);
  if (!entry) return null;
  CELL_RESULT_CACHE.delete(key);
  CELL_RESULT_CACHE.set(key, entry);
  return entry.cell;
}

function cacheCellResult(key, cell, maxEntries, maxBytes) {
  let serializedLength;
  try {
    serializedLength = JSON.stringify(cell).length;
  } catch (_error) {
    return { stored: false, oversized: true, evictions: 0, estimatedBytes: null };
  }
  const estimatedBytes = serializedLength * 2;
  if (!Number.isSafeInteger(estimatedBytes) || estimatedBytes > maxBytes) {
    return { stored: false, oversized: true, evictions: 0, estimatedBytes } ;
  }
  removeCellResultCacheEntry(key);
  let evictions = 0;
  while (CELL_RESULT_CACHE.size >= maxEntries || CELL_RESULT_CACHE_BYTES + estimatedBytes > maxBytes) {
    const oldestKey = CELL_RESULT_CACHE.keys().next().value;
    if (oldestKey === undefined) break;
    removeCellResultCacheEntry(oldestKey);
    evictions += 1;
  }
  if (CELL_RESULT_CACHE.size >= maxEntries || CELL_RESULT_CACHE_BYTES + estimatedBytes > maxBytes) {
    return { stored: false, oversized: true, evictions, estimatedBytes };
  }
  const immutableCell = deepFreeze(cell);
  CELL_RESULT_CACHE.set(key, { cell: immutableCell, estimatedBytes });
  CELL_RESULT_CACHE_BYTES += estimatedBytes;
  return { stored: true, oversized: false, evictions, estimatedBytes };
}

function continuationReceiptError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function deriveCandidateTerminalOutcome({ decisionPoint, rankedRow, trace, terminalStateSha256 }) {
  if (!isRecord(decisionPoint) || !['ally', 'enemy'].includes(decisionPoint.side)
      || !isRecord(rankedRow) || rankedRow.outcomeKnown !== true
      || !Array.isArray(trace?.events) || !Array.isArray(trace?.finalState)) {
    throw continuationReceiptError('R824_TERMINAL_OUTCOME_INVALID',
      'candidate terminal outcome requires the exact decision point, known R173 row and final trace');
  }
  const terminalEvents = trace.events.filter(event => event?.type === 'terminal');
  if (terminalEvents.length !== 1 || trace.events[trace.events.length - 1] !== terminalEvents[0]) {
    throw continuationReceiptError('R824_TERMINAL_EVENT_INVALID',
      'candidate trajectory must end with exactly one canonical terminal event');
  }
  const terminalEvent = terminalEvents[0];
  if (terminalEvent.outcomeKnown !== true
      || terminalEvent.actionCount !== rankedRow.actionCount
      || terminalEvent.finalStateHash !== terminalStateSha256) {
    throw continuationReceiptError('R824_TERMINAL_EVENT_BINDING_MISMATCH',
      'terminal event must bind the exact terminal roster digest and completed action count');
  }

  let terminalPredicate;
  if (terminalEvent.draw === true) {
    if (terminalEvent.winnerSide !== 'draw' || terminalEvent.reason !== 'captured_match_draw') {
      throw continuationReceiptError('R824_TERMINAL_OUTCOME_INVALID',
        'a draw label requires the explicit captured-match draw terminal event');
    }
    terminalPredicate = TerminalState.evaluateTerminalState({
      matchEnded: true,
      winnerSide: null,
      explicitDraw: true
    });
  } else if (terminalEvent.draw === false
      && ['ally', 'enemy'].includes(terminalEvent.winnerSide)) {
    terminalPredicate = TerminalState.evaluateTerminalState({
      combatants: trace.finalState
    });
  } else {
    throw continuationReceiptError('R824_TERMINAL_OUTCOME_INVALID',
      'unknown, simultaneous-elimination or contradictory terminal tuples cannot be supervised labels');
  }

  let normalized;
  try {
    normalized = R173.resolveKnownTerminalOutcome(terminalPredicate, {
      branchId: trace.branchId,
      actionCount: rankedRow.actionCount
    });
  } catch (_error) {
    throw continuationReceiptError('R824_TERMINAL_OUTCOME_INVALID',
      'maintained terminal evaluator did not resolve a known winner or confirmed draw');
  }
  if (normalized.winnerSide !== terminalEvent.winnerSide
      || normalized.draw !== terminalEvent.draw
      || normalized.outcomeKnown !== terminalEvent.outcomeKnown
      || (normalized.reason || null) !== (terminalEvent.reason || null)
      || rankedRow.winnerSide !== normalized.winnerSide
      || rankedRow.draw !== normalized.draw) {
    throw continuationReceiptError('R824_TERMINAL_OUTCOME_MISMATCH',
      'R173 terminal event, final roster and ranked outcome row do not reconcile');
  }

  const outcome = normalized.draw === true ? 'draw'
    : normalized.winnerSide === decisionPoint.side ? 'policy_side_win' : 'opponent_side_win';
  return deepFreeze({
    schema: CONTINUATION_TERMINAL_OUTCOME_SCHEMA,
    rootActorSide: decisionPoint.side,
    winnerSide: normalized.winnerSide,
    outcome,
    terminalStateSha256: requiredDigest(terminalStateSha256, 'terminalStateSha256')
  });
}

function validateCandidateTerminalOutcome(terminalOutcome, rootDecisionPointIdentity, terminalStateSha256) {
  const keys = ['outcome', 'rootActorSide', 'schema', 'terminalStateSha256', 'winnerSide'];
  if (!isRecord(terminalOutcome)
      || Object.keys(terminalOutcome).sort().join('|') !== keys.join('|')
      || terminalOutcome.schema !== CONTINUATION_TERMINAL_OUTCOME_SCHEMA
      || !['ally', 'enemy'].includes(terminalOutcome.rootActorSide)
      || !['ally', 'enemy', 'draw'].includes(terminalOutcome.winnerSide)
      || !['policy_side_win', 'opponent_side_win', 'draw'].includes(terminalOutcome.outcome)
      || terminalOutcome.terminalStateSha256 !== terminalStateSha256
      || terminalOutcome.rootActorSide !== rootDecisionPointIdentity?.side) {
    throw continuationReceiptError('R824_TERMINAL_OUTCOME_INVALID',
      'candidate continuation terminal outcome is malformed or detached from its root actor/final state');
  }
  const expectedOutcome = terminalOutcome.winnerSide === 'draw' ? 'draw'
    : terminalOutcome.winnerSide === terminalOutcome.rootActorSide
      ? 'policy_side_win' : 'opponent_side_win';
  if (terminalOutcome.outcome !== expectedOutcome) {
    throw continuationReceiptError('R824_TERMINAL_OUTCOME_MISMATCH',
      'candidate continuation outcome class does not match the root-side winner');
  }
  return terminalOutcome;
}

function continuationReceiptUnavailableReasonCode(reason) {
  if (typeof reason !== 'string' || !reason.trim()) return 'UNSPECIFIED';
  const legalActionsPrefix = 'CONTINUATION_LEGAL_ACTIONS_UNAVAILABLE:';
  if (reason.startsWith(legalActionsPrefix)) {
    const code = reason.slice(legalActionsPrefix.length)
      .match(/^[A-Z][A-Z0-9_]{0,95}/)?.[0];
    return code
      ? legalActionsPrefix + code
      : 'CONTINUATION_LEGAL_ACTIONS_UNAVAILABLE:UNCLASSIFIED';
  }
  return /^[A-Z][A-Z0-9_]{0,95}$/.test(reason) ? reason : 'UNCLASSIFIED';
}

function continuationReceiptUnavailableReasonCounts(worldCells) {
  const counts = new Map();
  for (const cell of worldCells) {
    for (const outcome of cell.candidateOutcomes) {
      if (outcome.continuationReceiptStatus !== 'unavailable') continue;
      const reasonCode = continuationReceiptUnavailableReasonCode(
        outcome.continuationReceiptUnavailableReason
      );
      counts.set(reasonCode, (counts.get(reasonCode) || 0) + 1);
    }
  }
  return Object.fromEntries([...counts.entries()].sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0
  ));
}

function createCandidateContinuationReceipt({
  world,
  policy,
  decisionPoint,
  rootAction,
  verifiedRootAction,
  rootCandidateSetProvenance = null,
  candidateIndex,
  rankedRow,
  trace,
  traceDigests,
  terminalOutcome,
  legalActionsProvider,
  simulatorIdentity,
  rolloutConfiguration,
  rolloutConfigurationSha256,
  utilityEvaluatorIdentity
}) {
  if (!trace || !Array.isArray(trace.events)) {
    throw continuationReceiptError('R824_CONTINUATION_TRACE_INVALID',
      'completed R173 candidate branch has no ordered event trace');
  }

  const events = trace.events;
  const isActionEvent = event => ACTION_EVENT_TYPES.has(event?.type);
  const rootEventIndex = events.findIndex(event =>
    isActionEvent(event) && String(event.actorId) === decisionPoint.actorId);
  if (rootEventIndex < 0) {
    throw continuationReceiptError('R824_ROOT_ACTION_EXECUTION_NOT_FOUND',
      'R173 trace does not contain the controlled actor root action');
  }

  const rootActionKey = R173.counterfactualActionExecutionKey(rootAction);
  if (!isRecord(verifiedRootAction)
      || R173.counterfactualActionExecutionKey(verifiedRootAction) !== rootActionKey) {
    throw continuationReceiptError('R824_ROOT_CANDIDATE_SET_MISMATCH',
      'original verified candidate does not match the exact executed root-action identity');
  }
  const receiptVerifiedRootAction = clone(verifiedRootAction);
  const receiptVerifiedRootActionSha256 = R173.hashJson(receiptVerifiedRootAction);
  const executedRootActionId = typeof rankedRow?.executedRootActionId === 'string'
    && rankedRow.executedRootActionId.trim()
    ? rankedRow.executedRootActionId : null;
  // R173 re-enumerates each forced root branch from its own simulation context.
  // Action IDs are decision-bound and may legitimately differ from the
  // independently verified preflight ID; the execution-payload key is the
  // stable identity across that boundary. Bind the actual event to the
  // re-enumerated executed ID, not to the earlier transient ID.
  if (rankedRow.actionKey !== rootActionKey || executedRootActionId == null) {
    throw continuationReceiptError('R824_ROOT_ACTION_EXECUTION_MISMATCH',
      'R173 forced-root branch does not bind the exact ordered candidate action payload');
  }

  const rootEvent = events[rootEventIndex];
  if (String(rootEvent.actionId) !== executedRootActionId
      || String(rootEvent.skill) !== String(rootAction.skill)
      || (rootAction.targetId != null
        && String(rootEvent.targetId) !== String(rootAction.targetId))) {
    throw continuationReceiptError('R824_ROOT_ACTION_EVENT_MISMATCH',
      'first controlled-actor action event does not match the exact root candidate');
  }

  const continuationEventIndex = events.findIndex((event, index) =>
    index > rootEventIndex && isActionEvent(event)
      && String(event.actorId) === decisionPoint.actorId);
  if (continuationEventIndex < 0) {
    return {
      receipt: null,
      unavailableReason: 'NO_LATER_SAME_ACTOR_DECISION_WITHIN_HORIZON'
    };
  }

  const priorEvents = events.slice(0, continuationEventIndex);
  if (priorEvents.some(event => event.type === 'terminal')) {
    throw continuationReceiptError('R824_CONTINUATION_AFTER_TERMINAL',
      'continuation observation must precede terminal outcome disclosure');
  }
  const interveningResponse = events.slice(rootEventIndex + 1, continuationEventIndex)
    .find(event => isActionEvent(event) && String(event.actorId) !== decisionPoint.actorId);
  if (!interveningResponse) {
    return {
      receipt: null,
      unavailableReason: 'NO_OPPONENT_OR_TEAMMATE_RESPONSE_BEFORE_CONTINUATION'
    };
  }

  const continuationEvent = events[continuationEventIndex];
  if (!Array.isArray(continuationEvent.stateBeforeSnapshot)
      || typeof continuationEvent.beforeStateHash !== 'string') {
    throw continuationReceiptError('R824_CONTINUATION_STATE_MISSING',
      'same-actor continuation event has no exact pre-action state snapshot');
  }
  const continuationState = clone(continuationEvent.stateBeforeSnapshot);
  const continuationStateSha256 = R173.hashJson(continuationState);
  if (continuationStateSha256 !== continuationEvent.beforeStateHash) {
    throw continuationReceiptError('R824_CONTINUATION_STATE_DIGEST_MISMATCH',
      'same-actor continuation snapshot does not match the event pre-action digest');
  }
  const continuationActor = continuationState.find(unit =>
    String(unit.id) === decisionPoint.actorId);
  if (!continuationActor || String(continuationActor.side) !== decisionPoint.side
      || continuationActor.alive !== true || !(continuationActor.hp > 0)) {
    throw continuationReceiptError('R824_CONTINUATION_ACTOR_NOT_ELIGIBLE',
      'same actor is not alive on the original decision side at the continuation point');
  }

  const simulatedActionIndex = priorEvents.filter(isActionEvent).length;
  const sameActorDecisionIndex = priorEvents.filter(event =>
    isActionEvent(event) && String(event.actorId) === decisionPoint.actorId).length;
  if (sameActorDecisionIndex < 1) {
    throw continuationReceiptError('R824_CONTINUATION_CURSOR_INVALID',
      'continuation point is not later than the root actor decision');
  }

  let continuationLegalActions;
  try {
    const supplied = legalActionsProvider(clone(continuationState), decisionPoint.actorId, {
      scenarioId: trace.scenarioId,
      phase: 'r824_candidate_continuation_pre_action',
      ply: simulatedActionIndex,
      branchId: String(trace.branchId) + ':continuation-observation',
      decisionStateSha256: continuationStateSha256
    });
    continuationLegalActions = R173.validateActionSet(
      continuationState, decisionPoint.actorId, supplied
    );
  } catch (error) {
    // Intrinsic-integrity failures invalidate the whole same-realm decision,
    // not just one continuation receipt.
    if (error?.code === 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED') throw error;
    return {
      receipt: null,
      unavailableReason: 'CONTINUATION_LEGAL_ACTIONS_UNAVAILABLE:'
        + String(error?.code || error?.message || 'unknown').slice(0, 120)
    };
  }

  const continuationObservation = StrategicObservation.projectVeyraDecisionObservation({
    roster: continuationState,
    actorId: decisionPoint.actorId,
    legalActions: continuationLegalActions,
    publicHistory: priorEvents,
    actorPrivateFields: []
  });
  const continuationObservationSha256 = R173.hashJson(continuationObservation);
  const continuationCandidateKeys = continuationLegalActions.map(action =>
    R173.counterfactualActionExecutionKey(action));
  const continuationCursor = {
    schema: CONTINUATION_POINT_SCHEMA,
    rootDecisionCursor: clone(decisionPoint.decisionCursor),
    simulatedActionIndex,
    exclusiveEventOrder: continuationEventIndex,
    sameActorDecisionIndex,
    actorId: decisionPoint.actorId,
    side: decisionPoint.side
  };
  const continuationDecisionPointIdentity = {
    schema: CONTINUATION_POINT_SCHEMA,
    rootDecisionPointSha256: R173.hashJson(decisionPoint),
    actorId: decisionPoint.actorId,
    side: decisionPoint.side,
    cursor: continuationCursor,
    stateSha256: continuationStateSha256,
    observationSha256: continuationObservationSha256,
    candidateSetSha256: R173.hashJson(continuationCandidateKeys),
    candidateCount: continuationLegalActions.length
  };

  const provenance = world.provenance;
  const syntheticOnly = provenance.source === 'synthetic_r173_test_scenario';
  // Hash the exact structured-cloned action carried by the immutable receipt.
  // Hashing the pre-clone caller object can diverge when clone normalization
  // changes a non-JSON-native representation.
  const receiptRootAction = clone(rootAction);
  const receiptRootActionSha256 = R173.hashJson(receiptRootAction);
  if (!isRecord(traceDigests)
      || Object.keys(traceDigests).sort().join('|') !== 'terminalStateSha256|trajectorySha256') {
    throw continuationReceiptError('R824_TRACE_DIGESTS_INVALID',
      'continuation receipt requires the exact precomputed trajectory and terminal-state digests');
  }
  const trajectorySha256 = requiredDigest(
    traceDigests.trajectorySha256, 'traceDigests.trajectorySha256'
  );
  const terminalStateSha256 = requiredDigest(
    traceDigests.terminalStateSha256, 'traceDigests.terminalStateSha256'
  );
  const verifiedTerminalOutcome = validateCandidateTerminalOutcome(
    terminalOutcome, decisionPoint, terminalStateSha256
  );
  const payload = {
    schema: CONTINUATION_RECEIPT_SCHEMA,
    transferability: 'same_process_capability_only',
    syntheticOnly,
    rootDecisionPointIdentity: clone(decisionPoint),
    rootCandidateSetIdentity: {
      candidateSetSha256: decisionPoint.candidateSetSha256,
      candidateCount: decisionPoint.candidateCount,
      ...(rootCandidateSetProvenance != null ? {
        perWorldProvenance: clone(rootCandidateSetProvenance)
      } : {})
    },
    rootCandidate: {
      candidateHandle: 'candidate:' + candidateIndex,
      action: receiptRootAction,
      actionSha256: receiptRootActionSha256,
      verifiedRootAction: receiptVerifiedRootAction,
      verifiedRootActionSha256: receiptVerifiedRootActionSha256,
      executionKey: rootActionKey,
      executionEvent: {
        eventId: String(rootEvent.eventId),
        eventType: rootEvent.type,
        actorId: String(rootEvent.actorId),
        actionId: String(rootEvent.actionId),
        skill: String(rootEvent.skill),
        targetId: rootEvent.targetId == null ? null : String(rootEvent.targetId),
        eventSha256: R173.hashJson(rootEvent)
      }
    },
    sourceWorldIdentity: {
      worldId: world.worldId,
      worldStateSha256: world.worldStateSha256,
      knownnessSha256: provenance.knownnessSha256,
      evidenceClass: world.evidenceClass,
      evidenceRef: world.evidenceRef,
      evidenceSha256: world.evidenceSha256,
      beliefProviderIdentity: clone(world.beliefProviderIdentity),
      scenarioMaterializationIdentity: clone(provenance.scenarioMaterializationIdentity),
      // The scenario digest includes synthetic randomSeed and all materialized
      // scenario inputs. Retain it in the simulator-issued receipt so paired
      // policy outcomes cannot silently compare different seed instances that
      // happen to share the same initial roster digest.
      scenarioSha256: requiredDigest(provenance.scenarioSha256, 'sourceWorldIdentity.scenarioSha256')
    },
    opponentPolicyIdentity: {
      id: policy.id,
      version: policy.version,
      configSha256: policy.configSha256
    },
    simulatorIdentity: clone(simulatorIdentity),
    rolloutConfiguration: clone(rolloutConfiguration),
    rolloutConfigurationSha256,
    utilityEvaluatorIdentity: clone(utilityEvaluatorIdentity),
    trajectorySha256,
    trajectoryEventCount: events.length,
    terminalStateSha256,
    terminalOutcome: clone(verifiedTerminalOutcome),
    continuation: {
      decisionPointIdentity: continuationDecisionPointIdentity,
      cursor: continuationCursor,
      stateSha256: continuationStateSha256,
      observationSha256: continuationObservationSha256,
      observation: continuationObservation,
      legalCandidateSetSha256: R173.hashJson(continuationCandidateKeys),
      legalCandidateCount: continuationLegalActions.length,
      prefixEventCount: priorEvents.length,
      prefixSha256: R173.hashJson(priorEvents),
      featureCutoff: 'pre_action_exclusive',
      postDecisionOutcomeIncluded: false
    }
  };

  const receiptSha256 = R173.hashJson(payload);
  const receipt = deepFreeze({ ...payload, receiptSha256 });
  ISSUED_CONTINUATION_RECEIPTS.set(receipt, receiptSha256);
  return { receipt, unavailableReason: null };
}

function isSimulatorCreatedContinuationReceipt(receipt) {
  return Boolean(receipt && typeof receipt === 'object'
    && ISSUED_CONTINUATION_RECEIPTS.has(receipt));
}

function validateSimulatorCreatedContinuationReceipt(receipt, expected = {}) {
  const issuedSha256 = receipt && typeof receipt === 'object'
    ? ISSUED_CONTINUATION_RECEIPTS.get(receipt) : null;
  if (!issuedSha256) {
    throw continuationReceiptError('R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
      'candidate continuation receipt was not issued by this loaded R824 simulator module');
  }
  const expectedFields = new Set([
    'candidateHandle',
    'rootActionSha256',
    'verifiedRootActionSha256',
    'rootActionExecutionKey',
    'rootActionExecutionEventSha256',
    'rootCandidateSetIdentity',
    'sourceWorldId',
    'sourceWorldStateSha256',
    'knownnessSha256',
    'sourceWorldIdentity',
    'beliefProviderIdentity',
    'scenarioMaterializationIdentity',
    'rootDecisionPointIdentity',
    'rootDecisionPointSha256',
    'opponentPolicyIdentity',
    'simulatorIdentity',
    'rolloutConfiguration',
    'rolloutConfigurationSha256',
    'utilityEvaluatorIdentity',
    'trajectorySha256',
    'trajectoryEventCount',
    'terminalStateSha256',
    'terminalOutcome',
    'continuationDecisionPointIdentity',
    'continuationCursor',
    'continuationStateSha256',
    'continuationObservationSha256',
    'continuationObservation',
    'continuationLegalCandidateSetSha256',
    'continuationLegalCandidateCount',
    'continuationPrefixEventCount',
    'continuationPrefixSha256',
    'featureCutoff',
    'postDecisionOutcomeIncluded'
  ]);
  if (!isRecord(expected) || Object.keys(expected).some(key => !expectedFields.has(key))) {
    throw new TypeError('continuation receipt expected bindings contain unsupported fields');
  }
  const payload = { ...receipt };
  delete payload.receiptSha256;
  if (receipt.receiptSha256 !== issuedSha256 || R173.hashJson(payload) !== issuedSha256) {
    throw continuationReceiptError('R824_CONTINUATION_RECEIPT_INTEGRITY_FAILURE',
      'simulator-created continuation receipt failed its immutable content digest');
  }
  if (receipt.schema !== CONTINUATION_RECEIPT_SCHEMA) {
    throw continuationReceiptError('R824_CONTINUATION_RECEIPT_SCHEMA_UNSUPPORTED',
      'simulator-created continuation receipt must use the full-verified-action-bound v3 schema');
  }
  validateCandidateTerminalOutcome(
    receipt.terminalOutcome, receipt.rootDecisionPointIdentity, receipt.terminalStateSha256
  );
  const receiptRootActionSha256 = receipt.rootCandidate?.action
    ? R173.hashJson(receipt.rootCandidate.action) : null;
  if (receipt.rootCandidate?.actionSha256 !== receiptRootActionSha256) {
    throw continuationReceiptError('R824_CONTINUATION_RECEIPT_INTEGRITY_FAILURE',
      'simulator-created continuation receipt root-action digest does not match its stored action');
  }
  let receiptVerifiedRootActionSha256 = null;
  try {
    if (isRecord(receipt.rootCandidate?.verifiedRootAction)
        && R173.counterfactualActionExecutionKey(receipt.rootCandidate.verifiedRootAction)
          === receipt.rootCandidate.executionKey) {
      receiptVerifiedRootActionSha256 = R173.hashJson(receipt.rootCandidate.verifiedRootAction);
    }
  } catch (_error) {
    receiptVerifiedRootActionSha256 = null;
  }
  if (!receiptVerifiedRootActionSha256
      || receipt.rootCandidate?.verifiedRootActionSha256 !== receiptVerifiedRootActionSha256) {
    throw continuationReceiptError('R824_CONTINUATION_RECEIPT_INTEGRITY_FAILURE',
      'simulator-created continuation receipt original verified-action digest is invalid');
  }
  const actual = {
    candidateHandle: receipt.rootCandidate?.candidateHandle,
    rootActionSha256: receiptRootActionSha256,
    verifiedRootActionSha256: receiptVerifiedRootActionSha256,
    rootActionExecutionKey: receipt.rootCandidate?.executionKey,
    rootActionExecutionEventSha256: receipt.rootCandidate?.executionEvent?.eventSha256,
    rootCandidateSetIdentity: receipt.rootCandidateSetIdentity,
    sourceWorldId: receipt.sourceWorldIdentity?.worldId,
    sourceWorldStateSha256: receipt.sourceWorldIdentity?.worldStateSha256,
    knownnessSha256: receipt.sourceWorldIdentity?.knownnessSha256,
    sourceWorldIdentity: receipt.sourceWorldIdentity,
    beliefProviderIdentity: receipt.sourceWorldIdentity?.beliefProviderIdentity,
    scenarioMaterializationIdentity: receipt.sourceWorldIdentity?.scenarioMaterializationIdentity,
    rootDecisionPointIdentity: receipt.rootDecisionPointIdentity,
    rootDecisionPointSha256: R173.hashJson(receipt.rootDecisionPointIdentity),
    opponentPolicyIdentity: receipt.opponentPolicyIdentity,
    simulatorIdentity: receipt.simulatorIdentity,
    rolloutConfiguration: receipt.rolloutConfiguration,
    rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
    utilityEvaluatorIdentity: receipt.utilityEvaluatorIdentity,
    trajectorySha256: receipt.trajectorySha256,
    trajectoryEventCount: receipt.trajectoryEventCount,
    terminalStateSha256: receipt.terminalStateSha256,
    terminalOutcome: receipt.terminalOutcome,
    continuationDecisionPointIdentity: receipt.continuation?.decisionPointIdentity,
    continuationCursor: receipt.continuation?.cursor,
    continuationStateSha256: receipt.continuation?.stateSha256,
    continuationObservationSha256: receipt.continuation?.observationSha256,
    continuationObservation: receipt.continuation?.observation,
    continuationLegalCandidateSetSha256: receipt.continuation?.legalCandidateSetSha256,
    continuationLegalCandidateCount: receipt.continuation?.legalCandidateCount,
    continuationPrefixEventCount: receipt.continuation?.prefixEventCount,
    continuationPrefixSha256: receipt.continuation?.prefixSha256,
    featureCutoff: receipt.continuation?.featureCutoff,
    postDecisionOutcomeIncluded: receipt.continuation?.postDecisionOutcomeIncluded
  };
  for (const [key, value] of Object.entries(expected)) {
    if (R173.hashJson(actual[key]) !== R173.hashJson(value)) {
      throw continuationReceiptError('R824_CONTINUATION_RECEIPT_BINDING_MISMATCH',
        'simulator-created continuation receipt does not match expected ' + key);
    }
  }
  return receipt;
}

function runOpponentPolicyEnsemble({
  worlds,
  opponentPolicies,
  legalActionsProvider,
  verifiedRootLegalActions,
  verifiedRootCandidateSetSha256,
  verifiedRootCandidateSetsByWorld = null,
  baselineWorldId = null,
  legalActionProviderIdentity,
  beliefProviderIdentity,
  decisionPointIdentity,
  worldInventory = {
    complete: false
  },
  continuationPolicy = 'material_baseline',
  actorObservableContinuationPolicy = null,
  perspectiveSide = null,
  searchPlies = 4,
  nodeBudget = 1500,
  horizonPlies = 16,
  maxCandidates = 128,
  maxCells = 256,
  resumeCursor = null,
  maxTotalBranches = 10000,
  enableCellResultCache = false,
  captureOpponentPolicyDecisionTrace = false,
  cellResultCacheMaxEntries = 32,
  cellResultCacheMaxBytes = 8388608,
  reusePrevalidatedRootActionSet = false,
  reusePrevalidatedRootDecision = false,
  chaosEruptionInputsProvider = null,
  chaosRecoveryHealMultiplierProvider = null,
  chaosOwnerStartProviderId = null,
  chaosOwnerStartProviderConfigHash = null,
  weights = {
  }
}
= {
}) {
  if (typeof captureOpponentPolicyDecisionTrace !== 'boolean') {
    throw new TypeError('captureOpponentPolicyDecisionTrace must be a boolean');
  }
  if (typeof reusePrevalidatedRootActionSet !== 'boolean') {
    throw new TypeError('reusePrevalidatedRootActionSet must be a boolean');
  }
  if (typeof reusePrevalidatedRootDecision !== 'boolean') {
    throw new TypeError('reusePrevalidatedRootDecision must be a boolean');
  }
  if (chaosEruptionInputsProvider != null && typeof chaosEruptionInputsProvider !== 'function') {
    throw new TypeError('chaosEruptionInputsProvider must be a function or null');
  }
  if (chaosRecoveryHealMultiplierProvider != null
      && typeof chaosRecoveryHealMultiplierProvider !== 'function') {
    throw new TypeError('chaosRecoveryHealMultiplierProvider must be a function or null');
  }
  const hasChaosEruptionProvider = chaosEruptionInputsProvider != null;
  const hasChaosRecoveryProvider = chaosRecoveryHealMultiplierProvider != null;
  if (hasChaosEruptionProvider !== hasChaosRecoveryProvider) {
    throw new TypeError(
      'Chaos Eruption and Recovery owner-start providers must be supplied together'
    );
  }
  const hasChaosOwnerStartProvider = hasChaosEruptionProvider && hasChaosRecoveryProvider;
  const chaosOwnerStartProviderIdentity = hasChaosOwnerStartProvider ? {
    id: requiredText(chaosOwnerStartProviderId, 'chaosOwnerStartProviderId'),
    configSha256: requiredDigest(
      chaosOwnerStartProviderConfigHash, 'chaosOwnerStartProviderConfigHash'
    )
  } : null;
  if (!hasChaosOwnerStartProvider
      && (chaosOwnerStartProviderId != null || chaosOwnerStartProviderConfigHash != null)) {
    throw new TypeError('Chaos owner-start provider identity requires at least one supplied provider');
  }
  const point = validateDecisionPoint(decisionPointIdentity);
  if (! Array.isArray(worlds) || worlds.length < 2)throw new TypeError('worlds must contain at least two state worlds');
  if (! Array.isArray(opponentPolicies) || opponentPolicies.length < 2) {
    throw new TypeError('opponentPolicies must contain at least two independently identified policies');
  }
  if (typeof legalActionsProvider !== 'function')throw new TypeError('legalActionsProvider is required');
  if (! Array.isArray(verifiedRootLegalActions) || verifiedRootLegalActions.length !== point.candidateCount) {
    throw new TypeError('verifiedRootLegalActions must be the exact nonempty independently verified current-viewer candidate set');
  }
  const verifiedCandidateSetSha256 = requiredDigest(verifiedRootCandidateSetSha256,
  'verifiedRootCandidateSetSha256');
  if (verifiedCandidateSetSha256 !== point.candidateSetSha256) {
    const error = new Error('verified root candidate digest does not match the supplied decision-point identity');
    error.code = 'R824_DECISION_POINT_CANDIDATE_DIGEST_MISMATCH';
    throw error;
  }
  const verifiedRootActions = verifiedRootLegalActions.map((action, index) => {
    const snapshot = clone(action);
    if (!isRecord(snapshot)) {
      throw new TypeError('verifiedRootLegalActions[' + index + '] must be a structured action object');
    }
    return deepFreeze(snapshot);
  });
  if (R173.hashJson(verifiedRootActions) !== point.candidateSetSha256) {
    const error = new Error('decision-point candidate digest does not match the exact ordered verified root action objects');
    error.code = 'R824_DECISION_POINT_CANDIDATE_DIGEST_MISMATCH';
    throw error;
  }
  const verifiedCandidateKeys = verifiedRootActions.map(action =>
    R173.counterfactualActionExecutionKey(action));
  if (new Set(verifiedCandidateKeys).size !== verifiedCandidateKeys.length) {
    const error = new Error('verifiedRootLegalActions contains duplicate execution-equivalent candidates');
    error.code = 'R824_ROOT_CANDIDATE_SET_DUPLICATE';
    throw error;
  }
  const legalProvider = validateIdentity(legalActionProviderIdentity,
  ['id',
  'version',
  'configSha256'],
  'legalActionProviderIdentity');
  const belief = validateIdentity(beliefProviderIdentity,
  ['id',
  'version',
  'configSha256',
  'sourceSha256'],
  'beliefProviderIdentity');
  const inventory = normalizeWorldInventoryContract(worldInventory);
  if (![2,
  3,
  4,
  5,
  6,
  7,
  8].includes(searchPlies))throw new RangeError('searchPlies must be an integer in [2,8]');
  if (! Number.isSafeInteger(nodeBudget) || nodeBudget < 1 || nodeBudget > 100000)throw new RangeError('nodeBudget must be in [1,100000]');
  if (! Number.isSafeInteger(horizonPlies) || horizonPlies < 2 || horizonPlies > 32) {
    throw new RangeError('horizonPlies must be an integer in [2,32]');
  }
  if (! Number.isSafeInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 256) {
    throw new RangeError('maxCandidates must be in [1,256] for the maintained runner');
  }
  if (!Number.isSafeInteger(maxCells) || maxCells < 1 || maxCells > 256) {
    throw new RangeError('maxCells must be an integer in [1,256]');
  }
  if (! Number.isSafeInteger(maxTotalBranches) || maxTotalBranches < 1 || maxTotalBranches > 10000) {
    throw new RangeError('maxTotalBranches must be in [1,10000]');
  }
  if (typeof enableCellResultCache !== 'boolean') {
    throw new TypeError('enableCellResultCache must be an explicit Boolean');
  }
  if (enableCellResultCache) {
    if (!Number.isSafeInteger(cellResultCacheMaxEntries)
        || cellResultCacheMaxEntries < 1 || cellResultCacheMaxEntries > 256) {
      throw new RangeError('cellResultCacheMaxEntries must be in [1,256]');
    }
    if (!Number.isSafeInteger(cellResultCacheMaxBytes)
        || cellResultCacheMaxBytes < 65536 || cellResultCacheMaxBytes > 67108864) {
      throw new RangeError('cellResultCacheMaxBytes must be in [65536,67108864]');
    }
  }
  if (!['material_baseline',
  'search_policy',
  'actor_observable_policy'].includes(continuationPolicy)) {
    throw new TypeError('continuationPolicy is not supported');
  }
  let continuationDescriptor = null;
  if (continuationPolicy === 'actor_observable_policy') {
    continuationDescriptor = policyDescriptor(actorObservableContinuationPolicy,
    'actorObservableContinuationPolicy');
  } else if (actorObservableContinuationPolicy != null) {
    throw new TypeError('actorObservableContinuationPolicy is only valid for actor_observable_policy continuation');
  }
  const normalizedWorlds = worlds.map((world,
  index) => worldDescriptor(world,
  index,
  belief,
  point));
  const perWorldCandidateSetMode = verifiedRootCandidateSetsByWorld != null;
  const perWorldCandidateSets = perWorldCandidateSetMode
    ? normalizePerWorldRootCandidateSets({
      suppliedSets: verifiedRootCandidateSetsByWorld,
      worlds: normalizedWorlds,
      decisionPoint: point,
      verifiedRootActions,
      baselineWorldId
    })
    : null;
  const requiredCellCandidateCount = perWorldCandidateSetMode
    ? Math.max(...perWorldCandidateSets.worlds.map(row => row.candidateCount))
    : point.candidateCount;
  if (maxTotalBranches < requiredCellCandidateCount) {
    const error = new RangeError('maxTotalBranches must cover the largest complete world/policy cell and its own-candidate set');
    error.code = 'R824_BRANCH_BUDGET_TOO_SMALL';
    error.requiredBranches = requiredCellCandidateCount;
    error.maxTotalBranches = maxTotalBranches;
    throw error;
  }
  const normalizedPolicies = opponentPolicies.map(policyDescriptor);
  const worldIds = normalizedWorlds.map(world => world.worldId);
  if (new Set(worldIds).size !== worldIds.length)throw new TypeError('worldIds must be unique');
  const policyKeys = normalizedPolicies.map(policy => JSON.stringify([policy.id,
  policy.version,
  policy.configSha256]));
  if (new Set(policyKeys).size !== policyKeys.length)throw new TypeError('opponent policy identities must be unique');
  const rootActorIds = normalizedWorlds.map(world => String(world.scenario.initialActorId));
  if (rootActorIds.some(id => id !== point.actorId)) {
    const error = new Error('opponent state worlds changed the controlled root actor identity');
    error.code = 'R824_ROOT_ACTOR_MISMATCH';
    throw error;
  }
  const rootSides = normalizedWorlds.map(world => world.scenario.initialState.find(unit => String(unit.id) === point.actorId)?.side);
  if (rootSides.some(side => side !== point.side)) {
    const error = new Error('opponent state worlds changed the controlled root actor side');
    error.code = 'R824_ROOT_ACTOR_SIDE_MISMATCH';
    throw error;
  }
  const ownSideRosterDigest = controlledSideGameplayStateDigest(
    normalizedWorlds[0].scenario.initialState, point.side);
  const initiativeOrderDigest = R173.hashJson(normalizedWorlds[0].scenario.initiativeOrder);
  for (const world of normalizedWorlds.slice(1)) {
    if (controlledSideGameplayStateDigest(world.scenario.initialState, point.side)
        !== ownSideRosterDigest
        || R173.hashJson(world.scenario.initiativeOrder) !== initiativeOrderDigest) {
      const error = new Error('opponent-state worlds changed the controlled-side roster or initiative order');
      error.code = 'R824_CONTROLLED_SIDE_STATE_MISMATCH';
      throw error;
    }
  }
  const schedulePairs = scheduleCells(normalizedWorlds, normalizedPolicies);
  const expectedCellCount = schedulePairs.length;
  // Simulator identity describes the shared R173 implementation, not
  // this producer's continuation/search budget. Training and every R173
  // consumer must bind the same four-field identity for the same runner.
  const simulatorIdentity = EngineSimulatorIdentity.getSimulatorIdentity();
  // Search/horizon/workload knobs are a separate per-run identity and must
  // never be compared with the training simulator's canonical configSha256.
  const rolloutConfiguration = {
    schema: 'veyra.r824_opponent_policy_ensemble_rollout_configuration.v1',
    continuationPolicy,
    perspectiveSide,
    continuationPolicyIdentity: continuationDescriptor ? {
      id: continuationDescriptor.id,
      version: continuationDescriptor.version,
      configSha256: continuationDescriptor.configSha256
    } : null,
    searchPlies,
    nodeBudget,
    horizonPlies,
    maxCandidates,
    maxCells,
    maxTotalBranches,
    captureOpponentPolicyDecisionTrace,
    reusePrevalidatedRootActionSet,
    reusePrevalidatedRootDecision,
    ...(chaosOwnerStartProviderIdentity
      ? { chaosOwnerStartProviderIdentity } : {}),
    weights
  };
  if (enableCellResultCache) {
    rolloutConfiguration.cellResultCache = {
      schema: CELL_RESULT_CACHE_SCHEMA,
      maxEntries: cellResultCacheMaxEntries,
      maxBytes: cellResultCacheMaxBytes
    };
  }
  const rolloutConfigurationSha256 = R173.hashJson(rolloutConfiguration);
  const utilityEvaluatorIdentity = {
    id: UTILITY_ID,
    version: UTILITY_VERSION,
    configSha256: R173.hashJson(UTILITY_SCALE),
    sourceSha256: R173.terminalUtilityEvaluatorSourceSha256
  };
  const scheduleSha256 = R173.hashJson({
    schema: SCHEDULE_CURSOR_SCHEMA,
    decisionPointIdentity: point,
    verifiedRootCandidateKeys: verifiedCandidateKeys,
    ...(perWorldCandidateSetMode ? {
      perWorldRootCandidateSetBindings: perWorldCandidateSets.worlds.map(row => row.binding)
    } : {}),
    legalActionProviderIdentity: legalProvider,
    beliefProviderIdentity: belief,
    worldInventory: inventory,
    worlds: normalizedWorlds.map(world => ({
      worldId: world.worldId,
      worldStateSha256: world.worldStateSha256,
      evidenceClass: world.evidenceClass,
      evidenceRef: world.evidenceRef,
      evidenceSha256: world.evidenceSha256,
      knownnessSha256: world.provenance.knownnessSha256,
      scenarioSha256: world.provenance.scenarioSha256,
      scenarioMaterializationIdentity: world.provenance.scenarioMaterializationIdentity
    })),
    opponentPolicies: normalizedPolicies.map(policy => ({
      id: policy.id,
      version: policy.version,
      configSha256: policy.configSha256
    })),
    simulatorIdentity,
    utilityEvaluatorIdentity,
    rolloutConfiguration,
    rolloutConfigurationSha256
  });
  const cursorState = validateScheduleCursor(
    resumeCursor, scheduleSha256, schedulePairs, normalizedWorlds, normalizedPolicies
  );
  // Give unvisited world/policy cells first claim on each page. A persistently
  // failing retry must not monopolize a small maxCells page and starve cells
  // that have never been attempted.
  const newCellCapacity = Math.min(maxCells, schedulePairs.length - cursorState.nextIndex);
  const nextIndex = cursorState.nextIndex + newCellCapacity;
  const newPairs = schedulePairs.slice(cursorState.nextIndex, nextIndex);
  const retryCapacity = maxCells - newPairs.length;
  const schedulePairByKey = new Map();
  for (let index = 0; index < schedulePairs.length; index += 1) {
    const pair = schedulePairs[index];
    schedulePairByKey.set(schedulePairKey(pair, normalizedWorlds, normalizedPolicies), pair);
  }
  // pendingCellKeys is a hash-bound retry queue. Consume its head and rotate
  // any still-pending work to the tail after the attempt below.
  const retryKeys = cursorState.pendingCellKeys.slice(0, retryCapacity);
  const retryPairs = retryKeys.map(key => schedulePairByKey.get(key));
  const remainingPendingKeys = cursorState.pendingCellKeys.slice(retryPairs.length);
  // Execute fresh cells before retries so aggregate branch capacity cannot
  // be consumed entirely by a repeatedly failing pending cell.
  const selectedPairs = newPairs.concat(retryPairs);
  // maxTotalBranches is an aggregate page budget. Each world/policy cell
  // is indivisible, but candidate counts may differ by mechanics world.
  // Stable greedy packing keeps affordable cells moving and defers only the
  // cells whose exact per-world root candidate sets do not fit this page.
  const executionPairs = [];
  const branchBudgetDeferredPairs = [];
  let selectedBranchCost = 0;
  for (const pair of selectedPairs) {
    const candidateCount = perWorldCandidateSetMode
      ? perWorldCandidateSets.worlds[pair.worldIndex].candidateCount : point.candidateCount;
    if (selectedBranchCost + candidateCount <= maxTotalBranches) {
      executionPairs.push(pair);
      selectedBranchCost += candidateCount;
    } else {
      branchBudgetDeferredPairs.push(pair);
    }
  }
  const worldCells = [];
  const diagnostics = [];
  const candidateActionKeysByIndex = new Map();
  const candidateActionKeysByWorld = new Map();
  const attemptedCellLatenciesMs = [];
  const completedCellLatenciesMs = [];
  let cellCacheHits = 0;
  let cellCacheMisses = 0;
  let cellCacheStores = 0;
  let cellCacheOversizedSkips = 0;
  let cellComputations = 0;
  let cellCacheEvictions = enableCellResultCache
    ? trimCellResultCache(cellResultCacheMaxEntries, cellResultCacheMaxBytes) : 0;
  let issuedContinuationReceiptCount = 0;
  let unavailableContinuationReceiptCount = 0;
  const missingContinuationReceiptKeys = [];
  let totalCandidateOutcomes = 0;
  let usedTotalBranches = 0;
  const startedAt = Date.now();
  const runtimeBefore = safeRuntimeSnapshot();
  for (const pair of executionPairs) {
    const remainingBranchBudget = maxTotalBranches - usedTotalBranches;
    const world = normalizedWorlds[pair.worldIndex];
    const worldCandidateSet = perWorldCandidateSetMode
      ? perWorldCandidateSets.worlds[pair.worldIndex] : null;
    const cellPoint = perWorldCandidateSetMode ? {
      ...point,
      candidateSetSha256: worldCandidateSet.candidateSetSha256,
      candidateCount: worldCandidateSet.candidateCount
    } : point;
    const worldVerifiedRootActions = worldCandidateSet?.legalActions || verifiedRootActions;
    const worldVerifiedCandidateKeys = worldCandidateSet?.executionKeys || verifiedCandidateKeys;
    const cellCandidateCount = worldCandidateSet?.candidateCount || point.candidateCount;
    if (remainingBranchBudget < cellCandidateCount) {
      throw new Error('R824 aggregate branch budget accounting invariant was violated');
    }
    // Reserve this exact world's complete candidate set before execution.
    usedTotalBranches += cellCandidateCount;
    const descriptor = normalizedPolicies[pair.policyIndex];
    const key = cellKey(world.worldId,
    descriptor);
    const cellStartedAt = Date.now();
    const cellResultCacheKey = enableCellResultCache
      ? R173.hashJson({ schema: CELL_RESULT_CACHE_SCHEMA, scheduleSha256, cellKey: key })
      : null;
    const cachedCell = cellResultCacheKey ? getCachedCellResult(cellResultCacheKey) : null;
    if (cachedCell) {
      validateWorldCellCandidateRows(cachedCell, cellCandidateCount);
      cellCacheHits += 1;
      if (!perWorldCandidateSetMode && candidateActionKeysByIndex.size === 0) {
        verifiedCandidateKeys.forEach((actionKey, index) => candidateActionKeysByIndex.set(index, actionKey));
      }
      candidateActionKeysByWorld.set(world.worldId, worldVerifiedCandidateKeys.slice());
      worldCells.push(cachedCell);
      const cachedResponseActionTraces = CELL_RESPONSE_ACTION_TRACE_CACHE.get(cachedCell) || null;
      const cachedPolicyDecisionTrace = CELL_POLICY_DECISION_TRACE_CACHE.get(cachedCell) || null;
      totalCandidateOutcomes += cachedCell.candidateOutcomes.length;
      for (let index = 0; index < cachedCell.candidateOutcomes.length; index += 1) {
        const outcome = cachedCell.candidateOutcomes[index];
        if (outcome.continuationReceiptStatus === 'issued') {
          issuedContinuationReceiptCount += 1;
        } else {
          unavailableContinuationReceiptCount += 1;
          missingContinuationReceiptKeys.push(JSON.stringify([
            world.worldId, descriptor.id, descriptor.version, descriptor.configSha256,
            'candidate:' + index, outcome.continuationReceiptUnavailableReason
          ]));
        }
      }
      const durationMs = Date.now() - cellStartedAt;
      attemptedCellLatenciesMs.push(durationMs);
      completedCellLatenciesMs.push(durationMs);
      diagnostics.push({
        cellKey: key,
        worldId: cachedCell.worldId,
        opponentPolicyIdentity: clone(cachedCell.opponentPolicyIdentity),
        status: 'complete',
        candidateCount: cachedCell.candidateOutcomes.length,
        opponentResponseActionTracesByCandidate: cachedResponseActionTraces,
        ...(cachedPolicyDecisionTrace ? { opponentPolicyDecisionTrace: cachedPolicyDecisionTrace } : {}),
        durationMs,
        cacheStatus: 'hit'
      });
      continue;
    }
    if (enableCellResultCache) cellCacheMisses += 1;
    cellComputations += 1;
    try {
      const opponentInstance = policyInstance(descriptor,
      `policy ${descriptor.id}`);
      const policyDecisionTrace = captureOpponentPolicyDecisionTrace
        ? { decisions: [], omittedDecisionCount: 0 } : null;
      const opponentSelector = createActorObservableOpponentSelector(opponentInstance,
      `policy ${descriptor.id}`, policyDecisionTrace);
      let continuationInstance = null;
      if (continuationDescriptor) {
        continuationInstance = policyInstance(continuationDescriptor,
        'actorObservableContinuationPolicy');
      }
      const result = R173.runCounterfactualActionComparison({
        scenarios: [world.scenario],
        legalActionsProvider,
        opponentPolicy: opponentSelector,
        opponentPolicyId: descriptor.id,
        opponentPolicyVersion: descriptor.version,
        opponentPolicyConfigHash: descriptor.configSha256,
        legalActionProviderId: legalProvider.id,
        legalActionProviderConfigHash: legalProvider.configSha256,
        continuationPolicy,
        informationMode: 'full_information_diagnostic',
        actorObservablePolicy: continuationInstance ? createActorObservableContinuationSelector(continuationInstance,
        'actorObservableContinuationPolicy'): null,
        actorObservablePolicyId: continuationDescriptor?.id ?? null,
        actorObservablePolicyVersion: continuationDescriptor?.version ?? null,
        actorObservablePolicyConfigHash: continuationDescriptor?.configSha256 ?? null,
        perspectiveSide: point.side,
        searchPlies,
        nodeBudget,
        maxPlies: horizonPlies,
        maxCandidates,
        maxTotalBranches: remainingBranchBudget,
        reusePrevalidatedRootActionSet,
        reusePrevalidatedRootDecision,
        chaosEruptionInputsProvider,
        chaosRecoveryHealMultiplierProvider,
        chaosOwnerStartProviderId,
        chaosOwnerStartProviderConfigHash,
        weights
      });
      if (! Array.isArray(result.decisions) || result.decisions.length !== 1) {
        throw new TypeError('R173 runner did not return exactly one decision for the cell');
      }
      const decision = result.decisions[0];
      const rootActions = decision.rootLegalActions;
      if (!Array.isArray(rootActions) || rootActions.length !== cellCandidateCount) {
        const error = new Error('world/policy cell root candidate count differs from its independently verified world candidate set');
        error.code = 'R824_ROOT_CANDIDATE_SET_MISMATCH';
        throw error;
      }
      const preparedRootDecisionReuse = result.preparedRootDecisionReuse;
      const expectedPreparedRootReuseCount = reusePrevalidatedRootDecision
        && chaosEruptionInputsProvider == null
        && chaosRecoveryHealMultiplierProvider == null
        ? rootActions.length : 0;
      if (!preparedRootDecisionReuse
          || preparedRootDecisionReuse.requested !== reusePrevalidatedRootDecision
          || preparedRootDecisionReuse.candidateBranchCount !== rootActions.length
          || preparedRootDecisionReuse.reusedBranchCount !== expectedPreparedRootReuseCount
          || typeof preparedRootDecisionReuse.scope !== 'string'
          || !preparedRootDecisionReuse.scope.trim()) {
        const error = new Error('R173 prepared-root reuse receipt does not match the requested bounded reuse mode');
        error.code = 'R824_PREPARED_ROOT_REUSE_REPORT_INVALID';
        error.preparedRootDecisionReuse = preparedRootDecisionReuse ?? null;
        error.expectedReuseCount = expectedPreparedRootReuseCount;
        error.expectedCandidateBranchCount = rootActions.length;
        throw error;
      }
      const orderedActionKeys = rootActions.map(action => R173.counterfactualActionExecutionKey(action));
      const orderedKeyDigest = R173.hashJson(orderedActionKeys);
      const orderedContractIdentities = rootActions.map(action =>
        LiveHypothesis.candidateContractIdentity(action));
      if (JSON.stringify(orderedActionKeys) !== JSON.stringify(worldVerifiedCandidateKeys)
          || (perWorldCandidateSetMode && JSON.stringify(orderedContractIdentities)
            !== JSON.stringify(worldCandidateSet.contractIdentities))) {
        const error = new Error('world-policy root candidates do not match this world’s exact independently verified candidate set and action contracts');
        error.code = 'R824_ROOT_CANDIDATE_SET_MISMATCH';
        error.expectedCandidateKeySha256 = R173.hashJson(worldVerifiedCandidateKeys);
        error.actualCandidateKeySha256 = orderedKeyDigest;
        throw error;
      }
      if (!perWorldCandidateSetMode) {
        const expected = Array.from({
          length: candidateActionKeysByIndex.size
        }, (_, index) => candidateActionKeysByIndex.get(index));
        if (candidateActionKeysByIndex.size > 0
            && JSON.stringify(orderedActionKeys) !== JSON.stringify(expected)) {
          const error = new Error('state-world/policy changed the ordered controlled-actor candidate set');
          error.code = 'R824_ROOT_CANDIDATE_SET_MISMATCH';
          error.expectedCandidateKeySha256 = R173.hashJson(expected);
          error.actualCandidateKeySha256 = orderedKeyDigest;
          throw error;
        }
        if (candidateActionKeysByIndex.size === 0) {
          orderedActionKeys.forEach((actionKey, index) => candidateActionKeysByIndex.set(index, actionKey));
        }
      }
      candidateActionKeysByWorld.set(world.worldId, orderedActionKeys.slice());
      const rowsByIndex = new Map();
      if (!Array.isArray(decision.rankedActions)) {
        const error = new Error('R173 decision did not return its ordered ranked candidate rows');
        error.code = 'R824_ROOT_CANDIDATE_SET_MISMATCH';
        error.bindingField = 'rankedActions';
        throw error;
      }
      for (const row of decision.rankedActions) {
        if (!isRecord(row) || !Number.isSafeInteger(row.candidateIndex)
            || row.candidateIndex < 0 || row.candidateIndex >= rootActions.length
            || rowsByIndex.has(row.candidateIndex)) {
          const error = new Error('R173 decision has a malformed or duplicate root candidate index');
          error.code = 'R824_ROOT_CANDIDATE_SET_MISMATCH';
          error.bindingField = 'candidateIndex';
          throw error;
        }
        rowsByIndex.set(row.candidateIndex, row);
      }
      if (rowsByIndex.size !== rootActions.length || !Array.isArray(result.traces)
          || result.traces.length !== rootActions.length) {
        const error = new Error('R173 decision did not produce one complete ordered branch for every root candidate');
        error.code = 'R824_ROOT_CANDIDATE_SET_MISMATCH';
        error.bindingField = 'rankedActions-or-traces';
        throw error;
      }
      const candidateOutcomes = [];
      const opponentResponseActionTracesByCandidate = [];
      const usedTraceIndexes = new Set();
      for (let index = 0; index < rootActions.length; index += 1) {
        const row = rowsByIndex.get(index);
        const expectedActionKey = worldVerifiedCandidateKeys[index];
        const rootActionBindingPresent = Object.prototype.hasOwnProperty.call(row, 'rootAction');
        const rootActionBindingValid = !rootActionBindingPresent
          || (isRecord(row.rootAction) && row.rootAction.actionKey === expectedActionKey);
        if (!isRecord(row) || row.actionKey !== expectedActionKey || !rootActionBindingValid) {
          const error = new Error(
            'R173 ranked candidate row does not identify the verified root action at index ' + String(index)
          );
          error.code = 'R824_ROOT_CANDIDATE_SET_MISMATCH';
          error.candidateIndex = index;
          error.bindingField = rootActionBindingValid ? 'actionKey' : 'rootAction.actionKey';
          throw error;
        }
        const traceIndex = row.traceIndex;
        if (!Number.isSafeInteger(traceIndex) || traceIndex !== index
            || traceIndex < 0 || traceIndex >= result.traces.length
            || usedTraceIndexes.has(traceIndex)) {
          const error = new Error(
            'R173 ranked candidate row does not map to its unique original root trace at index ' + String(index)
          );
          error.code = 'R824_ROOT_CANDIDATE_SET_MISMATCH';
          error.candidateIndex = index;
          error.bindingField = 'traceIndex';
          throw error;
        }
        usedTraceIndexes.add(traceIndex);
        const trace = result.traces[traceIndex];
        if (! trace || ! Array.isArray(trace.events) || ! Array.isArray(trace.finalState) || row.outcomeKnown !== true || !['ally',
        'enemy',
        'draw'].includes(row.winnerSide) || ! Number.isSafeInteger(row.actionCount) || row.actionCount < 1 || row.actionCount > horizonPlies || ! Number.isFinite(row.terminalUtility) || row.terminalUtility < 0 || row.terminalUtility > 1) {
          const error = new Error('R173 candidate branch did not reach a known terminal outcome within the declared horizon');
          error.code = 'R824_CANDIDATE_OUTCOME_INCOMPLETE';
          throw error;
        }
        // These large immutable branch structures feed both the issued receipt
        // and the candidate outcome. Hash each exact object once per branch.
        const traceDigests = {
          trajectorySha256: R173.hashJson(trace.events),
          terminalStateSha256: R173.hashJson(trace.finalState)
        };
        const terminalOutcome = deriveCandidateTerminalOutcome({
          decisionPoint: point,
          rankedRow: row,
          trace,
          terminalStateSha256: traceDigests.terminalStateSha256
        });
        const continuationResult = createCandidateContinuationReceipt({
          world,
          policy: descriptor,
          decisionPoint: cellPoint,
          rootAction: rootActions[index],
          verifiedRootAction: worldVerifiedRootActions[index],
          ...(perWorldCandidateSetMode ? {
            rootCandidateSetProvenance: {
              binding: worldCandidateSet.binding,
              candidateOrigin: worldCandidateSet.candidateOrigins[index]
            }
          } : {}),
          candidateIndex: index,
          rankedRow: row,
          trace,
          traceDigests,
          terminalOutcome,
          legalActionsProvider,
          simulatorIdentity,
          rolloutConfiguration,
          rolloutConfigurationSha256,
          utilityEvaluatorIdentity
        });
        if (continuationResult.receipt) {
          issuedContinuationReceiptCount += 1;
        } else {
          unavailableContinuationReceiptCount += 1;
          missingContinuationReceiptKeys.push(JSON.stringify([
            world.worldId, descriptor.id, descriptor.version, descriptor.configSha256,
            'candidate:' + index, continuationResult.unavailableReason
          ]));
        }
        opponentResponseActionTracesByCandidate.push({
          candidateHandle: 'candidate:' + String(index),
          sourceTrajectorySha256: traceDigests.trajectorySha256,
          ...projectOpponentResponseActionTrace(trace, point.side)
        });
        candidateOutcomes.push({
          candidateHandle: `candidate:${index}`,
          utility: row.terminalUtility,
          complete: true,
          completedPlies: row.actionCount,
          terminal: true,
          finalStateSha256: traceDigests.terminalStateSha256,
          trajectorySha256: traceDigests.trajectorySha256,
          terminalOutcome,
          continuationReceipt: continuationResult.receipt,
          continuationReceiptStatus: continuationResult.receipt ? 'issued' : 'unavailable',
          continuationReceiptUnavailableReason: continuationResult.unavailableReason,
          ...(perWorldCandidateSetMode ? {
            candidateExecutionKey: worldCandidateSet.candidateOrigins[index].executionKey,
            candidateContractIdentity: worldCandidateSet.candidateOrigins[index].contractIdentity,
            candidateOrigin: worldCandidateSet.candidateOrigins[index].candidateOrigin,
            candidateDerivedFromHypothesis: worldCandidateSet.candidateOrigins[index].candidateDerivedFromHypothesis,
            candidateSetBindingSha256: worldCandidateSet.binding.bindingSha256,
            hypothesisEvidenceClasses: worldCandidateSet.candidateOrigins[index].hypothesisEvidenceClasses
          } : {})
        });
      }
      const cell = {
        worldId: world.worldId,
        worldStateSha256: world.worldStateSha256,
        ...(perWorldCandidateSetMode ? {
          decisionPointIdentity: clone(cellPoint),
          rootCandidateSetBindingSha256: worldCandidateSet.binding.bindingSha256,
          rootCandidateSetSha256: worldCandidateSet.candidateSetSha256,
          rootCandidateCount: worldCandidateSet.candidateCount
        } : {}),
        knownnessSha256: world.provenance.knownnessSha256,
        evidenceClass: world.evidenceClass,
        evidenceRef: world.evidenceRef,
        evidenceSha256: world.evidenceSha256,
        beliefProviderIdentity: clone(belief),
        decisionCursor: clone(point.decisionCursor),
        opponentPolicyIdentity: {
          id: descriptor.id,
          version: descriptor.version,
          configSha256: descriptor.configSha256
        },
        simulatorIdentity: clone(simulatorIdentity),
        utilityEvaluatorIdentity: clone(utilityEvaluatorIdentity),
        horizonPlies,
        candidateOutcomes
      };
      // Keep the diagnostic projection outside the strict R558 evaluation envelope.
      CELL_RESPONSE_ACTION_TRACE_CACHE.set(cell, opponentResponseActionTracesByCandidate);
      const policyDecisionTraceSnapshot = policyDecisionTrace ? deepFreeze({
        schema: POLICY_DECISION_TRACE_SCHEMA,
        evidenceClass: 'simulator_assumption',
        traceBasis: 'R173_actor_observable_selector_input_during_actual_simulation_phase',
        maxRowsPerCell: MAX_POLICY_DECISION_TRACE_ROWS_PER_CELL,
        complete: policyDecisionTrace.omittedDecisionCount === 0,
        decisionCount: policyDecisionTrace.decisions.length,
        omittedDecisionCount: policyDecisionTrace.omittedDecisionCount,
        decisions: policyDecisionTrace.decisions
      }) : null;
      if (policyDecisionTraceSnapshot) {
        CELL_POLICY_DECISION_TRACE_CACHE.set(cell, policyDecisionTraceSnapshot);
      }
      validateWorldCellCandidateRows(cell, cellCandidateCount);
      let cellCacheStatus = 'disabled';
      if (enableCellResultCache) {
        const cacheWrite = cacheCellResult(
          cellResultCacheKey, cell, cellResultCacheMaxEntries, cellResultCacheMaxBytes
        );
        cellCacheEvictions += cacheWrite.evictions;
        if (cacheWrite.stored) {
          cellCacheStores += 1;
          cellCacheStatus = 'stored';
        } else {
          if (cacheWrite.oversized) cellCacheOversizedSkips += 1;
          cellCacheStatus = 'not_stored';
        }
      }
      worldCells.push(enableCellResultCache ? deepFreeze(cell) : cell);
      totalCandidateOutcomes += candidateOutcomes.length;
      const durationMs = Date.now() - cellStartedAt;
      attemptedCellLatenciesMs.push(durationMs);
      completedCellLatenciesMs.push(durationMs);
      diagnostics.push({
        cellKey: key,
        worldId: cell.worldId,
        opponentPolicyIdentity: clone(cell.opponentPolicyIdentity),
        status: 'complete',
        candidateCount: candidateOutcomes.length,
        opponentResponseActionTracesByCandidate,
        ...(policyDecisionTraceSnapshot ? { opponentPolicyDecisionTrace: policyDecisionTraceSnapshot } : {}),
        durationMs,
        preparedRootDecisionReuse: clone(preparedRootDecisionReuse),
        ...(enableCellResultCache ? { cacheStatus: cellCacheStatus } : {})
      });
    } catch (error) {
      if (error?.code === 'STRATEGIC_R824_CALLER_INTRINSICS_CHANGED'
          || error?.code === 'R824_POLICY_SELECTION_RESULT_INVALID'
          || error?.code === 'R824_CALLER_CALLBACK_FAILED'
          || error?.code === 'R824_ROOT_CANDIDATE_SET_MISMATCH'
          || error?.code === 'R824_PREPARED_ROOT_REUSE_REPORT_INVALID'
          || error?.code === 'R824_ROOT_CANDIDATE_SET_DUPLICATE'
          || error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH'
          || error?.code === 'R824_ROOT_ACTOR_MISMATCH'
          || error?.code === 'R824_ROOT_ACTOR_SIDE_MISMATCH'
          || error?.code === 'R824_CONTROLLED_SIDE_STATE_MISMATCH'
          || error?.code === 'R824_POLICY_IDENTITY_MISMATCH') throw error;
      const durationMs = Date.now() - cellStartedAt;
      attemptedCellLatenciesMs.push(durationMs);
      const integrityField = safeCellErrorField(error, 'integrityField');
      const actionSkill = safeCellErrorField(error, 'actionSkill');
      const actionPhase = safeCellErrorField(error, 'actionPhase');
      const actorSide = safeCellErrorField(error, 'actorSide');
      const actorClass = safeCellErrorField(error, 'actorClass');
      const actorIndex = safeCellErrorIndex(error, 'actorIndex');
      const targetIndex = safeCellErrorIndex(error, 'targetIndex');
      diagnostics.push({
        cellKey: key,
        status: 'omitted',
        durationMs,
        errorCode: error?.code || 'R824_CELL_FAILED',
        errorMessage: typeof error?.message === 'string' ? error.message.slice(0, 200) : 'unknown cell failure',
        ...(integrityField ? { errorField: integrityField } : {}),
        ...(actionSkill ? { actionSkill } : {}),
        ...(actionPhase ? { actionPhase } : {}),
        ...(actorSide ? { actorSide } : {}),
        ...(actorClass ? { actorClass } : {}),
        ...(actorIndex !== null ? { actorIndex } : {}),
        ...(targetIndex !== null ? { targetIndex } : {})
      });
    }
  }
  // A page may intentionally cover only part of the grid. The complete
  // schedule and explicit nextCursor make that partial coverage resumable.
  const failedCellKeys = diagnostics.filter(row => row.status === 'omitted')
    .map(row => row.cellKey);
  const budgetDeferredCellKeys = branchBudgetDeferredPairs.map(pair =>
    schedulePairKey(pair, normalizedWorlds, normalizedPolicies)
  );
  // Keep this queue ordered: unattempted/deferred work stays ahead of
  // attempted failures, which rotate to the tail and cannot monopolize retries.
  // Branch-budget deferrals were not executed. Put them back at the queue
  // head, ahead of older failures, while preserving their selected-pair order.
  const pendingQueueKeys = budgetDeferredCellKeys.slice();
  const queuedPendingKeys = new Set(pendingQueueKeys);
  for (let index = 0; index < remainingPendingKeys.length; index += 1) {
    const key = remainingPendingKeys[index];
    if (!queuedPendingKeys.has(key)) {
      queuedPendingKeys.add(key);
      pendingQueueKeys.push(key);
    }
  }
  for (let index = 0; index < failedCellKeys.length; index += 1) {
    const key = failedCellKeys[index];
    if (!queuedPendingKeys.has(key)) {
      queuedPendingKeys.add(key);
      pendingQueueKeys.push(key);
    }
  }
  const nextCursor = nextIndex < schedulePairs.length || pendingQueueKeys.length > 0
    ? createScheduleCursor(scheduleSha256, nextIndex, pendingQueueKeys)
    : null;
  const completedKeys = new Set(worldCells.map(cell => cellKey(cell.worldId,
  cell.opponentPolicyIdentity)));
  const missingCellKeys = [];
  for (const world of normalizedWorlds) {
    for (const policy of normalizedPolicies) {
      const key = cellKey(world.worldId,
      policy);
      if (! completedKeys.has(key))missingCellKeys.push(key);
    }
  }
  missingCellKeys.sort();
  const elapsedMs = Date.now() - startedAt;
  // Include every attempted cell in the headline distribution; keep completion
  // and omission subsets visible so failed work cannot disappear from the profile.
  const sortedAttemptedLatencies = attemptedCellLatenciesMs.slice().sort((a,
  b) => a - b);
  const sortedCompletedLatencies = completedCellLatenciesMs.slice().sort((a,
  b) => a - b);
  const sortedOmittedLatencies = diagnostics.filter(row => row.status === 'omitted')
    .map(row => row.durationMs).sort((a, b) => a - b);
  const runtimeAfter = safeRuntimeSnapshot();
  missingContinuationReceiptKeys.sort();
  const candidateCountForPair = pair => perWorldCandidateSetMode
    ? perWorldCandidateSets.worlds[pair.worldIndex].candidateCount : point.candidateCount;
  const expectedReceiptCount = schedulePairs.reduce((total, pair) =>
    total + candidateCountForPair(pair), 0);
  const scheduledReceiptCount = selectedPairs.reduce((total, pair) =>
    total + candidateCountForPair(pair), 0);
  const completedCellReceiptCount = worldCells.reduce((total, cell) =>
    total + cell.candidateOutcomes.length, 0);
  const omittedCellReceiptCount = diagnostics.filter(row => row.status === 'omitted')
    .reduce((total, row) => {
      const pair = executionPairs.find(item =>
        schedulePairKey(item, normalizedWorlds, normalizedPolicies) === row.cellKey);
      return total + (pair ? candidateCountForPair(pair) : 0);
    }, 0);
  const continuationReceiptCoverage = {
    expectedReceiptCount,
    scheduledReceiptCount,
    completedCellReceiptCount,
    issuedReceiptCount: issuedContinuationReceiptCount,
    unavailableReceiptCount: unavailableContinuationReceiptCount,
    omittedCellReceiptCount,
    notScheduledReceiptCount: expectedReceiptCount - scheduledReceiptCount,
    missingReceiptKeys: missingContinuationReceiptKeys,
    complete: issuedContinuationReceiptCount === expectedReceiptCount
  };
  const scheduleDiagnostics = {
    schema: SCHEDULE_CURSOR_SCHEMA,
    scheduleSha256,
    startIndex: cursorState.nextIndex,
    nextIndex,
    expectedCellCount,
    scheduledCellCount: selectedPairs.length,
    attemptedCellCount: diagnostics.length,
    retryCellCount: retryPairs.length,
    newCellCount: newPairs.length,
    branchBudgetLimit: maxTotalBranches,
    branchBudgetUsed: usedTotalBranches,
    branchBudgetDeferredCellCount: branchBudgetDeferredPairs.length,
    pendingCellKeys: pendingQueueKeys,
    nextCursor,
    exhausted: nextCursor === null
  };
  const performance = {
    schedule: scheduleDiagnostics,
    workload: {
      stateWorldCount: normalizedWorlds.length,
      opponentPolicyCount: normalizedPolicies.length,
      expectedCellCount,
      scheduledCellCount: selectedPairs.length,
      remainingUnvisitedCellCount: schedulePairs.length - nextIndex,
      completedCellCount: worldCells.length,
      branchBudgetLimit: maxTotalBranches,
      branchBudgetUsed: usedTotalBranches,
      branchBudgetDeferredCellCount: branchBudgetDeferredPairs.length,
      omittedCellCount: diagnostics.filter(row => row.status === 'omitted').length,
      candidateCount: perWorldCandidateSetMode ? null : (candidateActionKeysByIndex.size || null),
      candidateCountByWorld: Object.fromEntries(normalizedWorlds.map(world => [
        world.worldId,
        perWorldCandidateSetMode
          ? perWorldCandidateSets.byWorldId.get(world.worldId).candidateCount
          : (candidateActionKeysByWorld.get(world.worldId)?.length || point.candidateCount)
      ])),
      candidateSetCountsVary: perWorldCandidateSetMode
        && new Set(perWorldCandidateSets.worlds.map(row => row.candidateCount)).size > 1,
      candidateOutcomeCount: totalCandidateOutcomes,
      continuationReceiptCount: issuedContinuationReceiptCount,
      continuationReceiptUnavailableCount: unavailableContinuationReceiptCount,
      continuationReceiptUnavailableReasonCounts: continuationReceiptUnavailableReasonCounts(worldCells),
      horizonPlies
    },
    latencyMs: {
      total: elapsedMs,
      attemptedSampleCount: sortedAttemptedLatencies.length,
      completedSampleCount: sortedCompletedLatencies.length,
      omittedSampleCount: sortedOmittedLatencies.length,
      p50: percentile(sortedAttemptedLatencies, 0.50),
      p95: percentile(sortedAttemptedLatencies, 0.95),
      p99: percentile(sortedAttemptedLatencies, 0.99),
      completedP50: percentile(sortedCompletedLatencies, 0.50),
      completedP95: percentile(sortedCompletedLatencies, 0.95),
      completedP99: percentile(sortedCompletedLatencies, 0.99),
      omittedP50: percentile(sortedOmittedLatencies, 0.50),
      omittedP95: percentile(sortedOmittedLatencies, 0.95),
      omittedP99: percentile(sortedOmittedLatencies, 0.99)
    },
    throughput: {
      cellsPerSecond: elapsedMs > 0 ? worldCells.length * 1000 / elapsedMs: null,
      candidateOutcomesPerSecond: elapsedMs > 0 ? totalCandidateOutcomes * 1000 / elapsedMs: null
    },

    resources: runtimeDelta(runtimeBefore,
    runtimeAfter)
  };
  if (enableCellResultCache) {
    performance.workload.cachedCellCount = cellCacheHits;
    performance.workload.computedCellCount = cellComputations;
    performance.throughput.computedCellsPerSecond = elapsedMs > 0
      ? cellComputations * 1000 / elapsedMs : null;
    performance.cellResultCache = {
      schema: CELL_RESULT_CACHE_SCHEMA,
      enabled: true,
      hits: cellCacheHits,
      misses: cellCacheMisses,
      stored: cellCacheStores,
      oversizedSkips: cellCacheOversizedSkips,
      evictions: cellCacheEvictions,
      entryCount: CELL_RESULT_CACHE.size,
      estimatedBytes: CELL_RESULT_CACHE_BYTES,
      maxEntries: cellResultCacheMaxEntries,
      maxBytes: cellResultCacheMaxBytes,
      hitRate: cellCacheHits + cellCacheMisses > 0
        ? cellCacheHits / (cellCacheHits + cellCacheMisses) : null
    };
  }
  const candidateUnion = perWorldCandidateSetMode
    ? buildPerWorldCandidateUnion(normalizedWorlds, perWorldCandidateSets) : null;
  const pairedOpponentPolicyDecisionComparisons = captureOpponentPolicyDecisionTrace
    ? buildPairedOpponentPolicyDecisionComparisons({
      worldCells, worlds: normalizedWorlds, policies: normalizedPolicies
    }) : null;
  const evaluation = {
    schema: perWorldCandidateSetMode ? PER_WORLD_EVALUATION_SCHEMA : EVALUATION_SCHEMA,
    decisionPoint: point,
    worldInventory: inventory,
    coverage: {
      expectedCellCount,
      completedCellCount: worldCells.length,
      missingCellKeys,
      gridComplete: missingCellKeys.length === 0
    },
    continuationReceiptCoverage,
    worldCells,
    ...(perWorldCandidateSetMode ? {
      candidateSetCoverage: {
        schema: 'veyra.r824.per_world_candidate_set_coverage.v1',
        baselineWorldId: perWorldCandidateSets.baselineWorldId,
        worldSets: perWorldCandidateSets.worlds.map(row => ({
          worldId: row.worldId,
          candidateSetSha256: row.candidateSetSha256,
          candidateCount: row.candidateCount,
          bindingSha256: row.binding.bindingSha256,
          binding: row.binding,
          hypothesisTrace: row.hypothesisTrace,
          hypothesisTraceSha256: row.hypothesisTraceSha256,
          generatedCandidateCount: row.candidateOrigins.filter(item =>
            item.candidateOrigin === 'hypothesis_generated_candidate').length,
          modifiedCandidateCount: row.candidateOrigins.filter(item =>
            item.candidateOrigin === 'hypothesis_modified_candidate').length
        })),
        candidateUnionSha256: R173.hashJson(candidateUnion),
        candidateUnionCount: candidateUnion.length
      },
      candidateUnion
    } : {})
  };
  return {
    evaluation,
    diagnostics: {
      simulatorIdentity,
      rolloutConfiguration,
      rolloutConfigurationSha256,
      utilityEvaluatorIdentity,
      legalActionProviderIdentity: legalProvider,
      beliefProviderIdentity: belief,
      worldProvenance: normalizedWorlds.map(world => clone(world.provenance)),
      performance,
      ...(captureOpponentPolicyDecisionTrace ? {
        pairedOpponentPolicyDecisionComparisons
      } : {}),
      cells: diagnostics
    }
  };
}
module.exports = Object.freeze({
  EVALUATION_SCHEMA,
  PER_WORLD_EVALUATION_SCHEMA,
  SCHEDULE_CURSOR_SCHEMA,
  DECISION_POINT_SCHEMA,
  createR380SupportTriagePolicyDescriptor,
  createR390NominalBaseHealValuePolicyDescriptor,
  createR391AppliedHealValuePolicyDescriptor,
  createR394ReviveResourceFractionPolicyDescriptor,
  R394_REVIVE_RESOURCE_FRACTION_POLICY_VERSION,
  createR381TokenConservationPolicyDescriptor,
  createR382StunFocusPolicyDescriptor,
  createR383StunAvoidancePolicyDescriptor,
  createR384PoisonSynergyPolicyDescriptor,
  createR386ShieldSynergyPolicyDescriptor,
  createR388MaxHpRiderValuePolicyDescriptor,
  R388_MAX_HP_RIDER_VALUE_POLICY_VERSION,
  createR387FinalSentencePoisonedLifestealPolicyDescriptor,
  R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION,
  createR395CompoundTargetValuePolicyDescriptor,
  R395_COMPOUND_TARGET_VALUE_POLICY_VERSION,
  ROOT_CANDIDATE_SET_BINDING_SCHEMA,
  CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA,
  runOpponentPolicyEnsembleWithCandidateSetBinding,
  validateCandidateSetBindingEnvelope,
  createR376OpponentPolicyDescriptor,
  createR378ObservedGameAiPolicyDescriptors,
  createR377OpponentPolicyDescriptor,
  runOpponentPolicyEnsemble,
  CONTINUATION_RECEIPT_SCHEMA,
  CONTINUATION_TERMINAL_OUTCOME_SCHEMA,
  isSimulatorCreatedContinuationReceipt,
  validateSimulatorCreatedContinuationReceipt
});
