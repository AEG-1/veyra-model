'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  collectPlan07ReleaseBlockers,
  readCurrentEngineManifest,
  main
} = require('../scripts/build-release.js');

const repositoryRoot = path.resolve(__dirname, '..');
const currentManifest = readCurrentEngineManifest(repositoryRoot);
const actualBlockers = collectPlan07ReleaseBlockers(currentManifest, { root: repositoryRoot });
const actualCodes = actualBlockers.map(row => row.code);

for (const expected of [
  'plan07AcceptanceIncomplete',
  'ownerActivationAuthorizationMissing',
  'productionSubmissionDisabled',
  'currentClientSourceBlocked',
  'userscriptBootstrapMissing',
  'userscriptAssemblerMissing'
]) {
  assert.ok(actualCodes.includes(expected), `current Plan 07 state must report ${expected}`);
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
assert.match(output.join(''), /userscriptBootstrapMissing/);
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
    currentClientCapture: { status: 'approved current client capture completed' },
    release: {
      productionSubmissionEnabled: true,
      productionActivationEnabled: true,
      releaseRequiresExactPackageValidation: true,
      ownerReleaseAuthorizationRequired: true
    }
  };
  assert.deepEqual(collectPlan07ReleaseBlockers(readyShape, { root: tempRoot }), []);
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
}

const userscriptArtifact = path.join(repositoryRoot, 'dist/veyra-player-userscript-r508.js');
assert.equal(fs.existsSync(userscriptArtifact), false,
  'the release guard contract must not create or enable a userscript artifact');

console.log('Plan 07 userscript release guard contract passed; stale Plan 06 qualification is ignored and production remains locked');
