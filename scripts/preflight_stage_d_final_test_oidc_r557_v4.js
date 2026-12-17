'use strict';

const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
require('../training/pipeline/engine_selfplay_learning.js');
require('../training/wpr/engine_selfplay_wpr.js');

const RootSource = require('../training/pipeline/engine_simulator_root_source.js');
const authorization = RootSource.verifyR557V4CurrentRunAuthorization('final_test');
if (authorization.scope !== 'final_test'
    || authorization.workflowPath !== '.github/workflows/plan07-stage-d-final-test-r557-v4.yml') {
  throw new Error('Final-test preflight returned a different workflow identity');
}

// The preflight deliberately does not request a final-test inventory. The
// #496 one-shot runner owns the eventual holdout release after exact upstream
// receipts and the frozen analysis plan have been reconciled.
process.stdout.write(JSON.stringify({
  scope: authorization.scope,
  workflowPath: authorization.workflowPath,
  workflowRef: authorization.workflowRef,
  workflowSha: authorization.workflowSha,
  runId: authorization.runId,
  runAttempt: authorization.runAttempt,
  eventName: authorization.eventName,
  finalTestInventoryAccessed: false
}) + '\n');
