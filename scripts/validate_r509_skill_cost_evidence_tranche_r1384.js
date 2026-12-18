'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const TRANCHE_PATH = 'tests/fixtures/r509_token_cost_evidence_tranche_r1384.json';
const PINNED_INPUTS = Object.freeze([
  { path: 'data/skill_book.json', gitBlobSha: '14ea5f9118cb7c1d26f1aed4e7ab6818e91c4cc9' },
  { path: 'data/skill_cost_reference_2026-11-06.json', gitBlobSha: 'c1de93e9fa1e30b9105e0c1f7fe3c75909809ab1' },
  { path: 'data/nonultimate_advanced_resource_readiness_rules_research182.json', gitBlobSha: 'a59ce195c7c79dd051d9215ee39e5af16aaef0ee' },
  { path: 'data/nonultimate_advanced_resource_readiness_rules_research187.json', gitBlobSha: '1811600d07acad18c695df2c90610df74c73f5d9' },
  { path: 'data/nonultimate_advanced_resource_readiness_rules_research188.json', gitBlobSha: '10512e8a31fb8fb137545e73372ff3fbe7af3dc1' },
  { path: 'data/nonultimate_advanced_resource_readiness_rules_research190.json', gitBlobSha: 'ff6d74529b4de3bd6f64fb0cc49229f6ba299108' },
  { path: 'data/nonultimate_no_advanced_resource_readiness_rules_research189.json', gitBlobSha: '902f6d0522bf25e7f414983321b0c58d6ffefdb7' },
  { path: 'tests/offline-action-domain-matrix-r509.cjs', gitBlobSha: 'fb78a4d4617aa55b542f3019781d77117b441cae' }
]);
const CONSUMERS = Object.freeze({
  currentViewerDescriptor: 'src/actions/current_viewer_skill_descriptor_metadata.js',
  availability: 'src/actions/native_availability_evidence_adapter.js#resolveTokenCostEvidence',
  canonicalCatalog: 'src/actions/native_action_catalog.js#validateCanonicalSkillTokenCost',
  matrix: 'tests/offline-action-domain-matrix-r509.cjs',
  regression: 'tests/current-viewer-token-cost-evidence.cjs'
});
const CURRENT_DECISION_COST_CONTRACT = Object.freeze({
  sourceField: 'pvp_battle_state.php.me.skills[].cost',
  requiredWireShape: 'own data property containing a nonnegative safe-integer JSON number',
  equalityRule: 'same-response descriptor cost must equal the canonical skill_book cost for the same named skill',
  runtimePath: [
    'runtime/adapters/game_client_state_adapter.js',
    'src/actions/current_viewer_skill_descriptor_metadata.js',
    'src/actions/native_availability_evidence_adapter.js#resolveTokenCostEvidence',
    'src/actions/native_action_catalog.js#validateCanonicalSkillTokenCost'
  ],
  regressionPath: 'tests/current-viewer-token-cost-evidence.cjs',
  currentResponseValuesRetainedByPinnedReceipt: false,
  revalidationRequiredEveryDecision: true
});
const BOUNDARIES = Object.freeze([
  'The historical cost reference is an aggregate cohort cross-check, not a per-event join to the current viewer descriptor.',
  'Match, actor, event and descriptor identifiers are not retained in the historical cost reference; uniqueMatches is an aggregate denominator only.',
  'The live current-viewer me.skills.cost must be rebound and revalidated on every decision. The pinned DevTools receipt does not retain current descriptor cost values.',
  'Canonical token cost does not establish current actor class-kit membership, target legality, readiness, resource transition, gain, refund, reward, free-proc probability, turn reset, death persistence, server acceptance or write authorization.',
  'R509 class-kit rows remain diagnostic only. Historical cost consistency does not change any row R509 disposition or qualify it for training/WPR.'
]);

function readJson(root, relativePath) {
  return JSON.parse(fs.readFileSync(path.resolve(root, relativePath), 'utf8'));
}

function clonePlain(value) {
  return JSON.parse(JSON.stringify(value));
}

function gitBlobSha(bytes) {
  const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  return crypto.createHash('sha1')
    .update(Buffer.from('blob ' + buffer.length + String.fromCharCode(0)))
    .update(buffer)
    .digest('hex');
}

function buildExpectedTranche(root) {
  const skillBook = readJson(root, 'data/skill_book.json');
  const costReference = readJson(root, 'data/skill_cost_reference_2026-11-06.json');
  const R182 = readJson(root, 'data/nonultimate_advanced_resource_readiness_rules_research182.json');
  const R187 = readJson(root, 'data/nonultimate_advanced_resource_readiness_rules_research187.json');
  const R188 = readJson(root, 'data/nonultimate_advanced_resource_readiness_rules_research188.json');
  const R190 = readJson(root, 'data/nonultimate_advanced_resource_readiness_rules_research190.json');
  const R189 = readJson(root, 'data/nonultimate_no_advanced_resource_readiness_rules_research189.json');
  const modeName = value => value === 'solo' || value === '1v1' ? '1v1'
    : value === 'team' || value === '5v5' ? '5v5' : null;
  const ruleSources = [
    { rules: R182, path: 'data/nonultimate_advanced_resource_readiness_rules_research182.json', defaultModes: ['5v5'] },
    { rules: R187, path: 'data/nonultimate_advanced_resource_readiness_rules_research187.json', defaultModes: ['5v5'] },
    { rules: R188, path: 'data/nonultimate_advanced_resource_readiness_rules_research188.json', defaultModes: [] },
    { rules: R190, path: 'data/nonultimate_advanced_resource_readiness_rules_research190.json', defaultModes: [] }
  ];
  const scopesBySkill = new Map();
  for (const source of ruleSources) {
    for (const [skillName, rule] of Object.entries(source.rules.skills || {})) {
      const rawModes = Array.isArray(rule.modes) ? rule.modes
        : (rule.mode ? [rule.mode] : source.defaultModes);
      const modes = [...new Set(rawModes.map(modeName).filter(Boolean))];
      for (const resourceName of rule.resourceNames || []) {
        for (const mode of modes) {
          const scope = {
            resourceName,
            mode,
            researchId: source.rules.researchId,
            sourcePath: source.path,
            evidence: source.rules.evidence,
            rosterCombatantsPerSide: rule.rosterCombatantsPerSide || (mode === '1v1' ? 1 : 5),
            explicitCurrentResourceRequired: rule.explicitCurrentResourceRequired === true,
            explicitResourceMaxRequired: rule.explicitResourceMaxRequired === true,
            ...(rule.resourceMax == null ? {} : { resourceMax: rule.resourceMax }),
            ...(Array.isArray(rule.supportedCurrentResourceValues)
              ? { supportedCurrentResourceValues: rule.supportedCurrentResourceValues.slice() } : {}),
            pairRequirements: clonePlain(source.rules.scope?.pairRequirements || {})
          };
          if (!scopesBySkill.has(skillName)) scopesBySkill.set(skillName, []);
          scopesBySkill.get(skillName).push(scope);
        }
      }
    }
  }
  for (const scopes of scopesBySkill.values()) {
    scopes.sort((left, right) => left.mode.localeCompare(right.mode)
      || left.resourceName.localeCompare(right.resourceName)
      || left.researchId.localeCompare(right.researchId));
  }

  const auditedMemberships = new Set([
    'Cleric::Revive', 'Saint::Revive', 'Inquisitor::Revive'
  ]);
  const costEvidenceBySkill = {};
  for (const skillName of Object.keys(skillBook.skills).sort()) {
    const skill = skillBook.skills[skillName];
    const historic = costReference.skills?.[skillName];
    assert.ok(historic, 'historical cost reference is missing ' + skillName);
    costEvidenceBySkill[skillName] = {
      canonicalCost: skill.cost,
      canonicalSource: 'data/skill_book.json#skills.' + skillName + '.cost',
      historical: {
        status: historic.status,
        observations: historic.observations,
        baseCost: historic.baseCost,
        effectiveCost: historic.effectiveCost,
        scaledCost: historic.scaledCost,
        costMultiplier: historic.costMultiplier,
        source: 'data/skill_cost_reference_2026-11-06.json#skills.' + skillName
      },
      evidenceDisposition: 'historical_cohort_only',
      retainedIdentity: {
        matchIds: false,
        eventIds: false,
        actorIds: false,
        viewerDecisionIds: false
      }
    };
  }

  const rows = [];
  const classificationCounts = {
    complete: 0,
    conditional: 0,
    'synthetic-assumption-only': 0,
    unresolved: 0
  };
  let classSkillMembershipCount = 0;
  for (const [className, skillNames] of Object.entries(skillBook.kits || {})) {
    for (const skillName of skillNames) {
      classSkillMembershipCount += 1;
      const skill = skillBook.skills[skillName];
      assert.ok(skill, 'class kit refers to absent skill ' + className + '::' + skillName);
      const memberAudited = auditedMemberships.has(className + '::' + skillName);
      const allScopes = scopesBySkill.get(skillName) || [];
      for (const mode of ['1v1', '5v5']) {
        let target = { status: 'unresolved', sourcePath: null };
        if (skill.kind === 'atk') {
          target = { status: 'conditional', sourcePath: 'src/actions/current_viewer_target_provider.js' };
        } else if (skill.kind === 'heal') {
          target = {
            status: 'conditional',
            sourcePath: 'src/actions/current_viewer_target_provider.js + src/actions/current_viewer_skill_descriptor_metadata.js'
          };
        } else if (skill.kind === 'revive') {
          target = { status: 'conditional', sourcePath: 'src/actions/current_viewer_target_provider.js' };
        } else if (skill.kind === 'support' && skillName === 'Sanctified Breach' && mode === '5v5') {
          target = {
            status: 'conditional',
            sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research187.json + src/actions/current_viewer_action_envelope_provider.js'
          };
        }

        let modeRestriction = { status: 'not_applicable', sourcePath: null };
        if (skillName === 'Judgment Bash') {
          modeRestriction = {
            status: 'conditional',
            sourcePath: mode === '1v1'
              ? 'data/nonultimate_advanced_resource_readiness_rules_research188.json'
              : 'data/nonultimate_advanced_resource_readiness_rules_research190.json'
          };
        } else if (skillName === 'Sanctified Breach' && mode === '1v1') {
          modeRestriction = { status: 'unresolved', sourcePath: null };
        }

        const r189 = R189.skills?.[skillName];
        const noAdvancedResourceGate = Boolean(r189
          && r189.kind === skill.kind && r189.tokenCost === skill.cost);
        let resourceReadiness = { status: 'unresolved', scopes: [] };
        if (skill.ult === true || noAdvancedResourceGate) {
          resourceReadiness = { status: 'not_applicable', scopes: [] };
        } else {
          const scopes = allScopes.filter(scope => scope.mode === mode).map(clonePlain);
          resourceReadiness = scopes.length
            ? { status: 'conditional', scopes }
            : { status: 'unresolved', scopes: [] };
        }

        const unresolvedDomain = target.status === 'unresolved'
          || resourceReadiness.status === 'unresolved'
          || modeRestriction.status === 'unresolved';
        const r509Disposition = unresolvedDomain ? 'unresolved'
          : memberAudited ? 'conditional' : 'synthetic-assumption-only';
        classificationCounts[r509Disposition] += 1;
        rows.push({
          rowKey: className + '::' + skillName + '::' + mode,
          className,
          skillName,
          mode,
          tokenCostEvidenceRef: skillName,
          classKitMembership: memberAudited ? 'capture_audited_membership' : 'reference_only',
          authenticatedCurrentActorLoadout: false,
          r509DomainEvidence: {
            targetDomain: target,
            resourceReadiness,
            modeRestrictions: modeRestriction
          },
          r509Disposition,
          qualificationEligible: false
        });
      }
    }
  }

  const classSkillMembershipCount = Object.values(skillBook.kits || {})
    .reduce((count, skillNames) => count + skillNames.length, 0);
  return {
    schema: 'veyra.r509.token_cost_row_evidence_tranche.r1384.v1',
    version: 'r1384.1',
    scope: {
      evidenceFamily: 'canonical and historical token skill cost',
      rowGrain: 'class-skill membership x explicit mode',
      classSkillMembershipCount,
      modes: ['1v1', '5v5'],
      doesNotClaim: 'complete legal-action or current actor loadout coverage'
    },
    pinnedInputs: PINNED_INPUTS.map(row => ({ ...row })),
    historicalCohort: {
      sourcePath: 'data/skill_cost_reference_2026-11-06.json',
      schema: costReference.schema,
      captureParts: costReference.scope?.captureParts || [],
      normalizedEvents: costReference.scope?.normalizedEvents,
      skillCostRows: costReference.scope?.skillCostRows,
      uniqueMatches: costReference.scope?.uniqueMatches,
      identityRetention: {
        matchIds: false,
        eventIds: false,
        actorIds: false,
        perObservationLinks: false
      }
    },
    currentDecisionCostContract: clonePlain(CURRENT_DECISION_COST_CONTRACT),
    consumers: clonePlain(CONSUMERS),
    costEvidenceBySkill,
    rows,
    summary: {
      classSkillMembershipCount,
      uniqueSkillCount: Object.keys(skillBook.skills).length,
      modeRowCount: rows.length,
      historicalCostSkills: Object.keys(costEvidenceBySkill).length,
      classificationCounts,
      completeRows: classificationCounts.complete,
      qualificationEligibleRows: 0
    },
    boundaries: [...BOUNDARIES]
  };
}

function validateR509SkillCostEvidenceTranche(repositoryRoot = path.resolve(__dirname, '..')) {
  const root = path.resolve(repositoryRoot);
  const manifestPath = path.resolve(root, TRANCHE_PATH);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const expected = buildExpectedTranche(root);
  assert.deepStrictEqual(manifest.pinnedInputs, expected.pinnedInputs,
    'tranche must cite the exact source/data identities it was derived from');

  for (const input of manifest.pinnedInputs) {
    const bytes = fs.readFileSync(path.resolve(root, input.path));
    assert.equal(gitBlobSha(bytes), input.gitBlobSha,
      'pinned evidence input changed without an explicit tranche refresh: ' + input.path);
  }
  for (const relativePath of Object.values(CONSUMERS).map(value => value.split('#')[0])) {
    assert.ok(fs.existsSync(path.resolve(root, relativePath)),
      'maintained evidence consumer is missing: ' + relativePath);
  }
  assert.deepStrictEqual(manifest, expected,
    'row-to-evidence mapping must reconstruct exactly from canonical skill/cost inputs and R509 scope sources');

  assert.equal(expected.summary.classSkillMembershipCount, 87);
  assert.equal(expected.summary.uniqueSkillCount, 43);
  assert.equal(expected.summary.modeRowCount, 174);
  assert.deepStrictEqual(expected.summary.classificationCounts, {
    complete: 0,
    conditional: 6,
    'synthetic-assumption-only': 96,
    unresolved: 72
  });
  assert.equal(expected.summary.qualificationEligibleRows, 0);
  assert.ok(Object.values(expected.costEvidenceBySkill).every(row =>
    row.historical.status === 'consistent_in_capture_cohort'
      && Number.isSafeInteger(row.historical.observations) && row.historical.observations > 0
      && row.historical.baseCost === row.canonicalCost
      && row.historical.effectiveCost === row.canonicalCost
      && row.historical.scaledCost === row.canonicalCost
      && row.historical.costMultiplier === 1),
  'every historical cost row must remain exactly cohort-consistent with its canonical skill cost');

  return {
    schema: expected.schema,
    version: expected.version,
    classSkillMembershipCount: expected.summary.classSkillMembershipCount,
    uniqueSkillCount: expected.summary.uniqueSkillCount,
    modeRowCount: expected.summary.modeRowCount,
    historicalCostSkills: expected.summary.historicalCostSkills,
    classificationCounts: expected.summary.classificationCounts,
    qualificationEligibleRows: expected.summary.qualificationEligibleRows
  };
}

if (require.main === module) {
  const result = validateR509SkillCostEvidenceTranche();
  process.stdout.write('R509 token-cost evidence tranche validated: '
    + result.modeRowCount + ' rows / ' + result.historicalCostSkills
    + ' skills; historical-only, 0 qualification-eligible rows\n');
}

module.exports = Object.freeze({
  buildExpectedTranche,
  validateR509SkillCostEvidenceTranche
});
