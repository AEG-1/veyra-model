'use strict';

const assert = require('node:assert/strict');
const R509CostEvidenceTranche =
  require('../scripts/validate_r509_skill_cost_evidence_tranche_r1384.js');

const summary = R509CostEvidenceTranche.validateR509SkillCostEvidenceTranche();
assert.equal(summary.modeRowCount, 174);
assert.equal(summary.historicalCostSkills, 43);
assert.deepEqual(summary.classificationCounts, {
  complete: 0,
  conditional: 6,
  'synthetic-assumption-only': 96,
  unresolved: 72
});
assert.equal(summary.qualificationEligibleRows, 0,
  'historical cohort cost agreement must not qualify R509 action rows by itself');

process.stdout.write(
  'R509 historical token-cost tranche validated: 174 diagnostic class-mode rows; no accepted source coverage or training qualification.\n'
);
