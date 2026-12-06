'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const planPath = path.join(root, 'PLAN.md');
const manifestPath = path.join(root, 'qualification/production-release.json');
const registryPath = path.join(root, 'build/module-registry.json');
const engineManifestPath = path.join(root, 'work/CURRENT_ENGINE.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
const engineManifest = JSON.parse(fs.readFileSync(engineManifestPath, 'utf8'));
const actualPlanSha256 = crypto.createHash('sha256').update(fs.readFileSync(planPath)).digest('hex');
const planIdentityMatches = manifest.planSha256 === actualPlanSha256
  && registry.planSha256 === actualPlanSha256;
const q = manifest.qualification || {}, r = manifest.release || {};
const required = ['gateQ', 'gateP', 'gateD', 'gateE'];
const blockers = required.filter(key => q[key] !== true);
const completionClaimNames = [
  'training_complete',
  'policy_qualified',
  'wpr_qualified',
  'synthetic_strength_qualified',
  'external_near_sota_qualified',
  'source_verified',
  'strategic_move_elo_qualified',
  'production_ready',
  'final_engine_qualified',
  'production_activated'
];
const completionClaims = manifest.completionClaims || {};
const allowedClaimStates = new Set(['PASS','BLOCKED','DEFERRED','NOT_RUN','INCOMPLETE','FAILED']);
const claimKeysMatch = Object.keys(completionClaims).length === completionClaimNames.length
  && completionClaimNames.every(name => Object.hasOwn(completionClaims, name));
if (!claimKeysMatch) blockers.push('completionClaimsMissingOrUnexpected');
for (const name of completionClaimNames) {
  const claim = completionClaims[name];
  if (!claim || typeof claim.value !== 'boolean' || !allowedClaimStates.has(claim.status)
      || claim.artifactHashes?.plan !== actualPlanSha256
      || claim.artifactHashes?.engine !== engineManifest.engine?.sha256
      || (claim.receiptSha256 !== null
        && (typeof claim.receiptSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(claim.receiptSha256)))
      || (claim.value && (claim.status !== 'PASS' || !/^[a-f0-9]{64}$/i.test(claim.receiptSha256 || '')))
      || (claim.status === 'PASS' && claim.value !== true)) {
    blockers.push('completionClaimInvalid:' + name);
  }
}
if (!planIdentityMatches) blockers.push('planIdentityMismatch');
if (q.tier0RootsAdmitted <= 0) blockers.push('tier0RootsAdmitted');
if (r.userscriptBuildAuthorized !== true || r.activationAuthorized !== true || r.productionSubmissionEnabled !== true) blockers.push('releaseAuthorization');
if (!fs.existsSync(path.join(root, 'runtime/browser/host_adapter.js'))) blockers.push('browserHostAdapter');
if (!fs.existsSync(path.join(root, 'ui/src/panel.mjs'))) blockers.push('uiModule');
if (blockers.length) {
  process.stderr.write('Production userscript build blocked by Plan 06 / incomplete integration: ' + [...new Set(blockers)].join(', ') + '\n');
  process.stderr.write('No release artifact was written. Use build:decision for the browser-portable research decision library, not as a userscript.\n');
  process.exitCode = 2;
} else {
  process.stderr.write('Qualification manifest and integration files are present, but a final userscript assembler/browser test suite is not implemented in this modular source package. No release artifact was written.\n');
  process.exitCode = 3;
}
