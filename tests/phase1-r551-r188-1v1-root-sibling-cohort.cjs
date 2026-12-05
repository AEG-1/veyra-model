'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R188 = require('../data/nonultimate_advanced_resource_readiness_rules_research188.json');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
assert.equal(typeof provider.rootClusterReceiptFactory, 'function');
assert.equal(typeof provider.actorLoadoutManifestFactory, 'function');
assert.equal(typeof provider.legalSiblingAuditFactory, 'function');

// R188 is the narrow solo exception: same match/actor/skill/turn/timestamp,
// resource 0 immediately before Judgment Bash and +25 afterward. It is not a
// general 1v1 readiness exception: mode and one-combatant-per-side remain
// independently enforced, and no other skill inherits this scope.
assert.equal(R188.scope.requiredRuntimeMode, 'solo');
assert.deepEqual(R188.scope.requiredRosterShape, {
  combatantsPerSide: 1,
  distinctSides: 2
});
assert.equal(R188.scope.resourceTransition.before, 0);
assert.equal(R188.scope.resourceTransition.after, 25);
assert.equal(R188.scope.resourceTransition.max, 100);
assert.equal(R188.skills['Judgment Bash'].mode, 'solo');
assert.deepEqual(R188.skills['Judgment Bash'].resourceNames, ['Oath']);

const identity = {
  scenarioId: 'r551-r188-1v1-solo-root-cohort',
  initialStateCluster: 'r551-r188-1v1-solo-three-roots'
};
const rootSpecsInput = [
  {
    seed: 55101,
    actorId: 'ally-paladin',
    sideOrder: ['ally', 'enemy'],
    ally: { hp: 100, shield: 0, tokens: 100, position: 1, resourceName: 'Oath', resource: 0 },
    enemy: { hp: 100, shield: 0, tokens: 100, position: 1, resourceName: 'Rage', resource: 25 }
  },
  {
    seed: 55102,
    actorId: 'enemy-paladin',
    sideOrder: ['enemy', 'ally'],
    ally: { hp: 83, shield: 12, tokens: 91, position: 1, resourceName: 'Focus', resource: 25 },
    enemy: { hp: 91, shield: 4, tokens: 97, position: 1, resourceName: 'Oath', resource: 0 }
  },
  {
    seed: 55103,
    actorId: 'ally-paladin',
    sideOrder: ['ally', 'enemy'],
    ally: { hp: 74, shield: 8, tokens: 86, position: 1, resourceName: 'Oath', resource: 0 },
    enemy: { hp: 62, shield: 18, tokens: 79, position: 1, resourceName: 'Oath', resource: 25 }
  }
];

function makeRoster(root) {
  const ally = {
    id: 'ally-paladin',
    side: 'ally',
    class: 'Paladin',
    position: root.ally.position,
    alive: true,
    hp: root.ally.hp,
    maxHP: 100,
    shield: root.ally.shield,
    tokens: root.ally.tokens,
    tokensMax: 100,
    advancedResourceName: root.ally.resourceName,
    resource: root.ally.resource,
    resourceMax: 100,
    stunTurns: 0
  };
  const enemy = {
    id: 'enemy-paladin',
    side: 'enemy',
    class: 'Paladin',
    position: root.enemy.position,
    alive: true,
    hp: root.enemy.hp,
    maxHP: 100,
    shield: root.enemy.shield,
    tokens: root.enemy.tokens,
    tokensMax: 100,
    advancedResourceName: root.enemy.resourceName,
    resource: root.enemy.resource,
    resourceMax: 100,
    stunTurns: 0
  };
  return [ally, enemy];
}

function makeManifests(root, roster) {
  return roster.map(unit => provider.actorLoadoutManifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '1v1',
    ...identity,
    seed: root.seed,
    skillNames: unit.id === root.actorId ? ['Judgment Bash'] : ['Slash'],
    assumption: 'Tier 1 synthetic R551 root cohort inventory; actor loadout is not authenticated'
  }));
}

const rootSpecs = rootSpecsInput.map(root => {
  const roster = makeRoster(root);
  return {
    seed: root.seed,
    actorId: root.actorId,
    phase: 'action_decision',
    roster,
    sideOrder: root.sideOrder,
    initialCycleEligibleActorIds: roster.map(unit => unit.id),
    offlineActorLoadoutManifests: makeManifests(root, roster)
  };
});

const cluster = provider.rootClusterReceiptFactory({
  ...identity,
  mode: '1v1',
  rootSpecs
});

assert.equal(cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.rootCount, 3);
assert.equal(cluster.summary.distinctSeedCount, 3);
assert.equal(cluster.summary.distinctDecisionStateCount, 3);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.independence.status, 'distinct_seed_and_decision_state_signatures_verified');
assert.equal(cluster.independence.statisticalIndependenceClaimed, false);
assert.equal(cluster.roots.every(row => row.receipt.evidenceTier === 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'), true);
assert.equal(cluster.roots.every(row => row.allLegalSiblingsProven === false), true);
for (const axis of ['actorIds','actorSides','advancedResources','hitPoints','shields','tokens']) {
  assert.ok(cluster.summary.variedAxes.includes(axis), 'R551 cohort must vary ' + axis);
}

const auditReceipts = [];
let exactSiblingCount = 0;
for (let index = 0; index < cluster.roots.length; index += 1) {
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  auditReceipts.push(receipt);

  assert.equal(receipt.rootIdentity.actorId, spec.actorId);
  assert.equal(receipt.rootIdentity.mode, '1v1');
  assert.equal(receipt.rootIdentity.decisionPhase, 'action_decision');
  assert.equal(receipt.scheduler.state.currentActorId, spec.actorId);
  assert.equal(receipt.inventory.actorLoadoutAuthenticated, false);
  assert.equal(receipt.inventory.tier0Eligible, false);
  assert.equal(receipt.legalActions.filter(row => row.skill.name === 'Judgment Bash').length, 1);
  assert.equal(receipt.legalActions.length, 1);

  const audit = provider.legalSiblingAuditFactory({
    receipt,
    roster: spec.roster,
    mode: '1v1',
    offlineActorLoadoutManifests: spec.offlineActorLoadoutManifests
  });
  assert.equal(audit.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
  assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(audit.summary.independentlyCompleteSkillCount, 1);
  assert.equal(audit.summary.quarantinedSkillCount, 0);
  assert.deepEqual(audit.independentlyCompleteSkills, ['Judgment Bash']);
  assert.deepEqual(audit.quarantinedSkills, []);
  assert.equal(audit.summary.expectedCandidateCount, 1);
  assert.equal(audit.summary.returnedCandidateCount, 1);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.duplicateCandidateCount, 0);
  assert.equal(audit.summary.unverifiedCandidateCount, 0);
  const judgment = audit.perSkill.find(row => row.skillName === 'Judgment Bash');
  assert.ok(judgment);
  assert.equal(judgment.status, 'exact');
  assert.equal(judgment.envelopeReevaluatedIndependently, true);
  assert.equal(judgment.expected.length, 1);
  assert.equal(judgment.actual.length, 1);
  assert.equal(audit.summary.allLegalSiblingsProven, false,
    'one bounded skill audit does not establish all legal siblings or complete a population domain');
  exactSiblingCount += audit.summary.expectedCandidateCount;
}
assert.equal(exactSiblingCount, 3);
assert.equal(new Set(auditReceipts.map(row => row.rootIdentity.decisionStateSha256)).size, 3);
assert.notEqual(auditReceipts[0].rootIdentity.actorSide, auditReceipts[1].rootIdentity.actorSide);

console.log('R551 R188 1v1 cohort passed: three distinct decision roots across both actor sides; exact Judgment Bash/Oath sibling independently reconstructed once per root; Tier 1 only, no statistical-independence or domain-completeness claim');
