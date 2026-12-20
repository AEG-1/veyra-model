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
const ciWorkflow = fs.readFileSync(
  path.join(ROOT, '.github/workflows/ci.yml'), 'utf8'
);
const buildJobStart = ciWorkflow.indexOf('  modular_source_build:');
const smokeGroupJobStart = ciWorkflow.indexOf('  modular_source_smoke_groups:');
assert.ok(buildJobStart >= 0 && smokeGroupJobStart > buildJobStart,
  'the deterministic Engine build must complete before its regression consumers');
const buildJob = ciWorkflow.slice(buildJobStart, smokeGroupJobStart);
assert.ok(buildJob.includes('npm run build:refresh'));
assert.ok(buildJob.includes('npm run build:verify'));
assert.equal((ciWorkflow.match(/npm run build:refresh/g) || []).length, 1,
  'the three deterministic Engine targets must be rebuilt only once in CI');
assert.ok(buildJob.includes('uses: actions/upload-artifact@v4'),
  'the deterministic build must publish one exact-commit provenance artifact');
assert.ok(buildJob.includes('name: veyra-generated-build-provenance-${{ github.sha }}'));
for (const artifactPath of [
  'dist/',
  'build/module-registry.json',
  'data/r173_simulator_identity.json',
  'work/CURRENT_ENGINE.json'
]) {
  assert.ok(buildJob.includes(artifactPath),
    artifactPath + ' must be included in generated build provenance');
}
assert.ok(!buildJob.includes('SHA256SUMS_SOURCE.txt'));
assert.ok(!buildJob.includes('SHA256SUMS_DIST.txt'));

const trainingJobStart = ciWorkflow.indexOf('  modular_source_training_evaluation:');
assert.ok(smokeGroupJobStart >= 0 && trainingJobStart > smokeGroupJobStart,
  'full modular validation must define runtime regression groups before model evaluation');
const smokeGroupJob = ciWorkflow.slice(smokeGroupJobStart, trainingJobStart);
const matrixLine = smokeGroupJob.split('\n').find(line => line.trimStart().startsWith('group:'));
assert.ok(matrixLine, 'regression matrix must have an explicit bounded inventory');
const matrixOpen = matrixLine.indexOf('[');
const matrixClose = matrixLine.lastIndexOf(']');
assert.ok(matrixOpen >= 0 && matrixClose > matrixOpen, 'regression matrix must use a literal list');
const matrixGroups = matrixLine.slice(matrixOpen + 1, matrixClose)
  .split(',').map(value => value.trim());
assert.deepEqual(matrixGroups, EXPECTED_GROUPS.filter(group => group !== 'training-evaluation'),
  'runtime mechanics, action, browser, historical and build-integrity groups must each run once');
assert.ok(smokeGroupJob.includes('fail-fast: false'));
assert.ok(smokeGroupJob.includes('max-parallel: 3'));
assert.ok(smokeGroupJob.includes('node scripts/run-test-groups.js "${{ matrix.group }}"'));
assert.ok(smokeGroupJob.includes('uses: actions/download-artifact@v4'),
  'regression jobs must consume the exact generated build artifact');
assert.ok(smokeGroupJob.includes('name: veyra-generated-build-provenance-${{ github.sha }}'));
assert.ok(!smokeGroupJob.includes('npm run build:refresh'),
  'regression groups must reuse the single verified build');
assert.ok(smokeGroupJob.includes('veyra-browser-userscript-embedded-ui-${{ github.sha }}'),
  'the browser regression job must retain the installable preview and provenance');

const aggregateStart = ciWorkflow.indexOf('  modular-source-validation:');
assert.ok(aggregateStart > trainingJobStart);
const trainingJob = ciWorkflow.slice(trainingJobStart, aggregateStart);
assert.ok(trainingJob.includes('npm run test:training-evaluation'));
assert.ok(trainingJob.includes("training_changed == 'true'"),
  'model evaluation must run only for model/training/simulator-seed input changes');
assert.ok(trainingJob.includes('uses: actions/download-artifact@v4'));
assert.ok(trainingJob.includes('name: veyra-generated-build-provenance-${{ github.sha }}'));
assert.ok(!trainingJob.includes('npm run build:refresh'),
  'model evaluation must reuse the same verified build');

const aggregate = ciWorkflow.slice(aggregateStart);
assert.ok(aggregate.includes('name: Engine validation'));
assert.ok(aggregate.includes('needs.modular_source_smoke_groups.result'));
assert.ok(aggregate.includes('TRAINING_CHANGED'));
assert.ok(aggregate.includes('if [[ "$TRAINING_CHANGED" == "true" ]]'));
assert.ok(!aggregate.includes('needs.modular_source_repository_integrity.result'),
  'repository/build integrity is already in the regression matrix');
assert.ok(!aggregate.includes('test -s PLAN.md'));
assert.ok(!aggregate.includes('test -s AGENTS.md'));
assert.ok(!aggregate.includes('test -s docs/'));

const triggers = ciWorkflow.slice(0, ciWorkflow.indexOf('jobs:'));
assert.ok(!triggers.includes("'docs/**'"));
assert.ok(!triggers.includes('README.md'));
assert.ok(!triggers.includes('PLAN.md'));
assert.ok(!triggers.includes('AGENTS.md'));
assert.ok(!ciWorkflow.includes('Veyra_Headless_Automator_R508.cjs'));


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
