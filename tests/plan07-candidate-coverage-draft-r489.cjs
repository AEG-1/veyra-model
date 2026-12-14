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
const Runner = require('../scripts/run_stage_d_training.js');
const Draft = require('../scripts/generate_candidate_coverage_draft.js');
const skillBook = require('../data/skill_book.json');
const { TEST_GROUPS } = require('../scripts/test-groups.js');
const acceptedPath = path.join(ROOT, 'data', 'plan07_stage_d_candidate_coverage_receipt_r489.json');

function assertCurrentSourceLineReference(reference, expectedPath) {
  const match = /^(.+)#L([1-9][0-9]*)$/.exec(reference || '');
  assert.ok(match, 'source reference must include a positive GitHub line anchor: ' + reference);
  assert.equal(match[1], expectedPath, 'source reference path must match its evidence record');
  const lines = fs.readFileSync(path.join(ROOT, expectedPath), 'utf8').split(/\r?\n/);
  assert.ok(Number(match[2]) <= lines.length,
    'source reference must resolve within the current file: ' + reference);
}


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

const R182_READINESS_PATH = 'data/nonultimate_advanced_resource_readiness_rules_research182.json';
const R188_READINESS_PATH = 'data/nonultimate_advanced_resource_readiness_rules_research188.json';
const R514_BOUNDARY_TEST_PATH = 'tests/independent-sibling-audit-r514.cjs';
const R182_READINESS = require('../' + R182_READINESS_PATH);
const R188_READINESS = require('../' + R188_READINESS_PATH);
const R182_AUDIT_TEST_PATHS_BY_SKILL = {
  "Arcane Sacrifice": [
    "tests/independent-sibling-audit-arcane-sacrifice-r182-r533.cjs"
  ],
  "Back Stab": [
    "tests/independent-sibling-audit-5v5-r515.cjs",
    "tests/independent-sibling-audit-r182-classes-r521.cjs"
  ],
  "Black Sky Volley": [
    "tests/independent-sibling-audit-black-sky-volley-r182-r536.cjs"
  ],
  "Blessed Recovery": [
    "tests/independent-sibling-audit-blessed-recovery-r182-r540.cjs"
  ],
  "Brand of Guilt": [
    "tests/independent-sibling-audit-r182-classes-r520.cjs"
  ],
  "Confession Breaker": [
    "tests/independent-sibling-audit-r182-classes-r520.cjs"
  ],
  "Deadeye Release": [
    "tests/independent-sibling-audit-deadeye-release-r182-r538.cjs"
  ],
  "Death Mark": [
    "tests/independent-sibling-audit-r182-classes-r520.cjs"
  ],
  "Elemental Dominion": [
    "tests/independent-sibling-audit-r182-classes-r520.cjs",
    "tests/independent-sibling-audit-elemental-dominion-r182-r529.cjs"
  ],
  "Fireball": [
    "tests/independent-sibling-audit-5v5-r515.cjs",
    "tests/independent-sibling-audit-r182-classes-r521.cjs",
    "tests/independent-sibling-audit-fireball-r182-r541.cjs"
  ],
  "Ironclad Strike": [
    "tests/independent-sibling-audit-r182-pairs-r519.cjs"
  ],
  "Judgment Seal": [
    "tests/independent-sibling-audit-r182-classes-r520.cjs",
    "tests/independent-sibling-audit-r182-classes-r521.cjs",
    "tests/independent-sibling-audit-judgment-seal-r182-r545.cjs"
  ],
  "Killer Instinct": [
    "tests/independent-sibling-audit-r182-classes-r521.cjs",
    "tests/independent-sibling-audit-killer-instinct-r182-r543.cjs"
  ],
  "Mana Collapse": [
    "tests/independent-sibling-audit-mana-collapse-r182-r532.cjs"
  ],
  "Meteor Sigil": [
    "tests/independent-sibling-audit-r182-classes-r520.cjs",
    "tests/independent-sibling-audit-meteor-sigil-r182-r535.cjs"
  ],
  "Mirror Aegis": [
    "tests/independent-sibling-audit-mirror-aegis-r182-r542.cjs"
  ],
  "Power Slash": [
    "tests/independent-sibling-audit-5v5-r515.cjs",
    "tests/independent-sibling-audit-r182-pairs-r519.cjs",
    "tests/independent-sibling-audit-r182-classes-r521.cjs"
  ],
  "Poison Bloom": [
    "tests/independent-sibling-audit-poison-bloom-r182-r537.cjs"
  ],
  "Purifying Flame": [
    "tests/independent-sibling-audit-purifying-flame-r182-r534.cjs"
  ],
  "Rampage Howl": [
    "tests/independent-sibling-audit-rampage-howl-r182-r528.cjs"
  ],
  "Runebound Slash": [
    "tests/independent-sibling-audit-r182-classes-r521.cjs"
  ],
  "Skullsplitter": [
    "tests/independent-sibling-audit-5v5-r515.cjs",
    "tests/independent-sibling-audit-r182-pairs-r519.cjs",
    "tests/independent-sibling-audit-skullsplitter-r182-r539.cjs"
  ],
  "Slash": [
    "tests/independent-sibling-audit-5v5-r515.cjs",
    "tests/independent-sibling-audit-r182-classes-r521.cjs"
  ],
  "Taunt": [
    "tests/independent-sibling-audit-taunt-r182-r527.cjs"
  ],
  "Venom Rend": [
    "tests/independent-sibling-audit-r182-classes-r520.cjs",
    "tests/independent-sibling-audit-venom-rend-r182-r544.cjs"
  ],
  "Warrior Aura": [
    "tests/independent-sibling-audit-r182-pairs-r519.cjs"
  ]
};
assert.equal(TEST_GROUPS['training-evaluation'].includes('tests/plan07-candidate-coverage-draft-r489.cjs'), true,
  'the blocked draft contract must be registered in the maintained training-evaluation test group');

const canonicalById = new Map(first.binding.classSkillDomains.map(domain => [domain.domainId, domain]));
assert.equal(canonicalById.size, 87);
assert.equal(first.binding.cellKeys.length, 6);
assert.equal(first.sourceReadinessMatrix.rowCount, 174);
assert.deepEqual(first.sourceReadinessMatrix.classificationCounts, {
  complete: 0,
  conditional: 6,
  'synthetic-assumption-only': 96,
  unresolved: 72
}, 'the diagnostic matrix reflects six implemented response-bound Heal target domains without promoting their reference-only class-kit membership');
assert.equal(first.sourceReadinessMatrix.completeDomainCount, 0);
assert.equal(first.sourceReadinessMatrix.qualificationEligible, false);
assert.equal(first.sourceReadinessMatrix.actorLoadoutAuthenticated, false,
  'response-bound target semantics do not authenticate embedded class-kit inventory membership');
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

    const isSoloCell = cell.cellKey.endsWith('::1v1');
    const isBoundPaladinBash = isSoloCell && domain.className === 'Paladin'
      && domain.skillName === 'Judgment Bash';
    const isPaladinSlashBoundary = isSoloCell && domain.className === 'Paladin'
      && domain.skillName === 'Slash';
    const r188SourceRef = domain.evidence.providerRefs.find(ref =>
      ref.sourcePath === R188_READINESS_PATH);
    assert.equal(Boolean(r188SourceRef), isBoundPaladinBash,
      'R188 solo readiness is attached only to the Paladin Judgment Bash 1v1 row');
    if (r188SourceRef) {
      assert.equal(r188SourceRef.evidenceClass,
        'historical_solo_readiness_not_current_viewer_candidate_completeness');
      assert.equal(R188_READINESS.scope.requiredRuntimeMode, 'solo');
      assert.deepEqual(R188_READINESS.scope.requiredRosterShape,
        { combatantsPerSide: 1, distinctSides: 2 });
      assert.equal(R188_READINESS.scope.soloActionPairs, 75);
      assert.equal(R188_READINESS.scope.soloMatches, 74);
      assert.equal(R188_READINESS.scope.fiveV5ActionPairs, 0);
    }
    const r182SourceRef = domain.evidence.providerRefs.find(ref =>
      ref.sourcePath === R182_READINESS_PATH);
    assert.equal(Boolean(r182SourceRef), !isSoloCell && Boolean(R182_READINESS.skills[domain.skillName]),
      'R182 historical readiness is attached only to explicitly covered 5v5 skill rows');
    if (r182SourceRef) {
      assert.equal(r182SourceRef.evidenceClass,
        'historical_5v5_skill_resource_pair_not_actor_inventory_or_class_resource_authority');
    }
    const expectedR182AuditPaths = !isSoloCell
      ? (R182_AUDIT_TEST_PATHS_BY_SKILL[domain.skillName] || [])
      : [];
    const actualR182AuditPaths = domain.evidence.testRefs
      .filter(ref => ref.evidenceClass === 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'
        && ref.testId === 'R182_SKILL_SPECIFIC_5V5_SIBLING_AUDIT')
      .map(ref => ref.sourcePath);
    assert.deepEqual(actualR182AuditPaths, expectedR182AuditPaths,
      'skill-specific R182 audit tests are attached only to their actual 5v5 skill rows');
    assert.equal(actualR182AuditPaths.every(path => Boolean(
      first.binding.sourceFiles.independentTests[path]
    )), true);
    const r550SoloFixtureRef = domain.evidence.testRefs.find(ref =>
      ref.testId === 'R550_R511_R514_PALADIN_JUDGMENT_BASH_1V1_FIXTURE');
    assert.equal(Boolean(r550SoloFixtureRef), isBoundPaladinBash,
      'the R550 bridge positive control is attached only to Paladin Judgment Bash 1v1');
    if (r550SoloFixtureRef) {
      assert.equal(r550SoloFixtureRef.testId,
        'R550_R511_R514_PALADIN_JUDGMENT_BASH_1V1_FIXTURE');
      assert.equal(r550SoloFixtureRef.evidenceClass, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
      assert.match(r550SoloFixtureRef.note, /not an authenticated actor inventory or an accepted R557 training-root receipt/);
    }

    const r514BoundaryRef = domain.evidence.testRefs.find(ref =>
      ref.sourcePath === R514_BOUNDARY_TEST_PATH);
    assert.equal(Boolean(r514BoundaryRef), isBoundPaladinBash || isPaladinSlashBoundary,
      'R514 is an isolated Paladin 1v1 sibling boundary and negative control');
    if (r514BoundaryRef) {
      assert.equal(r514BoundaryRef.evidenceClass, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
    }

    const source = domain.evidence.sourceContract;
    const test = domain.evidence.independentCoverageTest;
    assert.equal(first.binding.sourceFiles.provider[source.sourcePath], source.sha256);
    assert.equal(first.binding.sourceFiles.independentTests[test.sourcePath], test.sha256);
    assert.equal(source.domainId, domain.domainId);
    assert.equal(test.domainId, domain.domainId);
    assert.ok(source.sourceRef.startsWith(source.sourcePath + '#L'));
    assertCurrentSourceLineReference(source.sourceRef, source.sourcePath);
    assert.ok(test.testRef.startsWith(test.sourcePath + '#L'));
    assertCurrentSourceLineReference(test.testRef, test.sourcePath);
    assert.notEqual(source.sourcePath, test.sourcePath);

    for (const ref of domain.evidence.providerRefs) {
      assert.equal(first.binding.sourceFiles.provider[ref.sourcePath], ref.sha256);
      assert.equal(ref.domainId, domain.domainId);
      assert.equal(ref.className, domain.className);
      assert.equal(ref.skillName, domain.skillName);
      assert.ok(ref.sourceRef.startsWith(ref.sourcePath + '#L'));
      assertCurrentSourceLineReference(ref.sourceRef, ref.sourcePath);
    }
    for (const ref of domain.evidence.testRefs) {
      assert.equal(first.binding.sourceFiles.independentTests[ref.sourcePath], ref.sha256);
      assert.equal(ref.domainId, domain.domainId);
      assert.equal(ref.cellKey, cell.cellKey);
      assert.ok(ref.testRef.startsWith(ref.sourcePath + '#L'));
      assertCurrentSourceLineReference(ref.testRef, ref.sourcePath);
    }
  }
  assert.equal(seen.size, 87);
}

for (const cell of first.cells) {
  for (const [skillName, expectedDisposition, expectedReason] of [
    ['Aegis Intervention', 'excluded_unsupported', 'R423_AEGIS_TARGET_SEMANTICS_UNRESOLVED'],
    ['Heal', 'excluded_incomplete', 'R550_HEAL_TARGET_SET_INPUT_UNKNOWN'],
    ['Sanctified Breach', 'excluded_unsupported', 'R423_SUPPORT_PARTY_TARGET_SET_UNVERIFIED'],
    ['Revive', 'excluded_incomplete', 'R489_REVIVE_NOT_ADMITTED_FROM_TIER1_SYNTHETIC_ONLY'],
    ['Judgment Seal', 'excluded_incomplete', 'R489_JUDGMENT_SEAL_TARGET_AND_LIFECYCLE_UNCORROBORATED']
  ]) {
    const row = cell.domains.find(domain => domain.skillName === skillName);
    if (!row) continue;
    assert.equal(row.disposition, expectedDisposition, cell.cellKey + ' ' + skillName);
    assert.equal(row.reasonCode, expectedReason, cell.cellKey + ' ' + skillName);
    if (skillName === 'Heal') {
      assert.equal(row.targetSemantics, 'heal_target_semantics_unverified',
        'the Stage D candidate inventory retains the separate offline R550 target contract');
      assert.deepEqual(row.currentViewerTargetDomain, {
        status: 'conditional',
        targetType: 'descriptor_bound_self_or_ally_alive',
        evidenceClass: 'R423_current_viewer_only_not_offline_R550_candidate_proof'
      });
      assert.equal(row.candidateCompleteness, 'unknown');
      assert.equal(row.candidateCount, null);
      assert.equal(row.candidateSet, null);
      assert.deepEqual(row.outcomeStatus, {
        status: 'unresolved',
        reasonCode: 'R445_HEAL_EVENT_TIME_PRE_POISON_MULTIPLIER_UNVERIFIED',
        evidenceClass: 'outcome_model_only_not_candidate_set_completeness'
      });
      assert.equal(row.reasonCode, 'R550_HEAL_TARGET_SET_INPUT_UNKNOWN');
      assert.notEqual(row.reasonCode, row.outcomeStatus.reasonCode,
        'offline target-set completeness and event-time outcome are independent blockers');
      assert.match(row.reason,
        /offline R550 candidate bridge still reports target_set_input_unknown/);
      assert.match(row.reason,
        /R423 separately proves the current-viewer self or ally_alive target domain/);
      assert.match(row.reason,
        /R447 event-time pre-Poison multiplier gap remains a separate outcome-model blocker/);
      assert.equal(row.evidence.candidateInputState, 'not_supplied');
      assert.match(row.evidence.candidateInputGap,
        /No persisted exact R550\/R511\/R514 candidate receipt rows were supplied/);
      assert.equal(row.candidateSetSha256, null);
      assert.equal(row.evidence.acceptedLiveLegality, false);
      assert.equal(row.evidence.completenessClaim, 'none');
      assert.ok(row.evidence.providerRefs.some(ref =>
        ref.contractId === 'R550_HEAL_TARGET_SET_INPUT_UNKNOWN'
          && ref.evidenceClass === 'offline_R550_candidate_target_partition_unresolved'));
      assert.ok(row.evidence.providerRefs.some(ref =>
        ref.contractId === 'R423_HEAL_DESCRIPTOR_BOUND_TARGET_ENUMERATION'
          && ref.evidenceClass === 'current_viewer_only_target_domain_not_R550_candidate_proof'));
      assert.ok(row.evidence.providerRefs.some(ref =>
        ref.contractId === 'R447_HEAL_EVENT_TIME_MULTIPLIER_ENVELOPE'
          && ref.evidenceClass === 'outcome_model_unresolved_not_candidate_legality'));
      assert.ok(row.evidence.testRefs.some(ref => ref.testId === 'R550_HEAL_TARGET_SET_INPUT_UNKNOWN'));
      assert.ok(row.evidence.testRefs.some(ref => ref.testId === 'R423_HEAL_SOURCE_TYPED_TARGET_ENUMERATION'));
      assert.ok(row.evidence.testRefs.some(ref =>
        ref.testId === 'R422_R423_HEAL_CURRENT_RESPONSE_DESCRIPTOR_BINDING'
          && ref.evidenceClass === 'current_viewer_descriptor_and_roster_binding_not_R550'));
      const r447Negative = row.evidence.testRefs.find(ref =>
        ref.testId === 'R447_HEAL_MULTIPLIER_MISSING_NEGATIVE');
      assert.ok(r447Negative);
      assertCurrentSourceLineReference(r447Negative.testRef,
        'tests/game-client-action-transport-r250-contract.cjs');
      const r447LineNo = Number(/#L([1-9][0-9]*)$/.exec(r447Negative.testRef)[1]);
      const r447Line = fs.readFileSync(path.join(ROOT,
        'tests/game-client-action-transport-r250-contract.cjs'), 'utf8')
        .split(/\r?\n/)[r447LineNo - 1];
      assert.match(r447Line, /currentGetHealEnvelope\.outcomeStatus/,
        'R447 must anchor the outcome-only field, not the legality field');
    }
  }
  if (cell.cellKey.endsWith('::1v1')) {
    const paladinBash = cell.domains.find(row =>
      row.className === 'Paladin' && row.skillName === 'Judgment Bash');
    assert.ok(paladinBash);
    assert.equal(paladinBash.disposition, 'excluded_incomplete');
    assert.equal(paladinBash.reasonCode, 'R489_R550_R511_R514_SOLO_FIXTURE_TIER1_ONLY');
    assert.equal(paladinBash.candidateCompleteness, 'unknown');
    assert.equal(paladinBash.candidateCount, null);
    assert.equal(paladinBash.candidateSet, null,
      'the Tier-1 fixture must not be copied into the blocked draft as accepted candidate rows');

    for (const skillName of ['Slash', 'Power Slash']) {
      const row = cell.domains.find(domain => domain.skillName === skillName);
      if (!row) continue;
      assert.equal(row.disposition, 'excluded_incomplete');
      assert.equal(row.reasonCode, 'R509_CANDIDATE_ENUMERATION_NOT_PROVEN');
    }
  }
}

const healDomainRows = first.cells.flatMap(cell =>
  cell.domains.filter(row => row.skillName === 'Heal'));
assert.equal(healDomainRows.length, 18,
  'three class-specific Heal rows must remain visible across each of the six class/mode cells');
assert.ok(first.cells.every(cell =>
  cell.domains.filter(row => row.skillName === 'Heal').length === 3),
  'each class/mode cell must retain all three Heal domain rows');
assert.ok(healDomainRows.every(row =>
  row.disposition === 'excluded_incomplete'
    && row.reasonCode === 'R550_HEAL_TARGET_SET_INPUT_UNKNOWN'
    && row.candidateCompleteness === 'unknown'
    && row.candidateCount === null
    && row.candidateSet === null
    && row.currentViewerTargetDomain?.status === 'conditional'
    && row.outcomeStatus?.status === 'unresolved'),
  'R423 current-viewer target semantics and R445 outcome unknowns must never make offline R550 candidate completeness appear proven');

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

  // A direct symlink to the accepted path and a symlinked parent must both be
  // refused after canonicalization, before the accepted path can be created.
  assert.equal(fs.existsSync(acceptedPath), false,
    'accepted receipt remains absent before filesystem-alias probes');
  const fileSymlinkAlias = path.join(tempDir, 'accepted-file-symlink.json');
  fs.symlinkSync(acceptedPath, fileSymlinkAlias);
  assert.throws(() => Draft.writeCandidateCoverageDraftR489(fileSymlinkAlias, first),
    error => error?.code === 'R489_DRAFT_DESTINATION_SYMLINK_FORBIDDEN'
      || error?.code === 'R489_DRAFT_ACCEPTED_PATH_FORBIDDEN');
  assert.equal(fs.existsSync(acceptedPath), false,
    'a final-component symlink must not create the accepted receipt');
  assert.equal(fs.lstatSync(fileSymlinkAlias).isSymbolicLink(), true);

  const parentSymlink = path.join(tempDir, 'accepted-parent-symlink');
  fs.symlinkSync(path.dirname(acceptedPath), parentSymlink, 'dir');
  const parentAlias = path.join(parentSymlink, path.basename(acceptedPath));
  assert.notEqual(path.resolve(parentAlias), acceptedPath,
    'the symlink-parent probe must differ lexically from the protected receipt path');
  assert.throws(() => Draft.writeCandidateCoverageDraftR489(parentAlias, first),
    error => error?.code === 'R489_DRAFT_ACCEPTED_PATH_FORBIDDEN');
  assert.equal(fs.existsSync(acceptedPath), false,
    'a symlinked-parent alias must not create the accepted receipt');

  // Simulate an already-created accepted receipt, then prove a hard-link alias
  // is rejected by device/inode identity while both links' bytes stay intact.
  let acceptedCanaryCreated = false;
  let canaryFd = null;
  const hardlinkAlias = path.join(tempDir, 'accepted-hardlink-alias.json');
  try {
    canaryFd = fs.openSync(acceptedPath, 'wx', 0o600);
    acceptedCanaryCreated = true;
    fs.writeFileSync(canaryFd, 'accepted-receipt-hardlink-canary');
    fs.closeSync(canaryFd);
    canaryFd = null;
    fs.linkSync(acceptedPath, hardlinkAlias);
    assert.equal(Draft.sameFileIdentity(hardlinkAlias, acceptedPath), true);
    assert.throws(() => Draft.writeCandidateCoverageDraftR489(hardlinkAlias, first),
      error => error?.code === 'R489_DRAFT_ACCEPTED_PATH_FORBIDDEN');
    assert.equal(fs.readFileSync(acceptedPath, 'utf8'), 'accepted-receipt-hardlink-canary',
      'hard-link alias rejection must preserve the accepted receipt bytes');
    assert.equal(fs.readFileSync(hardlinkAlias, 'utf8'), 'accepted-receipt-hardlink-canary');
  } finally {
    if (canaryFd !== null) fs.closeSync(canaryFd);
    if (acceptedCanaryCreated) fs.unlinkSync(acceptedPath);
    if (fs.existsSync(hardlinkAlias)) fs.unlinkSync(hardlinkAlias);
  }
  assert.equal(fs.existsSync(acceptedPath), false,
    'filesystem-alias canaries must leave the accepted receipt path absent');
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}

assert.equal(fs.existsSync(acceptedPath), first.candidateInputs.defaultAcceptedReceiptExists,
  'the generator must not create or mutate the accepted receipt path');

console.log('R489 blocked draft contract passed: deterministic 522-row inventory, exact locked provider/test identities, 0/6/96/72 Tier-1 matrix counts, 72 empty class-cell floors, 12 no-ultimate 1v1 blockers, mandatory exclusions, and accepted-receipt path isolation');
