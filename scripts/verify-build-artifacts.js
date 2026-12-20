'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const BUILD_TARGETS = Object.freeze([
  { name: 'kernel', output: 'dist/veyra-engine-kernel-r508.cjs' },
  { name: 'decision', output: 'dist/veyra-player-decision-kernel-r508.js' },
  { name: 'headless', output: 'dist/veyra-headless-runtime-r508.cjs' }
]);

function digestFile(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function verifyCurrentEngineOutputs(repositoryRoot = ROOT, buildTargets = BUILD_TARGETS) {
  const root = path.resolve(repositoryRoot);
  const manifestPath = path.join(root, 'work/CURRENT_ENGINE.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const outputs = manifest?.engine?.outputs;
  if (!outputs || typeof outputs !== 'object' || Array.isArray(outputs)) {
    throw new Error('CURRENT_ENGINE must contain an engine.outputs map');
  }

  const expectedPaths = buildTargets.map(target => target.output).sort();
  const actual = new Map();
  for (const [name, output] of Object.entries(outputs)) {
    if (!output || typeof output !== 'object' || typeof output.path !== 'string'
        || !Number.isSafeInteger(output.bytes) || output.bytes < 0
        || !/^[a-f0-9]{64}$/i.test(output.sha256 || '')) {
      throw new Error('CURRENT_ENGINE output ' + name + ' must declare path, bytes and SHA-256');
    }
    if (actual.has(output.path)) throw new Error('Duplicate CURRENT_ENGINE output path: ' + output.path);
    actual.set(output.path, output);
  }
  if (JSON.stringify([...actual.keys()].sort()) !== JSON.stringify(expectedPaths)) {
    throw new Error('CURRENT_ENGINE must identify exactly the maintained build targets');
  }

  for (const relativePath of expectedPaths) {
    const absolutePath = path.resolve(root, relativePath);
    if (!absolutePath.startsWith(root + path.sep)) {
      throw new Error('Generated output path escapes the repository: ' + relativePath);
    }
    const identity = actual.get(relativePath);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      throw new Error('Generated build output is missing: ' + relativePath);
    }
    const stat = fs.statSync(absolutePath);
    if (stat.size !== identity.bytes) {
      throw new Error('Generated build output byte count mismatch for ' + relativePath);
    }
    const actualSha = digestFile(absolutePath);
    if (actualSha !== identity.sha256) {
      throw new Error('Generated build output SHA-256 mismatch for ' + relativePath);
    }
  }
  return true;
}

function runNode(label, args) {
  process.stdout.write(`\n=== ${label} ===\n`);
  const result = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
  if (result.error) throw new Error(`${label} could not start: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit ${Number.isInteger(result.status) ? result.status : 1}`);
  }
}

function main() {
  runNode('Registered source integrity contract', ['tests/verify-source-integrity-contract.cjs']);
  runNode('Registered source module verification', ['scripts/verify-source-integrity.js']);
  verifyCurrentEngineOutputs();
  for (const target of BUILD_TARGETS) {
    runNode(`Syntax check ${target.output}`, ['--check', target.output]);
  }
  process.stdout.write('\nPASS source integrity, CURRENT_ENGINE output identities and syntax\n');
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write((error.stack || error.message) + '\n');
    process.exitCode = 1;
  }
}

module.exports = { BUILD_TARGETS, verifyCurrentEngineOutputs };
