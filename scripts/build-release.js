'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'qualification/production-release.json'), 'utf8'));
const q = manifest.qualification || {}, r = manifest.release || {};
const required = ['gateQ', 'gateP', 'gateD', 'gateE'];
const blockers = required.filter(key => q[key] !== true);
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
