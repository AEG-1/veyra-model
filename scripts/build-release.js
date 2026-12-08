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

  const captureStatus = String(manifest.currentClientCapture?.status ?? '');
  const alternativeSourceApproved = manifest.currentClientCapture?.alternativeSource?.approved === true;
  if (/403/.test(captureStatus) && !alternativeSourceApproved) {
    add('currentClientSourceBlocked', 'the reviewed same-origin sign-in GET returned HTTP 403; no current page scripts or state responses were captured');
  } else if (!captureStatus && !alternativeSourceApproved) {
    add('currentClientSourceUnverified', 'no verified current-client capture or equivalent approved source is recorded');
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
  collectPlan07ReleaseBlockers,
  main
});
