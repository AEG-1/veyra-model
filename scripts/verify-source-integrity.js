'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_ROOT = path.resolve(__dirname, '..');

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function pathEntryExists(file) {
  try {
    fs.lstatSync(file);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    return true;
  }
}

function resolveContainedPath(root, relativePath) {
  if (typeof relativePath !== 'string' || !relativePath || path.isAbsolute(relativePath)) return null;

  const rootPath = path.resolve(root);
  const resolved = path.resolve(rootPath, relativePath);
  if (resolved === rootPath || !resolved.startsWith(rootPath + path.sep)) return null;

  let realRoot;
  try {
    realRoot = fs.realpathSync(rootPath);
  } catch {
    return null;
  }

  // Resolve the nearest existing entry, including symlinks and dangling symlinks.
  // A repository-local symlink must not redirect verification outside the checkout.
  let existing = resolved;
  while (!pathEntryExists(existing)) {
    const parent = path.dirname(existing);
    if (parent === existing) return null;
    existing = parent;
  }

  let realExisting;
  try {
    realExisting = fs.realpathSync(existing);
  } catch {
    return null;
  }

  if (realExisting !== realRoot && !realExisting.startsWith(realRoot + path.sep)) return null;
  return path.resolve(realExisting, path.relative(existing, resolved));
}

function verifyFileIdentity(root, failures, { id, relativePath, expectedSha256, expectedBytes }) {
  const file = resolveContainedPath(root, relativePath);
  if (!file) {
    failures.push({ id, reason: 'invalid_repository_relative_path' });
    return false;
  }
  if (typeof expectedSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(expectedSha256)) {
    failures.push({ id, reason: 'invalid_expected_sha256' });
    return false;
  }
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    failures.push({ id, reason: 'missing' });
    return false;
  }

  const stat = fs.statSync(file);
  if (Number.isInteger(expectedBytes) && stat.size !== expectedBytes) {
    failures.push({ id, reason: 'byte_count_mismatch', expectedBytes, actualBytes: stat.size });
    return false;
  }

  const actualSha256 = sha256(fs.readFileSync(file));
  if (actualSha256.toLowerCase() !== expectedSha256.toLowerCase()) {
    failures.push({ id, reason: 'identity_mismatch', expectedSha256, actualSha256 });
    return false;
  }
  return true;
}

function readJson(root, relativePath, failures, id) {
  const file = resolveContainedPath(root, relativePath);
  if (!file) {
    failures.push({ id, reason: 'invalid_repository_relative_path' });
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    failures.push({ id, reason: 'unreadable_or_invalid_json', message: error.message });
    return null;
  }
}

/**
 * Verify registered Engine source/data modules only.
 *
 * Documentation and operating-plan text are intentionally not hashed or treated
 * as build inputs. Plan authority is protected review/merge, not a rolling digest.
 */
function verifySourceIntegrity(repositoryRoot = DEFAULT_ROOT) {
  const root = path.resolve(repositoryRoot);
  const failures = [];
  const registry = readJson(root, 'build/module-registry.json', failures, 'build/module-registry.json');

  let verifiedModules = 0;
  if (registry && !Array.isArray(registry.modules)) {
    failures.push({ id: 'build/module-registry.json', reason: 'modules_must_be_array' });
  } else if (registry) {
    for (const row of registry.modules) {
      if (!row || typeof row !== 'object') {
        failures.push({ id: 'build/module-registry.json', reason: 'invalid_module_entry' });
        continue;
      }
      const ok = verifyFileIdentity(root, failures, {
        id: row.id,
        relativePath: row.id,
        expectedSha256: row.sha256,
        expectedBytes: row.bytes
      });
      if (ok) verifiedModules += 1;
    }
  }

  return { failures, verifiedModules };
}

if (require.main === module) {
  const result = verifySourceIntegrity();
  if (result.failures.length) {
    console.error(JSON.stringify(result.failures, null, 2));
    process.exitCode = 1;
  } else {
    console.log(`verified ${result.verifiedModules} registered Engine source/data modules`);
  }
}

module.exports = { verifySourceIntegrity };
