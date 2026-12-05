'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R187 = require('../data/nonultimate_advanced_resource_readiness_rules_research187.json');
const skillBook = require('../data/skill_book.json');

const SKILL = 'Sanctified Breach';
const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const rootReceiptFactory = provider.decisionRootReceiptFactory;

assert.equal(R187.researchId, 'SANCTIFIED-BREACH-POST-ACTION-ZERO-METER-READINESS-R187');
assert.deepEqual(R187.skills[SKILL].resourceNames.slice().sort(), ['Grace', 'Zeal']);
assert.equal(R187.scope.fiveV5Matches, 3);
assert.equal(R187.scope.fiveV5ActionPairs, 3);
assert.equal(R187.scope.pairRequirements.actionKind, 'support');
assert.equal(R187.scope.pairRequirements.effect, 'party_armor_penetration');
assert.equal(R187.scope.pairRequirements.targetCount, 5);
assert.equal(R187.scope.pairRequirements.before, 0);
assert.equal(R187.scope.pairRequirements.consumedBeforeGain, 0);
assert.equal(R187.scope.pairRequirements.after, 25);
assert.equal(R187.scope.pairRequirements.max, 100);
assert.ok(skillBook.kits.Cleric.includes(SKILL));
assert.ok(skillBook.kits.Inquisitor.includes(SKILL));
assert.ok(skillBook.kits.Saint.includes(SKILL));

const configurations = [
  { className: 'Cleric', resourceName: 'Grace', actorSide: 'ally' },
  { className: 'Inquisitor', resourceName: 'Zeal', actorSide: 'enemy' },
  { className: 'Saint', resourceName: 'Grace', actorSide: 'ally' }
];

function makeRoot(config, index) {
  const actorId = config.actorSide + '-r561-' + config.className.toLowerCase();
  const opponentSide = config.actorSide === 'ally' ? 'enemy' : 'ally';
  const opponentId = opponentSide + '-r561-opponent-' + index;
  const scenarioId = 'r561-sanctified-breach-1v1-' + config.className.toLowerCase();
  const initialStateCluster = 'r561-sanctified-breach-1v1-cluster-' + index;
  const seed = 56101 + index;
  const roster = [
    {
      id: actorId,
      side: config.actorSide,
      class: config.className,
      position: 1,
      alive: true,
      hp: 90000 - index * 1000,
      maxHP: 100000,
      shield: index * 3,
      tokens: 100,
      tokensMax: 100,
      stunTurns: 0,
      advancedResourceName: config.resourceName,
      resource: 0,
      resourceMax: 100
    },
    {
      id: opponentId,
      side: opponentSide,
      class: 'Paladin',
      position: 1,
      alive: true,
      hp: 85000 - index * 700,
      maxHP: 100000,
      shield: index * 5,
      tokens: 90,
      tokensMax: 100,
      stunTurns: 0,
      advancedResourceName: 'Oath',
      resource: 25,
      resourceMax: 100
    }
  ];
  const manifests = roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '1v1',
    scenarioId,
    initialStateCluster,
    seed,
    skillNames: unit.id === actorId ? [SKILL] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R561 actor-bound skill inventory; reference-kit membership is not an authenticated live loadout'
  }));
  const receipt = rootReceiptFactory({
    roster,
    mode: '1v1',
    sideOrder: config.actorSide === 'ally' ? ['ally', 'enemy'] : ['enemy', 'ally'],
    actorId,
    phase: 'action_decision',
    scenarioId,
    initialStateCluster,
    seed,
    offlineActorLoadoutManifests: manifests,
    initialCycleEligibleActorIds: roster.map(unit => unit.id)
  });
  return { config, actorId, opponentId, roster, manifests, receipt };
}

const roots = configurations.map(makeRoot);
assert.equal(roots.length, 3);
assert.equal(new Set(roots.map(row => row.receipt.rootIdentity.scenarioId)).size, 3);

for (const row of roots) {
  const { config, actorId, receipt } = row;
  assert.equal(receipt.rootIdentity.mode, '1v1');
  assert.equal(receipt.rootIdentity.actorId, actorId);
  assert.equal(receipt.inventory.actorLoadoutAuthenticated, false);
  assert.equal(receipt.inventory.tier0Eligible, false);
  assert.deepEqual(receipt.inventory.evidence.skillNames, [SKILL]);
  const candidates = receipt.legalActions.filter(action => action.skill.name === SKILL);
  assert.equal(candidates.length, 0,
    config.className + ' must not infer a 1v1 support action from R187 five-recipient 5v5 evidence');
  const disposition = receipt.skillDispositionReport.find(item => item.skillName === SKILL);
  assert.ok(disposition, config.className + ' must retain a reasoned disposition');
  assert.notEqual(disposition.status, 'legal_candidates');
}

// This negative boundary is intentionally separate from R523's positive
// 5v5 audit: R187's only admitted resource/event contract is a five-recipient
// party_armor_penetration support effect. This fixture does not generalize
// targetCount=5 to solo or invent a one-recipient solo effect.
assert.equal(roots.every(row => row.receipt.rootIdentity.mode === '1v1'), true);

console.log('R561 Sanctified Breach 1v1 quarantine passed: Cleric/Grace, Inquisitor/Zeal and Saint/Grace solo roots emit no support action despite explicit resource identity; R187's 5v5 five-recipient scope is not generalized; all three remain Tier 1 and unresolved');
