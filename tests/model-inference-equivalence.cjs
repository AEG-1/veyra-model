'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const cache = new Map();
function load(id) {
  if (cache.has(id)) return cache.get(id).exports;
  const file = path.join(root, id);
  const source = fs.readFileSync(file, 'utf8');
  const module = { exports: {} };
  cache.set(id, module);
  const fn = new Function('module', 'exports', '__require', '__nativeRequire', source);
  fn(module, module.exports, load, require);
  return module.exports;
}
const old = load('training/pipeline/engine_selfplay_learning.js');
const current = load('src/strategy/model_inference.js');
const model = JSON.parse(fs.readFileSync(path.join(root, 'training/models/r455/model.json'), 'utf8'));
assert.equal(old.validateActionValueModel(model), true);
assert.equal(current.validateActionValueModel(model), true);
const features = Object.fromEntries(model.featureNames.map((name, index) => [name, (index - 22) / 19]));
assert.equal(current.predictActionValue(model, features), old.predictActionValue(model, features));
assert.equal(current.predictActionUtility(model, features), old.predictActionUtility(model, features));

const continuation = {
  id: 'synthetic-digest-compat-continuation',
  version: '1',
  configSha256: 'a'.repeat(64)
};

function makeActionValueTrainingRow(cluster) {
  const scenarioIds = [cluster + ':seed:1', cluster + ':seed:2'];
  const actions = [
    { actionId: 'high', features: { score: 1 }, meanUtility: 1 },
    { actionId: 'low', features: { score: 0 }, meanUtility: 0 }
  ].map(action => ({
    ...action,
    pairedScenarioCount: scenarioIds.length,
    scenarioUtilities: scenarioIds.map(scenarioId => ({
      scenarioId, utility: action.meanUtility
    }))
  }));
  const branchAudits = actions.flatMap(action => scenarioIds.map(scenarioId => {
    const branchId = 'synthetic-branch:' + JSON.stringify([action.actionId, scenarioId]);
    return {
      actionId: action.actionId,
      scenarioId,
      branchId,
      terminalEventId: branchId + ':terminal',
      finalStateSha256: 'b'.repeat(64),
      terminalEventType: 'terminal',
      primaryWinnerSide: 'ally',
      primaryDraw: false,
      primaryOutcomeKnown: true,
      primaryUtility: 1,
      independentWinnerSide: 'ally',
      independentUtility: 1,
      agreement: true
    };
  }));
  const rootSnapshot = { syntheticRoot: cluster };
  return {
    provenance: {
      kind: 'engine_self_play',
      humanActionLabels: false,
      historicalWinnerLabel: false
    },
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
      globalOptimalActionLabelEligible: true,
      qualificationEligible: false
    },
    excludedCandidateOutcomes: [],
    candidateSetComplete: true,
    candidateSetScope: 'complete_catalog_action_set',
    globalOptimalActionLabelEligible: true,
    terminalUtilityEvaluatorAgreement: {
      schema: 'veyra.action_terminal_utility_agreement.r390.v1',
      primaryEvaluator: { id: 'r173-terminal-predicate-winner-map', version: '1' },
      independentEvaluator: { id: 'r273-final-roster-survivor-recount', version: '1' },
      expectedComparisonCount: branchAudits.length,
      comparisonsAttempted: branchAudits.length,
      matchedCount: branchAudits.length,
      rejectedCount: 0,
      unresolvedCount: 0,
      comparedBranchCount: branchAudits.length,
      allBranchesAgree: true,
      disposition: 'all_candidate_seed_branches_matched',
      branchAudits
    },
    initialStateCluster: cluster,
    sourceInitialStateSha256: old.digest(rootSnapshot),
    sourceInitialStateSnapshot: rootSnapshot,
    stateHash: old.digest({ syntheticDecisionState: cluster }),
    simulatorVersion: 'synthetic-model-inference-digest-v1',
    informationMode: 'full_information_diagnostic',
    actorObservableActionFeatures: true,
    continuationPolicyId: continuation.id,
    continuationPolicyVersion: continuation.version,
    continuationPolicyConfigSha256: continuation.configSha256,
    sourceScenarioProvenance: scenarioIds.map(scenarioId => ({
      scenarioId,
      sourceMatchId: 'synthetic-source-' + scenarioId,
      syntheticOnly: true
    })),
    actions
  };
}

const trainedV6Model = old.trainActionValueModel({
  rows: Array.from({ length: 5 }, (_, index) =>
    makeActionValueTrainingRow('digest-compat-root-' + index)),
  featureNames: ['score'],
  lambda: 1,
  policyVersion: continuation.version,
  continuationPolicyId: continuation.id,
  continuationPolicyConfigSha256: continuation.configSha256,
  candidateSetMode: 'complete_catalog_only'
});
assert.equal(old.validateActionValueModel(trainedV6Model), true);
assert.equal(current.validateActionValueModel(trainedV6Model), true,
  'the public inference validator must accept the exact v6 digest emitted by the maintained trainer');
assert.equal(
  current.predictActionValue(trainedV6Model, { score: 1 }),
  old.predictActionValue(trainedV6Model, { score: 1 }),
  'inference and training validators must preserve the same trained ranking coefficients'
);
assert.equal(
  current.predictActionUtility(trainedV6Model, { score: 1 }),
  old.predictActionUtility(trainedV6Model, { score: 1 }),
  'inference and training validators must preserve the same trained utility coefficients'
);
const partialRankingMetadata = { ...trainedV6Model };
delete partialRankingMetadata.rankingTrainerOptions;
assert.throws(
  () => current.validateActionValueModel(partialRankingMetadata),
  error => error && error.code === 'SELFPLAY_ACTION_RANKING_MODEL_METADATA_INVALID',
  'new v6 ranking metadata cannot be partially removed to bypass digest validation'
);
const sha = load('src/core/sha256.js');
assert.equal(sha.sha256Hex('abc'), crypto.createHash('sha256').update('abc').digest('hex'));
assert.equal(sha.sha256Hex({ z: 2, a: { y: false, x: null } }), old.digest({ z: 2, a: { y: false, x: null } }));
console.log('model inference refactor equivalence passed; R455 weights and predictions unchanged');
