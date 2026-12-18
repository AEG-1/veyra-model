'use strict';

const fs = require('node:fs');

const R557_V4_TRAINING_WORKFLOW_ID = '447957755';
const R557_V4_TRAINING_SCHEMA = 'veyra.plan07.r557-v4.training-artifact-readiness.v1';

function asId(value) {
  return value == null ? '' : String(value);
}

function validSha(value) {
  return typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
}

function notReady(input, reasonCode, reason, details = {}) {
  const latest = input && input.latestRun && typeof input.latestRun === 'object'
    ? input.latestRun : null;
  const sha = latest && validSha(latest.head_sha) ? latest.head_sha : null;
  const runId = latest && latest.id != null ? asId(latest.id) : null;
  const expectedArtifacts = sha ? {
    training: 'veyra-plan07-r557-v4-training-' + sha,
    preregistration: 'veyra-plan07-r557-v4-training-preregistration-' + sha
  } : { training: null, preregistration: null };
  return {
    schema: R557_V4_TRAINING_SCHEMA,
    ready: false,
    status: 'NOT_READY',
    disposition: 'NOT_RUN',
    reasonCode,
    reason,
    eventName: input && typeof input.eventName === 'string' ? input.eventName : null,
    upstreamRunId: runId,
    upstreamHeadSha: sha,
    expectedArtifacts,
    availableArtifacts: details.availableArtifacts || {
      training: false,
      preregistration: false
    },
    selectionRootsRead: false,
    selectionRootsGenerated: false,
    selectionAttemptReserved: false,
    selectionReceiptPublished: false
  };
}

function artifactMatches(artifacts, expectedName, runId) {
  for (let index = 0; index < artifacts.length; index += 1) {
    const artifact = artifacts[index];
    if (!artifact || artifact.name !== expectedName || artifact.expired !== false) continue;
    if (!Number.isSafeInteger(artifact.size_in_bytes) || artifact.size_in_bytes <= 0) continue;
    const upstreamRun = artifact.workflow_run;
    if (!upstreamRun || typeof upstreamRun !== 'object'
        || upstreamRun.id == null
        || asId(upstreamRun.id) !== asId(runId)) continue;
    return true;
  }
  return false;
}

function resolveR557V4TrainingArtifactReadiness(input) {
  input = input && typeof input === 'object' ? input : {};
  const latest = input.latestRun;
  if (!latest || typeof latest !== 'object') {
    return notReady(input, 'no_main_training_run',
      'No protected-main training workflow run is available; model selection remains NOT_RUN.');
  }

  if (asId(latest.workflow_id) !== R557_V4_TRAINING_WORKFLOW_ID
      || latest.head_branch !== 'main') {
    return notReady(input, 'training_run_identity_invalid',
      'The latest training workflow is not the expected protected-main training workflow.');
  }
  if (latest.status !== 'completed' || latest.conclusion !== 'success') {
    return notReady(input, 'latest_training_run_not_successful',
      'The latest protected-main training workflow is not completed successfully; an older receipt is not eligible.');
  }
  if (!validSha(latest.head_sha)) {
    return notReady(input, 'training_source_identity_invalid',
      'The latest training run does not carry a valid source commit identity.');
  }

  const eventName = input.eventName;
  if (eventName === 'workflow_run') {
    const eventRun = input.eventRun;
    if (!eventRun || typeof eventRun !== 'object'
        || asId(eventRun.id) !== asId(latest.id)
        || asId(eventRun.workflow_id) !== R557_V4_TRAINING_WORKFLOW_ID
        || eventRun.head_branch !== 'main'
        || eventRun.conclusion !== 'success'
        || eventRun.head_sha !== latest.head_sha) {
      return notReady(input, 'workflow_run_is_not_latest_training_run',
        'This completion event is not the latest successful protected-main training run; no fallback is permitted.');
    }
  } else if (eventName === 'workflow_dispatch') {
    const requestedRunId = asId(input.inputRunId).trim();
    if (requestedRunId && requestedRunId !== asId(latest.id)) {
      return notReady(input, 'requested_training_run_is_not_latest',
        'The requested training run is not the latest successful protected-main run; no fallback is permitted.');
    }
  } else {
    return notReady(input, 'unsupported_selection_event',
      'Only a protected-main workflow_run completion or explicit workflow_dispatch can enter model-selection preflight.');
  }

  const artifacts = Array.isArray(input.artifacts) ? input.artifacts : [];
  const trainingArtifact = 'veyra-plan07-r557-v4-training-' + latest.head_sha;
  const preregistrationArtifact =
    'veyra-plan07-r557-v4-training-preregistration-' + latest.head_sha;
  const available = {
    training: artifactMatches(artifacts, trainingArtifact, latest.id),
    preregistration: artifactMatches(artifacts, preregistrationArtifact, latest.id)
  };
  if (!available.training || !available.preregistration) {
    const missing = [];
    if (!available.training) missing[missing.length] = trainingArtifact;
    if (!available.preregistration) missing[missing.length] = preregistrationArtifact;
    const result = notReady(input, 'expected_r557_v4_training_artifacts_missing',
      'The latest successful run does not contain both exact-head R557.4 training artifacts; model selection remains NOT_READY / NOT_RUN.',
      { availableArtifacts: available });
    result.missingArtifacts = missing;
    return result;
  }

  return {
    schema: R557_V4_TRAINING_SCHEMA,
    ready: true,
    status: 'READY',
    disposition: 'PREFLIGHTED',
    reasonCode: null,
    reason: 'Both exact-head R557.4 training artifacts are present on the latest successful protected-main training run.',
    eventName,
    upstreamRunId: asId(latest.id),
    upstreamHeadSha: latest.head_sha,
    expectedArtifacts: {
      training: trainingArtifact,
      preregistration: preregistrationArtifact
    },
    availableArtifacts: available,
    selectionRootsRead: false,
    selectionRootsGenerated: false,
    selectionAttemptReserved: false,
    selectionReceiptPublished: false
  };
}

module.exports = {
  R557_V4_TRAINING_SCHEMA,
  R557_V4_TRAINING_WORKFLOW_ID,
  resolveR557V4TrainingArtifactReadiness
};

if (require.main === module) {
  const inputPath = process.argv[2];
  const outputPath = process.argv[3];
  if (!inputPath || !outputPath) {
    process.stderr.write('usage: node r557-v4-training-artifact-readiness.cjs input.json output.json\n');
    process.exitCode = 2;
  } else {
    const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
    const output = resolveR557V4TrainingArtifactReadiness(input);
    fs.writeFileSync(outputPath, JSON.stringify(output, null, 2) + '\n');
    process.stdout.write(JSON.stringify(output) + '\n');
  }
}
