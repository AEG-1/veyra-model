'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const apiPath = path.join(ROOT, 'dist', 'veyra-headless-runtime-r508.cjs');
assert.ok(fs.existsSync(apiPath),
  'the maintained build must produce the headless runtime before the R489 draft contract runs');

const api = require(apiPath);
const Runner = require('../scripts/plan07_stage_d_training_run.js');
const Draft = require('../scripts/generate_plan07_candidate_coverage_draft_r489.js');
const skillBook = require('../data/skill_book.json');
const acceptedPath = path.join(ROOT, 'data', 'plan07_stage_d_candidate_coverage_receipt_r489.json');

const first = Draft.generateCandidateCoverageDraftR489(api);
const second = Draft.generateCandidateCoverageDraftR489(api);
assert.equal(first.draftSha256, second.draftSha256,
  'the blocked draft must be deterministic for an unchanged source/provider identity');
assert.equal(first.schema, 'veyra.plan07.stage_d.candidate_coverage_draft.r489.v1');
assert.equal(first.status, 'draft_blocked');
assert.equal(first.scope, 'r557_v3_training_only_candidate_coverage_diagnostic');
assert.equal(first.claim, 'not_accepted_not_trainable');
assert.equal(first.cells.length, 6);
assert.equal(first.summary.cellCount, 6);
assert.equal(first.summary.declaredDomainCountPerCell, 87);
assert.equal(first.summary.draftDomainRowCount, 522);
assert.equal(first.summary.supportedCompleteDomainCount, 0);
assert.equal(first.summary.excludedDomainCount, 522);
assert.equal(first.summary.candidateRowCount, 0);
assert.equal(first.summary.emptyClassCellAllowlistCount, 72);
assert.equal(first.summary.knownNoUltimateSoloScopeBlockerCount, 12);
assert.equal(first.blockers.validator.code, 'STAGE_D_CANDIDATE_COVERAGE_ALL_EXCLUDED');
assert.equal(first.blockers.validator.accepted, false);
assert.equal(first.authorization.candidateCoverageAccepted, false);
assert.equal(first.authorization.trainingEligible, false);
assert.equal(first.authorization.qualificationEligible, false);
assert.equal(first.authorization.actionSubmissionEnabled, false);
assert.equal(first.authorization.productionActivationEnabled, false);
assert.equal(first.candidateInputs.status, 'not_supplied');
assert.equal(first.candidateInputs.r550CandidateRows, 0);
assert.equal(first.candidateInputs.r511DecisionRootReceipts, 0);
assert.equal(first.candidateInputs.r514IndependentSiblingReceipts, 0);
assert.equal(first.candidateInputs.defaultAcceptedReceiptExists, fs.existsSync(acceptedPath));

const canonicalById = new Map(first.binding.classSkillDomains.map(domain => [domain.domainId, domain]));
assert.equal(canonicalById.size, 87);
assert.equal(first.binding.cellKeys.length, 6);
assert.equal(first.sourceReadinessMatrix.rowCount, 174);
assert.deepEqual(first.sourceReadinessMatrix.classificationCounts, {
  complete: 0,
  conditional: 6,
  'synthetic-assumption-only': 90,
  unresolved: 78
});
assert.equal(first.sourceReadinessMatrix.qualificationEligible, false);
assert.equal(first.sourceReadinessMatrix.actorLoadoutAuthenticated, false);
assert.equal(first.sourceReadinessMatrix.classResourceMappingComplete, false);

for (const cell of first.cells) {
  assert.equal(cell.domains.length, 87, cell.cellKey);
  assert.equal(cell.declaredDomainCount, 87, cell.cellKey);
  assert.equal(cell.supportedDomainCount, 0, cell.cellKey);
  assert.equal(cell.excludedDomainCount, 87, cell.cellKey);
  assert.equal(cell.disposition, 'draft_blocked_all_domains_excluded');
  assert.deepEqual(cell.supportedSkillNamesByClass,
    Object.fromEntries(Object.keys(skillBook.kits).sort().map(className => [className, []])),
    'no class allowlist may be represented as complete in this blocked draft');

  const seen = new Set();
  for (const domain of cell.domains) {
    const expected = canonicalById.get(domain.domainId);
    assert.ok(expected, cell.cellKey + ': unknown domain ' + domain.domainId);
    assert.equal(seen.has(domain.domainId), false, cell.domainId);
    seen.add(domain.domainId);
    for (const field of [
      'domainId', 'className', 'skillName', 'skillId',
      'skillDescriptorSha256', 'descriptorKind', 'targetSemantics'
    ]) {
      assert.equal(domain[field], expected[field], cell.cellKey + ' ' + domain.domainId + ' ' + field);
    }
    assert.ok(['excluded_incomplete', 'excluded_unsupported'].includes(domain.disposition));
    assert.equal(domain.candidateCompleteness, 'unknown');
    assert.equal(domain.candidateCount, null);
    assert.equal(domain.candidateSet, null);
    assert.equal(domain.candidateSetSha256, null);
    assert.ok(typeof domain.reasonCode === 'string' && domain.reasonCode.length > 0);
    assert.ok(typeof domain.reason === 'string' && domain.reason.length > 0);
    assert.equal(domain.evidence.candidateInputState, 'not_supplied');
    assert.equal(domain.evidence.completenessClaim, 'none');
    assert.equal(domain.evidence.acceptedLiveLegality, false);

    const source = domain.evidence.sourceContract;
    const test = domain.evidence.independentCoverageTest;
    assert.equal(first.binding.sourceFiles.provider[source.sourcePath], source.sha256);
    assert.equal(first.binding.sourceFiles.independentTests[test.sourcePath], test.sha256);
    assert.equal(source.domainId, domain.domainId);
    assert.equal(test.domainId, domain.domainId);
    assert.ok(source.sourceRef.startsWith(source.sourcePath + '#L'));
    assert.ok(test.testRef.startsWith(test.sourcePath + '#L'));
    assert.notEqual(source.sourcePath, test.sourcePath);

    for (const ref of domain.evidence.providerRefs) {
      assert.equal(first.binding.sourceFiles.provider[ref.sourcePath], ref.sha256);
      assert.equal(ref.domainId, domain.domainId);
      assert.equal(ref.className, domain.className);
      assert.equal(ref.skillName, domain.skillName);
      assert.ok(ref.sourceRef.startsWith(ref.sourcePath + '#L'));
    }
    for (const ref of domain.evidence.testRefs) {
      assert.equal(first.binding.sourceFiles.independentTests[ref.sourcePath], ref.sha256);
      assert.equal(ref.domainId, domain.domainId);
      assert.equal(ref.cellKey, cell.cellKey);
      assert.ok(ref.testRef.startsWith(ref.sourcePath + '#L'));
    }
  }
  assert.equal(seen.size, 87);
}

for (const cell of first.cells) {
  for (const [skillName, expectedDisposition, expectedReason] of [
    ['Aegis Intervention', 'excluded_unsupported', 'R423_AEGIS_TARGET_SEMANTICS_UNRESOLVED'],
    ['Heal', 'excluded_incomplete', 'R445_HEAL_EVENT_TIME_PRE_POISON_MULTIPLIER_UNVERIFIED'],
    ['Sanctified Breach', 'excluded_unsupported', 'R423_SUPPORT_PARTY_TARGET_SET_UNVERIFIED'],
    ['Revive', 'excluded_incomplete', 'R489_REVIVE_NOT_ADMITTED_FROM_TIER1_SYNTHETIC_ONLY'],
    ['Judgment Seal', 'excluded_incomplete', 'R489_JUDGMENT_SEAL_TARGET_AND_LIFECYCLE_UNCORROBORATED']
  ]) {
    const row = cell.domains.find(domain => domain.skillName === skillName);
    if (!row) continue;
    assert.equal(row.disposition, expectedDisposition, cell.cellKey + ' ' + skillName);
    assert.equal(row.reasonCode, expectedReason, cell.cellKey + ' ' + skillName);
  }
  if (cell.cellKey.endsWith('::1v1')) {
    for (const skillName of ['Slash', 'Power Slash']) {
      const row = cell.domains.find(domain => domain.skillName === skillName);
      if (!row) continue;
      assert.equal(row.disposition, 'excluded_incomplete');
      assert.equal(row.reasonCode, 'R509_CANDIDATE_ENUMERATION_NOT_PROVEN');
    }
  }
}

assert.equal(first.blockers.emptyClassCellAllowlistCount, 72);
assert.equal(first.blockers.classCellFloorBlockers.length, 72);
assert.equal(first.blockers.knownNoUltimateSoloScopeBlockerCount, 12);
assert.equal(first.blockers.knownNoUltimateSoloScopeBlockers.length, 12);
for (const className of ['Cleric', 'Hunter', 'Mage', 'Warrior']) {
  const rows = first.blockers.knownNoUltimateSoloScopeBlockers.filter(row => row.className === className);
  assert.equal(rows.length, 3, className + ' appears in each 1v1 population cell');
  assert.ok(rows.every(row => row.status ===
    'no_supported_nonultimate_solo_resource_pair_in_accepted_R182_R187_R188_R190_scope'));
}
assert.equal(first.blockers.classCellFloorBlockers.every(row =>
  row.actualSupportedDomainCount === 0
    && row.requiredSupportedDomainCount === 1
    && row.reasonCode === 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST'), true);

// The draft must reproduce the maintained validator's real blocked result.
assert.throws(() => Runner.validateCandidateCoverageDomains(
  { cells: first.cells }, first.binding, skillBook
), error => error?.code === 'STAGE_D_CANDIDATE_COVERAGE_ALL_EXCLUDED');

// The writer requires a separate explicit path and must never overwrite the
// default accepted receipt location.
assert.throws(() => Draft.writeCandidateCoverageDraftR489(undefined, first),
  error => error?.code === 'R489_DRAFT_OUTPUT_PATH_REQUIRED');
assert.throws(() => Draft.writeCandidateCoverageDraftR489(acceptedPath, first),
  error => error?.code === 'R489_DRAFT_ACCEPTED_PATH_FORBIDDEN');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'veyra-r489-blocked-draft-'));
try {
  const outputPath = path.join(tempDir, 'blocked-draft.json');
  Draft.writeCandidateCoverageDraftR489(outputPath, first);
  const persisted = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
  assert.equal(persisted.draftSha256, first.draftSha256);
  assert.equal(persisted.status, 'draft_blocked');
  assert.equal(persisted.summary.draftDomainRowCount, 522);
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

assert.equal(fs.existsSync(acceptedPath), first.candidateInputs.defaultAcceptedReceiptExists,
  'the generator must not create or mutate the accepted receipt path');

console.log('R489 blocked draft contract passed: deterministic 522-row inventory, exact locked provider/test identities, 72 empty class-cell floors, 12 no-ultimate 1v1 blockers, mandatory exclusions, and accepted-receipt path isolation');
