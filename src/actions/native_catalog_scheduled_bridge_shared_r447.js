
'use strict';

const { sha256Hex } = __require("src/core/sha256.js");
const AVAILABILITY_GATES = Object.freeze([
  'cooldown', 'charges', 'ultimateReadiness', 'resourceReadiness',
  'statusRestrictions', 'modeRestrictions', 'skillSpecificRestrictions'
]);

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sha256(value) {
  return sha256Hex(String(value));
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (!isRecord(value)) return JSON.stringify(value);
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
}

function evidenceText(value, label) {
  if (typeof value === 'string' && value.trim()) return value;
  if (value !== undefined && value !== null) return `${label}: ${stableJson(value)}`;
  return `${label}: explicitly absent in native provider output`;
}

function unique(values, label) {
  if (!Array.isArray(values) || values.some(value => typeof value !== 'string' || !value.trim())
      || new Set(values).size !== values.length) {
    throw new TypeError(`${label} must be a duplicate-free string array`);
  }
  return values;
}

function sameSet(a, b) {
  return Array.isArray(a) && Array.isArray(b)
    && [...a].map(String).sort().join('\u0000') === [...b].map(String).sort().join('\u0000');
}

function targetCoverageFromDisposition(disposition, label) {
  const coverage = disposition?.targetCoverage;
  if (!isRecord(coverage) || !Array.isArray(coverage.evaluatedUnitIds)
      || !Array.isArray(coverage.eligibleUnitIds) || !Array.isArray(coverage.excludedUnits)) {
    throw new Error(`${label} lacks complete native target coverage metadata`);
  }
  return {
    evaluatedUnitIds: coverage.evaluatedUnitIds.map(String),
    eligibleUnitIds: coverage.eligibleUnitIds.map(String),
    excludedUnits: coverage.excludedUnits.map(row => ({
      unitId: String(row.unitId), reason: String(row.reason), evidence: evidenceText(row.evidence, `${label} exclusion`)
    }))
  };
}

function validateClientCandidateIntersection(metadata, nativeActions, actorId) {
  const row = metadata?.clientCandidateIntersection;
  if (row == null) return null;
  const integerFields = ['candidateCount', 'enabledCandidateCount', 'nativeActionCount', 'retainedActionCount', 'removedActionCount'];
  if (!isRecord(row) || row.schema !== 'veyra.runtime_skill_roster_binding.r350.v1'
      || row.source !== 'same-response server pvp_battle_state.php me.skills plus complete teams roster'
      || row.direction !== 'rule_derived_roster_validation' || row.runtimeSkillInventoryAuthenticated !== true
      || row.actionAcceptanceAuthority !== 'pvp_battle_action.php data.ok===true plus data.match'
      || String(row.currentTurnKey ?? '') !== String(actorId)
      || integerFields.some(field => !Number.isSafeInteger(row[field]) || row[field] < 0)
      || row.enabledCandidateCount > row.candidateCount
      || row.retainedActionCount !== nativeActions.length
      || row.nativeActionCount < row.retainedActionCount
      || row.removedActionCount !== row.nativeActionCount - row.retainedActionCount) {
    const error = new Error('R350 runtime-skill/roster binding metadata is malformed or stale');
    error.code = 'R383_CLIENT_CANDIDATE_INTERSECTION_INVALID';
    throw error;
  }
  return row;
}

function actionsCountForSkill(actions, skillName) {
  return actions.filter(action => String(action?.skill?.name ?? '') === String(skillName)).length;
}

function emittedTargetIdsForSkill(actions, skillName, actorId) {
  const ids = actions.filter(action => String(action?.skill?.name ?? '') === String(skillName))
    .map(action => action.targetId != null ? String(action.targetId)
      : Array.isArray(action.targetIds) && action.targetIds.length === 1 ? String(action.targetIds[0])
        : String(actorId));
  return [...new Set(ids)].sort();
}

function isR350SubtractivePartial(disposition, intersection, emittedCount, emittedTargetIds) {
  return Boolean(intersection)
    && disposition?.status === 'partial_candidates'
    && disposition.reasonCode === 'runtime_skill_roster_binding_pruned_native_candidates'
    && Array.isArray(disposition.clientCandidateFilter)
    && disposition.clientCandidateFilter.length > 0
    && Number(disposition.legalActionCount) === emittedCount
    && isRecord(disposition.targetCoverage)
    && Array.isArray(disposition.targetCoverage.eligibleUnitIds)
    && sameSet(disposition.targetCoverage.eligibleUnitIds.map(String), emittedTargetIds);
}

function isIsolatedUnknownDisposition(disposition, emittedCount) {
  if (emittedCount !== 0 || disposition?.status !== 'unresolved'
      || disposition.reasonCode !== 'unknown_availability_gate'
      || !Array.isArray(disposition.unresolvedGates) || disposition.unresolvedGates.length === 0
      || new Set(disposition.unresolvedGates).size !== disposition.unresolvedGates.length
      || disposition.unresolvedGates.some(name => !AVAILABILITY_GATES.includes(name))
      || !isRecord(disposition.evidence) || !isRecord(disposition.evidence.gates)) return false;
  return disposition.unresolvedGates.every(name => {
    const gate = disposition.evidence.gates[name];
    return isRecord(gate) && gate.status === 'unknown'
      && typeof gate.evidence === 'string' && gate.evidence.trim()
      && typeof gate.reason === 'string' && gate.reason.trim();
  });
}

function isIsolatedActionEnvelopeDisposition(disposition, emittedCount, roster) {
  if (emittedCount !== 0 || disposition?.status !== 'unresolved'
      || disposition.reasonCode !== 'action_envelope_input_unknown'
      || typeof disposition.skillName !== 'string' || !disposition.skillName.trim()
      || !['atk', 'heal', 'revive', 'support'].includes(disposition.kind)
      || disposition.legalActionCount !== 0
      || !Array.isArray(disposition.unresolvedInputs) || disposition.unresolvedInputs.length === 0
      || new Set(disposition.unresolvedInputs).size !== disposition.unresolvedInputs.length
      || disposition.unresolvedInputs.some(value => typeof value !== 'string' || !value.trim())
      || !Number.isSafeInteger(disposition.targetCandidateCount) || disposition.targetCandidateCount < 1
      || !Array.isArray(disposition.envelopeRejections) || !disposition.envelopeRejections.length
      || !isRecord(disposition.targetCoverage) || !isRecord(disposition.evidence)
      || typeof disposition.reason !== 'string' || !disposition.reason.trim()) return false;

  const coverage = disposition.targetCoverage;
  if (!Array.isArray(coverage.evaluatedUnitIds) || !Array.isArray(coverage.eligibleUnitIds)
      || !Array.isArray(coverage.excludedUnits)) return false;
  const rosterIds = roster.map(unit => String(unit.id)).sort();
  const evaluated = coverage.evaluatedUnitIds.map(String).sort();
  const eligible = coverage.eligibleUnitIds.map(String);
  const excludedIds = coverage.excludedUnits.map(row => String(row?.unitId ?? '')).sort();
  if (evaluated.join('|') !== rosterIds.join('|')
      || [...eligible, ...excludedIds].sort().join('|') !== rosterIds.join('|')
      || new Set(eligible).size !== eligible.length || new Set(excludedIds).size !== excludedIds.length
      || coverage.excludedUnits.some(row => !isRecord(row) || !String(row.reason || '').trim() || !String(row.evidence || '').trim())) return false;

  const unresolvedRows = disposition.envelopeRejections.filter(row =>
    row?.reasonCode === 'action_envelope_input_unknown' || row?.reasonCode === 'heal_multiplier_incomplete');
  if (!unresolvedRows.length) return false;
  const inputUnion = new Set();
  const eligibleSet = new Set(eligible);
  for (const row of unresolvedRows) {
    if (!isRecord(row) || !Array.isArray(row.unresolvedInputs) || row.unresolvedInputs.length === 0
        || new Set(row.unresolvedInputs).size !== row.unresolvedInputs.length
        || row.unresolvedInputs.some(value => typeof value !== 'string' || !value.trim())
        || typeof row.evidence !== 'string' || !row.evidence.trim()) return false;
    if (row.reasonCode === 'heal_multiplier_incomplete'
        && (disposition.skillName !== 'Heal' || row.unresolvedInputs.some(value =>
          !['healMultiplier', 'healMultiplierComplete', 'healMultiplierStage'].includes(value)))) return false;
    if (row.targetId != null && !eligibleSet.has(String(row.targetId))) return false;
    if (Array.isArray(row.targetIds) && row.targetIds.some(id => !eligibleSet.has(String(id)))) return false;
    for (const value of row.unresolvedInputs) inputUnion.add(value);
  }
  if ([...inputUnion].sort().join('|') !== disposition.unresolvedInputs.slice().sort().join('|')) return false;
  return disposition.skillName !== 'Heal' || disposition.targetCandidateCount === eligible.length;
}

function isIsolatedReviveShieldDisposition(disposition, emittedCount, roster, actor) {
  if (emittedCount !== 0 || disposition?.status !== 'unresolved'
      || disposition.reasonCode !== 'revive_target_shield_state_unknown'
      || disposition.skillName !== 'Revive' || disposition.kind !== 'revive'
      || disposition.legalActionCount !== 0
      || !Number.isSafeInteger(disposition.targetCandidateCount) || disposition.targetCandidateCount < 1
      || !Array.isArray(disposition.unresolvedTargetIds) || disposition.unresolvedTargetIds.length === 0
      || new Set(disposition.unresolvedTargetIds).size !== disposition.unresolvedTargetIds.length
      || !Array.isArray(disposition.shieldRejections) || !disposition.shieldRejections.length
      || !isRecord(disposition.targetCoverage) || !isRecord(disposition.evidence)
      || typeof disposition.reason !== 'string' || !disposition.reason.trim()) return false;

  const coverage = disposition.targetCoverage;
  if (!Array.isArray(coverage.evaluatedUnitIds) || !Array.isArray(coverage.eligibleUnitIds)
      || !Array.isArray(coverage.excludedUnits)
      || disposition.targetCandidateCount !== coverage.eligibleUnitIds.length) return false;
  const rosterIds = roster.map(unit => String(unit.id)).sort();
  const evaluated = coverage.evaluatedUnitIds.map(String).sort();
  const eligible = coverage.eligibleUnitIds.map(String);
  const excludedIds = coverage.excludedUnits.map(row => String(row?.unitId ?? '')).sort();
  if (evaluated.join('|') !== rosterIds.join('|')
      || [...eligible, ...excludedIds].sort().join('|') !== rosterIds.join('|')
      || new Set(eligible).size !== eligible.length || new Set(excludedIds).size !== excludedIds.length
      || coverage.excludedUnits.some(row => !isRecord(row) || !String(row.reason || '').trim() || !String(row.evidence || '').trim())) return false;

  const eligibleSet = new Set(eligible);
  const eligibleRows = eligible.map(id => roster.find(unit => String(unit.id) === id));
  if (eligibleRows.some(unit => !unit || unit.slotVacant === true
      || String(unit.side) !== String(actor.side) || unit.alive !== false || Number(unit.hp) !== 0)) return false;

  const expectedUnresolved = eligibleRows.filter(unit => Number(unit.shield) > 0 || Number(unit.reviveShieldAmount) > 0)
    .map(unit => String(unit.id)).sort();
  const unresolved = disposition.unresolvedTargetIds.map(String).sort();
  if (!expectedUnresolved.length || unresolved.join('|') !== expectedUnresolved.join('|')) return false;
  const rejectionMap = new Map();
  for (const row of disposition.shieldRejections) {
    if (!isRecord(row) || row.targetId == null || rejectionMap.has(String(row.targetId))
        || row.reasonCode !== 'revive_target_existing_shield_unresolved'
        || typeof row.evidence !== 'string' || !row.evidence.trim()) return false;
    const id = String(row.targetId);
    const target = eligibleRows.find(unit => String(unit.id) === id);
    if (!target || !eligibleSet.has(id)
        || row.shield !== Number(target.shield)
        || row.reviveShieldAmount !== Number(target.reviveShieldAmount || 0)
        || !(Number(row.shield) > 0 || Number(row.reviveShieldAmount) > 0)) return false;
    rejectionMap.set(id, row);
  }
  return [...rejectionMap.keys()].sort().join('|') === unresolved.join('|');
}

function createCurrentViewerNativeCatalogScheduledActionProviderShared({
  automator,
  currentViewerProviderOptions,
  runner,
  providerId,
  configSha256,
  evidenceScope = 'current_viewer_native_catalog_scheduler_bridge',
  createNativeCatalogScheduledActionProvider
} = {}) {
  if (typeof createNativeCatalogScheduledActionProvider !== 'function') {
    throw new TypeError('createNativeCatalogScheduledActionProvider must be a function');
  }
  if (!automator || typeof automator.createVeyraCurrentViewerRuntimeStateNativeLegalActionProvider !== 'function') {
    throw new TypeError('automator must expose the R345/R350 current-viewer runtime-state native provider');
  }
  if (!isRecord(currentViewerProviderOptions)) {
    throw new TypeError('currentViewerProviderOptions must contain the evidence-bearing seven-gate, target, and envelope providers');
  }
  if (typeof automator.normalizeGameClientBattleState !== 'function') {
    throw new TypeError('automator must expose the R244 same-response current-viewer state normalizer');
  }
  const nativeProvider = automator.createVeyraCurrentViewerRuntimeStateNativeLegalActionProvider(currentViewerProviderOptions);
  const scheduled = createNativeCatalogScheduledActionProvider({
    nativeLegalActionProvider: nativeProvider,
    runner,
    providerId,
    configSha256,
    evidenceScope,
    requireDecisionBoundInventory: true
  });
  const baseDescribe = scheduled.describe;
  const currentViewerScheduled = function currentViewerNativeCatalogScheduledActionProvider(roster, actorId, context = {}) {
    if (!Array.isArray(roster)) throw new TypeError('roster must be an array');
    const normalized = automator.normalizeGameClientBattleState(context.gameClientState, {
      myBattleSide: context.gameClientBattleSide,
      pageUserId: context.gameClientPageUserId,
      allyLayout: context.gameClientAllyLayout,
      enemyLayout: context.gameClientEnemyLayout,
      isSoloBattle: context.gameClientIsSoloBattle
    });
    const actorMatches = roster.filter(unit => String(unit?.id) === String(actorId));
    if (actorMatches.length !== 1 || String(actorId) !== String(normalized.turn.key)
        || String(context.gameClientActorId ?? '') !== String(actorId)
        || String(context.gameClientActorBattleKey ?? '') !== String(normalized.turn.key)) {
      const error = new Error('R383 current-viewer actor ID must equal the one roster actor and same-response turn.key');
      error.code = 'R383_CURRENT_VIEWER_ACTOR_BINDING_MISMATCH';
      throw error;
    }
    const viewerActor = normalized.teams[normalized.turn.side].find(unit => unit.key === normalized.turn.key);
    if (!viewerActor || !viewerActor.advancedClassName) {
      const error = new Error('R383 current-viewer actor requires an explicit same-response advanced_class_name for class-kit binding');
      error.code = 'R383_CURRENT_VIEWER_CLASS_IDENTITY_MISSING';
      throw error;
    }
    if (String(actorMatches[0].class) !== String(viewerActor.advancedClassName)) {
      const error = new Error('R383 native actor class conflicts with the same-response current-viewer advanced class');
      error.code = 'R383_CURRENT_VIEWER_CLASS_BINDING_MISMATCH';
      error.expectedClass = String(viewerActor.advancedClassName);
      error.actualClass = actorMatches[0].class == null ? null : String(actorMatches[0].class);
      throw error;
    }
    return scheduled(roster, actorId, context);
  };
  Object.defineProperties(currentViewerScheduled, {
    id: { value: scheduled.id, enumerable: true },
    configSha256: { value: scheduled.configSha256, enumerable: true },
    describe: { value: () => ({
      ...baseDescribe(),
      source: 'R345_R350_current_viewer_runtime_state_and_client_candidate_provider_plus_R383_native_catalog_scheduler_bridge',
      currentViewerOnly: true,
      currentViewerFields: ['same_response_me.skills', 'same_response_actor_hp_tokens_resource', 'advanced_class_name_identity', 'stunTurns', 'poisonTurns', 'oathShieldCooldown', 'client_enabled_skill_target_candidates'],
      clientCandidateAuthority: 'frontend_selectability_only_not_backend_legality',
      remainingAuthority: 'cooldown_charges_other_status_mode_skill_gates_target_predicate_and_action_envelope_require_explicit_evidence_bearing_providers'
    }), enumerable: true }
  });
  return currentViewerScheduled;
}

module.exports = Object.freeze({
  AVAILABILITY_GATES,
  isRecord,
  sha256,
  stableJson,
  evidenceText,
  unique,
  sameSet,
  targetCoverageFromDisposition,
  validateClientCandidateIntersection,
  actionsCountForSkill,
  emittedTargetIdsForSkill,
  isR350SubtractivePartial,
  isIsolatedUnknownDisposition,
  isIsolatedActionEnvelopeDisposition,
  isIsolatedReviveShieldDisposition,
  createCurrentViewerNativeCatalogScheduledActionProviderShared
});

