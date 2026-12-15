'use strict';

const { sha256Hex } = __require('src/core/sha256.js');

// The WeakMap is shared by the R824 producer and WPR verifier in this module
// realm. Only the Node-only producer imports the issuer factory; browser WPR
// imports the verifier function alone and never receives a mint capability.
const ISSUED_SIMULATOR_CONTINUATION_RECEIPTS = new WeakMap();
let simulatorContinuationReceiptIssuerClaimed = false;

function continuationReceiptCapabilityError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function createCandidateContinuationReceiptIssuer() {
  if (simulatorContinuationReceiptIssuerClaimed) {
    throw continuationReceiptCapabilityError(
      'R824_CONTINUATION_RECEIPT_ISSUER_ALREADY_CLAIMED',
      'the R824 same-process receipt issuer has already been claimed'
    );
  }
  simulatorContinuationReceiptIssuerClaimed = true;
  return Object.freeze({
    register(receipt, receiptSha256) {
      if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)
          || !Object.isFrozen(receipt)
          || typeof receiptSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(receiptSha256)) {
        throw continuationReceiptCapabilityError(
          'R824_CONTINUATION_RECEIPT_ISSUER_INPUT_INVALID',
          'only a frozen R824 receipt with its exact SHA-256 digest may be registered'
        );
      }
      if (ISSUED_SIMULATOR_CONTINUATION_RECEIPTS.has(receipt)) {
        throw continuationReceiptCapabilityError(
          'R824_CONTINUATION_RECEIPT_ALREADY_ISSUED',
          'an R824 receipt object may be registered only once'
        );
      }
      const payload = { ...receipt };
      delete payload.receiptSha256;
      const normalizedSha256 = receiptSha256.toLowerCase();
      if (receipt.receiptSha256 !== normalizedSha256
          || sha256Hex(payload) !== normalizedSha256) {
        throw continuationReceiptCapabilityError(
          'R824_CONTINUATION_RECEIPT_INTEGRITY_FAILURE',
          'receipt registration requires the exact immutable payload digest'
        );
      }
      ISSUED_SIMULATOR_CONTINUATION_RECEIPTS.set(receipt, normalizedSha256);
      return receipt;
    }
  });
}

function isSimulatorCreatedContinuationReceipt(receipt) {
  return Boolean(receipt && typeof receipt === 'object'
    && ISSUED_SIMULATOR_CONTINUATION_RECEIPTS.has(receipt));
}

function assertSimulatorCreatedContinuationReceipt(receipt) {
  const issuedSha256 = receipt && typeof receipt === 'object'
    ? ISSUED_SIMULATOR_CONTINUATION_RECEIPTS.get(receipt) : null;
  if (!issuedSha256) {
    throw continuationReceiptCapabilityError(
      'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED',
      'candidate continuation receipt was not issued by the loaded R824 simulator module'
    );
  }
  const payload = { ...receipt };
  delete payload.receiptSha256;
  if (receipt.receiptSha256 !== issuedSha256 || sha256Hex(payload) !== issuedSha256) {
    throw continuationReceiptCapabilityError(
      'R824_CONTINUATION_RECEIPT_INTEGRITY_FAILURE',
      'simulator-created continuation receipt failed its immutable content digest'
    );
  }
  return issuedSha256;
}

module.exports = Object.freeze({
  createCandidateContinuationReceiptIssuer,
  isSimulatorCreatedContinuationReceipt,
  assertSimulatorCreatedContinuationReceipt
});
