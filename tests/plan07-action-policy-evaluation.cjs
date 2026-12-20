'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const CandidateWpr = require('../training/pipeline/engine_stage1_candidate_wpr.js');

const CONTINUATION = {
  id: 'synthetic-continuation',
  version: '1',
  configSha256: 'a'.repeat(64)
};

function matchedTerminalBranchAudit(actionId, scenarioId) {
  return {
    actionId,
    scenarioId,
    branchId: 'synthetic-branch:' + JSON.stringify([actionId, scenarioId]),
    terminalEventId: 'synthetic-branch:' + JSON.stringify([actionId, scenarioId]) + ':terminal',
    finalStateSha256: 'a'.repeat(64),
    primaryWinnerSide: 'ally',
    primaryDraw: false,
    primaryOutcomeKnown: true,
    primaryUtility: 1,
    independentWinnerSide: 'ally',
    independentUtility: 1,
    agreement: true
  };
}

function unresolvedTerminalBranchReceipt(actionId, scenarioId) {
  const branchId = 'synthetic-unknown-branch:' + JSON.stringify([actionId, scenarioId]);
  return {
    scenarioId,
    reasonCode: 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN',
    branchId,
    terminalEventId: branchId + ':terminal',
    finalStateSha256: 'b'.repeat(64),
    terminalEventType: 'terminal',
    outcomeKnown: false,
    winnerSide: null,
    draw: null
  };
}

function makeRow(cluster, {
  complete = true,
  reverse = false,
  equalUtility = false,
  singleCandidate = false,
  decisionStateId = 'default',
  simulatorVersion = 'synthetic-simulator-v1',
  continuationPolicy = CONTINUATION
} = {}) {
  const scenarioIds = [`${cluster}:seed:1`, `${cluster}:seed:2`];
  const highUtility = equalUtility ? 5 : 10;
  const lowUtility = equalUtility ? 5 : 0;
  const highFeature = reverse ? 0 : 1;
  const lowFeature = reverse ? 1 : 0;
  const action = (actionId, feature, utility) => ({
    actionId,
    features: { score: feature },
    meanUtility: utility,
    pairedScenarioCount: scenarioIds.length,
    scenarioUtilities: scenarioIds.map(scenarioId => ({ scenarioId, utility }))
  });
  const rootSnapshot = { syntheticRoot: cluster };
  const actions = singleCandidate
    ? [action('only-legal-action', highFeature, highUtility)]
    : [
      action('high-utility-action', highFeature, highUtility),
      action('low-utility-action', lowFeature, lowUtility)
    ];
  return {
    provenance: { kind: 'engine_self_play', humanActionLabels: false, historicalWinnerLabel: false },
    complete: true,
    terminal: true,
    candidateOutcomesComplete: true,
    candidateOutcomeScope: 'complete_terminal_pairs_for_emitted_candidates_only',
    enumeratedCandidateIdentities: actions.map(action => ({
      actionId: action.actionId, skillName: action.actionId
    })),
    candidateOutcomeCoverage: {
      schema: 'veyra.action_candidate_outcome_coverage.r390.v1',
      enumeratedCandidateCount: actions.length,
      scoredCandidateCount: actions.length,
      excludedUnresolvedCandidateCount: 0,
      pairedScenarioCount: scenarioIds.length,
      emittedCandidateOutcomesComplete: true,
      allEnumeratedCandidateOutcomesComplete: true,
      globalOptimalActionLabelEligible: complete,
      qualificationEligible: false
    },
    excludedCandidateOutcomes: [],
    candidateSetComplete: complete,
    candidateSetScope: complete ? 'complete_catalog_action_set' : 'known_subset_action_subset',
    globalOptimalActionLabelEligible: complete,
    terminalUtilityEvaluatorAgreement: (() => {
      const branchAudits = actions.flatMap(candidate => scenarioIds.map(scenarioId =>
        matchedTerminalBranchAudit(candidate.actionId, scenarioId)));
      const comparisonCount = branchAudits.length;
      return {
        schema: 'veyra.action_terminal_utility_agreement.r390.v1',
        primaryEvaluator: { id: 'r173-terminal-predicate-winner-map', version: '1' },
        independentEvaluator: { id: 'r273-final-roster-survivor-recount', version: '1' },
        expectedComparisonCount: comparisonCount,
        comparisonsAttempted: comparisonCount,
        matchedCount: comparisonCount,
        rejectedCount: 0,
        unresolvedCount: 0,
        comparedBranchCount: comparisonCount,
        allBranchesAgree: true,
        disposition: 'all_candidate_seed_branches_matched',
        branchAudits
      };
    })(),
    initialStateCluster: cluster,
    sourceInitialStateSha256: Learning.digest(rootSnapshot),
    sourceInitialStateSnapshot: rootSnapshot,
    stateHash: Learning.digest({ syntheticDecisionState: cluster, decisionStateId }),
    simulatorVersion,
    informationMode: 'full_information_diagnostic',
    actorObservableActionFeatures: true,
    continuationPolicyId: continuationPolicy.id,
    continuationPolicyVersion: continuationPolicy.version,
    continuationPolicyConfigSha256: continuationPolicy.configSha256,
    sourceScenarioProvenance: scenarioIds.map(scenarioId => ({
      scenarioId,
      sourceMatchId: `synthetic-source-${scenarioId}`,
      syntheticOnly: true
    })),
    actions
  };
}

function trainModel(
  candidateSetMode = 'known_subset_diagnostic',
  lambda = 1,
  simulatorVersion = 'synthetic-simulator-v1',
  continuationPolicy = CONTINUATION
) {
  const rows = Array.from({ length: 5 }, (_, index) =>
    makeRow(`training-root-${index}`, {
      complete: candidateSetMode === 'complete_catalog_only' || index !== 4,
      simulatorVersion,
      continuationPolicy
    })
  );
  return Learning.trainActionValueModel({
    rows,
    featureNames: ['score'],
    lambda,
    policyVersion: continuationPolicy.version,
    continuationPolicyId: continuationPolicy.id,
    continuationPolicyConfigSha256: continuationPolicy.configSha256,
    candidateSetMode
  });
}


// The known-subset trainer accepts only explicit excluded-outcome records
// that reconcile to a real paired scenario. This fixture is diagnostic-only:
// it can train from complete scored siblings, but cannot claim global labels.
{
  const rows = Array.from({ length: 5 }, (_, index) => makeRow(
    'unresolved-candidate-root-' + index,
    { complete: false }
  ));
  for (const row of rows) {
    const excludedActionId = 'unresolved-seal-' + row.initialStateCluster;
    const unresolvedScenarioIds = row.sourceScenarioProvenance.map(source =>
      unresolvedTerminalBranchReceipt(excludedActionId, source.scenarioId));
    row.candidateOutcomeCoverage.enumeratedCandidateCount += 1;
    row.candidateOutcomeCoverage.excludedUnresolvedCandidateCount = 1;
    row.candidateOutcomeCoverage.allEnumeratedCandidateOutcomesComplete = false;
    row.candidateOutcomeCoverage.globalOptimalActionLabelEligible = false;
    row.globalOptimalActionLabelEligible = false;
    row.enumeratedCandidateIdentities.push({
      actionId: excludedActionId, skillName: 'Judgment Seal'
    });
    row.excludedCandidateOutcomes = [{
      actionId: excludedActionId,
      skillName: 'Judgment Seal',
      status: 'excluded_unresolved_terminal_outcome',
      reasonCode: 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN',
      unresolvedScenarioIds
    }];
    const terminalAudit = row.terminalUtilityEvaluatorAgreement;
    terminalAudit.expectedComparisonCount = row.candidateOutcomeCoverage.enumeratedCandidateCount
      * row.candidateOutcomeCoverage.pairedScenarioCount;
    terminalAudit.comparisonsAttempted = terminalAudit.expectedComparisonCount;
    terminalAudit.unresolvedCount = unresolvedScenarioIds.length;
    terminalAudit.allBranchesAgree = false;
    terminalAudit.disposition = 'scoreable_candidate_subset_only_unresolved_candidates_excluded';
  }
  const model = Learning.trainActionValueModel({
    rows,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  });
  assert.equal(model.candidateSetQualificationEligible, false);
  assert.equal(model.globalOptimalActionLabels, false);
  assert.equal(model.excludedCandidateOutcomeCount, rows.length);
  assert.equal(model.incompleteCandidateOutcomeRowCount, rows.length);

  const missingIdentityManifest = rows.map(row => {
    const copy = structuredClone(row);
    delete copy.enumeratedCandidateIdentities;
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: missingIdentityManifest,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'an excluded candidate requires the exact enumerated identity manifest');

  const mismatchedExcludedSkill = rows.map(row => {
    const copy = structuredClone(row);
    copy.excludedCandidateOutcomes[0].skillName = 'Forged Skill';
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: mismatchedExcludedSkill,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'excluded skill names must match their source enumerated action IDs');

  const foreignExcludedIdentity = rows.map(row => {
    const copy = structuredClone(row);
    const excludedId = copy.excludedCandidateOutcomes[0].actionId;
    const identity = copy.enumeratedCandidateIdentities.find(candidate =>
      candidate.actionId === excludedId);
    identity.actionId = 'different-enumerated-action';
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: foreignExcludedIdentity,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'scored and excluded IDs must exactly partition the enumerated candidate manifest');

  const duplicateIdentity = rows.map(row => {
    const copy = structuredClone(row);
    copy.enumeratedCandidateIdentities.push({ ...copy.enumeratedCandidateIdentities[0] });
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: duplicateIdentity,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'enumerated candidate manifests cannot duplicate action identities');

  const malformed = rows.map(row => ({
    ...row,
    actions: row.actions.map(action => ({ ...action })),
    excludedCandidateOutcomes: row.excludedCandidateOutcomes.map(excluded => ({
      ...excluded,
      unresolvedScenarioIds: [{ ...excluded.unresolvedScenarioIds[0], scenarioId: 'not-a-paired-scenario' }]
    }))
  }));
  assert.throws(() => Learning.trainActionValueModel({
    rows: malformed,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'excluded terminal outcomes must bind to an actual paired scenario');

  const missing = rows.map(row => {
    const copy = { ...row };
    delete copy.excludedCandidateOutcomes;
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: missing,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'a nonzero exclusion count cannot omit its detailed exclusion records');

  const duplicate = rows.map(row => {
    const excluded = row.excludedCandidateOutcomes[0];
    return {
      ...row,
      candidateOutcomeCoverage: {
        ...row.candidateOutcomeCoverage,
        enumeratedCandidateCount: row.actions.length + 2,
        excludedUnresolvedCandidateCount: 2
      },
      excludedCandidateOutcomes: [excluded, { ...excluded }]
    };
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: duplicate,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'duplicate excluded action identities cannot be counted as independent candidates');

  const incomplete = rows.map(row => ({
    ...row,
    excludedCandidateOutcomes: row.excludedCandidateOutcomes.map(excluded => ({
      ...excluded,
      unresolvedScenarioIds: []
    }))
  }));
  assert.throws(() => Learning.trainActionValueModel({
    rows: incomplete,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'an exclusion must bind unknown outcomes for every paired scenario');

  const duplicateScenario = rows.map(row => ({
    ...row,
    excludedCandidateOutcomes: row.excludedCandidateOutcomes.map(excluded => ({
      ...excluded,
      unresolvedScenarioIds: [
        excluded.unresolvedScenarioIds[0],
        { ...excluded.unresolvedScenarioIds[0] }
      ]
    }))
  }));
  assert.throws(() => Learning.trainActionValueModel({
    rows: duplicateScenario,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'duplicate unresolved scenario records cannot be counted twice');

  const partialScenarioRows = rows.map(row => {
    const copy = structuredClone(row);
    const excluded = copy.excludedCandidateOutcomes[0];
    excluded.unresolvedScenarioIds = [excluded.unresolvedScenarioIds[0]];
    const audit = copy.terminalUtilityEvaluatorAgreement;
    audit.unresolvedCount -= 1;
    audit.matchedCount += 1;
    audit.comparedBranchCount += 1;
    audit.branchAudits.push(matchedTerminalBranchAudit(
      excluded.actionId, copy.sourceScenarioProvenance[1].scenarioId));
    return copy;
  });
  const partialScenarioModel = Learning.trainActionValueModel({
    rows: partialScenarioRows,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  });
  assert.equal(partialScenarioModel.excludedCandidateOutcomeCount, rows.length,
    'one explicitly unresolved paired scenario is sufficient to exclude a candidate without fabricating the other outcome');

  const malformedBranchReceipt = rows.map(row => {
    const copy = structuredClone(row);
    copy.terminalUtilityEvaluatorAgreement.branchAudits[0].finalStateSha256 = 'not-a-sha';
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: malformedBranchReceipt,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'a matched terminal branch must bind a SHA-256 final-state receipt');

  const foreignTerminalEventReceipt = rows.map(row => {
    const copy = structuredClone(row);
    copy.terminalUtilityEvaluatorAgreement.branchAudits[0].terminalEventId = 'foreign-branch:terminal';
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: foreignTerminalEventReceipt,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'the stored branch receipt must preserve the exact terminal event identity');

  const foreignExcludedTerminalEventReceipt = rows.map(row => {
    const copy = structuredClone(row);
    copy.excludedCandidateOutcomes[0].unresolvedScenarioIds[0].terminalEventId = 'foreign-branch:terminal';
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: foreignExcludedTerminalEventReceipt,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'excluded unknown outcomes retain their exact branch-bound terminal event identity');

  const malformedExcludedFinalState = rows.map(row => {
    const copy = structuredClone(row);
    copy.excludedCandidateOutcomes[0].unresolvedScenarioIds[0].finalStateSha256 = 'not-a-sha';
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: malformedExcludedFinalState,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'excluded unknown outcomes retain a canonical final-state digest');

  const fabricatedKnownTuple = rows.map(row => {
    const copy = structuredClone(row);
    copy.excludedCandidateOutcomes[0].unresolvedScenarioIds[0].winnerSide = 'ally';
    copy.excludedCandidateOutcomes[0].unresolvedScenarioIds[0].outcomeKnown = true;
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: fabricatedKnownTuple,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'excluded unknown outcomes cannot contain a fabricated winner or known outcome flag');

  const crossPartitionBranchCollision = rows.map(row => {
    const copy = structuredClone(row);
    const excluded = copy.excludedCandidateOutcomes[0].unresolvedScenarioIds[0];
    const matched = copy.terminalUtilityEvaluatorAgreement.branchAudits[0];
    excluded.branchId = matched.branchId;
    excluded.terminalEventId = matched.terminalEventId;
    excluded.finalStateSha256 = matched.finalStateSha256;
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: crossPartitionBranchCollision,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'one branch identity cannot be reused for a scored and excluded candidate/scenario pair');

  const evaluatorDisagreement = rows.map(row => {
    const copy = structuredClone(row);
    copy.terminalUtilityEvaluatorAgreement.branchAudits[0].independentUtility = 0;
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: evaluatorDisagreement,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'a branch marked agreed cannot carry different primary and independent utilities');

  const delimiterCollisionRows = rows.map(row => {
    const copy = structuredClone(row);
    const originalScenarioIds = copy.sourceScenarioProvenance.map(source => source.scenarioId);
    const scenarioIds = ['b\\u0000c', 'c'];
    const remapScenarioId = scenarioId => {
      const index = originalScenarioIds.indexOf(scenarioId);
      if (index < 0) throw new Error('delimiter collision fixture references an unknown original scenario');
      return scenarioIds[index];
    };
    copy.sourceScenarioProvenance = copy.sourceScenarioProvenance.map((source, index) => ({
      ...source, scenarioId: scenarioIds[index]
    }));
    copy.excludedCandidateOutcomes = copy.excludedCandidateOutcomes.map(excluded => ({
      ...excluded,
      unresolvedScenarioIds: excluded.unresolvedScenarioIds.map(entry => ({
        ...entry,
        scenarioId: remapScenarioId(entry.scenarioId)
      }))
    }));
    const originalScoredActionIds = copy.actions.map(action => action.actionId);
    const originalSkillByActionId = new Map(copy.enumeratedCandidateIdentities.map(identity => [identity.actionId, identity.skillName]));
    copy.actions = copy.actions.map((action, index) => ({
      ...action,
      actionId: index === 0 ? 'a' : 'a\\u0000b',
      scenarioUtilities: action.scenarioUtilities.map((sample, sampleIndex) => ({
        ...sample, scenarioId: scenarioIds[sampleIndex]
      }))
    }));
    copy.enumeratedCandidateIdentities = [
      ...copy.actions.map((action, index) => ({
        actionId: action.actionId,
        skillName: originalSkillByActionId.get(originalScoredActionIds[index])
      })),
      ...copy.excludedCandidateOutcomes.map(excluded => ({
        actionId: excluded.actionId, skillName: excluded.skillName
      }))
    ];
    const audit = copy.terminalUtilityEvaluatorAgreement;
    audit.branchAudits = copy.actions.flatMap(action => action.scenarioUtilities.map(sample =>
      matchedTerminalBranchAudit(action.actionId, sample.scenarioId)));
    audit.expectedComparisonCount = copy.candidateOutcomeCoverage.enumeratedCandidateCount
      * copy.candidateOutcomeCoverage.pairedScenarioCount;
    audit.comparisonsAttempted = audit.expectedComparisonCount;
    audit.matchedCount = audit.branchAudits.length;
    audit.rejectedCount = 0;
    audit.unresolvedCount = copy.excludedCandidateOutcomes.reduce(
      (sum, excluded) => sum + excluded.unresolvedScenarioIds.length, 0);
    audit.comparedBranchCount = audit.branchAudits.length;
    audit.allBranchesAgree = false;
    audit.disposition = 'scoreable_candidate_subset_only_unresolved_candidates_excluded';
    return copy;
  });
  const delimiterCollisionModel = Learning.trainActionValueModel({
    rows: delimiterCollisionRows,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  });
  assert.equal(delimiterCollisionModel.trainingInitialStateClusters.length, rows.length,
    'candidate/scenario pair identities are collision-safe for arbitrary string IDs');

  const auditMismatch = rows.map(row => {
    const copy = structuredClone(row);
    copy.terminalUtilityEvaluatorAgreement.unresolvedCount += 1;
    return copy;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows: auditMismatch,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'unresolved candidate details must reconcile to the independent terminal comparison audit');

  const nonSkillRows = rows.map(row => ({
    ...row,
    enumeratedCandidateIdentities: row.enumeratedCandidateIdentities.map(identity =>
      identity.actionId === row.excludedCandidateOutcomes[0].actionId
        ? { ...identity, skillName: null } : identity),
    excludedCandidateOutcomes: row.excludedCandidateOutcomes.map(excluded => ({
      ...excluded,
      skillName: null
    }))
  }));
  const nonSkillModel = Learning.trainActionValueModel({
    rows: nonSkillRows,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  });
  assert.equal(nonSkillModel.excludedCandidateOutcomeCount, rows.length,
    'native actions without a skill name remain identifiable by their action ID');

  const overlap = rows.map(row => ({
    ...row,
    actions: row.actions.map(action => ({ ...action })),
    excludedCandidateOutcomes: row.excludedCandidateOutcomes.map(excluded => ({
      ...excluded,
      actionId: row.actions[0].actionId
    }))
  }));
  assert.throws(() => Learning.trainActionValueModel({
    rows: overlap,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_CANDIDATE_OUTCOME_EXCLUSIONS_INVALID',
  'one action cannot be both scored and excluded');
}

// A deliberately high-branching fit must be rejected from the conservative
// sum-of-n-choose-2 bound before the pair-comparison array is created. Five
// independent roots satisfy the source-cluster floor; each state has 142
// alternatives (10,011 possible pairs) and exceeds the whole-fit cap alone.
{
  const rows = Array.from({ length: 5 }, (_, rootIndex) => {
    const row = makeRow('ranking-budget-root-' + rootIndex);
    const template = row.actions[0];
    row.actions = Array.from({ length: 142 }, (_, actionIndex) => ({
      ...template,
      actionId: 'high-branching-' + rootIndex + '-' + actionIndex,
      features: { score: actionIndex },
      meanUtility: actionIndex,
      scenarioUtilities: template.scenarioUtilities.map(scenario => ({
        ...scenario,
        utility: actionIndex
      }))
    }));
    row.candidateOutcomeCoverage.enumeratedCandidateCount = row.actions.length;
    row.candidateOutcomeCoverage.scoredCandidateCount = row.actions.length;
    const terminalAudit = row.terminalUtilityEvaluatorAgreement;
    const branchAudits = row.actions.flatMap(action => action.scenarioUtilities.map(sample => {
      const winnerSide = sample.utility === 1 ? 'ally' : (sample.utility === 0 ? 'enemy' : 'draw');
      return {
        ...matchedTerminalBranchAudit(action.actionId, sample.scenarioId),
        primaryWinnerSide: winnerSide,
        primaryDraw: winnerSide === 'draw',
        primaryUtility: sample.utility,
        independentWinnerSide: winnerSide,
        independentUtility: sample.utility
      };
    }));
    terminalAudit.expectedComparisonCount = branchAudits.length;
    terminalAudit.comparisonsAttempted = branchAudits.length;
    terminalAudit.matchedCount = branchAudits.length;
    terminalAudit.rejectedCount = 0;
    terminalAudit.unresolvedCount = 0;
    terminalAudit.comparedBranchCount = branchAudits.length;
    terminalAudit.allBranchesAgree = true;
    terminalAudit.disposition = 'all_candidate_seed_branches_matched';
    terminalAudit.branchAudits = branchAudits;
    return row;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_ACTION_RANKING_PAIR_BUDGET_EXCEEDED',
  'high-branching input is rejected by the aggregate preflight before pair allocation or ranking epochs');
}

// Non-tied utility pairs with identical feature vectors carry no learnable
// preference. They must not dilute the ranking gradient or turn an all-zero
// ranking fit into a valid-looking structural-order selector.
{
  const baseRows = Array.from({ length: 5 }, (_, index) => makeRow('uninformative-mixed-root-' + index));
  const baselineModel = Learning.trainActionValueModel({
    rows: baseRows,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  });
  const mixedRows = baseRows.map(row => {
    const sameFeature = row.actions[0];
    const addedAction = {
      ...sameFeature,
      actionId: 'same-feature-mid-utility',
      meanUtility: 5,
      scenarioUtilities: sameFeature.scenarioUtilities.map(sample => ({ ...sample, utility: 5 }))
    };
    row.actions.push(addedAction);
    row.candidateOutcomeCoverage.enumeratedCandidateCount += 1;
    row.candidateOutcomeCoverage.scoredCandidateCount += 1;
    const terminalAudit = row.terminalUtilityEvaluatorAgreement;
    terminalAudit.expectedComparisonCount += addedAction.scenarioUtilities.length;
    terminalAudit.comparisonsAttempted += addedAction.scenarioUtilities.length;
    terminalAudit.matchedCount += addedAction.scenarioUtilities.length;
    terminalAudit.comparedBranchCount += addedAction.scenarioUtilities.length;
    terminalAudit.branchAudits.push(...addedAction.scenarioUtilities.map(sample =>
      matchedTerminalBranchAudit(addedAction.actionId, sample.scenarioId)));
    return row;
  });
  const mixedModel = Learning.trainActionValueModel({
    rows: mixedRows,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  });
  assert.equal(mixedModel.trainingPairComparisonCount, 10,
    'two informative non-tied comparisons per root contribute to the ranking objective');
  assert.equal(mixedModel.rankingPairBudget.potentialPairComparisonCount, 15,
    'the conservative preflight still includes all three possible pairs per root');
  assert.equal(mixedModel.rankingPairBudget.uninformativePairComparisonCount, 5,
    'one non-tied but feature-identical pair per root is separately counted');
  assert.deepEqual(mixedModel.rankingCoefficients, baselineModel.rankingCoefficients,
    'adding feature-identical labels does not dilute or otherwise change informative ranking updates');
  assert.equal(Learning.validateActionValueModel(mixedModel), true);

  assert.throws(() => Learning.validateActionValueModel({
    ...mixedModel,
    rankingPairBudget: {
      ...mixedModel.rankingPairBudget,
      uninformativePairComparisonCount: 4
    }
  }), error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'the excluded-pair count is bound into the fitted model digest');
  assert.throws(() => Learning.validateActionValueModel({
    ...mixedModel,
    rankingPairBudget: {
      potentialPairComparisonCount: 15,
      pairEpochOperations: 18000
    }
  }), error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'removing the new excluded-pair count cannot downgrade a new model to the legacy digest');
}

{
  const rows = Array.from({ length: 5 }, (_, rootIndex) => {
    const row = makeRow('uninformative-only-root-' + rootIndex);
    const template = row.actions[0];
    row.actions = [1, 0.5, 0].map((utility, actionIndex) => ({
      ...template,
      actionId: 'same-feature-action-' + actionIndex,
      features: { score: 0.5 },
      meanUtility: utility,
      scenarioUtilities: template.scenarioUtilities.map(sample => ({ ...sample, utility }))
    }));
    row.candidateOutcomeCoverage.enumeratedCandidateCount = row.actions.length;
    row.candidateOutcomeCoverage.scoredCandidateCount = row.actions.length;
    const terminalAudit = row.terminalUtilityEvaluatorAgreement;
    const branchAudits = row.actions.flatMap(action => action.scenarioUtilities.map(sample => {
      const winnerSide = sample.utility === 1 ? 'ally' : (sample.utility === 0 ? 'enemy' : 'draw');
      return {
        ...matchedTerminalBranchAudit(action.actionId, sample.scenarioId),
        primaryWinnerSide: winnerSide,
        primaryDraw: winnerSide === 'draw',
        primaryUtility: sample.utility,
        independentWinnerSide: winnerSide,
        independentUtility: sample.utility
      };
    }));
    terminalAudit.expectedComparisonCount = branchAudits.length;
    terminalAudit.comparisonsAttempted = branchAudits.length;
    terminalAudit.matchedCount = branchAudits.length;
    terminalAudit.rejectedCount = 0;
    terminalAudit.unresolvedCount = 0;
    terminalAudit.comparedBranchCount = branchAudits.length;
    terminalAudit.allBranchesAgree = true;
    terminalAudit.disposition = 'all_candidate_seed_branches_matched';
    terminalAudit.branchAudits = branchAudits;
    return row;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_ACTION_RANKING_NO_INFORMATIVE_COMPARISONS',
  'an all-uninformative ranking dataset must fail instead of emitting zero coefficients');
}

{
  const rows = Array.from({ length: 5 }, (_, rootIndex) => {
    const row = makeRow('ranking-delta-overflow-root-' + rootIndex);
    row.actions[0].features = { score: 1e308 };
    row.actions[1].features = { score: -1e308 };
    return row;
  });
  assert.throws(() => Learning.trainActionValueModel({
    rows,
    featureNames: ['score'],
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  }), error => error?.code === 'SELFPLAY_ACTION_RANKING_FEATURE_DELTA_INVALID',
  'finite feature inputs whose pairwise difference overflows must be rejected before optimization');
}

// A diagnostic model is allowed to consume a known subset, but evaluation must
// never turn that subset into a global-optimal decision label.
const model = trainModel();
assert.equal(model.candidateSetMode, 'known_subset_diagnostic');
assert.equal(model.candidateSetQualificationEligible, false);
assert.deepEqual(model.trainerOptions, { lambda: 1 },
  'the default action-value ridge lambda is persisted in the fitted model');
assert.equal(Object.isFrozen(model.trainerOptions), true,
  'the persisted action-value trainer options are immutable');
assert.deepEqual(model.rankingTrainerOptions, {
  epochs: 1200, learningRate: 0.08, lambda: 0.01,
  maxPairComparisons: 10000,
  maxPairEpochOperations: 12000000
}, 'the within-state ranking optimizer settings and aggregate work ceilings are persisted in each new model');
assert.equal(model.rankingObjective, 'within_state_pairwise_logistic',
  'the declared pairwise ranking objective is emitted explicitly');
assert.equal(model.trainingPairComparisonCount, 5,
  'the model reports the actual non-tied within-state comparisons used to fit ranking');
assert.equal(model.rankingPairBudget.potentialPairComparisonCount, 5,
  'the fit records its conservative whole-input pair upper bound');
assert.equal(model.rankingPairBudget.pairEpochOperations, 6000,
  'the fit records the corresponding epoch-operation upper bound');
assert.equal(model.rankingPairBudget.uninformativePairComparisonCount, 0,
  'new ranking models persist the count of non-tied pairs excluded for identical model features');
assert.equal(Object.isFrozen(model.rankingTrainerOptions), true,
  'the persisted ranking trainer configuration is immutable');


{
  // The committed R455 v6 model predates the additive ranking trainer/budget
  // metadata. Its original digest deliberately excludes the historical
  // objective/count pair, so preserve that exact legacy digest shape.
  const legacy = JSON.parse(fs.readFileSync(
    path.join(__dirname, '../training/models/r455/model.json'), 'utf8'
  ));
  assert.equal(legacy.version, 6);
  assert.equal(legacy.rankingObjective, 'within_state_pairwise_logistic');
  assert.equal(legacy.trainingPairComparisonCount, 80);
  assert.equal(Object.hasOwn(legacy, 'rankingTrainerOptions'), false);
  assert.equal(Object.hasOwn(legacy, 'rankingPairBudget'), false);
  assert.equal(Learning.validateActionValueModel(legacy), true,
    'the committed R455 v6 objective/count pair remains valid with its original digest');

  const earlierV6 = { ...legacy };
  delete earlierV6.rankingObjective;
  delete earlierV6.trainingPairComparisonCount;
  assert.equal(Learning.validateActionValueModel(earlierV6), true,
    'earlier v6 models with neither historical ranking field retain their digest path');

  for (const partial of [
    (() => { const value = { ...legacy }; delete value.rankingObjective; return value; })(),
    (() => { const value = { ...legacy }; delete value.trainingPairComparisonCount; return value; })()
  ]) {
    assert.throws(() => Learning.validateActionValueModel(partial),
      error => error?.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
      'legacy objective/count metadata must be present together');
  }
  const wrongObjective = { ...legacy, rankingObjective: 'another_objective' };
  assert.throws(() => Learning.validateActionValueModel(wrongObjective),
    error => error?.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
    'legacy objective metadata remains constrained to the known historical objective');
  for (const invalidCount of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => Learning.validateActionValueModel({
      ...legacy, trainingPairComparisonCount: invalidCount
    }), error => error?.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
    'legacy comparison counts must be positive safe integers');
  }
  assert.throws(() => Learning.validateActionValueModel({
    ...legacy, rankingPairBudget: { potentialPairComparisonCount: 80, pairEpochOperations: 96000 }
  }), error => error?.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
  'the new pair-budget audit is forbidden without new ranking trainer options');
}

const alternateLambdaModel = trainModel('known_subset_diagnostic', 0.25);
assert.deepEqual(alternateLambdaModel.trainerOptions, { lambda: 0.25 });
assert.notEqual(alternateLambdaModel.modelSha256, model.modelSha256,
  'changing the action-value ridge lambda changes the model identity');

for (const invalidLambda of [-0.01, Infinity, NaN, '1', null]) {
  assert.throws(() => trainModel('known_subset_diagnostic', invalidLambda),
    error => error?.code === 'SELFPLAY_ACTION_TRAINER_OPTIONS_INVALID',
    'negative, non-finite and non-numeric action-value lambda values are rejected');
}
assert.throws(() => Learning.validateActionValueModel({
  ...model, rankingTrainerOptions: { epochs: 1200, learningRate: 0.08, lambda: 0.01, extra: true }
}), error => error?.code === 'SELFPLAY_ACTION_RANKING_TRAINER_OPTIONS_INVALID',
  'the ranking trainer metadata rejects undeclared settings');
assert.throws(() => Learning.validateActionValueModel({
  ...model, rankingTrainerOptions: { ...model.rankingTrainerOptions, epochs: 0 }
}), error => error?.code === 'SELFPLAY_ACTION_RANKING_TRAINER_OPTIONS_INVALID',
  'nonpositive ranking epochs are rejected');
assert.throws(() => Learning.validateActionValueModel({
  ...model, rankingTrainerOptions: { ...model.rankingTrainerOptions, maxPairComparisons: 10001 }
}), error => error?.code === 'SELFPLAY_ACTION_RANKING_TRAINER_OPTIONS_INVALID',
  'ranking options reject a comparison ceiling whose epochs exceed the declared operation ceiling');
assert.throws(() => Learning.validateActionValueModel({
  ...model, trainerOptions: { lambda: 1, epochs: 10 }
}), error => error?.code === 'SELFPLAY_ACTION_TRAINER_OPTIONS_INVALID',
'the action-value trainer options reject undeclared settings');
assert.throws(() => Learning.validateActionValueModel({
  ...model, trainerOptions: {}
}), error => error?.code === 'SELFPLAY_ACTION_TRAINER_OPTIONS_INVALID',
'the action-value trainer options reject missing lambda');
assert.throws(() => Learning.validateActionValueModel({
  ...model, trainerOptions: { lambda: 0.5 }
}), error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
'tampering with the persisted action-value lambda invalidates the model digest');
assert.throws(() => Learning.validateActionValueModel({
  ...model, rankingTrainerOptions: { ...model.rankingTrainerOptions, lambda: 0.02 }
}), error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'changing a structurally valid persisted ranking optimizer option invalidates the model digest');
assert.throws(() => Learning.validateActionValueModel({
  ...model, rankingObjective: 'another_objective'
}), error => error?.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
  'the declared ranking objective is validated exactly');
assert.throws(() => {
  const missing = { ...model };
  delete missing.rankingObjective;
  return Learning.validateActionValueModel(missing);
}, error => error?.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
  'new ranking metadata cannot omit the objective');
assert.throws(() => {
  const missing = { ...model };
  delete missing.trainingPairComparisonCount;
  return Learning.validateActionValueModel(missing);
}, error => error?.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
  'new ranking metadata cannot omit the comparison count');
for (const invalidCount of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
  assert.throws(() => Learning.validateActionValueModel({
    ...model, trainingPairComparisonCount: invalidCount
  }), error => error?.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
  'new ranking metadata requires a positive safe-integer comparison count');
}
assert.throws(() => {
  const changedCount = model.trainingPairComparisonCount + 1;
  const changedPairUpperBound = model.rankingPairBudget.potentialPairComparisonCount + 1;
  return Learning.validateActionValueModel({
    ...model,
    trainingPairComparisonCount: changedCount,
    rankingPairBudget: {
      ...model.rankingPairBudget,
      potentialPairComparisonCount: changedPairUpperBound,
      pairEpochOperations: changedPairUpperBound * model.rankingTrainerOptions.epochs
    }
  });
}, error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'changing the fitted comparison count while preserving internal budget consistency invalidates the model digest');
assert.throws(() => Learning.validateActionValueModel({
  ...model, rankingPairBudget: {
    ...model.rankingPairBudget,
    potentialPairComparisonCount: model.rankingPairBudget.potentialPairComparisonCount + 1,
    pairEpochOperations: (model.rankingPairBudget.potentialPairComparisonCount + 1) * model.rankingTrainerOptions.epochs
  }
}), error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'changing a valid preflight budget audit invalidates the model digest');
assert.throws(() => Learning.validateActionValueModel({
  ...model, rankingTrainerOptions: { ...model.rankingTrainerOptions, maxPairComparisons: 9999 }
}), error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'changing the fixed comparison ceiling invalidates the model digest');

const legacyActionModel = { ...model };
delete legacyActionModel.incompleteCandidateOutcomeRowCount;
delete legacyActionModel.excludedCandidateOutcomeCount;
delete legacyActionModel.trainerOptions;
delete legacyActionModel.rankingTrainerOptions;
delete legacyActionModel.rankingPairBudget;
// Older v6 artifacts already emitted these two telemetry fields but did not
// include them in the historical model digest. They remain readable until
// the additive rankingTrainerOptions marker is present.
assert.equal(legacyActionModel.rankingObjective, 'within_state_pairwise_logistic');
assert.equal(legacyActionModel.trainingPairComparisonCount, 5);
const legacyActionModelCore = {
  policyVersion: legacyActionModel.policyVersion,
  continuationPolicyId: legacyActionModel.continuationPolicyId,
  continuationPolicyConfigSha256: legacyActionModel.continuationPolicyConfigSha256,
  simulatorVersion: legacyActionModel.simulatorVersion,
  featureNames: legacyActionModel.featureNames,
  coefficients: legacyActionModel.coefficients,
  rankingCoefficients: legacyActionModel.rankingCoefficients,
  trainingRowsSha256: legacyActionModel.trainingRowsSha256,
  trainingInitialStateClusters: legacyActionModel.trainingInitialStateClusters,
  trainingInitialStateHashes: legacyActionModel.trainingInitialStateHashes,
  candidateSetMode: legacyActionModel.candidateSetMode,
  candidateSetScopeCounts: legacyActionModel.candidateSetScopeCounts,
  incompleteCandidateSetRowCount: legacyActionModel.incompleteCandidateSetRowCount,
  globalOptimalActionLabels: legacyActionModel.globalOptimalActionLabels,
  candidateSetQualificationEligible: legacyActionModel.candidateSetQualificationEligible
};
legacyActionModel.modelSha256 = Learning.digest(legacyActionModelCore);
assert.equal(Learning.validateActionValueModel(legacyActionModel), true,
  'legacy v6 action-value models without either trainer-options field retain their historical digest contract');
assert.equal(
  Learning.predictActionValue(legacyActionModel, { score: 0.25 }),
  Learning.predictActionValue(model, { score: 0.25 }),
  'adding the optional trainer metadata does not change model inference'
);
const priorMetadataActionModel = { ...model };
delete priorMetadataActionModel.incompleteCandidateOutcomeRowCount;
delete priorMetadataActionModel.excludedCandidateOutcomeCount;
delete priorMetadataActionModel.rankingTrainerOptions;
delete priorMetadataActionModel.rankingPairBudget;
// A legacy v6 model may have the earlier ridge trainer options and unbound
// ranking telemetry but no digest-bound pairwise optimizer options.
const priorMetadataActionModelCore = {
  policyVersion: priorMetadataActionModel.policyVersion,
  continuationPolicyId: priorMetadataActionModel.continuationPolicyId,
  continuationPolicyConfigSha256: priorMetadataActionModel.continuationPolicyConfigSha256,
  simulatorVersion: priorMetadataActionModel.simulatorVersion,
  featureNames: priorMetadataActionModel.featureNames,
  coefficients: priorMetadataActionModel.coefficients,
  rankingCoefficients: priorMetadataActionModel.rankingCoefficients,
  trainingRowsSha256: priorMetadataActionModel.trainingRowsSha256,
  trainingInitialStateClusters: priorMetadataActionModel.trainingInitialStateClusters,
  trainingInitialStateHashes: priorMetadataActionModel.trainingInitialStateHashes,
  candidateSetMode: priorMetadataActionModel.candidateSetMode,
  candidateSetScopeCounts: priorMetadataActionModel.candidateSetScopeCounts,
  incompleteCandidateSetRowCount: priorMetadataActionModel.incompleteCandidateSetRowCount,
  globalOptimalActionLabels: priorMetadataActionModel.globalOptimalActionLabels,
  candidateSetQualificationEligible: priorMetadataActionModel.candidateSetQualificationEligible,
  trainerOptions: priorMetadataActionModel.trainerOptions
};
priorMetadataActionModel.modelSha256 = Learning.digest(priorMetadataActionModelCore);
assert.equal(Learning.validateActionValueModel(priorMetadataActionModel), true,
  'version-6 models with ridge metadata but no ranking metadata remain readable');
// v6 models produced after ranking optimizer provenance was added but before
// uninformative-pair accounting have the exact two-key rankingPairBudget.
// Preserve their historical digest shape and do not manufacture a zero count.
{
  const legacyRankingBudgetModel = {
    ...model,
    rankingPairBudget: {
      potentialPairComparisonCount: model.rankingPairBudget.potentialPairComparisonCount,
      pairEpochOperations: model.rankingPairBudget.pairEpochOperations
    }
  };
  // This historical v6 shape predates the outcome-subset counters.
  delete legacyRankingBudgetModel.incompleteCandidateOutcomeRowCount;
  delete legacyRankingBudgetModel.excludedCandidateOutcomeCount;
  const legacyRankingBudgetCore = {
    policyVersion: legacyRankingBudgetModel.policyVersion,
    continuationPolicyId: legacyRankingBudgetModel.continuationPolicyId,
    continuationPolicyConfigSha256: legacyRankingBudgetModel.continuationPolicyConfigSha256,
    simulatorVersion: legacyRankingBudgetModel.simulatorVersion,
    featureNames: legacyRankingBudgetModel.featureNames,
    coefficients: legacyRankingBudgetModel.coefficients,
    rankingCoefficients: legacyRankingBudgetModel.rankingCoefficients,
    trainingRowsSha256: legacyRankingBudgetModel.trainingRowsSha256,
    trainingInitialStateClusters: legacyRankingBudgetModel.trainingInitialStateClusters,
    trainingInitialStateHashes: legacyRankingBudgetModel.trainingInitialStateHashes,
    candidateSetMode: legacyRankingBudgetModel.candidateSetMode,
    candidateSetScopeCounts: legacyRankingBudgetModel.candidateSetScopeCounts,
    incompleteCandidateSetRowCount: legacyRankingBudgetModel.incompleteCandidateSetRowCount,
    globalOptimalActionLabels: legacyRankingBudgetModel.globalOptimalActionLabels,
    candidateSetQualificationEligible: legacyRankingBudgetModel.candidateSetQualificationEligible,
    trainerOptions: legacyRankingBudgetModel.trainerOptions,
    rankingObjective: legacyRankingBudgetModel.rankingObjective,
    trainingPairComparisonCount: legacyRankingBudgetModel.trainingPairComparisonCount,
    rankingPairBudget: legacyRankingBudgetModel.rankingPairBudget,
    rankingTrainerOptions: legacyRankingBudgetModel.rankingTrainerOptions
  };
  legacyRankingBudgetModel.modelSha256 = Learning.digest(legacyRankingBudgetCore);
  assert.equal(Learning.validateActionValueModel(legacyRankingBudgetModel), true,
    'legacy v6 models with rankingTrainerOptions and the exact two-key pair budget retain their historical digest');

  assert.throws(() => Learning.validateActionValueModel({
    ...legacyRankingBudgetModel,
    rankingPairBudget: {
      ...legacyRankingBudgetModel.rankingPairBudget,
      unexpected: 1
    }
  }), error => error?.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
  'legacy two-key pair budgets reject unknown additional fields');

  const incompleteLegacyBudget = {
    ...legacyRankingBudgetModel,
    rankingPairBudget: {
      potentialPairComparisonCount: legacyRankingBudgetModel.rankingPairBudget.potentialPairComparisonCount
    }
  };
  assert.throws(() => Learning.validateActionValueModel(incompleteLegacyBudget),
    error => error?.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
    'legacy pair budgets reject missing accounting fields');

  const strippedNewAccounting = { ...model };
  const strippedBudget = { ...model.rankingPairBudget };
  delete strippedBudget.uninformativePairComparisonCount;
  strippedNewAccounting.rankingPairBudget = strippedBudget;
  assert.throws(() => Learning.validateActionValueModel(strippedNewAccounting),
    error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
    'stripping new uninformative-pair accounting cannot downgrade a newly fitted model to the legacy v6 digest');
}

const strippedNewActionModel = { ...model };
delete strippedNewActionModel.trainerOptions;
assert.throws(() => Learning.validateActionValueModel(strippedNewActionModel),
  error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'new action-value trainer metadata cannot be stripped and treated as a legacy receipt');
const strippedRankingMetadataModel = { ...model };
delete strippedRankingMetadataModel.rankingTrainerOptions;
delete strippedRankingMetadataModel.rankingPairBudget;
assert.throws(() => Learning.validateActionValueModel(strippedRankingMetadataModel),
  error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'stripping both new-only ranking fields re-enters the legacy shape but still mismatches the new model digest');

const report = Learning.evaluateActionPolicy({
  model,
  featureNames: ['score'],
  ndcgK: 5,
  rows: [
    makeRow('evaluation-root-reversed', { reverse: true }),
    makeRow('evaluation-root-correct', { reverse: false }),
    makeRow('evaluation-root-flat', { equalUtility: true }),
    makeRow('evaluation-root-partial', { complete: false })
  ]
});

assert.equal(report.rowsEvaluated, 4);
assert.equal(report.stateCount, 3,
  'only complete legal candidate sets contribute to global ranking/optimality metrics');
assert.equal(report.incompleteCandidateSetStateCount, 1);
assert.equal(report.legalCandidateSetCoverage.completeRows, 3);
assert.equal(report.legalCandidateSetCoverage.incompleteRows, 1);
assert.equal(report.legalCandidateSetCoverage.rate, 3 / 4);
assert.equal(report.globalOptimalActionLabelEligible, false,
  'a diagnostic-subset-trained model cannot qualify global-optimal labels');
assert.equal(report.selectionAudit.status, 'not_measured');
assert.equal(report.selectionAudit.illegalSelectionMeasured, false,
  'the ranking evaluator does not receive an independent runtime selector result');
assert.equal(Object.prototype.hasOwnProperty.call(report, 'illegalCandidateSelectionRate'), false,
  'a structural in-array ranker choice is not reported as an empirical zero-illegal rate');
assert.equal(report.top1OptimalActionRate, 2 / 3);
assert.equal(report.top1OptimalActionSampleCount, 3);
assert.equal(report.pairwiseActionRankingAccuracy, 0.5);
assert.equal(report.normalizedRegret.sampleCount, 2);
assert.equal(report.normalizedRegret.eligibleDenominator, 2);
assert.equal(report.zeroUtilityRangeStateCount, 1);
assert.equal(report.normalizedRegret.mean, 0.5);
assert.equal(report.normalizedRegret.p95, 0.95);
assert.equal(report.normalizedRegret.p99, 0.99);
assert.equal(report.normalizedRegret.worst, 1);
assert.equal(report.zeroUtilityRangeStateCount, 1);
assert.ok(Math.abs(report.ndcgAtK - ((1 + 1 / Math.log2(3)) / 2)) < 1e-12,
  'NDCG@5 uses min-max normalized utility gain and logarithmic rank discount');
assert.equal(report.ndcgK, 5);
assert.equal(report.globalOptimalEvaluationInitialStateClusterCount, 3);
assert.equal(report.ndcgEligibleStateCount, 2);
assert.equal(report.ndcgExcludedFlatUtilityStateCount, 1);
assert.equal(report.ndcgDisposition, 'measured');
const flatState = report.stateResults.find(row => row.rankingDisposition === 'non_discriminating_flat_utility');
assert.ok(flatState);
assert.equal(flatState.ndcgAtK, null);
assert.equal(flatState.normalizedRegret, null);
assert.equal(report.absoluteRegretSampleCount, 3);

// Evaluation roots must map to one bootstrap cluster, while multiple distinct roots
// may legitimately share a source-defined cluster.
const actionMultipleRootsInOneCluster = [
  makeRow('action-evaluation-shared-root-cluster', { decisionStateId: 'source-root-a' }),
  makeRow('action-evaluation-shared-root-cluster', { decisionStateId: 'source-root-b' }),
  makeRow('action-evaluation-separate-root-cluster', { decisionStateId: 'source-root-c' })
];
const secondActionSourceRoot = { syntheticRoot: 'distinct-source-root-in-shared-cluster' };
actionMultipleRootsInOneCluster[1].sourceInitialStateSnapshot = secondActionSourceRoot;
actionMultipleRootsInOneCluster[1].sourceInitialStateSha256 = Learning.digest(secondActionSourceRoot);
assert.equal(Learning.evaluateActionPolicy({
  model, featureNames: ['score'], rows: actionMultipleRootsInOneCluster
}).rowsEvaluated, 3);

const aliasedActionEvaluationRows = [
  makeRow('action-evaluation-alias-cluster-a', { decisionStateId: 'source-root-a' }),
  makeRow('action-evaluation-alias-cluster-b', { decisionStateId: 'source-root-b' })
];
aliasedActionEvaluationRows[1].sourceInitialStateSnapshot = aliasedActionEvaluationRows[0].sourceInitialStateSnapshot;
aliasedActionEvaluationRows[1].sourceInitialStateSha256 = aliasedActionEvaluationRows[0].sourceInitialStateSha256;
assert.throws(() => Learning.evaluateActionPolicy({
  model, featureNames: ['score'], rows: aliasedActionEvaluationRows
}), error => error && error.code === 'SELFPLAY_CLUSTER_IDENTITY_MISMATCH',
'the same source root cannot inflate action evaluation bootstrap clusters');

const malformedActionEvaluationRows = [
  makeRow('action-evaluation-malformed-cluster-a'),
  makeRow('action-evaluation-malformed-cluster-b')
];
malformedActionEvaluationRows[0].sourceInitialStateSha256 = 'not-a-sha256';
assert.throws(() => Learning.evaluateActionPolicy({
  model, featureNames: ['score'], rows: malformedActionEvaluationRows
}), /sourceInitialStateSha256 must bind the action row/);

// Multiple decision states from one source root are one independent resampling
// unit. The bootstrap must keep all those states together and remain repeatable.
const clusteredActionRows = [
  makeRow('clustered-evaluation-root-a', { decisionStateId: 'decision-1', reverse: false }),
  makeRow('clustered-evaluation-root-a', { decisionStateId: 'decision-2', reverse: true }),
  makeRow('clustered-evaluation-root-b', { decisionStateId: 'decision-1', reverse: false }),
  makeRow('clustered-evaluation-root-b', { decisionStateId: 'decision-2', reverse: false }),
  makeRow('clustered-evaluation-root-c', { decisionStateId: 'decision-1', reverse: true }),
  makeRow('clustered-evaluation-root-c', { decisionStateId: 'decision-2', equalUtility: true })
];
const clusteredActionReport = Learning.evaluateActionPolicy({
  model,
  featureNames: ['score'],
  bootstrapReplicates: 200,
  bootstrapSeed: 'synthetic-action-root-cluster-bootstrap-v1',
  rows: clusteredActionRows
});
const repeatedClusteredActionReport = Learning.evaluateActionPolicy({
  model,
  featureNames: ['score'],
  bootstrapReplicates: 200,
  bootstrapSeed: 'synthetic-action-root-cluster-bootstrap-v1',
  rows: clusteredActionRows
});
assert.equal(clusteredActionReport.rowsEvaluated, 6);
assert.equal(clusteredActionReport.stateCount, 6);
assert.equal(clusteredActionReport.evaluationInitialStateClusterCount, 3);
assert.equal(clusteredActionReport.pairedRootCount, 3,
  'pairedRootCount is the number of source-root clusters, not decision-state hashes');
assert.equal(clusteredActionReport.pairedRootRegretSamples.length, 3);
assert.ok(clusteredActionReport.pairedRootRegretSamples.every(root => root.stateCount === 2));
assert.ok(clusteredActionReport.pairedRootRegretSamples.every(root => root.scenarioCount === 4));
assert.equal(clusteredActionReport.rootClusterSamples.length, 3);
assert.ok(clusteredActionReport.rootClusterSamples.every(root => root.stateCount === 2));
assert.equal(clusteredActionReport.rootClusterBootstrap.samplingUnit, 'initialStateCluster');
assert.equal(clusteredActionReport.rootClusterBootstrap.rootClusterCount, 3);
assert.equal(clusteredActionReport.rootClusterBootstrap.requestedReplicates, 200);
assert.equal(clusteredActionReport.rootClusterBootstrap.metrics.top1OptimalActionRate.pointEstimate,
  clusteredActionReport.top1OptimalActionRate);
assert.equal(clusteredActionReport.rootClusterBootstrap.metrics.meanTerminalUtilityRegret.pointEstimate,
  clusteredActionReport.meanTerminalUtilityRegret);
assert.equal(clusteredActionReport.rootClusterBootstrap.metrics.meanPairedTerminalUtilityRegret.pointEstimate,
  clusteredActionReport.meanPairedTerminalUtilityRegret);
assert.equal(clusteredActionReport.rootClusterBootstrap.metrics.normalizedRegretP95.pointEstimate,
  clusteredActionReport.normalizedRegret.p95);
assert.equal(clusteredActionReport.rootClusterBootstrap.metrics.normalizedRegretP99.pointEstimate,
  clusteredActionReport.normalizedRegret.p99);
assert.equal(clusteredActionReport.rootClusterBootstrap.metrics.normalizedRegretWorst.pointEstimate,
  clusteredActionReport.normalizedRegret.worst);
for (const metric of [
  'top1OptimalActionRate',
  'pairwiseActionRankingAccuracy',
  'ndcgAtK',
  'normalizedRegretMean',
  'normalizedRegretP95',
  'normalizedRegretP99',
  'normalizedRegretWorst',
  'meanTerminalUtilityRegret',
  'meanPairedTerminalUtilityRegret'
]) {
  const interval = clusteredActionReport.rootClusterBootstrap.metrics[metric];
  assert.equal(interval.disposition, 'measured_root_cluster_bootstrap');
  assert.equal(typeof interval.lower95, 'number');
  assert.equal(typeof interval.upper95, 'number');
  assert.equal(interval.validReplicateCount, 200);
}
assert.deepEqual(
  clusteredActionReport.rootClusterBootstrap.metrics,
  repeatedClusteredActionReport.rootClusterBootstrap.metrics,
  'the root-cluster bootstrap is deterministic for a fixed seed and input'
);
assert.equal(clusteredActionReport.top1OptimalActionRateWilson95Basis,
  'decision_state_iid_approximation_not_root_cluster_valid');
assert.equal(clusteredActionReport.meanTerminalUtilityRegretNormal95Basis,
  'decision_state_iid_approximation_not_root_cluster_valid');
assert.throws(() => Learning.evaluateActionPolicy({
  model, featureNames: ['score'], bootstrapReplicates: 199,
  rows: [makeRow('bootstrap-invalid-root-a'), makeRow('bootstrap-invalid-root-b')]
}), /bootstrapReplicates must be an integer from 200 through 20000/);
assert.throws(() => Learning.evaluateActionPolicy({
  model, featureNames: ['score'], bootstrapSeed: '',
  rows: [makeRow('bootstrap-invalid-seed-root-a'), makeRow('bootstrap-invalid-seed-root-b')]
}), /bootstrapSeed must be a nonempty string/);

// Incomplete-only clusters do not satisfy the sample floor for complete-set
// ranking metrics, even though they remain visible in the overall coverage.
assert.throws(
  () => Learning.evaluateActionPolicy({
    model,
    featureNames: ['score'],
    rows: [
      makeRow('evaluation-only-complete-cluster'),
      makeRow('evaluation-incomplete-only-cluster', { complete: false })
    ]
  }),
  error => error && /at least two independent initial-state clusters with complete legal candidate sets/.test(error.message),
  'the independent-cluster floor is applied to the actual complete-set metric population'
);

// Flat-utility roots contain no ranking information. They remain in the
// top-1/absolute-regret denominator but are excluded from NDCG/normalized regret.
const flatReport = Learning.evaluateActionPolicy({
  model,
  featureNames: ['score'],
  bootstrapReplicates: 200,
  bootstrapSeed: 'synthetic-flat-utility-root-bootstrap-v1',
  rows: [
    makeRow('evaluation-flat-root-a', { equalUtility: true }),
    makeRow('evaluation-flat-root-b', { equalUtility: true })
  ]
});
assert.equal(flatReport.normalizedRegret.mean, null);
assert.equal(flatReport.normalizedRegret.p95, null);
assert.equal(flatReport.normalizedRegret.p99, null);
assert.equal(flatReport.normalizedRegret.worst, null);
assert.equal(flatReport.normalizedRegret.sampleCount, 0);
assert.equal(flatReport.normalizedRegret.eligibleDenominator, 0);
assert.equal(flatReport.zeroUtilityRangeStateCount, 2);
assert.equal(flatReport.normalizedRegret.disposition, 'non_discriminating_all_eligible_roots_have_zero_utility_range');
assert.equal(flatReport.zeroUtilityRangeStateCount, 2);
assert.equal(flatReport.ndcgAtK, null);
assert.equal(flatReport.ndcgEligibleStateCount, 0);
assert.equal(flatReport.ndcgExcludedFlatUtilityStateCount, 2);
assert.equal(flatReport.ndcgDisposition, 'non_discriminating_all_eligible_roots_have_zero_utility_range');
assert.equal(flatReport.top1OptimalActionRate, 1,
  'top-1 keeps its explicit tie-is-optimal semantics on flat utilities');
assert.equal(flatReport.meanTerminalUtilityRegret, 0);
assert.equal(flatReport.absoluteRegretSampleCount, 2);
assert.equal(flatReport.rootClusterBootstrap.rootClusterCount, 2);
assert.equal(flatReport.rootClusterBootstrap.metrics.top1OptimalActionRate.eligibleRootClusterCount, 2);
assert.equal(flatReport.rootClusterBootstrap.metrics.top1OptimalActionRate.validReplicateCount, 200);
for (const metric of [
  'ndcgAtK',
  'normalizedRegretMean',
  'normalizedRegretP95',
  'normalizedRegretP99',
  'normalizedRegretWorst'
]) {
  assert.equal(flatReport.rootClusterBootstrap.metrics[metric].eligibleRootClusterCount, 0);
  assert.equal(flatReport.rootClusterBootstrap.metrics[metric].lower95, null);
  assert.equal(flatReport.rootClusterBootstrap.metrics[metric].upper95, null);
  assert.equal(flatReport.rootClusterBootstrap.metrics[metric].disposition,
    'not_measured_no_eligible_root_clusters');
}

// Mixed eligibility: flat-only roots contribute to top-1/absolute regret and
// pairwise row denominators, but not NDCG/normalized-regret. A complete
// single-candidate root contributes terminal/top-1 and paired metrics but no
// pairwise comparisons.
const mixedEligibilityRows = [
  makeRow('mixed-eligible-root-a', { decisionStateId: 'a-1' }),
  makeRow('mixed-eligible-root-a', { decisionStateId: 'a-2', reverse: true }),
  makeRow('mixed-eligible-root-b', { decisionStateId: 'b-1', reverse: true }),
  makeRow('mixed-eligible-root-b', { decisionStateId: 'b-2' }),
  makeRow('mixed-flat-only-root', { decisionStateId: 'flat-1', equalUtility: true }),
  makeRow('mixed-flat-only-root', { decisionStateId: 'flat-2', equalUtility: true }),
  makeRow('mixed-single-candidate-root', { decisionStateId: 'single-1', singleCandidate: true })
];
const mixedEligibilityReport = Learning.evaluateActionPolicy({
  model,
  featureNames: ['score'],
  bootstrapReplicates: 200,
  bootstrapSeed: 'synthetic-action-mixed-eligible-roots-v1',
  rows: mixedEligibilityRows
});
const repeatedMixedEligibilityReport = Learning.evaluateActionPolicy({
  model,
  featureNames: ['score'],
  bootstrapReplicates: 200,
  bootstrapSeed: 'synthetic-action-mixed-eligible-roots-v1',
  rows: mixedEligibilityRows
});
assert.equal(mixedEligibilityReport.evaluationInitialStateClusterCount, 4);
assert.equal(mixedEligibilityReport.globalOptimalEvaluationInitialStateClusterCount, 4);
assert.equal(mixedEligibilityReport.pairedRootCount, 4);
assert.equal(mixedEligibilityReport.rootClusterBootstrap.rootClusterCount, 4);
const mixedMetricRoots = {
  top1OptimalActionRate: 4,
  pairwiseActionRankingAccuracy: 3,
  ndcgAtK: 2,
  normalizedRegretMean: 2,
  normalizedRegretP95: 2,
  normalizedRegretP99: 2,
  normalizedRegretWorst: 2,
  meanTerminalUtilityRegret: 4,
  meanPairedTerminalUtilityRegret: 4
};
for (const [metric, expectedRoots] of Object.entries(mixedMetricRoots)) {
  const interval = mixedEligibilityReport.rootClusterBootstrap.metrics[metric];
  assert.equal(interval.eligibleRootClusterCount, expectedRoots, metric + ' eligible-root denominator');
  assert.equal(interval.validReplicateCount, 200, metric + ' bootstrap replicate count');
  assert.equal(interval.disposition, 'measured_root_cluster_bootstrap');
  assert.equal(typeof interval.lower95, 'number');
  assert.equal(typeof interval.upper95, 'number');
}
assert.deepEqual(
  mixedEligibilityReport.rootClusterBootstrap.metrics,
  repeatedMixedEligibilityReport.rootClusterBootstrap.metrics,
  'metric-specific eligible-root bootstrap is deterministic for fixed inputs and seed'
);

// Strict complete-catalog models fail closed if an evaluation row is incomplete.
const strictModel = trainModel('complete_catalog_only');
assert.equal(strictModel.candidateSetQualificationEligible, true);
assert.throws(
  () => Learning.evaluateActionPolicy({
    model: strictModel,
    featureNames: ['score'],
    rows: [
      makeRow('strict-evaluation-root-a', { complete: true }),
      makeRow('strict-evaluation-root-b', { complete: false })
    ]
  }),
  error => error && error.code === 'SELFPLAY_CANDIDATE_SET_INCOMPLETE'
);

assert.throws(
  () => Learning.evaluateActionPolicy({
    model,
    featureNames: ['score'],
    ndcgK: 0,
    rows: [makeRow('invalid-cutoff-root-a'), makeRow('invalid-cutoff-root-b')]
  }),
  /ndcgK must be a positive integer/
);

function assertR273PolicyPerspectiveLabels() {
  const savedNativeRequire = global.__nativeRequire;
  const savedRequire = global.__require;
  const fakeCounterfactual = {
    SIMULATION_VERSION: 'synthetic-r273-seat-swap-test-v1',
    hashJson: value => Learning.digest(value),
    runEngineSelfPlayMatch({ scenario }) {
      return {
        row: {
          initialStateHash: Learning.digest(scenario.initialState),
          winnerSide: 'enemy',
          complete: true,
          terminal: true,
          finalStateHash: 'f'.repeat(64),
          simulatorVersion: 'synthetic-r273-seat-swap-test-v1'
        },
        trace: { decisionObservations: [], selectorAudit: {} }
      };
    }
  };
  global.__nativeRequire = require;
  global.__require = moduleId => {
    if (moduleId === 'src/strategy/strategic_counterfactual_runner.js') return fakeCounterfactual;
    if (moduleId === 'training/evaluation/engine_selfplay_elo.js') return { EngineSelfPlayElo: class EngineSelfPlayElo {} };
    if (moduleId === 'training/pipeline/engine_selfplay_learning.js') return Learning;
    if (moduleId === 'src/strategy/strategic_value_observation.js') {
      return { buildPublicStateValueObservation: (roster, side) => ({ perspectiveSide: side, rosterSize: roster.length }) };
    }
    return require(path.resolve(__dirname, '..', moduleId));
  };
  const runnerPath = require.resolve('../training/pipeline/engine_selfplay_runner.js');
  const previousRunner = require.cache[runnerPath];
  delete require.cache[runnerPath];
  try {
    const SelfPlay = require(runnerPath);
    const primaryWinnerProjection = SelfPlay.projectPrimaryActionTerminalOutcome({
      winnerSide: 'enemy',
      terminalReason: 'elimination',
      terminalUtility: 0
    }, {
      type: 'terminal',
      winnerSide: 'enemy',
      draw: false,
      outcomeKnown: true,
      reason: 'elimination'
    });
    assert.deepEqual(primaryWinnerProjection, {
      winnerSide: 'enemy',
      draw: false,
      outcomeKnown: true
    }, 'R273 uses the complete terminal trace tuple when the ranked summary omits duplicated outcome flags');
    const reasonLabelDifference = SelfPlay.projectPrimaryActionTerminalOutcome({
      winnerSide: 'enemy',
      terminalReason: 'captured_terminal_alias',
      terminalUtility: 0
    }, {
      type: 'terminal',
      winnerSide: 'enemy',
      draw: false,
      outcomeKnown: true,
      reason: 'elimination'
    });
    assert.deepEqual(reasonLabelDifference, {
      winnerSide: 'enemy',
      draw: false,
      outcomeKnown: true
    }, 'descriptive terminal reason labels do not override the authoritative outcome tuple');
    const primaryDrawProjection = SelfPlay.projectPrimaryActionTerminalOutcome({
      winnerSide: 'draw',
      terminalReason: 'captured_match_draw',
      terminalUtility: 0.5
    }, {
      type: 'terminal',
      winnerSide: 'draw',
      draw: true,
      outcomeKnown: true,
      reason: 'captured_match_draw'
    });
    assert.deepEqual(primaryDrawProjection, {
      winnerSide: 'draw',
      draw: true,
      outcomeKnown: true
    });
    assert.throws(
      () => SelfPlay.projectPrimaryActionTerminalOutcome({
        winnerSide: null, draw: null, outcomeKnown: false
      }, {
        type: 'terminal', winnerSide: null, draw: null, outcomeKnown: false
      }),
      error => error.code === 'ACTION_ORACLE_TERMINAL_OUTCOME_UNKNOWN',
      'a fully present explicit unknown terminal tuple is a candidate-local exclusion, not a draw'
    );
    for (const malformedUnknown of [
      { type: 'terminal', winnerSide: null, draw: false, outcomeKnown: false },
      { type: 'terminal', winnerSide: 'ally', draw: null, outcomeKnown: false },
      { type: 'terminal', winnerSide: null, outcomeKnown: false },
      { type: 'terminal', draw: null, outcomeKnown: false }
    ]) {
      assert.throws(
        () => SelfPlay.projectPrimaryActionTerminalOutcome({
          winnerSide: null, draw: null, outcomeKnown: false
        }, malformedUnknown),
        error => error.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
        'partial or contradictory unknown terminal tuples remain malformed'
      );
    }
    assert.throws(
      () => SelfPlay.projectPrimaryActionTerminalOutcome(
        { winnerSide: 'enemy', terminalReason: 'elimination' },
        { type: 'terminal', winnerSide: 'enemy', draw: false, reason: 'elimination' }
      ),
      error => error.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
      'a terminal trace event missing outcomeKnown remains rejected'
    );
    assert.throws(
      () => SelfPlay.projectPrimaryActionTerminalOutcome(
        { winnerSide: 'enemy', terminalReason: 'elimination', draw: true },
        { type: 'terminal', winnerSide: 'enemy', draw: false, outcomeKnown: true, reason: 'elimination' }
      ),
      error => error.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
      'contradictory ranked summary flags remain rejected'
    );
    assert.throws(
      () => SelfPlay.projectPrimaryActionTerminalOutcome(
        { winnerSide: 'enemy', terminalReason: 'elimination', draw: null },
        { type: 'terminal', winnerSide: 'enemy', draw: false, outcomeKnown: true, reason: 'elimination' }
      ),
      error => error.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
      'explicit null draw is malformed, not an omitted summary field'
    );
    assert.throws(
      () => SelfPlay.projectPrimaryActionTerminalOutcome(
        { winnerSide: 'enemy', terminalReason: 'elimination', outcomeKnown: null },
        { type: 'terminal', winnerSide: 'enemy', draw: false, outcomeKnown: true, reason: 'elimination' }
      ),
      error => error.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
      'explicit null outcomeKnown is malformed, not an omitted summary field'
    );
    assert.throws(
      () => SelfPlay.projectPrimaryActionTerminalOutcome(
        { winnerSide: 'ally', terminalReason: 'elimination' },
        { type: 'terminal', winnerSide: 'enemy', draw: false, outcomeKnown: true, reason: 'elimination' }
      ),
      error => error.code === 'ACTION_ORACLE_TERMINAL_TRACE_MISMATCH',
      'a ranked winner that disagrees with the terminal trace remains rejected'
    );
    const policyA = { id: 'seat-swap-policy-A', version: 'v1', configSha256: '1'.repeat(64), selectAction: () => 'unused' };
    const policyB = { id: 'seat-swap-policy-B', version: 'v1', configSha256: '2'.repeat(64), selectAction: () => 'unused' };
    const scenario = {
      scenarioId: 'policy-perspective-seat-swap',
      initialStateCluster: 'policy-perspective-root',
      initialState: [{ id: 'ally-1', side: 'ally' }, { id: 'enemy-1', side: 'enemy' }],
      initialActorId: 'ally-1',
      initiativeOrder: ['ally-1', 'enemy-1'],
      randomSeed: 17,
      syntheticOnly: true
    };
    const rolloutFeatureProvider = (_observation, context) => ({
      policySeatPerspective: context.policy.id === policyB.id ? 2 : 1
    });
    const declaredIdentity = {
      id: 'synthetic-r273-wpr-features',
      version: 'fixture-v1',
      configSha256: '4'.repeat(64),
      sourceSha256: '5'.repeat(64)
    };
    const pairArgs = {
      scenario,
      policyA,
      policyB,
      legalActionsProvider: () => [],
      legalActionProviderId: 'synthetic-r273-no-action-provider',
      legalActionProviderConfigHash: '3'.repeat(64),
      maxPlies: 1,
      rolloutFeatureProvider
    };
    assert.throws(() => SelfPlay.runSeatSwappedSelfPlayPair(pairArgs),
      /rolloutFeatureProviderIdentity is required/,
      'WPR feature callbacks without declared source/config identity fail closed');
    assert.throws(() => SelfPlay.runSeatSwappedSelfPlayPair({
      ...pairArgs,
      rolloutFeatureProviderIdentity: { ...declaredIdentity, sourceSha256: 'not-a-digest' }
    }), /rolloutFeatureProviderIdentity\.sourceSha256 must be a SHA-256 digest/);

    const result = SelfPlay.runSeatSwappedSelfPlayPair({
      ...pairArgs,
      rolloutFeatureProviderIdentity: declaredIdentity
    });
    const expectedIdentity = {
      schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
      ...declaredIdentity
    };
    const expectedIdentitySha256 = SelfPlay.sha256(expectedIdentity);
    assert.deepEqual(result.pair.rolloutFeatureProviderIdentity, expectedIdentity);
    assert.equal(result.pair.rolloutFeatureProviderIdentitySha256, expectedIdentitySha256);
    assert.match(result.pair.pairId, /^[a-f0-9]{64}$/);
    for (const row of result.rollouts) {
      assert.deepEqual(row.rolloutFeatureProviderIdentity, expectedIdentity);
      assert.equal(row.rolloutFeatureProviderIdentitySha256, expectedIdentitySha256);
    }
    const changedIdentity = { ...declaredIdentity, configSha256: '6'.repeat(64) };
    const changedProviderResult = SelfPlay.runSeatSwappedSelfPlayPair({
      ...pairArgs,
      rolloutFeatureProviderIdentity: changedIdentity
    });
    assert.notEqual(result.pair.pairId, changedProviderResult.pair.pairId,
      'changing the feature-provider identity changes the seat-swapped pair identity');
    const simulatorOnlyResult = SelfPlay.runSeatSwappedSelfPlayPair({
      ...pairArgs,
      rolloutFeatureProvider: null
    });
    assert.equal(simulatorOnlyResult.rollouts.length, 0);
    assert.equal(Object.prototype.hasOwnProperty.call(simulatorOnlyResult.pair, 'rolloutFeatureProviderIdentity'), false,
      'simulation-only pairs do not acquire a fictitious WPR feature-provider identity');

    const fakeEloBoard = { recordPair: () => null, leaderboard: () => [], history: [] };
    const tournament = SelfPlay.runSelfPlayTournament({
      scenarios: [scenario],
      policies: { A: policyA, B: policyB },
      legalActionsProvider: pairArgs.legalActionsProvider,
      legalActionProviderId: pairArgs.legalActionProviderId,
      legalActionProviderConfigHash: pairArgs.legalActionProviderConfigHash,
      rolloutFeatureProvider,
      rolloutFeatureProviderIdentity: declaredIdentity,
      maxPlies: 1,
      eloBoard: fakeEloBoard
    });
    assert.equal(tournament.metadata.rolloutFeatureProviderIdentitySha256, expectedIdentitySha256);
    assert.equal(tournament.pairs[0].pair.rolloutFeatureProviderIdentitySha256, expectedIdentitySha256);
    assert.ok(Object.values(tournament.rolloutsByPolicy).flat().every(
      row => row.rolloutFeatureProviderIdentitySha256 === expectedIdentitySha256
    ));

    const roundRobin = SelfPlay.runRoundRobinSelfPlayTournament({
      scenarios: [scenario],
      policies: [policyA, policyB],
      legalActionsProvider: pairArgs.legalActionsProvider,
      legalActionProviderId: pairArgs.legalActionProviderId,
      legalActionProviderConfigHash: pairArgs.legalActionProviderConfigHash,
      rolloutFeatureProvider,
      rolloutFeatureProviderIdentity: declaredIdentity,
      maxPlies: 1,
      eloBoard: fakeEloBoard
    });
    assert.equal(roundRobin.metadata.rolloutFeatureProviderIdentitySha256, expectedIdentitySha256);
    assert.equal(roundRobin.pairs[0].pair.rolloutFeatureProviderIdentitySha256, expectedIdentitySha256);
    assert.ok(Object.values(roundRobin.rolloutsByPolicy).flat().every(
      row => row.rolloutFeatureProviderIdentitySha256 === expectedIdentitySha256
    ));

    assert.deepEqual(result.rollouts.map(row => [row.policyId, row.outcome]), [
      [policyA.id, 'enemy'],
      [policyB.id, 'ally'],
      [policyB.id, 'enemy'],
      [policyA.id, 'ally']
    ], 'R273 labels outcomes relative to each policy side across both seat assignments');
  } finally {
    delete require.cache[runnerPath];
    if (previousRunner) require.cache[runnerPath] = previousRunner;
    if (savedNativeRequire === undefined) delete global.__nativeRequire;
    else global.__nativeRequire = savedNativeRequire;
    if (savedRequire === undefined) delete global.__require;
    else global.__require = savedRequire;
  }
}
assertR273PolicyPerspectiveLabels();

const syntheticWprFeatureProviderIdentity = Object.freeze({
  schema: 'veyra.engine_selfplay.rollout_feature_provider_identity.research273.v1',
  id: 'synthetic-wpr-feature-provider',
  version: 'fixture-v1',
  configSha256: 'c'.repeat(64),
  sourceSha256: 'd'.repeat(64)
});
const syntheticWprFeatureProviderIdentitySha256 = Learning.digest(syntheticWprFeatureProviderIdentity);

function makeWprRollouts(
  prefix,
  outcomes,
  rowsPerRoot = 4,
  providerIdentity = syntheticWprFeatureProviderIdentity,
  {
    policyId = 'synthetic-wpr-policy',
    policyVersion = 'synthetic-wpr-policy-v1',
    policyConfigSha256 = 'a'.repeat(64),
    simulatorVersion = 'synthetic-wpr-simulator-v1'
  } = {}
) {
  const providerIdentitySha256 = Learning.digest(providerIdentity);
  return outcomes.map((outcome, index) => {
    const cluster = prefix + '-root-' + Math.floor(index / rowsPerRoot);
    const initialStateSnapshot = { syntheticRoot: cluster };
    const features = { score: outcome === 'ally' ? 1 : outcome === 'enemy' ? -1 : 0.25 };
    return {
      provenance: { kind: 'engine_self_play', historicalWinnerLabel: false, humanActionLabels: false },
      complete: true, terminal: true, outcome,
      policyId, policyVersion, policyConfigSha256, simulatorVersion,
      deterministicNoLuck: true, initialStateCluster: cluster, initialStateSnapshot,
      initialStateSha256: Learning.digest(initialStateSnapshot), features,
      stateFeaturesSha256: Learning.digest(features),
      rolloutFeatureProviderIdentity: providerIdentity,
      rolloutFeatureProviderIdentitySha256: providerIdentitySha256
    };
  });
}

const syntheticTrainingRollouts = makeWprRollouts('wpr-training', [
  ...Array(12).fill('ally'), ...Array(12).fill('enemy'), ...Array(8).fill('draw')
]);
const syntheticWprModel = Learning.trainWpr({
  rollouts: syntheticTrainingRollouts, featureNames: ['score'],
  policyId: 'synthetic-wpr-policy', policyVersion: 'synthetic-wpr-policy-v1',
  policyConfigSha256: 'a'.repeat(64), epochs: 50
});
assert.equal(syntheticWprModel.version, 6);
assert.deepEqual(syntheticWprModel.trainerOptions, {
  epochs: 50, learningRate: 0.05, lambda: 0.01
});
assert.equal(Object.isFrozen(syntheticWprModel.trainerOptions), true,
  'the persisted trainer configuration is immutable');
assert.deepEqual(syntheticWprModel.rolloutFeatureProviderIdentity, syntheticWprFeatureProviderIdentity);
assert.equal(syntheticWprModel.rolloutFeatureProviderIdentitySha256, syntheticWprFeatureProviderIdentitySha256);
assert.equal(syntheticWprModel.outcomeTarget, 'policy_side_win_conditional_on_non_draw');

const missingProviderIdentityRows = syntheticTrainingRollouts.map(row => {
  const copy = { ...row };
  delete copy.rolloutFeatureProviderIdentity;
  delete copy.rolloutFeatureProviderIdentitySha256;
  return copy;
});
assert.throws(() => Learning.trainWpr({
  rollouts: missingProviderIdentityRows, featureNames: ['score'],
  policyId: 'synthetic-wpr-policy', policyVersion: 'synthetic-wpr-policy-v1',
  policyConfigSha256: 'a'.repeat(64), epochs: 10
}), /WPR rollout identity descriptor is missing or invalid/);
const changedProviderIdentity = {
  ...syntheticWprFeatureProviderIdentity,
  configSha256: 'e'.repeat(64)
};
const mixedProviderIdentityRows = syntheticTrainingRollouts.map((row, index) => index === 0 ? {
  ...row,
  rolloutFeatureProviderIdentity: changedProviderIdentity,
  rolloutFeatureProviderIdentitySha256: Learning.digest(changedProviderIdentity)
} : row);
assert.throws(() => Learning.trainWpr({
  rollouts: mixedProviderIdentityRows, featureNames: ['score'],
  policyId: 'synthetic-wpr-policy', policyVersion: 'synthetic-wpr-policy-v1',
  policyConfigSha256: 'a'.repeat(64), epochs: 10
}), /one immutable feature provider identity/);
const mutatedProviderDigestRows = syntheticTrainingRollouts.map((row, index) => index === 0
  ? { ...row, rolloutFeatureProviderIdentitySha256: 'f'.repeat(64) } : row);
assert.throws(() => Learning.trainWpr({
  rollouts: mutatedProviderDigestRows, featureNames: ['score'],
  policyId: 'synthetic-wpr-policy', policyVersion: 'synthetic-wpr-policy-v1',
  policyConfigSha256: 'a'.repeat(64), epochs: 10
}), /identity digest mismatch/);
assert.equal(syntheticWprModel.drawTreatment, 'excluded_from_binary_fit_and_binary_metrics');
assert.deepEqual(syntheticWprModel.trainingOutcomeCounts, {
  totalRollouts: 32, decisiveRollouts: 24, drawRollouts: 8, policySideWins: 12, opponentSideWins: 12
});
assert.equal(syntheticWprModel.trainingInitialStateClusters.length, 8);
assert.equal(syntheticWprModel.trainingDecisiveInitialStateClusterCount, 6);
assert.equal(syntheticWprModel.trainingDrawOnlyInitialStateClusterCount, 2);
assert.match(syntheticWprModel.trainingDecisiveInitialStateClustersSha256, /^[a-f0-9]{64}$/);
assert.equal(syntheticWprModel.trainingRolloutCount, 32);
assert.equal(Learning.validateWprModel(syntheticWprModel), true);

const wprTrainingArgs = {
  rollouts: syntheticTrainingRollouts,
  featureNames: ['score'],
  policyId: 'synthetic-wpr-policy',
  policyVersion: 'synthetic-wpr-policy-v1',
  policyConfigSha256: 'a'.repeat(64),
  epochs: 50,
  learningRate: 0.05,
  lambda: 0.01
};
for (const invalidOptions of [
  { epochs: 0 },
  { epochs: 1.5 },
  { epochs: '50' },
  { learningRate: 0 },
  { learningRate: Infinity },
  { learningRate: '0.05' },
  { lambda: -0.01 },
  { lambda: NaN },
  { lambda: '0.01' }
]) {
  assert.throws(() => Learning.trainWpr({ ...wprTrainingArgs, ...invalidOptions }),
    error => error?.code === 'SELFPLAY_WPR_TRAINER_OPTIONS_INVALID',
    'invalid WPR trainer options are rejected before training');
}

const tamperedWprTrainerOptions = {
  ...syntheticWprModel,
  trainerOptions: { ...syntheticWprModel.trainerOptions, epochs: 51 }
};
assert.throws(() => Learning.validateWprModel(tamperedWprTrainerOptions),
  error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'the model digest binds the exact WPR trainer options');
const incompleteWprTrainerOptions = {
  ...syntheticWprModel,
  trainerOptions: { epochs: 50, learningRate: 0.05 }
};
assert.throws(() => Learning.validateWprModel(incompleteWprTrainerOptions),
  error => error?.code === 'SELFPLAY_WPR_TRAINER_OPTIONS_INVALID',
  'partial trainer settings cannot pass as a frozen configuration');

// Preserve historical version-6 model receipts that predate both the
// optional trainer-options metadata and the later root-to-cluster identity map.
// Newly trained models bind both fields into their digest and cannot have them
// stripped to masquerade as one of these historical receipt shapes.
const legacyWprModel = { ...syntheticWprModel };
delete legacyWprModel.trainerOptions;
delete legacyWprModel.trainingRootIdentities;
const legacyWprModelCore = {
  policyId: legacyWprModel.policyId,
  policyVersion: legacyWprModel.policyVersion,
  policyConfigSha256: legacyWprModel.policyConfigSha256,
  simulatorVersion: legacyWprModel.simulatorVersion,
  rolloutFeatureProviderIdentity: legacyWprModel.rolloutFeatureProviderIdentity,
  rolloutFeatureProviderIdentitySha256: legacyWprModel.rolloutFeatureProviderIdentitySha256,
  featureNames: legacyWprModel.featureNames,
  coefficients: legacyWprModel.coefficients,
  outcomeTarget: legacyWprModel.outcomeTarget,
  drawTreatment: legacyWprModel.drawTreatment,
  trainingOutcomeCounts: legacyWprModel.trainingOutcomeCounts,
  trainingDecisiveInitialStateClusterCount: legacyWprModel.trainingDecisiveInitialStateClusterCount,
  trainingDecisiveInitialStateClustersSha256: legacyWprModel.trainingDecisiveInitialStateClustersSha256,
  trainingDrawOnlyInitialStateClusterCount: legacyWprModel.trainingDrawOnlyInitialStateClusterCount,
  trainingRowsSha256: legacyWprModel.trainingRowsSha256,
  trainingInitialStateClusters: legacyWprModel.trainingInitialStateClusters,
  trainingInitialStateHashes: legacyWprModel.trainingInitialStateHashes
};
legacyWprModel.modelSha256 = Learning.digest(legacyWprModelCore);
assert.equal(Learning.validateWprModel(legacyWprModel), true,
  'legacy v6 receipts without the optional trainer metadata remain readable');
assert.equal(Learning.predictWpr(legacyWprModel, { score: 0.25 }),
  Learning.predictWpr(syntheticWprModel, { score: 0.25 }));
const missingTrainerOptionsFromNewModel = { ...syntheticWprModel };
delete missingTrainerOptionsFromNewModel.trainerOptions;
assert.throws(() => Learning.validateWprModel(missingTrainerOptionsFromNewModel),
  error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'new model trainer metadata cannot be stripped and treated as a legacy receipt');
const missingRootMapFromNewModel = { ...syntheticWprModel };
delete missingRootMapFromNewModel.trainingRootIdentities;
assert.throws(() => Learning.validateWprModel(missingRootMapFromNewModel),
  error => error?.code === 'SELFPLAY_MODEL_DIGEST_MISMATCH',
  'new model root-to-cluster identity metadata cannot be stripped and treated as a legacy receipt');

assert.throws(() => Learning.trainWpr({
  rollouts: makeWprRollouts('wpr-insufficient', [
    ...Array(10).fill('ally'), ...Array(9).fill('enemy'), ...Array(5).fill('draw')
  ]),
  featureNames: ['score'], policyId: 'synthetic-wpr-policy',
  policyVersion: 'synthetic-wpr-policy-v1', policyConfigSha256: 'a'.repeat(64), epochs: 10
}), /at least 20 decisive non-draw rollouts/);

const syntheticWprEvaluationRows = makeWprRollouts('wpr-evaluation', [
  'ally','enemy','draw','ally','enemy', 'draw','ally','enemy','draw','draw'
], 5);
const syntheticWprEvaluation = Learning.evaluateWpr({
  model: syntheticWprModel,
  rollouts: syntheticWprEvaluationRows
});
const wprMultipleRootsInOneCluster = makeWprRollouts('wpr-evaluation-shared-root-cluster', [
  'ally','enemy','draw','ally','enemy', 'draw','ally','enemy','draw','draw'
], 5);
const secondWprSourceRoot = { syntheticRoot: 'distinct-source-root-in-shared-wpr-cluster' };
wprMultipleRootsInOneCluster[1].initialStateSnapshot = secondWprSourceRoot;
wprMultipleRootsInOneCluster[1].initialStateSha256 = Learning.digest(secondWprSourceRoot);
assert.equal(Learning.evaluateWpr({
  model: syntheticWprModel, rollouts: wprMultipleRootsInOneCluster
}).initialStateClusterCount, 2);

const aliasedWprEvaluationRows = makeWprRollouts('wpr-evaluation-alias-cluster', [
  'ally','enemy','draw','ally','enemy', 'draw','ally','enemy','draw','draw'
], 5);
aliasedWprEvaluationRows[5].initialStateSnapshot = aliasedWprEvaluationRows[0].initialStateSnapshot;
aliasedWprEvaluationRows[5].initialStateSha256 = aliasedWprEvaluationRows[0].initialStateSha256;
assert.throws(() => Learning.evaluateWpr({
  model: syntheticWprModel, rollouts: aliasedWprEvaluationRows
}), error => error && error.code === 'SELFPLAY_CLUSTER_IDENTITY_MISMATCH',
'the same source root cannot inflate WPR evaluation bootstrap clusters');

const malformedWprEvaluationRows = makeWprRollouts('wpr-evaluation-malformed-root', [
  'ally','enemy','draw','ally','enemy', 'draw','ally','enemy','draw','draw'
], 5);
malformedWprEvaluationRows[0].initialStateSha256 = 'not-a-sha256';
assert.throws(() => Learning.evaluateWpr({
  model: syntheticWprModel, rollouts: malformedWprEvaluationRows
}), /initialStateSha256 must bind the rollout/);
assert.throws(() => Learning.evaluateWpr({
  model: syntheticWprModel,
  rollouts: makeWprRollouts('wpr-evaluation-provider-mismatch', [
    'ally','enemy','draw','ally','enemy', 'draw','ally','enemy','draw','draw'
  ], 5, changedProviderIdentity)
}), /evaluation feature provider identity does not match/);
assert.equal(syntheticWprEvaluation.outcomeTarget, 'policy_side_win_conditional_on_non_draw');
assert.equal(syntheticWprEvaluation.drawTreatment, 'excluded_from_binary_fit_and_binary_metrics');
assert.equal(syntheticWprEvaluation.rolloutStateCount, 10);
assert.equal(syntheticWprEvaluation.count, 6);
assert.equal(syntheticWprEvaluation.decisiveOutcomeCount, 6);
assert.equal(syntheticWprEvaluation.drawCount, 4);
assert.equal(syntheticWprEvaluation.policySideWinCount, 3);
assert.equal(syntheticWprEvaluation.opponentSideWinCount, 3);
assert.equal(syntheticWprEvaluation.policySideWinPrevalence, 0.5);
assert.equal(syntheticWprEvaluation.initialStateClusterCount, 2);
assert.equal(syntheticWprEvaluation.decisiveInitialStateClusterCount, 2);
assert.equal(syntheticWprEvaluation.drawOnlyInitialStateClusterCount, 0);
assert.match(syntheticWprEvaluation.decisiveInitialStateClustersSha256, /^[a-f0-9]{64}$/);
assert.equal(syntheticWprEvaluation.drawRate, 0.4);
assert.deepEqual(syntheticWprEvaluation.evaluationOutcomeCounts, {
  totalRollouts: 10, decisiveRollouts: 6, drawRollouts: 4, policySideWins: 3, opponentSideWins: 3
});
const wprEvaluator = Learning.createWprOutcomeEvaluator({
  model: syntheticWprModel, featureProvider: observation => observation
});
assert.equal(wprEvaluator.outcomeTarget, 'policy_side_win_conditional_on_non_draw');
assert.equal(wprEvaluator.evaluate({ score: 1 }).outcomeTarget, 'policy_side_win_conditional_on_non_draw');



const evaluationWithDrawOnlyRoot = Learning.evaluateWpr({
  model: syntheticWprModel,
  rollouts: makeWprRollouts('wpr-evaluation-with-draw-only-root', [
    'ally','enemy','ally','enemy','draw'
  ], 2)
});
assert.equal(evaluationWithDrawOnlyRoot.initialStateClusterCount, 3);
assert.equal(evaluationWithDrawOnlyRoot.decisiveInitialStateClusterCount, 2);
assert.equal(evaluationWithDrawOnlyRoot.drawOnlyInitialStateClusterCount, 1);
assert.equal(evaluationWithDrawOnlyRoot.drawCount, 1);

const oneDecisiveTrainingRoot = makeWprRollouts('wpr-one-decisive-training-root', [
  ...Array(10).fill('ally'), ...Array(10).fill('enemy')
], 20);
const drawOnlyTrainingRoots = makeWprRollouts('wpr-draw-only-training-roots', Array(4).fill('draw'), 1);
assert.equal(new Set([...oneDecisiveTrainingRoot, ...drawOnlyTrainingRoots].map(row => row.initialStateCluster)).size, 5);
assert.equal(new Set(oneDecisiveTrainingRoot.filter(row => row.outcome !== 'draw').map(row => row.initialStateCluster)).size, 1);
assert.throws(() => Learning.trainWpr({
  rollouts: [...oneDecisiveTrainingRoot, ...drawOnlyTrainingRoots],
  featureNames: ['score'],
  policyId: 'synthetic-wpr-policy',
  policyVersion: 'synthetic-wpr-policy-v1',
  policyConfigSha256: 'a'.repeat(64),
  epochs: 10
}), /at least five independent initial-state clusters with decisive non-draw outcomes/);

const oneDecisiveEvaluationRoot = makeWprRollouts('wpr-one-decisive-evaluation-root', ['ally', 'enemy'], 2);
const drawOnlyEvaluationRoot = makeWprRollouts('wpr-draw-only-evaluation-root', ['draw'], 1);
assert.equal(new Set([...oneDecisiveEvaluationRoot, ...drawOnlyEvaluationRoot].map(row => row.initialStateCluster)).size, 2);
assert.equal(new Set([...oneDecisiveEvaluationRoot, ...drawOnlyEvaluationRoot]
  .filter(row => row.outcome !== 'draw').map(row => row.initialStateCluster)).size, 1);
assert.throws(() => Learning.evaluateWpr({
  model: syntheticWprModel,
  rollouts: [...oneDecisiveEvaluationRoot, ...drawOnlyEvaluationRoot]
}), /at least two independent initial-state clusters with decisive non-draw outcomes/);

const tamperedWprModel = {
  ...syntheticWprModel,
  trainingOutcomeCounts: { ...syntheticWprModel.trainingOutcomeCounts, drawRollouts: 7 }
};
assert.throws(() => Learning.validateWprModel(tamperedWprModel),
  error => error && error.code === 'SELFPLAY_WPR_OUTCOME_COUNTS_INVALID');
assert.throws(() => Learning.validateWprModel({
  ...syntheticWprModel, outcomeTarget: 'ally_win_unconditional'
}), error => error && error.code === 'SELFPLAY_WPR_OUTCOME_CONTRACT_INVALID');
assert.throws(() => Learning.evaluateWpr({
  model: syntheticWprModel,
  rollouts: makeWprRollouts('wpr-all-draw-eval', Array(8).fill('draw'))
}), /no decisive non-draw outcomes/);


const previousGlobalRequireForPublicWpr = global.__require;
const previousGlobalNativeRequireForPublicWpr = global.__nativeRequire;
const previousNativeRequireForPublicWpr = global.nativeRequire;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
global.__nativeRequire = require;
global.nativeRequire = require;
try {
  const PublicValueObservation = require('../src/strategy/strategic_value_observation.js');
  const PublicStateWinFeatures = require('../training/wpr/policy_win_features.js');
  const StrategicObservation = require('../src/strategy/strategic_observation.js');
  const PolicyRuntime = require('../src/strategy/policy_runtime.js');
  const OwnerPrivateActionValueResearch =
    require('../training/pipeline/owner_private_action_value_research.js');
  const GameClientState = require('../runtime/adapters/game_client_state_adapter.js');
  const SourceResponseIdentity = require('../runtime/adapters/source_response_identity.js');
  const CurrentViewerSkillDescriptorMetadata =
    require('../src/actions/current_viewer_skill_descriptor_metadata.js');
  const makePublicUnit = (id, side, overrides = {}) => {
    const values = {
      hp: 80, maxHP: 100, alive: true, shield: 20,
      tokens: 25, tokensMax: 100, resource: 40, resourceMax: 100,
      damageDealt: 50, poisonTurns: 1, bleedStacks: 0, bleedTurns: 0,
      burnTurns: 0, stunTurns: 0, tauntTurnsRemaining: 0, debuffCount: 1
    };
    return {
      id, side, position: 1, class: 'Warrior', role: 'tank',
      ...values, ...overrides,
      effects: [{ kind: 'private-effect-label', stacks: 3, turns: 2 }],
      attackCore: 9999, critChance: 1, username: 'private-participant'
    };
  };
  const publicRoster = [
    makePublicUnit('private-self-id', 'ally', { hp: 80, maxHP: 100, alive: true }),
    makePublicUnit('private-opponent-id', 'enemy', {
      hp: 100, maxHP: 200, alive: true, shield: 30,
      tokens: 50, tokensMax: 200, resource: 100, resourceMax: 200,
      damageDealt: 50, poisonTurns: 2
    })
  ];
  const observation = PublicValueObservation.buildPublicStateValueObservation(publicRoster, 'ally');
  assert.equal(observation.schema, 'veyra_public_state_value_observation_v3');
  assert.ok(observation.units.every(unit => !Object.prototype.hasOwnProperty.call(unit, 'id')));
  assert.ok(observation.units.every(unit => !Object.prototype.hasOwnProperty.call(unit, 'actorPrivate')));
  const publicFeatures = PublicStateWinFeatures.buildPublicStateWinFeatures(observation);
  assert.deepEqual(Object.keys(publicFeatures), [...PublicStateWinFeatures.PUBLIC_STATE_WIN_FEATURE_NAMES]);
  assert.ok(Object.values(publicFeatures).every(Number.isFinite));
  assert.equal(publicFeatures.self_hp_fraction_mean, 0.8);
  assert.equal(publicFeatures.opponent_hp_fraction_mean, 0.5);
  assert.ok(Math.abs(publicFeatures.hp_fraction_mean_diff - 0.3) < 1e-12);
  assert.equal(publicFeatures.self_shield_fraction_of_max_hp, 0.2);
  assert.equal(publicFeatures.opponent_shield_fraction_of_max_hp, 0.15);
  assert.equal(publicFeatures.self_resource_fraction_mean, 0.4);
  assert.equal(publicFeatures.opponent_resource_fraction_mean, 0.5);
  assert.equal(publicFeatures.self_damage_dealt_per_max_hp_mean, 0.5);
  assert.equal(publicFeatures.opponent_damage_dealt_per_max_hp_mean, 0.25);
  assert.equal(publicFeatures.self_poison_turns_mean, 1);
  assert.equal(publicFeatures.opponent_poison_turns_mean, 2);
  const featureText = JSON.stringify(publicFeatures);
  for (const forbidden of [
    'private-self-id', 'private-opponent-id', 'private-participant',
    'private-effect-label', 'attackCore', 'critChance', 'username'
  ]) assert.equal(featureText.includes(forbidden), false, 'WPR features must not contain ' + forbidden);

  const enemyPerspectiveObservation =
    PublicValueObservation.buildPublicStateValueObservation(publicRoster, 'enemy');
  const enemyPerspectiveFeatures =
    PublicStateWinFeatures.buildPublicStateWinFeatures(enemyPerspectiveObservation);
  assert.equal(enemyPerspectiveFeatures.self_hp_fraction_mean, publicFeatures.opponent_hp_fraction_mean);
  assert.equal(enemyPerspectiveFeatures.opponent_hp_fraction_mean, publicFeatures.self_hp_fraction_mean);
  assert.equal(enemyPerspectiveFeatures.hp_fraction_mean_diff, -publicFeatures.hp_fraction_mean_diff,
    'the numeric feature vector must be symmetric under a side swap');

  const missingOptionalRoster = [
    makePublicUnit('private-self-id', 'ally'),
    makePublicUnit('private-opponent-id', 'enemy')
  ];
  delete missingOptionalRoster[0].shield;
  delete missingOptionalRoster[1].tokensMax;
  delete missingOptionalRoster[1].tokens;
  const missingOptionalObservation =
    PublicValueObservation.buildPublicStateValueObservation(missingOptionalRoster, 'ally');
  const missingOptionalFeatures =
    PublicStateWinFeatures.buildPublicStateWinFeatures(missingOptionalObservation);
  assert.equal(missingOptionalFeatures.self_shield_fraction_of_max_hp, 0);
  assert.equal(missingOptionalFeatures.self_shield_known_fraction, 0);
  assert.equal(missingOptionalFeatures.shield_fraction_of_max_hp_diff_known, 0);
  assert.equal(missingOptionalFeatures.opponent_tokens_fraction_mean, 0);
  assert.equal(missingOptionalFeatures.opponent_tokens_known_fraction, 0);

  const malformedPublicRoster = [
    makePublicUnit('private-self-id', 'ally', { shield: '20' }),
    makePublicUnit('private-opponent-id', 'enemy')
  ];
  assert.throws(() => PublicStateWinFeatures.buildPublicStateWinFeatures(
    PublicValueObservation.buildPublicStateValueObservation(malformedPublicRoster, 'ally')
  ), /shield must be an explicit finite nonnegative number/);
  const inconsistentAliveRoster = [
    makePublicUnit('private-self-id', 'ally', { hp: 0, alive: true }),
    makePublicUnit('private-opponent-id', 'enemy')
  ];
  assert.throws(() => PublicStateWinFeatures.buildPublicStateWinFeatures(
    PublicValueObservation.buildPublicStateValueObservation(inconsistentAliveRoster, 'ally')
  ), /alive must agree with positive HP/);
  assert.throws(() => PublicStateWinFeatures.buildPublicStateWinFeatures({
    ...observation, schema: 'untrusted_observation_schema'
  }), /veyra_public_state_value_observation_v3 public state/);
  assert.throws(() => PublicStateWinFeatures.buildPublicStateWinFeatures({
    ...observation,
    units: [
      observation.units[0],
      { ...observation.units[0], hp: observation.units[0].hp / 2 },
      observation.units[1]
    ]
  }), /duplicate structural unit references/);

  // Exercise the second declared population shape through the same
  // public-state projection and feature provider.
  const allyHp5v5 = [100, 80, 60, 40, 20];
  const enemyHp5v5 = [100, 100, 0, 50, 0];
  const roster5v5 = [
    ...allyHp5v5.map((hp, index) => {
      const unit = makePublicUnit('private-ally-' + (index + 1), 'ally', {
        position: index + 1, hp, maxHP: 100, alive: hp > 0
      });
      if (index < 2) delete unit.shield;
      return unit;
    }),
    ...enemyHp5v5.map((hp, index) => makePublicUnit('private-enemy-' + (index + 1), 'enemy', {
      position: index + 1, hp, maxHP: 100, alive: hp > 0
    }))
  ];
  const observation5v5 =
    PublicValueObservation.buildPublicStateValueObservation(roster5v5, 'ally');
  const features5v5 = PublicStateWinFeatures.buildPublicStateWinFeatures(observation5v5);
  assert.equal(features5v5.self_unit_count, 5);
  assert.equal(features5v5.opponent_unit_count, 5);
  assert.equal(features5v5.self_hp_fraction_mean, 0.6);
  assert.equal(features5v5.opponent_hp_fraction_mean, 0.5);
  assert.equal(features5v5.self_alive_fraction, 1);
  assert.equal(features5v5.opponent_alive_fraction, 0.6);
  assert.equal(features5v5.self_shield_known_fraction, 0.6);
  assert.equal(features5v5.self_shield_fraction_of_max_hp, 0.2);
  assert.ok(Object.values(features5v5).every(Number.isFinite));
  assert.deepEqual(features5v5,
    PublicStateWinFeatures.buildPublicStateWinFeatures(observation5v5),
    'the 5v5 numeric feature vector must be deterministic');

  const mixedMaxHp = [100, 200, 100, 200, 100];
  const mixedDamage = [50, 20, 10, 100, 0];
  const mixedHpFractions = [0.8, 0.7, 0.6, 0.5, 0.4];
  const mixedMaxHpRoster = [
    ...mixedMaxHp.map((maxHP, index) => makePublicUnit('mixed-ally-' + index, 'ally', {
      position: index + 1,
      maxHP,
      hp: maxHP * mixedHpFractions[index],
      alive: true,
      damageDealt: mixedDamage[index]
    })),
    ...mixedMaxHp.map((maxHP, index) => makePublicUnit('mixed-enemy-' + index, 'enemy', {
      position: index + 1,
      maxHP,
      hp: maxHP * 0.5,
      alive: true,
      damageDealt: 0
    }))
  ];
  const mixedMaxHpObservation =
    PublicValueObservation.buildPublicStateValueObservation(mixedMaxHpRoster, 'ally');
  const mixedMaxHpFeatures =
    PublicStateWinFeatures.buildPublicStateWinFeatures(mixedMaxHpObservation);
  const arithmeticMeanDamageRatio = [0.5, 0.1, 0.1, 0.5, 0].reduce((sum, value) => sum + value, 0) / 5;
  const maxHpWeightedDamageRatio = mixedDamage.reduce((sum, value) => sum + value, 0)
    / mixedMaxHp.reduce((sum, value) => sum + value, 0);
  assert.equal(mixedMaxHpFeatures.self_damage_dealt_per_max_hp_mean, arithmeticMeanDamageRatio);
  assert.notEqual(arithmeticMeanDamageRatio, maxHpWeightedDamageRatio,
    'mixed maxHP values must distinguish arithmetic from maxHP-weighted damage normalization');
  assert.equal(mixedMaxHpFeatures.self_damage_dealt_per_max_hp_mean_known_fraction, 1);

  const unbalanced5v5Observation =
    PublicValueObservation.buildPublicStateValueObservation(roster5v5.slice(1), 'ally');
  assert.throws(() => PublicStateWinFeatures.buildPublicStateWinFeatures(unbalanced5v5Observation),
    /supported balanced 1v1 or 5v5 roster/);

  const providerRegistry = require('../build/module-registry.json');
  const providerEntry = providerRegistry.modules.find(row =>
    row.id === 'training/wpr/policy_win_features.js');
  assert.ok(providerEntry && /^[a-f0-9]{64}$/.test(providerEntry.sha256),
    'the feature provider source digest must be pinned by the module registry');
  const providerIdentity = PublicStateWinFeatures.createPublicStateWinFeatureProviderIdentity({
    sourceSha256: providerEntry.sha256
  });
  assert.equal(providerIdentity.id, 'veyra-public-state-win-features');
  assert.equal(providerIdentity.version, '1.0.0');
  assert.equal(providerIdentity.configSha256,
    Learning.digest(PublicStateWinFeatures.PUBLIC_STATE_WIN_FEATURE_CONFIG));
  assert.equal(providerIdentity.sourceSha256, providerEntry.sha256);

  // Exercise the existing R273 feature-provider adapter with a synthetic
  // match/decision record. This calls the pure row builder only: no simulator
  // match is run, no rollout artifact is written, and no model is trained.
  const R273 = require('../training/pipeline/engine_selfplay_runner.js');
  const runtimeSimulatorVersion = require('../src/strategy/strategic_counterfactual_runner.js').SIMULATION_VERSION;

  // Research274 candidate-composition boundary: the action-value model remains
  // trained against the frozen continuation baseline, while the WPR model is
  // selected only by the separate candidate policy identity. All rows and
  // rollouts below are synthetic in-memory fixtures; no project roots execute.
  const runtimeCandidatePolicy = {
    id: 'synthetic-r274-research-candidate',
    version: 'candidate-v1',
    configSha256: 'b'.repeat(64)
  };
  const runtimeContinuationPolicy = { ...CONTINUATION };
  const runtimeActionModel = trainModel(
    'known_subset_diagnostic',
    1,
    runtimeSimulatorVersion,
    runtimeContinuationPolicy
  );
  assert.equal(runtimeActionModel.candidateSetMode, 'known_subset_diagnostic');
  assert.equal(runtimeActionModel.candidateSetQualificationEligible, false);

  function trainRuntimeWprModel({
    policy = runtimeCandidatePolicy,
    providerIdentity = syntheticWprFeatureProviderIdentity,
    simulatorVersion = runtimeSimulatorVersion,
    prefix = 'r274-runtime-candidate-wpr'
  } = {}) {
    const rollouts = makeWprRollouts(prefix, [
      ...Array(12).fill('ally'),
      ...Array(12).fill('enemy'),
      ...Array(8).fill('draw')
    ], 4, providerIdentity, {
      policyId: policy.id,
      policyVersion: policy.version,
      policyConfigSha256: policy.configSha256,
      simulatorVersion
    });
    return Learning.trainWpr({
      rollouts,
      featureNames: ['score'],
      policyId: policy.id,
      policyVersion: policy.version,
      policyConfigSha256: policy.configSha256,
      epochs: 30
    });
  }

  const runtimeCandidateWprModel = trainRuntimeWprModel();
  const runtimeBaselineWprModel = trainRuntimeWprModel({
    policy: runtimeContinuationPolicy,
    prefix: 'r274-runtime-baseline-wpr'
  });
  const candidatePolicyKey = R273.policyKey(runtimeCandidatePolicy);
  const baselinePolicyKey = R273.policyKey(runtimeContinuationPolicy);
  const runtimeArtifacts = {
    schema: 'veyra.engine_selfplay_models_research274.v1',
    promotion: { qualified: false },
    actionValue: { model: runtimeActionModel },
    wprByPolicy: {
      [candidatePolicyKey]: { model: runtimeCandidateWprModel },
      [baselinePolicyKey]: { model: runtimeBaselineWprModel }
    }
  };
  const runtimeActionFeatureProvider = (_observation, candidate) => ({
    score: Number.isFinite(candidate?.features?.score) ? candidate.features.score : 0
  });
  const runtimeWprFeatureProvider = observation => ({ score: observation.score });

  assert.throws(() => R273.createTrainedPolicyRuntime({
    artifacts: runtimeArtifacts,
    policy: runtimeCandidatePolicy,
    actionValueContinuationPolicy: runtimeContinuationPolicy,
    actionFeatureProvider: runtimeActionFeatureProvider,
    wprFeatureProvider: runtimeWprFeatureProvider,
    wprFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    wprFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256
  }), error => error?.code === 'ENGINE_SELF_PLAY_MODEL_NOT_QUALIFIED',
  'a valid Research274 candidate still requires explicit research opt-in by default');

  const candidateRuntime = R273.createTrainedPolicyRuntime({
    artifacts: runtimeArtifacts,
    policy: runtimeCandidatePolicy,
    actionValueContinuationPolicy: runtimeContinuationPolicy,
    actionFeatureProvider: runtimeActionFeatureProvider,
    wprFeatureProvider: runtimeWprFeatureProvider,
    wprFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    wprFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    allowResearchCandidate: true
  });
  assert.deepEqual({
    id: candidateRuntime.policy.id,
    version: candidateRuntime.policy.version,
    configSha256: candidateRuntime.policy.configSha256
  }, runtimeCandidatePolicy, 'the returned simulator policy is the exact candidate descriptor');
  assert.deepEqual(candidateRuntime.actionValueContinuationPolicy, runtimeContinuationPolicy);
  assert.equal(candidateRuntime.actionValueModel.continuationPolicyId, runtimeContinuationPolicy.id);
  assert.equal(candidateRuntime.actionValueModel.policyVersion, runtimeContinuationPolicy.version);
  assert.equal(candidateRuntime.actionValueModel.continuationPolicyConfigSha256,
    runtimeContinuationPolicy.configSha256,
    'the action-value model remains bound to the separately declared continuation baseline');
  assert.equal(candidateRuntime.actionValueModel.candidateSetMode, 'known_subset_diagnostic');
  assert.equal(candidateRuntime.actionValueModel.candidateSetQualificationEligible, false);
  assert.equal(candidateRuntime.wprModel.modelSha256, runtimeCandidateWprModel.modelSha256,
    'WPR is loaded from the exact candidate policy key, not the baseline WPR entry');
  assert.notEqual(candidateRuntime.wprModel.modelSha256, runtimeBaselineWprModel.modelSha256);
  assert.deepEqual(candidateRuntime.wprFeatureProviderBinding.identity,
    runtimeCandidateWprModel.rolloutFeatureProviderIdentity);
  assert.equal(candidateRuntime.wprFeatureProviderBinding.identitySha256,
    runtimeCandidateWprModel.rolloutFeatureProviderIdentitySha256);
  assert.equal(candidateRuntime.outcomeEvaluator.version, runtimeCandidatePolicy.version);
  assert.equal(candidateRuntime.outcomeEvaluator.evaluate({ score: 0.25 }).modelSha256,
    runtimeCandidateWprModel.modelSha256,
    'the candidate WPR evaluator retains the selected candidate model identity');
  assert.deepEqual(candidateRuntime.qualification, {
    status: 'research_candidate_only',
    productionQualified: false,
    simulatorRelative: true,
    liveTransferEstablished: false
  });
  assert.equal(Object.isFrozen(candidateRuntime), true);
  assert.equal(Object.isFrozen(candidateRuntime.policy), true);
  assert.equal(Object.isFrozen(candidateRuntime.strategyOptions), true);
  assert.equal(Object.isFrozen(candidateRuntime.actionValueModel), true);
  assert.equal(Object.isFrozen(candidateRuntime.actionValueModel.trainerOptions), true);
  assert.equal(Object.isFrozen(candidateRuntime.wprModel), true);
  assert.equal(Object.isFrozen(candidateRuntime.wprModel.rolloutFeatureProviderIdentity), true);
  assert.equal(Object.isFrozen(candidateRuntime.wprModel.trainingOutcomeCounts), true);
  assert.equal(Object.isFrozen(candidateRuntime.wprFeatureProviderBinding.identity), true);
  assert.notStrictEqual(candidateRuntime.wprModel, runtimeCandidateWprModel,
    'runtime artifacts are detached immutable snapshots, not aliases to trainer outputs');
  assert.notStrictEqual(candidateRuntime.wprModel.rolloutFeatureProviderIdentity,
    runtimeCandidateWprModel.rolloutFeatureProviderIdentity);
  assert.equal(Object.isFrozen(runtimeCandidateWprModel.rolloutFeatureProviderIdentity), false,
    'snapshot freezing does not mutate/freeze the caller-owned trainer artifact');
  assert.throws(() => {
    candidateRuntime.wprModel.rolloutFeatureProviderIdentity.configSha256 = 'f'.repeat(64);
  }, TypeError, 'nested WPR provider identity data is immutable');
  assert.throws(() => {
    candidateRuntime.wprModel.trainingOutcomeCounts.drawRollouts = 0;
  }, TypeError, 'nested WPR outcome metadata is immutable');

  assert.throws(() => R273.createTrainedPolicyRuntime({
    artifacts: {
      ...runtimeArtifacts,
      wprByPolicy: { [baselinePolicyKey]: { model: runtimeBaselineWprModel } }
    },
    policy: runtimeCandidatePolicy,
    actionValueContinuationPolicy: runtimeContinuationPolicy,
    actionFeatureProvider: runtimeActionFeatureProvider,
    wprFeatureProvider: runtimeWprFeatureProvider,
    wprFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    wprFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    allowResearchCandidate: true
  }), /WPR model must belong to this exact frozen policy/,
  'a continuation-baseline WPR cannot substitute for a missing candidate-keyed WPR');

  assert.throws(() => R273.createTrainedPolicyRuntime({
    artifacts: {
      ...runtimeArtifacts,
      actionValue: { model: trainModel('known_subset_diagnostic', 1, runtimeSimulatorVersion, {
        id: 'different-continuation', version: runtimeContinuationPolicy.version,
        configSha256: 'e'.repeat(64)
      }) }
    },
    policy: runtimeCandidatePolicy,
    actionValueContinuationPolicy: runtimeContinuationPolicy,
    actionFeatureProvider: runtimeActionFeatureProvider,
    wprFeatureProvider: runtimeWprFeatureProvider,
    wprFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    wprFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    allowResearchCandidate: true
  }), /action-value model provenance must match/,
  'a candidate runtime cannot attach an action model trained against another continuation');

  for (const [label, changedIdentity] of [
    ['same-schema-different-config', {
      ...syntheticWprFeatureProviderIdentity, configSha256: 'e'.repeat(64)
    }],
    ['same-schema-different-source', {
      ...syntheticWprFeatureProviderIdentity, sourceSha256: 'f'.repeat(64)
    }]
  ]) {
    assert.throws(() => R273.createTrainedPolicyRuntime({
      artifacts: runtimeArtifacts,
      policy: runtimeCandidatePolicy,
      actionValueContinuationPolicy: runtimeContinuationPolicy,
      actionFeatureProvider: runtimeActionFeatureProvider,
      wprFeatureProvider: runtimeWprFeatureProvider,
      wprFeatureProviderIdentity: changedIdentity,
      wprFeatureProviderIdentitySha256: Learning.digest(changedIdentity),
      allowResearchCandidate: true
    }), error => error?.code === 'R274_WPR_FEATURE_PROVIDER_IDENTITY_MISMATCH',
    label + ': matching feature keys/schema do not permit a different WPR provider semantic identity');
  }

  assert.throws(() => R273.createTrainedPolicyRuntime({
    artifacts: runtimeArtifacts,
    policy: runtimeCandidatePolicy,
    actionValueContinuationPolicy: runtimeContinuationPolicy,
    actionFeatureProvider: runtimeActionFeatureProvider,
    wprFeatureProvider: runtimeWprFeatureProvider,
    wprFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    wprFeatureProviderIdentitySha256: '0'.repeat(64),
    allowResearchCandidate: true
  }), error => error?.code === 'SELFPLAY_FEATURE_PROVIDER_IDENTITY_DIGEST_MISMATCH',
  'a caller cannot pair the correct provider descriptor with a forged runtime digest');

  assert.throws(() => R273.createTrainedPolicyRuntime({
    artifacts: runtimeArtifacts,
    policy: runtimeCandidatePolicy,
    actionValueContinuationPolicy: runtimeContinuationPolicy,
    actionFeatureProvider: runtimeActionFeatureProvider,
    wprFeatureProvider: runtimeWprFeatureProvider,
    allowResearchCandidate: true
  }), error => error?.code === 'SELFPLAY_FEATURE_PROVIDER_IDENTITY_INVALID',
  'a WPR callback without an explicit runtime provider identity is rejected');

  for (const [label, storedIdentity] of [
    ['stored-provider-config-mismatch', {
      ...syntheticWprFeatureProviderIdentity, configSha256: 'e'.repeat(64)
    }],
    ['stored-provider-source-mismatch', {
      ...syntheticWprFeatureProviderIdentity, sourceSha256: 'f'.repeat(64)
    }]
  ]) {
    const mismatchedStoredWprModel = trainRuntimeWprModel({
      providerIdentity: storedIdentity,
      prefix: 'r274-' + label
    });
    assert.throws(() => R273.createTrainedPolicyRuntime({
      artifacts: {
        ...runtimeArtifacts,
        wprByPolicy: { [candidatePolicyKey]: { model: mismatchedStoredWprModel } }
      },
      policy: runtimeCandidatePolicy,
      actionValueContinuationPolicy: runtimeContinuationPolicy,
      actionFeatureProvider: runtimeActionFeatureProvider,
      wprFeatureProvider: runtimeWprFeatureProvider,
      wprFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
      wprFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
      allowResearchCandidate: true
    }), error => error?.code === 'R274_WPR_FEATURE_PROVIDER_IDENTITY_MISMATCH',
    label + ': stored WPR model semantics must match the runtime callback binding');
  }

  const changedCandidatePolicy = {
    ...runtimeCandidatePolicy,
    configSha256: 'e'.repeat(64)
  };
  const wrongPolicyWprModel = trainRuntimeWprModel({
    policy: { ...runtimeCandidatePolicy, id: 'foreign-candidate-policy' },
    prefix: 'r274-runtime-foreign-policy-wpr'
  });
  assert.throws(() => R273.createTrainedPolicyRuntime({
    artifacts: {
      ...runtimeArtifacts,
      wprByPolicy: { [candidatePolicyKey]: { model: wrongPolicyWprModel } }
    },
    policy: runtimeCandidatePolicy,
    actionValueContinuationPolicy: runtimeContinuationPolicy,
    actionFeatureProvider: runtimeActionFeatureProvider,
    wprFeatureProvider: runtimeWprFeatureProvider,
    wprFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    wprFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    allowResearchCandidate: true
  }), /WPR model must belong to this exact frozen policy/,
  'foreign-policy WPR cannot inhabit the selected candidate policy key');

  const wrongConfigWprModel = trainRuntimeWprModel({
    policy: changedCandidatePolicy,
    prefix: 'r274-runtime-foreign-config-wpr'
  });
  assert.throws(() => R273.createTrainedPolicyRuntime({
    artifacts: {
      ...runtimeArtifacts,
      wprByPolicy: { [candidatePolicyKey]: { model: wrongConfigWprModel } }
    },
    policy: runtimeCandidatePolicy,
    actionValueContinuationPolicy: runtimeContinuationPolicy,
    actionFeatureProvider: runtimeActionFeatureProvider,
    wprFeatureProvider: runtimeWprFeatureProvider,
    wprFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    wprFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    allowResearchCandidate: true
  }), /WPR model must belong to this exact frozen policy/,
  'foreign policy configuration WPR cannot inhabit the selected candidate policy key');

  const wrongSimulatorWprModel = trainRuntimeWprModel({
    simulatorVersion: 'synthetic-foreign-simulator-v1',
    prefix: 'r274-runtime-foreign-simulator-wpr'
  });
  assert.throws(() => R273.createTrainedPolicyRuntime({
    artifacts: {
      ...runtimeArtifacts,
      wprByPolicy: { [candidatePolicyKey]: { model: wrongSimulatorWprModel } }
    },
    policy: runtimeCandidatePolicy,
    actionValueContinuationPolicy: runtimeContinuationPolicy,
    actionFeatureProvider: runtimeActionFeatureProvider,
    wprFeatureProvider: runtimeWprFeatureProvider,
    wprFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    wprFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    allowResearchCandidate: true
  }), /WPR model must belong to this exact frozen policy/,
  'a candidate WPR model must also bind the actual maintained simulator version');

  const researchRuntimeWithoutWpr = R273.createTrainedPolicyRuntime({
    artifacts: runtimeArtifacts,
    policy: runtimeCandidatePolicy,
    actionValueContinuationPolicy: runtimeContinuationPolicy,
    actionFeatureProvider: runtimeActionFeatureProvider,
    allowResearchCandidate: true,
    includeWpr: false
  });
  assert.equal(researchRuntimeWithoutWpr.wprModel, null);
  assert.equal(researchRuntimeWithoutWpr.outcomeEvaluator, null);
  assert.equal(researchRuntimeWithoutWpr.wprFeatureProviderBinding, null,
    'WPR provider identity is required only when a WPR evaluator is attached');
  assert.equal(researchRuntimeWithoutWpr.qualification.status, 'research_candidate_only');
  assert.equal(researchRuntimeWithoutWpr.qualification.productionQualified, false);

  // Stage 1 candidate -> candidate-keyed WPR composition is exercised only
  // with synthetic in-memory rows and a stubbed tournament. The helper refuses
  // to schedule any extra pair without a separate Gate 0 candidateWpr budget.
  const candidateWprContinuationPolicy = {
    id: 'stage1-synthetic-continuation',
    version: 'continuation-v1',
    configSha256: '8'.repeat(64),
    selectAction: input => input.candidates[0].handle
  };
  const candidateWprBaselinePolicy = {
    id: 'stage1-synthetic-comparison-baseline',
    version: 'baseline-v1',
    configSha256: '9'.repeat(64),
    selectAction: input => input.candidates[input.candidates.length - 1].handle
  };
  const candidateWprActionModel = trainModel(
    'known_subset_diagnostic',
    1,
    runtimeSimulatorVersion,
    candidateWprContinuationPolicy
  );
  assert.equal(candidateWprActionModel.candidateSetMode, 'known_subset_diagnostic');
  assert.equal(candidateWprActionModel.candidateSetQualificationEligible, false);
  const candidateWprScenarios = Array.from({ length: 10 }, (_, index) => ({
    scenarioId: 'stage1-candidate-root-' + index,
    initialStateCluster: 'stage1-candidate-root-root-' + index,
    initialState: [{ id: 'stage1-candidate-actor-' + index, side: 'ally', hp: 1 }],
    rootProvenanceStatus: 'unverified_legacy_caller_scenario',
    randomSeed: 61000 + index,
    splitPartition: 'training',
    syntheticOnly: true
  }));
  const candidateWprCandidatePolicy = CandidateWpr.createStage1CandidatePolicyDescriptor({
    Learning,
    actionValueModel: candidateWprActionModel,
    continuationPolicy: candidateWprContinuationPolicy,
    comparisonBaselinePolicy: candidateWprBaselinePolicy,
    actionFeatureNames: ['score'],
    rolloutFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    rolloutFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256
  });
  const candidateWprCandidateKey = R273.policyKey(candidateWprCandidatePolicy);
  const candidateWprBaselineKey = R273.policyKey(candidateWprBaselinePolicy);
  assert.notEqual(candidateWprCandidateKey, candidateWprBaselineKey);
  const candidateWprCandidates = [{ handle: 'first', features: { score: 1 } }, {
    handle: 'second', features: { score: 0 }
  }];
  const candidateWprActionFeatureProvider = (_observation, candidate) => ({
    score: candidate.features.score
  });
  const candidateWprRolloutFeatureProvider = observation => ({ score: observation.score });
  const candidateWprLegalActionsProvider = () => ({
    complete: true,
    actions: []
  });
  const candidateWprSyntheticBudget = Object.freeze({
    maxPairs: 10,
    maxPlies: 10,
    maxMatches: 20,
    maxRolloutRowsPerPolicy: 200,
    maxRolloutRowsTotal: 400,
    maxWprFits: 1,
    wprTrainerOptionsRef: 'wprFit'
  });
  const candidateWprTrainerOptions = Object.freeze({
    epochs: 30,
    learningRate: 0.05,
    lambda: 0.01
  });
  let candidateWprTournamentCalls = 0;
  const candidateWprNoBudget = CandidateWpr.runCandidateWprResearch274({
    candidateWprBudget: null,
    runTournament: () => {
      candidateWprTournamentCalls += 1;
      throw new Error('the absent candidateWpr Gate 0 budget must prevent tournament execution');
    }
  });
  assert.equal(candidateWprNoBudget.disposition, 'NOT_RUN');
  assert.equal(candidateWprNoBudget.blocker.code, 'STAGE_D_CANDIDATE_WPR_BUDGET_NOT_LOCKED');
  assert.equal(candidateWprNoBudget.metrics.status, 'NOT_RUN_TRAINING_ONLY');
  assert.equal(candidateWprTournamentCalls, 0,
    'the current Gate 0 draft has no additional candidate WPR budget and must schedule zero candidate pairs');

  const candidateWprCandidateRows = makeWprRollouts(
    'stage1-candidate-root',
    [...Array(14).fill('ally'), ...Array(13).fill('enemy')],
    3,
    syntheticWprFeatureProviderIdentity,
    {
      policyId: candidateWprCandidatePolicy.id,
      policyVersion: candidateWprCandidatePolicy.version,
      policyConfigSha256: candidateWprCandidatePolicy.configSha256,
      simulatorVersion: runtimeSimulatorVersion
    }
  );
  const candidateWprBaselineRows = makeWprRollouts(
    'stage1-candidate-root',
    [...Array(14).fill('enemy'), ...Array(13).fill('ally')],
    3,
    syntheticWprFeatureProviderIdentity,
    {
      policyId: candidateWprBaselinePolicy.id,
      policyVersion: candidateWprBaselinePolicy.version,
      policyConfigSha256: candidateWprBaselinePolicy.configSha256,
      simulatorVersion: runtimeSimulatorVersion
    }
  );
  const candidateWprTournament = (options) => {
    candidateWprTournamentCalls += 1;
    assert.equal(options.maxPairs, candidateWprSyntheticBudget.maxPairs);
    assert.equal(options.maxPlies, candidateWprSyntheticBudget.maxPlies);
    assert.equal(options.scenarios.length, candidateWprSyntheticBudget.maxPairs);
    assert.equal(options.policies.A.id, candidateWprCandidatePolicy.id);
    assert.equal(options.policies.A.configSha256, candidateWprCandidatePolicy.configSha256);
    assert.equal(options.policies.B.id, candidateWprBaselinePolicy.id);
    assert.equal(options.policies.B.configSha256, candidateWprBaselinePolicy.configSha256);
    const selectedHandle = options.policies.A.selectAction({
      schema: 'r266_actor_observable_selector_input_v1',
      observation: { score: 0.5 },
      candidates: candidateWprCandidates
    });
    assert.equal(selectedHandle, 'first',
      'the simulator tournament receives the R274 action-value-derived candidate selector');
    const completedScenarios = options.scenarios.slice(0, 9);
    const pairs = completedScenarios.map(scenario => {
      const initialStateSha256 = Learning.digest(scenario.initialState);
      return {
        pair: {
          complete: true,
          terminal: true,
          pairId: Learning.digest({ scenarioId: scenario.scenarioId, candidate: candidateWprCandidateKey }),
          initialStateSha256,
          rootProvenanceStatus: 'unverified_legacy_caller_scenario',
          seed: scenario.randomSeed
        },
        results: [
          {
            complete: true, terminal: true, winner: 'A',
            initialStateSha256, terminalStateSha256: Learning.digest({ scenarioId: scenario.scenarioId, seat: 'A' })
          },
          {
            complete: true, terminal: true, winner: 'B',
            initialStateSha256, terminalStateSha256: Learning.digest({ scenarioId: scenario.scenarioId, seat: 'B' })
          }
        ],
        games: [
          {
            complete: true, terminal: true, winnerSide: 'ally',
            initialStateHash: initialStateSha256,
            finalStateHash: Learning.digest({ scenarioId: scenario.scenarioId, game: 1 }),
            simulatorVersion: runtimeSimulatorVersion
          },
          {
            complete: true, terminal: true, winnerSide: 'enemy',
            initialStateHash: initialStateSha256,
            finalStateHash: Learning.digest({ scenarioId: scenario.scenarioId, game: 2 }),
            simulatorVersion: runtimeSimulatorVersion
          }
        ]
      };
    });
    const blockedScenario = options.scenarios[9];
    return {
      metadata: { schema: 'synthetic_r274_candidate_wpr_tournament.v1' },
      pairs,
      blockedMatches: [{
        scenarioId: blockedScenario.scenarioId,
        initialStateCluster: blockedScenario.initialStateCluster,
        code: 'SYNTHETIC_CANDIDATE_PAIR_BLOCKED'
      }],
      rolloutsByPolicy: {
        [candidateWprCandidateKey]: candidateWprCandidateRows,
        [candidateWprBaselineKey]: candidateWprBaselineRows
      }
    };
  };
  const runCandidateWprWithTournament = runTournament => CandidateWpr.runCandidateWprResearch274({
    Learning,
    R273,
    actionValueModel: candidateWprActionModel,
    continuationPolicy: candidateWprContinuationPolicy,
    baselinePolicy: candidateWprBaselinePolicy,
    actionFeatureProvider: candidateWprActionFeatureProvider,
    actionFeatureNames: ['score'],
    rolloutFeatureProvider: candidateWprRolloutFeatureProvider,
    rolloutFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    rolloutFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    rolloutFeatureNames: ['score'],
    wprTrainerOptions: candidateWprTrainerOptions,
    scenarios: candidateWprScenarios,
    legalActionsProvider: candidateWprLegalActionsProvider,
    legalActionProviderId: 'synthetic-r274-legal-actions',
    legalActionProviderConfigHash: 'a'.repeat(64),
    candidateWprBudget: candidateWprSyntheticBudget,
    runTournament
  });
  const candidateWprResult = runCandidateWprWithTournament(candidateWprTournament);
  assert.equal(candidateWprTournamentCalls, 1);

  const candidateWprWrongSeedTournament = options => {
    const tournament = candidateWprTournament(options);
    return {
      ...tournament,
      pairs: tournament.pairs.map((entry, index) => index === 0
        ? { ...entry, pair: { ...entry.pair, seed: entry.pair.seed + 1 } }
        : entry)
    };
  };
  assert.throws(
    () => runCandidateWprWithTournament(candidateWprWrongSeedTournament),
    error => error?.code === 'STAGE_D_CANDIDATE_WPR_PAIR_ROOT_MISMATCH',
    'same-state candidate WPR pair evidence with a different seed must be rejected'
  );


  // Exercise the receipt-backed path with R557-generated v3 population roots.
  // This synthetic source fixture does not launch a protected training job.
  const CandidateWprRootSource = require('../training/pipeline/engine_simulator_root_source.js');
  const CandidateWprR419 = require('../training/wpr/engine_selfplay_wpr_population.js');
  const CandidateWprCounterfactual = require('../src/strategy/strategic_counterfactual_runner.js');
  const candidateWprRootPopulations = [
    'engine_vs_defense_ai',
    'engine_plus_game_ai_teammates_vs_defense_ai',
    'engine_vs_engine'
  ];
  const candidateWprRootModes = ['1v1', '5v5'];
  const candidateWprRootPopulationContracts = candidateWprRootPopulations.flatMap(populationId =>
    candidateWprRootModes.map(matchMode => {
      const slots = matchMode === '1v1' ? 1 : 5;
      const policyId = 'candidate-wpr-r557-fixture-' + populationId + '-' + matchMode;
      const opponentPolicyId = policyId + '-opponent';
      const controllerCounts = populationId === 'engine_vs_defense_ai'
        ? {
          ally: { engine: slots, gameAi: 0, player: 0 },
          enemy: { engine: 0, gameAi: slots, player: 0 }
        }
        : populationId === 'engine_plus_game_ai_teammates_vs_defense_ai'
          ? {
            ally: { engine: 1, gameAi: slots - 1, player: 0 },
            enemy: { engine: 0, gameAi: slots, player: 0 }
          }
          : {
            ally: { engine: slots, gameAi: 0, player: 0 },
            enemy: { engine: slots, gameAi: 0, player: 0 }
          };
      return CandidateWprR419.validatePopulationDomain({
        schema: CandidateWprR419.SCHEMA,
        populationId,
        matchMode,
        sourceKind: 'engine_simulator',
        labelSource: 'engine_terminal_outcome',
        seedProtocol: 'deterministic_no_luck',
        policyId,
        policyVersion: 'candidate-wpr-r557-fixture-v1',
        policyConfigSha256: Learning.digest({ policyId }),
        simulatorVersion: CandidateWprCounterfactual.SIMULATION_VERSION,
        opponentPolicyId,
        opponentPolicyVersion: 'candidate-wpr-r557-opponent-v1',
        opponentPolicyConfigSha256: Learning.digest({ opponentPolicyId }),
        ...(populationId === 'engine_plus_game_ai_teammates_vs_defense_ai' ? {
          teammatePolicyId: policyId + '-teammates',
          teammatePolicyVersion: 'candidate-wpr-r557-teammates-v1',
          teammatePolicyConfigSha256: Learning.digest({ policyId, teammates: true })
        } : {}),
        controllerCounts,
        startingAliveCounts: { ally: slots, enemy: slots }
      });
    })
  );
  const candidateWprRootBundle = CandidateWprRootSource.buildRootClusterManifest({
    populationContracts: candidateWprRootPopulationContracts,
    rootGeneratorVersion: CandidateWprRootSource.ROOT_GENERATOR_VERSION_V3
  });
  const candidateWprReceiptScenarios = candidateWprRootBundle
    .cellScenarios['engine_vs_defense_ai::1v1']
    .filter(scenario => scenario.splitPartition === 'training')
    .slice(0, 2);
  assert.equal(candidateWprReceiptScenarios.length, 2,
    'the R557 v3 test manifest supplies two distinct training roots');
  assert.equal(candidateWprReceiptScenarios.every(scenario =>
    scenario.rootProvenanceStatus === 'source_generated_r557'), true);
  const candidateWprReceiptBudget = {
    maxPairs: 2,
    maxPlies: 1,
    maxMatches: 4,
    maxRolloutRowsPerPolicy: 4,
    maxRolloutRowsTotal: 8,
    maxWprFits: 1,
    wprTrainerOptionsRef: 'wprFit'
  };
  const candidateWprReceiptRows = makeWprRollouts(
    'candidate-wpr-r557-receipt',
    ['ally', 'enemy'],
    1,
    syntheticWprFeatureProviderIdentity,
    {
      policyId: candidateWprCandidatePolicy.id,
      policyVersion: candidateWprCandidatePolicy.version,
      policyConfigSha256: candidateWprCandidatePolicy.configSha256,
      simulatorVersion: CandidateWprCounterfactual.SIMULATION_VERSION
    }
  ).map((row, index) => ({
    ...row,
    initialStateCluster: candidateWprReceiptScenarios[index].initialStateCluster,
    initialStateSnapshot: structuredClone(candidateWprReceiptScenarios[index].initialState),
    initialStateSha256: Learning.digest(candidateWprReceiptScenarios[index].initialState)
  }));
  const candidateWprReceiptTournament = options => ({
    pairs: options.scenarios.map(scenario => {
      const bindings = CandidateWprRootSource.getWprRootReceiptBindings(scenario, scenario.initialState);
      const initialStateSha256 = Learning.digest(scenario.initialState);
      return {
        pair: {
          complete: true,
          terminal: true,
          pairId: Learning.digest({
            sourceRootIdentitySha256: bindings.sourceRootIdentitySha256,
            policyKey: candidateWprCandidateKey
          }),
          initialStateSha256,
          seed: scenario.randomSeed,
          sourceRootIdentitySha256: bindings.sourceRootIdentitySha256,
          sourceRootReceiptSha256: bindings.sourceRootReceiptSha256,
          populationRootReceiptSha256: bindings.populationRootReceiptSha256,
          rootClusterManifestSha256: bindings.rootClusterManifestSha256
        },
        results: [
          {
            complete: true, terminal: true, winner: 'A',
            initialStateSha256,
            terminalStateSha256: Learning.digest({ scenarioId: scenario.scenarioId, seat: 'A' })
          },
          {
            complete: true, terminal: true, winner: 'B',
            initialStateSha256,
            terminalStateSha256: Learning.digest({ scenarioId: scenario.scenarioId, seat: 'B' })
          }
        ],
        games: [
          {
            complete: true, terminal: true, winnerSide: 'ally',
            initialStateHash: initialStateSha256,
            finalStateHash: Learning.digest({ scenarioId: scenario.scenarioId, game: 1 }),
            simulatorVersion: CandidateWprCounterfactual.SIMULATION_VERSION
          },
          {
            complete: true, terminal: true, winnerSide: 'enemy',
            initialStateHash: initialStateSha256,
            finalStateHash: Learning.digest({ scenarioId: scenario.scenarioId, game: 2 }),
            simulatorVersion: CandidateWprCounterfactual.SIMULATION_VERSION
          }
        ]
      };
    }),
    blockedMatches: [],
    rolloutsByPolicy: {
      [candidateWprCandidateKey]: candidateWprReceiptRows,
      [candidateWprBaselineKey]: []
    }
  });
  const candidateWprReceiptArgs = {
    RootSource: CandidateWprRootSource,
    Learning,
    R273,
    actionValueModel: candidateWprActionModel,
    continuationPolicy: candidateWprContinuationPolicy,
    baselinePolicy: candidateWprBaselinePolicy,
    actionFeatureProvider: candidateWprActionFeatureProvider,
    actionFeatureNames: ['score'],
    rolloutFeatureProvider: candidateWprRolloutFeatureProvider,
    rolloutFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    rolloutFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    rolloutFeatureNames: ['score'],
    wprTrainerOptions: candidateWprTrainerOptions,
    scenarios: candidateWprReceiptScenarios,
    legalActionsProvider: candidateWprLegalActionsProvider,
    legalActionProviderId: 'synthetic-r274-legal-actions',
    legalActionProviderConfigHash: 'a'.repeat(64),
    candidateWprBudget: candidateWprReceiptBudget,
    runTournament: candidateWprReceiptTournament
  };
  const candidateWprReceiptBound = CandidateWpr.runCandidateWprResearch274(candidateWprReceiptArgs);
  assert.equal(candidateWprReceiptBound.disposition, 'NOT_RUN',
    'receipt-backed pair identities pass but two rows remain below the R369 fitting floor');
  assert.equal(candidateWprReceiptBound.tournament.completedPairs.length, 2);
  for (const [index, scenario] of candidateWprReceiptScenarios.entries()) {
    const bindings = CandidateWprRootSource.getWprRootReceiptBindings(scenario, scenario.initialState);
    const evidence = candidateWprReceiptBound.tournament.completedPairs[index];
    assert.equal(evidence.sourceRootIdentitySha256, bindings.sourceRootIdentitySha256);
    assert.equal(evidence.sourceRootReceiptSha256, bindings.sourceRootReceiptSha256);
    assert.equal(evidence.populationRootReceiptSha256, bindings.populationRootReceiptSha256);
    assert.equal(evidence.rootClusterManifestSha256, bindings.rootClusterManifestSha256);
    assert.equal(evidence.seed, scenario.randomSeed);
  }
  for (const field of [
    'sourceRootIdentitySha256',
    'sourceRootReceiptSha256',
    'populationRootReceiptSha256',
    'rootClusterManifestSha256'
  ]) {
    assert.throws(() => CandidateWpr.runCandidateWprResearch274({
      ...candidateWprReceiptArgs,
      runTournament: options => {
        const tournament = candidateWprReceiptTournament(options);
        return {
          ...tournament,
          pairs: tournament.pairs.map((entry, index) => index === 0
            ? { ...entry, pair: { ...entry.pair, [field]: 'f'.repeat(64) } }
            : entry)
        };
      }
    }), error => error?.code === 'STAGE_D_CANDIDATE_WPR_PAIR_ROOT_PROVENANCE_MISMATCH',
    'receipt-backed candidate pair must reject a mismatched ' + field);
  }
  assert.throws(() => CandidateWpr.runCandidateWprResearch274({
    ...candidateWprReceiptArgs,
    runTournament: options => {
      const tournament = candidateWprReceiptTournament(options);
      return {
        ...tournament,
        pairs: tournament.pairs.map((entry, index) => index === 0
          ? { ...entry, pair: { ...entry.pair, seed: entry.pair.seed + 1 } }
          : entry)
      };
    }
  }), error => error?.code === 'STAGE_D_CANDIDATE_WPR_PAIR_ROOT_MISMATCH',
  'receipt-backed candidate pair must reject a seed that differs from the pinned root');

  const candidateWprOverMatchReceiptTournament = options => {
    const tournament = candidateWprReceiptTournament(options);
    return {
      ...tournament,
      pairs: tournament.pairs.map((entry, index) => index === 0 ? ({
        ...entry,
        games: [
          ...entry.games,
          {
            ...entry.games[0],
            finalStateHash: Learning.digest({
              pairId: entry.pair.pairId,
              overBudgetMatch: true
            })
          }
        ]
      }) : entry)
    };
  };
  assert.throws(() => CandidateWpr.runCandidateWprResearch274({
    ...candidateWprReceiptArgs,
    runTournament: candidateWprOverMatchReceiptTournament
  }), error => error?.code === 'STAGE_D_CANDIDATE_WPR_MATCH_BUDGET_EXCEEDED',
  'three returned games for one pair plus the other completed pair exceed the four-match R557 fixture budget');

  assert.equal(candidateWprResult.disposition, 'trained_development_only_uncalibrated');
  assert.equal(candidateWprResult.candidatePolicyKey, candidateWprCandidateKey);
  assert.equal(candidateWprResult.candidateWprModel.policyId, candidateWprCandidatePolicy.id);
  assert.equal(candidateWprResult.candidateWprModel.policyVersion, candidateWprCandidatePolicy.version);
  assert.equal(candidateWprResult.candidateWprModel.policyConfigSha256,
    candidateWprCandidatePolicy.configSha256);
  assert.equal(candidateWprResult.candidateWprModel.rolloutFeatureProviderIdentitySha256,
    syntheticWprFeatureProviderIdentitySha256);
  assert.deepEqual(Object.keys(candidateWprResult.candidateRuntimeArtifacts.wprByPolicy),
    [candidateWprCandidateKey],
    'the final Research274 artifact stores only the candidate-keyed WPR model; baseline WPR is never substituted');
  assert.equal(candidateWprResult.tournament.scheduledPairCount, 10);
  assert.equal(candidateWprResult.tournament.completedPairCount, 9);
  assert.equal(candidateWprResult.tournament.blockedPairCount, 1);
  assert.equal(candidateWprResult.tournament.completedMatchCount, 18);
  assert.equal(candidateWprResult.tournament.blockedMatchAttemptCeiling, 2);
  assert.equal(candidateWprResult.tournament.maximumObservedMatchAttempts, 20);
  assert.equal(candidateWprResult.tournament.matchCountCeiling, 20);
  assert.equal(candidateWprResult.tournament.completedPairs.length, 9);
  assert.equal(candidateWprResult.tournament.completedPairs[0].scenarioId,
    'stage1-candidate-root-0');
  assert.equal(candidateWprResult.tournament.completedPairs[0].games.length, 2);
  assert.equal(candidateWprResult.tournament.blockedPairAttempts[0].scenarioId,
    'stage1-candidate-root-9');
  assert.equal(candidateWprResult.tournament.blockedPairAttempts[0].code,
    'SYNTHETIC_CANDIDATE_PAIR_BLOCKED');
  assert.equal(candidateWprResult.tournament.candidateRolloutCount, 27);
  assert.equal(candidateWprResult.tournament.baselineRolloutCount, 27);
  assert.equal(candidateWprResult.tournament.candidateTrainingRootCount, 9);
  assert.equal(candidateWprResult.tournament.candidateDecisiveTrainingRootCount, 9);
  assert.deepEqual(candidateWprResult.budget, {
    schema: 'veyra.plan07.stage1_candidate_wpr_budget.r274.v1',
    maxPairs: 10,
    maxPlies: 10,
    maxMatches: 20,
    maxRolloutRowsPerPolicy: 200,
    maxRolloutRowsTotal: 400,
    maxWprFits: 1,
    wprTrainerOptionsRef: 'wprFit'
  });
  assert.deepEqual(candidateWprResult.metrics, {
    status: 'NOT_RUN_TRAINING_ONLY',
    reason: 'candidate WPR was fit on these training-partition rollouts; no held-out evaluator was run on the same roots'
  });
  assert.deepEqual(candidateWprResult.candidateRuntimeQualification, {
    status: 'research_candidate_only',
    productionQualified: false,
    simulatorRelative: true,
    liveTransferEstablished: false
  });
  assert.equal(candidateWprResult.candidateRuntimeArtifacts.promotion.qualified, false);
  assert.equal(candidateWprResult.candidateRuntimeArtifacts.actionValue.model.candidateSetMode,
    'known_subset_diagnostic');
  assert.equal(candidateWprResult.candidateRuntimeArtifacts.actionValue.model.candidateSetQualificationEligible,
    false);

  assert.throws(() => CandidateWpr.runCandidateWprResearch274({
    Learning,
    R273,
    actionValueModel: candidateWprActionModel,
    continuationPolicy: candidateWprContinuationPolicy,
    baselinePolicy: candidateWprBaselinePolicy,
    actionFeatureProvider: candidateWprActionFeatureProvider,
    actionFeatureNames: ['score'],
    rolloutFeatureProvider: candidateWprRolloutFeatureProvider,
    rolloutFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    rolloutFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    rolloutFeatureNames: ['score'],
    wprTrainerOptions: candidateWprTrainerOptions,
    scenarios: candidateWprScenarios,
    legalActionsProvider: candidateWprLegalActionsProvider,
    legalActionProviderId: 'synthetic-r274-legal-actions',
    legalActionProviderConfigHash: 'a'.repeat(64),
    candidateWprBudget: { ...candidateWprSyntheticBudget, maxMatches: 19 },
    runTournament: candidateWprTournament
  }), error => error?.code === 'STAGE_D_CANDIDATE_WPR_BUDGET_INCONSISTENT',
  'candidate WPR budget must account for both seat-swapped games and rollout upper bounds');

  assert.throws(() => CandidateWpr.runCandidateWprResearch274({
    Learning,
    R273,
    actionValueModel: candidateWprActionModel,
    continuationPolicy: candidateWprContinuationPolicy,
    baselinePolicy: candidateWprBaselinePolicy,
    actionFeatureProvider: candidateWprActionFeatureProvider,
    actionFeatureNames: ['score'],
    rolloutFeatureProvider: candidateWprRolloutFeatureProvider,
    rolloutFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    rolloutFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    rolloutFeatureNames: ['score'],
    wprTrainerOptions: candidateWprTrainerOptions,
    scenarios: candidateWprScenarios,
    legalActionsProvider: candidateWprLegalActionsProvider,
    legalActionProviderId: 'synthetic-r274-legal-actions',
    legalActionProviderConfigHash: 'a'.repeat(64),
    candidateWprBudget: candidateWprSyntheticBudget,
    runTournament: options => {
      const tournament = candidateWprTournament(options);
      return {
        ...tournament,
        rolloutsByPolicy: { [candidateWprBaselineKey]: candidateWprBaselineRows }
      };
    }
  }), error => error?.code === 'STAGE_D_CANDIDATE_WPR_ROLLOUT_POLICY_SET_INVALID',
  'a baseline-only WPR result cannot fall back when candidate-keyed WPR rows are missing');

  const candidateWprExecution = (candidateRows, overrides = {}) => CandidateWpr.runCandidateWprResearch274({
    Learning,
    R273,
    actionValueModel: candidateWprActionModel,
    continuationPolicy: candidateWprContinuationPolicy,
    baselinePolicy: candidateWprBaselinePolicy,
    actionFeatureProvider: candidateWprActionFeatureProvider,
    actionFeatureNames: ['score'],
    rolloutFeatureProvider: candidateWprRolloutFeatureProvider,
    rolloutFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    rolloutFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    rolloutFeatureNames: ['score'],
    wprTrainerOptions: candidateWprTrainerOptions,
    scenarios: candidateWprScenarios,
    legalActionsProvider: candidateWprLegalActionsProvider,
    legalActionProviderId: 'synthetic-r274-legal-actions',
    legalActionProviderConfigHash: 'a'.repeat(64),
    candidateWprBudget: candidateWprSyntheticBudget,
    runTournament: options => {
      const tournament = candidateWprTournament(options);
      return {
        ...tournament,
        ...overrides.tournament,
        rolloutsByPolicy: {
          ...tournament.rolloutsByPolicy,
          [candidateWprCandidateKey]: candidateRows
        }
      };
    }
  });

  const candidateWprLowRows = candidateWprExecution(candidateWprCandidateRows.slice(0, 19));
  assert.equal(candidateWprLowRows.disposition, 'NOT_RUN');
  assert.equal(candidateWprLowRows.blocker.code, 'STAGE_D_CANDIDATE_WPR_TRAINING_FLOORS_UNMET');
  assert.ok(candidateWprLowRows.blocker.unmet.includes('minimum_20_complete_terminal_rollouts'));
  assert.equal(candidateWprLowRows.metrics.status, 'NOT_RUN_TRAINING_ONLY');
  assert.equal(candidateWprLowRows.candidateWprModel, undefined,
    'an under-floor sample is reported as NOT_RUN instead of throwing from trainWpr');

  const candidateWprDrawHeavyRows = candidateWprCandidateRows.map((row, index) =>
    index < 8 ? { ...row, outcome: 'draw' } : row);
  const candidateWprDrawHeavy = candidateWprExecution(candidateWprDrawHeavyRows);
  assert.equal(candidateWprDrawHeavy.disposition, 'NOT_RUN');
  assert.ok(candidateWprDrawHeavy.blocker.unmet.includes('minimum_20_decisive_non_draw_rollouts'),
    'draw-heavy candidate WPR rows must remain NOT_RUN when decisive outcomes fall below the R369 floor');

  const candidateWprInsufficientDecisiveRoots = makeWprRollouts(
    'stage1-candidate-root',
    [...Array(10).fill('ally'), ...Array(10).fill('enemy'), ...Array(5).fill('draw')],
    5,
    syntheticWprFeatureProviderIdentity,
    {
      policyId: candidateWprCandidatePolicy.id,
      policyVersion: candidateWprCandidatePolicy.version,
      policyConfigSha256: candidateWprCandidatePolicy.configSha256,
      simulatorVersion: runtimeSimulatorVersion
    }
  );
  const candidateWprTooFewDecisiveRoots = candidateWprExecution(candidateWprInsufficientDecisiveRoots);
  assert.equal(candidateWprTooFewDecisiveRoots.disposition, 'NOT_RUN');
  assert.ok(candidateWprTooFewDecisiveRoots.blocker.unmet.includes('minimum_5_decisive_source_root_clusters'),
    'four decisive clusters plus one draw-only cluster must not reach trainWpr');

  const candidateWprLearningWithFitGuard = {
    ...Learning,
    trainWpr: () => {
      throw new Error('trainWpr must not execute when a WPR sample floor is unmet');
    }
  };
  const candidateWprFloorGuarded = CandidateWpr.runCandidateWprResearch274({
    Learning: candidateWprLearningWithFitGuard,
    R273,
    actionValueModel: candidateWprActionModel,
    continuationPolicy: candidateWprContinuationPolicy,
    baselinePolicy: candidateWprBaselinePolicy,
    actionFeatureProvider: candidateWprActionFeatureProvider,
    actionFeatureNames: ['score'],
    rolloutFeatureProvider: candidateWprRolloutFeatureProvider,
    rolloutFeatureProviderIdentity: syntheticWprFeatureProviderIdentity,
    rolloutFeatureProviderIdentitySha256: syntheticWprFeatureProviderIdentitySha256,
    rolloutFeatureNames: ['score'],
    wprTrainerOptions: candidateWprTrainerOptions,
    scenarios: candidateWprScenarios,
    legalActionsProvider: candidateWprLegalActionsProvider,
    legalActionProviderId: 'synthetic-r274-legal-actions',
    legalActionProviderConfigHash: 'a'.repeat(64),
    candidateWprBudget: candidateWprSyntheticBudget,
    runTournament: options => {
      const tournament = candidateWprTournament(options);
      return {
        ...tournament,
        rolloutsByPolicy: {
          ...tournament.rolloutsByPolicy,
          [candidateWprCandidateKey]: candidateWprCandidateRows.slice(0, 19)
        }
      };
    }
  });
  assert.equal(candidateWprFloorGuarded.disposition, 'NOT_RUN',
    'sample floor failures return a receipt without calling the WPR fitter');

  const syntheticPolicy = {
    id: 'public-state-feature-contract-policy',
    version: '1.0.0',
    configSha256: 'b'.repeat(64)
  };
  const syntheticScenario = {
    scenarioId: 'public-state-feature-contract-scenario',
    initialState: publicRoster,
    initialStateCluster: 'synthetic-public-state-feature-root',
    initialActorId: publicRoster[0].id,
    randomSeed: 1234567,
    syntheticOnly: true
  };
  const syntheticEnemyPolicy = {
    id: 'public-state-feature-contract-enemy-policy',
    version: '1.0.0',
    configSha256: 'c'.repeat(64)
  };
  const syntheticDecisionStateSha256 = Learning.digest(observation);
  const syntheticEnemyDecisionStateSha256 = Learning.digest(enemyPerspectiveObservation);
  const syntheticMatch = {
    row: {
      complete: true,
      terminal: true,
      winnerSide: 'ally',
      initialStateHash: Learning.digest(publicRoster),
      finalStateHash: Learning.digest({ syntheticTerminalState: true }),
      simulatorVersion: 'synthetic-public-state-feature-simulator-v1'
    },
    trace: {
      decisionObservations: [
        {
          ply: 7,
          side: 'ally',
          policyId: syntheticPolicy.id,
          stateSha256: syntheticDecisionStateSha256,
          observation
        },
        {
          ply: 8,
          side: 'enemy',
          policyId: syntheticEnemyPolicy.id,
          stateSha256: syntheticEnemyDecisionStateSha256,
          observation: enemyPerspectiveObservation
        }
      ]
    }
  };
  const mismatchedSourceIdentity = {
    ...providerIdentity,
    sourceSha256: 'a'.repeat(64)
  };
  assert.throws(() => R273.buildRollouts({
    policy: syntheticPolicy,
    policySeat: 'ally',
    match: syntheticMatch,
    initialState: publicRoster,
    scenario: syntheticScenario,
    rolloutFeatureProvider: PublicStateWinFeatures.buildPublicStateWinFeatures,
    rolloutFeatureProviderIdentity: mismatchedSourceIdentity,
    rolloutFeatureProviderIdentitySha256: R273.sha256(mismatchedSourceIdentity),
    pairId: 'synthetic-public-state-feature-bad-source'
  }), /callback\/version\/config\/source differs from its registered module/);
  assert.throws(() => R273.buildRollouts({
    policy: syntheticPolicy,
    policySeat: 'ally',
    match: syntheticMatch,
    initialState: publicRoster,
    scenario: syntheticScenario,
    rolloutFeatureProvider: observation => PublicStateWinFeatures.buildPublicStateWinFeatures(observation),
    rolloutFeatureProviderIdentity: providerIdentity,
    rolloutFeatureProviderIdentitySha256: R273.sha256(providerIdentity),
    pairId: 'synthetic-public-state-feature-wrapped-callback'
  }), /callback\/version\/config\/source differs from its registered module/);

  const rolloutRows = R273.buildRollouts({
    policy: syntheticPolicy,
    policySeat: 'ally',
    match: syntheticMatch,
    initialState: publicRoster,
    scenario: syntheticScenario,
    rolloutFeatureProvider: PublicStateWinFeatures.buildPublicStateWinFeatures,
    rolloutFeatureProviderIdentity: providerIdentity,
    rolloutFeatureProviderIdentitySha256: R273.sha256(providerIdentity),
    pairId: 'synthetic-public-state-feature-pair'
  });
  // Verify the maintained R369 orchestration binding selects the exact
  // R273-registered provider export and propagates its module-file SHA into
  // both the training and held-out evaluation callback slots.
  const EngineLearningPipeline = require('../training/pipeline/engine_learning_pipeline.js');
  const r369ProviderBinding = EngineLearningPipeline.resolveWprRolloutFeatureProviderBinding({
    provider: PublicStateWinFeatures.buildPublicStateWinFeatures,
    providerId: providerIdentity.id,
    providerVersion: providerIdentity.version,
    providerConfigSha256: providerIdentity.configSha256
  });
  assert.equal(r369ProviderBinding.sourceAttested, true);
  assert.strictEqual(r369ProviderBinding.provider, PublicStateWinFeatures.buildPublicStateWinFeatures);
  assert.equal(r369ProviderBinding.identity.sourceSha256, providerEntry.sha256);
  assert.equal(r369ProviderBinding.binding.implementationSha256, providerEntry.sha256);
  assert.deepEqual(r369ProviderBinding.identity, providerIdentity);
  assert.deepEqual(r369ProviderBinding.featureNames, PublicStateWinFeatures.PUBLIC_STATE_WIN_FEATURE_NAMES);

  const r369TrainingCallback =
    EngineLearningPipeline.createWprRolloutFeatureProviderCallback(r369ProviderBinding);
  const r369EvaluationCallback =
    EngineLearningPipeline.createWprRolloutFeatureProviderCallback(
      r369ProviderBinding, PublicStateWinFeatures.PUBLIC_STATE_WIN_FEATURE_NAMES
    );
  assert.strictEqual(r369TrainingCallback, PublicStateWinFeatures.buildPublicStateWinFeatures,
    'R369 training must pass the exact registered export to R273, not an anonymous wrapper');
  assert.strictEqual(r369EvaluationCallback, PublicStateWinFeatures.buildPublicStateWinFeatures,
    'R369 held-out evaluation must pass the same exact registered export to R273');
  assert.deepEqual(r369TrainingCallback(observation), publicFeatures);
  assert.deepEqual(r369EvaluationCallback(observation), publicFeatures);

  const r369TrainingRows = R273.buildRollouts({
    policy: syntheticPolicy,
    policySeat: 'ally',
    match: syntheticMatch,
    initialState: publicRoster,
    scenario: syntheticScenario,
    rolloutFeatureProvider: r369TrainingCallback,
    rolloutFeatureProviderIdentity: r369ProviderBinding.identity,
    rolloutFeatureProviderIdentitySha256: r369ProviderBinding.identitySha256,
    pairId: 'synthetic-r369-training-provider-binding'
  });
  const r369EvaluationRows = R273.buildRollouts({
    policy: syntheticPolicy,
    policySeat: 'ally',
    match: syntheticMatch,
    initialState: publicRoster,
    scenario: syntheticScenario,
    rolloutFeatureProvider: r369EvaluationCallback,
    rolloutFeatureProviderIdentity: r369ProviderBinding.identity,
    rolloutFeatureProviderIdentitySha256: r369ProviderBinding.identitySha256,
    pairId: 'synthetic-r369-heldout-provider-binding'
  });
  for (const rows of [r369TrainingRows, r369EvaluationRows]) {
    assert.equal(rows.length, 1);
    assert.deepEqual(rows[0].features, publicFeatures);
    assert.equal(rows[0].rolloutFeatureProviderIdentitySha256, r369ProviderBinding.identitySha256);
    assert.equal(rows[0].rolloutFeatureProviderIdentity.sourceSha256, providerEntry.sha256);
  }

  assert.throws(() => EngineLearningPipeline.resolveWprRolloutFeatureProviderBinding({
    provider: observationInput => PublicStateWinFeatures.buildPublicStateWinFeatures(observationInput),
    providerId: providerIdentity.id,
    providerVersion: providerIdentity.version,
    providerConfigSha256: providerIdentity.configSha256
  }), /exact registered export, version and configuration/);
  assert.throws(() => EngineLearningPipeline.resolveWprRolloutFeatureProviderBinding({
    provider: PublicStateWinFeatures.buildPublicStateWinFeatures,
    providerId: providerIdentity.id,
    providerVersion: 'forged-version',
    providerConfigSha256: providerIdentity.configSha256
  }), /exact registered export, version and configuration/);
  assert.throws(() => EngineLearningPipeline.resolveWprRolloutFeatureProviderBinding({
    provider: PublicStateWinFeatures.buildPublicStateWinFeatures,
    providerId: providerIdentity.id,
    providerVersion: providerIdentity.version,
    providerConfigSha256: 'e'.repeat(64)
  }), /exact registered export, version and configuration/);

  // Unregistered research callbacks keep a separate checked wrapper and
  // caller-declared identity; they do not inherit the built-in source attestation.
  const genericResearchProvider = observationInput => ({ public_hp: observationInput.units[0].hp });
  const genericResearchBinding = EngineLearningPipeline.resolveWprRolloutFeatureProviderBinding({
    provider: genericResearchProvider,
    providerId: 'synthetic-generic-research-provider',
    providerVersion: '0.1.0',
    providerConfigSha256: 'd'.repeat(64)
  });
  assert.equal(genericResearchBinding.sourceAttested, false);
  assert.notEqual(genericResearchBinding.identity.sourceSha256, providerEntry.sha256);
  const genericTrainingCallback =
    EngineLearningPipeline.createWprRolloutFeatureProviderCallback(genericResearchBinding);
  const genericEvaluationCallback =
    EngineLearningPipeline.createWprRolloutFeatureProviderCallback(
      genericResearchBinding, ['public_hp']
    );
  assert.notStrictEqual(genericTrainingCallback, genericResearchProvider);
  assert.notStrictEqual(genericEvaluationCallback, genericResearchProvider);
  assert.deepEqual(genericTrainingCallback(observation), { public_hp: observation.units[0].hp });
  assert.deepEqual(genericEvaluationCallback(observation), { public_hp: observation.units[0].hp });
  assert.throws(() => genericEvaluationCallback({ ...observation, units: [{ ...observation.units[0], hp: 'invalid' }] }),
    /non-finite value/);
  assert.throws(() => EngineLearningPipeline.createWprRolloutFeatureProviderCallback(
    genericResearchBinding, ['different_feature']
  )(observation), /model-bound feature schema/);

  assert.equal(rolloutRows.length, 1);
  assert.deepEqual(rolloutRows[0].features, publicFeatures);
  assert.equal(rolloutRows[0].rolloutFeatureProviderIdentity.id, providerIdentity.id);
  assert.equal(rolloutRows[0].rolloutFeatureProviderIdentity.version, providerIdentity.version);
  assert.equal(rolloutRows[0].rolloutFeatureProviderIdentity.configSha256, providerIdentity.configSha256);
  assert.equal(rolloutRows[0].rolloutFeatureProviderIdentity.sourceSha256, providerEntry.sha256);
  assert.equal(rolloutRows[0].rolloutFeatureProviderIdentitySha256, R273.sha256(providerIdentity));
  assert.equal(rolloutRows[0].stateFeaturesSha256, Learning.digest(publicFeatures));
  assert.equal(rolloutRows[0].decisionPly, 7);
  assert.equal(rolloutRows[0].decisionSource, 'actual_decision');
  assert.equal(rolloutRows[0].rootProvenanceStatus, 'unverified_legacy_caller_scenario',
    'the synthetic adapter fixture must not acquire R557 source-root provenance');
  assert.equal(rolloutRows[0].provenance.humanActionLabels, false);
  assert.equal(rolloutRows[0].provenance.historicalWinnerLabel, false);
  assert.equal(rolloutRows[0].outcome, 'ally',
    'the explicit winner side maps to a policy-side win for the ally-seat policy');

  const enemyRolloutRows = R273.buildRollouts({
    policy: syntheticEnemyPolicy,
    policySeat: 'enemy',
    match: syntheticMatch,
    initialState: publicRoster,
    scenario: syntheticScenario,
    rolloutFeatureProvider: PublicStateWinFeatures.buildPublicStateWinFeatures,
    rolloutFeatureProviderIdentity: providerIdentity,
    rolloutFeatureProviderIdentitySha256: R273.sha256(providerIdentity),
    pairId: 'synthetic-public-state-feature-pair'
  });
  assert.equal(enemyRolloutRows.length, 1);
  assert.equal(enemyRolloutRows[0].outcome, 'enemy',
    'the same terminal winner maps to an opponent-side loss for the enemy-seat policy');

  const drawMatch = {
    ...syntheticMatch,
    row: { ...syntheticMatch.row, winnerSide: 'draw' }
  };
  const drawRolloutRows = R273.buildRollouts({
    policy: syntheticPolicy,
    policySeat: 'ally',
    match: drawMatch,
    initialState: publicRoster,
    scenario: syntheticScenario,
    rolloutFeatureProvider: PublicStateWinFeatures.buildPublicStateWinFeatures,
    rolloutFeatureProviderIdentity: providerIdentity,
    rolloutFeatureProviderIdentitySha256: R273.sha256(providerIdentity),
    pairId: 'synthetic-public-state-feature-draw-pair'
  });
  assert.equal(drawRolloutRows.length, 1);
  assert.equal(drawRolloutRows[0].outcome, 'draw',
    'draw is retained as a distinct non-binary outcome, never coerced to a loss');

  assert.throws(() => PublicStateWinFeatures.createPublicStateWinFeatureProviderIdentity({
    sourceSha256: 'not-a-sha256'
  }), /sourceSha256 must come from the registered public-state WPR module entry/);

  // R244 owner-private current effective channels are captured only for the
  // acting row, carry per-field knownness, and feed a separately versioned
  // action model provider. The frozen 66-feature R455 builder is unchanged.
  const r244Specs = StrategicObservation.R244_OWNER_PRIVATE_COMBAT_PROFILE_CHANNELS;
  function makeR244Observation(overrides = {}, profileOptions = {}) {
    const actorSide = profileOptions.actorSide || 'ally';
    const profileActorSide = profileOptions.profileActorSide || actorSide;
    const profileSourceSide = profileOptions.profileSourceSide || profileActorSide;
    const sourceFieldStates = {};
    const actor = {
      id: 'r244-owner-actor',
      side: actorSide,
      position: 1,
      class: 'Warrior',
      role: 'fighter',
      hp: 80,
      maxHP: 100,
      alive: true,
      shield: 0,
      tokens: 30,
      tokensMax: 40,
      resource: 20,
      resourceMax: 100,
      effects: [],
      attackCore: 200,
      attackEquipment: 20,
      petAttackContribution: 5,
      defenseCore: 100,
      defenseEquipment: 10,
      petDefenseContribution: 4,
      petDefenseRaw: 2
    };
    for (const spec of r244Specs) {
      const override = overrides[spec.engineField];
      let state;
      if (override?.state === 'absent') {
        delete actor[spec.engineField];
        state = 'absent';
      } else if (override?.state === 'null') {
        actor[spec.engineField] = null;
        state = 'null';
      } else if (override?.state === 'malformed') {
        actor[spec.engineField] = 'not-a-number';
        state = 'nonempty_string';
      } else if (override?.state === 'accessor') {
        Object.defineProperty(actor, spec.engineField, {
          configurable: true,
          enumerable: true,
          get() { r244AccessorCalls += 1; return 123; }
        });
        state = 'accessor';
      } else {
        const value = override && Object.prototype.hasOwnProperty.call(override, 'value')
          ? override.value : actor[spec.engineField];
        actor[spec.engineField] = value;
        state = value === 0 ? 'number_zero' : 'number_positive';
      }
      sourceFieldStates[spec.sourceField] = state;
    }
    sourceFieldStates.hp_max = 'number_positive';
    if (profileOptions.omitSourceLedger !== true) actor.sourceFieldStates = sourceFieldStates;
    const complete = r244Specs.every(spec =>
      sourceFieldStates[spec.sourceField] === 'number_zero'
        || sourceFieldStates[spec.sourceField] === 'number_positive');
    if (profileOptions.omitProfile !== true) actor.currentCombatProfile = {
      schema: 'veyra.current_viewer_combat_profile.r244.v1',
      source: 'pvp_battle_state.php',
      temporalScope: 'current_same_response_roster_snapshot',
      profileStage: 'current_effective_combat_channels',
      matchId: Object.prototype.hasOwnProperty.call(profileOptions, 'matchId')
        ? profileOptions.matchId : 'private-match-id-must-not-project',
      turnNo: Object.prototype.hasOwnProperty.call(profileOptions, 'turnNo') ? profileOptions.turnNo : 7,
      lastLogId: Object.prototype.hasOwnProperty.call(profileOptions, 'lastLogId') ? profileOptions.lastLogId : 91,
      actorUnitKey: Object.prototype.hasOwnProperty.call(profileOptions, 'actorUnitKey')
        ? profileOptions.actorUnitKey : 'private-unit-key-must-not-project',
      actorSide: profileActorSide,
      status: complete ? 'complete' : 'incomplete',
      combatStatChannelsComplete: complete,
      fields: r244Specs.map(spec => ({
        engineField: spec.engineField,
        sourceField: spec.sourceField,
        sourcePath: 'teams.' + profileSourceSide + '.players_by_num.1.' + spec.sourceField,
        state: sourceFieldStates[spec.sourceField]
      }))
    };
    const opponent = {
      id: 'r244-opponent',
      side: actorSide === 'ally' ? 'enemy' : 'ally',
      position: 1,
      class: 'Warrior',
      role: 'fighter',
      hp: 90,
      maxHP: 100,
      alive: true,
      shield: 0,
      tokens: 20,
      tokensMax: 40,
      resource: 0,
      resourceMax: 100,
      effects: []
    };
    return StrategicObservation.buildActorObservableSelectorInput({
      roster: [actor, opponent],
      actorId: actor.id,
      legalActions: [],
      perspectiveSide: actorSide,
      ply: 1
    }).observation;
  }
  const R420_SOURCE_SKILLS_BY_OBSERVATION = new WeakMap();
  const R420_SOURCE_CONTEXT_BY_OBSERVATION = new WeakMap();
  function makeSourceBoundR244TrainingObservation(
    attackCore, mutateProfile = null, engineMaxHpOverride = undefined, readinessOverrides = null
  ) {
    const payload = {
      ok: true,
      match_id: 7001,
      match: { match_id: 7001, turn_no: 4, ended: false },
      me: {
        user_id: 'u-1', in_match: true, alive: true,
        skills: [{ id: 'live-skill-1', name: 'Slash', target: 'enemy',
          cost: 0, resource_cost: 0, requires_full_resource: 0,
          cooldown_remaining: 2, charges_remaining: 0, available: false }]
      },
      turn: { user_id: 'u-1', side: 'ally', key: 'ally:1' },
      teams: {
        ally: { players_by_num: { '1': {
          key: 'ally:1', user_id: 'u-1', alive: true, hp: 80, hp_max: 100, shield: 0,
          tokens: 30, tokens_max: 40, advanced_resource: 20,
          advanced_resource_max: 100, advanced_class_name: 'Warrior',
          advanced_resource_name: 'Rage', effects: [],
          attack_core_effective: attackCore, equipment_attack: 20,
          pet_attack_contribution: 5, defense_core_effective: 100,
          equipment_defense: 10, pet_defense_contribution: 4,
          pet_defense_raw_total: 2
        } } },
        enemy: { players_by_num: { '1': {
          key: 'enemy:1', user_id: 'enemy-1', alive: true, hp: 90, hp_max: 100, shield: 0,
          tokens: 20, tokens_max: 40, advanced_resource: 0,
          advanced_resource_max: 100, advanced_class_name: 'Mage',
          advanced_resource_name: 'Mana', effects: []
        } } }
      },
      last_log_id: 12,
      new_logs: []
    };
    if (readinessOverrides && typeof readinessOverrides === 'object') {
      const skillRow = payload.me.skills[0];
      if (readinessOverrides.omitReadiness === true) {
        delete skillRow.cooldown_remaining;
        delete skillRow.charges_remaining;
        delete skillRow.available;
      }
      const readinessValues = readinessOverrides.values || null;
      if (readinessValues) Object.assign(skillRow, readinessValues);
      for (const field of readinessOverrides.nonEnumerableFields || []) {
        const value = skillRow[field];
        delete skillRow[field];
        Object.defineProperty(skillRow, field, {
          configurable: true, enumerable: false, writable: true, value
        });
      }
      if (readinessOverrides.inheritedFields) {
        const inherited = Object.create(Object.getPrototypeOf(skillRow));
        for (const [field, value] of Object.entries(readinessOverrides.inheritedFields)) {
          delete skillRow[field];
          Object.defineProperty(inherited, field, {
            configurable: true, enumerable: true, writable: true, value
          });
        }
        Object.setPrototypeOf(skillRow, inherited);
      }
      if (readinessOverrides.descriptorReadSequences) {
        const readCounts = Object.create(null);
        const sequences = readinessOverrides.descriptorReadSequences;
        payload.me.skills[0] = new Proxy(skillRow, {
          getOwnPropertyDescriptor(target, property) {
            const descriptor = Reflect.getOwnPropertyDescriptor(target, property);
            if (!descriptor || typeof property !== 'string'
                || !Object.prototype.hasOwnProperty.call(sequences, property)) {
              return descriptor;
            }
            const sequence = sequences[property];
            if (!Array.isArray(sequence) || sequence.length === 0) return descriptor;
            const readCount = (readCounts[property] || 0) + 1;
            readCounts[property] = readCount;
            const value = sequence[Math.min(readCount - 1, sequence.length - 1)];
            return { ...descriptor, value };
          }
        });
      }
    }
    // Mirror the production transport's trusted pre-callback snapshot
    // sequence. This exact normalized object is the only same-response state
    // allowed to mint R420 readiness after Native/page callbacks begin.
    const registeredNormalizedState = GameClientState.normalizeGameClientBattleState(payload, {
      pageUserId: 'u-1', myBattleSide: 'ally'
    });
    if (readinessOverrides && readinessOverrides.sourceStateOverrides) {
      const metadata = registeredNormalizedState.me.skills[0].descriptorMetadata;
      for (const [field, sourceState] of Object.entries(readinessOverrides.sourceStateOverrides)) {
        metadata.readinessSourceStates[field] = sourceState;
      }
    }
    GameClientState.freezeNormalizedR244State(registeredNormalizedState);
    assert.equal(
      SourceResponseIdentity.registerPreCallbackNormalizedR244State(
        registeredNormalizedState, payload
      ),
      true,
      'the transport registers exactly one frozen pre-callback snapshot per response object'
    );
    const engineInput = GameClientState.buildGameClientNativeEngineInput({
      payload, pageUserId: 'u-1', myBattleSide: 'ally',
      normalizedState: registeredNormalizedState
    });
    const engineActor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
    const nativeProfileCapability = GameClientState.readNativeR244CurrentViewerProfileBinding(
      engineActor, engineActor.currentCombatProfile
    );
    assert.ok(nativeProfileCapability && nativeProfileCapability.sourceResponseIdentity,
      'the Native adapter must mint an opaque same-response profile capability before observation projection');
    assert.equal(engineActor.shield, 0,
      'same-response Native profile fixture retains the explicit aggregate shield input');
    const sourceBoundActor = engineInput.roster.find(unit => unit.id === engineInput.actorId);
    if (engineMaxHpOverride !== undefined) sourceBoundActor.maxHP = engineMaxHpOverride;
    if (typeof mutateProfile === 'function') mutateProfile(sourceBoundActor.currentCombatProfile);
    const enemy = engineInput.roster.find(unit => unit.side === 'enemy');
    const selectorInput = StrategicObservation.buildActorObservableSelectorInput({
      roster: engineInput.roster,
      actorId: engineInput.actorId,
      legalActions: [{
        actorId: engineInput.actorId,
        targetId: enemy.id,
        skill: 'Slash',
        kind: 'attack',
        targetCount: 1,
        targets: [enemy.id]
      }],
      perspectiveSide: 'ally',
      ply: 1
    });
    const observation = selectorInput.observation;
    const transferDiagnostics =
      StrategicObservation.getActorObservableR244ProfileBindingTransferDiagnostics(observation);
    if (typeof mutateProfile === 'function') {
      assert.deepEqual(transferDiagnostics, {
        adapterCapabilityPresent: true,
        safeUnitCapabilityPresent: true,
        selectorActorIdentityMatches: true,
        projectedUnitCapabilityPresent: true,
        actorRowProfilePresent: true,
        actorProfileProvenance: 'invalid_r244_profile_uninspectable',
        actorProfileValidationFailure: 'profile_identity_binding',
        actorSourceSideMatchesBinding: true,
        actorRowCapabilityPresent: false
      }, 'identity-mutated profiles retain a diagnostic trace but cannot retain actor-row capability');
      assert.equal(StrategicObservation.getActorObservableR244ProfileBinding(observation), null,
        'a changed profile identity must fail the final capability check');
    } else {
      assert.deepEqual(transferDiagnostics, {
        adapterCapabilityPresent: true,
        safeUnitCapabilityPresent: true,
        selectorActorIdentityMatches: true,
        projectedUnitCapabilityPresent: true,
        actorRowProfilePresent: true,
        actorProfileProvenance: 'r244_same_response_declared',
        actorProfileValidationFailure: null,
        actorSourceSideMatchesBinding: true,
        actorRowCapabilityPresent: true
      }, 'the exact adapter capability must survive each private roster/actor projection stage without exposing its token');
      assert.ok(StrategicObservation.getActorObservableR244ProfileBinding(observation),
        'the actor-observable selector must preserve the adapter-minted capability across both safe snapshots');
    }
    // Retain the original current-response skill row for R420 test binding;
    // readiness is not fabricated from the candidate or from another actor.
    R420_SOURCE_SKILLS_BY_OBSERVATION.set(observation, payload.me.skills[0]);
    R420_SOURCE_CONTEXT_BY_OBSERVATION.set(observation, {
      payload, engineInput, normalizedState: registeredNormalizedState
    });
    const actorRow = observation.units.find(row => row.ref === observation.perspective.actorRef);
    assert.equal(actorRow.public.shield, 0,
      'same-response actor observation retains the explicit aggregate shield input');
    return observation;
  }
  function makeR420ReadinessCandidate(observation, baseCandidate, {
    skillNameOverride = null,
    normalizedStateOverride = null,
    expectCapability = true
  } = {}) {
    const responseBinding = StrategicObservation.getActorObservableR244ProfileBinding(observation);
    assert.ok(responseBinding,
      'R420 fixture requires the validated current-viewer R244 actor binding');
    assert.equal(Object.prototype.hasOwnProperty.call(responseBinding, 'sourceResponseIdentity'), false,
      'the opaque SourceResponseIdentity token never leaves the observation module');
    const sourceContext = R420_SOURCE_CONTEXT_BY_OBSERVATION.get(observation);
    assert.ok(sourceContext, 'R420 candidate must retain the Native response context');
    const normalizedState = normalizedStateOverride || sourceContext.normalizedState;
    assert.ok(normalizedState, 'candidate resolver must receive the captured normalized source state');
    const rootConstruction = {
      matchId: String(normalizedState.match.matchId),
      lastLogId: normalizedState.stream.lastLogId,
      turnNo: normalizedState.match.turnNo,
      actorBattleKey: normalizedState.turn.key,
      viewerUserId: normalizedState.me.userId,
      viewerSide: normalizedState.turn.side
    };
    const descriptorBinding = CurrentViewerSkillDescriptorMetadata.createCurrentViewerSkillDescriptorBinding({
      ...rootConstruction,
      pageUserId: 'u-1',
      pageUserIdType: 'string',
      skills: normalizedState.me.skills
    });
    const decisionContext = {
      rootConstruction,
      gameClientNormalizedState: normalizedState,
      gameClientState: sourceContext.payload,
      gameClientActorId: sourceContext.engineInput.actorId,
      gameClientActorBattleKey: sourceContext.engineInput.actorBattleKey,
      gameClientActorUserId: 'u-1',
      gameClientBattleSide: 'ally',
      gameClientPageUserId: 'u-1',
      currentViewerSkillDescriptorBinding: descriptorBinding
    };
    const resolvedBinding =
      CurrentViewerSkillDescriptorMetadata.resolveCurrentViewerSkillDescriptorBinding(
        decisionContext, sourceContext.engineInput.actorId, 'Slash'
      );
    const candidate = {
      ...baseCandidate,
      actorId: sourceContext.engineInput.actorId,
      skill: skillNameOverride || baseCandidate.skill,
      currentViewerSkillDescriptor: resolvedBinding,
      legalityEvidence: {
        ...(baseCandidate.legalityEvidence || {}),
        currentViewerSkillDescriptor: {
          source: resolvedBinding.source,
          identity: { ...resolvedBinding.identity },
          descriptorSchema: resolvedBinding.descriptor.descriptorMetadata.descriptorSchema,
          sourceFieldsPresent: resolvedBinding.descriptor.descriptorMetadata.sourceFieldsPresent
        }
      }
    };
    // This mirrors the NativeActionCatalog handoff after it clones the
    // resolver-owned descriptor into the immutable action candidate.
    assert.equal(
      CurrentViewerSkillDescriptorMetadata.copyCurrentViewerSkillReadinessCapability(
        resolvedBinding, candidate
      ),
      expectCapability,
      expectCapability
        ? 'the transport-registered snapshot issues a resolver-owned response capability'
        : 'a re-normalized same-payload state cannot mint a response capability'
    );
    const selectorInput = StrategicObservation.buildActorObservableSelectorInput({
      roster: sourceContext.engineInput.roster,
      actorId: sourceContext.engineInput.actorId,
      legalActions: [candidate],
      perspectiveSide: 'ally',
      ply: 1
    });
    const projectedCandidate = selectorInput.candidates[0];
    assert.equal(Object.prototype.hasOwnProperty.call(projectedCandidate, 'currentViewerSkillDescriptor'), false,
      'raw current-viewer descriptor metadata is stripped before model feature callbacks');
    assert.equal(Object.prototype.hasOwnProperty.call(projectedCandidate, 'legalityEvidence'), false,
      'raw legality descriptor evidence is stripped before model feature callbacks');
    return projectedCandidate;
  }

  let r244AccessorCalls = 0;
  const r244AttackCandidate = {
    skill: 'Slash', kind: 'attack', target: 'enemy:1', targets: ['enemy:1'], targetCount: 1
  };
  const r244NativeCandidate = {
    skill: 'Slash', kind: 'native', target: 'self:1', targets: ['self:1'], targetCount: 1
  };
  const r244HighObservation = makeR244Observation({ attackCore: { value: 200 } }, { omitProfile: true });
  const r244ActorRow = r244HighObservation.units.find(row => row.ref === r244HighObservation.perspective.actorRef);
  const r244OpponentRow = r244HighObservation.units.find(row => row.side === 'opponent');
  assert.equal(r244ActorRow.actorPrivateProfile.schema,
    'veyra.actor_private_combat_profile_observation.r244.v1');
  assert.equal(r244ActorRow.actorPrivateProfile.provenance, 'source_field_state_projection');
  assert.equal(r244ActorRow.actorPrivateProfile.channels.attackCore.sourcePath, null,
    'a source-field ledger without the opaque response capability is not promoted to a same-response profile');
  assert.equal(r244ActorRow.actorPrivateProfile.channels.attackCore.value, 200);
  assert.equal(r244ActorRow.actorPrivateProfile.channels.attackCore.stateCategory, 'known');
  assert.equal(Object.prototype.hasOwnProperty.call(r244OpponentRow, 'actorPrivateProfile'), false,
    'owner-private profile must not be projected onto opponent rows');
  assert.equal(Object.prototype.hasOwnProperty.call(r244ActorRow.public, 'attackCore'), false,
    'private combat profile must not enter the frozen public-value row');
  assert.equal(Object.prototype.hasOwnProperty.call(r244ActorRow.actorPrivateProfile, 'matchId'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(r244ActorRow.actorPrivateProfile, 'actorUnitKey'), false);

  const r455Features = PolicyRuntime.buildActionValueFeatures(r244HighObservation, r244AttackCandidate);
  const r244Features = PolicyRuntime.buildOwnerPrivateActionValueFeatures(r244HighObservation, r244AttackCandidate);
  assert.equal(PolicyRuntime.OWNER_PRIVATE_ACTION_FEATURE_SCHEMA, 'veyra.owner_private_action_features.r244.v7');
  assert.equal(PolicyRuntime.model.featureNames.length, 66,
    'R455 remains the frozen 66-feature action model');
  assert.equal(Object.keys(r455Features).length, 66,
    'the frozen R455 feature vector retains its exact 66-key schema');
  assert.equal(Object.keys(r244Features).length, PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.length);
  assert.deepEqual(Object.keys(r244Features).sort(),
    PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.slice().sort());

  assert.equal(PolicyRuntime.OWNER_PRIVATE_ACTION_FEATURE_SCHEMA,
    'veyra.owner_private_action_features.r244.v7');
  assert.equal(PolicyRuntime.OWNER_PRIVATE_ACTION_FEATURE_NAMES.length, 350);
  assert.equal(PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.length, 416);
  assert.equal(OwnerPrivateActionValueResearch.RESEARCH_RUN_SCHEMA,
    'veyra.owner_private_action_value_research_run.r244.v1');
  assert.equal(OwnerPrivateActionValueResearch.RESEARCH_MODEL_SCHEMA,
    PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_MODEL_SCHEMA);
  assert.equal(OwnerPrivateActionValueResearch.FEATURE_SCHEMA,
    PolicyRuntime.OWNER_PRIVATE_ACTION_FEATURE_SCHEMA);
  assert.equal(OwnerPrivateActionValueResearch.PROVIDER_ID,
    PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_ID);
  assert.equal(OwnerPrivateActionValueResearch.PROVIDER_VERSION,
    PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_VERSION);
  assert.equal(OwnerPrivateActionValueResearch.PROVIDER_CONFIG_SHA256,
    PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256);
  assert.match(PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_IMPLEMENTATION_SHA256,
    /^[a-f0-9]{64}$/,
    'the R369 private feature implementation is source-bound in the immutable provider identity');
  assert.match(OwnerPrivateActionValueResearch.PROVIDER_CONFIG_SHA256, /^[a-f0-9]{64}$/);
  const publicR455Baseline = OwnerPrivateActionValueResearch.createR455BaselineDescriptor();
  const publicR455BaselinePolicy = publicR455Baseline.createPolicy();
  assert.equal(publicR455Baseline.id, 'veyra.public_r455_decision_baseline');
  assert.equal(publicR455BaselinePolicy.id, publicR455Baseline.id);
  assert.equal(publicR455BaselinePolicy.version, PolicyRuntime.MODEL_ID);
  assert.equal(publicR455BaselinePolicy.configSha256, PolicyRuntime.MODEL_SHA256);
  assert.equal(typeof publicR455BaselinePolicy.selectAction, 'function',
    'the private research runner pairs the trained policy with the actual public R455 decision selector');
  assert.throws(
    () => PolicyRuntime.createOwnerPrivateActionValueResearchChooser({}),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_MODEL_SCHEMA_MISMATCH',
    'the private chooser rejects unversioned and feature-schema-mismatched artifacts'
  );
  assert.throws(
    () => OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime({}),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_RESEARCH_ARTIFACT_INVALID',
    'no opt-in chooser is returned without a completed versioned Engine research run'
  );
  assert.equal(PolicyRuntime.getCompactPolicyInfo().id, PolicyRuntime.model.policyVersion,
    'the public R455 descriptor remains the default; private research is opt-in only');
  assert.equal(PolicyRuntime.getCompactPolicyInfo().featureCount, 66);

  // This synthetic fixture verifies only the versioned chooser contract;
  // it is not used as evidence of training lift. The maintained R369 runner
  // below accepts Engine-generated counterfactual rows for all model claims.
  const privateResearchTrainingRows = Array.from({ length: 5 }, (_, index) => {
    const row = makeRow('private-research-contract-' + index, { complete: true });
    for (const action of row.actions) {
      const features = Object.fromEntries(
        PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.map(name => [name, 0])
      );
      features.actorPrivateR244_attackCoreKnown =
        action.actionId === 'high-utility-action' ? 1 : 0;
      action.features = features;
    }
    return row;
  });
  const privateResearchTestModel = Learning.trainActionValueModel({
    rows: privateResearchTrainingRows,
    featureNames: PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES,
    lambda: 1,
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'complete_catalog_only'
  });
  assert.deepEqual(privateResearchTestModel.featureNames.slice().sort(),
    PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.slice().sort());
  const privateResearchModelArtifact = {
    schema: PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_MODEL_SCHEMA,
    featureSchema: PolicyRuntime.OWNER_PRIVATE_ACTION_FEATURE_SCHEMA,
    providerId: PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_ID,
    providerVersion: PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_VERSION,
    providerConfigSha256: PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256,
    featureNames: PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES,
    providerBinding: {
      id: PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_ID,
      configSha256: PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256,
      implementationSha256: PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_IMPLEMENTATION_SHA256
    },
    model: privateResearchTestModel
  };
  const privateResearchChooser =
    PolicyRuntime.createOwnerPrivateActionValueResearchChooser(privateResearchModelArtifact);
  assert.equal(typeof privateResearchChooser, 'function',
    'a schema-bound private model can construct its separate opt-in chooser');

  const expectedProviderImplementationSha256 = Learning.digest({
    schema: 'veyra.callback_implementation_binding_r370.v1',
    id: PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_ID,
    configSha256: PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256,
    implementationSource: Function.prototype.toString.call(
      PolicyRuntime.buildOwnerPrivateActionValueFeatures
    )
  });
  assert.equal(PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_IMPLEMENTATION_SHA256,
    expectedProviderImplementationSha256,
    'private runtime and R369 callback binding must use the exact same provider implementation digest');

  const syntheticResearchResult = {
    schema: 'veyra.engine_learning_pipeline_r369.v1',
    providerBindings: {
      actionFeatures: privateResearchModelArtifact.providerBinding
    },
    artifacts: { actionValue: { model: privateResearchTestModel } },
    evaluation: { oracleRows: 2 },
    qualification: { sourceBackedTraining: false, productionSubmission: false }
  };
  const pairedR455Summary = {
    policy: {
      id: OwnerPrivateActionValueResearch.R455_BASELINE_ID,
      version: PolicyRuntime.MODEL_ID,
      configSha256: PolicyRuntime.MODEL_SHA256
    },
    rootCount: 2,
    candidateSetCoverage: {
      completeRootCount: 2,
      incompleteRootCount: 0,
      completeRate: 1,
      denominator: 2
    },
    selection: {
      attemptCount: 2,
      completeCandidateSetAttemptCount: 2,
      selectedCount: 2,
      observedSynchronousOutcomeCount: 2,
      completeCandidateSetOutcomeCount: 2,
      outOfSetCount: 0,
      invalidSelectionCount: 0,
      asyncCount: 0,
      failureCount: 0,
      illegalSelectionCount: 0,
      illegalSelectionDenominator: 2
    }
  };
  syntheticResearchResult.evaluation.decisionBaselines = [pairedR455Summary];

  assert.equal(
    OwnerPrivateActionValueResearch.hasCompletePairedR455Baseline(pairedR455Summary, 2),
    true,
    'a fully selected, synchronous and complete candidate-set R455 baseline can qualify as paired'
  );
  const attemptedButFailedBaseline = {
    ...pairedR455Summary,
    selection: {
      ...pairedR455Summary.selection,
      selectedCount: 0,
      observedSynchronousOutcomeCount: 0,
      completeCandidateSetOutcomeCount: 0,
      failureCount: 2
    }
  };
  assert.equal(
    OwnerPrivateActionValueResearch.hasCompletePairedR455Baseline(attemptedButFailedBaseline, 2),
    false,
    'attempt counts alone cannot qualify roots where every baseline selection failed'
  );
  const incompleteCandidateBaseline = {
    ...pairedR455Summary,
    candidateSetCoverage: {
      completeRootCount: 1,
      incompleteRootCount: 1,
      completeRate: 0.5,
      denominator: 2
    },
    selection: {
      ...pairedR455Summary.selection,
      completeCandidateSetAttemptCount: 1,
      completeCandidateSetOutcomeCount: 1,
      illegalSelectionDenominator: 1
    }
  };
  assert.equal(
    OwnerPrivateActionValueResearch.hasCompletePairedR455Baseline(incompleteCandidateBaseline, 2),
    false,
    'a known-subset/incomplete candidate root is not a complete paired baseline outcome'
  );
  const syntheticResearchRun = {
    schema: OwnerPrivateActionValueResearch.RESEARCH_RUN_SCHEMA,
    featureSchema: OwnerPrivateActionValueResearch.FEATURE_SCHEMA,
    providerId: OwnerPrivateActionValueResearch.PROVIDER_ID,
    providerVersion: OwnerPrivateActionValueResearch.PROVIDER_VERSION,
    providerConfigSha256: OwnerPrivateActionValueResearch.PROVIDER_CONFIG_SHA256,
    modelArtifact: privateResearchModelArtifact,
    baselineDisposition: {
      status: 'paired_complete', reason: null, expectedRootCount: 2,
      completeCandidateRootCount: 2, incompleteCandidateRootCount: 0,
      selectedCount: 2, completeCandidateSetOutcomeCount: 2, evidenceScope: 'engine_simulator'
    },
    pairedPublicR455Baseline: pairedR455Summary,
    publicR455BaselineDiagnostic: null,
    result: syntheticResearchResult
  };
  const explicitPrivateRuntime =
    OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime(
      syntheticResearchRun
    );
  assert.equal(explicitPrivateRuntime.activation, 'explicit_opt_in_research_only');
  assert.equal(explicitPrivateRuntime.defaultR455RuntimeChanged, false);
  assert.equal(explicitPrivateRuntime.productionSubmissionEligible, false);
  assert.equal(explicitPrivateRuntime.policySelectorOptions.chooseMove, explicitPrivateRuntime.chooseMove);
  assert.equal(explicitPrivateRuntime.policy.id, 'veyra.r244.owner_private_action_value');

  // Public research-artifact ingress must never dispatch caller getters and
  // must detach the immutable model before constructing an opt-in chooser.
  let researchArtifactGetterCalls = 0;
  const accessorResearchArtifact = { ...privateResearchModelArtifact };
  Object.defineProperty(accessorResearchArtifact, 'schema', {
    enumerable: true,
    configurable: true,
    get() {
      researchArtifactGetterCalls += 1;
      return PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_MODEL_SCHEMA;
    }
  });
  assert.throws(
    () => PolicyRuntime.validateOwnerPrivateActionValueResearchModel(accessorResearchArtifact),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
    'model-artifact ingress rejects root accessors without executing them'
  );
  assert.equal(researchArtifactGetterCalls, 0,
    'root model-artifact accessors are never dispatched');
  const nestedAccessorResearchArtifact = {
    ...privateResearchModelArtifact,
    providerBinding: { ...privateResearchModelArtifact.providerBinding }
  };
  Object.defineProperty(nestedAccessorResearchArtifact.providerBinding, 'configSha256', {
    enumerable: true,
    configurable: true,
    get() {
      researchArtifactGetterCalls += 1;
      return PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256;
    }
  });
  assert.throws(
    () => PolicyRuntime.validateOwnerPrivateActionValueResearchModel(nestedAccessorResearchArtifact),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
    'nested model-artifact accessors are rejected without executing them'
  );
  assert.equal(researchArtifactGetterCalls, 0,
    'nested provider-binding accessors are never dispatched');

  const originalGetOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  const originalArrayIsArray = Array.isArray;
  const originalArraySlice = Array.prototype.slice;
  const poisonArtifactIntrinsics = target => new Proxy(target, {
    ownKeys(source) {
      Object.getOwnPropertyDescriptor = function poisonedGetOwnPropertyDescriptor() {
        throw new Error('poisoned ambient Object.getOwnPropertyDescriptor');
      };
      Array.isArray = function poisonedArrayIsArray() { return false; };
      Array.prototype.slice = function poisonedArraySlice() {
        throw new Error('poisoned ambient Array.prototype.slice');
      };
      return Reflect.ownKeys(source);
    }
  });
  let poisonedArtifactError = null;
  try {
    PolicyRuntime.validateOwnerPrivateActionValueResearchModel(
      poisonArtifactIntrinsics(privateResearchModelArtifact)
    );
  } catch (error) {
    poisonedArtifactError = error;
  } finally {
    Object.getOwnPropertyDescriptor = originalGetOwnPropertyDescriptor;
    Array.isArray = originalArrayIsArray;
    Array.prototype.slice = originalArraySlice;
  }
  assert.equal(poisonedArtifactError?.code, 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
    'a root Proxy that poisons ambient descriptor and array intrinsics is rejected');

  // A caller-controlled descriptor callback can also install an inherited
  // numeric setter without changing the Array.prototype identity or the
  // captured Array methods. The graph copier must publish scratch and output
  // array slots through captured defineProperty rather than [[Set]].
  const nativeDefineProperty = Object.defineProperty;
  const nativeDeleteProperty = Reflect.deleteProperty;
  const originalArrayZeroDescriptor = Object.getOwnPropertyDescriptor(Array.prototype, '0');
  let arraySlotPoisonTriggered = false;
  let inheritedArraySlotSetterCalls = 0;
  let inheritedSetterSnapshot = null;
  const arraySlotPoisonArtifact = new Proxy(privateResearchModelArtifact, {
    getOwnPropertyDescriptor(target, key) {
      if (!arraySlotPoisonTriggered) {
        arraySlotPoisonTriggered = true;
        nativeDefineProperty(Array.prototype, '0', {
          configurable: true,
          enumerable: false,
          set() {
            inheritedArraySlotSetterCalls += 1;
            throw new Error('inherited Array.prototype[0] setter must not receive detached graph publication');
          }
        });
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  try {
    inheritedSetterSnapshot =
      PolicyRuntime.validateOwnerPrivateActionValueResearchModel(arraySlotPoisonArtifact);
  } finally {
    if (originalArrayZeroDescriptor) {
      nativeDefineProperty(Array.prototype, '0', originalArrayZeroDescriptor);
    } else {
      nativeDeleteProperty(Array.prototype, '0');
    }
  }
  assert.equal(arraySlotPoisonTriggered, true,
    'the source descriptor callback must install the inherited numeric setter');
  assert.equal(inheritedArraySlotSetterCalls, 0,
    'graph snapshot scratch and output arrays must bypass inherited numeric setters');
  assert.equal(inheritedSetterSnapshot.featureNames.length,
    PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.length,
    'the detached graph snapshot remains complete after the inherited setter is installed');

  const mutableResearchRun = {
    ...syntheticResearchRun,
    modelArtifact: {
      ...syntheticResearchRun.modelArtifact,
      model: {
        ...syntheticResearchRun.modelArtifact.model,
        coefficients: syntheticResearchRun.modelArtifact.model.coefficients.slice()
      }
    }
  };
  const runtimeModelCoefficient = mutableResearchRun.modelArtifact.model.coefficients[0];
  const detachedResearchRuntime =
    OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime(mutableResearchRun);
  mutableResearchRun.modelArtifact.model.coefficients[0] = runtimeModelCoefficient + 123;
  assert.equal(detachedResearchRuntime.modelArtifact.model.coefficients[0], runtimeModelCoefficient,
    'post-validation mutation of the caller-owned model cannot change the opt-in runtime model');
  assert.notStrictEqual(detachedResearchRuntime.modelArtifact.model, mutableResearchRun.modelArtifact.model,
    'the runtime closes over a detached model object');

  const nestedProxyRun = {
    ...syntheticResearchRun,
    result: {
      ...syntheticResearchResult,
      providerBindings: poisonArtifactIntrinsics(syntheticResearchResult.providerBindings)
    }
  };
  let nestedProxyRunError = null;
  try {
    OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime(nestedProxyRun);
  } catch (error) {
    nestedProxyRunError = error;
  } finally {
    Object.getOwnPropertyDescriptor = originalGetOwnPropertyDescriptor;
    Array.isArray = originalArrayIsArray;
    Array.prototype.slice = originalArraySlice;
  }
  assert.equal(nestedProxyRunError?.code, 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
    'a nested result/provider-binding Proxy that poisons ambient intrinsics is rejected');


  let descriptorDriftReads = 0;
  const descriptorDriftArtifact = new Proxy(privateResearchModelArtifact, {
    getOwnPropertyDescriptor(target, key) {
      const descriptor = Reflect.getOwnPropertyDescriptor(target, key);
      if (key === 'schema' && descriptorDriftReads++ > 0) {
        return { ...descriptor, value: 'veyra.owner_private_action_value_research_model.tampered' };
      }
      return descriptor;
    }
  });
  assert.throws(
    () => PolicyRuntime.validateOwnerPrivateActionValueResearchModel(descriptorDriftArtifact),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
    'a Proxy that changes a previously captured own descriptor is rejected'
  );

  let ownKeysDriftReads = 0;
  const ownKeysDriftArtifact = new Proxy({ ...privateResearchModelArtifact }, {
    ownKeys(target) {
      ownKeysDriftReads += 1;
      const keys = Reflect.ownKeys(target);
      return ownKeysDriftReads === 1 ? keys : [...keys, 'lateInjectedField'];
    }
  });
  assert.throws(
    () => PolicyRuntime.validateOwnerPrivateActionValueResearchModel(ownKeysDriftArtifact),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
    'a Proxy that changes its own-key set during the snapshot is rejected'
  );

  const cyclicResearchArtifact = { ...privateResearchModelArtifact };
  cyclicResearchArtifact.self = cyclicResearchArtifact;
  assert.throws(
    () => PolicyRuntime.validateOwnerPrivateActionValueResearchModel(cyclicResearchArtifact),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
    'cyclic research artifacts are rejected instead of being partially retained'
  );

  const sparseFeatureNames = new Array(PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.length);
  sparseFeatureNames[0] = PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES[0];
  const sparseResearchArtifact = {
    ...privateResearchModelArtifact,
    featureNames: sparseFeatureNames
  };
  assert.throws(
    () => PolicyRuntime.validateOwnerPrivateActionValueResearchModel(sparseResearchArtifact),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
    'sparse feature-name arrays are rejected at artifact ingress'
  );

  const exoticFeatureNames = PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.slice();
  Object.setPrototypeOf(exoticFeatureNames, { inheritedFeatureName: 'not-allowed' });
  const exoticResearchArtifact = {
    ...privateResearchModelArtifact,
    featureNames: exoticFeatureNames
  };
  assert.throws(
    () => PolicyRuntime.validateOwnerPrivateActionValueResearchModel(exoticResearchArtifact),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
    'arrays with an inherited/exotic prototype are rejected at artifact ingress'
  );

  const accessorResearchRun = { ...syntheticResearchRun };
  Object.defineProperty(accessorResearchRun, 'providerVersion', {
    enumerable: true,
    configurable: true,
    get() {
      researchArtifactGetterCalls += 1;
      return OwnerPrivateActionValueResearch.PROVIDER_VERSION;
    }
  });
  assert.throws(
    () => OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime(accessorResearchRun),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_ARTIFACT_UNINSPECTABLE',
    'research-run root accessors are rejected before runtime eligibility checks'
  );
  assert.equal(researchArtifactGetterCalls, 0,
    'research-run accessors are never dispatched');
  assert.throws(
    () => OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime({
      ...syntheticResearchRun,
      baselineDisposition: {
        status: 'nonpaired_diagnostic', reason: 'incomplete_candidate_set_coverage',
        expectedRootCount: 2, completeCandidateRootCount: 1, incompleteCandidateRootCount: 1,
        selectedCount: 2, completeCandidateSetOutcomeCount: 1, evidenceScope: 'engine_simulator'
      },
      pairedPublicR455Baseline: null,
      publicR455BaselineDiagnostic: {
        ...pairedR455Summary,
        candidateSetCoverage: {
          completeRootCount: 1, incompleteRootCount: 1, completeRate: 0.5, denominator: 2
        }
      }
    }),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_RESEARCH_PAIRING_INVALID',
    'known-subset diagnostics are retained as nonpaired results and cannot activate the paired runtime'
  );
  assert.throws(
    () => OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime({
      ...syntheticResearchRun,
      pairedPublicR455Baseline: {
        ...pairedR455Summary,
        policy: { ...pairedR455Summary.policy, version: 'R455-stale' }
      }
    }),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_RESEARCH_PAIRING_INVALID',
    'the opt-in runtime rejects a baseline artifact with a stale public R455 version'
  );
  assert.throws(
    () => OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime({
      ...syntheticResearchRun,
      pairedPublicR455Baseline: attemptedButFailedBaseline
    }),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_RESEARCH_PAIRING_INVALID',
    'the opt-in runtime rejects every-root attempts when the pinned R455 selector failed on all roots'
  );
  assert.throws(
    () => OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime({
      ...syntheticResearchRun,
      pairedPublicR455Baseline: incompleteCandidateBaseline
    }),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_RESEARCH_PAIRING_INVALID',
    'the opt-in runtime rejects a baseline with any incomplete/known-subset candidate root'
  );
  assert.throws(
    () => OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime({
      ...syntheticResearchRun,
      pairedPublicR455Baseline: pairedR455Summary,
      result: {
        ...syntheticResearchResult,
        evaluation: {
          ...syntheticResearchResult.evaluation,
          decisionBaselines: [attemptedButFailedBaseline]
        }
      }
    }),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_RESEARCH_PAIRING_INVALID',
    'the runtime loader independently verifies the exact baseline embedded in the R369 result'
  );
  assert.throws(
    () => OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime({
      ...syntheticResearchRun,
      result: {
        ...syntheticResearchResult,
        evaluation: {
          ...syntheticResearchResult.evaluation,
          decisionBaselines: [pairedR455Summary, pairedR455Summary]
        }
      }
    }),
    error => error && error.code === 'OWNER_PRIVATE_ACTION_RESEARCH_PAIRING_INVALID',
    'duplicate pinned R455 baseline receipts make the paired runtime ambiguous and are rejected'
  );
  assert.equal(PolicyRuntime.getCompactPolicyInfo().featureCount, 66,
    'the opt-in research runtime cannot replace the frozen public R455 model');
  assert.equal(PolicyRuntime.getCompactPolicyInfo().featureCount, 66,
    'constructing a private chooser does not replace or widen the public R455 model');
  assert.equal(r244Features.actorPrivateR244_attackCoreKnown, 1);
  assert.equal(r244Features.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 2);
  assert.equal(r244Features.actorPrivateR244_attackCoreEngineFractionOfMaxHP, 0,
    'source-ledger values never enter the simulator-only numeric slot');
  assert.equal(r244Features.actorPrivateR244_attackCoreProvenanceSourceFieldState, 1);
  assert.equal(r244Features.actorPrivateR244_attackCoreProvenanceR244, 0);
  assert.equal(r244Features.actorPrivateR244_attackCoreSourceAttackInteraction, 2);
  assert.equal(r244Features.actorPrivateR244_attackCoreSourceNativeInteraction, 0);
  assert.equal(r244Features.actorPrivateR244_effectStateBindingUnavailable, 1,
    'effect-state fields fail closed without the opaque current-response capability');
  assert.equal(r244Features.actorPrivateR422_pageAllowedModesBindingUninspectable, 1,
    'unbound synthetic/source-ledger observations cannot invent current-viewer allowed_modes');
  assert.equal(r244Features.actorPrivateR422_pageAllowedModesUninspectable, 1,
    'page mode fields remain uninspectable when the exact R420 response capability is absent');
  assert.equal(r244Features.actorPrivateR244_poisonTurnsUninspectable, 1);
  assert.equal(r244Features.actorPrivateR244_poisonTurnsMissing, 0,
    'unbound effect-state fields are not converted into source-missing claims');
  const r244NativeFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    r244HighObservation, r244NativeCandidate
  );
  assert.equal(r244NativeFeatures.actorPrivateR244_attackCoreSourceAttackInteraction, 0);
  assert.equal(r244NativeFeatures.actorPrivateR244_attackCoreSourceNativeInteraction, 2);

  // A source-declared value is admitted only when the Native adapter minted
  // the opaque response capability for this exact normalized response/actor.
  const r244SameResponseObservation = makeSourceBoundR244TrainingObservation(200);
  const r244SameResponseActor = r244SameResponseObservation.units.find(row =>
    row.ref === r244SameResponseObservation.perspective.actorRef);
  const r244SameResponseFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    r244SameResponseObservation, r244AttackCandidate
  );
  assert.equal(r244SameResponseActor.actorPrivateProfile.provenance, 'r244_same_response_declared');
  assert.equal(r244SameResponseActor.actorPrivateProfile.channels.attackCore.value, 200);
  assert.equal(r244SameResponseFeatures.actorPrivateR244_attackCoreKnown, 1);
  assert.equal(r244SameResponseFeatures.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 2);
  assert.equal(r244SameResponseFeatures.actorPrivateR244_attackCoreEngineFractionOfMaxHP, 0);
  assert.equal(r244SameResponseFeatures.actorPrivateR244_attackCoreProvenanceR244, 1);
  assert.equal(r244SameResponseFeatures.actorPrivateR244_attackCoreProvenanceSourceFieldState, 0);
  assert.equal(r244SameResponseFeatures.actorPrivateR244_attackCoreProvenanceEngineState, 0);

  const r244SameResponseChangedObservation = makeSourceBoundR244TrainingObservation(400);
  const r244SameResponseChangedFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    r244SameResponseChangedObservation, r244AttackCandidate
  );
  assert.equal(r244SameResponseChangedFeatures.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 4);

  const r244ChangedObservation = makeR244Observation({ attackCore: { value: 400 } }, { omitProfile: true });
  const r244ChangedFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    r244ChangedObservation, r244AttackCandidate
  );
  assert.equal(r244ChangedFeatures.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 4,
    'a changed source-ledger attack channel changes the source-state feature slot');
  assert.equal(r244ChangedFeatures.actorPrivateR244_attackCoreSourceAttackInteraction, 4,
    'the source-ledger attack channel is coupled to attack candidates');

  // Simulator-owned combat fields use a separate numeric slot; changing the
  // source provenance cannot silently alias simulator values into the source
  // evidence feature family.
  const r244EngineObservation = makeR244Observation(
    { attackCore: { value: 300 } },
    { omitProfile: true, omitSourceLedger: true }
  );
  const r244EngineActor = r244EngineObservation.units.find(row =>
    row.ref === r244EngineObservation.perspective.actorRef);
  const r244EngineFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    r244EngineObservation, r244AttackCandidate
  );
  assert.equal(r244EngineActor.actorPrivateProfile.provenance, 'engine_state_projection');
  assert.equal(r244EngineActor.actorPrivateProfile.maxHpScale.provenance, 'engine_state_projection');
  assert.equal(r244EngineActor.actorPrivateProfile.maxHpScale.stateCategory, 'known');
  assert.equal(r244EngineFeatures.actorPrivateR244_attackCoreEngineFractionOfMaxHP, 3);
  assert.equal(r244EngineFeatures.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 0);
  assert.equal(r244EngineFeatures.actorPrivateR244_attackCoreProvenanceEngineState, 1);
  assert.equal(r244EngineFeatures.actorPrivateR244_attackCoreProvenanceR244, 0);
  assert.equal(r244EngineFeatures.actorPrivateR244_attackCoreEngineAttackInteraction, 3);
  assert.equal(r244EngineFeatures.actorPrivateR244_sourceMaxHpScaleMissing, 1,
    'Engine-only projections cannot read or inherit the source profile scale');
  assert.equal(r244EngineFeatures.actorPrivateR244_engineMaxHpScaleKnown, 1);
  let engineOnlySourceScaleGetterCalls = 0;
  const engineOnlyWithSourceScaleAccessor = structuredClone(r244EngineObservation);
  const engineOnlyActorWithAccessor = engineOnlyWithSourceScaleAccessor.units.find(row =>
    row.ref === engineOnlyWithSourceScaleAccessor.perspective.actorRef);
  Object.defineProperty(engineOnlyActorWithAccessor.actorPrivateProfile, 'maxHpScale', {
    configurable: true, enumerable: true,
    get() {
      engineOnlySourceScaleGetterCalls += 1;
      return { stateCategory: 'known', provenance: 'engine_state_projection', value: 100 };
    }
  });
  const engineOnlyAccessorFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    engineOnlyWithSourceScaleAccessor, r244AttackCandidate
  );
  assert.equal(engineOnlyAccessorFeatures.actorPrivateR244_sourceMaxHpScaleMissing, 1);
  assert.equal(engineOnlyAccessorFeatures.actorPrivateR244_engineMaxHpScaleKnown, 1);
  assert.equal(engineOnlyAccessorFeatures.actorPrivateR244_attackCoreEngineFractionOfMaxHP, 3);
  assert.equal(engineOnlySourceScaleGetterCalls, 0,
    'Engine-only projections do not even read the source maxHP scale property');

  // The R244/source denominator is independent from the strictly required
  // Engine/R455 public.maxHP denominator. Invalid source-scale evidence is
  // observable without weakening or bypassing the 66-feature R455 contract.
  let invalidScaleGetterCalls = 0;
  const invalidScaleCases = [
    ['missing', observation => {
      const actor = observation.units.find(row => row.ref === observation.perspective.actorRef);
      delete actor.actorPrivateProfile.maxHpScale;
    }, 'Missing'],
    ['null', observation => {
      const actor = observation.units.find(row => row.ref === observation.perspective.actorRef);
      actor.actorPrivateProfile.maxHpScale = null;
    }, 'Null'],
    ['accessor', observation => {
      const actor = observation.units.find(row => row.ref === observation.perspective.actorRef);
      Object.defineProperty(actor.actorPrivateProfile, 'maxHpScale', {
        configurable: true, enumerable: true,
        get() { invalidScaleGetterCalls += 1; return { stateCategory: 'known', provenance: 'r244_same_response_declared', value: 100 }; }
      });
    }, 'Uninspectable'],
    ['malformed', observation => {
      const actor = observation.units.find(row => row.ref === observation.perspective.actorRef);
      actor.actorPrivateProfile.maxHpScale = {
        stateCategory: 'malformed', provenance: 'r244_same_response_declared', state: 'nonempty_string'
      };
    }, 'Malformed'],
    ['non_finite', observation => {
      const actor = observation.units.find(row => row.ref === observation.perspective.actorRef);
      actor.actorPrivateProfile.maxHpScale = {
        stateCategory: 'known', provenance: 'r244_same_response_declared', state: 'number_positive', value: Infinity
      };
    }, 'Malformed'],
    ['malformed_object', observation => {
      const actor = observation.units.find(row => row.ref === observation.perspective.actorRef);
      actor.actorPrivateProfile.maxHpScale = {
        stateCategory: 'known', provenance: 'r244_same_response_declared', state: 'number_positive', value: { value: 100 }
      };
    }, 'Malformed'],
    ['zero', observation => {
      const actor = observation.units.find(row => row.ref === observation.perspective.actorRef);
      actor.actorPrivateProfile.maxHpScale = {
        stateCategory: 'known', provenance: 'r244_same_response_declared', state: 'number_zero', value: 0
      };
    }, 'Malformed'],
    ['negative', observation => {
      const actor = observation.units.find(row => row.ref === observation.perspective.actorRef);
      actor.actorPrivateProfile.maxHpScale = {
        stateCategory: 'known', provenance: 'r244_same_response_declared', state: 'number_negative', value: -100
      };
    }, 'Malformed']
  ];
  for (const [label, mutate, expectedSourceScaleState] of invalidScaleCases) {
    const observation = structuredClone(r244SameResponseObservation);
    mutate(observation);
    const scaleFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
      observation, r244AttackCandidate
    );
    const r455FeaturesForUnknownSourceScale = PolicyRuntime.buildActionValueFeatures(
      observation, r244AttackCandidate
    );
    assert.equal(r455FeaturesForUnknownSourceScale.actorHpFraction, 0.8,
      label + ': R455 still uses the valid Engine/public maxHP denominator');
    assert.equal(r455FeaturesForUnknownSourceScale.actorShieldFraction, 0,
      label + ': R455 keeps its ordinary Engine shield fraction');
    assert.equal(scaleFeatures.actorPrivateR244_sourceMaxHpScaleKnown, 0, label + ': source maxHP scale is not known');
    assert.equal(scaleFeatures.actorPrivateR244_sourceMaxHpScaleMissing
      + scaleFeatures.actorPrivateR244_sourceMaxHpScaleNull
      + scaleFeatures.actorPrivateR244_sourceMaxHpScaleMalformed
      + scaleFeatures.actorPrivateR244_sourceMaxHpScaleUninspectable, 1,
    label + ': exactly one invalid source scale state is emitted');
    assert.equal(scaleFeatures['actorPrivateR244_sourceMaxHpScale' + expectedSourceScaleState], 1,
      label + ': the exact source scale knownness state is emitted');
    assert.equal(scaleFeatures.actorPrivateR244_engineMaxHpScaleKnown, 1,
      label + ': valid Engine denominator remains independently known');
    assert.equal(scaleFeatures.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 0,
      label + ': source normalized value is suppressed');
    assert.equal(scaleFeatures.actorPrivateR244_attackCoreEngineFractionOfMaxHP, 0,
      label + ': source channel never populates the Engine slot');
  }
  assert.equal(invalidScaleGetterCalls, 0, 'source maxHP scale accessor is never invoked');
  const accessorScaleObservation = structuredClone(r244SameResponseObservation);
  const accessorScaleActor = accessorScaleObservation.units.find(row =>
    row.ref === accessorScaleObservation.perspective.actorRef);
  Object.defineProperty(accessorScaleActor.actorPrivateProfile, 'maxHpScale', {
    configurable: true, enumerable: true,
    get() { invalidScaleGetterCalls += 1; return { stateCategory: 'known', provenance: 'r244_same_response_declared', value: 100 }; }
  });
  PolicyRuntime.buildOwnerPrivateActionValueFeatures(accessorScaleObservation, r244AttackCandidate);
  assert.equal(invalidScaleGetterCalls, 0, 'source-scale accessor remains unexecuted by the feature provider');

  // Cross the other direction: keep the exact response-bound R244 hp_max
  // valid while corrupting only the Engine/public maxHP. Source values keep
  // their source denominator; Engine values are suppressed with Engine-only
  // scale knownness, while the exported R455 builder rejects the bad divisor.
  let invalidEngineScaleGetterCalls = 0;
  const invalidEngineScaleCases = [
    ['missing', actor => { delete actor.public.maxHP; }, 'Missing'],
    ['null', actor => { actor.public.maxHP = null; }, 'Null'],
    ['accessor', actor => {
      Object.defineProperty(actor.public, 'maxHP', {
        configurable: true, enumerable: true,
        get() { invalidEngineScaleGetterCalls += 1; return 100; }
      });
    }, 'Uninspectable'],
    ['malformed', actor => { actor.public.maxHP = '100'; }, 'Malformed'],
    ['non_finite', actor => { actor.public.maxHP = Infinity; }, 'Malformed'],
    ['zero', actor => { actor.public.maxHP = 0; }, 'Malformed'],
    ['negative', actor => { actor.public.maxHP = -100; }, 'Malformed']
  ];
  const validBoundScaleObservation = makeSourceBoundR244TrainingObservation(200);
  for (const [label, mutate, expectedEngineScaleState] of invalidEngineScaleCases) {
    const observation = structuredClone(validBoundScaleObservation);
    const actor = observation.units.find(row => row.ref === observation.perspective.actorRef);
    mutate(actor);
    const features = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
      observation, r244AttackCandidate
    );
    assert.throws(
      () => PolicyRuntime.buildActionValueFeatures(observation, r244AttackCandidate),
      error => error && error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE',
      label + ': R455 continues rejecting invalid Engine maxHP'
    );
    assert.equal(features.actorPrivateR244_sourceMaxHpScaleKnown, 1,
      label + ': response-bound source scale remains independently known');
    assert.equal(features.actorPrivateR244_sourceMaxHpScaleMissing, 0);
    assert.equal(features.actorPrivateR244_engineMaxHpScaleKnown, 0,
      label + ': invalid Engine scale is not promoted to known');
    const engineScaleStates = features.actorPrivateR244_engineMaxHpScaleMissing
      + features.actorPrivateR244_engineMaxHpScaleNull
      + features.actorPrivateR244_engineMaxHpScaleMalformed
      + features.actorPrivateR244_engineMaxHpScaleUninspectable;
    assert.equal(engineScaleStates, 1,
      label + ': exactly one Engine maxHP scale state is emitted');
    assert.equal(features['actorPrivateR244_engineMaxHpScale' + expectedEngineScaleState], 1,
      label + ': the exact Engine scale knownness state is emitted');
    assert.equal(features.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 2,
      label + ': the source feature still divides by the bound R244 hp_max');
    assert.equal(features.actorPrivateR244_attackCoreEngineFractionOfMaxHP, 0,
      label + ': invalid Engine maxHP suppresses Engine-normalized channels');
    assert.equal(features.actorHpFraction, 0,
      label + ': v2 base HP fraction is zero when Engine maxHP is unknown');
  }
  assert.equal(invalidEngineScaleGetterCalls, 0,
    'Engine maxHP accessors are never invoked while capturing v2 scale knownness');

  // A caller-created profile envelope is not a SourceResponseIdentity
  // capability. Plausible match/turn/log/actor strings remain untrusted when
  // the Native adapter did not mint and attach the opaque response binding.
  const forgedProfileFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    makeR244Observation(), r244AttackCandidate
  );
  assert.equal(forgedProfileFeatures.actorPrivateR244_attackCoreKnown, 0);
  assert.equal(forgedProfileFeatures.actorPrivateR244_attackCoreProvenanceInvalid, 1);

  // A profile cannot establish its own team identity by declaring an actorSide
  // and then repeating that declaration in every sourcePath. Bind the profile
  // to the independently observed roster-row side in both directions. Since
  // sourceFieldStates still contains the original numeric values, this also
  // verifies that invalid present metadata cannot fall back to known numbers.
  for (const mismatch of [
    { actorSide: 'ally', profileActorSide: 'enemy', profileSourceSide: 'enemy' },
    { actorSide: 'enemy', profileActorSide: 'ally', profileSourceSide: 'ally' }
  ]) {
    const mismatchedObservation = makeR244Observation({}, mismatch);
    const mismatchedActorRow = mismatchedObservation.units.find(row =>
      row.ref === mismatchedObservation.perspective.actorRef);
    assert.equal(mismatchedActorRow.actorPrivateProfile.provenance,
      'invalid_r244_profile_uninspectable');
    for (const spec of r244Specs) {
      assert.equal(mismatchedActorRow.actorPrivateProfile.channels[spec.engineField].stateCategory,
        'uninspectable',
        spec.engineField + ': a side-transplanted profile must not be promoted from sourceFieldStates');
    }
    const mismatchedFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
      mismatchedObservation, mismatch.actorSide === 'ally' ? r244AttackCandidate : r244NativeCandidate
    );
    assert.equal(mismatchedFeatures.actorPrivateR244_attackCoreKnown, 0);
    assert.equal(mismatchedFeatures.actorPrivateR244_attackCoreUninspectable, 1);
    assert.equal(mismatchedFeatures.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 0);
  }

  // Mutate an adapter-minted profile after Native row construction but before
  // observation projection. The private binding remains tied to the original
  // object and response; self-consistent-looking public claims cannot rewrite it.
  for (const invalidIdentity of [
    ['matchId', 7002],
    ['turnNo', 5],
    ['lastLogId', 13],
    ['actorUnitKey', 'ally:2']
  ]) {
    const invalidIdentityObservation = makeSourceBoundR244TrainingObservation(200, profile => {
      profile[invalidIdentity[0]] = invalidIdentity[1];
    });
    const invalidIdentityRow = invalidIdentityObservation.units.find(row =>
      row.ref === invalidIdentityObservation.perspective.actorRef);
    assert.equal(invalidIdentityRow.actorPrivateProfile.provenance,
      'invalid_r244_profile_uninspectable', invalidIdentity[0] + ' must invalidate the bound profile');
    assert.equal(invalidIdentityRow.actorPrivateProfile.channels.attackCore.stateCategory,
      'uninspectable', invalidIdentity[0] + ' must not fall back to source-field ledger values');
    const invalidIdentityFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
      invalidIdentityObservation, r244AttackCandidate
    );
    assert.equal(invalidIdentityFeatures.actorPrivateR244_attackCoreKnown, 0);
    assert.equal(invalidIdentityFeatures.actorPrivateR244_attackCoreUninspectable, 1);
    assert.equal(invalidIdentityFeatures.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 0);
  }

  assert.equal(PolicyRuntime.OWNER_PRIVATE_ACTION_FEATURE_SCHEMA,
    'veyra.owner_private_action_features.r244.v7');
  assert.equal(PolicyRuntime.OWNER_PRIVATE_ACTION_FEATURE_NAMES.length, 350);
  assert.equal(PolicyRuntime.model.featureNames.length, 66);
  assert.equal(PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.length, 416);
  const boundObservation = makeSourceBoundR244TrainingObservation(200);
  const boundActorRow = boundObservation.units.find(row =>
    row.ref === boundObservation.perspective.actorRef);
  assert.equal(boundActorRow.actorPrivateProfile.provenance, 'r244_same_response_declared');
  assert.equal(boundActorRow.actorPrivateProfile.maxHpScale.stateCategory, 'known');
  assert.equal(boundActorRow.actorPrivateProfile.maxHpScale.sourcePath,
    'teams.ally.players_by_num.1.hp_max');
  assert.equal(boundActorRow.actorPrivateProfile.maxHpScale.value, 100);
  const boundFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    boundObservation, r244AttackCandidate
  );
  assert.equal(boundFeatures.actorPrivateR244_attackCoreProvenanceR244, 1);
  assert.equal(boundFeatures.actorPrivateR244_attackCoreProvenanceSourceFieldState, 0);
  assert.equal(boundFeatures.actorPrivateR244_attackCoreProvenanceEngineState, 0);
  assert.equal(boundFeatures.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 2);
  assert.equal(boundFeatures.actorPrivateR244_attackCoreEngineFractionOfMaxHP, 0);
  assert.equal(boundFeatures.actorPrivateR244_attackCoreSourceAttackInteraction, 2);
  assert.equal(boundFeatures.actorPrivateR244_attackCoreEngineAttackInteraction, 0);
  assert.equal(boundFeatures.actorPrivateR244_sourceMaxHpScaleKnown, 1);
  assert.equal(boundFeatures.actorPrivateR244_sourceMaxHpScaleMissing, 0);
  assert.equal(boundFeatures.actorPrivateR244_engineMaxHpScaleKnown, 1);
  assert.equal(boundFeatures.actorPrivateR244_engineMaxHpScaleMissing, 0);

  const boundReadinessCandidate = makeR420ReadinessCandidate(boundObservation, r244AttackCandidate);
  const boundReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    boundObservation, boundReadinessCandidate
  );
  assert.equal(boundReadinessFeatures.actorPrivateR420_readinessBindingBound, 1);
  assert.equal(boundReadinessFeatures.actorPrivateR420_readinessBindingMissing, 0);
  assert.equal(boundReadinessFeatures.actorPrivateR420_cooldownRemainingKnown, 1);
  assert.equal(boundReadinessFeatures.actorPrivateR420_cooldownRemainingValue, 2);
  assert.equal(boundReadinessFeatures.actorPrivateR420_chargesRemainingKnown, 1);
  assert.equal(boundReadinessFeatures.actorPrivateR420_chargesRemainingValue, 0);
  assert.equal(boundReadinessFeatures.actorPrivateR420_chargesRemainingZero, 1,
    'observed zero charges remain known rather than becoming missing');
  assert.equal(boundReadinessFeatures.actorPrivateR420_availableFalse, 1);
  assert.equal(boundReadinessFeatures.actorPrivateR420_availableTrue, 0,
    'explicit false availability remains distinct from missing');
  assert.equal(boundReadinessFeatures.isAttack, 1,
    'an observed false availability flag is not converted into a candidate-legality filter');

  // Raw free-token descriptor fields enter only the private feature path via
  // the exact same-response actor/skill capability; they are not proc rules.
  const tokenChanceObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: {
        free_token_chance: 0.375,
        free_token_chance_mode: 'captured-but-uninterpreted'
      }
    }
  );
  const tokenChanceCandidate = makeR420ReadinessCandidate(
    tokenChanceObservation, r244AttackCandidate
  );
  // The R244 frozen skill-inventory receipt must carry the deliberately
  // non-enumerable R422 source-state sidecar to the later capability reader.
  // Preserve it as non-enumerable data so the serialized descriptor contract
  // remains unchanged while the exact raw wire classification stays bound.
  const tokenChanceSourceContext = R420_SOURCE_CONTEXT_BY_OBSERVATION.get(tokenChanceObservation);
  const tokenChanceSourceMetadata =
    tokenChanceSourceContext.normalizedState.me.skills[0].descriptorMetadata;
  const tokenChanceInventory = GameClientState.readNormalizedR244SkillInventoryObservation(
    tokenChanceSourceContext.normalizedState
  );
  assert.ok(tokenChanceInventory && Object.isFrozen(tokenChanceInventory.skills));
  const tokenChanceSourceStates = Object.getOwnPropertyDescriptor(
    tokenChanceSourceMetadata, 'tokenDescriptorSourceStates'
  );
  const tokenChanceInventoryMetadata = tokenChanceInventory.skills[0].descriptorMetadata;
  const tokenChanceInventoryStates = Object.getOwnPropertyDescriptor(
    tokenChanceInventoryMetadata, 'tokenDescriptorSourceStates'
  );
  assert.ok(tokenChanceSourceStates && Object.prototype.hasOwnProperty.call(tokenChanceSourceStates, 'value'));
  assert.ok(tokenChanceInventoryStates
    && Object.prototype.hasOwnProperty.call(tokenChanceInventoryStates, 'value'));
  assert.equal(tokenChanceSourceStates.enumerable, false);
  assert.equal(tokenChanceInventoryStates.enumerable, false);
  assert.deepEqual(tokenChanceInventoryStates.value, tokenChanceSourceStates.value,
    'frozen skill-inventory cloning must preserve both token descriptor source-state categories');
  assert.ok(Object.isFrozen(tokenChanceInventoryStates.value));
  assert.equal(Object.keys(tokenChanceInventoryMetadata).includes('tokenDescriptorSourceStates'), false,
    'the private sidecar must not become part of enumerable/serialized descriptor metadata');
  const tokenChanceDescriptorRead =
    StrategicObservation.readCurrentViewerTokenDescriptorObservations(
      tokenChanceCandidate, tokenChanceObservation
    );
  assert.ok(tokenChanceDescriptorRead,
    'the selector candidate must retain its opaque token-descriptor response capability');
  assert.equal(tokenChanceDescriptorRead.bindingStatus, 'bound',
    'the token descriptor must bind to the exact registered response: '
      + JSON.stringify(tokenChanceDescriptorRead));
  const tokenChanceFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    tokenChanceObservation, tokenChanceCandidate
  );
  assert.equal(tokenChanceFeatures.actorPrivateR422_tokenDescriptorBindingBound, 1);
  assert.equal(tokenChanceFeatures.actorPrivateR422_freeTokenChanceKnown, 1);
  assert.equal(tokenChanceFeatures.actorPrivateR422_freeTokenChanceValue, 0.375);
  assert.equal(tokenChanceFeatures.actorPrivateR422_freeTokenChanceModeObserved, 1);
  assert.equal(tokenChanceFeatures.actorPrivateR422_freeTokenChanceModeMalformed, 0);
  assert.equal(Object.prototype.hasOwnProperty.call(tokenChanceCandidate,
    'currentViewerSkillDescriptor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(tokenChanceCandidate, 'legalityEvidence'), false);

  assert.equal(boundReadinessFeatures.actorPrivateR422_tokenDescriptorBindingBound, 1);
  assert.equal(boundReadinessFeatures.actorPrivateR422_freeTokenChanceMissing, 1);
  assert.equal(boundReadinessFeatures.actorPrivateR422_freeTokenChanceModeMissing, 1);

  const nullTokenChanceObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { free_token_chance: null, free_token_chance_mode: null }
    }
  );
  const nullTokenChanceFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    nullTokenChanceObservation,
    makeR420ReadinessCandidate(nullTokenChanceObservation, r244AttackCandidate)
  );
  assert.equal(nullTokenChanceFeatures.actorPrivateR422_freeTokenChanceNull, 1);
  assert.equal(nullTokenChanceFeatures.actorPrivateR422_freeTokenChanceModeNull, 1);

  const nonEnumerableTokenChanceObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { free_token_chance: 0.625 },
      nonEnumerableFields: ['free_token_chance']
    }
  );
  const nonEnumerableTokenChanceFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    nonEnumerableTokenChanceObservation,
    makeR420ReadinessCandidate(nonEnumerableTokenChanceObservation, r244AttackCandidate)
  );
  assert.equal(nonEnumerableTokenChanceFeatures.actorPrivateR422_freeTokenChanceNonEnumerable, 1);
  assert.equal(nonEnumerableTokenChanceFeatures.actorPrivateR422_freeTokenChanceKnown, 0);

  const inheritedTokenModeObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      inheritedFields: { free_token_chance_mode: 'inherited-mode-label' }
    }
  );
  const inheritedTokenModeFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    inheritedTokenModeObservation,
    makeR420ReadinessCandidate(inheritedTokenModeObservation, r244AttackCandidate)
  );
  assert.equal(inheritedTokenModeFeatures.actorPrivateR422_freeTokenChanceModeInherited, 1);

  const secondTokenChanceObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { free_token_chance: 0.9, free_token_chance_mode: 'other-poll' }
    }
  );
  const secondTokenChanceCandidate = makeR420ReadinessCandidate(
    secondTokenChanceObservation, r244AttackCandidate
  );
  const staleTokenChanceFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    tokenChanceObservation, secondTokenChanceCandidate
  );
  assert.equal(staleTokenChanceFeatures.actorPrivateR422_tokenDescriptorBindingStale, 1);
  assert.equal(staleTokenChanceFeatures.actorPrivateR422_freeTokenChanceKnown, 0);
  assert.equal(staleTokenChanceFeatures.actorPrivateR422_freeTokenChanceValue, 0);

  // Preserve exact source-state distinctions even where descriptor
  // normalization would otherwise coerce values into numeric/text conveniences.
  const falseTokenDescriptorObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { free_token_chance: false, free_token_chance_mode: false }
    }
  );
  const falseTokenDescriptorCandidate = makeR420ReadinessCandidate(
    falseTokenDescriptorObservation, r244AttackCandidate
  );
  const falseTokenDescriptor = StrategicObservation.readCurrentViewerTokenDescriptorObservations(
    falseTokenDescriptorCandidate, falseTokenDescriptorObservation
  );
  const falseTokenDescriptorFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    falseTokenDescriptorObservation, falseTokenDescriptorCandidate
  );
  assert.equal(falseTokenDescriptor.freeTokenChance.category, 'false');
  assert.equal(falseTokenDescriptor.freeTokenChance.sourceState, 'boolean_false');
  assert.equal(falseTokenDescriptor.freeTokenChanceMode.category, 'false');
  assert.equal(falseTokenDescriptor.freeTokenChanceMode.sourceState, 'boolean_false');
  assert.equal(falseTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceFalse, 1);
  assert.equal(falseTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceModeFalse, 1);
  assert.equal(falseTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceMalformed, 0);
  assert.equal(falseTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceModeMalformed, 0);
  assert.equal(falseTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceKnown, 0,
    'false must not be learned as numeric zero after Number(false) coercion');

  const emptyTokenDescriptorObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { free_token_chance: '', free_token_chance_mode: '' }
    }
  );
  const emptyTokenDescriptorCandidate = makeR420ReadinessCandidate(
    emptyTokenDescriptorObservation, r244AttackCandidate
  );
  const emptyTokenDescriptor = StrategicObservation.readCurrentViewerTokenDescriptorObservations(
    emptyTokenDescriptorCandidate, emptyTokenDescriptorObservation
  );
  const emptyTokenDescriptorFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    emptyTokenDescriptorObservation, emptyTokenDescriptorCandidate
  );
  assert.equal(emptyTokenDescriptor.freeTokenChance.category, 'empty_string');
  assert.equal(emptyTokenDescriptor.freeTokenChance.sourceState, 'empty_string');
  assert.equal(emptyTokenDescriptor.freeTokenChanceMode.category, 'empty_string');
  assert.equal(emptyTokenDescriptor.freeTokenChanceMode.sourceState, 'empty_string');
  assert.equal(emptyTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceEmptyString, 1);
  assert.equal(emptyTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceModeEmptyString, 1);
  assert.equal(emptyTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceMalformed, 0);
  assert.equal(emptyTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceModeMalformed, 0);

  const whitespaceTokenDescriptorObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { free_token_chance: '  ', free_token_chance_mode: '  ' }
    }
  );
  const whitespaceTokenDescriptorCandidate = makeR420ReadinessCandidate(
    whitespaceTokenDescriptorObservation, r244AttackCandidate
  );
  const whitespaceTokenDescriptor = StrategicObservation.readCurrentViewerTokenDescriptorObservations(
    whitespaceTokenDescriptorCandidate, whitespaceTokenDescriptorObservation
  );
  const whitespaceTokenDescriptorFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    whitespaceTokenDescriptorObservation, whitespaceTokenDescriptorCandidate
  );
  assert.equal(whitespaceTokenDescriptor.freeTokenChance.category, 'whitespace_string');
  assert.equal(whitespaceTokenDescriptor.freeTokenChance.sourceState, 'whitespace_string');
  assert.equal(whitespaceTokenDescriptor.freeTokenChanceMode.category, 'whitespace_string');
  assert.equal(whitespaceTokenDescriptor.freeTokenChanceMode.sourceState, 'whitespace_string');
  assert.equal(whitespaceTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceWhitespaceString, 1);
  assert.equal(whitespaceTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceModeWhitespaceString, 1);
  assert.equal(whitespaceTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceMalformed, 0);
  assert.equal(whitespaceTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceModeMalformed, 0);


  // A descriptor Proxy that changes successive own-data reads must not be able
  // to pair the hidden source-state capsule with a different rawDescriptor
  // value. The JSON snapshot captures numeric zero and whitespace, while the
  // later source-state reads report boolean false and empty string.
  const changingTokenDescriptorObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { free_token_chance: 0, free_token_chance_mode: 'captured-mode' },
      descriptorReadSequences: {
        free_token_chance: [0, 0, 0, 0, false],
        free_token_chance_mode: [
          'captured-mode', 'captured-mode', 'captured-mode', 'captured-mode', '  ', ''
        ]
      }
    }
  );
  const changingTokenDescriptorCandidate = makeR420ReadinessCandidate(
    changingTokenDescriptorObservation, r244AttackCandidate
  );
  const changingTokenDescriptorContext =
    R420_SOURCE_CONTEXT_BY_OBSERVATION.get(changingTokenDescriptorObservation);
  const changingTokenDescriptorMetadata =
    changingTokenDescriptorContext.normalizedState.me.skills[0].descriptorMetadata;
  const changingTokenDescriptorSourceStates = Object.getOwnPropertyDescriptor(
    changingTokenDescriptorMetadata, 'tokenDescriptorSourceStates'
  ).value;
  assert.equal(changingTokenDescriptorMetadata.rawDescriptor.free_token_chance, 0);
  assert.equal(changingTokenDescriptorMetadata.rawDescriptor.free_token_chance_mode, '  ');
  assert.equal(changingTokenDescriptorSourceStates.freeTokenChance, 'reflection_error',
    'boolean_false from a later descriptor read must not disagree with captured numeric zero');
  assert.equal(changingTokenDescriptorSourceStates.freeTokenChanceMode, 'reflection_error',
    'empty_string from a later descriptor read must not disagree with captured whitespace');
  const changingTokenDescriptorRead =
    StrategicObservation.readCurrentViewerTokenDescriptorObservations(
      changingTokenDescriptorCandidate, changingTokenDescriptorObservation
    );
  assert.equal(changingTokenDescriptorRead.freeTokenChance.category, 'uninspectable');
  assert.equal(changingTokenDescriptorRead.freeTokenChanceMode.category, 'uninspectable');
  const changingTokenDescriptorFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    changingTokenDescriptorObservation, changingTokenDescriptorCandidate
  );
  assert.equal(changingTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceUninspectable, 1);
  assert.equal(changingTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceFalse, 0);
  assert.equal(changingTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceKnown, 0);
  assert.equal(changingTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceModeUninspectable, 1);
  assert.equal(changingTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceModeEmptyString, 0);
  assert.equal(changingTokenDescriptorFeatures.actorPrivateR422_freeTokenChanceModeWhitespaceString, 0);

  // The feature callback receives only the projected candidate. The raw
  // R420 descriptor and legality echo are stripped; readiness arrives solely
  // through the private capability sidecar.
  assert.equal(Object.prototype.hasOwnProperty.call(boundReadinessCandidate,
    'currentViewerSkillDescriptor'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(boundReadinessCandidate,
    'legalityEvidence'), false);

  const noReadinessCandidate = (() => {
    const sourceContext = R420_SOURCE_CONTEXT_BY_OBSERVATION.get(boundObservation);
    const enemy = sourceContext.engineInput.roster.find(unit => unit.side === 'enemy');
    return StrategicObservation.buildActorObservableSelectorInput({
      roster: sourceContext.engineInput.roster,
      actorId: sourceContext.engineInput.actorId,
      legalActions: [{
        actorId: sourceContext.engineInput.actorId,
        targetId: enemy.id,
        skill: 'Slash',
        kind: 'attack',
        targetCount: 1
      }],
      perspectiveSide: 'ally',
      ply: 1
    }).candidates[0];
  })();
  const noReadinessDescriptorFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    boundObservation, noReadinessCandidate
  );
  assert.equal(noReadinessDescriptorFeatures.actorPrivateR420_readinessBindingUninspectable, 1,
    'a model candidate without the Native source capability is not confused with an absent wire field');
  assert.equal(noReadinessDescriptorFeatures.actorPrivateR420_cooldownRemainingUninspectable, 1);
  assert.equal(noReadinessDescriptorFeatures.actorPrivateR422_tokenDescriptorBindingUninspectable, 1);
  assert.equal(noReadinessDescriptorFeatures.actorPrivateR422_freeTokenChanceUninspectable, 1);

  // Re-normalizing the same raw payload after mutating readiness reuses its
  // SourceResponseIdentity token, but it is not the transport-registered
  // pre-callback state and must not mint a readiness capability.
  const samePayloadObservation = makeSourceBoundR244TrainingObservation(200);
  const samePayloadContext = R420_SOURCE_CONTEXT_BY_OBSERVATION.get(samePayloadObservation);
  const registeredSnapshot = samePayloadContext.normalizedState;
  assert.equal(SourceResponseIdentity.isRegisteredPreCallbackNormalizedR244State(
    registeredSnapshot, samePayloadContext.payload
  ), true);
  samePayloadContext.payload.me.skills[0].cooldown_remaining = 9;
  const reNormalizedAfterMutation = GameClientState.normalizeGameClientBattleState(
    samePayloadContext.payload, { pageUserId: 'u-1', myBattleSide: 'ally' }
  );
  assert.equal(SourceResponseIdentity.isRegisteredPreCallbackNormalizedR244State(
    reNormalizedAfterMutation, samePayloadContext.payload
  ), false,
  'later normalization of the same payload object cannot replace its first trusted snapshot');
  const reNormalizedReadinessCandidate = makeR420ReadinessCandidate(
    samePayloadObservation, r244AttackCandidate, {
      normalizedStateOverride: reNormalizedAfterMutation,
      expectCapability: false
    }
  );
  const reNormalizedReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    samePayloadObservation, reNormalizedReadinessCandidate
  );
  assert.equal(reNormalizedReadinessFeatures.actorPrivateR420_readinessBindingBound, 0);
  assert.equal(reNormalizedReadinessFeatures.actorPrivateR420_readinessBindingUninspectable, 1);
  assert.equal(reNormalizedReadinessFeatures.actorPrivateR420_cooldownRemainingValue, 0,
    'mutated readiness from an unregistered re-normalization never enters action features');
  assert.equal(reNormalizedReadinessFeatures.actorPrivateR420_cooldownRemainingUninspectable, 1);
  assert.equal(reNormalizedReadinessFeatures.actorPrivateR422_tokenDescriptorBindingUninspectable, 1);
  assert.equal(reNormalizedReadinessFeatures.actorPrivateR422_freeTokenChanceUninspectable, 1);

  // Same visible watermarks do not make two different polls interchangeable.
  // A candidate projected from the second payload must not be paired with the
  // first observation to import the second poll's readiness values.
  const secondPollObservation = makeSourceBoundR244TrainingObservation(200);
  const firstPollBinding = StrategicObservation.getActorObservableR244ProfileBinding(boundObservation);
  const secondPollBinding = StrategicObservation.getActorObservableR244ProfileBinding(secondPollObservation);
  assert.equal(firstPollBinding.matchId, secondPollBinding.matchId);
  assert.equal(firstPollBinding.turnNo, secondPollBinding.turnNo);
  assert.equal(firstPollBinding.lastLogId, secondPollBinding.lastLogId);
  const staleReadinessCandidate = makeR420ReadinessCandidate(
    secondPollObservation, r244AttackCandidate
  );
  const staleReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    boundObservation, staleReadinessCandidate
  );
  assert.equal(staleReadinessFeatures.actorPrivateR420_readinessBindingBound, 0);
  assert.equal(staleReadinessFeatures.actorPrivateR420_cooldownRemainingValue, 0,
    'same-watermark readiness from another response must not enter action features');

  const mismatchedSkillCandidate = makeR420ReadinessCandidate(
    boundObservation, r244AttackCandidate, { skillNameOverride: 'Heal' }
  );
  const mismatchedSkillFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    boundObservation, mismatchedSkillCandidate
  );
  assert.equal(mismatchedSkillFeatures.actorPrivateR420_readinessBindingSkillMismatch, 1);
  assert.equal(mismatchedSkillFeatures.actorPrivateR420_cooldownRemainingValue, 0);
  assert.equal(mismatchedSkillFeatures.actorPrivateR422_tokenDescriptorBindingSkillMismatch, 1);
  assert.equal(mismatchedSkillFeatures.actorPrivateR422_freeTokenChanceUninspectable, 1);

  const nullObservation = makeSourceBoundR244TrainingObservation(200, null, undefined, {
    values: { cooldown_remaining: null, charges_remaining: null, available: null }
  });
  const nullReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    nullObservation, makeR420ReadinessCandidate(nullObservation, r244AttackCandidate)
  );
  assert.equal(nullReadinessFeatures.actorPrivateR420_cooldownRemainingNull, 1);
  assert.equal(nullReadinessFeatures.actorPrivateR420_chargesRemainingNull, 1);
  assert.equal(nullReadinessFeatures.actorPrivateR420_availableNull, 1);

  const missingObservation = makeSourceBoundR244TrainingObservation(200, null, undefined, {
    omitReadiness: true
  });
  const missingReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    missingObservation, makeR420ReadinessCandidate(missingObservation, r244AttackCandidate)
  );
  assert.equal(missingReadinessFeatures.actorPrivateR420_cooldownRemainingMissing, 1);
  assert.equal(missingReadinessFeatures.actorPrivateR420_chargesRemainingMissing, 1);
  assert.equal(missingReadinessFeatures.actorPrivateR420_availableMissing, 1);

  const numericStringObservation = makeSourceBoundR244TrainingObservation(200, null, undefined, {
    values: { cooldown_remaining: '3', charges_remaining: '0', available: '1' }
  });
  const numericStringReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    numericStringObservation,
    makeR420ReadinessCandidate(numericStringObservation, r244AttackCandidate)
  );
  assert.equal(numericStringReadinessFeatures.actorPrivateR420_cooldownRemainingNumericString, 1);
  assert.equal(numericStringReadinessFeatures.actorPrivateR420_cooldownRemainingValue, 3);
  assert.equal(numericStringReadinessFeatures.actorPrivateR420_chargesRemainingZero, 1);
  assert.equal(numericStringReadinessFeatures.actorPrivateR420_availableTrue, 1);

  // A caller-shaped descriptor binding cannot relabel the normalizer's
  // raw JSON value type. The resolver compares the caller-provided metadata
  // with the registered inventory snapshot and rejects a disagreement before
  // issuing the private candidate capability or producing model features.
  const numericWireMislabelObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      sourceStateOverrides: { cooldownRemaining: 'numeric_string_positive' }
    }
  );
  assert.throws(
    () => makeR420ReadinessCandidate(numericWireMislabelObservation, r244AttackCandidate),
    error => error?.code === 'R420_DESCRIPTOR_BINDING_STALE'
      && error.field === 'state.skillDescriptorMetadata',
    'a numeric source value cannot be relabelled as numeric-string readiness'
  );

  const stringWireMislabelObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { cooldown_remaining: '3' },
      sourceStateOverrides: { cooldownRemaining: 'number_positive' }
    }
  );
  assert.throws(
    () => makeR420ReadinessCandidate(stringWireMislabelObservation, r244AttackCandidate),
    error => error?.code === 'R420_DESCRIPTOR_BINDING_STALE'
      && error.field === 'state.skillDescriptorMetadata',
    'a numeric-string source value cannot be relabelled as numeric readiness'
  );

  const maximumNumericReadinessObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { cooldown_remaining: 100000, charges_remaining: 100000 }
    }
  );
  const maximumNumericReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    maximumNumericReadinessObservation,
    makeR420ReadinessCandidate(maximumNumericReadinessObservation, r244AttackCandidate)
  );
  assert.equal(maximumNumericReadinessFeatures.actorPrivateR420_cooldownRemainingKnown, 1);
  assert.equal(maximumNumericReadinessFeatures.actorPrivateR420_cooldownRemainingValue, 100000);
  assert.equal(maximumNumericReadinessFeatures.actorPrivateR420_chargesRemainingKnown, 1);
  assert.equal(maximumNumericReadinessFeatures.actorPrivateR420_chargesRemainingValue, 100000);

  const overMaximumNumericReadinessObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { cooldown_remaining: 100001, charges_remaining: 100001 }
    }
  );
  const overMaximumNumericReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    overMaximumNumericReadinessObservation,
    makeR420ReadinessCandidate(overMaximumNumericReadinessObservation, r244AttackCandidate)
  );
  assert.equal(overMaximumNumericReadinessFeatures.actorPrivateR420_cooldownRemainingKnown, 1,
    'finite non-negative readiness values follow the R422 normalizer rather than a policy-only cap');
  assert.equal(overMaximumNumericReadinessFeatures.actorPrivateR420_cooldownRemainingValue, 100001);
  assert.equal(overMaximumNumericReadinessFeatures.actorPrivateR420_chargesRemainingKnown, 1);
  assert.equal(overMaximumNumericReadinessFeatures.actorPrivateR420_chargesRemainingValue, 100001);

  const maximumNumericStringReadinessObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { cooldown_remaining: '100000', charges_remaining: '100000' }
    }
  );
  const maximumNumericStringReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    maximumNumericStringReadinessObservation,
    makeR420ReadinessCandidate(maximumNumericStringReadinessObservation, r244AttackCandidate)
  );
  assert.equal(maximumNumericStringReadinessFeatures.actorPrivateR420_cooldownRemainingNumericString, 1);
  assert.equal(maximumNumericStringReadinessFeatures.actorPrivateR420_cooldownRemainingValue, 100000);
  assert.equal(maximumNumericStringReadinessFeatures.actorPrivateR420_chargesRemainingNumericString, 1);
  assert.equal(maximumNumericStringReadinessFeatures.actorPrivateR420_chargesRemainingValue, 100000);

  const overMaximumNumericStringReadinessObservation = makeSourceBoundR244TrainingObservation(
    200, null, undefined, {
      values: { cooldown_remaining: '100001', charges_remaining: '100001' }
    }
  );
  const overMaximumNumericStringReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    overMaximumNumericStringReadinessObservation,
    makeR420ReadinessCandidate(overMaximumNumericStringReadinessObservation, r244AttackCandidate)
  );
  assert.equal(overMaximumNumericStringReadinessFeatures.actorPrivateR420_cooldownRemainingNumericString, 1);
  assert.equal(overMaximumNumericStringReadinessFeatures.actorPrivateR420_cooldownRemainingValue, 100001);
  assert.equal(overMaximumNumericStringReadinessFeatures.actorPrivateR420_chargesRemainingNumericString, 1);
  assert.equal(overMaximumNumericStringReadinessFeatures.actorPrivateR420_chargesRemainingValue, 100001);

  const multipleAliasObservation = makeSourceBoundR244TrainingObservation(200, null, undefined, {
    values: { cooldownRemaining: 2 }
  });
  const multipleAliasReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    multipleAliasObservation,
    makeR420ReadinessCandidate(multipleAliasObservation, r244AttackCandidate)
  );
  assert.equal(multipleAliasReadinessFeatures.actorPrivateR420_cooldownRemainingMultipleAliases, 1);

  const nonEnumerableObservation = makeSourceBoundR244TrainingObservation(200, null, undefined, {
    nonEnumerableFields: ['cooldown_remaining']
  });
  const nonEnumerableReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    nonEnumerableObservation,
    makeR420ReadinessCandidate(nonEnumerableObservation, r244AttackCandidate)
  );
  assert.equal(nonEnumerableReadinessFeatures.actorPrivateR420_cooldownRemainingNonEnumerable, 1);

  const malformedObservation = makeSourceBoundR244TrainingObservation(200, null, undefined, {
    values: { cooldown_remaining: undefined }
  });
  const malformedReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    malformedObservation,
    makeR420ReadinessCandidate(malformedObservation, r244AttackCandidate)
  );
  assert.equal(malformedReadinessFeatures.actorPrivateR420_cooldownRemainingMalformed, 1);

  const inheritedObservation = makeSourceBoundR244TrainingObservation(200, null, undefined, {
    inheritedFields: { cooldown_remaining: 2 }
  });
  const inheritedReadinessFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    inheritedObservation,
    makeR420ReadinessCandidate(inheritedObservation, r244AttackCandidate)
  );
  assert.equal(inheritedReadinessFeatures.actorPrivateR420_cooldownRemainingInherited, 1,
    'inherited readiness values never become observed features');

  let readinessGetterCalls = 0;
  const accessorDescriptor = {};
  Object.defineProperty(accessorDescriptor, 'cooldown_remaining', {
    configurable: true, enumerable: true, get() {
      readinessGetterCalls += 1;
      return 5;
    }
  });
  assert.throws(
    () => CurrentViewerSkillDescriptorMetadata.normalizeDescriptorMetadata(accessorDescriptor, 0),
    error => error && error.code === 'R420_SKILL_DESCRIPTOR_ACCESSOR_INVALID'
  );
  assert.equal(readinessGetterCalls, 0,
    'R420 source accessors are rejected without invoking their getters');

  const differentEngineScaleObservation = makeSourceBoundR244TrainingObservation(200, null, 200);
  const differentEngineActor = differentEngineScaleObservation.units.find(row =>
    row.ref === differentEngineScaleObservation.perspective.actorRef);
  const differentScaleFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    differentEngineScaleObservation, r244AttackCandidate
  );
  assert.equal(differentScaleFeatures.actorHpFraction, 0.4,
    'the unchanged R455 base uses the current Engine/public denominator');
  assert.equal(differentScaleFeatures.actorPrivateR244_attackCoreSourceFractionOfMaxHP, 2,
    'R244 source values retain their own same-response hp_max denominator');
  assert.equal(differentScaleFeatures.actorPrivateR244_attackCoreEngineFractionOfMaxHP, 0,
    'source profile values never migrate to the Engine denominator slot');

  const r244UnknownObservation = makeR244Observation({
    attackCore: { state: 'null' },
    attackEquipment: { state: 'absent' },
    petAttackContribution: { state: 'malformed' },
    defenseCore: { state: 'accessor' }
  }, { omitProfile: true });
  const r244UnknownProfile = r244UnknownObservation.units.find(row =>
    row.ref === r244UnknownObservation.perspective.actorRef).actorPrivateProfile;
  const r244UnknownFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
    r244UnknownObservation, r244AttackCandidate
  );
  assert.equal(r244UnknownProfile.channels.attackCore.stateCategory, 'null');
  assert.equal(r244UnknownProfile.channels.attackEquipment.stateCategory, 'missing');
  assert.equal(r244UnknownProfile.channels.petAttackContribution.stateCategory, 'malformed');
  assert.equal(r244UnknownProfile.channels.defenseCore.stateCategory, 'uninspectable');
  assert.equal(r244UnknownFeatures.actorPrivateR244_attackCoreNull, 1);
  assert.equal(r244UnknownFeatures.actorPrivateR244_attackCoreKnown, 0);
  assert.equal(r244UnknownFeatures.actorPrivateR244_attackEquipmentMissing, 1);
  assert.equal(r244UnknownFeatures.actorPrivateR244_petAttackContributionMalformed, 1);
  assert.equal(r244UnknownFeatures.actorPrivateR244_defenseCoreUninspectable, 1);
  assert.equal(r244UnknownFeatures.actorPrivateR244_attackCoreProvenanceSourceFieldState, 1);
  assert.equal(r244AccessorCalls, 0, 'profile accessors are never invoked by observation or features');

  // The very same extended provider schema is trainable/evaluable through the
  // existing paired action-value pipeline; no WPR/public feature registry is
  // modified and no static R455 coefficients are rewritten.
  function ownerPrivateTrainingRow(cluster, attackCore, provenance = 'source_field_state') {
    const observation = provenance === 'r244'
      ? makeSourceBoundR244TrainingObservation(attackCore)
      : makeR244Observation({ attackCore: { value: attackCore } }, {
        omitProfile: true, omitSourceLedger: provenance === 'engine_state'
      });
    const attackCandidate = provenance === 'r244'
      ? makeR420ReadinessCandidate(observation, r244AttackCandidate)
      : r244AttackCandidate;
    const attackFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
      observation, attackCandidate
    );
    const nativeFeatures = PolicyRuntime.buildOwnerPrivateActionValueFeatures(
      observation, r244NativeCandidate
    );
    const row = makeRow(cluster);
    const attackPreferred = attackCore > 200;
    const attackUtility = attackPreferred ? 10 : 0;
    const nativeUtility = attackPreferred ? 0 : 10;
    row.actions[0].features = attackFeatures;
    row.actions[1].features = nativeFeatures;
    if (provenance === 'r244') {
      assert.equal(attackFeatures.actorPrivateR422_pageAllowedModesBindingBound, 1,
        'the R422 mode feature is part of the same-response paired action-value training row');
      assert.equal(attackFeatures.actorPrivateR422_pageAllowedModesMissing, 1,
        'an absent page mode descriptor remains missing rather than becoming a default mode');
      assert.equal(attackFeatures.actorPrivateR420_readinessBindingBound, 1,
        'same-response R420 readiness features reach the paired action model row');
      assert.equal(attackFeatures.actorPrivateR420_cooldownRemainingValue, 2);
      assert.equal(attackFeatures.actorPrivateR420_chargesRemainingZero, 1);
      assert.equal(attackFeatures.actorPrivateR420_availableFalse, 1);
    }
    row.actions[0].meanUtility = attackUtility;
    row.actions[1].meanUtility = nativeUtility;
    row.actions[0].scenarioUtilities = row.actions[0].scenarioUtilities.map(item => ({
      ...item, utility: attackUtility
    }));
    row.actions[1].scenarioUtilities = row.actions[1].scenarioUtilities.map(item => ({
      ...item, utility: nativeUtility
    }));
    return row;
  }
  // This is schema/trainability coverage only, not evidence of model lift:
  // paired held-out baseline/ablation evaluation is still required before use.
  const r244TrainingRows = [
    ownerPrivateTrainingRow('r244-private-train-1', 80, 'source_field_state'),
    ownerPrivateTrainingRow('r244-private-train-2', 100, 'engine_state'),
    ownerPrivateTrainingRow('r244-private-train-3', 120, 'r244'),
    ownerPrivateTrainingRow('r244-private-train-4', 400, 'source_field_state'),
    ownerPrivateTrainingRow('r244-private-train-5', 500, 'engine_state'),
    ownerPrivateTrainingRow('r244-private-train-6', 450, 'r244')
  ];
  const r244Model = Learning.trainActionValueModel({
    rows: r244TrainingRows,
    featureNames: PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES,
    lambda: 1,
    policyVersion: CONTINUATION.version,
    continuationPolicyId: CONTINUATION.id,
    continuationPolicyConfigSha256: CONTINUATION.configSha256,
    candidateSetMode: 'known_subset_diagnostic'
  });
  assert.deepEqual(r244Model.featureNames.slice().sort(),
    PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.slice().sort());
  const trainedProvenanceClasses = new Set(r244TrainingRows.flatMap(row =>
    row.actions.map(action => [
      action.features.actorPrivateR244_attackCoreProvenanceR244,
      action.features.actorPrivateR244_attackCoreProvenanceSourceFieldState,
      action.features.actorPrivateR244_attackCoreProvenanceEngineState
    ].findIndex(value => value === 1)
    )
  ));
  assert.deepEqual([...trainedProvenanceClasses].sort(), [0, 1, 2],
    'the train input includes exact R244, source-field-ledger and simulator provenance families');
  const r244EvaluationRows = [
    ownerPrivateTrainingRow('r244-private-eval-1', 90, 'source_field_state'),
    ownerPrivateTrainingRow('r244-private-eval-2', 450, 'engine_state'),
    ownerPrivateTrainingRow('r244-private-eval-3', 300, 'r244')
  ];
  const r244Evaluation = Learning.evaluateActionPolicy({
    model: r244Model,
    rows: r244EvaluationRows,
    featureNames: PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES
  });
  assert.ok(r244Evaluation && typeof r244Evaluation === 'object');


  // Exercise the public R244 research runner against the maintained R369
  // counterfactual Engine. Unlike the schema fixture above, this invocation
  // generates every candidate label from actual deterministic Engine
  // transitions, then evaluates the fitted model and frozen public R455
  // selector on disjoint held-out roots.
  {
    const R244EngineEffects = require('../src/core/effects.js');
    const R244Counterfactual = require('../src/strategy/strategic_counterfactual_runner.js');
    const activeFixtureSkills = ['Power Slash', 'Slash'];
    const providerId = 'r244-plan07-engine-action-domain-fixture';
    const providerConfigSha256 = Learning.digest({
      schema: 'veyra.r244.plan07.synthetic_engine_action_domain.v1',
      className: 'Warrior',
      activeSkills: activeFixtureSkills,
      excludedSkills: ['Ironclad Strike', 'Warrior Aura'],
      resourcePolicy: 'explicit-40-token-ledger-with-no-inferred-gain'
    });
    const declaredAttackSkills = R244Counterfactual.listCatalogAttackSkills('Warrior');
    const declaredNativeSkills = R244Counterfactual.listCatalogNativeActionSkills('Warrior');
    assert.deepEqual(declaredAttackSkills,
      ['Ironclad Strike', 'Power Slash', 'Slash', 'Warrior Aura']);
    assert.deepEqual(declaredNativeSkills, [],
      'the Warrior fixture has no non-attack native support action');

    const fixtureLegalActionsProvider = (roster, actorId) => {
      const actor = roster.find(unit => String(unit.id) === String(actorId));
      if (!actor || actor.class !== 'Warrior') {
        throw new Error('R244 synthetic action fixture expects a maintained Engine Warrior actor');
      }
      const eligibleTargetIds = roster
        .filter(unit => String(unit.side) !== String(actor.side)
          && unit.alive === true && Number(unit.hp) > 0)
        .map(unit => String(unit.id)).sort();
      const actions = [];
      for (const skillName of activeFixtureSkills) {
        for (const targetId of eligibleTargetIds) {
          const action = {
            actionId: 'r244-' + String(actor.id) + '-' + skillName.replace(/[^a-z0-9]+/gi, '-') + '-' + targetId,
            actorId: String(actor.id),
            skill: skillName,
            targetId
          };
          if (skillName === 'Power Slash') {
            action.tokenTransition = {
              cost: 9,
              gain: 0,
              max: actor.tokensMax,
              costPhase: 'after_action',
              gainPhase: 'after_action',
              gainOnlyIfActorAlive: true
            };
            action.tokenTransitionEvidence =
              'synthetic fixture explicitly supplies the capture-consistent Power Slash cost of 9; it does not infer a token gain';
          }
          actions.push(action);
        }
      }
      const excludedSkills = declaredAttackSkills
        .filter(skillName => !activeFixtureSkills.includes(skillName))
        .map(skillName => ({
          skillName,
          status: 'excluded',
          reason: 'not_in_synthetic_fixture_action_inventory',
          evidence: 'the offline fixture declares only Power Slash and Slash in this actor action inventory; this is not a live availability claim'
        }));
      const excludedNativeActions = declaredNativeSkills.map(skillName => ({
        skillName,
        status: 'excluded',
        reason: 'no_native_support_actions_in_synthetic_fixture',
        evidence: 'the Warrior fixture supplies attack candidates only; no support action is inferred'
      }));
      const excludedUnits = roster
        .filter(unit => String(unit.id) !== String(actor.id)
          && !eligibleTargetIds.includes(String(unit.id)))
        .map(unit => ({
          unitId: String(unit.id),
          reason: 'not_a_living_opposing_target',
          evidence: 'the exact two-combatant synthetic roster has no additional eligible opponent'
        }));
      return {
        complete: true,
        evidence: 'synthetic-only fixture action domain; candidate identity and every catalog exclusion are explicit',
        actions,
        coverage: {
          actionSetCompleteness: 'complete',
          unresolvedAvailabilityGateCount: 0,
          evaluatedUnitIds: roster.map(unit => String(unit.id)).sort(),
          eligibleTargetIds,
          excludedUnits,
          declaredSkillNames: declaredAttackSkills.slice(),
          skillNames: activeFixtureSkills.slice(),
          excludedSkills,
          unresolvedSkills: [],
          unresolvedNativeActions: [],
          partiallyRestrictedSkills: [],
          declaredNativeActionNames: declaredNativeSkills.slice(),
          nativeActionNames: [],
          excludedNativeActions,
          nativeActionTargetCoverage: []
        }
      };
    };
    const makeR244Policy = id => Object.freeze({
      id,
      version: 'r244-engine-fixture-v1',
      configSha256: Learning.digest({ schema: 'veyra.r244.plan07.policy-fixture.v1', id }),
      selectAction: () => 'candidate:0'
    });
    const continuationPolicy = makeR244Policy('r244-engine-fixture-continuation');
    const gameManagedPolicy = makeR244Policy('r244-engine-fixture-opponent');

    const makeR244ScenarioPair = (split, clusterIndex) => {
      const clusterId = 'r244-' + split + '-root-cluster-' + clusterIndex;
      const allyId = clusterId + '-ally';
      const enemyId = clusterId + '-enemy';
      const attackCore = 1000 + (clusterIndex * 10);
      const enemyMaxHP = 20000 + (clusterIndex * 100);
      const initialState = [
        R244EngineEffects.makeCombatant({
          id: allyId,
          side: 'ally',
          class: 'Warrior',
          maxHP: 2000,
          hp: 2000,
          shield: 0,
          resource: 0,
          resourceMax: 100,
          advancedResourceName: 'Rage',
          tokens: 40,
          tokensMax: 40,
          attackCore,
          attackEquipment: 0,
          petAttackContribution: 0,
          defenseCore: 1000,
          defenseEquipment: 0,
          petDefenseContribution: 0,
          petDefenseRaw: 0,
          critChance: 0,
          critMultiplier: 2,
          retaliationCritChance: 0,
          retaliationCritMultiplier: 2,
          evadeChance: 0,
          armorPenBuff: 0,
          miracleThreadHealCut: 0,
          oathShieldCooldown: 0,
          position: 1,
          slot: 1
        }),
        R244EngineEffects.makeCombatant({
          id: enemyId,
          side: 'enemy',
          class: 'Warrior',
          maxHP: enemyMaxHP,
          hp: enemyMaxHP,
          shield: 0,
          resource: 0,
          resourceMax: 100,
          advancedResourceName: 'Rage',
          tokens: 40,
          tokensMax: 40,
          attackCore,
          attackEquipment: 0,
          petAttackContribution: 0,
          defenseCore: 50,
          defenseEquipment: 0,
          petDefenseContribution: 0,
          petDefenseRaw: 0,
          critChance: 0,
          critMultiplier: 2,
          retaliationCritChance: 0,
          retaliationCritMultiplier: 2,
          evadeChance: 0,
          armorPenBuff: 0,
          miracleThreadHealCut: 0,
          oathShieldCooldown: 0,
          position: 1,
          slot: 1
        })
      ];
      return [1, 2].map(seed => ({
        scenarioId: clusterId + ':seed:' + seed,
        sourceMatchId: clusterId,
        sourceMatchStartedAtMs: 1000,
        sourceMatchFinalAtMs: 5000,
        scenarioStartedAtMs: 2000 + seed,
        initialStateCluster: clusterId,
        initialState: structuredClone(initialState),
        initialActorId: allyId,
        initiativeOrder: [allyId, enemyId],
        randomSeed: clusterIndex * 10 + seed,
        syntheticOnly: true
      }));
    };
    const trainingScenarios = [];
    const evaluationScenarios = [];
    for (let index = 0; index < 10; index += 1) {
      trainingScenarios.push(...makeR244ScenarioPair('training', index));
    }
    for (let index = 0; index < 2; index += 1) {
      evaluationScenarios.push(...makeR244ScenarioPair('evaluation', index));
    }

    const realEngineResearchRun = OwnerPrivateActionValueResearch.runOwnerPrivateActionValueResearch({
      trainingScenarios,
      evaluationScenarios,
      legalActionsProvider: fixtureLegalActionsProvider,
      legalActionProviderId: providerId,
      legalActionProviderConfigSha256: providerConfigSha256,
      continuationPolicy,
      gameManagedPolicy,
      candidateSetMode: 'complete_catalog_only',
      candidatePolicyVersion: 'r244-plan07-heldout-engine-v1',
      actionOracleOptions: {
        searchPlies: 2,
        nodeBudget: 8,
        maxPlies: 6,
        maxCandidates: 2,
        maxTotalBranches: 64
      },
      tournamentOptions: {
        maxPlies: 6,
        maxPairs: 64
      },
      wprTrainingOptions: {
        epochs: 30,
        learningRate: 0.05,
        lambda: 0.01
      }
    });
    assert.equal(realEngineResearchRun.result.schema, 'veyra.engine_learning_pipeline_r369.v1');
    assert.equal(realEngineResearchRun.result.provenance.kind, 'engine_self_play');
    assert.equal(realEngineResearchRun.result.provenance.humanActionLabels, false);
    assert.equal(realEngineResearchRun.result.provenance.historicalWinnerLabel, false);
    assert.equal(realEngineResearchRun.result.releaseGates.sourceBackedTraining, false);
    assert.equal(realEngineResearchRun.result.releaseGates.productionSubmission, false);
    assert.equal(realEngineResearchRun.result.training.initialStateClusterCount, 10);
    assert.equal(realEngineResearchRun.result.training.oracleRows, 10);
    assert.equal(realEngineResearchRun.result.training.actionDomain.completeRows, 10);
    assert.equal(realEngineResearchRun.result.evaluation.initialStateClusterCount, 2);
    assert.equal(realEngineResearchRun.result.evaluation.oracleRows, 2);
    assert.equal(realEngineResearchRun.result.evaluation.actionDomain.completeRows, 2);

    const actualModel = realEngineResearchRun.modelArtifact.model;
    assert.equal(actualModel.kind, 'engine_action_value');
    assert.equal(actualModel.version, 6);
    assert.equal(actualModel.featureNames.length,
      PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.length);
    assert.equal(actualModel.trainingInitialStateClusters.length, 10);
    assert.equal(realEngineResearchRun.result.evaluation.actionValue.stateCount, 2);
    assert.ok(Number.isFinite(realEngineResearchRun.result.evaluation.actionValue.top1OptimalActionRate));
    assert.ok(Number.isFinite(realEngineResearchRun.result.evaluation.actionValue.meanTerminalUtilityRegret));
    assert.ok(Number.isFinite(realEngineResearchRun.result.evaluation.actionValue.meanPairedTerminalUtilityRegret));
    assert.ok(Number.isFinite(realEngineResearchRun.result.evaluation.actionValue.pairwiseActionRankingAccuracy));

    const pairedR455 = realEngineResearchRun.pairedPublicR455Baseline;
    assert.equal(realEngineResearchRun.baselineDisposition.status, 'paired_complete');
    assert.equal(realEngineResearchRun.baselineDisposition.expectedRootCount, 2);
    assert.equal(realEngineResearchRun.baselineDisposition.completeCandidateRootCount, 2);
    assert.equal(realEngineResearchRun.baselineDisposition.incompleteCandidateRootCount, 0);
    assert.equal(pairedR455.rootCount, 2);
    assert.equal(pairedR455.candidateSetCoverage.completeRootCount, 2);
    assert.equal(pairedR455.candidateSetCoverage.incompleteRootCount, 0);
    assert.equal(pairedR455.selection.attemptCount, 2);
    assert.equal(pairedR455.selection.selectedCount, 2);
    assert.equal(pairedR455.selection.observedSynchronousOutcomeCount, 2);
    assert.equal(pairedR455.selection.completeCandidateSetOutcomeCount, 2);
    assert.equal(pairedR455.selection.illegalSelectionDenominator, 2);
    const pinnedR455Summary = realEngineResearchRun.result.evaluation.decisionBaselines.find(
      row => row.policy.id === OwnerPrivateActionValueResearch.R455_BASELINE_ID
        && row.policy.version === PolicyRuntime.MODEL_ID
        && row.policy.configSha256 === PolicyRuntime.MODEL_SHA256
    );
    assert.ok(pinnedR455Summary);
    assert.equal(pinnedR455Summary.rootCount, 2);
    assert.equal(pinnedR455Summary.selection.selectedCount, 2);
    assert.equal(pinnedR455Summary.selection.completeCandidateSetOutcomeCount, 2);
    assert.ok(Number.isFinite(pinnedR455Summary.top1.rate));
    assert.ok(Number.isFinite(pinnedR455Summary.normalizedRegret.mean));

    const realEnginePrivateRuntime =
      OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime(realEngineResearchRun);
    assert.equal(realEnginePrivateRuntime.activation, 'explicit_opt_in_research_only');
    assert.equal(realEnginePrivateRuntime.defaultR455RuntimeChanged, false);
    assert.equal(realEnginePrivateRuntime.productionSubmissionEligible, false);
    assert.equal(realEnginePrivateRuntime.modelArtifact.model.modelSha256, actualModel.modelSha256);
    assert.equal(PolicyRuntime.getCompactPolicyInfo().featureCount, 66,
      'the real R369 private run leaves the public R455 model as the default');
  }

} finally {
  if (previousGlobalRequireForPublicWpr === undefined) delete global.__require;
  else global.__require = previousGlobalRequireForPublicWpr;
  if (previousGlobalNativeRequireForPublicWpr === undefined) delete global.__nativeRequire;
  else global.__nativeRequire = previousGlobalNativeRequireForPublicWpr;
  if (previousNativeRequireForPublicWpr === undefined) delete global.nativeRequire;
  else global.nativeRequire = previousNativeRequireForPublicWpr;
}

console.log('Plan 07 Stage D evaluator tests passed: action ranking plus explicit WPR binary target, draw counts, denominators and fail-closed validation');
