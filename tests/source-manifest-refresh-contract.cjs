'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  parseArguments,
  refreshSourceManifests,
  deriveCiRefreshOptions,
  refreshSourceManifestsFromInventory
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
  const committedRegistrySnapshot = fs.readFileSync(path.join(root, 'build/module-registry.json'), 'utf8');
  const committedSumsSnapshot = fs.readFileSync(path.join(root, 'SHA256SUMS_SOURCE.txt'), 'utf8');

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


  fs.mkdirSync(path.join(root, 'config'), { recursive: true });
  const inventoryPath = path.join(root, 'config/engine-module-inventory.json');
  const writeInventory = modules => fs.writeFileSync(inventoryPath, JSON.stringify({
    schema: 'veyra.engine.module_path_inventory.v1',
    modules: modules.slice().sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  }, null, 2) + '\n');

  const originalRegistry = committedRegistrySnapshot;
  const originalSums = committedSumsSnapshot;
  writeInventory([
    { id: 'data/rules.json', oldId: null, type: 'json' },
    { id: 'src/old.js', oldId: 'src/legacy-old.js', type: 'js' }
  ]);

  const { refreshSourceManifestsForCi, validateModuleInventoryDiff } =
    require('../scripts/refresh-source-manifests.js');
  const addedModuleContents = 'module.exports = 9;\n';
  fs.writeFileSync(path.join(root, 'runtime/new.js'), addedModuleContents);
  writeInventory([
    { id: 'data/rules.json', oldId: null, type: 'json' },
    { id: 'runtime/new.js', oldId: null, type: 'js' },
    { id: 'src/old.js', oldId: 'src/legacy-old.js', type: 'js' }
  ]);
  const firstPrDiff = ['A', 'runtime/new.js'].join(String.fromCharCode(9));
  assert.equal(validateModuleInventoryDiff(firstPrDiff, require('../scripts/refresh-source-manifests.js')
    .readModulePathInventory(root)), true);
  refreshSourceManifestsForCi(root, { diffText: firstPrDiff });
  let refreshed = JSON.parse(fs.readFileSync(path.join(root, 'build/module-registry.json'), 'utf8'));
  assert.ok(refreshed.modules.some(row => row.id === 'runtime/new.js'),
    'newly added source dependency must be built from the durable inventory');

  // Simulate merge: generated manifests are not committed, so the next branch
  // starts from the old committed registry while the durable inventory persists.
  fs.writeFileSync(path.join(root, 'build/module-registry.json'), originalRegistry);
  fs.writeFileSync(path.join(root, 'SHA256SUMS_SOURCE.txt'), originalSums);
  const laterUnrelatedDiff = ['M', 'src/old.js'].join(String.fromCharCode(9));
  refreshSourceManifestsForCi(root, { diffText: laterUnrelatedDiff });
  refreshed = JSON.parse(fs.readFileSync(path.join(root, 'build/module-registry.json'), 'utf8'));
  assert.deepEqual(refreshed.modules.map(row => row.id), [
    'data/rules.json', 'runtime/new.js', 'src/old.js'
  ]);
  assert.equal(refreshed.modules.find(row => row.id === 'runtime/new.js').sha256,
    digest(addedModuleContents),
    'a later unrelated build must still include a module added by a previously merged change');

  // Rename and delete handling is durable and explicit; the path/type inventory
  // records the prior identity, but generated bytes and digests remain ephemeral.
  fs.renameSync(path.join(root, 'src/old.js'), path.join(root, 'src/renamed.js'));
  writeInventory([
    { id: 'data/rules.json', oldId: null, type: 'json' },
    { id: 'runtime/new.js', oldId: null, type: 'js' },
    { id: 'src/renamed.js', oldId: 'src/old.js', type: 'js' }
  ]);
  const renameAndDeleteDiff = ['R100', 'src/old.js', 'src/renamed.js'].join(String.fromCharCode(9))
    + String.fromCharCode(10)
    + ['D', 'src/old.js'].join(String.fromCharCode(9));
  assert.equal(validateModuleInventoryDiff(renameAndDeleteDiff,
    require('../scripts/refresh-source-manifests.js').readModulePathInventory(root)), true);
  refreshSourceManifestsForCi(root, { diffText: renameAndDeleteDiff });
  refreshed = JSON.parse(fs.readFileSync(path.join(root, 'build/module-registry.json'), 'utf8'));
  assert.equal(refreshed.modules.some(row => row.id === 'src/old.js'), false);
  assert.equal(refreshed.modules.find(row => row.id === 'src/renamed.js').oldId, 'src/old.js');
  assert.throws(() => validateModuleInventoryDiff(
    ['A', 'src/missing-module.js'].join(String.fromCharCode(9)),
    require('../scripts/refresh-source-manifests.js').readModulePathInventory(root)
  ), /missing from durable inventory/);

  // The separately packaged userscript browser entry is covered by the
  // userscript provenance manifest, not the Engine/headless module inventory.

// The R173 runtime simulator identity must follow the exact registered source
// bytes. Both the explicit refresh path and the CI inventory refresh path use
// this one generator, so a simulator edit cannot leave training receipts with
// a stale implementation digest.
{
  const simulatorRoot = path.join(root, 'r173-simulator-identity');
  for (const directory of ['build', 'data', 'src']) {
    fs.mkdirSync(path.join(simulatorRoot, directory), { recursive: true });
  }
  const moduleId = 'src/strategy/strategic_counterfactual_runner.js';
  const manifestId = 'data/r173_simulator_identity.json';
  const initialRunner = `const SIMULATION_VERSION = 'r421_test_fixture_v1';\nmodule.exports = "initial";\n`;
  const refreshedRunner = `const SIMULATION_VERSION = 'r422_test_fixture_v2';\nmodule.exports = "updated";\n`;
  const ciRunner = `const SIMULATION_VERSION = 'r423_test_fixture_ci_v3';\nmodule.exports = "ci-updated";\n`;
  const writeRunner = value => {
    const sourcePath = path.join(simulatorRoot, moduleId);
    fs.mkdirSync(path.dirname(sourcePath), { recursive: true });
    fs.writeFileSync(sourcePath, value);
  };
  const identity = {
    schema: 'veyra.r173_simulator_identity_manifest.v1',
    id: 'veyra-strategic-counterfactual-runner',
    version: 'r421_test_fixture_v1',
    sourceModuleId: moduleId,
    sourceSha256: digest('stale source identity'),
    configurationSchema: 'veyra.r173_simulator_engine_configuration.v1',
    scope: 'implementation_semantics_only'
  };
  writeRunner(initialRunner);
  fs.writeFileSync(path.join(simulatorRoot, manifestId), JSON.stringify(identity, null, 2) + '\n');
  const manifestRow = {
    id: manifestId,
    oldId: null,
    type: 'json',
    bytes: Buffer.byteLength(JSON.stringify(identity, null, 2) + '\n'),
    sha256: digest(JSON.stringify(identity, null, 2) + '\n')
  };
  const runnerRow = {
    id: moduleId,
    oldId: null,
    type: 'js',
    bytes: Buffer.byteLength(initialRunner),
    sha256: digest(initialRunner)
  };
  fs.writeFileSync(path.join(simulatorRoot, 'build/module-registry.json'), JSON.stringify({
    schema: 'test.module.registry.v1',
    modules: [manifestRow, runnerRow]
  }, null, 2) + '\n');
  fs.writeFileSync(path.join(simulatorRoot, 'SHA256SUMS_SOURCE.txt'),
    [manifestRow, runnerRow].map(row => row.sha256 + '  ' + row.id).join('\n') + '\n');

  const inventory = {
    schema: 'veyra.engine.module_path_inventory.v1',
    modules: [
      { id: manifestId, oldId: null, type: 'json' },
      { id: moduleId, oldId: null, type: 'js' }
    ]
  };
  writeRunner(refreshedRunner);
  refreshSourceManifests(simulatorRoot);
  let refreshedIdentity = JSON.parse(fs.readFileSync(path.join(simulatorRoot, manifestId), 'utf8'));
  let refreshedRegistry = JSON.parse(fs.readFileSync(path.join(simulatorRoot, 'build/module-registry.json'), 'utf8'));
  assert.equal(refreshedIdentity.sourceSha256, digest(refreshedRunner),
    'explicit source refresh updates the R173 simulator source identity');
  assert.equal(refreshedIdentity.version, 'r422_test_fixture_v2',
    'explicit source refresh updates the R173 semantic simulator version');
  assert.equal(refreshedRegistry.modules.find(row => row.id === moduleId).sha256, digest(refreshedRunner));
  assert.equal(refreshedRegistry.modules.find(row => row.id === manifestId).sha256,
    digest(fs.readFileSync(path.join(simulatorRoot, manifestId))),
    'the manifest module digest is calculated after its simulator identity has been refreshed');

  writeRunner(ciRunner);
  refreshSourceManifestsFromInventory(simulatorRoot, inventory);
  refreshedIdentity = JSON.parse(fs.readFileSync(path.join(simulatorRoot, manifestId), 'utf8'));
  refreshedRegistry = JSON.parse(fs.readFileSync(path.join(simulatorRoot, 'build/module-registry.json'), 'utf8'));
  assert.equal(refreshedIdentity.sourceSha256, digest(ciRunner),
    'CI inventory refresh updates the R173 simulator source identity');
  assert.equal(refreshedIdentity.version, 'r423_test_fixture_ci_v3',
    'CI inventory refresh updates the R173 semantic simulator version');
  assert.equal(refreshedRegistry.modules.find(row => row.id === moduleId).sha256, digest(ciRunner));
  assert.equal(refreshedRegistry.modules.find(row => row.id === manifestId).sha256,
    digest(fs.readFileSync(path.join(simulatorRoot, manifestId))),
    'CI refresh records the final manifest bytes after the identity update');
}

  const browserEntryDiff = ['M', 'src/userscript/entry.js'].join(String.fromCharCode(9));
  assert.equal(validateModuleInventoryDiff(browserEntryDiff,
    require('../scripts/refresh-source-manifests.js').readModulePathInventory(root)), true,
  'editing the browser userscript entry does not require an Engine inventory row');

  const missingCoreModification = ['M', 'src/core/engine.js'].join(String.fromCharCode(9));
  assert.throws(() => validateModuleInventoryDiff(missingCoreModification,
    require('../scripts/refresh-source-manifests.js').readModulePathInventory(root)),
  /Changed Engine module is missing from durable inventory/,
  'modified bundled Engine modules still require durable inventory registration');

  const missingCoreAddition = ['A', 'src/core/new-engine-module.js'].join(String.fromCharCode(9));
  assert.throws(() => validateModuleInventoryDiff(missingCoreAddition,
    require('../scripts/refresh-source-manifests.js').readModulePathInventory(root)),
  /New Engine module is missing from durable inventory/,
  'new bundled Engine modules still require durable inventory registration');


} finally {
  fs.rmSync(root, { recursive: true, force: true });
}

console.log('Source manifest refresh contract tests passed');
