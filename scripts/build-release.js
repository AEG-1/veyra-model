'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const CURRENT_ENGINE_MANIFEST = 'work/CURRENT_ENGINE.json';
const EXPECTED_PLAN_ID = 'VEYRA-OPERATING-PLAN-07';
const EXPECTED_ENGINE_SCHEMA = 'veyra.current_engine_manifest.v1';
const USER_SCRIPT_BOOTSTRAP = 'src/userscript/entry.js';
const USER_SCRIPT_ASSEMBLER = 'scripts/build-userscript.js';
const KILL_SWITCH_MODULE = 'runtime/safety/production_runtime_controls_r459.js';

const CURRENT_CLIENT_CAPTURE_WORKFLOW = '.github/workflows/phase1-readonly-client-capture.yml';
const CURRENT_CLIENT_CAPTURE_COLLECTOR = 'scripts/phase1/readonly-game-client-capture.mjs';
const CURRENT_CLIENT_CAPTURE_REPORT_SCHEMA = 'veyra.phase1.readonly_capture.v3';
const CURRENT_CLIENT_CAPTURE_ORIGIN = 'https://demonicscans.org';
const CURRENT_CLIENT_CAPTURE_SCOPE = 'plan07_read_only_authenticated_capture_single_signin_post';
const SHA256_PATTERN = /^[0-9a-f]{64}$/i;
const COMMIT_SHA_PATTERN = /^[0-9a-f]{40}$/i;
const OWNER_APPROVAL_REFERENCE_PATTERN =
  /^https:\/\/github\.com\/AEG-1\/veyra-model\/(?:issues|pull)\/[1-9][0-9]*(?:#(?:issuecomment|pullrequestreview)-[1-9][0-9]*)?$/;

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isCanonicalIsoTimestamp(value) {
  if (typeof value !== 'string') return false;
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString() === value;
}

function isHttpsUrlWithoutCredentials(value) {
  if (!isNonEmptyString(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.username === '' && url.password === '';
  } catch {
    return false;
  }
}

/**
 * A free-text status is never evidence. A successful capture must be tied to
 * the reviewed main-branch workflow/collector and a hash-pinned sanitized
 * receipt that proves both required pages, external script fingerprints,
 * state response shapes, and the capture's read-only/privacy controls.
 */
function hasVerifiedCurrentClientCaptureReceipt(capture) {
  if (!capture || typeof capture !== 'object' || Array.isArray(capture)
      || capture.status !== 'verified'
      || capture.workflow !== CURRENT_CLIENT_CAPTURE_WORKFLOW
      || capture.collector !== CURRENT_CLIENT_CAPTURE_COLLECTOR) {
    return false;
  }

  const receipt = capture.receipt;
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) return false;
  const expectedWorkflowRunUrl =
    'https://github.com/AEG-1/veyra-model/actions/runs/' + receipt.workflowRunId;
  if (receipt.schema !== CURRENT_CLIENT_CAPTURE_REPORT_SCHEMA
      || !isCanonicalIsoTimestamp(receipt.generatedAt)
      || !COMMIT_SHA_PATTERN.test(receipt.repositoryCommit || '')
      || receipt.ref !== 'refs/heads/main'
      || receipt.origin !== CURRENT_CLIENT_CAPTURE_ORIGIN
      || receipt.authorizationScope !== CURRENT_CLIENT_CAPTURE_SCOPE
      || receipt.workflowRunConclusion !== 'success'
      || receipt.authenticationSucceeded !== true
      || !Number.isSafeInteger(receipt.workflowRunId) || receipt.workflowRunId < 1
      || receipt.workflowRunUrl !== expectedWorkflowRunUrl
      || receipt.workflowPath !== CURRENT_CLIENT_CAPTURE_WORKFLOW
      || receipt.collectorPath !== CURRENT_CLIENT_CAPTURE_COLLECTOR
      || receipt.artifactName !== 'veyra-phase1-readonly-capture'
      || !Number.isSafeInteger(receipt.artifactId) || receipt.artifactId < 1
      || !SHA256_PATTERN.test(receipt.reportSha256 || '')) {
    return false;
  }

  const pages = Array.isArray(receipt.pages) ? receipt.pages : [];
  for (const kind of ['pvp_lobby', 'battle_page']) {
    const page = pages.find(candidate => candidate && candidate.kind === kind);
    if (!page || page.reached !== true || page.httpSuccess !== true
        || page.finalPageKind !== kind || page.redirectedToSignIn !== false) {
      return false;
    }
  }

  if (!Number.isSafeInteger(receipt.scriptFingerprintCount) || receipt.scriptFingerprintCount < 1
      || !Number.isSafeInteger(receipt.stateResponseShapeCount) || receipt.stateResponseShapeCount < 1) {
    return false;
  }

  const security = receipt.securitySummary;
  if (!security || typeof security !== 'object' || Array.isArray(security)
      || security.signInPostsAllowed !== 1
      || security.signInPostAllowedAtMostOnce !== true
      || security.signInPostConsumed !== true
      || security.otherWriteMethodsAllowed !== 0
      || security.allOtherWritesBlocked !== true
      || security.pageNonHttpTransportApisDisabled !== true) {
    return false;
  }

  const retainedData = receipt.retainedData;
  const fieldsThatMustNotBeRetained = [
    'pageHtml', 'inlineScriptBodies', 'responseBodies', 'cookies',
    'authorizationHeaders', 'csrfValues', 'requestBodies', 'rawHar',
    'screenshots', 'sourceExcerpts', 'externalAssetPaths', 'accountOrMatchIdentifiers'
  ];
  return Boolean(retainedData && typeof retainedData === 'object' && !Array.isArray(retainedData)
    && fieldsThatMustNotBeRetained.every(key => retainedData[key] === false));
}

/**
 * An alternate source is equivalent only when the owner approval is traceable
 * and the immutable source identity/version and all current-client coverage
 * dimensions are documented. approved:true alone is deliberately insufficient.
 */
function hasApprovedAlternativeSourceProvenance(alternativeSource) {
  if (!alternativeSource || typeof alternativeSource !== 'object' || Array.isArray(alternativeSource)
      || alternativeSource.approved !== true
      || !isNonEmptyString(alternativeSource.description)) {
    return false;
  }
  const approval = alternativeSource.approval;
  const source = alternativeSource.source;
  const coverage = source?.coverage;
  if (!approval || typeof approval !== 'object' || Array.isArray(approval)
      || approval.approvedBy !== 'AEG-1'
      || !OWNER_APPROVAL_REFERENCE_PATTERN.test(approval.reference || '')
      || !isCanonicalIsoTimestamp(approval.approvedAt)) {
    return false;
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)
      || !isNonEmptyString(source.kind)
      || !isNonEmptyString(source.name)
      || !isNonEmptyString(source.version)
      || !isHttpsUrlWithoutCredentials(source.url)
      || !SHA256_PATTERN.test(source.sha256 || '')
      || !isCanonicalIsoTimestamp(source.capturedAt)
      || !coverage || typeof coverage !== 'object' || Array.isArray(coverage)
      || coverage.lobbyPage !== true
      || coverage.battlePage !== true
      || coverage.externalScripts !== true
      || coverage.stateApiShapes !== true) {
    return false;
  }
  return true;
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
    const next = typeof manifest.completion?.nextMilestone === 'string'
      ? `; next milestone: ${manifest.completion.nextMilestone}` : '';
    add('plan07AcceptanceIncomplete', `Plan 07 final acceptance is not complete (state: ${state})${next}`);
  }
  if (manifest.product?.deploymentSurface !== 'browser_userscript') {
    add('userscriptProductContractMissing', 'the Plan 07 manifest does not identify the browser userscript deployment surface');
  }
  if (manifest.product?.releaseActivationAuthorized !== true
      || manifest.release?.productionActivationEnabled !== true) {
    add('ownerActivationAuthorizationMissing', 'production activation is not explicitly authorized in the Plan 07 manifest');
  }
  if (manifest.release?.productionSubmissionEnabled !== true) {
    add('productionSubmissionDisabled', 'production action submission remains disabled');
  }

  const capture = manifest.currentClientCapture;
  const captureStatus = typeof capture?.status === 'string' ? capture.status.trim() : '';
  const captureVerified = hasVerifiedCurrentClientCaptureReceipt(capture);
  const alternativeSourceApproved = hasApprovedAlternativeSourceProvenance(capture?.alternativeSource);
  if (!captureVerified && !alternativeSourceApproved) {
    if (/\b403\b/.test(captureStatus)) {
      add('currentClientSourceBlocked', 'the reviewed same-origin sign-in GET returned HTTP 403; no current page scripts or state responses were captured');
    } else {
      add('currentClientSourceUnverified', 'the current-client status is not backed by a verified receipt tied to the reviewed workflow, collector source and read-only evidence');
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

  // Readiness alone never activates production. The final package assembler
  // and release-candidate validation are deliberately separate deliverables.
  stderr.write('Plan 07 preconditions are recorded, but the exact userscript package assembler and release-candidate validation are not implemented. No release artifact was written.\n');
  return 3;
}

if (require.main === module) process.exitCode = main();

module.exports = Object.freeze({
  EXPECTED_PLAN_ID,
  CURRENT_ENGINE_MANIFEST,
  USER_SCRIPT_BOOTSTRAP,
  USER_SCRIPT_ASSEMBLER,
  readCurrentEngineManifest,
  hasVerifiedCurrentClientCaptureReceipt,
  hasApprovedAlternativeSourceProvenance,
  collectPlan07ReleaseBlockers,
  main
});
