'use strict';

const { spawn, spawnSync } = require('node:child_process');
const path = require('node:path');
const { TEST_GROUPS, TEST_GROUP_ORDER } = require('./test-groups.js');

const ROOT = path.resolve(__dirname, '..');

// These four independent, CPU-heavy simulator fixtures dominate the
// training-evaluation wall time. Run the focused R824 mark-lifecycle guard first,
// then overlap the remaining independent serial contracts with this bounded
// two-worker pool. A failure in either lane cancels the other; no test is omitted.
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

function runBufferedTest(testPath, { signal } = {}) {
  return new Promise(resolve => {
    const stdout = [];
    const stderr = [];
    let settled = false;
    let aborted = false;
    let abortHandler = null;
    let child;

    const finish = result => {
      if (settled) return;
      settled = true;
      if (signal && abortHandler) signal.removeEventListener('abort', abortHandler);
      resolve(result);
    };

    if (signal?.aborted) {
      finish({ status: 0, aborted: true, stdout: '', stderr: '' });
      return;
    }

    try {
      child = spawn(process.execPath, [testPath], {
        cwd: ROOT,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch (error) {
      finish({ status: 1, stdout: '', stderr: '', error });
      return;
    }

    abortHandler = () => {
      if (settled || !child || child.killed) return;
      aborted = true;
      child.kill('SIGTERM');
    };
    if (signal) signal.addEventListener('abort', abortHandler, { once: true });
    if (signal?.aborted) abortHandler();

    child.stdout.on('data', chunk => stdout.push(chunk));
    child.stderr.on('data', chunk => stderr.push(chunk));
    child.once('error', error => {
      finish({
        status: aborted ? 0 : 1,
        aborted,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
        error: aborted ? undefined : error
      });
    });
    child.once('close', (code, closeSignal) => {
      finish({
        status: aborted ? 0 : Number.isInteger(code) ? code : 1,
        aborted,
        signal: closeSignal || null,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8')
      });
    });
  });
}

async function runSerialTests(groupName, testPaths, { signal, onFailure } = {}) {
  for (const testPath of testPaths) {
    if (signal?.aborted) return { status: 0, aborted: true };
    process.stdout.write(`\n[${groupName}] ${testPath}\n`);
    const result = await runBufferedTest(testPath, { signal });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.aborted) return { status: 0, aborted: true };
    if (result.error) {
      process.stderr.write(`[${groupName}] failed to start ${testPath}: ${result.error.message}\n`);
    }
    if (result.status !== 0) {
      process.stderr.write(`[${groupName}] ${testPath} failed (exit ${result.status})\n`);
      onFailure?.();
      return { status: result.status, testPath };
    }
  }
  return { status: 0, aborted: false };
}
async function runParallelTests(groupName, testPaths, { signal, onFailure } = {}) {
  if (testPaths.length === 0) return 0;

  process.stdout.write(
    `\n=== ${groupName} parallel simulator fixtures (${testPaths.length} tests; `
      + `${PARALLEL_TEST_CONCURRENCY} workers) ===\n`
  );

  let nextIndex = 0;
  let failure = null;
  const workerCount = Math.min(PARALLEL_TEST_CONCURRENCY, testPaths.length);

  async function worker() {
    while (nextIndex < testPaths.length && failure === null && !signal?.aborted) {
      const testPath = testPaths[nextIndex];
      nextIndex += 1;
      process.stdout.write(`[${groupName}] START parallel ${testPath}\n`);

      const result = await runBufferedTest(testPath, { signal });
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);

      if (result.aborted) return;\n\n      if (result.error) {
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
        onFailure?.();
        return;
      }
      process.stdout.write(`[${groupName}] PASS parallel ${testPath}\n`);
    }
  }

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return failure ? failure.status : 0;
}

function resolveGroupPlan(groupName, { fast = false } = {}) {
  const tests = TEST_GROUPS[groupName];
  if (!Array.isArray(tests)) throw new Error(`Unknown test group: ${groupName}`);
  const parallelSet = groupName === 'training-evaluation' ? new Set(PARALLEL_TESTS) : new Set();
  const preflightSet = groupName === 'training-evaluation'
    ? new Set(['tests/opponent-policy-engine-brand-guilt-r824.cjs'])
    : new Set();
  const preflightTests = tests.filter(testPath => preflightSet.has(testPath));
  const serialTests = tests.filter(testPath => !parallelSet.has(testPath) && !preflightSet.has(testPath));
  // Keep the R824 mark-lifecycle guard as an explicit preflight. The remainder
  // of this group's serial contracts can then overlap the independent heavy
  // fixture pool without allowing rollout work to start before that guard.
  const scheduledParallelTests = PARALLEL_TESTS.filter(testPath => tests.includes(testPath));
  const parallelTests = fast ? [] : scheduledParallelTests;
  const deferredTests = fast ? scheduledParallelTests : [];
  return { totalTests: tests.length, preflightTests, serialTests, parallelTests, deferredTests };
}

async function runGroup(groupName, options = {}) {
  const fast = options.fast === true;
  const { totalTests, preflightTests, serialTests, parallelTests, deferredTests } = resolveGroupPlan(groupName, { fast });
  process.stdout.write(`\n=== ${groupName} (${totalTests} tests${fast ? '; draft fast subset' : ''}) ===\n`);

  // The mark-lifecycle guard is a hard ordering preflight. No broader R824
  // continuation fixture starts until this focused contract has passed.
  for (const testPath of preflightTests) {
    const status = runSerialTest(groupName, testPath);
    if (status !== 0) return status;
  }

  if (parallelTests.length > 0) {
    // Run the remaining independent serial contracts alongside the bounded
    // two-worker heavy-fixture pool. Either lane aborts the other on failure.
    const controller = new AbortController();
    const onFailure = () => controller.abort();
    const [serialResult, parallelStatus] = await Promise.all([
      runSerialTests(groupName, serialTests, { signal: controller.signal, onFailure }),
      runParallelTests(groupName, parallelTests, { signal: controller.signal, onFailure })
    ]);
    if (serialResult.status !== 0) return serialResult.status;
    if (parallelStatus !== 0) return parallelStatus;
  } else {
    for (const testPath of serialTests) {
      const status = runSerialTest(groupName, testPath);
      if (status !== 0) return status;
    }
  }

  for (const testPath of deferredTests) {
    process.stdout.write(`[${groupName}] DEFERRED ${testPath} (full validation only; not run in Draft fast mode)\n`);
  }
  if (deferredTests.length > 0) {
    process.stdout.write(`\nPASS ${groupName} fast subset (${preflightTests.length + serialTests.length} executed; ${deferredTests.length} heavy fixtures deferred)\n`);
  } else {
    process.stdout.write(`\nPASS ${groupName} (${totalTests} tests; ${preflightTests.length} preflight, ${serialTests.length} serial, ${parallelTests.length} parallel)\n`);
  }
  return 0;
}
async function main(argv = process.argv.slice(2)) {
  if (argv.length > 1) {
    process.stderr.write('Usage: node scripts/run-test-groups.js [all|fast|group-name]\n');
    return 2;
  }

  const selection = argv[0] || 'all';
  const fast = selection === 'fast';
  const groups = selection === 'all' || fast
    ? TEST_GROUP_ORDER
    : TEST_GROUPS[selection] ? [selection] : null;
  if (!groups) {
    process.stderr.write(
      `Unknown test group: ${selection}\nAvailable groups: ${TEST_GROUP_ORDER.join(', ')}\n`
    );
    return 2;
  }

  for (const groupName of groups) {
    const status = await runGroup(groupName, { fast });
    if (status !== 0) return status;
  }

  process.stdout.write(fast
    ? `\nPASS draft fast smoke subset (${groups.length} groups; ${PARALLEL_TESTS.length} heavy fixtures deferred; NOT full validation)\n`
    : `\nPASS test contract (${groups.length} groups)\n`);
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
  runSerialTests,
  runParallelTests,
  PARALLEL_TESTS,
  PARALLEL_TEST_CONCURRENCY,
  resolveGroupPlan
};
