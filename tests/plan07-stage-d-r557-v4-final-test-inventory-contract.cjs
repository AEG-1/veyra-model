'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const RootSource = require('../training/pipeline/engine_simulator_root_source.js');

assert.equal(typeof RootSource.authorizeR557V4FinalTest, 'function',
  'the final-test gate exposes a dedicated upstream-receipt authorization issuer');
assert.equal(typeof RootSource.getFinalTestSeedInventory, 'function',
  'the maintained RootSource retains one canonical final-test inventory API');

const forgedCalibrationReceipt = Object.freeze({
  schema: 'veyra.plan07.stage_d.calibration_run.r557_v4.v1',
  receiptSha256: 'a'.repeat(64),
  selectionReceiptSha256: 'b'.repeat(64),
  trainingReceiptSha256: 'c'.repeat(64)
});
const forgedSelectionReceipt = Object.freeze({
  schema: 'veyra.plan07.stage_d.model_selection_receipt.r494_v4.v1',
  receiptSha256: 'b'.repeat(64),
  planSha256: 'd'.repeat(64),
  trainingReceiptSha256: 'c'.repeat(64)
});

// Reject before receipt parsing or split projection: final-test seed IDs must
// remain unread unless the exact training, selection and calibration files
// were each verified against their protected-main workflow attestation.
for (const capability of [undefined, {}, Object.freeze({
  schema: 'veyra.plan07.stage_d.final_test_inventory_authorization.r557_v4.v1',
  calibrationReceiptSha256: forgedCalibrationReceipt.receiptSha256,
  selectionReceiptSha256: forgedSelectionReceipt.receiptSha256,
  seedManifestSha256: 'e'.repeat(64)
})]) {
  assert.throws(() => RootSource.getFinalTestSeedInventory(
    'r557.4', forgedCalibrationReceipt, forgedSelectionReceipt, capability
  ), error => error.code === 'R557_FINAL_TEST_AUTHORIZATION_REQUIRED',
  'self-digested receipt JSON or a caller-created/copy token cannot disclose final-test seeds');
}

assert.throws(() => RootSource.getFinalTestSeedInventory(
  'r557.4', forgedCalibrationReceipt, forgedSelectionReceipt
), error => error.code === 'R557_FINAL_TEST_AUTHORIZATION_REQUIRED',
'a plain calibration/selection receipt pair is not final-test authority');

process.stdout.write('R557.4 final-test receipt-attestation inventory gate contract passed\n');
