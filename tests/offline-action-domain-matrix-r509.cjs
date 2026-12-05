'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const matrix = api.inspectVeyraOfflineSelfPlayActionDomainMatrixR509();
assert.equal(matrix.schema, 'veyra.phase1.class_mode_action_availability_matrix.r509.v1');
assert.equal(matrix.phase, 'PLAN_06_PHASE_1');
assert.equal(matrix.evidenceTier, 'TIER1_DIAGNOSTIC_ONLY');
assert.equal(matrix.qualificationEligible, false);
assert.equal(matrix.actorLoadoutAuthenticated, false);
assert.equal(matrix.classResourceMappingComplete, false);
assert.deepEqual(matrix.modes, ['1v1', '5v5']);
assert.equal(matrix.summary.classCount, 12);
assert.equal(matrix.summary.classSkillMembershipCount, 87);
assert.equal(matrix.summary.rowCount, 174);
assert.match(matrix.sha256, /^[a-f0-9]{64}$/);

const key = (row, mode) => matrix.rows.find(item =>
  item.className === row.className && item.skillName === row.skillName && item.mode === mode);
assert.equal(new Set(matrix.rows.map(row => `${row.className}::${row.skillName}::${row.mode}`)).size, 174);
assert.equal(matrix.rows.every(row => row.classResourceInference === false), true);
assert.equal(matrix.rows.every(row => row.inventoryMembership.actorLoadoutAuthenticated === false), true);
assert.equal(matrix.rows.every(row => [
  'complete', 'conditional', 'synthetic-assumption-only', 'unresolved'
].includes(row.classification)), true);
assert.equal(matrix.summary.classificationCounts.complete, 0);

const audited = matrix.rows.filter(row => row.inventoryMembership.status === 'capture_audited_membership');
assert.equal(audited.length, 6);
assert.deepEqual([...new Set(audited.map(row => row.className))].sort(), ['Cleric', 'Inquisitor', 'Saint']);
assert.equal(audited.every(row => row.skillName === 'Revive' && row.classification === 'conditional'), true);

const referenceRows = matrix.rows.filter(row => row.inventoryMembership.status === 'reference_only');
assert.equal(referenceRows.length, 168);
assert.equal(referenceRows.every(row => row.classification !== 'complete'), true);

const healRows = matrix.rows.filter(row => row.skillName === 'Heal');
assert.equal(healRows.length, 6);
assert.equal(healRows.every(row => row.classification === 'unresolved'), true);
assert.equal(healRows.every(row => row.targetDomain.status === 'unresolved'), true);
assert.equal(healRows.every(row => row.availability.resourceReadiness.status === 'not_applicable'
  && row.availability.resourceReadiness.resourceIdentityRequired === false), true);

const reviveRows = matrix.rows.filter(row => row.skillName === 'Revive');
assert.equal(reviveRows.length, 6);
assert.equal(reviveRows.every(row => row.targetDomain.status === 'conditional'
  && row.targetDomain.targetType === 'ally_dead'), true);
assert.equal(reviveRows.every(row => row.availability.resourceReadiness.status === 'not_applicable'), true);

const judgmentSolo = matrix.rows.find(row => row.skillName === 'Judgment Bash' && row.mode === '1v1');
const judgmentTeam = matrix.rows.find(row => row.skillName === 'Judgment Bash' && row.mode === '5v5');
assert.deepEqual(judgmentSolo.availability.resourceReadiness.scopes.map(scope =>
  [scope.resourceName, scope.mode, scope.researchId]), [
  ['Oath', '1v1', 'JUDGMENT-BASH-OATH-SOLO-ZERO-METER-READINESS-R188']
]);
assert.deepEqual(judgmentTeam.availability.resourceReadiness.scopes.map(scope =>
  [scope.resourceName, scope.mode, scope.researchId]), [
  ['Oath', '5v5', 'JUDGMENT-BASH-OATH-TEAM-OBSERVED-STATE-READINESS-R190']
]);
assert.deepEqual(judgmentTeam.availability.modeRestrictions.supportedCurrentResourceValues, [25, 50, 75, 100]);
assert.equal(judgmentTeam.availability.modeRestrictions.resourceMax, 100);

const slashSolo = matrix.rows.find(row => row.skillName === 'Power Slash' && row.mode === '1v1');
const slashTeam = matrix.rows.find(row => row.skillName === 'Power Slash' && row.mode === '5v5');
assert.equal(slashSolo.availability.resourceReadiness.status, 'unresolved');
assert.equal(slashTeam.availability.resourceReadiness.status, 'conditional');
assert.deepEqual(slashTeam.availability.resourceReadiness.scopes.map(scope => scope.resourceName).sort(), [
  'Arcane Charge', 'Focus', 'Grace', 'Oath', 'Rage', 'Runic Energy', 'Speed Energy', 'Zeal'
]);

for (const row of matrix.rows) {
  for (const scope of row.availability.resourceReadiness.scopes || []) {
    if (scope.researchId === 'NONULTIMATE-ZERO-ADVANCED-RESOURCE-ACTION-PAIRING-R182'
        || scope.researchId === 'SANCTIFIED-BREACH-POST-ACTION-ZERO-METER-READINESS-R187') {
      assert.equal(scope.mode, '5v5');
      assert.equal(scope.rosterCombatantsPerSide, 5);
    }
  }
}


const fs = require('node:fs');
const path = require('node:path');

function readCanonical(relativePath) {
  return JSON.parse(fs.readFileSync(path.join(__dirname, '..', relativePath), 'utf8'));
}

const sourceBook = readCanonical('data/skill_book.json');
const sourceR182 = readCanonical('data/nonultimate_advanced_resource_readiness_rules_research182.json');
const sourceR187 = readCanonical('data/nonultimate_advanced_resource_readiness_rules_research187.json');
const sourceR188 = readCanonical('data/nonultimate_advanced_resource_readiness_rules_research188.json');
const sourceR190 = readCanonical('data/nonultimate_advanced_resource_readiness_rules_research190.json');
const sourceR189 = readCanonical('data/nonultimate_no_advanced_resource_readiness_rules_research189.json');

const auditedMemberships = new Set([
  'Cleric::Revive',
  'Saint::Revive',
  'Inquisitor::Revive'
]);
const resourceRuleSets = [
  { rules: sourceR182, sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research182.json' },
  { rules: sourceR187, sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research187.json' },
  { rules: sourceR188, sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research188.json' },
  { rules: sourceR190, sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research190.json' }
];
const rebuiltScopesBySkill = new Map();

for (const entry of resourceRuleSets) {
  const ruleSet = entry.rules;
  for (const [skillName, rule] of Object.entries(ruleSet.skills || {})) {
    const defaultModes = [
      'NONULTIMATE-ZERO-ADVANCED-RESOURCE-ACTION-PAIRING-R182',
      'SANCTIFIED-BREACH-POST-ACTION-ZERO-METER-READINESS-R187'
    ].includes(ruleSet.researchId) ? ['5v5'] : [];
    const rawModes = Array.isArray(rule.modes) ? rule.modes
      : (rule.mode ? [rule.mode] : defaultModes);
    const modes = [...new Set(rawModes.map(value =>
      value === 'solo' || value === '1v1' ? '1v1'
        : value === 'team' || value === '5v5' ? '5v5' : null
    ).filter(Boolean))];
    for (const resourceName of rule.resourceNames || []) {
      for (const mode of modes) {
        const scope = {
          resourceName,
          mode,
          researchId: ruleSet.researchId,
          sourcePath: entry.sourcePath,
          evidence: ruleSet.evidence,
          rosterCombatantsPerSide: rule.rosterCombatantsPerSide || (mode === '1v1' ? 1 : 5),
          explicitCurrentResourceRequired: rule.explicitCurrentResourceRequired === true,
          explicitResourceMaxRequired: rule.explicitResourceMaxRequired === true,
          ...(rule.resourceMax == null ? {} : { resourceMax: rule.resourceMax }),
          ...(Array.isArray(rule.supportedCurrentResourceValues)
            ? { supportedCurrentResourceValues: rule.supportedCurrentResourceValues.slice() } : {}),
          pairRequirements: structuredClone(ruleSet.scope && ruleSet.scope.pairRequirements || {})
        };
        if (!rebuiltScopesBySkill.has(skillName)) rebuiltScopesBySkill.set(skillName, []);
        rebuiltScopesBySkill.get(skillName).push(scope);
      }
    }
  }
}

for (const scopes of rebuiltScopesBySkill.values()) {
  scopes.sort((a, b) => a.mode.localeCompare(b.mode)
    || a.resourceName.localeCompare(b.resourceName)
    || a.researchId.localeCompare(b.researchId));
}

function expectedTargetDomain(skillName, skill, mode) {
  if (skill.kind === 'atk') {
    return {
      status: 'conditional',
      targetType: 'enemy',
      rule: skillName === 'Aegis Intervention'
        ? 'Canonical living-enemy target plus enumerated one-or-two living ally recipient sets'
        : 'Canonical living enemy target from the complete native roster',
      sourcePath: skillName === 'Aegis Intervention'
        ? 'src/actions/aegis_recipient_sets_shared_r448.js + src/actions/current_viewer_action_envelope_provider_r445.js'
        : 'src/actions/current_viewer_target_provider_r423.js'
    };
  }
  if (skill.kind === 'heal') {
    return {
      status: 'unresolved',
      targetType: null,
      rule: 'Self-versus-ally Heal target semantics remain descriptor-dependent; an external Tier 1/2 manifest cannot establish Tier 0'
    };
  }
  if (skill.kind === 'revive') {
    return {
      status: 'conditional',
      targetType: 'ally_dead',
      rule: 'Defeated same-side recipient; complete HP/maxHP/shield state and canonical Revive expiry/recipient-turn handling are required',
      sourcePath: 'src/actions/current_viewer_target_provider_r423.js + src/core/native_turn_preparation.js'
    };
  }
  if (skill.kind === 'support' && skillName === 'Sanctified Breach' && mode === '5v5') {
    return {
      status: 'conditional',
      targetType: 'support_recipient_set',
      targetCount: 5,
      rule: 'Native support envelope requires the exact five-recipient 5v5 scope',
      sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research187.json + src/actions/current_viewer_action_envelope_provider_r445.js'
    };
  }
  return {
    status: 'unresolved',
    targetType: null,
    rule: skill.kind + ' target semantics are not established for ' + mode
  };
}

function expectedModeRestriction(skillName, mode) {
  if (skillName === 'Judgment Bash' && mode === '1v1') {
    return {
      status: 'conditional',
      evidence: 'R188 Judgment Bash/Oath readiness exception is solo-only and still requires exact 1v1 roster shape',
      sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research188.json',
      rosterCombatantsPerSide: 1
    };
  }
  if (skillName === 'Judgment Bash' && mode === '5v5') {
    return {
      status: 'conditional',
      evidence: 'R190 Judgment Bash/Oath readiness exception is explicit 5v5 only with max 100 and current resource in {25,50,75,100}',
      sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research190.json',
      rosterCombatantsPerSide: 5,
      resourceMax: 100,
      supportedCurrentResourceValues: [25, 50, 75, 100]
    };
  }
  if (skillName === 'Sanctified Breach' && mode === '1v1') {
    return {
      status: 'unresolved',
      evidence: 'The imported support envelope/resource evidence is 5v5-scoped; no 1v1 support target-count rule is inferred'
    };
  }
  return {
    status: 'not_applicable',
    evidence: 'No additional generic mode restriction is defined for this skill in the current offline provider'
  };
}

const expectedKeys = [];
const expectedCounts = {
  complete: 0,
  conditional: 0,
  'synthetic-assumption-only': 0,
  unresolved: 0
};

for (const [className, skillNames] of Object.entries(sourceBook.kits || {})) {
  for (const skillName of skillNames) {
    const skill = sourceBook.skills[skillName];
    assert.ok(skill, 'source skill missing for ' + className + '::' + skillName);
    for (const mode of ['1v1', '5v5']) {
      const key = className + '::' + skillName + '::' + mode;
      expectedKeys.push(key);
      const row = matrix.rows.find(item =>
        item.className === className && item.skillName === skillName && item.mode === mode);
      assert.ok(row, 'matrix omitted expected row ' + key);

      const membershipAudited = auditedMemberships.has(className + '::' + skillName);
      assert.equal(row.inventoryMembership.status,
        membershipAudited ? 'capture_audited_membership' : 'reference_only', key + ' inventory provenance');
      assert.equal(row.inventoryMembership.actorLoadoutAuthenticated, false, key + ' actor authentication');

      const noResourceRule = sourceR189.skills && sourceR189.skills[skillName];
      const noAdvancedResourceGate = Boolean(noResourceRule
        && noResourceRule.kind === skill.kind
        && noResourceRule.tokenCost === skill.cost);
      const allScopes = rebuiltScopesBySkill.get(skillName) || [];
      const scopesForMode = allScopes.filter(scope => scope.mode === mode);
      const actualReadiness = row.availability.resourceReadiness;

      if (skill.ult === true) {
        assert.equal(actualReadiness.status, 'not_applicable', key + ' ultimate readiness');
      } else if (noAdvancedResourceGate) {
        assert.equal(actualReadiness.status, 'not_applicable', key + ' R189 no-resource readiness');
        assert.equal(actualReadiness.resourceIdentityRequired, false, key + ' R189 resource identity');
        assert.equal(actualReadiness.sourcePath,
          'data/nonultimate_no_advanced_resource_readiness_rules_research189.json', key + ' R189 source');
      } else if (scopesForMode.length > 0) {
        assert.equal(actualReadiness.status, 'conditional', key + ' exact resource scope status');
        assert.equal(actualReadiness.resourceIdentityRequired, true, key + ' exact resource identity');
        assert.equal(actualReadiness.classResourceInference, false, key + ' class/resource inference');
        assert.deepEqual(actualReadiness.scopes, scopesForMode, key + ' exact rebuilt R182/R187/R188/R190 scopes');
      } else {
        assert.equal(actualReadiness.status, 'unresolved', key + ' unsupported resource scope');
        assert.equal(actualReadiness.resourceIdentityRequired, true, key + ' unresolved resource identity');
        assert.equal(actualReadiness.classResourceInference, false, key + ' unresolved class/resource inference');
        assert.deepEqual(actualReadiness.knownOtherModeScopes, allScopes.map(scope => ({
          resourceName: scope.resourceName,
          mode: scope.mode,
          researchId: scope.researchId,
          sourcePath: scope.sourcePath
        })), key + ' other-mode scopes are informational only');
      }

      const target = expectedTargetDomain(skillName, skill, mode);
      assert.deepEqual(row.targetDomain, target, key + ' target domain');
      const modeRestriction = expectedModeRestriction(skillName, mode);
      assert.deepEqual(row.availability.modeRestrictions, modeRestriction, key + ' mode restriction');

      const unresolved = target.status === 'unresolved'
        || actualReadiness.status === 'unresolved'
        || modeRestriction.status === 'unresolved';
      const expectedClassification = unresolved ? 'unresolved'
        : membershipAudited ? 'conditional' : 'synthetic-assumption-only';
      assert.equal(row.classification, expectedClassification, key + ' classification recomputed from source');
      expectedCounts[expectedClassification] += 1;
    }
  }
}

assert.equal(new Set(expectedKeys).size, 174);
assert.deepEqual(matrix.rows.map(row => row.className + '::' + row.skillName + '::' + row.mode), expectedKeys);
assert.deepEqual(expectedCounts, {
  complete: 0,
  conditional: 6,
  'synthetic-assumption-only': 90,
  unresolved: 78
});
assert.deepEqual(matrix.summary.classificationCounts, expectedCounts);
assert.equal(matrix.summary.rowCount, 174);
assert.equal(matrix.classResourceMappingComplete, false);
assert.equal(matrix.actorLoadoutAuthenticated, false);
assert.equal(matrix.qualificationEligible, false);
assert.equal(matrix.rows.every(row => row.classResourceInference === false), true);

const conditionalRows = matrix.rows.filter(row => row.classification === 'conditional');
assert.equal(conditionalRows.length, 6);
assert.equal(conditionalRows.every(row => row.skillName === 'Revive'
  && ['Cleric', 'Saint', 'Inquisitor'].includes(row.className)), true);
const unresolvedHealRows = matrix.rows.filter(row => row.skillName === 'Heal');
assert.equal(unresolvedHealRows.length, 6);
assert.equal(unresolvedHealRows.every(row => row.classification === 'unresolved'
  && row.targetDomain.status === 'unresolved'
  && row.availability.resourceReadiness.status === 'not_applicable'), true);

const scopedOneVOne = matrix.rows.filter(row =>
  row.availability.resourceReadiness.scopes
  && row.availability.resourceReadiness.scopes.length > 0
  && row.mode === '1v1');
assert.equal(scopedOneVOne.every(row => row.availability.resourceReadiness.scopes.every(scope =>
  scope.researchId === 'JUDGMENT-BASH-OATH-SOLO-ZERO-METER-READINESS-R188')), true);
const scopedFiveVFive = matrix.rows.filter(row =>
  row.availability.resourceReadiness.scopes
  && row.availability.resourceReadiness.scopes.length > 0
  && row.mode === '5v5');
assert.equal(scopedFiveVFive.every(row => row.availability.resourceReadiness.scopes.every(scope =>
  ['NONULTIMATE-ZERO-ADVANCED-RESOURCE-ACTION-PAIRING-R182',
    'SANCTIFIED-BREACH-POST-ACTION-ZERO-METER-READINESS-R187',
    'JUDGMENT-BASH-OATH-TEAM-OBSERVED-STATE-READINESS-R190'].includes(scope.researchId))), true);
assert.equal(matrix.rows.filter(row => row.skillName === 'Judgment Bash' && row.mode === '1v1')[0]
  .availability.resourceReadiness.scopes[0].mode, '1v1');
assert.equal(matrix.rows.filter(row => row.skillName === 'Judgment Bash' && row.mode === '5v5')[0]
  .availability.resourceReadiness.scopes[0].mode, '5v5');

console.log(`Phase 1 action-domain matrix passed: ${matrix.summary.rowCount} rows; ${matrix.sha256}`);
