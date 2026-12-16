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
  'ui/src/unattended_matchmaking_controller.mjs'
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

function buildUserscript() {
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

  const metadata = [
    '// ==UserScript==',
    '// @name         ' + USERSCRIPT_NAME,
    '// @namespace    https://github.com/AEG-1/veyra-model',
    '// @version      ' + USERSCRIPT_VERSION,
    '// @description  Bundled browser decision kernel + embedded status/control panel; GET-only read-only Shadow preview; no action submission.',
    '// @match        ' + TARGET_ORIGIN + TARGET_PATH + '*',
    '// @run-at       document-idle',
    '// @grant        none',
    '// @noframes',
    '// @connect      none',
    '// ==/UserScript=='
  ].join('\n');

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
  const outputPath = path.join(DIST, OUTPUT_NAME);
  fs.writeFileSync(outputPath, output);
  const bytes = Buffer.byteLength(output, 'utf8');
  const sha256 = sha256Bytes(Buffer.from(output, 'utf8'));
  const decisionBytes = fs.readFileSync(decisionPath);
  const sourceManifest = fs.readFileSync(path.join(ROOT, 'build/module-registry.json'));
  const sourceChecksums = fs.readFileSync(path.join(ROOT, 'SHA256SUMS_SOURCE.txt'));
  const manifest = Object.freeze({
    schema: 'veyra.browser_userscript_build_manifest.v1',
    artifactStatus: 'development_shadow_only_not_release',
    build: Object.freeze({
      commitSha: process.env.GITHUB_SHA || null,
      sourceCommitSha: process.env.VEYRA_SOURCE_COMMIT_SHA || process.env.GITHUB_SHA || null,
      ref: process.env.GITHUB_REF || null,
      event: process.env.GITHUB_EVENT_NAME || null
    }),
    userscript: {
      name: USERSCRIPT_NAME,
      version: USERSCRIPT_VERSION,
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
    }
  });
  const manifestText = JSON.stringify(manifest, null, 2) + '\n';
  const manifestPath = path.join(DIST, MANIFEST_NAME);
  fs.writeFileSync(manifestPath, manifestText, 'utf8');
  const result = Object.freeze({
    output: path.relative(ROOT, outputPath),
    bytes,
    sha256,
    manifest: path.relative(ROOT, manifestPath),
    manifestSha256: sha256Bytes(Buffer.from(manifestText, 'utf8')),
    mode: 'shadow_only',
    methodsAllowed: ['GET'],
    productionSubmissionEnabled: false,
    modelAccepted: false,
    browserDecisionKernelEmbedded: true,
    browserStatusControlPanelEmbedded: true
  });
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  return result;
}

if (require.main === module) buildUserscript();

module.exports = Object.freeze({ OUTPUT_NAME, MANIFEST_NAME, browserModuleExpression, buildUserscript });
