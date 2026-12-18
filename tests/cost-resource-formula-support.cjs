'use strict';

require('../scripts/test-support/register-source-loader.cjs');

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const R246 = require('../runtime/adapters/live_combat_stat_observation.js');
const skillBook = require('../data/skill_book.json');
const skillCostReference = require('../data/skill_cost_reference_2026-11-06.json');

const HISTORICAL_COST_RESOURCE_FIELDS = [
  'skill_cost_base',
  'skill_cost_effective',
  'skill_cost_multiplier',
  'skill_cost_scaled',
  'resource',
  'consumed_before_gain',
  'before',
  'after',
  'max',
  'free_token_chance',
  'cooldown_own_turns',
  'solo_rate_multiplier'
];

function makePayload(formula, kind = 'attack') {
  return {
    ok: true,
    season_match: { id: 90210 },
    match: { turn_no: 17, ended: false },
    last_log_id: 1,
    new_logs: [{
      id: 1,
      datetime: 'synthetic-clock-unverified',
      details: {
        kind,
        formula,
        actor: { key: 'synthetic-actor', side: 'ally', name: 'actor' },
        target: { key: 'synthetic-target', side: 'enemy', name: 'target' },
        skill: { name: 'Synthetic cost/resource probe' }
      }
    }],
    teams: {
      ally: { players_by_num: { '1': { key: 'synthetic-actor' } } },
      enemy: { players_by_num: { '1': { key: 'synthetic-target' } } }
    }
  };
}

function makeActor({
  id = 'token-probe-actor',
  tokens = 40,
  tokensMax = 100,
  hp = 100,
  resource = 0,
  resourceMax = 100
} = {}) {
  return {
    id,
    side: 'ally',
    class: 'Warrior',
    hp,
    maxHP: 100,
    alive: hp > 0,
    shield: 0,
    tokens,
    tokensMax,
    resource,
    resourceMax
  };
}

function runTokenAction({
  tokens = 40,
  tokensMax = 100,
  ledgerMax = tokensMax,
  cost = 10,
  gain = 25,
  costPhase = 'before_action',
  killActor = false,
  resourceFormula = null,
  legalityEvidence = null
} = {}) {
  const actor = makeActor({ tokens, tokensMax, resource: resourceFormula ? 100 : 0 });
  const transition = api.nativeTransition.createNativeActionTransition({
    actionResolvers: {
      TokenProbe: ({ state, actor: resolverActor }) => {
        const fields = [];
        if (killActor) {
          resolverActor.hp = 0;
          resolverActor.alive = false;
          fields.push('hp', 'alive');
        }
        return {
          afterState: state,
          mutations: fields.length ? [{ unitId: actor.id, fields }] : [],
          uncertainty: []
        };
      }
    }
  });
  const action = {
    actorId: actor.id,
    skill: { name: 'TokenProbe', kind: 'utility', cost },
    tokenTransition: {
      cost,
      gain,
      max: ledgerMax,
      costPhase,
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    },
    resourceTransition: resourceFormula ? { formula: resourceFormula } : null,
    resourceTransitionDeclared: true,
    ...(legalityEvidence ? { legalityEvidence } : {}),
    turnBonus: 0,
    turnBonusDeclared: true
  };
  const result = transition([actor], action, {
    rng: new api.triggers.RandomStream(73001),
    eventKey: 'cost-resource-contract'
  });
  return result;
}

async function main() {
  // The 12 paths remain raw formula observations. The three generic
  // before/after/max fields are required by the current resource replay helper,
  // but matching path marginals are not treated as a same-row tuple join.
  const formula = {
    skill_cost_base: 8,
    skill_cost_effective: 8,
    skill_cost_multiplier: 1,
    skill_cost_scaled: 8,
    resource: 'synthetic-resource-label',
    consumed_before_gain: 1,
    before: 0,
    after: 25,
    max: 100,
    free_token_chance: 0,
    cooldown_own_turns: 2,
    solo_rate_multiplier: 1
  };
  assert.deepEqual(Object.keys(formula), HISTORICAL_COST_RESOURCE_FIELDS);
  const payload = makePayload(formula);
  const payloadBefore = structuredClone(payload);
  const batch = R246.extractLiveCombatStatObservationsResearch246(payload);
  assert.equal(batch.attackObservations.length, 1);
  const observation = batch.attackObservations[0];
  assert.deepEqual(observation.rawFormula, formula);
  assert.deepEqual(observation.formulaFieldsPresent, HISTORICAL_COST_RESOURCE_FIELDS);
  assert.deepEqual(observation.actorCombatStats, { attack: {}, defense: {} });
  assert.deepEqual(observation.targetCombatStats, { attack: {}, defense: {} });
  assert.deepEqual(observation.exchange, {});
  assert.deepEqual(observation.resolution, {});
  assert.deepEqual(payload, payloadBefore, 'R246 must not mutate the source response');

  // A resource label is a string; the model's current resource meter is a
  // numeric field and its identity is held separately. No coercion is valid.
  assert.equal(typeof observation.rawFormula.resource, 'string');
  assert.equal(typeof observation.rawFormula.consumed_before_gain, 'number');
  assert.equal(observation.rawFormula.free_token_chance, 0);
  assert.equal(typeof observation.rawFormula.cooldown_own_turns, 'number');
  assert.equal(typeof observation.rawFormula.solo_rate_multiplier, 'number');

  const partialFormula = {
    resource: null,
    consumed_before_gain: 0,
    before: 0,
    free_token_chance: 0
  };
  const partial = R246.extractLiveCombatStatObservationsResearch246(
    makePayload(partialFormula)
  ).attackObservations[0];
  assert.deepEqual(partial.rawFormula, partialFormula);
  assert.deepEqual(partial.formulaFieldsPresent, Object.keys(partialFormula));
  assert.equal(Object.prototype.hasOwnProperty.call(partial.rawFormula, 'skill_cost_base'), false);
  assert.equal(partial.rawFormula.resource, null);
  assert.equal(partial.rawFormula.consumed_before_gain, 0);

  const nonAttack = R246.extractLiveCombatStatObservationsResearch246(
    makePayload(formula, 'status')
  );
  assert.equal(nonAttack.attackObservations.length, 0);
  assert.equal(nonAttack.logRows.length, 1);
  assert.equal(nonAttack.logRows[0].hasFormula, true);
  assert.deepEqual(nonAttack.logRows[0].rawDetailsSnapshot.formula, formula);

  // The distinct 2026-11-06 reference cohort reconciles all 43 name-matched
  // skill rows with the canonical skill book, but does not bind those data
  // rows to the historical skill_cost_* formula observations above.
  assert.equal(skillCostReference.schema, 'veyra.skill_cost_reference.v1');
  assert.deepEqual(skillCostReference.scope, {
    captureParts: [
      'veyra_pvp_capture.part0018.ndjson',
      'veyra_pvp_capture.part0019.ndjson',
      'veyra_pvp_capture.part0020.ndjson'
    ],
    normalizedEvents: 590876,
    skillCostRows: 132269,
    uniqueMatches: 12145,
    warning: skillCostReference.scope.warning
  });
  const referenceNames = Object.keys(skillCostReference.skills).sort();
  const canonicalNames = Object.keys(skillBook.skills).sort();
  assert.equal(referenceNames.length, 43);
  assert.deepEqual(referenceNames, canonicalNames);
  for (const name of referenceNames) {
    const evidence = skillCostReference.skills[name];
    assert.equal(skillBook.skills[name].cost, evidence.baseCost, name + ' canonical base cost');
    assert.equal(evidence.costMultiplier, 1, name + ' reference multiplier');
    assert.equal(evidence.effectiveCost, evidence.baseCost, name + ' reference effective cost');
    assert.equal(evidence.scaledCost, evidence.baseCost, name + ' reference scaled cost');
    assert.equal(evidence.status, 'consistent_in_capture_cohort', name + ' bounded evidence status');
  }

  // Current advanced-resource state is a numeric meter plus a maximum. A full
  // meter is consumed before the established +25 post-action gain.
  const fullResourceActor = makeActor({
    id: 'full-resource-actor',
    tokens: 40,
    resource: 100,
    resourceMax: 100
  });
  const fullGain = api.advancedResource.applyAdvancedResourceAction(fullResourceActor, {
    gain: 25,
    max: 100,
    consumeAtMax: true,
    gainOnlyIfAlive: true
  });
  assert.equal(fullGain.consumedBeforeGain, true);
  assert.equal(fullGain.beforeGain, 0);
  assert.equal(fullGain.appliedGain, 25);
  assert.equal(fullGain.after, 25);
  assert.equal(fullResourceActor.resource, 25);

  // Partial resource is retained when the actor dies; no post-action gain is
  // applied. This model behavior is not inferred from historical path names.
  const deadPartialActor = makeActor({
    id: 'dead-partial-resource-actor',
    hp: 0,
    resource: 50,
    resourceMax: 100
  });
  const deadGain = api.advancedResource.applyAdvancedResourceAction(deadPartialActor, {
    gain: 25,
    max: 100,
    consumeAtMax: true,
    gainOnlyIfAlive: true
  });
  assert.equal(deadGain.consumedBeforeGain, false);
  assert.equal(deadGain.gainAllowed, false);
  assert.equal(deadGain.after, 50);
  assert.equal(deadPartialActor.resource, 50);

  // Captured advanced-resource replay requires the complete before/after/max/
  // consumed tuple. Numeric 0/1 is accepted, but a generic nonzero value is
  // not silently interpreted as true.
  const replayActor = makeActor({
    id: 'captured-resource-actor',
    resource: 100,
    resourceMax: 100
  });
  const replay = api.advancedResource.applyCapturedAdvancedResourceTransition(replayActor, {
    before: 0,
    after: 25,
    max: 100,
    consumed_before_gain: 1
  });
  assert.equal(replay.consumedBeforeGain, true);
  assert.equal(replay.beforeGain, 0);
  assert.equal(replay.after, 25);
  assert.equal(replayActor.resource, 25);

  const invalidReplayActor = makeActor({
    id: 'invalid-captured-resource-actor',
    resource: 100,
    resourceMax: 100
  });
  const invalidReplayBefore = structuredClone(invalidReplayActor);
  assert.throws(
    () => api.advancedResource.applyCapturedAdvancedResourceTransition(invalidReplayActor, {
      before: 0,
      after: 25,
      max: 100,
      consumed_before_gain: 2
    }),
    /must be boolean or 0\/1/
  );
  assert.deepEqual(invalidReplayActor, invalidReplayBefore,
    'invalid captured resource flags must fail before mutation');

  // These are explicit fixture labels to exercise event projection only; they
  // are not a live game receipt. The production catalog attaches the same
  // fields only after its same-response and canonical-cost checks pass.
  const tokenSettlementEvidence = {
    tokenCost: {
      source: 'test-fixture/custom-token-rule',
      authority: 'test_fixture_contract'
    },
    currentViewerSkillDescriptor: {
      source: 'test-fixture/current-viewer-descriptor',
      sourceFieldsPresent: ['cost']
    },
    tokenTransition: 'test fixture declares a cost and after-action gain in its action envelope'
  };
  // The native action ledger separates before-action and after-action cost
  // phases, then applies the +25 gain. Historical skill_cost_* path names do
  // not replace this explicit ledger.
  const beforeActionCost = runTokenAction({
    tokens: 40, cost: 10, costPhase: 'before_action',
    legalityEvidence: tokenSettlementEvidence
  });
  assert.equal(beforeActionCost.afterState[0].tokens, 55);
  assert.equal(beforeActionCost.events[0].tokenCost, 10);
  assert.equal(beforeActionCost.events[0].tokenGain, 25);
  assert.deepEqual(beforeActionCost.events[0].tokenSettlement, {
    schema: 'veyra.native_token_settlement.v2',
    before: 40,
    cost: 10,
    costPhase: 'before_action',
    afterCost: 30,
    gainPhase: 'after_action',
    declaredGain: 25,
    requestedGain: 25,
    gainOnlyIfActorAlive: true,
    gainAllowed: true,
    appliedGain: 25,
    overflow: 0,
    after: 55,
    max: 100,
    provenance: {
      costRuleSource: 'test-fixture/custom-token-rule',
      costRuleAuthority: 'test_fixture_contract',
      currentViewerDescriptorSource: 'test-fixture/current-viewer-descriptor',
      currentViewerCostFieldPresent: true,
      currentViewerTokenDescriptorObservations: null,
      decisionSourceBinding: null,
      transitionEvidence: 'test fixture declares a cost and after-action gain in its action envelope'
    }
  }, 'the default Native consumer preserves the full settlement and decision-time source provenance');

  // The event projector is public and can be exercised independently of the
  // resolver/Effects lifecycle. Its same-realm descriptor-array predicate must
  // remain module-captured after caller code has replaced Array.isArray.
  {
    // Resolve the exported projector before poisoning so a lazy API getter or
    // module load cannot capture the already-poisoned Array.isArray function.
    const defaultPublicOutcome = api.nativeTransition.defaultPublicOutcome;
    assert.equal(typeof defaultPublicOutcome, 'function');
    const originalArrayIsArray = Object.getOwnPropertyDescriptor(Array, 'isArray');
    let events;
    try {
      Object.defineProperty(Array, 'isArray', {
        ...originalArrayIsArray,
        value() { throw new Error('ambient Array.isArray must not control Native event projection'); }
      });
      events = defaultPublicOutcome({
        action: {
          actorId: 'token-event-projection-actor',
          skill: { name: 'TokenProbe' },
        currentViewerSkillDescriptor: {
          descriptor: {
            descriptorMetadata: {
              descriptorSchema: 'rich_base',
              sourceFieldsPresent: ['cost', 'cost_base', 'free_token_chance'],
              rawDescriptor: { cost: 10, cost_base: null, free_token_chance: 0.2 }
            }
          }
        },
          legalityEvidence: tokenSettlementEvidence
        },
        result: null,
        tokenResult: {
          before: 40,
          cost: 10,
          costPhase: 'before_action',
          afterCost: 30,
          gainPhase: 'after_action',
          requestedGain: 25,
          eligibleGain: 25,
          gainOnlyIfActorAlive: true,
          gainAllowed: true,
          appliedGain: 25,
          overflow: 0,
          after: 55,
          max: 100
        },
        beforeState: [{ id: 'token-event-projection-actor', alive: true, hp: 100, shield: 0 }],
        afterState: [{ id: 'token-event-projection-actor', alive: true, hp: 100, shield: 0 }]
      });
    } finally {
      Object.defineProperty(Array, 'isArray', originalArrayIsArray);
    }
    assert.equal(events[0].tokenSettlement.provenance.currentViewerCostFieldPresent, true,
      'the isolated default outcome projection must use the captured array predicate');
    assert.equal(events[0].tokenSettlement.requestedGain, 25);
    assert.deepEqual(
      events[0].tokenSettlement.provenance.currentViewerTokenDescriptorObservations.fields,
      [
        { field: 'cost', sourcePresent: true, rawOwnPropertyPresent: true,
          rawOwnDataPresent: true, sourcePresenceMatchesSnapshot: true, valueType: 'number', value: 10 },
        { field: 'cost_base', sourcePresent: true, rawOwnPropertyPresent: true,
          rawOwnDataPresent: true, sourcePresenceMatchesSnapshot: true, valueType: 'null', value: null },
        { field: 'cost_scaled', sourcePresent: false, rawOwnPropertyPresent: false,
          rawOwnDataPresent: false, sourcePresenceMatchesSnapshot: true, valueType: 'absent', value: null },
        { field: 'cost_multiplier', sourcePresent: false, rawOwnPropertyPresent: false,
          rawOwnDataPresent: false, sourcePresenceMatchesSnapshot: true, valueType: 'absent', value: null },
        { field: 'free_token_chance', sourcePresent: true, rawOwnPropertyPresent: true,
          rawOwnDataPresent: true, sourcePresenceMatchesSnapshot: true, valueType: 'number', value: 0.2 },
        { field: 'free_token_chance_mode', sourcePresent: false, rawOwnPropertyPresent: false,
          rawOwnDataPresent: false, sourcePresenceMatchesSnapshot: true, valueType: 'absent', value: null }
      ],
      'the Array.isArray poison case still projects only the fixed token descriptor fields and preserves absent fields'
    );
  }

  // The owner-reported match-start policy is 40/40. This test exercises only
  // the maintained generic token ledger at that explicit maximum; it does not
  // establish unobserved live proc/refund/turn/death lifecycle semantics.
  const fortyTokenCap = runTokenAction({
    tokens: 35, tokensMax: 40, ledgerMax: 40, cost: 10, gain: 25,
    costPhase: 'before_action'
  });
  assert.equal(fortyTokenCap.afterState[0].tokens, 40,
    'post-cost gain must stop at the explicitly declared 40-token maximum');
  assert.equal(fortyTokenCap.afterState[0].tokensMax, 40);
  assert.equal(fortyTokenCap.events[0].tokenGain, 15,
    'only the 15 tokens below the cap are applied after a requested +25 gain');
  assert.deepEqual({
    declaredGain: fortyTokenCap.events[0].tokenSettlement.declaredGain,
    requestedGain: fortyTokenCap.events[0].tokenSettlement.requestedGain,
    appliedGain: fortyTokenCap.events[0].tokenSettlement.appliedGain,
    overflow: fortyTokenCap.events[0].tokenSettlement.overflow,
    after: fortyTokenCap.events[0].tokenSettlement.after,
    max: fortyTokenCap.events[0].tokenSettlement.max
  }, {
    declaredGain: 25, requestedGain: 25, appliedGain: 15, overflow: 10, after: 40, max: 40
  }, 'the settlement record distinguishes declared gain, applied headroom and capped overflow');

  const alreadyCapped = runTokenAction({
    tokens: 40, tokensMax: 40, ledgerMax: 40, cost: 0, gain: 25,
    costPhase: 'before_action'
  });
  assert.equal(alreadyCapped.afterState[0].tokens, 40,
    'a full 40-token ledger must not exceed its declared maximum');
  assert.equal(alreadyCapped.events[0].tokenGain, 0,
    'no gain is applied when the actor already has the full 40-token balance');

  assert.throws(
    () => runTokenAction({ tokens: 35, tokensMax: 100, ledgerMax: 40, cost: 0, gain: 0 }),
    error => error?.code === 'STRATEGY_TOKEN_MAX_MISMATCH',
    'the action ledger cannot silently replace a conflicting actor tokensMax'
  );
  const exactFortyAfterCost = runTokenAction({
    tokens: 40, tokensMax: 40, ledgerMax: 40, cost: 10, gain: 25,
    costPhase: 'before_action'
  });
  assert.equal(exactFortyAfterCost.afterState[0].tokens, 40);
  assert.equal(exactFortyAfterCost.events[0].tokenCost, 10);
  assert.equal(exactFortyAfterCost.events[0].tokenGain, 10,
    'a 40-token start spends ten then applies only the ten-token cap headroom');

  const oneTokenHeadroom = runTokenAction({
    tokens: 39, tokensMax: 40, ledgerMax: 40, cost: 0, gain: 25
  });
  assert.equal(oneTokenHeadroom.afterState[0].tokens, 40);
  assert.equal(oneTokenHeadroom.events[0].tokenGain, 1,
    'only the single remaining token of headroom is credited');

  assert.throws(
    () => runTokenAction({ tokens: 41, tokensMax: 40, ledgerMax: 40 }),
    /requires a valid tokens value within tokenTransition.max/,
    'an over-cap starting balance is rejected before action execution'
  );

  const deadActorAtFortyCap = runTokenAction({
    tokens: 40, tokensMax: 40, ledgerMax: 40, cost: 10, gain: 25,
    costPhase: 'after_action', killActor: true
  });
  assert.equal(deadActorAtFortyCap.afterState[0].tokens, 30);
  assert.equal(deadActorAtFortyCap.events[0].tokenGain, 0,
    'a dead actor receives no post-action gain at the 40-token cap');
  assert.deepEqual({
    declaredGain: deadActorAtFortyCap.events[0].tokenSettlement.declaredGain,
    requestedGain: deadActorAtFortyCap.events[0].tokenSettlement.requestedGain,
    gainOnlyIfActorAlive: deadActorAtFortyCap.events[0].tokenSettlement.gainOnlyIfActorAlive,
    gainAllowed: deadActorAtFortyCap.events[0].tokenSettlement.gainAllowed,
    appliedGain: deadActorAtFortyCap.events[0].tokenSettlement.appliedGain,
    overflow: deadActorAtFortyCap.events[0].tokenSettlement.overflow,
    after: deadActorAtFortyCap.events[0].tokenSettlement.after
  }, {
    declaredGain: 25, requestedGain: 0, gainOnlyIfActorAlive: true,
    gainAllowed: false, appliedGain: 0, overflow: 0, after: 30
  }, 'death suppresses the eligible gain request without misreporting it as a token debit or cap overflow');


  const afterActionCost = runTokenAction({ tokens: 40, cost: 10, costPhase: 'after_action' });
  assert.equal(afterActionCost.afterState[0].tokens, 55);
  assert.equal(afterActionCost.events[0].tokenCost, 10);
  assert.equal(afterActionCost.events[0].tokenGain, 25);
  assert.deepEqual({
    before: afterActionCost.events[0].tokenSettlement.before,
    afterCost: afterActionCost.events[0].tokenSettlement.afterCost,
    costPhase: afterActionCost.events[0].tokenSettlement.costPhase,
    gainPhase: afterActionCost.events[0].tokenSettlement.gainPhase,
    after: afterActionCost.events[0].tokenSettlement.after,
    provenance: afterActionCost.events[0].tokenSettlement.provenance
  }, {
    before: 40, afterCost: 30, costPhase: 'after_action', gainPhase: 'after_action', after: 55,
    provenance: {
      costRuleSource: null,
      costRuleAuthority: null,
      currentViewerDescriptorSource: null,
      currentViewerCostFieldPresent: null,
      currentViewerTokenDescriptorObservations: null,
      decisionSourceBinding: null,
      transitionEvidence: null
    }
  }, 'after-action debit chronology remains explicit and unbound direct actions do not fabricate provenance');

  const deadActorCost = runTokenAction({
    tokens: 40,
    cost: 10,
    costPhase: 'after_action',
    killActor: true
  });
  assert.equal(deadActorCost.afterState[0].alive, false);
  assert.equal(deadActorCost.afterState[0].tokens, 30);
  assert.equal(deadActorCost.events[0].tokenGain, 0);

  // A resource tuple can be replayed after a native action resolver while the
  // token cost/gain remains independently governed by tokenTransition.
  const coupledAction = runTokenAction({
    tokens: 40,
    cost: 10,
    costPhase: 'after_action',
    resourceFormula: { before: 0, after: 25, max: 100, consumed_before_gain: 1 }
  });
  assert.equal(coupledAction.afterState[0].tokens, 55);
  assert.equal(coupledAction.afterState[0].resource, 25);
  assert.equal(coupledAction.events[0].resourceTransition.after, 25);

  // R244 preserves an explicitly null advanced_resource as native
  // resource:null. The attack Engine must reject that unknown pre-action state
  // before damage, token settlement or any caller-roster mutation.
  const unknownResourceActor = api.effects.makeCombatant({
    id: 'unknown-resource-actor',
    side: 'ally',
    maxHP: 100,
    hp: 100,
    resource: 0,
    resourceMax: 100,
    class: 'Warrior',
    tokens: 40,
    tokensMax: 100,
    chaosMarks: 0,
    attackCore: 100,
    attackEquipment: 0,
    petAttackContribution: 0,
    defenseCore: 100,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  const unknownResourceTarget = api.effects.makeCombatant({
    id: 'unknown-resource-target',
    side: 'enemy',
    maxHP: 100,
    hp: 100,
    resource: 0,
    resourceMax: 100,
    class: 'Warrior',
    defenseCore: 20,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unknownResourceActor.resource = null;
  const unknownResourceRoster = [unknownResourceActor, unknownResourceTarget];
  const unknownResourceBefore = structuredClone(unknownResourceRoster);
  const unknownResourceAction = {
    actorId: unknownResourceActor.id,
    targetId: unknownResourceTarget.id,
    skill: { name: 'Slash', kind: 'atk', cost: 0, ultimate: false },
    tokenTransition: {
      cost: 0, gain: 25, max: 100,
      costPhase: 'before_action',
      gainPhase: 'after_action',
      gainOnlyIfActorAlive: true
    },
    resourceTransition: null,
    resourceTransitionDeclared: true,
    turnBonus: 1,
    turnBonusDeclared: true,
    procCatalogComplete: true,
    procConfig: [],
    riderOutcomes: {}
  };
  assert.throws(
    () => api.nativeTransition.createNativeActionTransition()(
      unknownResourceRoster,
      unknownResourceAction,
      {
        rng: new api.triggers.RandomStream(73002),
        eventKey: 'unknown-resource-null-preaction'
      }
    ),
    error => error.code === 'RESOURCE_STATE_UNKNOWN'
      && error.unknownResourceFields.includes('resource')
  );
  assert.deepEqual(unknownResourceRoster, unknownResourceBefore,
    'unknown resource state must fail before the caller roster is committed');

  // The maintained attack Engine consumes exactly these caller modifiers.
  // Exercise the real resolveAttack path so malformed inputs are proven to
  // fail before either participant receives damage or retaliation.
  const attackModifierFields = [
    'armorPenBuff',
    'outgoingMultiplier',
    'outgoingSkillMultiplier',
    'barMultiplier',
    'globalDamageMultiplier',
    'postGlobalTargetMultiplier',
    'targetGuardMultiplier',
    'retaliationPostGlobalMultiplier'
  ];
  function modifierFighter(id, side) {
    const unit = api.effects.makeCombatant({
      id, side, maxHP:100000, hp:100000, shield:0,
      attackCore:100, attackEquipment:20,
      defenseCore:50, defenseEquipment:10,
      critChance:0, critMultiplier:1,
      retaliationCritChance:0, retaliationCritMultiplier:1,
      evadeChance:0, class:'Warrior', chaosMarks:0
    });
    unit.resource = 0;
    unit.resourceMax = 100;
    return unit;
  }
  // Engine preview cloning must carry both halves of the private Aegis
  // ownership contract: the detached participant and its exact ledger. A
  // caller-replaced ledger must remain untrusted after the same clone.
  {
    const recipient = api.effects.makeCombatant({
      id: 'preview-aegis-recipient', side: 'ally', maxHP: 100, hp: 100
    });
    const protector = api.effects.makeCombatant({
      id: 'preview-aegis-protector', side: 'ally', maxHP: 100, hp: 100
    });
    api.effects.applyAegisProtection(recipient, protector);
    const sourceLedger = recipient.aegisProtections;
    const previewRoster = api.effects.cloneCombatantsPreservingExistingOwnership([
      recipient, protector
    ]);
    assert.notEqual(previewRoster, null);
    assert.notEqual(previewRoster[0], recipient);
    assert.notEqual(previewRoster[0].aegisProtections, sourceLedger);
    const expiry = api.effects.advanceAegisProtectionAction(
      previewRoster, protector.id
    );
    assert.equal(expiry.length, 1);
    assert.equal(previewRoster[0].aegisProtections.length, 0);
    assert.equal(recipient.aegisProtections[0].actionsRemaining, 1,
      'preview expiry must not mutate the source combatant or its ledger');

    const replacedRecipient = api.effects.makeCombatant({
      id: 'preview-aegis-replaced-recipient', side: 'ally', maxHP: 100, hp: 100
    });
    const replacementProtector = api.effects.makeCombatant({
      id: 'preview-aegis-replacement-protector', side: 'ally', maxHP: 100, hp: 100
    });
    api.effects.applyAegisProtection(replacedRecipient, replacementProtector);
    replacedRecipient.aegisProtections = [];
    const untrustedPreview = api.effects.cloneCombatantsPreservingExistingOwnership([
      replacedRecipient, replacementProtector
    ]);
    assert.throws(
      () => api.effects.advanceAegisProtectionAction(
        untrustedPreview, replacementProtector.id
      ),
      error => error.code === 'STRATEGY_AEGIS_TRANSACTION_PARTICIPANT_UNTRUSTED'
    );
  }

  function resolveModifierAttack(modifiers, includeModifiers = true) {
    const attacker = modifierFighter('modifier-contract-attacker', 'ally');
    const defender = modifierFighter('modifier-contract-defender', 'enemy');
    const before = structuredClone([attacker, defender]);
    const options = {
      attacker, defender,
      skill:{name:'Slash'},
      eventKey:'attack-modifier-own-data-contract',
      rng:new api.triggers.RandomStream(902184),
      combatants:[attacker, defender],
      procConfig:[],
      resourceTransition:null,
      riderOutcomes:{}
    };
    if (includeModifiers) options.modifiers = modifiers;
    try {
      const result = api.engine.resolveAttack(options);
      return {attacker,defender,before,result,error:null};
    } catch (error) {
      return {attacker,defender,before,result:null,error};
    }
  }
  function assertModifierRejected(label, modifiers, field, readCount = () => 0) {
    const attempt = resolveModifierAttack(modifiers);
    assert.ok(attempt.error, label + ': malformed modifier must be rejected');
    assert.equal(attempt.error.code,'STRATEGY_ATTACK_MODIFIERS_INVALID',
      label + ': malformed modifier has a fixed preflight code');
    assert.equal(attempt.error.field,field,
      label + ': error identifies only the consumed modifier field');
    assert.equal(readCount(),0,label + ': caller getter/coercion must not execute');
    assert.deepEqual([attempt.attacker,attempt.defender],attempt.before,
      label + ': rejection must happen before participant mutation');
  }

  // A complete neutral own-data record is behavior-identical to omitted
  // modifiers, preserving current defaults and all damage-stage ordering.
  const defaultModifierAttack = resolveModifierAttack(undefined,false);
  const neutralModifierAttack = resolveModifierAttack({
    armorPenBuff:0,
    outgoingMultiplier:1,
    outgoingSkillMultiplier:1,
    barMultiplier:1,
    globalDamageMultiplier:0.5,
    postGlobalTargetMultiplier:1,
    targetGuardMultiplier:1,
    retaliationPostGlobalMultiplier:1
  });
  assert.equal(defaultModifierAttack.error,null);
  assert.equal(neutralModifierAttack.error,null);
  assert.deepEqual(neutralModifierAttack.result,defaultModifierAttack.result,
    'neutral own-data modifiers preserve the existing attack formula');
  assert.deepEqual([neutralModifierAttack.attacker,neutralModifierAttack.defender],
    [defaultModifierAttack.attacker,defaultModifierAttack.defender]);

  // Keep field-specific default operators distinct: nullish fields use their
  // nullish defaults, while existing truthy-fallback fields preserve zero,
  // false and undefined as the same fallback behavior they had before.
  const explicitLegacyDefaults = resolveModifierAttack({
    armorPenBuff:undefined,
    outgoingMultiplier:null,
    outgoingSkillMultiplier:undefined,
    barMultiplier:0,
    globalDamageMultiplier:null,
    postGlobalTargetMultiplier:0,
    targetGuardMultiplier:false,
    retaliationPostGlobalMultiplier:0
  });
  assert.equal(explicitLegacyDefaults.error,null);
  assert.deepEqual(explicitLegacyDefaults.result,defaultModifierAttack.result,
    'own undefined/null/zero/false values retain each modifier’s legacy default semantics');
  assert.deepEqual([explicitLegacyDefaults.attacker,explicitLegacyDefaults.defender],
    [defaultModifierAttack.attacker,defaultModifierAttack.defender]);

  const zeroGlobalMultiplier = resolveModifierAttack({globalDamageMultiplier:0});
  assert.equal(zeroGlobalMultiplier.error,null);
  assert.equal(zeroGlobalMultiplier.result.damage.target.dealt,0,
    'globalDamageMultiplier zero remains an explicit zero damage multiplier');
  assert.equal(zeroGlobalMultiplier.result.damage.retaliation.dealt,0,
    'globalDamageMultiplier zero also applies to the retaliation stage');

  for (const field of attackModifierFields) {
    let getterCalls = 0;
    const ownAccessor = {};
    Object.defineProperty(ownAccessor,field,{
      enumerable:true,
      get() {
        getterCalls += 1;
        return 1;
      }
    });
    assertModifierRejected('own accessor ' + field,ownAccessor,'modifiers.' + field,
      () => getterCalls);

    getterCalls = 0;
    const inheritedPrototype = {};
    Object.defineProperty(inheritedPrototype,field,{
      get() {
        getterCalls += 1;
        return 1;
      }
    });
    const inheritedAccessor = Object.create(inheritedPrototype);
    assertModifierRejected('inherited accessor ' + field,inheritedAccessor,'modifiers.' + field,
      () => getterCalls);

    let coercions = 0;
    const coercionValue = {
      [Symbol.toPrimitive]() { coercions += 1; return 1; },
      valueOf() { coercions += 1; return 1; },
      toString() { coercions += 1; return '1'; }
    };
    assertModifierRejected('object-valued modifier ' + field,
      {[field]:coercionValue},'modifiers.' + field,() => coercions);
  }

  let functionCoercions = 0;
  function coercionFunction() {}
  coercionFunction.valueOf = () => { functionCoercions += 1; return 1; };
  assertModifierRejected('function-valued outgoing multiplier',
    {outgoingMultiplier:coercionFunction},'modifiers.outgoingMultiplier',
    () => functionCoercions);
  assertModifierRejected('null modifier container',null,'modifiers');

  // Unknown extension fields are intentionally not enumerated or read.
  let unknownModifierGetterCalls = 0;
  const modifiersWithExtension = {};
  Object.defineProperty(modifiersWithExtension,'futureExtension',{
    enumerable:true,
    get() {
      unknownModifierGetterCalls += 1;
      throw new Error('unknown modifier extension must remain unobserved');
    }
  });
  const unknownModifierResult = resolveModifierAttack(modifiersWithExtension);
  assert.equal(unknownModifierResult.error,null);
  assert.equal(unknownModifierGetterCalls,0,
    'unknown extension fields remain outside the maintained modifier contract');

  let nestedReflectionCodeGetterCalls = 0;
  const reflectionError = {};
  Object.defineProperty(reflectionError,'code',{
    get() {
      nestedReflectionCodeGetterCalls += 1;
      return 'PRIVATE_MODIFIER_REFLECTION_FAILURE';
    }
  });
  let proxyGetCalls = 0;
  const descriptorThrowingModifiers = new Proxy({},{
    get() {
      proxyGetCalls += 1;
      throw new Error('modifier snapshot must not use ordinary property reads');
    },
    getOwnPropertyDescriptor(_target,key) {
      if (key === 'armorPenBuff') throw reflectionError;
      return undefined;
    }
  });
  assertModifierRejected('descriptor reflection exception',descriptorThrowingModifiers,
    'modifiers.armorPenBuff',() => nestedReflectionCodeGetterCalls + proxyGetCalls);
  assert.equal(nestedReflectionCodeGetterCalls,0,
    'properties on a descriptor-trap exception are never inspected');

  proxyGetCalls = 0;
  nestedReflectionCodeGetterCalls = 0;
  const hasThrowingModifiers = new Proxy({},{
    get() {
      proxyGetCalls += 1;
      throw new Error('modifier snapshot must not use ordinary property reads');
    },
    has(_target,key) {
      if (key === 'armorPenBuff') throw reflectionError;
      return false;
    }
  });
  assertModifierRejected('inherited-field reflection exception',hasThrowingModifiers,
    'modifiers.armorPenBuff',() => nestedReflectionCodeGetterCalls + proxyGetCalls);
  assert.equal(nestedReflectionCodeGetterCalls,0,
    'properties on a has-trap exception are never inspected');

  assert.throws(
    () => runTokenAction({ tokens: 10, cost: 11 }),
    error => error.code === 'STRATEGY_TOKEN_COST_UNAFFORDABLE'
  );

  console.log('Cost/resource formula support contract passed: 12 raw-only fields, 43-skill reference cohort separation, advanced-resource tuple replay and explicit token cost/gain phases verified');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
