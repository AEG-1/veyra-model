'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  APPROVED_CAPTURE_WORKFLOW,
  APPROVED_CAPTURE_COLLECTOR,
  VERIFIED_CAPTURE_SCHEMA,
  VERIFIED_CAPTURE_SCOPE,
  collectPlan07ReleaseBlockers,
  isVerifiedCurrentClientCapture,
  isApprovedAlternativeCaptureSource,
  hasEquivalentReadOnlyCaptureEvidence,
  readCurrentEngineManifest,
  main
} = require('../scripts/build-release.js');

const repositoryRoot = path.resolve(__dirname, '..');
const liveManifest = JSON.parse(fs.readFileSync(path.join(repositoryRoot, 'work/CURRENT_ENGINE.json'), 'utf8'));
assert.equal(Object.hasOwn(liveManifest.completion || {}, 'nextMilestone'), false,
  'live work priority belongs only in issue #492, not the machine provenance manifest');
const registeredModules = JSON.parse(fs.readFileSync(
  path.join(repositoryRoot, liveManifest.engine.moduleRegistry), 'utf8'
));
assert.equal(liveManifest.engine.registeredModules, registeredModules.modules.length,
  'the live Engine manifest must reflect the current source registry count');
const distChecksums = new Map(fs.readFileSync(
  path.join(repositoryRoot, 'build/SHA256SUMS_DIST.txt'), 'utf8'
).trim().split(/\r?\n/).map(line => {
  const match = /^([a-f0-9]{64})  (dist\/[^ ]+)$/.exec(line);
  assert.ok(match, 'generated-output checksum rows must use the canonical format');
  return [match[2], match[1]];
}));
for (const output of Object.values(liveManifest.engine.outputs || {})) {
  assert.equal(distChecksums.get(output.path), output.sha256,
    output.path + ' hash in the current Engine manifest must match the build checksum inventory');
  assert.equal(fs.statSync(path.join(repositoryRoot, output.path)).size, output.bytes,
    output.path + ' byte count in the current Engine manifest must match the generated output');
}

const retainedDataFalse = Object.freeze({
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
});

function captureEvidence() {
  return {
    authorizationScope: VERIFIED_CAPTURE_SCOPE,
    origin: 'https://demonicscans.org',
    battlePageRequested: true,
    preAuthLobbyProbe: {
      attempted: true,
      inspectionCompleted: true,
      navigationCompleted: true,
      requestedPageKind: 'pvp_lobby',
      httpStatus: 403,
      httpStatusClass: '4xx',
      contentTypeCategory: 'html',
      redirectPresent: false,
      redirectTargetCategory: null,
      redirectTargetSameOrigin: null,
      redirectTargetSecure: null,
      httpSuccess: false,
      finalPageKind: 'other',
      redirectedToSignIn: false,
      continueToAuthentication: true
    },
    authentication: { attempted: true, succeeded: true },
    pages: [
      { kind: 'pvp_lobby', reached: true, httpSuccess: true, finalPageKind: 'pvp_lobby', redirectedToSignIn: false },
      { kind: 'battle_page', reached: true, httpSuccess: true, finalPageKind: 'battle_page', redirectedToSignIn: false }
    ],
    scripts: [{
      index: 1,
      contentType: 'javascript',
      bytes: 1024,
      sha256: 'b'.repeat(64),
      signals: { stateEndpoint: true, actionEndpoint: true, logCursor: false }
    }],
    stateResponses: [{
      method: 'GET',
      status: 200,
      contentType: 'json',
      parseableJson: true,
      shape: ['$:object', 'match:object', 'me:object', 'turn:object', 'teams:object', 'new_logs:array']
    }],
    blockedNonReadRequests: [],
    securitySummary: {
      requestsObserved: 4,
      preAuthLobbyGets: 1,
      preAuthSignInRequestsBlocked: 0,
      preAuthSignInRedirectsBlocked: 0,
      preAuthNonLobbyNavigationsBlocked: 0,
      signInPostsAllowed: 1,
      signInPostAllowedAtMostOnce: true,
      signInPostConsumed: true,
      otherWriteMethodsAllowed: 0,
      allOtherWritesBlocked: true,
      policyDeniedRequests: 0,
      crossOriginRequestsDenied: 0,
      crossOriginRedirectsDenied: 0,
      webSocketConnectionsBlocked: 0,
      pageNonHttpTransportApisDisabled: true,
      mutationOrUnknownEndpointRequestsDenied: 0,
      redirectsInspected: 0,
      redirectsDenied: 0,
      blockedRequestCount: 0,
      battlePageRequested: true
    },
    retainedData: { ...retainedDataFalse }
  };
}

function verifiedCurrentClientCapture(overrides = {}) {
  const repositoryCommit = 'a'.repeat(40);
  const workflowRunId = '48000000001';
  const receipt = {
    schema: VERIFIED_CAPTURE_SCHEMA,
    generatedAt: '2026-12-08T15:00:00.000Z',
    repositoryCommit,
    workflowRunId,
    ...captureEvidence()
  };
  return {
    status: 'verified',
    workflow: APPROVED_CAPTURE_WORKFLOW,
    collector: APPROVED_CAPTURE_COLLECTOR,
    workflowRef: 'refs/heads/main',
    workflowEvent: 'workflow_dispatch',
    workflowConclusion: 'success',
    workflowRunId,
    sourceCommit: repositoryCommit,
    authorizationScope: VERIFIED_CAPTURE_SCOPE,
    origin: 'https://demonicscans.org',
    receiptArtifactId: 16190000001,
    receiptArtifactName: 'veyra-phase1-readonly-capture',
    receiptSha256: 'e'.repeat(64),
    workflowRunUrl: 'https://github.com/AEG-1/veyra-model/actions/runs/' + workflowRunId,
    sourceCommitUrl: 'https://github.com/AEG-1/veyra-model/commit/' + repositoryCommit,
    receipt,
    ...overrides
  };
}

function verifiedAlternativeCapture(overrides = {}) {
  const sourceIdentity = {
    reference: 'https://github.com/AEG-1/veyra-model/releases/download/source-2.9.28/owner-source.zip',
    version: '2.9.28',
    sha256: 'c'.repeat(64)
  };
  const evidence = {
    schema: 'veyra.phase1.readonly_capture.equivalent.v1',
    ...captureEvidence(),
    sourceReference: sourceIdentity.reference,
    sourceVersion: sourceIdentity.version,
    sourceSha256: sourceIdentity.sha256
  };
  return {
    status: 'verified_alternative',
    alternativeSource: {
      ownerApproval: {
        approved: true,
        approverLogin: 'AEG-1',
        approvalReference: 'https://github.com/AEG-1/veyra-model/issues/347#issuecomment-7521063211',
        approvedAt: '2026-12-08T15:00:00.000Z'
      },
      sourceIdentity,
      evidence
    },
    ...overrides
  };
}

// Sanitized fixture based only on AEG-1's manual, logged-in, GET-only shape
// observation in issue #329. It contains no response values, identifiers,
// page source or request/session material.
function manualLoggedInDevToolsObservation() {
  return JSON.parse(fs.readFileSync(path.join(
    repositoryRoot, 'docs/evidence/current-client/manual-devtools-2026-12-08.json'
  ), 'utf8'));
}

function verifiedManualDevToolsAlternative(approvalReference = 'https://github.com/AEG-1/veyra-model/pull/503#issuecomment-7574598486') {
  const sourceIdentity = {
    reference: 'https://github.com/AEG-1/veyra-model/blob/main/docs/evidence/current-client/manual-devtools-2026-12-08.json',
    path: 'docs/evidence/current-client/manual-devtools-2026-12-08.json',
    version: '2026-12-08T18:37:41.284Z',
    sha256: '5092060c26ed362aba617894bd3528b1aba3aebcd83c28d5b6b5e3b547b5fc0a'
  };
  const evidence = {
    ...manualLoggedInDevToolsObservation(),
    sourceReference: sourceIdentity.reference,
    sourceVersion: sourceIdentity.version,
    sourceSha256: sourceIdentity.sha256
  };
  return {
    status: 'verified_alternative',
    alternativeSource: {
      ownerApproval: {
        approved: true,
        approverLogin: 'AEG-1',
        approvalReference,
        approvedAt: '2026-12-10T04:04:00.000Z'
      },
      sourceIdentity,
      evidence
    }
  };
}

function expectCaptureBlocked(manifest, code = 'currentClientSourceUnverified') {
  const codes = collectPlan07ReleaseBlockers(manifest, { root: tempRoot }).map(row => row.code);
  assert.ok(codes.includes(code), 'capture provenance should retain ' + code);
}
const currentManifest = readCurrentEngineManifest(repositoryRoot);
const actualBlockers = collectPlan07ReleaseBlockers(currentManifest, { root: repositoryRoot });
const actualCodes = actualBlockers.map(row => row.code);

for (const expected of [
  'plan07AcceptanceIncomplete',
  'finalModelAcceptanceMissing'
]) {
  assert.ok(actualCodes.includes(expected), `current Plan 07 state must report ${expected}`);
}
assert.equal(actualCodes.includes('currentClientSourceBlocked'), false,
  'the exact owner-approved manual receipt now satisfies the current-client source evidence requirement');
assert.equal(actualCodes.includes('currentClientSourceUnverified'), false,
  'the exact owner-approved manual receipt must not remain an unverified source blocker');

// Source/bootstrap blockers must track real maintained paths, not a frozen
// snapshot: the parallel shadow-only bootstrap can land independently.
for (const [relativePath, blockerCode] of [
  ['src/userscript/entry.js', 'userscriptBootstrapMissing'],
  ['scripts/build-userscript.js', 'userscriptAssemblerMissing'],
  ['runtime/safety/production_runtime_controls.js', 'killSwitchImplementationMissing']
]) {
  const pathIsMissing = !fs.existsSync(path.join(repositoryRoot, relativePath));
  assert.equal(actualCodes.includes(blockerCode), pathIsMissing,
    `${blockerCode} must reflect whether ${relativePath} actually exists`);
}

// A legacy Plan 06 manifest is not an input to the Plan 07 release decision.
// The temporary fixture below deliberately gives it optimistic/authorized
// values and proves those values cannot clear current Plan 07 blockers.
const output = [];
assert.equal(main({
  root: repositoryRoot,
  stderr: { write(value) { output.push(String(value)); } }
}), 2);
assert.match(output.join(''), /blocked by Plan 07/);
assert.match(output.join(''), /finalModelAcceptanceMissing/);
if (!fs.existsSync(path.join(repositoryRoot, 'src/userscript/entry.js'))) {
  assert.match(output.join(''), /userscriptBootstrapMissing/);
}
assert.match(output.join(''), /No release artifact was written/);

// Prove the readiness evaluator is driven by the Plan 07 manifest and actual
// entry/assembler paths, not the stale qualification file.
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-plan07-release-'));
try {
  const manualReceiptPath = 'docs/evidence/current-client/manual-devtools-2026-12-08.json';
  fs.mkdirSync(path.dirname(path.join(tempRoot, manualReceiptPath)), { recursive: true });
  fs.copyFileSync(
    path.join(repositoryRoot, manualReceiptPath),
    path.join(tempRoot, manualReceiptPath)
  );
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
    product: { deploymentSurface: 'browser_userscript', releaseActivationAuthorized: true },
    completion: { state: 'in_progress' },
    currentClientCapture: { status: 'same-origin sign-in GET returned HTTP 403' },
    release: {
      productionSubmissionEnabled: true,
      productionActivationEnabled: true,
      releaseRequiresExactPackageValidation: true,
      ownerReleaseAuthorizationRequired: true,
      finalModelAcceptanceRequired: true
    }
  }));
  const staleCannotAuthorize = collectPlan07ReleaseBlockers(
    readCurrentEngineManifest(tempRoot), { root: tempRoot }
  ).map(row => row.code);
  assert.ok(staleCannotAuthorize.includes('plan07AcceptanceIncomplete'));
  assert.ok(staleCannotAuthorize.includes('finalModelAcceptanceMissing'),
    'legacy activation/submission flags cannot replace the final exact-model decision');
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
  fs.writeFileSync(path.join(tempRoot, 'runtime/safety/production_runtime_controls.js'), '/* fixture kill switch */');
  const readyShape = {
    schema: 'veyra.current_engine_manifest.v1',
    plan: { id: 'VEYRA-OPERATING-PLAN-07', state: 'locked_execution_baseline' },
    product: {
      deploymentSurface: 'browser_userscript',
      modelAcceptance: {
        decision: 'ACCEPTED',
        decidedBy: 'AEG-1',
        modelIdentitySha256: 'a'.repeat(64),
        qualificationDossierSha256: 'b'.repeat(64),
        releasePackageIdentitySha256: 'c'.repeat(64),
        evidenceUrl: 'https://github.com/AEG-1/veyra-model/issues/492#issuecomment-12345',
        decidedAt: '2026-12-16T00:00:00Z'
      }
    },
    completion: { state: 'complete' },
    currentClientCapture: verifiedCurrentClientCapture(),
    release: {
      finalModelAcceptanceRequired: true,
      releaseRequiresExactPackageValidation: true,
      killSwitchRequired: true,
      rollbackArtifactRequired: true
    }
  };
  assert.equal(isVerifiedCurrentClientCapture(readyShape.currentClientCapture), true);
  assert.equal(isFinalModelAcceptance(readyShape.product.modelAcceptance), true);
  assert.deepEqual(collectPlan07ReleaseBlockers(readyShape, { root: tempRoot }), [],
    'one exact final model ACCEPT decision, complete evidence and machine safety contracts clear the release blocker');
  for (const mutate of [
    value => ({ ...value, decision: 'PENDING' }),
    value => ({ ...value, decidedBy: 'someone-else' }),
    value => ({ ...value, modelIdentitySha256: 'bad' }),
    value => ({ ...value, qualificationDossierSha256: null }),
    value => ({ ...value, releasePackageIdentitySha256: 'bad' }),
    value => ({ ...value, evidenceUrl: 'https://example.com/accept' }),
    value => ({ ...value, decidedAt: 'not-a-date' })
  ]) {
    assert.equal(isFinalModelAcceptance(mutate(readyShape.product.modelAcceptance)), false,
      'an incomplete or mismatched final decision must not release the model');
  }

  // The real failed 403/no-form collector receipt still has a v3 schema, run
  // identity, artifact and privacy-safe defaults; no positive source evidence
  // means it must remain blocked.
  const failed403Receipt = {
    ...captureEvidence(),
    schema: VERIFIED_CAPTURE_SCHEMA,
    generatedAt: '2026-12-08T15:00:00.000Z',
    repositoryCommit: 'a'.repeat(40),
    workflowRunId: '48000000002',
    authentication: { attempted: false, succeeded: false },
    pages: [],
    scripts: [],
    stateResponses: [],
    securitySummary: {
      signInPostsAllowed: 0,
      signInPostAllowedAtMostOnce: true,
      signInPostConsumed: false,
      otherWriteMethodsAllowed: 0,
      allOtherWritesBlocked: true,
      crossOriginRequestsDenied: 0,
      crossOriginRedirectsDenied: 0,
      pageNonHttpTransportApisDisabled: true,
      battlePageRequested: true
    }
  };
  const failed403 = verifiedCurrentClientCapture({
    workflowRunId: failed403Receipt.workflowRunId,
    receipt: failed403Receipt
  });
  assert.equal(isVerifiedCurrentClientCapture(failed403), false);
  expectCaptureBlocked({ ...readyShape, currentClientCapture: { ...failed403, status: 'sign-in HTTP 403' } },
    'currentClientSourceBlocked');

  // Free-text status is never source proof, even when it sounds positive.
  for (const status of [
    'CAPTCHA challenge required',
    'redirected to sign-in',
    'capture incomplete',
    'approved current client capture completed',
    'verified',
    'some upstream response observed',
    ''
  ]) {
    const expected = /403|blocked|captcha|redirect|denied|forbidden|incomplete/i.test(status)
      ? 'currentClientSourceBlocked' : 'currentClientSourceUnverified';
    expectCaptureBlocked({ ...readyShape, currentClientCapture: { status } }, expected);
  }

  // Workflow, source commit, scope, event, ref and artifact identities are all
  // part of the verified-current-client assertion.
  const malformedCurrentCaptures = [
    { workflow: '.github/workflows/unreviewed.yml' },
    { workflowRef: 'refs/heads/feature' },
    { workflowEvent: 'pull_request' },
    { workflowConclusion: 'failure' },
    { sourceCommit: 'not-a-commit' },
    { authorizationScope: 'unknown-scope' },
    { origin: 'https://other.example' },
    { collector: 'scripts/unreviewed-capture.mjs' },
    { receiptArtifactId: 0 },
    { receiptArtifactName: 'other-artifact' },
    { receiptSha256: 'not-a-hash' },
    { workflowRunUrl: 'https://github.com/AEG-1/veyra-model/actions/runs/1' },
    { sourceCommitUrl: 'https://github.com/AEG-1/veyra-model/commit/not-the-capture-commit' },
    { workflowRunId: '48000000099' }
  ];
  for (const overrides of malformedCurrentCaptures) {
    const capture = verifiedCurrentClientCapture(overrides);
    assert.equal(isVerifiedCurrentClientCapture(capture), false);
    expectCaptureBlocked({ ...readyShape, currentClientCapture: capture });
  }

  // Anonymous lobby 401/403 is a permitted pre-auth diagnostic when the
  // exact request is inspected and the collector records continuation. It is
  // not itself authenticated source evidence and does not waive later gates.
  const anonymous401 = verifiedCurrentClientCapture({
    receipt: {
      ...verifiedCurrentClientCapture().receipt,
      preAuthLobbyProbe: {
        ...captureEvidence().preAuthLobbyProbe,
        httpStatus: 401
      }
    }
  });
  assert.equal(isVerifiedCurrentClientCapture(anonymous401), true);

  // Positive source structure must be complete: authenticated pages, real
  // script fingerprint, parseable state shape, restrictive transport and
  // every retained-data prohibition.
  const invalidEvidenceMutations = [
    evidence => ({ ...evidence, authentication: { attempted: true, succeeded: false } }),
    evidence => ({ ...evidence, pages: evidence.pages.slice(0, 1) }),
    evidence => ({ ...evidence, pages: evidence.pages.map(page => page.kind === 'battle_page'
      ? { ...page, reached: false } : page) }),
    evidence => ({ ...evidence, scripts: [] }),
    evidence => ({ ...evidence, scripts: [{ ...evidence.scripts[0], sha256: 'bad' }] }),
    evidence => ({ ...evidence, stateResponses: [] }),
    evidence => ({ ...evidence, stateResponses: [{ ...evidence.stateResponses[0], parseableJson: false }] }),
    evidence => ({ ...evidence, stateResponses: [{ ...evidence.stateResponses[0], shape: [] }] }),
    evidence => ({ ...evidence, securitySummary: { ...evidence.securitySummary, allOtherWritesBlocked: false } }),
    evidence => ({ ...evidence, securitySummary: { ...evidence.securitySummary, otherWriteMethodsAllowed: 1 } }),
    evidence => ({ ...evidence, securitySummary: { ...evidence.securitySummary, signInPostsAllowed: 2 } }),
    evidence => ({ ...evidence, securitySummary: { ...evidence.securitySummary, pageNonHttpTransportApisDisabled: false } }),
    evidence => ({ ...evidence, preAuthLobbyProbe: undefined }),
    evidence => ({ ...evidence, preAuthLobbyProbe: { ...evidence.preAuthLobbyProbe, attempted: false } }),
    evidence => ({ ...evidence, preAuthLobbyProbe: { ...evidence.preAuthLobbyProbe, inspectionCompleted: false } }),
    evidence => ({ ...evidence, preAuthLobbyProbe: { ...evidence.preAuthLobbyProbe, requestedPageKind: 'battle_page' } }),
    evidence => ({ ...evidence, preAuthLobbyProbe: { ...evidence.preAuthLobbyProbe, navigationCompleted: false } }),
    evidence => ({ ...evidence, preAuthLobbyProbe: { ...evidence.preAuthLobbyProbe, contentTypeCategory: 'unknown' } }),
    evidence => ({ ...evidence, preAuthLobbyProbe: { ...evidence.preAuthLobbyProbe, redirectPresent: true } }),
    evidence => ({ ...evidence, preAuthLobbyProbe: { ...evidence.preAuthLobbyProbe, redirectedToSignIn: true } }),
    evidence => ({ ...evidence, preAuthLobbyProbe: { ...evidence.preAuthLobbyProbe, continueToAuthentication: false } }),
    evidence => ({ ...evidence, preAuthLobbyProbe: { ...evidence.preAuthLobbyProbe, httpStatus: 200, httpStatusClass: '2xx', httpSuccess: false } }),
    evidence => ({ ...evidence, preAuthLobbyProbe: { ...evidence.preAuthLobbyProbe, httpStatus: 403, httpStatusClass: '4xx', httpSuccess: true } }),
    ...[
      'requestsObserved',
      'preAuthLobbyGets',
      'preAuthSignInRequestsBlocked',
      'preAuthSignInRedirectsBlocked',
      'preAuthNonLobbyNavigationsBlocked',
      'otherWriteMethodsAllowed',
      'policyDeniedRequests',
      'crossOriginRequestsDenied',
      'crossOriginRedirectsDenied',
      'webSocketConnectionsBlocked',
      'mutationOrUnknownEndpointRequestsDenied',
      'redirectsInspected',
      'redirectsDenied',
      'blockedRequestCount'
    ].map(field => evidence => {
      const securitySummary = { ...evidence.securitySummary };
      delete securitySummary[field];
      return { ...evidence, securitySummary };
    }),
    evidence => ({ ...evidence, securitySummary: { ...evidence.securitySummary, webSocketConnectionsBlocked: '0' } }),
    evidence => ({ ...evidence, securitySummary: { ...evidence.securitySummary, mutationOrUnknownEndpointRequestsDenied: -1 } }),
    evidence => ({ ...evidence, securitySummary: { ...evidence.securitySummary, redirectsDenied: 0.5 } }),
    evidence => ({ ...evidence, securitySummary: { ...evidence.securitySummary, requestsObserved: 0 } }),
    evidence => ({ ...evidence, securitySummary: { ...evidence.securitySummary, preAuthLobbyGets: 0 } }),
    evidence => ({ ...evidence, blockedNonReadRequests: undefined }),
    evidence => ({ ...evidence, blockedNonReadRequests: [{ request: 'POST /pvp_battle_action.php', count: 1 }] }),
    evidence => ({ ...evidence, blockedNonReadRequests: [{ request: 'POST non_read_method', count: 1 }] }),
    evidence => ({ ...evidence, securitySummary: { ...evidence.securitySummary, blockedRequestCount: 1 } }),
    evidence => ({ ...evidence, retainedData: { ...evidence.retainedData, cookies: true } }),
    evidence => ({ ...evidence, retainedData: { pageHtml: false } })
  ];
  for (const mutateEvidence of invalidEvidenceMutations) {
    const originalReceipt = verifiedCurrentClientCapture().receipt;
    const capture = verifiedCurrentClientCapture({
      receipt: {
        ...originalReceipt,
        ...mutateEvidence(captureEvidence())
      }
    });
    assert.equal(isVerifiedCurrentClientCapture(capture), false);
    expectCaptureBlocked({ ...readyShape, currentClientCapture: capture });
  }

  // An alternative source must have explicit owner-approval provenance and an
  // immutable source identity, plus equivalent privacy-safe source evidence.
  const approvedAlternative = verifiedAlternativeCapture();
  assert.equal(isApprovedAlternativeCaptureSource(approvedAlternative), true);
  assert.deepEqual(collectPlan07ReleaseBlockers({
    ...readyShape, currentClientCapture: approvedAlternative
  }, { root: tempRoot }), []);

  // The owner-approved manual GET-only receipt is accepted only for the
  // bounded page/script/state-shape evidence it actually records. It remains
  // explicitly non-equivalent to authenticated POST/CSRF/server-acceptance proof.
  const manualDevToolsObservation = manualLoggedInDevToolsObservation();
  assert.equal(hasEquivalentReadOnlyCaptureEvidence(manualDevToolsObservation), false,
    'manual GET-only shape evidence is not equivalent to the live authenticated capture');
  assert.equal(Object.hasOwn(manualDevToolsObservation, 'authentication'), false);
  assert.equal(Object.hasOwn(manualDevToolsObservation, 'preAuthLobbyProbe'), false);
  assert.equal(Object.hasOwn(manualDevToolsObservation, 'securitySummary'), false);
  assert.equal(manualDevToolsObservation.stateResponses[0].method, 'GET');
  assert.equal(manualDevToolsObservation.inlineScriptSignals.battle_page.actionEndpoint, true,
    'static action endpoint signal is not an action request/response trace');
  assert.equal(manualDevToolsObservation.inlineScriptSignals.battle_page.partyLeaderFlag, false,
    'party-leader semantics remain unobserved');

  const manualCaptureAlternative = verifiedManualDevToolsAlternative();
  assert.equal(isApprovedAlternativeCaptureSource(manualCaptureAlternative, { root: tempRoot }), true,
    'owner-approved, digest-bound manual receipt should satisfy the current-client source evidence branch');
  assert.deepEqual(collectPlan07ReleaseBlockers({
    ...readyShape, currentClientCapture: manualCaptureAlternative
  }, { root: tempRoot }), [],
  'the exact versioned owner-approved receipt clears only the current-client evidence blocker');

  const invalidManualAlternatives = [
    source => ({ ...source, sourceIdentity: { ...source.sourceIdentity, sha256: 'd'.repeat(64) } }),
    source => ({ ...source, ownerApproval: { ...source.ownerApproval, approvalReference: 'https://github.com/AEG-1/veyra-model/pull/503' } }),
    source => ({ ...source, evidence: { ...source.evidence, inlineScriptSignals: { ...source.evidence.inlineScriptSignals, battle_page: { ...source.evidence.inlineScriptSignals.battle_page, actionEndpoint: false } } } })
  ];
  for (const mutate of invalidManualAlternatives) {
    const changed = verifiedManualDevToolsAlternative();
    const invalid = { ...changed, alternativeSource: mutate(changed.alternativeSource) };
    assert.equal(isApprovedAlternativeCaptureSource(invalid, { root: tempRoot }), false,
      'manual alternative evidence must fail closed when provenance or required observed fields change');
  }

  const invalidAlternativeMutations = [
    source => ({ ...source, ownerApproval: { ...source.ownerApproval, approved: false } }),
    source => ({ ...source, ownerApproval: { ...source.ownerApproval, approverLogin: 'someone-else' } }),
    source => ({ ...source, ownerApproval: { ...source.ownerApproval, approvalReference: 'https://example.com/approval' } }),
    source => ({ ...source, ownerApproval: { ...source.ownerApproval, approvalReference: 'https://github.com/AEG-1/veyra-model/issues/347' } }),
    source => ({ ...source, ownerApproval: { ...source.ownerApproval, approvedAt: 'not-a-date' } }),
    source => ({ ...source, sourceIdentity: { ...source.sourceIdentity, reference: 'http://example.com/source' } }),
    source => ({ ...source, sourceIdentity: { ...source.sourceIdentity, version: '' } }),
    source => ({ ...source, sourceIdentity: { ...source.sourceIdentity, sha256: 'bad' } }),
    source => ({ ...source, evidence: { ...source.evidence, sourceSha256: 'd'.repeat(64) } }),
    source => ({ ...source, evidence: { ...source.evidence, scripts: [] } }),
    source => ({ ...source, evidence: { ...source.evidence, stateResponses: [] } }),
    source => ({ ...source, evidence: { ...source.evidence, retainedData: { ...source.evidence.retainedData, csrfValues: true } } })
  ];
  for (const mutateSource of invalidAlternativeMutations) {
    const source = verifiedAlternativeCapture().alternativeSource;
    const capture = {
      status: 'verified_alternative',
      alternativeSource: mutateSource(source)
    };
    assert.equal(isApprovedAlternativeCaptureSource(capture), false);
    expectCaptureBlocked({ ...readyShape, currentClientCapture: capture });
  }

  // An approval flag and free-text claims cannot substitute for an owner
  // approval reference or immutable source evidence.
  expectCaptureBlocked({
    ...readyShape,
    currentClientCapture: {
      status: 'verified_alternative',
      alternativeSource: { approved: true, source: 'owner-approved', provenance: 'receipt exists' }
    }
  });
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

const userscriptArtifact = path.join(repositoryRoot, 'dist/veyra-player-userscript-r508.js');
assert.equal(fs.existsSync(userscriptArtifact), false,
  'the release guard contract must not create or enable a userscript artifact');

console.log('Plan 07 userscript release guard contract passed; stale Plan 06 qualification is ignored and production remains locked');
