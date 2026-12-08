'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const DECISION_BUNDLE = 'veyra-player-decision-kernel-r508.js';
const OUTPUT_NAME = 'veyra-shadow-controller-r508.user.js';
const DECISION_GLOBAL = 'VEYRA_DECISION_KERNEL_R508';

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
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
  const entry = readSource('src/userscript/entry.js');

  const metadata = [
    '// ==UserScript==',
    '// @name         VEYRA Shadow Controller (R508 Development)',
    '// @namespace    https://github.com/AEG-1/veyra-model',
    '// @version      0.0.0-r508-shadow',
    '// @description  Read-only shadow decision preview; production action submission and activation are disabled.',
    '// @match        https://demonicscans.org/pvp_battle.php*',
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
    '})(globalThis);',
    entry
  ].join('\n\n');

  const output = metadata + '\n\n' + decisionBundle + '\n' + wrappers + '\n';
  fs.mkdirSync(DIST, { recursive: true });
  const outputPath = path.join(DIST, OUTPUT_NAME);
  fs.writeFileSync(outputPath, output);
  const bytes = Buffer.byteLength(output, 'utf8');
  const sha256 = createHash('sha256').update(output, 'utf8').digest('hex');
  const result = Object.freeze({
    output: path.relative(ROOT, outputPath),
    bytes,
    sha256,
    mode: 'shadow_only',
    methodsAllowed: ['GET'],
    productionSubmissionEnabled: false,
    productionActivationEnabled: false
  });
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  return result;
}

if (require.main === module) buildUserscript();

module.exports = Object.freeze({ OUTPUT_NAME, browserModuleExpression, buildUserscript });
