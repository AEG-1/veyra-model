'use strict';

// This is the maintained opt-in R244 private action-value research runner.
// It reuses the R369 Engine counterfactual oracle/trainer and evaluates the
// resulting policy against the frozen public R455 selector on the same
// held-out actor-observable decision roots. It never changes default R455.
const PolicyRuntime = __require('src/strategy/policy_runtime.js');
const Pipeline = __require('training/pipeline/engine_learning_pipeline.js');
const SelfPlay = __require('training/pipeline/engine_selfplay_runner.js');
const Learning = __require('training/pipeline/engine_selfplay_learning.js');

const SAFE_ARRAY_IS_ARRAY = Array.isArray;
const SAFE_NUMBER_IS_SAFE_INTEGER = Number.isSafeInteger;

const RESEARCH_RUN_SCHEMA = 'veyra.owner_private_action_value_research_run.r244.v1';
const RESEARCH_MODEL_SCHEMA = PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_MODEL_SCHEMA;
const FEATURE_SCHEMA = PolicyRuntime.OWNER_PRIVATE_ACTION_FEATURE_SCHEMA;
const PROVIDER_ID = PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_ID;
const PROVIDER_VERSION = PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_VERSION;
const PROVIDER_CONFIG_SHA256 = PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_CONFIG_SHA256;

const R455_BASELINE_ID = 'veyra.public_r455_decision_baseline';
const R455_BASELINE_VERSION = PolicyRuntime.MODEL_ID;
const R455_BASELINE_CONFIG_SHA256 = PolicyRuntime.MODEL_SHA256;

function fail(message, code = 'OWNER_PRIVATE_ACTION_RESEARCH_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function createR455BaselinePolicy() {
  const selector = SelfPlay.createActionValueSelector({
    model: PolicyRuntime.model,
    featureProvider: PolicyRuntime.buildActionValueFeatures
  });
  return Object.freeze({
    id: R455_BASELINE_ID,
    version: R455_BASELINE_VERSION,
    configSha256: R455_BASELINE_CONFIG_SHA256,
    selectAction: selector.selectAction
  });
}

function createR455BaselineDescriptor() {
  return Object.freeze({
    id: R455_BASELINE_ID,
    version: R455_BASELINE_VERSION,
    configSha256: R455_BASELINE_CONFIG_SHA256,
    createPolicy: createR455BaselinePolicy
  });
}

function validateFeatureSchema(featureNames) {
  const expected = PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES;
  if (!Array.isArray(featureNames) || featureNames.length !== expected.length) {
    fail('private action-value model does not carry the complete owner-private feature schema',
      'OWNER_PRIVATE_ACTION_MODEL_SCHEMA_MISMATCH');
  }
  const actual = featureNames.slice().sort();
  const sortedExpected = expected.slice().sort();
  for (let index = 0; index < sortedExpected.length; index += 1) {
    if (actual[index] !== sortedExpected[index]) {
      fail('private action-value model feature names differ from the pinned R244 schema',
        'OWNER_PRIVATE_ACTION_MODEL_SCHEMA_MISMATCH');
    }
  }
}

function hasCompletePairedR455Baseline(summary, oracleRows) {
  const selection = summary?.selection;
  const coverage = summary?.candidateSetCoverage;
  return SAFE_NUMBER_IS_SAFE_INTEGER(oracleRows) && oracleRows > 0
    && summary?.policy?.id === R455_BASELINE_ID
    && summary.policy.version === R455_BASELINE_VERSION
    && summary.policy.configSha256 === R455_BASELINE_CONFIG_SHA256
    && summary.rootCount === oracleRows
    && coverage?.completeRootCount === oracleRows
    && coverage.incompleteRootCount === 0
    && coverage.denominator === oracleRows
    && coverage.completeRate === 1
    && selection?.attemptCount === oracleRows
    && selection.completeCandidateSetAttemptCount === oracleRows
    && selection.selectedCount === oracleRows
    && selection.observedSynchronousOutcomeCount === oracleRows
    && selection.completeCandidateSetOutcomeCount === oracleRows
    && selection.asyncCount === 0
    && selection.failureCount === 0
    && selection.invalidSelectionCount === 0
    && selection.outOfSetCount === 0
    && selection.illegalSelectionCount === 0
    && selection.illegalSelectionDenominator === oracleRows;
}

function runOwnerPrivateActionValueResearch(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) {
    fail('research options must be an object');
  }
  const extraBaselines = options.decisionBaselinePolicies || [];
  if (!Array.isArray(extraBaselines)) fail('decisionBaselinePolicies must be an array');
  const baselineDescriptor = createR455BaselineDescriptor();
  if (extraBaselines.some(row => row?.id === R455_BASELINE_ID)) {
    fail('the pinned R455 paired baseline must not be replaced or duplicated',
      'OWNER_PRIVATE_ACTION_BASELINE_DUPLICATE');
  }

  const result = Pipeline.runEngineLearningPipeline({
    ...options,
    actionFeatureProvider: PolicyRuntime.buildOwnerPrivateActionValueFeatures,
    actionFeatureNames: PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES,
    actionFeatureProviderId: PROVIDER_ID,
    actionFeatureProviderConfigSha256: PROVIDER_CONFIG_SHA256,
    decisionBaselinePolicies: [baselineDescriptor, ...extraBaselines]
  });

  const model = result?.artifacts?.actionValue?.model;
  if (!model || result.schema !== 'veyra.engine_learning_pipeline_r369.v1') {
    fail('Engine learning pipeline did not return a completed action-value model');
  }
  validateFeatureSchema(model.featureNames);
  Learning.validateActionValueModel(model);
  const providerBinding = result.providerBindings?.actionFeatures;
  if (!providerBinding || providerBinding.id !== PROVIDER_ID
      || providerBinding.configSha256 !== PROVIDER_CONFIG_SHA256
      || providerBinding.implementationSha256
        !== PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_IMPLEMENTATION_SHA256) {
    fail('Engine learning pipeline did not retain the exact private feature-provider binding',
      'OWNER_PRIVATE_ACTION_PROVIDER_BINDING_MISMATCH');
  }
  const baseline = result.evaluation?.decisionBaselines?.find(
    row => row?.policy?.id === R455_BASELINE_ID
      && row.policy.version === R455_BASELINE_VERSION
      && row.policy.configSha256 === R455_BASELINE_CONFIG_SHA256
  );
  const oracleRows = result.evaluation.oracleRows;
  if (!baseline || !Number.isSafeInteger(oracleRows) || oracleRows < 1
      || baseline.rootCount !== oracleRows
      || baseline.selection?.attemptCount !== oracleRows) {
    fail('the frozen public R455 policy did not produce one baseline disposition for every held-out candidate root',
      'OWNER_PRIVATE_ACTION_BASELINE_EVALUATION_INCOMPLETE');
  }
  const pairedBaselineComplete = hasCompletePairedR455Baseline(baseline, oracleRows);
  const baselineDisposition = Object.freeze({
    status: pairedBaselineComplete ? 'paired_complete' : 'nonpaired_diagnostic',
    reason: pairedBaselineComplete ? null
      : baseline.candidateSetCoverage?.incompleteRootCount > 0
        ? 'incomplete_candidate_set_coverage'
        : 'baseline_selection_not_complete',
    expectedRootCount: oracleRows,
    completeCandidateRootCount: baseline.candidateSetCoverage?.completeRootCount ?? 0,
    incompleteCandidateRootCount: baseline.candidateSetCoverage?.incompleteRootCount ?? oracleRows,
    selectedCount: baseline.selection?.selectedCount ?? 0,
    completeCandidateSetOutcomeCount: baseline.selection?.completeCandidateSetOutcomeCount ?? 0,
    evidenceScope: 'engine_simulator'
  });

  const modelArtifact = Object.freeze({
    schema: RESEARCH_MODEL_SCHEMA,
    featureSchema: FEATURE_SCHEMA,
    providerId: PROVIDER_ID,
    providerVersion: PROVIDER_VERSION,
    providerConfigSha256: PROVIDER_CONFIG_SHA256,
    featureNames: Object.freeze(model.featureNames.slice()),
    providerBinding: Object.freeze({ ...providerBinding }),
    model
  });
  return Object.freeze({
    schema: RESEARCH_RUN_SCHEMA,
    featureSchema: FEATURE_SCHEMA,
    providerId: PROVIDER_ID,
    providerVersion: PROVIDER_VERSION,
    providerConfigSha256: PROVIDER_CONFIG_SHA256,
    modelArtifact,
    baselineDisposition,
    pairedPublicR455Baseline: pairedBaselineComplete ? baseline : null,
    publicR455BaselineDiagnostic: pairedBaselineComplete ? null : baseline,
    result
  });
}

function createOwnerPrivateActionValueResearchRuntime(researchRun) {
  const capturedRun = PolicyRuntime.snapshotOwnerPrivateActionValueResearchGraph(researchRun);
  if (!capturedRun || capturedRun.schema !== RESEARCH_RUN_SCHEMA
      || capturedRun.featureSchema !== FEATURE_SCHEMA
      || capturedRun.providerId !== PROVIDER_ID
      || capturedRun.providerVersion !== PROVIDER_VERSION
      || capturedRun.providerConfigSha256 !== PROVIDER_CONFIG_SHA256
      || !capturedRun.modelArtifact || !capturedRun.result
      || capturedRun.modelArtifact.providerId !== PROVIDER_ID
      || capturedRun.modelArtifact.providerVersion !== PROVIDER_VERSION
      || capturedRun.modelArtifact.providerConfigSha256 !== PROVIDER_CONFIG_SHA256
      || capturedRun.result.schema !== 'veyra.engine_learning_pipeline_r369.v1') {
    fail('a completed, version-matched owner-private action-value research run is required',
      'OWNER_PRIVATE_ACTION_RESEARCH_ARTIFACT_INVALID');
  }
  const pairedBaseline = capturedRun.pairedPublicR455Baseline;
  const oracleRows = capturedRun.result.evaluation?.oracleRows;
  const resultBaselines = capturedRun.result.evaluation?.decisionBaselines;
  let resultBaseline = null;
  let resultBaselineMatchCount = 0;
  if (SAFE_ARRAY_IS_ARRAY(resultBaselines)) {
    for (let index = 0; index < resultBaselines.length; index += 1) {
      const row = resultBaselines[index];
      if (row && row.policy?.id === R455_BASELINE_ID
          && row.policy.version === R455_BASELINE_VERSION
          && row.policy.configSha256 === R455_BASELINE_CONFIG_SHA256) {
        resultBaselineMatchCount += 1;
        if (resultBaselineMatchCount === 1) resultBaseline = row;
      }
    }
  }
  const baselineIsComplete = resultBaselineMatchCount === 1
    && capturedRun.baselineDisposition?.status === 'paired_complete'
    && capturedRun.baselineDisposition.reason === null
    && capturedRun.publicR455BaselineDiagnostic == null
    && hasCompletePairedR455Baseline(pairedBaseline, oracleRows)
    && hasCompletePairedR455Baseline(resultBaseline, oracleRows);
  const resultBinding = capturedRun.result.providerBindings?.actionFeatures;
  if (!baselineIsComplete
      || !resultBinding || resultBinding.id !== PROVIDER_ID
      || resultBinding.configSha256 !== PROVIDER_CONFIG_SHA256
      || resultBinding.implementationSha256
        !== PolicyRuntime.OWNER_PRIVATE_ACTION_RESEARCH_PROVIDER_IMPLEMENTATION_SHA256
      || resultBinding.implementationSha256 !== capturedRun.modelArtifact.providerBinding?.implementationSha256
      || capturedRun.result.artifacts?.actionValue?.model?.modelSha256
        !== capturedRun.modelArtifact.model?.modelSha256) {
    fail('private model runtime is missing its exact provider binding or paired R455 held-out baseline',
      'OWNER_PRIVATE_ACTION_RESEARCH_PAIRING_INVALID');
  }
  const chooseMove = PolicyRuntime.createOwnerPrivateActionValueResearchChooser(
    capturedRun.modelArtifact
  );
  const model = capturedRun.modelArtifact.model;
  return Object.freeze({
    schema: 'veyra.owner_private_action_value_research_runtime.r244.v1',
    policy: Object.freeze({
      id: 'veyra.r244.owner_private_action_value',
      version: model.policyVersion,
      configSha256: model.modelSha256
    }),
    chooseMove,
    policySelectorOptions: Object.freeze({ chooseMove }),
    activation: 'explicit_opt_in_research_only',
    defaultR455RuntimeChanged: false,
    productionSubmissionEligible: false,
    qualification: capturedRun.result.qualification,
    evaluation: capturedRun.result.evaluation,
    modelArtifact: capturedRun.modelArtifact
  });
}

module.exports = Object.freeze({
  RESEARCH_RUN_SCHEMA,
  RESEARCH_MODEL_SCHEMA,
  FEATURE_SCHEMA,
  PROVIDER_ID,
  PROVIDER_VERSION,
  PROVIDER_CONFIG_SHA256,
  R455_BASELINE_ID,
  hasCompletePairedR455Baseline,
  createR455BaselineDescriptor,
  runOwnerPrivateActionValueResearch,
  createOwnerPrivateActionValueResearchRuntime
});
