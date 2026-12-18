'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const builder = require('../scripts/build-userscript.js');

const root = path.resolve(__dirname, '..');
const dist = path.join(root, 'dist');
const version = '0.0.0-r508.shadow.test-1';
const stableName = builder.PRERELEASE_OUTPUT_NAME;
const stableManifestName = stableName + '.manifest.json';
const rollbackName = stableName.replace('.user.js', '-' + version + '.user.js');
const rollbackManifestName = rollbackName + '.manifest.json';
const outputNames = [stableName, stableManifestName, rollbackName, rollbackManifestName];

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function metadataValues(source, name) {
  const end = source.indexOf('// ==/UserScript==');
  assert.ok(end >= 0, 'userscript metadata terminator exists');
  return source.slice(0, end).split('\n')
    .filter(line => line.startsWith('// @' + name + ' '))
    .map(line => line.slice(('// @' + name).length).trim());
}

const prior = new Map(outputNames.map(name => {
  const filePath = path.join(dist, name);
  return [name, fs.existsSync(filePath) ? fs.readFileSync(filePath) : null];
}));

try {
  assert.throws(() => builder.buildUserscript({ mode: 'shadow-prerelease' }),
    /semantic version with a prerelease identifier/,
  'the prerelease builder refuses to publish without a pinned version');
  assert.throws(() => builder.buildUserscript({
    mode: 'shadow-prerelease',
    version: '1.0.0'
  }), /semantic version with a prerelease identifier/,
  'the prerelease channel rejects a stable SemVer without a prerelease identifier');
  assert.throws(() => builder.buildUserscript({
    mode: 'shadow-prerelease',
    version: 'latest/main'
  }), /semantic version with a prerelease identifier/,
  'the prerelease version cannot inject path segments or a mutable label');

  const result = builder.buildUserscript({
    mode: 'shadow-prerelease',
    version
  });
  const stablePath = path.join(dist, stableName);
  const stableManifestPath = path.join(dist, stableManifestName);
  const rollbackPath = path.join(dist, rollbackName);
  const rollbackManifestPath = path.join(dist, rollbackManifestName);
  const scriptBytes = fs.readFileSync(stablePath);
  const script = scriptBytes.toString('utf8');
  const rollbackBytes = fs.readFileSync(rollbackPath);
  const manifestText = fs.readFileSync(stableManifestPath, 'utf8');
  const manifest = JSON.parse(manifestText);

  assert.equal(result.mode, 'shadow_prerelease');
  assert.equal(result.output, path.relative(root, stablePath));
  assert.equal(result.rollbackOutput, path.relative(root, rollbackPath));
  assert.equal(result.publication.releaseTag, 'shadow-latest');
  assert.equal(result.productionSubmissionEnabled, false);
  assert.equal(result.modelAccepted, false);
  assert.equal(sha256(scriptBytes), result.sha256);
  assert.equal(sha256(rollbackBytes), result.sha256,
    'the immutable versioned rollback asset has the exact bytes of the stable update asset');

  assert.deepEqual(metadataValues(script, 'version'), [version]);
  assert.deepEqual(metadataValues(script, 'match'), ['https://demonicscans.org/pvp_battle.php*']);
  assert.deepEqual(metadataValues(script, 'grant'), ['none']);
  assert.deepEqual(metadataValues(script, 'connect'), ['none']);
  assert.deepEqual(metadataValues(script, 'run-at'), ['document-idle']);
  assert.deepEqual(metadataValues(script, 'homepageURL'), ['https://github.com/AEG-1/veyra-model']);
  assert.deepEqual(metadataValues(script, 'supportURL'), ['https://github.com/AEG-1/veyra-model/issues/491']);
  assert.deepEqual(metadataValues(script, 'updateURL'), [builder.PRERELEASE_DOWNLOAD_URL]);
  assert.deepEqual(metadataValues(script, 'downloadURL'), [builder.PRERELEASE_DOWNLOAD_URL]);
  assert.equal(script.split('\n').filter(line => line === '// @noframes').length, 1);
  assert.doesNotMatch(script, /^\/\/ @(?:require|resource|include|exclude)\b/m);
  assert.ok(!script.includes('GM_xmlhttpRequest'));
  assert.ok(!script.includes('unsafeWindow'));

  assert.equal(manifest.schema, 'veyra.browser_userscript_build_manifest.v1');
  assert.equal(manifest.artifactStatus, 'installable_shadow_prerelease_not_production_release');
  assert.equal(manifest.userscript.version, version);
  assert.equal(manifest.userscript.output, path.relative(root, stablePath));
  assert.equal(manifest.userscript.sha256, sha256(scriptBytes));
  assert.equal(manifest.publication.channel, 'github_shadow_prerelease');
  assert.equal(manifest.publication.prerelease, true);
  assert.equal(manifest.publication.releaseTag, 'shadow-latest');
  assert.equal(manifest.publication.updateUrl, builder.PRERELEASE_DOWNLOAD_URL);
  assert.equal(manifest.publication.downloadUrl, builder.PRERELEASE_DOWNLOAD_URL);
  assert.equal(manifest.publication.rollbackDownloadUrl,
    'https://github.com/AEG-1/veyra-model/releases/download/shadow-latest/' + rollbackName);
  assert.deepEqual(manifest.safety, {
    mode: 'shadow_only',
    allowedRequestMethods: ['GET'],
    productionSubmissionEnabled: false,
    modelAccepted: false
  });
  assert.equal(manifest.rollbackArtifact.output, path.relative(root, rollbackPath));
  assert.equal(manifest.rollbackArtifact.bytes, scriptBytes.byteLength);
  assert.equal(manifest.rollbackArtifact.sha256, sha256(rollbackBytes));
  assert.deepEqual(fs.readFileSync(rollbackManifestPath), fs.readFileSync(stableManifestPath),
    'the rollback manifest remains identical to the stable manifest for this exact build');

  assert.equal(manifest.build.sourceCommitSha,
    process.env.VEYRA_SOURCE_COMMIT_SHA || process.env.GITHUB_SHA || null);
  const sourcePaths = manifest.sources.map(row => row.path);
  assert.ok(sourcePaths.includes('.github/workflows/publish-shadow-userscript.yml'),
    'the publication workflow is included in build provenance');
  for (const source of manifest.sources) {
    const sourceBytes = fs.readFileSync(path.join(root, source.path));
    assert.equal(source.bytes, sourceBytes.byteLength, source.path + ' byte count is exact');
    assert.equal(source.sha256, sha256(sourceBytes), source.path + ' digest is exact');
  }

  const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(packageJson.scripts['build:userscript:shadow-release'],
    'node scripts/build-userscript.js --shadow-prerelease');
} finally {
  fs.mkdirSync(dist, { recursive: true });
  for (const name of outputNames) {
    const filePath = path.join(dist, name);
    const previous = prior.get(name);
    if (previous === null) fs.rmSync(filePath, { force: true });
    else fs.writeFileSync(filePath, previous);
  }
}

process.stdout.write('Installable read-only Shadow prerelease, stable update URL and versioned rollback contract passed\n');
