'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  parseArguments,
  refreshSourceManifests
} = require('../scripts/refresh-source-manifests.js');

function digest(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-manifest-contract-'));
try {
  for (const directory of ['build', 'data', 'src', 'runtime']) {
    fs.mkdirSync(path.join(root, directory), { recursive: true });
  }

  const oldSource = 'module.exports = 7;\n';
  const data = '{"version":1}\n';
  const updatedSource = 'module.exports = 8; // updated\n';
  const updatedData = '{"version":2}\n';

  fs.writeFileSync(path.join(root, 'src/old.js'), oldSource);
  fs.writeFileSync(path.join(root, 'data/rules.json'), data);
  fs.writeFileSync(path.join(root, 'runtime/new.js'), 'module.exports = 9;\n');
  fs.writeFileSync(path.join(root, 'build/module-registry.json'), JSON.stringify({
    schema: 'test.module.registry.v1',
    engine: { version: 'R508', bytes: 123, sha256: 'a'.repeat(64) },
    modularization: { browserDecisionEntry: 'src/legacy-runtime.js' },
    modules: [
      { id: 'data/rules.json', oldId: null, type: 'json', bytes: Buffer.byteLength(data), sha256: digest(data) },
      { id: 'src/old.js', oldId: 'src/legacy-old.js', type: 'js', bytes: Buffer.byteLength(oldSource), sha256: digest(oldSource) }
    ]
  }, null, 2) + '\n');
  fs.writeFileSync(path.join(root, 'SHA256SUMS_SOURCE.txt'),
    digest(data) + '  data/rules.json\n' + digest(oldSource) + '  src/old.js\n');

  fs.writeFileSync(path.join(root, 'src/old.js'), updatedSource);
  fs.writeFileSync(path.join(root, 'data/rules.json'), updatedData);

  const options = parseArguments([
    '--add', 'runtime/new.js', '--old-id', 'src/legacy-runtime.js',
    '--remove', 'src/old.js'
  ]);
  assert.deepEqual(options, {
    add: ['runtime/new.js'],
    remove: ['src/old.js'],
    oldIds: { 'runtime/new.js': 'src/legacy-runtime.js' }
  });

  const result = refreshSourceManifests(root, options);
  assert.equal(result.registeredModules, 2);
  assert.equal(result.added, 1);
  assert.equal(result.removed, 1);

  const registry = JSON.parse(fs.readFileSync(path.join(root, 'build/module-registry.json'), 'utf8'));
  assert.deepEqual(registry.engine, { version: 'R508', bytes: 123, sha256: 'a'.repeat(64) });
  assert.deepEqual(registry.modularization, { browserDecisionEntry: 'runtime/new.js' });
  assert.deepEqual(registry.modules.map(row => row.id), ['data/rules.json', 'runtime/new.js']);

  const dataRow = registry.modules.find(row => row.id === 'data/rules.json');
  assert.equal(dataRow.bytes, Buffer.byteLength(updatedData));
  assert.equal(dataRow.sha256, digest(updatedData));

  const addedRow = registry.modules.find(row => row.id === 'runtime/new.js');
  assert.equal(addedRow.oldId, 'src/legacy-runtime.js');
  assert.equal(addedRow.type, 'js');
  assert.equal(addedRow.added, true);
  assert.equal(addedRow.sha256, digest('module.exports = 9;\n'));

  const expectedSums = registry.modules
    .map(row => ({ id: row.id, sha256: row.sha256 }))
    .sort((left, right) => left.sha256.localeCompare(right.sha256) || left.id.localeCompare(right.id))
    .map(row => row.sha256 + '  ' + row.id);
  assert.equal(fs.readFileSync(path.join(root, 'SHA256SUMS_SOURCE.txt'), 'utf8'), expectedSums.join('\n') + '\n');

  assert.throws(() => refreshSourceManifests(root, { add: ['../escape.js'] }), /normalized repository-relative/);
  assert.throws(() => refreshSourceManifests(root, { add: ['ui/panel.js'] }), /outside the registered Engine roots/);
  assert.throws(() => refreshSourceManifests(root, { add: ['runtime/missing.js'] }), /ENOENT/);
  assert.throws(() => parseArguments(['--old-id', 'src/orphan.js']), /immediately follow/);
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log('Source manifest refresh contract tests passed');
