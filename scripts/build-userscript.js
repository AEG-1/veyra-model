'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const DECISION_BUNDLE = 'veyra-player-decision-kernel-r508.js';
const OUTPUT_NAME = 'veyra-shadow-controller-r508.user.js';
const MANIFEST_NAME = OUTPUT_NAME + '.manifest.json';
const USERSCRIPT_NAME = 'VEYRA Browser Controller (R508 Development)';
const USERSCRIPT_VERSION = '0.0.0-r508-shadow';
const PRERELEASE_OUTPUT_NAME = 'veyra-shadow-controller-r508-shadow.user.js';
const PRERELEASE_RELEASE_TAG = 'shadow-latest';
const PRERELEASE_DOWNLOAD_URL = 'https://github.com/AEG-1/veyra-model/releases/download/'
  + PRERELEASE_RELEASE_TAG + '/' + PRERELEASE_OUTPUT_NAME;
const SEMVER_VERSION_PATTERN = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)-((?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*)$/;
const TARGET_ORIGIN = 'https://demonicscans.org';
const TARGET_PATH = '/pvp_battle.php';
const DECISION_GLOBAL = 'VEYRA_DECISION_KERNEL_R508';
const PROVENANCE_PATHS = Object.freeze([
  'package.json',
  'scripts/build-headless-runtime.js',
  'scripts/build-userscript.js',
  'src/userscript/entry.js',
  'ui/src/browser-shadow-host.mjs',
  'ui/src/panel.mjs',
  'ui/src/unattended_matchmaking_controller.mjs',
  '.github/workflows/publish-shadow-userscript.yml'
]);

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

function sha256Bytes(value) {
  return createHash('sha256').update(value).digest('hex');
}

function sourceRecord(relativePath) {
  const bytes = fs.readFileSync(path.join(ROOT, relativePath));
  return Object.freeze({ path: relativePath, bytes: bytes.byteLength, sha256: sha256Bytes(bytes) });
}

function browserModuleExpression(relativePath, exportNames) {
  const source = readSource(relativePath);
  if (/^\s*import\s/m.test(source)) {
    throw new Error(relativePath + ' has imports; add an explicit browser bundle dependency instead of silently dropping them');
  }
  let transformed = source;
  for (const name of exportNames) {
    const expression = new RegExp('^export\\s+function\\s+' + name + '\\s*\\(', 'gm');
    const matches = transformed.match(expression) || [];
    if (matches.length !== 1) {
      throw new Error(relativePath + ' must export exactly one function named ' + name);
    }
    transformed = transformed.replace(expression, 'function ' + name + '(');
  }
  if (/^\s*export\s/m.test(transformed)) {
    throw new Error(relativePath + ' contains an unhandled ESM export');
  }
  const api = exportNames.join(', ');
  return '(function() {\n'
    + "'use strict';\n"
    + transformed + '\n'
    + 'return Object.freeze({ ' + api + ' });\n'
    + '})()';
}

function buildUserscript(options = {}) {
  const mode = options.mode || 'development-shadow';
  const prerelease = mode === 'shadow-prerelease';
  if (mode !== 'development-shadow' && !prerelease) {
    throw new Error('unsupported userscript build mode: ' + String(mode));
  }
  const version = prerelease ? options.version : USERSCRIPT_VERSION;
  if (prerelease && (typeof version !== 'string' || !SEMVER_VERSION_PATTERN.test(version))) {
    throw new Error('shadow prerelease requires an explicit semantic version with a prerelease identifier (for example 0.0.0-r508.shadow.1)');
  }
  const userscriptName = prerelease
    ? 'VEYRA Browser Controller (R508 Shadow Prerelease)'
    : USERSCRIPT_NAME;
  const outputName = prerelease ? PRERELEASE_OUTPUT_NAME : OUTPUT_NAME;
  const manifestName = outputName + '.manifest.json';
  const rollbackOutputName = prerelease
    ? outputName.replace('.user.js', '-' + version + '.user.js') : null;
  const rollbackManifestName = prerelease
    ? rollbackOutputName + '.manifest.json' : null;

  // Rebuild the canonical browser decision kernel from its registered modular
  // source. The userscript never vendors a hand-edited copy of the Engine.
  execFileSync(process.execPath, [
    path.join(ROOT, 'scripts/build-headless-runtime.js'),
    'decision'
  ], { cwd: ROOT, stdio: 'inherit' });

  const decisionPath = path.join(DIST, DECISION_BUNDLE);
  if (!fs.existsSync(decisionPath)) throw new Error('decision kernel build did not produce ' + DECISION_BUNDLE);
  const decisionBundle = fs.readFileSync(decisionPath, 'utf8');
  if (!decisionBundle.includes(DECISION_GLOBAL)) throw new Error('decision kernel bundle global is missing');

  const hostModule = browserModuleExpression(
    'ui/src/browser-shadow-host.mjs',
    ['createSameOriginStateFetch', 'createVeyraBrowserShadowHost']
  );
  const panelModule = browserModuleExpression(
    'ui/src/panel.mjs',
    ['mountVeyraStatusPanel']
  );
  const matchmakingModule = browserModuleExpression(
    'ui/src/unattended_matchmaking_controller.mjs',
    ['createUnattendedMatchmakingController']
  );
  const entry = readSource('src/userscript/entry.js');

  const metadataLines = [
    '// ==UserScript==',
    '// @name         ' + userscriptName,
    '// @namespace    https://github.com/AEG-1/veyra-model',
    '// @version      ' + version,
    '// @description  Bundled browser decision kernel + embedded status/control panel; GET-only read-only Shadow; production submission disabled.',
    '// @match        ' + TARGET_ORIGIN + TARGET_PATH + '*',
    '// @run-at       document-idle',
    '// @grant        none',
    '// @noframes',
    '// @connect      none'
  ];
  if (prerelease) {
    metadataLines.splice(4, 0,
      '// @homepageURL  https://github.com/AEG-1/veyra-model',
      '// @supportURL   https://github.com/AEG-1/veyra-model/issues/491',
      '// @updateURL    ' + PRERELEASE_DOWNLOAD_URL,
      '// @downloadURL  ' + PRERELEASE_DOWNLOAD_URL);
  }
  metadataLines.push('// ==/UserScript==');
  const metadata = metadataLines.join(String.fromCharCode(10));

  const wrappers = [
    '(function(root) {',
    "  'use strict';",
    '  var hostApi = ' + hostModule + ';',
    "  Object.defineProperty(root, '__VEYRA_BROWSER_SHADOW_HOST_R508', { value: hostApi, configurable: true, enumerable: false, writable: false });",
    '  var panelApi = ' + panelModule + ';',
    "  Object.defineProperty(root, '__VEYRA_STATUS_PANEL_R508', { value: panelApi, configurable: true, enumerable: false, writable: false });",
    '  var matchmakingApi = ' + matchmakingModule + ';',
    "  Object.defineProperty(root, '__VEYRA_MATCHMAKING_CONTROLLER_R508', { value: matchmakingApi, configurable: true, enumerable: false, writable: false });",
    '})(globalThis);',
    entry
  ].join('\n\n');

  const output = metadata + '\n\n' + decisionBundle + '\n' + wrappers + '\n';
  fs.mkdirSync(DIST, { recursive: true });
  const outputPath = path.join(DIST, outputName);
  fs.writeFileSync(outputPath, output);
  const rollbackOutputPath = prerelease ? path.join(DIST, rollbackOutputName) : null;
  if (rollbackOutputPath) fs.writeFileSync(rollbackOutputPath, output);
  const bytes = Buffer.byteLength(output, 'utf8');
  const sha256 = sha256Bytes(Buffer.from(output, 'utf8'));
  const decisionBytes = fs.readFileSync(decisionPath);
  const sourceManifest = fs.readFileSync(path.join(ROOT, 'build/module-registry.json'));
  const sourceChecksums = fs.readFileSync(path.join(ROOT, 'SHA256SUMS_SOURCE.txt'));
  const manifest = Object.freeze({
    schema: 'veyra.browser_userscript_build_manifest.v1',
    artifactStatus: prerelease
      ? 'installable_shadow_prerelease_not_production_release'
      : 'development_shadow_only_not_release',
    build: Object.freeze({
      commitSha: process.env.GITHUB_SHA || null,
      sourceCommitSha: process.env.VEYRA_SOURCE_COMMIT_SHA || process.env.GITHUB_SHA || null,
      ref: process.env.GITHUB_REF || null,
      event: process.env.GITHUB_EVENT_NAME || null
    }),
    userscript: {
      name: userscriptName,
      version,
      output: path.relative(ROOT, outputPath),
      bytes,
      sha256,
      match: TARGET_ORIGIN + TARGET_PATH + '*',
      runAt: 'document-idle'
    },
    components: {
      browserDecisionKernel: {
        file: path.relative(ROOT, decisionPath),
        embedded: true
      },
      browserHost: {
        source: 'ui/src/browser-shadow-host.mjs',
        export: 'createVeyraBrowserShadowHost',
        embedded: true
      },
      statusControlPanel: {
        source: 'ui/src/panel.mjs',
        export: 'mountVeyraStatusPanel',
        embedded: true,
        isolation: 'Shadow DOM'
      },
      unattendedMatchmakingController: {
        source: 'ui/src/unattended_matchmaking_controller.mjs',
        export: 'createUnattendedMatchmakingController',
        embedded: true,
        pageAdapter: 'unavailable_without_approved_matchmaking_contract'
      }
    },
    engine: {
      decisionBundle: path.relative(ROOT, decisionPath),
      bytes: decisionBytes.byteLength,
      sha256: sha256Bytes(decisionBytes),
      moduleRegistry: 'build/module-registry.json',
      moduleRegistrySha256: sha256Bytes(sourceManifest),
      sourceChecksums: 'SHA256SUMS_SOURCE.txt',
      sourceChecksumsSha256: sha256Bytes(sourceChecksums)
    },
    sources: PROVENANCE_PATHS.map(sourceRecord),
    safety: {
      mode: 'shadow_only',
      allowedRequestMethods: ['GET'],
      productionSubmissionEnabled: false,
      modelAccepted: false
    },
    ...(prerelease ? {
      publication: {
        channel: 'github_shadow_prerelease',
        prerelease: true,
        releaseTag: PRERELEASE_RELEASE_TAG,
        updateUrl: PRERELEASE_DOWNLOAD_URL,
        downloadUrl: PRERELEASE_DOWNLOAD_URL,
        rollbackDownloadUrl: 'https://github.com/AEG-1/veyra-model/releases/download/'
          + PRERELEASE_RELEASE_TAG + '/' + rollbackOutputName
      },
      rollbackArtifact: {
        output: path.relative(ROOT, rollbackOutputPath),
        bytes,
        sha256
      }
    } : {})
  });
  const manifestText = JSON.stringify(manifest, null, 2) + '\n';
  const manifestPath = path.join(DIST, manifestName);
  fs.writeFileSync(manifestPath, manifestText, 'utf8');
  const rollbackManifestPath = prerelease ? path.join(DIST, rollbackManifestName) : null;
  if (rollbackManifestPath) fs.writeFileSync(rollbackManifestPath, manifestText, 'utf8');
  const result = Object.freeze({
    output: path.relative(ROOT, outputPath),
    bytes,
    sha256,
    manifest: path.relative(ROOT, manifestPath),
    manifestSha256: sha256Bytes(Buffer.from(manifestText, 'utf8')),
    ...(prerelease ? {
      rollbackOutput: path.relative(ROOT, rollbackOutputPath),
      rollbackManifest: path.relative(ROOT, rollbackManifestPath),
      publication: {
        channel: 'github_shadow_prerelease',
        releaseTag: PRERELEASE_RELEASE_TAG,
        updateUrl: PRERELEASE_DOWNLOAD_URL,
        downloadUrl: PRERELEASE_DOWNLOAD_URL
      }
    } : {}),
    mode: prerelease ? 'shadow_prerelease' : 'shadow_only',
    methodsAllowed: ['GET'],
    productionSubmissionEnabled: false,
    modelAccepted: false,
    browserDecisionKernelEmbedded: true,
    browserStatusControlPanelEmbedded: true
  });
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  return result;
}

if (require.main === module) {
  const argument = process.argv[2] || null;
  if (argument === '--shadow-prerelease') {
    buildUserscript({
      mode: 'shadow-prerelease',
      version: process.env.VEYRA_USERSCRIPT_VERSION
    });
  } else if (argument !== null) {
    throw new Error('unknown userscript build argument: ' + argument);
  } else {
    buildUserscript();
  }
}

module.exports = Object.freeze({
  OUTPUT_NAME,
  MANIFEST_NAME,
  PRERELEASE_OUTPUT_NAME,
  PRERELEASE_RELEASE_TAG,
  PRERELEASE_DOWNLOAD_URL,
  browserModuleExpression,
  buildUserscript
});
