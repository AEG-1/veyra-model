'use strict';

const { createHash } = require('node:crypto');
const { VACANT_SLOT_PREFIX, vacantSlotId } = require('../src/core/roster_slots.js');

function stableOfflineSelfPlayValueR500(value) {
  if (Array.isArray(value)) return `[${value.map(stableOfflineSelfPlayValueR500).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key =>
      `${JSON.stringify(key)}:${stableOfflineSelfPlayValueR500(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
function hashOfflineSelfPlayValueR500(value) {
  return createHash('sha256')
    .update(stableOfflineSelfPlayValueR500(value), 'utf8').digest('hex');
}

/**
 * R550 joins the maintained R501/R511 candidate producer and R514
 * independent sibling audit to the R173 { complete, evidence, coverage,
 * actions } contract consumed by R273. It is a Stage-D orchestration adapter,
 * not a second rules provider or a claim of server-side legality.
 */

function fail(message, code = 'R550_CANDIDATE_BRIDGE_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}
function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}
function requireText(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(label + ' must be a nonempty string');
  return value.trim();
}
function requireStringIdentity(value, label, code = 'R550_ACTOR_IDENTITY_INVALID') {
  if (typeof value !== 'string' || !value.trim()) {
    fail(label + ' must be a nonempty string identity', code);
  }
  return value;
}
function requireDigest(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) fail(label + ' must be SHA-256');
  return value.toLowerCase();
}
function actionSkillName(action) {
  const value = typeof action?.skill === 'string' ? action.skill : action?.skill?.name;
  return typeof value === 'string' ? value : '';
}
function verifyReceiptDigest(value, field, label) {
  const expected = requireDigest(value?.[field], label + '.' + field);
  const payload = { ...value };
  delete payload[field];
  if (hashOfflineSelfPlayValueR500(payload) !== expected) fail(label + ' payload digest mismatch', 'R550_RECEIPT_DIGEST_MISMATCH');
  return expected;
}
function candidateTargetSignature(row, label) {
  if (!isRecord(row)) {
    fail(label + ' candidate row must be an object', 'R550_AUDIT_CANDIDATE_ROW_INVALID');
  }
  const targetId = row.targetId == null ? null : row.targetId;
  if (targetId !== null && (typeof targetId !== 'string' || !targetId.trim())) {
    fail(label + ' candidate targetId must be null/absent or a nonempty string',
      'R550_AUDIT_CANDIDATE_ROW_INVALID');
  }
  if (row.targetIds !== undefined && !Array.isArray(row.targetIds)) {
    fail(label + ' candidate targetIds must be an array when supplied',
      'R550_AUDIT_CANDIDATE_ROW_INVALID');
  }
  const targetIds = row.targetIds === undefined ? [] : row.targetIds;
  if (targetIds.some(id => typeof id !== 'string' || !id.trim())
      || new Set(targetIds).size !== targetIds.length) {
    fail(label + ' candidate targetIds must be nonempty strings and duplicate-free',
      'R550_AUDIT_CANDIDATE_ROW_INVALID');
  }
  const targetCount = row.targetCount == null ? null : row.targetCount;
  if (targetCount != null && (!Number.isSafeInteger(targetCount) || targetCount < 1)) {
    fail(label + ' candidate targetCount must be a positive safe integer', 'R550_AUDIT_CANDIDATE_ROW_INVALID');
  }
  const recipientSource = [
    row.targetMetadata?.aegisRecipientIds,
    row.riderOutcomes?.aegisProtection?.recipientIds,
    row.aegisRecipientIds,
    row.recipientIds
  ].find(value => value !== undefined);
  const aegisRecipientIds = recipientSource === undefined ? [] : recipientSource;
  if (!Array.isArray(aegisRecipientIds)
      || aegisRecipientIds.some(id => typeof id !== 'string' || !id.trim())
      || new Set(aegisRecipientIds).size !== aegisRecipientIds.length) {
    fail(label + ' candidate Aegis recipient IDs must be an array of nonempty strings and duplicate-free',
      'R550_AUDIT_CANDIDATE_ROW_INVALID');
  }
  return {
    targetId,
    targetIds: targetIds.slice().sort(),
    targetCount,
    aegisRecipientIds: aegisRecipientIds.slice().sort()
  };
}
function candidateTargetSignatureSet(rows, label) {
  if (!Array.isArray(rows)) {
    fail(label + ' candidates must be an array', 'R550_AUDIT_CANDIDATE_SET_INVALID');
  }
  const signatures = rows.map(row =>
    hashOfflineSelfPlayValueR500(candidateTargetSignature(row, label))).sort();
  if (new Set(signatures).size !== signatures.length) {
    fail(label + ' candidate identities contain duplicates', 'R550_AUDIT_CANDIDATE_SET_DUPLICATE');
  }
  return signatures;
}
function verifyIndependentSiblingCandidates(independent, receiptActions, skillName) {
  const expected = candidateTargetSignatureSet(independent.expected,
    'R514 expected ' + skillName);
  const actual = candidateTargetSignatureSet(independent.actual,
    'R514 actual ' + skillName);
  const source = candidateTargetSignatureSet(receiptActions,
    'R511 receipt ' + skillName);
  const same = (left, right) => left.length === right.length
    && left.every((value, index) => value === right[index]);
  if (!same(expected, actual) || !same(actual, source)) {
    fail('R514 expected/actual sibling rows do not exactly reproduce the R511 candidates for ' + skillName,
      'R550_AUDIT_CANDIDATE_SET_MISMATCH');
  }
}

function normalizeR550TargetCoveragePartition(coverage, rosterIds, skillName) {
  const invalid = message => fail(
    skillName + ' target coverage ' + message,
    'R550_NATIVE_TARGET_COVERAGE_INVALID'
  );
  if (!isRecord(coverage) || !Array.isArray(rosterIds)) {
    invalid('must be an object bound to an explicit roster');
  }
  const expectedRosterIds = rosterIds.slice();
  if (expectedRosterIds.some(id => typeof id !== 'string' || !id.trim())
      || new Set(expectedRosterIds).size !== expectedRosterIds.length) {
    invalid('roster identities must be unique nonempty strings');
  }
  const readIds = (value, label) => {
    if (!Array.isArray(value)
        || value.some(id => typeof id !== 'string' || !id.trim())
        || new Set(value).size !== value.length) {
      invalid(label + ' must be an array of unique nonempty string identities');
    }
    return value.slice().sort();
  };
  const evaluatedUnitIds = readIds(coverage.evaluatedUnitIds, 'evaluatedUnitIds');
  const eligibleUnitIds = readIds(coverage.eligibleUnitIds, 'eligibleUnitIds');
  if (!Array.isArray(coverage.excludedUnits)) invalid('excludedUnits must be an array');
  const excludedUnits = coverage.excludedUnits.map(row => {
    if (!isRecord(row) || typeof row.unitId !== 'string' || !row.unitId.trim()
        || typeof row.reason !== 'string' || !row.reason.trim()
        || typeof row.evidence !== 'string' || !row.evidence.trim()) {
      invalid('excluded rows require a string unitId, reason and evidence');
    }
    return { unitId: row.unitId, reason: row.reason, evidence: row.evidence };
  }).sort((a, b) => a.unitId.localeCompare(b.unitId));
  const excludedIds = excludedUnits.map(row => row.unitId);
  if (new Set(excludedIds).size !== excludedIds.length) {
    invalid('excludedUnits contain duplicate identities');
  }
  const expected = expectedRosterIds.slice().sort();
  const sameIdentities = (left, right) => left.length === right.length
    && left.every((identity, index) => identity === right[index]);
  if (!sameIdentities(evaluatedUnitIds, expected)) {
    invalid('evaluatedUnitIds do not equal the complete R511 roster');
  }
  const partition = [...eligibleUnitIds, ...excludedIds].sort();
  if (!sameIdentities(partition, evaluatedUnitIds)) {
    invalid('eligible and excluded identities do not partition the evaluated roster');
  }
  const evaluatedSet = new Set(evaluatedUnitIds);
  const eligibleSet = new Set(eligibleUnitIds);
  const excludedSet = new Set(excludedIds);
  for (const id of eligibleUnitIds) {
    if (!evaluatedSet.has(id)) invalid('eligibleUnitIds contain an identity outside the evaluated roster');
  }
  for (const id of excludedIds) {
    if (!evaluatedSet.has(id)) invalid('excludedUnits contain an identity outside the evaluated roster');
    if (eligibleSet.has(id)) invalid('eligible and excluded identities overlap');
  }
  return { evaluatedUnitIds, eligibleUnitIds, excludedUnits };
}
function assertR550SingleTargetCandidates(skillName, skillActions, eligibleUnitIds) {
  if (!Array.isArray(skillActions)) {
    fail(skillName + ' candidates must be an array', 'R550_NATIVE_TARGET_CANDIDATES_INVALID');
  }
  const targetIds = skillActions.map(action => {
    if (!isRecord(action) || typeof action.targetId !== 'string' || !action.targetId.trim()
        || !Array.isArray(action.targetIds) || action.targetIds.length !== 0
        || (action.targetCount != null && action.targetCount !== 1)) {
      fail(skillName + ' candidates must each bind exactly one targetId',
        'R550_NATIVE_TARGET_CANDIDATES_INVALID');
    }
    return action.targetId;
  }).sort();
  const sameTargetIdentities = (left, right) => left.length === right.length
    && left.every((identity, index) => identity === right[index]);
  if (new Set(targetIds).size !== targetIds.length
      || !sameTargetIdentities(targetIds, eligibleUnitIds)) {
    fail(skillName + ' candidate target IDs do not exactly match the eligible target partition',
      'R550_NATIVE_TARGET_CANDIDATES_INCOMPLETE');
  }
}
function validateR550SanctifiedBreachRosterSlots(roster, rosterIds, mode) {
  const invalid = message => fail(
    'Sanctified Breach requires a complete canonical five-slot-per-side roster: ' + message,
    'R550_NATIVE_TARGET_DOMAIN_INCOMPLETE'
  );
  if (mode !== '5v5' || !Array.isArray(roster) || roster.length !== 10
      || !Array.isArray(rosterIds) || rosterIds.length !== 10) {
    invalid('mode and roster length do not describe 5v5');
  }

  const slots = { ally: new Map(), enemy: new Map() };
  const ids = new Set();
  for (let index = 0; index < roster.length; index += 1) {
    const unit = roster[index];
    if (!isRecord(unit) || !['ally', 'enemy'].includes(unit.side)) {
      invalid('roster[' + index + '] has a non-canonical side label');
    }
    if (typeof unit.id !== 'string' || !unit.id.trim() || ids.has(unit.id)) {
      invalid('roster[' + index + '] has a missing, non-string or duplicate slot identity');
    }
    if (rosterIds[index] !== unit.id) {
      invalid('roster identity order differs from the complete slot roster');
    }
    if (!Number.isSafeInteger(unit.position) || unit.position < 1 || unit.position > 5) {
      invalid('roster[' + index + '] must bind one integer position from 1 through 5');
    }
    if (unit.slotVacant !== undefined && typeof unit.slotVacant !== 'boolean') {
      invalid('roster[' + index + '] has a malformed vacancy marker');
    }
    const sideSlots = slots[unit.side];
    if (sideSlots.has(unit.position)) {
      invalid(unit.side + ' has more than one occupant for slot ' + unit.position);
    }
    if (unit.slotVacant === true) {
      if (unit.id !== vacantSlotId(unit.side, unit.position)
          || unit.alive !== false || unit.hp !== 0) {
        invalid('vacant slots must retain the canonical ID, defeated flag and zero-HP sentinel');
      }
    } else if (unit.id.startsWith(VACANT_SLOT_PREFIX + ':')) {
      invalid('an occupied combatant may not use the reserved vacant-slot identity namespace');
    }
    ids.add(unit.id);
    sideSlots.set(unit.position, unit);
  }

  for (const side of ['ally', 'enemy']) {
    const sideSlots = slots[side];
    if (sideSlots.size !== 5) invalid(side + ' must contain exactly five occupied-or-vacant slot records');
    for (let position = 1; position <= 5; position += 1) {
      if (!sideSlots.has(position)) invalid(side + ' is missing canonical slot ' + position);
    }
  }
}

function buildR550NativeTargetCoverage({ skillName, skillActions, disposition, actor, roster, rosterIds, mode }) {
  if (skillName === 'Heal') {
    const normalized = normalizeR550TargetCoveragePartition(
      disposition?.targetCoverage, rosterIds, skillName
    );
    assertR550SingleTargetCandidates(skillName, skillActions, normalized.eligibleUnitIds);
    return {
      skillName,
      ...normalized,
      evidence: 'R501 hashed offline target-type manifest coverage; exact targets independently reconstructed by R514 and reconciled to R511 candidates'
    };
  }
  const actorId = actor?.id;
  if (typeof actorId !== 'string' || !actorId.trim()) {
    fail(skillName + ' requires a canonical string actor ID', 'R550_NATIVE_TARGET_COVERAGE_INVALID');
  }
  if (skillName === 'Sanctified Breach') {
    validateR550SanctifiedBreachRosterSlots(roster, rosterIds, mode);
  }
  const sameSideMembers = roster.filter(unit =>
    unit.side === actor.side && unit.slotVacant !== true
  );
  const stateIsComplete = unit => typeof unit.alive === 'boolean'
    && typeof unit.hp === 'number' && Number.isFinite(unit.hp) && unit.hp >= 0
    && unit.alive === (unit.hp > 0);
  if (sameSideMembers.some(unit => !stateIsComplete(unit))) {
    fail(skillName + ' same-side recipient life-state partition is incomplete',
      'R550_NATIVE_TARGET_DOMAIN_INCOMPLETE');
  }
  let eligibleUnits;
  let excludedReason;
  let evidence;
  if (skillName === 'Revive') {
    eligibleUnits = sameSideMembers.filter(unit =>
      unit.id !== actorId && unit.alive === false && unit.hp === 0
    );
    excludedReason = unit => unit.slotVacant === true ? 'vacant_slot'
      : unit.side !== actor.side ? 'wrong_side'
        : unit.id === actorId ? 'actor_cannot_be_a_revive_recipient' : 'not_defeated';
    evidence = 'R511 decision-bound full-roster state; eligible recipients are defeated non-caster same-side units';
  } else if (skillName === 'Sanctified Breach') {
    eligibleUnits = sameSideMembers.filter(unit => unit.alive === true && unit.hp > 0);
    if (!eligibleUnits.some(unit => unit.id === actorId)
        || eligibleUnits.length < 1 || eligibleUnits.length > 5) {
      fail('Sanctified Breach requires one to five living same-side recipients including its caster',
        'R550_NATIVE_TARGET_DOMAIN_INCOMPLETE');
    }
    if (skillActions.length !== 1) {
      fail('Sanctified Breach must emit exactly one party-recipient action',
        'R550_NATIVE_TARGET_CANDIDATES_INCOMPLETE');
    }
    const action = skillActions[0];
    if (action.targetId != null || !Array.isArray(action.targetIds)
        || action.targetIds.length !== 0 || action.targetCount !== eligibleUnits.length) {
      fail('Sanctified Breach targetCount must equal the complete living same-side recipient set',
        'R550_NATIVE_TARGET_CANDIDATES_INCOMPLETE');
    }
    excludedReason = unit => unit.slotVacant === true ? 'vacant_slot'
      : unit.side !== actor.side ? 'wrong_side' : 'not_living_same_side_recipient';
    evidence = 'R511 decision-bound full-roster state; eligible recipients are all living non-vacant same-side units including the caster';
  } else {
    fail('does not have a maintained native target-coverage rule',
      'R550_NATIVE_TARGET_COVERAGE_INVALID');
  }
  const eligibleUnitIds = eligibleUnits.map(unit => {
    if (typeof unit.id !== 'string' || !unit.id.trim()) {
      fail(skillName + ' recipient IDs must be canonical strings', 'R550_NATIVE_TARGET_COVERAGE_INVALID');
    }
    return unit.id;
  }).sort();
  if (skillName === 'Revive') {
    assertR550SingleTargetCandidates(skillName, skillActions, eligibleUnitIds);
  }
  const eligibleSet = new Set(eligibleUnitIds);
  const coverage = {
    evaluatedUnitIds: rosterIds.slice(),
    eligibleUnitIds,
    excludedUnits: roster.filter(unit => !eligibleSet.has(unit.id)).map(unit => ({
      unitId: unit.id,
      reason: excludedReason(unit),
      evidence
    }))
  };
  const normalized = normalizeR550TargetCoveragePartition(coverage, rosterIds, skillName);
  return { skillName, ...normalized, evidence };
}

function canonicalKind(name, attackNames) {
  if (attackNames.has(name)) return 'atk';
  if (name === 'Heal') return 'heal';
  if (name === 'Revive') return 'revive';
  return 'support';
}
function makeUnresolved(row, name, kind, reason) {
  const sourceEvidence = isRecord(row?.evidence) || Array.isArray(row?.evidence)
    ? structuredClone(row.evidence)
    : (typeof row?.evidence === 'string' ? row.evidence : null);
  const reasonText = typeof row?.reason === 'string' && row.reason.trim()
    ? row.reason.trim() : reason;
  return {
    skillName: name,
    kind,
    status: 'unresolved',
    reasonCode: 'target_set_input_unknown',
    reason: reasonText,
    targetSetProbe: true,
    targetCandidateCount: 0,
    targetCandidateCountKnown: false,
    unresolvedInputs: ['independentSiblingAudit'],
    evidence: 'R550 Tier-1 independent sibling audit could not prove the complete candidate set; sourceReasonCode='
      + String(row?.reasonCode ?? 'unknown') + '; auditDisposition=' + reason,
    evidenceDetails: {
      source: 'R501 native disposition plus R514 independent sibling audit',
      policy: 'quarantine_this_skill_and_preserve_independently_exact_siblings',
      sourceDispositionStatus: row?.status ?? null,
      sourceReasonCode: row?.reasonCode ?? null,
      sourceReason: reasonText,
      sourceEvidence,
      auditDisposition: reason,
      actorLoadoutAuthenticated: false,
      backendLegalityAuthenticated: false
    }
  };
}
function hasSafeBlockedDisposition(row, actions) {
  if (!row || row.status !== 'excluded' || actions.length !== 0) return false;
  if (row.reasonCode === 'token_affordability_blocked') {
    return isRecord(row.evidence?.tokenReadiness) && row.evidence.tokenReadiness.status === 'blocked';
  }
  if (row.reasonCode === 'availability_gate_blocked') {
    const gates = row.evidence?.blockedGates;
    return Array.isArray(gates) && gates.length > 0 && gates.every(gate =>
      isRecord(gate)
      && typeof gate.gateName === 'string' && gate.gateName.trim()
      && typeof gate.reason === 'string' && gate.reason.trim()
      && typeof gate.evidence === 'string' && gate.evidence.trim());
  }
  return false;
}
function makeCatalogInventoryExclusion(name, disposition) {
  if (disposition?.status !== 'excluded'
      || disposition.reasonCode !== 'not_in_runtime_skill_inventory'
      || !String(disposition.reason || '').trim()) {
    fail('catalog skill absent from the actor manifest lacks an explicit not-in-inventory disposition: ' + name);
  }
  return {
    skillName: name,
    kind: disposition.kind,
    status: 'excluded',
    reasonCode: 'not_in_runtime_skill_inventory',
    reason: disposition.reason,
    evidence: 'R501 complete actor-bound Tier-1 synthetic loadout manifest excludes this class-kit skill from the declared actor inventory',
    evidenceDetails: {
      source: 'R501 complete actor-bound synthetic loadout manifest',
      inventoryEvidence: disposition.evidence ?? null,
      actorLoadoutAuthenticated: false,
      tier0Eligible: false
    }
  };
}

function adaptR501ActionForR173(action, {
  hashJson,
  decisionStateSha256,
  scenarioId,
  initialStateCluster,
  seed,
  mode,
  actorId
} = {}) {
  if (typeof hashJson !== 'function') {
    fail('R173 hashJson dependency is required for stable action IDs', 'R550_ACTION_HASHER_MISSING');
  }
  if (!isRecord(action) || !isRecord(action.skill)) {
    fail('R501 candidate must include its canonical skill descriptor', 'R550_ACTION_SKILL_DESCRIPTOR_MISSING');
  }
  const skillName = actionSkillName(action);
  const skillCost = action.skill.cost;
  if (!Number.isSafeInteger(skillCost) || skillCost < 0) {
    fail('R501 candidate must expose the canonical nonnegative skill token cost',
      'R550_ACTION_SKILL_COST_MISSING');
  }
  const candidate = structuredClone(action);
  if (skillCost === 0) {
    if (candidate.tokenTransition != null
        && (!isRecord(candidate.tokenTransition) || candidate.tokenTransition.cost !== 0)) {
      fail('zero-cost canonical skill has a contradictory R501 token ledger',
        'R550_ACTION_TOKEN_LEDGER_MISMATCH');
    }
    delete candidate.tokenTransition;
    delete candidate.tokenTransitionEvidence;
  }
  const executionIdentity = structuredClone(candidate);
  delete executionIdentity.actionId;
  delete executionIdentity.legalityEvidence;
  delete executionIdentity.tokenTransitionEvidence;
  executionIdentity.skill = skillName;
  const actionId = 'r550:' + hashJson({
    decisionStateSha256,
    rootIdentity: { scenarioId, initialStateCluster, seed, mode, actorId },
    executionIdentity
  });
  const projected = { ...candidate, actionId };
  if (skillCost > 0) {
    if (!isRecord(candidate.tokenTransition) || candidate.tokenTransition.cost !== skillCost) {
      fail('positive-cost R501 action must preserve its exact token-transition ledger',
        'R550_ACTION_TOKEN_LEDGER_MISSING');
    }
    const evidence = candidate.legalityEvidence?.tokenTransition;
    if (typeof evidence !== 'string' || !evidence.trim()) {
      fail('positive-cost R501 action is missing its validated token-transition evidence',
        'R550_ACTION_TOKEN_EVIDENCE_MISSING');
    }
    projected.tokenTransitionEvidence = evidence;
  }
  if (candidate.resourceTransition != null) {
    const evidence = candidate.legalityEvidence?.resourceTransition;
    if (typeof evidence !== 'string' || !evidence.trim()) {
      fail('R501 action with a resource ledger is missing its validated resource-transition evidence',
        'R550_ACTION_RESOURCE_EVIDENCE_MISSING');
    }
    projected.resourceTransitionEvidence = evidence;
  }
  return projected;
}

function createR173LegalActionSetFromR514({
  runtimeApi,
  roster,
  actorId,
  mode,
  scenarioId,
  initialStateCluster,
  seed,
  receipt,
  audit,
  offlineActorLoadoutManifests,
  schedulerBoundary = null
} = {}) {
  const runner = runtimeApi?.strategicCounterfactualRunnerResearch173;
  if (!runner || typeof runner.hashJson !== 'function'
      || typeof runner.listCatalogAttackSkills !== 'function'
      || typeof runner.listCatalogNativeActionSkills !== 'function') {
    fail('runtimeApi must expose the maintained R173 counterfactual contract');
  }
  if (!Array.isArray(roster) || !roster.length) fail('complete native roster is required');
  const actorKey = requireStringIdentity(actorId, 'actorId');
  const modeLabel = requireText(mode, 'mode');
  const slotsPerSide = modeLabel === '1v1' ? 1 : modeLabel === '5v5' ? 5 : 0;
  const sideCounts = { ally: 0, enemy: 0 };
  const rosterIds = [];
  const rosterIdSet = new Set();
  for (const [index, unit] of roster.entries()) {
    if (!isRecord(unit)) fail('roster[' + index + '] must be a record', 'R550_ROSTER_IDENTITY_INVALID');
    const id = requireStringIdentity(unit.id, 'roster[' + index + '].id', 'R550_ROSTER_IDENTITY_INVALID');
    if (typeof unit.side !== 'string' || !['ally', 'enemy'].includes(unit.side)) {
      fail('roster[' + index + '] has an invalid side', 'R550_ROSTER_IDENTITY_INVALID');
    }
    if (rosterIdSet.has(id)) fail('roster contains duplicate unit IDs', 'R550_ROSTER_IDENTITY_INVALID');
    rosterIdSet.add(id);
    rosterIds.push(id);
    sideCounts[unit.side] += 1;
  }
  if (!slotsPerSide || sideCounts.ally !== slotsPerSide || sideCounts.enemy !== slotsPerSide
      || roster.length !== slotsPerSide * 2) {
    fail('mode must match a complete balanced 1v1 or 5v5 roster');
  }
  const actorRows = roster.filter(unit => unit.id === actorKey);
  if (actorRows.length !== 1) fail('actorId must resolve to exactly one roster member', 'R550_ACTOR_IDENTITY_INVALID');
  const actor = actorRows[0];
  if (actor.slotVacant === true || actor.alive !== true
      || typeof actor.hp !== 'number' || !Number.isFinite(actor.hp) || actor.hp <= 0) {
    fail('only a living occupied actor can receive an R173 candidate set');
  }

  if (!isRecord(receipt) || receipt.schema !== 'veyra.r511.offline_scheduler_bound_decision_root_receipt.v1'
      || receipt.evidenceTier !== 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'
      || receipt.qualificationEligible !== false || receipt.rootAdmissionEnabled !== false
      || receipt.tier0Eligible !== false) {
    fail('only non-admitted R511 Tier-1 synthetic root receipts are accepted');
  }
  if (!isRecord(audit) || audit.schema !== 'veyra.r514.independent_legal_sibling_audit.v1'
      || audit.evidenceTier !== 'TIER1_SYNTHETIC_ASSUMPTION_ONLY') {
    fail('R514 Tier-1 independent sibling audit is required');
  }
  if (!Array.isArray(receipt.legalActions) || !Array.isArray(receipt.skillDispositionReport)
      || !Array.isArray(audit.perSkill) || !Array.isArray(offlineActorLoadoutManifests)) {
    fail('receipt, per-skill audit and explicit roster loadout manifests are required');
  }

  const normalizedScenarioId = requireText(scenarioId, 'scenarioId');
  const normalizedCluster = requireText(initialStateCluster, 'initialStateCluster');
  const receiptSha256 = verifyReceiptDigest(receipt, 'receiptSha256', 'R511 receipt');
  const auditSha256 = verifyReceiptDigest(audit, 'auditSha256', 'R514 audit');
  if (receipt.rootIdentity?.scenarioId !== normalizedScenarioId
      || receipt.rootIdentity?.initialStateCluster !== normalizedCluster
      || receipt.rootIdentity?.seed !== seed
      || receipt.rootIdentity?.mode !== modeLabel
      || receipt.rootIdentity?.actorId !== actorKey
      || audit.rootIdentity?.actorId !== actorKey
      || hashOfflineSelfPlayValueR500(audit.rootIdentity) !== hashOfflineSelfPlayValueR500(receipt.rootIdentity)) {
    fail('R511 and R514 root identities do not match the requested actor/scenario');
  }
  if (!isRecord(receipt.decisionBinding)
      || receipt.rootIdentity.decisionKey !== receipt.decisionBinding.decisionKey
      || receipt.rootIdentity.decisionStateSha256 !== receipt.decisionBinding.decisionStateSha256
      || audit.rootDecisionStateSha256 !== receipt.decisionBinding.decisionStateSha256
      || receipt.fullRosterStateSha256 !== hashOfflineSelfPlayValueR500(roster)
      || audit.fullRosterStateSha256 !== receipt.fullRosterStateSha256) {
    fail('R511/R514 decision, roster or actor binding mismatch');
  }

  const manifestsByActor = new Map();
  for (const manifest of offlineActorLoadoutManifests) {
    const id = requireStringIdentity(manifest?.actorId, 'loadout manifest actorId');
    if (manifestsByActor.has(id)) fail('loadout manifests must have unique actor IDs');
    manifestsByActor.set(id, manifest);
  }
  if (manifestsByActor.size !== roster.length || rosterIds.some(id => !manifestsByActor.has(id))) {
    fail('one explicit Tier-1 loadout manifest is required for every roster actor');
  }
  const orderedManifests = roster.map(unit => structuredClone(manifestsByActor.get(unit.id)));
  const manifestSetSha256 = hashOfflineSelfPlayValueR500(orderedManifests);
  if (manifestSetSha256 !== receipt.provenance?.loadoutManifestSetSha256
      || manifestSetSha256 !== audit.actorManifestSetSha256) {
    fail('R511/R514 manifest set does not match the supplied actor manifests');
  }

  const actorManifest = manifestsByActor.get(actorKey);
  if (actorManifest.className !== actor.class || actorManifest.side !== actor.side
      || actorManifest.mode !== modeLabel || actorManifest.scenarioId !== normalizedScenarioId
      || actorManifest.initialStateCluster !== normalizedCluster || actorManifest.seed !== seed
      || actorManifest.evidenceTier !== 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'
      || actorManifest.actorLoadoutAuthenticated !== false || actorManifest.tier0Eligible !== false
      || !Array.isArray(actorManifest.skillNames) || !actorManifest.skillNames.length) {
    fail('actor loadout manifest is not bound to the root actor/scenario or is not Tier-1 synthetic');
  }

  const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
  const allDeclaredNames = [...declaredSkillNames, ...declaredNativeActionNames];
  const attackNameSet = new Set(declaredSkillNames);
  if (new Set(allDeclaredNames).size !== allDeclaredNames.length) {
    fail('canonical class catalog contains duplicate action names');
  }
  const manifestNames = actorManifest.skillNames.map(name => {
    const identity = requireStringIdentity(name, 'manifest skill name', 'R550_SKILL_NAME_INVALID');
    if (identity.trim() !== identity) {
      fail('manifest skill names must use exact canonical catalog identities', 'R550_SKILL_NAME_INVALID');
    }
    return identity;
  });
  const manifestNameSet = new Set(manifestNames);
  if (manifestNameSet.size !== manifestNames.length
      || manifestNames.some(name => !allDeclaredNames.includes(name))) {
    fail('actor manifest contains duplicate or non-catalog skills');
  }

  const dispositionBySkill = new Map();
  for (const row of receipt.skillDispositionReport) {
    const name = requireStringIdentity(row?.skillName, 'R511 skillDispositionReport.skillName',
      'R550_SKILL_NAME_INVALID');
    if (dispositionBySkill.has(name) || !allDeclaredNames.includes(name)) {
      fail('R511 skill disposition report has a duplicate or non-catalog entry');
    }
    dispositionBySkill.set(name, row);
  }
  if (dispositionBySkill.size !== allDeclaredNames.length
      || allDeclaredNames.some(name => !dispositionBySkill.has(name))) {
    fail('R511 disposition report must account for the full canonical class catalog');
  }

  const auditBySkill = new Map();
  for (const row of audit.perSkill) {
    const name = requireStringIdentity(row?.skillName, 'R514 perSkill.skillName',
      'R550_AUDIT_SKILL_NAME_INVALID');
    if (auditBySkill.has(name)) fail('R514 per-skill audit contains duplicate or blank skill names');
    auditBySkill.set(name, row);
  }
  if (auditBySkill.size !== manifestNames.length
      || manifestNames.some(name => !auditBySkill.has(name))) {
    fail('R514 must disposition every actor-manifest skill exactly once');
  }

  const actionsBySkill = new Map();
  for (const action of receipt.legalActions) {
    const name = actionSkillName(action);
    const candidateActorId = requireStringIdentity(action?.actorId, 'R511 candidate actorId',
      'R550_ACTION_ACTOR_IDENTITY_INVALID');
    if (!name || !manifestNameSet.has(name) || candidateActorId !== actorKey) {
      fail('R511 candidate is outside the explicitly declared actor inventory');
    }
    if (!actionsBySkill.has(name)) actionsBySkill.set(name, []);
    actionsBySkill.get(name).push(structuredClone(action));
  }

  const opponentTargetDomainComplete = roster
    .filter(unit => unit.side !== actor.side && unit.slotVacant !== true)
    .every(unit => typeof unit.alive === 'boolean'
      && typeof unit.hp === 'number' && Number.isFinite(unit.hp) && unit.hp >= 0
      && unit.alive === (unit.hp > 0));

  const activeAttackNames = [];
  const activeNativeNames = [];
  const excludedSkills = [];
  const excludedNativeActions = [];
  const unresolvedSkills = [];
  const unresolvedNativeActions = [];
  const promotedNames = new Set();
  const inventorySkillAudit = [];
  const nativeTargetCoverageRows = [];
  const supportedNativeActions = new Set(['Heal', 'Revive', 'Sanctified Breach']);

  for (const name of manifestNames) {
    const disposition = dispositionBySkill.get(name);
    const independent = auditBySkill.get(name);
    const skillActions = actionsBySkill.get(name) || [];
    const isAttack = attackNameSet.has(name);
    const kind = canonicalKind(name, attackNameSet);
    const outcomeUnresolvedHeal = name === 'Heal'
      && disposition.status === 'legal_candidates_outcome_unresolved'
      && disposition.outcomeStatus === 'unresolved'
      && disposition.outcomeReasonCode === 'heal_multiplier_incomplete'
      && Array.isArray(disposition.outcomeUnresolvedInputs)
      && disposition.outcomeUnresolvedInputs.length > 0
      && typeof disposition.outcomeEvidence === 'string' && !!disposition.outcomeEvidence.trim()
      && independent.outcomeStatus === 'unresolved'
      && independent.outcomeReasonCode === disposition.outcomeReasonCode
      && Array.isArray(independent.outcomeUnresolvedInputs)
      && JSON.stringify(independent.outcomeUnresolvedInputs) === JSON.stringify(disposition.outcomeUnresolvedInputs);
    const exact = (disposition.status === 'legal_candidates' || outcomeUnresolvedHeal)
      && independent.status === 'exact' && independent.matched === true
      && independent.envelopeReevaluatedIndependently === true
      && Number.isSafeInteger(disposition.legalActionCount)
      && disposition.legalActionCount > 0
      && disposition.legalActionCount === skillActions.length
      && Array.isArray(independent.expected) && Array.isArray(independent.actual)
      && independent.expected.length === skillActions.length
      && independent.actual.length === skillActions.length;
    if (exact) verifyIndependentSiblingCandidates(independent, skillActions, name);
    const nativeSupported = isAttack || supportedNativeActions.has(name);
    let nativeTargetCoverage = null;
    let nativeTargetCoverageFailure = null;
    if (exact && nativeSupported && !isAttack) {
      try {
        nativeTargetCoverage = buildR550NativeTargetCoverage({
          skillName: name, skillActions, disposition, actor, roster, rosterIds, mode: modeLabel
        });
      } catch (error) {
        nativeTargetCoverageFailure = error?.message || 'native target coverage could not be verified';
      }
    }
    const targetDomainComplete = isAttack
      ? opponentTargetDomainComplete
      : nativeTargetCoverage !== null;
    if (exact && nativeSupported && targetDomainComplete) {
      promotedNames.add(name);
      if (isAttack) activeAttackNames.push(name);
      else {
        activeNativeNames.push(name);
        nativeTargetCoverageRows.push(nativeTargetCoverage);
      }
      inventorySkillAudit.push({
        skillName: name, disposition: 'exact',
        sourceDispositionStatus: disposition.status,
        sourceReasonCode: disposition.reasonCode ?? null,
        independentAuditStatus: independent.status,
        independentAuditMatched: true,
        ...(name === 'Heal' ? {
          outcomeStatus: disposition.outcomeStatus ?? independent.outcomeStatus ?? 'resolved',
          outcomeReasonCode: disposition.outcomeReasonCode ?? independent.outcomeReasonCode ?? null,
          outcomeUnresolvedInputs: structuredClone(disposition.outcomeUnresolvedInputs ?? []),
          outcomeEvidence: disposition.outcomeEvidence ?? independent.outcomeEvidence ?? null
        } : {}),
        actionCount: skillActions.length
      });
      continue;
    }

    const reason = exact && !nativeSupported
      ? 'independent sibling audit is exact, but R173 has no maintained native action adapter for this domain'
      : exact && isAttack && !opponentTargetDomainComplete
        ? 'opposing target life-state partition is incomplete'
        : exact && !isAttack && nativeSupported && nativeTargetCoverageFailure
          ? nativeTargetCoverageFailure
          : 'provider disposition or independent sibling audit does not establish an exact candidate set';
    if (hasSafeBlockedDisposition(disposition, skillActions)) {
      const excluded = {
        skillName: name, kind, status: 'excluded',
        reasonCode: disposition.reasonCode,
        reason: disposition.reason,
        evidence: 'R501 explicit decision-state gate is known blocked at this decision: ' + disposition.reasonCode,
        evidenceDetails: {
          source: 'R501 explicit decision-state gate',
          sourceDispositionStatus: disposition.status,
          sourceReasonCode: disposition.reasonCode,
          sourceEvidence: structuredClone(disposition.evidence),
          actorLoadoutAuthenticated: false,
          backendLegalityAuthenticated: false
        }
      };
      if (isAttack) excludedSkills.push(excluded);
      else excludedNativeActions.push(excluded);
      inventorySkillAudit.push({
        skillName: name, disposition: 'known_blocked',
        sourceDispositionStatus: disposition.status,
        sourceReasonCode: disposition.reasonCode,
        independentAuditStatus: independent.status ?? null,
        independentAuditMatched: independent.matched === true,
        actionCount: skillActions.length
      });
      continue;
    }

    const unresolved = makeUnresolved(disposition, name, kind, reason);
    if (isAttack) {
      unresolvedSkills.push(unresolved);
      excludedSkills.push(structuredClone(unresolved));
    } else {
      unresolvedNativeActions.push(unresolved);
      excludedNativeActions.push(structuredClone(unresolved));
    }
    inventorySkillAudit.push({
      skillName: name, disposition: 'unresolved',
      sourceDispositionStatus: disposition.status ?? null,
      sourceReasonCode: disposition.reasonCode ?? null,
      independentAuditStatus: independent.status ?? null,
      independentAuditMatched: independent.matched ?? null,
      actionCount: skillActions.length,
      reason
    });
  }

  // Class-kit skills absent from the explicit actor manifest are known inventory
  // exclusions, not unresolved actions and never candidates.
  for (const name of declaredSkillNames) {
    if (!manifestNameSet.has(name)) {
      excludedSkills.push(makeCatalogInventoryExclusion(name, dispositionBySkill.get(name)));
    }
  }
  for (const name of declaredNativeActionNames) {
    if (!manifestNameSet.has(name)) {
      excludedNativeActions.push(makeCatalogInventoryExclusion(name, dispositionBySkill.get(name)));
    }
  }

  activeAttackNames.sort();
  activeNativeNames.sort();
  excludedSkills.sort((a, b) => a.skillName.localeCompare(b.skillName));
  excludedNativeActions.sort((a, b) => a.skillName.localeCompare(b.skillName));
  unresolvedSkills.sort((a, b) => a.skillName.localeCompare(b.skillName));
  unresolvedNativeActions.sort((a, b) => a.skillName.localeCompare(b.skillName));

  const eligibleTargetIds = roster.filter(unit => unit.slotVacant !== true
    && unit.side !== actor.side
    && unit.alive === true && typeof unit.hp === 'number'
    && Number.isFinite(unit.hp) && unit.hp > 0).map(unit => unit.id).sort();
  const eligibleSet = new Set(eligibleTargetIds);
  const excludedUnits = roster.filter(unit => !eligibleSet.has(unit.id)).map(unit => ({
    unitId: unit.id,
    reason: unit.slotVacant === true ? 'vacant_slot'
      : unit.side === actor.side ? 'same_side'
        : 'not_living_opponent',
    evidence: 'R550 complete-roster partition; eligible attack targets are living non-vacant opposing combatants only'
  }));

  const unresolvedCount = unresolvedSkills.length + unresolvedNativeActions.length;
  const actionSetCompleteness = unresolvedCount === 0 ? 'complete'
    : unresolvedSkills.length && unresolvedNativeActions.length
      ? 'known_candidates_with_unresolved_skill_and_native_action_exclusions'
      : unresolvedSkills.length ? 'known_candidates_with_unresolved_skill_exclusions'
        : 'known_candidates_with_unresolved_native_action_exclusions';
  // Adapt each signed R501 candidate to R173's canonical action envelope.
  // This helper enforces the class-catalog token cost before constructing the
  // selector-visible object; evidence-only text never changes action identity.
  const candidateActions = receipt.legalActions
    .filter(action => promotedNames.has(actionSkillName(action)))
    .map(action => adaptR501ActionForR173(action, {
      hashJson: runner.hashJson,
      decisionStateSha256: receipt.decisionBinding.decisionStateSha256,
      scenarioId: receipt.rootIdentity.scenarioId,
      initialStateCluster: receipt.rootIdentity.initialStateCluster,
      seed: receipt.rootIdentity.seed,
      mode: receipt.rootIdentity.mode,
      actorId: actorKey
    }));
  const actionIds = candidateActions.map(action => action.actionId);
  if (new Set(actionIds).size !== actionIds.length) {
    fail('R550 generated duplicate decision-bound action IDs', 'R550_ACTION_ID_COLLISION');
  }
  if (!candidateActions.length) {
    fail('no independently exact supported candidate remains for this actor decision',
      'R550_NO_INDEPENDENTLY_VERIFIED_CANDIDATES');
  }

  const nativeActionTargetPartitionAudit = nativeTargetCoverageRows
    .slice().sort((a, b) => a.skillName.localeCompare(b.skillName));
  // R173's execution contract intentionally reserves nativeActionTargetCoverage
  // for Heal. Other native recipient partitions are verified by R550 and exposed
  // as an audit ledger without changing the maintained R173 coverage schema.
  const nativeActionTargetCoverage = nativeActionTargetPartitionAudit
    .filter(row => row.skillName === 'Heal');

  const candidateAudit = {
    schema: 'veyra.r550.r173_candidate_coverage_bridge.v1',
    evidenceTier: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
    rootReceiptSha256: receiptSha256,
    independentAuditSha256: auditSha256,
    rootIdentity: structuredClone(receipt.rootIdentity),
    schedulerBoundary: schedulerBoundary == null ? null : structuredClone(schedulerBoundary),
    actorLoadoutAuthenticated: false,
    backendLegalityAuthenticated: false,
    tier0Eligible: false,
    allLegalSiblingsProven: false,
    candidateSetCompleteness: actionSetCompleteness,
    declaredAttackSkillCount: declaredSkillNames.length,
    declaredNativeActionCount: declaredNativeActionNames.length,
    inventorySkillCount: manifestNames.length,
    exactActiveAttackSkills: activeAttackNames.slice(),
    exactActiveNativeActions: activeNativeNames.slice(),
    excludedSkillNames: excludedSkills.map(row => row.skillName),
    excludedNativeActionNames: excludedNativeActions.map(row => row.skillName),
    unresolvedSkillNames: unresolvedSkills.map(row => row.skillName),
    unresolvedNativeActionNames: unresolvedNativeActions.map(row => row.skillName),
    candidateActionCount: candidateActions.length,
    perSkill: inventorySkillAudit
  };

  return {
    complete: true,
    evidence: 'R550 R511/R514 receipt bridge: exact per-skill candidates are independently reconstructed; Tier-1 synthetic actor manifests are assumptions, not authenticated inventories or backend legal-action proof',
    actions: candidateActions,
    coverage: {
      evaluatedUnitIds: rosterIds.slice(),
      eligibleTargetIds,
      excludedUnits,
      declaredSkillNames,
      skillNames: activeAttackNames,
      excludedSkills,
      unresolvedSkills,
      declaredNativeActionNames,
      nativeActionNames: activeNativeNames,
      excludedNativeActions,
      unresolvedNativeActions,
      nativeActionTargetCoverage,      nativeActionTargetPartitionAudit,
      unresolvedAvailabilityGateCount: 0,
      partiallyRestrictedSkills: [],
      actionSetCompleteness,
      trainingEligible: false,
      winProbabilityEligible: false,
      candidateAudit
    }
  };
}

function createR173LegalActionsProvider({ runtimeApi, offlineProvider, scenarioBindings } = {}) {
  if (!runtimeApi || !runtimeApi.strategicCounterfactualRunnerResearch173) {
    fail('runtimeApi with the maintained R173 module is required');
  }
  if (!offlineProvider || typeof offlineProvider.decisionRootReceiptFactory !== 'function'
      || typeof offlineProvider.legalSiblingAuditFactory !== 'function') {
    fail('the existing R501 provider with R511/R514 factories is required');
  }
  if (!scenarioBindings || typeof scenarioBindings !== 'object') {
    fail('scenarioBindings must map exact R557 scenario IDs to explicit synthetic root inputs');
  }

  return function r550R173LegalActionsProvider(roster, actorId, context = {}) {
    if (!isRecord(context)) fail('R173 provider context must be an object');
    const scenarioId = requireText(context.scenarioId, 'context.scenarioId');
    const binding = scenarioBindings instanceof Map ? scenarioBindings.get(scenarioId) : scenarioBindings[scenarioId];
    if (!isRecord(binding)) {
      fail('no explicit Tier-1 root binding exists for scenario ' + scenarioId, 'R550_SCENARIO_BINDING_MISSING');
    }
    if (binding.scenarioId !== scenarioId || !['1v1', '5v5'].includes(binding.mode)
        || typeof binding.initialStateCluster !== 'string' || !binding.initialStateCluster.trim()
        || !['string', 'number'].includes(typeof binding.seed)
        || !Array.isArray(binding.sideOrder) || !Array.isArray(binding.initialCycleEligibleActorIds)
        || !Array.isArray(binding.offlineActorLoadoutManifests)) {
      fail('scenario binding must provide mode, cluster, seed, side order, root cycle snapshot and every actor manifest');
    }
    if (!Array.isArray(roster)) fail('current decision roster is required');
    const currentActorId = requireStringIdentity(actorId, 'actorId');
    const rosterIds = roster.map((unit, index) => {
      if (!isRecord(unit)) fail('roster[' + index + '] must be a record', 'R550_ROSTER_IDENTITY_INVALID');
      return requireStringIdentity(unit.id, 'roster[' + index + '].id', 'R550_ROSTER_IDENTITY_INVALID');
    });
    if (new Set(rosterIds).size !== rosterIds.length) {
      fail('current decision roster contains duplicate actor identities', 'R550_ROSTER_IDENTITY_INVALID');
    }
    const decisionCycleEligibleActorIds = roster.filter(unit => unit
      && unit.slotVacant !== true && unit.alive === true
      && typeof unit.hp === 'number' && Number.isFinite(unit.hp) && unit.hp > 0)
      .map(unit => unit.id);
    if (!decisionCycleEligibleActorIds.includes(currentActorId)) {
      fail('current Engine decision actor is not in the live roster cycle snapshot',
        'R550_DECISION_ACTOR_OUTSIDE_CYCLE_SNAPSHOT');
    }
    const sourcePhase = requireText(context.phase, 'context.phase');
    const ply = Number.isSafeInteger(context.ply) ? context.ply : null;
    const branchId = typeof context.branchId === 'string' && context.branchId.trim()
      ? context.branchId.trim() : null;
    const decisionPhase = branchId == null
      ? sourcePhase
      : sourcePhase + ':branch:' + branchId + (ply == null ? '' : ':ply:' + ply);
    const schedulerBoundary = {
      schema: 'veyra.r550.r273_decision_root_scheduler_boundary.v1',
      sourcePhase,
      branchId,
      ply,
      rootCycleEligibleActorIds: binding.initialCycleEligibleActorIds.slice(),
      decisionCycleEligibleActorIds: decisionCycleEligibleActorIds.slice(),
      cycleSnapshotSource: 'explicit_living_occupied_actor_projection_of_exact_R273_decision_roster',
      receiptSchedulerMode: 'per_decision_cycle_frozen_root_reinitialization',
      matchSchedulerCursorConsumed: false,
      matchSchedulerCursorParityEstablished: false,
      qualificationEligible: false
    };
    const receipt = offlineProvider.decisionRootReceiptFactory({
      roster,
      mode: binding.mode,
      sideOrder: binding.sideOrder,
      actorId: currentActorId,
      phase: decisionPhase,
      scenarioId,
      initialStateCluster: binding.initialStateCluster,
      seed: binding.seed,
      offlineActorLoadoutManifests: binding.offlineActorLoadoutManifests,
      offlineTargetTypeManifest: binding.offlineTargetTypeManifest ?? null,
      // R511 binds this isolated decision root. It is intentionally not
      // represented as the R273 match's cursor state; the latter is not
      // exposed by this simulator callback contract.
      initialCycleEligibleActorIds: decisionCycleEligibleActorIds,
      ...(binding.positionField ? { positionField: binding.positionField } : {})
    });
    const audit = offlineProvider.legalSiblingAuditFactory({
      receipt, roster, mode: binding.mode,
      offlineActorLoadoutManifests: binding.offlineActorLoadoutManifests,
      offlineTargetTypeManifest: binding.offlineTargetTypeManifest ?? null
    });
    return createR173LegalActionSetFromR514({
      runtimeApi, roster, actorId: currentActorId, mode: binding.mode,
      scenarioId, initialStateCluster: binding.initialStateCluster, seed: binding.seed,
      receipt, audit, offlineActorLoadoutManifests: binding.offlineActorLoadoutManifests,
      schedulerBoundary
    });
  };
}

module.exports = Object.freeze({
  adaptR501ActionForR173,
  buildR550NativeTargetCoverage,
  createR173LegalActionSetFromR514,
  createR173LegalActionsProvider,
  hashOfflineSelfPlayValueR500,
  normalizeR550TargetCoveragePartition
});
