'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const skillBook = require('../data/skill_book.json');
const R182 = require('../data/nonultimate_advanced_resource_readiness_rules_research182.json');

const provider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = provider.actorLoadoutManifestFactory;
const validateManifest = provider.actorLoadoutManifestValidator;
const rootReceiptFactory = provider.decisionRootReceiptFactory;
const clusterFactory = provider.rootClusterReceiptFactory;
const auditFactory = provider.legalSiblingAuditFactory;

assert.equal(typeof manifestFactory, 'function');
assert.equal(typeof validateManifest, 'function');
assert.equal(typeof rootReceiptFactory, 'function');
assert.equal(typeof clusterFactory, 'function');
assert.equal(typeof auditFactory, 'function');

// Slash is present in all canonical kits. R182 explicitly lists all eight
// resource names for this skill in 5v5; selected resources remain explicit
// synthetic input and are not inferred from class identity.
assert.ok(Object.values(skillBook.kits).every(skills => skills.includes('Slash')));
assert.deepEqual(R182.skills.Slash.resourceNames, [
  'Arcane Charge', 'Focus', 'Grace', 'Oath', 'Rage',
  'Runic Energy', 'Speed Energy', 'Zeal'
]);
assert.deepEqual(R182.scope.pairRequirements, {
  before: 0, consumedBeforeGain: 0, after: 25, max: 100, actionKind: 'attack'
});

const identity = {
  scenarioId: 'issue5-arbitrary-actor-provider-acceptance',
  initialStateCluster: 'issue5-explicit-inventory-and-native-scheduler-context'
};
const classById = {
  'ally-1': 'Warrior', 'ally-2': 'Archer', 'ally-3': 'Assassin',
  'ally-4': 'Mage', 'ally-5': 'Paladin',
  'enemy-1': 'Berserker', 'enemy-2': 'Cleric', 'enemy-3': 'Grand Mage',
  'enemy-4': 'Hunter', 'enemy-5': 'Saint'
};
const ids = Object.keys(classById);
const secretValues = [
  'ISSUE5_PRIVATE_PROFILE_89a1',
  'ISSUE5_FUTURE_MODEL_FIELD_12bc',
  'ISSUE5_BACKEND_ACTION_ID_36de',
  'ISSUE5_SERVER_QUEUE_45ef',
  'ISSUE5_PRIVATE_LOG_PAYLOAD_67ab',
  'ISSUE5_SECRET_EQUIPMENT_BUILD_90cd'
];

const roots = [
  { actorId: 'ally-1', resourceName: 'Rage', skills: ['Slash'], sideOrder: ['ally', 'enemy'] },
  { actorId: 'enemy-3', resourceName: 'Focus', skills: ['Slash', 'Fireball'], sideOrder: ['enemy', 'ally'] },
  { actorId: 'enemy-4', resourceName: 'Oath', skills: ['Slash', 'Killer Instinct'], sideOrder: ['ally', 'enemy'] }
];

function makeRoster(rootIndex, root) {
  return ids.map((id, index) => {
    const side = id.startsWith('ally-') ? 'ally' : 'enemy';
    const actor = id === root.actorId;
    const withinSideIndex = Number(id.slice(-1));
    const position = ((withinSideIndex - 1 + rootIndex) % 5) + 1;
    return {
      id, side, class: classById[id], position,
      alive: true, hp: 100000 - rootIndex * 1700 - index * 113, maxHP: 100000,
      shield: rootIndex * 25 + index * 7,
      tokens: 100 - rootIndex * 3 - index, tokensMax: 100,
      advancedResourceName: actor ? root.resourceName : (index % 2 ? 'Oath' : 'Rage'),
      resource: actor ? 0 : 25 + rootIndex, resourceMax: 100,
      stunTurns: rootIndex === 2 && id === 'ally-5' ? 1 : 0,
      poisonTurns: (rootIndex + index) % 2,
      effects: [],
      attackCore: 1200 + rootIndex * 17 + index, attackEquipment: 240,
      defenseCore: 800 + index * 2, defenseEquipment: 160,
      username: secretValues[0], futureModelInput: secretValues[1],
      staticEquipmentBuild: secretValues[5], privateProfile: { secret: secretValues[0] },
      hiddenSkillInventory: [secretValues[5]]
    };
  });
}

function makeManifests(roster, root, seed) {
  return roster.map(unit => manifestFactory({
    actorId: unit.id, className: unit.class, side: unit.side, mode: '5v5',
    ...identity, seed,
    skillNames: unit.id === root.actorId ? root.skills : ['Slash'],
    assumption: 'Tier 1 synthetic decision-time inventory for ' + unit.id + '; actor loadout is not authenticated'
  }));
}

const rootSpecs = roots.map((root, index) => {
  const seed = 54501 + index;
  const roster = makeRoster(index, root);
  return {
    seed, actorId: root.actorId, phase: 'action_decision', roster,
    sideOrder: root.sideOrder,
    initialCycleEligibleActorIds: roster.map(unit => unit.id),
    offlineActorLoadoutManifests: makeManifests(roster, root, seed)
  };
});

const cluster = clusterFactory({
  scenarioId: identity.scenarioId,
  initialStateCluster: identity.initialStateCluster,
  mode: '5v5',
  rootSpecs
});

assert.equal(cluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(cluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(cluster.summary.rootCount, 3);
assert.equal(cluster.summary.distinctSeedCount, 3);
assert.equal(cluster.summary.distinctDecisionStateCount, 3);
assert.equal(cluster.summary.allLegalSiblingsProven, false);
assert.equal(cluster.qualificationEligible, false);
assert.equal(cluster.rootAdmissionEnabled, false);
assert.equal(cluster.tier0Eligible, false);
assert.equal(cluster.independence.statisticalIndependenceClaimed, false);
assert.equal(cluster.independence.status, 'distinct_seed_and_decision_state_signatures_verified');
for (const axis of [
  'actorIds', 'actorSides', 'advancedResources', 'candidateActions',
  'hitPoints', 'initiativeOrders', 'positions', 'shields', 'skillInventories',
  'stunTurns', 'targetSets', 'tokens'
]) assert.ok(cluster.summary.variedAxes.includes(axis), 'missing variation axis: ' + axis);

const actorExamples = new Set();
let exactSiblingCount = 0;
const rootReceipts = [];

for (let index = 0; index < cluster.roots.length; index += 1) {
  const spec = rootSpecs[index];
  const receipt = cluster.roots[index].receipt;
  rootReceipts.push(receipt);
  const actor = spec.roster.find(unit => unit.id === spec.actorId);
  const enemies = spec.roster.filter(unit =>
    unit.side !== actor.side && unit.slotVacant !== true && unit.alive === true && unit.hp > 0
  );
  const enemyIds = enemies.map(unit => String(unit.id)).sort();
  const actorManifest = spec.offlineActorLoadoutManifests.find(row => row.actorId === spec.actorId);

  // Exactly one valid actor/class/side/mode-bound manifest for every roster
  // member. All remain Tier 1 assumptions, never authenticated loadouts.
  assert.equal(spec.offlineActorLoadoutManifests.length, 10);
  assert.equal(new Set(spec.offlineActorLoadoutManifests.map(row => row.actorId)).size, 10);
  for (const unit of spec.roster) {
    const manifest = spec.offlineActorLoadoutManifests.find(row => row.actorId === unit.id);
    assert.ok(manifest);
    assert.equal(validateManifest(manifest, { actor: unit, mode: '5v5' }), true);
    assert.equal(manifest.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
    assert.equal(manifest.actorLoadoutAuthenticated, false);
    assert.equal(manifest.tier0Eligible, false);
    assert.match(manifest.sha256, /^[a-f0-9]{64}$/);
  }
  assert.equal(actorManifest.actorId, spec.actorId);
  assert.deepEqual(actorManifest.skillNames, roots[index].skills);

  // Reproduce root identity, inventory provenance, full-roster binding,
  // native initiative and cycle-frozen scheduler state.
  assert.equal(receipt.rootIdentity.scenarioId, identity.scenarioId);
  assert.equal(receipt.rootIdentity.initialStateCluster, identity.initialStateCluster);
  assert.equal(receipt.rootIdentity.seed, spec.seed);
  assert.equal(receipt.rootIdentity.mode, '5v5');
  assert.equal(receipt.rootIdentity.actorId, spec.actorId);
  assert.equal(receipt.rootIdentity.actorSide, actor.side);
  assert.equal(receipt.rootIdentity.decisionPhase, 'action_decision');
  assert.equal(receipt.decisionBinding.decisionKey, receipt.rootIdentity.decisionKey);
  assert.equal(receipt.decisionBinding.decisionStateSha256, receipt.rootIdentity.decisionStateSha256);
  assert.match(receipt.fullRosterStateSha256, /^[a-f0-9]{64}$/);
  assert.match(receipt.receiptSha256, /^[a-f0-9]{64}$/);
  assert.equal(receipt.scheduler.cycleEligibility, 'cycle_frozen');
  assert.equal(receipt.scheduler.state.schema, 'veyra.turn-cycle.v1');
  assert.equal(receipt.scheduler.state.currentActorId, spec.actorId);
  // The native scheduler normalizes cycle-eligible actors to its
  // interleaved initiative order. Compare membership independently from order,
  // while preserving the exact caller-declared initial snapshot in the receipt.
  assert.deepEqual(receipt.scheduler.state.eligibleActorIds.slice().sort(), ids.slice().sort());
  assert.deepEqual(receipt.scheduler.initialCycleEligibleActorIds, spec.initialCycleEligibleActorIds);
  assert.deepEqual(receipt.initiative.order, receipt.scheduler.state.order);
  assert.deepEqual(receipt.initiative.sideOrder, spec.sideOrder);
  assert.equal(receipt.inventory.actorLoadoutAuthenticated, false);
  assert.equal(receipt.inventory.tier0Eligible, false);
  assert.match(receipt.inventory.evidence.source, new RegExp('actorId=' + spec.actorId));
  assert.match(receipt.inventory.evidence.source, new RegExp('manifestSha256=' + actorManifest.sha256));
  assert.match(receipt.inventory.evidence.source, /TIER1_SYNTHETIC_ASSUMPTION_ONLY/);
  assert.equal(receipt.inventory.evidence.complete, true);
  assert.equal(receipt.inventory.evidence.actorId, spec.actorId);
  assert.equal(receipt.inventory.evidence.skillNames instanceof Array, true);

  const actions = receipt.legalActions.filter(action => action.skill.name === 'Slash');
  const disposition = receipt.skillDispositionReport.find(row => row.skillName === 'Slash');
  assert.ok(disposition);
  assert.equal(disposition.status, 'legal_candidates');
  assert.equal(disposition.legalActionCount, 5);
  assert.equal(disposition.targetCandidateCount, 5);
  assert.equal(actions.length, 5);
  assert.deepEqual(actions.map(action => String(action.targetId)).sort(), enemyIds);
  for (const action of actions) {
    assert.equal(action.actorId, spec.actorId);
    assert.equal(action.tokenTransition.cost, skillBook.skills.Slash.cost);
    assert.equal(action.turnBonus, 1);
    assert.deepEqual(action.resourceTransition, {
      gain: 25, max: 100, consumeAtMax: false, gainOnlyIfAlive: true
    });
    assert.equal(action.procCatalogComplete, true);
    assert.deepEqual(action.procConfig, []);
    assert.equal(action.legalityEvidence.targetCoverage.evaluatedUnitIds.length, 10);
    assert.deepEqual(action.legalityEvidence.targetCoverage.eligibleUnitIds.slice().sort(), enemyIds);
  }

  const independent = auditFactory({
    receipt, roster: spec.roster, mode: '5v5',
    offlineActorLoadoutManifests: spec.offlineActorLoadoutManifests
  });
  assert.equal(independent.schema, 'veyra.r514.independent_legal_sibling_audit.v1');
  assert.equal(independent.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
  assert.equal(independent.summary.allLegalSiblingsProven, false);
  assert.ok(independent.independentlyCompleteSkills.includes('Slash'));
  const slashRow = independent.perSkill.find(row => row.skillName === 'Slash');
  assert.ok(slashRow);
  assert.equal(slashRow.status, 'exact');
  assert.equal(slashRow.envelopeReevaluatedIndependently, true);
  assert.equal(slashRow.expected.length, 5);
  assert.equal(slashRow.actual.length, 5);
  assert.deepEqual(slashRow.expected.map(row => String(row.targetId)).sort(), enemyIds);
  assert.equal(independent.summary.missingCandidateCount, 0);
  assert.equal(independent.summary.extraCandidateCount, 0);
  assert.equal(independent.summary.duplicateCandidateCount, 0);
  assert.equal(independent.summary.unverifiedCandidateCount, 0);

  // Additional declared skills stay quarantined when the actor's explicit
  // synthetic resource identity does not match that skill's exact R182 pair.
  for (const extraSkill of roots[index].skills.slice(1)) {
    assert.equal(receipt.legalActions.filter(action => action.skill.name === extraSkill).length, 0);
    const extraDisposition = receipt.skillDispositionReport.find(row => row.skillName === extraSkill);
    assert.ok(extraDisposition);
    assert.notEqual(extraDisposition.status, 'legal_candidates');
  }

  assert.equal(Object.isFrozen(receipt), true);
  assert.equal(Object.isFrozen(receipt.rootIdentity), true);
  assert.equal(Object.isFrozen(receipt.scheduler.state), true);
  assert.equal(Object.isFrozen(receipt.legalActions), true);
  actorExamples.add(actor.class + ':' + actor.side + ':' + actorManifest.sha256);
  exactSiblingCount += actions.length;
}

assert.equal(actorExamples.size, 3);
assert.equal(exactSiblingCount, 15);

// Manifest coverage is strict: missing, duplicate and root-mismatched sets
// fail instead of borrowing the active actor's inventory for another unit.
// Direct R511 factory probes must include the same common root identity that
// the R512 cluster wrapper normally injects.
const baseSpec = { ...rootSpecs[0], ...identity };
assert.throws(() => rootReceiptFactory({
  ...baseSpec, mode: '5v5',
  offlineActorLoadoutManifests: baseSpec.offlineActorLoadoutManifests.slice(1)
}), /exactly one manifest for every roster actor/);
assert.throws(() => rootReceiptFactory({
  ...baseSpec, mode: '5v5',
  offlineActorLoadoutManifests: [
    baseSpec.offlineActorLoadoutManifests[0],
    baseSpec.offlineActorLoadoutManifests[0],
    ...baseSpec.offlineActorLoadoutManifests.slice(2)
  ]
}), /missing, duplicate or non-roster actor identity/);
const mismatchedRootManifests = baseSpec.offlineActorLoadoutManifests.slice();
mismatchedRootManifests[1] = manifestFactory({
  actorId: 'ally-2', className: 'Archer', side: 'ally', mode: '5v5',
  scenarioId: identity.scenarioId, initialStateCluster: 'different-root-cluster',
  seed: baseSpec.seed, skillNames: ['Slash'],
  assumption: 'Tier 1 mismatched-root manifest canary'
});
assert.throws(() => rootReceiptFactory({
  ...baseSpec, mode: '5v5', offlineActorLoadoutManifests: mismatchedRootManifests
}), /must share one scenarioId, initialStateCluster and seed/);

// Known actor/roster state and scheduler context mutations each change the
// complete decision digest. No absent/null/zero/false state is normalized
// into a guessed positive value by the acceptance fixture.
const baseReceipt = rootReceiptFactory({ ...baseSpec, mode: '5v5' });
const baseDigest = baseReceipt.decisionBinding.decisionStateSha256;
const stateMutations = [
  spec => { spec.roster[0].hp -= 1; },
  spec => { spec.roster[0].shield += 1; },
  spec => { spec.roster[0].tokens -= 1; },
  spec => { spec.roster[0].resource = 25; },
  spec => { spec.roster[0].advancedResourceName = 'Focus'; },
  spec => { spec.roster[0].stunTurns = null; }, // unknown Stun remains receiptable but changes the root digest
  spec => { spec.roster[1].poisonTurns += 1; },
  spec => { spec.roster[2].effects = [{ key: 'outgoing_damage', multiplier: 0.9, turns: 1, source: 'fixture' }]; },
  spec => { spec.roster[0].position = 2; spec.roster[1].position = 1; }
];
for (const mutate of stateMutations) {
  const variantSpec = structuredClone(baseSpec);
  mutate(variantSpec);
  const variant = rootReceiptFactory({ ...variantSpec, mode: '5v5' });
  assert.notEqual(variant.fullRosterStateSha256, baseReceipt.fullRosterStateSha256);
  assert.notEqual(variant.decisionBinding.decisionStateSha256, baseDigest);
}
const phaseVariant = rootReceiptFactory({ ...baseSpec, mode: '5v5', phase: 'owner_start' });
assert.notEqual(phaseVariant.decisionBinding.decisionStateSha256, baseDigest);
const sideOrderVariant = rootReceiptFactory({
  ...baseSpec, mode: '5v5', sideOrder: ['enemy', 'ally']
});
assert.notEqual(sideOrderVariant.decisionBinding.decisionStateSha256, baseDigest);
const cycleVariant = rootReceiptFactory({
  ...baseSpec, mode: '5v5', initialCycleEligibleActorIds: ids.slice(0, 9)
});
assert.notEqual(cycleVariant.decisionBinding.decisionStateSha256, baseDigest);

// A changed inventory manifest creates a fresh root digest and does not inherit
// the previous actor skill set.
const extendedWarriorManifest = manifestFactory({
  actorId: 'ally-1', className: 'Warrior', side: 'ally', mode: '5v5',
  ...identity, seed: baseSpec.seed,
  skillNames: ['Slash', 'Ironclad Strike'],
  assumption: 'Tier 1 inventory sensitivity canary'
});
const changedManifestReceipt = rootReceiptFactory({
  ...baseSpec, mode: '5v5',
  offlineActorLoadoutManifests: [
    extendedWarriorManifest,
    ...baseSpec.offlineActorLoadoutManifests.slice(1)
  ]
});
assert.notEqual(changedManifestReceipt.decisionBinding.decisionStateSha256, baseDigest);

// Raw private/future fields are bound only through the root fingerprint and
// do not appear in the returned root receipt or the selector/value features.
const rootZero = rootSpecs[0];
const receiptZero = rootReceipts[0];
const rawActorId = rootZero.actorId;
assert.equal(JSON.stringify(receiptZero).includes(secretValues[0]), false);
assert.equal(JSON.stringify(receiptZero).includes(secretValues[1]), false);
const canaryActions = receiptZero.legalActions.map(action => ({
  ...structuredClone(action),
  backendActionId: secretValues[2],
  privateActionPayload: secretValues[2],
  futureActionField: secretValues[1],
  skill: { ...structuredClone(action.skill), privateSkillMetadata: secretValues[1] }
}));
const canaryScheduler = {
  ...structuredClone(receiptZero.scheduler.state),
  serverQueue: secretValues[3],
  futureSchedulerField: secretValues[1]
};
const selectorInput = api.strategicObservation.buildActorObservableSelectorInput({
  roster: rootZero.roster, actorId: rawActorId,
  legalActions: canaryActions, perspectiveSide: 'ally', ply: 6,
  schedulerState: canaryScheduler
});
const selectorJson = JSON.stringify(selectorInput);
for (const secret of secretValues) assert.equal(selectorJson.includes(secret), false);
assert.equal(selectorInput.observation.units[0].ref, 'self:1');
assert.equal(selectorInput.observation.units[1].ref, 'self:2');
assert.equal(selectorInput.observation.turn.scheduler.currentActorRef, 'self:1');
assert.equal(selectorInput.candidates.every(candidate => !Object.hasOwn(candidate, 'backendActionId')), true);

const valueObservation = api.strategicValueObservation.buildPublicStateValueObservation(
  rootZero.roster, 'ally',
  {
    turnNo: 6, actionIndex: 0, eventOrder: 0, remainingActions: 1,
    phase: 'action_decision', activeActorId: rawActorId,
    scheduledActorIds: receiptZero.scheduler.state.order,
    privateTurnQueue: secretValues[3], futureStateField: secretValues[1]
  },
  {
    complete: true, actorId: rawActorId,
    evidence: 'synthetic public root provider acceptance fixture',
    legalActions: canaryActions,
    actorKnownSkills: [{
      skillName: 'Slash', available: true,
      privateSkillInventoryRecord: secretValues[5], futureSkillField: secretValues[1]
    }],
    hiddenBackendPolicy: secretValues[2]
  },
  {
    complete: true, visibility: 'public',
    evidence: 'synthetic public history fixture',
    asOf: { turnNo: 6, actionIndex: 0, eventOrder: 0 },
    events: [{
      turnNo: 5, actionIndex: 0, eventOrder: 0, type: 'attack',
      actorId: rawActorId, targetId: receiptZero.legalActions[0].targetId,
      skillName: 'Slash', damage: 12,
      privateServerLog: secretValues[4], futureEventField: secretValues[1]
    }],
    privateHistoryCursor: secretValues[4]
  }
);
const valueJson = JSON.stringify(valueObservation);
for (const secret of secretValues) assert.equal(valueJson.includes(secret), false);
const valueFeatures = api.strategicValueFeatures.buildStrategicValueFeatures(valueObservation);
const featureJson = JSON.stringify(valueFeatures);
for (const secret of secretValues) assert.equal(featureJson.includes(secret), false);
assert.equal(Object.keys(valueFeatures).some(key => key.includes('ISSUE5_')), false);

assert.throws(() => api.strategicObservation.projectVeyraDecisionObservation({
  roster: rootZero.roster, actorId: rawActorId, legalActions: canaryActions,
  publicUnitFields: ['class', 'futureModelInput']
}), error => error.code === 'STRATEGIC_OBSERVATION_FIELD_NOT_ALLOWLISTED'
  && error.unsupportedFields.includes('futureModelInput'));
assert.throws(() => api.strategicObservation.projectVeyraDecisionObservation({
  roster: rootZero.roster, actorId: rawActorId, legalActions: canaryActions,
  actorPrivateFields: ['attackCore', 'futurePrivateFormula']
}), error => error.code === 'STRATEGIC_OBSERVATION_FIELD_NOT_ALLOWLISTED'
  && error.unsupportedFields.includes('futurePrivateFormula'));
assert.throws(() => api.strategicObservation.projectVeyraDecisionObservation({
  roster: rootZero.roster, actorId: rawActorId, legalActions: canaryActions,
  publicUnitFields: ['username']
}), error => error.code === 'STRATEGIC_OBSERVATION_FORBIDDEN_FIELD');

console.log('Issue #5 arbitrary-actor root provider acceptance passed: three actor/side/resource fixtures, ten bound synthetic manifests per root, exact R514 Slash siblings, complete scheduler/decision-state binding, missing/duplicate/mismatched manifest rejection, and unknown/private/future feature-boundary canaries; Tier 1 only, no Tier 0 or statistical independence claim');
