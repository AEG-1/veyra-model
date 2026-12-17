'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

// The R501 receipt and Engine use the maintained modular source resolver.
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const Engine = require('../src/core/engine.js');
const DeterministicForecast = require('../src/strategy/deterministic_forecast.js');
const SourceEffects = global.__require('src/core/effects.js');
const NativeTransition = global.__require('src/core/native_transition.js');
const { RandomStream } = global.__require('src/core/random_triggers.js');
const { getSkill } = require('../src/core/skill_rules.js');
const { listAegisRecipientSets } = require('../src/actions/aegis_recipient_sets_shared.js');
const PolicyRuntime = require('../src/strategy/policy_runtime.js');
const LiveHypothesis = require('../src/strategy/live_hypothesis_decision.js');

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
    'src/actions/aegis_recipient_sets_shared.js::listAegisRecipientSets'
  ],
  syntheticRoot: 'R501 rootClusterReceiptFactory / R512 synthetic root cluster / R511 scheduler-bound decision-root receipts',
  candidateReceipt: 'R501 legal sibling for Aegis Intervention targeting enemy-1 and ally-2',
  comparison: 'two action choices, same R501 initial 5v5 root per alternative; Engine resolves both outgoing actions and the common incoming hit',
  existingCoverage: 'R524 covers candidate denominators and fail-closed recipient ledgers; this R639 harness now covers lifecycle clocks, foreign protectors, direct redirect transactions and dead-protector/Revive alternative worlds',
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
      slotVacant: false,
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
      petDefenseRaw: 0, // Explicit synthetic no-pet-defense input for strict Native combat validation.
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
      slotVacant: false,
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
      petDefenseRaw: 0, // Explicit synthetic no-pet-defense input for strict Native combat validation.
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
  units: rawRoster.map(unit => SourceEffects.makeCombatant(structuredClone(unit)))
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
  protectorDeathReviveObservation: null,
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

function rebrandHypothesisWorld(world, detachedUnits) {
  world.units = SourceEffects.cloneAegisEngineOwnedCombatants(detachedUnits);
  world.byId = new Map(world.units.map(unit => [String(unit.id), unit]));
  world.protector = world.byId.get(PROTECTOR);
  world.recipient = world.byId.get(RECIPIENT);
  world.foreignProtector = world.byId.get(FOREIGN_PROTECTOR);
  world.enemyOne = world.byId.get(ENEMY_ONE);
  world.enemyTwo = world.byId.get(ENEMY_TWO);
  world.incomingEnemy = world.byId.get(INCOMING_ENEMY);
  return world;
}

function replaceWorldLedgerHypothesis(world, recipientId, links) {
  const detached = world.units.map(unit => structuredClone(unit));
  const recipient = detached.find(unit => String(unit.id) === String(recipientId));
  if (!recipient) throw new Error('Ledger hypothesis requires a named recipient');
  recipient.aegisProtections = links.map(link => ({ ...link }));
  return rebrandHypothesisWorld(world, detached);
}

function cloneWorld(worldId) {
  const units = SourceEffects.cloneAegisEngineOwnedCombatants(initialRoot.units);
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
    riderOutcomes: options.riderOutcomes ?? {},
    aegisOverkillPolicy: options.aegisOverkillPolicy ?? null
  });
}

function resolveAegisCast(world) {
  return resolveEngineAction(world, world.protector, world.enemyOne, AEGIS, {
    turnBonus: aegisAction.turnBonus,
    resourceTransition: structuredClone(aegisAction.resourceTransition),
    riderOutcomes: structuredClone(aegisAction.riderOutcomes)
  });
}

{
  // structuredClone normalizes property descriptors. The old Engine preview
  // therefore accepted this later read-only destination, wrote the first
  // recipient, then failed while writing the second after the exchange.
  const world = cloneWorld('aegis-readonly-later-recipient-preflight');
  const firstRecipient = world.byId.get('ally-4');
  const laterRecipient = world.byId.get('ally-5');
  const originalLaterLedger = laterRecipient.aegisProtections;
  Object.defineProperty(laterRecipient, 'aegisProtections', {
    value: originalLaterLedger, enumerable: true, configurable: false, writable: false
  });
  const before = structuredClone(world.units);
  assert.throws(
    () => resolveEngineAction(world, world.protector, world.enemyOne, AEGIS, {
      turnBonus: aegisAction.turnBonus,
      resourceTransition: structuredClone(aegisAction.resourceTransition),
      riderOutcomes: { aegisProtection: { recipientIds: [firstRecipient.id, laterRecipient.id] } }
    }),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
      && error.recipientId === String(laterRecipient.id),
    'the original later recipient write destination must be preflighted before the exchange'
  );
  assert.deepEqual(world.units, before,
    'a rejected later recipient must leave the first recipient, protector and target unchanged');
  assert.deepEqual(firstRecipient.aegisProtections, [],
    'the first recipient must not retain a partial protection grant');
  assert.deepEqual(laterRecipient.aegisProtections, []);
  assert.equal(Object.getOwnPropertyDescriptor(laterRecipient, 'aegisProtections').writable, false);
}

{
  // Aegis commit participants must be Engine-owned non-Proxy combatants.
  // A later Proxy cannot enter the staged batch and execute a reflection
  // callback after an earlier recipient has passed commit validation.
  const world = cloneWorld('aegis-batch-commit-rejects-proxy-participant');
  const firstRecipient = world.byId.get('ally-4');
  const laterTarget = world.byId.get('ally-5');
  const beforeFirst = structuredClone(firstRecipient.aegisProtections);
  const beforeLater = structuredClone(laterTarget.aegisProtections);
  let laterDescriptorTrapCalls = 0;
  const laterProxy = new Proxy(laterTarget, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'aegisProtections') {
        laterDescriptorTrapCalls += 1;
        firstRecipient.aegisProtections = [{
          protectorId: 'concurrent-owner',
          actionsRemaining: 2,
          sacredOathExtended: false,
          source: AEGIS
        }];
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(() => SourceEffects.prepareAegisProtectionBatch(
    [firstRecipient, laterProxy], world.protector, { sacredOathExtended: false }
  ), error => error?.code === 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED',
  'a Proxy recipient cannot participate in an Aegis multi-recipient transaction');
  assert.equal(laterDescriptorTrapCalls, 0,
    'the untrusted later Proxy is rejected before its ledger descriptor callback can execute');
  assert.deepEqual(firstRecipient.aegisProtections, beforeFirst,
    'rejecting the later Proxy leaves the earlier recipient ledger untouched');
  assert.deepEqual(laterTarget.aegisProtections, beforeLater,
    'rejecting the later Proxy leaves its target ledger untouched');

  const getterWorld = cloneWorld('aegis-batch-commit-rejects-accessor-participant');
  const accessorRecipient = getterWorld.byId.get('ally-5');
  let identityGetterCalls = 0;
  Object.defineProperty(accessorRecipient, 'id', {
    configurable: true,
    enumerable: true,
    get() {
      identityGetterCalls += 1;
      return 'aegis-accessor-recipient';
    }
  });
  assert.throws(() => SourceEffects.prepareAegisProtectionBatch(
    [getterWorld.byId.get('ally-4'), accessorRecipient],
    getterWorld.protector,
    { sacredOathExtended: false }
  ), error => error?.code === 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED',
  'a later accessor-bearing object must not enter the Aegis transaction');
  assert.equal(identityGetterCalls, 0,
    'participant admission uses own descriptors and never invokes identity accessors');
}

{
  // A prepared batch may be held while other event work runs. If a later
  // recipient's destination changes before commit, revalidate every member
  // before writing the first recipient.
  const world = cloneWorld('aegis-stale-later-recipient-destination');
  const firstRecipient = world.byId.get('ally-4');
  const laterRecipient = world.byId.get('ally-5');
  const before = structuredClone(world.units);
  const batch = SourceEffects.prepareAegisProtectionBatch(
    [firstRecipient, laterRecipient],
    world.protector,
    { sacredOathExtended: false }
  );
  Object.defineProperty(laterRecipient, 'aegisProtections', {
    value: [], enumerable: true, configurable: false, writable: false
  });
  assert.throws(() => batch.commit(),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID'
      && error.recipientId === String(laterRecipient.id),
    'the whole recipient batch must revalidate a later write destination before commit');
  assert.deepEqual(world.units, before,
    'a stale later destination must not permit the first recipient to receive a partial grant');
  assert.deepEqual(firstRecipient.aegisProtections, []);
  assert.deepEqual(laterRecipient.aegisProtections, []);
}

{
  // Aegis activation preflights before the exchange, but the protector's own
  // action clock advances its previous link before the new grant is committed.
  // Reprepare from this expected post-clock state rather than treating it as an
  // unrelated stale write or restoring an expired/inactive ledger entry.
  const world = cloneWorld('aegis-preflight-reprepare-after-protector-clock');
  SourceEffects.applyAegisProtection(world.recipient, world.protector, {
    sacredOathExtended: false
  });
  const initialBatch = SourceEffects.prepareAegisProtectionBatch(
    [world.recipient], world.protector, { sacredOathExtended: false }
  );
  assert.equal(world.recipient.aegisProtections[0].actionsRemaining, 1);
  SourceEffects.advanceAegisProtectionAction(world.units, world.protector.id);
  assert.deepEqual(world.recipient.aegisProtections, [],
    'the protector-owned prior link is consumed before the replacement cast grants its new duration');
  const rebased = initialBatch.reprepare();
  assert.deepEqual(rebased.commit().map(row => row.actionsRemaining), [1]);
  assert.deepEqual(world.recipient.aegisProtections, [{
    protectorId: String(world.protector.id),
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: AEGIS
  }], 'the source action clock must not be bypassed or reset from a stale preflight snapshot');
}


function resolveSlash(world, attacker) {
  return resolveEngineAction(world, attacker, world.enemyTwo, 'Slash');
}

// The ordinary Engine API retains the source-unknown overkill rejection.
// Only an explicit hypothesis scenario can select one of the bounded
// simulator allocation alternatives.
{
  function engineRedirectWorld({ recipientHp = 1, protectorHp = 200, recipientMaxHP = 100,
    recipientPoisoned = false, attackerClass = 'Paladin' } = {}) {
    const attacker = SourceEffects.makeCombatant({
      id: 'overkill-engine-attacker', side: 'enemy', class: attackerClass,
      hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, chaosMarks: 0, petDefenseRaw: 0, attackCore: 10,
      attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
      petAttackContribution: 0, petDefenseContribution: 0,
      critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
      retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100
    });
    const recipient = SourceEffects.makeCombatant({
      id: 'overkill-engine-recipient', side: 'ally', class: 'Paladin',
      hp: recipientHp, maxHP: recipientMaxHP, shield: 0, chaosMarks: 0, petDefenseRaw: 0,
      attackCore: 0, attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
      petAttackContribution: 0, petDefenseContribution: 0,
      critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
      retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100,
      ...(recipientPoisoned ? { poisoned: true } : {})
    });
    const protector = SourceEffects.makeCombatant({
      id: 'overkill-engine-protector', side: 'ally', class: 'Paladin',
      hp: protectorHp, maxHP: protectorHp, shield: 0, chaosMarks: 0, petDefenseRaw: 0,
      attackCore: 0, attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
      petAttackContribution: 0, petDefenseContribution: 0,
      critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
      retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100
    });
    SourceEffects.applyAegisProtection(recipient, protector, { sacredOathExtended: false });
    return { attacker, recipient, protector, units: [attacker, recipient, protector] };
  }
  const actionFor = (world, skillName = 'Slash', policy = null) => Engine.resolveAttack({
    attacker: world.attacker,
    defender: world.recipient,
    skill: getSkill(skillName),
    turnBonus: 1,
    eventKey: 'aegis-overkill-engine:' + skillName,
    combatants: world.units,
    riderOutcomes: {},
    aegisOverkillPolicy: policy
  });

  const defaultWorld = engineRedirectWorld();
  const defaultBefore = structuredClone(defaultWorld.units);
  assert.throws(() => actionFor(defaultWorld), error =>
    error?.code === 'STRATEGY_AEGIS_REDIRECT_OVERKILL_UNRESOLVED',
  'a normal Engine attack must keep overkill fail-closed');
  assert.deepEqual(defaultWorld.units, defaultBefore,
    'the default overkill rejection occurs before any Engine participant is mutated');

  const capWorld = engineRedirectWorld();
  const cappedAttack = actionFor(capWorld, 'Slash', 'cap_at_each_participant_hp');
  assert.equal(cappedAttack.damage.aegisRedirect.overkillPolicy, 'cap_at_each_participant_hp');
  assert.ok(cappedAttack.damage.aegisRedirect.wastedDamage > 0,
    'the cap policy reports damage that neither participant can absorb');

  const spillWorld = engineRedirectWorld();
  const spilledAttack = actionFor(spillWorld, 'Slash', 'redistribute_overflow_to_other_participant');
  assert.equal(spilledAttack.damage.aegisRedirect.overkillPolicy, 'redistribute_overflow_to_other_participant');
  assert.equal(spilledAttack.damage.aegisRedirect.reconciled, true);

  const finalWishWorld = engineRedirectWorld({
    recipientHp: 50000, protectorHp: 10000, recipientMaxHP: 1000000, recipientPoisoned: true, attackerClass: 'Assassin'
  });
  assert.throws(() => actionFor(finalWishWorld, 'Final Wish'), error =>
    error?.code === 'STRATEGY_FINAL_WISH_AEGIS_OVERKILL_UNRESOLVED',
  'Final Wish post-hit Aegis overkill remains fail-closed without a hypothesis policy');
  const finalWishCapWorld = engineRedirectWorld({
    recipientHp: 50000, protectorHp: 10000, recipientMaxHP: 1000000, recipientPoisoned: true, attackerClass: 'Assassin'
  });
  const finalWishCap = actionFor(finalWishCapWorld, 'Final Wish', 'cap_at_each_participant_hp');
  const finalWishBurst = finalWishCap.riderEvents.find(row => row.source === 'Final Wish');
  assert.ok(finalWishBurst?.aegisRedirect, 'Final Wish carries its post-hit Aegis allocation result');
  assert.equal(finalWishBurst.aegisRedirect.overkillPolicy, 'cap_at_each_participant_hp');
  assert.ok(finalWishBurst.aegisRedirect.wastedDamage > 0);

  const finalWishSpillWorld = engineRedirectWorld({
    recipientHp: 50000, protectorHp: 10000, recipientMaxHP: 1000000, recipientPoisoned: true, attackerClass: 'Assassin'
  });
  const finalWishSpill = actionFor(finalWishSpillWorld, 'Final Wish', 'redistribute_overflow_to_other_participant');
  const finalWishSpillBurst = finalWishSpill.riderEvents.find(row => row.source === 'Final Wish');
  assert.equal(finalWishSpillBurst?.aegisRedirect?.overkillPolicy,
    'redistribute_overflow_to_other_participant');
  assert.equal(finalWishSpillBurst?.aegisRedirect?.reconciled, true);

  // The actual mechanics hypothesis chooser is the only caller that carries
  // the Engine assumption into deterministic attack scoring. The same legal
  // candidate fails under normal policy-free scoring and succeeds in a
  // hypothesis-only scenario with the typed simulator assumption.
  const policyWorld = engineRedirectWorld();
  const policyAction = {
    actionId: 'same-current-candidate',
    actorId: policyWorld.attacker.id,
    targetId: policyWorld.recipient.id,
    skill: getSkill('Slash'),
    turnBonus: 1,
    kind: 'atk'
  };
  const policyInput = {
    state: { combatants: policyWorld.units },
    actorId: policyWorld.attacker.id,
    legalActions: [policyAction],
    luckSamples: 0
  };
  assert.throws(() => PolicyRuntime.chooseMechanicsMove(policyInput),
    error => error?.code === 'STRATEGY_AEGIS_REDIRECT_OVERKILL_UNRESOLVED',
    'normal mechanics scoring does not silently select an overkill policy');
  const policyHypothesisSet = LiveHypothesis.buildLiveHypothesisSet({
    matchId: 63901,
    turnNo: 1,
    actorId: policyWorld.attacker.id,
    baselineState: policyWorld.units,
    sourceCursor: {
      sinceLogId: 40,
      lastLogId: 41,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'aegis-redirect-overkill-allocation',
      rationale: 'Synthetic-only comparison of two possible overkill allocations.',
      evidenceRefs: ['live-response:7001:log:41'],
      options: [
        {
          id: 'cap_each_participant_at_available_hp',
          assumption: 'Synthetic only: cap excess damage at each participant HP.',
          evidenceClass: 'simulator_assumption',
          patches: [],
          engineAssumptions: { aegisOverkillPolicy: 'cap_at_each_participant_hp' }
        },
        {
          id: 'redistribute_overflow_to_other_participant',
          assumption: 'Synthetic only: transfer excess share to the other participant.',
          evidenceClass: 'simulator_assumption',
          patches: [],
          engineAssumptions: { aegisOverkillPolicy: 'redistribute_overflow_to_other_participant' }
        }
      ]
    }]
  });
  let policyScenario = null;
  LiveHypothesis.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: policyHypothesisSet,
    actorId: policyWorld.attacker.id,
    legalActions: [policyAction],
    scoreScenario({ scenario, legalActions: candidates }) {
      if (scenario.hypothesisTrace[0].optionId === 'cap_each_participant_at_available_hp') {
        policyScenario = scenario;
      }
      return { rankedActions: candidates.map(action => ({ action, decisionScore: 1 })) };
    }
  });
  assert.ok(policyScenario,
    'the maintained live scorer issues the exact scenario object used by the Engine policy consumer');
  const policyScored = PolicyRuntime.chooseMechanicsMove({
    ...policyInput, hypothesisScenario: policyScenario
  });
  assert.equal(policyScored.rankedActions.length, 1,
    'hypothesis scoring still returns the complete supplied legal candidate set');
  assert.strictEqual(policyScored.chosenAction, policyAction,
    'scenario-only policy changes resolution, not the caller-owned candidate identity');
  const policyReplyAction = {
    actionId: 'aegis-policy-reply',
    actorId: policyWorld.protector.id,
    targetId: policyWorld.attacker.id,
    skill: getSkill('Slash'),
    turnBonus: 1,
    kind: 'atk'
  };
  const replyPolicyScored = PolicyRuntime.chooseMechanicsMove({
    ...policyInput,
    hypothesisScenario: policyScenario,
    replyActorIds: [policyWorld.protector.id],
    legalActionsProvider: (_roster, actorId) => [{ ...policyReplyAction, actorId }]
  });
  assert.equal(replyPolicyScored.rankedActions.length, 1,
    'reply search receives the same trusted Aegis allocation policy as root scoring');

  const scheduledPolicyScored = PolicyRuntime.chooseMechanicsMove({
    ...policyInput,
    hypothesisScenario: policyScenario,
    maxPlies: 2,
    turnProvider: () => ({
      actorId: policyWorld.protector.id,
      legalActions: [policyReplyAction]
    }),
    advanceState: roster => ({ afterState: roster, events: [] })
  });
  assert.equal(scheduledPolicyScored.rankedActions.length, 1,
    'scheduled search receives the same trusted Aegis allocation policy as root scoring');

  assert.throws(() => PolicyRuntime.chooseMechanicsMove({
    ...policyInput,
    hypothesisScenario: {
      ...policyScenario,
      hypothesisOnly: false
    }
  }), /exact scenario issued by the maintained live hypothesis scorer/);
}




{
  // The maintained Native transition owns a detached committed roster, not
  // the Engine's separately branded preview graph. An existing one-action
  // Aegis link must retain its private capability through this adapter so the
  // protector's ordinary Slash consumes the actual returned afterState clock.
  const world = cloneWorld('native-aegis-protector-attack-expiry');
  SourceEffects.applyAegisProtection(world.recipient, world.protector, {
    sacredOathExtended: false
  });
  // Native transitions require explicit raw combat-stat channels. The shared
  // synthetic root predates this Native boundary and omits petDefenseRaw;
  // supply its known synthetic zero here rather than weakening validation.
  world.protector.petDefenseRaw = 0;
  assert.equal(world.recipient.aegisProtections[0].actionsRemaining, 1);
  const before = structuredClone(world.units);
  const transition = NativeTransition.createNativeActionTransition();
  const result = transition(world.units, {
    actorId: world.protector.id,
    targetId: world.enemyTwo.id,
    skill: getSkill('Slash'),
    turnBonus: 1,
    resourceTransition: null,
    tokenTransition: {
      cost: 0, gain: 0, max: 100,
      costPhase: 'before_action', gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    },
    procConfig: [],
    procCatalogComplete: true,
    riderOutcomes: {}
  }, {
    rng: new RandomStream(63908),
    eventKey: 'native-aegis-protector-attack-expiry'
  });
  const afterRecipient = result.afterState.find(unit => unit.id === RECIPIENT);
  assert.deepEqual(afterRecipient.aegisProtections, [],
    'the committed Native attack must expire the one-action Aegis link on its actual afterState');
  assert.deepEqual(world.units, before,
    'the Native Aegis lifecycle bridge mutates only its detached committed snapshot');
}

// Blood Frenzy consumes only the event-time active/inactive Poison status
// validated by resolveAttack(); its heal multiplier does not consume a duration
// counter. Exercise boolean-only status without manufacturing a DOT clock.
function resolveBloodFrenzyPoisonVariant(worldId, poisoned) {
  const world = cloneWorld(worldId);
  world.recipient.hp = 100;
  // Blood Frenzy's captured retaliation is derived from the recipient's
  // defense channels; the shared synthetic R639 root has zero defense, so give
  // only this local test participant a positive captured-input fixture.
  world.recipient.defenseCore = 100;
  world.recipient.poisoned = poisoned;
  delete world.recipient.poisonTurns;
  world.recipient.miracleThreadHealCut = 0;
  SourceEffects.applyAegisProtection(world.recipient, world.protector, {
    sacredOathExtended: false
  });
  const result = resolveEngineAction(world, world.incomingEnemy, world.recipient, 'Slash', {
    riderOutcomes: { bloodFrenzyRetaliation: { rate: 0.5 } }
  });
  const event = result.riderEvents.find(row => row.effect === 'blood_frenzy_retaliation_heal');
  assert.ok(event, 'Blood Frenzy emits its recipient-addressed retaliation heal');
  assert.ok(event.retaliationDamageDealt > 0,
    'the sensitivity fixture must exercise positive post-shield retaliation damage');
  assert.ok(event.baseHealRoundedBeforePoison > 0,
    'positive retaliation must reach the Blood Frenzy heal formula');
  assert.equal(event.poisonMultiplier, poisoned ? 0.5 : 1);
  assert.equal(event.poisonedBeforeExchange, poisoned);
  assert.equal(event.calculatedHeal, Math.round(event.baseHealRoundedBeforePoison * (poisoned ? 0.5 : 1)));
  assert.equal(Object.hasOwn(world.recipient, 'poisonTurns'), false,
    'event-time boolean status does not synthesize a Poison duration');
  assert.equal(world.recipient.poisoned, poisoned);
  return event;
}

const bloodFrenzyPoisoned = resolveBloodFrenzyPoisonVariant('blood-frenzy-boolean-poisoned', true);
const bloodFrenzyUnpoisoned = resolveBloodFrenzyPoisonVariant('blood-frenzy-boolean-unpoisoned', false);
assert.equal(bloodFrenzyPoisoned.poisonMultiplier, 0.5);
assert.equal(bloodFrenzyUnpoisoned.poisonMultiplier, 1);

// Missing both supported representations remains fail-closed, and an active
// Miracle Thread heal cut remains an unresolved same-exchange overlap.
for (const overlap of ['missing_poison', 'malformed_poison', 'conflicting_poison', 'miracle_thread']) {
  const world = cloneWorld('blood-frenzy-' + overlap);
  world.recipient.hp = 100;
  world.recipient.miracleThreadHealCut = overlap === 'miracle_thread' ? 1 : 0;
  if (overlap === 'miracle_thread') {
    world.recipient.poisoned = true;
    delete world.recipient.poisonTurns;
  } else if (overlap === 'malformed_poison') {
    world.recipient.poisoned = 'true';
    delete world.recipient.poisonTurns;
  } else if (overlap === 'conflicting_poison') {
    world.recipient.poisonTurns = 2;
    world.recipient.poisoned = false;
  } else {
    delete world.recipient.poisonTurns;
    delete world.recipient.poisoned;
  }
  SourceEffects.applyAegisProtection(world.recipient, world.protector, {
    sacredOathExtended: false
  });
  const before = structuredClone(world.units);
  const expectedCode = overlap === 'malformed_poison'
    ? 'STRATEGY_POISON_STATUS_STATE_INVALID'
    : overlap === 'conflicting_poison'
      ? 'STRATEGY_POISON_STATUS_STATE_CONFLICT'
      : 'STRATEGY_BLOOD_FRENZY_HEAL_MODIFIER_OVERLAP_UNRESOLVED';
  assert.throws(() => resolveEngineAction(world, world.incomingEnemy, world.recipient, 'Slash', {
    riderOutcomes: { bloodFrenzyRetaliation: { rate: 0.5 } }
  }), error => error.code === expectedCode);
  assert.deepEqual(world.units, before, 'rejected Blood Frenzy overlap is mutation-free');
}

function advanceRecipientOwnedActionHypothesis(world, recipientId) {
  const recipient = world.byId.get(String(recipientId));
  if (!recipient) throw new Error('Recipient-owned clock hypothesis requires a named recipient');
  const expired = [];
  const nextLinks = [];
  for (const link of recipient.aegisProtections) {
    const next = { ...link };
    if (next.actionsRemaining > 0) {
      next.actionsRemaining -= 1;
      if (next.actionsRemaining === 0) {
        expired.push({
          recipientId: String(recipient.id),
          protectorId: String(next.protectorId)
        });
      }
    }
    if (next.actionsRemaining > 0) nextLinks.push(next);
  }
  replaceWorldLedgerHypothesis(world, recipientId, nextLinks);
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
    SourceEffects.applyAegisProtection(world.recipient, world.protector, {
      sacredOathExtended: true
    });
    durationTransform = 'local_hypothesis_refresh_to_two_actions';
  }
  const secondActor = nextActor === 'recipient' ? world.recipient : world.protector;
  const second = resolveSlash(world, secondActor);
  let recipientClockExpired = [];
  if (expiryClock === 'recipient_action' && nextActor === 'recipient') {
    recipientClockExpired = advanceRecipientOwnedActionHypothesis(world, world.recipient.id);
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
  SourceEffects.applyAegisProtection(world.recipient, world.foreignProtector, {
    sacredOathExtended: false
  });
  return world;
}

function recipientTargetable(world, actor) {
  return listAegisRecipientSets(world.units, actor)
    .some(recipientSet => recipientSet.includes(world.recipient.id));
}

function cloneWorldFromSnapshot(snapshot, worldId) {
  const units = SourceEffects.cloneAegisEngineOwnedCombatants(snapshot.units);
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
    replaceWorldLedgerHypothesis(policyWorld, policyWorld.recipient.id, []);
    SourceEffects.validateAegisProtectionState(policyWorld.recipient);
    SourceEffects.applyAegisProtection(policyWorld.recipient, policyWorld.protector, {
      sacredOathExtended: false
    });
    sourceDisposition = 'local_hypothesis_replaces_foreign_link_with_protector_a';
  } else if (policy === 'coexist') {
    // Local alternative ledger is structurally valid, but both R448 target
    // selection and the Engine incoming-damage path remain unresolved.
    replaceWorldLedgerHypothesis(policyWorld, policyWorld.recipient.id, [
      ...policyWorld.recipient.aegisProtections.map(link => ({ ...link })),
      {
        protectorId: String(policyWorld.protector.id),
        actionsRemaining: 1,
        sacredOathExtended: false,
        source: AEGIS
      }
    ]);
    SourceEffects.validateAegisProtectionState(policyWorld.recipient);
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

// Directly exercise the maintained damage-share transaction. These are
// implementation-contract fixtures, not additional observations of the live
// client's hidden shield/pierce or overkill policy.
function makeRedirectPair({ recipientHp = 40, protectorHp = 40, recipientShield = 2, protectorShield = 3 } = {}) {
  return {
    recipient: SourceEffects.makeCombatant({
      id: 'redirect-recipient', side: 'ally', maxHP: 100,
      hp: recipientHp, shield: recipientShield, resource: 0, resourceMax: 100
    }),
    protector: SourceEffects.makeCombatant({
      id: 'redirect-protector', side: 'ally', maxHP: 100,
      hp: protectorHp, shield: protectorShield, resource: 0, resourceMax: 100
    })
  };
}

const nonPiercingPair = makeRedirectPair();
const nonPiercingRedirect = SourceEffects.applyAegisInterventionRedirect(
  nonPiercingPair.recipient, nonPiercingPair.protector, 11
);
assert.equal(nonPiercingRedirect.splitPolicy, 'recipient_floor_protector_remainder');
assert.equal(nonPiercingRedirect.recipientShare, 5,
  'odd incoming damage assigns floor(input / 2) to the protected recipient');
assert.equal(nonPiercingRedirect.protectorShare, 6,
  'the protector receives the odd remainder');
assert.equal(nonPiercingRedirect.recipientShieldBlocked, 2);
assert.equal(nonPiercingRedirect.protectorShieldBlocked, 3);
assert.equal(nonPiercingRedirect.blockedTotal, 5);
assert.equal(nonPiercingRedirect.dealtTotal, 6);
assert.equal(nonPiercingRedirect.blockedTotal + nonPiercingRedirect.dealtTotal, 11);
assert.equal(nonPiercingPair.recipient.hp, 37);
assert.equal(nonPiercingPair.protector.hp, 37);
assert.equal(nonPiercingRedirect.reconciled, true);

const piercingPair = makeRedirectPair();
const piercingRedirect = SourceEffects.applyAegisInterventionRedirect(
  piercingPair.recipient, piercingPair.protector, 11,
  { ignoreRecipientShield: true }
);
assert.equal(piercingRedirect.recipientShare, 5);
assert.equal(piercingRedirect.protectorShare, 6);
assert.equal(piercingRedirect.recipientShieldBlocked, 0,
  'pierce bypasses the recipient shield share only');
assert.equal(piercingRedirect.protectorShieldBlocked, 3,
  'pierce does not bypass the protector shield share');
assert.equal(piercingPair.recipient.shield, 2,
  'the bypassed recipient shield remains intact');
assert.equal(piercingPair.protector.shield, 0);
assert.equal(piercingRedirect.blockedTotal, 3);
assert.equal(piercingRedirect.dealtTotal, 8);
assert.equal(piercingRedirect.blockedTotal + piercingRedirect.dealtTotal, 11);

function assertAegisOverkillFailsAtomically(pair, label) {
  const before = structuredClone(pair);
  assert.throws(
    () => SourceEffects.applyAegisInterventionRedirect(pair.recipient, pair.protector, 11),
    error => error?.code === 'STRATEGY_AEGIS_REDIRECT_OVERKILL_UNRESOLVED',
    label + ': the current helper refuses an overkill share'
  );
  assert.deepEqual(pair, before, label + ': both participants remain unchanged after rejected preflight');
}
assertAegisOverkillFailsAtomically(
  makeRedirectPair({ recipientHp: 4, protectorHp: 100, recipientShield: 0, protectorShield: 0 }),
  'recipient-side overkill'
);
assertAegisOverkillFailsAtomically(
  makeRedirectPair({ recipientHp: 100, protectorHp: 5, recipientShield: 0, protectorShield: 0 }),
  'protector-side overkill'
);

// Hypothesis-only policy alternatives keep the default transaction fail-closed.
// Cap preserves the split and discards excess; redistribution transfers only
// the excess to the other participant. Neither policy is a claim about the
// live client's unknown simultaneous-lethal rule.
{
  const cappedPair = makeRedirectPair({
    recipientHp: 4, protectorHp: 100, recipientShield: 0, protectorShield: 0
  });
  const capped = SourceEffects.applyAegisInterventionRedirect(
    cappedPair.recipient, cappedPair.protector, 11,
    { overkillPolicy: 'cap_at_each_participant_hp' }
  );
  assert.equal(capped.recipientShare, 5);
  assert.equal(capped.protectorShare, 6);
  assert.equal(capped.recipientOverflow, 1);
  assert.equal(capped.protectorOverflow, 0);
  assert.equal(capped.reallocatedToProtector, 0);
  assert.equal(capped.recipientResult.dealt, 4);
  assert.equal(capped.protectorResult.dealt, 6);
  assert.equal(capped.wastedDamage, 1);
  assert.equal(capped.blockedTotal + capped.dealtTotal + capped.wastedDamage, 11);
  assert.equal(cappedPair.recipient.alive, false);
  assert.equal(cappedPair.protector.hp, 94);

  const redistributedPair = makeRedirectPair({
    recipientHp: 4, protectorHp: 100, recipientShield: 0, protectorShield: 0
  });
  const redistributed = SourceEffects.applyAegisInterventionRedirect(
    redistributedPair.recipient, redistributedPair.protector, 11,
    { overkillPolicy: 'redistribute_overflow_to_other_participant' }
  );
  assert.equal(redistributed.recipientOverflow, 1);
  assert.equal(redistributed.protectorOverflow, 0);
  assert.equal(redistributed.reallocatedToProtector, 1);
  assert.equal(redistributed.recipientResult.dealt, 4);
  assert.equal(redistributed.protectorResult.dealt, 7);
  assert.equal(redistributed.wastedDamage, 0);
  assert.equal(redistributed.blockedTotal + redistributed.dealtTotal + redistributed.wastedDamage, 11);
  assert.equal(redistributedPair.recipient.alive, false);
  assert.equal(redistributedPair.protector.hp, 93);

  const shieldCapacityPair = makeRedirectPair({
    recipientHp: 4, protectorHp: 2, recipientShield: 0, protectorShield: 8
  });
  const shieldCapacity = SourceEffects.applyAegisInterventionRedirect(
    shieldCapacityPair.recipient, shieldCapacityPair.protector, 11,
    { overkillPolicy: 'redistribute_overflow_to_other_participant' }
  );
  assert.equal(shieldCapacity.recipientOverflow, 1);
  assert.equal(shieldCapacity.reallocatedToProtector, 1,
    'overflow transfers into remaining protector shield capacity before HP');
  assert.equal(shieldCapacity.protectorResult.blocked, 7);
  assert.equal(shieldCapacity.protectorResult.dealt, 0);
  assert.equal(shieldCapacityPair.protector.shield, 1);
  assert.equal(shieldCapacity.wastedDamage, 0);
  assert.equal(shieldCapacity.blockedTotal + shieldCapacity.dealtTotal, 11);

  const reciprocalPair = makeRedirectPair({
    recipientHp: 100, protectorHp: 5, recipientShield: 0, protectorShield: 0
  });
  const reciprocal = SourceEffects.applyAegisInterventionRedirect(
    reciprocalPair.recipient, reciprocalPair.protector, 11,
    { overkillPolicy: 'redistribute_overflow_to_other_participant' }
  );
  assert.equal(reciprocal.protectorOverflow, 1);
  assert.equal(reciprocal.reallocatedToRecipient, 1);
  assert.equal(reciprocal.recipientResult.dealt, 6);
  assert.equal(reciprocal.protectorResult.dealt, 5);
  assert.equal(reciprocal.wastedDamage, 0);
  assert.equal(reciprocalPair.recipient.hp, 94);
  assert.equal(reciprocalPair.protector.alive, false);

  const simultaneousPair = makeRedirectPair({
    recipientHp: 1, protectorHp: 1, recipientShield: 0, protectorShield: 0
  });
  const simultaneous = SourceEffects.applyAegisInterventionRedirect(
    simultaneousPair.recipient, simultaneousPair.protector, 11,
    { overkillPolicy: 'cap_at_each_participant_hp' }
  );
  assert.equal(simultaneous.recipientResult.dealt, 1);
  assert.equal(simultaneous.protectorResult.dealt, 1);
  assert.equal(simultaneous.wastedDamage, 9);
  assert.equal(simultaneous.reconciled, true);
  assert.equal(simultaneousPair.recipient.alive, false);
  assert.equal(simultaneousPair.protector.alive, false);

  const bothOverCapPair = makeRedirectPair({
    recipientHp: 1, protectorHp: 1, recipientShield: 0, protectorShield: 0
  });
  const bothOverCap = SourceEffects.applyAegisInterventionRedirect(
    bothOverCapPair.recipient, bothOverCapPair.protector, 11,
    { overkillPolicy: 'redistribute_overflow_to_other_participant' }
  );
  assert.equal(bothOverCap.reallocatedToRecipient, 0,
    'an already-over-cap recipient has no remaining capacity to receive protector overflow');
  assert.equal(bothOverCap.reallocatedToProtector, 0,
    'an already-over-cap protector has no remaining capacity to receive recipient overflow');
  assert.equal(bothOverCap.recipientResult.dealt, 1);
  assert.equal(bothOverCap.protectorResult.dealt, 1);
  assert.equal(bothOverCap.wastedDamage, 9);
}

{
  const invalidPair = makeRedirectPair();
  assert.throws(() => SourceEffects.applyAegisInterventionRedirect(
    invalidPair.recipient, invalidPair.protector, 11,
    { overkillPolicy: 'prefer-protector-death' }
  ), error => error?.code === 'STRATEGY_AEGIS_REDIRECT_OVERKILL_POLICY_INVALID');
}

let overkillAccessorReads = 0;
const malformedOverkillOptions = {};
Object.defineProperty(malformedOverkillOptions, 'overkillPolicy', {
  enumerable: true,
  get() { overkillAccessorReads += 1; return 'cap_at_each_participant_hp'; }
});
const malformedOverkillPair = makeRedirectPair();
const malformedOverkillBefore = structuredClone(malformedOverkillPair);
assert.throws(() => SourceEffects.applyAegisInterventionRedirect(
  malformedOverkillPair.recipient, malformedOverkillPair.protector, 11, malformedOverkillOptions
), error => error?.code === 'STRATEGY_AEGIS_REDIRECT_OVERKILL_POLICY_INVALID');
assert.equal(overkillAccessorReads, 0);
assert.deepEqual(malformedOverkillPair, malformedOverkillBefore);

let pierceAccessorReads = 0;
const malformedPierceOptions = {};
Object.defineProperty(malformedPierceOptions, 'ignoreRecipientShield', {
  enumerable: true,
  get() {
    pierceAccessorReads += 1;
    return true;
  }
});
const malformedPiercePair = makeRedirectPair();
const malformedPierceBefore = structuredClone(malformedPiercePair);
assert.throws(
  () => SourceEffects.applyAegisInterventionRedirect(
    malformedPiercePair.recipient, malformedPiercePair.protector, 11, malformedPierceOptions
  ),
  error => error?.code === 'STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
  'an accessor cannot supply the recipient-pierce flag'
);
assert.equal(pierceAccessorReads, 0);
assert.deepEqual(malformedPiercePair, malformedPierceBefore,
  'malformed pierce metadata is rejected before either participant changes');

// Caller-owned options are inspected through descriptors only. In
// particular, Proxy [[Get]] and [[HasProperty]] traps must not participate in
// Aegis overkill/pierce validation or source selection.
{
  let getTrapCalls = 0;
  let hasTrapCalls = 0;
  const pair = makeRedirectPair();
  const proxyOptions = new Proxy({
    source: 'proxy-descriptor-test',
    ignoreRecipientShield: false,
    overkillPolicy: 'cap_at_each_participant_hp'
  }, {
    get() {
      getTrapCalls += 1;
      throw new Error('Aegis option [[Get]] must not execute');
    },
    has() {
      hasTrapCalls += 1;
      throw new Error('Aegis option [[HasProperty]] must not execute');
    }
  });
  const result = SourceEffects.applyAegisInterventionRedirect(
    pair.recipient, pair.protector, 11, proxyOptions
  );
  assert.equal(result.overkillPolicy, 'cap_at_each_participant_hp');
  assert.equal(getTrapCalls, 0, 'Aegis option validation must not invoke Proxy [[Get]]');
  assert.equal(hasTrapCalls, 0, 'Aegis option validation must not invoke Proxy [[HasProperty]]');
}

function assertAegisOptionsRejectedWithoutMutation(pair, options, expectedCode, label) {
  const before = structuredClone(pair);
  assert.throws(
    () => SourceEffects.applyAegisInterventionRedirect(pair.recipient, pair.protector, 11, options),
    error => error?.code === expectedCode,
    label + ': invalid or uninspectable options must fail closed'
  );
  assert.deepEqual(pair, before, label + ': both participants remain unchanged');
}

// Inherited accessors are detected by prototype descriptors without running
// their getter. Cover both policy and shield-bypass option paths.
{
  let getterCalls = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'overkillPolicy', {
    configurable: true,
    get() {
      getterCalls += 1;
      return 'cap_at_each_participant_hp';
    }
  });
  const pair = makeRedirectPair();
  assertAegisOptionsRejectedWithoutMutation(
    pair, Object.create(prototype),
    'STRATEGY_AEGIS_REDIRECT_OVERKILL_POLICY_INVALID',
    'inherited overkill policy accessor'
  );
  assert.equal(getterCalls, 0, 'inherited overkill policy getter must not execute');
}
{
  let getterCalls = 0;
  const prototype = {};
  Object.defineProperty(prototype, 'ignoreRecipientShield', {
    configurable: true,
    get() {
      getterCalls += 1;
      return true;
    }
  });
  const pair = makeRedirectPair();
  assertAegisOptionsRejectedWithoutMutation(
    pair, Object.create(prototype),
    'STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
    'inherited recipient-pierce accessor'
  );
  assert.equal(getterCalls, 0, 'inherited recipient-pierce getter must not execute');
}

// Array.isArray throws for a revoked Proxy. Normalize that early reflection
// failure to the same fixed typed options error before either participant is
// inspected or mutated.
{
  const pair = makeRedirectPair();
  const revocable = Proxy.revocable({}, {});
  revocable.revoke();
  assertAegisOptionsRejectedWithoutMutation(
    pair, revocable.proxy,
    'STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
    'revoked options Proxy'
  );
}

// Own-property and inherited-descriptor reflection failures are normalized to
// typed preflight errors rather than escaping after either participant moves.
{
  const pair = makeRedirectPair();
  const ownDescriptorFailure = new Proxy({}, {
    getOwnPropertyDescriptor(_target, property) {
      if (property === 'ignoreRecipientShield') throw new Error('own descriptor trap failed');
      return undefined;
    }
  });
  assertAegisOptionsRejectedWithoutMutation(
    pair, ownDescriptorFailure,
    'STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
    'own option descriptor reflection failure'
  );
}
{
  const pair = makeRedirectPair();
  const hostilePrototype = new Proxy({}, {
    getOwnPropertyDescriptor() {
      throw new Error('inherited descriptor trap failed');
    }
  });
  const options = new Proxy({}, {
    getPrototypeOf() { return hostilePrototype; }
  });
  assertAegisOptionsRejectedWithoutMutation(
    pair, options,
    'STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
    'inherited option descriptor reflection failure'
  );
}
{
  const pair = makeRedirectPair();
  const options = new Proxy({}, {
    getPrototypeOf() { throw new Error('option prototype reflection failed'); }
  });
  assertAegisOptionsRejectedWithoutMutation(
    pair, options,
    'STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
    'option prototype reflection failure'
  );
}

// Hostile prototype cycles and proxies that synthesize a fresh prototype at
// every level are bounded and rejected before the redirect transaction.
{
  const pair = makeRedirectPair();
  let options;
  options = new Proxy({}, {
    getPrototypeOf() { return options; }
  });
  assertAegisOptionsRejectedWithoutMutation(
    pair, options,
    'STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
    'self-referential option prototype'
  );
}
{
  const pair = makeRedirectPair();
  let prototypeReads = 0;
  function freshPrototype() {
    return new Proxy({}, {
      getPrototypeOf() {
        prototypeReads += 1;
        return freshPrototype();
      }
    });
  }
  const options = new Proxy({}, {
    getPrototypeOf() {
      prototypeReads += 1;
      return freshPrototype();
    }
  });
  assertAegisOptionsRejectedWithoutMutation(
    pair, options,
    'STRATEGY_AEGIS_REDIRECT_PIERCE_FLAG_INVALID',
    'fresh synthesized option prototype chain'
  );
  assert.ok(prototypeReads > 1 && prototypeReads <= 65,
    'fresh prototype synthesis must stop at the 64-level inspection bound');
}

const redirectTransactionContract = Object.freeze({
  disposition: 'maintained_engine_implementation_contract_only',
  oddInput: 11,
  splitPolicy: nonPiercingRedirect.splitPolicy,
  nonPiercing: {
    recipientShare: nonPiercingRedirect.recipientShare,
    protectorShare: nonPiercingRedirect.protectorShare,
    recipientShieldBlocked: nonPiercingRedirect.recipientShieldBlocked,
    protectorShieldBlocked: nonPiercingRedirect.protectorShieldBlocked,
    blockedTotal: nonPiercingRedirect.blockedTotal,
    dealtTotal: nonPiercingRedirect.dealtTotal,
    conserved: nonPiercingRedirect.reconciled
  },
  piercing: {
    recipientShare: piercingRedirect.recipientShare,
    protectorShare: piercingRedirect.protectorShare,
    recipientShieldBlocked: piercingRedirect.recipientShieldBlocked,
    protectorShieldBlocked: piercingRedirect.protectorShieldBlocked,
    blockedTotal: piercingRedirect.blockedTotal,
    dealtTotal: piercingRedirect.dealtTotal,
    conserved: piercingRedirect.reconciled
  },
  overkill: {
    recipientShareRejectedAtomically: true,
    protectorShareRejectedAtomically: true,
    code: 'STRATEGY_AEGIS_REDIRECT_OVERKILL_UNRESOLVED'
  },
  malformedPierceAccessorRejectedWithoutGetterExecution: true,
  sourceBoundary: 'helper contract tests the maintained split/shield transaction; it does not authenticate hidden client skill flags or server-side damage semantics'
});

// Death and Revive are deliberately compared as separate local worlds. The
// accepted GET-only receipt has no protector/applier lifecycle field or event
// chronology, so neither post-death policy is promoted to an observed rule.
function evaluateDeadProtectorReviveWorld(policy) {
  const world = cloneWorld('dead_protector_revive_' + policy);
  world.incomingEnemy.attackCore = 24;
  const applied = SourceEffects.applyAegisProtection(world.recipient, world.protector, {
    sacredOathExtended: false
  });
  assert.equal(applied.actionsRemaining, 1);
  SourceEffects.applyDamage(world.protector, world.protector.hp, {
    source: 'R639 synthetic defeat', tag: 'protector_defeat'
  });
  assert.equal(world.protector.alive, false);
  assert.equal(world.protector.hp, 0);
  const linkAtDefeat = structuredClone(world.recipient.aegisProtections);
  assert.equal(linkAtDefeat.length, 1);
  if (policy === 'cleanup_on_defeat') {
    // Local alternative only: a hypothetical source-owned death cleanup removes
    // the link before the next incoming action.
    replaceWorldLedgerHypothesis(world, world.recipient.id, []);
  } else if (policy !== 'retain_through_defeat') {
    throw new TypeError('Unknown dead-protector policy');
  }

  const deadProtectorHit = resolveEngineAction(
    world, world.incomingEnemy, world.recipient, 'Slash'
  );
  assert.equal(deadProtectorHit.damage.aegisRedirect, null,
    'a defeated protector does not intercept the recipient share');
  const deadProtectorUncertainty = deadProtectorHit.lifecycleUncertainty || [];
  if (policy === 'retain_through_defeat') {
    assert.ok(deadProtectorUncertainty.includes(
      'aegis_dead_protector_link_lifecycle_unresolved:' + world.protector.id
    ));
  } else {
    assert.deepEqual(deadProtectorUncertainty, [],
      'the local cleanup alternative has no remaining link for the Engine to classify');
  }

  const reviveResult = SourceEffects.reviveUnit(world.protector, {
    hpRate: 0.50,
    shieldRate: 0
  });
  assert.equal(reviveResult.revived, true);
  assert.equal(world.protector.alive, true);
  assert.equal(world.protector.hp, 50);
  const hpImmediatelyAfterRevive = world.protector.hp;
  const linkAfterRevive = structuredClone(world.recipient.aegisProtections);
  const revivedProtectorHit = resolveEngineAction(
    world, world.incomingEnemy, world.recipient, 'Slash'
  );
  const redirect = revivedProtectorHit.damage.aegisRedirect;
  return Object.freeze({
    worldId: 'dead_protector_revive_' + policy,
    hypothesisOnly: true,
    disposition: policy === 'retain_through_defeat'
      ? 'simulator_current_path_retains_and_reactivates_link_after_revive'
      : 'inferred_hypothesis_cleanup_removes_link_on_defeat',
    policy,
    protectorDefeat: {
      hpAfter: 0,
      aliveAfter: false,
      linkWasPresent: linkAtDefeat.length === 1,
      incomingHitRedirected: false,
      recipientDamage: deadProtectorHit.damage.target.dealt,
      lifecycleUncertainty: deadProtectorUncertainty
    },
    revive: {
      revived: reviveResult.revived,
      hpAfter: hpImmediatelyAfterRevive,
      linkCountAfterRevive: linkAfterRevive.length
    },
    nextIncomingHit: {
      redirected: Boolean(redirect),
      protectorId: redirect ? String(redirect.protectorId) : null,
      recipientDealt: revivedProtectorHit.damage.target.dealt,
      protectorDealt: redirect ? redirect.protectorResult.dealt : null,
      protectorHpAfter: world.protector.hp
    },
    scoreStatus: 'not_scored_unknown_live_lifecycle',
    actionScores: null,
    ranking: null,
    rootReceiptSha256: rootReceipt.receiptSha256,
    rootClusterReceiptSha256: rootCluster.clusterReceiptSha256,
    rootIdentity: rootReceipt.rootIdentity,
    sourceContext
  });
}

const deadProtectorReviveWorlds = [
  evaluateDeadProtectorReviveWorld('retain_through_defeat'),
  evaluateDeadProtectorReviveWorld('cleanup_on_defeat')
];
const deadProtectorByPolicy = Object.fromEntries(deadProtectorReviveWorlds.map(world => [
  world.policy, world
]));
assert.equal(deadProtectorByPolicy.retain_through_defeat.protectorDefeat.incomingHitRedirected, false);
assert.ok(deadProtectorByPolicy.retain_through_defeat.protectorDefeat.lifecycleUncertainty.length > 0);
assert.equal(deadProtectorByPolicy.retain_through_defeat.revive.linkCountAfterRevive, 1);
assert.equal(deadProtectorByPolicy.retain_through_defeat.nextIncomingHit.redirected, true);
assert.equal(deadProtectorByPolicy.retain_through_defeat.nextIncomingHit.protectorId, PROTECTOR);
assert.equal(deadProtectorByPolicy.cleanup_on_defeat.revive.linkCountAfterRevive, 0);
assert.equal(deadProtectorByPolicy.cleanup_on_defeat.nextIncomingHit.redirected, false);
assert.equal(deadProtectorByPolicy.cleanup_on_defeat.actionScores, null);
assert.equal(deadProtectorByPolicy.retain_through_defeat.actionScores, null);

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

for (const world of [...clockWorlds, ...durationWorlds, ...foreignWorlds, ...deadProtectorReviveWorlds]) {
  assert.equal(world.hypothesisOnly, true);
  assert.equal(world.probability, undefined,
    'scenario counts are never converted into hypothesis probabilities');
  assert.equal(world.liveEligible, undefined);
  assert.equal(world.trainingEligible, undefined);
  assert.equal(world.rootReceiptSha256, rootReceipt.receiptSha256);
  assert.equal(world.rootClusterReceiptSha256, rootCluster.clusterReceiptSha256);
}

const report = {
  schema: 'veyra.aegis_intervention.lifecycle_hypothesis_sensitivity.v3',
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
  redirectTransactionContract,
  deadProtectorReviveWorlds,
  comparator: 'illustrative direct-action comparator: 100 for recipient survival + Engine-reported enemy HP damage - 0.2 × actual redirect protector HP loss - 2 × R501 token cost; not calibrated',
  invariant: 'all worlds independently clone the same R501 5v5 initial root; unknown source lifecycle baseline and parent roster/receipt remain unchanged',
  qualification: 'hypothesis_only_not_eligible_for_live_candidates_R509_training_WPR_or_qualification',
  probabilities: null,
  sourceContext,
  unmodeledAlternatives: [
    'source-owned game-client protector/recipient/applier identity and event sequence',
    'whether the Sacred Oath duration extension is applied in this exact client/server context',
    'foreign-protector replacement/coexistence priority and client target-selection behavior',
    'source-owned current-client dead-protector/Revive cleanup and reactivation semantics (the local alternatives above do not resolve this)',
    'multiple Aegis casts and multi-hit/area action ordering',
    'simultaneous lethal allocation beyond the current helper’s explicit atomic overkill rejection'
  ]
};

// The maintained Aegis ledger boundary consumes only own data properties.
// Accessor/inherited values must fail before any getter can run or any state
// transition can mutate a recipient.
function aegisBoundaryCombatant(overrides = {}) {
  return {
    id: 'aegis-boundary-recipient',
    side: 'ally',
    maxHP: 100,
    hp: 100,
    resource: 0,
    resourceMax: 100,
    aegisProtections: [{
      protectorId: 'aegis-boundary-protector',
      actionsRemaining: 1,
      sacredOathExtended: false,
      source: AEGIS
    }],
    ...overrides
  };
}

{
  let ledgerGetterCalls = 0;
  const accessorRecipient = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-accessor-recipient'
  }));
  const accessorRecipientKeysBefore = Object.keys(accessorRecipient).sort();
  Object.defineProperty(accessorRecipient, 'aegisProtections', {
    enumerable: true,
    configurable: true,
    get() { ledgerGetterCalls += 1; return []; }
  });
  const accessorDescriptorBefore = Object.getOwnPropertyDescriptor(
    accessorRecipient, 'aegisProtections'
  );
  assert.throws(() => SourceEffects.validateAegisProtectionState(accessorRecipient),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID');
  assert.throws(() => SourceEffects.advanceAegisProtectionAction(
    [accessorRecipient], 'aegis-boundary-protector'
  ), error => error?.code === 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED');
  assert.equal(ledgerGetterCalls, 0,
    'direct validation and owner-action advancement must not invoke a ledger getter');
  assert.deepEqual(Object.keys(accessorRecipient).sort(), accessorRecipientKeysBefore,
    'rejected accessor descriptor remains present but does not change the combatant property set');
  assert.deepEqual(Object.getOwnPropertyDescriptor(
    accessorRecipient, 'aegisProtections'
  ), accessorDescriptorBefore,
  'the original accessor descriptor remains unchanged');
}

{
  const inheritedRecipient = Object.create({ aegisProtections: [] });
  inheritedRecipient.id = 'aegis-inherited-recipient';
  assert.throws(() => SourceEffects.validateAegisProtectionState(inheritedRecipient),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID',
    'inherited recipient ledgers are not accepted as source-owned state');
}

// A caller Proxy must not be able to hide an inherited source value while
// the Engine constructor upgrades its ledger into a privately branded
// snapshot. The source metadata is part of the lifecycle receipt: require an
// own field for external ledgers and allow genuine omission only after the
// Engine-owned identity boundary has already been crossed.
{
  let hasCalls = 0;
  const inheritedSource = Object.assign(
    Object.create({ source: AEGIS }),
    {
      protectorId: 'aegis-boundary-protector',
      actionsRemaining: 1,
      sacredOathExtended: false
    }
  );
  const hiddenSource = new Proxy(inheritedSource, {
    has(target, key) {
      if (key === 'source') {
        hasCalls += 1;
        return false;
      }
      return Reflect.has(target, key);
    }
  });
  const input = aegisBoundaryCombatant({
    id: 'aegis-hidden-inherited-source',
    aegisProtections: [hiddenSource]
  });
  assert.throws(() => SourceEffects.makeCombatant(input),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID',
    'a Proxy has trap must not hide inherited Aegis source metadata during Engine construction');
  assert.equal(hasCalls, 0,
    'Aegis source knownness must be decided without invoking the caller Proxy has trap');

  assert.throws(() => SourceEffects.validateAegisProtectionState({
    id: 'aegis-hidden-inherited-source-direct',
    aegisProtections: [hiddenSource]
  }), error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID',
  'direct validation must also reject a caller-owned ledger with untrusted source absence');
  assert.equal(hasCalls, 0,
    'direct validation must not consult the caller Proxy has trap either');
}

// External ledgers must distinguish omitted source from an explicit null.
// Omission cannot be upgraded into a privately trusted snapshot; null is a
// deliberate own-data assertion that the source is unknown.
{
  const missingSourceLink = {
    protectorId: 'aegis-boundary-protector',
    actionsRemaining: 1,
    sacredOathExtended: false
  };
  const missingSourceRecipient = {
    id: 'aegis-missing-source-recipient',
    aegisProtections: [missingSourceLink]
  };
  assert.throws(() => SourceEffects.validateAegisProtectionState(missingSourceRecipient),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID',
    'an external Aegis link cannot omit its own source disposition');
  assert.throws(() => SourceEffects.makeCombatant(missingSourceRecipient),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID',
    'Engine construction cannot brand an external Aegis link with an omitted source');

  const explicitNullRecipient = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-explicit-null-source-recipient',
    aegisProtections: [{
      protectorId: 'aegis-boundary-protector',
      actionsRemaining: 1,
      sacredOathExtended: false,
      source: null
    }]
  }));
  assert.doesNotThrow(() => SourceEffects.validateAegisProtectionState(explicitNullRecipient),
    'explicit own null remains a valid unknown-source disposition');
  const copiedSourceDescriptor = Object.getOwnPropertyDescriptor(
    explicitNullRecipient.aegisProtections[0], 'source'
  );
  assert.ok(copiedSourceDescriptor && Object.prototype.hasOwnProperty.call(copiedSourceDescriptor, 'value'));
  assert.equal(copiedSourceDescriptor.value, null,
    'Engine-owned snapshot preserves explicit null instead of collapsing it to absence');
}

for (const field of ['protectorId', 'actionsRemaining', 'sacredOathExtended']) {
  let getterCalls = 0;
  const link = {
    protectorId: 'aegis-boundary-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: AEGIS
  };
  Object.defineProperty(link, field, {
    enumerable: true,
    configurable: true,
    get() { getterCalls += 1; return field === 'protectorId'
      ? 'aegis-boundary-protector' : field === 'actionsRemaining' ? 1 : false; }
  });
  const recipient = { id: 'aegis-link-accessor-recipient', aegisProtections: [link] };
  assert.throws(() => SourceEffects.validateAegisProtectionState(recipient),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID');
  assert.throws(() => SourceEffects.makeCombatant(aegisBoundaryCombatant({
    aegisProtections: [link]
  })), error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID');
  assert.equal(getterCalls, 0,
    'link field ' + field + ' must be rejected using its descriptor without invoking the getter');
}

{
  const inheritedLink = Object.create({ protectorId: 'aegis-boundary-protector' });
  inheritedLink.actionsRemaining = 1;
  inheritedLink.sacredOathExtended = false;
  assert.throws(() => SourceEffects.validateAegisProtectionState({
    id: 'aegis-inherited-link-recipient',
    aegisProtections: [inheritedLink]
  }), error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID',
  'inherited protector identity is not a source-owned Aegis link');
}

{
  let slotGetterCalls = 0;
  const links = [];
  Object.defineProperty(links, '0', {
    enumerable: true,
    configurable: true,
    get() { slotGetterCalls += 1; return {
      protectorId: 'aegis-boundary-protector',
      actionsRemaining: 1,
      sacredOathExtended: false
    }; }
  });
  links.length = 1;
  assert.throws(() => SourceEffects.validateAegisProtectionState({
    id: 'aegis-accessor-slot-recipient',
    aegisProtections: links
  }), error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID');
  assert.equal(slotGetterCalls, 0,
    'array element accessors are rejected without materializing the element');
}

{
  let topLevelGetterCalls = 0;
  const options = {
    id: 'aegis-constructor-accessor-recipient',
    side: 'ally',
    maxHP: 100,
    hp: 100,
    resource: 0,
    resourceMax: 100
  };
  Object.defineProperty(options, 'aegisProtections', {
    enumerable: true,
    get() { topLevelGetterCalls += 1; return []; }
  });
  assert.throws(() => SourceEffects.makeCombatant(options),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID');
  assert.equal(topLevelGetterCalls, 0,
    'makeCombatant must inspect the top-level ledger descriptor before destructuring options');
}

{
  const inputLink = {
    protectorId: 'aegis-clone-protector',
    actionsRemaining: 2,
    sacredOathExtended: true,
    source: AEGIS
  };
  const inputLedger = [inputLink];
  const recipient = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-clone-recipient',
    aegisProtections: inputLedger
  }));
  assert.notStrictEqual(recipient.aegisProtections, inputLedger);
  assert.notStrictEqual(recipient.aegisProtections[0], inputLink);
  assert.deepEqual(recipient.aegisProtections, inputLedger,
    'valid one/two-action fields and source metadata survive the safe constructor clone');
  assert.deepEqual(inputLink, {
    protectorId: 'aegis-clone-protector',
    actionsRemaining: 2,
    sacredOathExtended: true,
    source: AEGIS
  }, 'combatant construction does not mutate the caller-owned link');
  assert.deepEqual(SourceEffects.advanceAegisProtectionAction(
    [recipient], 'aegis-clone-protector'
  ), []);
  assert.equal(recipient.aegisProtections[0].actionsRemaining, 1);
  assert.deepEqual(SourceEffects.advanceAegisProtectionAction(
    [recipient], 'aegis-clone-protector'
  ), [{
    recipientId: 'aegis-clone-recipient',
    protectorId: 'aegis-clone-protector',
    source: AEGIS
  }]);
  assert.deepEqual(recipient.aegisProtections, [],
    'the validated two-action link expires after two protector-owned actions');
}

{
  const writableFirst = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-batch-writable-first',
    aegisProtections: [{
      protectorId: 'aegis-batch-protector',
      actionsRemaining: 2,
      sacredOathExtended: true,
      source: AEGIS
    }]
  }));
  const readonlyLater = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-batch-readonly-later'
  }));
  Object.defineProperty(readonlyLater, 'aegisProtections', {
    value: [{
      protectorId: 'aegis-batch-protector',
      actionsRemaining: 1,
      sacredOathExtended: false,
      source: AEGIS
    }],
    enumerable: true,
    configurable: false,
    writable: false
  });
  const writableBefore = structuredClone(writableFirst.aegisProtections);
  const readonlyBefore = structuredClone(readonlyLater.aegisProtections);
  assert.throws(() => SourceEffects.advanceAegisProtectionAction(
    [writableFirst, readonlyLater], 'aegis-batch-protector'
  ), error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID');
  assert.deepEqual(writableFirst.aegisProtections, writableBefore,
    'a later non-replaceable recipient must not leave an earlier recipient clock decremented');
  assert.deepEqual(readonlyLater.aegisProtections, readonlyBefore,
    'a non-replaceable recipient ledger remains unchanged after a rejected batch action');
}


{
{
  const recipient = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-readonly-proxy-ledger-recipient'
  }));
  let nestedReads = 0;
  const targetLedger = [{
    protectorId: 'aegis-readonly-protector',
    actionsRemaining: 2,
    sacredOathExtended: true,
    source: AEGIS
  }];
  const proxyLedger = new Proxy(targetLedger, {
    get(target, key, receiver) {
      if (key === 'length') nestedReads += 1;
      return Reflect.get(target, key, receiver);
    }
  });
  Object.defineProperty(recipient, 'aegisProtections', {
    value: proxyLedger, enumerable: true, configurable: false, writable: false
  });
  assert.throws(
    () => SourceEffects.advanceAegisProtectionAction(
      [recipient], 'aegis-readonly-protector'
    ),
    error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID',
    'a non-replaceable destination is rejected before nested ledger ownership inspection'
  );
  assert.equal(nestedReads, 0,
    'the nested Proxy is not reflected over while rejecting a read-only destination');
  assert.strictEqual(recipient.aegisProtections, proxyLedger,
    'rejected read-only Proxy destination retains its ledger identity');
}

  const inputLink = {
    protectorId: 'aegis-readonly-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: AEGIS
  };
  const recipient = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-readonly-recipient'
  }));
  Object.defineProperty(recipient, 'aegisProtections', {
    value: [inputLink], enumerable: true, configurable: false, writable: false
  });
  const before = structuredClone(inputLink);
  assert.throws(() => SourceEffects.advanceAegisProtectionAction(
    [recipient], 'aegis-readonly-protector'
  ), error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID');
  assert.deepEqual(inputLink, before,
    'a non-replaceable source ledger refuses before decrementing any link');
  assert.strictEqual(recipient.aegisProtections[0], inputLink);
}

{
  const first = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-batch-first-recipient',
    aegisProtections: [{
      protectorId: 'aegis-batch-protector',
      actionsRemaining: 1,
      sacredOathExtended: false,
      source: AEGIS
    }]
  }));
  const secondLink = {
    protectorId: 'aegis-batch-protector',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: AEGIS
  };
  const second = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-batch-readonly-recipient'
  }));
  Object.defineProperty(second, 'aegisProtections', {
    value: [secondLink], enumerable: true, configurable: false, writable: false
  });
  assert.throws(() => SourceEffects.advanceAegisProtectionAction(
    [first, second], 'aegis-batch-protector'
  ), error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID');
  assert.equal(first.aegisProtections[0].actionsRemaining, 1,
    'a later recipient write refusal must not commit an earlier staged clock decrement');
  assert.equal(second.aegisProtections[0].actionsRemaining, 1,
    'the non-replaceable later ledger remains unchanged');
}

{
  let sourceGetterCalls = 0;
  const link = {
    protectorId: 'aegis-source-accessor-protector',
    actionsRemaining: 1,
    sacredOathExtended: false
  };
  Object.defineProperty(link, 'source', {
    enumerable: true,
    get() { sourceGetterCalls += 1; return AEGIS; }
  });
  assert.throws(() => SourceEffects.validateAegisProtectionState({
    id: 'aegis-source-accessor-recipient',
    aegisProtections: [link]
  }), error => error?.code === 'STRATEGY_AEGIS_STATE_INVALID');
  assert.equal(sourceGetterCalls, 0,
    'optional source metadata is also read only from own data descriptors');
}

{
  // Expiry transactions accept only original Engine-owned combatants. A Proxy
  // wrapper around a valid later recipient must be rejected by identity before
  // descriptor reflection can execute a trap that mutates an earlier ledger.
  const first = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-batch-proxy-first',
    aegisProtections: [{
      protectorId: 'aegis-batch-protector',
      actionsRemaining: 1,
      sacredOathExtended: false,
      source: AEGIS
    }]
  }));
  const laterTarget = SourceEffects.makeCombatant(aegisBoundaryCombatant({
    id: 'aegis-batch-proxy-later',
    aegisProtections: [{
      protectorId: 'aegis-batch-protector',
      actionsRemaining: 1,
      sacredOathExtended: false,
      source: AEGIS
    }]
  }));
  const beforeFirst = structuredClone(first.aegisProtections);
  const beforeLater = structuredClone(laterTarget.aegisProtections);
  let laterReflectionMutatedEarlier = false;
  const later = new Proxy(laterTarget, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'aegisProtections' && !laterReflectionMutatedEarlier) {
        laterReflectionMutatedEarlier = true;
        first.aegisProtections = [{
          protectorId: 'concurrent-owner',
          actionsRemaining: 2,
          sacredOathExtended: false,
          source: AEGIS
        }];
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(
    () => SourceEffects.advanceAegisProtectionAction([first, later], 'aegis-batch-protector'),
    error => error?.code === 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED',
    'the expiry batch rejects a Proxy participant before any ledger reflection'
  );
  assert.equal(laterReflectionMutatedEarlier, false,
    'the later recipient Proxy trap is never invoked');
  assert.deepEqual(first.aegisProtections, beforeFirst,
    'rejecting the Proxy leaves the earlier recipient ledger untouched');
  assert.deepEqual(laterTarget.aegisProtections, beforeLater,
    'rejecting the Proxy leaves its underlying recipient ledger untouched');
}

{
  // A plain Engine-owned combatant can still be tampered with through a
  // Proxy-wrapped nested ledger. The trap runs during row validation, after
  // the first recipient has already passed validation, so the batch must
  // reject the unowned ledger before reading it or writing any staged row.
  const world = cloneWorld('aegis-batch-commit-rejects-proxy-ledger');
  const firstRecipient = world.byId.get('ally-4');
  const laterRecipient = world.byId.get('ally-5');
  const firstLedgerBefore = firstRecipient.aegisProtections;
  const firstSnapshotBefore = structuredClone(firstLedgerBefore);
  assert.equal(Object.isFrozen(firstLedgerBefore), true,
    'Engine-owned Aegis ledger snapshots are immutable');
  assert.ok(firstLedgerBefore.every(link => Object.isFrozen(link)),
    'Engine-owned Aegis link records are immutable');

  const batch = SourceEffects.prepareAegisProtectionBatch(
    [firstRecipient, laterRecipient],
    world.protector,
    { sacredOathExtended: false }
  );
  let nestedLedgerTrapCalls = 0;
  const untrustedLedger = new Proxy(laterRecipient.aegisProtections, {
    get(target, key, receiver) {
      if (key === 'length') {
        nestedLedgerTrapCalls += 1;
        firstRecipient.aegisProtections = [{
          protectorId: 'concurrent-owner',
          actionsRemaining: 2,
          sacredOathExtended: false,
          source: AEGIS
        }];
      }
      return Reflect.get(target, key, receiver);
    }
  });
  laterRecipient.aegisProtections = untrustedLedger;

  assert.throws(() => batch.commit(),
    error => error?.code === 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED',
    'commit rejects a replaced, unowned nested ledger before reflecting over it');
  assert.equal(nestedLedgerTrapCalls, 0,
    'the untrusted nested Proxy never gets a chance to mutate the earlier validated row');
  assert.strictEqual(firstRecipient.aegisProtections, firstLedgerBefore,
    'failed commit preserves the earlier recipient ledger identity');
  assert.deepEqual(firstRecipient.aegisProtections, firstSnapshotBefore,
    'failed commit preserves the earlier recipient ledger contents');
}

// The ordinary Engine API retains the source-unknown overkill rejection.
// Only an explicit hypothesis scenario can select one of the bounded
// simulator allocation alternatives.
{
  function engineRedirectWorld({ recipientHp = 1, protectorHp = 200, recipientMaxHP = 100,
    recipientPoisoned = false, attackerClass = 'Paladin' } = {}) {
    const attacker = SourceEffects.makeCombatant({
      id: 'overkill-engine-attacker', side: 'enemy', class: attackerClass,
      hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100, chaosMarks: 0, petDefenseRaw: 0, attackCore: 10,
      attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
      petAttackContribution: 0, petDefenseContribution: 0,
      critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
      retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100
    });
    const recipient = SourceEffects.makeCombatant({
      id: 'overkill-engine-recipient', side: 'ally', class: 'Paladin',
      hp: recipientHp, maxHP: recipientMaxHP, shield: 0, chaosMarks: 0, petDefenseRaw: 0,
      attackCore: 0, attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
      petAttackContribution: 0, petDefenseContribution: 0,
      critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
      retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100,
      ...(recipientPoisoned ? { poisoned: true } : {})
    });
    const protector = SourceEffects.makeCombatant({
      id: 'overkill-engine-protector', side: 'ally', class: 'Paladin',
      hp: protectorHp, maxHP: protectorHp, shield: 0, chaosMarks: 0, petDefenseRaw: 0,
      attackCore: 0, attackEquipment: 0, defenseCore: 0, defenseEquipment: 0,
      petAttackContribution: 0, petDefenseContribution: 0,
      critChance: 0, critMultiplier: 2, retaliationCritChance: 0,
      retaliationCritMultiplier: 2, evadeChance: 0, resource: 0, resourceMax: 100
    });
    SourceEffects.applyAegisProtection(recipient, protector, { sacredOathExtended: false });
    return { attacker, recipient, protector, units: [attacker, recipient, protector] };
  }
  const actionFor = (world, skillName = 'Slash', policy = null) => Engine.resolveAttack({
    attacker: world.attacker,
    defender: world.recipient,
    skill: getSkill(skillName),
    turnBonus: 1,
    eventKey: 'aegis-overkill-engine:' + skillName,
    combatants: world.units,
    riderOutcomes: {},
    aegisOverkillPolicy: policy
  });

  const defaultWorld = engineRedirectWorld();
  const defaultBefore = structuredClone(defaultWorld.units);
  assert.throws(() => actionFor(defaultWorld), error =>
    error?.code === 'STRATEGY_AEGIS_REDIRECT_OVERKILL_UNRESOLVED',
  'a normal Engine attack must keep overkill fail-closed');
  assert.deepEqual(defaultWorld.units, defaultBefore,
    'the default overkill rejection occurs before any Engine participant is mutated');

  const capWorld = engineRedirectWorld();
  const cappedAttack = actionFor(capWorld, 'Slash', 'cap_at_each_participant_hp');
  assert.equal(cappedAttack.damage.aegisRedirect.overkillPolicy, 'cap_at_each_participant_hp');
  assert.ok(cappedAttack.damage.aegisRedirect.wastedDamage > 0,
    'the cap policy reports damage that neither participant can absorb');

  const spillWorld = engineRedirectWorld();
  const spilledAttack = actionFor(spillWorld, 'Slash', 'redistribute_overflow_to_other_participant');
  assert.equal(spilledAttack.damage.aegisRedirect.overkillPolicy, 'redistribute_overflow_to_other_participant');
  assert.equal(spilledAttack.damage.aegisRedirect.reconciled, true);

  const forecastWorld = engineRedirectWorld();
  const forecastPreview = DeterministicForecast.resolveDeterministicAttackPreview({
    attacker: forecastWorld.attacker, defender: forecastWorld.recipient,
    skill: getSkill('Slash'), turnBonus: 1, combatants: forecastWorld.units,
    riderOutcomes: {}, aegisOverkillPolicy: 'cap_at_each_participant_hp'
  });
  assert.equal(forecastPreview.result.damage.aegisRedirect.overkillPolicy,
    'cap_at_each_participant_hp',
    'deterministic forecast forwards the explicit simulator policy into the Engine');

  const finalWishWorld = engineRedirectWorld({
    recipientHp: 50000, protectorHp: 10000, recipientMaxHP: 1000000, recipientPoisoned: true, attackerClass: 'Assassin'
  });
  assert.throws(() => actionFor(finalWishWorld, 'Final Wish'), error =>
    error?.code === 'STRATEGY_FINAL_WISH_AEGIS_OVERKILL_UNRESOLVED',
  'Final Wish post-hit Aegis overkill remains fail-closed without a hypothesis policy');
  const finalWishCapWorld = engineRedirectWorld({
    recipientHp: 50000, protectorHp: 10000, recipientMaxHP: 1000000, recipientPoisoned: true, attackerClass: 'Assassin'
  });
  const finalWishCap = actionFor(finalWishCapWorld, 'Final Wish', 'cap_at_each_participant_hp');
  const finalWishBurst = finalWishCap.riderEvents.find(row => row.source === 'Final Wish');
  assert.ok(finalWishBurst?.aegisRedirect, 'Final Wish carries its post-hit Aegis allocation result');
  assert.equal(finalWishBurst.aegisRedirect.overkillPolicy, 'cap_at_each_participant_hp');
  assert.ok(finalWishBurst.aegisRedirect.wastedDamage > 0);

  const finalWishSpillWorld = engineRedirectWorld({
    recipientHp: 50000, protectorHp: 10000, recipientMaxHP: 1000000, recipientPoisoned: true, attackerClass: 'Assassin'
  });
  const finalWishSpill = actionFor(finalWishSpillWorld, 'Final Wish', 'redistribute_overflow_to_other_participant');
  const finalWishSpillBurst = finalWishSpill.riderEvents.find(row => row.source === 'Final Wish');
  assert.equal(finalWishSpillBurst?.aegisRedirect?.overkillPolicy,
    'redistribute_overflow_to_other_participant');
  assert.equal(finalWishSpillBurst?.aegisRedirect?.reconciled, true);

}

console.log('Aegis Intervention lifecycle hypothesis sensitivity passed:');
console.log(JSON.stringify(report, null, 2));
