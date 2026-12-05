'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R189 = require('../data/nonultimate_no_advanced_resource_readiness_rules_research189.json');
const skillBook = require('../data/skill_book.json');

const SKILL = 'Revive';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const rootReceiptFactory = provider.decisionRootReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(R189.skills[SKILL].tokenCost, 10);
assert.equal(R189.skills[SKILL].advancedResourceFormulaFields, false);
assert.equal(R189.skills[SKILL].matchingAdvancedResourceEvents, 0);
assert.equal(R189.runtimeContract.resourceReadiness, 'not_applicable');
assert.equal(R189.runtimeContract.resourceTransition, 'must be explicitly null');
for (const className of ['Cleric', 'Inquisitor', 'Saint']) {
  assert.ok(skillBook.kits[className].includes(SKILL), className + ' reference-kit membership');
}

const classes = [
  { className: 'Cleric', fiveV5ActorSide: 'ally', soloActorSide: 'enemy' },
  { className: 'Inquisitor', fiveV5ActorSide: 'enemy', soloActorSide: 'ally' },
  { className: 'Saint', fiveV5ActorSide: 'ally', soloActorSide: 'enemy' }
];

function makeManifests(roster, identity, seed, actorId, mode) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode,
    ...identity,
    seed,
    skillNames: unit.id === actorId ? [SKILL] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R563 actor-bound inventory; reference kits are not authenticated live loadouts'
  }));
}

function makeFiveVFiveRoot(config, index) {
  const seed = 56301 + index;
  const actorSide = config.fiveV5ActorSide;
  const actorId = actorSide + '-1';
  const opponentSide = actorSide === 'ally' ? 'enemy' : 'ally';
  const identity = {
    scenarioId: 'r563-revive-5v5-' + config.className.toLowerCase(),
    initialStateCluster: 'r563-revive-5v5-cluster-' + config.className.toLowerCase()
  };
  const roster = [];
  for (const side of ['ally', 'enemy']) {
    for (let position = 1; position <= 5; position += 1) {
      const actor = side === actorSide && position === 1;
      const defeated = side === actorSide && (position === 2 || position === 3);
      const unit = {
        id: side + '-' + position,
        side,
        class: actor ? config.className : 'Paladin',
        position,
        alive: !defeated,
        hp: defeated ? 0 : 100000 - index * 701 - position * 31 - (side === 'enemy' ? 17 : 0),
        maxHP: 100000,
        shield: 0,
        reviveShieldAmount: 0,
        reviveShieldTurns: 0,
        tokens: 100 - position,
        tokensMax: 100,
        stunTurns: 0,
        advancedResourceName: 'Oath',
        resource: 25,
        resourceMax: 100
      };
      if (actor) {
        delete unit.advancedResourceName;
        delete unit.resource;
        delete unit.resourceMax;
      }
      roster.push(unit);
    }
  }
  const manifests = makeManifests(roster, identity, seed, actorId, '5v5');
  const livingActorIds = roster.filter(unit => unit.alive && unit.hp > 0).map(unit => unit.id);
  const receipt = rootReceiptFactory({
    roster,
    mode: '5v5',
    sideOrder: actorSide === 'ally' ? ['ally', 'enemy'] : ['enemy', 'ally'],
    actorId,
    phase: 'action_decision',
    ...identity,
    seed,
    offlineActorLoadoutManifests: manifests,
    initialCycleEligibleActorIds: livingActorIds
  });
  return { config, actorId, identity, seed, roster, manifests, receipt };
}

function makeSoloRoot(config, index) {
  const seed = 56311 + index;
  const actorSide = config.soloActorSide;
  const opponentSide = actorSide === 'ally' ? 'enemy' : 'ally';
  const actorId = actorSide + '-solo';
  const opponentId = opponentSide + '-solo';
  const identity = {
    scenarioId: 'r563-revive-1v1-' + config.className.toLowerCase(),
    initialStateCluster: 'r563-revive-1v1-cluster-' + config.className.toLowerCase()
  };
  const roster = [
    {
      id: actorId, side: actorSide, class: config.className, position: 1,
      alive: true, hp: 90000 - index * 311, maxHP: 100000, shield: 0,
      reviveShieldAmount: 0, reviveShieldTurns: 0,
      tokens: 100, tokensMax: 100, stunTurns: 0
    },
    {
      id: opponentId, side: opponentSide, class: 'Paladin', position: 1,
      alive: true, hp: 85000 - index * 211, maxHP: 100000, shield: 0,
      reviveShieldAmount: 0, reviveShieldTurns: 0,
      tokens: 100, tokensMax: 100, stunTurns: 0,
      advancedResourceName: 'Oath', resource: 25, resourceMax: 100
    }
  ];
  const manifests = makeManifests(roster, identity, seed, actorId, '1v1');
  const receipt = rootReceiptFactory({
    roster,
    mode: '1v1',
    sideOrder: actorSide === 'ally' ? ['ally', 'enemy'] : ['enemy', 'ally'],
    actorId,
    phase: 'action_decision',
    ...identity,
    seed,
    offlineActorLoadoutManifests: manifests,
    initialCycleEligibleActorIds: roster.map(unit => unit.id)
  });
  return { config, actorId, opponentId, identity, seed, roster, manifests, receipt };
}

const teamRoots = classes.map(makeFiveVFiveRoot);
const soloRoots = classes.map(makeSoloRoot);
assert.equal(teamRoots.length, 3);
assert.equal(soloRoots.length, 3);
assert.equal(new Set([...teamRoots, ...soloRoots].map(row => row.identity.scenarioId)).size, 6);
assert.equal(new Set([...teamRoots, ...soloRoots].map(row => row.seed)).size, 6);

// Each of the three capture-audited class memberships must independently
// reconstruct the two defeated same-side, non-vacant recipients in 5v5.
let exactSiblingCount = 0;
for (const row of teamRoots) {
  const { config, actorId, receipt, roster, manifests } = row;
  assert.equal(receipt.rootIdentity.mode, '5v5');
  assert.equal(receipt.rootIdentity.actorId, actorId);
  assert.equal(receipt.inventory.actorLoadoutAuthenticated, false);
  assert.equal(receipt.inventory.tier0Eligible, false);
  assert.deepEqual(receipt.inventory.evidence.skillNames, [SKILL]);
  assert.equal(manifests.length, 10);
  assert.equal(new Set(manifests.map(item => item.actorId)).size, 10);
  const expectedTargets = roster
    .filter(unit => unit.side === config.fiveV5ActorSide && unit.id !== actorId
      && unit.slotVacant !== true && unit.alive === false && unit.hp === 0
      && unit.maxHP === 100000 && unit.shield === 0
      && unit.reviveShieldAmount === 0 && unit.reviveShieldTurns === 0)
    .map(unit => unit.id).sort();
  assert.deepEqual(expectedTargets, [config.fiveV5ActorSide + '-2', config.fiveV5ActorSide + '-3']);
  const actions = receipt.legalActions.filter(action => action.skill.name === SKILL);
  assert.equal(actions.length, 2);
  assert.deepEqual(actions.map(action => String(action.targetId)).sort(), expectedTargets);
  for (const action of actions) {
    assert.equal(action.actorId, actorId);
    assert.deepEqual(action.targetIds, []);
    assert.equal(action.tokenTransition.cost, 10);
    assert.equal(action.resourceTransition, null);
  }
  const audit = auditFactory({
    receipt,
    roster,
    mode: '5v5',
    offlineActorLoadoutManifests: manifests
  });
  assert.equal(audit.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
  assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(audit.summary.independentlyCompleteSkillCount, 1);
  assert.equal(audit.summary.quarantinedSkillCount, 0);
  assert.deepEqual(audit.independentlyCompleteSkills, [SKILL]);
  assert.equal(audit.summary.expectedCandidateCount, 2);
  assert.equal(audit.summary.returnedCandidateCount, 2);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.duplicateCandidateCount, 0);
  assert.equal(audit.summary.unverifiedCandidateCount, 0);
  const skillRow = audit.perSkill.find(item => item.skillName === SKILL);
  assert.equal(skillRow.status, 'exact');
  assert.equal(skillRow.targetDomain, 'explicit_defeated_same_side_nonvacant_allies');
  assert.equal(skillRow.envelopeReevaluatedIndependently, true);
  assert.deepEqual(skillRow.expected.map(item => String(item.targetId)).sort(), expectedTargets);
  assert.deepEqual(skillRow.actual.map(item => String(item.targetId)).sort(), expectedTargets);
  assert.equal(audit.summary.allLegalSiblingsProven, false);
  exactSiblingCount += skillRow.expected.length;
}
assert.equal(exactSiblingCount, 6);

// Exact 1v1 rosters contain no other same-side unit. This is an empty target
// set, not a blanket unsupported-mode claim and not a self-revive permission.
for (const row of soloRoots) {
  const { config, actorId, receipt, roster, manifests } = row;
  assert.equal(receipt.rootIdentity.mode, '1v1');
  assert.equal(receipt.rootIdentity.actorId, actorId);
  assert.equal(manifests.length, 2);
  const sameSideNonSelf = roster.filter(unit =>
    unit.side === config.soloActorSide && String(unit.id) !== String(actorId)
      && unit.slotVacant !== true && unit.alive === false && unit.hp === 0
  );
  assert.deepEqual(sameSideNonSelf, []);
  assert.equal(receipt.legalActions.filter(action => action.skill.name === SKILL).length, 0);
  const disposition = receipt.skillDispositionReport.find(item => item.skillName === SKILL);
  assert.ok(disposition);
  assert.notEqual(disposition.status, 'legal_candidates');
}

console.log('R563 Revive class/mode cohort audit passed: 3 capture-audited classes each independently reconstruct two defeated same-side 5v5 target siblings (6 exact); three exact 1v1 rosters have no non-self same-side recipient (zero actions, not a self-revive or unsupported-mode claim); all remain Tier 1 and conditional');
