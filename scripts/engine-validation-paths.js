'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SOURCE_ROOT_EXTENSIONS = Object.freeze({
  src: /\.(?:js|json)$/i,
  runtime: /\.(?:js|json)$/i,
  research: /\.(?:js|json)$/i,
  training: /\.(?:js|json)$/i,
  data: /\.(?:json|csv|parquet)$/i,
  ui: /\.(?:js|mjs|json|css|html)$/i,
  build: /\.(?:js|json|txt|ya?ml)$/i,
  tests: /\.(?:cjs|js|json)$/i
});

const BUILD_TOOL_PATHS = Object.freeze([
  /^scripts\/build-[^/]+\.js$/i,
  /^scripts\/(?:verify-source-integrity|refresh-source-manifests|verify-build-artifacts|refresh-build-artifacts|run-test-groups|test-groups|engine-validation-paths)\.js$/i,
  /^scripts\/(?:run_stage_d_(?:training|model_selection|calibration)[^/]*|candidate_coverage_bridge)\.js$/i
]);

const MODEL_INPUT_PATHS = Object.freeze([
  /^package\.json$/i,
  /^package-lock\.json$/i,
  /^scripts\/(?:run_stage_d_(?:training|model_selection|calibration)[^/]*|candidate_coverage_bridge)\.js$/i,
  /^training\/(?:pipeline|wpr|opponents|evaluation)\/.*\.(?:js|json|cjs)$/i,
  /^training\/models\/.*\.(?:js|json)$/i,
  /^src\/strategy\/.*\.js$/i,
  /^src\/core\/turn_scheduler\.js$/i,
  /^data\/(?:plan07_simulator_root_seed_manifest_.*|nonultimate_.*|skill_book|skill_riders)\.json$/i,
  /^tests\/(?:model|wpr|offline|supported-subset|plan07-|strategic-|opponent-|engine-selfplay|public-state-|candidate-|feature-boundary)[^/]*\.cjs$/i
]);;

const TRAINING_EVALUATION_TEST_PATHS = new Set(
  require('./test-groups.js').TEST_GROUPS['training-evaluation'] || []
);

function isDedicatedModelEvaluationInputPath(value) {
  const filePath = normalizePath(value);
  if (!filePath || !isModelEvaluationInputPath(filePath)) return false;
  if (filePath.startsWith('training/')) return true;
  if (filePath.startsWith('tests/')) return TRAINING_EVALUATION_TEST_PATHS.has(filePath);
  return false;
}

function normalizePath(value) {
  return typeof value === 'string' ? value.replace(/^\.\//, '') : '';
}

function isModularEngineInputPath(value) {
  const filePath = normalizePath(value);
  if (!filePath) return false;

  if (filePath === 'package.json'
      || filePath === 'package-lock.json'
      || filePath === 'work/CURRENT_ENGINE.json'
      || filePath === 'config/engine-module-inventory.json'
      || filePath === '.github/workflows/ci.yml') {
    return true;
  }

  // Exempt only recognized model-owned training sources and tests that are
  // actually executed by the dedicated training-evaluation group. Test-name
  // prefixes such as "strategic-" and "opponent-" are not sufficient proof:
  // several such files are mechanics regressions and must retain Engine CI.
  if (isDedicatedModelEvaluationInputPath(filePath)) return false;

  for (const [root, extensionPattern] of Object.entries(SOURCE_ROOT_EXTENSIONS)) {
    if (filePath.startsWith(root + '/') && extensionPattern.test(filePath)) return true;
  }

  return BUILD_TOOL_PATHS.some(pattern => pattern.test(filePath));
}

function isModelEvaluationInputPath(value) {
  const filePath = normalizePath(value);
  return Boolean(filePath) && MODEL_INPUT_PATHS.some(pattern => pattern.test(filePath));
}

function classifyChangedPaths(paths) {
  const changedPaths = Array.isArray(paths) ? paths : [];
  return {
    modularChanged: changedPaths.some(isModularEngineInputPath),
    trainingChanged: changedPaths.some(isModelEvaluationInputPath)
  };
}

function main(argv = process.argv.slice(2), env = process.env) {
  const [changedPathsFile] = argv;
  if (argv.length !== 1 || !changedPathsFile) {
    throw new Error('Usage: node scripts/engine-validation-paths.js <changed-paths-file>');
  }
  if (!env.GITHUB_OUTPUT) {
    throw new Error('GITHUB_OUTPUT must be set by the workflow runner');
  }

  const absolutePath = path.resolve(changedPathsFile);
  const changedPaths = fs.readFileSync(absolutePath, 'utf8')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  const classification = classifyChangedPaths(changedPaths);
  fs.appendFileSync(env.GITHUB_OUTPUT,
    'modular_changed=' + classification.modularChanged + '\n'
      + 'training_changed=' + classification.trainingChanged + '\n');
  process.stdout.write(
    'Changed paths: ' + changedPaths.length
      + '; Engine validation: ' + classification.modularChanged
      + '; model evaluation: ' + classification.trainingChanged + '\n'
  );
  return classification;
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write((error.stack || error.message) + '\n');
    process.exitCode = 1;
  }
}

module.exports = {
  SOURCE_ROOT_EXTENSIONS,
  BUILD_TOOL_PATHS,
  MODEL_INPUT_PATHS,
  isModularEngineInputPath,
  isModelEvaluationInputPath,
  isDedicatedModelEvaluationInputPath,
  TRAINING_EVALUATION_TEST_PATHS,
  classifyChangedPaths,
  main
};
