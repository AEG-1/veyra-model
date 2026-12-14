'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { extractLiveCombatStatObservationsResearch246 } =
  require('../runtime/adapters/live_combat_stat_observation.js');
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

function payload({ changed = false } = {}) {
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
    ok: true, season_match: { id: 7001 }, match: { turn_no: 7, ended: false }, last_log_id: 5,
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

function makePriorEventBindings() {
  const make = (logId, actorUnitKey, actorSide, targetUnitKey, targetSide, eventCursor) => {
    const binding = {
      source: 'r541_validated_event_cursor_binding',
      matchId: '7001',
      logId,
      actorUnitKey,
      actorSide,
      targetUnitKey,
      targetSide,
      ...eventCursor,
      evidenceRef: 'live-response:7001:log:' + logId
    };
    const evidenceCore = {
      source: binding.source,
      matchId: binding.matchId,
      logId: binding.logId,
      actorUnitKey: binding.actorUnitKey,
      actorSide: binding.actorSide,
      targetUnitKey: binding.targetUnitKey,
      targetSide: binding.targetSide,
      eventCursor: {
        turnNo: binding.turnNo,
        actionIndex: binding.actionIndex,
        eventOrder: binding.eventOrder
      }
    };
    binding.evidenceSha256 = require('../src/strategy/opponent_runtime_state_belief.js')
      .hashOpponentRuntimeStateValue(evidenceCore);
    return binding;
  };
  return [
    make(4, 'ally-key-1', 'ally', 'enemy-key-1', 'enemy',
      { turnNo: 7, actionIndex: 1, eventOrder: 5 }),
    make(5, 'enemy-key-2', 'enemy', 'ally-key-1', 'ally',
      { turnNo: 6, actionIndex: 4, eventOrder: 7 })
  ];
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
  return buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: {
      unitKey: 'ally-key-1', side: 'ally',
      currentViewerTurnVerified: true, source: 'r244_same_response_turn_binding',
      skillInventoryObservation: makeActorSkillInventory()
    },
    observationBatch: batch,
    eventCursorBindings: makePriorEventBindings(),
    providerSourceSha256: providerRow.sha256,
    ...options
  });
}

{
  const source = payload();
  const before = structuredClone(source);
  const batch = extractLiveCombatStatObservationsResearch246(source, { sinceLogId: 3 });
  const belief = makeBelief(source);
  assert.equal(belief.schema, BELIEF_SCHEMA);
  assert.equal(belief.provider.id, 'veyra.opponent_runtime_state_belief');
  assert.equal(belief.provider.version, '1.2.0');
  assert.equal(belief.provider.sourceSha256, providerRow.sha256);
  assert.match(belief.provider.configSha256, /^[0-9a-f]{64}$/);
  assert.equal(belief.matchId, '7001');
  assert.deepEqual(belief.decisionCursor, { turnNo: 7, actionIndex: 2, eventOrder: 8 });
  assert.match(belief.decisionCursorSha256, /^[0-9a-f]{64}$/);
  assert.equal(belief.perspective.actorRef, 'ally:1');
  assert.equal(belief.coverage.opponentCount, 2);
  assert.equal(belief.coverage.responseBatchContiguous, true);
  assert.equal(belief.coverage.observedExchangeCount, 4);
  assert.equal(belief.coverage.decisionEligibleExchangeCount, 4);
  assert.equal(belief.coverage.currentPrivateProfilesEstablished, 0);
  assert.equal(belief.controlledActor.actorRole, 'controlled_actor');
  assert.equal(belief.controlledActor.ref, 'ally:1');
  assert.equal(belief.controlledActor.decisionTimeExchangeObservations.length, 2);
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
    && world.provider.sourceSha256 === providerRow.sha256
    && world.sourceEvidenceSha256 === belief.sourceEvidence.sha256
    && world.controlledActorProfile.unitRef === belief.controlledActor.ref
    && world.controlledActorSkillInventory.inventoryRevision === belief.controlledActor.actorSkillInventory.inventoryRevision
    && world.controlledActorSkillInventory.skills.length === 2
    && world.actorProfiles[belief.controlledActor.ref]
    && JSON.stringify(world.controlledActorProfile.missingEngineFields)
      === JSON.stringify(ENGINE_PROFILE_FIELDS)),
  'each world must bind provider, current actor, source evidence and exclusive decision cursor');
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
  assert.equal(e1.exchangeObservations[0].decisionEligibility.eligibleAtDecision, true);
  assert.equal(e1.exchangeObservations[0].decisionEligibility.reason,
    'validated_prior_to_exclusive_decision_cursor');
  assert.equal(e1.currentPrivateProfile.channels.attackCore.knownness, 'not_observed_as_current_profile');
  assert.equal(e1.currentPrivateProfile.loadoutRevision.knownness, 'not_exposed_in_current_source_contract');
  assert.ok(e1.unobservedPrivateDimensions.some(row => row.path === 'equipment.itemLevel'
    && row.knownness === 'not_exposed_in_current_source_contract'));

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

  assert.deepEqual(e1.latentAlternatives.map(row => row.kind),
    ['unknown_current_profile', 'conditional_latest_exchange_profile']);
  const carry = e1.latentAlternatives[1];
  assert.equal(carry.evidenceClass, 'simulator_assumption');
  assert.equal(carry.profileValues.attackEquipment, 22);
  assert.equal(carry.simulatable, false);
  assert.ok(carry.missingEngineFields.includes('petAttackContribution'));
  assert.equal(carry.probability, null);
  assert.equal(carry.probabilityStatus, 'uncalibrated_not_assigned');

  const features = projectOpponentRuntimeStateFeatures(belief);
  assert.equal(features.schema, 'veyra.opponent_runtime_state_features.v1.2.0');
  assert.equal(features.provider.sourceSha256, providerRow.sha256);
  assert.deepEqual(features.decisionCursor, belief.decisionCursor);
  assert.ok(features.features.some(row => row.actorRef === 'ally:1'
    && row.field === 'actor_skill.0.tokenCost'
    && row.value === 0 && row.knownness === 'observed_numeric_zero'));
  assert.ok(features.features.some(row => row.actorRef === 'enemy:1'
    && row.field === 'private_skill_inventory.status'
    && row.knownness === 'not_observed_private_opponent_inventory'));
  assert.ok(features.features.some(row => row.actorRef === 'enemy:1'
    && row.field === 'exchange.attackEquipment' && row.value === 22
    && row.temporalScope === 'this_exchange_only'));
  assert.ok(features.features.some(row => row.actorRef === 'ally:1'
    && row.actorRole === 'controlled_actor' && row.field === 'exchange.attackEquipment'
    && row.value === 30 && row.eventCursor.actionIndex === 1));
  assert.ok(features.features.some(row => row.actorRef === 'enemy:1'
    && row.field === 'exchange_resolution.skillMultiplier' && row.value === 1.25));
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
  assert.notEqual(before.latentAlternatives[1].profileValues.attackEquipment,
    after.latentAlternatives[1].profileValues.attackEquipment);
  assert.notEqual(before.latentAlternatives[1].profileValues.petAttackRaw,
    after.latentAlternatives[1].profileValues.petAttackRaw);
  assert.equal(after.currentPrivateProfile.loadoutRevision.knownness,
    'not_exposed_in_current_source_contract',
    'an exchange-evidence revision must not be renamed into a verified loadout revision');
}

{
  const batch = extractLiveCombatStatObservationsResearch246(payload(), { sinceLogId: 3 });
  const base = {
    matchId: 7001,
    currentViewerBinding: {
      unitKey: 'ally-key-1', side: 'ally',
      currentViewerTurnVerified: true, source: 'r244_same_response_turn_binding'
    },
    observationBatch: batch,
    eventCursorBindings: makePriorEventBindings(),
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
  }), /R244 same-response turn-owner binding/);

  const bounded = buildOpponentRuntimeStateBelief({
    ...base, decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 }, maxWorlds: 2
  });
  assert.equal(bounded.worldCoverage.status, 'incomplete_product_not_enumerated');
  assert.equal(bounded.worldCoverage.generatedCount, 0,
    'over-budget world products must not expose an order-biased prefix');
  assert.equal(bounded.worldCoverage.theoreticalCount, 4);
  assert.equal(bounded.worldCoverage.omittedCount, 4);
}

{
  const batch = extractLiveCombatStatObservationsResearch246(payload(), { sinceLogId: 2 });
  const belief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: {
      unitKey: 'ally-key-1', side: 'ally',
      currentViewerTurnVerified: true, source: 'r244_same_response_turn_binding'
    },
    observationBatch: batch,
    eventCursorBindings: makePriorEventBindings(),
    providerSourceSha256: providerRow.sha256
  });
  assert.equal(belief.coverage.responseBatchContiguous, false);
  assert.equal(belief.coverage.responseBatchStatus, 'response_batch_has_cursor_gaps');
  const carry = belief.opponents.find(unit => unit.ref === 'enemy:1')
    .latentAlternatives.find(row => row.kind === 'conditional_latest_exchange_profile');
  assert.equal(carry.responseBatchContiguous, false);
  assert.equal(carry.simulatable, false);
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
    currentViewerBinding: {
      unitKey: 'ally-key-1', side: 'ally',
      currentViewerTurnVerified: true, source: 'r244_same_response_turn_binding'
    },
    observationBatch: batch,
    eventCursorBindings: makePriorEventBindings(),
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
  assert.equal(enemyOne.latentAlternatives[0].simulatable, true,
    'the current same-response profile may be simulated without inventing missing channels');
}

{
  const batch = extractLiveCombatStatObservationsResearch246(payload(), { sinceLogId: 3 });
  const emptySkillBelief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: {
      unitKey: 'ally-key-1', side: 'ally',
      currentViewerTurnVerified: true, source: 'r244_same_response_turn_binding',
      skillInventoryObservation: { ...makeActorSkillInventory(), skills: [] }
    },
    observationBatch: batch,
    eventCursorBindings: makePriorEventBindings(),
    providerSourceSha256: providerRow.sha256
  });
  assert.equal(emptySkillBelief.controlledActor.actorSkillInventory.status, 'observed_empty');
  const missingSkillBelief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: {
      unitKey: 'ally-key-1', side: 'ally',
      currentViewerTurnVerified: true, source: 'r244_same_response_turn_binding'
    },
    observationBatch: batch,
    eventCursorBindings: makePriorEventBindings(),
    providerSourceSha256: providerRow.sha256
  });
  assert.equal(missingSkillBelief.controlledActor.actorSkillInventory.status,
    'not_supplied_to_belief_provider');
  assert.equal(missingSkillBelief.controlledActor.actorSkillInventory.knownness, 'unknown');
  assert.throws(() => buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: {
      unitKey: 'ally-key-1', side: 'ally',
      currentViewerTurnVerified: true, source: 'r244_same_response_turn_binding',
      skillInventoryObservation: { ...makeActorSkillInventory(), matchId: 7002 }
    },
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  }), /same R244 response, match, turn, log watermark, actor and side/);
}

{
  const batch = extractLiveCombatStatObservationsResearch246(payload(), { sinceLogId: 3 });
  const noBinding = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: 2, eventOrder: 8 },
    currentViewerBinding: {
      unitKey: 'ally-key-1', side: 'ally',
      currentViewerTurnVerified: true, source: 'r244_same_response_turn_binding'
    },
    observationBatch: batch,
    providerSourceSha256: providerRow.sha256
  });
  const enemyOne = noBinding.opponents.find(unit => unit.ref === 'enemy:1');
  assert.equal(enemyOne.exchangeObservations[0].decisionEligibility.eligibleAtDecision, false);
  assert.equal(enemyOne.exchangeObservations[0].decisionEligibility.reason,
    'no_validated_event_cursor_binding');
  assert.equal(enemyOne.decisionTimeExchangeObservations.length, 0);
  assert.equal(noBinding.coverage.decisionEligibleExchangeCount, 0);
  const noLeakFeatures = projectOpponentRuntimeStateFeatures(noBinding);
  assert.equal(noLeakFeatures.features.some(row => row.actorRef === 'enemy:1'
    && row.field === 'exchange.attackEquipment'), false,
  'unbound post-action formula evidence must not enter decision-time features');
}

{
  const batch = extractLiveCombatStatObservationsResearch246(payload(), { sinceLogId: 3 });
  const malformed = structuredClone(batch);
  malformed.attackObservations[0].targetCombatStats.defense.pet.contribution = '0';
  const belief = buildOpponentRuntimeStateBelief({
    matchId: 7001,
    decisionCursor: { turnNo: 7, actionIndex: null, eventOrder: 8 },
    currentViewerBinding: {
      unitKey: 'ally-key-1', side: 'ally',
      currentViewerTurnVerified: true, source: 'r244_same_response_turn_binding'
    },
    observationBatch: malformed,
    providerSourceSha256: providerRow.sha256
  });
  const enemyOne = belief.opponents.find(unit => unit.ref === 'enemy:1');
  assert.equal(enemyOne.exchangeObservations[0].channels.petDefenseContribution.knownness,
    'malformed_numeric_string_or_text');
  assert.equal(enemyOne.exchangeObservations[0].channels.petDefenseContribution.value, null);
}

assert.equal(StrategicObservation.buildOpponentRuntimeStateBelief, buildOpponentRuntimeStateBelief);
assert.equal(StrategicObservation.projectOpponentRuntimeStateFeatures, projectOpponentRuntimeStateFeatures);

console.log('Opponent runtime-state belief contract passed: per-actor source binding, exchange-only stat evidence, conditional latent worlds, decision-cursor identity, explicit unknowns, private/public separation, and non-prefix world coverage.');
