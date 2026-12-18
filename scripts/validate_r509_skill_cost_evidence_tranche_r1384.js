'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const TRANCHE_PATH = 'tests/fixtures/r509_token_cost_evidence_tranche_r1384.json';
const INPUTS = Object.freeze([
  ['data/skill_book.json', '14ea5f9118cb7c1d26f1aed4e7ab6818e91c4cc9'],
  ['data/skill_cost_reference_2026-11-06.json', 'c1de93e9fa1e30b9105e0c1f7fe3c75909809ab1'],
  ['data/nonultimate_advanced_resource_readiness_rules_research182.json', 'a59ce195c7c79dd051d9215ee39e5af16aaef0ee'],
  ['data/nonultimate_advanced_resource_readiness_rules_research187.json', '1811600d07acad18c695df2c90610df74c73f5d9'],
  ['data/nonultimate_advanced_resource_readiness_rules_research188.json', '10512e8a31fb8fb137545e73372ff3fbe7af3dc1'],
  ['data/nonultimate_advanced_resource_readiness_rules_research190.json', 'ff6d74529b4de3bd6f64fb0cc49229f6ba299108'],
  ['data/nonultimate_no_advanced_resource_readiness_rules_research189.json', '902f6d0522bf25e7f414983321b0c58d6ffefdb7'],
  ['tests/offline-action-domain-matrix-r509.cjs', 'fb78a4d4617aa55b542f3019781d77117b441cae']
].map(([path, gitBlobSha]) => ({ path, gitBlobSha })));
const CONSUMERS = Object.freeze({
  currentViewerDescriptor: 'src/actions/current_viewer_skill_descriptor_metadata.js',
  availability: 'src/actions/native_availability_evidence_adapter.js#resolveTokenCostEvidence',
  canonicalCatalog: 'src/actions/native_action_catalog.js#validateCanonicalSkillTokenCost',
  matrix: 'tests/offline-action-domain-matrix-r509.cjs',
  regression: 'tests/current-viewer-token-cost-evidence.cjs'
});
const COST_CONTRACT = Object.freeze({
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
  'Historical cost reference is an aggregate cohort cross-check, not a per-event join to the current viewer descriptor.',
  'Match, actor, event and descriptor identifiers are not retained in the historical cost reference; uniqueMatches is an aggregate denominator only.',
  'The live current-viewer me.skills.cost must be rebound and revalidated on every decision. The pinned DevTools receipt does not retain current descriptor cost values.',
  'Canonical token cost does not establish current actor class-kit membership, target legality, readiness, resource transition, gain, refund, reward, free-proc probability, turn reset, death persistence, server acceptance or write authorization.',
  "R509 class-kit rows remain diagnostic only. Historical cost consistency does not change any row's R509 disposition or qualify it for training/WPR."
]);

function readJson(root, relativePath) {
  return JSON.parse(fs.readFileSync(path.resolve(root, relativePath), 'utf8'));
}
function clone(value) {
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
  const [skillBook, costReference, R182, R187, R188, R190, R189] = INPUTS.slice(0, 7)
    .map(row => readJson(root, row.path));
  const modeName = value => value === 'solo' || value === '1v1' ? '1v1'
    : value === 'team' || value === '5v5' ? '5v5' : null;
  const sources = [
    { rules: R182, path: INPUTS[2].path, defaults: ['5v5'] },
    { rules: R187, path: INPUTS[3].path, defaults: ['5v5'] },
    { rules: R188, path: INPUTS[4].path, defaults: [] },
    { rules: R190, path: INPUTS[5].path, defaults: [] }
  ];
  const scopesBySkill = new Map();
  const readinessEvidenceByResearchId = {};
  for (const source of sources) {
    const rulesBySkill = {};
    readinessEvidenceByResearchId[source.rules.researchId] = {
      sourcePath: source.path,
      evidence: source.rules.evidence,
      method: source.rules.method,
      scope: source.rules.scope,
      skillRules: rulesBySkill
    };
    for (const [skillName, rule] of Object.entries(source.rules.skills || {})) {
      const ruleRecord = {
        resourceNames: rule.resourceNames || [],
        mode: rule.mode,
        modes: rule.modes || [],
        rosterCombatantsPerSide: rule.rosterCombatantsPerSide,
        explicitCurrentResourceRequired: rule.explicitCurrentResourceRequired === true,
        explicitResourceMaxRequired: rule.explicitResourceMaxRequired === true,
        resourceMax: rule.resourceMax,
        supportedCurrentResourceValues: rule.supportedCurrentResourceValues || [],
        soloActionPairs: rule.soloActionPairs,
        soloMatches: rule.soloMatches,
        fiveV5ActionPairs: rule.fiveV5ActionPairs,
        uniqueMatches: rule.uniqueMatches,
        observations: rule.observations
      };
      // Match JSON serialization semantics for absent optional source fields.
      rulesBySkill[skillName] = JSON.parse(JSON.stringify(ruleRecord));
      const rawModes = Array.isArray(rule.modes) ? rule.modes
        : (rule.mode ? [rule.mode] : source.defaults);
      for (const resourceName of rule.resourceNames || []) {
        for (const mode of [...new Set(rawModes.map(modeName).filter(Boolean))]) {
          const scope = {
            researchId: source.rules.researchId,
            sourcePath: source.path,
            resourceName,
            mode,
            rosterCombatantsPerSide: rule.rosterCombatantsPerSide || (mode === '1v1' ? 1 : 5),
            ...(rule.resourceMax == null ? {} : { resourceMax: rule.resourceMax }),
            ...(Array.isArray(rule.supportedCurrentResourceValues)
              ? { supportedCurrentResourceValues: rule.supportedCurrentResourceValues.slice() } : {}),
            explicitCurrentResourceRequired: rule.explicitCurrentResourceRequired === true,
            explicitResourceMaxRequired: rule.explicitResourceMaxRequired === true
          };
          if (!scopesBySkill.has(skillName)) scopesBySkill.set(skillName, []);
          scopesBySkill.get(skillName).push(scope);
        }
      }
    }
  }
  for (const scopes of scopesBySkill.values()) {
    scopes.sort((a, b) => a.mode.localeCompare(b.mode)
      || a.resourceName.localeCompare(b.resourceName)
      || a.researchId.localeCompare(b.researchId));
  }
  readinessEvidenceByResearchId[R189.researchId] = {
    sourcePath: INPUTS[6].path,
    evidence: R189.evidence,
    method: R189.method,
    scope: R189.scope,
    skillRules: Object.fromEntries(Object.entries(R189.skills || {}).map(([name, row]) => [
      name, {
        kind: row.kind,
        tokenCost: row.tokenCost,
        matchingAdvancedResourceEvents: row.matchingAdvancedResourceEvents,
        exactAdjacentPairsEitherDirection: row.exactAdjacentPairsEitherDirection
      }
    ]))
  };

  const costs = {};
  for (const skillName of Object.keys(skillBook.skills).sort()) {
    const historic = costReference.skills?.[skillName];
    assert.ok(historic, 'historical cost reference is missing ' + skillName);
    costs[skillName] = {
      canonicalCost: skillBook.skills[skillName].cost,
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
        matchIds: false, eventIds: false, actorIds: false, viewerDecisionIds: false
      }
    };
  }

  const audited = new Set(['Cleric::Revive', 'Saint::Revive', 'Inquisitor::Revive']);
  const rows = [];
  const counts = { complete: 0, conditional: 0, 'synthetic-assumption-only': 0, unresolved: 0 };
  for (const [className, skillNames] of Object.entries(skillBook.kits || {})) {
    for (const skillName of skillNames) {
      const skill = skillBook.skills[skillName];
      assert.ok(skill, 'class kit refers to missing skill ' + className + '::' + skillName);
      for (const mode of ['1v1', '5v5']) {
        let target = { status: 'unresolved', consumer: null };
        if (skill.kind === 'atk' && skillName === 'Aegis Intervention') target = {
          status: 'conditional',
          consumer: 'src/actions/aegis_recipient_sets_shared.js + src/actions/current_viewer_action_envelope_provider.js'
        };
        else if (skill.kind === 'atk') target = {
          status: 'conditional', consumer: 'src/actions/current_viewer_target_provider.js'
        };
        else if (skill.kind === 'heal') target = {
          status: 'conditional',
          consumer: 'src/actions/current_viewer_target_provider.js + src/actions/current_viewer_skill_descriptor_metadata.js'
        };
        else if (skill.kind === 'revive') target = {
          status: 'conditional', consumer: 'src/actions/current_viewer_target_provider.js'
        };
        else if (skill.kind === 'support' && skillName === 'Sanctified Breach' && mode === '5v5') {
          target = { status: 'conditional', consumer: 'src/actions/current_viewer_action_envelope_provider.js' };
        }

        const noAdvancedRule = R189.skills?.[skillName];
        const noAdvanced = Boolean(noAdvancedRule
          && noAdvancedRule.kind === skill.kind && noAdvancedRule.tokenCost === skill.cost);
        const scopes = skill.ult || noAdvanced ? []
          : (scopesBySkill.get(skillName) || []).filter(scope => scope.mode === mode);
        const resource = {
          status: skill.ult || noAdvanced ? 'not_applicable' : scopes.length ? 'conditional' : 'unresolved',
          scopeRefs: scopes.map(scope => ({
            researchId: scope.researchId, resourceName: scope.resourceName
          }))
        };
        let modeRestriction = { status: 'not_applicable', evidenceRefs: [] };
        if (skillName === 'Judgment Bash') modeRestriction = {
          status: 'conditional',
          evidenceRefs: [mode === '1v1'
            ? 'JUDGMENT-BASH-OATH-SOLO-ZERO-METER-READINESS-R188'
            : 'JUDGMENT-BASH-OATH-TEAM-OBSERVED-STATE-READINESS-R190']
        };
        else if (skillName === 'Sanctified Breach' && mode === '1v1') {
          modeRestriction = { status: 'unresolved', evidenceRefs: [] };
        }
        const memberAudited = audited.has(className + '::' + skillName);
        const unresolved = [target, resource, modeRestriction]
          .some(disposition => disposition.status === 'unresolved');
        const r509Disposition = unresolved ? 'unresolved'
          : memberAudited ? 'conditional' : 'synthetic-assumption-only';
        counts[r509Disposition] += 1;
        rows.push({
          rowKey: className + '::' + skillName + '::' + mode,
          className, skillName, mode,
          tokenCostEvidenceRef: skillName,
          classKitMembership: memberAudited ? 'capture_audited_membership' : 'reference_only',
          authenticatedCurrentActorLoadout: false,
          targetDomain: target,
          resourceReadiness: resource,
          modeRestrictions: modeRestriction,
          r509Disposition,
          qualificationEligible: false
        });
      }
    }
  }

  const membershipCount = Object.values(skillBook.kits || {}).reduce((n, rows) => n + rows.length, 0);
  return {
    schema: 'veyra.r509.token_cost_row_evidence_tranche.r1384.v1',
    version: 'r1384.3',
    scope: {
      evidenceFamily: 'canonical and historical token skill cost',
      rowGrain: 'class-skill membership x explicit mode',
      classSkillMembershipCount: membershipCount,
      modes: ['1v1', '5v5'],
      doesNotClaim: 'complete legal-action or current actor loadout coverage'
    },
    pinnedInputs: INPUTS.map(row => ({ ...row })),
    historicalCohort: {
      sourcePath: INPUTS[1].path,
      schema: costReference.schema,
      captureParts: costReference.scope.captureParts,
      normalizedEvents: costReference.scope.normalizedEvents,
      skillCostRows: costReference.scope.skillCostRows,
      uniqueMatches: costReference.scope.uniqueMatches,
      identityRetention: { matchIds: false, eventIds: false, actorIds: false, perObservationLinks: false }
    },
    currentDecisionCostContract: clone(COST_CONTRACT),
    consumers: clone(CONSUMERS),
    readinessEvidenceByResearchId,
    costEvidenceBySkill: costs,
    rows,
    summary: {
      classSkillMembershipCount: membershipCount,
      uniqueSkillCount: Object.keys(skillBook.skills).length,
      modeRowCount: rows.length,
      historicalCostSkills: Object.keys(costs).length,
      classificationCounts: counts,
      completeRows: counts.complete,
      qualificationEligibleRows: 0
    },
    boundaries: [...BOUNDARIES]
  };
}

function validateR509SkillCostEvidenceTranche(repositoryRoot = path.resolve(__dirname, '..')) {
  const root = path.resolve(repositoryRoot);
  const manifest = readJson(root, TRANCHE_PATH);
  const expected = buildExpectedTranche(root);
  assert.deepStrictEqual(manifest.pinnedInputs, expected.pinnedInputs,
    'tranche must cite exact source identities');
  for (const input of manifest.pinnedInputs) {
    const bytes = fs.readFileSync(path.resolve(root, input.path));
    assert.equal(gitBlobSha(bytes), input.gitBlobSha,
      'pinned evidence input changed without explicit tranche refresh: ' + input.path);
  }
  for (const relativePath of Object.values(CONSUMERS).map(value => value.split('#')[0])) {
    assert.ok(fs.existsSync(path.resolve(root, relativePath)),
      'maintained evidence consumer is missing: ' + relativePath);
  }
  assert.deepStrictEqual(manifest, expected,
    'row-level mapping must reconstruct exactly from canonical skill/cost inputs');
  assert.equal(expected.summary.classSkillMembershipCount, 87);
  assert.equal(expected.summary.uniqueSkillCount, 43);
  assert.equal(expected.summary.modeRowCount, 174);
  assert.deepStrictEqual(expected.summary.classificationCounts, {
    complete: 0, conditional: 6, 'synthetic-assumption-only': 96, unresolved: 72
  });
  assert.equal(expected.summary.qualificationEligibleRows, 0);
  assert.ok(Object.values(expected.costEvidenceBySkill).every(row =>
    row.historical.status === 'consistent_in_capture_cohort'
      && Number.isSafeInteger(row.historical.observations) && row.historical.observations > 0
      && row.historical.baseCost === row.canonicalCost
      && row.historical.effectiveCost === row.canonicalCost
      && row.historical.scaledCost === row.canonicalCost
      && row.historical.costMultiplier === 1),
  'all 43 historical costs must agree with canonical costs within their source cohort');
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
  process.stdout.write('R509 token-cost evidence tranche validated: ' + result.modeRowCount
    + ' rows / ' + result.historicalCostSkills + ' skills; historical-only; zero training-qualified rows\n');
}
module.exports = Object.freeze({ buildExpectedTranche, validateR509SkillCostEvidenceTranche });
