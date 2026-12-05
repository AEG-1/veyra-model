'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const skillBook = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/skill_book.json'), 'utf8'));
const membershipCount = Object.values(skillBook.kits).reduce((sum, names) => sum + names.length, 0);
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const scope = provider.inventoryEvidenceScope;

assert.equal(skillBook.source.includes('Revive class-kit membership for Cleric/Saint/Inquisitor is capture-audited'), true);
assert.equal(Object.keys(skillBook.kits).length, 12);
assert.equal(membershipCount, 87);
assert.equal(scope.schema, 'veyra.r508.offline_inventory_evidence_scope.v1');
assert.equal(scope.source, 'data/skill_book.json');
assert.equal(scope.classCount, 12);
assert.equal(scope.classSkillMembershipCount, 87);
assert.equal(scope.captureAuditedMembershipCount, 3);
assert.equal(scope.referenceOnlyMembershipCount, 84);
assert.deepEqual(scope.captureAuditedMemberships.map(row => `${row.className}::${row.skillName}`).sort(), [
  'Cleric::Revive',
  'Inquisitor::Revive',
  'Saint::Revive'
].sort());
assert.equal(scope.actorLoadoutAuthenticated, false);
assert.equal(scope.tier0Eligible, false);
assert.match(provider.providerConfig.inventoryRule, /not an authenticated actor loadout and not Tier 0 eligible/);
assert.equal(provider.rootAdmission.rootAdmissionEnabled, false);
assert.equal(provider.rootAdmission.tier0RootsAdmitted, 0);

console.log('offline inventory provenance guard passed; reference class kits remain non-Tier-0');
