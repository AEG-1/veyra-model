'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const Runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const SkillRules = global.__require('src/core/skill_rules.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');

const SEED = 39501;
const R395_VERSION = 'r395-compound-target-value-policy-v1';
const R376_CONTROL_VERSION = 'r376-r395-compound-control-v1';
const DIGEST = value => String(value).repeat(64);

function makeInput(skillName, targetRows, {
  actorClass = 'Assassin',
  actorPosition = 1,
  actorHp = 1000,
  actorMaxHP = 1000,
  actorCritChance = 0.25,
  ply = 4
} = {}) {
  const actorId = 'r395-owner-' + String(actorPosition);
  const actor = {
    id: actorId,
    side: 'ally',
    class: actorClass,
    position: actorPosition,
    hp: actorHp,
    maxHP: actorMaxHP,
    alive: actorHp > 0,
    tokens: 100,
    tokensMax: 100,
    resource: 100,
    resourceMax: 100,
    critChance: actorCritChance,
    effects: []
  };
  const roster = [actor];
  const legalActions = [];
  for (let index = 0; index < targetRows.length; index += 1) {
    const row = targetRows[index];
    const target = {
      id: row.id,
      side: 'enemy',
      class: row.className || 'Warrior',
      position: index + 1,
      hp: row.hp,
      maxHP: row.maxHP,
      alive: true
    };
    if (Object.prototype.hasOwnProperty.call(row, 'poisonTurns')) {
      target.poisonTurns = row.poisonTurns;
    }
    if (Object.prototype.hasOwnProperty.call(row, 'poisoned')) {
      target.poisoned = row.poisoned;
    }
    if (Object.prototype.hasOwnProperty.call(row, 'shield')) {
      target.shield = row.shield;
    }
    roster.push(target);
    legalActions.push({
      actionId: 'r395:' + skillName + ':' + row.id,
      actorId,
      skill: skillName,
      kind: 'atk',
      targetId: row.id
    });
  }
  return StrategicObservation.buildActorObservableSelectorInput({
    roster,
    actorId,
    legalActions,
    perspectiveSide: 'ally',
    ply
  });
}

const profiles = {
  'self:1': { rotationSlots: ['Venom Rend'], targetType: 'st_low' },
  'self:2': { rotationSlots: ['Mana Collapse'], targetType: 'st_low' },
  'self:3': { rotationSlots: ['Final Sentence'], targetType: 'st_low' },
  'self:4': { rotationSlots: ['Mana Collapse'], targetType: 'st_low' }
};
const defaultProfile = { rotationSlots: ['Slash'], targetType: 'st_low' };

function makeCompoundDescriptor(id = 'r824-r395-compound-target-value') {
  return Ensemble.createR395CompoundTargetValuePolicyDescriptor({
    id,
    seed: SEED,
    profiles,
    defaultProfile
  });
}

function makeR376Control() {
  return GameAI.createGameAiBehaviorPolicy({
    id: 'r824-r395-r376-matched-control',
    version: R376_CONTROL_VERSION,
    seed: SEED,
    profiles,
    defaultProfile
  });
}

function assertCurrentCandidate(input, handle, label) {
  assert.equal(typeof handle, 'string', label + ' must return a candidate handle');
  assert.ok(input.candidates.some(row => row.handle === handle),
    label + ' must return a handle from the exact current legal candidate set');
}

assert.equal(GameAI.R395_COMPOUND_TARGET_VALUE_POLICY_VERSION, R395_VERSION);
assert.equal(Ensemble.R395_COMPOUND_TARGET_VALUE_POLICY_VERSION, R395_VERSION);
const descriptor = makeCompoundDescriptor();
const repeatedDescriptor = makeCompoundDescriptor();
assert.equal(descriptor.version, R395_VERSION);
assert.match(descriptor.configSha256, /^[a-f0-9]{64}$/);
assert.equal(repeatedDescriptor.configSha256, descriptor.configSha256,
  'the pinned compound policy identity must be deterministic for identical configuration');
assert.throws(
  () => GameAI.createR395CompoundTargetValuePolicyDescriptor({
    version: 'r394-wrong-version'
  }),
  error => error?.code === 'R395_POLICY_VERSION_MISMATCH'
);
assert.throws(
  () => GameAI.createR395CompoundTargetValuePolicyDescriptor({
    configuration: { poisonedTargetSynergyPreference: false }
  }),
  error => error?.code === 'R395_COMPOUND_TARGET_VALUE_CONFIGURATION_INVALID'
);
assert.throws(
  () => GameAI.createR395CompoundTargetValuePolicyDescriptor({
    configuration: { shieldAwareTargetPreference: false }
  }),
  error => error?.code === 'R395_COMPOUND_TARGET_VALUE_CONFIGURATION_INVALID'
);
assert.throws(
  () => GameAI.createR395CompoundTargetValuePolicyDescriptor({
    configuration: { appliedHealTargetPreference: true }
  }),
  error => error?.code === 'R395_COMPOUND_TARGET_VALUE_CONFIGURATION_INVALID',
  'the compound offense-target policy must not silently absorb the separately versioned R391 Heal policy'
);

const compound = descriptor.createPolicy();
const description = compound.describe();
assert.equal(description.policyFamily, 'r395_compound_target_value');
assert.equal(description.poisonedTargetSynergyPreference.includes('prefer_known_poisoned_targets'), true);
assert.equal(description.finalSentencePoisonedLifestealPreference.includes('prefer_known_poisoned_targets'), true);
assert.equal(description.shieldAwareTargetPreference.includes('prefer_known_shielded_targets'), true);
assert.equal(description.maxHpRiderTargetPreference.includes('prefer_candidates_with_the_largest_known_maxHP'), true);
assert.equal(description.compoundTargetValueQualification.includes('simulator_assumption_only'), true);

const control = makeR376Control();

// Venom Rend composes the Poison target gate with its Poison-conditioned maxHP
// rider: the unpoisoned max-HP target has a 6,000-point rider, while the larger
// poisoned target has a 12,000-point rider. The low-HP poisoned decoy ensures
// that R388, not just R384's Poison subset, determines the final selection.
const venomRows = [
  { id: 'r395-venom-low-unpoisoned', hp: 10, maxHP: 200000, poisonTurns: 0, poisoned: false, shield: 0 },
  { id: 'r395-venom-low-poisoned', hp: 100, maxHP: 100000, poisonTurns: 2, poisoned: true, shield: 0 },
  { id: 'r395-venom-high-poisoned', hp: 900, maxHP: 200000, poisonTurns: 2, poisoned: true, shield: 0 }
];
const venomInput = makeInput('Venom Rend', venomRows, { actorClass: 'Assassin', actorPosition: 1 });
const venomControlInput = makeInput('Venom Rend', venomRows, { actorClass: 'Assassin', actorPosition: 1 });
const venomHandle = compound.selectAction(venomInput);
const venomControlHandle = control.selectAction(venomControlInput);
assertCurrentCandidate(venomInput, venomHandle, 'R395 Venom Rend selection');
assertCurrentCandidate(venomControlInput, venomControlHandle, 'R376 Venom Rend control');
assert.equal(venomControlInput.candidates.find(row => row.handle === venomControlHandle).target,
  'opponent:1', 'the matched R376 control should retain the lowest-HP unpoisoned candidate');
assert.equal(venomInput.candidates.find(row => row.handle === venomHandle).target,
  'opponent:3',
  'R395 must first retain known poisoned candidates, then rank their canonical Poison-conditioned maxHP rider');

const manaRows = [
  { id: 'r395-mana-unshielded', hp: 100, maxHP: 10000, poisonTurns: 0, poisoned: false, shield: 0 },
  { id: 'r395-mana-shielded', hp: 900, maxHP: 10000, poisonTurns: 0, poisoned: false, shield: 500 }
];
const manaInput = makeInput('Mana Collapse', manaRows, { actorClass: 'Grand Mage', actorPosition: 2 });
const manaControlInput = makeInput('Mana Collapse', manaRows, { actorClass: 'Grand Mage', actorPosition: 2 });
const manaHandle = compound.selectAction(manaInput);
const manaControlHandle = control.selectAction(manaControlInput);
assertCurrentCandidate(manaInput, manaHandle, 'R395 Mana Collapse selection');
assertCurrentCandidate(manaControlInput, manaControlHandle, 'R376 Mana Collapse control');
assert.equal(manaControlInput.candidates.find(row => row.handle === manaControlHandle).target,
  'opponent:1', 'the matched R376 control should retain the lowest-HP unshielded candidate');
assert.equal(manaInput.candidates.find(row => row.handle === manaHandle).target,
  'opponent:2',
  'R395 must prefer a known shielded legal target for the canonical Mana Collapse shield-damage rider');

const finalSentenceRows = [
  { id: 'r395-final-low-unpoisoned', hp: 100, maxHP: 3000, poisonTurns: 0, poisoned: false, shield: 0 },
  { id: 'r395-final-poisoned', hp: 800, maxHP: 3000, poisonTurns: 2, poisoned: true, shield: 0 }
];
const finalSentenceInput = makeInput('Final Sentence', finalSentenceRows, {
  actorClass: 'Inquisitor',
  actorPosition: 3,
  actorHp: 4000,
  actorMaxHP: 9000
});
const finalSentenceControlInput = makeInput('Final Sentence', finalSentenceRows, {
  actorClass: 'Inquisitor',
  actorPosition: 3,
  actorHp: 4000,
  actorMaxHP: 9000
});
const finalSentenceHandle = compound.selectAction(finalSentenceInput);
const finalSentenceControlHandle = control.selectAction(finalSentenceControlInput);
assertCurrentCandidate(finalSentenceInput, finalSentenceHandle, 'R395 Final Sentence selection');
assertCurrentCandidate(finalSentenceControlInput, finalSentenceControlHandle, 'R376 Final Sentence control');
assert.equal(finalSentenceControlInput.candidates.find(row => row.handle === finalSentenceControlHandle).target,
  'opponent:1', 'the matched R376 control should retain the lowest-HP unpoisoned candidate');
assert.equal(finalSentenceInput.candidates.find(row => row.handle === finalSentenceHandle).target,
  'opponent:2',
  'R395 must apply the separate cap-safe Final Sentence poisoned-lifesteal preference');

// Incomplete shield state is unknown, not zero. The R395 policy must keep the
// exact same current legal candidates and make the same seeded fallback choice
// as R376 when the shield comparison cannot be completed.
const incompleteShieldRows = [
  { id: 'r395-mana-unknown-low', hp: 100, maxHP: 10000, poisonTurns: 0, poisoned: false, shield: 0 },
  { id: 'r395-mana-unknown-shield', hp: 900, maxHP: 10000, poisonTurns: 0, poisoned: false }
];
const incompleteInput = makeInput('Mana Collapse', incompleteShieldRows, {
  actorClass: 'Grand Mage',
  actorPosition: 4
});
const incompleteControlInput = makeInput('Mana Collapse', incompleteShieldRows, {
  actorClass: 'Grand Mage',
  actorPosition: 4
});
const incompleteHandle = compound.selectAction(incompleteInput);
const incompleteControlHandle = control.selectAction(incompleteControlInput);
assertCurrentCandidate(incompleteInput, incompleteHandle, 'R395 incomplete-state fallback');
assertCurrentCandidate(incompleteControlInput, incompleteControlHandle, 'R376 incomplete-state control');
assert.equal(incompleteHandle, incompleteControlHandle,
  'an unknown shield field must preserve the exact seeded baseline selection, not be treated as zero');

const snapshot = compound.snapshotState();
const restored = descriptor.createPolicy();
const restoreResult = restored.restoreState(snapshot);
assert.equal(restoreResult.restoredActorCount, 4);
assert.deepEqual(restored.snapshotState(), snapshot,
  'the composite policy must preserve every per-actor rotation state across an identity-bound restore');
const differentIdentity = makeCompoundDescriptor('r824-r395-different-identity').createPolicy();
assert.throws(
  () => differentIdentity.restoreState(snapshot),
  error => error?.code === 'R376_POLICY_STATE_IDENTITY_MISMATCH'
);

assert.equal(GameAI.createR384PoisonSynergyPolicyDescriptor().version,
  GameAI.R384_POISON_SYNERGY_POLICY_VERSION,
  'the existing single-purpose R384 policy identity must remain unchanged');
assert.equal(GameAI.createR386ShieldSynergyPolicyDescriptor().version,
  GameAI.R386_SHIELD_SYNERGY_POLICY_VERSION,
  'the existing single-purpose R386 policy identity must remain unchanged');
assert.equal(GameAI.createR387FinalSentencePoisonedLifestealPolicyDescriptor().version,
  GameAI.R387_FINAL_SENTENCE_LIFESTEAL_POLICY_VERSION,
  'the existing single-purpose R387 policy identity must remain unchanged');
assert.equal(GameAI.createR388MaxHpRiderValuePolicyDescriptor().version,
  GameAI.R388_MAX_HP_RIDER_VALUE_POLICY_VERSION,
  'the existing single-purpose R388 policy identity must remain unchanged');




// End-to-end R824 rollout integration: the compound descriptor is scheduled
// beside an R376 control over the same two opponent-state worlds. The enemy
// Assassin's canonical Venom Rend response has three current ally targets;
// ROOT and LOW_HP are both poisoned; ROOT wins the canonical max-HP rank within
// that Poison subset. FRONT stays unpoisoned as the low-HP R376 baseline control.
// Only the compound policy should select that root. All four cells must issue
// complete simulator continuation receipts.
{
  const ROOT_ID = 'r824-r395-owner-root';
  const ENEMY_ID = 'r824-r395-assassin-responder';
  const FRONT_ID = 'r824-r395-front-unpoisoned';
  const LOW_HP_ID = 'r824-r395-low-hp-poisoned';
  const FIXTURE_EVIDENCE =
    'TEST-ONLY synthetic R824 R395 compound target-value world; not observed opponent behavior or source-backed legality evidence';

  function makeCombatant({ id, side, className, position, hp, attackCore, attackEquipment = 0 }) {
    const unit = api.effects.makeCombatant({
      id,
      side,
      class: className,
      position,
      hp,
      maxHP: hp,
      shield: 0,
      tokens: 100,
      tokensMax: 100,
      advancedResourceName: className === 'Assassin' ? 'Speed Energy' : 'Oath',
      resource: 100,
      resourceMax: 100,
      armorPenBuff: 0,
      attackCore,
      attackEquipment,
      petAttackContribution: 0,
      defenseCore: 5,
      defenseEquipment: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0,
      poisonTurns: 0,
      poisoned: false
    });
    unit.position = position;
    unit.poisonTurns = 0;
    unit.poisoned = false;
    return unit;
  }

  function makeScenario(scenarioId, enemyAttackEquipment) {
    const initialState = [
      makeCombatant({
        id: ROOT_ID, side: 'ally', className: 'Paladin', position: 2,
        hp: 100000, attackCore: 8000
      }),
      makeCombatant({
        id: ENEMY_ID, side: 'enemy', className: 'Assassin', position: 1,
        hp: 26000, attackCore: 3000, attackEquipment: enemyAttackEquipment
      }),
      makeCombatant({
        id: FRONT_ID, side: 'ally', className: 'Paladin', position: 1,
        hp: 1, attackCore: 100
      }),
      makeCombatant({
        id: LOW_HP_ID, side: 'ally', className: 'Paladin', position: 3,
        hp: 10000, attackCore: 100
      })
    ];
    for (const poisonedId of [ROOT_ID, LOW_HP_ID]) {
      const candidate = initialState.find(unit => String(unit.id) === poisonedId);
      candidate.poisonTurns = 3;
      candidate.poisoned = true;
    }
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 39571 + enemyAttackEquipment,
      initialActorId: ROOT_ID,
      initiativeOrder: [ROOT_ID, ENEMY_ID, FRONT_ID, LOW_HP_ID],
      initialStateCluster: 'r824-r395-compound-target-value',
      syntheticOnly: true,
      initialState
    };
  }

  const scenarios = [
    makeScenario('r824-r395-standard-world', 0),
    makeScenario('r824-r395-equipped-world', 200)
  ];

  function legalActionsProvider(roster, currentActorId) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R395 fixture received an unknown Engine actor');
    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && unit.side !== actor.side
        && unit.alive === true
        && unit.hp > 0)
      .map(unit => String(unit.id))
      .sort();
    const activeSkills = String(currentActorId) === ROOT_ID
      ? ['Slash']
      : String(currentActorId) === ENEMY_ID
        ? ['Venom Rend']
        : ['Slash'];
    const declaredSkillNames = Runner.listCatalogAttackSkills(actor.class);
    const declaredNativeActionNames = Runner.listCatalogNativeActionSkills(actor.class);
    const excludedSkills = declaredSkillNames
      .filter(skillName => !activeSkills.includes(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: 'r824_r395_fixture_inventory_exclusion',
        reason: 'The synthetic fixture exposes only its explicitly declared response slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_r395_fixture_native_action_exclusion',
      reason: 'This focused fixture declares attack actions only.',
      evidence: FIXTURE_EVIDENCE
    }));
    const actions = [];
    for (const skillName of activeSkills) {
      const skill = SkillRules.getSkill(skillName);
      for (const targetId of eligibleTargetIds) {
        const action = {
          actionId: 'r824-r395:' + currentActorId + ':' + skillName + ':' + targetId,
          actorId: String(currentActorId),
          skill: skillName,
          kind: 'atk',
          targetId,
          turnBonus: 1
        };
        if (skill.cost > 0) {
          action.tokenTransition = {
            cost: skill.cost,
            gain: 0,
            max: actor.tokensMax,
            costPhase: 'after_action',
            gainPhase: 'after_action',
            gainOnlyIfActorAlive: true
          };
          action.tokenTransitionEvidence = FIXTURE_EVIDENCE;
        }
        actions.push(action);
      }
    }
    return {
      complete: true,
      evidence: FIXTURE_EVIDENCE,
      coverage: {
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleTargetIds,
        excludedUnits: roster
          .filter(unit => !eligibleTargetIds.includes(String(unit.id)))
          .map(unit => ({
            unitId: String(unit.id),
            reason: unit.side === actor.side ? 'same_side_not_attackable' : 'defeated_target',
            evidence: FIXTURE_EVIDENCE
          })),
        declaredSkillNames,
        skillNames: activeSkills,
        excludedSkills,
        unresolvedSkills: [],
        declaredNativeActionNames,
        nativeActionNames: [],
        excludedNativeActions,
        unresolvedNativeActions: [],
        nativeActionTargetCoverage: [],
        actionSetCompleteness: 'complete',
        trainingEligible: false,
        winProbabilityEligible: false,
        fixtureQualification: 'synthetic_test_only'
      },
      actions
    };
  }

  const rootProvided = legalActionsProvider(
    structuredClone(scenarios[0].initialState), ROOT_ID
  );
  const rootCandidates = Runner.validateActionSet(
    scenarios[0].initialState, ROOT_ID, rootProvided
  );
  assert.equal(rootCandidates.length, 1);
  assert.equal(rootCandidates[0].skill, 'Slash');
  assert.equal(rootCandidates[0].targetId, ENEMY_ID);

  const decisionPointIdentity = {
    schema: Ensemble.DECISION_POINT_SCHEMA,
    actorId: ROOT_ID,
    side: 'ally',
    decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
    rootStateSha256: Runner.hashJson(scenarios[0].initialState),
    candidateSetSha256: Runner.hashJson(rootCandidates),
    candidateCount: rootCandidates.length
  };
  const legalActionProviderIdentity = {
    id: 'r824-r395-synthetic-legal-action-provider',
    version: 'v1',
    configSha256: Runner.hashJson({
      root: 'Slash',
      opponent: 'Venom Rend',
      opponentCost: SkillRules.getSkill('Venom Rend').cost,
      targetIds: [ROOT_ID, FRONT_ID, LOW_HP_ID]
    })
  };
  const beliefProviderIdentity = {
    id: 'r824-r395-synthetic-poison-maxhp-state-worlds',
    version: 'v1',
    configSha256: DIGEST('8'),
    sourceSha256: DIGEST('9')
  };
  const baselineDescriptor = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r395-matched-r376-control',
    version: R376_CONTROL_VERSION,
    seed: SEED,
    defaultProfile: { rotationSlots: ['Venom Rend'], targetType: 'st_low' }
  });
  let baselinePolicyInstancesCreated = 0;
  let compoundPolicyInstancesCreated = 0;
  const baseline = Object.freeze({
    id: baselineDescriptor.id,
    version: baselineDescriptor.version,
    configSha256: baselineDescriptor.configSha256,
    createPolicy() {
      baselinePolicyInstancesCreated += 1;
      return baselineDescriptor.createPolicy();
    }
  });
  const compound = Object.freeze({
    id: descriptor.id,
    version: descriptor.version,
    configSha256: descriptor.configSha256,
    createPolicy() {
      compoundPolicyInstancesCreated += 1;
      return descriptor.createPolicy();
    }
  });

  const comparisons = [];
  const originalRunCounterfactualActionComparison = Runner.runCounterfactualActionComparison;
  let evaluation;
  try {
    Runner.runCounterfactualActionComparison = function captureR395Comparison(args) {
      const comparison = originalRunCounterfactualActionComparison(args);
      comparisons.push({
        scenarioId: args.scenarios[0].scenarioId,
        policyId: args.opponentPolicyId,
        comparison
      });
      return comparison;
    };
    evaluation = Ensemble.runOpponentPolicyEnsemble({
      worlds: scenarios.map((scenario, index) => ({
        worldId: scenario.scenarioId,
        scenario,
        evidenceClass: 'simulator_assumption',
        evidenceRef: 'fixture://r824-r395/world-' + String(index + 1),
        evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
      })),
      opponentPolicies: [baseline, compound],
      legalActionsProvider,
      verifiedRootLegalActions: rootCandidates,
      verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      decisionPointIdentity,
      worldInventory: { complete: false },
      continuationPolicy: 'material_baseline',
      horizonPlies: 32,
      maxCandidates: 1,
      maxCells: 4,
      maxTotalBranches: 4
    });
  } finally {
    Runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
  }

  assert.deepEqual(evaluation.evaluation.coverage, {
    expectedCellCount: 4,
    completedCellCount: 4,
    missingCellKeys: [],
    gridComplete: true
  }, 'R824 R395 Engine cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
  assert.equal(evaluation.evaluation.worldCells.length, 4);
  assert.equal(comparisons.length, 4);
  assert.equal(baselinePolicyInstancesCreated, 2,
    'R824 must create one fresh R376 policy instance for each of its two world cells');
  assert.equal(compoundPolicyInstancesCreated, 2,
    'R824 must create one fresh R395 policy instance for each of its two world cells');
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.omittedCellReceiptCount, 0);

  const comparisonByCell = new Map(comparisons.map(row =>
    [row.scenarioId + '|' + row.policyId, row.comparison]
  ));
  for (const cell of evaluation.evaluation.worldCells) {
    const comparison = comparisonByCell.get(cell.worldId + '|' + cell.opponentPolicyIdentity.id);
    assert.ok(comparison, 'every R395 world-policy cell must retain its Engine trace');
    assert.equal(comparison.metadata.syntheticOnly, true);
    assert.equal(comparison.traces.length, 1);
    const firstResponse = comparison.traces[0].events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_ID
    );
    assert.ok(firstResponse, 'the simulated Assassin must execute its legal Venom Rend response');
    assert.equal(firstResponse.skill, 'Venom Rend');
    const expectedPolicy = cell.opponentPolicyIdentity.id === descriptor.id
      ? descriptor
      : cell.opponentPolicyIdentity.id === baselineDescriptor.id ? baselineDescriptor : null;
    assert.ok(expectedPolicy,
      'every world-policy cell must retain exactly the scheduled baseline or R395 identity');
    assert.equal(cell.opponentPolicyIdentity.version, expectedPolicy.version);
    assert.equal(cell.opponentPolicyIdentity.configSha256, expectedPolicy.configSha256);
    const expectedTarget = expectedPolicy === descriptor ? ROOT_ID : FRONT_ID;
    assert.equal(firstResponse.targetId, expectedTarget,
      'the R395 rollout must compose Poison and maxHP rider targeting; matched R376 retains the low-HP control');
    const beforeRoot = firstResponse.stateBeforeSnapshot.find(unit => String(unit.id) === ROOT_ID);
    const beforeLowHp = firstResponse.stateBeforeSnapshot.find(unit => String(unit.id) === LOW_HP_ID);
    const beforeFront = firstResponse.stateBeforeSnapshot.find(unit => String(unit.id) === FRONT_ID);
    assert.ok(beforeRoot && beforeRoot.poisonTurns > 0 && beforeRoot.poisoned === true,
      'ROOT must be Poisoned in the same-world, same-decision public state');
    assert.ok(beforeLowHp && beforeLowHp.poisonTurns > 0 && beforeLowHp.poisoned === true,
      'LOW_HP must also be Poisoned so R395 must apply the max-HP rank within the subset');
    assert.ok(beforeFront && !(beforeFront.poisonTurns > 0) && beforeFront.poisoned !== true,
      'FRONT remains unpoisoned as the low-HP matched R376 control');
    assert.ok(beforeRoot.maxHP > beforeLowHp.maxHP,
      'ROOT must have greater current maxHP than the other Poisoned legal target');
    const outcome = cell.candidateOutcomes[0];
    assert.equal(outcome.candidateHandle, 'candidate:0');
    assert.equal(outcome.complete, true);
    assert.equal(outcome.terminal, true);
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(outcome.continuationReceipt));
    assert.equal(outcome.continuationReceipt.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.id);
  }
}

console.log(
  'R395 compound target-value policy passed: direct Poison/maxHP, shield, Final Sentence, unknown-state fallback, identity and restore contracts; 2-world × 2-policy R824 Engine rollout produced four complete receipts. Simulator assumptions only.'
);
