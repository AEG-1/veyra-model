'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const DEFAULT_ROOT = path.resolve(__dirname, '..');
const REGISTRY_PATH = 'build/module-registry.json';
const SOURCE_SUMS_PATH = 'SHA256SUMS_SOURCE.txt';
const R173_SIMULATOR_IDENTITY_PATH = 'data/r173_simulator_identity.json';
const R173_SIMULATOR_MODULE_ID = 'src/strategy/strategic_counterfactual_runner.js';
const R173_SIMULATOR_IDENTITY_SCHEMA = 'veyra.r173_simulator_identity_manifest.v1';
const ALLOWED_ROOTS = Object.freeze(['data', 'research', 'runtime', 'src', 'training']);

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function normalizeModulePath(value) {
  if (typeof value !== 'string' || value.length === 0 || value.includes('\\')) {
    throw new Error(`Invalid module path: ${String(value)}`);
  }
  const normalized = path.posix.normalize(value);
  if (normalized !== value || normalized.startsWith('/')
      || normalized.split('/').some(part => part === '.' || part === '..')) {
    throw new Error(`Module path must be a normalized repository-relative path: ${value}`);
  }
  if (!ALLOWED_ROOTS.some(root => normalized.startsWith(`${root}/`))) {
    throw new Error(`Module path is outside the registered Engine roots: ${value}`);
  }
  if (!/\.(?:js|json)$/i.test(normalized)) {
    throw new Error(`Only JavaScript and JSON Engine modules can be registered: ${value}`);
  }
  return normalized;
}

function readRegularModule(root, relativePath) {
  const normalized = normalizeModulePath(relativePath);
  const absolutePath = path.resolve(root, normalized);
  const rootPath = path.resolve(root);
  if (!absolutePath.startsWith(`${rootPath}${path.sep}`)) {
    throw new Error(`Module path escapes the repository: ${relativePath}`);
  }
  const stat = fs.lstatSync(absolutePath);
  if (!stat.isFile() || stat.isSymbolicLink()) {
    throw new Error(`Module must be a regular, non-symlink file: ${relativePath}`);
  }
  const realRoot = fs.realpathSync(rootPath);
  const realFile = fs.realpathSync(absolutePath);
  if (!realFile.startsWith(`${realRoot}${path.sep}`)) {
    throw new Error(`Module resolves outside the repository: ${relativePath}`);
  }
  const bytes = fs.readFileSync(absolutePath);
  return {
    id: normalized,
    bytes: bytes.byteLength,
    sha256: sha256(bytes),
    type: normalized.toLowerCase().endsWith('.json') ? 'json' : 'js'
  };
}

function writeAtomic(filePath, content) {
  const temporaryPath = `${filePath}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(temporaryPath, content, 'utf8');
    fs.renameSync(temporaryPath, filePath);
  } finally {
    if (fs.existsSync(temporaryPath)) fs.rmSync(temporaryPath, { force: true });
  }
}

function comparePaths(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function refreshR173SimulatorIdentityManifest(repositoryRoot, registeredModuleIds) {
  const root = path.resolve(repositoryRoot);
  const file = path.join(root, R173_SIMULATOR_IDENTITY_PATH);
  if (!fs.existsSync(file)) return false;

  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  const expectedKeys = [
    'configurationSchema', 'id', 'schema', 'scope', 'sourceModuleId', 'sourceSha256', 'version'
  ].sort();
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)
      || Object.keys(manifest).sort().join('|') !== expectedKeys.join('|')
      || manifest.schema !== R173_SIMULATOR_IDENTITY_SCHEMA
      || manifest.id !== 'veyra-strategic-counterfactual-runner'
      || manifest.sourceModuleId !== R173_SIMULATOR_MODULE_ID
      || manifest.configurationSchema !== 'veyra.r173_simulator_engine_configuration.v1'
      || manifest.scope !== 'implementation_semantics_only'
      || typeof manifest.version !== 'string' || !manifest.version.trim()
      || !/^[a-f0-9]{64}$/i.test(manifest.sourceSha256 || '')) {
    throw new Error(R173_SIMULATOR_IDENTITY_PATH + ' must contain the exact versioned R173 identity contract');
  }
  if (!registeredModuleIds.has(R173_SIMULATOR_MODULE_ID)) {
    throw new Error(R173_SIMULATOR_MODULE_ID + ' must remain a registered source module for the R173 simulator identity');
  }
  const source = readRegularModule(root, R173_SIMULATOR_MODULE_ID);
  if (source.type !== 'js') {
    throw new Error(R173_SIMULATOR_MODULE_ID + ' must remain a JavaScript source module');
  }
  const sourceText = fs.readFileSync(path.join(root, R173_SIMULATOR_MODULE_ID), 'utf8');
  const versionMatch = sourceText.match(/^\s*const SIMULATION_VERSION = '([^']+)';\s*$/m);
  const sourceVersion = versionMatch?.[1] ?? null;
  if (typeof sourceVersion !== 'string'
      || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(sourceVersion)) {
    throw new Error(R173_SIMULATOR_MODULE_ID + ' must declare one valid const SIMULATION_VERSION string');
  }
  if (manifest.sourceSha256.toLowerCase() !== source.sha256 || manifest.version !== sourceVersion) {
    manifest.sourceSha256 = source.sha256;
    manifest.version = sourceVersion;
    writeAtomic(file, JSON.stringify(manifest, null, 2) + String.fromCharCode(10));
    return true;
  }
  return false;
}

function isEngineModulePath(value) {
  if (typeof value !== 'string') return false;
  const separator = value.indexOf('/');
  if (separator < 1 || !ALLOWED_ROOTS.includes(value.slice(0, separator))) return false;
  // The browser userscript entry is packaged by build-userscript.js and is
  // covered by its own provenance manifest. It is not an Engine/headless
  // module and must not be forced into the durable Engine module inventory.
  if (value.startsWith('src/userscript/')) return false;
  const lower = value.toLowerCase();
  return lower.endsWith('.js') || lower.endsWith('.json');
}



function refreshSourceManifests(repositoryRoot = DEFAULT_ROOT, options = {}) {
  const root = path.resolve(repositoryRoot);
  const registryFile = path.join(root, REGISTRY_PATH);
  const sumsFile = path.join(root, SOURCE_SUMS_PATH);
  const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8'));
  if (!registry || typeof registry !== 'object' || !Array.isArray(registry.modules)) {
    throw new Error(`${REGISTRY_PATH} must contain a modules array`);
  }

  const add = Array.isArray(options.add) ? options.add : [];
  const remove = Array.isArray(options.remove) ? options.remove : [];
  const oldIds = options.oldIds && typeof options.oldIds === 'object' ? options.oldIds : {};
  const modulesById = new Map();
  for (const row of registry.modules) {
    if (!row || typeof row !== 'object' || typeof row.id !== 'string') {
      throw new Error(`${REGISTRY_PATH} contains an invalid module row`);
    }
    const id = normalizeModulePath(row.id);
    if (modulesById.has(id)) throw new Error(`Duplicate module registry entry: ${id}`);
    modulesById.set(id, row);
  }

  for (const value of remove) {
    const id = normalizeModulePath(value);
    if (!modulesById.delete(id)) throw new Error(`Cannot remove an unregistered module: ${id}`);
  }

  for (const value of add) {
    const id = normalizeModulePath(value);
    if (modulesById.has(id)) throw new Error(`Module is already registered: ${id}`);
    const source = readRegularModule(root, id);
    const oldId = Object.prototype.hasOwnProperty.call(oldIds, id) ? oldIds[id] : null;
    if (oldId !== null) normalizeModulePath(oldId);
    modulesById.set(id, {
      id,
      oldId,
      type: source.type,
      bytes: source.bytes,
      sha256: source.sha256,
      added: true
    });
  }

  // Keep path-valued module-registry metadata in sync with explicit source moves.
  // This is intentionally limited to the authoritative browser decision entry
  // field rather than rewriting arbitrary evidence/provenance strings.
  if (registry.modularization && typeof registry.modularization === 'object'
      && typeof registry.modularization.browserDecisionEntry === 'string') {
    const browserEntryMove = Object.entries(oldIds)
      .find(([, oldId]) => oldId === registry.modularization.browserDecisionEntry);
    if (browserEntryMove) registry.modularization.browserDecisionEntry = browserEntryMove[0];
  }

  refreshR173SimulatorIdentityManifest(root, new Set(modulesById.keys()));

  const refreshedModules = [...modulesById.values()]
    .sort((left, right) => comparePaths(left.id, right.id))
    .map(row => {
      const source = readRegularModule(root, row.id);
      if (row.type !== source.type) {
        throw new Error(`Registry type mismatch for ${row.id}: ${row.type} != ${source.type}`);
      }
      return { ...row, bytes: source.bytes, sha256: source.sha256 };
    });

  registry.modules = refreshedModules;
  const registryText = `${JSON.stringify(registry, null, 2)}\n`;
  const checksumRows = refreshedModules
    .map(row => ({ id: row.id, sha256: row.sha256 }))
    .sort((left, right) => comparePaths(left.sha256, right.sha256) || comparePaths(left.id, right.id));
  const sumsText = `${checksumRows.map(row => `${row.sha256}  ${row.id}`).join('\n')}\n`;

  writeAtomic(registryFile, registryText);
  writeAtomic(sumsFile, sumsText);
  return {
    registeredModules: refreshedModules.length,
    added: add.length,
    removed: remove.length,
    registryPath: REGISTRY_PATH,
    checksumsPath: SOURCE_SUMS_PATH
  };
}




const MODULE_INVENTORY_PATH = 'config/engine-module-inventory.json';
const MODULE_INVENTORY_SCHEMA = 'veyra.engine.module_path_inventory.v1';

function readModulePathInventory(repositoryRoot = DEFAULT_ROOT) {
  const root = path.resolve(repositoryRoot);
  const file = path.join(root, MODULE_INVENTORY_PATH);
  const inventory = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!inventory || typeof inventory !== 'object' || Array.isArray(inventory)
      || Object.keys(inventory).sort().join('|') !== 'modules|schema'
      || inventory.schema !== MODULE_INVENTORY_SCHEMA
      || !Array.isArray(inventory.modules)) {
    throw new Error(MODULE_INVENTORY_PATH + ' must contain the versioned modules inventory');
  }
  const seen = new Set();
  let previousId = null;
  const modules = inventory.modules.map((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row)
        || Object.keys(row).sort().join('|') !== 'id|oldId|type') {
      throw new Error(MODULE_INVENTORY_PATH + ' row ' + index
        + ' must contain only id, oldId and type');
    }
    const id = normalizeModulePath(row.id);
    if (seen.has(id)) throw new Error('Duplicate durable Engine module path: ' + id);
    if (previousId !== null && comparePaths(previousId, id) >= 0) {
      throw new Error(MODULE_INVENTORY_PATH + ' modules must be sorted by id');
    }
    seen.add(id);
    previousId = id;
    const expectedType = id.toLowerCase().endsWith('.json') ? 'json' : 'js';
    if (row.type !== expectedType) {
      throw new Error('Durable module type mismatch for ' + id + ': ' + row.type
        + ' != ' + expectedType);
    }
    const oldId = row.oldId === null ? null : normalizeModulePath(row.oldId);
    return Object.freeze({ id, oldId, type: expectedType });
  });
  return Object.freeze({ schema: MODULE_INVENTORY_SCHEMA, modules: Object.freeze(modules) });
}

function validateModuleInventoryDiff(diffText, inventory) {
  const byId = new Map(inventory.modules.map(row => [row.id, row]));
  const isModule = value => typeof value === 'string' && isEngineModulePath(value);
  for (const rawLine of String(diffText || '').split(String.fromCharCode(10)).filter(Boolean)) {
    const line = rawLine.endsWith(String.fromCharCode(13)) ? rawLine.slice(0, -1) : rawLine;
    const [status, first, second] = line.split(String.fromCharCode(9));
    if (!status || !first) throw new Error('Invalid Git name-status row: ' + line);
    if (status.startsWith('R')) {
      const oldPath = first;
      const newPath = second;
      if (!isModule(oldPath) || !isModule(newPath)) continue;
      const row = byId.get(newPath);
      if (!row || row.oldId !== oldPath || byId.has(oldPath)) {
        throw new Error('Durable Engine module inventory must retain rename lineage: '
          + oldPath + ' -> ' + newPath);
      }
    } else if (status === 'A') {
      if (isModule(first) && !byId.has(first)) {
        throw new Error('New Engine module is missing from durable inventory: ' + first);
      }
    } else if (status === 'D') {
      if (isModule(first) && byId.has(first)) {
        throw new Error('Deleted Engine module remains in durable inventory: ' + first);
      }
    } else if (status === 'M' || status === 'T') {
      if (isModule(first) && !byId.has(first)) {
        throw new Error('Changed Engine module is missing from durable inventory: ' + first);
      }
    }
  }
  return true;
}

function refreshSourceManifestsFromInventory(repositoryRoot = DEFAULT_ROOT, inventory = null) {
  const root = path.resolve(repositoryRoot);
  const validatedInventory = inventory || readModulePathInventory(root);
  const registryFile = path.join(root, REGISTRY_PATH);
  const sumsFile = path.join(root, SOURCE_SUMS_PATH);
  const registry = JSON.parse(fs.readFileSync(registryFile, 'utf8'));
  if (!registry || typeof registry !== 'object' || !Array.isArray(registry.modules)) {
    throw new Error(REGISTRY_PATH + ' must contain a modules array');
  }
  refreshR173SimulatorIdentityManifest(root,
    new Set(validatedInventory.modules.map(row => row.id)));
  const modules = validatedInventory.modules.map(row => {
    const source = readRegularModule(root, row.id);
    if (source.type !== row.type) {
      throw new Error('Durable module inventory type mismatch for ' + row.id);
    }
    return {
      id: row.id,
      oldId: row.oldId,
      type: row.type,
      bytes: source.bytes,
      sha256: source.sha256
    };
  });
  if (registry.modularization && typeof registry.modularization === 'object'
      && typeof registry.modularization.browserDecisionEntry === 'string') {
    const moved = validatedInventory.modules.find(row =>
      row.oldId === registry.modularization.browserDecisionEntry);
    if (moved) registry.modularization.browserDecisionEntry = moved.id;
  }
  registry.modules = modules;
  const registryText = JSON.stringify(registry, null, 2) + String.fromCharCode(10);
  const checksumRows = modules
    .map(row => ({ id: row.id, sha256: row.sha256 }))
    .sort((left, right) => comparePaths(left.sha256, right.sha256)
      || comparePaths(left.id, right.id));
  const sumsText = checksumRows.map(row => row.sha256 + '  ' + row.id).join(String.fromCharCode(10))
    + String.fromCharCode(10);
  writeAtomic(registryFile, registryText);
  writeAtomic(sumsFile, sumsText);
  return {
    registeredModules: modules.length,
    added: 0,
    removed: 0,
    inventoryPath: MODULE_INVENTORY_PATH,
    registryPath: REGISTRY_PATH,
    checksumsPath: SOURCE_SUMS_PATH
  };
}

function updateModulePathInventory(repositoryRoot, options) {
  const root = path.resolve(repositoryRoot);
  const current = readModulePathInventory(root);
  const byId = new Map(current.modules.map(row => [row.id, row]));
  for (const value of options.remove || []) {
    const id = normalizeModulePath(value);
    if (!byId.delete(id)) throw new Error('Cannot remove an unregistered durable module: ' + id);
  }
  for (const value of options.add || []) {
    const id = normalizeModulePath(value);
    if (byId.has(id)) throw new Error('Durable module is already registered: ' + id);
    const source = readRegularModule(root, id);
    const oldId = Object.prototype.hasOwnProperty.call(options.oldIds || {}, id)
      ? normalizeModulePath(options.oldIds[id]) : null;
    byId.set(id, { id, oldId, type: source.type });
  }
  const modules = [...byId.values()].sort((a, b) => comparePaths(a.id, b.id));
  const next = { schema: MODULE_INVENTORY_SCHEMA, modules };
  const file = path.join(root, MODULE_INVENTORY_PATH);
  writeAtomic(file, JSON.stringify(next, null, 2) + String.fromCharCode(10));
  return readModulePathInventory(root);
}

function refreshSourceManifestsForCi(repositoryRoot = DEFAULT_ROOT, {
  baseSha = process.env.BASE_SHA,
  headSha = process.env.HEAD_SHA || process.env.GITHUB_SHA || 'HEAD',
  diffText: suppliedDiffText
} = {}) {
  const root = path.resolve(repositoryRoot);
  let diffText = suppliedDiffText ?? '';
  if (suppliedDiffText === undefined
      && typeof baseSha === 'string' && baseSha.trim() && !/^0+$/.test(baseSha)
      && typeof headSha === 'string' && headSha.trim()) {
    diffText = execFileSync('git', [
      'diff', '--find-renames', '--name-status', baseSha, headSha
    ], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  }
  const inventory = readModulePathInventory(root);
  validateModuleInventoryDiff(diffText, inventory);
  return refreshSourceManifestsFromInventory(root, inventory);
}

function parseArguments(argv) {
  const options = { add: [], remove: [], oldIds: {} };
  let mostRecentAdd = null;
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`Expected a path after ${flag}`);
    if (flag === '--add') {
      const id = normalizeModulePath(value);
      options.add.push(id);
      mostRecentAdd = id;
      index += 1;
    } else if (flag === '--old-id') {
      if (!mostRecentAdd) throw new Error('--old-id must immediately follow an --add path');
      options.oldIds[mostRecentAdd] = normalizeModulePath(value);
      mostRecentAdd = null;
      index += 1;
    } else if (flag === '--remove') {
      options.remove.push(normalizeModulePath(value));
      mostRecentAdd = null;
      index += 1;
    } else {
      throw new Error(`Unknown option: ${flag}`);
    }
  }
  return options;
}

function main(argv = process.argv.slice(2)) {
  const manualOptions = parseArguments(argv);
  if (manualOptions.add.length || manualOptions.remove.length || Object.keys(manualOptions.oldIds).length) {
    const inventory = updateModulePathInventory(DEFAULT_ROOT, manualOptions);
    const result = refreshSourceManifestsFromInventory(DEFAULT_ROOT, inventory);
    process.stdout.write(
      `Refreshed ${result.registeredModules} source modules; `
      + `${result.added} added, ${result.removed} removed by explicit options.` + String.fromCharCode(10)
    );
    return result;
  }
  const result = refreshSourceManifestsForCi(DEFAULT_ROOT);
  process.stdout.write(
    `Refreshed ${result.registeredModules} source modules; `
    + `${result.added} added, ${result.removed} removed.\n`
  );
  return result;
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = {
  ALLOWED_ROOTS,
  normalizeModulePath,
  readRegularModule,
  refreshR173SimulatorIdentityManifest,
  refreshSourceManifests,
  parseArguments,
  readModulePathInventory,
  validateModuleInventoryDiff,
  refreshSourceManifestsFromInventory,
  updateModulePathInventory,
  refreshSourceManifestsForCi
};
