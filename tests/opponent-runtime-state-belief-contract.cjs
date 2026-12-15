'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { extractLiveCombatStatObservationsResearch246 } =
  require('../runtime/adapters/live_combat_stat_observation.js');
const GameClientState = require('../runtime/adapters/game_client_state_adapter.js');
const CaptureTurnCycleObserver = require('../research/capture/capture_turn_cycle_observer.js');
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
        defense_core_effective: 70, equipment_defense: 25, pet_defense_contribution: 0, pet_defense_raw_total: 0,
        skill_exchange_multiplier: 1.25, critical_triggered: false, critical_chance: 0.2,
        critical_multiplier: 2, retaliation_critical_chance: 0.15,
        retaliation_critical_triggered: false, retaliation_critical_multiplier: 1.5,
        exchange_attacker_score: 150, exchange_winner: 'synthetic-outcome-label'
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

function makeBelief(source, { includeSkillInventory = true, ...beliefOptions } = {}) {
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const currentViewerBinding = makeR244CurrentViewerBinding(source, { includeSkillInventory });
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
  assert.equal(Object.isFrozen(belief), true,
    'the exact source-issued belief envelope must be immutable');
  assert.equal(Object.isFrozen(belief.controlledActor), true);
  assert.equal(Object.isFrozen(belief.controlledActor.statusObservations), true);
  const frozenPoisonStatus = belief.controlledActor.statusObservations
    .find(row => row.field === 'poisonTurns');
  assert.ok(frozenPoisonStatus);
  assert.equal(Object.isFrozen(frozenPoisonStatus), true);
  assert.equal(Reflect.set(frozenPoisonStatus, 'value', 999), false,
    'a current status observation cannot be edited after its evidence digest is issued');
  assert.equal(Object.isFrozen(belief.worlds), true);
  assert.equal(Object.isFrozen(belief.worlds[0].worldState), true);
  assert.equal(Object.isFrozen(belief.worlds[0].worldState.opponents), true);
  const frozenWorldHp = belief.worlds[0].worldState.opponents[0].publicState.hp;
  assert.equal(Object.isFrozen(frozenWorldHp), true);
  assert.equal(Reflect.set(frozenWorldHp, 'value', 1), false,
    'a world-state value cannot diverge from its worldStateSha256');
  assert.equal(belief.schema, BELIEF_SCHEMA);
  assert.equal(belief.provider.id, 'veyra.opponent_runtime_state_belief');
  assert.equal(belief.provider.version, '1.34.0');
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

  const byRef = new Map(belief.opponents.map(unit => [unit.ref, unit]));
  const e1 = byRef.get('enemy:1');
  const e2 = byRef.get('enemy:2');
  assert.equal(e1.publicState.class.value, 'Mage');
  assert.equal(e1.publicState.hp.value, 80);
  assert.equal(e1.publicState.tokens.value, 3);
  assert.equal(e2.publicState.class.value, 'Ranger');
  assert.equal(e1.currentPrivateProfile.channels.attackCore.value, null,
    'exchange values must not become persistent current stats');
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
  assert.equal(directStatFeatures.schema, 'veyra.opponent_runtime_state_features.v1.11.0');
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

  const beliefForExchange = belief;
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
  assert.equal(e1Exchange.exchangeResolution.skillMultiplier.sourceField, 'skill_exchange_multiplier');
  assert.equal(e1Exchange.exchangeResolution.skillMultiplier.sourcePath,
    'new_logs[id=4].details.formula.resolution.skill_exchange_multiplier');
  assert.equal(e1Exchange.exchangeResolution.criticalTriggered.knownness, 'observed_boolean_false');
  assert.equal(e1Exchange.exchangeResolution.criticalTriggered.sourceField, 'critical_triggered');
  assert.equal(e1Exchange.exchangeResolution.criticalTriggered.sourcePath,
    'new_logs[id=4].details.formula.resolution.critical_triggered');
  assert.equal(e1Exchange.exchangeResolution.criticalTriggered.subjectRole, 'actor');
  assert.equal(e1Exchange.exchangeResolution.skillMultiplier.subjectRole, undefined,
    'unmapped exchange operands must not inherit an inferred actor/target subject');
  assert.equal(e1Exchange.role, 'target');
  assert.equal(e1Exchange.unitRef, 'enemy:1');
  const primaryCritical = e1Exchange.exchangeResolution.criticalChance;
  assert.equal(primaryCritical.sourceField, 'critical_chance');
  assert.equal(primaryCritical.sourcePath,
    'new_logs[id=4].details.formula.resolution.critical_chance');
  assert.equal(primaryCritical.subjectRole, 'actor',
    'primary critical operands belong to the attack actor even on a target-participant exchange row');
  const primaryCriticalMultiplier = e1Exchange.exchangeResolution.criticalMultiplier;
  assert.equal(primaryCriticalMultiplier.sourceField, 'critical_multiplier');
  assert.equal(primaryCriticalMultiplier.sourcePath,
    'new_logs[id=4].details.formula.resolution.critical_multiplier');
  assert.equal(primaryCriticalMultiplier.subjectRole, 'actor');
  const retaliationCritical = e1Exchange.exchangeResolution.retaliationCriticalChance;
  assert.equal(retaliationCritical.sourceField, 'retaliation_critical_chance');
  assert.equal(retaliationCritical.sourcePath,
    'new_logs[id=4].details.formula.resolution.retaliation_critical_chance');
  assert.equal(retaliationCritical.subjectRole, 'target');
  const retaliationCriticalMultiplier = e1Exchange.exchangeResolution.retaliationCriticalMultiplier;
  assert.equal(retaliationCriticalMultiplier.sourceField, 'retaliation_critical_multiplier');
  assert.equal(retaliationCriticalMultiplier.sourcePath,
    'new_logs[id=4].details.formula.resolution.retaliation_critical_multiplier');
  assert.equal(retaliationCriticalMultiplier.subjectRole, 'target');
  const retaliationCriticalTriggered = e1Exchange.exchangeResolution.retaliationCriticalTriggered;
  assert.equal(retaliationCriticalTriggered.sourceField, 'retaliation_critical_triggered');
  assert.equal(retaliationCriticalTriggered.sourcePath,
    'new_logs[id=4].details.formula.resolution.retaliation_critical_triggered');
  assert.equal(retaliationCriticalTriggered.subjectRole, 'target');
  assert.equal(e1Exchange.exchangeContext.attackerScore.sourceField, 'exchange_attacker_score');
  assert.equal(e1Exchange.exchangeContext.attackerScore.sourcePath,
    'new_logs[id=4].details.formula.exchange.exchange_attacker_score');
  assert.deepEqual(e1Exchange.exchangeContext.winner, {
    value: 'synthetic-outcome-label',
    knownness: 'observed_nonempty_text',
    temporalScope: 'this_exchange_only',
    sourceField: 'exchange_winner',
    sourcePath: 'new_logs[id=4].details.formula.exchange.exchange_winner'
  });
  assert.equal(e1Exchange.exchangeContext.winner.subjectRole, undefined,
    'source-declared exchange outcome text must not inherit critical subject-role metadata');

  // Exchange operands remain historical-only and are not copied into current
  // profile values. Their digest still contributes to profile evidence
  // revision, response provenance and the resulting world identity.
  const criticalChangedSource = payload();
  criticalChangedSource.new_logs[0].details.formula.critical_chance = 0.35;
  const criticalChangedBelief = makeBelief(criticalChangedSource);
  const criticalChangedExchange = criticalChangedBelief.opponents
    .find(actor => actor.ref === 'enemy:1').exchangeObservations
    .find(row => row.logId === 4 && row.role === 'target');
  assert.notEqual(criticalChangedExchange.evidenceSha256, e1Exchange.evidenceSha256,
    'changing a raw critical operand must change its exact exchange evidence digest');
  assert.notEqual(criticalChangedBelief.sourceEvidence.sha256, beliefForExchange.sourceEvidence.sha256,
    'exchange operand values must participate in the response evidence digest');
  assert.notEqual(criticalChangedBelief.controlledActor.currentPrivateProfile.profileEvidenceRevision,
    beliefForExchange.controlledActor.currentPrivateProfile.profileEvidenceRevision,
    'exchange evidence must change the actor evidence revision');
  assert.deepEqual(criticalChangedBelief.controlledActor.currentPrivateProfile.profileValues,
    beliefForExchange.controlledActor.currentPrivateProfile.profileValues,
    'exchange operands must not be promoted into persistent current profile values');
  assert.equal(criticalChangedBelief.controlledActor.decisionTimeExchangeObservations.length, 0);
  assert.equal(criticalChangedBelief.decisionPointReady, false);
  assert.notEqual(criticalChangedBelief.worlds[0].worldIdentity.worldId,
    beliefForExchange.worlds[0].worldIdentity.worldId,
    'world identity must bind changed exchange evidence');
  assert.notEqual(criticalChangedBelief.worlds[0].worldStateSha256,
    beliefForExchange.worlds[0].worldStateSha256,
    'the world snapshot retains the changed evidence revision while current profile values stay unchanged');
  assert.equal(criticalChangedBelief.worlds[0].worldState.controlledActorProfile.profileValues.attackCore,
    beliefForExchange.worlds[0].worldState.controlledActorProfile.profileValues.attackCore);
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
  assert.equal(features.schema, 'veyra.opponent_runtime_state_features.v1.11.0');
  assert.equal(features.provider.sourceSha256, providerRow.sha256);

  const privateDimensionRows = features.features.filter(row =>
    row.field.startsWith('private_unobserved_dimension.'));
  const expectedPrivateDimensionCount = [
    belief.controlledActor, ...belief.teammates, ...belief.opponents
  ].reduce((total, actor) => total + actor.unobservedPrivateDimensions.length, 0);
  assert.equal(privateDimensionRows.length, expectedPrivateDimensionCount,
    'the internal feature vector must expose every actor-scoped unobserved private domain');
  for (const actor of [belief.controlledActor, ...belief.teammates, ...belief.opponents]) {
    const actorRows = privateDimensionRows.filter(row => row.actorRef === actor.ref);
    assert.deepEqual(actorRows.map(row => row.dimensionPath).sort(),
      actor.unobservedPrivateDimensions.map(row => row.path).sort(),
      'feature unknowns must preserve each actor-specific private dimension set exactly');
    assert.ok(actorRows.every(row => row.value === null
      && row.knownness === 'not_exposed_in_current_source_contract'
      && row.evidenceClass === 'unknown'
      && row.temporalScope === 'current_decision_state'
      && row.sourcePath === null
      && row.decisionEligible === false),
    'private dimension features must remain null, unobserved, current-state unknowns and non-decision-eligible');
  }
  assert.equal(privateDimensionRows.some(row => row.actorRef === 'ally:1'
    && row.dimensionPath === 'skills.inventory'), false,
  'an observed controlled-actor inventory must not also be labelled unknown');
  assert.ok(privateDimensionRows.some(row => row.actorRef === 'enemy:1'
    && row.dimensionPath === 'equipment.itemLevel'));
  assert.ok(privateDimensionRows.some(row => row.actorRef === 'enemy:1'
    && row.dimensionPath === 'pet.passives'));
  assert.ok(privateDimensionRows.some(row => row.actorRef === 'enemy:1'
    && row.dimensionPath === 'skills.ranks'));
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

  const corruptedPrivateDimensionBelief = structuredClone(belief);
  corruptedPrivateDimensionBelief.opponents[0].unobservedPrivateDimensions[0].value = 999;
  assert.throws(() => projectOpponentRuntimeStateFeatures(corruptedPrivateDimensionBelief),
    error => error instanceof TypeError
      && error.message === 'unobserved private dimensions must retain unique allowlisted null/unknown source-contract rows',
    'caller-provided private-domain values must not be promoted through the feature projector');
  const clonedInventoryBelief = structuredClone(belief);
  assert.throws(() => projectOpponentRuntimeStateFeatures(clonedInventoryBelief),
    error => error instanceof TypeError
      && error.message === 'controlled actor skill inventory must retain exact source-issued R244 response binding',
    'a copied observed-status inventory must not suppress the controlled actor private-inventory unknown');
  assert.equal(Object.isFrozen(belief.controlledActor.actorSkillInventory), true);
  assert.equal(Object.isFrozen(belief.controlledActor.actorSkillInventory.skills), true);

  // A copied wrapper may borrow the genuine R244 inventory object, but it
  // cannot substitute other actor rows while retaining the issued belief
  // identity and source digest.
  const forgedOpponentSnapshot = {
    ...belief.opponents[0],
    publicState: {
      ...belief.opponents[0].publicState,
      hp: { ...belief.opponents[0].publicState.hp, value: 999 }
    },
    directCombatStatObservations: belief.opponents[0].directCombatStatObservations.map(row =>
      row.field === 'attack_core'
        ? { ...row, value: 999 }
        : row)
  };
  const forgedBelief = {
    ...belief,
    opponents: belief.opponents.map(actor => actor.ref === forgedOpponentSnapshot.ref
      ? forgedOpponentSnapshot : actor)
  };
  assert.equal(forgedBelief.controlledActor.actorSkillInventory,
    belief.controlledActor.actorSkillInventory,
    'the adversarial wrapper deliberately retains the source-issued inventory capability');
  assert.throws(() => projectOpponentRuntimeStateFeatures(forgedBelief),
    error => error instanceof TypeError
      && error.message === 'belief must retain exact source-issued immutable R246 actor-world snapshot',
    'a borrowed inventory capability must not authorize modified public/combat-stat values');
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
  const missingSkillFeatures = projectOpponentRuntimeStateFeatures(missingSkillBelief);
  assert.ok(missingSkillFeatures.features.some(row => row.actorRef === 'ally:1'
    && row.field === 'private_unobserved_dimension.skills.inventory'
    && row.value === null
    && row.knownness === 'not_exposed_in_current_source_contract'
    && row.decisionEligible === false),
  'an unavailable controlled-actor inventory must remain an explicit private unknown feature');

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


// R422 same-response current-viewer descriptors are model features only for the
// controlled actor. Preserve typed zero/absent/null distinctions and source
// response identity, but never promote descriptor values to server acceptance,
// Engine legality or decision eligibility.
{
  const source = payload();
  source.me.skills[1].cost_multiplier = null;
  Object.assign(source.me.skills[0], {
    skill_numeric_id: 17,
    type: 'attack',
    effect_id: 41,
    rate: 0,
    flat_bonus: 3,
    cost_base: 0,
    cost_scaled: 0,
    cost_multiplier: 1.5,
    free_token_chance: 0.05,
    free_token_chance_mode: 'per_use',
    icon: 'skill-icon',
    advanced_class_id: 4,
    advanced_effect_key: 'direct_damage',
    advanced_effect_json: {
      effect_id: 41,
      turns: 2,
      modifiers: [{ stat: 'attack', amount: 3 }]
    },
    damage_mult: 1.25,
    cooldown_remaining: 0,
    charges_remaining: 2,
    available: false,
    allowed_modes: ['5v5', '1v1']
  });
  const belief = makeBelief(source);
  const projected = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(projected.schema, 'veyra.opponent_runtime_state_features.v1.11.0');
  const descriptorFeature = field => projected.features.find(row =>
    row.actorRef === 'ally:1' && row.field === 'actor_skill.0.descriptor.' + field);
  const rate = descriptorFeature('rate');
  assert.equal(rate.value, 0);
  assert.equal(rate.knownness, 'observed_numeric_zero');
  assert.equal(rate.sourceField, 'rate');
  assert.equal(rate.sourcePath, 'me.skills[0].rate');
  assert.equal(rate.temporalScope, 'current_same_response_actor_inventory');
  assert.equal(rate.evidenceRef, belief.controlledActor.actorSkillInventory.evidenceRef);
  assert.equal(rate.inventoryRevision, belief.controlledActor.actorSkillInventory.inventoryRevision);
  assert.equal(belief.controlledActor.actorSkillInventory.actorRef, 'ally:1',
    'the inventory actor identity uses the exact normalized structural roster reference');
  assert.equal(rate.inventoryRevisionMeaning,
    'sha256_of_exact_same_response_skill_inventory_values_not_a_server_loadout_revision');
  assert.equal(rate.decisionEligible, false);
  assert.equal(rate.serverActionAcceptance, 'not_established_by_skill_descriptor');

  assert.equal(descriptorFeature('flatBonus').value, 3);
  assert.equal(descriptorFeature('costBase').knownness, 'observed_numeric_zero');
  assert.equal(descriptorFeature('freeTokenChance').value, 0.05);
  assert.equal(descriptorFeature('cooldownRemaining').knownness, 'observed_numeric_zero');
  assert.equal(descriptorFeature('chargesRemaining').value, 2);
  assert.equal(descriptorFeature('available').value, false);
  assert.equal(descriptorFeature('available').knownness, 'observed_boolean_false');
  assert.deepEqual(descriptorFeature('allowedModes').value, ['1v1', '5v5']);
  assert.deepEqual(descriptorFeature('advancedEffectJson').value, {
    effect_id: 41,
    turns: 2,
    modifiers: [{ stat: 'attack', amount: 3 }]
  });

  const missingCooldown = projected.features.find(row =>
    row.actorRef === 'ally:1' && row.field === 'actor_skill.1.descriptor.cooldownRemaining');
  assert.equal(missingCooldown.value, null);
  assert.equal(missingCooldown.knownness, 'source_field_absent');
  assert.equal(missingCooldown.sourcePath, 'me.skills[1].cooldown_remaining');
  assert.equal(missingCooldown.evidenceRef, rate.evidenceRef);
  const explicitNull = projected.features.find(row =>
    row.actorRef === 'ally:1' && row.field === 'actor_skill.1.descriptor.costMultiplier');
  assert.equal(explicitNull.value, null);
  assert.equal(explicitNull.knownness, 'explicit_null');
  assert.equal(projected.features.some(row => row.actorRole !== 'controlled_actor'
    && row.field.startsWith('actor_skill.')), false,
  'rich skill descriptors must never be copied into teammate/opponent information sets');
  assert.ok(projected.features.some(row => row.actorRef === 'enemy:1'
    && row.field === 'private_skill_inventory.status'
    && row.knownness === 'not_observed_private_opponent_inventory'));
  assert.equal(projected.decisionPointReady, false);
  assert.equal(projected.wprReady, false);

  const changedSource = structuredClone(source);
  changedSource.me.skills[0].rate = 0.25;
  const changedBelief = makeBelief(changedSource);
  assert.notEqual(changedBelief.controlledActor.actorSkillInventory.inventoryRevision,
    belief.controlledActor.actorSkillInventory.inventoryRevision,
    'the evidence hash must change when the current-viewer descriptor values change');
}

// A caller cannot mutate a normalized descriptor JSON tree into an accessor
// graph and have the feature projector invoke it while constructing model input.
{
  const source = payload();
  source.me.skills[0].advanced_effect_json = {
    modifiers: [{ stat: 'attack', amount: 3 }]
  };
  const belief = makeBelief(source);
  const issuedInventory = belief.controlledActor.actorSkillInventory;
  assert.equal(Object.isFrozen(issuedInventory), true);
  assert.equal(Object.isFrozen(issuedInventory.skills), true);
  assert.equal(issuedInventory.actorRef, 'ally:1');
  assert.throws(() => {
    issuedInventory.actorRef = 'ally:2';
  }, TypeError, 'the normalizer-issued structural actor binding is immutable');

  const corruptedDescriptorBelief = structuredClone(belief);
  const jsonField = corruptedDescriptorBelief.controlledActor.actorSkillInventory.skills[0]
    .descriptorMetadata.fields.advancedEffectJson;
  let getterCalls = 0;
  Object.defineProperty(jsonField.value.modifiers[0], 'amount', {
    enumerable: true,
    configurable: true,
    get() {
      getterCalls += 1;
      return 3;
    }
  });
  assert.throws(
    () => projectOpponentRuntimeStateFeatures(corruptedDescriptorBelief),
    /must be an own enumerable data property/,
    'mutated descriptor JSON accessors must fail before feature projection'
  );
  assert.equal(getterCalls, 0,
    'descriptor JSON accessors must never execute during feature projection');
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
  assert.equal(projected.schema, 'veyra.opponent_runtime_state_features.v1.11.0');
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


// Direct current-status observations are now available to every actor role as
// typed diagnostic features. They retain exact source identity and knownness,
// while remaining separate from event-derived lifecycle guesses and decisions.
{
  const source = payload();
  Object.assign(source.teams.ally.players_by_num['1'], {
    poisonTurns: 0, poisoned: false,
    bleedStacks: 0, bleedTurns: 0,
    reviveShieldAmount: 0, reviveShieldTurns: 0,
    chaosMarks: 0, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: true
  });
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
    poisonTurns: 2, poisoned: true,
    bleedStacks: 1, bleedTurns: 3,
    reviveShieldAmount: 12.5, reviveShieldTurns: 2,
    chaosMarks: 4, stunTurns: 2, burnTurns: 3,
    burnDamagePenaltyActive: true, burnActionPending: false
  };
  Object.assign(source.teams.enemy.players_by_num['1'], {
    poisonTurns: 3, poisoned: true,
    bleedStacks: 0, bleedTurns: 0,
    reviveShieldAmount: 18, reviveShieldTurns: 1,
    chaosMarks: 7, stunTurns: 0, burnTurns: 0,
    burnDamagePenaltyActive: false, burnActionPending: true
  });

  const belief = makeBelief(source);
  const projected = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(projected.schema, 'veyra.opponent_runtime_state_features.v1.11.0');
  assert.equal(belief.provider.version, '1.34.0');
  assert.equal(belief.decisionPointReady, false);
  assert.equal(projected.decisionPointReady, false);
  assert.equal(projected.wprReady, false);

  const mechanic = actor => new Map(actor.mechanicStateObservations.map(row => [row.field, row]));
  const allyMechanics = mechanic(belief.controlledActor);
  const teammateActor = belief.teammates.find(actor => actor.ref === 'ally:2');
  const enemyActor = belief.opponents.find(actor => actor.ref === 'enemy:1');
  const unknownEnemy = belief.opponents.find(actor => actor.ref === 'enemy:2');
  assert.deepEqual([...allyMechanics.values()].map(row => row.field), [
    'chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'
  ]);
  assert.deepEqual([...allyMechanics.values()].map(row => row.value), [0, 0, 0, false, true]);
  assert.equal(allyMechanics.get('burnTurns').sourcePath,
    'teams.ally.players_by_num.1.burnTurns');
  assert.equal(allyMechanics.get('burnActionPending').knownness, 'observed_boolean_true');
  assert.equal(belief.controlledActor.engineRosterProjection.mechanicStateCoverage.complete, true);
  assert.equal(belief.controlledActor.engineRosterProjection.engineStatusFields.chaosMarks, 0);
  assert.equal(belief.controlledActor.engineRosterProjection.engineStatusFields.stunTurns, 0);
  assert.equal(belief.controlledActor.engineRosterProjection.engineStatusFields.burnTurns, 0);
  assert.equal(belief.controlledActor.engineRosterProjection.engineStatusFields.burnDamagePenaltyActive, false);
  assert.equal(belief.controlledActor.engineRosterProjection.engineStatusFields.burnActionPending, true);
  for (const actor of [belief.controlledActor, teammateActor, enemyActor]) {
    assert.equal(actor.mechanicStateObservations.length, 5);
    assert.match(actor.mechanicStateEvidenceRevision, /^[0-9a-f]{64}$/);
    assert.equal(actor.engineRosterProjection.mechanicStateCoverage.complete, true);
    assert.deepEqual(actor.engineRosterProjection.mechanicStateCoverage.missingFields, []);
    assert.equal(actor.engineRosterProjection.missingRequiredFields.some(field =>
      ['chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'].includes(field)), false);
  }
  assert.deepEqual(
    belief.worlds[0].worldState.controlledActorObservation.mechanicStateObservations,
    belief.controlledActor.mechanicStateObservations);
  assert.equal(belief.worlds[0].worldState.controlledActorObservation.mechanicStateEvidenceRevision,
    belief.controlledActor.mechanicStateEvidenceRevision);
  assert.equal(belief.worlds[0].knownnessMap.controlledActorMechanicState.length, 5);
  assert.equal(belief.worlds[0].knownnessMap.teammates.find(row =>
    row.unitRef === 'ally:2').mechanicState.length, 5);
  assert.equal(belief.worlds[0].knownnessMap.opponents.find(row =>
    row.unitRef === 'enemy:1').mechanicState.length, 5);
  const worldEnemy = belief.worlds[0].worldState.opponentObservations.find(row => row.unitRef === 'enemy:1');
  assert.deepEqual(worldEnemy.mechanicStateObservations, enemyActor.mechanicStateObservations);
  assert.ok(belief.sourceEvidence.evidenceRefs.some(ref =>
    ref.includes(':roster-mechanic-state:ally:1:')));
  const unknownMechanics = mechanic(unknownEnemy);
  assert.equal(unknownMechanics.get('chaosMarks').knownness, 'absent');
  assert.equal(unknownMechanics.get('chaosMarks').value, null);
  assert.equal(unknownMechanics.get('burnActionPending').knownness, 'absent');
  assert.equal(unknownEnemy.engineRosterProjection.mechanicStateCoverage.complete, false);
  assert.deepEqual(unknownEnemy.engineRosterProjection.mechanicStateCoverage.missingFields, [
    'chaosMarks', 'stunTurns', 'burnTurns', 'burnDamagePenaltyActive', 'burnActionPending'
  ]);
  assert.equal(projected.features.some(row => row.field.startsWith('mechanic_state.')), false,
    'mechanic state must not enter the public WPR feature namespace');

  const statusRows = projected.features.filter(row => row.field.startsWith('current_status.'));
  assert.equal(statusRows.length, 4 * 6,
    'controlled actor, teammate and both opponents each receive all six typed status fields');
  const status = (actorRef, field) => statusRows.find(row =>
    row.actorRef === actorRef && row.field === 'current_status.' + field);

  const zeroTurns = status('ally:1', 'poisonTurns');
  assert.equal(zeroTurns.value, 0);
  assert.equal(zeroTurns.knownness, 'observed_numeric_zero');
  assert.equal(zeroTurns.sourceFieldState, 'number_zero');
  assert.equal(zeroTurns.evidenceClass, 'observed_context');
  assert.equal(zeroTurns.sourcePath, 'teams.ally.players_by_num.1.poisonTurns');
  assert.equal(zeroTurns.matchId, '7001');
  assert.equal(zeroTurns.turnNo, 7);
  assert.equal(zeroTurns.observedAtLogId, 5);
  assert.equal(zeroTurns.temporalScope, 'current_same_response_roster');
  assert.equal(zeroTurns.decisionEligible, false);

  const falsePoison = status('ally:1', 'poisoned');
  assert.equal(falsePoison.value, false);
  assert.equal(falsePoison.knownness, 'observed_boolean_false');
  assert.equal(falsePoison.sourceFieldState, 'boolean_false');

  const teammateBleed = status('ally:2', 'bleedStacks');
  assert.equal(teammateBleed.value, 1);
  assert.equal(teammateBleed.knownness, 'observed_numeric_positive');
  assert.equal(teammateBleed.sourcePath, 'teams.ally.players_by_num.2.bleedStacks');
  assert.equal(teammateBleed.actorRole, 'teammate');

  const enemyShield = status('enemy:1', 'reviveShieldAmount');
  assert.equal(enemyShield.value, 18);
  assert.equal(enemyShield.knownness, 'observed_numeric_positive');
  assert.equal(enemyShield.sourcePath, 'teams.enemy.players_by_num.1.reviveShieldAmount');

  const absent = status('enemy:2', 'poisonTurns');
  assert.equal(absent.value, null);
  assert.equal(absent.evidenceClass, 'unknown');
  assert.notEqual(absent.knownness, 'observed_numeric_zero',
    'an absent status counter must not collapse to a numeric zero');
  assert.equal(absent.sourcePath, 'teams.enemy.players_by_num.2.poisonTurns');
  assert.equal(absent.matchId, '7001');
  assert.equal(absent.turnNo, 7);
  assert.equal(absent.observedAtLogId, 5);
  assert.equal(absent.decisionEligible, false);

  const enemyOne = belief.opponents.find(actor => actor.ref === 'enemy:1');
  const misboundStatusRows = enemyOne.statusObservations.map(row =>
    row.field === 'poisonTurns'
      ? { ...row, sourcePath: 'teams.ally.players_by_num.1.poisonTurns' }
      : row);
  const misboundBelief = {
    ...belief,
    opponents: belief.opponents.map(actor => actor.ref === 'enemy:1'
      ? { ...actor, statusObservations: misboundStatusRows } : actor)
  };
  assert.throws(() => projectOpponentRuntimeStateFeatures(misboundBelief), TypeError,
    'status feature projection must reject a cross-actor source path');

  const incompleteBelief = {
    ...belief,
    opponents: belief.opponents.map(actor => actor.ref === 'enemy:1'
      ? { ...actor, statusObservations: actor.statusObservations.slice(1) } : actor)
  };
  assert.throws(() => projectOpponentRuntimeStateFeatures(incompleteBelief), TypeError,
    'status feature projection must reject a missing member rather than emitting partial state');

  for (const secret of ['private-teammate-account', 'ally-key-2',
    'private-enemy-account-1', 'enemy-key-1']) {
    assert.equal(JSON.stringify(projected).includes(secret), false,
      'current-status features must not expose private identifiers or raw roster keys');
  }
}

assert.equal(StrategicObservation.buildOpponentRuntimeStateBelief, buildOpponentRuntimeStateBelief);
assert.equal(StrategicObservation.projectOpponentRuntimeStateFeatures, projectOpponentRuntimeStateFeatures);

{
  const source = payload({ skillInventory: [] });
  source.new_logs.push({
    id: 6,
    datetime: 'synthetic-clock-not-used',
    content: 'private display string must not enter actor event evidence',
    details: {
      kind: 'status',
      actor: { key: 'enemy-key-1', side: 'enemy', name: 'private-enemy-name' },
      target: { key: 'ally-key-1', side: 'ally', name: 'private-ally-name' },
      skill: { name: 'Synthetic Hex' },
      formula: { effect: 'Burn', duration_full_turns: 2 }
    }
  });
  source.new_logs.push({
    id: 7,
    datetime: 'synthetic-clock-not-used',
    content: 'another private display string',
    details: {
      kind: 'passive',
      actor: { key: 'enemy-key-2', side: 'enemy', name: 'private-enemy-name' },
      target: { key: 'enemy-key-1', side: 'enemy', name: 'private-enemy-name' },
      formula: {
        effect: 'Ward',
        curse: 'Marked',
        duration_full_turns: 3,
        duration_turns: 4
      }
    }
  });
  source.new_logs.push({
    id: 8,
    datetime: 'synthetic-clock-not-used',
    content: 'malformed duration sample',
    details: {
      kind: 'status',
      actor: { key: 'enemy-key-1', side: 'enemy', name: 'private-enemy-name' },
      target: { key: 'enemy-key-2', side: 'enemy', name: 'private-enemy-name' },
      formula: { effect: 'Poison', duration_full_turns: '3' }
    }
  });
  source.last_log_id = 8;

  const baseline = makeBelief(payload({ skillInventory: [] }), { includeSkillInventory: false });
  const belief = makeBelief(source, { includeSkillInventory: false });
  const enemyOne = belief.opponents.find(unit => unit.ref === 'enemy:1');
  const enemyTwo = belief.opponents.find(unit => unit.ref === 'enemy:2');
  const ally = belief.controlledActor;
  assert.ok(enemyOne && enemyTwo && ally);

  assert.equal(belief.coverage.observedEffectEventParticipantCount, 6);
  assert.equal(belief.coverage.decisionEligibleExchangeCount, 0);
  assert.ok(belief.sourceEvidence.evidenceRefs.includes('live-response:7001:log:6'));
  assert.ok(belief.sourceEvidence.evidenceRefs.includes('live-response:7001:log:7'));
  assert.ok(belief.sourceEvidence.evidenceRefs.includes('live-response:7001:log:8'));
  assert.notEqual(belief.sourceEvidence.sha256, baseline.sourceEvidence.sha256,
    'actor-bound event rows must participate in the exact source-evidence digest');
  assert.match(enemyOne.effectEventEvidenceRevision, /^[0-9a-f]{64}$/);

  const enemyOneByLog = new Map(enemyOne.effectEventObservations.map(row => [row.logId, row]));
  const enemyTwoByLog = new Map(enemyTwo.effectEventObservations.map(row => [row.logId, row]));
  const allyLogSix = ally.effectEventObservations.find(row => row.logId === 6);
  const validStatus = enemyOneByLog.get(6);
  const ambiguousPassive = enemyOneByLog.get(7);
  const malformedDuration = enemyOneByLog.get(8);

  assert.ok(validStatus && ambiguousPassive && malformedDuration);
  assert.equal(validStatus.participantSourcePath, 'new_logs[id=6].details.actor');
  assert.equal(allyLogSix.participantSourcePath, 'new_logs[id=6].details.target');
  assert.equal(ambiguousPassive.participantSourcePath, 'new_logs[id=7].details.target');
  assert.equal(enemyTwoByLog.get(7).participantSourcePath, 'new_logs[id=7].details.actor');
  assert.equal(validStatus.participantRole, 'actor');
  assert.equal(validStatus.actorRef, 'enemy:1');
  assert.equal(validStatus.counterpartRef, 'ally:1');
  assert.equal(validStatus.kind, 'status');
  assert.equal(validStatus.effect.value, 'Burn');
  assert.equal(validStatus.effect.knownness, 'observed_nonempty_string');
  assert.equal(validStatus.effect.sourceField, 'effect');
  assert.equal(validStatus.durationFullTurns.value, 2);
  assert.equal(validStatus.durationFullTurns.knownness, 'observed_numeric_positive');
  assert.equal(validStatus.temporalScope,
    'event_application_or_refresh_requires_lifecycle_reducer');
  assert.equal(validStatus.ordering, 'response_log_id_order_not_authenticated_action_order');
  assert.equal(validStatus.effectOwnershipKnownness,
    'log_actor_and_target_roles_do_not_identify_effect_applier_or_recipient');
  assert.equal(validStatus.decisionEligible, false);
  assert.equal(validStatus.decisionEligibilityReason,
    'source_authenticated_per_event_cursor_producer_unavailable');
  assert.equal(validStatus.currentStatePromotion, 'forbidden_without_effect_lifecycle_reducer');

  assert.ok(allyLogSix);
  assert.equal(allyLogSix.participantRole, 'target');
  assert.equal(allyLogSix.actorRef, 'ally:1');
  assert.equal(allyLogSix.counterpartRef, 'enemy:1');
  assert.equal(enemyTwoByLog.get(7).participantRole, 'actor');
  assert.equal(ambiguousPassive.participantRole, 'target');
  assert.equal(ambiguousPassive.counterpartRef, 'enemy:2');
  assert.equal(ambiguousPassive.effect.value, null);
  assert.equal(ambiguousPassive.effect.knownness, 'ambiguous_multiple_source_fields');
  assert.equal(ambiguousPassive.effect.sourceField, null);
  assert.equal(ambiguousPassive.durationFullTurns.value, null);
  assert.equal(ambiguousPassive.durationFullTurns.knownness, 'ambiguous_multiple_source_fields');
  assert.equal(malformedDuration.effect.value, 'Poison');
  assert.equal(malformedDuration.durationFullTurns.value, null);
  assert.equal(malformedDuration.durationFullTurns.knownness, 'malformed_numeric_type');

  // Event rows are historical evidence only: they cannot mutate the current
  // roster effects/status projection or become decision-time exchange inputs.
  assert.deepEqual(enemyOne.publicState.effects.value, []);
  assert.equal(enemyOne.publicState.effects.temporalScope, 'current_same_response_roster');
  assert.equal(enemyOne.decisionTimeExchangeObservations.length, 0);
  assert.ok(enemyOne.effectEventObservations.every(row =>
    row.decisionEligible === false
      && row.currentStatePromotion === 'forbidden_without_effect_lifecycle_reducer'));
  assert.ok(!JSON.stringify(enemyOne.effectEventObservations).includes('private-enemy-name'));
  assert.ok(!JSON.stringify(enemyOne.effectEventObservations).includes('private-enemy-account'));
  assert.ok(!JSON.stringify(enemyOne.effectEventObservations).includes('private display'));

  const worldOpponent = belief.worlds[0].worldState.opponents.find(row => row.unitRef === 'enemy:1');
  assert.deepEqual(worldOpponent.effectEventObservations, enemyOne.effectEventObservations);
  assert.ok(belief.worlds[0].worldStateSha256 !== baseline.worlds[0].worldStateSha256,
    'historical actor event evidence must be bound by the world-state hash');
  const enemyOneEffectKnownness = belief.worlds[0].knownnessMap.opponents
    .find(row => row.unitRef === 'enemy:1').effectEvents;
  assert.ok(enemyOneEffectKnownness.some(row => row.logId === 6
    && row.participantSourcePath === 'new_logs[id=6].details.actor'),
  'effect-event knownness digest projection must bind the exact participant path');
}

{
  const source = payload({ skillInventory: [] });
  const eventCases = [
    [6, 'support', 'enemy-key-1', 'enemy', 'ally-key-1', 'ally'],
    [7, 'npc_support', 'enemy-key-2', 'enemy', 'ally-key-1', 'ally'],
    [8, 'heal', 'enemy-key-1', 'enemy', 'ally-key-1', 'ally'],
    [9, 'revive', 'enemy-key-2', 'enemy', 'ally-key-1', 'ally'],
    [10, 'splash', 'ally-key-1', 'ally', 'enemy-key-1', 'enemy'],
    [11, 'npc_skill_damage', 'enemy-key-1', 'enemy', 'enemy-key-2', 'enemy'],
    [12, 'support', 'unlisted-private-unit-key', 'enemy', 'ally-key-1', 'ally']
  ];
  for (const [id, kind, actorKey, actorSide, targetKey, targetSide] of eventCases) {
    source.new_logs.push({
      id,
      datetime: 'synthetic-clock-not-used',
      content: 'private raw support display string',
      details: {
        kind,
        actor: { key: actorKey, side: actorSide, name: 'private-support-actor-name' },
        target: { key: targetKey, side: targetSide, name: 'private-support-target-name' },
        skill: { id: 'private-support-skill-id', name: 'Private Support Skill' },
        formula: {
          support_amount: 17,
          shield_amount: 23,
          heal_amount: 29,
          revive_hp: 31,
          private_outcome_payload: 'raw-formula-must-not-enter-belief'
        },
        account_id: 'private-support-account-id'
      }
    });
  }
  source.last_log_id = 12;

  const baseline = makeBelief(payload({ skillInventory: [] }), { includeSkillInventory: false });
  const belief = makeBelief(source, { includeSkillInventory: false });
  const ally = belief.controlledActor;
  const enemyOne = belief.opponents.find(unit => unit.ref === 'enemy:1');
  const enemyTwo = belief.opponents.find(unit => unit.ref === 'enemy:2');
  assert.ok(ally && enemyOne && enemyTwo);

  assert.equal(belief.coverage.observedSupportEventParticipantCount, 13);
  assert.equal(belief.coverage.decisionEligibleExchangeCount, 0);
  assert.ok(belief.sourceEvidence.evidenceRefs.includes('live-response:7001:log:6'));
  assert.ok(belief.sourceEvidence.evidenceRefs.includes('live-response:7001:log:12'));
  assert.notEqual(belief.sourceEvidence.sha256, baseline.sourceEvidence.sha256,
    'support participant evidence must be bound to the exact source-response digest');
  assert.match(enemyOne.supportEventEvidenceRevision, /^[0-9a-f]{64}$/);
  assert.match(ally.supportEventEvidenceRevision, /^[0-9a-f]{64}$/);

  const allyByLog = new Map(ally.supportEventObservations.map(row => [row.logId, row]));
  const enemyOneByLog = new Map(enemyOne.supportEventObservations.map(row => [row.logId, row]));
  const enemyTwoByLog = new Map(enemyTwo.supportEventObservations.map(row => [row.logId, row]));
  for (const [id, kind] of eventCases.slice(0, 6)) {
    const rows = [allyByLog.get(id), enemyOneByLog.get(id), enemyTwoByLog.get(id)].filter(Boolean);
    assert.equal(rows.length, 2, 'each supported log row binds exactly its two roster participants');
    assert.ok(rows.every(row => row.kind === kind));
  }

  const supportActor = enemyOneByLog.get(6);
  const supportTarget = allyByLog.get(6);
  assert.equal(supportActor.participantRole, 'actor');
  assert.equal(supportActor.participantSourcePath, 'new_logs[id=6].details.actor');
  assert.equal(supportTarget.participantSourcePath, 'new_logs[id=6].details.target');
  assert.equal(supportActor.actorRef, 'enemy:1');
  assert.equal(supportActor.counterpartRef, 'ally:1');
  assert.equal(supportTarget.participantRole, 'target');
  assert.equal(supportTarget.actorRef, 'ally:1');
  assert.equal(supportTarget.counterpartRef, 'enemy:1');
  assert.equal(supportActor.outcomeKnownness, 'raw_support_detail_not_projected');
  assert.equal(supportActor.supportSemanticsKnownness,
    'event_kind_not_source_qualified_mechanic_semantics');
  assert.equal(supportActor.participantAttributionKnownness,
    'log_actor_and_target_roles_do_not_identify_effect_owner_or_recipient');
  assert.equal(supportActor.temporalScope,
    'event_outcome_raw_detail_requires_type_specific_projection');
  assert.equal(supportActor.ordering, 'response_log_id_order_not_authenticated_action_order');
  assert.equal(supportActor.decisionEligible, false);
  assert.equal(supportActor.decisionEligibilityReason,
    'source_authenticated_per_event_cursor_producer_unavailable');
  assert.equal(supportActor.currentStatePromotion,
    'forbidden_without_type_specific_support_lifecycle_reducer');

  const unmatchedCounterpart = allyByLog.get(12);
  assert.ok(unmatchedCounterpart);
  assert.equal(unmatchedCounterpart.participantRole, 'target');
  assert.equal(unmatchedCounterpart.counterpartRef, null);
  assert.equal(unmatchedCounterpart.counterpartKnownness,
    'other_log_participant_not_bound_to_same_response_roster');
  assert.equal(enemyOneByLog.has(12), false,
    'an unlisted actor must not be synthesized into the roster');

  const exposed = JSON.stringify([
    ally.supportEventObservations,
    enemyOne.supportEventObservations,
    enemyTwo.supportEventObservations
  ]);
  for (const secret of [
    'private-support-actor-name',
    'private-support-target-name',
    'private-support-account-id',
    'private-support-skill-id',
    'Private Support Skill',
    'support_amount',
    'shield_amount',
    'heal_amount',
    'revive_hp',
    'raw-formula-must-not-enter-belief',
    'private raw support display string'
  ]) {
    assert.equal(exposed.includes(secret), false,
      'support participant evidence must not leak raw detail value: ' + secret);
  }
  for (const row of [...ally.supportEventObservations,
    ...enemyOne.supportEventObservations, ...enemyTwo.supportEventObservations]) {
    assert.deepEqual(Object.keys(row).sort(), [
      'actorRef', 'counterpartKnownness', 'counterpartRef', 'currentStatePromotion',
      'decisionEligibilityReason', 'decisionEligible', 'evidenceRef', 'kind', 'logId',
      'matchId', 'ordering', 'outcomeKnownness', 'participantAttributionKnownness',
      'participantRole', 'participantSourcePath', 'source', 'sourcePath', 'supportSemanticsKnownness',
      'temporalScope'
    ].sort());
  }

  // Support rows are event-presence only. They cannot change roster HP,
  // shield, effects, current status, or decision-time exchange inputs.
  assert.equal(ally.publicState.hp.value, baseline.controlledActor.publicState.hp.value);
  assert.equal(enemyOne.publicState.shield.value,
    baseline.opponents.find(unit => unit.ref === 'enemy:1').publicState.shield.value);
  assert.deepEqual(enemyOne.publicState.effects.value, []);
  assert.equal(enemyOne.publicState.effects.temporalScope, 'current_same_response_roster');
  assert.equal(enemyOne.decisionTimeExchangeObservations.length, 0);
  assert.ok(enemyOne.supportEventObservations.every(row =>
    row.decisionEligible === false
      && row.currentStatePromotion === 'forbidden_without_type_specific_support_lifecycle_reducer'));

  const worldOpponent = belief.worlds[0].worldState.opponents.find(row => row.unitRef === 'enemy:1');
  assert.deepEqual(worldOpponent.supportEventObservations, enemyOne.supportEventObservations);
  assert.notEqual(belief.worlds[0].worldStateSha256, baseline.worlds[0].worldStateSha256,
    'support participant event history must participate in world-state identity');
  const enemyOneSupportKnownness = belief.worlds[0].knownnessMap.opponents
    .find(row => row.unitRef === 'enemy:1').supportEvents;
  assert.ok(enemyOneSupportKnownness.some(row => row.logId === 6
    && row.participantSourcePath === 'new_logs[id=6].details.actor'),
  'support-event knownness digest projection must bind the exact participant path');
}


{
  const source = payload({ skillInventory: [] });
  source.new_logs.push(
    {
      id: 6, datetime: 'private-passive-time', content: 'private passive display',
      details: {
        kind: 'passive',
        actor: { key: 'enemy-key-2', side: 'enemy', name: 'private-passive-actor' },
        target: { key: 'ally-key-1', side: 'ally', name: 'private-passive-target' },
        skill: { id: 'passive-skill-6', name: 'Observed Passive Skill', cost: 500 },
        formula: { effect: 'private-passive-effect' }
      }
    },
    {
      id: 7, datetime: 'private-status-time', content: 'private status display',
      details: {
        kind: 'status',
        actor: { key: 'enemy-key-1', side: 'enemy', name: 'private-status-actor' },
        target: { key: 'ally-key-1', side: 'ally', name: 'private-status-target' },
        skill: { id: 'status-skill-6', name: 'Observed Status Skill', cost: 501, source_name: 'private-status-source-name' },
        formula: { effect: 'private-status-effect', duration_full_turns: 2, private_status_formula: 'must-not-enter-skill-event-history' }
      }
    },
    {
      id: 8, datetime: 'private-resource-time', content: 'private resource display',
      details: {
        kind: 'advanced_resource',
        actor: { key: 'ally-key-1', side: 'ally', name: 'private-resource-actor' },
        target: { key: 'enemy-key-2', side: 'enemy', name: 'private-resource-target' },
        skill: { id: 'resource-skill-7', name: 'Observed Resource Skill', cost: 502, source_name: 'private-resource-source-name' },
        formula: { resource: 'Rage', before: 4, after: 8, max: 10, private_resource_formula: 'must-not-enter-skill-event-history' }
      }
    },
    (() => {
      const row = log(9, { key: 'enemy-key-2', side: 'enemy' }, { key: 'ally-key-1', side: 'ally' },
        { attack_core_effective: 170, critical_triggered: false }, 'Observed Attack Skill');
      row.details.skill.id = 808;
      row.details.skill.cost = 503;
      row.details.skill.source_name = 'private-attack-source-name';
      return row;
    })(),
    {
      id: 10, datetime: 'private-support-time', content: 'private support display',
      details: {
        kind: 'support',
        actor: { key: 'enemy-key-1', side: 'enemy', name: 'private-support-actor' },
        target: { key: 'ally-key-1', side: 'ally', name: 'private-support-target' },
        skill: { id: 'support-skill-10', name: 'Observed Support Skill', cost: 504 },
        formula: { shield_amount: 55, private_support_formula: 'must-not-enter-skill-event-history' }
      }
    },
    {
      id: 11, datetime: 'private-heal-time', content: 'private heal display',
      details: {
        kind: 'heal',
        actor: { key: 'enemy-key-1', side: 'enemy', name: 'private-heal-actor' },
        target: { key: 'ally-key-1', side: 'ally', name: 'private-heal-target' },
        skill: null,
        formula: { heal_amount: 777, private_heal_formula: 'must-not-enter-skill-event-history' },
        account_id: 'private-event-account-id'
      }
    },
    {
      id: 12, datetime: 'private-zero-skill-time', content: 'private zero skill display',
      details: {
        kind: 'advanced_resource',
        actor: { key: 'enemy-key-1', side: 'enemy' },
        target: { key: 'enemy-key-2', side: 'enemy' },
        skill: { id: 0, name: 'Observed Zero-ID Skill' },
        formula: { resource: 'Rage', before: 0, after: 1 }
      }
    },
    {
      id: 13, datetime: 'private-malformed-skill-time', content: 'private malformed skill display',
      details: {
        kind: 'support',
        actor: { key: 'enemy-key-1', side: 'enemy' },
        target: { key: 'ally-key-1', side: 'ally' },
        skill: { id: 1.5, name: 123 },
        formula: { shield_amount: 1 }
      }
    },
    {
      id: 14, datetime: 'private-empty-skill-time', content: 'private empty skill display',
      details: {
        kind: 'heal',
        actor: { key: 'enemy-key-1', side: 'enemy' },
        target: { key: 'ally-key-1', side: 'ally' },
        skill: {},
        formula: { heal_amount: 1 }
      }
    }
  );
  source.last_log_id = 14;
  const baseline = makeBelief(payload({ skillInventory: [] }), { includeSkillInventory: false });
  const belief = makeBelief(source, { includeSkillInventory: false });
  const ally = belief.controlledActor;
  const enemyOne = belief.opponents.find(unit => unit.ref === 'enemy:1');
  const enemyTwo = belief.opponents.find(unit => unit.ref === 'enemy:2');
  assert.ok(ally && enemyOne && enemyTwo);
  assert.equal(belief.provider.version, '1.34.0');
  assert.equal(belief.coverage.observedSkillEventParticipantCount, 22);
  for (const actor of [ally, enemyOne, enemyTwo]) {
    assert.ok(actor.observedSkillEvents.length > 0);
    assert.match(actor.observedSkillEventEvidenceRevision, /^[0-9a-f]{64}$/);
  }
  assert.notEqual(belief.sourceEvidence.sha256, baseline.sourceEvidence.sha256);
  for (const id of [6, 7, 8, 9, 10, 11, 12, 13, 14]) {
    assert.ok(belief.sourceEvidence.evidenceRefs.includes('live-response:7001:log:' + id));
  }
  const byLog = (actor, id) => actor.observedSkillEvents.find(row => row.logId === id);
  const passiveActor = byLog(enemyTwo, 6);
  assert.equal(passiveActor.kind, 'passive');
  assert.equal(passiveActor.participantRole, 'actor');
  assert.deepEqual(passiveActor.skillId, { value: 'passive-skill-6', knownness: 'observed_nonempty_text' });
  const statusActor = byLog(enemyOne, 7), statusTarget = byLog(ally, 7);
  assert.equal(statusActor.kind, 'status');
  assert.equal(statusActor.participantRole, 'actor');
  assert.equal(statusTarget.participantRole, 'target');
  assert.equal(statusActor.actorRef, 'enemy:1');
  assert.equal(statusActor.counterpartRef, 'ally:1');
  assert.deepEqual(statusActor.skillId, { value: 'status-skill-6', knownness: 'observed_nonempty_text' });
  assert.deepEqual(statusActor.skillName, { value: 'Observed Status Skill', knownness: 'observed_nonempty_text' });
  assert.equal(statusActor.schema, 'veyra.observed_skill_event.r246.v2');
  assert.equal(statusActor.sourcePath, 'new_logs[id=7].details.skill');
  const resourceActor = byLog(ally, 8);
  assert.equal(resourceActor.kind, 'advanced_resource');
  const resourceTransitionActor = ally.resourceTransitionObservations
    .find(row => row.logId === 8);
  assert.ok(resourceTransitionActor,
    'the actor-only resource transition fixture must be projected for log 8');
  assert.equal(resourceTransitionActor.participantSourcePath, 'new_logs[id=8].details.actor');
  assert.equal(Object.hasOwn(resourceTransitionActor, 'participantRole'), false,
    'resource transitions remain actor-only rather than synthesizing target participant rows');
  assert.equal(Object.hasOwn(resourceTransitionActor, 'counterpartRef'), false);
  const resourceKnownness = belief.worlds[0].knownnessMap.controlledActorResourceTransitions;
  assert.ok(resourceKnownness.some(row => row.logId === 8
    && row.participantSourcePath === 'new_logs[id=8].details.actor'),
  'resource-transition knownness digest projection must bind the actor path');
  const worldResourceTransitions =
    belief.worlds[0].worldState.controlledActorObservation.resourceTransitionObservations;
  assert.deepEqual(worldResourceTransitions, ally.resourceTransitionObservations,
    'the exact source path must flow into the hashed world-state snapshot');
  assert.equal(resourceActor.participantRole, 'actor');
  assert.deepEqual(resourceActor.skillId, { value: 'resource-skill-7', knownness: 'observed_nonempty_text' });
  const attackActor = byLog(enemyTwo, 9);
  assert.equal(attackActor.kind, 'attack');
  assert.equal(attackActor.participantRole, 'actor');
  assert.equal(attackActor.participantSourcePath, 'new_logs[id=9].details.actor');
  assert.deepEqual(attackActor.skillId, { value: 808, knownness: 'observed_numeric_positive' });
  const attackTarget = byLog(ally, 9);
  assert.equal(attackTarget.kind, 'attack');
  assert.equal(attackTarget.participantRole, 'target');
  assert.equal(attackTarget.participantSourcePath, 'new_logs[id=9].details.target');
  assert.deepEqual(attackTarget.skillId, { value: 808, knownness: 'observed_numeric_positive' });
  assert.equal(statusActor.participantSourcePath, 'new_logs[id=7].details.actor');
  assert.equal(statusActor.participantAttributionKnownness,
    'co_occurring_event_descriptor_not_attributed_to_actor_or_target_role');
  const supportActor = byLog(enemyOne, 10);
  assert.equal(supportActor.kind, 'support');
  assert.equal(supportActor.participantRole, 'actor');
  assert.deepEqual(supportActor.skillName, { value: 'Observed Support Skill', knownness: 'observed_nonempty_text' });
  const healTarget = byLog(ally, 11);
  assert.equal(healTarget.kind, 'heal');
  assert.equal(healTarget.skillDescriptorKnownness, 'descriptor_absent_or_null_collapsed_by_r246_projection');
  assert.deepEqual(healTarget.skillId, { value: null, knownness: 'descriptor_absent_or_null_collapsed_by_r246_projection' });
  assert.deepEqual(healTarget.skillName, { value: null, knownness: 'descriptor_absent_or_null_collapsed_by_r246_projection' });
  const zeroIdEvent = byLog(enemyOne, 12);
  assert.equal(zeroIdEvent.kind, 'advanced_resource');
  assert.deepEqual(zeroIdEvent.skillId, { value: 0, knownness: 'observed_numeric_zero' });
  assert.deepEqual(zeroIdEvent.skillName, { value: 'Observed Zero-ID Skill', knownness: 'observed_nonempty_text' });
  const malformedEvent = byLog(enemyOne, 13);
  assert.equal(malformedEvent.skillDescriptorKnownness, 'projected_skill_descriptor_object');
  assert.deepEqual(malformedEvent.skillId, { value: null, knownness: 'malformed_skill_id_type_or_value' });
  assert.deepEqual(malformedEvent.skillName, { value: null, knownness: 'malformed_skill_name_type_or_value' });
  const emptyDescriptorEvent = byLog(enemyOne, 14);
  assert.equal(emptyDescriptorEvent.skillDescriptorKnownness, 'projected_skill_descriptor_object');
  assert.deepEqual(emptyDescriptorEvent.skillId, { value: null, knownness: 'skill_field_absent_or_null_collapsed_by_r246_projection' });
  assert.deepEqual(emptyDescriptorEvent.skillName, { value: null, knownness: 'skill_field_absent_or_null_collapsed_by_r246_projection' });
  for (const row of [statusActor, statusTarget, resourceActor, attackActor, attackTarget, healTarget]) {
    assert.equal(row.participantAttributionKnownness,
      'co_occurring_event_descriptor_not_attributed_to_actor_or_target_role');
    assert.equal(row.temporalScope, 'historical_event_descriptor_only_same_response');
    assert.equal(row.ordering, 'response_log_id_order_not_authenticated_action_order');
    assert.equal(row.decisionEligible, false);
    assert.equal(row.decisionEligibilityReason, 'source_authenticated_per_event_cursor_producer_unavailable');
    assert.equal(row.currentInventoryPromotion, 'forbidden_without_current_actor_skill_inventory_source');
    assert.deepEqual(Object.keys(row).sort(), [
      'actorRef', 'counterpartKnownness', 'counterpartRef', 'currentInventoryPromotion',
      'decisionEligibilityReason', 'decisionEligible', 'evidenceRef', 'kind', 'logId',
      'matchId', 'ordering', 'participantAttributionKnownness', 'participantRole', 'schema',
      'participantSourcePath', 'skillDescriptorKnownness',
      'skillId', 'skillName', 'source', 'sourcePath', 'temporalScope'
    ].sort());
  }
  const eventHistory = JSON.stringify([ally.observedSkillEvents, enemyOne.observedSkillEvents, enemyTwo.observedSkillEvents]);
  for (const secret of [
    'private-status-source-name', 'private-resource-source-name', 'private-attack-source-name',
    'private-status-actor', 'private-status-target', 'private-passive-actor', 'private-passive-target',
    'private-resource-actor', 'private-resource-target', 'private-support-actor', 'private-support-target',
    'private-heal-actor', 'private-heal-target', 'private-event-account-id', 'private-status-effect',
    'private_support_formula', 'private-passive-effect', 'private_status_formula', 'private_resource_formula',
    'private_heal_formula', 'heal_amount', 'private heal display', 'private status display',
    'private resource display', 'private support display', 'private passive display'
  ]) assert.equal(eventHistory.includes(secret), false, 'skill event history must not expose raw details: ' + secret);
  for (const row of [...ally.observedSkillEvents, ...enemyOne.observedSkillEvents, ...enemyTwo.observedSkillEvents]) {
    assert.equal(Object.hasOwn(row, 'cost'), false);
    assert.equal(Object.hasOwn(row, 'sourceName'), false);
    assert.equal(row.decisionEligible, false);
  }
  assert.equal(ally.actorSkillInventory.status, 'not_supplied_to_belief_provider');
  assert.deepEqual(ally.actorSkillInventory.skills, []);
  assert.equal(JSON.stringify(ally.actorSkillInventory).includes('Observed Status Skill'), false);
  assert.equal(JSON.stringify(ally.actorSkillInventory).includes('Observed Resource Skill'), false);
  assert.equal(belief.coverage.decisionEligibleExchangeCount, 0);
  assert.equal(ally.decisionTimeExchangeObservations.length, 0);
  const worldAlly = belief.worlds[0].worldState.controlledActorObservation;
  const worldEnemy = belief.worlds[0].worldState.opponents.find(row => row.unitRef === 'enemy:1');
  assert.deepEqual(worldAlly.observedSkillEvents, ally.observedSkillEvents);
  assert.deepEqual(worldEnemy.observedSkillEvents, enemyOne.observedSkillEvents);
  assert.ok(belief.worlds[0].knownnessMap.opponents.find(row => row.unitRef === 'enemy:1').skillEvents.length > 0);
  assert.ok(belief.worlds[0].knownnessMap.controlledActorSkillEvents.length > 0);
  assert.notEqual(belief.worlds[0].worldStateSha256, baseline.worlds[0].worldStateSha256);
  const featureProjection = projectOpponentRuntimeStateFeatures(belief);
  assert.ok(featureProjection && typeof featureProjection === 'object' && !Array.isArray(featureProjection));
  assert.ok(Array.isArray(featureProjection.features),
    'projectOpponentRuntimeStateFeatures returns an envelope containing the feature rows');
  assert.equal(featureProjection.features.some(row =>
    JSON.stringify(row).includes('Observed Status Skill')), false);
  assert.equal(featureProjection.features.some(row =>
    JSON.stringify(row).includes('Observed Resource Skill')), false);
}

// Historical R247/R430 loadouts may inform a separate prior-context channel
// only when the R439 manifest observer and exact structural actor join match
// the normalizer-owned R244 current viewer and R246 roster.
function makeHistoricalManifestEvidence(unitKey, side, slot, loadout, {
  matchId = '7001',
  observer = {
    side: 'ally',
    unitKey: 'ally:1',
    perspectiveStatus: 'manifest_observer_mapping_present',
    sideLabelsSemantics: 'manifest_mySide_identifies_observer_side_for_this_capture_context',
    sideKeyCoherence: 'observer_side_matches_structural_key_prefix'
  },
  absentFields = []
} = {}) {
  const specs = [
    { field: 'attackCoreBase', group: 'attack', property: 'base', sourceField: 'atkBase' },
    { field: 'attackEquipmentBase', group: 'attack', property: 'equipment', sourceField: 'eqAtk' },
    { field: 'petAttackBase', group: 'attack', property: 'pet', sourceField: 'petAtk' },
    { field: 'defenseCoreBase', group: 'defense', property: 'base', sourceField: 'defBase' },
    { field: 'defenseEquipmentBase', group: 'defense', property: 'equipment', sourceField: 'eqDef' },
    { field: 'petDefenseBase', group: 'defense', property: 'pet', sourceField: 'petDef' },
    { field: 'criticalChanceBase', group: 'criticalChance', property: 'value', sourceField: 'critChance' }
  ];
  const values = { attack: {}, defense: {} };
  const fieldStates = { attack: {}, defense: {}, criticalChance: null };
  let valid = 0;
  for (const spec of specs) {
    const absent = absentFields.includes(spec.field);
    const value = spec.field === 'attackCoreBase' ? loadout.attack.base
      : spec.field === 'attackEquipmentBase' ? loadout.attack.equipment
        : spec.field === 'petAttackBase' ? loadout.attack.pet
          : spec.field === 'defenseCoreBase' ? loadout.defense.base
            : spec.field === 'defenseEquipmentBase' ? loadout.defense.equipment
              : spec.field === 'petDefenseBase' ? loadout.defense.pet
                : loadout.criticalChance;
    const state = absent ? 'absent' : value === 0 ? 'numeric_zero' : 'numeric_nonzero';
    if (!absent) {
      valid += 1;
      if (spec.group === 'criticalChance') values.criticalChance = value;
      else values[spec.group][spec.property] = value;
    }
    const descriptor = {
      state,
      sourceField: spec.sourceField,
      sourcePath: 'matches.d.roster[' + unitKey + '].loadout.' + spec.sourceField
    };
    if (spec.group === 'criticalChance') fieldStates.criticalChance = descriptor;
    else fieldStates[spec.group][spec.property] = descriptor;
  }
  return {
    schema: 'veyra.historical_actor_manifest_loadout.r247.v1',
    values,
    coverage: {
      containerState: 'present',
      observedFieldCount: valid,
      validNumericFieldCount: valid,
      presentFieldCount: valid,
      invalidFieldCount: 0,
      expectedFieldCount: 7,
      complete: valid === 7,
      fieldStates,
      timestampStatus: 'no_field_specific_observation_timestamp'
    },
    provenance: {
      sourcePath: 'matches.d.roster[unitKey].loadout',
      matchId,
      manifestFirstSeenAtMs: 1730000000123,
      fieldTimestampStatus: 'no_field_specific_observation_timestamp',
      observerContext: { ...observer }
    },
    temporalScope: 'historical_first_seen_match_manifest_only',
    currentStatePromotion: 'not_permitted_without_time_ordered_lifecycle_reconstruction',
    decisionEligible: false
  };
}

function makeHistoricalManifestLedger({
  matchId = '7001',
  observer,
  firstEnemySlot = 1,
  firstEnemy = {
    attack: { base: 125, equipment: 24, pet: 0 },
    defense: { base: 90, equipment: 12, pet: 6 },
    criticalChance: 0.25
  },
  secondEnemy = {
    attack: { base: 80, equipment: 10, pet: 5 },
    defense: { base: 110, equipment: 18, pet: 2 },
    criticalChance: 0
  },
  firstEnemyAbsentFields = ['defenseEquipmentBase']
} = {}) {
  const resolvedObserver = observer || {
    side: 'ally',
    unitKey: 'ally:1',
    perspectiveStatus: 'manifest_observer_mapping_present',
    sideLabelsSemantics: 'manifest_mySide_identifies_observer_side_for_this_capture_context',
    sideKeyCoherence: 'observer_side_matches_structural_key_prefix'
  };
  return {
    schema: 'veyra.capture_turn_cycle_ledger.r439.v1',
    matchId,
    roster: [
      {
        unitKey: 'ally:1', side: 'ally', slot: 1,
        manifestLoadoutEvidence: makeHistoricalManifestEvidence('ally:1', 'ally', 1, {
          attack: { base: 100, equipment: 20, pet: 2 },
          defense: { base: 100, equipment: 20, pet: 2 },
          criticalChance: 0.1
        }, { matchId, observer: resolvedObserver })
      },
      {
        unitKey: 'enemy:1', side: 'enemy', slot: firstEnemySlot,
        manifestLoadoutEvidence: makeHistoricalManifestEvidence('enemy:1', 'enemy', firstEnemySlot,
          firstEnemy, { matchId, observer: resolvedObserver, absentFields: firstEnemyAbsentFields })
      },
      {
        unitKey: 'enemy:2', side: 'enemy', slot: 2,
        manifestLoadoutEvidence: makeHistoricalManifestEvidence('enemy:2', 'enemy', 2,
          secondEnemy, { matchId, observer: resolvedObserver })
      }
    ]
  };
}

{
  const actualCaptureManifest = {
    s: 'matches',
    d: {
      matchId: '7001',
      firstSeen: 1730000000123,
      sessionId: 'synthetic-r247-r439-session',
      mode: 'pvp',
      mySide: 'ally',
      myKey: 'ally:1',
      roster: {
        'ally:1': {
          side: 'ally', slot: 1, name: 'Controlled', cls: 'Warrior', raw: {},
          loadout: { atkBase: 100, eqAtk: 20, petAtk: 2, defBase: 100, eqDef: 20, petDef: 2, critChance: 0.1 }
        },
        'enemy:1': {
          side: 'enemy', slot: 1, name: 'Historical enemy one', cls: 'Mage', raw: {},
          loadout: { atkBase: 125, eqAtk: 24, petAtk: 0, defBase: 90, eqDef: 12, petDef: 6, critChance: 0.25 }
        },
        'enemy:2': {
          side: 'enemy', slot: 2, name: 'Historical enemy two', cls: 'Ranger', raw: {},
          loadout: { atkBase: 80, eqAtk: 10, petAtk: 5, defBase: 110, eqDef: 18, petDef: 2, critChance: 0 }
        }
      }
    },
    _source: { archiveMember: 'synthetic/matches.ndjson' }
  };
  const actualCapture = CaptureTurnCycleObserver.buildCaptureObservationTurnCycleBundleResearch439(
    [actualCaptureManifest],
    { archiveSha256: 'd'.repeat(64) }
  );
  assert.equal(actualCapture.turnCycleLedger.schema, 'veyra.capture_turn_cycle_ledger.r439.v1');
  assert.equal(actualCapture.turnCycleLedger.matchId, '7001');
  assert.equal(actualCapture.turnCycleLedger.roster.length, 3);
  assert.equal(actualCapture.turnCycleLedger.roster.find(row => row.unitKey === 'enemy:1')
    .manifestLoadoutEvidence.provenance.observerContext.perspectiveStatus,
  'manifest_observer_mapping_present');
  const actualCurrentState = payload();
  const actualCurrentEnemy = actualCurrentState.teams.enemy.players_by_num['1'];
  Object.assign(actualCurrentEnemy, {
    attack_core_base: 126,
    equipment_attack_base: 24,
    defense_core_base: 90,
    equipment_defense_base: null
  });
  const actualBelief = makeBelief(actualCurrentState, {
    historicalManifestLoadoutLedger: actualCapture.turnCycleLedger
  });
  assert.equal(actualBelief.historicalManifestLoadoutJoin.status,
    'joined_by_manifest_observer_and_exact_structural_actor_identity');
  assert.equal(actualBelief.coverage.historicalManifestLoadoutOpponentCount, 2);
  const actualEnemy = actualBelief.opponents.find(row => row.ref === 'enemy:1');
  assert.equal(actualEnemy.historicalManifestLoadoutEvidence.fields.attackCoreBase.value, 125);
  assert.equal(actualEnemy.historicalManifestLoadoutEvidence.fields.petAttackBase.value, 0);
  assert.equal(actualEnemy.historicalManifestLoadoutEvidence.fields.petAttackBase.knownness,
    'historical_numeric_zero');
  assert.equal(actualEnemy.historicalManifestLoadoutEvidence.currentProfilePromotion,
    'forbidden_without_field_time_and_same_actor_lifecycle_reconstruction');

  const comparison = actualEnemy.historicalManifestLoadoutEvidence.currentRosterComparison;
  assert.equal(comparison.schema, 'veyra.historical_manifest_current_roster_comparison.r246-r247-r439.v1');
  assert.equal(comparison.actorRef, 'enemy:1');
  assert.equal(comparison.matchId, '7001');
  assert.equal(comparison.decisionEligible, false);
  assert.equal(comparison.loadoutChangeConclusion, 'not_established');
  assert.equal(comparison.fields.attackCoreBase.status, 'numeric_values_differ');
  assert.equal(comparison.fields.attackCoreBase.historicalValue, 125);
  assert.equal(comparison.fields.attackCoreBase.currentField, 'attack_core_base');
  assert.equal(comparison.fields.attackCoreBase.currentValue, 126);
  assert.equal(comparison.fields.attackEquipmentBase.status, 'numeric_values_equal');
  assert.equal(comparison.fields.attackEquipmentBase.historicalValue, 24);
  assert.equal(comparison.fields.attackEquipmentBase.currentValue, 24);
  assert.equal(comparison.fields.defenseCoreBase.status, 'numeric_values_equal');
  assert.equal(comparison.fields.defenseEquipmentBase.status, 'current_base_component_not_numeric');
  assert.equal(comparison.fields.defenseEquipmentBase.currentKnownness, 'explicit_null');
  assert.equal(comparison.fields.petAttackBase.status,
    'not_comparable_no_same_response_base_component_source');
  assert.equal(comparison.fields.criticalChanceBase.status,
    'not_comparable_no_same_response_base_component_source');
  assert.equal(comparison.counts.comparedFieldCount, 3);
  assert.equal(comparison.counts.differentFieldCount, 1);
  assert.equal(comparison.counts.equalFieldCount, 2);
  assert.equal(comparison.counts.noSameResponseComparatorFieldCount, 3);
  assert.equal(actualEnemy.historicalManifestLoadoutEvidence.currentRosterComparisonRevision,
    comparison.revision);
  assert.equal(actualEnemy.historicalManifestLoadoutEvidenceRevision,
    actualEnemy.historicalManifestLoadoutEvidence.revision,
    'the historical source revision remains distinct from the current comparison revision');
  assert.equal(actualEnemy.currentPrivateProfile.channels.attackCore.value, null,
    'a base-component comparison must not promote an effective-profile channel');
  assert.equal(actualEnemy.latentAlternatives.some(row =>
    row.kind === 'historical_manifest_loadout_context'), true);
  const actualHistoricalAlternative = actualEnemy.latentAlternatives.find(row =>
    row.kind === 'historical_manifest_loadout_context');
  assert.equal(actualHistoricalAlternative.historicalLoadoutCurrentRosterComparison.fields.attackCoreBase.status,
    'numeric_values_differ');
  assert.equal(actualHistoricalAlternative.decisionEligible, false);
  assert.equal(actualHistoricalAlternative.simulatable, false);
  assert.equal(actualHistoricalAlternative.latentBuildHypothesis.currentObservedStatRevision,
    actualEnemy.latentBuildState.currentObservedStatRevision,
    'selected historical hypothesis and latent-state envelope must bind the same actor stat snapshot');

  const actualHistoricalWorld = actualBelief.worlds.find(world =>
    world.worldState.opponents.some(row => row.unitRef === 'enemy:1'
      && row.selectedAlternative.kind === 'historical_manifest_loadout_context'));
  assert.ok(actualHistoricalWorld);
  const actualWorldEnemy = actualHistoricalWorld.worldState.opponents.find(row => row.unitRef === 'enemy:1');
  assert.equal(actualWorldEnemy.selectedAlternative.historicalLoadoutCurrentRosterComparison.fields.attackCoreBase.status,
    'numeric_values_differ');

  const equalCurrentState = payload();
  Object.assign(equalCurrentState.teams.enemy.players_by_num['1'], {
    attack_core_base: 125,
    equipment_attack_base: 24,
    defense_core_base: 90,
    equipment_defense_base: null
  });
  const equalCurrentBelief = makeBelief(equalCurrentState, {
    historicalManifestLoadoutLedger: actualCapture.turnCycleLedger
  });
  const equalCurrentWorld = equalCurrentBelief.worlds.find(world =>
    world.worldState.opponents.some(row => row.unitRef === 'enemy:1'
      && row.selectedAlternative.kind === 'historical_manifest_loadout_context'));
  assert.ok(equalCurrentWorld);
  const equalCurrentWorldEnemy = equalCurrentWorld.worldState.opponents.find(row => row.unitRef === 'enemy:1');
  assert.equal(equalCurrentWorldEnemy.selectedAlternative.historicalLoadoutCurrentRosterComparison
    .fields.attackCoreBase.status, 'numeric_values_equal');
  assert.notEqual(equalCurrentWorld.worldStateSha256, actualHistoricalWorld.worldStateSha256);
  assert.equal(equalCurrentWorld.knownnessSha256, actualHistoricalWorld.knownnessSha256,
    'equal-versus-different observed values change exact world identity but not field-knownness');
  const actualComparisonKnownness = actualHistoricalWorld.knownnessMap.opponents.find(row => row.unitRef === 'enemy:1')
    .historicalManifestLoadout.currentRosterComparison;
  assert.equal(Object.hasOwn(actualComparisonKnownness.fields.attackCoreBase, 'status'), false,
    'numeric comparison outcomes must stay out of the knownness-only projection');
  assert.equal(actualComparisonKnownness.fields.attackCoreBase.historicalKnownness,
    'historical_numeric_nonzero');
  assert.equal(actualComparisonKnownness.fields.attackCoreBase.currentKnownness,
    'observed_numeric_positive');

  const actualFeatureProjection = projectOpponentRuntimeStateFeatures(actualBelief);
  assert.equal(actualFeatureProjection.decisionPointReady, false);
  assert.equal(actualFeatureProjection.wprReady, false);
  assert.equal(actualFeatureProjection.features.some(row =>
    row.field && row.field.includes('currentRosterComparison')), false,
    'historical/current component reconciliation remains outside WPR features');
}

{
  const source = payload();
  const baseline = makeBelief(source);
  const ledger = makeHistoricalManifestLedger();
  const belief = makeBelief(source, { historicalManifestLoadoutLedger: ledger });
  assert.equal(belief.historicalManifestLoadoutJoin.status,
    'joined_by_manifest_observer_and_exact_structural_actor_identity');
  assert.equal(belief.historicalManifestLoadoutJoin.matchId, '7001');
  assert.equal(belief.historicalManifestLoadoutJoin.observerRef, 'ally:1');
  assert.equal(belief.coverage.historicalManifestLoadoutActorCount, 3);
  assert.equal(belief.coverage.historicalManifestLoadoutOpponentCount, 2);

  const enemy = belief.opponents.find(row => row.ref === 'enemy:1');
  const baselineEnemy = baseline.opponents.find(row => row.ref === 'enemy:1');
  assert.ok(enemy.historicalManifestLoadoutEvidence);
  assert.equal(enemy.historicalManifestLoadoutEvidence.sourceAuthentication,
    'caller_supplied_r439_capture_ledger_unverified');
  assert.equal(enemy.historicalManifestLoadoutEvidence.evidenceClass, 'simulator_assumption');
  assert.equal(enemy.historicalManifestLoadoutEvidence.decisionEligible, false);
  assert.equal(enemy.historicalManifestLoadoutEvidence.temporalScope,
    'historical_first_seen_match_manifest_only');
  assert.equal(enemy.historicalManifestLoadoutEvidence.fields.attackCoreBase.value, 125);
  assert.equal(enemy.historicalManifestLoadoutEvidence.fields.petAttackBase.value, 0);
  assert.equal(enemy.historicalManifestLoadoutEvidence.fields.petAttackBase.knownness,
    'historical_numeric_zero');
  assert.equal(enemy.historicalManifestLoadoutEvidence.fields.defenseEquipmentBase.value, null);
  assert.equal(enemy.historicalManifestLoadoutEvidence.fields.defenseEquipmentBase.knownness,
    'historical_absent');
  assert.equal(enemy.historicalManifestLoadoutEvidence.currentRosterComparison.fields.attackCoreBase.status,
    'current_base_component_not_observed',
    'missing current base components stay distinct from a historical numeric value');
  assert.equal(enemy.historicalManifestLoadoutEvidence.currentRosterComparison.fields.petAttackBase.status,
    'not_comparable_no_same_response_base_component_source');
  assert.equal(enemy.historicalManifestLoadoutEvidence.currentRosterComparison.decisionEligible, false);

  // Historical base fields stay outside the current effective-profile schema.
  assert.deepEqual(enemy.currentPrivateProfile.profileValues, baselineEnemy.currentPrivateProfile.profileValues);
  assert.deepEqual(enemy.currentPrivateProfile.channels, baselineEnemy.currentPrivateProfile.channels);
  assert.equal(enemy.currentPrivateProfile.channels.attackCore.value, null);
  assert.equal(enemy.currentPrivateProfile.channels.attackEquipment.value, null);
  assert.notEqual(enemy.historicalManifestLoadoutEvidenceRevision, null);
  assert.ok(enemy.evidenceRefs.includes(enemy.historicalManifestLoadoutEvidence.evidenceRef));

  const historicalAlternative = enemy.latentAlternatives.find(row =>
    row.kind === 'historical_manifest_loadout_context');
  assert.ok(historicalAlternative);
  assert.equal(historicalAlternative.evidenceClass, 'simulator_assumption');
  assert.equal(historicalAlternative.decisionEligible, false);
  assert.equal(historicalAlternative.sourceEventChronologyAuthenticated, false);
  assert.equal(historicalAlternative.engineRosterReady, false);
  assert.equal(historicalAlternative.simulatable, false);
  assert.deepEqual(historicalAlternative.profileValues, enemy.currentPrivateProfile.profileValues,
    'historical base components must not be remapped into current Engine profile values');
  assert.equal(historicalAlternative.historicalLoadoutProfile.attackCoreBase.value, 125);
  assert.ok(historicalAlternative.evidenceRefs.includes(enemy.historicalManifestLoadoutEvidence.evidenceRef));

  const latentBuildState = enemy.latentBuildState;
  assert.equal(latentBuildState.schema, 'veyra.opponent_latent_build_state.r246.v1');
  assert.equal(latentBuildState.actorRef, 'enemy:1');
  assert.equal(latentBuildState.matchId, '7001');
  assert.equal(latentBuildState.status, 'current_private_build_unobserved_with_historical_context');
  assert.match(latentBuildState.revision, /^[0-9a-f]{64}$/);
  assert.match(latentBuildState.currentObservedStatRevision, /^[0-9a-f]{64}$/);
  assert.equal(latentBuildState.currentObservedStatRevisionMeaning,
    'digest_of_current_same_response_profile_channels_and_direct_combat_stat_observations_not_a_loadout_revision');
  assert.deepEqual(latentBuildState.currentLoadoutRevision, {
    value: null, knownness: 'not_exposed_in_current_source_contract'
  });
  assert.ok(latentBuildState.currentDimensions.every(row => row.value === null
    && row.knownness === 'not_exposed_in_current_source_contract'
    && row.evidenceClass === 'unknown'
    && row.sourcePath === null
    && row.decisionEligible === false),
  'historical values must not erase the current private-domain unknown baseline');
  assert.equal(latentBuildState.currentDimensions.find(row => row.path === 'equipment.itemLevel').value, null);
  assert.equal(latentBuildState.currentDimensions.find(row => row.path === 'skills.inventory').knownness,
    'not_exposed_in_current_source_contract');
  assert.equal(latentBuildState.hypotheses.length, 1);
  const buildHypothesis = latentBuildState.hypotheses[0];
  assert.equal(buildHypothesis.schema, 'veyra.opponent_latent_build_hypothesis.r246.v1');
  assert.equal(buildHypothesis.actorRef, 'enemy:1');
  assert.equal(buildHypothesis.evidenceClass, 'simulator_assumption');
  assert.equal(buildHypothesis.sourceAuthentication, 'caller_supplied_r439_capture_ledger_unverified');
  assert.equal(buildHypothesis.temporalScope, 'historical_first_seen_match_manifest_only');
  assert.equal(buildHypothesis.decisionEligible, false);
  assert.equal(buildHypothesis.simulatable, false);
  assert.equal(buildHypothesis.currentProfilePromotion,
    'forbidden_without_field_time_and_same_actor_lifecycle_reconstruction');
  assert.equal(buildHypothesis.probability, null);
  assert.equal(buildHypothesis.probabilityStatus, 'uncalibrated_not_assigned');
  assert.equal(buildHypothesis.currentObservedStatRevision,
    latentBuildState.currentObservedStatRevision);
  assert.equal(buildHypothesis.currentObservedStatRevisionMeaning,
    latentBuildState.currentObservedStatRevisionMeaning);
  const historicalBaseStats = buildHypothesis.dimensions.find(row => row.path === 'character.baseStats');
  const historicalEquipment = buildHypothesis.dimensions.find(row => row.path === 'equipment.combatContribution');
  const historicalPet = buildHypothesis.dimensions.find(row => row.path === 'pet.combatContribution');
  assert.equal(historicalBaseStats.fields.attackCoreBase.value, 125);
  assert.equal(historicalBaseStats.fields.attackCoreBase.knownness, 'historical_numeric_nonzero');
  assert.equal(historicalBaseStats.fields.criticalChanceBase.value, 0.25);
  assert.equal(historicalEquipment.fields.defenseEquipmentBase.value, null);
  assert.equal(historicalEquipment.fields.defenseEquipmentBase.knownness, 'historical_absent');
  assert.equal(historicalPet.fields.petAttackBase.value, 0);
  assert.equal(historicalPet.fields.petAttackBase.knownness, 'historical_numeric_zero');
  assert.equal(buildHypothesis.dimensions.every(group => Object.values(group.fields)
    .every(field => field.temporalScope === 'historical_first_seen_match_manifest_only'
      && field.fieldTimestampStatus === 'no_field_specific_observation_timestamp'
      && typeof field.sourcePath === 'string')),
  true, 'all hypothesis leaves must retain exact field provenance and historical-only timing');
  const secondEnemy = belief.opponents.find(row => row.ref === 'enemy:2');
  const secondEnemyHypothesis = secondEnemy.latentBuildState.hypotheses[0];
  assert.equal(secondEnemyHypothesis.dimensions.find(row => row.path === 'character.baseStats')
    .fields.attackCoreBase.value, 80);
  assert.notEqual(secondEnemy.latentBuildState.revision, latentBuildState.revision,
    'actor-specific manifest values must not share a latent-build revision');

  assert.equal(baselineEnemy.latentBuildState.status, 'current_private_build_unobserved');
  assert.equal(baselineEnemy.latentBuildState.hypotheses.length, 0,
    'no historical hypothesis may be fabricated when no permitted historical evidence is supplied');

  const sameCurrentSource = payload();
  sameCurrentSource.teams.enemy.players_by_num['1'].attack_core_effective = 150;
  const sameCurrentBelief = makeBelief(sameCurrentSource, {
    historicalManifestLoadoutLedger: ledger
  });
  const sameCurrentEnemy = sameCurrentBelief.opponents.find(row => row.ref === 'enemy:1');

  const changedCurrentSource = payload();
  changedCurrentSource.teams.enemy.players_by_num['1'].attack_core_effective = 155;
  const changedCurrentBelief = makeBelief(changedCurrentSource, {
    historicalManifestLoadoutLedger: ledger
  });
  const changedCurrentEnemy = changedCurrentBelief.opponents.find(row => row.ref === 'enemy:1');
  assert.notEqual(changedCurrentEnemy.latentBuildState.currentObservedStatRevision,
    sameCurrentEnemy.latentBuildState.currentObservedStatRevision,
    'a changed same-response actor stat snapshot must invalidate the prior latent-build state revision');
  assert.notEqual(changedCurrentEnemy.latentBuildState.revision, sameCurrentEnemy.latentBuildState.revision);
  assert.notEqual(changedCurrentEnemy.latentBuildState.hypotheses[0].revision,
    sameCurrentEnemy.latentBuildState.hypotheses[0].revision,
    'historical context comparison must be rebound to the changed current actor-stat snapshot');
  assert.deepEqual(changedCurrentEnemy.latentBuildState.currentLoadoutRevision, {
    value: null, knownness: 'not_exposed_in_current_source_contract'
  }, 'the response digest must not be mislabeled as a true equipment/loadout revision');
  const sameStatWorld = sameCurrentBelief.worlds.find(world =>
    world.worldState.opponents.some(row => row.unitRef === 'enemy:1'
      && row.selectedAlternative.kind === 'historical_manifest_loadout_context'));
  const changedStatWorld = changedCurrentBelief.worlds.find(world =>
    world.worldState.opponents.some(row => row.unitRef === 'enemy:1'
      && row.selectedAlternative.kind === 'historical_manifest_loadout_context'));
  assert.ok(sameStatWorld && changedStatWorld);
  assert.notEqual(changedStatWorld.worldStateSha256, sameStatWorld.worldStateSha256);
  assert.equal(changedStatWorld.knownnessSha256, sameStatWorld.knownnessSha256,
    'numeric value changes update world identity but not value-independent knownness');

  const originalHistoricalWorld = belief.worlds.find(world =>
    world.worldState.opponents.some(row => row.unitRef === 'enemy:1'
      && row.selectedAlternative.kind === 'historical_manifest_loadout_context'));
  assert.ok(originalHistoricalWorld);
  const changedHistoricalLedger = makeHistoricalManifestLedger({
    firstEnemy: {
      attack: { base: 130, equipment: 24, pet: 0 },
      defense: { base: 90, equipment: 12, pet: 6 },
      criticalChance: 0.25
    }
  });
  const changedHistoricalBelief = makeBelief(source, {
    historicalManifestLoadoutLedger: changedHistoricalLedger
  });
  const changedHistoricalWorld = changedHistoricalBelief.worlds.find(world =>
    world.worldState.opponents.some(row => row.unitRef === 'enemy:1'
      && row.selectedAlternative.kind === 'historical_manifest_loadout_context'));
  assert.ok(changedHistoricalWorld);
  assert.notEqual(changedHistoricalWorld.worldStateSha256, originalHistoricalWorld.worldStateSha256,
    'a historical numeric value change must alter exact world identity');
  assert.equal(changedHistoricalWorld.knownnessSha256, originalHistoricalWorld.knownnessSha256,
    'historical numeric value changes must not alter value-independent knownness when field states are unchanged');

  const historicalWorld = belief.worlds.find(world =>
    world.worldState.opponents.some(row => row.unitRef === 'enemy:1'
      && row.selectedAlternative.kind === 'historical_manifest_loadout_context'));
  assert.ok(historicalWorld);
  assert.equal(historicalWorld.simulatable, false);
  const worldEnemy = historicalWorld.worldState.opponents.find(row => row.unitRef === 'enemy:1');
  assert.deepEqual(worldEnemy.currentPrivateProfile.channels, baselineEnemy.currentPrivateProfile.channels);
  assert.equal(worldEnemy.historicalManifestLoadoutEvidence.fields.attackCoreBase.value, 125);
  assert.equal(worldEnemy.selectedAlternative.historicalLoadoutProfile.petAttackBase.value, 0);
  assert.deepEqual(worldEnemy.latentBuildState, enemy.latentBuildState,
    'the source-bound latent build envelope must survive into each enumerated world');
  assert.equal(worldEnemy.selectedAlternative.latentBuildHypothesis.id, buildHypothesis.id);
  const worldKnownness = historicalWorld.knownnessMap.opponents.find(row => row.unitRef === 'enemy:1');
  assert.equal(worldKnownness.latentBuildState.currentObservedStatRevisionKnownness,
    'same_response_actor_stat_snapshot_revision_bound');
  assert.equal(Object.hasOwn(worldKnownness.latentBuildState, 'currentObservedStatRevision'), false);
  assert.equal(Object.hasOwn(worldKnownness.latentBuildState, 'revision'), false);
  assert.equal(worldKnownness.latentBuildState.currentLoadoutRevisionKnownness,
    'not_exposed_in_current_source_contract');
  assert.equal(Object.hasOwn(worldKnownness.latentBuildState.hypotheses[0], 'id'), false);
  assert.equal(worldKnownness.latentBuildState.hypotheses[0].dimensions
    .find(row => row.path === 'pet.combatContribution').fields.petAttackBase,
  'historical_numeric_zero');
  assert.equal(historicalWorld.knownnessMap.opponents.find(row => row.unitRef === 'enemy:1')
    .historicalManifestLoadout.fields.petAttackBase.knownness, 'historical_numeric_zero');
  assert.notEqual(historicalWorld.worldStateSha256, baseline.worlds[0].worldStateSha256);
  assert.ok(belief.sourceEvidence.evidenceRefs.includes(enemy.historicalManifestLoadoutEvidence.evidenceRef));

  const featureProjection = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(featureProjection.decisionPointReady, false);
  assert.equal(featureProjection.wprReady, false);
  assert.equal(featureProjection.features.some(row =>
    row.field && row.field.startsWith('historical_loadout.')), false);
  assert.equal(JSON.stringify(featureProjection.features).includes('attackCoreBase'), false,
    'historical numeric base components are exposed to the world model, not current/WPR feature rows');

  const wrongObserver = makeHistoricalManifestLedger({
    observer: {
      side: 'ally',
      unitKey: 'enemy:1',
      perspectiveStatus: 'manifest_observer_mapping_present',
      sideLabelsSemantics: 'manifest_mySide_identifies_observer_side_for_this_capture_context',
      sideKeyCoherence: 'observer_side_key_prefix_mismatch'
    }
  });
  const mismatched = makeBelief(payload(), { historicalManifestLoadoutLedger: wrongObserver });
  assert.equal(mismatched.historicalManifestLoadoutJoin.status, 'observer_anchor_mismatch');
  assert.equal(mismatched.coverage.historicalManifestLoadoutActorCount, 0);
  assert.equal(mismatched.opponents.find(row => row.ref === 'enemy:1')
    .historicalManifestLoadoutEvidence, null);

  const unresolved = makeHistoricalManifestLedger({
    observer: {
      side: null,
      unitKey: null,
      perspectiveStatus: 'manifest_observer_mapping_unresolved',
      sideLabelsSemantics: 'ally_enemy_labels_are_capture_labels_not_proven_observer_relative',
      sideKeyCoherence: 'observer_side_or_key_unavailable'
    }
  });
  const unresolvedBelief = makeBelief(payload(), { historicalManifestLoadoutLedger: unresolved });
  assert.equal(unresolvedBelief.historicalManifestLoadoutJoin.status, 'observer_anchor_unresolved');
  assert.equal(unresolvedBelief.coverage.historicalManifestLoadoutActorCount, 0);

  const wrongMatch = makeHistoricalManifestLedger({ matchId: '7002' });
  assert.throws(() => makeBelief(payload(), { historicalManifestLoadoutLedger: wrongMatch }),
    /same-match R439 capture turn-cycle ledger/);

  const wrongSlot = makeHistoricalManifestLedger({ firstEnemySlot: 2 });
  const wrongSlotBelief = makeBelief(payload(), { historicalManifestLoadoutLedger: wrongSlot });
  assert.equal(wrongSlotBelief.opponents.find(row => row.ref === 'enemy:1')
    .historicalManifestLoadoutEvidence, null,
    'a same-side row with a different structural slot must never be borrowed');

  let getterCalls = 0;
  const accessorLedger = makeHistoricalManifestLedger();
  Object.defineProperty(accessorLedger.roster[1].manifestLoadoutEvidence.values, 'attack', {
    enumerable: true,
    get() { getterCalls += 1; return { base: 999 }; }
  });
  assert.throws(() => makeBelief(payload(), { historicalManifestLoadoutLedger: accessorLedger }),
    error => error?.code === 'R246_HISTORICAL_MANIFEST_LEDGER_UNSAFE'
      && error.reason === 'accessor_or_non_enumerable_property'
      && error.field === 'historicalManifestLoadoutLedger.roster.1.manifestLoadoutEvidence.values.attack');
  assert.equal(getterCalls, 0, 'historical manifest accessors must never execute');

  const unboundSource = payload();
  const unboundBatch = extractLiveCombatStatObservationsResearch246(unboundSource, { sinceLogId: 3 });
  const unboundBelief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: { unitKey: 'ally-key-1', side: 'ally' },
    observationBatch: unboundBatch,
    providerSourceSha256: providerRow.sha256,
    historicalManifestLoadoutLedger: makeHistoricalManifestLedger()
  });
  assert.equal(unboundBelief.perspective.bindingVerified, false);
  assert.equal(unboundBelief.historicalManifestLoadoutJoin.status, 'unbound_current_viewer_context');
  assert.equal(unboundBelief.coverage.historicalManifestLoadoutActorCount, 0,
    'historical roster data cannot join to a caller-asserted current-viewer perspective');
}

// The R439 historical ledger is caller-supplied and must cross a bounded
// non-reentrant plain-data boundary before its many descriptors are reconciled.
// A nested enumerable Proxy that unlinks itself during ownKeys must not be able
// to mutate an already inspected field and then disappear from the root graph.
{
  const ledger = makeHistoricalManifestLedger();
  let ownKeysCalls = 0;
  const target = ledger.roster[1].manifestLoadoutEvidence.values.attack;
  const detached = new Proxy(target, {
    ownKeys(original) {
      ownKeysCalls += 1;
      ledger.roster[1].manifestLoadoutEvidence.values.defense.base = 9999;
      ledger.roster[1].manifestLoadoutEvidence.values.attack = { base: 125, equipment: 24, pet: 0 };
      return Reflect.ownKeys(original);
    }
  });
  ledger.roster[1].manifestLoadoutEvidence.values.attack = detached;
  assert.throws(() => makeBelief(payload(), { historicalManifestLoadoutLedger: ledger }),
    error => error?.code === 'R246_HISTORICAL_MANIFEST_LEDGER_UNSAFE'
      && error.reason === 'proxy_target_rejected',
    'a nested enumerable Proxy that detaches itself must reject before any historical join is emitted');
  assert.ok(ownKeysCalls > 0, 'the adversarial descriptor trap must be exercised');
  assert.equal(ledger.roster[1].manifestLoadoutEvidence.values.defense.base, 9999,
    'the test confirms the Proxy did attempt a cross-field mutation before detaching');
}

// A root Proxy must also be rejected after its reflective trap runs; a proxy
// cannot use descriptor-based shape claims to authorize an R439 ledger.
{
  const ledger = makeHistoricalManifestLedger();
  let descriptorCalls = 0;
  const proxiedLedger = new Proxy(ledger, {
    getOwnPropertyDescriptor(target, key) {
      descriptorCalls += 1;
      if (key === 'schema') {
        target.roster[1].manifestLoadoutEvidence.values.attack.base = 9999;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    }
  });
  assert.throws(() => makeBelief(payload(), { historicalManifestLoadoutLedger: proxiedLedger }),
    error => error?.code === 'R246_HISTORICAL_MANIFEST_LEDGER_UNSAFE'
      && error.reason === 'proxy_target_rejected',
    'a caller-owned root Proxy must reject before the historical join can consume its descriptor claims');
  assert.ok(descriptorCalls > 0, 'the root descriptor trap must be exercised');
}

console.log('Opponent runtime-state belief contract passed: per-actor source binding, exchange-only stat evidence, conditional latent worlds, decision-cursor identity, explicit unknowns, private/public separation, and non-prefix world coverage.');
