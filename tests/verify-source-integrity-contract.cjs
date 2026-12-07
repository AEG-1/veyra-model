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
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-plan-integrity-'));
  fs.mkdirSync(path.join(root, 'build'), { recursive: true });
  fs.mkdirSync(path.join(root, 'work'), { recursive: true });
  fs.mkdirSync(path.join(root, 'history'), { recursive: true });

  const plan = '# Active Plan 07 fixture\n';
  const predecessor = '# Preserved Plan 06 fixture\n';
  fs.writeFileSync(path.join(root, 'PLAN.md'), plan);
  fs.writeFileSync(path.join(root, 'history', 'PLAN_06_LOCKED.md'), predecessor);
  fs.writeFileSync(path.join(root, 'build', 'module-registry.json'), JSON.stringify({ modules: [] }));
  fs.writeFileSync(path.join(root, 'work', 'CURRENT_ENGINE.json'), JSON.stringify({
    plan: {
      path: 'PLAN.md',
      sha256: digest(plan),
      predecessor: {
        path: 'history/PLAN_06_LOCKED.md',
        priorSha256: digest(predecessor)
      }
    }
  }));
  return { root, plan, predecessor };
}

function run() {
  const { root, plan, predecessor } = fixture();
  let outsideRoot;
  try {
    const valid = verifySourceIntegrity(root);
    assert.deepEqual(valid.failures, []);
    assert.equal(valid.checkedPlanIdentities, 2);

    fs.writeFileSync(path.join(root, 'PLAN.md'), plan + '\nchanged');
    let result = verifySourceIntegrity(root);
    assert.ok(result.failures.some(row => row.id === 'PLAN.md' && row.reason === 'identity_mismatch'));

    fs.writeFileSync(path.join(root, 'PLAN.md'), plan);
    fs.writeFileSync(path.join(root, 'history', 'PLAN_06_LOCKED.md'), predecessor + '\nchanged');
    result = verifySourceIntegrity(root);
    assert.ok(result.failures.some(row =>
      row.id === 'history/PLAN_06_LOCKED.md' && row.reason === 'identity_mismatch'));

    fs.writeFileSync(path.join(root, 'history', 'PLAN_06_LOCKED.md'), predecessor);
    const manifestPath = path.join(root, 'work', 'CURRENT_ENGINE.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

    // A valid digest for a different repository file must not stand in for PLAN.md.
    const alternate = '# Alternate in-repository file\n';
    fs.writeFileSync(path.join(root, 'README.md'), alternate);
    manifest.plan.path = 'README.md';
    manifest.plan.sha256 = digest(alternate);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    result = verifySourceIntegrity(root);
    assert.ok(result.failures.some(row => row.id === 'work/CURRENT_ENGINE.json.plan.path'
      && row.reason === 'unexpected_plan_path'));

    // The preserved predecessor path is pinned independently.
    manifest.plan.path = 'PLAN.md';
    manifest.plan.sha256 = digest(plan);
    manifest.plan.predecessor.path = 'README.md';
    manifest.plan.predecessor.priorSha256 = digest(alternate);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    result = verifySourceIntegrity(root);
    assert.ok(result.failures.some(row =>
      row.id === 'work/CURRENT_ENGINE.json.plan.predecessor.path'
      && row.reason === 'unexpected_predecessor_path'));

    // Noncanonical traversal is rejected before any alternate path is read.
    manifest.plan.path = '../PLAN.md';
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    result = verifySourceIntegrity(root);
    assert.ok(result.failures.some(row => row.id === 'work/CURRENT_ENGINE.json.plan.path'
      && row.reason === 'unexpected_plan_path'));

    // A canonical PLAN.md symlink must not permit reading an external file.
    outsideRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-outside-plan-'));
    const externalPlan = '# External plan fixture\n';
    const externalFile = path.join(outsideRoot, 'PLAN.md');
    fs.writeFileSync(externalFile, externalPlan);
    fs.rmSync(path.join(root, 'PLAN.md'));
    fs.symlinkSync(externalFile, path.join(root, 'PLAN.md'));
    manifest.plan.path = 'PLAN.md';
    manifest.plan.sha256 = digest(externalPlan);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest));
    result = verifySourceIntegrity(root);
    assert.ok(result.failures.some(row => row.id === 'PLAN.md'
      && row.reason === 'invalid_repository_relative_path'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    if (outsideRoot) fs.rmSync(outsideRoot, { recursive: true, force: true });
  }
  process.stdout.write('Plan identity integrity contract tests passed\n');
}

run();
