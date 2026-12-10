'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { TEST_GROUPS, TEST_GROUP_ORDER } = require('./test-groups.js');

const ROOT = path.resolve(__dirname, '..');

function runGroup(groupName) {
  const tests = TEST_GROUPS[groupName];
  if (!Array.isArray(tests)) {
    throw new Error(`Unknown test group: ${groupName}`);
  }

  process.stdout.write(`\n=== ${groupName} (${tests.length} tests) ===\n`);
  for (const testPath of tests) {
    process.stdout.write(`\n[${groupName}] ${testPath}\n`);
    const result = spawnSync(process.execPath, [testPath], {
      cwd: ROOT,
      stdio: 'inherit'
    });
    if (result.error) {
      process.stderr.write(`[${groupName}] failed to start ${testPath}: ${result.error.message}\n`);
      return 1;
    }
    if (result.status !== 0) {
      const status = Number.isInteger(result.status) ? result.status : 1;
      process.stderr.write(`[${groupName}] ${testPath} failed (exit ${status})\n`);
      return status;
    }
  }

  process.stdout.write(`\nPASS ${groupName} (${tests.length} tests)\n`);
  return 0;
}

function main(argv = process.argv.slice(2)) {
  if (argv.length > 1) {
    process.stderr.write('Usage: node scripts/run-test-groups.js [all|group-name]\n');
    return 2;
  }

  const selection = argv[0] || 'all';
  const groups = selection === 'all'
    ? TEST_GROUP_ORDER
    : TEST_GROUPS[selection] ? [selection] : null;
  if (!groups) {
    process.stderr.write(
      `Unknown test group: ${selection}\nAvailable groups: ${TEST_GROUP_ORDER.join(', ')}\n`
    );
    return 2;
  }

  for (const groupName of groups) {
    const status = runGroup(groupName);
    if (status !== 0) return status;
  }

  process.stdout.write(`\nPASS test contract (${groups.length} groups)\n`);
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { main, runGroup };
