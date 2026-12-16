'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { verifySourceIntegrity } = require('../scripts/verify-source-integrity.js');

function digest(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-source-integrity-'));
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.mkdirSync(path.join(root, 'src'), { recursive: true });

  const source = 'module.exports = 7;\n';
  fs.writeFileSync(path.join(root, 'src', 'example.js'), source);
  fs.writeFileSync(path.join(root, 'build', 'module-registry.json'), JSON.stringify({
    schema: 'test.module.registry.v1',
    modules: [{
      id: 'src/example.js',
      bytes: Buffer.byteLength(source),
      sha256: digest(source)
    }]
  }));

  return { root, source };
}

function run() {
  const { root, source } = fixture();
  let outsideRoot;
  try {
    const valid = verifySourceIntegrity(root);
    assert.deepEqual(valid.failures, []);
    assert.equal(valid.verifiedModules, 1);

    fs.writeFileSync(path.join(root, 'src', 'example.js'), source + '// changed\n');
    let result = verifySourceIntegrity(root);
    assert.ok(result.failures.some(row =>
      row.id === 'src/example.js' && row.reason === 'byte_count_mismatch'));

    const changed = source + '// changed\n';
    const registryPath = path.join(root, 'build', 'module-registry.json');
    fs.writeFileSync(registryPath, JSON.stringify({
      modules: [{ id: 'src/example.js', bytes: Buffer.byteLength(changed), sha256: digest(source) }]
    }));
    result = verifySourceIntegrity(root);
    assert.ok(result.failures.some(row =>
      row.id === 'src/example.js' && row.reason === 'identity_mismatch'));

    fs.writeFileSync(registryPath, JSON.stringify({
      modules: [{ id: '../outside.js', bytes: 1, sha256: digest('x') }]
    }));
    result = verifySourceIntegrity(root);
    assert.ok(result.failures.some(row =>
      row.id === '../outside.js' && row.reason === 'invalid_repository_relative_path'));

    outsideRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-outside-source-'));
    const outsideFile = path.join(outsideRoot, 'external.js');
    fs.writeFileSync(outsideFile, 'outside');
    fs.rmSync(path.join(root, 'src', 'example.js'));
    fs.symlinkSync(outsideFile, path.join(root, 'src', 'example.js'));
    fs.writeFileSync(registryPath, JSON.stringify({
      modules: [{ id: 'src/example.js', bytes: 7, sha256: digest('outside') }]
    }));
    result = verifySourceIntegrity(root);
    assert.ok(result.failures.some(row =>
      row.id === 'src/example.js' && row.reason === 'invalid_repository_relative_path'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    if (outsideRoot) fs.rmSync(outsideRoot, { recursive: true, force: true });
  }
  process.stdout.write('Registered source integrity contract tests passed\n');
}

run();
