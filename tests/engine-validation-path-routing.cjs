'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const {
  classifyChangedPaths,
  isModularEngineInputPath,
  isModelEvaluationInputPath,
  isDedicatedModelEvaluationInputPath
} = require('../scripts/engine-validation-paths.js');

const engineInputs = [
  'src/core/engine.js',
  'src/core/turn_scheduler.js',
  'runtime/adapters/game_client_action_transport.js',
  'research/capture/capture_adapter.js',
  'data/skill_book.json',
  'data/skill_riders.json',
  'ui/src/panel.mjs',
  'build/module-registry.json',
  'tests/game-client-action-contract.cjs',
  'scripts/build-headless-runtime.js',
  'scripts/verify-source-integrity.js',
  'scripts/run-test-groups.js',
  'scripts/test-groups.js',
  'scripts/engine-validation-paths.js',
  'scripts/run_stage_d_training.js',
  'scripts/run_stage_d_model_selection_r557_v4.js',
  'scripts/run_stage_d_calibration_r557_v4.js',
  'scripts/candidate_coverage_bridge.js',
  'package.json',
  'package-lock.json',
  'work/CURRENT_ENGINE.json',
  'config/engine-module-inventory.json',
  '.github/workflows/ci.yml'
];
for (const filePath of engineInputs) {
  assert.equal(isModularEngineInputPath(filePath), true,
    filePath + ' must trigger Engine build/regression');
}

const modelInputs = [
  'package.json',
  'package-lock.json',
  'scripts/run_stage_d_training.js',
  'scripts/run_stage_d_model_selection_r557_v4.js',
  'scripts/run_stage_d_calibration_r557_v4.js',
  'scripts/candidate_coverage_bridge.js',
  'training/pipeline/engine_selfplay_learning.js',
  'training/pipeline/engine_learning_pipeline.js',
  'training/pipeline/selfplay.js',
  'training/wpr/candidate_continuation_wpr_model.js',
  'training/opponents/game_ai_behavior_policy_r376.js',
  'training/evaluation/strategic_multiworld_quality.js',
  'training/models/r455/model.json',
  'src/strategy/model_inference.js',
  'src/core/turn_scheduler.js',
  'data/skill_book.json',
  'data/skill_riders.json',
  'data/plan07_simulator_root_seed_manifest_r557_v4.json',
  'data/nonultimate_advanced_resource_readiness_rules_research190.json',
  'tests/model-inference-equivalence.cjs',
  'tests/plan07-simulator-root-provenance-r557.cjs',
  'tests/opponent-policy-ensemble-r824.cjs',
  'tests/engine-selfplay-wpr-root-matrix-r419.cjs',
  'tests/opponent-policy-engine-multiturn-r824.cjs'
];
for (const filePath of modelInputs) {
  assert.equal(isModelEvaluationInputPath(filePath), true,
    filePath + ' must trigger model evaluation');
}


// Only files actually run by training-evaluation bypass the broad tests/
// Engine source-root rule. Same-prefix mechanics tests remain in the Engine lane.
const dedicatedModelOnlyInputs = [
  'training/pipeline/engine_learning_pipeline.js',
  'training/pipeline/selfplay.js',
  'tests/engine-selfplay-wpr-root-matrix-r419.cjs',
  'tests/opponent-policy-engine-multiturn-r824.cjs'
];
for (const filePath of dedicatedModelOnlyInputs) {
  assert.equal(isModelEvaluationInputPath(filePath), true,
    filePath + ' must be classified for model evaluation');
  assert.equal(isModularEngineInputPath(filePath), false,
    filePath + ' is fully covered by the dedicated model-evaluation lane');
  assert.ok(require('../scripts/test-groups.js').TEST_GROUPS['training-evaluation'].includes(filePath)
      || filePath.startsWith('training/'),
    filePath + ' must be model-owned source or an actual training-evaluation test');
}

const mechanicsPrefixCollisions = [
  'tests/opponent-policy-engine-r392-final-sentence-debuff-r824.cjs',
  'tests/strategic-counterfactual-runner-exploit-trait-contract.cjs'
];
for (const filePath of mechanicsPrefixCollisions) {
  assert.equal(isModelEvaluationInputPath(filePath), true,
    filePath + ' may also be reported as a model-relevant path');
  assert.equal(isModularEngineInputPath(filePath), true,
    filePath + ' is a mechanics-group test and must retain Engine validation');
  assert.ok(require('../scripts/test-groups.js').TEST_GROUPS.mechanics.includes(filePath),
    filePath + ' must remain in the mechanics group');
}

assert.equal(isModularEngineInputPath('training/unclassified/module.js'), true,
  'unclassified training sources remain on the conservative Engine path');
assert.equal(isDedicatedModelEvaluationInputPath('tests/opponent-policy-engine-r392-final-sentence-debuff-r824.cjs'), false,
  'prefix-matched mechanics tests are not dedicated model-evaluation tests');
assert.deepEqual(classifyChangedPaths([
  'training/pipeline/engine_learning_pipeline.js',
  'tests/engine-selfplay-wpr-root-matrix-r419.cjs'
]), {
  modularChanged: false,
  trainingChanged: true
});
assert.deepEqual(classifyChangedPaths([
  'tests/opponent-policy-engine-r392-final-sentence-debuff-r824.cjs'
]), {
  modularChanged: true,
  trainingChanged: true
});

const documentationAndNonModelInputs = [
  'PLAN.md',
  'AGENTS.md',
  'README.md',
  'training/README.md',
  'training/models/r455/README.md',
  'docs/evidence/current-client/manual-devtools-2026-12-08.json',
  'tests/engine-validation-path-routing.cjs',
  'tests/build-release-plan07-contract.cjs',
  'src/core/engine.js',
  'data/unit_frostfire_profiles.json',
  'tests/test_historical_pvp_lineage.py',
  'scripts/historical_pvp_corpus/analyze_pinned_match_logs.py',
  'work/STATUS.md'
];
for (const filePath of documentationAndNonModelInputs) {
  assert.equal(isModelEvaluationInputPath(filePath), false,
    filePath + ' must not trigger model evaluation');
}
assert.equal(isModularEngineInputPath('PLAN.md'), false);
assert.equal(isModularEngineInputPath('training/README.md'), false);

assert.deepEqual(classifyChangedPaths(['PLAN.md', 'AGENTS.md', 'training/README.md']), {
  modularChanged: false,
  trainingChanged: false
});
assert.deepEqual(classifyChangedPaths(['training/pipeline/selfplay.js']), {
  modularChanged: false,
  trainingChanged: true
});
assert.deepEqual(classifyChangedPaths(['src/core/engine.js']), {
  modularChanged: true,
  trainingChanged: false
});
assert.deepEqual(classifyChangedPaths(['src/strategy/model_inference.js']), {
  modularChanged: true,
  trainingChanged: true
});
assert.deepEqual(classifyChangedPaths(['scripts/run_stage_d_model_selection.js']), {
  modularChanged: true,
  trainingChanged: true
});

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-path-routing-'));
try {
  const changedPathsFile = path.join(temp, 'changed-paths.txt');
  const outputFile = path.join(temp, 'github-output.txt');
  fs.writeFileSync(changedPathsFile,
    'training/unclassified/module.js\nPLAN.md\ntraining/models/r455/README.md\n');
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
    'modular_changed=true\ntraining_changed=false\n');
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}

console.log('Changed-path routing tests passed');
