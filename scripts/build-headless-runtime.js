'use strict';
const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const registry = JSON.parse(fs.readFileSync(path.join(root, 'build/module-registry.json'), 'utf8'));
const arg = process.argv[2] || 'headless';
const targets = {
  headless: { entry: 'src/runtime/r455_policy_binding_r508.js', output: 'veyra-headless-runtime-r508.cjs', format: 'node' },
  kernel: { entry: 'src/core/engine.js', output: 'veyra-engine-kernel-r508.cjs', format: 'node' },
  decision: { entry: 'src/entry/player_decision_kernel_r508.js', output: 'veyra-player-decision-kernel-r508.js', format: 'browser', globalName: 'VEYRA_DECISION_KERNEL_R508' }
};
const target = targets[arg];
if (!target) throw new Error('Usage: node scripts/build-headless-runtime.js [headless|kernel|decision]');
const modules = new Map(registry.modules.map(row => [row.id, row]));
const included = new Set();
function dependencies(id) {
  const row = modules.get(id);
  if (!row) throw new Error('Module not found in registry: ' + id);
  if (row.type === 'json') return [];
  const source = fs.readFileSync(path.join(root, row.id), 'utf8');
  return [...new Set([...source.matchAll(/__require\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map(m => m[1]))];
}
function walk(id) {
  if (included.has(id)) return;
  if (!modules.has(id)) throw new Error('Unregistered dependency: ' + id);
  included.add(id);
  for (const dep of dependencies(id)) walk(dep);
}
walk(target.entry);
const ordered = [...included].sort();
const factories = [];
for (let i = 0; i < ordered.length; i++) {
  const id = ordered[i], row = modules.get(id), comma = i === ordered.length - 1 ? '' : ',';
  if (row.type === 'json') {
    const parsed = JSON.parse(fs.readFileSync(path.join(root, id), 'utf8'));
    factories.push(`${JSON.stringify(id)}: function(module) { module.exports = ${JSON.stringify(parsed)}; }${comma}`);
  } else {
    const body = fs.readFileSync(path.join(root, id), 'utf8');
    factories.push(`${JSON.stringify(id)}: function(module, exports, __require) {${body}\n}${comma}`);
  }
}
let output;
if (target.format === 'browser') {
  const forbidden = [];
  for (const id of ordered) {
    const row = modules.get(id);
    if (row.type === 'json') continue;
    const body = fs.readFileSync(path.join(root, id), 'utf8');
    if (/\b__nativeRequire\s*\(/.test(body) || /\brequire\s*\(/.test(body) || /\bnativeRequire\s*\(/.test(body)) forbidden.push(id);
  }
  if (forbidden.length) throw new Error('Browser decision target has Node/native require dependencies: ' + forbidden.join(', '));
  output = [
    '/* VEYRA R508 browser decision kernel; generated from modular source. Not a production userscript. */',
    '(function(root, factory) {',
    "  'use strict';",
    `  var api = factory();`,
    `  Object.defineProperty(root, ${JSON.stringify(target.globalName)}, { value: api, configurable: true, enumerable: true, writable: false });`,
    "})(typeof globalThis === 'object' ? globalThis : this, function() {",
    "  'use strict';",
    '  var factories = {',
    ...factories,
    '  };',
    '  var cache = Object.create(null);',
    "  function __require(id) { if (cache[id]) return cache[id].exports; if (!Object.prototype.hasOwnProperty.call(factories, id)) throw new Error('VEYRA module not found: ' + id); var module = { exports: {} }; cache[id] = module; factories[id](module, module.exports, __require); return module.exports; }",
    `  return __require(${JSON.stringify(target.entry)});`,
    '});',
    ''
  ].join('\n');
} else {
  output = [
    '/* VEYRA R508 compact Node CommonJS runtime; generated from modular sources. */',
    '(function(nativeRequire, factory) {',
    "  if (typeof module !== 'object' || !module || !module.exports || typeof nativeRequire !== 'function') throw new Error('VEYRA headless runtime requires Node.js CommonJS');",
    '  module.exports = factory(nativeRequire);',
    "})(typeof require === 'function' ? require : null, function(nativeRequire) {",
    "  'use strict';",
    '  var factories = {',
    ...factories,
    '  };',
    '  var cache = Object.create(null);',
    "  function __nativeRequire(id) { if (!nativeRequire) throw new Error('Node built-in dependency unavailable: ' + id); return nativeRequire(id); }",
    "  function __require(id) { if (cache[id]) return cache[id].exports; if (!Object.prototype.hasOwnProperty.call(factories, id)) throw new Error('VEYRA module not found: ' + id); var module = { exports: {} }; cache[id] = module; factories[id](module, module.exports, __require); return module.exports; }",
    `  return __require(${JSON.stringify(target.entry)});`,
    '});',
    ''
  ].join('\n');
}
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });
const outputPath = path.join(dist, target.output);
fs.writeFileSync(outputPath, output);
const includedSourceBytes = ordered.reduce((sum, id) => sum + fs.statSync(path.join(root, id)).size, 0);
console.log(JSON.stringify({ output: path.relative(root, outputPath), bytes: Buffer.byteLength(output), sha256: createHash('sha256').update(output, 'utf8').digest('hex'), sourceModules: ordered.length,
  sourceBytes: includedSourceBytes, excludedTrainingAndWprReceipts: true, format: target.format, target: arg, entry: target.entry }, null, 2));
