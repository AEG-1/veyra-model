'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const {
  classifyChangedPaths,
  isLegacyEngineInputPath,
  isModularEngineInputPath
} = require('../scripts/engine-validation-paths.js');

const maintainedInputs = [
  'src/core/engine.js',
  'runtime/adapters/game_client_action_transport.js',
  'research/capture/capture_adapter.js',
  'training/pipeline/selfplay.js',
  'data/skill_book.json',
  'ui/src/panel.mjs',
  'build/module-registry.json',
  'build/SHA256SUMS_DIST.txt',
  'tests/game-client-action-contract.cjs',
  'tests/fixtures/action-state.json',
  'scripts/build-headless-runtime.js',
  'scripts/verify-source-integrity.js',
  'scripts/audit-repository-structure.js',
  'scripts/run-test-groups.js',
  'scripts/test-groups.js',
  'scripts/engine-validation-paths.js',
  'scripts/candidate_coverage_bridge.js',
  'scripts/run_stage_d_training.js',
  'dist/veyra-headless-runtime-r508.cjs',
  'package.json',
  'package-lock.json',
  'SHA256SUMS_SOURCE.txt',
  'Veyra_Headless_Automator_R508.cjs',
  'work/CURRENT_ENGINE.json',
  'config/engine-module-inventory.json',
  '.github/workflows/engine-validation.yml'
];
for (const filePath of maintainedInputs) {
  assert.equal(isModularEngineInputPath(filePath), true, `${filePath} must trigger modular validation`);
}

const lightOrScopedInputs = [
  'README.md',
  'PLAN.md',
  'docs/reference/mechanics/PLAN07_EFFECT_STATE_CROSSWALK.md',
  'docs/PLAN07_STAGE_D_R557_PREREGISTRATION_DRAFT.md',
  '.github/workflows/plan07-stage-d-training.yml',
  'AGENTS.md',
  'docs/CI_AND_TESTS.md',
  'build/README.md',
  'training/README.md',
  'tests/test_historical_pvp_lineage.py',
  'scripts/historical_pvp_corpus/analyze_pinned_match_logs.py',
  'scripts/phase1/readonly-game-client-capture.mjs',
  'scripts/review_release_capture.py',
  'work/STATUS.md'
];
for (const filePath of lightOrScopedInputs) {
  assert.equal(isModularEngineInputPath(filePath), false, `${filePath} must not trigger the Engine build lane`);
}

assert.equal(isLegacyEngineInputPath('Veyra_Headless_Automator_R508.cjs'), true);
assert.equal(isLegacyEngineInputPath('tests/r508-fast-contract.cjs'), true);
assert.equal(isLegacyEngineInputPath('tests/game-client-action-transport-r250-contract.cjs'), false);
assert.deepEqual(classifyChangedPaths(['docs/PLAN.md', 'README.md']), {
  modularChanged: false,
  legacyChanged: false
});
assert.deepEqual(classifyChangedPaths(['training/pipeline/selfplay.js']), {
  modularChanged: true,
  legacyChanged: false
});
assert.deepEqual(classifyChangedPaths(['tests/r508-fast-contract.cjs']), {
  modularChanged: true,
  legacyChanged: true
});
assert.deepEqual(classifyChangedPaths(['Veyra_Headless_Automator_R508.cjs']), {
  modularChanged: true,
  legacyChanged: true
});

const engineWorkflow = fs.readFileSync(
  path.join(__dirname, '../.github/workflows/engine-validation.yml'), 'utf8');
assert.ok(engineWorkflow.includes(
  'types: [opened, synchronize, reopened, ready_for_review, converted_to_draft]'));
assert.ok(engineWorkflow.includes('name: R508 modular draft fast feedback (not full validation)'));
assert.ok(engineWorkflow.includes('npm run test:smoke:fast'));
// Source/build and relevant smoke groups validate changed Engine inputs.
// Model regressions are separate and run only when model-training inputs change.
// They are never a dependency of the normal Engine aggregate.
assert.ok(engineWorkflow.includes('name: R508 modular integrity, builds and smoke tests'));
assert.ok(engineWorkflow.includes('modular_source_smoke_groups:'));
assert.ok(engineWorkflow.includes('max-parallel: 2'));
assert.ok(engineWorkflow.includes('fail-fast: false'));
assert.ok(engineWorkflow.includes('group: [mechanics, action-runtime, browser-userscript, historical-data]'));
assert.ok(engineWorkflow.includes('modular_source_repository_integrity:'));
assert.ok(engineWorkflow.includes('node scripts/run-test-groups.js repository-build-integrity'));
assert.ok(engineWorkflow.includes('npm run test:training-evaluation'));
assert.ok(engineWorkflow.includes('needs.modular_source_smoke_groups.result'));
assert.ok(engineWorkflow.includes('needs.modular_source_repository_integrity.result'));
assert.ok(engineWorkflow.includes("training_changed == 'true'"));
assert.ok(engineWorkflow.includes('outputs.training_changed'));
const aggregateStart = engineWorkflow.indexOf('  modular-source-validation:');
const aggregateNeedsStart = engineWorkflow.indexOf('    needs:', aggregateStart);
const aggregateIfStart = engineWorkflow.indexOf('    if:', aggregateNeedsStart);
const aggregateJob = engineWorkflow.slice(aggregateStart, aggregateIfStart);
assert.ok(!aggregateJob.includes('modular_source_training_evaluation'),
  'model evaluation must not block normal Engine validation');
const repositoryIntegrityJobStart = engineWorkflow.indexOf('  modular_source_repository_integrity:');
const trainingEvaluationJobStart = engineWorkflow.indexOf('  modular_source_training_evaluation:', repositoryIntegrityJobStart);
assert.ok(repositoryIntegrityJobStart >= 0 && trainingEvaluationJobStart > repositoryIntegrityJobStart,
  'repository integrity must run in its own clean source checkout');
const repositoryIntegrityJob = engineWorkflow.slice(repositoryIntegrityJobStart, trainingEvaluationJobStart);
assert.ok(repositoryIntegrityJob.includes('npm run build:refresh'),
  'clean integrity checkout must regenerate the source registry, CURRENT_ENGINE manifest and deterministic build outputs');
assert.ok(repositoryIntegrityJob.includes('node scripts/run-test-groups.js repository-build-integrity'),
  'clean integrity checkout must run the complete registered repository/build-integrity group');
assert.ok(repositoryIntegrityJob.indexOf('npm run build:refresh')
  < repositoryIntegrityJob.indexOf('node scripts/run-test-groups.js repository-build-integrity'),
  'repository/build-integrity tests must inspect the refreshed exact-head outputs');
assert.ok(!repositoryIntegrityJob.includes('download-artifact@v4'),
  'generated build artifacts must be refreshed in the clean audit workspace, not overlaid from another job');

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-path-routing-'));
try {
  const changedPathsFile = path.join(temp, 'changed-paths.txt');
  const outputFile = path.join(temp, 'github-output.txt');
  fs.writeFileSync(changedPathsFile, 'training/pipeline/new-module.js\ndocs/PLAN.md\n');
  const result = spawnSync(process.execPath, [
    path.resolve(__dirname, '../scripts/engine-validation-paths.js'),
    changedPathsFile
  ], {
    cwd: path.resolve(__dirname, '..'),
    encoding: 'utf8',
    env: { ...process.env, GITHUB_OUTPUT: outputFile }
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(fs.readFileSync(outputFile, 'utf8'),
    'modular_changed=true\nlegacy_changed=false\n');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

console.log('Engine validation path-routing contract tests passed');
