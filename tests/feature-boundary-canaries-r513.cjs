'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const actorId = 'raw-player-id-CANARY-actor';
const opponentId = 'raw-player-id-CANARY-opponent';
const secretValues = [
  'CANARY_PRIVATE_PROFILE_7f42',
  'CANARY_FUTURE_MODEL_FIELD_91bd',
  'CANARY_BACKEND_ACTION_ID_6a30',
  'CANARY_SCHEDULER_QUEUE_33de',
  'CANARY_PRIVATE_LOG_PAYLOAD_c44f',
  'CANARY_SECRET_BUILD_EQUIPMENT_2b08'
];

const actor = api.effects.makeCombatant({
  id: actorId, side: 'ally', class: 'Paladin', maxHP: 100, hp: 100, shield: 10,
  tokens: 100, tokensMax: 100, resource: 100, resourceMax: 100, poisoned: true,
  chaosMarks: 0, burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false,
  attackCore: 17, attackEquipment: 0, petAttackContribution: 0,
  defenseCore: 0, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
});
// The Engine-owned constructor normally initializes a numeric duration;
// remove it so this canary explicitly exercises legacy boolean-only state.
delete actor.poisonTurns;
actor.position = 1;
actor.role = 'tank';
actor.damageDealt = 0;
actor.username = secretValues[0];
actor.futureModelInput = secretValues[1];
actor.staticEquipmentBuild = secretValues[5];
actor.accountProfile = { secret: secretValues[0] };

const opponent = api.effects.makeCombatant({
  id: opponentId, side: 'enemy', class: 'Paladin', maxHP: 100, hp: 100,
  tokens: 100, tokensMax: 100, resource: 100, resourceMax: 100,
  chaosMarks: 0, burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false,
  attackCore: 9999, attackEquipment: 0, petAttackContribution: 0,
  defenseCore: 0, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
});
opponent.position = 1;
opponent.role = 'tank';
opponent.damageDealt = 0;
opponent.username = secretValues[0];
opponent.futureModelInput = secretValues[1];
opponent.hiddenSkillInventory = [secretValues[5]];
opponent.privateProfile = { secret: secretValues[0] };
const roster = [actor, opponent];

const schedulerState = {
  schema: 'veyra.turn-cycle.v1', order: [actorId, opponentId], currentIndex: 0,
  currentActorId: actorId, cycleNumber: 3, eligibleActorIds: [actorId, opponentId],
  pendingTurnGrant: null, serverQueue: secretValues[3], futureSchedulerField: secretValues[1]
};
const legalActions = [{
  actorId,
  skill: { name: 'Judgment Bash', kind: 'atk', privateSkillMetadata: secretValues[1] },
  kind: 'attack', targetId: opponentId, tokenCost: 50, resourceCost: 0,
  backendActionId: secretValues[2], privateActionPayload: secretValues[2],
  futureActionField: secretValues[1]
}];

const selectorInput = api.strategicObservation.buildActorObservableSelectorInput({
  roster, actorId, legalActions, perspectiveSide: 'ally', ply: 4, schedulerState
});
const selectorJson = JSON.stringify(selectorInput);
for (const secret of secretValues) assert.equal(selectorJson.includes(secret), false);
assert.equal(selectorInput.observation.units[0].ref, 'self:1');
assert.equal(selectorInput.observation.units[1].ref, 'opponent:1');
assert.equal(selectorInput.observation.units[0].actorPrivate.attackCore, 17);
assert.equal(Object.hasOwn(selectorInput.observation.units[1], 'actorPrivate'), false);
assert.equal(selectorInput.candidates[0].handle, 'candidate:0');
assert.equal(selectorInput.candidates[0].skill, 'Judgment Bash');
assert.equal(selectorInput.candidates[0].target, 'opponent:1');
assert.equal(Object.hasOwn(selectorInput.candidates[0], 'backendActionId'), false);
assert.equal(Object.hasOwn(selectorInput.observation.turn.scheduler, 'serverQueue'), false);
assert.equal(Object.hasOwn(selectorInput.observation.turn.scheduler, 'futureSchedulerField'), false);
assert.equal(selectorInput.observation.turn.scheduler.currentActorRef, 'self:1');

const valueObservation = api.strategicValueObservation.buildPublicStateValueObservation(
  roster, 'ally',
  {
    turnNo: 8, actionIndex: 2, eventOrder: 3, remainingActions: 1,
    phase: secretValues[1], activeActorId: actorId, scheduledActorIds: [actorId, opponentId],
    rngSeed: secretValues[3], privateTurnQueue: secretValues[3]
  },
  {
    complete: true, actorId, evidence: 'synthetic public legal action fixture',
    legalActions: [{
      actorId, skill: { name: 'Judgment Bash', kind: 'atk' }, kind: 'attack',
      targetId: opponentId, tokenCost: 50, resourceCost: 0,
      backendActionId: secretValues[2], futureDecisionInput: secretValues[1]
    }],
    actorKnownSkills: [{
      skillName: 'Judgment Bash', available: true,
      privateSkillInventoryRecord: secretValues[5], futureSkillField: secretValues[1]
    }],
    hiddenBackendPolicy: secretValues[2]
  },
  {
    complete: true, visibility: 'public', evidence: 'synthetic public history fixture',
    asOf: { turnNo: 8, actionIndex: 2, eventOrder: 3 },
    events: [{
      turnNo: 8, actionIndex: 1, eventOrder: 2, type: 'attack', actorId, targetId: opponentId,
      skillName: 'Judgment Bash', damage: 12,
      privateServerLog: secretValues[4], futureEventField: secretValues[1]
    }],
    privateHistoryCursor: secretValues[4]
  }
);

const valueObservationJson = JSON.stringify(valueObservation);
for (const secret of secretValues) assert.equal(valueObservationJson.includes(secret), false);
assert.equal(valueObservation.turn.phase, 'other');
assert.equal(valueObservation.turn.activeActorRef, 'self:1');
assert.equal(valueObservation.turn.scheduledActors[1].ref, 'opponent:1');
assert.equal(valueObservation.decision.actions[0].target, 'opponent:1');
assert.equal(valueObservation.history.events[0].actorSide, 'self');
assert.equal(valueObservation.history.events[0].targetSide, 'opponent');
assert.equal(Object.hasOwn(valueObservation.units[0], 'attackCore'), false);
assert.equal(Object.hasOwn(valueObservation.units[1], 'attackCore'), false);

const valueFeatures = api.strategicValueFeatures.buildStrategicValueFeatures(valueObservation);
assert.equal(api.strategicValueFeatures.FEATURE_SCHEMA, 'veyra_strategic_value_features_v5',
  'the expanded actor-known skill feature vector must advertise its new schema version');
const valueFeatureJson = JSON.stringify(valueFeatures);
for (const secret of secretValues) assert.equal(valueFeatureJson.includes(secret), false);
assert.equal(valueFeatures['context.phase.other'], 1);
assert.equal(valueFeatures['self.units_with_poison'], 1,
  'the public value projection must retain an explicit boolean-only active Poison status');
assert.equal(valueFeatures['self.poison_turns_sum'], 0,
  'boolean-only status must not invent a remaining-duration counter');
assert.equal(Object.keys(valueFeatures).some(key => key.includes('CANARY')), false);

// Runtime-known skill fields preserve explicit zero separately from absence.
// Each finite fallback zero has an accompanying knownness channel, allowing
// the future value model to distinguish zero cooldown/charges/cost from unknown.
{
  const decisionObservation = api.strategicValueObservation.buildPublicStateValueObservation(
    roster,
    'ally',
    null,
    {
      complete: true,
      actorId,
      evidence: 'same-response runtime-known skill inventory',
      legalActions: [{
        actorId,
        skill: { name: 'Slash', kind: 'atk' },
        kind: 'attack',
        targetId: opponentId
      }],
      actorKnownSkills: [
        {
          skillName: 'Slash', available: true,
          cooldownRemaining: 0, chargesRemaining: 0, tokenCost: 0, resourceCost: 0
        },
        {
          skillName: 'Power Slash', available: false,
          cooldownRemaining: 2, tokenCost: 9
        },
        {
          skillName: 'Fireball', available: true, resourceCost: 6
        }
      ]
    }
  );
  assert.equal(decisionObservation.decision.actorKnownSkillsObserved, true,
    'an explicit same-response skill inventory must carry inventory-level knownness');
  const knownSkillFeatures = api.strategicValueFeatures.buildStrategicValueFeatures(decisionObservation);
  assert.equal(knownSkillFeatures['decision.actor_known_ability_inventory_observed'], 1);
  assert.equal(knownSkillFeatures['decision.actor_known_cooldown_sum'], 2);
  assert.equal(knownSkillFeatures['decision.actor_known_cooldown_observed_count'], 2);
  assert.equal(knownSkillFeatures['decision.actor_known_charges_sum'], 0);
  assert.equal(knownSkillFeatures['decision.actor_known_charges_observed_count'], 1);
  assert.equal(knownSkillFeatures['decision.actor_known_token_cost_sum'], 9);
  assert.equal(knownSkillFeatures['decision.actor_known_token_cost_observed_count'], 2);
  assert.equal(knownSkillFeatures['decision.actor_known_resource_cost_sum'], 6);
  assert.equal(knownSkillFeatures['decision.actor_known_resource_cost_observed_count'], 2);

  assert.equal(knownSkillFeatures['decision.known_ability.slash.cooldown'], 0);
  assert.equal(knownSkillFeatures['decision.known_ability.slash.cooldown_known'], 1);
  assert.equal(knownSkillFeatures['decision.known_ability.slash.charges_known'], 1);
  assert.equal(knownSkillFeatures['decision.known_ability.slash.token_cost_known'], 1);
  assert.equal(knownSkillFeatures['decision.known_ability.slash.resource_cost_known'], 1);
  assert.equal(knownSkillFeatures['decision.known_ability.fireball.cooldown'], 0);
  assert.equal(knownSkillFeatures['decision.known_ability.fireball.cooldown_known'], 0);
  assert.equal(knownSkillFeatures['decision.known_ability.fireball.charges_known'], 0);
  assert.equal(knownSkillFeatures['decision.known_ability.fireball.token_cost_known'], 0);
  assert.equal(knownSkillFeatures['decision.known_ability.fireball.resource_cost'], 6);
  assert.equal(knownSkillFeatures['decision.known_ability.fireball.resource_cost_known'], 1);
  assert.equal(knownSkillFeatures['decision.known_ability.power_slash.cooldown'], 2);
  assert.equal(knownSkillFeatures['decision.known_ability.power_slash.cooldown_known'], 1);
  assert.equal(knownSkillFeatures['decision.known_ability.power_slash.resource_cost_known'], 0);
}

// Missing/null runtime inventory and an explicitly observed empty inventory
// must not collapse into the same value-feature state. A complete decision
// action set does not itself establish that the optional skill inventory was
// observed in the same response.
{
  const baseDecisionContext = {
    complete: true,
    actorId,
    evidence: 'same-response complete legal action set',
    legalActions
  };
  const missingContext = { ...baseDecisionContext };
  const nullContext = { ...baseDecisionContext, actorKnownSkills: null };
  const emptyContext = { ...baseDecisionContext, actorKnownSkills: [] };
  const missingObservation = api.strategicValueObservation.buildPublicStateValueObservation(
    roster, 'ally', null, missingContext
  );
  const nullObservation = api.strategicValueObservation.buildPublicStateValueObservation(
    roster, 'ally', null, nullContext
  );
  const emptyObservation = api.strategicValueObservation.buildPublicStateValueObservation(
    roster, 'ally', null, emptyContext
  );
  const missingFeatures = api.strategicValueFeatures.buildStrategicValueFeatures(missingObservation);
  const nullFeatures = api.strategicValueFeatures.buildStrategicValueFeatures(nullObservation);
  const emptyFeatures = api.strategicValueFeatures.buildStrategicValueFeatures(emptyObservation);
  for (const observation of [missingObservation, nullObservation]) {
    assert.equal(observation.decision.available, true);
    assert.equal(observation.decision.actorKnownSkillsObserved, false);
    assert.deepEqual(observation.decision.actorKnownSkills, []);
  }
  assert.equal(emptyObservation.decision.available, true);
  assert.equal(emptyObservation.decision.actorKnownSkillsObserved, true);
  assert.deepEqual(emptyObservation.decision.actorKnownSkills, []);
  for (const features of [missingFeatures, nullFeatures]) {
    assert.equal(features['decision.actor_known_ability_inventory_observed'], 0);
    assert.equal(features['decision.actor_known_ability_count'], 0);
    assert.equal(features['decision.actor_known_available_ability_count'], 0);
    assert.equal(features['decision.actor_known_unavailable_ability_count'], 0);
  }
  assert.equal(emptyFeatures['decision.actor_known_ability_inventory_observed'], 1);
  assert.equal(emptyFeatures['decision.actor_known_ability_count'], 0);
  assert.equal(emptyFeatures['decision.actor_known_available_ability_count'], 0);
  assert.equal(emptyFeatures['decision.actor_known_unavailable_ability_count'], 0);

  let topLevelGetterCalls = 0;
  const accessorContext = { ...baseDecisionContext };
  Object.defineProperty(accessorContext, 'actorKnownSkills', {
    enumerable: true,
    configurable: true,
    get() {
      topLevelGetterCalls += 1;
      return [];
    }
  });
  assert.throws(
    () => api.strategicValueObservation.buildPublicStateValueObservation(
      roster, 'ally', null, accessorContext
    ),
    /actorKnownSkills must be an own data property/,
    'an accessor-backed top-level inventory must fail closed without execution'
  );
  assert.equal(topLevelGetterCalls, 0,
    'the top-level actorKnownSkills accessor is never invoked');

  const inheritedContext = Object.assign(
    Object.create({ actorKnownSkills: [] }),
    baseDecisionContext
  );
  const inheritedObservation = api.strategicValueObservation.buildPublicStateValueObservation(
    roster, 'ally', null, inheritedContext
  );
  const inheritedFeatures = api.strategicValueFeatures.buildStrategicValueFeatures(inheritedObservation);
  assert.equal(inheritedObservation.decision.actorKnownSkillsObserved, false,
    'an inherited empty array is not current-response inventory evidence');
  assert.equal(inheritedFeatures['decision.actor_known_ability_inventory_observed'], 0);
  assert.equal(inheritedFeatures['decision.actor_known_ability_count'], 0);

  const defaultObservationProvider = api.strategicObservation.createVeyraObservationKeyProvider();
  const unknownProjection = defaultObservationProvider({
    roster, actorId, legalActions, turnObservation: null
  });
  const unknownFromR266 = api.strategicValueObservation.buildPublicStateValueObservation(
    roster, 'ally', null, {
      ...baseDecisionContext,
      actorKnownSkills: unknownProjection.actorKnownSkills,
      actorKnownSkillsObserved: unknownProjection.actorKnownSkillsObserved
    }
  );
  assert.deepEqual(unknownProjection.actorKnownSkills, []);
  assert.equal(unknownProjection.actorKnownSkillsObserved, false);
  assert.equal(unknownFromR266.decision.actorKnownSkillsObserved, false);
  assert.equal(api.strategicValueFeatures.buildStrategicValueFeatures(unknownFromR266)
    ['decision.actor_known_ability_inventory_observed'], 0);

  const explicitEmptyProjection = api.strategicObservation.createVeyraObservationKeyProvider({
    actorKnownSkillsProvider: () => []
  })({ roster, actorId, legalActions, turnObservation: null });
  const emptyFromR266 = api.strategicValueObservation.buildPublicStateValueObservation(
    roster, 'ally', null, {
      ...baseDecisionContext,
      actorKnownSkills: explicitEmptyProjection.actorKnownSkills,
      actorKnownSkillsObserved: explicitEmptyProjection.actorKnownSkillsObserved
    }
  );
  assert.deepEqual(explicitEmptyProjection.actorKnownSkills, []);
  assert.equal(explicitEmptyProjection.actorKnownSkillsObserved, true);
  assert.equal(emptyFromR266.decision.actorKnownSkillsObserved, true);
  assert.equal(api.strategicValueFeatures.buildStrategicValueFeatures(emptyFromR266)
    ['decision.actor_known_ability_inventory_observed'], 1);

  let descriptorTrapCalls = 0;
  const reflectionContext = new Proxy({ ...baseDecisionContext, actorKnownSkills: [] }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'actorKnownSkills') {
        descriptorTrapCalls += 1;
        throw new Error('private descriptor trap');
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(
    () => api.strategicValueObservation.buildPublicStateValueObservation(
      roster, 'ally', null, reflectionContext
    ),
    /actor-known skill context could not be descriptor-snapshotted/,
    'reflection failure on the containing inventory field must fail closed'
  );
  assert.equal(descriptorTrapCalls, 1,
    'the top-level inventory descriptor is inspected exactly once');
}

// The versioned vector is consumed through the public Strategic Policy
// outcomeEvaluator contract, not only by direct feature-builder callers.
{
  const evaluatorContexts = [];
  const decisionContext = {
    complete: true,
    actorId,
    evidence: 'same-response runtime-known skill inventory supplied to public outcome evaluator',
    legalActions,
    actorKnownSkills: [
      {
        skillName: 'Slash', available: true,
        cooldownRemaining: 0, chargesRemaining: 0, tokenCost: 0, resourceCost: 0
      },
      {
        skillName: 'Power Slash', available: false,
        cooldownRemaining: 2, tokenCost: 9
      },
      {
        skillName: 'Fireball', available: true, resourceCost: 6
      }
    ]
  };
  const result = api.strategicPolicy.chooseStrategicMove({
    state: { combatants: roster },
    actorId,
    legalActions,
    valueContextProvider: () => ({ decisionContext }),
    outcomeEvaluator: {
      type: 'observable_win_probability',
      id: 'r513-known-skill-feature-contract',
      version: 'test-v1',
      evaluate(observation, context) {
        evaluatorContexts.push({ observation, context });
        return 0.5;
      }
    },
    luckSamples: 0
  });
  assert.ok(result && result.selectionStatus,
    'the public Strategic Policy consumer completes its candidate evaluation path');
  assert.ok(evaluatorContexts.length > 0,
    'the public outcome evaluator is invoked for the nonterminal root state');
  const evaluatorContext = evaluatorContexts[0].context;
  assert.equal(evaluatorContext.featureSchema, 'veyra_strategic_value_features_v5');
  assert.equal(evaluatorContext.features['decision.actor_known_cooldown_observed_count'], 2);
  assert.equal(evaluatorContext.features['decision.actor_known_charges_observed_count'], 1);
  assert.equal(evaluatorContext.features['decision.actor_known_token_cost_observed_count'], 2);
  assert.equal(evaluatorContext.features['decision.actor_known_resource_cost_observed_count'], 2);
  assert.equal(evaluatorContext.features['decision.known_ability.slash.cooldown_known'], 1);
  assert.equal(evaluatorContext.features['decision.known_ability.fireball.cooldown_known'], 0);
  assert.equal(evaluatorContext.features['decision.known_ability.power_slash.token_cost_known'], 1);
  assert.equal(evaluatorContext.features['decision.known_ability.fireball.token_cost_known'], 0);
}
const conflictingPoisonRoster = structuredClone(roster);
conflictingPoisonRoster[0].poisonTurns = 2;
conflictingPoisonRoster[0].poisoned = false;
const conflictingPoisonObservation = api.strategicValueObservation.buildPublicStateValueObservation(
  conflictingPoisonRoster, 'ally'
);
assert.throws(
  () => api.strategicValueFeatures.buildStrategicValueFeatures(conflictingPoisonObservation),
  error => error.code === 'STRATEGIC_VALUE_POISON_STATE_CONFLICT',
  'public strategic features reject contradictory Poison counter and compatibility status'
);

assert.throws(() => api.strategicObservation.projectVeyraDecisionObservation({
  roster, actorId, legalActions, publicUnitFields: ['class', 'futureModelInput']
}), error => error.code === 'STRATEGIC_OBSERVATION_FIELD_NOT_ALLOWLISTED'
  && error.unsupportedFields.includes('futureModelInput'));
assert.throws(() => api.strategicObservation.projectVeyraDecisionObservation({
  roster, actorId, legalActions, actorPrivateFields: ['attackCore', 'futurePrivateFormula']
}), error => error.code === 'STRATEGIC_OBSERVATION_FIELD_NOT_ALLOWLISTED'
  && error.unsupportedFields.includes('futurePrivateFormula'));
assert.throws(() => api.strategicObservation.projectVeyraDecisionObservation({
  roster, actorId, legalActions, publicUnitFields: ['username']
}), error => error.code === 'STRATEGIC_OBSERVATION_FORBIDDEN_FIELD');

console.log('feature-boundary canaries passed; unknown/private/future fields excluded from policy and value features');


// Issue #5 integration: root decision bindings must include unknown/private/
// future roster fields, while the selector and value feature projections must
// remain invariant to those fields. This uses exact R188 Paladin/Judgment
// Bash/Oath solo scope as a positive control; all actor inventories remain
// Tier 1 synthetic manifests.
const rootProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
const rootManifestFactory = rootProvider.actorLoadoutManifestFactory;
const rootReceiptFactory = rootProvider.decisionRootReceiptFactory;
const rootActorId = actorId;
const rootTargetId = opponentId;
const rootScenarioId = 'r513-root-digest-feature-boundary';
const rootClusterId = 'r513-known-vs-unknown-feature-state';
const rootSeed = 51301;

function rootRosterFor(baseRoster, secretOverrides = {}) {
  const cloned = structuredClone(baseRoster);
  const actor = cloned.find(unit => unit.id === rootActorId);
  const target = cloned.find(unit => unit.id === rootTargetId);
  actor.resource = 0;
  actor.advancedResourceName = 'Oath';
  actor.futureModelInput = secretOverrides.futureModelInput ?? actor.futureModelInput;
  actor.privateProfile = {
    ...(actor.privateProfile || {}),
    secret: secretOverrides.privateProfileSecret ?? actor.privateProfile?.secret
  };
  actor.hiddenSkillInventory = secretOverrides.hiddenSkillInventory
    ? secretOverrides.hiddenSkillInventory.slice() : [secretValues[5]];
  actor.accountProfile = {
    ...(actor.accountProfile || {}),
    backendPreference: secretOverrides.backendPreference ?? secretValues[2]
  };
  target.advancedResourceName = 'Oath';
  target.resource = 25;
  return cloned;
}

function makeRootReceipt(rootRoster) {
  const manifests = rootRoster.map(unit => rootManifestFactory({
    actorId: unit.id,
    className: unit.class,
    side: unit.side,
    mode: '1v1',
    scenarioId: rootScenarioId,
    initialStateCluster: rootClusterId,
    seed: rootSeed,
    skillNames: unit.id === rootActorId ? ['Judgment Bash'] : ['Slash'],
    assumption: 'Tier 1 synthetic R513 root-digest feature-separation manifest; actor loadout is not authenticated'
  }));
  return rootReceiptFactory({
    roster: rootRoster,
    mode: '1v1',
    sideOrder: ['ally', 'enemy'],
    actorId: rootActorId,
    phase: 'action_decision',
    scenarioId: rootScenarioId,
    initialStateCluster: rootClusterId,
    seed: rootSeed,
    offlineActorLoadoutManifests: manifests,
    initialCycleEligibleActorIds: rootRoster.map(unit => unit.id)
  });
}

function projectRootFeatures(rootRoster, receipt) {
  const selector = api.strategicObservation.buildActorObservableSelectorInput({
    roster: rootRoster,
    actorId: rootActorId,
    legalActions: receipt.legalActions,
    perspectiveSide: 'ally',
    ply: 4,
    schedulerState: {
      ...structuredClone(receipt.scheduler.state),
      serverQueue: secretValues[3],
      futureSchedulerField: secretValues[1]
    }
  });
  const value = api.strategicValueObservation.buildPublicStateValueObservation(
    rootRoster,
    'ally',
    {
      turnNo: 4,
      actionIndex: 0,
      eventOrder: 0,
      remainingActions: 1,
      phase: 'action_decision',
      activeActorId: rootActorId,
      scheduledActorIds: receipt.scheduler.state.order,
      futureTurnField: secretValues[1],
      privateTurnQueue: secretValues[3]
    },
    {
      complete: true,
      actorId: rootActorId,
      evidence: 'synthetic same-root public legal action fixture',
      legalActions: receipt.legalActions,
      actorKnownSkills: [{
        skillName: 'Judgment Bash',
        available: true,
        privateSkillInventoryRecord: secretValues[5],
        futureSkillField: secretValues[1]
      }],
      hiddenBackendPolicy: secretValues[2]
    },
    {
      complete: true,
      visibility: 'public',
      evidence: 'synthetic public history fixture',
      asOf: { turnNo: 4, actionIndex: 0, eventOrder: 0 },
      events: [{
        turnNo: 3,
        actionIndex: 0,
        eventOrder: 0,
        type: 'attack',
        actorId: rootActorId,
        targetId: rootTargetId,
        skillName: 'Judgment Bash',
        damage: 12,
        privateServerLog: secretValues[4],
        futureEventField: secretValues[1]
      }],
      privateHistoryCursor: secretValues[4]
    }
  );
  return {
    selector,
    value,
    features: api.strategicValueFeatures.buildStrategicValueFeatures(value)
  };
}

const rootRoster = rootRosterFor(roster);
const rootReceipt = makeRootReceipt(rootRoster);
assert.equal(rootReceipt.evidenceTier, 'TIER1_SYNTHETIC_ASSUMPTION_ONLY');
assert.equal(rootReceipt.qualificationEligible, false);
assert.equal(rootReceipt.rootAdmissionEnabled, false);
assert.equal(rootReceipt.tier0Eligible, false);
assert.equal(rootReceipt.rootIdentity.actorId, rootActorId);
assert.equal(rootReceipt.rootIdentity.mode, '1v1');
assert.equal(rootReceipt.scheduler.state.currentActorId, rootActorId);
assert.equal(rootReceipt.inventory.actorLoadoutAuthenticated, false);
assert.equal(rootReceipt.inventory.tier0Eligible, false);
assert.equal(rootReceipt.legalActions.filter(action => action.skill.name === 'Judgment Bash').length, 1);
assert.equal(JSON.stringify(rootReceipt).includes(secretValues[0]), false);
assert.equal(JSON.stringify(rootReceipt).includes(secretValues[1]), false);
assert.equal(JSON.stringify(rootReceipt).includes(secretValues[2]), false);
assert.equal(JSON.stringify(rootReceipt).includes(secretValues[5]), false);

const baseFeatures = projectRootFeatures(rootRoster, rootReceipt);
const baseSelectorJson = JSON.stringify(baseFeatures.selector);
const baseValueJson = JSON.stringify(baseFeatures.value);
const baseFeatureJson = JSON.stringify(baseFeatures.features);
for (const secret of secretValues) {
  assert.equal(baseSelectorJson.includes(secret), false);
  assert.equal(baseValueJson.includes(secret), false);
  assert.equal(baseFeatureJson.includes(secret), false);
}

// The complete root digest fingerprints every enumerable decision-time field,
// including future/private inputs that policy/value projections are forbidden
// to observe. Each variant keeps actor ID, class, skill inventory, scheduler,
// mode, seed, target set and public combat state unchanged.
const privateVariants = [
  {
    label: 'future-model-field',
    override: { futureModelInput: 'CANARY_FUTURE_MODEL_CHANGED_1010' }
  },
  {
    label: 'private-profile',
    override: { privateProfileSecret: 'CANARY_PRIVATE_PROFILE_CHANGED_2020' }
  },
  {
    label: 'hidden-inventory',
    override: { hiddenSkillInventory: ['CANARY_HIDDEN_INVENTORY_CHANGED_3030'] }
  },
  {
    label: 'backend-preference',
    override: { backendPreference: 'CANARY_BACKEND_PREFERENCE_CHANGED_4040' }
  }
];
const digestVariants = [];
for (const variant of privateVariants) {
  const variantRoster = rootRosterFor(roster, variant.override);
  const variantReceipt = makeRootReceipt(variantRoster);
  assert.notEqual(
    variantReceipt.rootIdentity.decisionStateSha256,
    rootReceipt.rootIdentity.decisionStateSha256,
    variant.label + ' must alter the root decision digest'
  );
  assert.notEqual(
    variantReceipt.fullRosterStateSha256,
    rootReceipt.fullRosterStateSha256,
    variant.label + ' must alter the full roster digest'
  );
  const features = projectRootFeatures(variantRoster, variantReceipt);
  assert.equal(JSON.stringify(features.selector), baseSelectorJson,
    variant.label + ' must not alter selector-observable features');
  assert.equal(JSON.stringify(features.value), baseValueJson,
    variant.label + ' must not alter public value observations');
  assert.equal(JSON.stringify(features.features), baseFeatureJson,
    variant.label + ' must not alter value feature extraction');
  digestVariants.push(variantReceipt.rootIdentity.decisionStateSha256);
}
assert.equal(new Set(digestVariants).size, privateVariants.length);
assert.equal(
  new Set([rootReceipt.rootIdentity.decisionStateSha256, ...digestVariants]).size,
  privateVariants.length + 1
);

console.log('Issue #5 R548 root/feature separation passed: private/unknown/future roster inputs change full root digest, while selector, public value observation and value features remain identical; Tier 1 only');
