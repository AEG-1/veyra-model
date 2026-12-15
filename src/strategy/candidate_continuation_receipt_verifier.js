'use strict';

// Browser-facing verifier facade. The mint capability remains in the internal
// receipt registry module and is intentionally not re-exported here.
const ReceiptCapability = __require(
  'src/strategy/candidate_continuation_receipt_capability.js'
);

module.exports = Object.freeze({
  isSimulatorCreatedContinuationReceipt: ReceiptCapability.isSimulatorCreatedContinuationReceipt,
  assertSimulatorCreatedContinuationReceipt: ReceiptCapability.assertSimulatorCreatedContinuationReceipt
});
