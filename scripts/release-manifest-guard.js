'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { validateCompletionClaims, verifyCompletionClaimReceipts } = require('./validate-completion-claims');

const REQUIRED_GATES = Object.freeze(['gateQ', 'gateP', 'gateD', 'gateE']);

function planIdentityMatches({ manifest, registry, engineManifest, actualPlanSha256 }) {
  return manifest?.planSha256 === actualPlanSha256
    && registry?.planSha256 === actualPlanSha256
    && engineManifest?.plan?.sha256 === actualPlanSha256;
}

function hasAdmittedTier0Roots(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function collectReleaseBlockers({
  manifest,
  registry,
  engineManifest,
  actualPlanSha256,
  rootDir
}) {
  const qualification = manifest?.qualification || {};
  const release = manifest?.release || {};
  const blockers = REQUIRED_GATES.filter(key => qualification[key] !== true);

  blockers.push(...validateCompletionClaims(manifest?.completionClaims, {
    planSha256: actualPlanSha256,
    engineSha256: engineManifest?.engine?.sha256
  }));
  blockers.push(...verifyCompletionClaimReceipts(manifest?.completionClaims, rootDir));

  if (!planIdentityMatches({ manifest, registry, engineManifest, actualPlanSha256 })) {
    blockers.push('planIdentityMismatch');
  }
  if (!hasAdmittedTier0Roots(qualification.tier0RootsAdmitted)) {
    blockers.push('tier0RootsAdmitted');
  }
  if (release.userscriptBuildAuthorized !== true
      || release.activationAuthorized !== true
      || release.productionSubmissionEnabled !== true) {
    blockers.push('releaseAuthorization');
  }
  if (!fs.existsSync(path.join(rootDir, 'runtime/browser/host_adapter.js'))) {
    blockers.push('browserHostAdapter');
  }
  if (!fs.existsSync(path.join(rootDir, 'ui/src/panel.mjs'))) {
    blockers.push('uiModule');
  }

  return [...new Set(blockers)];
}

module.exports = {
  REQUIRED_GATES,
  planIdentityMatches,
  hasAdmittedTier0Roots,
  collectReleaseBlockers
};
