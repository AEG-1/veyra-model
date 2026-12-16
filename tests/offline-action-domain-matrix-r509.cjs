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
assert.equal(healRows.every(row => row.classification === 'synthetic-assumption-only'), true,
  'response-bound Heal target handling is implemented, but the embedded class-kit rows remain unauthenticated reference membership');
assert.equal(healRows.every(row => row.targetDomain.status === 'conditional'
  && row.targetDomain.targetType === 'descriptor_bound_self_or_ally_alive'), true);
assert.equal(healRows.every(row => row.targetDomain.sourcePath
  === 'src/actions/current_viewer_target_provider.js + src/actions/current_viewer_skill_descriptor_metadata.js'), true);
assert.equal(healRows.every(row => row.inventoryMembership.status === 'reference_only'), true);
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
const judgmentSoloResourceScope = judgmentSolo.availability.resourceReadiness.scopes[0];
assert.deepEqual(judgmentSoloResourceScope.supportedCurrentResourceValues, [0]);
assert.equal(judgmentSoloResourceScope.explicitCurrentResourceRequired, true);
assert.equal(judgmentSoloResourceScope.explicitResourceMaxRequired, true);
assert.equal(judgmentSoloResourceScope.resourceMax, 100,
  'R188 readiness scope is limited to explicit Oath=0 with an explicit 100-point maximum');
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


// Independently reconstruct every class x mode row from the canonical source inputs.
// This deliberately does not call the production matrix builder for its expected
// classification, scope, target, mode or inventory-provenance values.
const skillBook = require('../data/skill_book.json');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');
const R187 = require('../data/nonultimate_advanced_resource_readiness_rules_research187.json');
const R188 = require('../data/nonultimate_advanced_resource_readiness_rules_research188.json');
const R190 = require('../data/nonultimate_advanced_resource_readiness_rules_research190.json');
const R189 = require('../data/nonultimate_no_advanced_resource_readiness_rules_research189.json');

const auditedMemberships = new Set([
  'Cleric::Revive',
  'Saint::Revive',
  'Inquisitor::Revive'
]);
const ruleSets = [
  { rules: R182, sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research182.json', defaultModes: ['5v5'] },
  { rules: R187, sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research187.json', defaultModes: ['5v5'] },
  { rules: R188, sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research188.json', defaultModes: [] },
  { rules: R190, sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research190.json', defaultModes: [] }
];
const modeName = value => value === 'solo' || value === '1v1' ? '1v1'
  : value === 'team' || value === '5v5' ? '5v5' : null;
const scopesBySkill = new Map();

for (const source of ruleSets) {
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
          sourcePath: source.sourcePath,
          evidence: source.rules.evidence,
          rosterCombatantsPerSide: rule.rosterCombatantsPerSide || (mode === '1v1' ? 1 : 5),
          explicitCurrentResourceRequired: rule.explicitCurrentResourceRequired === true,
          explicitResourceMaxRequired: rule.explicitResourceMaxRequired === true,
          ...(rule.resourceMax == null ? {} : { resourceMax: rule.resourceMax }),
          ...(Array.isArray(rule.supportedCurrentResourceValues)
            ? { supportedCurrentResourceValues: rule.supportedCurrentResourceValues.slice() } : {}),
          pairRequirements: structuredClone(source.rules.scope?.pairRequirements || {})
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

function expectedTargetDomain(skill, skillName, mode) {
  if (skill.kind === 'atk') {
    return {
      status: 'conditional',
      targetType: 'enemy',
      rule: skillName === 'Aegis Intervention'
        ? 'Canonical living-enemy target plus enumerated one-or-two living ally recipient sets'
        : 'Canonical living enemy target from the complete native roster',
      sourcePath: skillName === 'Aegis Intervention'
        ? 'src/actions/aegis_recipient_sets_shared.js + src/actions/current_viewer_action_envelope_provider.js'
        : 'src/actions/current_viewer_target_provider.js'
    };
  }
  if (skill.kind === 'heal') {
    return {
      status: 'conditional',
      targetType: 'descriptor_bound_self_or_ally_alive',
      rule: 'The exact same-response R422 current-viewer descriptor binds me.skills.target; R423 accepts self or ally_alive and validates source-typed living HP/alive state on the acting unit or complete same-side roster. The recipient set remains response-bound; reference class-kit membership is not actor-loadout evidence.',
      sourcePath: 'src/actions/current_viewer_target_provider.js + src/actions/current_viewer_skill_descriptor_metadata.js'
    };
  }
  if (skill.kind === 'revive') {
    return {
      status: 'conditional',
      targetType: 'ally_dead',
      rule: 'Defeated same-side recipient; complete HP/maxHP/shield state and canonical Revive expiry/recipient-turn handling are required',
      sourcePath: 'src/actions/current_viewer_target_provider.js + src/core/native_turn_preparation.js'
    };
  }
  if (skill.kind === 'support' && skillName === 'Sanctified Breach' && mode === '5v5') {
    return {
      status: 'conditional',
      targetType: 'support_recipient_set',
      targetCount: 5,
      rule: 'Native support envelope requires the exact five-recipient 5v5 scope',
      sourcePath: 'data/nonultimate_advanced_resource_readiness_rules_research187.json + src/actions/current_viewer_action_envelope_provider.js'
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

function expectedResourceReadiness(skill, skillName, mode, allScopes) {
  const noResourceRule = R189.skills?.[skillName];
  const noAdvancedResourceGate = Boolean(noResourceRule
    && noResourceRule.kind === skill.kind
    && noResourceRule.tokenCost === skill.cost);
  const scopes = allScopes.filter(scope => scope.mode === mode).map(scope => structuredClone(scope));
  if (skill.ult === true) {
    return {
      status: 'not_applicable',
      evidence: 'Ultimate resource readiness is evaluated by the separate native 100/100 ultimateReadiness gate'
    };
  }
  if (noAdvancedResourceGate) {
    return {
      status: 'not_applicable',
      evidence: R189.evidence + '#skills/' + skillName,
      sourcePath: 'data/nonultimate_no_advanced_resource_readiness_rules_research189.json',
      resourceIdentityRequired: false
    };
  }
  if (scopes.length) {
    return {
      status: 'conditional',
      evidence: 'Native catalog permits only an exact skill + explicit advancedResourceName pair within the listed mode/roster scope',
      resourceIdentityRequired: true,
      classResourceInference: false,
      scopes
    };
  }
  return {
    status: 'unresolved',
    evidence: 'No exact skill/resource readiness pair is established for this mode; a different mode scope is not generalized',
    resourceIdentityRequired: true,
    classResourceInference: false,
    knownOtherModeScopes: allScopes.map(scope => ({
      resourceName: scope.resourceName,
      mode: scope.mode,
      researchId: scope.researchId,
      sourcePath: scope.sourcePath
    }))
  };
}

const expectedRows = [];
for (const [className, skillNames] of Object.entries(skillBook.kits || {})) {
  for (const skillName of skillNames) {
    const skill = skillBook.skills[skillName];
    assert.ok(skill, 'class kit refers to an absent skill definition: ' + className + '::' + skillName);
    const membershipCaptureAudited = auditedMemberships.has(className + '::' + skillName);
    const allScopes = scopesBySkill.get(skillName) || [];
    for (const mode of ['1v1', '5v5']) {
      const targetDomain = expectedTargetDomain(skill, skillName, mode);
      const resourceReadiness = expectedResourceReadiness(skill, skillName, mode, allScopes);
      const modeRestrictions = expectedModeRestriction(skillName, mode);
      const unresolvedDomain = targetDomain.status === 'unresolved'
        || resourceReadiness.status === 'unresolved'
        || modeRestrictions.status === 'unresolved';
      const classification = unresolvedDomain ? 'unresolved'
        : membershipCaptureAudited ? 'conditional' : 'synthetic-assumption-only';
      expectedRows.push({
        key: className + '::' + skillName + '::' + mode,
        className,
        skillName,
        mode,
        classification,
        targetDomain,
        resourceReadiness,
        modeRestrictions,
        membership: membershipCaptureAudited ? 'capture_audited_membership' : 'reference_only'
      });
    }
  }
}

assert.equal(expectedRows.length, 174);
assert.equal(matrix.rows.length, expectedRows.length);
assert.equal(new Set(matrix.rows.map(row => row.className + '::' + row.skillName + '::' + row.mode)).size, 174);
assert.equal(matrix.rows.filter(row => row.mode === '1v1').length, 87);
assert.equal(matrix.rows.filter(row => row.mode === '5v5').length, 87);

const classificationCounts = {
  complete: 0,
  conditional: 0,
  'synthetic-assumption-only': 0,
  unresolved: 0
};
for (const expected of expectedRows) {
  const actual = matrix.rows.find(row =>
    row.className === expected.className
    && row.skillName === expected.skillName
    && row.mode === expected.mode);
  assert.ok(actual, 'missing matrix row ' + expected.key);
  assert.equal(actual.classification, expected.classification, expected.key + ' classification');
  assert.equal(actual.classResourceInference, false, expected.key + ' class-resource inference');
  assert.equal(actual.inventoryMembership.status, expected.membership, expected.key + ' inventory provenance');
  assert.equal(actual.inventoryMembership.actorLoadoutAuthenticated, false, expected.key + ' actor authentication');
  assert.deepEqual(actual.targetDomain, expected.targetDomain, expected.key + ' target domain');
  assert.deepEqual(actual.availability.resourceReadiness, expected.resourceReadiness, expected.key + ' resource readiness');
  assert.deepEqual(actual.availability.modeRestrictions, expected.modeRestrictions, expected.key + ' mode restrictions');
  assert.equal(actual.availability.cooldown.status, 'not_applicable', expected.key + ' cooldown status');
  assert.equal(actual.availability.charges.status, 'not_applicable', expected.key + ' charges status');
  assert.equal(actual.availability.skillSpecificRestrictions.status, 'not_applicable', expected.key + ' skill-specific restrictions');
  assert.ok(actual.availability.statusRestrictions.status === 'conditional', expected.key + ' status restriction');
  assert.equal(actual.provenance.skillDefinition, 'data/skill_book.json', expected.key + ' skill provenance');
  assert.equal(actual.provenance.classKit, 'data/skill_book.json', expected.key + ' kit provenance');
  assert.equal(actual.provenance.riderRules, 'data/skill_riders.json', expected.key + ' rider provenance');
  assert.equal(actual.provenance.rowScope, 'embedded class kit x explicit 1v1/5v5 mode; not an authenticated actor loadout');
  classificationCounts[expected.classification] += 1;
}

assert.deepEqual(classificationCounts, {
  complete: 0,
  conditional: 6,
  'synthetic-assumption-only': 96,
  unresolved: 72
});
assert.deepEqual(matrix.summary.classificationCounts, classificationCounts);
assert.equal(matrix.rows.filter(row => row.skillName === 'Heal').length, 6);
assert.equal(matrix.rows.filter(row => row.skillName === 'Heal'
  && row.classification === 'synthetic-assumption-only').length, 6);
assert.equal(matrix.rows.filter(row => row.skillName === 'Heal'
  && row.inventoryMembership.status === 'capture_audited_membership').length, 0);
assert.equal(matrix.rows.filter(row => row.skillName === 'Revive' && row.classification === 'conditional').length, 6);
assert.equal(matrix.rows.filter(row => row.skillName === 'Sanctified Breach' && row.mode === '1v1'
  && row.classification === 'unresolved').length, 3);
assert.equal(matrix.rows.filter(row => row.availability.resourceReadiness.status === 'unresolved').length, 72);
assert.equal(matrix.rows.every(row => row.classResourceInference === false), true);
assert.equal(matrix.actorLoadoutAuthenticated, false);
assert.equal(matrix.classResourceMappingComplete, false);
assert.equal(matrix.evidenceTier, 'TIER1_DIAGNOSTIC_ONLY');
assert.equal(matrix.qualificationEligible, false);

console.log('R509 exhaustive matrix row audit passed: all 174 rows independently reconstructed; 0 complete, 6 conditional, 96 synthetic-assumption-only, 72 unresolved; Heal target domains are descriptor-bound while class-kit membership and unsupported-mode/resource scopes remain quarantined');

console.log(`Phase 1 action-domain matrix passed: ${matrix.summary.rowCount} rows; ${matrix.sha256}`);
