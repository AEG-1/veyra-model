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
const smokeGroupJobStart = engineWorkflow.indexOf('  modular_source_smoke_groups:');
const smokeGroupJobEnd = engineWorkflow.indexOf('  modular_source_training_evaluation:', smokeGroupJobStart);
assert.ok(smokeGroupJobStart >= 0 && smokeGroupJobEnd > smokeGroupJobStart,
  'full modular validation must define the isolated smoke-group matrix');
const smokeGroupJob = engineWorkflow.slice(smokeGroupJobStart, smokeGroupJobEnd);
const matrixLine = smokeGroupJob.split('\n').find(line => line.trimStart().startsWith('group:'));
assert.ok(matrixLine, 'smoke-group matrix must have an explicit bounded inventory');
const matrixOpen = matrixLine.indexOf('[');
const matrixClose = matrixLine.lastIndexOf(']');
assert.ok(matrixOpen >= 0 && matrixClose > matrixOpen, 'smoke-group inventory must use a literal list');
const matrixGroups = matrixLine.slice(matrixOpen + 1, matrixClose)
  .split(',').map(value => value.trim());
assert.deepEqual(matrixGroups, EXPECTED_GROUPS.filter(group => group !== 'training-evaluation'),
  'the isolated matrix must include every non-training group exactly once and preserve canonical order');
assert.ok(smokeGroupJob.includes('fail-fast: false'),
  'a failure in one smoke group must not cancel other coverage lanes');
assert.ok(smokeGroupJob.includes('max-parallel: 2'),
  'the independent smoke-group runner pool must remain bounded to two CI workers');
assert.ok(smokeGroupJob.includes('node scripts/run-test-groups.js "${{ matrix.group }}"'),
  'each matrix lane must invoke the existing complete registered group runner');
const trainingJobStart = engineWorkflow.indexOf('  modular_source_training_evaluation:');
const trainingJobEnd = engineWorkflow.indexOf('  modular-source-validation:', trainingJobStart);
assert.ok(trainingJobStart >= 0 && trainingJobEnd > trainingJobStart,
  'the complete training-evaluation group must remain a separate validation lane');
const trainingJob = engineWorkflow.slice(trainingJobStart, trainingJobEnd);
assert.ok(trainingJob.includes('npm run test:training-evaluation'),
  'training-evaluation must run its complete canonical group including the heavy simulator fixtures');
assert.ok(trainingJob.includes('needs: [repository-preflight, modular_source_build]'),
  'training-evaluation must consume the exact build provenance artifact');
const aggregateStart = engineWorkflow.indexOf('  modular-source-validation:');
assert.ok(aggregateStart >= 0, 'the legacy required R508 aggregate job name must remain registered');
const aggregateJob = engineWorkflow.slice(aggregateStart);
assert.ok(aggregateJob.includes('name: R508 modular integrity, builds and smoke tests'),
  'the existing branch-protection R508 check name must remain stable');
assert.ok(aggregateJob.includes('needs.modular_source_smoke_groups.result'));
assert.ok(aggregateJob.includes('needs.modular_source_training_evaluation.result'));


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

// Only the four measured CPU-heavy simulator fixtures run concurrently.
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
