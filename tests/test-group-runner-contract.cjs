'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { TEST_GROUPS, TEST_GROUP_ORDER } = require('../scripts/test-groups.js');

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

console.log(`Test-group contract passed: ${flattened.length} smoke tests across ${EXPECTED_GROUPS.length} groups`);
