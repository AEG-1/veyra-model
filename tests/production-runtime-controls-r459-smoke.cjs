'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const controls = require('../runtime/safety/production_runtime_controls_r459');

const digest = value => createHash('sha256').update(value).digest('hex');
const candidate = {
  version: 'R459',
  engineSha256: digest('engine'),
  policySha256: digest('policy'),
  wprSha256: digest('wpr'),
  configSha256: digest('config')
};
const sameArtifactsDifferentVersion = { ...candidate, version: 'R458' };

assert.throws(
  () => controls.createRollbackManifestR459({
    candidate,
    previous: sameArtifactsDifferentVersion
  }),
  error => error.code === 'R459_ROLLBACK_TARGET_NOT_DISTINCT',
  'a version-label change must not make an identical artifact hash set a distinct rollback target'
);

const validManifest = controls.createRollbackManifestR459({
  candidate,
  previous: {
    version: 'R458',
    engineSha256: digest('previous-engine'),
    policySha256: digest('previous-policy'),
    wprSha256: digest('previous-wpr'),
    configSha256: digest('previous-config')
  }
});
assert.equal(controls.verifyRollbackManifestR459(validManifest), true);

const forgedSameArtifacts = structuredClone(validManifest);
forgedSameArtifacts.rollbackTarget = { ...candidate, version: 'R457' };
assert.equal(
  controls.verifyRollbackManifestR459(forgedSameArtifacts),
  false,
  'verification must reject a forged rollback target whose artifact hashes all match the candidate'
);

const selfTests = controls.runControlSelfTestsR459();
assert.equal(selfTests.passed, true, 'R459 built-in safety self-tests must pass');

console.log('R459 rollback artifact-identity smoke passed: version-only differences cannot satisfy rollback distinctness');
