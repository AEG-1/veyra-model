'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  collectPlan07ReleaseBlockers,
  isVerifiedCurrentClientCapture,
  isApprovedAlternativeCaptureSource,
  readCurrentEngineManifest,
  main
} = require('../scripts/build-release.js');

const repositoryRoot = path.resolve(__dirname, '..');
const currentManifest = readCurrentEngineManifest(repositoryRoot);
const actualBlockers = collectPlan07ReleaseBlockers(currentManifest, { root: repositoryRoot });
const actualCodes = actualBlockers.map(row => row.code);

for (const expected of [
  'plan07AcceptanceIncomplete',
  'ownerActivationAuthorizationMissing',
  'productionSubmissionDisabled',
  'currentClientSourceBlocked',
  'userscriptBootstrapMissing',
  'userscriptAssemblerMissing'
]) {
  assert.ok(actualCodes.includes(expected), `current Plan 07 state must report ${expected}`);
}

const stalePlan06 = JSON.parse(fs.readFileSync(
  path.join(repositoryRoot, 'qualification/production-release.json'), 'utf8'
));
assert.equal(stalePlan06.schema, 'veyra.plan06.production_release_manifest.v1');
assert.equal(stalePlan06.qualification.gateQ, false);

// A stale/optimistic Plan 06 qualification file is not an input to the Plan 07
// release decision and cannot clear current acceptance or authorization blockers.
const output = [];
assert.equal(main({
  root: repositoryRoot,
  stderr: { write(value) { output.push(String(value)); } }
}), 2);
assert.match(output.join(''), /blocked by Plan 07/);
assert.match(output.join(''), /ownerActivationAuthorizationMissing/);
assert.match(output.join(''), /userscriptBootstrapMissing/);
assert.match(output.join(''), /No release artifact was written/);

// Prove the readiness evaluator is driven by the Plan 07 manifest and actual
// entry/assembler paths, not the stale qualification file.
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-plan07-release-'));
try {
  fs.mkdirSync(path.join(tempRoot, 'work'), { recursive: true });
  fs.mkdirSync(path.join(tempRoot, 'qualification'), { recursive: true });
  fs.writeFileSync(path.join(tempRoot, 'qualification/production-release.json'), JSON.stringify({
    schema: 'veyra.plan06.production_release_manifest.v1',
    qualification: { gateQ: true, gateP: true, gateD: true, gateE: true, tier0RootsAdmitted: 48 },
    release: { userscriptBuildAuthorized: true, productionSubmissionEnabled: true, activationAuthorized: true }
  }));
  fs.writeFileSync(path.join(tempRoot, 'work/CURRENT_ENGINE.json'), JSON.stringify({
    schema: 'veyra.current_engine_manifest.v1',
    plan: { id: 'VEYRA-OPERATING-PLAN-07', state: 'locked_execution_baseline' },
    product: { deploymentSurface: 'browser_userscript', releaseActivationAuthorized: false },
    completion: { state: 'in_progress', nextMilestone: 'finish source verification' },
    currentClientCapture: { status: 'same-origin sign-in GET returned HTTP 403' },
    release: {
      productionSubmissionEnabled: false,
      productionActivationEnabled: false,
      releaseRequiresExactPackageValidation: true,
      ownerReleaseAuthorizationRequired: true
    }
  }));
  const staleCannotAuthorize = collectPlan07ReleaseBlockers(
    readCurrentEngineManifest(tempRoot), { root: tempRoot }
  ).map(row => row.code);
  assert.ok(staleCannotAuthorize.includes('plan07AcceptanceIncomplete'));
  assert.ok(staleCannotAuthorize.includes('ownerActivationAuthorizationMissing'));
  assert.ok(staleCannotAuthorize.includes('productionSubmissionDisabled'));
  assert.ok(staleCannotAuthorize.includes('userscriptBootstrapMissing'));
  assert.ok(staleCannotAuthorize.includes('userscriptAssemblerMissing'));

  // Once the required source files and manifest authorization are present,
  // only blockers represented by the exact Plan 07 manifest/source state remain.
  fs.mkdirSync(path.join(tempRoot, 'src/userscript'), { recursive: true });
  fs.mkdirSync(path.join(tempRoot, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(tempRoot, 'runtime/safety'), { recursive: true });
  fs.writeFileSync(path.join(tempRoot, 'src/userscript/entry.js'), '/* fixture bootstrap */');
  fs.writeFileSync(path.join(tempRoot, 'scripts/build-userscript.js'), '/* fixture assembler */');
  fs.writeFileSync(path.join(tempRoot, 'runtime/safety/production_runtime_controls_r459.js'), '/* fixture kill switch */');
  const readyShape = {
    schema: 'veyra.current_engine_manifest.v1',
    plan: { id: 'VEYRA-OPERATING-PLAN-07', state: 'locked_execution_baseline' },
    product: { deploymentSurface: 'browser_userscript', releaseActivationAuthorized: true },
    completion: { state: 'complete' },
    currentClientCapture: {
      workflow: '.github/workflows/phase1-readonly-client-capture.yml',
      status: 'capture completed',
      receipt: {
        schema: 'veyra.phase1.readonly_capture.v3',
        repositoryCommit: 'a'.repeat(40),
        workflowRunId: '47995253329',
        artifactId: 16139241414,
        authentication: { succeeded: true },
        pages: [
          { kind: 'pvp_lobby', reached: true, httpSuccess: true, finalPageKind: 'pvp_lobby', redirectedToSignIn: false },
          { kind: 'battle_page', reached: true, httpSuccess: true, finalPageKind: 'battle_page', redirectedToSignIn: false }
        ],
        scriptAssetCount: 4,
        stateResponseCount: 3,
        securitySummary: {
          allOtherWritesBlocked: true,
          signInPostAllowedAtMostOnce: true,
          battlePageRequested: true
        }
      }
    },
    release: {
      productionSubmissionEnabled: true,
      productionActivationEnabled: true,
      releaseRequiresExactPackageValidation: true,
      ownerReleaseAuthorizationRequired: true
    }
  };
  assert.deepEqual(collectPlan07ReleaseBlockers(readyShape, { root: tempRoot }), []);
  assert.equal(isVerifiedCurrentClientCapture(readyShape.currentClientCapture), true,
    'a verified capture requires the approved workflow, v3 receipt identity, successful lobby/battle pages, scripts/state and read-only policy');
  assert.equal(isVerifiedCurrentClientCapture({
    ...readyShape.currentClientCapture,
    workflow: '.github/workflows/unreviewed-capture.yml'
  }), false, 'a matching receipt shape from an unapproved workflow is not current-client capture proof');

  // Free-text status is never evidence of a completed capture, even when it
  // sounds positive. Blocked and partial statuses must remain release blockers.
  const unverifiedStatuses = [
    { status: 'CAPTCHA challenge required', expected: 'currentClientSourceBlocked' },
    { status: 'redirected to sign-in', expected: 'currentClientSourceBlocked' },
    { status: 'capture incomplete', expected: 'currentClientSourceBlocked' },
    { status: 'approved current client capture completed', expected: 'currentClientSourceUnverified' },
    { status: 'verified', expected: 'currentClientSourceUnverified' },
    { status: 'some upstream response observed', expected: 'currentClientSourceUnverified' },
    { status: '', expected: 'currentClientSourceUnverified' }
  ];
  for (const entry of unverifiedStatuses) {
    const statusOnlyManifest = { ...readyShape, currentClientCapture: { status: entry.status } };
    const codes = collectPlan07ReleaseBlockers(statusOnlyManifest, { root: tempRoot }).map(row => row.code);
    assert.ok(codes.includes(entry.expected),
      `free-text capture status ${JSON.stringify(entry.status)} must not authorize a release`);
  }

  // A completed workflow/artifact is not sufficient: the underlying
  // receipt must show authenticated lobby and battle source plus safe,
  // nonempty script and state observations under the read-only policy.
  const incompleteReceipts = [
    receipt => ({ ...receipt, schema: 'unknown-schema' }),
    receipt => ({ ...receipt, repositoryCommit: 'not-a-commit' }),
    receipt => ({ ...receipt, workflowRunId: 'not-a-run-id' }),
    receipt => ({ ...receipt, artifactId: 0 }),
    receipt => ({ ...receipt, authentication: { succeeded: false } }),
    receipt => ({ ...receipt, pages: receipt.pages.filter(page => page.kind !== 'battle_page') }),
    receipt => ({ ...receipt, scriptAssetCount: 0 }),
    receipt => ({ ...receipt, stateResponseCount: 0 }),
    receipt => ({ ...receipt, securitySummary: { ...receipt.securitySummary, allOtherWritesBlocked: false } }),
    receipt => ({ ...receipt, securitySummary: { ...receipt.securitySummary, signInPostAllowedAtMostOnce: false } }),
    receipt => ({ ...receipt, securitySummary: { ...receipt.securitySummary, battlePageRequested: false } })
  ];
  for (const mutateReceipt of incompleteReceipts) {
    const capture = {
      ...readyShape.currentClientCapture,
      receipt: mutateReceipt(readyShape.currentClientCapture.receipt)
    };
    assert.equal(isVerifiedCurrentClientCapture(capture), false);
    const codes = collectPlan07ReleaseBlockers({
      ...readyShape, currentClientCapture: capture
    }, { root: tempRoot }).map(row => row.code);
    assert.ok(codes.includes('currentClientSourceUnverified'));
  }

  const approvedAlternative = {
    status: 'same-origin source remains inaccessible',
    alternativeSource: {
      approved: true,
      source: 'owner-provided current-client source snapshot',
      provenance: 'owner approval record and source receipt'
    }
  };
  assert.equal(isApprovedAlternativeCaptureSource(approvedAlternative), true);
  assert.deepEqual(collectPlan07ReleaseBlockers({
    ...readyShape, currentClientCapture: approvedAlternative
  }, { root: tempRoot }), [],
  'a provenance-backed, explicitly approved alternative source may satisfy the source-evidence gate');

  const unprovenAlternative = {
    status: 'sign-in blocked',
    alternativeSource: { approved: true, source: 'alternative source' }
  };
  assert.equal(isApprovedAlternativeCaptureSource(unprovenAlternative), false);
  const alternativeCodes = collectPlan07ReleaseBlockers({
    ...readyShape, currentClientCapture: unprovenAlternative
  }, { root: tempRoot }).map(row => row.code);
  assert.ok(alternativeCodes.includes('currentClientSourceBlocked'),
    'an approval flag without source provenance must not clear the capture blocker');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

const userscriptArtifact = path.join(repositoryRoot, 'dist/veyra-player-userscript-r508.js');
assert.equal(fs.existsSync(userscriptArtifact), false,
  'the release guard contract must not create or enable a userscript artifact');

console.log('Plan 07 userscript release guard contract passed; stale Plan 06 qualification is ignored and production remains locked');
