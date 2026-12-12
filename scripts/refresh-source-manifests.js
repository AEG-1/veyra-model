'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_ROOT = path.resolve(__dirname, '..');
const REGISTRY_PATH = 'build/module-registry.json';
const SOURCE_SUMS_PATH = 'SHA256SUMS_SOURCE.txt';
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
  const result = refreshSourceManifests(DEFAULT_ROOT, parseArguments(argv));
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
  refreshSourceManifests,
  parseArguments
};
