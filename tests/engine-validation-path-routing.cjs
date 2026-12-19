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
const { TEST_GROUP_ORDER } = require('../scripts/test-groups.js');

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
  'PLAN.md',
  'docs/PLAN07_STAGE_D_R557_PREREGISTRATION_DRAFT.md',
  'scripts/candidate_coverage_bridge.js',
  'scripts/run_stage_d_training.js',
  'dist/veyra-headless-runtime-r508.cjs',
  '.github/workflows/plan07-stage-d-training.yml',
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

// Full modular smoke coverage is split by the canonical mutually-exclusive
// groups. The exact source/build is generated once, then every isolated group
// consumes that artifact in parallel; no test group is omitted or downgraded.
assert.ok(engineWorkflow.includes('name: R508 modular build and release gate'));
assert.ok(engineWorkflow.includes('name: R508 modular smoke tests (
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
 + '{{ matrix.test_group }})'));
assert.ok(engineWorkflow.includes('actions/upload-artifact@v4'));
assert.ok(engineWorkflow.includes('actions/download-artifact@v4'));
assert.ok(engineWorkflow.includes('npm run build:refresh'));
assert.ok(engineWorkflow.includes('npm run build:verify'));
assert.ok(engineWorkflow.includes('npm run build:release'));
assert.ok(engineWorkflow.includes('fail-fast: false'));
assert.ok(engineWorkflow.includes('max-parallel: 6'));
assert.ok(engineWorkflow.includes('node scripts/run-test-groups.js "' + '${{ matrix.test_group }}' + '"'));
const matrixBlock = engineWorkflow.split('        test_group:\n')[1]
  ?.split('    runs-on: ubuntu-latest')[0] || '';
const matrixGroups = Array.from(matrixBlock.matchAll(/^\s+- ([a-z-]+)\s*$/gm), match => match[1]);
assert.deepEqual(matrixGroups, TEST_GROUP_ORDER,
  'parallel Engine CI must run every canonical smoke group exactly once');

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
