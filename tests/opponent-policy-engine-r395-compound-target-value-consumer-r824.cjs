'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const SkillRules = global.__require('src/core/skill_rules.js');

const POLICY_SEED = 39501;
const DIGEST = value => String(value).repeat(64);

// End-to-end R824 integration: both policies receive the same own root
// candidate and the same two source-state worlds. The only policy delta is
// the R395 rider-conditioned target preference used on the Assassin response.
{
  const ROOT_ID = 'r824-r395-owner-root';
  const ENEMY_ID = 'r824-r395-assassin-responder';
  const FRONT_ID = 'r824-r395-front-unpoisoned';
  const LOW_HP_ID = 'r824-r395-low-hp-unpoisoned';
  const FIXTURE_EVIDENCE =
    'TEST-ONLY synthetic R824 R395 poison-synergy world; not observed opponent behavior or source-backed legality evidence';

  function makeR395Combatant({ id, side, className, position, hp, attackCore, attackEquipment = 0 }) {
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

  function makeR395Scenario(scenarioId, enemyAttackEquipment) {
    const initialState = [
      makeR395Combatant({
        id: ROOT_ID, side: 'ally', className: 'Paladin', position: 2,
        hp: 100000, attackCore: 8000
      }),
      makeR395Combatant({
        id: ENEMY_ID, side: 'enemy', className: 'Assassin', position: 1,
        hp: 26000, attackCore: 3000, attackEquipment: enemyAttackEquipment
      }),
      makeR395Combatant({
        id: FRONT_ID, side: 'ally', className: 'Paladin', position: 1,
        hp: 1, attackCore: 100
      }),
      makeR395Combatant({
        id: LOW_HP_ID, side: 'ally', className: 'Paladin', position: 3,
        hp: 10000, attackCore: 100
      })
    ];
    const poisonedRoot = initialState.find(unit => String(unit.id) === ROOT_ID);
    poisonedRoot.poisonTurns = 3;
    poisonedRoot.poisoned = true;
    const poisonedLowerMaxHp = initialState.find(unit => String(unit.id) === LOW_HP_ID);
    poisonedLowerMaxHp.poisonTurns = 3;
    poisonedLowerMaxHp.poisoned = true;
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 82471 + enemyAttackEquipment,
      initialActorId: ROOT_ID,
      initiativeOrder: [ROOT_ID, ENEMY_ID, FRONT_ID, LOW_HP_ID],
      initialStateCluster: 'r824-r395-poison-synergy',
      syntheticOnly: true,
      initialState
    };
  }

  const scenarios = [
    makeR395Scenario('r824-r395-poison-standard', 0),
    makeR395Scenario('r824-r395-poison-equipped-world', 200)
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
    const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
    const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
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
  const rootCandidates = runner.validateActionSet(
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
    rootStateSha256: runner.hashJson(scenarios[0].initialState),
    candidateSetSha256: runner.hashJson(rootCandidates),
    candidateCount: rootCandidates.length
  };
  const legalActionProviderIdentity = {
    id: 'r824-r395-synthetic-legal-action-provider',
    version: 'v1',
    configSha256: runner.hashJson({
      root: 'Slash',
      opponent: 'Venom Rend',
      opponentCost: SkillRules.getSkill('Venom Rend').cost,
      targetIds: [ROOT_ID, FRONT_ID, LOW_HP_ID]
    })
  };
  const beliefProviderIdentity = {
    id: 'r824-r395-synthetic-poison-state-worlds',
    version: 'v1',
    configSha256: DIGEST('8'),
    sourceSha256: DIGEST('9')
  };
  const baseline = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r395-r376-venom-target-control',
    version: 'r376-r395-control-v1',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Venom Rend'], targetType: 'st_low' }
  });
  const compound = Ensemble.createR395CompoundTargetValuePolicyDescriptor({
    id: 'r824-r395-compound-target-value',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Venom Rend'], targetType: 'st_low' }
  });

  const comparisons = [];
  const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
  let evaluation;
  try {
    runner.runCounterfactualActionComparison = function captureR395Comparison(args) {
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
      // The R395 opponent is an Assassin (not the Inquisitor Chaos Recovery case); allow its three-ally fixture to reach a full terminal receipt.
      horizonPlies: 32,
      maxCandidates: 1,
      maxCells: 4,
      maxTotalBranches: 4
    });
  } finally {
    runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
  }

  assert.deepEqual(evaluation.evaluation.coverage, {
    expectedCellCount: 4,
    completedCellCount: 4,
    missingCellKeys: [],
    gridComplete: true
  }, 'R824 R395 Engine cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
  assert.equal(evaluation.evaluation.worldCells.length, 4);
  assert.equal(comparisons.length, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.expectedReceiptCount, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount, 4);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
  assert.equal(evaluation.evaluation.continuationReceiptCoverage.omittedCellReceiptCount, 0);

  const comparisonByCell = new Map(comparisons.map(row =>
    [row.scenarioId + '|' + row.policyId, row.comparison]
  ));
  for (const cell of evaluation.evaluation.worldCells) {
    const scenario = scenarios.find(row => row.scenarioId === cell.worldId
      || (cell.worldId.includes('standard') && row === scenarios[0])
      || (cell.worldId.includes('equipped') && row === scenarios[1]));
    assert.ok(scenario, 'each R395 world-policy cell must retain its exact starting scenario');
    const comparison = comparisonByCell.get(
      scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id
    );
    assert.ok(comparison, 'every R395 world-policy cell must retain its Engine trace');
    assert.equal(comparison.metadata.syntheticOnly, true);
    assert.equal(comparison.traces.length, 1);
    const firstResponse = comparison.traces[0].events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_ID
    );
    assert.ok(firstResponse, 'the simulated Assassin must execute its legal Venom Rend response');
    assert.equal(firstResponse.skill, 'Venom Rend');
    const expectedTarget = cell.opponentPolicyIdentity.id === compound.id ? ROOT_ID : FRONT_ID;
    assert.equal(firstResponse.targetId, expectedTarget,
      'R395 must narrow to known Poison targets then select the greater canonical maxHP rider; R376 retains the low-HP unpoisoned target');
    if (expectedTarget === ROOT_ID) {
      const beforeRoot = firstResponse.stateBeforeSnapshot.find(unit => String(unit.id) === ROOT_ID);
      const beforeLowerMaxHp = firstResponse.stateBeforeSnapshot.find(unit => String(unit.id) === LOW_HP_ID);
      assert.ok(beforeRoot && beforeRoot.poisonTurns > 0 && beforeRoot.poisoned === true,
        'the selected R395 target must carry same-world, same-decision public Poison state');
      assert.ok(beforeLowerMaxHp && beforeLowerMaxHp.poisonTurns > 0 && beforeLowerMaxHp.poisoned === true,
        'the alternative lower-maxHP target is also poisoned, so the compound choice exercises R388 rather than only R384');
      assert.ok(beforeRoot.maxHP > beforeLowerMaxHp.maxHP,
        'the Engine trace must contain two poisoned candidates with distinct current maxHP values');
    }
    assert.equal(cell.candidateOutcomes[0].candidateHandle, 'candidate:0');
    assert.equal(cell.candidateOutcomes[0].complete, true);
    assert.equal(cell.candidateOutcomes[0].terminal, true);
    const receipt = cell.candidateOutcomes[0].continuationReceipt;
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(receipt));
    assert.equal(receipt.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.id);
  }
}


console.log(
  'R395 R824 consumer contract passed: compound target preference is executed in both Engine world-policy cells; current root candidates, target choices and continuation receipts remain bound. Synthetic simulator assumptions only.'
);
