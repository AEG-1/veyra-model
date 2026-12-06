'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { CLAIM_NAMES, COMPLETION_RECEIPT_SCHEMA, validateCompletionClaims, verifyCompletionClaimReceipts } = require('../scripts/validate-completion-claims');

const root = path.resolve(__dirname, '..');
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const actualPlanSha256 = createHash('sha256')
  .update(fs.readFileSync(path.join(root, 'PLAN.md')))
  .digest('hex');
const release = readJson('qualification/production-release.json');
const registry = readJson('build/module-registry.json');
const engineManifest = readJson('work/CURRENT_ENGINE.json');

assert.equal(release.planSha256, actualPlanSha256,
  'production release manifest must bind the exact checked-in Plan 06 bytes');
assert.equal(registry.planSha256, actualPlanSha256,
  'module registry must bind the exact checked-in Plan 06 bytes');
assert.equal(typeof release.qualification, 'object');
assert.equal(typeof release.release, 'object');

const completionClaims = [
  'training_complete',
  'policy_qualified',
  'wpr_qualified',
  'synthetic_strength_qualified',
  'external_near_sota_qualified',
  'source_verified',
  'strategic_move_elo_qualified',
  'production_ready',
  'final_engine_qualified',
  'production_activated'
];
assert.deepEqual(Object.keys(release.completionClaims || {}).sort(), [...completionClaims].sort(),
  'Plan 06 §9 completion claims must remain separate machine-readable fields');
for (const name of completionClaims) {
  const claim = release.completionClaims[name];
  assert.equal(claim.value, false, name + ' must remain false until its own full gate passes');
  assert.ok(['PASS', 'BLOCKED', 'DEFERRED', 'NOT_RUN', 'INCOMPLETE', 'FAILED'].includes(claim.status),
    name + ' must use the documented gate-state vocabulary');
  assert.equal(claim.artifactHashes.plan, actualPlanSha256,
    name + ' must bind the exact checked-in Plan 06 bytes');
  assert.equal(claim.artifactHashes.engine, engineManifest.engine.sha256,
    name + ' must bind the exact current Engine manifest identity');
  assert.equal(claim.receiptSha256, null,
    name + ' must not invent a completion receipt');
  assert.equal(claim.receiptPath, null,
    name + ' must not invent a receipt path');
}
assert.equal(release.completionClaims.training_complete.status, 'NOT_RUN');
assert.equal(release.completionClaims.policy_qualified.status, 'BLOCKED');
assert.equal(release.completionClaims.wpr_qualified.status, 'NOT_RUN');
assert.equal(release.completionClaims.source_verified.status, 'DEFERRED');
assert.equal(release.completionClaims.production_activated.status, 'BLOCKED');


const expectedClaims = CLAIM_NAMES;
assert.deepEqual([...completionClaims].sort(), [...expectedClaims].sort());
assert.deepEqual(validateCompletionClaims(release.completionClaims, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}), [], 'the checked-in completion claim contract must validate');

const invalidTrueClaim = structuredClone(release.completionClaims);
invalidTrueClaim.training_complete.value = true;
assert.ok(validateCompletionClaims(invalidTrueClaim, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}).includes('completionClaimInvalid:training_complete'),
'true completion claims require PASS and an immutable receipt');

const missingClaim = structuredClone(release.completionClaims);
delete missingClaim.wpr_qualified;
assert.ok(validateCompletionClaims(missingClaim, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}).includes('completionClaimsMissingOrUnexpected'),
'all ten Plan 06 completion claims are mandatory');

const staleArtifactClaim = structuredClone(release.completionClaims);
staleArtifactClaim.policy_qualified.artifactHashes.engine = '0'.repeat(64);
assert.ok(validateCompletionClaims(staleArtifactClaim, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}).includes('completionClaimInvalid:policy_qualified'),
'completion claims must bind the exact current Engine');

const falsePassClaim = structuredClone(release.completionClaims);
falsePassClaim.wpr_qualified.status = 'PASS';
assert.ok(validateCompletionClaims(falsePassClaim, {
  planSha256: actualPlanSha256,
  engineSha256: engineManifest.engine.sha256
}).includes('completionClaimInvalid:wpr_qualified'),
'a PASS status cannot exist without a true claim and receipt');


assert.deepEqual(verifyCompletionClaimReceipts(release.completionClaims, root), [],
  'false completion claims must not require fabricated receipt files');

const receiptRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-completion-receipt-'));
try {
  const receiptPath = 'receipts/training-complete.json';
  const absoluteReceiptPath = path.join(receiptRoot, receiptPath);
  const evidencePath = 'evidence/training-complete-summary.json';
  const absoluteEvidencePath = path.join(receiptRoot, evidencePath);
  fs.mkdirSync(path.dirname(absoluteReceiptPath), { recursive: true });
  fs.mkdirSync(path.dirname(absoluteEvidencePath), { recursive: true });
  const evidenceBytes = Buffer.from('synthetic training completion evidence\n');
  fs.writeFileSync(absoluteEvidencePath, evidenceBytes);
  const evidenceArtifact = {
    path: evidencePath,
    sha256: createHash('sha256').update(evidenceBytes).digest('hex')
  };

  const receiptClaim = structuredClone(release.completionClaims);
  receiptClaim.training_complete.value = true;
  receiptClaim.training_complete.status = 'PASS';
  receiptClaim.training_complete.receiptPath = receiptPath;
  const receiptBody = {
    schema: COMPLETION_RECEIPT_SCHEMA,
    claim: 'training_complete',
    value: true,
    status: 'PASS',
    artifactHashes: receiptClaim.training_complete.artifactHashes,
    evidenceArtifacts: [evidenceArtifact]
  };
  const receiptBytes = Buffer.from(JSON.stringify(receiptBody) + '\n');
  fs.writeFileSync(absoluteReceiptPath, receiptBytes);
  receiptClaim.training_complete.receiptSha256 = createHash('sha256').update(receiptBytes).digest('hex');
  assert.deepEqual(validateCompletionClaims(receiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'a PASS claim must have a safe receipt path and SHA-256');
  assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot), [],
    'a PASS claim must resolve to a schema-, identity- and evidence-bound receipt');

  const failedReceiptClaim = structuredClone(release.completionClaims);
  failedReceiptClaim.training_complete.status = 'FAILED';
  failedReceiptClaim.training_complete.receiptPath = 'receipts/training-failed.json';
  const failedReceiptBody = {
    ...receiptBody,
    value: false,
    status: 'FAILED'
  };
  const failedReceiptBytes = Buffer.from(JSON.stringify(failedReceiptBody) + '\n');
  fs.writeFileSync(path.join(receiptRoot, failedReceiptClaim.training_complete.receiptPath), failedReceiptBytes);
  failedReceiptClaim.training_complete.receiptSha256 = createHash('sha256').update(failedReceiptBytes).digest('hex');
  assert.deepEqual(validateCompletionClaims(failedReceiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'a non-passing claim may retain a verified failure receipt');
  assert.deepEqual(verifyCompletionClaimReceipts(failedReceiptClaim, receiptRoot), [],
    'failure receipts must also be schema-, identity- and evidence-bound');

  const unpairedReceipt = structuredClone(release.completionClaims);
  unpairedReceipt.training_complete.receiptPath = receiptPath;
  assert.ok(validateCompletionClaims(unpairedReceipt, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }).includes('completionClaimInvalid:training_complete'),
  'receipt paths and digests must be supplied together');

  fs.writeFileSync(absoluteReceiptPath, '{"claim":"tampered"}\\n');
  assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot),
    ['completionClaimReceiptDigestMismatch:training_complete'],
    'a changed receipt must invalidate its completion claim');

  const outsideRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-outside-receipt-'));
  try {
    const outsideReceipt = path.join(outsideRoot, 'receipt.json');
    const outsideBytes = Buffer.from('external receipt');
    fs.writeFileSync(outsideReceipt, outsideBytes);
    const symlinkReceiptPath = path.join(receiptRoot, 'receipts', 'outside.json');
    fs.symlinkSync(outsideReceipt, symlinkReceiptPath);
    receiptClaim.training_complete.receiptPath = 'receipts/outside.json';
    receiptClaim.training_complete.receiptSha256 = createHash('sha256').update(outsideBytes).digest('hex');
    assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot),
      ['completionClaimReceiptPathInvalid:training_complete'],
      'a symlink must not let a receipt escape the repository');
  } finally {
    fs.rmSync(outsideRoot, { recursive: true, force: true });
  }

  receiptClaim.training_complete.receiptPath = '../../outside.json';
  assert.ok(validateCompletionClaims(receiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }).includes('completionClaimInvalid:training_complete'),
  'receipt paths must not escape the repository root');
} finally {
  fs.rmSync(receiptRoot, { recursive: true, force: true });
}

console.log('Plan/release/module-registry identity passed; release flags remain separately fail-closed');


// Exercise the release-builder trust boundary with otherwise-valid isolated fixtures.
const { runReleaseGuard } = require('../scripts/build-release');

function createReleaseGuardFixture() {
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-release-guard-'));
  const planBytes = Buffer.from('locked test plan bytes\\n');
  const planSha256 = createHash('sha256').update(planBytes).digest('hex');
  const engineSha256 = 'a'.repeat(64);
  const engineManifest = {
    engine: { sha256: engineSha256 },
    plan: { sha256: planSha256 }
  };
  const registry = { planSha256 };
  const claims = Object.fromEntries(completionClaims.map(name => [name, {
    value: false,
    status: name === 'source_verified' ? 'DEFERRED' : 'NOT_RUN',
    artifactHashes: { plan: planSha256, engine: engineSha256 },
    receiptPath: null,
    receiptSha256: null
  }]));
  const manifest = {
    planSha256,
    qualification: {
      tier0RootsAdmitted: 1,
      gateQ: true,
      gateP: true,
      gateD: true,
      gateE: true
    },
    release: {
      userscriptBuildAuthorized: true,
      productionSubmissionEnabled: true,
      activationAuthorized: true
    },
    completionClaims: claims
  };

  fs.writeFileSync(path.join(fixtureRoot, 'PLAN.md'), planBytes);
  for (const directory of [
    'qualification', 'build', 'work', 'runtime/browser', 'ui/src'
  ]) fs.mkdirSync(path.join(fixtureRoot, directory), { recursive: true });
  fs.writeFileSync(path.join(fixtureRoot, 'qualification/production-release.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(fixtureRoot, 'build/module-registry.json'), JSON.stringify(registry));
  fs.writeFileSync(path.join(fixtureRoot, 'work/CURRENT_ENGINE.json'), JSON.stringify(engineManifest));
  fs.writeFileSync(path.join(fixtureRoot, 'runtime/browser/host_adapter.js'), '// fixture');
  fs.writeFileSync(path.join(fixtureRoot, 'ui/src/panel.mjs'), '// fixture');

  return {
    rootDir: fixtureRoot,
    manifest,
    registry,
    engineManifest,
    persist() {
      fs.writeFileSync(path.join(fixtureRoot, 'qualification/production-release.json'), JSON.stringify(manifest));
      fs.writeFileSync(path.join(fixtureRoot, 'build/module-registry.json'), JSON.stringify(registry));
      fs.writeFileSync(path.join(fixtureRoot, 'work/CURRENT_ENGINE.json'), JSON.stringify(engineManifest));
    },
    cleanup() {
      fs.rmSync(fixtureRoot, { recursive: true, force: true });
    }
  };
}

function runReleaseGuardFixture(mutator, expectedExitCode, expectedBlocker) {
  const fixture = createReleaseGuardFixture();
  try {
    if (mutator) mutator(fixture);
    fixture.persist();
    const output = [];
    const exitCode = runReleaseGuard({
      rootDir: fixture.rootDir,
      stderr: { write: chunk => output.push(chunk) }
    });
    assert.equal(exitCode, expectedExitCode);
    if (expectedBlocker) assert.ok(output.join('').includes(expectedBlocker), output.join(''));
    assert.equal(fs.existsSync(path.join(fixture.rootDir, 'dist')), false,
      'the release guard must not create a release artifact or output directory');
  } finally {
    fixture.cleanup();
  }
}

// Each Plan identity source is independently required to match the checked-in bytes.
runReleaseGuardFixture(f => { f.manifest.planSha256 = 'b'.repeat(64); }, 2, 'planIdentityMismatch');
runReleaseGuardFixture(f => { f.registry.planSha256 = 'b'.repeat(64); }, 2, 'planIdentityMismatch');
runReleaseGuardFixture(f => { f.engineManifest.plan.sha256 = 'b'.repeat(64); }, 2, 'planIdentityMismatch');

// Missing, malformed, zero, fractional and unsafe Tier 0 counts all fail closed.
runReleaseGuardFixture(f => { delete f.manifest.qualification.tier0RootsAdmitted; }, 2, 'tier0RootsAdmitted');
runReleaseGuardFixture(f => { f.manifest.qualification.tier0RootsAdmitted = 'NaN'; }, 2, 'tier0RootsAdmitted');
runReleaseGuardFixture(f => { f.manifest.qualification.tier0RootsAdmitted = 0; }, 2, 'tier0RootsAdmitted');
runReleaseGuardFixture(f => { f.manifest.qualification.tier0RootsAdmitted = 0.5; }, 2, 'tier0RootsAdmitted');
runReleaseGuardFixture(f => { f.manifest.qualification.tier0RootsAdmitted = Number.MAX_SAFE_INTEGER + 1; }, 2, 'tier0RootsAdmitted');

// A positive safe-integer boundary clears only this guard; the incomplete package
// still returns the documented "assembler not implemented" status and emits nothing.
runReleaseGuardFixture(f => { f.manifest.qualification.tier0RootsAdmitted = 1; }, 3, null);
