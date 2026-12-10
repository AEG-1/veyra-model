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

function runNode(label, args) {
  process.stdout.write(`\n=== ${label} ===\n`);
  const result = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
  if (result.error) throw new Error(`${label} could not start: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit ${Number.isInteger(result.status) ? result.status : 1}`);
  }
}

function digestFile(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function verifyDistChecksums() {
  const sumsPath = path.join(ROOT, 'build/SHA256SUMS_DIST.txt');
  const lines = fs.readFileSync(sumsPath, 'utf8').split(/\r?\n/).filter(Boolean);
  const expectedPaths = BUILD_TARGETS.map(target => target.output).sort();
  const actual = new Map();
  for (const line of lines) {
    const match = /^([a-f0-9]{64})  (dist\/[A-Za-z0-9._/-]+)$/.exec(line);
    if (!match) throw new Error(`Invalid generated-output checksum row: ${line}`);
    const [, sha256, relativePath] = match;
    if (actual.has(relativePath)) throw new Error(`Duplicate generated-output checksum: ${relativePath}`);
    actual.set(relativePath, sha256);
  }
  if (JSON.stringify([...actual.keys()].sort()) !== JSON.stringify(expectedPaths)) {
    throw new Error('Generated-output checksum inventory must contain exactly the three maintained build targets');
  }

  for (const relativePath of expectedPaths) {
    const absolutePath = path.join(ROOT, relativePath);
    const expected = actual.get(relativePath);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      throw new Error(`Generated build output is missing: ${relativePath}`);
    }
    const actualSha = digestFile(absolutePath);
    if (actualSha !== expected) {
      throw new Error(`Generated build output checksum mismatch for ${relativePath}: expected ${expected}, got ${actualSha}`);
    }
  }
}

function main() {
  runNode('Registered source integrity contract', ['tests/verify-source-integrity-contract.cjs']);
  runNode('Registered source module verification', ['scripts/verify-source-integrity.js']);
  for (const target of BUILD_TARGETS) {
    runNode(`Deterministic ${target.name} build`, ['scripts/build-headless-runtime.js', target.name]);
  }
  verifyDistChecksums();
  process.stdout.write('\nGenerated output checksums match build/SHA256SUMS_DIST.txt\n');
  for (const target of BUILD_TARGETS) {
    runNode(`Syntax check ${target.output}`, ['--check', target.output]);
  }
  process.stdout.write('\nPASS source registry, deterministic builds, generated checksums and syntax\n');
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { BUILD_TARGETS, verifyDistChecksums };
