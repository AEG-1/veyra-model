'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const clusterFactory = provider.rootClusterReceiptFactory;
const manifestFactory = provider.actorLoadoutManifestFactory;
assert.equal(typeof clusterFactory, 'function');

const identity = { scenarioId: 'cluster-scenario-512', initialStateCluster: 'cluster-512-a' };
function makeRoster({
  allyHp = 100, enemyShield = 0, allyPosition = 1, enemyPosition = 1,
  allyResource = 0, enemyResource = 0, enemyTokens = 50, allyStunTurns = 0
} = {}) {
  return [
    {
      id: 'ally-1', side: 'ally', class: 'Paladin', position: allyPosition,
      alive: true, hp: allyHp, maxHP: 100, shield: 0, tokens: 50, tokensMax: 100,
      resource: allyResource, resourceMax: 100, advancedResourceName: 'Oath', stunTurns: allyStunTurns
    },
    {
      id: 'enemy-1', side: 'enemy', class: 'Paladin', position: enemyPosition,
      alive: true, hp: 100, maxHP: 100, shield: enemyShield, tokens: enemyTokens, tokensMax: 100,
      resource: enemyResource, resourceMax: 100, advancedResourceName: 'Oath', stunTurns: 0
    }
  ];
}
function makeManifests(seed, { allySkills = ['Judgment Bash'], enemySkills = ['Judgment Bash'] } = {}) {
  return [
    manifestFactory({
      actorId: 'ally-1', className: 'Paladin', side: 'ally', mode: '1v1',
      ...identity, seed, skillNames: allySkills,
      assumption: 'Tier 1 synthetic cluster assumption for the Paladin ally loadout'
    }),
    manifestFactory({
      actorId: 'enemy-1', className: 'Paladin', side: 'enemy', mode: '1v1',
      ...identity, seed, skillNames: enemySkills,
      assumption: 'Tier 1 synthetic cluster assumption for the Paladin enemy loadout'
    })
  ];
}

const specs = [
  {
    seed: 1001, actorId: 'ally-1', phase: 'action_decision',
    roster: makeRoster(),
    sideOrder: ['ally', 'enemy'],
    initialCycleEligibleActorIds: ['ally-1', 'enemy-1'],
    offlineActorLoadoutManifests: makeManifests(1001)
  },
  {
    seed: 1002, actorId: 'enemy-1', phase: 'action_decision',
    roster: makeRoster({
      allyHp: 75, enemyShield: 10, allyPosition: 2, enemyPosition: 2,
      allyResource: 25, enemyResource: 0, enemyTokens: 75, allyStunTurns: 1
    }),
    sideOrder: ['enemy', 'ally'],
    initialCycleEligibleActorIds: ['ally-1', 'enemy-1'],
    offlineActorLoadoutManifests: makeManifests(1002, { enemySkills: ['Judgment Bash', 'Slash'] })
  }
];
const cluster = clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '1v1',
  rootSpecs: specs
});

assert.equal(cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.summary.rootCount, 2);
assert.equal(cluster.summary.distinctSeedCount, 2);
assert.equal(cluster.summary.distinctDecisionStateCount, 2);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.deepEqual(cluster.summary.variedAxes.slice().sort(), [
  'actorIds', 'actorSides', 'advancedResources', 'candidateActions', 'hitPoints',
  'initiativeOrders', 'positions', 'shields', 'skillInventories', 'stunTurns',
  'targetSets', 'tokens'
].sort());
assert.equal(cluster.independence.status, 'distinct_seed_and_decision_state_signatures_verified');
assert.equal(cluster.independence.statisticalIndependenceClaimed, false);
assert.match(cluster.clusterReceiptSha256, /^[a-f0-9]{64}$/);
assert.equal(cluster.roots.every(row => row.receipt.evidenceTier === 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'), true);
assert.equal(cluster.roots.every(row => row.allLegalSiblingsProven === false), true);
assert.equal(cluster.roots.every(row => row.actionCount > 0), true);
assert.equal(cluster.roots[0].actionCount, 1);
assert.equal(cluster.roots[1].unresolvedSkillCount, 1);
assert.notEqual(cluster.roots[0].decisionStateSha256, cluster.roots[1].decisionStateSha256);

assert.throws(() => clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '1v1',
  rootSpecs: [specs[0], { ...specs[0], seed: 1003, offlineActorLoadoutManifests: makeManifests(1003) }]
}), /seed-only or duplicate decision states/);

assert.throws(() => clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '1v1',
  rootSpecs: [specs[0]]
}), /at least two explicit decision-root/);

assert.throws(() => clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '1v1',
  rootSpecs: [specs[0], { ...specs[1], seed: 1001, offlineActorLoadoutManifests: makeManifests(1001) }]
}), /seeds must be unique/);


const skillBookAllClassMode = require('../data/skill_book.json');
const classNamesAllClassMode = Object.keys(skillBookAllClassMode.kits).sort();
const classSkillMembershipCountAllClassMode = Object.values(skillBookAllClassMode.kits)
  .reduce((total, names) => total + names.length, 0);
const resourceNamesAllClassMode = [
  'Oath', 'Grace', 'Focus', 'Arcane Charge',
  'Rage', 'Runic Energy', 'Zeal', 'Speed Energy'
];

assert.equal(classNamesAllClassMode.length, 12);
assert.equal(Object.keys(skillBookAllClassMode.skills).length, 43);
assert.equal(classSkillMembershipCountAllClassMode, 87);
assert.equal(classNamesAllClassMode.every(className =>
  skillBookAllClassMode.kits[className].includes('Slash')), true);
assert.equal(classNamesAllClassMode.every(className =>
  skillBookAllClassMode.kits[className].every(skillName =>
    Object.prototype.hasOwnProperty.call(skillBookAllClassMode.skills, skillName))), true);

function makePopulationRosterAllClassMode({
  mode, rootIndex, actorClassName, actorSide, actorPosition
}) {
  const teamSize = mode === '5v5' ? 5 : 1;
  const roster = [];
  for (const side of ['ally', 'enemy']) {
    const sideOffset = side === 'enemy' ? 7 : 3;
    for (let position = 1; position <= teamSize; position += 1) {
      const isControlledActor = side === actorSide && position === actorPosition;
      const classIndex = isControlledActor
        ? classNamesAllClassMode.indexOf(actorClassName)
        : (rootIndex * 5 + position + sideOffset) % classNamesAllClassMode.length;
      const className = isControlledActor ? actorClassName : classNamesAllClassMode[classIndex];
      const id = side + '-' + position + '-r' + rootIndex;
      roster.push({
        id,
        side,
        class: className,
        position,
        alive: true,
        hp: isControlledActor
          ? 100 - (rootIndex % 19)
          : 55 + ((rootIndex * 7 + position * 11 + sideOffset) % 46),
        maxHP: 100,
        shield: ((rootIndex + position + sideOffset) % 4) * 5,
        tokens: 25 + ((rootIndex * 9 + position * 5 + sideOffset) % 76),
        tokensMax: 100,
        resource: (rootIndex * 13 + position * 7 + sideOffset) % 101,
        resourceMax: 100,
        // Each resource is an explicit Tier 1 scenario input, not a class mapping.
        advancedResourceName: resourceNamesAllClassMode[
          (rootIndex * 3 + position * 2 + sideOffset) % resourceNamesAllClassMode.length
        ],
        stunTurns: isControlledActor
          ? 0
          : ((rootIndex + position + sideOffset) % 4 === 0 ? 1 : 0)
      });
    }
  }
  return roster;
}

function makePopulationRootSpecsAllClassMode(mode, seedStart) {
  const scenarioId = 'phase1-all-class-' + mode;
  const initialStateCluster = 'phase1-all-class-' + mode + '-root-cluster';
  const teamSize = mode === '5v5' ? 5 : 1;
  return classNamesAllClassMode.map((actorClassName, rootIndex) => {
    const actorSide = rootIndex % 2 === 0 ? 'ally' : 'enemy';
    const actorPosition = mode === '5v5' ? (rootIndex % teamSize) + 1 : 1;
    const actorId = actorSide + '-' + actorPosition + '-r' + rootIndex;
    const seed = seedStart + rootIndex;
    const roster = makePopulationRosterAllClassMode({
      mode, rootIndex, actorClassName, actorSide, actorPosition
    });
    const offlineActorLoadoutManifests = roster.map(unit => manifestFactory({
      actorId: unit.id,
      className: unit.class,
      side: unit.side,
      mode,
      scenarioId,
      initialStateCluster,
      seed,
      skillNames: skillBookAllClassMode.kits[unit.class].slice(),
      assumption: 'Tier 1 synthetic full reference-kit assumption for ' + unit.class
        + ' actor ' + unit.id + '; not authenticated'
    }));
    assert.equal(roster.find(unit => unit.id === actorId).class, actorClassName);
    assert.equal(offlineActorLoadoutManifests.length, roster.length);
    return {
      seed,
      actorId,
      phase: 'action_decision',
      roster,
      sideOrder: actorSide === 'ally' ? ['ally', 'enemy'] : ['enemy', 'ally'],
      initialCycleEligibleActorIds: roster.map(unit => unit.id),
      offlineActorLoadoutManifests
    };
  });
}

function assertPopulationRootClusterAllClassMode(mode, seedStart) {
  const scenarioId = 'phase1-all-class-' + mode;
  const initialStateCluster = 'phase1-all-class-' + mode + '-root-cluster';
  const rootSpecs = makePopulationRootSpecsAllClassMode(mode, seedStart);
  const populationCluster = clusterFactory({
    scenarioId,
    initialStateCluster,
    mode,
    rootSpecs
  });
  const requiredVariedAxes = [
    'actorIds', 'actorSides', 'advancedResources', 'hitPoints',
    'initiativeOrders', 'positions', 'shields', 'skillInventories', 'stunTurns', 'tokens'
  ];
  assert.equal(populationCluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
  assert.equal(populationCluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(populationCluster.qualificationEligible, false);
  assert.equal(populationCluster.rootAdmissionEnabled, false);
  assert.equal(populationCluster.tier0Eligible, false);
  assert.equal(populationCluster.summary.rootCount, 12);
  assert.equal(populationCluster.summary.distinctSeedCount, 12);
  assert.equal(populationCluster.summary.distinctDecisionStateCount, 12);
  assert.equal(populationCluster.summary.allLegalSiblingsProven, false);
  assert.equal(requiredVariedAxes.every(axis =>
    populationCluster.summary.variedAxes.includes(axis)), true,
  mode + ' root cluster must vary all required decision-state axes');
  // Candidate-action and target-set variation is reported when present, not
  // required here: the reference class/resource pairs remain deliberately
  // unpromoted and unresolved action envelopes must stay quarantined.
  assert.equal(populationCluster.independence.status, 'distinct_seed_and_decision_state_signatures_verified');
  assert.equal(populationCluster.independence.statisticalIndependenceClaimed, false);
  assert.match(populationCluster.clusterReceiptSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(
    rootSpecs.map(spec => spec.roster.find(unit => unit.id === spec.actorId).class),
    classNamesAllClassMode
  );

  populationCluster.roots.forEach((root, index) => {
    const spec = rootSpecs[index];
    const actor = spec.roster.find(unit => unit.id === spec.actorId);
    const expectedSkills = skillBookAllClassMode.kits[actor.class].slice().sort();
    assert.equal(root.receipt.rootIdentity.mode, mode);
    assert.equal(root.receipt.rootIdentity.actorId, spec.actorId);
    assert.equal(root.receipt.rootIdentity.actorSide, actor.side);
    assert.deepEqual(root.receipt.inventory.evidence.skillNames.slice().sort(), expectedSkills);
    assert.match(root.receipt.inventory.evidence.source, /TIER1_SYNTHETIC_ASSUMPTION_ONLY/);
    assert.equal(root.receipt.inventory.actorLoadoutAuthenticated, false);
    assert.equal(root.receipt.inventory.tier0Eligible, false);
    assert.equal(root.receipt.qualificationEligible, false);
    assert.equal(root.receipt.rootAdmissionEnabled, false);
    assert.equal(root.receipt.siblingEnumeration.allLegalSiblingsProven, false);
    assert.equal(root.allLegalSiblingsProven, false);
    assert.equal(Number.isInteger(root.actionCount), true);
    assert.equal(root.receipt.legalActions.length, root.actionCount);
    assert.equal(root.receipt.siblingEnumeration.candidateActionCount, root.actionCount);
  });

  return populationCluster;
}

const allClassOneVOneClusterPhase1 = assertPopulationRootClusterAllClassMode('1v1', 612100);
const allClassFiveVFiveClusterPhase1 = assertPopulationRootClusterAllClassMode('5v5', 612500);
assert.equal(allClassOneVOneClusterPhase1.roots.length + allClassFiveVFiveClusterPhase1.roots.length, 24);

console.log('Phase 1 all-class/mode root coverage passed: 12 class kits in each mode, complete Tier 1 manifests for every roster actor, varied root states; no Tier 0 or legal-sibling completeness claim');

console.log('synthetic root cluster tests passed; distinct states, exact R188 action, and independent sibling quarantine verified; no statistical/Tier 0 claim');


// The R512 content digest is meaningful only while its complete nested
// evidence tree remains unchanged. A shallow Object.freeze allowed callers
// to mutate child action/binding objects while leaving the digest stale.
const frozenClusterDigest = cluster.clusterReceiptSha256;
assert.equal(Object.isFrozen(cluster), true);
assert.equal(Object.isFrozen(cluster.summary), true);
assert.equal(Object.isFrozen(cluster.variationReport), true);
assert.equal(Object.isFrozen(cluster.roots), true);
assert.equal(Object.isFrozen(cluster.roots[0]), true);
assert.equal(Object.isFrozen(cluster.roots[0].receipt), true);
assert.equal(Object.isFrozen(cluster.roots[0].receipt.rootIdentity), true);
assert.equal(Object.isFrozen(cluster.roots[0].receipt.decisionBinding), true);
assert.equal(Object.isFrozen(cluster.roots[0].receipt.legalActions), true);
assert.equal(Object.isFrozen(cluster.roots[0].receipt.legalActions[0]), true);
assert.notEqual(cluster.roots[0].receipt, cluster.roots[1].receipt);
assert.notEqual(
  cluster.roots[0].receipt.legalActions,
  cluster.roots[1].receipt.legalActions
);
assert.throws(() => {
  cluster.roots[0].receipt.decisionBinding.decisionStateSha256 = '0'.repeat(64);
}, TypeError);
assert.throws(() => {
  cluster.roots[0].receipt.legalActions.push({ skill: { name: 'tampered' } });
}, TypeError);
assert.throws(() => {
  cluster.roots[0].receipt.legalActions[0].targetId = 'tampered-target';
}, TypeError);
assert.equal(cluster.clusterReceiptSha256, frozenClusterDigest);
