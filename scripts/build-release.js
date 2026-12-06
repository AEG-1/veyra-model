'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { collectReleaseBlockers } = require('./release-manifest-guard');

function runReleaseGuard({
  rootDir = path.resolve(__dirname, '..'),
  stderr = process.stderr
} = {}) {
  const planPath = path.join(rootDir, 'PLAN.md');
  const manifestPath = path.join(rootDir, 'qualification/production-release.json');
  const registryPath = path.join(rootDir, 'build/module-registry.json');
  const engineManifestPath = path.join(rootDir, 'work/CURRENT_ENGINE.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const registry = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
  const engineManifest = JSON.parse(fs.readFileSync(engineManifestPath, 'utf8'));
  const actualPlanSha256 = crypto.createHash('sha256').update(fs.readFileSync(planPath)).digest('hex');

  const blockers = collectReleaseBlockers({
    manifest,
    registry,
    engineManifest,
    actualPlanSha256,
    rootDir
  });

  if (blockers.length) {
    stderr.write('Production userscript build blocked by Plan 06 / incomplete integration: '
      + blockers.join(', ') + '\n');
    stderr.write('No release artifact was written. Use build:decision for the browser-portable research decision library, not as a userscript.\n');
    return 2;
  }

  stderr.write('Qualification manifest and integration files are present, but a final userscript assembler/browser test suite is not implemented in this modular source package. No release artifact was written.\n');
  return 3;
}

if (require.main === module) {
  process.exitCode = runReleaseGuard();
}

module.exports = { runReleaseGuard };
