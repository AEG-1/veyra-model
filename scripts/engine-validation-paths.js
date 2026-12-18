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

const STAGE_D_ENGINE_INPUT_PATHS = Object.freeze([
  'PLAN.md',
  'docs/PLAN07_STAGE_D_R557_PREREGISTRATION_DRAFT.md',
  'scripts/candidate_coverage_bridge.js',
  'scripts/run_stage_d_training.js',
  'dist/veyra-headless-runtime-r508.cjs',
  '.github/workflows/plan07-stage-d-training.yml'
]);

const BUILD_TOOL_PATHS = Object.freeze([
  /^scripts\/build-[^/]+\.js$/,
  /^scripts\/(?:verify-source-integrity|refresh-source-manifests|verify-build-artifacts|refresh-build-artifacts|audit-repository-structure|run-test-groups|test-groups|engine-validation-paths)\.js$/
]);

function isModularEngineInputPath(value) {
  if (typeof value !== 'string' || value.length === 0) return false;
  const filePath = value.replace(/^\.\//, '');

  if (STAGE_D_ENGINE_INPUT_PATHS.includes(filePath)) return true;

  if (filePath === 'package.json'
      || filePath === 'package-lock.json'
      || filePath === 'SHA256SUMS_SOURCE.txt'
      || filePath === 'Veyra_Headless_Automator_R508.cjs'
      || filePath === 'work/CURRENT_ENGINE.json'
      || filePath === 'config/engine-module-inventory.json'
      || filePath === '.github/workflows/engine-validation.yml') {
    return true;
  }

  for (const [root, extensionPattern] of Object.entries(SOURCE_ROOT_EXTENSIONS)) {
    if (filePath.startsWith(`${root}/`) && extensionPattern.test(filePath)) return true;
  }

  return BUILD_TOOL_PATHS.some(pattern => pattern.test(filePath));
}

function isLegacyEngineInputPath(value) {
  return typeof value === 'string' && (
    value === 'Veyra_Headless_Automator_R508.cjs'
    || /^tests\/r508-/.test(value)
  );
}

function classifyChangedPaths(paths) {
  const changedPaths = Array.isArray(paths) ? paths : [];
  return {
    modularChanged: changedPaths.some(isModularEngineInputPath),
    legacyChanged: changedPaths.some(isLegacyEngineInputPath)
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
    `modular_changed=${classification.modularChanged}\nlegacy_changed=${classification.legacyChanged}\n`
  );
  process.stdout.write(
    `Changed paths: ${changedPaths.length}; modular validation: ${classification.modularChanged}; `
    + `legacy validation: ${classification.legacyChanged}\n`
  );
  return classification;
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  SOURCE_ROOT_EXTENSIONS,
  STAGE_D_ENGINE_INPUT_PATHS,
  isModularEngineInputPath,
  isLegacyEngineInputPath,
  classifyChangedPaths,
  main
};
