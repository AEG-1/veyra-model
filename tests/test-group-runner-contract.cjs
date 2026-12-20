'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { TEST_GROUPS, TEST_GROUP_ORDER } = require('../scripts/test-groups.js');
const {
  PARALLEL_TESTS,
  PARALLEL_TEST_CONCURRENCY,
  resolveGroupPlan
} = require('../scripts/run-test-groups.js');

const ROOT = path.resolve(__dirname, '..');
const EXPECTED_GROUPS = [
  'mechanics',
  'action-runtime',
  'browser-userscript',
  'training-evaluation',
  'historical-data',
  'repository-build-integrity'
];
assert.deepEqual(TEST_GROUP_ORDER, EXPECTED_GROUPS);
const engineWorkflow = fs.readFileSync(
  path.join(ROOT, '.github/workflows/engine-validation.yml'), 'utf8'
);
const modularBuildJobStart = engineWorkflow.indexOf('  modular_source_build:');
const smokeGroupJobStart = engineWorkflow.indexOf('  modular_source_smoke_groups:');
assert.ok(modularBuildJobStart >= 0 && smokeGroupJobStart > modularBuildJobStart,
  'the full modular build must complete before its smoke consumers');
const modularBuildJob = engineWorkflow.slice(modularBuildJobStart, smokeGroupJobStart);
assert.ok(modularBuildJob.includes('uses: actions/upload-artifact@v4'),
  'the deterministic build must publish one exact-head provenance artifact for all consumer jobs');
assert.ok(modularBuildJob.includes('name: veyra-generated-build-provenance-${{ github.sha }}'),
  'consumer jobs must bind to the exact workflow commit build artifact');
for (const artifactPath of [
  'dist/',
  'build/module-registry.json',
  'build/SHA256SUMS_DIST.txt',
  'SHA256SUMS_SOURCE.txt',
  'data/r173_simulator_identity.json',
  'work/CURRENT_ENGINE.json'
]) {
  assert.ok(modularBuildJob.includes(artifactPath),
    artifactPath + ' must be included in the exact generated source/build provenance');
}
const smokeGroupJobEnd = engineWorkflow.indexOf('  modular_source_repository_integrity:', smokeGroupJobStart);
assert.ok(smokeGroupJobStart >= 0 && smokeGroupJobEnd > smokeGroupJobStart,
  'full modular validation must define the isolated runtime smoke-group matrix');
const smokeGroupJob = engineWorkflow.slice(smokeGroupJobStart, smokeGroupJobEnd);
const matrixLine = smokeGroupJob.split('\n').find(line => line.trimStart().startsWith('group:'));
assert.ok(matrixLine, 'smoke-group matrix must have an explicit bounded inventory');
const matrixOpen = matrixLine.indexOf('[');
const matrixClose = matrixLine.lastIndexOf(']');
assert.ok(matrixOpen >= 0 && matrixClose > matrixOpen, 'smoke-group inventory must use a literal list');
const matrixGroups = matrixLine.slice(matrixOpen + 1, matrixClose)
  .split(',').map(value => value.trim());
assert.deepEqual(matrixGroups, EXPECTED_GROUPS.filter(group =>
  group !== 'training-evaluation' && group !== 'repository-build-integrity'),
  'the bounded matrix must include every runtime group exactly once in canonical order');
assert.ok(smokeGroupJob.includes('fail-fast: false'));
assert.ok(smokeGroupJob.includes('max-parallel: 2'));
assert.ok(smokeGroupJob.includes('node scripts/run-test-groups.js "${{ matrix.group }}"'));
assert.ok(smokeGroupJob.includes('uses: actions/download-artifact@v4'),
  'runtime jobs must consume the exact generated source/build artifact');
assert.ok(smokeGroupJob.includes('name: veyra-generated-build-provenance-${{ github.sha }}'),
  'runtime jobs must download the artifact bound to their exact workflow commit');
assert.ok(!smokeGroupJob.includes('npm run build:refresh'),
  'runtime jobs must reuse the one verified build instead of rebuilding it');
const integrityStart = engineWorkflow.indexOf('  modular_source_repository_integrity:');
const integrityEnd = engineWorkflow.indexOf('  modular_source_training_evaluation:', integrityStart);
assert.ok(integrityStart >= 0 && integrityEnd > integrityStart);
const integrityJob = engineWorkflow.slice(integrityStart, integrityEnd);
assert.ok(integrityJob.includes('needs: [repository-preflight]'),
  'the clean source audit must run independently of the generated build job');
assert.ok(integrityJob.includes('npm run build:refresh'),
  'the isolated checkout must refresh source registry, CURRENT_ENGINE and deterministic output hashes before release-integrity contracts run');
assert.ok(integrityJob.includes('node scripts/run-test-groups.js repository-build-integrity'));
assert.ok(!integrityJob.includes('uses: actions/download-artifact@v4'),
  'repository/build-integrity audit must regenerate its own exact-head outputs, not consume another job artifact');
assert.ok(integrityJob.indexOf('npm run build:refresh')
  < integrityJob.indexOf('node scripts/run-test-groups.js repository-build-integrity'),
  'the clean-checkout release manifest and output hashes must be refreshed before integrity tests');
const trainingStart = engineWorkflow.indexOf('  modular_source_training_evaluation:');
const trainingEnd = engineWorkflow.indexOf('  modular-source-validation:', trainingStart);
assert.ok(trainingStart >= 0 && trainingEnd > trainingStart);
const trainingJob = engineWorkflow.slice(trainingStart, trainingEnd);
assert.ok(trainingJob.includes('npm run test:training-evaluation'));
assert.ok(trainingJob.includes('uses: actions/download-artifact@v4'),
  'training evaluation must consume the exact generated source/build artifact');
assert.ok(trainingJob.includes('name: veyra-generated-build-provenance-${{ github.sha }}'));
assert.ok(!trainingJob.includes('npm run build:refresh'),
  'training evaluation must reuse the one verified build instead of rebuilding it');
const aggregateStart = engineWorkflow.indexOf('  modular-source-validation:');
assert.ok(aggregateStart >= 0);
const aggregate = engineWorkflow.slice(aggregateStart);
assert.ok(aggregate.includes('name: R508 modular integrity, builds and smoke tests'));
assert.ok(aggregate.includes('needs.modular_source_smoke_groups.result'));
assert.ok(aggregate.includes('needs.modular_source_repository_integrity.result'));
assert.ok(!aggregate.includes('modular_source_training_evaluation'),
  'training/model-evaluation checks must not gate the ordinary Engine validation aggregate');
assert.ok(trainingJob.includes("outputs.training_changed == 'true'"),
  'model regression suite runs only for model/training input changes');


const flattened = TEST_GROUP_ORDER.flatMap(group => {
  assert.ok(Array.isArray(TEST_GROUPS[group]) && TEST_GROUPS[group].length > 0,
    `${group} must contain at least one test`);
  return TEST_GROUPS[group];
});
assert.equal(new Set(flattened).size, flattened.length,
  'a smoke test must belong to exactly one group');
for (const testPath of flattened) {
  assert.ok(testPath.startsWith('tests/') && !testPath.includes('..'),
    `test path must stay under tests/: ${testPath}`);
  assert.ok(fs.statSync(path.join(ROOT, testPath)).isFile(),
    `registered test does not exist: ${testPath}`);
}

// Only the three remaining measured CPU-heavy rollout fixtures run concurrently.
// All tests remain in the canonical group and still execute on every full run.
assert.equal(PARALLEL_TEST_CONCURRENCY, 2,
  'parallel simulation must remain bounded to two workers on standard CI runners');
assert.equal(new Set(PARALLEL_TESTS).size, PARALLEL_TESTS.length,
  'parallel test inventory must not contain duplicates');
for (const testPath of PARALLEL_TESTS) {
  assert.ok(TEST_GROUPS['training-evaluation'].includes(testPath),
    `parallel test must remain in the canonical training-evaluation group: ${testPath}`);
}
const markLifecycleIndex = TEST_GROUPS['training-evaluation']
  .indexOf('tests/opponent-policy-engine-brand-guilt-r824.cjs');
assert.ok(markLifecycleIndex >= 0, 'R824 mark-lifecycle preflight must remain registered');
for (const testPath of PARALLEL_TESTS) {
  assert.ok(
    markLifecycleIndex < TEST_GROUPS['training-evaluation'].indexOf(testPath),
    `R824 mark-lifecycle preflight must run before parallel rollout fixture: ${testPath}`
  );
}

const fullTrainingPlan = resolveGroupPlan('training-evaluation');
assert.deepEqual(fullTrainingPlan.deferredTests, []);
assert.deepEqual(fullTrainingPlan.parallelTests, PARALLEL_TESTS);
const fastTrainingPlan = resolveGroupPlan('training-evaluation', { fast: true });
assert.deepEqual(fastTrainingPlan.parallelTests, []);
assert.deepEqual(fastTrainingPlan.deferredTests, PARALLEL_TESTS);
assert.equal(fastTrainingPlan.serialTests.length + fastTrainingPlan.deferredTests.length,
  TEST_GROUPS['training-evaluation'].length,
  'Draft fast mode may defer only the explicitly inventoried heavy fixtures');
for (const groupName of EXPECTED_GROUPS.filter(name => name !== 'training-evaluation')) {
  assert.deepEqual(resolveGroupPlan(groupName, { fast: true }).deferredTests, []);
}

function listCjsFiles(directory, relative = 'tests') {
  const output = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const child = path.join(directory, entry.name);
    const relativeChild = `${relative}/${entry.name}`;
    if (entry.isDirectory()) output.push(...listCjsFiles(child, relativeChild));
    else if (entry.isFile() && entry.name.endsWith('.cjs')) output.push(relativeChild);
  }
  return output;
}

// Source integrity runs before the smoke groups in the build contract; keep
// its fixture test there rather than executing it twice in `test:smoke`.
const intentionalExclusions = {
  'tests/verify-source-integrity-contract.cjs': 'npm run verify:source executes this contract before hashing registered modules'
};
const allCjsTests = listCjsFiles(path.join(ROOT, 'tests')).sort();
const expectedCjsTests = [...flattened, ...Object.keys(intentionalExclusions)].sort();
assert.deepEqual(allCjsTests, expectedCjsTests,
  'every CJS test must be grouped or have an explicit verification-lane exclusion');
assert.ok(Object.values(intentionalExclusions).every(reason => reason.length > 10));

const packageJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
assert.equal(packageJson.scripts['test:smoke'], 'node scripts/run-test-groups.js all');
assert.equal(packageJson.scripts['test:smoke:fast'], 'node scripts/run-test-groups.js fast');
assert.ok(packageJson.scripts['verify:source'].includes('tests/verify-source-integrity-contract.cjs'));
for (const group of EXPECTED_GROUPS) {
  assert.equal(packageJson.scripts[`test:${group}`], `node scripts/run-test-groups.js ${group}`);
}

const invalid = spawnSync(process.execPath, ['scripts/run-test-groups.js', 'not-a-group'], {
  cwd: ROOT,
  encoding: 'utf8'
});
assert.equal(invalid.status, 2);
assert.match(invalid.stderr, /Available groups: mechanics, action-runtime, browser-userscript/);

console.log(
  `Test-group contract passed: ${flattened.length} smoke tests across ${EXPECTED_GROUPS.length} groups; `
    + `${PARALLEL_TESTS.length} heavy simulation fixtures use ${PARALLEL_TEST_CONCURRENCY} workers`
);
