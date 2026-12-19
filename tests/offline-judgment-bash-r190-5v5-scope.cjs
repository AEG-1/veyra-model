'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R188 = require('../data/nonultimate_advanced_resource_readiness_rules_research188.json');
const R190 = require('../data/nonultimate_advanced_resource_readiness_rules_research190.json');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const clusterFactory = provider.rootClusterReceiptFactory;
const manifestFactory = provider.actorLoadoutManifestFactory;
const auditFactory = provider.legalSiblingAuditFactory;
const decisionRootFactory = provider.decisionRootReceiptFactory;

assert.equal(typeof clusterFactory, 'function');
assert.equal(typeof decisionRootFactory, 'function');

// R190 records 122 exact Oath-before-Judgment-Bash pairs in 44 five-a-side
// matches. It admits only the observed nonzero pre-action values.
assert.deepEqual(R190.skills['Judgment Bash'].resourceNames, ['Oath']);
assert.deepEqual(R190.skills['Judgment Bash'].modes, ['team', '5v5']);
assert.equal(R190.skills['Judgment Bash'].rosterCombatantsPerSide, 5);
assert.deepEqual(R190.skills['Judgment Bash'].supportedCurrentResourceValues, [25, 50, 75, 100]);
assert.equal(R190.skills['Judgment Bash'].resourceMax, 100);
assert.equal(R190.scope.strictZeroMeterFiveV5Pairs, 0);

// R188 is a separate solo exception: Oath=0 only, on an exact 1v1 roster.
assert.equal(R188.skills['Judgment Bash'].mode, 'solo');
assert.deepEqual(R188.scope.requiredRosterShape, { combatantsPerSide: 1, distinctSides: 2 });
assert.equal(R188.scope.resourceTransition.before, 0);
assert.equal(R188.scope.resourceTransition.after, 25);
assert.deepEqual(R188.skills['Judgment Bash'].resourceNames, ['Oath']);

const identity = {
  scenarioId: 'r566-r190-judgment-bash-team-oath-cohort',
  initialStateCluster: 'r566-r190-judgment-bash-team-oath-four-values'
};

function makeTeamRoster({ rootIndex, actorSide, actorPosition, resourceName = 'Oath',
  resource, resourceMax = 100 }) {
  const roster = [];
  for (const side of ['ally', 'enemy']) {
    for (let position = 1; position <= 5; position += 1) {
      const actor = side === actorSide && position === actorPosition;
      const id = side + '-' + position + '-r' + rootIndex;
      roster.push({
        id, side, class: 'Paladin', position, alive: true,
        hp: actor ? 100 - rootIndex * 3 : 62 + ((rootIndex * 7 + position * 9 + (side === 'enemy' ? 11 : 0)) % 37),
        maxHP: 100,
        shield: ((rootIndex + position + (side === 'enemy' ? 2 : 0)) % 4) * 5,
        tokens: 25 + ((rootIndex * 13 + position * 7 + (side === 'enemy' ? 5 : 0)) % 76),
        tokensMax: 100,
        advancedResourceName: actor ? resourceName : (position % 2 ? 'Oath' : 'Grace'),
        resource: actor ? resource : (rootIndex * 11 + position * 3) % 101,
        resourceMax: actor ? resourceMax : 100,
        stunTurns: 0
      });
    }
  }
  return roster;
}

function makeTeamRoot({ seed, rootIndex, resource, resourceName = 'Oath',
  resourceMax = 100, actorSide = rootIndex % 2 === 0 ? 'ally' : 'enemy' }) {
  const actorPosition = rootIndex + 1;
  const actorId = actorSide + '-' + actorPosition + '-r' + rootIndex;
  const roster = makeTeamRoster({ rootIndex, actorSide, actorPosition, resourceName, resource, resourceMax });
  const offlineActorLoadoutManifests = roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    ...identity,
    seed,
    skillNames: unit.id === actorId ? ['Judgment Bash'] : ['Slash'],
    assumption: 'Tier 1 synthetic R566 actor-bound skill subset; resource/availability scope is tested, not authenticated'
  }));
  return {
    seed, actorId, phase: 'action_decision', roster,
    scenarioId: identity.scenarioId, initialStateCluster: identity.initialStateCluster,
    sideOrder: actorSide === 'ally' ? ['ally', 'enemy'] : ['enemy', 'ally'],
    initialCycleEligibleActorIds: roster.map(unit => unit.id),
    offlineActorLoadoutManifests
  };
}

const capturedValues = [25, 50, 75, 100];
const positiveSpecs = capturedValues.map((resource, rootIndex) =>
  makeTeamRoot({ seed: 56601 + rootIndex, rootIndex, resource }));
const positiveCluster = clusterFactory({
  ...identity, mode: '5v5', rootSpecs: positiveSpecs
});

assert.equal(positiveCluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(positiveCluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(positiveCluster.qualificationEligible, false);
assert.equal(positiveCluster.rootAdmissionEnabled, false);
assert.equal(positiveCluster.tier0Eligible, false);
assert.equal(positiveCluster.summary.rootCount, 4);
assert.equal(positiveCluster.summary.distinctSeedCount, 4);
assert.equal(positiveCluster.summary.distinctDecisionStateCount, 4);
assert.equal(positiveCluster.summary.allLegalSiblingsProven, false);
assert.equal(positiveCluster.independence.statisticalIndependenceClaimed, false);
assert.equal(positiveCluster.roots.every(row =>
  row.receipt.evidenceTier === 'TIER1_SYNTHETIC_ASSUMPTION_ONLY'), true);

for (let index = 0; index < positiveCluster.roots.length; index += 1) {
  const root = positiveCluster.roots[index];
  const spec = positiveSpecs[index];
  const actor = spec.roster.find(unit => unit.id === spec.actorId);
  assert.equal(actor.advancedResourceName, 'Oath');
  assert.equal(actor.resource, capturedValues[index]);
  assert.equal(actor.resourceMax, 100);
  assert.equal(root.receipt.rootIdentity.mode, '5v5');
  assert.equal(root.receipt.rootIdentity.actorId, spec.actorId);
  assert.equal(root.receipt.inventory.actorLoadoutAuthenticated, false);
  assert.equal(root.receipt.inventory.tier0Eligible, false);
  const candidates = root.receipt.legalActions.filter(row => row.skill.name === 'Judgment Bash');
  assert.equal(candidates.length, 5,
    'R190 exact 5v5 Oath=' + capturedValues[index] + ' must emit one candidate per opposing actor');
  assert.equal(root.receipt.legalActions.length, 5);
  const audit = auditFactory({
    receipt: root.receipt, roster: spec.roster, mode: '5v5',
    offlineActorLoadoutManifests: spec.offlineActorLoadoutManifests
  });
  assert.equal(audit.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.deepEqual(audit.independentlyCompleteSkills, ['Judgment Bash']);
  assert.equal(audit.summary.expectedCandidateCount, 5);
  assert.equal(audit.summary.returnedCandidateCount, 5);
  assert.equal(audit.summary.missingCandidateCount, 0);
  assert.equal(audit.summary.extraCandidateCount, 0);
  assert.equal(audit.summary.allLegalSiblingsProven, false);
  const judgment = audit.perSkill.find(row => row.skillName === 'Judgment Bash');
  assert.equal(judgment.status, 'exact');
  assert.equal(judgment.expected.length, 5);
  assert.deepEqual(judgment.expected.map(row => row.targetId).sort(),
    spec.roster.filter(unit => unit.side !== actor.side).map(unit => unit.id).sort());
}

// Negative controls use the same Tier 1 synthetic inventory/roster envelope,
// changing only the scope dimension under test.
function makeSoloRoot({ seed, resource, resourceName = 'Oath', resourceMax = 100 }) {
  const roster = [
    {
      id: 'solo-paladin', side: 'ally', class: 'Paladin', position: 1, alive: true,
      hp: 90, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
      advancedResourceName: resourceName, resource, resourceMax, stunTurns: 0
    },
    {
      id: 'solo-enemy', side: 'enemy', class: 'Paladin', position: 1, alive: true,
      hp: 90, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
      advancedResourceName: 'Rage', resource: 25, resourceMax: 100, stunTurns: 0
    }
  ];
  const soloIdentity = {
    scenarioId: 'r566-solo-' + seed,
    initialStateCluster: 'r566-solo-root-' + seed
  };
  const offlineActorLoadoutManifests = roster.map(unit => manifestFactory({
    actorId: unit.id, className: unit.class, side: unit.side, mode: '1v1',
    ...soloIdentity, seed,
    skillNames: unit.id === 'solo-paladin' ? ['Judgment Bash'] : ['Slash'],
    assumption: 'Tier 1 synthetic R566 solo scope control; not an authenticated actor loadout'
  }));
  return { seed, roster, offlineActorLoadoutManifests, actorId: 'solo-paladin',
    phase: 'action_decision', sideOrder: ['ally', 'enemy'],
    initialCycleEligibleActorIds: roster.map(unit => unit.id),
    scenarioId: soloIdentity.scenarioId, initialStateCluster: soloIdentity.initialStateCluster };
}

function evaluate(spec, mode) {
  return decisionRootFactory({ ...spec, mode });
}

const soloZero = evaluate(makeSoloRoot({ seed: 56620, resource: 0 }), '1v1');
assert.equal(soloZero.legalActions.filter(row => row.skill.name === 'Judgment Bash').length, 1,
  'R188 solo Oath=0 remains independently admitted');
const soloNonzero = evaluate(makeSoloRoot({ seed: 56621, resource: 25 }), '1v1');
assert.equal(soloNonzero.legalActions.some(row => row.skill.name === 'Judgment Bash'), false,
  'R188 solo must not inherit R190 nonzero 5v5 Oath values');

// R190 explicitly records no 5v5 zero-meter pairs; R188 cannot leak into team mode.
const zeroTeam = evaluate(makeTeamRoot({ seed: 56630, rootIndex: 0, resource: 0 }), '5v5');
assert.equal(zeroTeam.legalActions.some(row => row.skill.name === 'Judgment Bash'), false);
const wrongResource = evaluate(makeTeamRoot({
  seed: 56631, rootIndex: 1, resource: 50, resourceName: 'Grace'
}), '5v5');
assert.equal(wrongResource.legalActions.some(row => row.skill.name === 'Judgment Bash'), false);
const unsupportedValue = evaluate(makeTeamRoot({
  seed: 56632, rootIndex: 1, resource: 24
}), '5v5');
assert.equal(unsupportedValue.legalActions.some(row => row.skill.name === 'Judgment Bash'), false);
const wrongMax = evaluate(makeTeamRoot({
  seed: 56633, rootIndex: 1, resource: 50, resourceMax: 120
}), '5v5');
assert.equal(wrongMax.legalActions.some(row => row.skill.name === 'Judgment Bash'), false);

// The 5v5 exception is limited to five actors per side even when the actor,
// inventory and Oath value otherwise match.
const incompleteRoster = makeTeamRoot({ seed: 56634, rootIndex: 1, resource: 50 });
incompleteRoster.roster = incompleteRoster.roster.filter(unit =>
  !(unit.side === 'ally' && unit.position === 5));
incompleteRoster.initialCycleEligibleActorIds = incompleteRoster.roster.map(unit => unit.id);
incompleteRoster.offlineActorLoadoutManifests = incompleteRoster.roster.map(unit => manifestFactory({
  actorId: unit.id, className: unit.class, side: unit.side, mode: '5v5',
  ...identity, seed: incompleteRoster.seed,
  skillNames: unit.id === incompleteRoster.actorId ? ['Judgment Bash'] : ['Slash'],
  assumption: 'Tier 1 synthetic incomplete 5v5 roster control; not authenticated'
}));
assert.throws(() => evaluate(incompleteRoster, '5v5'),
  /scheduler-bound root receipt requires a complete 1v1 or 5v5 ally\/enemy roster/,
  'incomplete 5v5 roster must be rejected before it creates a decision root');

console.log('R566 R190 Judgment Bash scope boundary passed: 5v5 Oath=25/50/75/100 exact; R188 solo Oath=0 remains separate; 5v5 zero, solo nonzero, wrong resource, unsupported value/max and incomplete roster do not leak; Tier 1 synthetic only, no class-resource mapping or qualification claim');
