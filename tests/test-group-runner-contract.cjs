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
const markLifecycleTest = 'tests/opponent-policy-engine-brand-guilt-r824.cjs';
const markLifecycleIndex = TEST_GROUPS['training-evaluation'].indexOf(markLifecycleTest);
assert.ok(markLifecycleIndex >= 0, 'R824 mark-lifecycle preflight must remain registered');
const fullTrainingPlan = resolveGroupPlan('training-evaluation');
assert.deepEqual(fullTrainingPlan.preflightTests, [markLifecycleTest],
  'the mark-lifecycle guard is the only preflight that must finish before heavy R824 fixtures');
assert.ok(!fullTrainingPlan.serialTests.includes(markLifecycleTest));
assert.deepEqual(fullTrainingPlan.deferredTests, []);
assert.deepEqual(fullTrainingPlan.parallelTests, PARALLEL_TESTS);
for (const testPath of PARALLEL_TESTS) {
  assert.ok(TEST_GROUPS['training-evaluation'].indexOf(markLifecycleTest)
    < TEST_GROUPS['training-evaluation'].indexOf(testPath),
  `R824 mark-lifecycle preflight must precede parallel rollout fixture: ${testPath}`);
}
const fastTrainingPlan = resolveGroupPlan('training-evaluation', { fast: true });
assert.deepEqual(fastTrainingPlan.preflightTests, [markLifecycleTest]);
assert.deepEqual(fastTrainingPlan.parallelTests, []);
assert.deepEqual(fastTrainingPlan.deferredTests, PARALLEL_TESTS);
assert.equal(fastTrainingPlan.preflightTests.length + fastTrainingPlan.serialTests.length
  + fastTrainingPlan.deferredTests.length, TEST_GROUPS['training-evaluation'].length,
  'Draft fast mode may defer only the explicitly inventoried heavy fixtures');
assert.equal(fullTrainingPlan.preflightTests.length + fullTrainingPlan.serialTests.length
  + fullTrainingPlan.parallelTests.length, TEST_GROUPS['training-evaluation'].length,
  'full validation must schedule every registered test exactly once');
for (const testPath of PARALLEL_TESTS) {
  assert.ok(!fullTrainingPlan.preflightTests.includes(testPath));
  assert.ok(!fullTrainingPlan.serialTests.includes(testPath));
}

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
