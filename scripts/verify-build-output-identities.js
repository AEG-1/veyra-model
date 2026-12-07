'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'work/CURRENT_ENGINE.json');
const CHECKSUM_PATH = path.join(ROOT, 'build/SHA256SUMS_DIST.txt');

const EXPECTED_OUTPUTS = Object.freeze({
  mechanicsKernel: 'dist/veyra-engine-kernel-r508.cjs',
  browserDecisionKernel: 'dist/veyra-player-decision-kernel-r508.js',
  headlessRuntime: 'dist/veyra-headless-runtime-r508.cjs'
});
const SHA256 = /^[a-f0-9]{64}$/;

function fail(message) {
  process.stderr.write('build output identity verification failed: ' + message + '\n');
  process.exitCode = 1;
}

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function readJson(filePath, label) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(label + ' could not be read as JSON: ' + error.message);
  }
}

function parseChecksumFile(filePath) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean);
  const entries = new Map();
  for (const line of lines) {
    const match = line.match(/^([a-f0-9]{64})\s+\*?(.+)$/);
    if (!match || entries.has(match[2])) {
      throw new Error('distribution checksum sidecar has an invalid or duplicate row');
    }
    entries.set(match[2], match[1]);
  }
  return entries;
}

function verifyBuildOutputIdentities() {
  const manifest = readJson(MANIFEST_PATH, 'CURRENT_ENGINE manifest');
  const outputs = manifest.outputs;
  if (!outputs || typeof outputs !== 'object' || Array.isArray(outputs)) {
    throw new Error('CURRENT_ENGINE outputs map is missing or invalid');
  }

  const declaredKeys = Object.keys(outputs).sort();
  const expectedKeys = Object.keys(EXPECTED_OUTPUTS).sort();
  if (declaredKeys.length !== expectedKeys.length
      || declaredKeys.some((key, index) => key !== expectedKeys[index])) {
    throw new Error('CURRENT_ENGINE outputs must name exactly the three registered build targets');
  }

  const sidecar = parseChecksumFile(CHECKSUM_PATH);
  if (sidecar.size !== expectedKeys.length) {
    throw new Error('distribution checksum sidecar must contain exactly three generated targets');
  }

  for (const key of expectedKeys) {
    const descriptor = outputs[key];
    const expectedPath = EXPECTED_OUTPUTS[key];
    if (!descriptor || descriptor.path !== expectedPath
        || !Number.isSafeInteger(descriptor.bytes) || descriptor.bytes <= 0
        || typeof descriptor.sha256 !== 'string' || !SHA256.test(descriptor.sha256)) {
      throw new Error('CURRENT_ENGINE ' + key + ' path/byte-count/SHA-256 descriptor is invalid');
    }

    const absolutePath = path.resolve(ROOT, expectedPath);
    const relativePath = path.relative(ROOT, absolutePath);
    if (!relativePath || relativePath.startsWith('..' + path.sep) || path.isAbsolute(relativePath)) {
      throw new Error('generated output escaped the repository: ' + expectedPath);
    }
    const bytes = fs.readFileSync(absolutePath);
    const actualHash = sha256(bytes);
    if (bytes.length !== descriptor.bytes) {
      throw new Error(key + ' byte-count mismatch: manifest=' + descriptor.bytes + ', actual=' + bytes.length + ', actual SHA-256=' + actualHash);
    }
    if (actualHash !== descriptor.sha256) {
      throw new Error(key + ' SHA-256 mismatch: manifest=' + descriptor.sha256 + ', actual=' + actualHash);
    }
    if (sidecar.get(expectedPath) !== descriptor.sha256) {
      throw new Error(key + ' SHA-256 differs from build/SHA256SUMS_DIST.txt');
    }
    process.stdout.write(key + ': ' + bytes.length + ' bytes; SHA-256 ' + actualHash + ' verified\n');
  }
}

try {
  verifyBuildOutputIdentities();
} catch (error) {
  fail(error.message);
}
