'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { refreshBuildMetadata } = require('../scripts/refresh-build-artifacts.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-build-metadata-'));
try {
  const targets = [
    { name: 'kernel', output: 'dist/engine.cjs' },
    { name: 'decision', output: 'dist/decision.js' },
    { name: 'headless', output: 'dist/headless.cjs' }
  ];
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.mkdirSync(path.join(root, 'work'), { recursive: true });

  for (const target of targets) {
    fs.writeFileSync(path.join(root, target.output), `generated ${target.name} output\n`, 'utf8');
  }

  fs.writeFileSync(path.join(root, 'build/module-registry.json'), JSON.stringify({
    schema: 'veyra.module_registry.test.v1',
    modules: [{ id: 'src/first.js' }, { id: 'src/second.js' }]
  }, null, 2) + '\\n', 'utf8');

  const originalManifest = {
    schema: 'veyra.current_engine_manifest.v1',
    product: { releaseActivationAuthorized: false },
    engine: {
      moduleRegistry: 'build/module-registry.json',
      registeredModules: 1,
      outputs: {
        mechanicsKernel: {
          path: targets[0].output, bytes: 1, sha256: '0'.repeat(64),
          format: 'node_commonjs', trainingPipelineIncluded: false
        },
        browserDecisionKernel: {
          path: targets[1].output, bytes: 2, sha256: '1'.repeat(64),
          format: 'browser_iife', nodeBuiltins: false
        },
        headlessRuntime: {
          path: targets[2].output, bytes: 3, sha256: '2'.repeat(64),
          format: 'node_commonjs', trainingPipelineIncluded: true
        }
      }
    },
    unrelatedProvenance: { ownerDecision: 'preserve' }
  };
  const manifestPath = path.join(root, 'work/CURRENT_ENGINE.json');
  const checksumPath = path.join(root, 'build/SHA256SUMS_DIST.txt');
  fs.writeFileSync(manifestPath, `${JSON.stringify(originalManifest, null, 2)}\n`, 'utf8');
  fs.writeFileSync(checksumPath, 'stale generated checksum inventory\n', 'utf8');

  const identities = refreshBuildMetadata(root, targets);
  const refreshedManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const checksumRows = fs.readFileSync(checksumPath, 'utf8').trim().split(/\r?\n/);

  assert.equal(identities.length, targets.length);
  assert.equal(refreshedManifest.engine.registeredModules, 2,
    'CURRENT_ENGINE registeredModules must follow the maintained module registry after additions/removals');
  for (const identity of identities) {
    const entry = Object.values(refreshedManifest.engine.outputs)
      .find(output => output.path === identity.path);
    assert.ok(entry, `CURRENT_ENGINE must retain output ${identity.path}`);
    assert.equal(entry.bytes, fs.statSync(path.join(root, identity.path)).size);
    assert.equal(entry.bytes, identity.bytes);
    assert.equal(entry.sha256, identity.sha256);
  }
  assert.deepEqual(checksumRows, identities.map(
    identity => `${identity.sha256}  ${identity.path}`
  ), 'dist checksums and CURRENT_ENGINE identities must come from the same generated files');
  assert.equal(refreshedManifest.product.releaseActivationAuthorized, false,
    'refreshing build provenance must not change release authorization');
  assert.deepEqual(refreshedManifest.unrelatedProvenance, originalManifest.unrelatedProvenance);
  assert.equal(refreshedManifest.engine.outputs.browserDecisionKernel.format, 'browser_iife');

  // An incomplete/unknown manifest output must fail before either provenance
  // file is modified, rather than emitting a partially refreshed identity set.
  const invalidManifest = structuredClone(refreshedManifest);
  invalidManifest.engine.outputs.unexpected = {
    path: 'dist/unregistered-extra-output.js',
    bytes: 0,
    sha256: 'f'.repeat(64)
  };
  const invalidManifestText = `${JSON.stringify(invalidManifest, null, 2)}\n`;
  fs.writeFileSync(manifestPath, invalidManifestText, 'utf8');
  const checksumsBeforeFailure = fs.readFileSync(checksumPath, 'utf8');
  assert.throws(
    () => refreshBuildMetadata(root, targets),
    /outside the maintained build targets/,
    'unknown CURRENT_ENGINE outputs must fail closed'
  );
  assert.equal(fs.readFileSync(checksumPath, 'utf8'), checksumsBeforeFailure);
  assert.equal(fs.readFileSync(manifestPath, 'utf8'), invalidManifestText);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log('Generated build metadata refresh contract passed: checksum inventory and CURRENT_ENGINE identities stay synchronized.');
