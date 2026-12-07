'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const DEFAULT_ROOT = path.resolve(__dirname, '..');
const ACTIVE_PLAN_PATH = 'PLAN.md';
const PREDECESSOR_PLAN_PATH = 'history/PLAN_06_LOCKED.md';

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
  // Checking only the lexical path would allow an in-repository symlink to escape
  // the checkout and make the verifier hash files outside the repository.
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

function verifyFileIdentity(root, failures, { id, relativePath, expectedSha256 }) {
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

function verifySourceIntegrity(repositoryRoot = DEFAULT_ROOT) {
  const root = path.resolve(repositoryRoot);
  const failures = [];
  const registry = readJson(root, 'build/module-registry.json', failures, 'build/module-registry.json');
  const manifest = readJson(root, 'work/CURRENT_ENGINE.json', failures, 'work/CURRENT_ENGINE.json');

  let verifiedModules = 0;
  if (registry && !Array.isArray(registry.modules)) {
    failures.push({ id: 'build/module-registry.json', reason: 'modules_must_be_array' });
  } else if (registry) {
    for (const row of registry.modules) {
      const ok = verifyFileIdentity(root, failures, {
        id: row.id,
        relativePath: row.id,
        expectedSha256: row.sha256
      });
      if (ok) {
        const file = resolveContainedPath(root, row.id);
        if (fs.statSync(file).size !== row.bytes) {
          failures.push({ id: row.id, reason: 'byte_count_mismatch', expectedBytes: row.bytes, actualBytes: fs.statSync(file).size });
        } else {
          verifiedModules += 1;
        }
      }
    }
  }

  if (manifest) {
    if (!manifest.plan) {
      failures.push({ id: 'work/CURRENT_ENGINE.json.plan', reason: 'missing_plan_identity' });
    } else {
      if (manifest.plan.path !== ACTIVE_PLAN_PATH) {
        failures.push({
          id: 'work/CURRENT_ENGINE.json.plan.path',
          reason: 'unexpected_plan_path',
          expectedPath: ACTIVE_PLAN_PATH,
          actualPath: manifest.plan.path
        });
      } else {
        verifyFileIdentity(root, failures, {
          id: ACTIVE_PLAN_PATH,
          relativePath: ACTIVE_PLAN_PATH,
          expectedSha256: manifest.plan.sha256
        });
      }

      const predecessor = manifest.plan.predecessor;
      if (!predecessor) {
        failures.push({ id: 'work/CURRENT_ENGINE.json.plan.predecessor', reason: 'missing_predecessor_identity' });
      } else if (predecessor.path !== PREDECESSOR_PLAN_PATH) {
        failures.push({
          id: 'work/CURRENT_ENGINE.json.plan.predecessor.path',
          reason: 'unexpected_predecessor_path',
          expectedPath: PREDECESSOR_PLAN_PATH,
          actualPath: predecessor.path
        });
      } else {
        verifyFileIdentity(root, failures, {
          id: PREDECESSOR_PLAN_PATH,
          relativePath: PREDECESSOR_PLAN_PATH,
          expectedSha256: predecessor.priorSha256
        });
      }
    }
  }

  return {
    failures,
    verifiedModules,
    checkedPlanIdentities: manifest?.plan && manifest.plan.predecessor ? 2 : 0
  };
}

if (require.main === module) {
  const result = verifySourceIntegrity();
  if (result.failures.length) {
    console.error(JSON.stringify(result.failures, null, 2));
    process.exitCode = 1;
  } else {
    console.log(`verified ${result.verifiedModules} extracted source/data modules`);
    console.log('verified active Plan 07 and preserved Plan 06 SHA-256 identities');
  }
}

module.exports = { verifySourceIntegrity };
