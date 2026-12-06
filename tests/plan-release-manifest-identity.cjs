'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { CLAIM_NAMES, validateCompletionClaims, verifyCompletionClaimReceipts } = require('../scripts/validate-completion-claims');

const root = path.resolve(__dirname, '..');
const readJson = relative => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const actualPlanSha256 = createHash('sha256')
  .update(fs.readFileSync(path.join(root, 'PLAN.md')))
  .digest('hex');
const release = readJson('qualification/production-release.json');
const registry = readJson('build/module-registry.json');
const engineManifest = readJson('work/CURRENT_ENGINE.json');

const javascriptRows = registry.modules.filter(row => row.type === 'js');
const nonJavaScriptRows = registry.modules.filter(row => row.type !== 'js');
const sumModuleBytes = rows => rows.reduce((sum, row) => sum + row.bytes, 0);
const javascriptBytes = sumModuleBytes(javascriptRows);
const nonJavaScriptBytes = sumModuleBytes(nonJavaScriptRows);
const registeredModuleBytes = sumModuleBytes(registry.modules);
assert.equal(engineManifest.modularSource.moduleCount, registry.modules.length);
assert.equal(engineManifest.modularSource.javascriptModuleCount, javascriptRows.length);
assert.equal(engineManifest.modularSource.nonJavaScriptModuleCount, nonJavaScriptRows.length);
assert.equal(engineManifest.modularSource.sourceBytes, javascriptBytes,
  'CURRENT_ENGINE sourceBytes is the JS-only registry total');
assert.equal(engineManifest.modularSource.nonJavaScriptBytes, nonJavaScriptBytes);
assert.equal(engineManifest.modularSource.registeredBytes, registeredModuleBytes);
assert.equal(engineManifest.repositoryImport.registeredModules, registry.modules.length);
assert.equal(engineManifest.repositoryImport.registeredSourceBytes, registeredModuleBytes,
  'repositoryImport registeredSourceBytes is the all-row registry total');
assert.equal(engineManifest.repositoryImport.registeredJavaScriptBytes, javascriptBytes);
assert.equal(engineManifest.repositoryImport.registeredNonJavaScriptBytes, nonJavaScriptBytes);
assert.equal(engineManifest.modularSource.sourceBytesDefinition,
  "sum of build/module-registry.json modules[].bytes where type === 'js'");
assert.equal(engineManifest.repositoryImport.registeredSourceBytesDefinition,
  "sum of build/module-registry.json modules[].bytes across all module rows, including JavaScript and non-JavaScript data");
assert.equal(Object.hasOwn(engineManifest, 'localValidation'), false,
  'historical local validation details do not belong in the current Engine identity manifest');
assert.equal(engineManifest.qualification.gateDAdmission, false,
  'Gate D admission remains explicitly fail-closed');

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
  fs.mkdirSync(path.dirname(absoluteReceiptPath), { recursive: true });
  const receiptBytes = Buffer.from('{"claim":"training_complete"}\\n');
  fs.writeFileSync(absoluteReceiptPath, receiptBytes);
  const receiptClaim = structuredClone(release.completionClaims);
  receiptClaim.training_complete.value = true;
  receiptClaim.training_complete.status = 'PASS';
  receiptClaim.training_complete.receiptPath = receiptPath;
  receiptClaim.training_complete.receiptSha256 = createHash('sha256').update(receiptBytes).digest('hex');
  assert.deepEqual(validateCompletionClaims(receiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'a PASS claim must have a safe receipt path and SHA-256');
  assert.deepEqual(verifyCompletionClaimReceipts(receiptClaim, receiptRoot), [],
    'a PASS claim must resolve to receipt bytes matching its SHA-256');

  const failedReceiptClaim = structuredClone(release.completionClaims);
  failedReceiptClaim.training_complete.status = 'FAILED';
  failedReceiptClaim.training_complete.receiptPath = receiptPath;
  failedReceiptClaim.training_complete.receiptSha256 = receiptClaim.training_complete.receiptSha256;
  assert.deepEqual(validateCompletionClaims(failedReceiptClaim, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest.engine.sha256
  }), [], 'a non-passing claim may retain a verified failure receipt');
  assert.deepEqual(verifyCompletionClaimReceipts(failedReceiptClaim, receiptRoot), [],
    'failure receipts must also be byte-verified');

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
const { collectGateDependencyBlockers } = require('../scripts/release-manifest-guard');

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
  const requiredPassingClaims = [
    'policy_qualified',
    'synthetic_strength_qualified',
    'wpr_qualified',
    'final_engine_qualified',
    'production_ready',
    'source_verified',
    'strategic_move_elo_qualified',
    'production_activated'
  ];
  fs.mkdirSync(path.join(fixtureRoot, 'receipts'), { recursive: true });
  for (const name of requiredPassingClaims) {
    const receiptPath = `receipts/${name}.json`;
    const receiptBytes = Buffer.from(JSON.stringify({
      schema: 'veyra.plan06.completion_receipt.test.v1',
      claim: name,
      planSha256,
      engineSha256
    }) + '\\n');
    fs.writeFileSync(path.join(fixtureRoot, receiptPath), receiptBytes);
    Object.assign(claims[name], {
      value: true,
      status: 'PASS',
      receiptPath,
      receiptSha256: createHash('sha256').update(receiptBytes).digest('hex')
    });
  }
  const manifest = {
    planSha256,
    qualification: {
      tier0RootsAdmitted: 1,
      gateQ: true,
      gateP: true,
      gateDAdmission: true,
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

// A fully satisfied internal dependency chain clears only the release guard; the
// incomplete package still returns the documented "assembler not implemented"
// status and emits nothing. Gate X remains independent and is intentionally false.
runReleaseGuardFixture(null, 3, null);

// A downstream gate flag cannot bypass its upstream gate and independently receipted claim.
function markClaimNotPassed(fixture, claimName) {
  Object.assign(fixture.manifest.completionClaims[claimName], {
    value: false,
    status: 'NOT_RUN',
    receiptPath: null,
    receiptSha256: null
  });
}
for (const prerequisite of [
  'policy_qualified',
  'synthetic_strength_qualified',
  'wpr_qualified',
  'final_engine_qualified'
]) {
  runReleaseGuardFixture(f => markClaimNotPassed(f, prerequisite), 2,
    'gateDependencyMissing:gateQ:' + prerequisite);
}

// §9 training_complete remains independent; it is not an extra Gate Q prerequisite
// beyond Plan 06 §5's A + B Stage 1 + C sequence.
runReleaseGuardFixture(f => markClaimNotPassed(f, 'training_complete'), 3, null);

// A completed D admission is a valid intermediate state before Stage 2 and D closeout.
{
  const qualification = {
    gateQ: true, gateP: true, gateDAdmission: true, gateD: false, gateE: false
  };
  const claims = {
    training_complete: { value: false, status: 'NOT_RUN' },
    policy_qualified: { value: true, status: 'PASS' },
    synthetic_strength_qualified: { value: true, status: 'PASS' },
    wpr_qualified: { value: true, status: 'PASS' },
    final_engine_qualified: { value: true, status: 'PASS' },
    production_ready: { value: true, status: 'PASS' },
    source_verified: { value: true, status: 'PASS' },
    strategic_move_elo_qualified: { value: false, status: 'NOT_RUN' },
    production_activated: { value: false, status: 'NOT_RUN' }
  };
  assert.deepEqual(collectGateDependencyBlockers(qualification, claims), [],
    'D admission may be complete while B Stage 2 and D closeout remain not run');

  const prematureStage2 = {
    ...claims,
    strategic_move_elo_qualified: { value: true, status: 'PASS' }
  };
  const beforeAdmission = {
    ...qualification,
    gateDAdmission: false
  };
  assert.ok(collectGateDependencyBlockers(beforeAdmission, prematureStage2)
    .includes('claimDependencyMissing:strategic_move_elo_qualified:gateDAdmission'),
    'B Stage 2 cannot pass before D admission');
}

// A §9 gate-outcome claim cannot report PASS before its own prerequisites,
// even when the gate flag is not being asserted in the same manifest.
{
  const allClaimsPassing = {
    training_complete: { value: false, status: 'NOT_RUN' },
    policy_qualified: { value: true, status: 'PASS' },
    synthetic_strength_qualified: { value: true, status: 'PASS' },
    wpr_qualified: { value: true, status: 'PASS' },
    final_engine_qualified: { value: true, status: 'PASS' },
    production_ready: { value: true, status: 'PASS' },
    source_verified: { value: true, status: 'PASS' },
    strategic_move_elo_qualified: { value: true, status: 'PASS' },
    production_activated: { value: true, status: 'PASS' }
  };
  const noGates = {
    gateQ: false, gateP: false, gateDAdmission: false, gateD: false, gateE: false
  };
  const noPolicy = {
    ...allClaimsPassing,
    policy_qualified: { value: false, status: 'NOT_RUN' }
  };
  assert.ok(collectGateDependencyBlockers(noGates, noPolicy)
    .includes('claimDependencyMissing:final_engine_qualified:policy_qualified'),
    'the final-engine claim cannot pass without Strategic Move qualification');
  assert.ok(collectGateDependencyBlockers(noGates, allClaimsPassing)
    .includes('claimDependencyMissing:production_ready:gateQ'),
    'the production-ready claim cannot pass before Q');
  assert.ok(collectGateDependencyBlockers(noGates, allClaimsPassing)
    .includes('claimDependencyMissing:production_activated:gateD'),
    'the production-activated claim cannot pass before D closeout');
}

// Gate P is downstream of Q and requires its own receipt.
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateQ = false;
}, 2, 'gateDependencyMissing:gateP:gateQ');
runReleaseGuardFixture(f => {
  markClaimNotPassed(f, 'production_ready');
}, 2, 'gateDependencyMissing:gateP:production_ready');

// Gate D is intentionally two-stage: admission/replay after P, then B Stage 2,
// then D closeout. The Stage 2 claim itself cannot pass before D admission.
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateP = false;
}, 2, 'gateDependencyMissing:gateDAdmission:gateP');
runReleaseGuardFixture(f => {
  markClaimNotPassed(f, 'source_verified');
}, 2, 'gateDependencyMissing:gateDAdmission:source_verified');
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateDAdmission = false;
}, 2, 'claimDependencyMissing:strategic_move_elo_qualified:gateDAdmission');
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateDAdmission = false;
  markClaimNotPassed(f, 'strategic_move_elo_qualified');
}, 2, 'gateDependencyMissing:gateD:gateDAdmission');
runReleaseGuardFixture(f => {
  markClaimNotPassed(f, 'strategic_move_elo_qualified');
}, 2, 'gateDependencyMissing:gateD:strategic_move_elo_qualified');

// Gate E cannot skip D closeout or its own explicit activation receipt.
runReleaseGuardFixture(f => {
  f.manifest.qualification.gateD = false;
}, 2, 'gateDependencyMissing:gateE:gateD');
runReleaseGuardFixture(f => {
  markClaimNotPassed(f, 'production_activated');
}, 2, 'gateDependencyMissing:gateE:production_activated');

// External near-SOTA is Gate X: it is never an internal activation prerequisite.
runReleaseGuardFixture(f => {
  markClaimNotPassed(f, 'external_near_sota_qualified');
}, 3, null);
