'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

// The R501 receipt and Engine use the maintained modular source resolver.
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const Engine = require('../src/core/engine.js');
const { getSkill } = require('../src/core/skill_rules.js');
const { listAegisRecipientSets } = require('../src/actions/aegis_recipient_sets_shared_r448.js');

const AEGIS = 'Aegis Intervention';
const PROTECTOR = 'ally-1';
const RECIPIENT = 'ally-2';
const FOREIGN_PROTECTOR = 'ally-3';
const ENEMY_ONE = 'enemy-1';
const ENEMY_TWO = 'enemy-2';
const INCOMING_ENEMY = 'enemy-3';

const sourceContext = Object.freeze({
  currentClientReceipt: 'docs/evidence/current-client/manual-devtools-2026-12-08.json',
  sourceDisposition: 'generic effects[] shape only; no named Aegis protector/recipient/applier ledger or expiry relation',
  currentEngine: [
    'src/core/engine.js::resolveAttack',
    'src/core/effects.js::advanceAegisProtectionAction',
    'src/core/effects.js::applyAegisProtection',
    'src/core/effects.js::applyAegisInterventionRedirect',
    'src/actions/aegis_recipient_sets_shared_r448.js::listAegisRecipientSets'
  ],
  syntheticRoot: 'R501 rootClusterReceiptFactory / R512 synthetic root cluster / R511 scheduler-bound decision-root receipts',
  candidateReceipt: 'R501 legal sibling for Aegis Intervention targeting enemy-1 and ally-2',
  comparison: 'two action choices, same R501 initial 5v5 root per alternative; Engine resolves both outgoing actions and the common incoming hit',
  existingCoverage: 'tests/independent-sibling-audit-aegis-intervention-r524.cjs covers candidate denominators and fail-closed ledgers, not lifecycle transitions or outcome/ranking sensitivity',
  evidenceAuthority: 'synthetic simulator roots exercise the maintained implementation; they do not prove the unknown live client/server lifecycle'
});

const SCENARIO_ID = 'aegis-intervention-lifecycle-sensitivity-r639';
const INITIAL_CLUSTER = 'aegis-intervention-shared-initial-5v5-root';
const SEED = 63901;
const r501 = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const manifestFactory = r501.actorLoadoutManifestFactory;

function makeRawRoster(variation = 0) {
  const rows = [];
  for (let index = 1; index <= 5; index += 1) {
    const id = 'ally-' + index;
    rows.push({
      id,
      side: 'ally',
      class: 'Paladin',
      position: index + variation,
      alive: true,
      hp: id === RECIPIENT ? 40 : 100 - variation,
      maxHP: 100,
      shield: 0,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: 'Oath',
      resource: id === PROTECTOR ? 0 : 25,
      resourceMax: 100,
      stunTurns: 0,
      attackCore: 80,
      attackEquipment: 0,
      defenseCore: 0,
      defenseEquipment: 0,
      petAttackContribution: 0,
      petDefenseContribution: 0,
      critChance: null,
      retaliationCritChance: null,
      evadeChance: 0,
      aegisProtections: []
    });
  }
  for (let index = 1; index <= 5; index += 1) {
    const id = 'enemy-' + index;
    rows.push({
      id,
      side: 'enemy',
      class: 'Paladin',
      position: index + variation,
      alive: true,
      // Enemy one is deliberately low-HP so the two attack choices have the
      // same capped initial damage; enemy two receives the same continuation
      // action in each branch, isolating the protection lifecycle difference.
      hp: id === ENEMY_ONE ? 20 : id === ENEMY_TWO ? 40 : 100 - variation,
      maxHP: 100,
      shield: 0,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: 'Oath',
      resource: 25,
      resourceMax: 100,
      stunTurns: 0,
      attackCore: 80,
      attackEquipment: 0,
      defenseCore: 0,
      defenseEquipment: 0,
      petAttackContribution: 0,
      petDefenseContribution: 0,
      critChance: null,
      retaliationCritChance: null,
      evadeChance: 0,
      aegisProtections: []
    });
  }
  return rows;
}

function makeRootSpec(seed, variation) {
  const roster = makeRawRoster(variation);
  const offlineActorLoadoutManifests = roster.map(unit => manifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '5v5',
    scenarioId: SCENARIO_ID,
    initialStateCluster: INITIAL_CLUSTER,
    seed,
    skillNames: unit.id === PROTECTOR ? [AEGIS] : ['Judgment Bash'],
    assumption: 'Tier 1 synthetic R639 Aegis lifecycle fixture; actor loadouts are synthetic manifests and are not authenticated game inventory'
  }));
  return {
    seed,
    actorId: PROTECTOR,
    phase: 'action_decision',
    roster,
    sideOrder: ['ally', 'enemy'],
    initialCycleEligibleActorIds: roster.filter(unit => unit.alive === true).map(unit => unit.id),
    offlineActorLoadoutManifests
  };
}

const rootSpecs = [
  makeRootSpec(SEED, 0),
  makeRootSpec(SEED + 1, 1)
];
const rootCluster = r501.rootClusterReceiptFactory({
  scenarioId: SCENARIO_ID,
  initialStateCluster: INITIAL_CLUSTER,
  mode: '5v5',
  rootSpecs
});
const rawRoster = rootSpecs[0].roster;
const rootReceipt = rootCluster.roots[0].receipt;

assert.equal(rootCluster.schema, 'veyra.r512.offline_synthetic_root_cluster_receipt.v1');
assert.equal(rootCluster.summary.rootCount, 2);
assert.equal(rootCluster.summary.distinctSeedCount, 2);
assert.equal(rootCluster.summary.distinctDecisionStateCount, 2);
assert.equal(rootCluster.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(rootCluster.qualificationEligible, false);
assert.equal(rootCluster.rootAdmissionEnabled, false);
assert.equal(rootCluster.tier0Eligible, false);
assert.equal(rootReceipt.schema, 'veyra.r511.offline_scheduler_bound_decision_root_receipt.v1');
assert.equal(rootReceipt.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(rootReceipt.qualificationEligible, false);
assert.equal(rootReceipt.rootAdmissionEnabled, false);
assert.equal(rootReceipt.tier0Eligible, false);
assert.equal(rootReceipt.rootIdentity.scenarioId, SCENARIO_ID);
assert.equal(rootReceipt.rootIdentity.initialStateCluster, INITIAL_CLUSTER);
assert.equal(rootReceipt.rootIdentity.mode, '5v5');
assert.equal(rootReceipt.rootIdentity.actorId, PROTECTOR);
assert.equal(rootReceipt.fullRosterStateSha256, rootReceipt.decisionBinding.decisionStateSha256
  ? rootReceipt.fullRosterStateSha256 : null);

const aegisActions = rootReceipt.legalActions.filter(row => row.skill?.name === AEGIS);
assert.equal(aegisActions.length, 50,
  'R501 receipt must enumerate the exact 5-enemy × 10 one/two-recipient synthetic Aegis sibling set');
const aegisAction = aegisActions.find(row =>
  String(row.targetId) === ENEMY_ONE
  && JSON.stringify(row.riderOutcomes?.aegisProtection?.recipientIds) === JSON.stringify([RECIPIENT]));
assert.ok(aegisAction, 'the R501 receipt must contain the selected enemy/recipient Aegis action');
assert.equal(aegisAction.tokenTransition.cost, 6);
assert.deepEqual(aegisAction.resourceTransition, {
  gain: 25,
  max: 100,
  consumeAtMax: false,
  gainOnlyIfAlive: true
});

const initialRoot = Object.freeze({
  rawRoster: structuredClone(rawRoster),
  receipt: rootReceipt,
  rootClusterReceipt: rootCluster,
  units: rawRoster.map(unit => api.effects.makeCombatant(structuredClone(unit)))
});
const initialRootSnapshot = structuredClone({
  rawRoster: initialRoot.rawRoster,
  receiptSha256: rootReceipt.receiptSha256,
  clusterReceiptSha256: rootCluster.clusterReceiptSha256,
  rootCount: rootCluster.summary.rootCount,
  fullRosterStateSha256: rootReceipt.fullRosterStateSha256
});
const initialRootSerialized = JSON.stringify(initialRootSnapshot);
const initialRootUnitsSerialized = JSON.stringify(initialRoot.units);

// Keep the actual missing client/server lifecycle as an unknown, unscored
// baseline. The linked R501 receipt is explicitly synthetic; its own empty
// ledger arrays do not become observed live "no protection" evidence.
const unknownBaseline = Object.freeze({
  worldId: 'aegis_intervention_unknown_observed_baseline',
  disposition: 'unresolved',
  sourceOwnedLifecycleObservation: null,
  recipientLedgerObservation: null,
  expiryOwnerObservation: null,
  durationObservation: null,
  foreignProtectorPolicyObservation: null,
  actionScores: null,
  ranking: null,
  scoreStatus: 'not_scored_missing_source_owned_lifecycle',
  syntheticRoot: Object.freeze({
    schema: rootReceipt.schema,
    evidenceTier: rootReceipt.evidenceTier,
    receiptSha256: rootReceipt.receiptSha256,
    clusterReceiptSha256: rootCluster.clusterReceiptSha256,
    rootCount: rootCluster.summary.rootCount,
    fullRosterStateSha256: rootReceipt.fullRosterStateSha256,
    rootIdentity: structuredClone(rootReceipt.rootIdentity)
  })
});
assert.equal(unknownBaseline.sourceOwnedLifecycleObservation, null);
assert.equal(unknownBaseline.actionScores, null);
assert.equal(unknownBaseline.ranking, null);

function cloneWorld(worldId) {
  const units = structuredClone(initialRoot.units);
  const byId = new Map(units.map(unit => [String(unit.id), unit]));
  return {
    worldId,
    units,
    byId,
    protector: byId.get(PROTECTOR),
    recipient: byId.get(RECIPIENT),
    foreignProtector: byId.get(FOREIGN_PROTECTOR),
    enemyOne: byId.get(ENEMY_ONE),
    enemyTwo: byId.get(ENEMY_TWO),
    incomingEnemy: byId.get(INCOMING_ENEMY),
    sequence: 0
  };
}

function resolveEngineAction(world, attacker, defender, skillName, options = {}) {
  return Engine.resolveAttack({
    attacker,
    defender,
    skill: getSkill(skillName),
    turnBonus: options.turnBonus ?? 1,
    eventKey: 'r639:' + world.worldId + ':' + world.sequence++ + ':' + attacker.id + ':' + defender.id + ':' + skillName,
    combatants: world.units,
    resourceTransition: options.resourceTransition ?? null,
    riderOutcomes: options.riderOutcomes ?? {}
  });
}

function resolveAegisCast(world) {
  return resolveEngineAction(world, world.protector, world.enemyOne, AEGIS, {
    turnBonus: aegisAction.turnBonus,
    resourceTransition: structuredClone(aegisAction.resourceTransition),
    riderOutcomes: structuredClone(aegisAction.riderOutcomes)
  });
}

function resolveSlash(world, attacker) {
  return resolveEngineAction(world, attacker, world.enemyTwo, 'Slash');
}

function advanceRecipientOwnedActionHypothesis(units, recipientId) {
  const recipient = units.find(unit => String(unit.id) === String(recipientId));
  const expired = [];
  for (const link of recipient.aegisProtections) {
    if (link.actionsRemaining > 0) {
      link.actionsRemaining -= 1;
      if (link.actionsRemaining === 0) {
        expired.push({
          recipientId: String(recipient.id),
          protectorId: String(link.protectorId)
        });
      }
    }
  }
  recipient.aegisProtections = recipient.aegisProtections.filter(link => link.actionsRemaining > 0);
  return expired;
}

function resolveIncomingEngineHit(world) {
  try {
    const result = resolveEngineAction(world, world.incomingEnemy, world.recipient, 'Slash');
    const redirect = result.damage.aegisRedirect;
    return Object.freeze({
      kind: redirect ? 'redirected' : 'unprotected',
      protectorId: redirect ? String(redirect.protectorId) : null,
      recipientResult: redirect ? redirect.recipientResult : result.damage.target,
      protectorResult: redirect ? redirect.protectorResult : null,
      result
    });
  } catch (error) {
    if (error?.code === 'STRATEGY_AEGIS_MULTIPLE_PROTECTORS_UNRESOLVED') {
      return Object.freeze({
        kind: 'unresolved_multiple_active_protectors',
        protectorIds: Array.isArray(error.protectorIds) ? error.protectorIds.map(String).sort() : null,
        errorCode: error.code,
        result: null
      });
    }
    throw error;
  }
}

const RECIPIENT_SURVIVAL_VALUE = 100;
const PROTECTOR_HP_LOSS_WEIGHT = 0.2;
const TOKEN_COST_WEIGHT = 2;

function engineDamage(result) {
  return Number(result?.damage?.target?.dealt || 0);
}

function scoreOutcome(world, enemyDamage, impact, tokenCost) {
  if (impact.result == null) {
    return Object.freeze({
      recipientAlive: null,
      recipientHpAfter: world.recipient.hp,
      protectorId: null,
      protectorHpAfter: null,
      protectorHpLoss: null,
      enemyHpDamage: enemyDamage,
      tokenCost,
      impact: impact.kind,
      score: null
    });
  }

  const protector = impact.protectorId
    ? world.byId.get(String(impact.protectorId)) : null;
  const protectorHpAfter = protector ? protector.hp : null;
  const protectorHpLoss = protector ? 100 - protectorHpAfter : 0;
  return Object.freeze({
    recipientAlive: world.recipient.alive,
    recipientHpAfter: world.recipient.hp,
    // Always report the owner who actually absorbed the protector share. This
    // is intentionally not hard-coded to the candidate caster.
    protectorId: impact.protectorId,
    protectorHpAfter,
    protectorHpLoss,
    enemyHpDamage: enemyDamage,
    tokenCost,
    impact: impact.kind,
    score: (world.recipient.alive ? RECIPIENT_SURVIVAL_VALUE : 0)
      + enemyDamage
      - protectorHpLoss * PROTECTOR_HP_LOSS_WEIGHT
      - tokenCost * TOKEN_COST_WEIGHT
  });
}

function evaluateAttackCandidate({ nextActor, worldId }) {
  const world = cloneWorld(worldId);
  const first = resolveEngineAction(world, world.protector, world.enemyOne, 'Slash');
  const secondActor = nextActor === 'recipient' ? world.recipient : world.protector;
  const second = resolveSlash(world, secondActor);
  const impact = resolveIncomingEngineHit(world);
  return scoreOutcome(world, engineDamage(first) + engineDamage(second), impact, 0);
}

function evaluateProtectionCandidate({ expiryClock, duration, nextActor, worldId }) {
  const world = cloneWorld(worldId);
  const cast = resolveAegisCast(world);
  let durationTransform = 'current_engine_default_single_action';
  if (duration === 2) {
    // Explicit local alternative only: refresh the newly applied same pair to
    // the Sacred-Oath-extended two-action hypothesis before the next action.
    api.effects.applyAegisProtection(world.recipient, world.protector, {
      sacredOathExtended: true
    });
    durationTransform = 'local_hypothesis_refresh_to_two_actions';
  }
  const secondActor = nextActor === 'recipient' ? world.recipient : world.protector;
  const second = resolveSlash(world, secondActor);
  let recipientClockExpired = [];
  if (expiryClock === 'recipient_action' && nextActor === 'recipient') {
    recipientClockExpired = advanceRecipientOwnedActionHypothesis(world.units, world.recipient.id);
  }
  const impact = resolveIncomingEngineHit(world);
  return {
    result: scoreOutcome(world, engineDamage(cast) + engineDamage(second), impact, aegisAction.tokenTransition.cost),
    trace: {
      aegisCastDamage: engineDamage(cast),
      interveningActor: nextActor,
      interveningActionDamage: engineDamage(second),
      expiryClock,
      duration,
      durationTransform,
      recipientClockExpired
    }
  };
}

function rank(actions) {
  return actions.slice().sort((left, right) =>
    right.score - left.score || left.actionId.localeCompare(right.actionId));
}

function compareClockWorld(worldId, expiryClock) {
  const attack = evaluateAttackCandidate({
    nextActor: 'recipient',
    worldId: worldId + '_attack'
  });
  const protection = evaluateProtectionCandidate({
    expiryClock,
    duration: 1,
    nextActor: 'recipient',
    worldId: worldId + '_protect'
  });
  const scores = [
    { actionId: 'attack_enemy', ...attack },
    { actionId: 'protect_recipient', ...protection.result }
  ];
  return Object.freeze({
    worldId,
    hypothesisOnly: true,
    disposition: expiryClock === 'protector_action'
      ? 'simulator_assumption_current_code_baseline' : 'inferred_hypothesis',
    expiryClock,
    interveningActor: 'recipient',
    actionScores: scores,
    trace: { protectRecipient: protection.trace },
    ranking: rank(scores).map(row => row.actionId),
    rootReceiptSha256: rootReceipt.receiptSha256,
    rootClusterReceiptSha256: rootCluster.clusterReceiptSha256,
    rootIdentity: rootReceipt.rootIdentity,
    sourceContext
  });
}

function compareDurationWorld(worldId, duration) {
  const attack = evaluateAttackCandidate({
    nextActor: 'protector',
    worldId: worldId + '_attack'
  });
  const protection = evaluateProtectionCandidate({
    expiryClock: 'protector_action',
    duration,
    nextActor: 'protector',
    worldId: worldId + '_protect'
  });
  const scores = [
    { actionId: 'attack_enemy', ...attack },
    { actionId: 'protect_recipient', ...protection.result }
  ];
  return Object.freeze({
    worldId,
    hypothesisOnly: true,
    disposition: 'inferred_hypothesis',
    expiryClock: 'protector_action',
    interveningActor: 'protector',
    duration,
    actionScores: scores,
    trace: { protectRecipient: protection.trace },
    ranking: rank(scores).map(row => row.actionId),
    rootReceiptSha256: rootReceipt.receiptSha256,
    rootClusterReceiptSha256: rootCluster.clusterReceiptSha256,
    rootIdentity: rootReceipt.rootIdentity,
    sourceContext
  });
}

const clockWorlds = [
  compareClockWorld('implementation_protector_clock', 'protector_action'),
  compareClockWorld('recipient_clock_alternative', 'recipient_action')
];
assert.deepEqual(clockWorlds[0].ranking, ['protect_recipient', 'attack_enemy']);
assert.deepEqual(clockWorlds[1].ranking, ['attack_enemy', 'protect_recipient']);
assert.equal(clockWorlds[0].actionScores[1].recipientAlive, true);
assert.equal(clockWorlds[1].actionScores[1].recipientAlive, false);

const durationWorlds = [
  compareDurationWorld('single_action_duration', 1),
  compareDurationWorld('extended_two_action_duration', 2)
];
assert.deepEqual(durationWorlds[0].ranking, ['attack_enemy', 'protect_recipient']);
assert.deepEqual(durationWorlds[1].ranking, ['protect_recipient', 'attack_enemy']);
assert.equal(durationWorlds[0].actionScores[1].recipientAlive, false);
assert.equal(durationWorlds[1].actionScores[1].recipientAlive, true);

// Build a foreign-protector root from the same R501 initial world. R448 is
// recomputed on each policy clone; the alternative transforms never feed back
// into the observed/synthetic parent root or its R501 receipt.
function makeForeignWorld(worldId) {
  const world = cloneWorld(worldId);
  api.effects.applyAegisProtection(world.recipient, world.foreignProtector, {
    sacredOathExtended: false
  });
  return world;
}

function recipientTargetable(world, actor) {
  return listAegisRecipientSets(world.units, actor)
    .some(recipientSet => recipientSet.includes(world.recipient.id));
}

function cloneWorldFromSnapshot(snapshot, worldId) {
  const units = structuredClone(snapshot.units);
  const byId = new Map(units.map(unit => [String(unit.id), unit]));
  return {
    worldId,
    units,
    byId,
    protector: byId.get(PROTECTOR),
    recipient: byId.get(RECIPIENT),
    foreignProtector: byId.get(FOREIGN_PROTECTOR),
    enemyOne: byId.get(ENEMY_ONE),
    enemyTwo: byId.get(ENEMY_TWO),
    incomingEnemy: byId.get(INCOMING_ENEMY),
    sequence: 0
  };
}

function runForeignAttackCandidate(policySnapshot, worldId) {
  const world = cloneWorldFromSnapshot(policySnapshot, worldId);
  const attack = resolveEngineAction(world, world.protector, world.enemyOne, 'Slash');
  const impact = resolveIncomingEngineHit(world);
  return scoreOutcome(world, engineDamage(attack), impact, 0);
}

function runForeignProtectCandidate(policySnapshot, worldId) {
  const world = cloneWorldFromSnapshot(policySnapshot, worldId);
  const cast = resolveAegisCast(world);
  const impact = resolveIncomingEngineHit(world);
  return scoreOutcome(world, engineDamage(cast), impact, aegisAction.tokenTransition.cost);
}

function runForeignPolicy(policy) {
  const policyWorld = makeForeignWorld('foreign_policy_' + policy);
  const initialTargetableA = recipientTargetable(policyWorld, policyWorld.protector);
  const initialTargetableC = recipientTargetable(policyWorld, policyWorld.foreignProtector);
  const initialLinks = structuredClone(policyWorld.recipient.aegisProtections);
  let sourceDisposition = null;
  if (policy === 'reject') {
    assert.throws(
      () => resolveAegisCast(policyWorld),
      error => error?.code === 'STRATEGY_AEGIS_MULTIPLE_PROTECTORS_UNRESOLVED'
    );
    assert.deepEqual(policyWorld.recipient.aegisProtections, initialLinks,
      'Engine reject path must leave the active foreign protector link unchanged');
    sourceDisposition = 'current_engine_and_effect_helper_reject_active_foreign_protector';
  } else if (policy === 'replace') {
    // Local policy alternative: replace B's active link with the one owned by
    // A before computing post-policy targetability or comparing candidate actions.
    policyWorld.recipient.aegisProtections = [];
    api.effects.validateAegisProtectionState(policyWorld.recipient);
    api.effects.applyAegisProtection(policyWorld.recipient, policyWorld.protector, {
      sacredOathExtended: false
    });
    sourceDisposition = 'local_hypothesis_replaces_foreign_link_with_protector_a';
  } else if (policy === 'coexist') {
    // Local alternative ledger is structurally valid, but both R448 target
    // selection and the Engine incoming-damage path remain unresolved.
    policyWorld.recipient.aegisProtections.push({
      protectorId: String(policyWorld.protector.id),
      actionsRemaining: 1,
      sacredOathExtended: false,
      source: AEGIS
    });
    api.effects.validateAegisProtectionState(policyWorld.recipient);
    sourceDisposition = 'local_hypothesis_appends_distinct_active_protector_link';
  } else {
    throw new TypeError('Unknown foreign-protector policy');
  }

  const protectorATargetable = recipientTargetable(policyWorld, policyWorld.protector);
  const protectorCTargetable = recipientTargetable(policyWorld, policyWorld.foreignProtector);
  // Both candidates clone the same post-policy state. This preserves
  // comparability while Engine.resolveAttack supplies the true owner-action
  // finalizer and incoming damage redirect for each branch.
  const actionScores = policy === 'coexist' ? null : [{
    actionId: 'attack_enemy',
    ...runForeignAttackCandidate(policyWorld, 'foreign_policy_' + policy + '_attack')
  }];
  if (policy === 'replace' && protectorATargetable) {
    actionScores.push({
      actionId: 'protect_recipient',
      ...runForeignProtectCandidate(policyWorld, 'foreign_policy_replace_protect')
    });
  }

  const coexistIncoming = policy === 'coexist'
    ? resolveIncomingEngineHit(cloneWorldFromSnapshot(policyWorld, 'foreign_policy_coexist_incoming')) : null;
  const ranked = actionScores ? rank(actionScores) : null;
  return Object.freeze({
    worldId: 'foreign_protector_' + policy,
    hypothesisOnly: true,
    disposition: policy === 'reject' ? 'simulator_assumption_current_code_baseline' : 'inferred_hypothesis',
    sourceDisposition,
    initialTargetableA,
    initialTargetableC,
    postPolicyTargetableA: protectorATargetable,
    postPolicyTargetableC: protectorCTargetable,
    recipientLinks: policyWorld.recipient.aegisProtections.map(link => ({
      protectorId: link.protectorId,
      actionsRemaining: link.actionsRemaining
    })),
    availableActionIds: policy === 'coexist' ? ['attack_enemy'] : actionScores.map(row => row.actionId),
    actionScores,
    ranking: ranked ? ranked.map(row => row.actionId) : null,
    scoreStatus: policy === 'coexist'
      ? 'not_scored_ambiguous_redirect_owner_and_no_r448_recipient'
      : 'scored_local_comparator',
    unresolvedIncomingImpact: coexistIncoming?.kind || null,
    sourceDisposition,
    rootReceiptSha256: rootReceipt.receiptSha256,
    rootClusterReceiptSha256: rootCluster.clusterReceiptSha256,
    rootIdentity: rootReceipt.rootIdentity,
    sourceContext
  });
}

const foreignWorlds = [
  runForeignPolicy('reject'),
  runForeignPolicy('replace'),
  runForeignPolicy('coexist')
];
const foreignByPolicy = Object.fromEntries(foreignWorlds.map(world => [
  world.worldId.slice('foreign_protector_'.length), world
]));
assert.equal(foreignByPolicy.reject.initialTargetableA, false);
assert.equal(foreignByPolicy.reject.initialTargetableC, true);
assert.deepEqual(foreignByPolicy.reject.ranking, ['attack_enemy']);
assert.equal(foreignByPolicy.reject.actionScores[0].impact, 'redirected');
assert.equal(foreignByPolicy.reject.actionScores[0].protectorId, FOREIGN_PROTECTOR);
assert.equal(foreignByPolicy.replace.initialTargetableA, false);
assert.equal(foreignByPolicy.replace.postPolicyTargetableA, true);
assert.equal(foreignByPolicy.replace.postPolicyTargetableC, false);
assert.deepEqual(foreignByPolicy.replace.ranking, ['protect_recipient', 'attack_enemy']);
assert.equal(foreignByPolicy.replace.actionScores[1].impact, 'redirected');
assert.equal(foreignByPolicy.replace.actionScores[1].protectorId, PROTECTOR);
assert.equal(foreignByPolicy.coexist.postPolicyTargetableA, false);
assert.equal(foreignByPolicy.coexist.postPolicyTargetableC, false);
assert.equal(foreignByPolicy.coexist.actionScores, null);
assert.equal(foreignByPolicy.coexist.ranking, null);
assert.equal(foreignByPolicy.coexist.unresolvedIncomingImpact, 'unresolved_multiple_active_protectors');
assert.equal(foreignByPolicy.coexist.scoreStatus, 'not_scored_ambiguous_redirect_owner_and_no_r448_recipient');

// Root and source unknownness remain immutable after every world/Engine path.
assert.equal(JSON.stringify({
  rawRoster: initialRoot.rawRoster,
  receiptSha256: rootReceipt.receiptSha256,
  clusterReceiptSha256: rootCluster.clusterReceiptSha256,
  rootCount: rootCluster.summary.rootCount,
  fullRosterStateSha256: rootReceipt.fullRosterStateSha256
}), initialRootSerialized,
'R501 source roster, decision receipt and R512 root-cluster identity remain unchanged');
assert.equal(JSON.stringify(initialRoot.units), initialRootUnitsSerialized,
'parent Engine combatants remain unchanged; every world acts only on its own clone');
assert.equal(unknownBaseline.sourceOwnedLifecycleObservation, null);
assert.equal(unknownBaseline.recipientLedgerObservation, null);
assert.equal(unknownBaseline.expiryOwnerObservation, null);
assert.equal(unknownBaseline.durationObservation, null);
assert.equal(unknownBaseline.foreignProtectorPolicyObservation, null);
assert.equal(unknownBaseline.actionScores, null);
assert.equal(unknownBaseline.ranking, null);

for (const world of [...clockWorlds, ...durationWorlds, ...foreignWorlds]) {
  assert.equal(world.hypothesisOnly, true);
  assert.equal(world.probability, undefined,
    'scenario counts are never converted into hypothesis probabilities');
  assert.equal(world.liveEligible, undefined);
  assert.equal(world.trainingEligible, undefined);
  assert.equal(world.rootReceiptSha256, rootReceipt.receiptSha256);
  assert.equal(world.rootClusterReceiptSha256, rootCluster.clusterReceiptSha256);
}

const report = {
  schema: 'veyra.aegis_intervention.lifecycle_hypothesis_sensitivity.v2',
  scenarioId: SCENARIO_ID,
  baseline: unknownBaseline,
  r501RootClusterReceipt: {
    schema: rootCluster.schema,
    evidenceTier: rootCluster.evidenceTier,
    qualificationEligible: rootCluster.qualificationEligible,
    summary: rootCluster.summary,
    clusterReceiptSha256: rootCluster.clusterReceiptSha256
  },
  r501RootReceipt: {
    schema: rootReceipt.schema,
    evidenceTier: rootReceipt.evidenceTier,
    qualificationEligible: rootReceipt.qualificationEligible,
    rootIdentity: rootReceipt.rootIdentity,
    receiptSha256: rootReceipt.receiptSha256,
    clusterReceiptSha256: rootCluster.clusterReceiptSha256,
    fullRosterStateSha256: rootReceipt.fullRosterStateSha256,
    legalAegisCandidates: aegisActions.length,
    selectedCandidate: {
      targetId: aegisAction.targetId,
      recipientIds: aegisAction.riderOutcomes.aegisProtection.recipientIds,
      tokenCost: aegisAction.tokenTransition.cost,
      resourceTransition: aegisAction.resourceTransition
    }
  },
  expiryClockWorlds: clockWorlds,
  durationWorlds,
  foreignProtectorWorlds: foreignWorlds,
  comparator: 'illustrative direct-action comparator: 100 for recipient survival + Engine-reported enemy HP damage - 0.2 × actual redirect protector HP loss - 2 × R501 token cost; not calibrated',
  invariant: 'all worlds independently clone the same R501 5v5 initial root; unknown source lifecycle baseline and parent roster/receipt remain unchanged',
  qualification: 'hypothesis_only_not_eligible_for_live_candidates_R509_training_WPR_or_qualification',
  probabilities: null,
  sourceContext,
  unmodeledAlternatives: [
    'source-owned game-client protector/recipient/applier identity and event sequence',
    'whether the Sacred Oath duration extension is applied in this exact client/server context',
    'foreign-protector replacement/coexistence priority and client target-selection behavior',
    'dead-protector/Revive cleanup and reactivation semantics',
    'multiple Aegis casts, multi-hit/area damage, shield/pierce and simultaneous lethal allocation'
  ]
};

console.log('Aegis Intervention lifecycle hypothesis sensitivity passed:');
console.log(JSON.stringify(report, null, 2));
