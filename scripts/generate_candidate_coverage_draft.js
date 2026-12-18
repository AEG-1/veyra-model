'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const RUNNER_PATH = path.join(ROOT, 'scripts', 'run_stage_d_training.js');
const ACCEPTED_RECEIPT_PATH = path.join(ROOT, 'data', 'plan07_stage_d_candidate_coverage_receipt_r489.json');
const DRAFT_SCHEMA = 'veyra.plan07.stage_d.candidate_coverage_draft.r489.v1';
const KNOWN_NO_ULTIMATE_SOLO_CLASSES = Object.freeze([
  'Cleric', 'Hunter', 'Mage', 'Warrior'
]);

const R182_READINESS_PATH = 'data/nonultimate_advanced_resource_readiness_rules_research182.json';
const R188_READINESS_PATH = 'data/nonultimate_advanced_resource_readiness_rules_research188.json';
const R514_BOUNDARY_TEST_PATH = 'tests/independent-sibling-audit-r514.cjs';
const R182_READINESS = require(path.join(ROOT, R182_READINESS_PATH));
const R188_READINESS = require(path.join(ROOT, R188_READINESS_PATH));

const R182_AUDIT_TEST_PATHS_BY_SKILL = Object.freeze({
  'Arcane Sacrifice': ['tests/independent-sibling-audit-arcane-sacrifice-r182-r533.cjs'],
  'Back Stab': ['tests/independent-sibling-audit-5v5-r515.cjs', 'tests/independent-sibling-audit-r182-classes-r521.cjs'],
  'Black Sky Volley': ['tests/independent-sibling-audit-black-sky-volley-r182-r536.cjs'],
  'Blessed Recovery': ['tests/independent-sibling-audit-blessed-recovery-r182-r540.cjs'],
  'Brand of Guilt': ['tests/independent-sibling-audit-r182-classes-r520.cjs'],
  'Confession Breaker': ['tests/independent-sibling-audit-r182-classes-r520.cjs'],
  'Deadeye Release': ['tests/independent-sibling-audit-deadeye-release-r182-r538.cjs'],
  'Death Mark': ['tests/independent-sibling-audit-r182-classes-r520.cjs'],
  'Elemental Dominion': ['tests/independent-sibling-audit-r182-classes-r520.cjs', 'tests/independent-sibling-audit-elemental-dominion-r182-r529.cjs'],
  'Fireball': ['tests/independent-sibling-audit-5v5-r515.cjs', 'tests/independent-sibling-audit-r182-classes-r521.cjs', 'tests/independent-sibling-audit-fireball-r182-r541.cjs'],
  'Ironclad Strike': ['tests/independent-sibling-audit-r182-pairs-r519.cjs'],
  'Judgment Seal': ['tests/independent-sibling-audit-r182-classes-r520.cjs', 'tests/independent-sibling-audit-r182-classes-r521.cjs', 'tests/independent-sibling-audit-judgment-seal-r182-r545.cjs'],
  'Killer Instinct': ['tests/independent-sibling-audit-r182-classes-r521.cjs', 'tests/independent-sibling-audit-killer-instinct-r182-r543.cjs'],
  'Mana Collapse': ['tests/independent-sibling-audit-mana-collapse-r182-r532.cjs'],
  'Meteor Sigil': ['tests/independent-sibling-audit-r182-classes-r520.cjs', 'tests/independent-sibling-audit-meteor-sigil-r182-r535.cjs'],
  'Mirror Aegis': ['tests/independent-sibling-audit-mirror-aegis-r182-r542.cjs'],
  'Power Slash': ['tests/independent-sibling-audit-5v5-r515.cjs', 'tests/independent-sibling-audit-r182-pairs-r519.cjs', 'tests/independent-sibling-audit-r182-classes-r521.cjs'],
  'Poison Bloom': ['tests/independent-sibling-audit-poison-bloom-r182-r537.cjs'],
  'Purifying Flame': ['tests/independent-sibling-audit-purifying-flame-r182-r534.cjs'],
  'Rampage Howl': ['tests/independent-sibling-audit-rampage-howl-r182-r528.cjs'],
  'Runebound Slash': ['tests/independent-sibling-audit-r182-classes-r521.cjs'],
  'Skullsplitter': ['tests/independent-sibling-audit-5v5-r515.cjs', 'tests/independent-sibling-audit-r182-pairs-r519.cjs', 'tests/independent-sibling-audit-skullsplitter-r182-r539.cjs'],
  'Slash': ['tests/independent-sibling-audit-5v5-r515.cjs', 'tests/independent-sibling-audit-r182-classes-r521.cjs'],
  'Taunt': ['tests/independent-sibling-audit-taunt-r182-r527.cjs'],
  'Venom Rend': ['tests/independent-sibling-audit-r182-classes-r520.cjs', 'tests/independent-sibling-audit-venom-rend-r182-r544.cjs'],
  'Warrior Aura': ['tests/independent-sibling-audit-r182-pairs-r519.cjs']
});

function fail(message, code = 'R489_DRAFT_INVALID') {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function lineReference(sourcePath, marker) {
  if (typeof sourcePath !== 'string' || typeof marker !== 'string' || !marker) {
    fail('source reference requires a path and an exact non-empty source marker',
      'R489_DRAFT_SOURCE_REFERENCE_INVALID');
  }
  const absolutePath = path.resolve(ROOT, sourcePath);
  if (!absolutePath.startsWith(ROOT + path.sep)) {
    fail('source reference path escapes the repository root: ' + sourcePath,
      'R489_DRAFT_SOURCE_REFERENCE_INVALID');
  }
  let lines;
  try {
    lines = fs.readFileSync(absolutePath, 'utf8').split(/\r?\n/);
  } catch (error) {
    fail('source reference file is missing: ' + sourcePath,
      'R489_DRAFT_SOURCE_REFERENCE_MISSING');
  }
  const index = lines.findIndex(line => line.includes(marker));
  if (index < 0) {
    fail('source reference marker is missing from current source: ' + sourcePath + ' :: ' + marker,
      'R489_DRAFT_SOURCE_REFERENCE_MISSING');
  }
  return sourcePath + '#L' + (index + 1);
}

function lockedReference(binding, category, sourcePath, label) {
  const table = category === 'provider'
    ? binding.sourceFiles.provider
    : binding.sourceFiles.independentTests;
  const sha256 = table?.[sourcePath];
  if (typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) {
    fail('missing locked ' + category + ' identity for ' + sourcePath + ' (' + label + ')',
      'R489_DRAFT_EVIDENCE_BINDING_MISSING');
  }
  return { sourcePath, sha256 };
}

function providerReferences(domain, mode, binding) {
  const references = [
    {
      ...lockedReference(binding, 'provider',
        'runtime/adapters/game_client_state_adapter.js', domain.domainId),
      contractId: 'R244_CURRENT_RESPONSE_STATE_AND_INVENTORY_ADAPTER',
      sourceRef: lineReference('runtime/adapters/game_client_state_adapter.js', 'function buildGameClientNativeEngineInput'),
      evidenceClass: 'current_response_field_and_inventory_projection'
    },
    {
      ...lockedReference(binding, 'provider',
        'src/actions/current_viewer_native_legal_action_provider.js', domain.domainId),
      contractId: 'R553_CURRENT_VIEWER_PROVIDER_COMPOSITION',
      sourceRef: lineReference('src/actions/current_viewer_native_legal_action_provider.js', 'function createCurrentViewerNativeLegalActionProvider'),
      evidenceClass: 'provider_composition_not_skill_specific_legality'
    }
  ];

  if (domain.skillName === 'Aegis Intervention' || domain.descriptorKind === 'support') {
    references.push({
      ...lockedReference(binding, 'provider',
        'src/actions/current_viewer_target_provider.js', domain.domainId),
      contractId: domain.skillName === 'Aegis Intervention'
        ? 'R423_AEGIS_EXPLICIT_RECIPIENT_LEDGER_REQUIRED' : 'R423_SUPPORT_TARGET_FAIL_CLOSED',
      sourceRef: lineReference('src/actions/current_viewer_target_provider.js', 'aegisRecipientSets = AegisRecipientSets.listAegisRecipientSets(roster, actor);'),
      evidenceClass: domain.skillName === 'Aegis Intervention'
        ? 'conditional_engine_ledger_not_source_proven'
        : 'explicitly_unresolved_skill_target_semantics'
    });
  } else if (domain.descriptorKind === 'heal') {
    references.push({
      ...lockedReference(binding, 'provider',
        'scripts/candidate_coverage_bridge.js', domain.domainId),
      contractId: 'R550_HEAL_TARGET_SET_INPUT_UNKNOWN',
      sourceRef: lineReference('scripts/candidate_coverage_bridge.js', 'function buildR550NativeTargetCoverage'),
      evidenceClass: 'offline_R550_candidate_partition_requires_a_hashed_target_type_manifest'
    });
    references.push({
      ...lockedReference(binding, 'provider',
        'src/actions/current_viewer_target_provider.js', domain.domainId),
      contractId: 'R423_HEAL_DESCRIPTOR_BOUND_TARGET_ENUMERATION',
      sourceRef: lineReference('src/actions/current_viewer_target_provider.js', "else if (skill.kind === 'heal') expectedTargetType = 'ally_alive';"),
      evidenceClass: 'current_viewer_only_target_domain_not_R550_candidate_proof'
    });
    references.push({
      ...lockedReference(binding, 'provider',
        'src/actions/current_viewer_action_envelope_provider.js', domain.domainId),
      contractId: 'R447_HEAL_EVENT_TIME_MULTIPLIER_ENVELOPE',
      sourceRef: lineReference('src/actions/current_viewer_action_envelope_provider.js', 'function buildHealEnvelope'),
      evidenceClass: 'outcome_model_unresolved_not_candidate_legality'
    });
  } else {
    references.push({
      ...lockedReference(binding, 'provider',
        'src/actions/current_viewer_target_provider.js', domain.domainId),
      contractId: 'R423_SOURCE_TYPED_TARGET_ENUMERATION',
      sourceRef: lineReference('src/actions/current_viewer_target_provider.js', "if (skill.kind === 'atk') expectedTargetType = 'enemy';"),
      evidenceClass: domain.skillName === 'Revive'
        ? 'target_contract_exists_but_R489_recipient_acceptance_missing'
        : 'generic_target_rule_not_complete_per_skill_candidate_proof'
    });
    references.push({
      ...lockedReference(binding, 'provider',
        'src/actions/native_availability_evidence_adapter.js', domain.domainId),
      contractId: 'R385_SEVEN_GATE_AVAILABILITY',
      sourceRef: lineReference('src/actions/native_availability_evidence_adapter.js', 'function assessSkillAvailabilityR385'),
      evidenceClass: 'readiness_gates_require_exact_skill_mode_scope'
    });
  }
  if (mode === '5v5' && R182_READINESS.skills?.[domain.skillName]) {
    references.push({
      ...lockedReference(binding, 'provider', R182_READINESS_PATH, domain.domainId),
      contractId: 'R182_HISTORICAL_5V5_SKILL_RESOURCE_READINESS',
      sourceRef: R182_READINESS_PATH + '#L1',
      evidenceClass: 'historical_5v5_skill_resource_pair_not_actor_inventory_or_class_resource_authority',
      note: 'R182 is same-match/action resource readiness evidence; it does not authenticate actor loadouts, class-to-resource mapping, current legality or R550 candidate completeness.'
    });
  }
  if (mode === '1v1' && domain.className === 'Paladin' && domain.skillName === 'Judgment Bash') {
    references.push({
      ...lockedReference(binding, 'provider', R188_READINESS_PATH, domain.domainId),
      contractId: 'R188_PALADIN_JUDGMENT_BASH_SOLO_READINESS_ONLY',
      sourceRef: R188_READINESS_PATH + '#L1',
      evidenceClass: 'historical_solo_readiness_not_current_viewer_candidate_completeness',
      note: 'R188 is explicitly solo-only (one combatant per side; 75 action pairs / 74 matches; zero 5v5 pairs). Current-viewer R385 modeRestrictions and every other native legality gate remain independent.'
    });
  }

  return references.map(reference => ({
    ...reference,
    domainId: domain.domainId,
    className: domain.className,
    skillName: domain.skillName
  }));
}

function testReferences(domain, cellKey, binding) {
  const references = [{
    ...lockedReference(binding, 'test',
      'tests/offline-action-domain-matrix-r509.cjs', domain.domainId),
    testId: 'R509_CLASS_SKILL_MODE_DOMAIN_MATRIX',
    testRef: lineReference('tests/offline-action-domain-matrix-r509.cjs', 'const matrix = api.inspectVeyraOfflineSelfPlayActionDomainMatrixR509();'),
    evidenceClass: 'TIER1_DIAGNOSTIC_ONLY_NOT_CANDIDATE_COMPLETENESS',
    note: 'Audits class-skill/mode readiness; it does not prove an authenticated loadout or exact R550 candidate set.'
  }];

  if (domain.skillName === 'Aegis Intervention') {
    references.push({
      ...lockedReference(binding, 'test',
        'tests/game-client-action-transport-r250-contract.cjs', domain.domainId),
      testId: 'R423_AEGIS_TARGET_UNRESOLVED_NEGATIVE',
      testRef: lineReference('tests/game-client-action-transport-r250-contract.cjs', 'const unsupportedAegis ='),
      evidenceClass: 'current_viewer_negative_boundary_only'
    });
    references.push({
      ...lockedReference(binding, 'test',
        'tests/independent-sibling-audit-aegis-intervention-r524.cjs', domain.domainId),
      testId: 'R524_SYNTHETIC_AEGIS_RECIPIENT_LEDGER',
      testRef: lineReference('tests/independent-sibling-audit-aegis-intervention-r524.cjs', 'const foreignProtectorSets = listAegisRecipientSets'),
      evidenceClass: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'
    });
  } else if (domain.descriptorKind === 'support') {
    references.push({
      ...lockedReference(binding, 'test',
        'tests/game-client-action-transport-r250-contract.cjs', domain.domainId),
      testId: 'R423_SUPPORT_TARGET_UNRESOLVED_NEGATIVE',
      testRef: lineReference('tests/game-client-action-transport-r250-contract.cjs', 'const unsupportedSupport ='),
      evidenceClass: 'current_viewer_negative_boundary_only'
    });
  } else if (domain.descriptorKind === 'heal') {
    references.push({
      ...lockedReference(binding, 'test',
        'tests/offline-candidate-bridge-r550.cjs', domain.domainId),
      testId: 'R550_HEAL_TARGET_SET_INPUT_UNKNOWN',
      testRef: lineReference('tests/offline-candidate-bridge-r550.cjs', "assert.equal(nativeExcludedHeal?.reasonCode, 'target_set_input_unknown');"),
      evidenceClass: 'offline_R550_target_partition_unresolved'
    });
    references.push({
      ...lockedReference(binding, 'test',
        'tests/game-client-action-transport-r250-contract.cjs', domain.domainId),
      testId: 'R423_HEAL_SOURCE_TYPED_TARGET_ENUMERATION',
      testRef: lineReference('tests/game-client-action-transport-r250-contract.cjs', 'const selfHealWithLivingAlly = makeTargetDomainFixture({'),
      evidenceClass: 'target_legality_positive_not_full_candidate_receipt'
    });
    references.push({
      ...lockedReference(binding, 'test',
        'tests/game-client-action-transport-r250-contract.cjs', domain.domainId),
      testId: 'R422_R423_HEAL_CURRENT_RESPONSE_DESCRIPTOR_BINDING',
      testRef: lineReference('tests/game-client-action-transport-r250-contract.cjs', 'const currentGetHealDescriptorBinding = R420.createCurrentViewerSkillDescriptorBinding({'),
      evidenceClass: 'current_viewer_descriptor_and_roster_binding_not_R550'
    });
    references.push({
      ...lockedReference(binding, 'test',
        'tests/game-client-action-transport-r250-contract.cjs', domain.domainId),
      testId: 'R447_HEAL_MULTIPLIER_MISSING_NEGATIVE',
      testRef: lineReference('tests/game-client-action-transport-r250-contract.cjs', "assert.equal(currentGetHealEnvelope.outcomeStatus, 'unresolved'"),
      evidenceClass: 'outcome_model_negative_only_not_candidate_legality'
    });
  } else if (domain.skillName === 'Revive') {
    references.push({
      ...lockedReference(binding, 'test',
        'tests/game-client-action-transport-r250-contract.cjs', domain.domainId),
      testId: 'R423_REVIVE_TYPED_RECIPIENT_BOUNDARIES',
      testRef: lineReference('tests/game-client-action-transport-r250-contract.cjs', 'const reviveWithBooleanZeroHp = makeTargetDomainFixture'),
      evidenceClass: 'source_typed_boundary_not_accepted_coverage'
    });
    references.push({
      ...lockedReference(binding, 'test',
        'tests/independent-sibling-audit-revive-r517.cjs', domain.domainId),
      testId: 'R517_SYNTHETIC_REVIVE_RECIPIENT_AUDIT',
      testRef: lineReference('tests/independent-sibling-audit-revive-r517.cjs', 'const reviveCandidates = exactRoot.receipt.legalActions.filter'),
      evidenceClass: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'
    });
  } else if (domain.skillName === 'Judgment Seal') {
    references.push({
      ...lockedReference(binding, 'test',
        'tests/game-client-action-transport-r250-contract.cjs', domain.domainId),
      testId: 'R423_GENERIC_ATTACK_TARGET_BOUNDARY',
      testRef: lineReference('tests/game-client-action-transport-r250-contract.cjs', 'const mappedTargetResult = targetProvider'),
      evidenceClass: 'generic_target_only_no_Judgment_Seal_positive_test'
    });
  } else if (['Slash', 'Power Slash'].includes(domain.skillName)) {
    references.push({
      ...lockedReference(binding, 'test',
        'tests/game-client-action-transport-r250-contract.cjs', domain.domainId),
      testId: 'R423_GENERIC_SLASH_TARGET_BOUNDARY',
      testRef: lineReference('tests/game-client-action-transport-r250-contract.cjs', 'const mappedTargetResult = targetProvider'),
      evidenceClass: 'generic_target_test_not_complete_class_mode_candidates'
    });
  }

  if (cellKey.endsWith('::5v5') && R182_READINESS.skills?.[domain.skillName]) {
    for (const sourcePath of R182_AUDIT_TEST_PATHS_BY_SKILL[domain.skillName] || []) {
      if (!binding.sourceFiles.independentTests?.[sourcePath]) continue;
      references.push({
        ...lockedReference(binding, 'test', sourcePath, domain.domainId),
        testId: 'R182_SKILL_SPECIFIC_5V5_SIBLING_AUDIT',
        testRef: sourcePath + '#L1',
        evidenceClass: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
        note: 'Synthetic actor-manifest sibling audit for this named 5v5 skill only; no authenticated actor loadout, live class/resource permission or candidate-completeness claim.'
      });
    }
  }

  if (cellKey.endsWith('::1v1') && domain.className === 'Paladin'
      && ['Judgment Bash', 'Slash'].includes(domain.skillName)) {
    if (domain.skillName === 'Judgment Bash') {
      references.push({
        ...lockedReference(binding, 'test',
          'tests/offline-candidate-bridge-r550.cjs', domain.domainId),
        testId: 'R550_R511_R514_PALADIN_JUDGMENT_BASH_1V1_FIXTURE',
        testRef: lineReference('tests/offline-candidate-bridge-r550.cjs',
          'assert.equal(complete.coverage.candidateAudit.candidateActionCount, 1);'),
        evidenceClass: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
        note: 'The synthetic 1v1 bridge emits one exact Judgment Bash/Oath candidate and the adjacent R514 audit re-evaluates it; the fixture is not an authenticated actor inventory or an accepted R557 training-root receipt.'
      });
    }
    references.push({
      ...lockedReference(binding, 'test', R514_BOUNDARY_TEST_PATH, domain.domainId),
      testId: 'R514_SYNTHETIC_PALADIN_1V1_BOUNDARY',
      testRef: lineReference(R514_BOUNDARY_TEST_PATH, "assert.equal(audit.perSkill.find(row => row.skillName === 'Slash').matched, null)"),
      evidenceClass: 'TIER1_SYNTHETIC_ASSUMPTION_ONLY',
      note: domain.skillName === 'Judgment Bash'
        ? 'R514 explicitly tests a synthetic Paladin Judgment Bash/Oath 1v1 sibling; it does not authenticate a live actor loadout or prove the complete R550 candidate set.'
        : 'R514 keeps Paladin Slash quarantined as an unestablished 1v1 sibling; this is a negative control, not a candidate.'
    });
  }

  return references.map(reference => ({
    ...reference,
    domainId: domain.domainId,
    className: domain.className,
    skillName: domain.skillName,
    cellKey
  }));
}

function dispositionFor(domain, mode) {
  if (domain.skillName === 'Aegis Intervention') {
    return {
      disposition: 'excluded_unsupported',
      reasonCode: 'R423_AEGIS_TARGET_SEMANTICS_UNRESOLVED',
      reason: 'R423 now enumerates enemy × one/two-recipient combinations only when the shared Engine enumerator can validate the complete same-response roster aegisProtections ledger set. The current R244 adapter does not project those ledgers, so its source path remains unresolved; historical #588 side relations and synthetic #524 ledgers do not establish current recipient eligibility, actor or target authorization.'
    };
  }
  if (domain.skillName === 'Heal' || domain.descriptorKind === 'heal') {
    return {
      disposition: 'excluded_incomplete',
      reasonCode: 'R550_HEAL_TARGET_SET_INPUT_UNKNOWN',
      reason: 'The offline R550 candidate bridge still reports target_set_input_unknown because it has no provider-emitted complete Heal target partition; exact source-bound R550 candidate rows with matching R511 decision-root and R514 independent-sibling receipts are also absent. R423 separately proves the current-viewer self or ally_alive target domain, but it is not evidence that the offline R550 provider enumerates the same candidate set. The R447 event-time pre-Poison multiplier gap remains a separate outcome-model blocker.',
      currentViewerTargetDomain: {
        status: 'conditional',
        targetType: 'descriptor_bound_self_or_ally_alive',
        evidenceClass: 'R423_current_viewer_only_not_offline_R550_candidate_proof'
      },
      outcomeStatus: {
        status: 'unresolved',
        reasonCode: 'R445_HEAL_EVENT_TIME_PRE_POISON_MULTIPLIER_UNVERIFIED',
        evidenceClass: 'outcome_model_only_not_candidate_set_completeness'
      }
    };
  }
  if (domain.skillName === 'Sanctified Breach' || domain.descriptorKind === 'support') {
    return {
      disposition: 'excluded_unsupported',
      reasonCode: 'R423_SUPPORT_PARTY_TARGET_SET_UNVERIFIED',
      reason: 'R423 does not establish the Support recipient set; the merged R443 empty-ledger guard is a prerequisite, not target-set or legality proof.'
    };
  }
  if (domain.skillName === 'Revive') {
    return {
      disposition: 'excluded_incomplete',
      reasonCode: 'R489_REVIVE_NOT_ADMITTED_FROM_TIER1_SYNTHETIC_ONLY',
      reason: 'R517 recipient coverage is Tier-1 synthetic; no accepted exact R550/R511/R514 candidate rows or accepted same-response recipient-state receipt was supplied.'
    };
  }
  if (domain.skillName === 'Judgment Seal') {
    return {
      disposition: 'excluded_incomplete',
      reasonCode: 'R489_JUDGMENT_SEAL_TARGET_AND_LIFECYCLE_UNCORROBORATED',
      reason: 'The #588 side relations are historical aggregates; no exact current-viewer Judgment Seal target/lifecycle candidate receipt was supplied.'
    };
  }
  if (mode === '1v1' && ['Slash', 'Power Slash'].includes(domain.skillName)) {
    return {
      disposition: 'excluded_incomplete',
      reasonCode: 'R509_CANDIDATE_ENUMERATION_NOT_PROVEN',
      reason: 'R509 leaves this 1v1 resource-readiness scope unresolved; a 5v5 resource pairing cannot be borrowed into 1v1.'
    };
  }
  if (domain.className === 'Paladin' && domain.skillName === 'Judgment Bash' && mode === '1v1') {
    return {
      disposition: 'excluded_incomplete',
      reasonCode: 'R489_R550_R511_R514_SOLO_FIXTURE_TIER1_ONLY',
      reason: 'The R550/R511/R514 contracts contain an exact one-candidate Paladin Judgment Bash/Oath 1v1 synthetic fixture, but it is Tier-1 only and does not supply an authenticated current-viewer or R557 training-root candidate receipt.'
    };
  }
  return {
    disposition: 'excluded_incomplete',
    reasonCode: 'R489_EXACT_R550_R511_R514_CANDIDATE_ROWS_MISSING',
    reason: 'No exact source-bound R550 candidate rows with matching R511 decision-root and R514 independent-sibling receipts were supplied for this class-skill-cell.'
  };
}

function buildSoloScopeBlockers(binding) {
  const classes = new Set(binding.classSkillDomains.map(row => row.className));
  for (const className of KNOWN_NO_ULTIMATE_SOLO_CLASSES) {
    if (!classes.has(className)) {
      fail('pinned R489 feasibility evidence names a class absent from the canonical inventory: ' + className,
        'R489_DRAFT_CLASS_INVENTORY_MISMATCH');
    }
  }
  return binding.cellKeys
    .filter(cellKey => cellKey.endsWith('::1v1'))
    .flatMap(cellKey => KNOWN_NO_ULTIMATE_SOLO_CLASSES.map(className => ({
      cellKey,
      className,
      mode: '1v1',
      status: 'no_supported_nonultimate_solo_resource_pair_in_accepted_R182_R187_R188_R190_scope',
      evidenceClass: 'source_readiness_matrix_not_a_candidate_receipt',
      reason: 'No 1v1 non-ultimate readiness pair exists for this class in the accepted historical resource corpus; the exact solo exception is Paladin::Judgment Bash::1v1 (R188/Oath).',
      testRefs: [
        'tests/offline-action-domain-matrix-r509.cjs#L51',
        'tests/offline-action-domain-matrix-r509.cjs#L64'
      ],
      feasibilityCommentUrl: 'https://github.com/AEG-1/veyra-model/issues/489#issuecomment-7623555947'
    })));
}

function buildClassCellFloorBlockers(cells) {
  const rows = [];
  for (const cell of cells) {
    for (const [className, supportedNames] of Object.entries(cell.supportedSkillNamesByClass)) {
      if (supportedNames.length === 0) {
        rows.push({
          cellKey: cell.cellKey,
          className,
          requiredSupportedDomainCount: 1,
          actualSupportedDomainCount: 0,
          status: 'blocked_empty_class_allowlist',
          reasonCode: 'STAGE_D_CANDIDATE_COVERAGE_EMPTY_CLASS_ALLOWLIST'
        });
      }
    }
  }
  return rows.sort((a, b) =>
    (a.cellKey + '::' + a.className).localeCompare(b.cellKey + '::' + b.className));
}

function generateCandidateCoverageDraftR489(api = require(path.join(ROOT, 'dist', 'veyra-headless-runtime-r508.cjs'))) {
  const Runner = require(RUNNER_PATH);
  const skillBook = require(path.join(ROOT, 'data', 'skill_book.json'));
  const binding = Runner.createCandidateCoverageBinding(api);
  const matrix = typeof api.inspectVeyraOfflineSelfPlayActionDomainMatrixR509 === 'function'
    ? api.inspectVeyraOfflineSelfPlayActionDomainMatrixR509()
    : null;
  if (!matrix || matrix.schema !== 'veyra.phase1.class_mode_action_availability_matrix.r509.v1'
      || matrix.summary?.classSkillMembershipCount !== binding.classSkillDomains.length
      || matrix.summary?.classCount !== Object.keys(skillBook.kits).length
      || matrix.summary?.rowCount !== binding.classSkillDomains.length * 2) {
    fail('R509 exact class-skill/mode matrix is unavailable or differs from R489 domain binding',
      'R489_DRAFT_R509_MATRIX_BINDING_MISMATCH');
  }

  const cells = binding.cellKeys.map(cellKey => {
    const mode = cellKey.endsWith('::1v1') ? '1v1' : '5v5';
    const domains = binding.classSkillDomains.map(expected => {
      const decision = dispositionFor(expected, mode);
      const providerRefs = providerReferences(expected, mode, binding);
      const tests = testReferences(expected, cellKey, binding);
      return {
        ...expected,
        disposition: decision.disposition,
        candidateCompleteness: 'unknown',
        candidateCount: null,
        candidateSet: null,
        candidateSetSha256: null,
        reasonCode: decision.reasonCode,
        reason: decision.reason,
        currentViewerTargetDomain: decision.currentViewerTargetDomain ?? null,
        outcomeStatus: decision.outcomeStatus ?? null,
        evidence: {
          sourceContract: {
            ...providerRefs[0],
            contractId: providerRefs[0].contractId,
            sourceRef: providerRefs[0].sourceRef
          },
          independentCoverageTest: {
            ...tests[0],
            testId: tests[0].testId,
            testRef: tests[0].testRef
          },
          providerRefs,
          testRefs: tests,
          candidateInputState: 'not_supplied',
          candidateInputGap: 'No persisted exact R550/R511/R514 candidate receipt rows were supplied to this draft generator.',
          completenessClaim: 'none',
          acceptedLiveLegality: false
        }
      };
    });
    const supportedSkillNamesByClass = Object.fromEntries(
      Object.keys(skillBook.kits).sort().map(className => [className, []])
    );
    return {
      cellKey,
      disposition: 'draft_blocked_all_domains_excluded',
      declaredDomainCount: domains.length,
      supportedDomainCount: 0,
      excludedDomainCount: domains.length,
      domainInventorySha256: Runner.digest(binding.classSkillDomains),
      classSkillDomainInventorySha256: binding.classSkillDomainInventorySha256,
      supportedSkillNamesByClass,
      domains
    };
  });

  let validatorDiagnostic;
  try {
    Runner.validateCandidateCoverageDomains({ cells }, binding, skillBook);
    validatorDiagnostic = { status: 'unexpected_validator_acceptance', code: null, accepted: true };
  } catch (error) {
    if (error?.code !== 'STAGE_D_CANDIDATE_COVERAGE_ALL_EXCLUDED') {
      fail('the maintained R489 validator rejected the blocked draft for an unexpected reason: '
        + String(error?.code || error?.message || error),
      'R489_DRAFT_VALIDATOR_DIVERGENCE');
    }
    validatorDiagnostic = {
      status: 'blocked_by_existing_candidate_coverage_validator',
      code: error.code,
      accepted: false,
      message: String(error.message || error)
    };
  }

  const classCellFloorBlockers = buildClassCellFloorBlockers(cells);
  const soloScopeBlockers = buildSoloScopeBlockers(binding);
  const draftPayload = {
    schema: DRAFT_SCHEMA,
    version: 1,
    status: 'draft_blocked',
    scope: 'r557_v3_training_only_candidate_coverage_diagnostic',
    coverageMode: 'complete_87_domain_inventory_all_exclusions_until_exact_receipts_exist',
    candidateCompletenessMode: 'no_candidate_completeness_claim',
    claim: 'not_accepted_not_trainable',
    binding,
    sourceReadinessMatrix: {
      schema: matrix.schema,
      evidenceTier: matrix.evidenceTier,
      matrixSha256: matrix.sha256,
      classSkillMembershipCount: matrix.summary.classSkillMembershipCount,
      classCount: matrix.summary.classCount,
      rowCount: matrix.summary.rowCount,
      classificationCounts: matrix.summary.classificationCounts,
      completeDomainCount: matrix.summary.classificationCounts?.complete ?? null,
      qualificationEligible: matrix.qualificationEligible,
      actorLoadoutAuthenticated: matrix.actorLoadoutAuthenticated,
      classResourceMappingComplete: matrix.classResourceMappingComplete,
      testPath: 'tests/offline-action-domain-matrix-r509.cjs'
    },
    candidateInputs: {
      status: 'not_supplied',
      r550CandidateRows: 0,
      r511DecisionRootReceipts: 0,
      r514IndependentSiblingReceipts: 0,
      defaultAcceptedReceiptExists: fs.existsSync(ACCEPTED_RECEIPT_PATH),
      note: 'A synthetic fixture or R550 Tier-1 assumption cannot be copied into accepted candidate coverage. This generator does not accept free-form candidate rows.'
    },
    cells,
    blockers: {
      validator: validatorDiagnostic,
      emptyClassCellAllowlistCount: classCellFloorBlockers.length,
      classCellFloorBlockers,
      knownNoUltimateSoloScopeBlockerCount: soloScopeBlockers.length,
      knownNoUltimateSoloScopeBlockers: soloScopeBlockers
    },
    summary: {
      cellCount: cells.length,
      declaredDomainCountPerCell: binding.classSkillDomains.length,
      draftDomainRowCount: cells.reduce((sum, cell) => sum + cell.domains.length, 0),
      supportedCompleteDomainCount: 0,
      excludedDomainCount: cells.reduce((sum, cell) => sum + cell.domains.length, 0),
      candidateRowCount: 0,
      emptyClassCellAllowlistCount: classCellFloorBlockers.length,
      knownNoUltimateSoloScopeBlockerCount: soloScopeBlockers.length
    },
    authorization: {
      candidateCoverageAccepted: false,
      trainingEligible: false,
      qualificationEligible: false,
      actionSubmissionEnabled: false,
      productionActivationEnabled: false
    }
  };
  return Object.freeze({ ...draftPayload, draftSha256: Runner.digest(draftPayload) });
}

function fileIdentity(filePath) {
  try {
    const stat = fs.statSync(filePath);
    return { device: stat.dev, inode: stat.ino };
  } catch (error) {
    if (error && error.code === 'ENOENT') return null;
    throw error;
  }
}

function sameFileIdentity(leftPath, rightPath) {
  const left = fileIdentity(leftPath);
  const right = fileIdentity(rightPath);
  return !!left && !!right && left.device === right.device && left.inode === right.inode;
}

function canonicalCandidateDraftDestination(resolved) {
  fs.mkdirSync(path.dirname(resolved), { recursive: true });

  let realParent;
  let realAcceptedParent;
  try {
    realParent = fs.realpathSync(path.dirname(resolved));
    realAcceptedParent = fs.realpathSync(path.dirname(ACCEPTED_RECEIPT_PATH));
  } catch (error) {
    fail('candidate draft destination and accepted receipt parent must resolve to real directories',
      'R489_DRAFT_DESTINATION_UNRESOLVED');
  }

  const canonicalDestination = path.join(realParent, path.basename(resolved));
  const canonicalAcceptedPath = path.join(
    realAcceptedParent,
    path.basename(ACCEPTED_RECEIPT_PATH)
  );
  if (canonicalDestination === canonicalAcceptedPath) {
    fail('a blocked draft cannot write through a symlinked parent to the accepted R489 receipt path',
      'R489_DRAFT_ACCEPTED_PATH_FORBIDDEN');
  }

  try {
    const destinationEntry = fs.lstatSync(canonicalDestination);
    if (destinationEntry.isSymbolicLink()) {
      fail('candidate draft output cannot be a symbolic link',
        'R489_DRAFT_DESTINATION_SYMLINK_FORBIDDEN');
    }
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  if (sameFileIdentity(canonicalDestination, ACCEPTED_RECEIPT_PATH)) {
    fail('a blocked draft cannot overwrite a hard-link alias of the accepted R489 receipt',
      'R489_DRAFT_ACCEPTED_PATH_FORBIDDEN');
  }

  return canonicalDestination;
}

function writeCandidateCoverageDraftR489(outputPath, draft = generateCandidateCoverageDraftR489()) {
  if (typeof outputPath !== 'string' || !outputPath.trim()) {
    fail('an explicit output path is required; accepted receipt path is never a default',
      'R489_DRAFT_OUTPUT_PATH_REQUIRED');
  }
  const resolved = path.resolve(ROOT, outputPath);
  if (resolved === ACCEPTED_RECEIPT_PATH) {
    fail('a blocked draft cannot overwrite the accepted R489 receipt path',
      'R489_DRAFT_ACCEPTED_PATH_FORBIDDEN');
  }
  const destination = canonicalCandidateDraftDestination(resolved);
  fs.writeFileSync(destination, JSON.stringify(draft, null, 2) + '\n', { mode: 0o600 });
  return destination;
}

function main(argv = process.argv.slice(2)) {
  let outputPath = null;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (argv[index] === '--output') {
      outputPath = argv[++index];
      if (!outputPath) fail('--output requires a path', 'R489_DRAFT_ARGUMENT_INVALID');
    } else {
      fail('unsupported argument: ' + arg, 'R489_DRAFT_ARGUMENT_INVALID');
    }
  }
  const draft = generateCandidateCoverageDraftR489();
  const summary = {
    schema: draft.schema,
    status: draft.status,
    draftSha256: draft.draftSha256,
    cellCount: draft.summary.cellCount,
    draftDomainRowCount: draft.summary.draftDomainRowCount,
    supportedCompleteDomainCount: draft.summary.supportedCompleteDomainCount,
    candidateRowCount: draft.summary.candidateRowCount,
    emptyClassCellAllowlistCount: draft.summary.emptyClassCellAllowlistCount,
    knownNoUltimateSoloScopeBlockerCount: draft.summary.knownNoUltimateSoloScopeBlockerCount,
    validatorBlockedBy: draft.blockers.validator.code,
    output: outputPath || 'stdout_only'
  };
  if (outputPath) writeCandidateCoverageDraftR489(outputPath, draft);
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  return 0;
}

if (require.main === module) {
  try {
    process.exitCode = main();
  } catch (error) {
    process.stderr.write(JSON.stringify({
      code: String(error?.code || 'R489_DRAFT_ERROR'),
      message: String(error?.message || error).slice(0, 600)
    }) + '\n');
    process.exitCode = 1;
  }
}

module.exports = Object.freeze({
  DRAFT_SCHEMA,
  generateCandidateCoverageDraftR489,
  writeCandidateCoverageDraftR489,
  sameFileIdentity,
  main
});
