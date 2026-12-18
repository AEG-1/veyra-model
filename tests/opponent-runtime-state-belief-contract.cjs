'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { extractLiveCombatStatObservationsResearch246 } =
  require('../runtime/adapters/live_combat_stat_observation.js');
const GameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const StrategicObservation = require('../src/strategy/strategic_observation.js');
const {
  BELIEF_SCHEMA,
  ENGINE_PROFILE_FIELDS,
  buildOpponentRuntimeStateBelief,
  projectOpponentRuntimeStateFeatures
} = require('../src/strategy/opponent_runtime_state_belief.js');

const registry = require('../build/module-registry.json');
const providerRow = registry.modules.find(row => row.id === 'src/strategy/opponent_runtime_state_belief.js');
assert.ok(providerRow, 'provider must be included in the maintained module registry');
assert.equal(providerRow.sha256, crypto.createHash('sha256')
  .update(fs.readFileSync(path.join(__dirname, '../src/strategy/opponent_runtime_state_belief.js')))
  .digest('hex'), 'provider identity must bind the exact maintained source bytes');

function log(id, actor, target, formula, skillName = 'Synthetic Strike') {
  return { id, datetime: 'synthetic-clock-not-used', content: 'synthetic display text', details: {
    kind: 'attack',
    actor: { key: actor.key, side: actor.side, name: 'private-actor-name' },
    target: { key: target.key, side: target.side, name: 'private-target-name' },
    skill: { name: skillName }, formula
  }};
}

function payload({ changed = false, skillInventory = [
  { id: 'live-skill-1', name: 'Slash', target: 'enemy', cost: 0,
    resource_cost: 0, requires_full_resource: false, advanced_skill_id: 0 },
  { id: 'adv:live-skill-2', name: 'Arcane Burst', target: 'enemy', cost: 3,
    resource_cost: 12, requires_full_resource: true, advanced_skill_id: 22 }
]} = {}) {
  const ally = { key: 'ally-key-1', user_id: 'controlled-user', alive: true, hp: 100, hp_max: 100,
    shield: 0, tokens: 0, tokens_max: 40, advanced_class_name: 'Warrior',
    advanced_resource: 20, advanced_resource_max: 100, advanced_resource_name: 'Rage', effects: [] };
  const enemy1 = { key: 'enemy-key-1', user_id: 'private-enemy-account-1', alive: true,
    hp: 80, hp_max: 100, shield: 10, tokens: 3, tokens_max: 40,
    role: 'Mage', advanced_resource: 12, advanced_resource_max: 100, advanced_resource_name: 'Mana', effects: [] };
  const enemy2 = { key: 'enemy-key-2', user_id: 'private-enemy-account-2', alive: true,
    hp: 90, hp_max: 100, shield: 0, tokens: 5, tokens_max: 40,
    role: 'Ranger', advanced_resource: 7, advanced_resource_max: 100, advanced_resource_name: 'Focus', effects: [] };
  return {
    ok: true,
    season_match: { id: 7001 },
    match: { turn_no: 7, ended: false },
    me: {
      user_id: 'controlled-user',
      in_match: true,
      alive: true,
      skills: skillInventory,
      tokens: 0,
      advanced_resource: 20,
      advanced_resource_max: 100
    },
    turn: { user_id: 'controlled-user', side: 'ally', key: 'ally-key-1' },
    last_log_id: 5,
    new_logs: [
      log(4, { ...ally, side: 'ally' }, { ...enemy1, side: 'enemy' }, {
        attack_core_effective: 130, equipment_attack: 30, pet_attack_contribution: 15, pet_attack_raw_total: 20,
        attacker_defense_core_effective: 50, attacker_equipment_defense: 10, attacker_pet_defense_raw_total: 5,
        defender_attack_core_effective: 80, defender_equipment_attack: changed ? 61 : 22,
        defender_pet_attack_raw_total: changed ? 27 : 9,
        defense_core_effective: 70, equipment_defense: 25, pet_defense_contribution: 0, pet_defense_raw_total: 0, skill_exchange_multiplier: 1.25, critical_triggered: false, critical_chance: 0.2, exchange_attacker_score: 150
      }),
      log(5, { ...enemy2, side: 'enemy' }, { ...ally, side: 'ally' }, {
        attack_core_effective: 170, equipment_attack: 55, pet_attack_contribution: 25, pet_attack_raw_total: 29,
        attacker_defense_core_effective: 44, attacker_equipment_defense: 18, attacker_pet_defense_raw_total: 8,
        defender_attack_core_effective: 100, defender_equipment_attack: 15, defender_pet_attack_raw_total: 4,
        defense_core_effective: 60, equipment_defense: 11, pet_defense_contribution: 3, pet_defense_raw_total: 4
      })
    ],
    teams: { ally: { players_by_num: { '1': ally } },
      enemy: { players_by_num: { '1': enemy1, '2': enemy2 } } }
  };
}

function makeR244CurrentViewerBinding(source, { includeSkillInventory = true } = {}) {
  const r244NormalizedState = GameClientState.normalizeGameClientBattleState(source, {
    myBattleSide: 'ally',
    pageUserId: 'controlled-user',
    includeSkillInventory
  });
  const binding = GameClientState.readNormalizedR244CurrentViewerBinding(r244NormalizedState);
  assert.ok(binding,
    'fixture must use the actual normalizer-issued same-response current-viewer capability');
  return { ...binding, r244NormalizedState };
}

function makeDecisionPointIdentity() {
  return {
    schema: 'veyra.strategic_move.decision_point_identity.r558.v1',
    actorId: 'game-client:ally:1',
    side: 'ally',
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    rootStateSha256: 'a'.repeat(64),
    candidateSetSha256: 'b'.repeat(64),
    candidateCount: 4
  };
}

function makeActorSkillInventory() {
  return {
    source: 'r244_normalized_me_skills',
    matchId: 7001,
    turnNo: 7,
    lastLogId: 5,
    actorUnitKey: 'ally-key-1',
    actorSide: 'ally',
    skills: [{
      id: 'live-skill-1',
      name: 'Slash',
      targetType: 'enemy',
      panel: 'skillsGrid',
      tokenCost: 0,
      tokenCostFallbackApplied: false,
      resourceCost: 0,
      resourceCostFallbackApplied: false,
      requiresFullResource: false,
      advancedSkillId: 0,
      isAdvanced: false,
      sourceFieldsPresent: {
        id: true, name: true, target: true, cost: true,
        resource_cost: true, requires_full_resource: true,
        advanced_skill_id: false
      }
    }, {
      id: 'adv:live-skill-2',
      name: 'Arcane Burst',
      targetType: 'enemy',
      panel: 'skillsGrid',
      tokenCost: 3,
      tokenCostFallbackApplied: false,
      resourceCost: 12,
      resourceCostFallbackApplied: false,
      requiresFullResource: true,
      advancedSkillId: 22,
      isAdvanced: true,
      sourceFieldsPresent: {
        id: true, name: true, target: true, cost: true,
        resource_cost: true, requires_full_resource: true,
        advanced_skill_id: true
      }
    }]
  };
}

function makeBelief(source, options = {}) {
  const {
    includeSkillInventory = true,
    observationBatchOverride = null,
    currentViewerBindingOverride = null,
    ...beliefOptions
  } = options;
  const batch = observationBatchOverride
    || extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const currentViewerBinding = currentViewerBindingOverride
    || makeR244CurrentViewerBinding(source, { includeSkillInventory });
  return buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    decisionPointIdentity: makeDecisionPointIdentity(),
    currentViewerBinding,
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256,
    ...beliefOptions
  });
}

{
  const source = payload();
  const before = structuredClone(source);
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const belief = makeBelief(source);
  assert.equal(belief.schema, BELIEF_SCHEMA);
  assert.equal(belief.provider.id, 'veyra.opponent_runtime_state_belief');
  assert.equal(belief.provider.version, '1.29.0');
  assert.equal(belief.provider.sourceSha256, providerRow.sha256);
  assert.match(belief.provider.configSha256, /^[0-9a-f]{64}$/);
  assert.equal(belief.matchId, '7001');
  assert.deepEqual(belief.decisionCursor, { turnNo: 7, actionIndex: null, eventOrder: null });
  assert.deepEqual(belief.decisionCursorKnownness, {
    turnNo: 'observed_same_response_turn',
    actionIndex: 'not_exposed_by_current_source_contract',
    eventOrder: 'not_exposed_by_current_source_contract'
  });
  assert.equal(belief.decisionPointIdentity, null);
  assert.equal(belief.decisionPointReady, false);
  assert.equal(belief.decisionPointReadinessReason,
    'source_authenticated_exclusive_decision_cursor_producer_unavailable');
  assert.equal(belief.callerAssertedDecisionContext.status, 'unverified_caller_asserted');
  assert.equal(belief.callerAssertedDecisionContext.knownness,
    'caller_asserted_not_source_authenticated');
  assert.deepEqual(belief.callerAssertedDecisionContext.decisionCursor,
    { turnNo: 7, actionIndex: 2, eventOrder: 8 });
  assert.equal(belief.callerAssertedDecisionContext.decisionPointIdentity.schema,
    'veyra.strategic_move.decision_point_identity.r558.v1');
  assert.match(belief.decisionCursorSha256, /^[0-9a-f]{64}$/);
  assert.equal(belief.perspective.actorRef, 'ally:1');
  assert.equal(belief.perspective.actorId, 'game-client:ally:1');
  assert.equal(belief.coverage.opponentCount, 2);
  assert.equal(belief.coverage.responseBatchContiguous, true);
  assert.equal(belief.coverage.observedExchangeCount, 4);
  assert.equal(belief.coverage.decisionEligibleExchangeCount, 0);
  assert.equal(belief.coverage.currentPrivateProfilesEstablished, 0);
  assert.equal(belief.controlledActor.actorRole, 'controlled_actor');
  assert.equal(belief.controlledActor.ref, 'ally:1');
  assert.equal(belief.controlledActor.decisionTimeExchangeObservations.length, 0);
  assert.equal(belief.controlledActor.actorSkillInventory.status, 'observed_nonempty');
  assert.equal(belief.controlledActor.actorSkillInventory.skills.length, 2);
  assert.equal(belief.controlledActor.actorSkillInventory.skills[0].tokenCost.value, 0);
  assert.equal(belief.controlledActor.actorSkillInventory.skills[0].tokenCost.knownness, 'observed_numeric_zero');
  assert.equal(belief.controlledActor.actorSkillInventory.skills[1].resourceCost.value, 12);
  assert.equal(belief.controlledActor.actorSkillInventory.skills[1].requiresFullResource.value, true);
  assert.equal(belief.worldCoverage.theoreticalCount, 4);
  assert.equal(belief.worldCoverage.generatedCount, 4);
  assert.ok(belief.worlds.every(world => world.matchId === belief.matchId
    && world.decisionCursorSha256 === belief.decisionCursorSha256
    && world.controlledActorRef === belief.controlledActor.ref
    && world.controlledActorId === belief.perspective.actorId
    && world.provider.sourceSha256 === providerRow.sha256
    && world.sourceEvidenceSha256 === belief.sourceEvidence.sha256
    && world.controlledActorProfile.unitRef === belief.controlledActor.ref
    && world.controlledActorSkillInventory.inventoryRevision === belief.controlledActor.actorSkillInventory.inventoryRevision
    && world.controlledActorSkillInventory.skills.length === 2
    && world.actorProfiles[belief.controlledActor.ref]
    && JSON.stringify(world.controlledActorProfile.missingEngineFields)
      === JSON.stringify(ENGINE_PROFILE_FIELDS)
    && world.worldIdentity.worldId === world.id
    && world.worldIdentity.worldStateSha256 === world.worldStateSha256
    && world.worldIdentity.evidenceClass === 'simulator_assumption'
    && world.worldIdentity.evidenceRef === belief.sourceEvidence.responseRef
    && world.worldIdentity.evidenceSha256 === belief.sourceEvidence.sha256
    && world.worldIdentity.beliefProviderIdentity.sourceSha256 === providerRow.sha256
    && world.worldIdentity.knownnessSha256 === world.knownnessSha256
    && world.decisionPointIdentity === null
    && world.decisionCursor.actionIndex === null
    && world.decisionCursor.eventOrder === null
    && world.worldState.decisionCursorKnownness.eventOrder === 'not_exposed_by_current_source_contract'
    && world.knownnessMap.decisionCursor.actionIndex === 'not_exposed_by_current_source_contract'
    && world.knownnessMap.decisionCursor.eventOrder === 'not_exposed_by_current_source_contract'),
  'each world binds exact R558 decision identity, state/evidence/provider identity and explicit knownness');
  assert.equal(belief.authority.opponentPrivateInventoryFetched, false);
  assert.equal(belief.authority.publicWprSchemaModified, false);

  // Only the exact builder-issued object can cross the feature projector
  // boundary, and the full nested evidence graph is immutable after issuance.
  assert.ok(Object.isFrozen(belief));
  assert.ok(Object.isFrozen(belief.perspective));
  assert.ok(Object.isFrozen(belief.controlledActor));
  assert.ok(Object.isFrozen(belief.controlledActor.publicState));
  assert.ok(Object.isFrozen(belief.opponents));
  assert.ok(Object.isFrozen(belief.opponents[0].directCombatStatObservations));
  const projectedBeforeMutationAttempt = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(Reflect.set(belief.perspective, 'bindingVerified', false), false);
  assert.equal(Reflect.set(belief.opponents[0].publicState.hp, 'value', 999999), false);
  assert.deepEqual(projectOpponentRuntimeStateFeatures(belief), projectedBeforeMutationAttempt,
    'attempted nested mutation cannot change projected values after issuance');

  const clonedBelief = structuredClone(belief);
  clonedBelief.perspective.bindingVerified = true;
  clonedBelief.controlledActor.publicState.hp.value = 999999;
  assert.throws(() => projectOpponentRuntimeStateFeatures(clonedBelief),
    /exact builder-issued immutable belief snapshot/,
    'structuredClone must not carry builder issuance authority into a forged mutable belief');

  const forgedBelief = {
    ...belief,
    perspective: { ...belief.perspective, bindingVerified: true },
    controlledActor: {
      ...belief.controlledActor,
      publicState: {
        ...belief.controlledActor.publicState,
        hp: { ...belief.controlledActor.publicState.hp, value: 999999 }
      }
    }
  };
  assert.throws(() => projectOpponentRuntimeStateFeatures(forgedBelief),
    /exact builder-issued immutable belief snapshot/,
    'a caller-shaped object with a valid schema and binding flag cannot mint projector authority');

  const byRef = new Map(belief.opponents.map(unit => [unit.ref, unit]));
  const e1 = byRef.get('enemy:1');
  const e2 = byRef.get('enemy:2');
  assert.equal(e1.publicState.class.value, 'Mage');
  assert.equal(e1.publicState.hp.value, 80);
  assert.equal(e1.publicState.tokens.value, 3);
  assert.equal(e2.publicState.class.value, 'Ranger');
  assert.equal(e1.currentPrivateProfile.channels.attackCore.value, null,
    'exchange values must not become persistent current stats');
  assert.equal(e1.exchangeObservations[0].eventRef, 'live-response:7001:log:4');
  assert.equal(e1.exchangeObservations[0].responseOrdinal, 0);
  assert.equal(e1.exchangeObservations[0].actionIndex, null);
  assert.equal(e1.exchangeObservations[0].eventOrder, null);
  assert.equal(e1.exchangeObservations[0].decisionEligibility.eligibleAtDecision, false);
  assert.equal(e1.exchangeObservations[0].decisionEligibility.reason,
    'source_authenticated_per_event_cursor_producer_unavailable');
  assert.equal(e1.currentPrivateProfile.channels.attackCore.knownness, 'not_observed_as_current_profile');
  assert.equal(e1.currentPrivateProfile.loadoutRevision.knownness, 'not_exposed_in_current_source_contract');
  assert.ok(e1.unobservedPrivateDimensions.some(row => row.path === 'equipment.itemLevel'
    && row.knownness === 'not_exposed_in_current_source_contract'));

  const world = belief.worlds[0];
  assert.equal(world.worldState.controlledActorObservation.publicState.hp.value, 100);
  const enemyWorldState = world.worldState.opponents.find(row => row.unitRef === 'enemy:1');
  assert.equal(enemyWorldState.publicState.hp.value, 80);
  assert.ok(enemyWorldState.unobservedPrivateDimensions.some(row =>
    row.path === 'equipment.itemLevel'
      && row.knownness === 'not_exposed_in_current_source_contract'
      && row.value === null));
  const enemyWorldKnownness = world.knownnessMap.opponents.find(row => row.unitRef === 'enemy:1');
  assert.equal(enemyWorldKnownness.unobservedPrivateDimensions.length,
    e1.unobservedPrivateDimensions.length,
    'the knownness digest must include every unobserved private dimension, not just aggregate skill-inventory status');
  assert.ok(enemyWorldKnownness.unobservedPrivateDimensions.some(row =>
    row.path === 'pet.identity' && row.valueKnownness === 'explicit_unknown_null'));
  assert.equal(world.knownnessMap.controlledActorLoadoutRevision,
    'not_exposed_in_current_source_contract');

  // R246 current mechanic state is carried across the belief, Native roster,
  // immutable world identity and non-decision-eligible feature projection.
  // Explicit Taunt null remains observed for the expired (0, false, null) tuple.
  {
    const source = payload();
    Object.assign(source.teams.ally.players_by_num['1'], {
      chaosMarks: 0,
      stunTurns: 1,
      burnTurns: 1,
      burnDamagePenaltyActive: true,
      burnActionPending: true,
      tauntTurnsRemaining: 2,
      tauntSkipNextOwnerEnd: true,
      tauntSource: 'Rampage Howl'
    });
    Object.assign(source.teams.enemy.players_by_num['1'], {
      chaosMarks: 2,
      stunTurns: 0,
      burnTurns: 0,
      burnDamagePenaltyActive: false,
      burnActionPending: false,
      tauntTurnsRemaining: 0,
      tauntSkipNextOwnerEnd: false,
      tauntSource: null
    });
    Object.assign(source.teams.enemy.players_by_num['2'], {
      chaosMarks: 3,
      stunTurns: 2,
      burnTurns: 2,
      burnDamagePenaltyActive: true,
      burnActionPending: false,
      tauntTurnsRemaining: 1,
      tauntSkipNextOwnerEnd: false,
      tauntSource: 'Observed'
    });

    const belief = makeBelief(source);
    const allyState = belief.controlledActor.mechanicStateObservations;
    const enemyOne = belief.opponents.find(row => row.ref === 'enemy:1');
    const enemyTwo = belief.opponents.find(row => row.ref === 'enemy:2');
    assert.equal(allyState.length, 8);
    assert.deepEqual(allyState.map(row => row.value), [
      0, 1, 1, true, true, 2, true, 'Rampage Howl'
    ]);
    assert.equal(allyState.every(row => row.matchId === '7001'
      && row.turnNo === 7 && row.observedAtLogId === 5
      && row.temporalScope === 'current_same_response_roster'
      && row.sourcePath.startsWith('teams.ally.players_by_num.1.')
      && row.evidenceClass === 'observed_context'), true);
    assert.deepEqual(enemyOne.mechanicStateObservations.map(row => row.value), [
      2, 0, 0, false, false, 0, false, null
    ]);
    assert.equal(enemyOne.mechanicStateObservations[7].knownness, 'observed_explicit_null');
    assert.equal(enemyOne.engineRosterProjection.mechanicStateCoverage.complete, true);
    assert.deepEqual(enemyOne.engineRosterProjection.engineMechanicFields, {
      chaosMarks: 2,
      stunTurns: 0,
      burnTurns: 0,
      burnDamagePenaltyActive: false,
      burnActionPending: false,
      tauntTurnsRemaining: 0,
      tauntSkipNextOwnerEnd: false,
      tauntSource: null
    });
    const nativeValues = enemyOne.engineRosterProjection.nativeCombatant.observedValues;
    assert.equal(nativeValues.chaosMarks, 2);
    assert.equal(nativeValues.stunTurns, 0);
    assert.equal(nativeValues.tauntTurnsRemaining, 0);
    assert.equal(Object.hasOwn(nativeValues, 'tauntSource'), true);
    assert.equal(nativeValues.tauntSource, null);
    assert.equal(enemyOne.engineRosterProjection.nativeCombatant.sourceFieldStates.tauntSource, 'null');
    assert.equal(enemyOne.engineRosterProjection.missingRequiredFields.some(field =>
      ['chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive',
        'burnActionPending', 'tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']
        .includes(field)), false);
    assert.deepEqual(enemyTwo.engineRosterProjection.engineMechanicFields, {
      chaosMarks: 3,
      stunTurns: 2,
      burnTurns: 2,
      burnDamagePenaltyActive: true,
      burnActionPending: false,
      tauntTurnsRemaining: 1,
      tauntSkipNextOwnerEnd: false,
      tauntSource: 'Observed'
    });

    const worldEnemy = belief.worlds[0].worldState.opponents
      .find(row => row.unitRef === 'enemy:1');
    assert.equal(worldEnemy.mechanicStateObservations.length, 8);
    const knownness = belief.worlds[0].knownnessMap.opponents
      .find(row => row.unitRef === 'enemy:1').mechanics;
    assert.equal(knownness.tauntSource, 'observed_explicit_null');

    const expectedFeatures = projectOpponentRuntimeStateFeatures(belief);
    const originalArrayIterator = Array.prototype[Symbol.iterator];
    let iteratorCalls = 0;
    let features;
    try {
      Array.prototype[Symbol.iterator] = function () {
        iteratorCalls += 1;
        throw new Error('R824 mechanic-state feature projection consumed the page Array iterator');
      };
      features = projectOpponentRuntimeStateFeatures(belief);
    } finally {
      Array.prototype[Symbol.iterator] = originalArrayIterator;
    }
    assert.equal(iteratorCalls, 0,
      'the R824 projection with valid mechanic state and an R173 Native roster must be iterator-safe');
    assert.equal(JSON.stringify(features), JSON.stringify(expectedFeatures),
      'poisoned-iterator mechanic projection preserves the complete ordered feature evidence');
    const mechanicFeatures = features.features.filter(row => row.field.startsWith('mechanic_state.'));
    const statusFeatures = features.features.filter(row => row.field.startsWith('current_status.'));
    assert.equal(mechanicFeatures.length, 3 * 8);
    assert.equal(statusFeatures.length, 3 * 6);
    const expiredTauntFeature = mechanicFeatures.find(row =>
      row.actorRef === 'enemy:1' && row.field === 'mechanic_state.tauntSource');
    assert.equal(expiredTauntFeature.value, null);
    assert.equal(expiredTauntFeature.knownness, 'observed_explicit_null');
    assert.equal(expiredTauntFeature.evidenceClass, 'observed_context');
    assert.equal(expiredTauntFeature.sourceFieldState, 'null');
    assert.equal(expiredTauntFeature.decisionEligible, false);
    assert.equal(mechanicFeatures.every(row => row.decisionEligible === false
      && row.matchId === '7001' && row.turnNo === 7 && row.observedAtLogId === 5), true);
    assert.equal(features.decisionPointReady, false);
    assert.equal(features.wprReady, false,
      'current roster mechanic observations do not synthesize an exclusive owner-action cursor');
  }

  // Individually typed fields do not authorize an impossible lifecycle tuple.
  // Inconsistent Burn and Taunt groups are withdrawn atomically from Native.
  {
    const source = payload();
    Object.assign(source.teams.ally.players_by_num['1'], {
      chaosMarks: 0, stunTurns: 0,
      burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false,
      tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null
    });
    Object.assign(source.teams.enemy.players_by_num['1'], {
      chaosMarks: 1, stunTurns: 0,
      burnTurns: 0, burnDamagePenaltyActive: true, burnActionPending: false,
      tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt'
    });
    Object.assign(source.teams.enemy.players_by_num['2'], {
      chaosMarks: 2, stunTurns: 0,
      burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false,
      tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null
    });
    const belief = makeBelief(source);
    const enemy = belief.opponents.find(row => row.ref === 'enemy:1');
    const byField = new Map(enemy.mechanicStateObservations.map(row => [row.field, row]));
    for (const field of ['burnTurns', 'burnDamagePenaltyActive', 'burnActionPending']) {
      assert.equal(byField.get(field).knownness, 'inconsistent_burn_lifecycle_tuple');
      assert.equal(byField.get(field).value, null);
    }
    for (const field of ['tauntTurnsRemaining', 'tauntSkipNextOwnerEnd', 'tauntSource']) {
      assert.equal(byField.get(field).knownness, 'inconsistent_taunt_lifecycle_tuple');
      assert.equal(byField.get(field).value, null);
    }
    assert.equal(enemy.engineRosterProjection.engineMechanicFields.burnTurns, undefined);
    assert.equal(enemy.engineRosterProjection.engineMechanicFields.tauntTurnsRemaining, undefined);
    assert.ok(enemy.engineRosterProjection.missingRequiredFields.includes('burnTurns'));
    assert.ok(enemy.engineRosterProjection.missingRequiredFields.includes('tauntTurnsRemaining'));
    const features = projectOpponentRuntimeStateFeatures(belief);
    assert.equal(features.features.find(row =>
      row.actorRef === 'enemy:1' && row.field === 'mechanic_state.tauntSource').knownness,
    'inconsistent_taunt_lifecycle_tuple');
  }

  // Malformed clocks and accessor-backed adapter rows fail closed at the
  // belief boundary. The raw R246 adapter separately rejects source getters;
  // this synthetic row tests the consumer without crossing that adapter gate.
  {
    const source = payload();
    Object.assign(source.teams.ally.players_by_num['1'], {
      chaosMarks: 0, stunTurns: 0,
      burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false,
      tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null
    });
    Object.assign(source.teams.enemy.players_by_num['1'], {
      chaosMarks: 1, stunTurns: 1.5,
      burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false,
      tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: 'Taunt'
    });
    Object.assign(source.teams.enemy.players_by_num['2'], {
      chaosMarks: 2, stunTurns: 0,
      burnTurns: 0, burnDamagePenaltyActive: false, burnActionPending: false,
      tauntTurnsRemaining: 0, tauntSkipNextOwnerEnd: false, tauntSource: null
    });
    const batch = structuredClone(
      extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 })
    );
    const rosterRow = batch.rosterState.find(row => row.unitKey === 'enemy-key-1');
    const tauntRow = rosterRow.mechanicStateObservations.find(row => row.field === 'tauntSource');
    let getterCalls = 0;
    Object.defineProperty(tauntRow, 'value', {
      configurable: true,
      enumerable: true,
      get() { getterCalls += 1; return 'Taunt'; }
    });
    tauntRow.knownness = 'accessor';
    tauntRow.sourceFieldState = 'accessor';
    tauntRow.evidenceClass = 'unknown';
    assert.throws(
      () => makeBelief(source, { observationBatchOverride: batch }),
      /observationBatch must be an immutable producer-issued R246 snapshot/
    );
    assert.equal(getterCalls, 0,
      'the belief provider rejects caller-cloned observation batches before reading accessor values');
  }

  // R246 itself rejects a raw roster accessor without invoking its getter.
  {
    const source = payload();
    let getterCalls = 0;
    Object.defineProperty(source.teams.enemy.players_by_num['1'], 'tauntSource', {
      configurable: true,
      enumerable: true,
      get() { getterCalls += 1; return 'Taunt'; }
    });
    assert.throws(() => extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 }),
      /must be a data property/);
    assert.equal(getterCalls, 0);
  }

  const directStatSource = payload();
  Object.assign(directStatSource.teams.enemy.players_by_num['1'], {
    attack_core: 140, attack_core_base: 130, attack_core_effective: 135,
    equipment_attack: 26, equipment_attack_base: 22,
    defense_core: 72, defense_core_base: 68, defense_core_effective: 70,
    equipment_defense: 12, equipment_defense_base: 10,
    pet_attack: 18, pet_attack_raw_total: 20, pet_attack_contribution: 15,
    pet_defense: 0, pet_defense_raw_total: 0, pet_defense_contribution: 0
  });
  const directStatBelief = makeBelief(directStatSource);
  const directStatEnemy = directStatBelief.opponents.find(row => row.ref === 'enemy:1');
  assert.equal(directStatEnemy.directCombatStatObservations.length, 16);
  const directStatByName = new Map(directStatEnemy.directCombatStatObservations
    .map(row => [row.field, row]));
  assert.equal(directStatByName.get('attack_core_effective').value, 135);
  assert.equal(directStatByName.get('attack_core_effective').sourcePath,
    'teams.enemy.players_by_num.1.attack_core_effective');
  assert.equal(directStatByName.get('pet_defense_contribution').value, 0);
  assert.equal(directStatByName.get('pet_defense_contribution').knownness, 'observed_numeric_zero');
  assert.equal(directStatByName.get('equipment_attack_base').value, 22);
  assert.equal(directStatByName.get('equipment_attack_base').temporalScope,
    'current_same_response_roster');
  assert.equal(directStatEnemy.currentPrivateProfile.channels.attackCore.value, 135,
    'only established Engine profile fields feed the current profile');
  const directWorldEnemy = directStatBelief.worlds[0].worldState.opponents
    .find(row => row.unitRef === 'enemy:1');
  assert.equal(directWorldEnemy.directCombatStatObservations.length, 16);
  assert.equal(directWorldEnemy.directCombatStatObservations.find(row =>
    row.field === 'equipment_attack_base').value, 22);
  const directKnownness = directStatBelief.worlds[0].knownnessMap.opponents
    .find(row => row.unitRef === 'enemy:1').directCombatStats;
  assert.equal(directKnownness.length, 16);
  assert.equal(directKnownness.find(row => row.field === 'pet_defense_contribution').knownness,
    'observed_numeric',
    'the world knownness digest deliberately normalizes numeric zero and nonzero to observed numeric');

  const directStatFeatures = projectOpponentRuntimeStateFeatures(directStatBelief);
  assert.equal(directStatFeatures.schema, 'veyra.opponent_runtime_state_features.v1.13.0');
  const directFeatureRows = directStatFeatures.features.filter(row =>
    row.field.startsWith('observed_combat_stat.'));
  assert.equal(directFeatureRows.length, 3 * 16,
    'each controlled/opponent actor gets a fixed-width 16-field observation vector');
  const directFeature = (actorRef, field) => directFeatureRows.find(row =>
    row.actorRef === actorRef && row.field === 'observed_combat_stat.' + field);
  const observedAttackFeature = directFeature('enemy:1', 'attack_core_effective');
  assert.equal(observedAttackFeature.value, 135);
  assert.equal(observedAttackFeature.knownness, 'observed_numeric_positive');
  assert.equal(observedAttackFeature.presenceKnownness, 'source_field_present');
  assert.equal(observedAttackFeature.sourceFieldState, 'number_positive');
  assert.equal(observedAttackFeature.sourcePath,
    'teams.enemy.players_by_num.1.attack_core_effective');
  assert.equal(observedAttackFeature.matchId, '7001');
  assert.equal(observedAttackFeature.turnNo, 7);
  assert.equal(observedAttackFeature.observedAtLogId, 5);
  assert.equal(observedAttackFeature.temporalScope, 'current_same_response_roster');
  assert.equal(observedAttackFeature.decisionEligible, false,
    'current roster observations remain non-authoritative until the exclusive decision cursor is sourced');
  const observedZeroFeature = directFeature('enemy:1', 'pet_defense_contribution');
  assert.equal(observedZeroFeature.value, 0);
  assert.equal(observedZeroFeature.knownness, 'observed_numeric_zero');
  assert.equal(observedZeroFeature.sourceFieldState, 'number_zero');
  const absentFeature = directFeature('enemy:2', 'attack_core_effective');
  assert.equal(absentFeature.value, null);
  assert.equal(absentFeature.knownness, 'source_field_absent');
  assert.equal(absentFeature.presenceKnownness, 'source_field_absent');
  assert.equal(absentFeature.sourceFieldState, 'absent');
  assert.equal(directStatFeatures.decisionPointReady, false);
  assert.equal(directStatFeatures.wprReady, false);
  for (const secret of ['private-enemy-account-1', 'private-enemy-account-2',
    'enemy-key-1', 'enemy-key-2', 'private-actor-name']) {
    assert.equal(JSON.stringify(directStatFeatures).includes(secret), false,
      'actor-scoped direct-stat features must not expose private identifiers/names: ' + secret);
  }

  const alternateDirectStatSource = structuredClone(directStatSource);
  alternateDirectStatSource.teams.enemy.players_by_num['1'].equipment_attack_base = 23;
  const alternateDirectStatBelief = makeBelief(alternateDirectStatSource);
  assert.notEqual(directStatBelief.worlds[0].worldStateSha256,
    alternateDirectStatBelief.worlds[0].worldStateSha256,
    'an observed direct stat outside the current Engine profile subset still changes the state-world identity');
  assert.equal(directStatBelief.worlds[0].knownnessSha256,
    alternateDirectStatBelief.worlds[0].knownnessSha256,
    'changing a present direct stat value does not change field knownness');
  const alternateFeatures = projectOpponentRuntimeStateFeatures(alternateDirectStatBelief);
  const beforeFeature = directStatFeatures.features.find(row =>
    row.actorRef === 'enemy:1' && row.field === 'observed_combat_stat.equipment_attack_base');
  const afterFeature = alternateFeatures.features.find(row =>
    row.actorRef === 'enemy:1' && row.field === 'observed_combat_stat.equipment_attack_base');
  assert.equal(beforeFeature.value, 22);
  assert.equal(afterFeature.value, 23,
    'same-actor runtime feature values update when the exact same-response field changes');

  const e1Exchange = e1.exchangeObservations.at(-1);
  const e2Exchange = e2.exchangeObservations.at(-1);
  assert.equal(e1Exchange.temporalScope, 'this_exchange_only');
  assert.equal(e1Exchange.currentStatsPromotion,
    'forbidden_without_newer_observation_or_explicit_state_rule');
  assert.equal(e1Exchange.channels.attackCore.value, 80);
  assert.equal(e1Exchange.channels.attackEquipment.value, 22);
  assert.equal(e1Exchange.channels.petAttackRaw.value, 9);
  assert.equal(e1Exchange.channels.petAttackContribution.knownness, 'not_projected_for_exchange_role');
  assert.equal(e1Exchange.channels.petDefenseContribution.value, 0);
  assert.equal(e1Exchange.channels.petDefenseContribution.knownness, 'observed_numeric_zero');
  assert.equal(e1Exchange.exchangeResolution.skillMultiplier.value, 1.25);
  assert.equal(e1Exchange.exchangeResolution.criticalTriggered.knownness, 'observed_boolean_false');
  assert.equal(e2Exchange.channels.attackCore.value, 170);
  assert.equal(e2Exchange.channels.attackEquipment.value, 55);
  assert.equal(e2Exchange.channels.petAttackContribution.value, 25);
  assert.equal(e2Exchange.channels.defenseCore.value, 44);
  assert.equal(e2Exchange.channels.petDefenseRaw.value, 8);

  assert.deepEqual(e1.latentAlternatives.map(row => row.kind), [
    'unknown_current_profile',
    'conditional_latest_exchange_profile'
  ]);
  assert.equal(e1.latentAlternatives[0].evidenceClass, 'unknown');
  assert.equal(e1.latentAlternatives[0].profileValues.attackCore, undefined);
  assert.ok(e1.latentAlternatives[0].missingEngineFields.includes('petAttackContribution'));
  assert.equal(e1.latentAlternatives[0].simulatable, false);
  assert.equal(e1.latentAlternatives[0].probability, null);
  assert.equal(e1.latentAlternatives[0].probabilityStatus, 'uncalibrated_not_assigned');
  const conditionalLatest = e1.latentAlternatives[1];
  assert.equal(conditionalLatest.evidenceClass, 'simulator_assumption');
  assert.equal(conditionalLatest.selectionBasis,
    'highest_log_id_per_missing_field_with_role_lexicographic_tiebreak_not_authenticated_event_order');
  assert.equal(conditionalLatest.sourceEventChronologyAuthenticated, false);
  assert.equal(conditionalLatest.decisionEligible, false);
  assert.equal(conditionalLatest.probability, null);
  assert.equal(conditionalLatest.probabilityStatus, 'uncalibrated_not_assigned');
  assert.ok(conditionalLatest.selectedLogIds.length > 0);
  assert.ok(conditionalLatest.missingEngineFields.includes('petAttackContribution'));

  const features = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(features.schema, 'veyra.opponent_runtime_state_features.v1.13.0');
  assert.equal(features.provider.sourceSha256, providerRow.sha256);
  assert.deepEqual(features.decisionCursor, belief.decisionCursor);
  assert.ok(features.features.some(row => row.actorRef === 'ally:1'
    && row.field === 'actor_skill.0.tokenCost'
    && row.value === 0 && row.knownness === 'observed_numeric_zero'));
  assert.ok(features.features.some(row => row.actorRef === 'enemy:1'
    && row.field === 'private_skill_inventory.status'
    && row.knownness === 'not_observed_private_opponent_inventory'));
  assert.equal(features.features.some(row => row.field.startsWith('exchange.')
    || row.field.startsWith('exchange_resolution.') || row.field.startsWith('exchange_context.')), false,
  'formula outcomes without source-authenticated event chronology remain historical-only');
  assert.equal(features.wprReady, false);
  assert.equal(features.decisionPointReady, false);
  assert.equal(features.decisionPointIdentity, null);
  assert.equal(features.wprReadinessReason,
    'source_authenticated_exclusive_decision_cursor_producer_unavailable');
  assert.equal(features.worldObservations.length, 0);
  assert.equal(JSON.stringify(features).includes('pre_action_exclusive'), false,
    'unverified caller cursors must not produce an exclusive pre-action cutoff');
  assert.ok(features.features.some(row => row.actorRef === 'enemy:1'
    && row.field === 'private.attackCore' && row.value === null
    && row.knownness === 'not_observed_as_current_profile'));

  const serialized = JSON.stringify(belief);
  for (const secret of ['private-enemy-account-1', 'private-enemy-account-2',
    'controlled-user', 'private-actor-name', 'private-target-name',
    'enemy-key-1', 'enemy-key-2', 'rawFormula']) {
    assert.equal(serialized.includes(secret), false, 'private IDs, names and raw formula must not escape: ' + secret);
  }
  assert.deepEqual(source, before, 'belief projection must not mutate the response');
  assert.equal(batch.attackObservations.length, 2);
}


{
  // R420 descriptor fields are same-response controlled-actor observations.
  // These synthetic descriptor values exercise the projection contract only;
  // they do not establish mechanic semantics, action legality or acceptance.
  const descriptorSource = payload({
    skillInventory: [{
      id: 'live-skill-1',
      name: 'Slash',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: false,
      advanced_skill_id: 0,
      skill_numeric_id: 117,
      type: 'attack',
      effect_id: 902,
      rate: 0.25,
      free_token_chance: 0.15,
      free_token_chance_mode: 'per_hit',
      advanced_effect_json: { kind: 'synthetic_effect_descriptor', multiplier: 1.25 },
      charges_remaining: null,
      available: true,
      allowed_modes: ['ranked', 'duel'],
      mystery_descriptor_flag: true
    }]
  });
  const before = structuredClone(descriptorSource);
  const belief = makeBelief(descriptorSource);
  const features = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(features.schema, 'veyra.opponent_runtime_state_features.v1.13.0');

  const row = (actorRef, field) => features.features.find(item =>
    item.actorRef === actorRef && item.field === field);
  const freeTokenChance = row('ally:1', 'actor_skill.0.descriptor.freeTokenChance');
  assert.equal(freeTokenChance.value, 0.15);
  assert.equal(freeTokenChance.knownness, 'observed_numeric');
  assert.equal(freeTokenChance.sourceField, 'free_token_chance');
  assert.equal(freeTokenChance.sourcePath, 'me.skills[0].free_token_chance');
  assert.equal(freeTokenChance.matchId, '7001');
  assert.equal(freeTokenChance.turnNo, 7);
  assert.equal(freeTokenChance.observedAtLogId, 5);
  assert.equal(freeTokenChance.temporalScope, 'current_same_response_actor_inventory');
  assert.equal(freeTokenChance.evidenceClass, 'observed_context');
  assert.equal(freeTokenChance.evidenceRef,
    'live-response:7001:me.skills@last_log_id:5');
  assert.equal(freeTokenChance.sourceActorRef, 'ally:ally-key-1');
  assert.equal(freeTokenChance.sourceActorUnitKey, 'ally-key-1');
  assert.equal(freeTokenChance.sourceActorSide, 'ally');
  assert.equal(freeTokenChance.decisionEligible, false);
  assert.equal(freeTokenChance.serverActionAcceptance, 'not_established_by_skill_descriptor');

  const explicitNull = row('ally:1', 'actor_skill.0.descriptor.chargesRemaining');
  assert.equal(explicitNull.value, null);
  assert.equal(explicitNull.knownness, 'explicit_null');
  assert.equal(explicitNull.sourceField, 'charges_remaining');
  assert.equal(explicitNull.sourcePath, 'me.skills[0].charges_remaining');
  assert.equal(explicitNull.sourceWireState, 'null');

  const absentCooldown = row('ally:1', 'actor_skill.0.descriptor.cooldownRemaining');
  assert.equal(absentCooldown.value, null);
  assert.equal(absentCooldown.knownness, 'source_field_absent');
  assert.equal(absentCooldown.sourceField, null);
  assert.equal(absentCooldown.sourcePath, 'me.skills[0].cooldown_remaining');
  assert.equal(absentCooldown.sourceWireState, 'absent');

  const availableTrue = row('ally:1', 'actor_skill.0.descriptor.available');
  assert.equal(availableTrue.value, true);
  assert.equal(availableTrue.knownness, 'observed_boolean_true');
  assert.equal(availableTrue.sourceWireState, 'boolean_true');
  assert.equal(availableTrue.decisionEligible, false);

  const advancedEffect = row('ally:1', 'actor_skill.0.descriptor.advancedEffectJson');
  assert.deepEqual(advancedEffect.value, {
    kind: 'synthetic_effect_descriptor', multiplier: 1.25
  });
  assert.equal(advancedEffect.knownness, 'observed_nonempty_object');
  assert.equal(advancedEffect.sourcePath, 'me.skills[0].advanced_effect_json');

  const allowedModes = row('ally:1', 'actor_skill.0.descriptor.allowedModes');
  assert.deepEqual(allowedModes.value, ['duel', 'ranked'],
    'R420 canonicalizes descriptor mode arrays lexically before feature projection');
  assert.equal(allowedModes.knownness, 'observed_nonempty_array');

  const unmodeled = row('ally:1', 'actor_skill.0.descriptor.unmodeledSourceFields');
  assert.ok(unmodeled.value.includes('mystery_descriptor_flag'));
  assert.equal(unmodeled.knownness, 'observed_nonempty_array');
  assert.equal(unmodeled.decisionEligible, false);

  const descriptorFeatures = features.features.filter(item =>
    item.field.startsWith('actor_skill.0.descriptor.'));
  assert.ok(descriptorFeatures.length >= 20);
  assert.equal(descriptorFeatures.every(item => item.actorRef === 'ally:1'
    && item.actorRole === 'controlled_actor'
    && item.temporalScope === 'current_same_response_actor_inventory'
    && ['observed_context', 'unknown'].includes(item.evidenceClass)
    && item.evidenceRef === 'live-response:7001:me.skills@last_log_id:5'
    && item.sourceActorRef === 'ally:ally-key-1'
    && item.sourceActorUnitKey === 'ally-key-1'
    && item.sourceActorSide === 'ally'
    && item.decisionEligible === false
    && item.serverActionAcceptance === 'not_established_by_skill_descriptor'), true);

  assert.equal(features.features.some(item => item.actorRef !== 'ally:1'
    && item.field.startsWith('actor_skill.')), false,
  'private descriptor features must never be projected for teammates or opponents');
  assert.ok(row('enemy:1', 'private_skill_inventory.status'));
  assert.equal(row('enemy:1', 'private_skill_inventory.status').knownness,
    'not_observed_private_opponent_inventory');

  assert.equal(features.decisionPointReady, false);
  assert.equal(features.wprReady, false);
  assert.equal(features.decisionPointIdentity, null);
  assert.equal(features.worldObservations.length, 0);
  assert.equal(descriptorFeatures.some(item => item.decisionEligible === true), false,
    'descriptor observations must not become decision-time eligibility evidence');
  assert.deepEqual(descriptorSource, before,
    'descriptor feature projection must not mutate the source response');
}


// R422 v2 source-wire labels survive the complete normalizer -> belief ->
// world digest -> feature projection path without becoming legal evidence.
{
  const source = payload({
    skillInventory: [{
      id: 'wire-skill-1',
      name: 'Wire State Probe',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: false,
      advanced_skill_id: 0,
      cooldown_remaining: 0,
      charges_remaining: undefined,
      available: false
    }]
  });
  const belief = makeBelief(source);
  const features = projectOpponentRuntimeStateFeatures(belief);
  const row = field => features.features.find(item =>
    item.actorRef === 'ally:1' && item.field === 'actor_skill.0.descriptor.' + field);

  const cooldown = row('cooldownRemaining');
  assert.equal(cooldown.value, 0);
  assert.equal(cooldown.knownness, 'observed_numeric_zero');
  assert.equal(cooldown.sourceWireState, 'number_zero');
  assert.equal(cooldown.decisionEligible, false);

  const charges = row('chargesRemaining');
  assert.equal(charges.value, null);
  assert.equal(charges.knownness, 'explicit_undefined');
  assert.equal(charges.sourceWireState, 'undefined');
  assert.equal(charges.evidenceClass, 'unknown');
  assert.equal(charges.decisionEligible, false);

  const available = row('available');
  assert.equal(available.value, false);
  assert.equal(available.knownness, 'observed_boolean_false');
  assert.equal(available.sourceWireState, 'boolean_false');
  assert.equal(available.decisionEligible, false);
  assert.equal(available.serverActionAcceptance, 'not_established_by_skill_descriptor');

  const digestFields = belief.worlds[0].knownnessMap.controlledActorSkills.skills[0]
    .descriptorMetadata.fields;
  assert.equal(digestFields.cooldownRemaining.sourceWireState, 'number_zero');
  assert.equal(digestFields.chargesRemaining.sourceWireState, 'undefined');
  assert.equal(digestFields.available.sourceWireState, 'boolean_false');

  const conflictSource = payload({
    skillInventory: [{
      id: 'alias-skill-1',
      name: 'Alias Conflict Probe',
      target: 'enemy',
      cost: 0,
      resource_cost: 0,
      requires_full_resource: false,
      advanced_skill_id: 0,
      cooldown_remaining: 1,
      cooldownRemaining: 2,
      charges_remaining: 1,
      available: true
    }]
  });
  const conflictBelief = makeBelief(conflictSource);
  const conflictFeatures = projectOpponentRuntimeStateFeatures(conflictBelief);
  const conflict = conflictFeatures.features.find(item =>
    item.actorRef === 'ally:1' && item.field === 'actor_skill.0.descriptor.cooldownRemaining');
  assert.equal(conflict.value, null,
    'ambiguous cooldown aliases are withheld rather than choosing a plausible numeric value');
  assert.equal(conflict.knownness, 'conflicting_source_aliases');
  assert.equal(conflict.sourceWireState, 'multiple_aliases');
  assert.equal(conflict.evidenceClass, 'unknown');
  assert.equal(conflict.decisionEligible, false);

  // Two distinct inherited aliases are visible to R420's descriptor-chain
  // knownness scan but intentionally absent from Object.keys/rawDescriptor.
  // R824 must retain the conflict as unknown, non-decision-eligible state.
  const inheritedAliasParent = Object.create(null);
  Object.defineProperty(inheritedAliasParent, 'cooldownRemaining', {
    value: 4, enumerable: true
  });
  const inheritedAliasChild = Object.create(inheritedAliasParent);
  Object.defineProperty(inheritedAliasChild, 'cooldown_remaining', {
    value: 3, enumerable: true
  });
  const inheritedAliasSkill = Object.create(inheritedAliasChild);
  Object.defineProperties(inheritedAliasSkill, {
    id: { value: 'inherited-alias-skill-1', enumerable: true },
    name: { value: 'Inherited Alias Probe', enumerable: true },
    target: { value: 'enemy', enumerable: true },
    cost: { value: 0, enumerable: true },
    resource_cost: { value: 0, enumerable: true },
    requires_full_resource: { value: false, enumerable: true },
    advanced_skill_id: { value: 0, enumerable: true }
  });
  const inheritedAliasBelief = makeBelief(payload({ skillInventory: [inheritedAliasSkill] }));
  const inheritedAliasFeature = projectOpponentRuntimeStateFeatures(inheritedAliasBelief)
    .features.find(item => item.actorRef === 'ally:1'
      && item.field === 'actor_skill.0.descriptor.cooldownRemaining');
  assert.equal(inheritedAliasFeature.value, null);
  assert.equal(inheritedAliasFeature.knownness, 'conflicting_source_aliases');
  assert.equal(inheritedAliasFeature.sourceWireState, 'multiple_aliases');
  assert.equal(inheritedAliasFeature.evidenceClass, 'unknown');
  assert.equal(inheritedAliasFeature.decisionEligible, false);
  assert.equal(inheritedAliasBelief.controlledActor.actorSkillInventory.skills[0]
    .descriptorMetadata.fields.cooldownRemaining.sourceWireState, 'multiple_aliases');
}


// Versioned feature and knownness outputs remain bound to the current provider.
{
  const original = makeBelief(payload());
  const changed = makeBelief(payload({ changed: true }));
  const before = original.opponents.find(unit => unit.ref === 'enemy:1');
  const after = changed.opponents.find(unit => unit.ref === 'enemy:1');
  assert.notEqual(before.currentPrivateProfile.profileEvidenceRevision,
    after.currentPrivateProfile.profileEvidenceRevision,
    'changed same-actor event values invalidate the previous evidence revision');
  assert.notEqual(before.exchangeObservations[0].channels.attackEquipment.value,
    after.exchangeObservations[0].channels.attackEquipment.value);
  assert.notEqual(before.exchangeObservations[0].channels.petAttackRaw.value,
    after.exchangeObservations[0].channels.petAttackRaw.value);
  assert.equal(before.currentPrivateProfile.channels.attackEquipment.value, null);
  assert.equal(after.currentPrivateProfile.channels.attackEquipment.value, null,
    'new exchange evidence must not become a persistent current profile');
  assert.ok(original.sourceEvidence.evidenceRefs.includes(
    'live-response:7001:me.skills@last_log_id:5'),
  'same-response authorized actor skill inventory must have its own provenance reference');
  assert.equal(after.currentPrivateProfile.loadoutRevision.knownness,
    'not_exposed_in_current_source_contract',
    'an exchange-evidence revision must not be renamed into a verified loadout revision');
}

{
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const base = {
    matchId: 7001,
    currentViewerBinding: makeR244CurrentViewerBinding(source),
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  };
  assert.throws(() => buildOpponentRuntimeStateBelief({
    ...base, decisionCursor: { turnNo: 6, actionIndex: 2, eventOrder: 8 }
  }), /decisionCursor\.turnNo must match/);
  assert.throws(() => buildOpponentRuntimeStateBelief({
    ...base, decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    providerSourceSha256: 'invalid'
  }), /providerSourceSha256 must be/);
  assert.throws(() => buildOpponentRuntimeStateBelief({
    ...base, decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: { ...base.currentViewerBinding, currentViewerTurnVerified: false }
  }), /currentViewerBinding\.currentViewerTurnVerified must match its normalizer-owned R244 value/);

  const bounded = buildOpponentRuntimeStateBelief({
    ...base, decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 }, maxWorlds: 2
  });
  assert.equal(bounded.worldCoverage.status, 'incomplete_product_not_enumerated');
  assert.equal(bounded.worldCoverage.generatedCount, 0);
  assert.equal(bounded.worldCoverage.theoreticalCount, 4);
  assert.equal(bounded.worldCoverage.omittedCount, 4);

  const factorized = buildOpponentRuntimeStateBelief({
    ...base, decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 }, maxWorlds: 3
  });
  assert.equal(factorized.worldCoverage.status, 'factorized_single_factor');
  assert.equal(factorized.worldCoverage.design, 'one_factor_at_a_time');
  assert.equal(factorized.worldCoverage.completeEnumeration, false);
  assert.equal(factorized.worldCoverage.theoreticalCount, 4);
  assert.equal(factorized.worldCoverage.generatedCount, 3);
  assert.equal(factorized.worldCoverage.singleFactorRequiredCount, 3);
  assert.equal(factorized.worldCoverage.singleFactorWorldCount, 2);
  assert.equal(factorized.worldCoverage.factorCount, 2);
  assert.equal(factorized.worldCoverage.omittedInteractionCount, 1,
    'the joint change across both opponents remains explicitly omitted');
  assert.equal(factorized.worldCoverage.interactionCoverage, 'not_enumerated');
  assert.equal(factorized.worldCoverage.omittedCount, 1);
  assert.equal(factorized.worldCoverage.likelihoodsAssigned, false);
  assert.equal(factorized.worldCoverage.factorCoverage.length, 2);

  const factorizedBaseline = new Map(factorized.worlds[0].alternatives.map(row =>
    [row.unitRef, row.alternativeId]));
  for (const factor of factorized.worldCoverage.factorCoverage) {
    assert.equal(factor.baselineAlternativeId, factorizedBaseline.get(factor.unitRef));
    assert.equal(factor.coveredAlternativeIds.length, factor.alternativeCount);
    assert.deepEqual(factor.omittedAlternativeIds, [],
      'every single-actor alternative is included in the marginal design');
  }
  for (let worldIndex = 0; worldIndex < factorized.worlds.length; worldIndex += 1) {
    const world = factorized.worlds[worldIndex];
    const changedFactors = world.alternatives.filter(row =>
      row.alternativeId !== factorizedBaseline.get(row.unitRef));
    assert.equal(changedFactors.length, worldIndex === 0 ? 0 : 1,
      'each non-baseline world varies exactly one opponent actor');
    assert.equal(world.probability, null);
    assert.equal(world.probabilityStatus, 'uncalibrated_not_assigned');
    assert.equal(world.decisionPointIdentity, null);
  }
  assert.equal(factorized.decisionPointReady, false);
  assert.equal(factorized.worlds.every(world => world.decisionPointIdentity === null), true);
  const factorizedFeatures = projectOpponentRuntimeStateFeatures(factorized);
  assert.equal(factorizedFeatures.schema, 'veyra.opponent_runtime_state_features.v1.13.0');
  assert.equal(factorizedFeatures.wprReady, false);
  assert.equal(factorizedFeatures.likelihoodsAssigned, false);
}

{
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 2 });
  const belief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: makeR244CurrentViewerBinding(source),
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  });
  assert.equal(belief.coverage.responseBatchContiguous, false);
  assert.equal(belief.coverage.responseBatchStatus, 'response_batch_has_cursor_gaps');
  const enemy = belief.opponents.find(unit => unit.ref === 'enemy:1');
  assert.equal(enemy.latentAlternatives.length, 1,
    'a response gap cannot create an event-derived carry-forward alternative');
  assert.equal(enemy.exchangeObservations[0].decisionEligibility.eligibleAtDecision, false);
  assert.equal(enemy.decisionTimeExchangeObservations.length, 0);
}

{
  const source = payload();
  const enemy = source.teams.enemy.players_by_num['1'];
  Object.assign(enemy, {
    attack_core_effective: 77,
    equipment_attack: 19,
    pet_attack_contribution: 8,
    defense_core_effective: 63,
    equipment_defense: 17,
    pet_defense_contribution: 4,
    pet_defense_raw_total: 5
  });
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const belief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: makeR244CurrentViewerBinding(source),
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  });
  const enemyOne = belief.opponents.find(unit => unit.ref === 'enemy:1');
  assert.equal(enemyOne.currentPrivateProfile.status, 'complete_same_response_profile');
  assert.deepEqual(enemyOne.currentPrivateProfile.profileValues, {
    attackCore: 77,
    attackEquipment: 19,
    petAttackContribution: 8,
    defenseCore: 63,
    defenseEquipment: 17,
    petDefenseContribution: 4,
    petDefenseRaw: 5
  });
  assert.equal(enemyOne.currentPrivateProfile.channels.attackEquipment.sourcePath,
    'teams.enemy.players_by_num.1.equipment_attack');
  assert.equal(enemyOne.currentPrivateProfile.channels.attackEquipment.temporalScope,
    'current_same_response_roster');
  assert.equal(enemyOne.currentPrivateProfile.loadoutRevision.knownness,
    'not_exposed_in_current_source_contract');
  assert.equal(enemyOne.latentAlternatives[0].profileComplete, true,
    'all seven established current-profile channels are present');
  assert.equal(enemyOne.engineRosterProjection.engineRosterReady, false,
    'a complete combat-stat profile does not replace missing Native roster/resource/status inputs');
  assert.ok(enemyOne.engineRosterProjection.missingRequiredFields.length > 0);
  assert.equal(enemyOne.latentAlternatives[0].simulatable, false,
    'the opponent must not be simulated until the complete Native roster contract is met');
}

{
  const emptySkillBelief = makeBelief(payload({ skillInventory: [] }));
  assert.equal(emptySkillBelief.controlledActor.actorSkillInventory.status, 'observed_empty');
  const missingSkillBelief = makeBelief(payload(), { includeSkillInventory: false });
  assert.equal(missingSkillBelief.controlledActor.actorSkillInventory.status,
    'not_supplied_to_belief_provider');
  assert.equal(missingSkillBelief.controlledActor.actorSkillInventory.knownness, 'unknown');

  // A caller-supplied inventory object is not an R244 capability. It must
  // remain ignored unless the exact response's normalizer-issued state is
  // provided, even when the forged sidecar contains plausible source labels.
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const forgedInventoryBelief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: {
      unitKey: 'ally-key-1',
      side: 'ally',
      currentViewerTurnVerified: true,
      source: 'r244_same_response_turn_binding',
      skillInventoryObservation: { ...makeActorSkillInventory(), matchId: 7002 }
    },
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  });
  assert.equal(forgedInventoryBelief.controlledActor, null,
    'caller hints must never be emitted as an authenticated controlledActor');
  assert.equal(forgedInventoryBelief.callerAssertedPerspectiveHint.actorRole,
    'unbound_perspective_hint');
  assert.equal(forgedInventoryBelief.callerAssertedPerspectiveHint.ref, 'ally:1');
  assert.equal(forgedInventoryBelief.callerAssertedPerspectiveHint.side, 'ally');
  assert.equal(forgedInventoryBelief.callerAssertedPerspectiveHint.actorId, null);
  assert.equal(forgedInventoryBelief.callerAssertedPerspectiveHint.bindingVerified, false);
  assert.equal(Object.hasOwn(forgedInventoryBelief.callerAssertedPerspectiveHint, 'actorSkillInventory'), false);
  assert.equal(Object.hasOwn(forgedInventoryBelief.callerAssertedPerspectiveHint, 'currentPrivateProfile'), false);
  assert.equal(forgedInventoryBelief.perspective.actorRef, null);
  assert.equal(forgedInventoryBelief.perspective.actorId, null);
  assert.equal(forgedInventoryBelief.perspective.side, null);
  assert.equal(forgedInventoryBelief.perspective.bindingVerified, false);
  assert.equal(forgedInventoryBelief.teammates.length, 0);
  assert.equal(forgedInventoryBelief.opponents.length, 0);
  assert.equal(forgedInventoryBelief.worlds.length, 0);
  assert.equal(forgedInventoryBelief.coverage.teammateCount, 0);
  assert.equal(forgedInventoryBelief.coverage.opponentCount, 0);
  assert.equal(forgedInventoryBelief.coverage.currentPrivateProfilesEstablished, 0);
  assert.equal(forgedInventoryBelief.coverage.unobservedPrivateDimensionsPerOpponent, 0);
  assert.equal(forgedInventoryBelief.callerAssertedDecisionContext.status,
    'unbound_current_viewer_context');
  assert.throws(() => projectOpponentRuntimeStateFeatures(forgedInventoryBelief),
    /public opponent features require a normalizer-bound current-viewer perspective/);
}

{
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  assert.throws(() => buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: makeR244CurrentViewerBinding(source),
    observationBatch: batch,
    eventCursorBindings: [{
      source: 'r541_validated_event_cursor_binding',
      matchId: '7001',
      logId: 5,
      turnNo: 7,
      actionIndex: 1,
      eventOrder: 1,
      actorUnitKey: 'enemy-key-2',
      actorSide: 'enemy',
      targetUnitKey: 'ally-key-1',
      targetSide: 'ally',
      evidenceRef: 'live-response:7001:log:5',
      evidenceSha256: 'a'.repeat(64)
    }],
    providerSourceSha256: providerRow.sha256
  }), /caller-supplied per-event cursor bindings are not trusted/,
  'a caller-computable digest cannot authenticate an event chronology');
}

{
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const shared = {
    matchId: 7001,
    currentViewerBinding: makeR244CurrentViewerBinding(source),
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  };
  const assertedOne = buildOpponentRuntimeStateBelief({
    ...shared,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 }
  });
  const assertedTwo = buildOpponentRuntimeStateBelief({
    ...shared,
    decisionCursor: { turnNo: 7, actionIndex: 99, eventOrder: 999 }
  });
  assert.equal(assertedOne.decisionPointReady, false);
  assert.equal(assertedTwo.decisionPointReady, false);
  assert.deepEqual(assertedOne.decisionCursor, assertedTwo.decisionCursor);
  assert.equal(assertedOne.decisionCursorSha256, assertedTwo.decisionCursorSha256);
  assert.equal(assertedOne.sourceEvidence.sha256, assertedTwo.sourceEvidence.sha256,
    'caller-asserted action/event order must not influence the source evidence identity');
  assert.deepEqual(assertedOne.decisionCursorKnownness, {
    turnNo: 'observed_same_response_turn',
    actionIndex: 'not_exposed_by_current_source_contract',
    eventOrder: 'not_exposed_by_current_source_contract'
  });
}

{
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  assert.throws(() => buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    decisionPointIdentity: {
      ...makeDecisionPointIdentity(),
      actorId: 'game-client:ally:2'
    },
    currentViewerBinding: makeR244CurrentViewerBinding(source),
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  }), /decisionPointIdentity must be the exact R558/);
}

{
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  assert.throws(() => buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    decisionPointIdentity: {
      ...makeDecisionPointIdentity(),
      decisionCursor: { turnNo: 7, actionIndex: 3, eventOrder: 9 }
    },
    currentViewerBinding: makeR244CurrentViewerBinding(source),
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  }), /decisionPointIdentity must be the exact R558/);
}

{
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const noBinding = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: makeR244CurrentViewerBinding(source),
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  });
  const enemyOne = noBinding.opponents.find(unit => unit.ref === 'enemy:1');
  assert.equal(enemyOne.exchangeObservations[0].decisionEligibility.eligibleAtDecision, false);
  assert.equal(enemyOne.exchangeObservations[0].decisionEligibility.reason,
    'source_authenticated_per_event_cursor_producer_unavailable');
  assert.equal(enemyOne.decisionTimeExchangeObservations.length, 0);
  assert.equal(noBinding.coverage.decisionEligibleExchangeCount, 0);
  const noLeakFeatures = projectOpponentRuntimeStateFeatures(noBinding);
  assert.equal(noLeakFeatures.features.some(row => row.field.startsWith('exchange.')
    || row.field.startsWith('exchange_resolution.')
    || row.field.startsWith('exchange_context.')), false);
  assert.equal(noBinding.decisionPointReady, false);
  assert.equal(noBinding.callerAssertedDecisionContext.status, 'not_supplied');
  assert.equal(noLeakFeatures.wprReady, false);
  assert.equal(noLeakFeatures.worldObservations.length, 0,
    'a belief without an exact R558 decision-point identity is not WPR-ready');
}

{
  const baseline = makeBelief(payload());
  const changedPublicSource = payload();
  changedPublicSource.teams.enemy.players_by_num['1'].hp = 79;
  const changedPublicState = makeBelief(changedPublicSource);
  const baselineWorld = baseline.worlds[0];
  const changedWorld = changedPublicState.worlds[0];
  assert.notEqual(baseline.sourceEvidence.sha256, changedPublicState.sourceEvidence.sha256,
    'source evidence must bind current public roster values, not only field knownness');
  assert.notEqual(baselineWorld.worldStateSha256, changedWorld.worldStateSha256,
    'the exact state-world digest must change when an observed opponent HP value changes');
  assert.notEqual(baselineWorld.id, changedWorld.id,
    'a changed public state must not alias the previous world identity');
  assert.equal(baselineWorld.knownnessSha256, changedWorld.knownnessSha256,
    'changing a value without changing field presence/type leaves the knownness identity stable');
  assert.equal(baselineWorld.worldState.opponents.find(row => row.unitRef === 'enemy:1')
    .publicState.hp.value, 80);
  assert.equal(changedWorld.worldState.opponents.find(row => row.unitRef === 'enemy:1')
    .publicState.hp.value, 79);
}

{
  const source = payload();
  // Make the original response malformed before R246 takes its immutable,
  // capability-issued snapshot. Mutating a detached copy of that snapshot
  // must not create a counterfeit observation batch.
  source.new_logs[0].details.formula.pet_defense_contribution = '0';
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const belief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: null, eventOrder: 8 },
    currentViewerBinding: makeR244CurrentViewerBinding(source),
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  });
  const enemyOne = belief.opponents.find(unit => unit.ref === 'enemy:1');
  assert.equal(enemyOne.exchangeObservations[0].channels.petDefenseContribution.knownness,
    'malformed_numeric_string_or_text');
  assert.equal(enemyOne.exchangeObservations[0].channels.petDefenseContribution.value, null);
}


// Current same-response profiles are actor-local. These synthetic direct-row
// fixtures exercise the adapter contract only; they do not assert equipment
// item levels, pet identity/level/traits or a source-exposed loadout revision.
{
  const source = payload();
  const enemyOneRow = source.teams.enemy.players_by_num['1'];
  const enemyTwoRow = source.teams.enemy.players_by_num['2'];
  Object.assign(enemyOneRow, {
    attack_core_effective: 111,
    equipment_attack: 21,
    pet_attack_contribution: 6,
    defense_core_effective: 61,
    equipment_defense: 11,
    pet_defense_contribution: 0,
    pet_defense_raw_total: 2
  });
  Object.assign(enemyTwoRow, {
    attack_core_effective: 222,
    equipment_attack: 42,
    pet_attack_contribution: 12,
    defense_core_effective: 82,
    equipment_defense: 22,
    pet_defense_contribution: 9,
    pet_defense_raw_total: 18
  });

  const baseline = makeBelief(source);
  const enemyOne = baseline.opponents.find(unit => unit.ref === 'enemy:1');
  const enemyTwo = baseline.opponents.find(unit => unit.ref === 'enemy:2');
  assert.equal(enemyOne.currentPrivateProfile.status, 'complete_same_response_profile');
  assert.equal(enemyTwo.currentPrivateProfile.status, 'complete_same_response_profile');
  assert.deepEqual(enemyOne.currentPrivateProfile.profileValues, {
    attackCore: 111,
    attackEquipment: 21,
    petAttackContribution: 6,
    defenseCore: 61,
    defenseEquipment: 11,
    petDefenseContribution: 0,
    petDefenseRaw: 2
  });
  assert.deepEqual(enemyTwo.currentPrivateProfile.profileValues, {
    attackCore: 222,
    attackEquipment: 42,
    petAttackContribution: 12,
    defenseCore: 82,
    defenseEquipment: 22,
    petDefenseContribution: 9,
    petDefenseRaw: 18
  });
  assert.equal(enemyOne.currentPrivateProfile.channels.attackEquipment.sourcePath,
    'teams.enemy.players_by_num.1.equipment_attack');
  assert.equal(enemyTwo.currentPrivateProfile.channels.attackEquipment.sourcePath,
    'teams.enemy.players_by_num.2.equipment_attack');
  assert.notEqual(enemyOne.currentPrivateProfile.profileEvidenceRevision,
    enemyTwo.currentPrivateProfile.profileEvidenceRevision,
    'two actors with different same-response values must not share a profile evidence revision');
  assert.equal(enemyOne.currentPrivateProfile.profileEvidenceRevisionMeaning,
    'hash_of_same_response_profile_values_not_a_loadout_revision');
  assert.equal(enemyTwo.currentPrivateProfile.loadoutRevision.value, null);
  assert.equal(enemyTwo.currentPrivateProfile.loadoutRevision.knownness,
    'not_exposed_in_current_source_contract');
  assert.equal(baseline.controlledActor.currentPrivateProfile.status,
    'not_established_by_current_roster',
    'the opponent profile must never be borrowed for the controlled actor');
  assert.deepEqual(baseline.controlledActor.currentPrivateProfile.profileValues, {});

  // A change to only enemy:2 updates only that actor's profile-evidence hash.
  // The other opponent retains its exact values and revision; neither change
  // fabricates a source loadout revision or changes value-independent knownness.
  const changedSource = structuredClone(source);
  Object.assign(changedSource.teams.enemy.players_by_num['2'], {
    equipment_attack: 47,
    pet_defense_contribution: 13
  });
  const changed = makeBelief(changedSource);
  const unchangedEnemyOne = changed.opponents.find(unit => unit.ref === 'enemy:1');
  const changedEnemyTwo = changed.opponents.find(unit => unit.ref === 'enemy:2');
  assert.equal(unchangedEnemyOne.currentPrivateProfile.profileEvidenceRevision,
    enemyOne.currentPrivateProfile.profileEvidenceRevision,
    'another actor profile change must not invalidate this actor evidence revision');
  assert.deepEqual(unchangedEnemyOne.currentPrivateProfile.profileValues,
    enemyOne.currentPrivateProfile.profileValues);
  assert.notEqual(changedEnemyTwo.currentPrivateProfile.profileEvidenceRevision,
    enemyTwo.currentPrivateProfile.profileEvidenceRevision,
    'the changed actor profile must receive a new evidence revision');
  assert.equal(changedEnemyTwo.currentPrivateProfile.profileValues.attackEquipment, 47);
  assert.equal(changedEnemyTwo.currentPrivateProfile.profileValues.petDefenseContribution, 13);
  assert.notEqual(changed.worlds[0].worldStateSha256, baseline.worlds[0].worldStateSha256,
    'a changed actor-specific current profile must change the complete world identity');
  assert.equal(changed.worlds[0].knownnessSha256, baseline.worlds[0].knownnessSha256,
    'numeric value changes must not alter the value-independent knownness digest');
  assert.equal(changedEnemyTwo.currentPrivateProfile.loadoutRevision.knownness,
    'not_exposed_in_current_source_contract');
}


// Same-response teammates are actor-local feature rows too. Their public and
// directly observed combat-stat values belong in the separate opponent-state
// feature vector, but their private skill inventory remains explicitly unknown.
{
  const source = payload();
  source.teams.ally.players_by_num['2'] = {
    key: 'ally-key-2',
    user_id: 'private-teammate-account',
    alive: true,
    hp: 91,
    hp_max: 100,
    shield: 4,
    tokens: 6,
    tokens_max: 40,
    role: 'Support',
    advanced_class_name: 'Cleric',
    advanced_resource: 17,
    advanced_resource_max: 100,
    advanced_resource_name: 'Grace',
    effects: [],
    attack_core_effective: 333,
    equipment_attack: 44,
    pet_attack_contribution: 17,
    defense_core_effective: 73,
    equipment_defense: 19,
    pet_defense_contribution: 8,
    pet_defense_raw_total: 11
  };
  const belief = makeBelief(source);
  assert.equal(belief.teammates.length, 1);
  const teammate = belief.teammates[0];
  assert.equal(teammate.actorRole, 'teammate');
  assert.equal(teammate.ref, 'ally:2');
  assert.deepEqual(teammate.currentPrivateProfile.profileValues, {
    attackCore: 333,
    attackEquipment: 44,
    petAttackContribution: 17,
    defenseCore: 73,
    defenseEquipment: 19,
    petDefenseContribution: 8,
    petDefenseRaw: 11
  });
  assert.equal(teammate.currentPrivateProfile.channels.attackEquipment.sourcePath,
    'teams.ally.players_by_num.2.equipment_attack');
  assert.equal(teammate.currentPrivateProfile.channels.attackEquipment.temporalScope,
    'current_same_response_roster');

  const projected = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(projected.schema, 'veyra.opponent_runtime_state_features.v1.13.0');
  const teammateRows = projected.features.filter(row => row.actorRef === 'ally:2');
  assert.ok(teammateRows.length > 0);
  assert.ok(teammateRows.every(row => row.actorRole === 'teammate'));
  const teammateDirectStats = teammateRows.filter(row =>
    row.field.startsWith('observed_combat_stat.'));
  assert.equal(teammateDirectStats.length, 16,
    'teammates must receive the same complete direct-stat observation contract as opponents');
  const equipmentFeature = teammateDirectStats.find(row =>
    row.field === 'observed_combat_stat.equipment_attack');
  assert.equal(equipmentFeature.value, 44);
  assert.equal(equipmentFeature.knownness, 'observed_numeric_positive');
  assert.equal(equipmentFeature.sourcePath,
    'teams.ally.players_by_num.2.equipment_attack');
  assert.equal(equipmentFeature.matchId, '7001');
  assert.equal(equipmentFeature.turnNo, 7);
  assert.equal(equipmentFeature.observedAtLogId, 5);
  assert.equal(equipmentFeature.temporalScope, 'current_same_response_roster');
  assert.equal(equipmentFeature.decisionEligible, false);

  const teammateProfileFeature = teammateRows.find(row =>
    row.field === 'private.attackEquipment');
  assert.equal(teammateProfileFeature.value, 44);
  assert.equal(teammateProfileFeature.knownness, 'observed_numeric_positive');
  assert.equal(teammateProfileFeature.sourcePath,
    'teams.ally.players_by_num.2.equipment_attack');

  const teammateInventory = teammateRows.find(row =>
    row.field === 'private_skill_inventory.status');
  assert.equal(teammateInventory.value, null);
  assert.equal(teammateInventory.knownness, 'not_observed_private_teammate_inventory');
  assert.equal(teammateRows.some(row => row.field.startsWith('actor_skill.')), false,
    'the controlled actor inventory must never be copied to a teammate');
  assert.equal(teammateRows.some(row => row.field === 'skill_inventory.status'), false);

  const opponentInventory = projected.features.find(row =>
    row.actorRef === 'enemy:1' && row.field === 'private_skill_inventory.status');
  assert.equal(opponentInventory.knownness, 'not_observed_private_opponent_inventory');
  for (const secret of ['private-teammate-account', 'ally-key-2']) {
    assert.equal(JSON.stringify(projected).includes(secret), false,
      'teammate direct features must not leak private IDs or raw unit keys');
  }
}

// R246 non-attack events already carry same-response match/log and actor/target
// identity. Preserve those observations in each matching actor belief without
// treating a logged target as a proven recipient/effect holder or current state.
{
  const source = payload();
  const enemyOne = source.teams.enemy.players_by_num['1'];
  const allyOne = source.teams.ally.players_by_num['1'];
  source.last_log_id = 9;
  source.new_logs.push(
    {
      id: 6, datetime: 'ignored-display-time', content: 'synthetic status event',
      details: {
        kind: 'status',
        actor: { key: enemyOne.key, side: 'enemy', name: 'private-enemy-name' },
        target: { key: allyOne.key, side: 'ally', name: 'private-ally-name' },
        skill: { name: 'Poison Mist' },
        formula: { effect: 'Poison', duration_full_turns: 2 }
      }
    },
    {
      id: 7, datetime: 'ignored-display-time', content: 'synthetic resource event',
      details: {
        kind: 'advanced_resource',
        actor: { key: enemyOne.key, side: 'enemy', name: 'private-enemy-name' },
        target: { key: allyOne.key, side: 'ally', name: 'private-ally-name' },
        skill: { name: 'Mana Conversion' },
        formula: { resource: 'Mana', before: 12, after: 8, max: 100, consumed_before_gain: 4 }
      }
    },
    {
      id: 8, datetime: 'ignored-display-time', content: 'synthetic support event',
      details: {
        kind: 'heal',
        actor: { key: enemyOne.key, side: 'enemy', name: 'private-enemy-name' },
        target: { key: allyOne.key, side: 'ally', name: 'private-ally-name' },
        skill: { name: 'Field Mend' },
        formula: { healing_dealt: 15 }
      }
    },
    {
      id: 9, datetime: 'ignored-display-time', content: 'synthetic passive event',
      details: {
        kind: 'passive',
        actor: { key: source.teams.enemy.players_by_num['2'].key, side: 'enemy', name: 'private-ranger-name' },
        target: { key: allyOne.key, side: 'ally', name: 'private-ally-name' },
        skill: { name: 'Shadow Veil' },
        formula: { effect: 'Invisibility', duration_full_turns: 1 }
      }
    }
  );
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  assert.equal(batch.effectObservations.length, 2);
  assert.equal(batch.resourceObservations.length, 1);
  assert.equal(batch.supportObservations.length, 1);

  const belief = makeBelief(source);
  const enemy = belief.opponents.find(unit => unit.ref === 'enemy:1');
  const ally = belief.controlledActor;
  assert.equal(belief.responseEventSequence.schema,
    'veyra.live_response_event_sequence.r246.v1');
  assert.equal(belief.responseEventSequence.sourceResponse.identityKnownness,
    'same_exact_response_as_r244_snapshot');
  assert.equal(belief.responseEventSequence.ordering.semantics,
    'observed_response_array_order_only_not_gameplay_chronology');
  assert.equal(belief.responseEventSequence.ordering.actionChronologyAuthenticated, false);
  assert.deepEqual(belief.responseEventSequence.events.map(row => [
    row.responseOrdinal, row.logId, row.eventRef
  ]), [
    [0, 4, 'live-response:7001:log:4'],
    [1, 5, 'live-response:7001:log:5'],
    [2, 6, 'live-response:7001:log:6'],
    [3, 7, 'live-response:7001:log:7'],
    [4, 8, 'live-response:7001:log:8'],
    [5, 9, 'live-response:7001:log:9']
  ]);
  assert.equal(belief.responseEventSequence.events[0].actorRef, 'ally:1');
  assert.equal(belief.responseEventSequence.events[0].targetRef, 'enemy:1');
  assert.deepEqual(belief.responseEventSequence.decisionCursor, {
    turnNo: 7,
    actionIndex: null,
    eventOrder: null,
    actionIndexKnownness: 'not_exposed_by_current_source_contract',
    eventOrderKnownness: 'not_exposed_by_current_source_contract'
  });
  assert.equal(belief.responseEventSequence.readiness.decisionPointReady, false);
  assert.equal(belief.responseEventSequence.readiness.wprReady, false);
  assert.equal(belief.responseEventSequence.readiness.likelihoodsAssigned, false);
  assert.equal(belief.responseEventSequenceSha256, belief.sourceEvidence.responseEventSequenceSha256);
  assert.deepEqual(enemy.historicalEventObservations.map(row => [row.logId, row.eventKind, row.participantRole]), [
    [6, 'effect', 'actor'],
    [7, 'resource', 'actor'],
    [8, 'support', 'actor']
  ]);
  assert.deepEqual(ally.historicalEventObservations.map(row => [row.logId, row.eventKind, row.participantRole]), [
    [6, 'effect', 'target'],
    [7, 'resource', 'target'],
    [8, 'support', 'target'],
    [9, 'effect', 'target']
  ]);
  const enemyTwo = belief.opponents.find(unit => unit.ref === 'enemy:2');
  assert.deepEqual(enemyTwo.historicalEventObservations.map(row => [row.logId, row.kind, row.participantRole]), [
    [9, 'passive', 'actor']
  ]);
  assert.equal(enemyTwo.historicalEventObservations[0].eventRef, 'live-response:7001:log:9');
  assert.equal(enemyTwo.historicalEventObservations[0].responseOrdinal, 5);
  assert.equal(enemyTwo.historicalEventObservations[0].effect.value, 'Invisibility');
  assert.equal(enemyTwo.historicalEventObservations[0].loggedTargetRef, 'ally:1');

  const effect = enemy.historicalEventObservations[0];
  assert.equal(effect.eventRef, 'live-response:7001:log:6');
  assert.equal(effect.responseOrdinal, 2);
  assert.equal(effect.responseOrdinalKnownness, 'observed_response_array_position');
  assert.equal(effect.orderingSemantics,
    'observed_response_array_order_only_not_gameplay_chronology');
  assert.equal(effect.actionIndex, null);
  assert.equal(effect.eventOrder, null);
  assert.equal(effect.kind, 'status');
  assert.equal(effect.responseTurnNo, 7,
    'historical event evidence retains the current response turn as context, not as an event turn');
  assert.equal(Object.prototype.hasOwnProperty.call(effect, 'turnNo'), false,
    'a log row without its own validated turn does not receive a fabricated event turn');
  assert.deepEqual(effect.responseLogCursor, {
    sinceLogId: 3, lastLogId: 9, status: 'contiguous_response_batch_only', contiguous: true
  });
  assert.equal(effect.actorRef, 'enemy:1');
  assert.equal(effect.actorIdentityKnownness, 'observed_same_response_roster_identity');
  assert.equal(effect.loggedTargetRef, 'ally:1');
  assert.equal(effect.loggedTargetIdentityKnownness, 'observed_same_response_roster_identity');
  assert.equal(effect.loggedTargetSourcePath, 'new_logs[id=6].details.target.key');
  assert.equal(effect.effect.sourcePath, 'new_logs[id=6].details.formula.effect');
  assert.equal(effect.durationFullTurns.sourcePath, 'new_logs[id=6].details.formula.duration_full_turns');
  assert.deepEqual(effect.effect, {
    value: 'Poison', knownness: 'observed_nonempty_string',
    sourcePath: 'new_logs[id=6].details.formula.effect'
  });
  assert.deepEqual(effect.durationFullTurns, {
    value: 2, knownness: 'observed_numeric_positive',
    sourcePath: 'new_logs[id=6].details.formula.duration_full_turns'
  });
  assert.equal(effect.temporalScope, 'event_application_or_refresh_requires_lifecycle_reducer');
  assert.equal(effect.decisionEligible, false);
  assert.equal(effect.decisionEligibilityReason,
    'source_authenticated_exclusive_decision_cursor_producer_unavailable');

  const resource = enemy.historicalEventObservations[1];
  assert.equal(resource.eventRef, 'live-response:7001:log:7');
  assert.equal(resource.responseOrdinal, 3);
  assert.equal(resource.actionIndex, null);
  assert.equal(resource.eventOrder, null);
  assert.equal(resource.resource.value, 'Mana');
  assert.equal(resource.resource.knownness, 'observed_nonempty_string');
  assert.equal(resource.before.value, 12);
  assert.equal(resource.after.value, 8);
  assert.equal(resource.consumedBeforeGain.value, 4);
  assert.equal(resource.after.sourcePath, 'new_logs[id=7].details.formula.after');
  assert.equal(resource.temporalScope, 'event_transition_not_inferred_current_resource');

  const support = enemy.historicalEventObservations[2];
  assert.equal(support.eventRef, 'live-response:7001:log:8');
  assert.equal(support.responseOrdinal, 4);
  assert.equal(support.kind, 'heal');
  assert.equal(support.skillName, 'Field Mend');
  assert.equal(support.temporalScope, 'event_outcome_raw_detail_requires_type_specific_projection');
  assert.equal(support.actorRef, 'enemy:1',
    'the skill actor remains distinct from the participant who is only the logged target');

  assert.equal(enemy.actorSkillInventory.status, 'not_observed_private_opponent_inventory');
  assert.equal(enemy.currentPrivateProfile.status, 'not_established_by_current_roster');
  assert.equal(enemy.publicState.resource.value, 12,
    'the historical 12→8 resource event must not replace the same-response current resource observation');
  assert.equal(ally.publicState.hp.value, 100,
    'the historical heal event must not be applied to current HP');
  const currentPoison = enemy.statusObservations.find(row => row.field === 'poisonTurns');
  assert.equal(currentPoison.value, null);
  assert.equal(currentPoison.knownness, 'absent',
    'a historical status application must not replace the independently absent current Poison clock');
  assert.equal(enemy.mechanicStateObservations.some(row => row.field === 'poisonTurns'), false);
  assert.equal(belief.coverage.observedHistoricalEventCount, 4,
    'coverage counts unique response events, not duplicated actor/target projections');
  assert.equal(belief.decisionPointReady, false);
  assert.equal(belief.coverage.decisionEligibleExchangeCount, 0);
  assert.equal(belief.worlds.every(world => world.decisionPointIdentity === null), true);
  const projectedEvents = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(projectedEvents.wprReady, false);
  assert.equal(projectedEvents.responseEventSequence.events.length, 6);
  const projectedEffect = projectedEvents.historicalEventObservations.find(row =>
    row.eventRef === 'live-response:7001:log:6' && row.subjectActorRef === 'enemy:1');
  assert.equal(projectedEffect.responseOrdinal, 2);
  assert.equal(projectedEffect.decisionEligible, false);
  const projectedResource = projectedEvents.resourceTransitionObservations.find(row =>
    row.eventRef === 'live-response:7001:log:7' && row.subjectActorRef === 'enemy:1');
  assert.equal(projectedResource.responseOrdinal, 3);
  assert.equal(projectedResource.decisionEligible, false);

  const serialized = JSON.stringify(belief);
  assert.equal(serialized.includes('private-enemy-name'), false);
  assert.equal(serialized.includes('private-ally-name'), false);
  assert.equal(serialized.includes('private-ranger-name'), false);
  assert.equal(serialized.includes('private-enemy-account'), false);
}

// Participant mapping is side/key exact. A log that names a different enemy
// key does not become evidence for enemy:1; the mapped logged target remains
// a target-role event, never a recipient/holder assertion.
{
  const source = payload();
  const ally = source.teams.ally.players_by_num['1'];
  source.last_log_id = 6;
  source.new_logs.push({
    id: 6, datetime: 'ignored', content: 'synthetic mismapped effect',
    details: {
      kind: 'status',
      actor: { key: 'unknown-enemy-key', side: 'enemy', name: 'private-name' },
      target: { key: ally.key, side: 'ally', name: 'private-name' },
      skill: { name: 'Mystery Aura' },
      formula: { effect: 'Haste', duration_full_turns: 1 }
    }
  });
  const belief = makeBelief(source);
  const enemy = belief.opponents.find(unit => unit.ref === 'enemy:1');
  const controlled = belief.controlledActor;
  assert.equal(enemy.historicalEventObservations.some(row => row.logId === 6), false);
  const targetEvent = controlled.historicalEventObservations.find(row => row.logId === 6);
  assert.equal(targetEvent.participantRole, 'target');
  assert.equal(targetEvent.actorRef, null);
  assert.equal(targetEvent.actorIdentityKnownness, 'unmatched_same_response_roster_identity');
  assert.equal(targetEvent.actorSourceIdentityKnownness, 'not_found_in_same_response_roster');
  assert.equal(targetEvent.loggedTargetRef, 'ally:1');
  assert.equal(targetEvent.loggedTargetIdentityKnownness, 'observed_same_response_roster_identity');
  assert.equal(targetEvent.decisionEligible, false);
}

assert.equal(StrategicObservation.buildOpponentRuntimeStateBelief, buildOpponentRuntimeStateBelief);
assert.equal(StrategicObservation.projectOpponentRuntimeStateFeatures, projectOpponentRuntimeStateFeatures);

console.log('Opponent runtime-state belief contract passed: per-actor source binding, exchange-only stat evidence, conditional latent worlds, decision-cursor identity, explicit unknowns, private/public separation, and non-prefix world coverage.');
