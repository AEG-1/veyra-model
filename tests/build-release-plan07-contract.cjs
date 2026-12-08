'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  collectPlan07ReleaseBlockers,
  readCurrentEngineManifest,
  main
} = require('../scripts/build-release.js');

const repositoryRoot = path.resolve(__dirname, '..');

function buildVerifiedCaptureFixture() {
  return {
    workflow: '.github/workflows/phase1-readonly-client-capture.yml',
    collector: 'scripts/phase1/readonly-game-client-capture.mjs',
    status: 'verified',
    receipt: {
      schema: 'veyra.phase1.readonly_capture.v3',
      generatedAt: '2026-12-08T12:00:00.000Z',
      repositoryCommit: 'a'.repeat(40),
      ref: 'refs/heads/main',
      origin: 'https://demonicscans.org',
      authorizationScope: 'plan07_read_only_authenticated_capture_single_signin_post',
      workflowRunConclusion: 'success',
      authenticationSucceeded: true,
      workflowRunId: 48000000001,
      workflowRunUrl: 'https://github.com/AEG-1/veyra-model/actions/runs/48000000001',
      workflowPath: '.github/workflows/phase1-readonly-client-capture.yml',
      collectorPath: 'scripts/phase1/readonly-game-client-capture.mjs',
      artifactName: 'veyra-phase1-readonly-capture',
      artifactId: 16000000001,
      reportSha256: 'b'.repeat(64),
      pages: [
        { kind: 'pvp_lobby', reached: true, httpSuccess: true, finalPageKind: 'pvp_lobby', redirectedToSignIn: false },
        { kind: 'battle_page', reached: true, httpSuccess: true, finalPageKind: 'battle_page', redirectedToSignIn: false }
      ],
      scriptFingerprintCount: 2,
      stateResponseShapeCount: 1,
      securitySummary: {
        signInPostsAllowed: 1,
        signInPostAllowedAtMostOnce: true,
        signInPostConsumed: true,
        otherWriteMethodsAllowed: 0,
        allOtherWritesBlocked: true,
        pageNonHttpTransportApisDisabled: true
      },
      retainedData: {
        pageHtml: false,
        inlineScriptBodies: false,
        responseBodies: false,
        cookies: false,
        authorizationHeaders: false,
        csrfValues: false,
        requestBodies: false,
        rawHar: false,
        screenshots: false,
        sourceExcerpts: false,
        externalAssetPaths: false,
        accountOrMatchIdentifiers: false
      }
    }
  };
}

function buildApprovedAlternativeSourceFixture() {
  return {
    approved: true,
    description: 'Synthetic owner-approved equivalent source fixture for contract tests',
    approval: {
      approvedBy: 'AEG-1',
      reference: 'https://github.com/AEG-1/veyra-model/issues/347#issuecomment-123456',
      approvedAt: '2026-12-08T12:00:00.000Z'
    },
    source: {
      kind: 'versioned_source_archive',
      name: 'Synthetic client source fixture',
      version: 'fixture-2026-12-08',
      url: 'https://source.example/veyra-client.js',
      sha256: 'c'.repeat(64),
      capturedAt: '2026-12-08T12:00:00.000Z',
      coverage: {
        lobbyPage: true,
        battlePage: true,
        externalScripts: true,
        stateApiShapes: true
      }
    }
  };
}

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
    currentClientCapture: buildVerifiedCaptureFixture(),
    release: {
      productionSubmissionEnabled: true,
      productionActivationEnabled: true,
      releaseRequiresExactPackageValidation: true,
      ownerReleaseAuthorizationRequired: true
    }
  };
  // Nonempty status text is not capture evidence. CAPTCHA, redirects,
  // generic success language and even status:'verified' without a bound receipt
  // must retain the blocker.
  for (const status of [
    'CAPTCHA',
    'redirected',
    'capture incomplete',
    'approved current client capture completed',
    'verified'
  ]) {
    const codes = collectPlan07ReleaseBlockers({
      ...readyShape,
      currentClientCapture: {
        workflow: '.github/workflows/phase1-readonly-client-capture.yml',
        collector: 'scripts/phase1/readonly-game-client-capture.mjs',
        status
      }
    }, { root: tempRoot }).map(row => row.code);
    assert.ok(codes.includes('currentClientSourceUnverified'),
      'free-text status "' + status + '" without a verified receipt must not clear the source blocker');
  }

  const malformedVerified = buildVerifiedCaptureFixture();
  malformedVerified.receipt.workflowRunUrl = 'https://github.com/AEG-1/veyra-model/actions/runs/1';
  const malformedCodes = collectPlan07ReleaseBlockers({
    ...readyShape, currentClientCapture: malformedVerified
  }, { root: tempRoot }).map(row => row.code);
  assert.ok(malformedCodes.includes('currentClientSourceUnverified'),
    'a verified label with a mismatched workflow URL must fail closed');

  const malformedPrivacyReceipt = buildVerifiedCaptureFixture();
  malformedPrivacyReceipt.receipt.retainedData.cookies = true;
  const privacyCodes = collectPlan07ReleaseBlockers({
    ...readyShape, currentClientCapture: malformedPrivacyReceipt
  }, { root: tempRoot }).map(row => row.code);
  assert.ok(privacyCodes.includes('currentClientSourceUnverified'),
    'a receipt that records retained sensitive material must fail closed');

  const unprovenAlternative = {
    ...buildVerifiedCaptureFixture(),
    status: 'same-origin GET returned HTTP 403',
    receipt: undefined,
    alternativeSource: { approved: true }
  };
  const unprovenAlternativeCodes = collectPlan07ReleaseBlockers({
    ...readyShape, currentClientCapture: unprovenAlternative
  }, { root: tempRoot }).map(row => row.code);
  assert.ok(unprovenAlternativeCodes.includes('currentClientSourceBlocked'),
    'approved:true without owner approval and immutable source provenance cannot clear the 403 blocker');

  const approvedAlternative = {
    ...buildVerifiedCaptureFixture(),
    status: 'same-origin GET returned HTTP 403',
    receipt: undefined,
    alternativeSource: buildApprovedAlternativeSourceFixture()
  };
  assert.deepEqual(collectPlan07ReleaseBlockers({
    ...readyShape, currentClientCapture: approvedAlternative
  }, { root: tempRoot }), [],
  'an explicit owner approval with versioned immutable source identity and full coverage can satisfy the source-evidence check');

  const malformedAlternative = buildApprovedAlternativeSourceFixture();
  malformedAlternative.source.sha256 = 'not-a-hash';
  const malformedAlternativeCodes = collectPlan07ReleaseBlockers({
    ...readyShape,
    currentClientCapture: {
      status: 'same-origin GET returned HTTP 403',
      alternativeSource: malformedAlternative
    }
  }, { root: tempRoot }).map(row => row.code);
  assert.ok(malformedAlternativeCodes.includes('currentClientSourceBlocked'),
    'an approved alternate source without a valid source hash cannot clear the 403 blocker');

  assert.deepEqual(collectPlan07ReleaseBlockers(readyShape, { root: tempRoot }), [],
    'a complete main-branch capture receipt with source, artifact, page, state, script and privacy provenance satisfies only the capture-evidence gate');
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

const userscriptArtifact = path.join(repositoryRoot, 'dist/veyra-player-userscript-r508.js');
assert.equal(fs.existsSync(userscriptArtifact), false,
  'the release guard contract must not create or enable a userscript artifact');

console.log('Plan 07 userscript release guard contract passed; stale Plan 06 qualification is ignored and production remains locked');
