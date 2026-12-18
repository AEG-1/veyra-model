'use strict';

process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
const runner = require('./run_stage_d_training.js');
const args = process.argv.slice(2);

function runRunner(runnerArgs) {
  runner.main(runnerArgs).then(code => {
    process.exitCode = code;
  }).catch(error => {
    process.stderr.write(JSON.stringify({
      code: error && typeof error.code === 'string' ? error.code : 'STAGE_D_R557_V4_FAILED',
      message: String(error && error.message || error).slice(0, 700)
    }) + '\n');
    process.exitCode = 1;
  });
}

function usageError(message) {
  process.stderr.write(message + '\n');
  process.exitCode = 2;
}

const executeCount = args.filter(arg => arg === '--execute-training').length;
if (executeCount > 0) {
  const pathValueCount = flag => args.filter(arg => arg === flag).length;
  const pathValue = flag => {
    const index = args.indexOf(flag);
    const value = index >= 0 ? args[index + 1] : null;
    return typeof value === 'string' && value.length > 0 && !value.startsWith('--');
  };
  const conflictingModes = ['--write-lock', '--check-lock', '--verify-preregistration']
    .some(flag => args.includes(flag));
  if (executeCount !== 1 || conflictingModes
      || pathValueCount('--lock-path') !== 1 || !pathValue('--lock-path')
      || pathValueCount('--output') !== 1 || !pathValue('--output')) {
    usageError('R557 v4 training execution requires exactly one --execute-training, one --lock-path, and one --output; preregistration/check modes cannot be combined with execution.');
  } else {
    // runTrainingRun validates the exact v4 source-bound lock before it
    // creates any roots. Execution is explicit and writes one immutable
    // training-only receipt; model-selection, calibration and final-test
    // remain inaccessible to this entry point.
    // Keep the explicit execution capability visible to the shared CLI guard.
    runRunner(args);
  }
} else {
  const preregistrationMode = args.some(arg =>
    arg === '--write-lock' || arg === '--check-lock' || arg === '--verify-preregistration');
  if (!preregistrationMode) {
    usageError('R557 v4 training execution is not implicit: the runner defaults to preregistration checks only; pass --write-lock, --check-lock, or --verify-preregistration. To execute only the training partition, pass --execute-training with --lock-path and --output.');
  } else {
    runRunner(args);
  }
}
