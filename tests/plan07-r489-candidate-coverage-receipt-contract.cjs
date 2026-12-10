'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const api = require(path.join(ROOT, 'dist', 'veyra-headless-runtime-r508.cjs'));
const Runner = require('../scripts/plan07_stage_d_training_run.js');

function stable(value) {
  if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ':' + stable(value[key])).join(',') + '}';
  }
  return JSON.stringify(value);
}
function digest(value) {
  return crypto.createHash('sha256').update(stable(value), 'utf8').digest('hex');
}
function makeCell(binding, cellKey, disposition = 'supported_complete') {
  const domain = {
    domainId: 'attack-slash-v1',
    skillNames: ['Slash'],
    evidence: {
      sourceContract: {
        sourcePath: Object.keys(binding.sourceFiles.provider)[0],
        sha256: Object.values(binding.sourceFiles.provider)[0]
      },
      independentCoverageTest: {
        sourcePath: Object.keys(binding.sourceFiles.independentTests)[0],
        sha256: Object.values(binding.sourceFiles.independentTests)[0]
      }
    }
  };
  if (disposition === 'supported_complete') {
    Object.assign(domain, {
      disposition,
      candidateCompleteness: 'complete',
      candidateCount: 1,
      candidateSetSha256: 'a'.repeat(64),
      reasonCode: null,
      reason: null
    });
  } else {
    Object.assign(domain, {
      disposition,
      candidateCompleteness: 'unknown',
      candidateCount: null,
      candidateSetSha256: null,
      reasonCode: 'SOURCE_SCOPE_NOT_SUPPORTED',
      reason: 'This test domain is explicitly excluded.'
    });
  }
  const inventoryRows = [{ domainId: domain.domainId, skillNames: ['Slash'] }];
  return {
    cellKey,
    domains: [domain],
    declaredDomainCount: 1,
    domainInventorySha256: digest(inventoryRows),
    disposition: disposition === 'supported_complete'
      ? 'all_declared_domains_supported_complete'
      : 'all_declared_domains_explicitly_excluded',
    supportedDomainCount: disposition === 'supported_complete' ? 1 : 0,
    excludedDomainCount: disposition === 'supported_complete' ? 0 : 1
  };
}

async function main() {
  const binding = Runner.createCandidateCoverageBinding(api);
  assert.equal(binding.cellKeys.length, 6);

  assert.deepEqual(
    Runner.candidateCoverageFieldValues('Decision: ACCEPTED', 'Decision'),
    ['ACCEPTED'],
    'plain labelled acceptance fields must parse'
  );
  assert.deepEqual(
    Runner.candidateCoverageFieldValues('- Decision: ACCEPTED', 'Decision'),
    ['ACCEPTED'],
    'hyphen-bulleted Markdown acceptance fields must parse'
  );
  assert.deepEqual(
    Runner.candidateCoverageFieldValues('* Decision: ACCEPTED', 'Decision'),
    ['ACCEPTED'],
    'asterisk-bulleted Markdown acceptance fields must parse'
  );
  assert.deepEqual(
    Runner.candidateCoverageFieldValues('Decision: ACCEPTED\nDecision: REJECTED', 'Decision'),
    ['ACCEPTED', 'REJECTED'],
    'duplicate labels must remain visible so the verifier can reject them'
  );
  assert.deepEqual(
    Runner.candidateCoverageFieldValues('Scope: training_only', 'Decision'),
    [],
    'a missing labelled field must not be inferred from another field'
  );

  const completeCells = binding.cellKeys.map(cellKey => makeCell(binding, cellKey));
  const summary = Runner.validateCandidateCoverageDomains({
    cells: completeCells
  }, binding, new Set(['Slash']));
  assert.equal(summary.length, 6);
  assert.ok(summary.every(cell => cell.supportedDomainCount === 1),
    'every cell in the positive control has an explicit supported candidate domain');

  const oneEmptyCell = binding.cellKeys.map((cellKey, index) =>
    makeCell(binding, cellKey, index === 0 ? 'excluded_unsupported' : 'supported_complete'));
  assert.throws(
    () => Runner.validateCandidateCoverageDomains({ cells: oneEmptyCell }, binding, new Set(['Slash'])),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CELL',
    'one all-excluded cell must fail closed even when the other five cells have support'
  );

  const allExcludedCells = binding.cellKeys.map(cellKey =>
    makeCell(binding, cellKey, 'excluded_unsupported'));
  assert.throws(
    () => Runner.validateCandidateCoverageDomains({ cells: allExcludedCells }, binding, new Set(['Slash'])),
    error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CELL',
    'an all-excluded receipt must never be accepted as complete candidate coverage'
  );

  console.log('R489 candidate-coverage validator contract passed: markdown approval labels, exact per-cell nonempty supported scope, and all-excluded rejection');
}

main().catch(error => {
  process.stderr.write(String(error?.stack || error) + '\\n');
  process.exitCode = 1;
});
