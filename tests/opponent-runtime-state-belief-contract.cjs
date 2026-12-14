'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { extractLiveCombatStatObservationsResearch246 } =
  require('../runtime/adapters/live_combat_stat_observation.js');
const gameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const StrategicObservation = require('../src/strategy/strategic_observation.js');
const {
  BELIEF_SCHEMA,
  FEATURE_SCHEMA,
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

function resourceLog(id, actor, formula) {
  return { id, datetime: 'synthetic-resource-clock-not-used', content: 'resource transition', details: {
    kind: 'advanced_resource',
    actor: { key: actor.key, side: actor.side, name: 'private-actor-name' },
    formula
  }};
}

function payload({ changed = false, descriptorChanged = false, componentChanged = false } = {}) {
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
    match_id: 7001,
    season_match: { id: 7001 },
    me: {
      user_id: 'controlled-user',
      in_match: true,
      alive: true,
      skills: [
        {
          id: 'live-skill-1',
          name: 'Slash',
          target: 'enemy',
          cost: 0,
          resource_cost: 0,
          requires_full_resource: 0,
          skill_numeric_id: 17,
          type: 'weapon_skill',
          effect_id: 6,
          rate: descriptorChanged ? 1.5 : 1.25,
          flat_bonus: 0,
          cost_base: 0,
          cost_scaled: 0,
          cost_multiplier: 1,
          free_token_chance: 0.15,
          free_token_chance_mode: 'per_use',
          icon: 'slash',
          cooldown_remaining: descriptorChanged ? 1 : 2,
          charges_remaining: 0,
          available: true,
          allowed_modes: ['team_party', 'solo'],
          advanced_effect_json: { kind: 'weapon', parameters: { pierce: false, bonus: 0 } },
          future_runtime_descriptor: { source: 'new-client-field', revision: 9 }
        },
        {
          id: 'adv:live-skill-2',
          name: 'Arcane Burst',
          target: 'enemy',
          cost: 3,
          resource_cost: 12,
          requires_full_resource: 1,
          advanced_skill_id: 22,
          advanced_class_id: 4,
          advanced_effect_key: 'arcane_burst',
          damage_mult: 1.75,
          cooldownRemaining: 0,
          chargesRemaining: 3,
          available: false,
          modes: ['solo'],
          full: 1
        }
      ]
    },
    turn: { user_id: 'controlled-user', side: 'ally', key: 'ally-key-1' },
    match: { match_id: 7001, turn_no: 7, ended: false },
    last_log_id: 5,
    new_logs: [
      log(4, { ...ally, side: 'ally' }, { ...enemy1, side: 'enemy' }, {
        attack_core_effective: 130, equipment_attack: 30, pet_attack_contribution: 15, pet_attack_raw_total: 20,
        attacker_defense_core_effective: 50, attacker_equipment_defense: 10, attacker_pet_defense_raw_total: 5,
        defender_attack_core_effective: 80, defender_equipment_attack: changed ? 61 : 22,
        defender_pet_attack_raw_total: changed ? 27 : 9,
        defense_core_base: componentChanged ? 63 : 62,
        defense_core_before_live_buffs: 66,
        defense_core_legacy_bonus: 4,
        defense_slot_buff_pct: 0.1,
        defense_live_bonus: -2,
        equipment_defense_base: 20,
        equipment_defense_legacy_bonus: 5,
        pet_defense_raw_total: 0,
        pet_defense_base: null,
        pet_defense_legacy_bonus_raw: 0,
        pet_defense_contribution_base: 0,
        pet_defense_contribution_legacy_bonus: 0,
        defense_core_effective: 70, equipment_defense: 25, pet_defense_contribution: 0,
        skill_exchange_multiplier: 1.25, critical_triggered: false, critical_chance: 0.2, exchange_attacker_score: 150
      }),
      log(5, { ...enemy2, side: 'enemy' }, { ...ally, side: 'ally' }, {
        attack_core_base: 150,
        attack_core_before_live_buffs: 160,
        attack_core_legacy_bonus: 10,
        attack_slot_buff_pct: 0.1,
        attack_skill_buff_pct: 0.05,
        attack_live_bonus: 3,
        attack_core_effective: 170,
        equipment_attack_base: 50,
        equipment_attack_legacy_bonus: 5,
        equipment_attack: 55,
        pet_attack_raw_total: 29,
        pet_attack_base: 25,
        pet_attack_legacy_bonus_raw: 4,
        pet_attack_contribution_base: 20,
        pet_attack_contribution_legacy_bonus: 5,
        pet_attack_contribution: 25,
        attacker_defense_core_effective: 44, attacker_equipment_defense: 18, attacker_pet_defense_raw_total: 8,
        defender_attack_core_effective: 100, defender_equipment_attack: 15, defender_pet_attack_raw_total: 4,
        defense_core_effective: 60, equipment_defense: 11, pet_defense_contribution: 3, pet_defense_raw_total: 4
      })
    ],
    teams: { ally: { players_by_num: { '1': ally } },
      enemy: { players_by_num: { '1': enemy1, '2': enemy2 } } }
  };
}

function payloadWithMultipleOpponentExchanges() {
  const source = payload();
  const enemy = source.teams.enemy.players_by_num['1'];
  const ally = source.teams.ally.players_by_num['1'];
  const secondFormula = structuredClone(source.new_logs[1].details.formula);
  // Enemy 1 is the target in log 4 and the actor in log 5. The two formula
  // snapshots deliberately differ so one composite cannot stand in for both.
  source.new_logs[1] = log(5,
    { ...enemy, side: 'enemy' },
    { ...ally, side: 'ally' },
    secondFormula);
  return source;
}

function normalizeCurrentViewerState(source, { includeSkillInventory = true } = {}) {
  return gameClientState.normalizeGameClientBattleState(source, {
    pageUserId: 'controlled-user',
    myBattleSide: 'ally',
    includeSkillInventory
  });
}

function makeCurrentViewerBinding(source, { includeSkillInventory = true } = {}) {
  const r244NormalizedState = normalizeCurrentViewerState(source, { includeSkillInventory });
  const binding = gameClientState.readNormalizedR244CurrentViewerBinding(r244NormalizedState);
  assert.ok(binding, 'the R244 fixture must normalize as the same-response current viewer turn');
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
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const currentViewerBinding = makeCurrentViewerBinding(source);
  return buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    decisionPointIdentity: makeDecisionPointIdentity(),
    currentViewerBinding,
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256,
    ...options
  });
}

function makeBeliefWithR244PublicEffects(source) {
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const currentViewerBinding = makeCurrentViewerBinding(source, { includeSkillInventory: false });
  return buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding,
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  });
}

function makeBeliefWithoutR244SkillInventory(source) {
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const currentViewerBinding = makeCurrentViewerBinding(source, { includeSkillInventory: false });
  return buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding,
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  });
}

{
  const source = payload();
  const before = structuredClone(source);
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const belief = makeBelief(source);
  assert.equal(belief.schema, BELIEF_SCHEMA);
  assert.equal(belief.provider.id, 'veyra.opponent_runtime_state_belief');
  assert.equal(belief.provider.version, '1.22.0');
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
  const observedSkill = belief.controlledActor.actorSkillInventory.skills[0];
  assert.equal(belief.controlledActor.actorSkillInventory.descriptorProjectionSchema,
    'veyra.controlled_actor_skill_descriptor_projection.r422.v1');
  assert.equal(belief.controlledActor.actorSkillInventory.decisionEligible, false);
  assert.equal(belief.controlledActor.actorSkillInventory.serverActionAcceptance,
    'not_established_by_skill_descriptor');
  assert.equal(observedSkill.descriptorMetadata.schema,
    'veyra.controlled_actor_skill_descriptor_projection.r422.v1');
  assert.equal(observedSkill.descriptorMetadata.descriptorSchema, 'rich_advanced');
  assert.equal(observedSkill.descriptorMetadata.fields.skillNumericId.value, 17);
  assert.equal(observedSkill.descriptorMetadata.fields.rate.value, 1.25);
  assert.equal(observedSkill.descriptorMetadata.fields.rate.knownness, 'observed_numeric');
  assert.equal(observedSkill.descriptorMetadata.fields.flatBonus.value, 0);
  assert.equal(observedSkill.descriptorMetadata.fields.flatBonus.knownness, 'observed_numeric_zero');
  assert.equal(observedSkill.descriptorMetadata.fields.cooldownRemaining.value, 2);
  assert.equal(observedSkill.descriptorMetadata.fields.chargesRemaining.value, 0);
  assert.equal(observedSkill.descriptorMetadata.fields.chargesRemaining.knownness, 'observed_numeric_zero');
  assert.equal(observedSkill.descriptorMetadata.fields.available.value, true);
  assert.equal(observedSkill.descriptorMetadata.fields.available.knownness, 'observed_boolean_true');
  assert.deepEqual(observedSkill.descriptorMetadata.fields.allowedModes.value, ['solo', 'team_party']);
  assert.equal(observedSkill.descriptorMetadata.fields.allowedModes.knownness, 'observed_nonempty_array');
  assert.deepEqual(observedSkill.descriptorMetadata.fields.advancedEffectJson.value,
    { kind: 'weapon', parameters: { pierce: false, bonus: 0 } });
  assert.equal(observedSkill.descriptorMetadata.fields.rate.sourcePath, 'me.skills[0].rate');
  assert.equal(observedSkill.descriptorMetadata.fields.rate.temporalScope,
    'current_same_response_actor_inventory');
  assert.equal(observedSkill.descriptorMetadata.fields.rate.decisionEligible, false);
  assert.equal(observedSkill.descriptorMetadata.fields.rate.evidenceRef,
    belief.controlledActor.actorSkillInventory.evidenceRef);
  assert.equal(observedSkill.descriptorMetadata.fields.rate.sourceValueType, 'number');
  assert.equal(Object.hasOwn(observedSkill.descriptorMetadata, 'rawDescriptor'), false);
  assert.equal(Object.hasOwn(observedSkill.descriptorMetadata, 'future_runtime_descriptor'), false);
  assert.ok(observedSkill.descriptorMetadata.unmodeledSourceFields.includes('future_runtime_descriptor'),
    'future descriptor keys remain discoverable by name without copying their unmodeled values');
  const observedAdvancedSkill = belief.controlledActor.actorSkillInventory.skills[1];
  assert.equal(observedAdvancedSkill.descriptorMetadata.fields.cooldownRemaining.value, 0);
  assert.equal(observedAdvancedSkill.descriptorMetadata.fields.cooldownRemaining.knownness, 'observed_numeric_zero');
  assert.equal(observedAdvancedSkill.descriptorMetadata.fields.available.value, false);
  assert.equal(observedAdvancedSkill.descriptorMetadata.fields.available.knownness, 'observed_boolean_false');
  assert.deepEqual(observedAdvancedSkill.descriptorMetadata.fields.allowedModes.value, ['solo']);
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

  const byRef = new Map(belief.opponents.map(unit => [unit.ref, unit]));
  const e1 = byRef.get('enemy:1');
  const e2 = byRef.get('enemy:2');
  assert.equal(e1.publicState.class.value, 'Mage');
  assert.equal(e1.publicState.hp.value, 80);
  assert.equal(e1.publicState.tokens.value, 3);
  assert.equal(e1.publicState.tokensMax.value, 40);
  assert.equal(e1.publicState.resource.value, 12);
  assert.equal(e1.publicState.resourceMax.value, 100);
  assert.equal(e1.publicState.resourceName.value, 'Mana');
  assert.equal(e1.publicState.tokensMax.sourcePath, 'teams.enemy.players_by_num.1.tokens_max');
  assert.equal(e1.publicState.resource.sourcePath, 'teams.enemy.players_by_num.1.advanced_resource');
  assert.equal(e1.publicState.resourceMax.sourcePath, 'teams.enemy.players_by_num.1.advanced_resource_max');
  assert.equal(e1.publicState.resourceName.sourcePath, 'teams.enemy.players_by_num.1.advanced_resource_name');
  assert.equal(e2.publicState.class.value, 'Ranger');
  const enemyOneNative = e1.engineRosterProjection.nativeCombatant;
  const enemyTwoNative = e2.engineRosterProjection.nativeCombatant;
  assert.equal(enemyOneNative.schema, 'veyra.native_transition.combatant_contract.v2');
  assert.deepEqual([
    enemyOneNative.observedValues.resource,
    enemyOneNative.observedValues.resourceMax,
    enemyOneNative.observedValues.advancedResourceName,
    enemyOneNative.observedValues.tokens,
    enemyOneNative.observedValues.tokensMax
  ], [12, 100, 'Mana', 3, 40]);
  assert.deepEqual([
    enemyTwoNative.observedValues.resource,
    enemyTwoNative.observedValues.advancedResourceName,
    enemyTwoNative.observedValues.tokens
  ], [7, 'Focus', 5], 'each opponent Native projection keeps its own current resource/token values');
  assert.deepEqual(enemyOneNative.sourceFieldStates, {
    advanced_resource: 'number_positive', advanced_resource_max: 'number_positive',
    tokens: 'number_positive', tokens_max: 'number_positive'
  });
  assert.equal(enemyOneNative.fieldEvidence.resource.knownness, 'observed_numeric_positive');
  assert.equal(enemyOneNative.fieldEvidence.resource.sourcePath, 'teams.enemy.players_by_num.1.advanced_resource');
  assert.equal(enemyOneNative.fieldEvidence.resourceName.knownness, 'observed_nonempty_string');
  assert.equal(enemyOneNative.resourceStateCoverage.resource.known, true);
  assert.equal(enemyOneNative.resourceStateCoverage.tokens.known, true);
  assert.equal(e1.currentPrivateProfile.channels.attackCore.value, null,
    'exchange values must not become persistent current stats');
  assert.equal(e1.exchangeObservations[0].decisionEligibility.eligibleAtDecision, false);
  assert.equal(e1.exchangeObservations[0].decisionEligibility.reason,
    'source_authenticated_per_event_cursor_producer_unavailable');
  assert.equal(e1.currentPrivateProfile.channels.attackCore.knownness, 'not_observed_as_current_profile');
  assert.equal(e1.currentPrivateProfile.loadoutRevision.knownness, 'not_exposed_in_current_source_contract');
  assert.ok(e1.unobservedPrivateDimensions.some(row => row.path === 'equipment.itemLevel'
    && row.knownness === 'not_exposed_in_current_source_contract'));

  const reviveStateSource = payload();
  const reviveEnemyOneRow = reviveStateSource.teams.enemy.players_by_num['1'];
  const reviveEnemyTwoRow = reviveStateSource.teams.enemy.players_by_num['2'];
  reviveEnemyOneRow.reviveShieldAmount = 0;
  reviveEnemyOneRow.reviveShieldTurns = 2;
  reviveEnemyTwoRow.reviveShieldAmount = 6.5;
  reviveEnemyTwoRow.reviveShieldTurns = 0;
  const reviveStateBelief = makeBelief(reviveStateSource);
  const reviveEnemyOne = reviveStateBelief.opponents.find(row => row.ref === 'enemy:1');
  const reviveEnemyTwo = reviveStateBelief.opponents.find(row => row.ref === 'enemy:2');
  const reviveOneAmount = reviveEnemyOne.statusObservations.find(row => row.field === 'reviveShieldAmount');
  const reviveOneTurns = reviveEnemyOne.statusObservations.find(row => row.field === 'reviveShieldTurns');
  const reviveTwoAmount = reviveEnemyTwo.statusObservations.find(row => row.field === 'reviveShieldAmount');
  const reviveTwoTurns = reviveEnemyTwo.statusObservations.find(row => row.field === 'reviveShieldTurns');
  assert.deepEqual(
    [reviveOneAmount.value, reviveOneAmount.knownness, reviveOneTurns.value, reviveOneTurns.knownness],
    [0, 'observed_numeric_zero', 2, 'observed_numeric_positive']);
  assert.deepEqual(
    [reviveTwoAmount.value, reviveTwoAmount.knownness, reviveTwoTurns.value, reviveTwoTurns.knownness],
    [6.5, 'observed_numeric_positive', 0, 'observed_numeric_zero']);
  assert.equal(reviveOneAmount.sourcePath, 'teams.enemy.players_by_num.1.reviveShieldAmount');
  assert.equal(reviveTwoAmount.sourcePath, 'teams.enemy.players_by_num.2.reviveShieldAmount');
  assert.equal(reviveOneAmount.matchId, '7001');
  assert.equal(reviveTwoAmount.turnNo, 7);
  const reviveOneEngine = reviveEnemyOne.engineRosterProjection;
  const reviveTwoEngine = reviveEnemyTwo.engineRosterProjection;
  assert.equal(reviveOneEngine.engineStatusFields.reviveShieldAmount, 0);
  assert.equal(reviveOneEngine.engineStatusFields.reviveShieldTurns, 2);
  assert.equal(reviveTwoEngine.engineStatusFields.reviveShieldAmount, 6.5);
  assert.equal(reviveTwoEngine.engineStatusFields.reviveShieldTurns, 0);
  assert.equal(reviveOneEngine.statusCoverage.reviveShield.known, true);
  assert.equal(reviveTwoEngine.statusCoverage.reviveShield.known, true);
  assert.equal(reviveOneEngine.missingRequiredFields.includes('reviveShieldAmount'), false);
  assert.equal(reviveOneEngine.missingRequiredFields.includes('reviveShieldTurns'), false);
  assert.equal(reviveTwoEngine.missingRequiredFields.includes('reviveShieldAmount'), false);
  assert.equal(reviveTwoEngine.missingRequiredFields.includes('reviveShieldTurns'), false);
  assert.equal(reviveStateBelief.worlds[0].worldState.opponents
    .find(row => row.unitRef === 'enemy:1').statusObservations
    .find(row => row.field === 'reviveShieldAmount').value, 0,
  'the selected world keeps the source actor zero rather than a teammate/opponent value');
  const reviveChangedSource = structuredClone(reviveStateSource);
  reviveChangedSource.teams.enemy.players_by_num['1'].reviveShieldAmount = 3;
  const reviveChangedBelief = makeBelief(reviveChangedSource);
  assert.notEqual(reviveStateBelief.worlds[0].worldStateSha256,
    reviveChangedBelief.worlds[0].worldStateSha256,
    'a same-actor current Revive value change invalidates the materialized world state');
  assert.equal(reviveStateBelief.worlds[0].knownnessSha256,
    reviveChangedBelief.worlds[0].knownnessSha256,
    'numeric zero-to-positive Revive transitions preserve type knownness');

  const malformedReviveSource = payload();
  malformedReviveSource.teams.enemy.players_by_num['1'].reviveShieldAmount = null;
  malformedReviveSource.teams.enemy.players_by_num['1'].reviveShieldTurns = 1.5;
  const malformedReviveBelief = makeBelief(malformedReviveSource);
  const malformedRevive = malformedReviveBelief.opponents.find(row => row.ref === 'enemy:1');
  assert.equal(malformedRevive.statusObservations.find(row => row.field === 'reviveShieldAmount').knownness,
    'malformed_explicit_null');
  assert.equal(malformedRevive.statusObservations.find(row => row.field === 'reviveShieldTurns').knownness,
    'malformed_nonnegative_safe_integer');
  assert.equal(malformedRevive.engineRosterProjection.statusCoverage.reviveShield.known, false);
  assert.equal(malformedRevive.engineRosterProjection.missingRequiredFields.includes('reviveShieldAmount'), true);
  assert.equal(malformedRevive.engineRosterProjection.missingRequiredFields.includes('reviveShieldTurns'), true);
  assert.equal(Object.hasOwn(malformedRevive.engineRosterProjection.engineStatusFields, 'reviveShieldAmount'), false);
  assert.equal(Object.hasOwn(malformedRevive.engineRosterProjection.engineStatusFields, 'reviveShieldTurns'), false);

  const world = belief.worlds[0];
  assert.equal(world.worldState.controlledActorObservation.publicState.hp.value, 100);
  const enemyWorldState = world.worldState.opponents.find(row => row.unitRef === 'enemy:1');
  assert.equal(enemyWorldState.publicState.hp.value, 80);
  const enemyWorldBreakdown = enemyWorldState.exchangeStatBreakdownObservations
    .find(row => row.logId === 4 && row.role === 'target');
  assert.ok(enemyWorldBreakdown);
  assert.equal(enemyWorldBreakdown.fields.find(row =>
    row.componentPath === 'defense.core.base').value, 62);
  assert.equal(enemyWorldBreakdown.decisionEligible, false);
  assert.ok(enemyWorldState.unobservedPrivateDimensions.some(row =>
    row.path === 'equipment.itemLevel'
      && row.knownness === 'not_exposed_in_current_source_contract'
      && row.value === null));
  const enemyWorldKnownness = world.knownnessMap.opponents.find(row => row.unitRef === 'enemy:1');
  const enemyBreakdownKnownness = enemyWorldKnownness.exchangeStatBreakdown
    .find(row => row.logId === 4 && row.role === 'target');
  assert.equal(enemyBreakdownKnownness.fields.find(row =>
    row.componentPath === 'defense.core.base').knownness, 'observed_numeric');
  assert.equal(enemyWorldKnownness.unobservedPrivateDimensions.length,
    e1.unobservedPrivateDimensions.length,
    'the knownness digest must include every unobserved private dimension, not just aggregate skill-inventory status');
  assert.ok(enemyWorldKnownness.unobservedPrivateDimensions.some(row =>
    row.path === 'pet.identity' && row.valueKnownness === 'explicit_unknown_null'));
  assert.equal(world.knownnessMap.controlledActorLoadoutRevision,
    'not_exposed_in_current_source_contract');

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
    'observed_numeric');
  assert.equal(directKnownness.find(row => row.field === 'pet_defense_contribution').sourceFieldState,
    'observed_numeric');
  assert.equal(directKnownness.find(row => row.field === 'pet_defense_contribution').knownness,
    'observed_numeric',
    'the direct-stat adapter numeric-zero label is normalized to value-independent type knownness');
  assert.equal(directStatEnemy.currentPrivateProfile.channels.petDefenseContribution.knownness,
    'observed_numeric_zero',
    'the detailed current-profile observation retains its precise zero classification');
  assert.equal(directStatBelief.worlds[0].knownnessMap.opponents
    .find(row => row.unitRef === 'enemy:1').currentProfile.petDefenseContribution, 'observed_numeric');

  const alternateDirectStatSource = structuredClone(directStatSource);
  alternateDirectStatSource.teams.enemy.players_by_num['1'].equipment_attack_base = 23;
  alternateDirectStatSource.teams.enemy.players_by_num['1'].pet_defense_contribution = 5;
  const alternateDirectStatBelief = makeBelief(alternateDirectStatSource);
  assert.notEqual(directStatBelief.worlds[0].worldStateSha256,
    alternateDirectStatBelief.worlds[0].worldStateSha256,
    'an observed direct stat and current-profile value change the state-world identity');
  assert.equal(directStatBelief.worlds[0].knownnessSha256,
    alternateDirectStatBelief.worlds[0].knownnessSha256,
    'numeric zero-to-positive transitions do not change direct-stat or profile knownness');

  // Public scalar values use the same value-independent knownness categories.
  {
    const baselineSource = payload();
    baselineSource.teams.enemy.players_by_num['1'].shield = 0;
    const baselinePublic = makeBelief(baselineSource);
    const changedPublicSource = structuredClone(baselineSource);
    changedPublicSource.teams.enemy.players_by_num['1'].shield = 5;
    const changedPublic = makeBelief(changedPublicSource);
    assert.notEqual(baselinePublic.worlds[0].worldStateSha256,
      changedPublic.worlds[0].worldStateSha256);
    assert.equal(baselinePublic.worlds[0].knownnessSha256,
      changedPublic.worlds[0].knownnessSha256,
      'public numeric zero-to-positive transitions preserve source/type knownness');
    assert.equal(baselinePublic.worlds[0].knownnessMap.opponents
      .find(row => row.unitRef === 'enemy:1').public.shield, 'observed_numeric');
    const baselineShield = baselinePublic.worlds[0].worldState.opponents
      .find(row => row.unitRef === 'enemy:1').publicState.shield.knownness;
    const changedShield = changedPublic.worlds[0].worldState.opponents
      .find(row => row.unitRef === 'enemy:1').publicState.shield.knownness;
    assert.equal(baselineShield, 'observed_numeric_zero');
    assert.equal(changedShield, 'observed_numeric_positive');
  }

  // Current-viewer skill values remain detailed in the world but are reduced to
  // type/source quality in the knownness digest.
  {
    const baselineSkills = makeBelief(payload());
    const changedSkillsSource = payload({ descriptorChanged: true });
    changedSkillsSource.me.skills[0].cost = 2;
    changedSkillsSource.me.skills[0].resource_cost = 5;
    changedSkillsSource.me.skills[0].requires_full_resource = 1;
    const changedSkills = makeBelief(changedSkillsSource);
    assert.notEqual(baselineSkills.worlds[0].worldStateSha256,
      changedSkills.worlds[0].worldStateSha256);
    assert.equal(baselineSkills.worlds[0].knownnessSha256,
      changedSkills.worlds[0].knownnessSha256,
      'skill values and descriptor cooldown/rate changes preserve their knownness categories');
    assert.notEqual(baselineSkills.controlledActor.actorSkillInventory.inventoryRevision,
      changedSkills.controlledActor.actorSkillInventory.inventoryRevision,
      'descriptor value changes invalidate the same-response actor inventory revision');
    const baselineDescriptor = baselineSkills.controlledActor.actorSkillInventory.skills[0].descriptorMetadata;
    const changedDescriptor = changedSkills.controlledActor.actorSkillInventory.skills[0].descriptorMetadata;
    assert.equal(baselineDescriptor.fields.rate.value, 1.25);
    assert.equal(changedDescriptor.fields.rate.value, 1.5);
    assert.equal(baselineDescriptor.fields.cooldownRemaining.value, 2);
    assert.equal(changedDescriptor.fields.cooldownRemaining.value, 1);
    assert.equal(baselineDescriptor.fields.rate.knownness, changedDescriptor.fields.rate.knownness);
    assert.equal(baselineDescriptor.fields.cooldownRemaining.knownness,
      changedDescriptor.fields.cooldownRemaining.knownness);
    const baselineSkillDigest = baselineSkills.worlds[0].knownnessMap.controlledActorSkills.skills[0];
    const changedSkillDigest = changedSkills.worlds[0].knownnessMap.controlledActorSkills.skills[0];
    assert.equal(baselineSkillDigest.tokenCost, 'observed_numeric');
    assert.equal(changedSkillDigest.tokenCost, 'observed_numeric');
    assert.equal(baselineSkillDigest.requiresFullResource, 'observed_boolean');
    assert.equal(changedSkillDigest.requiresFullResource, 'observed_boolean');
    assert.equal(baselineSkills.worlds[0].worldState.controlledActorSkillInventory.skills[0]
      .tokenCost.knownness, 'observed_numeric_zero');
    assert.equal(changedSkills.worlds[0].worldState.controlledActorSkillInventory.skills[0]
      .tokenCost.knownness, 'observed_numeric');
    const baselineSkillState = baselineSkills.worlds[0].worldState.controlledActorSkillInventory.skills[0];
    const changedSkillState = changedSkills.worlds[0].worldState.controlledActorSkillInventory.skills[0];
    assert.equal(baselineSkillState.requiresFullResource.knownness, 'observed_boolean');
    assert.equal(changedSkillState.requiresFullResource.knownness, 'observed_boolean');
    assert.equal(baselineSkillState.tokenCost.value, 0);
    assert.equal(changedSkillState.tokenCost.value, 2);
    assert.equal(baselineSkillState.resourceCost.value, 0);
    assert.equal(changedSkillState.resourceCost.value, 5);
    assert.equal(baselineSkillState.requiresFullResource.value, false);
    assert.equal(changedSkillState.requiresFullResource.value, true);
  }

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
  assert.equal(e1Exchange.combatStatBreakdown.schema,
    'veyra.exchange_combat_stat_breakdown.r246.v1');
  assert.equal(e1Exchange.combatStatBreakdown.role, 'target');
  assert.equal(e1Exchange.combatStatBreakdown.temporalScope, 'this_exchange_only');
  assert.equal(e1Exchange.combatStatBreakdown.decisionEligible, false);
  const e1Breakdown = new Map(e1Exchange.combatStatBreakdown.fields
    .map(row => [row.componentPath, row]));
  assert.equal(e1Breakdown.get('defense.core.base').value, 62);
  assert.equal(e1Breakdown.get('defense.core.base').sourceField, 'defense_core_base');
  assert.equal(e1Breakdown.get('defense.core.base').sourcePath,
    'new_logs[id=4].details.formula.defense_core_base');
  assert.equal(e1Breakdown.get('defense.core.liveBonus').value, -2);
  assert.equal(e1Breakdown.get('defense.core.liveBonus').knownness, 'observed_numeric_negative');
  assert.equal(e1Breakdown.get('defense.core.skillBuffPct').knownness, 'source_field_absent');
  assert.equal(e1Breakdown.get('defense.pet.base').value, null);
  assert.equal(e1Breakdown.get('defense.pet.base').knownness, 'explicit_null');
  assert.equal(e1Breakdown.get('defense.pet.contribution').value, 0);
  assert.equal(e1Breakdown.get('defense.pet.contribution').knownness, 'observed_numeric_zero');
  assert.ok(e1Exchange.combatStatBreakdown.fields.every(row =>
    row.decisionEligible === false && row.temporalScope === 'this_exchange_only'));
  assert.equal(e1Exchange.exchangeResolution.skillMultiplier.value, 1.25);
  assert.equal(e1Exchange.exchangeResolution.criticalTriggered.knownness, 'observed_boolean_false');
  assert.equal(e2Exchange.channels.attackCore.value, 170);
  assert.equal(e2Exchange.channels.attackEquipment.value, 55);
  assert.equal(e2Exchange.channels.petAttackContribution.value, 25);
  assert.equal(e2Exchange.channels.defenseCore.value, 44);
  assert.equal(e2Exchange.channels.petDefenseRaw.value, 8);
  assert.equal(e2Exchange.combatStatBreakdown.role, 'actor');
  const e2Breakdown = new Map(e2Exchange.combatStatBreakdown.fields
    .map(row => [row.componentPath, row]));
  assert.equal(e2Breakdown.get('attack.core.base').value, 150);
  assert.equal(e2Breakdown.get('attack.equipment.base').value, 50);
  assert.equal(e2Breakdown.get('attack.pet.contributionBase').value, 20);
  assert.equal(e2Breakdown.get('attack.pet.contribution').value, 25);
  assert.equal(e2Exchange.combatStatBreakdown.unitRef, 'enemy:2');

  assert.deepEqual(e1.latentAlternatives.map(row => row.kind), [
    'unknown_current_profile', 'conditional_latest_exchange_profile'
  ]);
  const e1Conditional = e1.latentAlternatives[1];
  assert.equal(e1.latentAlternatives[0].evidenceClass, 'unknown');
  assert.equal(e1.latentAlternatives[0].profileValues.attackCore, undefined);
  assert.ok(e1.latentAlternatives[0].missingEngineFields.includes('petAttackContribution'));
  assert.equal(e1.latentAlternatives[0].simulatable, false);
  assert.equal(e1.latentAlternatives[0].probability, null);
  assert.equal(e1.latentAlternatives[0].probabilityStatus, 'uncalibrated_not_assigned');
  assert.equal(e1.currentPrivateProfile.channels.attackCore.knownness, 'not_observed_as_current_profile');
  assert.equal(e1.currentPrivateProfile.channels.attackCore.value, null);
  assert.equal(e1Conditional.evidenceClass, 'simulator_assumption');
  assert.equal(e1Conditional.temporalScope, 'conditional_composite_exchange_profile');
  assert.equal(e1Conditional.profileValues.attackCore, 80);
  assert.equal(e1Conditional.profileValues.attackEquipment, 22);
  assert.equal(e1Conditional.profileValues.petDefenseContribution, 0);
  assert.ok(e1Conditional.missingEngineFields.includes('petAttackContribution'));
  assert.equal(e1Conditional.profileComplete, false);
  assert.equal(e1Conditional.engineRosterReady, false);
  assert.equal(e1Conditional.simulatable, false);
  assert.equal(e1Conditional.sourceEventChronologyAuthenticated, false);
  assert.equal(e1Conditional.decisionEligible, false);
  assert.equal(e1Conditional.probability, null);
  assert.equal(e1Conditional.probabilityStatus, 'uncalibrated_not_assigned');
  assert.ok(e1Conditional.exchangeFieldEvidence.petDefenseContribution.sourcePath
    .endsWith('.pet_defense_contribution'));
  assert.equal(e1Conditional.exchangeFieldEvidence.petDefenseContribution.logId, 4);
  assert.equal(e1Conditional.exchangeFieldEvidence.petDefenseContribution.role, 'target');

  const componentChangedBelief = makeBelief(payload({ componentChanged: true }));
  assert.notEqual(belief.worlds[0].worldStateSha256,
    componentChangedBelief.worlds[0].worldStateSha256);
  assert.equal(belief.worlds[0].knownnessSha256,
    componentChangedBelief.worlds[0].knownnessSha256);
  const changedWorldBreakdown = componentChangedBelief.worlds[0].worldState.opponents
    .find(row => row.unitRef === 'enemy:1').exchangeStatBreakdownObservations
    .find(row => row.logId === 4 && row.role === 'target');
  assert.equal(changedWorldBreakdown.fields.find(row =>
    row.componentPath === 'defense.core.base').value, 63);

  const features = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(features.schema, 'veyra.opponent_runtime_state_features.v1.7.0');
  assert.equal(features.provider.sourceSha256, providerRow.sha256);
  assert.deepEqual(features.decisionCursor, belief.decisionCursor);
  assert.ok(features.features.some(row => row.actorRef === 'ally:1'
    && row.field === 'actor_skill.0.tokenCost'
    && row.value === 0 && row.knownness === 'observed_numeric_zero'));
  assert.ok(features.features.some(row => row.actorRef === 'enemy:1'
    && row.field === 'private_skill_inventory.status'
    && row.knownness === 'not_observed_private_opponent_inventory'));
  assert.equal(features.features.some(row => row.field.startsWith('exchange.')
    || row.field.startsWith('exchange_resolution.') || row.field.startsWith('exchange_context.')
    || row.field.startsWith('exchange_stat_breakdown.')), false,
  'formula outcomes without source-authenticated event chronology remain historical-only');
  const conditionalFeature = features.features.find(row => row.actorRef === 'enemy:1'
    && row.field === 'latent_profile.conditional-latest-exchange-profile');
  assert.equal(conditionalFeature.knownness, 'conditional_hypothesis');
  assert.equal(conditionalFeature.evidenceClass, 'simulator_assumption');
  assert.equal(conditionalFeature.sourceEventChronologyAuthenticated, false);
  assert.equal(conditionalFeature.decisionEligible, false);
  assert.ok(conditionalFeature.exchangeFieldEvidence.petDefenseContribution);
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

  // When one opponent appears in multiple exchanges, retain one conditional
  // hypothesis per exchange as well as the existing per-field latest composite.
  // This preserves within-event channel co-occurrence instead of blending the
  // attack/defence operands from different logs into one synthetic profile.
  const multiExchangeBelief = makeBelief(payloadWithMultipleOpponentExchanges());
  const multiExchangeEnemy = multiExchangeBelief.opponents.find(row => row.ref === 'enemy:1');
  assert.equal(multiExchangeEnemy.exchangeObservations.length, 2);
  const exchangeAlternatives = multiExchangeEnemy.latentAlternatives
    .filter(row => row.kind === 'conditional_exchange_snapshot_profile');
  assert.equal(exchangeAlternatives.length, 2);
  const byExchangeId = new Map(exchangeAlternatives.map(row => [row.id, row]));
  const log4Target = byExchangeId.get('conditional-exchange-profile-log-4-target');
  const log5Actor = byExchangeId.get('conditional-exchange-profile-log-5-actor');
  assert.ok(log4Target && log5Actor, 'each source exchange has a deterministic actor-specific alternative');

  assert.equal(log4Target.selectedExchangeRole, 'target');
  assert.deepEqual(log4Target.selectedLogIds, [4]);
  assert.equal(log4Target.compositeAcrossExchanges, false);
  assert.equal(log4Target.profileValues.attackCore, 80);
  assert.equal(log4Target.profileValues.attackEquipment, 22);
  assert.equal(log4Target.profileValues.petDefenseContribution, 0);
  assert.equal(Object.hasOwn(log4Target.profileValues, 'petAttackContribution'), false,
    'the first alternative must not import a pet-attack channel from the later exchange');
  assert.equal(log4Target.exchangeFieldEvidence.attackCore.sourcePath,
    'new_logs[id=4].details.formula.defender_attack_core_effective');
  assert.equal(log4Target.exchangeFieldEvidence.attackCore.evidenceRef,
    'live-response:7001:log:4');

  assert.equal(log5Actor.selectedExchangeRole, 'actor');
  assert.deepEqual(log5Actor.selectedLogIds, [5]);
  assert.equal(log5Actor.compositeAcrossExchanges, false);
  assert.equal(log5Actor.profileValues.attackCore, 170);
  assert.equal(log5Actor.profileValues.attackEquipment, 55);
  assert.equal(log5Actor.profileValues.petAttackContribution, 25);
  assert.equal(Object.hasOwn(log5Actor.profileValues, 'petDefenseContribution'), false,
    'the second alternative must not import a pet-defence channel from the earlier exchange');
  assert.equal(log5Actor.exchangeFieldEvidence.attackCore.sourcePath,
    'new_logs[id=5].details.formula.attack_core_effective');
  assert.equal(log5Actor.exchangeFieldEvidence.attackCore.evidenceRef,
    'live-response:7001:log:5');

  for (const alternative of exchangeAlternatives) {
    assert.equal(alternative.evidenceClass, 'simulator_assumption');
    assert.equal(alternative.temporalScope, 'conditional_single_exchange_profile');
    assert.equal(alternative.sourceEventChronologyAuthenticated, false);
    assert.equal(alternative.decisionEligible, false);
    assert.equal(alternative.probability, null);
    assert.equal(alternative.probabilityStatus, 'uncalibrated_not_assigned');
    assert.equal(alternative.engineRosterReady, false);
    assert.equal(alternative.simulatable, false);
    assert.equal(alternative.engineRosterProjection.engineRosterReady, false,
      'exchange-local formula operands never establish current Native roster readiness');
    assert.ok(alternative.engineRosterProjection.missingRequiredFields
      .includes('exchangeSnapshotNotCurrentProfile'));
    assert.equal(alternative.evidenceRefs.length, 1);
  }
  assert.equal(multiExchangeBelief.worldCoverage.theoreticalCount, 4,
    'the unknown, latest-composite and two exchange-local opponent alternatives remain explicit worlds');
  assert.equal(multiExchangeBelief.worldCoverage.generatedCount, 4);
  assert.ok(multiExchangeBelief.worlds.some(world => world.knownnessMap.opponents
    .find(row => row.unitRef === 'enemy:1').selectedAlternative.kind
      === 'conditional_exchange_snapshot_profile'));

  const multiExchangeFeatures = projectOpponentRuntimeStateFeatures(multiExchangeBelief);
  for (const id of [log4Target.id, log5Actor.id]) {
    const feature = multiExchangeFeatures.features.find(row => row.actorRef === 'enemy:1'
      && row.field === 'latent_profile.' + id);
    assert.equal(feature.knownness, 'conditional_hypothesis');
    assert.equal(feature.evidenceClass, 'simulator_assumption');
    assert.equal(feature.decisionEligible, false);
  }
  assert.equal(multiExchangeFeatures.wprReady, false);
  assert.equal(multiExchangeFeatures.decisionPointReady, false,
    'exchange-scoped alternatives cannot fill an unauthenticated decision cursor');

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
  const currentViewerBinding = makeCurrentViewerBinding(source);
  const base = {
    matchId: 7001,
    currentViewerBinding,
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
  }), /caller currentViewerBinding\.currentViewerTurnVerified must match/);

  const bounded = buildOpponentRuntimeStateBelief({
    ...base, decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 }, maxWorlds: 4
  });
  assert.equal(bounded.worldCoverage.status, 'complete_enumeration');
  assert.equal(bounded.worldCoverage.generatedCount, 4);
  assert.equal(bounded.worldCoverage.theoreticalCount, 4);
  assert.equal(bounded.worldCoverage.omittedCount, 0);
}

// R246 batches are immutable producer-issued snapshots. Neither nested
// returned data nor caller-owned raw payload objects may rewrite evidence
// consumed and hashed by the belief provider.
{
  const source = payload();
  source.new_logs.push(resourceLog(6, { key: 'enemy-key-1', side: 'enemy' }, {
    resource: 'Mana', before: 12, after: 10, max: 100, consumed_before_gain: false
  }));
  source.last_log_id = 6;
  const baselineBelief = makeBelief(structuredClone(source));
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const currentViewerBinding = makeCurrentViewerBinding(source);
  assert.equal(Object.isFrozen(source), false, 'the caller-owned raw response is not frozen');
  assert.equal(Object.isFrozen(source.new_logs[0].details), false,
    'the nested caller-owned raw log payload is not frozen');
  const enemyRow = batch.rosterState.find(row => row.unitKey === 'enemy-key-1');
  assert.ok(enemyRow);
  assert.equal(Object.isFrozen(batch), true);
  assert.equal(Object.isFrozen(enemyRow.fields), true);
  assert.throws(() => { enemyRow.fields.hp.value = 7; }, TypeError);
  assert.throws(() => { batch.attackObservations[0].rawFormula.attack_core_effective = 7; }, TypeError);
  assert.throws(() => { batch.resourceObservations[0].before = 1; }, TypeError);
  assert.throws(() => { batch.logRows[0].kind = 'status'; }, TypeError);
  assert.notStrictEqual(batch.logRows[0].rawDetailsSnapshot, source.new_logs[0].details);
  assert.notStrictEqual(batch.logRows[0].rawDetailsSnapshot.formula,
    source.new_logs[0].details.formula,
    'nested raw formula values are deeply detached rather than merely top-level copied');
  assert.equal(Object.isFrozen(batch.logRows[0].rawDetailsSnapshot.formula), true,
    'all nested detached log/formula data is immutable');
  source.teams.enemy.players_by_num['1'].hp = 7;
  source.new_logs[0].details.formula.attack_core_effective = 7;
  source.new_logs[2].details.formula.after = 1;
  const belief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 1, eventOrder: 2 },
    currentViewerBinding,
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  });
  assert.equal(belief.opponents.find(row => row.ref === 'enemy:1').publicState.hp.value, 80,
    'belief uses the source HP captured by the R246 extractor, not later raw-payload edits');
  assert.equal(belief.coverage.observedExchangeCount, 4,
    'attack/exchange evidence remains the immutable extracted version');
  assert.equal(belief.opponents.find(row => row.ref === 'enemy:1')
    .resourceTransitionObservations[0].fields.after.value, 10,
    'event/resource projection remains the immutable extracted version');
  assert.equal(belief.sourceEvidence.sha256, baselineBelief.sourceEvidence.sha256,
    'post-extraction source-payload mutations cannot change the evidence digest consumed by the provider');
  assert.equal(typeof require('../runtime/adapters/source_response_identity.js').bindObservationR246Batch,
    'undefined', 'the response identity module exposes no caller-mintable R246 batch binder');
  assert.throws(() => buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7 },
    currentViewerBinding,
    observationBatch: { ...batch, rosterState: structuredClone(batch.rosterState) },
    providerSourceSha256: providerRow.sha256
  }), /immutable producer-issued R246 snapshot/,
  'a copied envelope cannot mint the R246 issuer capability');
}

// The R244 turn-owner capability is a normalizer-owned WeakMap entry, not a
// caller-asserted source string or Boolean. It is required even when the
// optional me.skills sidecar is not part of this belief.
{
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const currentViewerBinding = makeCurrentViewerBinding(source, { includeSkillInventory: false });
  const base = {
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding,
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  };
  const { r244NormalizedState: _unboundState, ...callerOnlyBinding } = currentViewerBinding;
  const unboundBelief = buildOpponentRuntimeStateBelief({
    ...base,
    decisionPointIdentity: makeDecisionPointIdentity(),
    currentViewerBinding: callerOnlyBinding
  });
  assert.equal(unboundBelief.perspective.binding, 'unverified_caller_asserted_context_only');
  assert.equal(unboundBelief.perspective.bindingVerified, false);
  assert.equal(unboundBelief.perspective.decisionEligible, false);
  assert.equal(unboundBelief.perspective.actorId, null,
    'caller labels without a normalizer-owned capability cannot mint a Native actor ID');
  assert.equal(unboundBelief.controlledActor.currentViewerBindingVerified, false);
  assert.equal(unboundBelief.controlledActor.actorSkillInventory.status,
    'not_supplied_to_belief_provider');
  assert.equal(unboundBelief.opponents.find(row => row.ref === 'enemy:1')
    .effectMemberObservations.status, 'unavailable_without_exact_r244_binding');
  assert.equal(unboundBelief.opponents.find(row => row.ref === 'enemy:1')
    .effectMemberObservations.knownness, 'not_bound_to_exact_r244_source_response');
  assert.equal(unboundBelief.opponents.find(row => row.ref === 'enemy:1')
    .effectMemberObservations.decisionEligible, false);
  assert.equal(unboundBelief.decisionPointIdentity, null);
  assert.equal(unboundBelief.decisionPointReady, false);
  assert.equal(unboundBelief.callerAssertedDecisionContext.status,
    'unbound_current_viewer_context');
  assert.equal(unboundBelief.authority.currentViewerTurnIdentityAuthenticated, false,
    'the caller-provided turn-verified label is not upgraded to a source capability');
  assert.equal(unboundBelief.worlds.length, 0,
    'an unbound perspective may retain unavailable roster observations but cannot create opponent worlds');
  assert.equal(unboundBelief.worldCoverage.status, 'unbound_current_viewer_context');
  assert.throws(() => projectOpponentRuntimeStateFeatures(unboundBelief),
    /normalizer-bound current-viewer perspective/,
    'unverified caller perspective cannot be projected into WPR/Strategic Move features');

  assert.throws(() => buildOpponentRuntimeStateBelief({
    ...base,
    currentViewerBinding: {
      ...currentViewerBinding,
      unitKey: 'enemy-key-1',
      side: 'enemy',
      actorId: 'game-client:enemy:1'
    }
  }), /caller currentViewerBinding.unitKey must match/);

  const copiedState = structuredClone(currentViewerBinding.r244NormalizedState);
  assert.throws(() => buildOpponentRuntimeStateBelief({
    ...base,
    currentViewerBinding: {
      ...currentViewerBinding,
      r244NormalizedState: copiedState
    }
  }), /normalizer-owned current-viewer capability/);

  const mutableState = currentViewerBinding.r244NormalizedState;
  const originalTurnKey = mutableState.turn.key;
  const originalTurnSide = mutableState.turn.side;
  mutableState.turn.key = 'enemy-key-1';
  mutableState.turn.side = 'enemy';
  assert.throws(() => buildOpponentRuntimeStateBelief({
    ...base,
    currentViewerBinding: {
      ...currentViewerBinding,
      unitKey: 'enemy-key-1',
      side: 'enemy',
      actorId: 'game-client:enemy:1'
    }
  }), /caller currentViewerBinding.unitKey must match/);
  // The normalizer's private immutable capability remains authoritative even
  // if a consumer mutates its public normalized projection after normalization.
  const originalOwnerBelief = buildOpponentRuntimeStateBelief(base);
  assert.equal(originalOwnerBelief.controlledActor.ref, 'ally:1');
  mutableState.turn.key = originalTurnKey;
  mutableState.turn.side = originalTurnSide;
}

{
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 2 });
  const belief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: makeCurrentViewerBinding(source),
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  });
  assert.equal(belief.coverage.responseBatchContiguous, false);
  assert.equal(belief.coverage.responseBatchStatus, 'response_batch_has_cursor_gaps');
  const enemy = belief.opponents.find(unit => unit.ref === 'enemy:1');
  assert.equal(enemy.latentAlternatives.length, 2,
    'the same response may support a conditional profile hypothesis despite a cursor gap');
  assert.equal(enemy.latentAlternatives[1].kind, 'conditional_latest_exchange_profile');
  assert.equal(enemy.latentAlternatives[1].sourceEventChronologyAuthenticated, false);
  assert.equal(enemy.exchangeObservations[0].decisionEligibility.eligibleAtDecision, false);
  assert.equal(enemy.decisionTimeExchangeObservations.length, 0);
}

{
  const source = payload();
  const enemy = source.teams.enemy.players_by_num['1'];
  const ally = source.teams.ally.players_by_num['1'];
  source.new_logs.push(log(6, { ...enemy, side: 'enemy' }, { ...ally, side: 'ally' }, {
    attack_core_effective: 99,
    equipment_attack: 29,
    pet_attack_contribution: 12,
    pet_attack_raw_total: 14,
    attacker_defense_core_effective: 78,
    attacker_equipment_defense: 19,
    attacker_pet_defense_raw_total: 7
  }, 'Composite Follow-up'));
  source.last_log_id = 6;
  const belief = makeBelief(source);
  const enemyOne = belief.opponents.find(row => row.ref === 'enemy:1');
  const alternative = enemyOne.latentAlternatives.find(row =>
    row.kind === 'conditional_latest_exchange_profile');
  assert.ok(alternative);
  assert.equal(alternative.profileComplete, true);
  assert.deepEqual(alternative.missingEngineFields, []);
  assert.deepEqual(alternative.profileValues, {
    attackCore: 99,
    attackEquipment: 29,
    petAttackContribution: 12,
    defenseCore: 78,
    defenseEquipment: 19,
    petDefenseContribution: 0,
    petDefenseRaw: 7
  });
  assert.equal(alternative.exchangeFieldEvidence.attackCore.logId, 6);
  assert.equal(alternative.exchangeFieldEvidence.attackCore.role, 'actor');
  assert.equal(alternative.exchangeFieldEvidence.petAttackContribution.logId, 6);
  assert.equal(alternative.exchangeFieldEvidence.petDefenseContribution.logId, 4);
  assert.equal(alternative.exchangeFieldEvidence.petDefenseContribution.role, 'target');
  assert.deepEqual(alternative.selectedLogIds, [4, 6]);
  assert.equal(alternative.compositeAcrossExchanges, true);
  assert.equal(alternative.selectionBasis,
    'highest_log_id_per_missing_field_with_role_lexicographic_tiebreak_not_authenticated_event_order');
  assert.equal(alternative.sourceEventChronologyAuthenticated, false);
  assert.equal(alternative.decisionEligible, false);
  assert.equal(alternative.probability, null);
  assert.equal(alternative.probabilityStatus, 'uncalibrated_not_assigned');
  assert.equal(alternative.engineRosterReady, false);
  assert.equal(alternative.simulatable, false);
  assert.equal(enemyOne.currentPrivateProfile.channels.attackCore.knownness,
    'not_observed_as_current_profile');
  assert.equal(enemyOne.currentPrivateProfile.profileValues.attackCore, undefined);
  const conditionalWorld = belief.worlds.find(world =>
    world.alternatives.some(row => row.unitRef === 'enemy:1'
      && row.kind === 'conditional_latest_exchange_profile'));
  assert.ok(conditionalWorld);
  assert.equal(conditionalWorld.actorProfiles['enemy:1'].attackCore, 99);
  assert.equal(conditionalWorld.profileComplete, false);
  assert.equal(conditionalWorld.engineRosterReady, false);
  assert.equal(conditionalWorld.simulatable, false);
  assert.equal(conditionalWorld.worldState.engineRosterProjection.scenarioDecisionReady, false);
  assert.equal(belief.decisionPointReady, false);
  const featureProjection = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(featureProjection.decisionPointReady, false);
  assert.equal(featureProjection.wprReady, false);
  const feature = featureProjection.features.find(row =>
    row.actorRef === 'enemy:1' && row.field === 'latent_profile.conditional-latest-exchange-profile');
  assert.equal(feature.knownness, 'conditional_hypothesis');
  assert.equal(feature.compositeAcrossExchanges, true);
  assert.deepEqual(feature.exchangeFieldEvidence, alternative.exchangeFieldEvidence);
}

// A source-present malformed profile field cannot be overwritten by a formula
// value; absent exchange observations leave only the unknown baseline.
{
  const malformedSource = payload();
  malformedSource.teams.enemy.players_by_num['1'].attack_core_effective = 'not-a-number';
  const malformedBelief = makeBelief(malformedSource);
  const malformedEnemy = malformedBelief.opponents.find(row => row.ref === 'enemy:1');
  const malformedAlternative = malformedEnemy.latentAlternatives.find(row =>
    row.kind === 'conditional_latest_exchange_profile');
  assert.ok(malformedAlternative);
  assert.equal(malformedEnemy.currentPrivateProfile.channels.attackCore.knownness,
    'malformed_numeric_string_or_text');
  assert.equal(Object.prototype.hasOwnProperty.call(malformedAlternative.profileValues, 'attackCore'), false);

  const noExchangeSource = payload();
  noExchangeSource.new_logs = [];
  const noExchangeBelief = makeBelief(noExchangeSource);
  const noExchangeEnemy = noExchangeBelief.opponents.find(row => row.ref === 'enemy:1');
  assert.deepEqual(noExchangeEnemy.latentAlternatives.map(row => row.kind),
    ['unknown_current_profile']);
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
    currentViewerBinding: makeCurrentViewerBinding(source),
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
    'seven current combat-profile operands are complete');
  assert.equal(enemyOne.engineRosterProjection.schema,
    'veyra.r173_engine_roster_projection.v3');
  assert.equal(enemyOne.engineRosterProjection.profileCompleteness.complete, true);
  assert.equal(enemyOne.engineRosterProjection.engineRosterReady, false,
    'a complete profile is not a complete R173 combatant while required Engine state is absent');
  assert.ok(enemyOne.engineRosterProjection.missingRequiredFields.includes('chaosMarks'));
  assert.ok(enemyOne.engineRosterProjection.missingRequiredFields.includes('oathShieldLayer'));
  assert.ok(enemyOne.engineRosterProjection.missingRequiredFields.includes('poisonStatus'));
  assert.equal(enemyOne.engineRosterProjection.valueDefaultsApplied, false);
  assert.equal(enemyOne.engineRosterProjection.missingFieldsSynthesized, false);
  assert.equal(enemyOne.latentAlternatives[0].engineRosterReady, false);
  assert.equal(enemyOne.latentAlternatives[0].simulatable, false,
    'profile completeness alone must not label the alternative Engine-simulatable');
  assert.equal(belief.worlds[0].profileComplete, false,
    'the controlled actor also needs a complete seven-channel profile');
  assert.equal(belief.worlds[0].engineRosterReady, false);
  assert.equal(belief.worlds[0].scenarioDecisionReady, false);
  assert.equal(belief.worlds[0].simulatable, false);
  assert.equal(belief.worlds[0].worldState.engineRosterProjection.scenarioDecisionReady, false);
}

{
  const emptySource = payload();
  emptySource.me.skills = [];
  const emptyCurrentViewerBinding = makeCurrentViewerBinding(emptySource);
  const emptyBatch = extractLiveCombatStatObservationsResearch246(emptySource, { sinceLogId: 3 });
  const emptySkillBelief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: emptyCurrentViewerBinding,
    observationBatch: emptyBatch,
    providerSourceSha256: providerRow.sha256
  });
  assert.equal(emptySkillBelief.controlledActor.actorSkillInventory.status, 'observed_empty');
  assert.equal(emptySkillBelief.controlledActor.actorSkillInventory.sourceFieldState, 'empty_array');

  const missingSource = payload();
  delete missingSource.me.skills;
  const missingCurrentViewerBinding = makeCurrentViewerBinding(missingSource, { includeSkillInventory: false });
  const missingBatch = extractLiveCombatStatObservationsResearch246(missingSource, { sinceLogId: 3 });
  const missingSkillBelief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: missingCurrentViewerBinding,
    observationBatch: missingBatch,
    providerSourceSha256: providerRow.sha256
  });
  assert.equal(missingSkillBelief.controlledActor.actorSkillInventory.status,
    'not_supplied_to_belief_provider');
  assert.equal(missingSkillBelief.controlledActor.actorSkillInventory.knownness, 'unknown');

  const forgedSource = payload();
  const forgedBatch = extractLiveCombatStatObservationsResearch246(forgedSource, { sinceLogId: 3 });
  const forgedCurrentViewerBinding = makeCurrentViewerBinding(forgedSource, { includeSkillInventory: false });
  const forgedEnvelopeBelief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: {
      ...forgedCurrentViewerBinding,
      skillInventoryObservation: makeActorSkillInventory()
    },
    observationBatch: forgedBatch,
    providerSourceSha256: providerRow.sha256
  });
  assert.equal(forgedEnvelopeBelief.controlledActor.actorSkillInventory.status,
    'not_supplied_to_belief_provider');
  assert.equal(forgedEnvelopeBelief.controlledActor.actorSkillInventory.knownness, 'unknown');
  assert.equal(forgedEnvelopeBelief.controlledActor.actorSkillInventory.evidenceClass, 'unknown');
  assert.equal(forgedEnvelopeBelief.controlledActor.actorSkillInventory.source, null);

  const olderPoll = payload();
  const newerPoll = payload();
  newerPoll.me.skills[0].name = 'Updated Slash Descriptor';
  const olderCurrentViewerBinding = makeCurrentViewerBinding(olderPoll);
  const olderNormalizedState = olderCurrentViewerBinding.r244NormalizedState;
  const newerNormalizedState = normalizeCurrentViewerState(newerPoll);
  const newerObservationBatch = extractLiveCombatStatObservationsResearch246(newerPoll, { sinceLogId: 3 });
  const olderInventory = gameClientState.readNormalizedR244SkillInventoryObservation(olderNormalizedState);
  const newerInventory = gameClientState.readNormalizedR244SkillInventoryObservation(newerNormalizedState);
  assert.equal(olderInventory.matchId, newerInventory.matchId);
  assert.equal(olderInventory.turnNo, newerInventory.turnNo);
  assert.equal(olderInventory.lastLogId, newerInventory.lastLogId);
  assert.equal(olderInventory.actorUnitKey, newerInventory.actorUnitKey);
  assert.notEqual(olderInventory.skills[0].name, newerInventory.skills[0].name);
  assert.throws(() => buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: olderCurrentViewerBinding,
    observationBatch: newerObservationBatch,
    providerSourceSha256: providerRow.sha256
  }), /exact same source response object/);
}

{
  const source = payload();
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  assert.throws(() => buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: makeCurrentViewerBinding(source),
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
    currentViewerBinding: makeCurrentViewerBinding(source),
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
    currentViewerBinding: makeCurrentViewerBinding(source),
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
    currentViewerBinding: makeCurrentViewerBinding(source),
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
    currentViewerBinding: makeCurrentViewerBinding(source),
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
  const statusSource = payload();
  Object.assign(statusSource.teams.ally.players_by_num['1'], {
    poisonTurns: 0, poisoned: false, bleedStacks: 0, bleedTurns: 0
  });
  Object.assign(statusSource.teams.enemy.players_by_num['1'], {
    poisonTurns: 0, poisoned: false, bleedStacks: 2, bleedTurns: 3
  });
  const baseline = makeBelief(statusSource);
  const enemy = baseline.opponents.find(row => row.ref === 'enemy:1');
  assert.deepEqual(enemy.statusObservations.map(row => row.value), [0, false, 2, 3, null, null]);
  assert.deepEqual(enemy.statusObservations.map(row => row.knownness), [
    'observed_numeric_zero', 'observed_boolean_false',
    'observed_numeric_positive', 'observed_numeric_positive',
    'absent', 'absent'
  ]);
  assert.ok(enemy.statusObservations.every(row => row.temporalScope === 'current_same_response_roster'
    && row.matchId === '7001' && row.turnNo === 7 && row.observedAtLogId === 5));
  assert.equal(enemy.engineRosterProjection.statusCoverage.complete, false,
    'Revive shield amount/clock are absent and remain an Engine coverage blocker');
  assert.equal(enemy.engineRosterProjection.statusCoverage.poisonStatus.known, true);
  assert.equal(enemy.engineRosterProjection.statusCoverage.bleedStatus.known, true);
  assert.equal(enemy.engineRosterProjection.statusCoverage.reviveShield.known, false);
  assert.deepEqual(enemy.engineRosterProjection.engineStatusFields, {
    poisonTurns: 0, poisoned: false, bleedStacks: 2, bleedTurns: 3
  });
  assert.equal(enemy.engineRosterProjection.engineRosterReady, false,
    'the remaining native combatant and scheduler fields are still missing');
  const features = projectOpponentRuntimeStateFeatures(baseline);
  assert.equal(features.features.some(row => /poison|bleed|statusObservations|engineRoster/.test(row.field)), false,
    'R246 status provenance must not be added to the public WPR feature projection');

  const changedSource = structuredClone(statusSource);
  changedSource.teams.enemy.players_by_num['1'].poisonTurns = 2;
  changedSource.teams.enemy.players_by_num['1'].poisoned = true;
  const changed = makeBelief(changedSource);
  assert.notEqual(baseline.sourceEvidence.sha256, changed.sourceEvidence.sha256);
  assert.notEqual(baseline.worlds[0].worldStateSha256, changed.worlds[0].worldStateSha256);
  assert.equal(baseline.worlds[0].knownnessSha256, changed.worlds[0].knownnessSha256,
    'a changed observed status value does not change field knownness');
  const baselineEngineStatus = baseline.worlds[0].worldState.engineRosterProjection.actors
    .find(row => row.actorRef === 'enemy:1').statusCoverage.fields;
  const changedEngineStatus = changed.worlds[0].worldState.engineRosterProjection.actors
    .find(row => row.actorRef === 'enemy:1').statusCoverage.fields;
  assert.equal(baselineEngineStatus.find(row => row.field === 'poisonTurns').knownness,
    'observed_numeric_zero',
    'the Engine projection retains the precise observed zero classification');
  assert.equal(changedEngineStatus.find(row => row.field === 'poisonTurns').knownness,
    'observed_numeric_positive',
    'the Engine projection retains the precise observed positive classification');
  assert.equal(changed.opponents.find(row => row.ref === 'enemy:1')
    .statusObservations.find(row => row.field === 'poisonTurns').value, 2);

  // The controlled actor uses the same value-independent knownness identity.
  const changedControlledSource = structuredClone(statusSource);
  changedControlledSource.teams.ally.players_by_num['1'].poisonTurns = 2;
  changedControlledSource.teams.ally.players_by_num['1'].poisoned = true;
  const changedControlled = makeBelief(changedControlledSource);
  assert.notEqual(baseline.sourceEvidence.sha256, changedControlled.sourceEvidence.sha256);
  assert.notEqual(baseline.worlds[0].worldStateSha256, changedControlled.worlds[0].worldStateSha256);
  assert.equal(baseline.worlds[0].knownnessSha256, changedControlled.worlds[0].knownnessSha256,
    'a controlled-actor status value change preserves source/type knownness');
  const baselineControlledStatus = baseline.worlds[0].worldState.engineRosterProjection.actors
    .find(row => row.actorRef === 'ally:1').statusCoverage.fields;
  const changedControlledStatus = changedControlled.worlds[0].worldState.engineRosterProjection.actors
    .find(row => row.actorRef === 'ally:1').statusCoverage.fields;
  assert.equal(baselineControlledStatus.find(row => row.field === 'poisonTurns').knownness,
    'observed_numeric_zero');
  assert.equal(changedControlledStatus.find(row => row.field === 'poisonTurns').knownness,
    'observed_numeric_positive');

  const legacyOnlySource = payload();
  const legacyOnlyEnemy = legacyOnlySource.teams.enemy.players_by_num['1'];
  Object.assign(legacyOnlyEnemy, { poisoned: true, bleedStacks: 1, bleedTurns: 2 });
  const legacyOnlyProjection = makeBelief(legacyOnlySource)
    .opponents.find(row => row.ref === 'enemy:1').engineRosterProjection;
  assert.deepEqual(legacyOnlyProjection.engineStatusFields, {
    poisoned: true, bleedStacks: 1, bleedTurns: 2
  }, 'a valid legacy Poison boolean is sufficient when no own counter exists');
  assert.equal(legacyOnlyProjection.statusCoverage.poisonStatus.knownness,
    'observed_legacy_boolean');
  assert.equal(legacyOnlyProjection.missingRequiredFields.includes('poisonStatus'), false);

  const conflictingPoisonSource = payload();
  Object.assign(conflictingPoisonSource.teams.enemy.players_by_num['1'], {
    poisonTurns: 0, poisoned: true, bleedStacks: 1, bleedTurns: 2
  });
  const conflictingPoison = makeBelief(conflictingPoisonSource)
    .opponents.find(row => row.ref === 'enemy:1').engineRosterProjection;
  assert.equal(conflictingPoison.statusCoverage.poisonStatus.knownness,
    'contradictory_source_poison_fields');
  assert.equal(conflictingPoison.missingRequiredFields.includes('poisonStatus'), true);
  assert.equal(conflictingPoison.engineRosterReady, false);

  const malformedPoisonSource = payload();
  Object.assign(malformedPoisonSource.teams.enemy.players_by_num['1'], {
    poisonTurns: '2', poisoned: true, bleedStacks: 1, bleedTurns: 2
  });
  const malformedPoison = makeBelief(malformedPoisonSource)
    .opponents.find(row => row.ref === 'enemy:1').engineRosterProjection;
  assert.equal(malformedPoison.statusCoverage.poisonStatus.knownness,
    'malformed_or_unusable_source_poison_field');
  assert.equal(malformedPoison.missingRequiredFields.includes('poisonStatus'), true);

  const inconsistentBleedSource = payload();
  Object.assign(inconsistentBleedSource.teams.enemy.players_by_num['1'], {
    poisonTurns: 2, poisoned: true, bleedStacks: 0, bleedTurns: 1
  });
  const inconsistentBleed = makeBelief(inconsistentBleedSource)
    .opponents.find(row => row.ref === 'enemy:1').engineRosterProjection;
  assert.equal(inconsistentBleed.statusCoverage.bleedStatus.knownness,
    'contradictory_source_bleed_counters');
  assert.equal(inconsistentBleed.missingRequiredFields.includes('bleedStatus'), true);

  const overStackedBleedSource = payload();
  Object.assign(overStackedBleedSource.teams.enemy.players_by_num['1'], {
    poisonTurns: 2, poisoned: true, bleedStacks: 4, bleedTurns: 1
  });
  const overStackedBleed = makeBelief(overStackedBleedSource)
    .opponents.find(row => row.ref === 'enemy:1').engineRosterProjection;
  assert.ok(overStackedBleed.missingRequiredFields.includes('bleedStatus'));
  assert.equal(overStackedBleed.statusCoverage.bleedStatus.knownness,
    'malformed_engine_bleed_stack_count');

  const longClockSource = payload();
  Object.assign(longClockSource.teams.enemy.players_by_num['1'], {
    poisonTurns: 21, poisoned: true, bleedStacks: 3, bleedTurns: 21,
    reviveShieldAmount: 4.5, reviveShieldTurns: 2
  });
  const longClock = makeBelief(longClockSource)
    .opponents.find(row => row.ref === 'enemy:1').engineRosterProjection;
  assert.equal(longClock.engineStatusFields.poisonTurns, 21);
  assert.equal(longClock.engineStatusFields.bleedTurns, 21);
  assert.equal(longClock.engineStatusFields.bleedStacks, 3);
  assert.equal(longClock.statusCoverage.complete, true);
  assert.equal(longClock.statusCoverage.bleedStatus.known, true);
  assert.equal(longClock.statusCoverage.reviveShield.known, true);
  assert.equal(longClock.engineStatusFields.reviveShieldAmount, 4.5);
  assert.equal(longClock.engineStatusFields.reviveShieldTurns, 2);

  const malformedBleedSource = payload();
  Object.assign(malformedBleedSource.teams.enemy.players_by_num['1'], {
    poisonTurns: 2, poisoned: true, bleedStacks: 1, bleedTurns: '1'
  });
  const malformedBleed = makeBelief(malformedBleedSource)
    .opponents.find(row => row.ref === 'enemy:1').engineRosterProjection;
  assert.ok(malformedBleed.missingRequiredFields.includes('bleedStatus'));
  assert.equal(malformedBleed.statusCoverage.bleedStatus.knownness,
    'malformed_numeric_value');

  const inheritedPoisonSource = payload();
  const inheritedPoisonEnemy = inheritedPoisonSource.teams.enemy.players_by_num['1'];
  Object.assign(inheritedPoisonEnemy, { poisoned: true, bleedStacks: 1, bleedTurns: 2 });
  const inheritedPrototype = Object.create(Object.getPrototypeOf(inheritedPoisonEnemy));
  Object.defineProperty(inheritedPrototype, 'poisonTurns', {
    value: 9, enumerable: true, configurable: true
  });
  Object.setPrototypeOf(inheritedPoisonEnemy, inheritedPrototype);
  const inheritedPoison = makeBelief(inheritedPoisonSource)
    .opponents.find(row => row.ref === 'enemy:1').engineRosterProjection;
  assert.deepEqual(inheritedPoison.engineStatusFields, {
    poisoned: true, bleedStacks: 1, bleedTurns: 2
  }, 'inherited Poison counters are ignored as non-own Engine inputs');
  assert.equal(inheritedPoison.statusCoverage.poisonStatus.knownness,
    'observed_legacy_boolean');

  let poisonGetterCalls = 0;
  const accessorPoisonSource = payload();
  const accessorPoisonEnemy = accessorPoisonSource.teams.enemy.players_by_num['1'];
  Object.assign(accessorPoisonEnemy, { poisoned: true, bleedStacks: 1, bleedTurns: 2 });
  const accessorPoisonPrototype = Object.create(Object.getPrototypeOf(accessorPoisonEnemy));
  Object.defineProperty(accessorPoisonPrototype, 'poisonTurns', {
    enumerable: true, configurable: true,
    get() { poisonGetterCalls += 1; return 9; }
  });
  Object.setPrototypeOf(accessorPoisonEnemy, accessorPoisonPrototype);
  const accessorPoison = makeBelief(accessorPoisonSource)
    .opponents.find(row => row.ref === 'enemy:1').engineRosterProjection;
  assert.equal(poisonGetterCalls, 0, 'R246 descriptor inspection must never invoke status accessors');
  assert.equal(accessorPoison.statusCoverage.poisonStatus.knownness,
    'observed_legacy_boolean',
    'an inherited accessor is ignored like other inherited poison counters');
  assert.equal(accessorPoison.missingRequiredFields.includes('poisonStatus'), false);

  let bleedGetterCalls = 0;
  const accessorBleedSource = payload();
  const accessorBleedEnemy = accessorBleedSource.teams.enemy.players_by_num['1'];
  Object.assign(accessorBleedEnemy, { poisonTurns: 1, poisoned: true, bleedStacks: 1 });
  const accessorBleedPrototype = Object.create(Object.getPrototypeOf(accessorBleedEnemy));
  Object.defineProperty(accessorBleedPrototype, 'bleedTurns', {
    enumerable: true, configurable: true,
    get() { bleedGetterCalls += 1; return 2; }
  });
  Object.setPrototypeOf(accessorBleedEnemy, accessorBleedPrototype);
  const accessorBleed = makeBelief(accessorBleedSource)
    .opponents.find(row => row.ref === 'enemy:1').engineRosterProjection;
  assert.equal(bleedGetterCalls, 0, 'R246 descriptor inspection must never invoke status accessors');
  assert.equal(accessorBleed.missingRequiredFields.includes('bleedStatus'), true);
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
  const malformedSource = payload();
  malformedSource.new_logs[0].details.formula.pet_defense_contribution = '0';
  const malformed = extractLiveCombatStatObservationsResearch246(malformedSource, { sinceLogId: 3 });
  const belief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: null, eventOrder: 8 },
    currentViewerBinding: makeCurrentViewerBinding(malformedSource),
    observationBatch: malformed,
    providerSourceSha256: providerRow.sha256
  });
  const enemyOne = belief.opponents.find(unit => unit.ref === 'enemy:1');
  assert.equal(enemyOne.exchangeObservations[0].channels.petDefenseContribution.knownness,
    'malformed_numeric_string_or_text');
  assert.equal(enemyOne.exchangeObservations[0].channels.petDefenseContribution.value, null);
}

// A full 5v5 source roster must include every same-side teammate in the
// actor-state and Engine-roster identity, without synthesizing missing fields.
{
  const source = payload();
  for (let slot = 2; slot <= 5; slot += 1) {
    source.teams.ally.players_by_num[String(slot)] = {
      key: 'ally-key-' + slot,
      alive: true,
      hp: 90 - slot,
      hp_max: 100,
      shield: 0,
      tokens: 2,
      tokens_max: 40,
      role: 'Warrior',
      advanced_resource: 10,
      advanced_resource_max: 100,
      advanced_resource_name: 'Rage',
      effects: [],
      poisonTurns: 0,
      poisoned: false,
      bleedStacks: 0,
      bleedTurns: 0
    };
  }
  for (let slot = 3; slot <= 5; slot += 1) {
    source.teams.enemy.players_by_num[String(slot)] = {
      key: 'enemy-key-' + slot,
      alive: true,
      hp: 85 - slot,
      hp_max: 100,
      shield: 0,
      tokens: 3,
      tokens_max: 40,
      role: 'Mage',
      advanced_resource: 12,
      advanced_resource_max: 100,
      advanced_resource_name: 'Mana',
      effects: [],
      poisonTurns: 0,
      poisoned: false,
      bleedStacks: 0,
      bleedTurns: 0
    };
  }
  const teammateBaseline = makeBelief(source);
  const changedTeammateSource = structuredClone(source);
  changedTeammateSource.teams.ally.players_by_num['2'].poisonTurns = 2;
  changedTeammateSource.teams.ally.players_by_num['2'].poisoned = true;
  const changedTeammate = makeBelief(changedTeammateSource);
  assert.notEqual(teammateBaseline.sourceEvidence.sha256, changedTeammate.sourceEvidence.sha256);
  assert.notEqual(teammateBaseline.worlds[0].worldStateSha256, changedTeammate.worlds[0].worldStateSha256);
  assert.equal(teammateBaseline.worlds[0].knownnessSha256, changedTeammate.worlds[0].knownnessSha256,
    'a same-side teammate status value change preserves source/type knownness');
  const baselineTeammateStatus = teammateBaseline.worlds[0].worldState.engineRosterProjection.actors
    .find(row => row.actorRef === 'ally:2').statusCoverage.fields;
  const changedTeammateStatus = changedTeammate.worlds[0].worldState.engineRosterProjection.actors
    .find(row => row.actorRef === 'ally:2').statusCoverage.fields;
  assert.equal(baselineTeammateStatus.find(row => row.field === 'poisonTurns').knownness,
    'observed_numeric_zero');
  assert.equal(changedTeammateStatus.find(row => row.field === 'poisonTurns').knownness,
    'observed_numeric_positive');
  assert.equal(teammateBaseline.worlds[0].knownnessMap.teammates
    .find(row => row.unitRef === 'ally:2').status.poisonTurns, 'observed_numeric');
  const belief = teammateBaseline;
  assert.equal(belief.teammates.length, 4,
    'all four same-side teammates must be represented separately from the controlled actor');
  assert.deepEqual(belief.teammates.map(row => row.ref), [
    'ally:2', 'ally:3', 'ally:4', 'ally:5'
  ]);
  assert.equal(belief.opponents.length, 5);
  assert.equal(belief.coverage.teammateCount, 4);
  const world = belief.worlds[0];
  assert.equal(world.worldState.teammates.length, 4);
  assert.equal(belief.teammates[0].effectMemberObservations.knownness, 'empty_array');
  assert.equal(world.worldState.teammates[0].effectMemberObservations.effectCount, 0,
    'same-response teammate effect observations must survive into each materialized world');
  assert.equal(world.worldState.engineRosterProjection.actors.length, 10);
  assert.equal(world.worldState.engineRosterProjection.rosterShape.actorCount, 10);
  assert.equal(world.worldState.engineRosterProjection.rosterShape.actorCount, 10);
  assert.equal(world.worldState.engineRosterProjection.rosterShape.allyCount, 5);
  assert.equal(world.worldState.engineRosterProjection.rosterShape.enemyCount, 5);
  assert.equal(world.worldState.engineRosterProjection.supportedNativeShape, true);
  assert.equal(world.worldState.engineRosterProjection.allActorsReady, false,
    'missing Native combatant fields on any actor keep the full roster not ready');
  assert.equal(world.engineRosterReady, false);
  assert.equal(world.simulatable, false);
  assert.equal(world.worldState.engineRosterProjection.scenarioDecisionReady, false);
  assert.equal(world.worldIdentity.worldStateSha256, world.worldStateSha256);
  assert.ok(world.worldState.engineRosterProjection.actors.every(row => row.actorRef),
    'every projected actor must retain its source roster identity');
}

// R244 effect-member provenance is retained in a normalizer-owned frozen
// sidecar and consumed only when the R244 state and R246 batch share the
// identical source response object. It remains display evidence, not mechanics.
{
  const source = payload();
  source.teams.enemy.players_by_num['1'].effects = [
    { key: 'poison', kind: 'debuff', label: 'Poison', turns: 0, value: 0, extra: true },
    { key: 'bind', kind: null, label: '', turns: 2, value: false },
    { kind: 'status', turns: 2 }
  ];
  const sourceBefore = structuredClone(source);
  const normalized = normalizeCurrentViewerState(source);
  const snapshot = gameClientState.readNormalizedR244EffectMemberObservations(normalized);
  assert.ok(snapshot, 'eligible same-response R244 normalization exposes roster effect provenance');
  assert.equal(Object.isFrozen(snapshot), true);
  assert.equal(Object.isFrozen(snapshot.actors), true);
  assert.equal(Object.isFrozen(snapshot.actors.find(row => row.actorUnitKey === 'enemy-key-1')
    .effectMemberFieldObservations[0].sourceFieldStates), true);

  // Mutating the caller-visible normalized projection cannot mutate the private
  // source-bound immutable snapshot that the provider will consume.
  normalized.teams.enemy[0].effects[0].key = 'forged';
  normalized.teams.enemy[0].effectMemberFieldObservations[0].sourceFieldStates.key = 'number_zero';
  const belief = makeBelief(source, {
    currentViewerBinding: {
      unitKey: 'ally-key-1',
      actorId: 'game-client:ally:1',
      side: 'ally',
      currentViewerTurnVerified: true,
      source: 'r244_same_response_turn_binding',
      r244NormalizedState: normalized
    }
  });
  const opponent = belief.opponents.find(row => row.ref === 'enemy:1');
  const effects = opponent.effectMemberObservations;
  assert.equal(effects.status, 'observed_nonempty_array');
  assert.equal(effects.knownness, 'nonempty_array');
  assert.equal(effects.sourcePath, 'teams.enemy.players_by_num.1.effects');
  assert.equal(effects.temporalScope, 'current_same_response_roster_display_only');
  assert.equal(effects.mechanicsInterpretation, 'display_only_not_engine_effect_semantics');
  assert.equal(effects.decisionEligible, false);
  assert.equal(effects.effects[0].fields.key.value, 'poison',
    'provider consumes the immutable normalizer-owned value, not the mutable display projection');
  assert.equal(effects.effects[0].fields.turns.value, 0);
  assert.equal(effects.effects[0].fields.turns.knownness, 'observed_numeric_zero');
  assert.equal(effects.effects[0].fields.turns.sourceFieldState, 'number_zero');
  assert.equal(effects.effects[0].fields.value.value, '0',
    'the public display normalizer retains its established string projection');
  assert.equal(effects.effects[0].fields.value.sourceFieldState, 'number_zero');
  assert.equal(effects.effects[0].unmodeledMemberCount, 1);
  assert.equal(effects.effects[1].fields.kind.value, null);
  assert.equal(effects.effects[1].fields.kind.knownness, 'explicit_null');
  assert.equal(effects.effects[1].fields.label.value, '');
  assert.equal(effects.effects[1].fields.label.knownness, 'empty_string');
  assert.equal(effects.effects[1].fields.value.value, 'false');
  assert.equal(effects.effects[1].fields.value.knownness, 'observed_boolean_false');
  assert.equal(effects.effects[2].fields.key.knownness, 'source_field_absent');
  assert.equal(effects.effects[2].fields.key.sourceFieldState, 'absent');
  assert.equal(effects.effects[2].fields.label.knownness, 'source_field_absent');
  assert.deepEqual(source, sourceBefore, 'normalization and belief projection leave the response payload untouched');
  assert.equal(belief.controlledActor.effectMemberObservations.knownness, 'empty_array');
  assert.equal(belief.controlledActor.effectMemberObservations.effectCount, 0);
  assert.equal(belief.worlds[0].worldState.controlledActorObservation
    .effectMemberObservations.effectCount, 0);

  const worldOpponent = belief.worlds[0].worldState.opponents.find(row => row.unitRef === 'enemy:1');
  assert.deepEqual(worldOpponent.effectMemberObservations, effects,
    'full effect provenance is carried into the materialized state world');
  const knownness = belief.worlds[0].knownnessMap.opponents
    .find(row => row.unitRef === 'enemy:1').effectMembers;
  assert.equal(knownness.container, 'observed_array');
  assert.equal(knownness.effects[0].fields.turns, 'observed_numeric');
  assert.equal(knownness.effects[1].fields.kind, 'explicit_null');
  assert.equal(knownness.effects[1].fields.value, 'observed_boolean');
  assert.equal(knownness.effects[2].fields.key, 'source_field_absent');
  assert.equal(knownness.effects[2].fields.label, 'source_field_absent');
  assert.equal(belief.worlds[0].worldStateSha256, belief.worlds[0].worldIdentity.worldStateSha256);
  assert.equal(belief.worlds[0].knownnessSha256, belief.worlds[0].worldIdentity.knownnessSha256);
  assert.equal(belief.worlds[0].engineRosterReady, false,
    'display effect observations do not synthesize the missing Engine profile');

  const changedValueSource = structuredClone(source);
  changedValueSource.teams.enemy.players_by_num['1'].effects[0].turns = 4;
  const changedValueBelief = makeBelief(changedValueSource);
  assert.notEqual(belief.worlds[0].worldStateSha256,
    changedValueBelief.worlds[0].worldStateSha256,
    'observed effect value changes alter exact state identity');
  assert.equal(belief.worlds[0].knownnessSha256, changedValueBelief.worlds[0].knownnessSha256,
    'zero-to-positive changes with unchanged numeric source type preserve knownness identity');

  const negativeNumericSource = structuredClone(source);
  negativeNumericSource.teams.enemy.players_by_num['1'].effects[0].value = -1;
  const negativeNumericBelief = makeBelief(negativeNumericSource);
  assert.notEqual(belief.worlds[0].worldStateSha256,
    negativeNumericBelief.worlds[0].worldStateSha256,
    'negative numeric values change exact world identity');
  assert.equal(belief.worlds[0].knownnessSha256, negativeNumericBelief.worlds[0].knownnessSha256,
    'zero-to-negative changes preserve the same value-independent numeric knownness');
  assert.equal(belief.worlds[0].knownnessMap.opponents
    .find(row => row.unitRef === 'enemy:1').effectMembers.effects[0].fields.value,
  'observed_numeric');
  assert.equal(negativeNumericBelief.worlds[0].knownnessMap.opponents
    .find(row => row.unitRef === 'enemy:1').effectMembers.effects[0].fields.value,
  'observed_numeric');

  const absentSource = payload();
  delete absentSource.teams.enemy.players_by_num['1'].effects;
  const absent = makeBelief(absentSource).opponents.find(row => row.ref === 'enemy:1').effectMemberObservations;
  assert.equal(absent.effectsFieldState, 'missing');
  assert.equal(absent.knownness, 'source_field_absent');
  const nullSource = payload();
  nullSource.teams.enemy.players_by_num['1'].effects = null;
  const explicitNull = makeBelief(nullSource).opponents.find(row => row.ref === 'enemy:1').effectMemberObservations;
  assert.equal(explicitNull.effectsFieldState, 'null');
  assert.equal(explicitNull.knownness, 'explicit_null');

  // The public roster provenance remains available when private skill
  // inventory capture is explicitly disabled. This does not issue or expose
  // the controlled actor's me.skills capability.
  const skilllessSource = payload();
  skilllessSource.teams.enemy.players_by_num['1'].effects = [
    { key: 'burn', kind: 'debuff', label: 'Burn', turns: 3, value: 'active' }
  ];
  const skilllessNormalized = normalizeCurrentViewerState(skilllessSource, {
    includeSkillInventory: false
  });
  assert.equal(gameClientState.readNormalizedR244SkillInventoryObservation(skilllessNormalized), null);
  const skilllessBelief = makeBelief(skilllessSource, {
    currentViewerBinding: {
      unitKey: 'ally-key-1',
      actorId: 'game-client:ally:1',
      side: 'ally',
      currentViewerTurnVerified: true,
      source: 'r244_same_response_turn_binding',
      r244NormalizedState: skilllessNormalized
    }
  });
  assert.equal(skilllessBelief.controlledActor.actorSkillInventory.status,
    'not_supplied_to_belief_provider');
  assert.deepEqual(skilllessBelief.controlledActor.actorSkillInventory.skills, []);
  assert.ok(skilllessBelief.controlledActor.unobservedPrivateDimensions.some(row =>
    row.path === 'skills.inventory'),
  'a controlled actor with omitted R244 me.skills must keep inventory explicitly unknown');
  assert.ok(skilllessBelief.opponents.find(row => row.ref === 'enemy:1')
    .unobservedPrivateDimensions.some(row => row.path === 'skills.inventory'),
  'opponent private inventory remains unknown even when the controlled actor inventory is available');
  const skilllessEffectObservation = skilllessBelief.opponents
    .find(row => row.ref === 'enemy:1').effectMemberObservations;
  assert.equal(skilllessEffectObservation.knownness, 'nonempty_array');
  assert.equal(skilllessEffectObservation.effects[0].fields.key.value, 'burn');
  assert.ok(skilllessBelief.worlds[0].evidenceRefs.includes(skilllessEffectObservation.evidenceRef),
    'the world carries the source reference for the effect evidence it materializes');

  const noSkillEffectObservation = makeBeliefWithoutR244SkillInventory(payload())
    .opponents.find(row => row.ref === 'enemy:1').effectMemberObservations;
  assert.equal(noSkillEffectObservation.status, 'observed_empty_array');
  assert.equal(noSkillEffectObservation.knownness, 'empty_array',
    'disabling private skills does not erase the independent public same-response effects sidecar');
  assert.equal(noSkillEffectObservation.decisionEligible, false);

  const foreignSource = structuredClone(source);
  foreignSource.teams.enemy.players_by_num['1'].effects[0].turns = 9;
  const foreignBatch = extractLiveCombatStatObservationsResearch246(foreignSource, { sinceLogId: 3 });
  assert.throws(() => makeBelief(source, {
    observationBatch: foreignBatch,
    currentViewerBinding: {
      unitKey: 'ally-key-1',
      actorId: 'game-client:ally:1',
      side: 'ally',
      currentViewerTurnVerified: true,
      source: 'r244_same_response_turn_binding',
      r244NormalizedState: normalized
    }
  }), /exact same source response object/,
  'equal match/turn/log watermarks cannot pair effect evidence across separate polls');
}

// Current roster effects are an observed array, not a malformed scalar.
// Preserve array membership/value in the world digest while keeping the
// knownness digest stable for value-only changes to the same array shape.
{
  const emptyEffectsBelief = makeBelief(payload());
  const emptyEffects = emptyEffectsBelief.opponents.find(row => row.ref === 'enemy:1').publicState.effects;
  assert.equal(emptyEffects.knownness, 'empty_array');
  assert.deepEqual(emptyEffects.value, []);
  assert.equal(emptyEffects.memberCount, 0);
  assert.equal(emptyEffects.malformedMemberCount, 0);
  assert.equal(emptyEffectsBelief.worlds[0].knownnessMap.opponents
    .find(row => row.unitRef === 'enemy:1').public.effects, 'observed_array');

  const firstSource = payload();
  firstSource.teams.enemy.players_by_num['1'].effects = [{
    key: 'poison', kind: 'debuff', label: 'Poison', turns: 0, value: 'active'
  }];
  const secondSource = structuredClone(firstSource);
  secondSource.teams.enemy.players_by_num['1'].effects[0].turns = 4;
  const firstBelief = makeBelief(firstSource);
  const secondBelief = makeBelief(secondSource);
  const firstEffects = firstBelief.opponents.find(row => row.ref === 'enemy:1').publicState.effects;
  const secondEffects = secondBelief.opponents.find(row => row.ref === 'enemy:1').publicState.effects;

  assert.equal(firstEffects.knownness, 'nonempty_array');
  assert.equal(secondEffects.knownness, 'nonempty_array');
  assert.deepEqual(firstEffects.value, [{
    key: 'poison', kind: 'debuff', label: 'Poison', turns: 0, value: 'active'
  }]);
  assert.equal(firstEffects.memberCount, 1);
  assert.equal(firstEffects.malformedMemberCount, 0);
  assert.notEqual(firstBelief.sourceEvidence.sha256, secondBelief.sourceEvidence.sha256,
    'effect value changes must alter source evidence');
  assert.notEqual(firstBelief.worlds[0].worldStateSha256, secondBelief.worlds[0].worldStateSha256,
    'effect value changes must alter the exact actor-state world digest');
  assert.equal(firstBelief.worlds[0].knownnessSha256, secondBelief.worlds[0].knownnessSha256,
    'effect value-only changes must not alter field-knownness identity');
  assert.equal(firstBelief.worlds[0].knownnessMap.opponents
    .find(row => row.unitRef === 'enemy:1').public.effects, 'observed_array');

  const malformedSource = payload();
  let malformedMemberGetterCalls = 0;
  const malformedAccessorEffect = { key: 'poison', kind: 'debuff', label: 'Poison' };
  Object.defineProperty(malformedAccessorEffect, 'turns', {
    enumerable: true,
    get() { malformedMemberGetterCalls += 1; return 4; }
  });
  malformedSource.teams.enemy.players_by_num['1'].effects = [
    { key: 'poison', turns: 2 }, malformedAccessorEffect
  ];
  assert.throws(() => extractLiveCombatStatObservationsResearch246(malformedSource),
    error => error && error.code === 'R246_ROSTER_ROW_ACCESSOR_INVALID',
    'nested effect accessors reject the entire untrusted R246 roster row');
  assert.equal(malformedMemberGetterCalls, 0, 'row descriptor capture must never invoke nested effect accessors');

  // Response-owned iterator and member accessors must remain inert during
  // public effect projection. Only own data descriptors are copied.
  const accessorSource = payload();
  let effectGetterCalls = 0;
  const accessorEffect = {
    key: 'poison', kind: 'debuff', label: 'Poison', value: 'active'
  };
  Object.defineProperty(accessorEffect, 'turns', {
    enumerable: true,
    get() { effectGetterCalls += 1; return 4; }
  });
  const accessorEffects = [accessorEffect];
  Object.defineProperty(accessorEffects, Symbol.iterator, {
    configurable: true,
    get() {
      effectGetterCalls += 1;
      return Array.prototype[Symbol.iterator];
    }
  });
  accessorSource.teams.enemy.players_by_num['1'].effects = accessorEffects;
  assert.throws(() => extractLiveCombatStatObservationsResearch246(accessorSource),
    error => error && error.code === 'R246_ROSTER_ROW_ACCESSOR_INVALID',
    'an accessor-backed nested effect or array iterator rejects the full R246 row');
  assert.equal(effectGetterCalls, 0,
    'the R246 descriptor graph must not execute raw effect iterator or member getters');

  const absentSource = payload();
  delete absentSource.teams.enemy.players_by_num['1'].effects;
  assert.equal(makeBelief(absentSource).opponents.find(row => row.ref === 'enemy:1')
    .publicState.effects.knownness, 'absent');
  const nullSource = payload();
  nullSource.teams.enemy.players_by_num['1'].effects = null;
  assert.equal(makeBelief(nullSource).opponents.find(row => row.ref === 'enemy:1')
    .publicState.effects.knownness, 'explicit_null');
  const wrongTypeSource = payload();
  wrongTypeSource.teams.enemy.players_by_num['1'].effects = { key: 'poison' };
  assert.equal(makeBelief(wrongTypeSource).opponents.find(row => row.ref === 'enemy:1')
    .publicState.effects.knownness, 'malformed_array_type');
}

{
  const featureProjection = projectOpponentRuntimeStateFeatures(makeBelief(payload()));
  assert.equal(featureProjection.schema, FEATURE_SCHEMA);
  assert.equal(featureProjection.schema, 'veyra.opponent_runtime_state_features.v1.7.0');
  assert.equal(featureProjection.features.some(row =>
    String(row.field || '').includes('effectMemberObservations')), false,
  'new display provenance remains out of the frozen R558 feature projection');
}

// R422 descriptor projection preserves absent/null/empty/zero states and
// never turns descriptive availability into server-side action acceptance.
{
  const observedBelief = makeBelief(payload());
  const controlledInventory = observedBelief.controlledActor.actorSkillInventory;
  assert.equal(controlledInventory.status, 'observed_nonempty');
  assert.equal(controlledInventory.evidenceClass, 'observed_context');
  assert.equal(controlledInventory.temporalScope, 'current_same_response_actor_inventory');
  assert.equal(controlledInventory.decisionEligible, false);
  assert.equal(observedBelief.controlledActor.unobservedPrivateDimensions.some(row =>
    row.path === 'skills.inventory'), false,
  'the verified current actor inventory must not simultaneously be labelled unobserved');
  assert.equal(observedBelief.opponents.find(row => row.ref === 'enemy:1')
    .unobservedPrivateDimensions.some(row => row.path === 'skills.inventory'), true,
  'opponent inventory remains private and unobserved');

  const emptyInventorySource = payload();
  emptyInventorySource.me.skills = [];
  const emptyInventoryBelief = makeBelief(emptyInventorySource);
  assert.equal(emptyInventoryBelief.controlledActor.actorSkillInventory.status, 'observed_empty');
  assert.equal(emptyInventoryBelief.controlledActor.unobservedPrivateDimensions.some(row =>
    row.path === 'skills.inventory'), false,
  'an observed empty inventory is known empty, not unobserved');

  const absentRate = payload();
  delete absentRate.me.skills[0].rate;
  const absent = makeBelief(absentRate).controlledActor.actorSkillInventory.skills[0]
    .descriptorMetadata.fields.rate;
  assert.equal(absent.value, null);
  assert.equal(absent.knownness, 'source_field_absent');

  const nullRate = payload();
  nullRate.me.skills[0].rate = null;
  const explicitNull = makeBelief(nullRate).controlledActor.actorSkillInventory.skills[0]
    .descriptorMetadata.fields.rate;
  assert.equal(explicitNull.value, null);
  assert.equal(explicitNull.knownness, 'explicit_null');

  const emptyRate = payload();
  emptyRate.me.skills[0].rate = '';
  const emptyString = makeBelief(emptyRate).controlledActor.actorSkillInventory.skills[0]
    .descriptorMetadata.fields.rate;
  assert.equal(emptyString.value, null);
  assert.equal(emptyString.knownness, 'empty_string');

  const zeroRate = payload();
  zeroRate.me.skills[0].rate = 0;
  const numericZero = makeBelief(zeroRate).controlledActor.actorSkillInventory.skills[0]
    .descriptorMetadata.fields.rate;
  assert.equal(numericZero.value, 0);
  assert.equal(numericZero.knownness, 'observed_numeric_zero');

  const numericStringRate = payload();
  numericStringRate.me.skills[0].rate = '2.5';
  const coercedRate = makeBelief(numericStringRate).controlledActor.actorSkillInventory.skills[0]
    .descriptorMetadata.fields.rate;
  assert.equal(coercedRate.value, 2.5);
  assert.equal(coercedRate.knownness, 'observed_numeric_coerced');
  assert.equal(coercedRate.sourceValueType, 'string');

  const unavailable = makeBelief(payload()).controlledActor.actorSkillInventory.skills[1]
    .descriptorMetadata.fields.available;
  assert.equal(unavailable.value, false);
  assert.equal(unavailable.knownness, 'observed_boolean_false');
  assert.equal(unavailable.decisionEligible, false);
  assert.equal(unavailable.serverActionAcceptance, undefined);
}

// R246 already observes advanced-resource event transitions. R558 retains
// them per actor and in each cloned world, but never promotes formula `after`
// into the current roster resource or into decision-time profile/features
// while the source-authenticated exclusive action/event cursor is absent.
{
  const source = payload();
  source.last_log_id = 8;
  source.new_logs.push(
    resourceLog(6, { key: 'enemy-key-1', side: 'enemy' }, {
      resource: 'Mana', before: 12, after: 0, max: 100, consumed_before_gain: false
    }),
    resourceLog(7, { key: 'ally-key-1', side: 'ally' }, {
      resource: 'Rage', before: 20, after: 30, max: 100, consumed_before_gain: true
    }),
    resourceLog(8, { key: 'not-in-roster', side: 'enemy' }, {
      resource: 'Ghost Energy', before: 1, after: 2, max: 10, consumed_before_gain: false
    })
  );
  const payloadWithResourceLogsBaseline = structuredClone(source);
  const belief = makeBelief(source);
  const enemy = belief.opponents.find(row => row.ref === 'enemy:1');
  const transitions = enemy.resourceTransitionObservations;
  assert.equal(transitions.length, 1,
    'resource transitions are retained only for an actor identity bound to the same R246 roster');
  assert.deepEqual(transitions[0], {
    matchId: '7001',
    logId: 6,
    actorRef: 'enemy:1',
    actorSide: 'enemy',
    source: 'pvp_battle_state.php',
    sourcePath: 'new_logs[id=6].details.formula',
    evidenceRef: 'live-response:7001:log:6',
    temporalScope: 'event_transition_not_inferred_current_resource',
    ordering: 'response_log_id_order_not_authenticated_action_order',
    decisionEligible: false,
    decisionEligibilityReason: 'source_authenticated_per_event_cursor_producer_unavailable',
    fields: {
      resource: { value: 'Mana', knownness: 'nonempty_string' },
      before: { value: 12, knownness: 'observed_numeric_positive' },
      after: { value: 0, knownness: 'observed_numeric_zero' },
      max: { value: 100, knownness: 'observed_numeric_positive' },
      consumedBeforeGain: { value: false, knownness: 'observed_boolean_false' }
    }
  });
  const controlledTransitions = belief.controlledActor.resourceTransitionObservations;
  assert.equal(controlledTransitions.length, 1);
  assert.equal(controlledTransitions[0].logId, 7);
  assert.equal(controlledTransitions[0].fields.resource.value, 'Rage');
  assert.equal(controlledTransitions[0].fields.after.value, 30);
  assert.equal(controlledTransitions[0].fields.consumedBeforeGain.value, true);
  assert.equal(controlledTransitions[0].decisionEligible, false);

  assert.equal(enemy.publicState.resource.value, 12,
    'event formula after=0 must not overwrite the same-response current roster resource');
  assert.equal(belief.controlledActor.publicState.resource.value, 20,
    'actor event formula after=30 must not overwrite the current roster resource');
  assert.equal(enemy.decisionTimeExchangeObservations.length, 0);
  assert.equal(enemy.latentAlternatives.length, 2,
    'resource transition rows must not silently create profile or decision worlds');
  assert.equal(enemy.currentPrivateProfile.profileValues.resource, undefined);
  assert.equal(JSON.stringify(belief).includes('enemy-key-1'), false,
    'private unit keys are used for actor matching but are not re-emitted in transition evidence');

  const world = belief.worlds[0];
  const enemyWorld = world.worldState.opponents.find(row => row.unitRef === 'enemy:1');
  assert.deepEqual(enemyWorld.resourceTransitionObservations, transitions);
  assert.deepEqual(world.worldState.controlledActorObservation.resourceTransitionObservations,
    controlledTransitions);
  const enemyKnownness = world.knownnessMap.opponents.find(row => row.unitRef === 'enemy:1');
  assert.equal(enemyKnownness.resourceTransitions[0].fields.after, 'observed_numeric');
  assert.equal(world.knownnessMap.controlledActorResourceTransitions[0].fields.after, 'observed_numeric');
  assert.equal(world.worldState.engineRosterProjection.scenarioBlockers.includes(
    'per_action_resource_transition_ledger_not_supplied'), true,
    'event rows do not clear the maintained Engine per-action resource-ledger blocker');
  assert.equal(world.decisionCursor.actionIndex, null);
  assert.equal(world.decisionCursor.eventOrder, null);
  const projectedFeatures = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(projectedFeatures.features.some(row =>
    String(row.field || '').includes('resourceTransitionObservations')), false,
  'exchange-scoped resource outcomes are not promoted into decision-time WPR/strategic features');
  assert.ok(world.evidenceRefs.includes('live-response:7001:log:6'),
    'the world evidence receipt must bind the resource transition log');
  assert.ok(world.evidenceRefs.includes('live-response:7001:log:7'));

  const changedSource = structuredClone(source);
  changedSource.new_logs.find(row => row.id === 6).details.formula.after = 5;
  const changedBelief = makeBelief(changedSource);
  assert.notEqual(belief.worlds[0].worldStateSha256, changedBelief.worlds[0].worldStateSha256,
    'changing an event resource value must change the exact actor-world digest');
  assert.notEqual(belief.sourceEvidence.sha256, changedBelief.sourceEvidence.sha256,
    'the source-evidence envelope must bind the exact resource event operands');
  assert.equal(belief.worlds[0].knownnessSha256, changedBelief.worlds[0].knownnessSha256,
    'changing a valid resource number must not change value-independent knownness');
  assert.equal(changedBelief.opponents.find(row => row.ref === 'enemy:1')
    .publicState.resource.value, 12, 'the altered event value remains separate from current resource');

  const malformedSource = structuredClone(source);
  malformedSource.new_logs.find(row => row.id === 6).details.formula.after = '0';
  const malformedBelief = makeBelief(malformedSource);
  const malformedTransition = malformedBelief.opponents.find(row => row.ref === 'enemy:1')
    .resourceTransitionObservations[0];
  assert.deepEqual(malformedTransition.fields.after, {
    value: null, knownness: 'malformed_numeric_type'
  }, 'malformed numeric resource operands are not coerced to zero');
  assert.equal(malformedBelief.opponents.find(row => row.ref === 'enemy:1')
    .publicState.resource.value, 12);

  const absentSource = structuredClone(source);
  delete absentSource.new_logs.find(row => row.id === 6).details.formula.after;
  const absentBelief = makeBelief(absentSource);
  assert.deepEqual(absentBelief.opponents.find(row => row.ref === 'enemy:1')
    .resourceTransitionObservations[0].fields.after, {
      value: null, knownness: 'source_field_absent'
    }, 'absent resource transition values remain distinct from zero and null');
  assert.equal(absentBelief.opponents.find(row => row.ref === 'enemy:1')
    .publicState.resource.value, 12);
  assert.deepEqual(source, payloadWithResourceLogsBaseline,
    'resource event capture must not mutate the source response');
}

{
  const zeroSource = payload();
  const zeroAlly = zeroSource.teams.ally.players_by_num['1'];
  zeroAlly.advanced_resource = 0;
  zeroAlly.tokens = 0;
  const zeroBelief = makeBelief(zeroSource);
  const zeroNative = zeroBelief.controlledActor.engineRosterProjection.nativeCombatant;
  assert.equal(zeroNative.observedValues.resource, 0,
    'a current zero resource remains a direct Native observation, not an absent/default value');
  assert.equal(zeroNative.observedValues.tokens, 0);
  assert.equal(zeroNative.sourceFieldStates.advanced_resource, 'number_zero');
  assert.equal(zeroNative.sourceFieldStates.tokens, 'number_zero');
  assert.equal(zeroNative.resourceStateCoverage.resource.known, true);
  assert.equal(zeroNative.resourceStateCoverage.tokens.known, true);

  const baseline = makeBelief(payload());
  const changedSource = payload();
  const changedEnemy = changedSource.teams.enemy.players_by_num['1'];
  changedEnemy.advanced_resource = 8;
  changedEnemy.tokens = 2;
  const changed = makeBelief(changedSource);
  assert.notEqual(baseline.sourceEvidence.sha256, changed.sourceEvidence.sha256);
  assert.notEqual(baseline.worlds[0].worldStateSha256, changed.worlds[0].worldStateSha256);
  assert.equal(baseline.worlds[0].knownnessSha256, changed.worlds[0].knownnessSha256,
    'resource/token value changes with stable types do not change value-independent knownness');
  const changedNative = changed.opponents.find(row => row.ref === 'enemy:1')
    .engineRosterProjection.nativeCombatant;
  assert.deepEqual([
    changedNative.observedValues.resource, changedNative.observedValues.tokens
  ], [8, 2]);
  assert.equal(changed.worlds[0].worldState.engineRosterProjection.scenarioDecisionReady, false,
    'adding current resource/token values does not manufacture the exclusive action/event cursor');
}

{
  const malformedSource = payload();
  const malformedEnemy = malformedSource.teams.enemy.players_by_num['1'];
  malformedEnemy.advanced_resource = '12';
  malformedEnemy.tokens = 3.5;
  const malformedBelief = makeBelief(malformedSource);
  const malformedActor = malformedBelief.opponents.find(row => row.ref === 'enemy:1');
  assert.equal(malformedActor.publicState.resource.value, null);
  assert.equal(malformedActor.publicState.resource.knownness, 'malformed_numeric_type');
  assert.equal(malformedActor.publicState.tokens.value, null);
  assert.equal(malformedActor.publicState.tokens.knownness, 'malformed_unsafe_integer');
  const malformedNative = malformedActor.engineRosterProjection.nativeCombatant;
  assert.equal(Object.hasOwn(malformedNative.observedValues, 'resource'), false,
    'a malformed resource must not be carried as a default or coerced value');
  assert.equal(Object.hasOwn(malformedNative.observedValues, 'tokens'), false);
  assert.equal(malformedNative.sourceFieldStates.advanced_resource, 'incomplete_resource_pair');
  assert.equal(malformedNative.sourceFieldStates.tokens, 'incomplete_token_pair');
  assert.equal(malformedNative.resourceStateCoverage.resource.known, false);
  assert.equal(malformedNative.resourceStateCoverage.tokens.known, false);

  const outOfRangeSource = payload();
  const outOfRangeEnemy = outOfRangeSource.teams.enemy.players_by_num['1'];
  outOfRangeEnemy.advanced_resource = 101;
  outOfRangeEnemy.tokens = 41;
  const outOfRange = makeBelief(outOfRangeSource).opponents.find(row => row.ref === 'enemy:1')
    .engineRosterProjection.nativeCombatant;
  assert.equal(outOfRange.observedValues.resource, undefined);
  assert.equal(outOfRange.observedValues.tokens, undefined);
  assert.equal(outOfRange.sourceFieldStates.advanced_resource, 'malformed_resource_above_or_invalid_maximum');
  assert.equal(outOfRange.sourceFieldStates.tokens, 'malformed_tokens_above_or_invalid_maximum');
  assert.equal(outOfRange.resourceStateCoverage.resource.known, false);
  assert.equal(outOfRange.resourceStateCoverage.tokens.known, false);
}

assert.equal(StrategicObservation.buildOpponentRuntimeStateBelief, buildOpponentRuntimeStateBelief);
assert.equal(StrategicObservation.projectOpponentRuntimeStateFeatures, projectOpponentRuntimeStateFeatures);

console.log('Opponent runtime-state belief contract passed: actor-bound source state, exchange-coherent latent worlds, resource transition evidence, decision-cursor identity, explicit unknowns, private/public separation, and bounded world coverage.');
