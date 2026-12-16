'use strict';

process.env.VEYRA_STAGE_D_R557_PROTOCOL_VERSION = 'r557.4';
const runner = require('./run_stage_d_model_selection.js');
const args = process.argv.slice(2);
if (!args.length) {
  process.stderr.write('R557 v4 selection requires an explicit --prepare-plan, --reserve, or --execute command.\n');
  process.exitCode = 2;
} else {
  try {
    process.exitCode = runner.main(args);
  } catch (error) {
    process.stderr.write(JSON.stringify({
      code: error && typeof error.code === 'string' ? error.code : 'R494_R557_V4_FAILED',
      message: String(error && error.message || error).slice(0, 700)
    }) + '\n');
    process.exitCode = 1;
  }
}
