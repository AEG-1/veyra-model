'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

// Install the maintained module bridge before loading the R369 pipeline.
global.__nativeRequire = require;
global.nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const Learning = require('../training/pipeline/engine_selfplay_learning.js');
const PolicyRuntime = require('../src/strategy/policy_runtime.js');
const OwnerPrivateActionValueResearch = require('../training/pipeline/owner_private_action_value_research.js');

assert.match(OwnerPrivateActionValueResearch.PROVIDER_CONFIG_SHA256, /^[a-f0-9]{64}$/);

// The fixture and assertions below call the public maintained R244 runner;
// every action outcome is produced by the R369 counterfactual Engine.
  // Exercise the public R244 research runner against the maintained R369
  // counterfactual Engine. Unlike the schema fixture above, this invocation
  // generates every candidate label from actual deterministic Engine
  // transitions, then evaluates the fitted model and frozen public R455
  // selector on disjoint held-out roots.
  {
    const R244EngineEffects = require('../src/core/effects.js');
    const R244Counterfactual = require('../src/strategy/strategic_counterfactual_runner.js');
    const activeFixtureSkills = ['Power Slash', 'Slash'];
    const providerId = 'r244-plan07-engine-action-domain-fixture';
    const providerConfigSha256 = Learning.digest({
      schema: 'veyra.r244.plan07.synthetic_engine_action_domain.v1',
      className: 'Warrior',
      activeSkills: activeFixtureSkills,
      excludedSkills: ['Ironclad Strike', 'Warrior Aura'],
      resourcePolicy: 'explicit-40-token-ledger-with-no-inferred-gain'
    });
    const declaredAttackSkills = R244Counterfactual.listCatalogAttackSkills('Warrior');
    const declaredNativeSkills = R244Counterfactual.listCatalogNativeActionSkills('Warrior');
    assert.deepEqual(declaredAttackSkills,
      ['Ironclad Strike', 'Power Slash', 'Slash', 'Warrior Aura']);
    assert.deepEqual(declaredNativeSkills, [],
      'the Warrior fixture has no non-attack native support action');

    const fixtureLegalActionsProvider = (roster, actorId) => {
      const actor = roster.find(unit => String(unit.id) === String(actorId));
      if (!actor || actor.class !== 'Warrior') {
        throw new Error('R244 synthetic action fixture expects a maintained Engine Warrior actor');
      }
      const eligibleTargetIds = roster
        .filter(unit => String(unit.side) !== String(actor.side)
          && unit.alive === true && Number(unit.hp) > 0)
        .map(unit => String(unit.id)).sort();
      const actions = [];
      for (const skillName of activeFixtureSkills) {
        for (const targetId of eligibleTargetIds) {
          const action = {
            actionId: 'r244-' + String(actor.id) + '-' + skillName.replace(/[^a-z0-9]+/gi, '-') + '-' + targetId,
            actorId: String(actor.id),
            skill: skillName,
            targetId
          };
          if (skillName === 'Power Slash') {
            action.tokenTransition = {
              cost: 9,
              gain: 0,
              max: actor.tokensMax,
              costPhase: 'after_action',
              gainPhase: 'after_action',
              gainOnlyIfActorAlive: true
            };
            action.tokenTransitionEvidence =
              'synthetic fixture explicitly supplies the capture-consistent Power Slash cost of 9; it does not infer a token gain';
          }
          actions.push(action);
        }
      }
      const excludedSkills = declaredAttackSkills
        .filter(skillName => !activeFixtureSkills.includes(skillName))
        .map(skillName => ({
          skillName,
          status: 'excluded',
          reason: 'not_in_synthetic_fixture_action_inventory',
          evidence: 'the offline fixture declares only Power Slash and Slash in this actor action inventory; this is not a live availability claim'
        }));
      const excludedNativeActions = declaredNativeSkills.map(skillName => ({
        skillName,
        status: 'excluded',
        reason: 'no_native_support_actions_in_synthetic_fixture',
        evidence: 'the Warrior fixture supplies attack candidates only; no support action is inferred'
      }));
      const excludedUnits = roster
        .filter(unit => !eligibleTargetIds.includes(String(unit.id)))
        .map(unit => ({
          unitId: String(unit.id),
          reason: String(unit.side) === String(actor.side)
            ? 'same_side_not_attackable' : 'not_a_living_opposing_target',
          evidence: 'the exact synthetic roster partitions every non-target combatant from the eligible opposing target set'
        }));
      return {
        complete: true,
        evidence: 'synthetic-only fixture action domain; candidate identity and every catalog exclusion are explicit',
        actions,
        coverage: {
          actionSetCompleteness: 'complete',
          unresolvedAvailabilityGateCount: 0,
          evaluatedUnitIds: roster.map(unit => String(unit.id)).sort(),
          eligibleTargetIds,
          excludedUnits,
          declaredSkillNames: declaredAttackSkills.slice(),
          skillNames: activeFixtureSkills.slice(),
          excludedSkills,
          unresolvedSkills: [],
          unresolvedNativeActions: [],
          partiallyRestrictedSkills: [],
          declaredNativeActionNames: declaredNativeSkills.slice(),
          nativeActionNames: [],
          excludedNativeActions,
          nativeActionTargetCoverage: []
        }
      };
    };
    const makeR244Policy = id => Object.freeze({
      id,
      version: 'r244-engine-fixture-v1',
      configSha256: Learning.digest({ schema: 'veyra.r244.plan07.policy-fixture.v1', id }),
      selectAction: () => 'candidate:0'
    });
    const continuationPolicy = makeR244Policy('r244-engine-fixture-continuation');
    const gameManagedPolicy = makeR244Policy('r244-engine-fixture-opponent');

    const makeR244ScenarioPair = (split, clusterIndex) => {
      const clusterId = 'r244-' + split + '-root-cluster-' + clusterIndex;
      const allyId = clusterId + '-ally';
      const enemyId = clusterId + '-enemy';
      const attackCore = 1000 + (clusterIndex * 10);
      const enemyMaxHP = 20000 + (clusterIndex * 100);
      const initialState = [
        R244EngineEffects.makeCombatant({
          id: allyId,
          side: 'ally',
          class: 'Warrior',
          maxHP: 2000,
          hp: 2000,
          shield: 0,
          resource: 0,
          resourceMax: 100,
          advancedResourceName: 'Rage',
          tokens: 40,
          tokensMax: 40,
          attackCore,
          attackEquipment: 0,
          petAttackContribution: 0,
          defenseCore: 1000,
          defenseEquipment: 0,
          petDefenseContribution: 0,
          petDefenseRaw: 0,
          critChance: 0,
          critMultiplier: 2,
          retaliationCritChance: 0,
          retaliationCritMultiplier: 2,
          evadeChance: 0,
          armorPenBuff: 0,
          miracleThreadHealCut: 0,
          oathShieldCooldown: 0,
          position: 1
        }),
        R244EngineEffects.makeCombatant({
          id: enemyId,
          side: 'enemy',
          class: 'Warrior',
          maxHP: enemyMaxHP,
          hp: enemyMaxHP,
          shield: 0,
          resource: 0,
          resourceMax: 100,
          advancedResourceName: 'Rage',
          tokens: 40,
          tokensMax: 40,
          attackCore,
          attackEquipment: 0,
          petAttackContribution: 0,
          defenseCore: 50,
          defenseEquipment: 0,
          petDefenseContribution: 0,
          petDefenseRaw: 0,
          critChance: 0,
          critMultiplier: 2,
          retaliationCritChance: 0,
          retaliationCritMultiplier: 2,
          evadeChance: 0,
          armorPenBuff: 0,
          miracleThreadHealCut: 0,
          oathShieldCooldown: 0,
          position: 1
        })
      ];
      return [1, 2].map(seed => ({
        scenarioId: clusterId + ':seed:' + seed,
        sourceMatchId: clusterId,
        sourceMatchStartedAtMs: 1000,
        sourceMatchFinalAtMs: 5000,
        scenarioStartedAtMs: 2000 + seed,
        initialStateCluster: clusterId,
        initialState: structuredClone(initialState),
        initialActorId: allyId,
        initiativeOrder: [allyId, enemyId],
        randomSeed: clusterIndex * 10 + seed,
        syntheticOnly: true
      }));
    };
    const trainingScenarios = [];
    const evaluationScenarios = [];
    for (let index = 0; index < 10; index += 1) {
      trainingScenarios.push(...makeR244ScenarioPair('training', index));
    }
    for (let index = 0; index < 2; index += 1) {
      evaluationScenarios.push(...makeR244ScenarioPair('evaluation', index));
    }

    const realEngineResearchRun = OwnerPrivateActionValueResearch.runOwnerPrivateActionValueResearch({
      trainingScenarios,
      evaluationScenarios,
      legalActionsProvider: fixtureLegalActionsProvider,
      legalActionProviderId: providerId,
      legalActionProviderConfigSha256: providerConfigSha256,
      continuationPolicy,
      gameManagedPolicy,
      candidateSetMode: 'complete_catalog_only',
      candidatePolicyVersion: 'r244-plan07-heldout-engine-v1',
      actionOracleOptions: {
        searchPlies: 2,
        nodeBudget: 8,
        maxPlies: 6,
        maxCandidates: 2,
        maxTotalBranches: 64
      },
      tournamentOptions: {
        maxPlies: 6,
        maxPairs: 64
      },
      wprTrainingOptions: {
        epochs: 30,
        learningRate: 0.05,
        lambda: 0.01
      }
    });
    assert.equal(realEngineResearchRun.result.schema, 'veyra.engine_learning_pipeline_r369.v1');
    assert.equal(realEngineResearchRun.result.provenance.kind, 'engine_self_play');
    assert.equal(realEngineResearchRun.result.provenance.humanActionLabels, false);
    assert.equal(realEngineResearchRun.result.provenance.historicalWinnerLabel, false);
    assert.equal(realEngineResearchRun.result.releaseGates.sourceBackedTraining, false);
    assert.equal(realEngineResearchRun.result.releaseGates.productionSubmission, false);
    assert.equal(realEngineResearchRun.result.training.initialStateClusterCount, 10);
    assert.equal(realEngineResearchRun.result.training.oracleRows, 10);
    assert.equal(realEngineResearchRun.result.training.actionDomain.completeRows, 10);
    assert.equal(realEngineResearchRun.result.evaluation.initialStateClusterCount, 2);
    assert.equal(realEngineResearchRun.result.evaluation.oracleRows, 2);
    assert.equal(realEngineResearchRun.result.evaluation.actionDomain.completeRows, 2);

    const actualModel = realEngineResearchRun.modelArtifact.model;
    assert.equal(actualModel.kind, 'engine_action_value');
    assert.equal(actualModel.version, 6);
    assert.equal(actualModel.featureNames.length,
      PolicyRuntime.OWNER_PRIVATE_ACTION_COMPLETE_FEATURE_NAMES.length);
    assert.equal(actualModel.trainingInitialStateClusters.length, 10);
    assert.equal(realEngineResearchRun.result.evaluation.actionValue.stateCount, 2);
    assert.ok(Number.isFinite(realEngineResearchRun.result.evaluation.actionValue.top1OptimalActionRate));
    assert.ok(Number.isFinite(realEngineResearchRun.result.evaluation.actionValue.meanTerminalUtilityRegret));
    assert.ok(Number.isFinite(realEngineResearchRun.result.evaluation.actionValue.meanPairedTerminalUtilityRegret));
    assert.ok(Number.isFinite(realEngineResearchRun.result.evaluation.actionValue.pairwiseActionRankingAccuracy));

    const pairedR455 = realEngineResearchRun.pairedPublicR455Baseline;
    assert.equal(realEngineResearchRun.baselineDisposition.status, 'paired_complete');
    assert.equal(realEngineResearchRun.baselineDisposition.expectedRootCount, 2);
    assert.equal(realEngineResearchRun.baselineDisposition.completeCandidateRootCount, 2);
    assert.equal(realEngineResearchRun.baselineDisposition.incompleteCandidateRootCount, 0);
    assert.equal(pairedR455.rootCount, 2);
    assert.equal(pairedR455.candidateSetCoverage.completeRootCount, 2);
    assert.equal(pairedR455.candidateSetCoverage.incompleteRootCount, 0);
    assert.equal(pairedR455.selection.attemptCount, 2);
    assert.equal(pairedR455.selection.selectedCount, 2);
    assert.equal(pairedR455.selection.observedSynchronousOutcomeCount, 2);
    assert.equal(pairedR455.selection.completeCandidateSetOutcomeCount, 2);
    assert.equal(pairedR455.selection.illegalSelectionDenominator, 2);
    const pinnedR455Summary = realEngineResearchRun.result.evaluation.decisionBaselines.find(
      row => row.policy.id === OwnerPrivateActionValueResearch.R455_BASELINE_ID
        && row.policy.version === PolicyRuntime.MODEL_ID
        && row.policy.configSha256 === PolicyRuntime.MODEL_SHA256
    );
    assert.ok(pinnedR455Summary);
    assert.equal(pinnedR455Summary.rootCount, 2);
    assert.equal(pinnedR455Summary.selection.selectedCount, 2);
    assert.equal(pinnedR455Summary.selection.completeCandidateSetOutcomeCount, 2);
    assert.ok(Number.isFinite(pinnedR455Summary.top1.rate));
    assert.ok(Number.isFinite(pinnedR455Summary.normalizedRegret.mean));

    const realEnginePrivateRuntime =
      OwnerPrivateActionValueResearch.createOwnerPrivateActionValueResearchRuntime(realEngineResearchRun);
    assert.equal(realEnginePrivateRuntime.activation, 'explicit_opt_in_research_only');
    assert.equal(realEnginePrivateRuntime.defaultR455RuntimeChanged, false);
    assert.equal(realEnginePrivateRuntime.productionSubmissionEligible, false);
    assert.equal(realEnginePrivateRuntime.modelArtifact.model.modelSha256, actualModel.modelSha256);
    assert.equal(PolicyRuntime.getCompactPolicyInfo().featureCount, 66,
      'the real R369 private run leaves the public R455 model as the default');
  }


console.log('R244 owner-private action-value real Engine training/evaluation passed');
