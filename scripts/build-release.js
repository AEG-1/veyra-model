'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const CURRENT_ENGINE_MANIFEST = 'work/CURRENT_ENGINE.json';
const EXPECTED_PLAN_ID = 'VEYRA-OPERATING-PLAN-07';
const EXPECTED_ENGINE_SCHEMA = 'veyra.current_engine_manifest.v1';
const USER_SCRIPT_BOOTSTRAP = 'src/userscript/entry.js';
const USER_SCRIPT_ASSEMBLER = 'scripts/build-userscript.js';
const KILL_SWITCH_MODULE = 'runtime/safety/production_runtime_controls.js';
const APPROVED_CAPTURE_WORKFLOW = '.github/workflows/phase1-readonly-client-capture.yml';
const APPROVED_CAPTURE_COLLECTOR = 'scripts/phase1/readonly-game-client-capture.mjs';
const OWNER_APPROVED_MANUAL_RECEIPT_PATH = 'docs/evidence/current-client/manual-devtools-2026-12-08.json';
const OWNER_APPROVED_MANUAL_RECEIPT_URL = 'https://github.com/AEG-1/veyra-model/blob/main/docs/evidence/current-client/manual-devtools-2026-12-08.json';
const VERIFIED_CAPTURE_SCHEMA = 'veyra.phase1.readonly_capture.v3';
const VERIFIED_CAPTURE_SCOPE = 'plan07_read_only_authenticated_capture_single_signin_post';
const VERIFIED_CAPTURE_ORIGIN = 'https://demonicscans.org';
const APPROVED_OWNER_LOGIN = 'AEG-1';
const RETAINED_DATA_FIELDS = Object.freeze([
  'pageHtml', 'inlineScriptBodies', 'responseBodies', 'cookies',
  'authorizationHeaders', 'csrfValues', 'requestBodies', 'rawHar',
  'screenshots', 'sourceExcerpts', 'externalAssetPaths',
  'accountOrMatchIdentifiers'
]);

function isRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function positiveSafeInteger(value) {
  const number = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(number) && number > 0;
}

function isSha256(value) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value);
}

function isIsoTimestamp(value) {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/.test(value)
    && Number.isFinite(Date.parse(value));
}

function hasSafeRetainedDataFlags(retainedData) {
  return isRecord(retainedData)
    && Object.keys(retainedData).length === RETAINED_DATA_FIELDS.length
    && RETAINED_DATA_FIELDS.every(key => retainedData[key] === false);
}

function hasSuccessfulCapturePages(evidence) {
  if (!Array.isArray(evidence?.pages) || evidence.pages.length !== 2) return false;
  return ['pvp_lobby', 'battle_page'].every(kind => {
    const matching = evidence.pages.filter(page => isRecord(page) && page.kind === kind);
    return matching.length === 1
      && matching[0].reached === true
      && matching[0].httpSuccess === true
      && matching[0].finalPageKind === kind
      && matching[0].redirectedToSignIn === false;
  });
}

function hasExternalScriptFingerprints(evidence) {
  if (!Array.isArray(evidence?.scripts) || evidence.scripts.length === 0) return false;
  return evidence.scripts.some(script => isRecord(script)
    && positiveSafeInteger(script.index)
    && positiveSafeInteger(script.bytes)
    && script.contentType === 'javascript'
    && isSha256(script.sha256)
    && isRecord(script.signals)
    && Object.keys(script.signals).length > 0
    && Object.values(script.signals).every(value => typeof value === 'boolean'));
}

function hasSanitizedStateShapes(evidence) {
  if (!Array.isArray(evidence?.stateResponses) || evidence.stateResponses.length === 0) return false;
  return evidence.stateResponses.some(response => isRecord(response)
    && response.method === 'GET'
    && Number.isInteger(response.status) && response.status >= 200 && response.status < 300
    && response.contentType === 'json'
    && response.parseableJson === true
    && Array.isArray(response.shape)
    && response.shape.length > 0
    && response.shape.every(path => typeof path === 'string' && path.length > 0)
    && response.shape.some(path => /(?:^|[.$])(?:match|me|turn|teams|new_logs|last_log_id)(?:[.:[\]]|$)/i.test(path)));
}

const READ_ONLY_SECURITY_COUNTERS = Object.freeze([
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
]);

function hasSanitizedBlockedRequestSummary(evidence, summary) {
  if (!Array.isArray(evidence?.blockedNonReadRequests)) return false;
  let summarizedCount = 0;
  for (const row of evidence.blockedNonReadRequests) {
    if (!isRecord(row)
        || typeof row.request !== 'string'
        || !/^[A-Z]+ [a-z0-9_]+$/.test(row.request)
        || !Number.isSafeInteger(row.count)
        || row.count <= 0) return false;
    summarizedCount += row.count;
    if (!Number.isSafeInteger(summarizedCount)) return false;
  }
  return summarizedCount === summary?.blockedRequestCount;
}

function hasApprovedPreAuthLobbyProbe(probe) {
  if (!isRecord(probe)) return false;
  const status = probe.httpStatus;
  const httpSuccess = Number.isInteger(status) && status >= 200 && status < 300;
  const anonymousDenied = status === 401 || status === 403;
  if (!httpSuccess && !anonymousDenied) return false;
  return probe.attempted === true
    && probe.inspectionCompleted === true
    && probe.navigationCompleted === true
    && probe.requestedPageKind === 'pvp_lobby'
    && probe.httpStatusClass === (httpSuccess ? '2xx' : '4xx')
    && probe.httpSuccess === httpSuccess
    && probe.finalPageKind === (httpSuccess ? 'pvp_lobby' : 'other')
    && probe.contentTypeCategory === 'html'
    && probe.redirectPresent === false
    && probe.redirectTargetCategory === null
    && probe.redirectTargetSameOrigin === null
    && probe.redirectTargetSecure === null
    && probe.redirectedToSignIn === false
    && probe.continueToAuthentication === true;
}

function hasApprovedReadOnlySecuritySummary(summary, evidence) {
  return isRecord(summary)
    && READ_ONLY_SECURITY_COUNTERS.every(field =>
      Number.isSafeInteger(summary[field]) && summary[field] >= 0)
    && summary.requestsObserved > 0
    && summary.preAuthLobbyGets > 0
    && summary.signInPostsAllowed === 1
    && summary.signInPostAllowedAtMostOnce === true
    && summary.signInPostConsumed === true
    && summary.otherWriteMethodsAllowed === 0
    && summary.allOtherWritesBlocked === true
    && summary.pageNonHttpTransportApisDisabled === true
    && summary.battlePageRequested === true
    && hasSanitizedBlockedRequestSummary(evidence, summary);
}

function hasEquivalentReadOnlyCaptureEvidence(evidence) {
  return isRecord(evidence)
    && evidence.authorizationScope === VERIFIED_CAPTURE_SCOPE
    && evidence.origin === VERIFIED_CAPTURE_ORIGIN
    && evidence.battlePageRequested === true
    && isRecord(evidence.authentication)
    && evidence.authentication.attempted === true
    && evidence.authentication.succeeded === true
    && hasSuccessfulCapturePages(evidence)
    && hasExternalScriptFingerprints(evidence)
    && hasSanitizedStateShapes(evidence)
    && hasApprovedPreAuthLobbyProbe(evidence.preAuthLobbyProbe)
    && hasApprovedReadOnlySecuritySummary(evidence.securitySummary, evidence)
    && hasSafeRetainedDataFlags(evidence.retainedData);
}

function isVerifiedCurrentClientCapture(capture) {
  const receipt = capture?.receipt;
  if (!isRecord(capture) || !isRecord(receipt)) return false;
  return capture.status === 'verified'
    && capture.workflow === APPROVED_CAPTURE_WORKFLOW
    && capture.collector === APPROVED_CAPTURE_COLLECTOR
    && capture.workflowRef === 'refs/heads/main'
    && ['push', 'workflow_dispatch'].includes(capture.workflowEvent)
    && capture.workflowConclusion === 'success'
    && positiveSafeInteger(capture.workflowRunId)
    && String(capture.workflowRunId) === String(receipt.workflowRunId)
    && positiveSafeInteger(capture.receiptArtifactId)
    && capture.receiptArtifactName === 'veyra-phase1-readonly-capture'
    && isSha256(capture.receiptSha256)
    && typeof capture.sourceCommit === 'string'
    && /^[0-9a-f]{40}$/i.test(capture.sourceCommit)
    && capture.sourceCommit === receipt.repositoryCommit
    && capture.workflowRunUrl === 'https://github.com/AEG-1/veyra-model/actions/runs/' + capture.workflowRunId
    && capture.sourceCommitUrl === 'https://github.com/AEG-1/veyra-model/commit/' + capture.sourceCommit
    && capture.authorizationScope === VERIFIED_CAPTURE_SCOPE
    && capture.authorizationScope === receipt.authorizationScope
    && capture.origin === VERIFIED_CAPTURE_ORIGIN
    && receipt.schema === VERIFIED_CAPTURE_SCHEMA
    && isIsoTimestamp(receipt.generatedAt)
    && receipt.battlePageRequested === true
    && hasEquivalentReadOnlyCaptureEvidence(receipt);
}

function hasApprovedManualDevToolsEvidence(evidence) {
  if (!isRecord(evidence)
      || evidence.schema !== 'veyra.phase1.devtools_sanitized_capture.v1'
      || evidence.generatedAt !== '2026-12-08T18:37:41.284Z'
      || evidence.origin !== VERIFIED_CAPTURE_ORIGIN
      || evidence.authorizationScope !== 'manual_logged_in_browser_devtools_get_only'
      || evidence.matchContextFoundInMemory !== true
      || !hasSafeRetainedDataFlags(evidence.retainedData)) return false;

  if (!Array.isArray(evidence.pages) || evidence.pages.length !== 2) return false;
  for (const kind of ['pvp_lobby', 'battle_page']) {
    const rows = evidence.pages.filter(page => isRecord(page) && page.kind === kind);
    if (rows.length !== 1) return false;
    const page = rows[0];
    if (page.reached !== true || page.httpStatus !== 200 || page.httpSuccess !== true
        || page.finalPageKind !== kind || page.redirectedToSignIn !== false
        || !isRecord(page.domCounts)
        || !['forms', 'scripts', 'buttons', 'inputs'].every(key =>
          Number.isSafeInteger(page.domCounts[key]) && page.domCounts[key] >= 0)) return false;
  }

  const battleSignals = evidence.inlineScriptSignals?.battle_page;
  if (!isRecord(battleSignals)
      || !['stateEndpoint', 'actionEndpoint', 'logCursor', 'turnUserIdentity',
        'teamControlPermission', 'currentActorSkills', 'costDescriptor'].every(key =>
        battleSignals[key] === true)
      || battleSignals.partyLeaderFlag !== false) return false;

  if (!hasExternalScriptFingerprints(evidence)
      || !Array.isArray(evidence.stateResponses)
      || evidence.stateResponses.length !== 1) return false;
  const response = evidence.stateResponses[0];
  const requiredShape = [
    '$.me.user_id:number',
    '$.me.skills:array',
    '$.me.skills[].id:string',
    '$.me.skills[].name:string',
    '$.me.skills[].type:string',
    '$.me.skills[].cost:number',
    '$.me.skills[].target:string',
    '$.me.skills[].resource_cost:number',
    '$.turn.user_id:number',
    '$.teams.*.*.*.effects:array',
    '$.new_logs:array'
  ];
  return isRecord(response)
    && response.method === 'GET'
    && response.status === 200
    && response.contentType === 'json'
    && response.parseableJson === true
    && Array.isArray(response.shape)
    && requiredShape.every(path => response.shape.includes(path));
}

function hasImmutableManualReceiptFile(identity, evidence, root) {
  if (identity.path !== OWNER_APPROVED_MANUAL_RECEIPT_PATH
      || identity.reference !== OWNER_APPROVED_MANUAL_RECEIPT_URL) return false;
  const filename = path.resolve(root, OWNER_APPROVED_MANUAL_RECEIPT_PATH);
  const expectedPath = path.resolve(root, 'docs/evidence/current-client/manual-devtools-2026-12-08.json');
  if (filename !== expectedPath) return false;
  try {
    const bytes = fs.readFileSync(filename);
    const actualSha256 = createHash('sha256').update(bytes).digest('hex');
    if (actualSha256 !== identity.sha256) return false;
    const committed = JSON.parse(bytes.toString('utf8'));
    const evidenceReceipt = { ...evidence };
    delete evidenceReceipt.sourceReference;
    delete evidenceReceipt.sourceVersion;
    delete evidenceReceipt.sourceSha256;
    return JSON.stringify(committed) === JSON.stringify(evidenceReceipt);
  } catch {
    return false;
  }
}

function isApprovedAlternativeCaptureSource(capture, { root = ROOT } = {}) {
  if (!isRecord(capture) || capture.status !== 'verified_alternative') return false;
  const alternative = capture.alternativeSource;
  const approval = alternative?.ownerApproval;
  const identity = alternative?.sourceIdentity;
  const evidence = alternative?.evidence;
  if (!isRecord(alternative) || !isRecord(approval) || !isRecord(identity) || !isRecord(evidence)) return false;
  let approvalUrl;
  let sourceUrl;
  try {
    approvalUrl = new URL(approval.approvalReference);
    sourceUrl = new URL(identity.reference);
  } catch {
    return false;
  }
  const durableOwnerReference = approvalUrl.protocol === 'https:'
    && approvalUrl.hostname === 'github.com'
    && approvalUrl.username === '' && approvalUrl.password === ''
    && approvalUrl.search === ''
    && /^\/AEG-1\/veyra-model\/(?:issues|pull)\/\d+$/.test(approvalUrl.pathname)
    && /^#(?:issuecomment|pullrequestreview)-\d+$/.test(approvalUrl.hash);
  const immutableSourceIdentity = sourceUrl.protocol === 'https:'
    && sourceUrl.username === '' && sourceUrl.password === ''
    && sourceUrl.search === '' && sourceUrl.hash === ''
    && typeof identity.version === 'string' && identity.version.trim() !== ''
    && isSha256(identity.sha256);
  const approvalValid = approval.approved === true
    && approval.approverLogin === APPROVED_OWNER_LOGIN
    && durableOwnerReference
    && isIsoTimestamp(approval.approvedAt)
    && immutableSourceIdentity;
  if (!approvalValid
      || evidence.sourceReference !== identity.reference
      || evidence.sourceVersion !== identity.version
      || evidence.sourceSha256 !== identity.sha256) return false;

  if (evidence.schema === 'veyra.phase1.readonly_capture.equivalent.v1') {
    return hasEquivalentReadOnlyCaptureEvidence(evidence);
  }
  if (evidence.schema === 'veyra.phase1.devtools_sanitized_capture.v1') {
    return isIsoTimestamp(identity.version)
      && hasApprovedManualDevToolsEvidence(evidence)
      && hasImmutableManualReceiptFile(identity, evidence, root);
  }
  return false;
}

function readCurrentEngineManifest(root = ROOT) {
  const filename = path.join(root, CURRENT_ENGINE_MANIFEST);
  return JSON.parse(fs.readFileSync(filename, 'utf8'));
}

/**
 * Evaluate release blockers using only the governing Plan 07 execution
 * manifest and maintained source paths. The legacy Plan 06 qualification file
 * is intentionally not consulted: it is historical and cannot authorize a
 * current userscript build.
 */
function isFinalModelAcceptance(value) {
  if (!isRecord(value)
      || value.decision !== 'ACCEPTED'
      || typeof value.decidedBy !== 'string'
      || value.decidedBy.toLowerCase() !== APPROVED_OWNER_LOGIN.toLowerCase()
      || !isSha256(value.modelIdentitySha256)
      || !isSha256(value.qualificationDossierSha256)
      || !isSha256(value.releasePackageIdentitySha256)
      || !isIsoTimestamp(value.decidedAt)) return false;
  let evidence;
  try {
    evidence = new URL(value.evidenceUrl);
  } catch {
    return false;
  }
  return evidence.protocol === 'https:'
    && evidence.hostname === 'github.com'
    && evidence.username === '' && evidence.password === ''
    && evidence.search === ''
    && evidence.pathname === '/AEG-1/veyra-model/issues/492'
    && /^#issuecomment-\d+$/.test(evidence.hash);
}

function collectPlan07ReleaseBlockers(manifest, { root = ROOT, existsSync = fs.existsSync } = {}) {
  const blockers = [];
  const add = (code, detail) => blockers.push({ code, detail });
  const exists = relativePath => existsSync(path.join(root, relativePath));

  if (!manifest || manifest.schema !== EXPECTED_ENGINE_SCHEMA) {
    add('plan07ManifestInvalid', 'work/CURRENT_ENGINE.json is missing or does not use the current Engine manifest schema');
    return blockers;
  }
  if (manifest.plan?.id !== EXPECTED_PLAN_ID || manifest.plan?.state !== 'locked_execution_baseline') {
    add('governingPlanMismatch', 'the current Engine manifest does not identify locked Plan 07 as its authority');
  }
  if (manifest.completion?.state !== 'complete') {
    const state = manifest.completion?.state ?? 'unknown';
    add('plan07AcceptanceIncomplete', `Plan 07 final acceptance is not complete (state: ${state})`);
  }
  if (manifest.product?.deploymentSurface !== 'browser_userscript') {
    add('userscriptProductContractMissing', 'the Plan 07 manifest does not identify the browser userscript deployment surface');
  }
  if (manifest.release?.finalModelAcceptanceRequired !== true) {
    add('finalModelAcceptanceContractMissing', 'the release manifest must require one exact final model decision');
  }
  if (!isFinalModelAcceptance(manifest.product?.modelAcceptance)) {
    add('finalModelAcceptanceMissing',
      'the owner has not ACCEPTED this exact qualified model/package; RETURN FOR MORE TRAINING leaves release blocked');
  }

  const capture = manifest.currentClientCapture;
  const captureStatus = typeof capture?.status === 'string' ? capture.status : '';
  if (!isVerifiedCurrentClientCapture(capture) && !isApprovedAlternativeCaptureSource(capture, { root })) {
    // Status text is diagnostic only. The approved collector writes a v3
    // receipt even when the sign-in GET stops with 403 and no source is read.
    if (/403|blocked|captcha|redirect|denied|forbidden|incomplete/i.test(captureStatus)) {
      add('currentClientSourceBlocked',
        'current-client source capture is blocked/incomplete; no verified authenticated pages, scripts and state shapes or approved equivalent are recorded');
    } else {
      add('currentClientSourceUnverified',
        'no receipt with complete Plan 07 page/script/state-shape, source, scope, read-only and privacy provenance is recorded');
    }
  }

  if (!exists(USER_SCRIPT_BOOTSTRAP)) {
    add('userscriptBootstrapMissing', `the maintained userscript entrypoint is missing (${USER_SCRIPT_BOOTSTRAP})`);
  }
  if (!exists(USER_SCRIPT_ASSEMBLER)) {
    add('userscriptAssemblerMissing', `the installable userscript assembler is missing (${USER_SCRIPT_ASSEMBLER})`);
  }
  if (!exists(KILL_SWITCH_MODULE)) {
    add('killSwitchImplementationMissing', `the maintained release kill-switch module is missing (${KILL_SWITCH_MODULE})`);
  }
  if (manifest.release?.releaseRequiresExactPackageValidation !== true) {
    add('exactPackageValidationRequirementMissing', 'the Plan 07 manifest does not require exact package validation');
  }

  return blockers;
}

function main({ root = ROOT, stderr = process.stderr } = {}) {
  let manifest;
  try {
    manifest = readCurrentEngineManifest(root);
  } catch (error) {
    stderr.write('Production userscript build blocked by Plan 07: currentEngineManifestUnavailable\n');
    stderr.write(`Could not read ${CURRENT_ENGINE_MANIFEST}: ${String(error.message || error)}\n`);
    stderr.write('No release artifact was written. The legacy Plan 06 qualification file is not authoritative.\n');
    return 2;
  }

  const blockers = collectPlan07ReleaseBlockers(manifest, { root });
  if (blockers.length) {
    stderr.write('Production userscript build blocked by Plan 07:\n');
    for (const blocker of blockers) stderr.write(`- ${blocker.code}: ${blocker.detail}\n`);
    stderr.write('No release artifact was written. build:decision remains a browser-portable research library, not an installable userscript.\n');
    return 2;
  }

  // The single final model-acceptance decision is recorded against the exact
  // qualified model/package. The deterministic package verifier still runs independently.
  stderr.write('Plan 07 preconditions are recorded, but the exact userscript package assembler and release-candidate validation are not implemented. No release artifact was written.\n');
  return 3;
}

if (require.main === module) process.exitCode = main();

module.exports = Object.freeze({
  EXPECTED_PLAN_ID,
  CURRENT_ENGINE_MANIFEST,
  USER_SCRIPT_BOOTSTRAP,
  USER_SCRIPT_ASSEMBLER,
  APPROVED_CAPTURE_WORKFLOW,
  APPROVED_CAPTURE_COLLECTOR,
  VERIFIED_CAPTURE_SCHEMA,
  VERIFIED_CAPTURE_SCOPE,
  isVerifiedCurrentClientCapture,
  isFinalModelAcceptance,
  isApprovedAlternativeCaptureSource,
  hasEquivalentReadOnlyCaptureEvidence,
  hasApprovedManualDevToolsEvidence,
  readCurrentEngineManifest,
  collectPlan07ReleaseBlockers,
  main
});
