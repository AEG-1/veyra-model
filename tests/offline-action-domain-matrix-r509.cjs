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

console.log(`Phase 1 action-domain matrix passed: ${matrix.summary.rowCount} rows; ${matrix.sha256}`);
