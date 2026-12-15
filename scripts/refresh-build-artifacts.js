'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { BUILD_TARGETS } = require('./verify-build-artifacts.js');

const ROOT = path.resolve(__dirname, '..');

function runNode(label, args) {
  process.stdout.write(`\n=== ${label} ===\n`);
  const result = spawnSync(process.execPath, args, { cwd: ROOT, stdio: 'inherit' });
  if (result.error) throw new Error(`${label} could not start: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${label} failed with exit ${Number.isInteger(result.status) ? result.status : 1}`);
  }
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

function collectBuildIdentities(repositoryRoot, buildTargets) {
  if (!Array.isArray(buildTargets) || buildTargets.length === 0) {
    throw new Error('The maintained build target list must be nonempty');
  }
  const root = path.resolve(repositoryRoot);
  const seenPaths = new Set();

  return buildTargets.map(target => {
    if (!target || typeof target.output !== 'string' || !target.output.startsWith('dist/')) {
      throw new Error('Every maintained build target must name a dist/ output');
    }
    if (seenPaths.has(target.output)) {
      throw new Error(`Duplicate maintained build target: ${target.output}`);
    }
    seenPaths.add(target.output);

    const absolutePath = path.resolve(root, target.output);
    if (!absolutePath.startsWith(`${root}${path.sep}`)) {
      throw new Error(`Generated build target escapes the repository: ${target.output}`);
    }
    const stat = fs.lstatSync(absolutePath);
    if (!stat.isFile() || stat.isSymbolicLink()) {
      throw new Error(`Expected generated build output to be a regular file: ${target.output}`);
    }
    const bytes = fs.readFileSync(absolutePath);
    return {
      name: target.name,
      path: target.output,
      bytes: bytes.byteLength,
      sha256: crypto.createHash('sha256').update(bytes).digest('hex')
    };
  });
}

function refreshedManifestText(repositoryRoot, identities) {
  const manifestPath = path.join(repositoryRoot, 'work/CURRENT_ENGINE.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const engine = manifest?.engine;
  if (!engine || typeof engine !== 'object' || Array.isArray(engine)) {
    throw new Error('work/CURRENT_ENGINE.json must contain engine metadata');
  }
  if (typeof engine.moduleRegistry !== 'string' || !engine.moduleRegistry.trim()) {
    throw new Error('work/CURRENT_ENGINE.json must name engine.moduleRegistry');
  }
  const registryPath = path.resolve(repositoryRoot, engine.moduleRegistry);
  const repositoryPath = path.resolve(repositoryRoot);
  if (!registryPath.startsWith(`${repositoryPath}${path.sep}`)) {
    throw new Error('CURRENT_ENGINE module registry must remain inside the repository');
  }
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)
      || !Array.isArray(registry.modules)) {
    throw new Error('CURRENT_ENGINE module registry must contain a modules array');
  }
  engine.registeredModules = registry.modules.length;

  const outputs = engine.outputs;
  if (!outputs || typeof outputs !== 'object' || Array.isArray(outputs)) {
    throw new Error('work/CURRENT_ENGINE.json must contain engine.outputs');
  }

  const targetPaths = new Set(identities.map(identity => identity.path));
  const outputByPath = new Map();
  for (const output of Object.values(outputs)) {
    if (!output || typeof output !== 'object' || Array.isArray(output)
        || typeof output.path !== 'string') {
      throw new Error('Every CURRENT_ENGINE output entry must name a generated path');
    }
    if (!targetPaths.has(output.path)) {
      throw new Error(`CURRENT_ENGINE contains an output outside the maintained build targets: ${output.path}`);
    }
    if (outputByPath.has(output.path)) {
      throw new Error(`CURRENT_ENGINE contains a duplicate output path: ${output.path}`);
    }
    outputByPath.set(output.path, output);
  }
  if (outputByPath.size !== identities.length) {
    throw new Error('CURRENT_ENGINE output inventory must match the maintained build targets exactly');
  }

  for (const identity of identities) {
    const output = outputByPath.get(identity.path);
    if (!output) {
      throw new Error(`CURRENT_ENGINE is missing the maintained build output: ${identity.path}`);
    }
    output.bytes = identity.bytes;
    output.sha256 = identity.sha256;
  }

  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/**
 * Rebuild identity metadata from the actual generated files.
 *
 * The Engine manifest and dist checksum inventory are one provenance contract:
 * refreshing only the checksum file leaves build-release-plan07-contract.cjs
 * correctly failing on stale CURRENT_ENGINE byte/hash identities. Validate the
 * entire output map before writing either file, then replace both atomically
 * at the file level. A rerun safely repairs an interrupted refresh.
 */
function refreshBuildMetadata(repositoryRoot = ROOT, buildTargets = BUILD_TARGETS) {
  const root = path.resolve(repositoryRoot);
  const identities = collectBuildIdentities(root, buildTargets);
  const manifestText = refreshedManifestText(root, identities);
  const checksumText = `${identities.map(identity => `${identity.sha256}  ${identity.path}`).join('\n')}\n`;

  writeAtomic(path.join(root, 'build/SHA256SUMS_DIST.txt'), checksumText);
  writeAtomic(path.join(root, 'work/CURRENT_ENGINE.json'), manifestText);
  return identities;
}

// Keep the previous helper name for callers while making the full provenance
// synchronization its behavior; a checksum-only refresh is no longer valid.
function refreshDistChecksums(repositoryRoot = ROOT, buildTargets = BUILD_TARGETS) {
  return refreshBuildMetadata(repositoryRoot, buildTargets);
}

function main(argv = process.argv.slice(2)) {
  runNode('Refresh registered source manifest and source checksums', [
    'scripts/refresh-source-manifests.js', ...argv
  ]);
  runNode('Verify refreshed source registry', ['scripts/verify-source-integrity.js']);
  for (const target of BUILD_TARGETS) {
    runNode(`Rebuild ${target.name}`, ['scripts/build-headless-runtime.js', target.name]);
  }
  refreshBuildMetadata();
  for (const target of BUILD_TARGETS) {
    runNode(`Syntax check ${target.output}`, ['--check', target.output]);
  }
  process.stdout.write(
    '\nPASS build refresh: source registry, source checksums, three deterministic targets, '
    + 'generated checksums, CURRENT_ENGINE output identities and syntax\n'
  );
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`${error.stack || error.message}\n`);
    process.exitCode = 1;
  }
}

module.exports = { refreshBuildMetadata, refreshDistChecksums };
