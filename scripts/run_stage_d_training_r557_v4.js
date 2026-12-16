'use strict';

process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
const runner = require('./run_stage_d_training.js');
const args = process.argv.slice(2);
const allowed = args.some(arg =>
  arg === '--write-lock' || arg === '--check-lock' || arg === '--verify-preregistration');
if (!allowed) {
  process.stderr.write('R557 v4 runner defaults to preregistration checks only; pass --write-lock, --check-lock, or --verify-preregistration. Training execution is not implicit.\n');
  process.exitCode = 2;
} else {
  runner.main(args).then(code => {
    process.exitCode = code;
  }).catch(error => {
    process.stderr.write(JSON.stringify({
      code: error && typeof error.code === 'string' ? error.code : 'STAGE_D_R557_V4_FAILED',
      message: String(error && error.message || error).slice(0, 700)
    }) + '\n');
    process.exitCode = 1;
  });
}
