'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const {
  classifyChangedPaths,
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
  'tests/game-client-action-contract.cjs',
  'tests/fixtures/action-state.json',
  'scripts/build-headless-runtime.js',
  'scripts/verify-source-integrity.js',
  'scripts/run-test-groups.js',
  'scripts/test-groups.js',
  'scripts/engine-validation-paths.js',
  'package.json',
  'work/CURRENT_ENGINE.json',
  'config/engine-module-inventory.json',
  '.github/workflows/ci.yml'
];
for (const filePath of maintainedInputs) {
  assert.equal(isModularEngineInputPath(filePath), true, filePath + ' must trigger Engine validation');
}

const nonEngineInputs = [
  'README.md',
  'PLAN.md',
  'AGENTS.md',
  'docs/ENGINE_AND_SOURCE_CONTRACT.md',
  'docs/ACTOR_RUNTIME_VALUE_AND_MODEL_FEATURE_CONTRACT.md',
  'docs/SHADOW_USERSCRIPT_INSTALL.md',
  'docs/historical-pvp-sharing.md',
  'build/README.md',
  'training/README.md',
  'ui/README.md',
  'package-lock.json',
  'SHA256SUMS_SOURCE.txt',
  'tests/test_historical_pvp_lineage.py',
  'scripts/historical_pvp_corpus/analyze_pinned_match_logs.py',
  'scripts/phase1/readonly-game-client-capture.mjs',
  'scripts/review_release_capture.py',
  'work/STATUS.md'
];
for (const filePath of nonEngineInputs) {
  assert.equal(isModularEngineInputPath(filePath), false, filePath + ' must not trigger the Engine build lane');
}

assert.deepEqual(classifyChangedPaths(['docs/PLAN.md', 'README.md', 'AGENTS.md']), {
  modularChanged: false
});
assert.deepEqual(classifyChangedPaths(['training/pipeline/selfplay.js']), {
  modularChanged: true
});
assert.deepEqual(classifyChangedPaths(['src/core/engine.js', 'docs/ENGINE_AND_SOURCE_CONTRACT.md']), {
  modularChanged: true
});
assert.deepEqual(classifyChangedPaths(['package-lock.json']), {
  modularChanged: false
});

const workflow = fs.readFileSync(
  path.join(__dirname, '../.github/workflows/ci.yml'), 'utf8');
assert.ok(workflow.includes('name: VEYRA CI'));
assert.ok(workflow.includes('modular_source_build:'));
assert.ok(workflow.includes('modular_source_smoke_groups:'));
assert.ok(workflow.includes('max-parallel: 3'));
assert.ok(workflow.includes('group: [mechanics, action-runtime, browser-userscript, historical-data, repository-build-integrity]'));
assert.ok(workflow.includes('modular_source_training_evaluation:'));
assert.ok(workflow.includes("training_changed == 'true'"));
assert.ok(workflow.includes('veyra-browser-userscript-embedded-ui-'));
assert.ok(!workflow.includes('test -s PLAN.md'));
assert.ok(!workflow.includes('test -s AGENTS.md'));
assert.ok(!workflow.includes('test -s docs/'));
assert.ok(!workflow.includes("- 'docs/**'"));
assert.ok(!workflow.includes('SHA256SUMS_SOURCE.txt'));
assert.ok(!workflow.includes('SHA256SUMS_DIST.txt'));
assert.ok(!workflow.includes('Veyra_Headless_Automator_R508.cjs'));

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
  assert.equal(fs.readFileSync(outputFile, 'utf8'), 'modular_changed=true\n');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

console.log('Engine validation path-routing contract tests passed');
