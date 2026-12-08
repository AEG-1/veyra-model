'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'work/CURRENT_ENGINE.json'), 'utf8'));
assert.equal(manifest.plan?.id, 'VEYRA-OPERATING-PLAN-07');
assert.equal(manifest.completion?.state, 'in_progress');
assert.equal(manifest.product?.releaseActivationAuthorized, false);
assert.equal(manifest.release?.productionSubmissionEnabled, false);
assert.equal(manifest.release?.productionActivationEnabled, false);

const legacy = JSON.parse(fs.readFileSync(path.join(root, 'qualification/production-release.json'), 'utf8'));
assert.match(legacy.schema, /plan06/i, 'the historical Plan 06 manifest remains identifiable as legacy evidence');

const result = spawnSync(process.execPath, [path.join(root, 'scripts/build-release.js')], {
  cwd: root,
  encoding: 'utf8'
});
assert.equal(result.status, 2, 'an incomplete Plan 07 must keep userscript packaging blocked');
assert.match(result.stderr, /blocked by Plan 07/);
assert.match(result.stderr, /plan07AcceptanceIncomplete/);
assert.match(result.stderr, /ownerReleaseAuthorization/);
assert.match(result.stderr, /productionSubmissionDisabled/);
assert.match(result.stderr, /productionActivationDisabled/);
assert.match(result.stderr, /browserUserscriptEntryMissing/);
assert.doesNotMatch(result.stderr, /Plan 06/i,
  'the production release guard must not cite the superseded Plan 06 as governing authority');
assert.equal(fs.existsSync(path.join(root, 'dist/veyra-player-userscript-r508.js')), false,
  'the blocked release command must not write an installable artifact');

console.log('Plan 07 release guard test passed; no userscript artifact was written');
