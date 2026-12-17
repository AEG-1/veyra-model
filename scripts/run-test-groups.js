'use strict';

const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');
const { TEST_GROUPS, TEST_GROUP_ORDER } = require('./test-groups.js');

const ROOT = path.resolve(__dirname, '..');

// These four independent, CPU-heavy simulator fixtures dominate the
// training-evaluation wall time. Run all other tests first (including the
// focused R824 mark-lifecycle guard), then schedule only these fixtures with
// two workers. No test is omitted and every test remains a separate process.
const PARALLEL_TESTS = Object.freeze([
  'tests/strategic-mechanics-r824-continuation-consumer.cjs',
  'tests/opponent-policy-engine-full-dimension-scale-r824.cjs',
  'tests/opponent-policy-engine-multiturn-r824.cjs',
  'tests/plan07-stage-d-one-cell-integration.cjs'
]);
const PARALLEL_TEST_CONCURRENCY = 2;

function runSerialTest(groupName, testPath) {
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
  return 0;
}

function runBufferedTest(testPath) {
  return new Promise(resolve => {
    const stdout = [];
    const stderr = [];
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    let child;
    try {
      child = spawn(process.execPath, [testPath], {
        cwd: ROOT,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (error) {
      finish({ status: 1, stdout: '', stderr: '', error });
      return;
    }

    child.stdout.on('data', chunk => stdout.push(chunk));
    child.stderr.on('data', chunk => stderr.push(chunk));
    child.once('error', error => {
      finish({
        status: 1,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
        error
      });
    });
    child.once('close', (code, signal) => {
      finish({
        status: Number.isInteger(code) ? code : 1,
        signal: signal || null,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8')
      });
    });
  });
}

async function runParallelTests(groupName, testPaths) {
  if (testPaths.length === 0) return 0;

  process.stdout.write(
    `\n=== ${groupName} parallel simulator fixtures (${testPaths.length} tests; `
      + `${PARALLEL_TEST_CONCURRENCY} workers) ===\n`
  );

  let nextIndex = 0;
  let failure = null;
  const workerCount = Math.min(PARALLEL_TEST_CONCURRENCY, testPaths.length);

  async function worker() {
    while (nextIndex < testPaths.length && failure === null) {
      const testPath = testPaths[nextIndex];
      nextIndex += 1;
      process.stdout.write(`[${groupName}] START parallel ${testPath}\n`);

      const result = await runBufferedTest(testPath);
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);

      if (result.error) {
        process.stderr.write(
          `[${groupName}] failed to start ${testPath}: ${result.error.message}\n`
        );
      }
      if (result.status !== 0) {
        const detail = result.signal ? ` (signal ${result.signal})` : '';
        process.stderr.write(
          `[${groupName}] ${testPath} failed (exit ${result.status})${detail}\n`
        );
        failure = { status: result.status, testPath };
        return;
      }
      process.stdout.write(`[${groupName}] PASS parallel ${testPath}\n`);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return failure ? failure.status : 0;
}

async function runGroup(groupName) {
  const tests = TEST_GROUPS[groupName];
  if (!Array.isArray(tests)) {
    throw new Error(`Unknown test group: ${groupName}`);
  }

  process.stdout.write(`\n=== ${groupName} (${tests.length} tests) ===\n`);

  const parallelSet = groupName === 'training-evaluation'
    ? new Set(PARALLEL_TESTS)
    : new Set();
  const serialTests = tests.filter(testPath => !parallelSet.has(testPath));
  const parallelTests = tests.filter(testPath => parallelSet.has(testPath));

  // Preserve the established order for all ordinary tests. In particular,
  // the R824 mark-lifecycle regression completes before any large rollout
  // fixture starts, as required by the existing group contract.
  for (const testPath of serialTests) {
    const status = runSerialTest(groupName, testPath);
    if (status !== 0) return status;
  }

  const parallelStatus = await runParallelTests(groupName, parallelTests);
  if (parallelStatus !== 0) return parallelStatus;

  process.stdout.write(
    `\nPASS ${groupName} (${tests.length} tests; ${serialTests.length} serial, `
      + `${parallelTests.length} parallel)\n`
  );
  return 0;
}

async function main(argv = process.argv.slice(2)) {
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
    const status = await runGroup(groupName);
    if (status !== 0) return status;
  }

  process.stdout.write(`\nPASS test contract (${groups.length} groups)\n`);
  return 0;
}

if (require.main === module) {
  main().then(status => {
    process.exitCode = status;
  }).catch(error => {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  main,
  runGroup,
  runSerialTest,
  runParallelTests,
  PARALLEL_TESTS,
  PARALLEL_TEST_CONCURRENCY
};
