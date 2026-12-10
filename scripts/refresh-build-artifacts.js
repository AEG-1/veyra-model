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

function refreshDistChecksums() {
  const rows = BUILD_TARGETS.map(target => {
    const absolutePath = path.join(ROOT, target.output);
    if (!fs.existsSync(absolutePath) || !fs.statSync(absolutePath).isFile()) {
      throw new Error(`Expected generated build output is missing: ${target.output}`);
    }
    const sha256 = crypto.createHash('sha256').update(fs.readFileSync(absolutePath)).digest('hex');
    return `${sha256}  ${target.output}`;
  });
  fs.writeFileSync(path.join(ROOT, 'build/SHA256SUMS_DIST.txt'), `${rows.join('\n')}\n`, 'utf8');
}

function main(argv = process.argv.slice(2)) {
  runNode('Refresh registered source manifest and source checksums', [
    'scripts/refresh-source-manifests.js', ...argv
  ]);
  runNode('Verify refreshed source registry', ['scripts/verify-source-integrity.js']);
  for (const target of BUILD_TARGETS) {
    runNode(`Rebuild ${target.name}`, ['scripts/build-headless-runtime.js', target.name]);
  }
  refreshDistChecksums();
  for (const target of BUILD_TARGETS) {
    runNode(`Syntax check ${target.output}`, ['--check', target.output]);
  }
  process.stdout.write(
    '\nPASS build refresh: source registry, source checksums, three deterministic targets, '
    + 'generated checksums and syntax\n'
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

module.exports = { refreshDistChecksums };
