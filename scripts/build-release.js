'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

// Plan 07 is the governing release contract. The old
// qualification/production-release.json is a Plan 06 historical artifact and
// must not decide whether the current product can be packaged.
const current = JSON.parse(fs.readFileSync(path.join(root, 'work/CURRENT_ENGINE.json'), 'utf8'));
const release = current.release || {};
const product = current.product || {};
const blockers = [];

if (current.schema !== 'veyra.current_engine_manifest.v1'
    || current.plan?.id !== 'VEYRA-OPERATING-PLAN-07'
    || current.plan?.path !== 'PLAN.md') {
  blockers.push('currentPlan07Manifest');
}
if (current.completion?.state !== 'complete') blockers.push('plan07AcceptanceIncomplete');
if (product.releaseActivationAuthorized !== true) blockers.push('ownerReleaseAuthorization');
if (release.ownerReleaseAuthorizationRequired !== true) blockers.push('ownerReleaseAuthorizationContractMissing');
if (release.productionSubmissionEnabled !== true) blockers.push('productionSubmissionDisabled');
if (release.productionActivationEnabled !== true) blockers.push('productionActivationDisabled');
if (release.releaseRequiresExactPackageValidation !== true) blockers.push('exactPackageValidationContractMissing');
if (release.killSwitchRequired !== true) blockers.push('killSwitchContractMissing');
if (release.rollbackArtifactRequired !== true) blockers.push('rollbackArtifactContractMissing');

if (!fs.existsSync(path.join(root, 'ui/src/browser-shadow-host.mjs'))) blockers.push('browserShadowHost');
if (!fs.existsSync(path.join(root, 'ui/src/panel.mjs'))) blockers.push('uiModule');
// A shadow host and status panel are not, by themselves, an installable
// userscript. A verified target-page bootstrap is still a separate deliverable.
if (!fs.existsSync(path.join(root, 'ui/src/browser-userscript-entry.mjs'))) {
  blockers.push('browserUserscriptEntryMissing');
}

if (blockers.length) {
  process.stderr.write('Production userscript build blocked by Plan 07: '
    + [...new Set(blockers)].join(', ') + '\n');
  process.stderr.write('No release artifact was written. The browser decision kernel is a research library, not an installable userscript.\n');
  process.exitCode = 2;
} else {
  process.stderr.write('Plan 07 release prerequisites are present, but a final userscript assembler and package-validation path are not implemented. No release artifact was written.\n');
  process.exitCode = 3;
}
