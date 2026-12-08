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
  return {
    schema: 'veyra.phase1.devtools_sanitized_capture.v1',
    generatedAt: '2026-12-08T18:37:41.284Z',
    origin: 'https://demonicscans.org',
    authorizationScope: 'manual_logged_in_browser_devtools_get_only',
    matchContextFoundInMemory: true,
    pages: [
      { kind: 'pvp_lobby', reached: true, httpStatus: 200, httpSuccess: true,
        finalPageKind: 'pvp_lobby', redirectedToSignIn: false },
      { kind: 'battle_page', reached: true, httpStatus: 200, httpSuccess: true,
        finalPageKind: 'battle_page', redirectedToSignIn: false }
    ],
    inlineScriptSignals: {
      pvp_lobby: {
        stateEndpoint: false, actionEndpoint: false, logCursor: false,
        turnUserIdentity: false, partyLeaderFlag: false, teamControlPermission: false,
        currentActorSkills: false, costDescriptor: true, webSocketApi: false,
        webTransportApi: false, webRtcApi: false, eventSourceApi: false, sendBeaconApi: false
      },
      battle_page: {
        stateEndpoint: true, actionEndpoint: true, logCursor: true,
        turnUserIdentity: true, partyLeaderFlag: false, teamControlPermission: true,
        currentActorSkills: true, costDescriptor: true, webSocketApi: false,
        webTransportApi: false, webRtcApi: false, eventSourceApi: false, sendBeaconApi: false
      }
    },
    scripts: [{
      index: 1, contentType: 'javascript', bytes: 2819,
      sha256: '2549ee5fc8e3143025cd77fd042efc02b5e5ffd3f5d62007114dad175b5ab9d1',
      signals: {
        stateEndpoint: false, actionEndpoint: false, logCursor: false,
        turnUserIdentity: false, partyLeaderFlag: false, teamControlPermission: false,
        currentActorSkills: false, costDescriptor: false, webSocketApi: false,
        webTransportApi: false, webRtcApi: false, eventSourceApi: false, sendBeaconApi: false
      }
    }],
    stateResponses: [{
      method: 'GET', status: 200, contentType: 'json', parseableJson: true,
      shape: [
        '$.me.user_id:number', '$.me.alive:boolean', '$.me.skills:array',
        '$.me.skills[].id:string', '$.me.skills[].name:string',
        '$.me.skills[].type:string', '$.me.skills[].cost:number',
        '$.me.skills[].cost:class=explicit_zero', '$.me.skills[].cost:class=nonzero_number',
        '$.me.skills[].target:string', '$.me.skills[].resource_cost:number',
        '$.me.skills[].resource_cost:class=explicit_zero',
        '$.me.skills[].resource_cost:class=nonzero_number',
        '$.turn.user_id:number', '$.turn.side:string',
        '$.teams.*.*.*.effects:array', '$.new_logs:array'
      ]
    }],
    retainedData: { ...retainedDataFalse }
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
  'ownerActivationAuthorizationMissing',
  'productionSubmissionDisabled',
  'currentClientSourceBlocked'
]) {
  assert.ok(actualCodes.includes(expected), `current Plan 07 state must report ${expected}`);
}

// Source/bootstrap blockers must track real maintained paths, not a frozen
// snapshot: the parallel shadow-only bootstrap can land independently.
for (const [relativePath, blockerCode] of [
  ['src/userscript/entry.js', 'userscriptBootstrapMissing'],
  ['scripts/build-userscript.js', 'userscriptAssemblerMissing'],
  ['runtime/safety/production_runtime_controls_r459.js', 'killSwitchImplementationMissing']
]) {
  const pathIsMissing = !fs.existsSync(path.join(repositoryRoot, relativePath));
  assert.equal(actualCodes.includes(blockerCode), pathIsMissing,
    `${blockerCode} must reflect whether ${relativePath} actually exists`);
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
if (!fs.existsSync(path.join(repositoryRoot, 'src/userscript/entry.js'))) {
  assert.match(output.join(''), /userscriptBootstrapMissing/);
}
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
    currentClientCapture: verifiedCurrentClientCapture(),
    release: {
      productionSubmissionEnabled: true,
      productionActivationEnabled: true,
      releaseRequiresExactPackageValidation: true,
      ownerReleaseAuthorizationRequired: true
    }
  };
  assert.equal(isVerifiedCurrentClientCapture(readyShape.currentClientCapture), true);
  assert.deepEqual(collectPlan07ReleaseBlockers(readyShape, { root: tempRoot }), [],
    'only complete receipt evidence from the approved main workflow clears the current-client blocker');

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

  // The owner-supplied logged-in DevTools observation is supplemental
  // current-page shape evidence only. It is deliberately GET-only and lacks
  // the validated sign-in/pre-auth/security/approval/source-identity proof
  // required for an equivalent capture source.
  const manualDevToolsObservation = manualLoggedInDevToolsObservation();
  assert.equal(hasEquivalentReadOnlyCaptureEvidence(manualDevToolsObservation), false,
    'manual GET-only shape evidence is not equivalent to the approved authenticated capture');
  assert.equal(Object.hasOwn(manualDevToolsObservation, 'authentication'), false);
  assert.equal(Object.hasOwn(manualDevToolsObservation, 'preAuthLobbyProbe'), false);
  assert.equal(Object.hasOwn(manualDevToolsObservation, 'securitySummary'), false);
  const manualCaptureAlternative = {
    status: 'verified_alternative',
    alternativeSource: { evidence: manualDevToolsObservation }
  };
  assert.equal(isApprovedAlternativeCaptureSource(manualCaptureAlternative), false,
    'a manual GET-only observation cannot become an approved alternative by status label');
  expectCaptureBlocked({ ...readyShape, currentClientCapture: manualCaptureAlternative });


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
