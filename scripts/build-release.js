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
const VERIFIED_CAPTURE_RECEIPT_SCHEMA = 'veyra.phase1.readonly_capture.v3';
const APPROVED_CAPTURE_WORKFLOW = '.github/workflows/phase1-readonly-client-capture.yml';

function positiveSafeInteger(value) {
  const number = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\\d+$/.test(value) ? Number(value) : NaN;
  return Number.isSafeInteger(number) && number > 0;
}

function isVerifiedCurrentClientCapture(capture) {
  if (!capture || typeof capture !== 'object' || Array.isArray(capture)) return false;
  const receipt = capture.receipt;
  if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt)) return false;
  const pages = Array.isArray(receipt.pages) ? receipt.pages : [];
  const pageSucceeded = kind => pages.some(page => page && typeof page === 'object'
    && page.kind === kind
    && page.reached === true
    && page.httpSuccess === true
    && page.finalPageKind === kind
    && page.redirectedToSignIn === false);
  const security = receipt.securitySummary;
  return Boolean(capture.workflow === APPROVED_CAPTURE_WORKFLOW
    && receipt.schema === VERIFIED_CAPTURE_RECEIPT_SCHEMA
    && typeof receipt.repositoryCommit === 'string'
    && /^[0-9a-f]{40}$/i.test(receipt.repositoryCommit)
    && positiveSafeInteger(receipt.workflowRunId)
    && positiveSafeInteger(receipt.artifactId)
    && receipt.authentication?.succeeded === true
    && pageSucceeded('pvp_lobby')
    && pageSucceeded('battle_page')
    && Number.isSafeInteger(receipt.scriptAssetCount) && receipt.scriptAssetCount > 0
    && Number.isSafeInteger(receipt.stateResponseCount) && receipt.stateResponseCount > 0
    && security?.allOtherWritesBlocked === true
    && security?.signInPostAllowedAtMostOnce === true
    && security?.battlePageRequested === true);
}

function isApprovedAlternativeCaptureSource(capture) {
  if (!capture || typeof capture !== 'object' || Array.isArray(capture)) return false;
  const alternative = capture.alternativeSource;
  return Boolean(alternative && typeof alternative === 'object' && !Array.isArray(alternative)
    && alternative.approved === true
    && typeof alternative.source === 'string' && alternative.source.trim() !== ''
    && typeof alternative.provenance === 'string' && alternative.provenance.trim() !== '');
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
  const captureStatus = typeof capture?.status === 'string' ? capture.status : '';
  const verifiedCapture = isVerifiedCurrentClientCapture(capture);
  const approvedAlternativeSource = isApprovedAlternativeCaptureSource(capture);
  if (!verifiedCapture && !approvedAlternativeSource) {
    // Descriptive text is diagnostic only. A nonempty status such as
    // "CAPTCHA", "redirected", "capture incomplete" or even "approved" is not
    // proof that a current-client receipt exists. Require a structured v3
    // receipt identity (workflow + artifact) or a provenance-backed owner
    // approval for an alternative source.
    if (/403|blocked|captcha|redirect|denied|forbidden|incomplete/i.test(captureStatus)) {
      add('currentClientSourceBlocked',
        'the current-client capture is blocked or incomplete; no verified read-only source receipt or approved alternative is recorded');
    } else {
      add('currentClientSourceUnverified',
        'no verified v3 current-client receipt with workflow/artifact provenance or provenance-backed approved alternative source is recorded');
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
  APPROVED_CAPTURE_WORKFLOW,
  isVerifiedCurrentClientCapture,
  isApprovedAlternativeCaptureSource,
  readCurrentEngineManifest,
  collectPlan07ReleaseBlockers,
  main
});
