'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const Runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const SkillRules = global.__require('src/core/skill_rules.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');

const ACTOR_ID = 'ally-paladin-1';
const ROOT_SKILL = 'Slash';
const HYPOTHESIS_SKILL = 'Power Slash';
const RESPONSE_SKILL = 'Judgment Bash';
const EVIDENCE = 'Synthetic full-dimension R824 capacity fixture; not source legality, R509 acceptance, WPR qualification or live-action authority.';
const DIGEST = value => String(value).repeat(64);
const BENCHMARK_MANIFEST = JSON.parse(fs.readFileSync(path.join(__dirname,
  'fixtures/r824-multiworld-rollout-benchmark-r1389.json'), 'utf8'));
assert.equal(BENCHMARK_MANIFEST.schema, 'veyra.r824_multiworld_rollout_benchmark_manifest.r1389.v1');
assert.equal(BENCHMARK_MANIFEST.qualification, 'synthetic_capacity_diagnostic_only');
assert.equal(BENCHMARK_MANIFEST.mechanicsWorlds.length, 2);
assert.equal(BENCHMARK_MANIFEST.responsePolicies.length, 8);
assert.deepEqual(BENCHMARK_MANIFEST.controlledActorHpByBand, [120, 145, 170, 195]);
assert.equal(BENCHMARK_MANIFEST.primaryOpponentAttackCore, 30);
assert.equal(BENCHMARK_MANIFEST.preparedRootReuseProbe.controlledActorHp, 400);
assert.ok(BENCHMARK_MANIFEST.preparedRootReuseProbe.controlledActorHp
  > BENCHMARK_MANIFEST.controlledActorHpByBand.at(-1),
'prepared-root reuse must remain outside the bounded primary actor-HP population');
assert.ok(BENCHMARK_MANIFEST.preparedRootReuseProbe.controlledActorHp
  < (32 / 2) * BENCHMARK_MANIFEST.primaryOpponentAttackCore,
'prepared-root reuse actor HP must remain terminalizable within the 32-ply horizon even if only one opponent acts per response phase');
assert.deepEqual(BENCHMARK_MANIFEST.preparedRootReuseProbe.stateWorldIndices, [0, 1, 2, 3]);
assert.deepEqual(BENCHMARK_MANIFEST.decisionChoiceProbe.expectedTerminalUtilities, [0, 0, 1]);
assert.equal(BENCHMARK_MANIFEST.decisionChoiceProbe.pairedWorldCount, 2);
assert.deepEqual(Object.keys(BENCHMARK_MANIFEST.workloads).sort(),
  ['stress', 'typical', 'typicalFullHorizon'].sort());
const ENGINE_MODULE_REGISTRY = JSON.parse(fs.readFileSync(path.join(__dirname,
  '..', 'build', 'module-registry.json'), 'utf8'));
assert.equal(ENGINE_MODULE_REGISTRY.schema, BENCHMARK_MANIFEST.engineIdentity.moduleRegistrySchema);
assert.equal(ENGINE_MODULE_REGISTRY.engine.version, BENCHMARK_MANIFEST.engineIdentity.version);
assert.ok(Array.isArray(ENGINE_MODULE_REGISTRY.modules));
const coreEngineModule = ENGINE_MODULE_REGISTRY.modules.find(module => module.id === 'src/core/engine.js');
assert.ok(coreEngineModule && Number.isSafeInteger(coreEngineModule.bytes)
  && typeof coreEngineModule.sha256 === 'string',
  'generated R508 registry must identify the maintained core Engine module');
const ENGINE_BUILD_IDENTITY = {
  version: ENGINE_MODULE_REGISTRY.engine.version,
  bundleBytes: ENGINE_MODULE_REGISTRY.engine.bytes,
  bundleSha256: ENGINE_MODULE_REGISTRY.engine.sha256,
  parentSha256: ENGINE_MODULE_REGISTRY.engine.parentSha256,
  moduleRegistrySchema: ENGINE_MODULE_REGISTRY.schema,
  moduleRegistrySha256: Runner.hashJson(ENGINE_MODULE_REGISTRY),
  moduleCount: ENGINE_MODULE_REGISTRY.modules.length,
  coreEngineModule: {
    id: coreEngineModule.id,
    bytes: coreEngineModule.bytes,
    sha256: coreEngineModule.sha256
  }
};
const BENCHMARK_MANIFEST_SHA256 = Runner.hashJson(BENCHMARK_MANIFEST);

function fighter(id, side, position, attackEquipment, hp, defenseCore = 5, attackCore = 10000) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: 'Paladin',
    position,
    hp,
    maxHP: Math.max(100, hp),
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: 'Oath',
    resource: 100,
    resourceMax: 100,
    armorPenBuff: 0,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    attackCore,
    attackEquipment,
    petAttackContribution: 0,
    defenseCore,
    defenseEquipment: 0,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}

function makeStateScenario(stateIndex, mechanicsId) {
  const equipment = (stateIndex % 8) * 50;
  const hpBand = Math.floor(stateIndex / 8);
  const hpOffset = hpBand * 25;
  const controlledActorHp = BENCHMARK_MANIFEST.controlledActorHpByBand[hpBand];
  const initialState = [];
  const initiativeOrder = [];

  for (let position = 1; position <= 5; position += 1) {
    const allyId = 'ally-paladin-' + position;
    const enemyId = 'enemy-paladin-' + position;
    // Primary worlds retain bounded controlled-actor HP strata. A second
    // living ally makes the target-selection exposure depend on that HP.
    const allyHp = position === 1 ? controlledActorHp
      : position === 2 ? 160 : 0;
    const enemyHp = position <= 3 ? 100 + position * 10 + hpOffset : 0;
    initialState.push(fighter(allyId, 'ally', position, 0, allyHp));
    initialState.push(fighter(enemyId, 'enemy', position, equipment, enemyHp, 5,
      BENCHMARK_MANIFEST.primaryOpponentAttackCore));
    initiativeOrder.push(allyId, enemyId);
  }

  const suffix = String(stateIndex + 1).padStart(2, '0');
  const scenarioId = 'r824-scale-mechanics-' + mechanicsId + '-state-' + suffix;
  return {
    scenarioId,
    sourceMatchId: 'r824-full-product-paired-state-' + suffix,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    benchmarkStateIndex: stateIndex,
    benchmarkHpBand: hpBand,
    benchmarkEquipmentLevel: equipment,
    benchmarkControlledActorHpBand: hpBand,
    benchmarkControlledActorHp: controlledActorHp,
    randomSeed: BENCHMARK_MANIFEST.stateSeedBase + stateIndex,
    initialActorId: ACTOR_ID,
    initiativeOrder,
    initialStateCluster: 'r824-full-product-synthetic-cluster-' + suffix,
    syntheticOnly: true,
    initialState
  };
}

const declaredSkillNames = Runner.listCatalogAttackSkills('Paladin');
const declaredNativeActionNames = Runner.listCatalogNativeActionSkills('Paladin');
assert.ok(declaredSkillNames.includes(ROOT_SKILL));
assert.ok(declaredSkillNames.includes(HYPOTHESIS_SKILL));
assert.ok(declaredSkillNames.includes(RESPONSE_SKILL));

const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
  skillName,
  status: 'excluded',
  reasonCode: 'R824_SCALE_SYNTHETIC_NATIVE_ACTION_EXCLUSION',
  reason: 'The full-dimension capacity fixture isolates attack continuations.',
  evidence: EVIDENCE
}));

function createLegalActionsProvider() {
  return function legalActionsProvider(roster, currentActorId, context = {}) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('full-dimension fixture received an unknown actor');

    const eligibleTargetIds = roster
      .filter(unit => unit.slotVacant !== true
        && unit.side !== actor.side
        && unit.alive === true
        && unit.hp > 0)
      .map(unit => String(unit.id))
      .sort();
    const eligibleSet = new Set(eligibleTargetIds);
    const excludedUnits = roster
      .filter(unit => !eligibleSet.has(String(unit.id)))
      .map(unit => ({
        unitId: String(unit.id),
        reasonCode: 'R824_SCALE_TARGET_NOT_LIVING_OR_SAME_SIDE',
        reason: 'The unit is defeated, vacant or on the acting unit side.',
        evidence: EVIDENCE
      }));

    const isRootActor = String(currentActorId) === ACTOR_ID;
    const hypothesisMechanics = String(context.scenarioId || '')
      .includes('mechanics-power-slash');
    const skillNames = isRootActor
      ? (hypothesisMechanics ? [ROOT_SKILL, HYPOTHESIS_SKILL] : [ROOT_SKILL])
      : [ROOT_SKILL, RESPONSE_SKILL];
    const availableSkills = new Set(skillNames);
    const excludedSkills = declaredSkillNames
      .filter(skillName => !availableSkills.has(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: isRootActor && skillName === HYPOTHESIS_SKILL
          ? 'R824_SCALE_MECHANICS_HYPOTHESIS_SKILL_GATE'
          : 'R824_SCALE_SYNTHETIC_SKILL_SCOPE',
        reason: isRootActor && skillName === HYPOTHESIS_SKILL
          ? 'This mechanics world does not enable the optional Power Slash candidate family.'
          : 'This actor fixture exposes only its selected synthetic attack skill.',
        evidence: EVIDENCE
      }));

    const actions = [];
    for (const skillName of skillNames) {
      const skill = SkillRules.getSkill(skillName);
      if (skill.kind !== 'atk') throw new Error('R824 scale fixture skill must remain an attack');
      const cost = Number.isSafeInteger(skill.cost) ? skill.cost : 0;
      for (const targetId of eligibleTargetIds) {
        actions.push({
          actionId: 'r824-full-product:' + String(currentActorId) + ':' + skillName + ':' + targetId,
          actorId: String(currentActorId),
          skill: skillName,
          kind: 'atk',
          targetId,
          cost,
          turnBonus: 1,
          ...(cost > 0 ? {
            tokenTransition: {
              cost,
              gain: 0,
              max: actor.tokensMax,
              costPhase: 'after_action',
              gainPhase: 'after_action',
              gainOnlyIfActorAlive: true
            },
            tokenTransitionEvidence: EVIDENCE
          } : {})
        });
      }
    }

    return {
      complete: true,
      evidence: EVIDENCE,
      coverage: {
        evaluatedUnitIds: roster.map(unit => String(unit.id)),
        eligibleTargetIds,
        excludedUnits,
        declaredSkillNames,
        skillNames,
        excludedSkills,
        unresolvedSkills: [],
        declaredNativeActionNames,
        nativeActionNames: [],
        excludedNativeActions: structuredClone(excludedNativeActions),
        unresolvedNativeActions: [],
        nativeActionTargetCoverage: [],
        actionSetCompleteness: 'complete',
        trainingEligible: false,
        winProbabilityEligible: false,
        fixtureQualification: 'synthetic_test_only'
      },
      actions
    };
  };
}

const legalActionsProvider = createLegalActionsProvider();
const stateWorldCountPerMechanics = BENCHMARK_MANIFEST.actorStateWorldsPerMechanics;
const mechanicsWorlds = BENCHMARK_MANIFEST.mechanicsWorlds;

const worlds = [];
const verifiedRootCandidateSetsByWorld = [];
for (let stateIndex = 0; stateIndex < stateWorldCountPerMechanics; stateIndex += 1) {
  const pairedBaseline = makeStateScenario(stateIndex, 'baseline');
  const pairedHypothesis = makeStateScenario(stateIndex, 'power-slash');
  assert.deepEqual(pairedBaseline.initialState, pairedHypothesis.initialState,
    'paired mechanics worlds must share the exact same actor-state starting roster');
  assert.equal(pairedBaseline.randomSeed, pairedHypothesis.randomSeed,
    'paired mechanics worlds must share the same deterministic seed');

  for (const mechanics of mechanicsWorlds) {
    const scenario = mechanics.enablesPowerSlash ? pairedHypothesis : pairedBaseline;
    const worldId = scenario.scenarioId;
    const provided = legalActionsProvider(
      structuredClone(scenario.initialState),
      ACTOR_ID,
      { scenarioId: scenario.scenarioId, phase: 'r824_full_dimension_root_preflight' }
    );
    assert.equal(provided.complete, true);
    assert.equal(provided.coverage.eligibleTargetIds.length, 3);
    assert.equal(provided.actions.length, mechanics.rootCandidateCount);
    assert.equal(provided.coverage.skillNames.length, mechanics.enablesPowerSlash ? 2 : 1);

    const legalActions = Runner.validateActionSet(scenario.initialState, ACTOR_ID, provided);
    assert.equal(legalActions.length, mechanics.rootCandidateCount);
    assert.equal(legalActions.filter(action => action.skill === ROOT_SKILL).length, 3);
    assert.equal(legalActions.filter(action => action.skill === HYPOTHESIS_SKILL).length,
      mechanics.enablesPowerSlash ? 3 : 0);

    worlds.push({
      worldId,
      scenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824/full-dimension/' + worldId,
      evidenceSha256: DIGEST(mechanics.enablesPowerSlash ? 'b' : 'a')
    });
    verifiedRootCandidateSetsByWorld.push({
      worldId,
      legalActions,
      candidateSetSha256: Runner.hashJson(legalActions),
      hypothesisTrace: mechanics.hypothesisTrace
    });
  }
}
assert.equal(worlds.length, stateWorldCountPerMechanics * mechanicsWorlds.length);
assert.equal(verifiedRootCandidateSetsByWorld.length, worlds.length);
assert.equal(worlds[0].worldId, 'r824-scale-mechanics-baseline-state-01');
const primaryControlledActorHp = [...new Set(worlds
  .filter(world => world.worldId.includes('-mechanics-baseline-'))
  .map(world => world.scenario.benchmarkControlledActorHp))];
assert.deepEqual(primaryControlledActorHp, BENCHMARK_MANIFEST.controlledActorHpByBand,
  'primary worlds must span the manifest-pinned bounded controlled-actor HP bands');
assert.ok(primaryControlledActorHp[0] >= 100 && primaryControlledActorHp.at(-1) <= 250,
  'primary controlled-actor HP must remain bounded rather than using the reuse probe health');
for (const mechanics of mechanicsWorlds) {
  const stateWorlds = worlds.filter(world => world.worldId.includes('mechanics-' + mechanics.id + '-'));
  assert.equal(stateWorlds.length, stateWorldCountPerMechanics);
  assert.equal(new Set(stateWorlds.map(world => Runner.hashJson(world.scenario.initialState))).size,
    stateWorldCountPerMechanics, mechanics.id + ' must enumerate genuinely distinct paired starting states');
  assert.equal(new Set(stateWorlds.map(world => world.scenario.randomSeed)).size,
    stateWorldCountPerMechanics, mechanics.id + ' must use unique actor-state seeds');
}
for (let stateIndex = 0; stateIndex < stateWorldCountPerMechanics; stateIndex += 1) {
  const suffix = String(stateIndex + 1).padStart(2, '0');
  const baseline = worlds.find(world => world.worldId === 'r824-scale-mechanics-baseline-state-' + suffix);
  const hypothesis = worlds.find(world => world.worldId === 'r824-scale-mechanics-power-slash-state-' + suffix);
  assert.ok(baseline && hypothesis);
  assert.deepEqual(baseline.scenario.initialState, hypothesis.scenario.initialState,
    'paired mechanics alternatives must share the same controlled and opponent starting state');
  assert.equal(baseline.scenario.randomSeed, hypothesis.scenario.randomSeed);
  assert.equal(baseline.scenario.initialStateCluster, hypothesis.scenario.initialStateCluster);
}

function createDecisionPointIdentity(world, candidateSet) {
  return {
    schema: Ensemble.DECISION_POINT_SCHEMA,
    actorId: ACTOR_ID,
    side: 'ally',
    decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
    rootStateSha256: Runner.hashJson(world.scenario.initialState),
    candidateSetSha256: candidateSet.candidateSetSha256,
    candidateCount: candidateSet.legalActions.length
  };
}
const verifiedRootLegalActions = verifiedRootCandidateSetsByWorld[0].legalActions;
const decisionPointIdentity = createDecisionPointIdentity(worlds[0], verifiedRootCandidateSetsByWorld[0]);
assert.equal(decisionPointIdentity.candidateSetSha256,
  verifiedRootCandidateSetsByWorld[0].candidateSetSha256);

const legalActionProviderIdentity = {
  id: 'r824-full-dimension-synthetic-mechanics-provider',
  version: 'v1',
  configSha256: Runner.hashJson({
    rootSkills: [ROOT_SKILL, HYPOTHESIS_SKILL],
    responseSkills: [ROOT_SKILL, RESPONSE_SKILL],
    targetDomain: 'all-living-opponents',
    evidence: EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-full-dimension-synthetic-state-world-provider',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};
function createResponsePolicy(definition) {
  if (definition.family === 'r376_game_managed') {
    const descriptor = Ensemble.createR376OpponentPolicyDescriptor({
      id: definition.id, version: definition.version, seed: definition.seed,
      defaultProfile: definition.defaultProfile
    });
    return { descriptor, metadata: { family: definition.family, sourceClass: 'simulator_assumption' } };
  }

  if (definition.family === 'r377_engine_plus_game_managed') {
    const engine = Ensemble.createR381TokenConservationPolicyDescriptor({
      id: definition.engineComponent.id
    });
    assert.equal(engine.version, definition.engineComponent.version,
      'the R377 Engine-controlled actor must use the manifest-pinned R381 engine policy version');
    const gameManaged = Ensemble.createR376OpponentPolicyDescriptor({
      id: definition.gameManagedComponent.id, version: definition.gameManagedComponent.version,
      seed: definition.gameManagedComponent.seed, defaultProfile: definition.gameManagedComponent.defaultProfile
    });
    const descriptor = Ensemble.createR377OpponentPolicyDescriptor({
      id: definition.id, version: definition.version, engineActorRef: definition.engineActorRef,
      rosterSize: definition.rosterSize,
      enginePolicyFactory: () => engine.createPolicy(),
      gameManagedPolicyFactory: () => gameManaged.createPolicy()
    });
    return {
      descriptor,
      metadata: {
        family: definition.family, sourceClass: 'simulator_assumption',
        engineComponent: {
          family: 'r381_token_conservation_engine_strategy',
          selectionRule: 'minimum_canonical_nonnegative_skill_book_token_cost',
          id: engine.id, version: engine.version, configSha256: engine.configSha256
        },
        gameManagedComponent: {
          family: 'r376_game_managed_rotation',
          id: gameManaged.id, version: gameManaged.version, configSha256: gameManaged.configSha256
        }
      }
    };
  }

  if (definition.family === 'r378_synthetic_timeout_trace_hypothesis') {
    const inferred = Ensemble.createR378ObservedGameAiPolicyDescriptors({
      idPrefix: definition.idPrefix, actorRef: definition.actorRef, side: definition.side,
      traceRows: definition.traceRows, sourceEvidenceRef: definition.sourceEvidenceRef,
      sourceEvidenceSha256: Runner.hashJson(definition.traceRows),
      sourceEvidenceClass: definition.sourceEvidenceClass,
      sourceTraceCutoff: definition.sourceTraceCutoff, defaultProfile: definition.defaultProfile
    });
    assert.ok(inferred.policies.length > 0,
      'synthetic timeout trace must produce at least one R378 response-policy hypothesis');
    return {
      descriptor: inferred.policies[0],
      metadata: {
        family: definition.family, sourceClass: definition.sourceEvidenceClass,
        sourceEvidenceRef: definition.sourceEvidenceRef,
        sourceTraceSha256: inferred.traceIdentity.sourceTraceSha256,
        totalHypotheses: inferred.inference.hypothesisCount,
        selectedHypothesisIndex: 0,
        worldProbabilitiesAssigned: inferred.worldProbabilitiesAssigned
      }
    };
  }
  throw new TypeError('unsupported benchmark response-policy family: ' + definition.family);
}
const policyBuilds = BENCHMARK_MANIFEST.responsePolicies.map(createResponsePolicy);
const policies = policyBuilds.map(row => row.descriptor);
const policyMetadataById = new Map(policyBuilds.map(row => [row.descriptor.id, row.metadata]));
assert.equal(policies.length, 8);
assert.equal(new Set(policies.map(policy => policy.id)).size, policies.length);
assert.equal(policyMetadataById.get(policies[0].id).family, 'r376_game_managed');
assert.equal(policyMetadataById.get(policies[1].id).family, 'r377_engine_plus_game_managed');
assert.equal(policyMetadataById.get(policies[2].id).family, 'r378_synthetic_timeout_trace_hypothesis');

assert.equal(policyMetadataById.get(policies[2].id).family, 'r378_synthetic_timeout_trace_hypothesis');

function makeR377RoutingProbeInput(actorId) {
  const roster = [];
  for (let index = 1; index <= 5; index += 1) {
    roster.push({
      id: 'r377-routing-ally-' + index, side: 'ally', position: index,
      class: 'Warrior', hp: 100, maxHP: 100, alive: true,
      tokens: 100, tokensMax: 100, resource: 100, resourceMax: 100
    });
  }
  for (let index = 1; index <= 5; index += 1) {
    roster.push({
      id: 'r377-routing-enemy-' + index, side: 'enemy', position: index,
      class: 'Paladin', hp: 100, maxHP: 100, alive: true,
      tokens: 100, tokensMax: 100, resource: 100, resourceMax: 100
    });
  }
  const legalActions = [ROOT_SKILL, RESPONSE_SKILL].map((skillName, index) => ({
    actionId: 'r377-routing:' + actorId + ':' + index,
    actorId,
    skill: skillName,
    kind: 'atk',
    targetId: 'r377-routing-ally-1',
    cost: SkillRules.getSkill(skillName).cost
  }));
  return StrategicObservation.buildActorObservableSelectorInput({
    roster, actorId, legalActions, perspectiveSide: 'enemy', ply: 1
  });
}

assert.equal(SkillRules.getSkill(ROOT_SKILL).cost, 0);
assert.equal(SkillRules.getSkill(RESPONSE_SKILL).cost, 5);
const r377RoutingProbe = policies[1].createPolicy();
assert.equal(r377RoutingProbe.selectAction(makeR377RoutingProbeInput('r377-routing-enemy-1')),
  'candidate:0',
  'R377 must route self:1 to the maintained R381 Engine token-conservation selector');
assert.equal(r377RoutingProbe.selectAction(makeR377RoutingProbeInput('r377-routing-enemy-2')),
  'candidate:1',
  'R377 must route self:2 to the R376 game-managed Judgment Bash rotation');

function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = values.slice().sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
}

function summarizeUniqueTopCandidate(cell) {
  let bestUtility = -Infinity;
  let bestHandle = null;
  let tied = false;
  for (const outcome of cell.candidateOutcomes) {
    if (outcome.utility > bestUtility) {
      bestUtility = outcome.utility;
      bestHandle = outcome.candidateHandle;
      tied = false;
    } else if (outcome.utility === bestUtility) {
      tied = true;
    }
  }
  return { candidateHandle: tied ? null : bestHandle, tied, bestUtility };
}

function buildPairedDecisionStabilityReport({ allCells, selectedWorlds, selectedPolicies }) {
  const byWorldPolicy = new Map(allCells.map(cell => [
    cell.worldId + '\\u0000' + cell.opponentPolicyIdentity.id, cell
  ]));
  const baselinePolicy = selectedPolicies[0];
  const comparisons = [];
  for (const policy of selectedPolicies.slice(1)) {
    let agreed = 0, disagreed = 0, tieWithheld = 0;
    let comparedCandidateOutcomes = 0, changedTerminalOutcomes = 0, unavailableTerminalOutcomes = 0;
    const utilityDeltas = [];
    for (const world of selectedWorlds) {
      const baselineCell = byWorldPolicy.get(world.worldId + '\\u0000' + baselinePolicy.id);
      const policyCell = byWorldPolicy.get(world.worldId + '\\u0000' + policy.id);
      assert.ok(baselineCell && policyCell, 'paired stability requires both policies for every world');
      assert.equal(baselineCell.rootCandidateSetSha256, policyCell.rootCandidateSetSha256);
      assert.equal(baselineCell.candidateOutcomes.length, policyCell.candidateOutcomes.length);
      // A shared candidate digest is not sufficient to establish a paired
      // comparison: different actor/knownness worlds may expose the same set.
      assert.equal(baselineCell.worldStateSha256, policyCell.worldStateSha256,
        'paired policies must consume the exact same root world-state digest');
      assert.equal(baselineCell.knownnessSha256, policyCell.knownnessSha256,
        'paired policies must consume the exact same typed-knownness digest');
      assert.equal(Runner.hashJson(baselineCell.decisionPointIdentity),
        Runner.hashJson(policyCell.decisionPointIdentity),
        'paired policies must consume the same decision-point identity');
      assert.equal(baselineCell.rootCandidateSetBindingSha256,
        policyCell.rootCandidateSetBindingSha256,
        'paired policies must use the same world-bound root candidate-set binding');
      assert.equal(baselineCell.rootCandidateSetSha256, policyCell.rootCandidateSetSha256);
      const baselineChoice = summarizeUniqueTopCandidate(baselineCell);
      const policyChoice = summarizeUniqueTopCandidate(policyCell);
      if (baselineChoice.candidateHandle === null || policyChoice.candidateHandle === null) tieWithheld += 1;
      else if (baselineChoice.candidateHandle === policyChoice.candidateHandle) agreed += 1;
      else disagreed += 1;
      for (let index = 0; index < baselineCell.candidateOutcomes.length; index += 1) {
        const left = baselineCell.candidateOutcomes[index], right = policyCell.candidateOutcomes[index];
        assert.equal(left.candidateHandle, right.candidateHandle,
          'paired policy runs must retain identical candidate handle order');
        utilityDeltas.push(right.utility - left.utility);
        comparedCandidateOutcomes += 1;
        if (left.terminalOutcome == null || right.terminalOutcome == null) unavailableTerminalOutcomes += 1;
        else if (Runner.hashJson(left.terminalOutcome) !== Runner.hashJson(right.terminalOutcome)) changedTerminalOutcomes += 1;
      }
    }
    const comparedDecisions = agreed + disagreed;
    const deltaMean = utilityDeltas.length ? utilityDeltas.reduce((sum,value)=>sum+value,0)/utilityDeltas.length : null;
    const metadata = policyMetadataById.get(policy.id) || {family:"unknown"};
    comparisons.push({
      policyId:policy.id, policyVersion:policy.version, policyFamily:metadata.family,
      pairedWorldCount:selectedWorlds.length,
      decisionChoice:{
        rule:"unique_max_terminal_utility_over_same_world_root_candidates;ties_withheld",
        agreed,disagreed,tieWithheld,compared:comparedDecisions,
        agreementRate:comparedDecisions?agreed/comparedDecisions:null
      },
      candidateUtilityDeltaVsBaseline:{
        direction:"comparison_policy_minus_r376_baseline_same_world_same_candidate",
        candidateOutcomeCount:utilityDeltas.length,mean:deltaMean,
        p50:percentile(utilityDeltas,0.50),p95:percentile(utilityDeltas,0.95),p99:percentile(utilityDeltas,0.99),
        minimum:utilityDeltas.length?Math.min(...utilityDeltas):null,
        maximum:utilityDeltas.length?Math.max(...utilityDeltas):null
      },
      terminalOutcomeChangesVsBaseline:{
        comparedCandidateOutcomeCount:comparedCandidateOutcomes,
        changedTerminalOutcomeCount:changedTerminalOutcomes,
        unavailableTerminalOutcomeCount:unavailableTerminalOutcomes,
        changedRate:comparedCandidateOutcomes>unavailableTerminalOutcomes
          ?changedTerminalOutcomes/(comparedCandidateOutcomes-unavailableTerminalOutcomes):null
      },
      probabilitiesAssigned:false,
      qualification:"synthetic_opponent_response_comparison_not_observed_behavior_or_wpr"
    });
  }
  return {
    baselinePolicy:{id:baselinePolicy.id,version:baselinePolicy.version,configSha256:baselinePolicy.configSha256,
      family:policyMetadataById.get(baselinePolicy.id)?.family||"unknown"},
    worldPairing:"same initial state, mechanics world, candidate-set digest and handle order; only opponent response-policy changes",
    policyComparisons:comparisons,probabilitiesAssigned:false,
    interpretation:"Descriptive paired rollout differences; policy/world counts are not calibrated probabilities and utility choices are not optimal-action labels."
  };
}

// Horizon settings are part of the receipt/configuration identity, but a cap
// above a branch's natural terminal ply count must not change its simulated
// result. Exclude only the configured horizon and top-level rollout digest;
// retain the exact world, candidate, trajectory, terminal and continuation data.
function terminalSemanticsSha256(cells) {
  return Runner.hashJson(cells.map(cell => ({
    worldId: cell.worldId,
    worldStateSha256: cell.worldStateSha256,
    knownnessSha256: cell.knownnessSha256,
    evidenceClass: cell.evidenceClass,
    evidenceRef: cell.evidenceRef,
    evidenceSha256: cell.evidenceSha256,
    decisionCursor: cell.decisionCursor,
    opponentPolicyIdentity: cell.opponentPolicyIdentity,
    simulatorIdentity: cell.simulatorIdentity,
    utilityEvaluatorIdentity: cell.utilityEvaluatorIdentity,
    rootCandidateSetBindingSha256: cell.rootCandidateSetBindingSha256 ?? null,
    rootCandidateSetSha256: cell.rootCandidateSetSha256 ?? null,
    rootCandidateCount: cell.rootCandidateCount ?? null,
    candidateOutcomes: cell.candidateOutcomes.map(row => ({
      candidateHandle: row.candidateHandle,
      utility: row.utility,
      complete: row.complete,
      completedPlies: row.completedPlies,
      terminal: row.terminal,
      finalStateSha256: row.finalStateSha256,
      trajectorySha256: row.trajectorySha256,
      terminalOutcome: row.terminalOutcome,
      candidateExecutionKey: row.candidateExecutionKey ?? null,
      candidateContractIdentity: row.candidateContractIdentity ?? null,
      candidateOrigin: row.candidateOrigin ?? null,
      candidateDerivedFromHypothesis: row.candidateDerivedFromHypothesis ?? null,
      candidateSetBindingSha256: row.candidateSetBindingSha256 ?? null,
      hypothesisEvidenceClasses: row.hypothesisEvidenceClasses ?? null,
      continuationReceiptStatus: row.continuationReceiptStatus,
      continuationReceipt: row.continuationReceipt ? {
        rootDecisionPointIdentity: row.continuationReceipt.rootDecisionPointIdentity,
        rootCandidateSetIdentity: row.continuationReceipt.rootCandidateSetIdentity,
        rootCandidate: row.continuationReceipt.rootCandidate,
        sourceWorldIdentity: row.continuationReceipt.sourceWorldIdentity,
        opponentPolicyIdentity: row.continuationReceipt.opponentPolicyIdentity,
        simulatorIdentity: row.continuationReceipt.simulatorIdentity,
        trajectorySha256: row.continuationReceipt.trajectorySha256,
        terminalStateSha256: row.continuationReceipt.terminalStateSha256,
        terminalOutcome: row.continuationReceipt.terminalOutcome,
        continuation: row.continuationReceipt.continuation
      } : null
    }))
  })));
}

function runWorkload({
  label,
  selectedWorlds,
  selectedCandidateSets,
  selectedPolicies,
  maxCells,
  horizonPlies,
  maxTotalBranches = BENCHMARK_MANIFEST.defaultMaxTotalBranches,
  reusePrevalidatedRootActionSet = false,
  expectedUnavailableReceiptCount = 0,
  unavailableReceiptReason = null
}) {
  assert.ok(Number.isSafeInteger(expectedUnavailableReceiptCount)
    && expectedUnavailableReceiptCount >= 0,
    'expected unavailable continuation receipts must be a nonnegative safe integer');
  assert.ok(expectedUnavailableReceiptCount === 0
    ? unavailableReceiptReason == null
    : typeof unavailableReceiptReason === 'string' && unavailableReceiptReason.length > 0,
  'a nonzero unavailable continuation count must pin its exact reason');
  const selectedWorldIds = selectedWorlds.map(world => world.worldId);
  assert.ok(selectedWorlds.some(world => world.worldId.includes('-mechanics-baseline-')),
    'every paired mechanics workload must include the baseline mechanics world');
  const rootWorld = selectedWorlds.find(world => world.worldId.includes('-mechanics-baseline-'))
    || selectedWorlds[0];
  const rootCandidateSet = selectedCandidateSets.find(row => row.worldId === rootWorld.worldId);
  assert.ok(rootCandidateSet, 'the workload root world must have its own verified candidate binding');
  const workloadDecisionPointIdentity = createDecisionPointIdentity(rootWorld, rootCandidateSet);

  const inputWorldDigests = selectedWorlds.map(world => ({
    worldId: world.worldId,
    scenarioSha256: Runner.hashJson(world.scenario)
  }));
  const expectedCellCount = selectedWorlds.length * selectedPolicies.length;
  const expectedCandidateOutcomes = selectedCandidateSets.reduce(
    (total, row) => total + row.legalActions.length * selectedPolicies.length, 0
  );
  const distinctCandidateCounts = [...new Set(
    selectedCandidateSets.map(row => row.legalActions.length)
  )].sort((left, right) => left - right);
  assert.deepEqual(distinctCandidateCounts, [3, 6],
    'the measured workload must contain distinct, complete candidate counts for both mechanics worlds');
  const providerCalls = { rootPreflight: 0, forcedRootSimulation: 0, otherSimulation: 0 };
  const workloadLegalActionsProvider = (roster, currentActorId, context = {}) => {
    if (context.phase === 'counterfactual_root_preflight') providerCalls.rootPreflight += 1;
    else if (context.phase === 'simulation' && context.ply === 0
        && String(currentActorId) === ACTOR_ID) providerCalls.forcedRootSimulation += 1;
    else if (context.phase === 'simulation') providerCalls.otherSimulation += 1;
    return legalActionsProvider(roster, currentActorId, context);
  };

  // The maintained ensemble compares opponent response policies at one
  // controlled-side decision point. It correctly rejects a batch whose
  // "worlds" also change the controlled roster/initiative. The benchmark's
  // actor-state dimension is a separate paired stratum: run one ensemble per
  // exact controlled-side + initiative digest, with both mechanics variants
  // inside that stratum, then aggregate only after every independent paired
  // comparison has completed.
  const groupsByControlledState = new Map();
  for (let worldIndex = 0; worldIndex < selectedWorlds.length; worldIndex += 1) {
    const world = selectedWorlds[worldIndex];
    const actor = world.scenario.initialState.find(unit =>
      String(unit.id) === String(world.scenario.initialActorId));
    assert.ok(actor, 'each benchmark world must retain its controlled actor');
    const controlledSideRoster = world.scenario.initialState.filter(unit => unit.side === actor.side);
    const groupKey = JSON.stringify([
      Runner.hashJson(controlledSideRoster),
      Runner.hashJson(world.scenario.initiativeOrder)
    ]);
    let group = groupsByControlledState.get(groupKey);
    if (!group) {
      group = { key: groupKey, worlds: [] };
      groupsByControlledState.set(groupKey, group);
    }
    group.worlds.push(world);
  }
  const controlledStateGroups = Array.from(groupsByControlledState.values());
  assert.ok(controlledStateGroups.length > 0,
    'the workload must contain at least one controlled-side/initiative stratum');
  for (let groupIndex = 0; groupIndex < controlledStateGroups.length; groupIndex += 1) {
    const countsByMechanics = mechanicsWorlds.map(mechanics =>
      controlledStateGroups[groupIndex].worlds.filter(world =>
        world.worldId.includes('-mechanics-' + mechanics.id + '-')).length);
    assert.ok(countsByMechanics[0] > 0
      && countsByMechanics.every(count => count === countsByMechanics[0]),
    'each exact controlled-side stratum must pair the same number of worlds for every mechanics alternative');
  }
  const candidateSetByWorldId = new Map(selectedCandidateSets.map(row => [row.worldId, row]));
  const groupResults = [];
  const pageStats = [];
  const allCells = [];
  const allCellDiagnostics = [];
  let pageCount = 0;
  const startedAt = Date.now();

  for (let groupIndex = 0; groupIndex < controlledStateGroups.length; groupIndex += 1) {
    const group = controlledStateGroups[groupIndex];
    const groupWorlds = group.worlds;
    const groupWorldIds = new Set(groupWorlds.map(world => world.worldId));
    const groupCandidateSets = selectedCandidateSets.filter(row => groupWorldIds.has(row.worldId));
    assert.equal(groupWorlds.length % mechanicsWorlds.length, 0,
      'each controlled-state stratum must contain complete mechanics-world pairs');
    assert.ok(groupWorlds.length >= mechanicsWorlds.length,
      'each paired controlled-state stratum must contain every manifest mechanics world');
    assert.equal(groupCandidateSets.length, groupWorlds.length,
      'each paired controlled-state stratum must retain its own candidate binding for every mechanics world');
    assert.ok(groupWorlds.some(world => world.worldId.includes('-mechanics-baseline-')),
      'each paired controlled-state stratum must include the baseline mechanics world');
    const groupBaselineWorld = groupWorlds.find(world =>
      world.worldId.includes('-mechanics-baseline-')) || groupWorlds[0];
    const groupRootCandidateSet = candidateSetByWorldId.get(groupBaselineWorld.worldId);
    assert.ok(groupRootCandidateSet,
      'each controlled-state stratum must bind its own baseline root candidate set');
    const groupDecisionPointIdentity = createDecisionPointIdentity(
      groupBaselineWorld, groupRootCandidateSet
    );
    const settings = {
      worlds: groupWorlds,
      opponentPolicies: selectedPolicies,
      legalActionsProvider: workloadLegalActionsProvider,
      verifiedRootLegalActions: groupRootCandidateSet.legalActions,
      verifiedRootCandidateSetSha256: groupDecisionPointIdentity.candidateSetSha256,
      verifiedRootCandidateSetsByWorld: groupCandidateSets,
      baselineWorldId: groupBaselineWorld.worldId,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      decisionPointIdentity: groupDecisionPointIdentity,
      worldInventory: { complete: false },
      continuationPolicy: 'material_baseline',
      horizonPlies,
      maxCandidates: 32,
      maxCells,
      maxTotalBranches,
      enableCellResultCache: false,
      reusePrevalidatedRootActionSet
    };

    const expectedGroupCellCount = groupWorlds.length * selectedPolicies.length;
    let groupPage = Ensemble.runOpponentPolicyEnsemble(settings);
    let groupPageCount = 0;
    let groupEvaluation = null;
    let groupDiagnostics = null;
    while (true) {
      groupPageCount += 1;
      pageCount += 1;
      allCells.push(...groupPage.evaluation.worldCells);
      allCellDiagnostics.push(...groupPage.diagnostics.cells);
      pageStats.push({
        attemptedCellCount: groupPage.diagnostics.performance.schedule.attemptedCellCount,
        completedCellCount: groupPage.diagnostics.performance.schedule.newCellCount,
        branchBudgetUsed: groupPage.diagnostics.performance.schedule.branchBudgetUsed,
        branchBudgetDeferredCellCount: groupPage.diagnostics.performance.schedule.branchBudgetDeferredCellCount,
        totalMs: groupPage.diagnostics.performance.latencyMs.total,
        cpuUserMs: groupPage.diagnostics.performance.resources.cpuUserMs,
        cpuSystemMs: groupPage.diagnostics.performance.resources.cpuSystemMs,
        rssDeltaBytes: groupPage.diagnostics.performance.resources.rssDeltaBytes,
        candidateSetCountsVary: groupPage.diagnostics.performance.workload.candidateSetCountsVary
      });
      assert.ok(pageStats[pageStats.length - 1].branchBudgetUsed <= settings.maxTotalBranches);
      assert.equal(pageStats[pageStats.length - 1].branchBudgetDeferredCellCount, 0,
        'each bounded controlled-state page must schedule only whole candidate-complete cells without deferral');
      const incompletePageCells = groupPage.diagnostics.cells.filter(cell => cell.status !== 'complete');
      assert.equal(incompletePageCells.length, 0,
        'each attempted controlled-state/world-policy page must complete every selected cell; omitted=' +
        JSON.stringify(incompletePageCells.map(cell => ({
          cellKey: cell.cellKey,
          errorCode: cell.errorCode,
          errorMessage: cell.errorMessage
        }))));
      groupEvaluation = groupPage.evaluation;
      groupDiagnostics = groupPage.diagnostics;

      const nextCursor = groupPage.diagnostics.performance.schedule.nextCursor;
      if (nextCursor == null) break;
      groupPage = Ensemble.runOpponentPolicyEnsemble({
        ...settings, resumeCursor: nextCursor
      });
      assert.ok(groupPageCount < 10,
        'each controlled-state paired schedule must resume without starvation');
    }
    assert.equal(groupEvaluation.worldCells.length, expectedGroupCellCount,
      'every controlled-state stratum must complete its full mechanics × policy grid');
    groupResults.push({
      groupKey: group.key,
      worlds: groupWorlds,
      candidateSets: groupCandidateSets,
      decisionPointIdentity: groupDecisionPointIdentity,
      evaluation: groupEvaluation,
      diagnostics: groupDiagnostics
    });
  }
  const elapsedMs = Date.now() - startedAt;
  const worldIndexById = new Map(selectedWorlds.map((world, index) => [world.worldId, index]));
  const worldSetRows = [];
  for (let groupIndex = 0; groupIndex < groupResults.length; groupIndex += 1) {
    const sets = groupResults[groupIndex].evaluation.candidateSetCoverage.worldSets;
    for (let setIndex = 0; setIndex < sets.length; setIndex += 1) {
      worldSetRows.push(sets[setIndex]);
    }
  }
  const candidateSetBindingSha256ByWorldId = new Map(
    worldSetRows.map(row => [row.worldId, row.bindingSha256])
  );
  const unionByIdentity = new Map();
  for (let groupIndex = 0; groupIndex < groupResults.length; groupIndex += 1) {
    const groupUnion = groupResults[groupIndex].evaluation.candidateUnion;
    for (let candidateIndex = 0; candidateIndex < groupUnion.length; candidateIndex += 1) {
      const candidate = groupUnion[candidateIndex];
      const unionKey = JSON.stringify([candidate.executionKey, candidate.contractIdentity]);
      let merged = unionByIdentity.get(unionKey);
      if (!merged) {
        merged = {
          unionHandle: 'candidate-union:' + String(unionByIdentity.size),
          executionKey: candidate.executionKey,
          contractIdentity: candidate.contractIdentity,
          baselinePresent: false,
          worldAvailability: selectedWorlds.map(world => ({
            worldId: world.worldId,
            status: 'not_present_in_world_candidate_set',
            candidateHandle: null,
            candidateIndex: null,
            action: null,
            candidateSetBindingSha256: candidateSetBindingSha256ByWorldId.get(world.worldId) || null,
            candidateOrigin: null,
            candidateDerivedFromHypothesis: null,
            hypothesisEvidenceClasses: []
          }))
        };
        unionByIdentity.set(unionKey, merged);
      }
      merged.baselinePresent = merged.baselinePresent || candidate.baselinePresent;
      for (let availabilityIndex = 0;
        availabilityIndex < candidate.worldAvailability.length; availabilityIndex += 1) {
        const availability = candidate.worldAvailability[availabilityIndex];
        const globalIndex = worldIndexById.get(availability.worldId);
        assert.ok(Number.isSafeInteger(globalIndex),
          'every per-group candidate availability row must bind a selected world');
        merged.worldAvailability[globalIndex] = availability;
      }
    }
  }
  const candidateUnion = Array.from(unionByIdentity.values());
  const firstGroup = groupResults[0];
  const finalEvaluation = {
    ...firstGroup.evaluation,
    coverage: {
      expectedCellCount,
      completedCellCount: allCells.length,
      missingCellKeys: [],
      gridComplete: allCells.length === expectedCellCount
    },
    worldCells: allCells,
    candidateSetCoverage: {
      ...firstGroup.evaluation.candidateSetCoverage,
      baselineWorldId: selectedWorldIds.find(id => id.includes('-mechanics-baseline-')),
      worldSets: worldSetRows,
      candidateUnionSha256: Runner.hashJson(candidateUnion),
      candidateUnionCount: candidateUnion.length,
      controlledStateStrataCount: groupResults.length
    },
    candidateUnion
  };
  const finalDiagnostics = {
    ...firstGroup.diagnostics,
    performance: {
      ...firstGroup.diagnostics.performance,
      schedule: {
        ...firstGroup.diagnostics.performance.schedule,
        scheduleSha256: Runner.hashJson(groupResults.map(row =>
          row.diagnostics.performance.schedule.scheduleSha256)),
        attemptedCellCount: expectedCellCount,
        newCellCount: expectedCellCount,
        branchBudgetUsed: pageStats.reduce((total, row) => total + row.branchBudgetUsed, 0),
        branchBudgetDeferredCellCount: 0
      },
      workload: {
        ...firstGroup.diagnostics.performance.workload,
        candidateSetCountsVary: groupResults.every(row =>
          row.diagnostics.performance.workload.candidateSetCountsVary === true)
      }
    }
  };
  assert.deepEqual(selectedWorlds.map(world => ({
    worldId: world.worldId,
    scenarioSha256: Runner.hashJson(world.scenario)
  })), inputWorldDigests,
  'the policy ensemble must not mutate any selected paired input world');
  assert.equal(allCells.length, expectedCellCount);
  assert.equal(new Set(allCells.map(cell => JSON.stringify([
    cell.worldId,
    cell.opponentPolicyIdentity.id,
    cell.opponentPolicyIdentity.version,
    cell.opponentPolicyIdentity.configSha256
  ]))).size, expectedCellCount,
  'each world-policy pair must appear exactly once across all resumed pages');
  assert.equal(allCellDiagnostics.length, expectedCellCount);
  assert.ok(allCellDiagnostics.every(cell => cell.status === 'complete'));
  assert.equal(pageStats.reduce((total, row) => total + row.completedCellCount, 0),
    expectedCellCount);
  assert.ok(pageStats.every(row => row.candidateSetCountsVary === true),
    'the maintained R824 producer must report the actual per-world candidate-count variation');

  assert.ok(finalDiagnostics, 'maintained R824 producer must return exact run identities');
  const candidateOutcomeCount = allCells.reduce(
    (total, cell) => total + cell.candidateOutcomes.length, 0
  );
  const completedPlies = allCells.flatMap(cell =>
    cell.candidateOutcomes.map(outcome => outcome.completedPlies)
  );
  assert.equal(completedPlies.length, candidateOutcomeCount);
  assert.ok(completedPlies.every(value =>
    Number.isSafeInteger(value) && value > 0 && value <= horizonPlies
  ), 'every completed candidate branch must expose a valid action-ply count bounded by the configured horizon');
  const issuedReceipts = allCells.flatMap(cell => cell.candidateOutcomes)
    .filter(row => row.continuationReceiptStatus === 'issued'
      && Ensemble.isSimulatorCreatedContinuationReceipt(row.continuationReceipt));
  const unavailableReceipts = allCells.flatMap(cell => cell.candidateOutcomes)
    .filter(row => row.continuationReceiptStatus !== 'issued');
  const unavailableReceiptDiagnostics = allCells.flatMap(cell =>
    cell.candidateOutcomes
      .filter(row => row.continuationReceiptStatus !== 'issued')
      .map(row => ({
        worldId: cell.worldId,
        policyId: cell.opponentPolicyIdentity.id,
        candidateHandle: row.candidateHandle,
        reason: row.continuationReceiptUnavailableReason
      }))
  );
  assert.equal(candidateOutcomeCount, expectedCandidateOutcomes);
  assert.equal(unavailableReceipts.length, expectedUnavailableReceiptCount,
    'every candidate branch must have its expected continuation disposition; unavailable=' + JSON.stringify(unavailableReceiptDiagnostics));
  assert.equal(issuedReceipts.length, expectedCandidateOutcomes - expectedUnavailableReceiptCount,
    'every branch with a later same-actor decision must issue its simulator-created continuation receipt');
  assert.ok(unavailableReceipts.every(row => row.continuationReceiptStatus === 'unavailable'
    && row.continuationReceipt == null
    && row.continuationReceiptUnavailableReason === unavailableReceiptReason
    && row.complete === true
    && row.terminal === true
    && row.terminalOutcome
    && ['policy_side_win', 'opponent_side_win', 'draw'].includes(row.terminalOutcome.outcome)
    && row.terminalOutcome.terminalStateSha256 === row.finalStateSha256),
  'an unavailable continuation must be a completed, known terminal branch with the manifest-pinned no-later-actor reason');
  assert.equal(providerCalls.rootPreflight, expectedCellCount,
    'each world-policy cell must still independently preflight its exact root candidate set');
  assert.equal(providerCalls.forcedRootSimulation,
    reusePrevalidatedRootActionSet ? 0 : candidateOutcomeCount,
    'prepared-root reuse must skip only repeated forced-root candidate enumeration');


  const rootSetByWorld = new Map(selectedCandidateSets.map(row => [row.worldId, row]));
  assert.ok(allCells.every(cell => {
    const expectedSet = rootSetByWorld.get(cell.worldId);
    return expectedSet
      && cell.rootCandidateSetSha256 === expectedSet.candidateSetSha256
      && cell.rootCandidateCount === expectedSet.legalActions.length
      && cell.candidateOutcomes.length === expectedSet.legalActions.length;
  }), 'every completed cell must retain its mechanics-world candidate digest, count and ordered outcome rows');

  const union = finalEvaluation.candidateUnion;
  assert.equal(finalEvaluation.schema, Ensemble.PER_WORLD_EVALUATION_SCHEMA);
  assert.equal(finalEvaluation.candidateSetCoverage.candidateUnionCount, 6);
  assert.ok(union.every(row => row.worldAvailability.length === selectedWorlds.length));
  const powerSlashCandidates = union.filter(row =>
    row.worldAvailability.some(availability =>
      availability.action?.skill === HYPOTHESIS_SKILL));
  assert.equal(powerSlashCandidates.length, 3,
    'the candidate union must expose all three alternate-world Power Slash actions through exact action payloads');
  const baselineWorldIds = selectedWorldIds.filter(id => id.includes('mechanics-baseline'));
  const hypothesisWorldIds = selectedWorldIds.filter(id => id.includes('mechanics-power-slash'));
  assert.equal(baselineWorldIds.length * 2, selectedWorlds.length);
  assert.equal(hypothesisWorldIds.length * 2, selectedWorlds.length);
  for (const candidate of powerSlashCandidates) {
    const baselineAvailability = candidate.worldAvailability.filter(row =>
      baselineWorldIds.includes(row.worldId) && row.status === 'available_in_world');
    const absentAvailability = candidate.worldAvailability.filter(row =>
      baselineWorldIds.includes(row.worldId) && row.status === 'not_present_in_world_candidate_set');
    const hypothesisAvailability = candidate.worldAvailability.filter(row =>
      hypothesisWorldIds.includes(row.worldId) && row.status === 'available_in_world');
    assert.equal(baselineAvailability.length, 0);
    assert.equal(absentAvailability.length, baselineWorldIds.length);
    assert.equal(hypothesisAvailability.length, hypothesisWorldIds.length);
  }

  const hypothesisWorldId = hypothesisWorldIds[0];
  const hypothesisRootSet = rootSetByWorld.get(hypothesisWorldId);
  const powerSlashIndex = hypothesisRootSet.legalActions.findIndex(action =>
    action.skill === HYPOTHESIS_SKILL);
  assert.ok(powerSlashIndex >= 0);
  const hypothesisCell = allCells.find(cell => cell.worldId === hypothesisWorldId
    && cell.opponentPolicyIdentity.id === selectedPolicies[0].id);
  assert.ok(hypothesisCell);
  const hypothesisReceipt = hypothesisCell.candidateOutcomes[powerSlashIndex].continuationReceipt;
  assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(hypothesisReceipt));
  assert.equal(hypothesisReceipt.rootCandidateSetIdentity.perWorldProvenance.binding.worldId,
    hypothesisWorldId);
  assert.equal(hypothesisReceipt.rootCandidateSetIdentity.perWorldProvenance.binding.candidateSetSha256,
    hypothesisRootSet.candidateSetSha256);
  assert.equal(hypothesisReceipt.rootCandidateSetIdentity.perWorldProvenance.candidateOrigin.candidateOrigin,
    'hypothesis_generated_candidate');

  const cellDurations = allCellDiagnostics.map(row => row.durationMs);
  const totalCpuUserMs = pageStats.reduce((total, row) => total + row.cpuUserMs, 0);
  const totalCpuSystemMs = pageStats.reduce((total, row) => total + row.cpuSystemMs, 0);
  const maxPerPageRssDeltaBytes = Math.max(...pageStats.map(row => row.rssDeltaBytes));
  const totalBranchBudgetUsed = pageStats.reduce((total, row) => total + row.branchBudgetUsed, 0);
  const semanticOutcomeSha256 = terminalSemanticsSha256(allCells);
  assert.ok(cellDurations.every(value => Number.isFinite(value) && value >= 0));
  assert.ok(Number.isFinite(elapsedMs) && elapsedMs > 0);
  assert.equal(totalBranchBudgetUsed, expectedCandidateOutcomes,
    'the aggregate branch accounting must equal the candidate outcomes actually evaluated');
  assert.ok(Number.isFinite(totalCpuUserMs) && Number.isFinite(totalCpuSystemMs));
  assert.ok(Number.isFinite(maxPerPageRssDeltaBytes));

  const pairedDecisionStability = buildPairedDecisionStabilityReport({ allCells, selectedWorlds, selectedPolicies });
  for (const comparison of pairedDecisionStability.policyComparisons) {
    assert.equal(
      comparison.decisionChoice.compared + comparison.decisionChoice.tieWithheld,
      comparison.pairedWorldCount,
      'every paired response-policy choice must be reported or explicitly withheld as a tie'
    );
  }
  const metrics = {
    benchmarkSchema: BENCHMARK_MANIFEST.schema,
    benchmarkId: BENCHMARK_MANIFEST.benchmarkId,
    benchmarkManifestSha256: BENCHMARK_MANIFEST_SHA256,
    qualification: 'synthetic_capacity_evidence_not_product_or_wpr_qualification',
    environment: { nodeVersion: process.version, platform: process.platform, architecture: process.arch },
    runIdentity: {
      engineBuildIdentity: ENGINE_BUILD_IDENTITY,
      scheduleSha256: finalDiagnostics.performance.schedule.scheduleSha256,
      rolloutConfigurationSha256: finalDiagnostics.rolloutConfigurationSha256,
      rolloutConfiguration: finalDiagnostics.rolloutConfiguration,
      simulatorIdentity: finalDiagnostics.simulatorIdentity,
      utilityEvaluatorIdentity: finalDiagnostics.utilityEvaluatorIdentity,
      legalActionProviderIdentity: finalDiagnostics.legalActionProviderIdentity,
      beliefProviderIdentity: finalDiagnostics.beliefProviderIdentity,
      decisionPointIdentity: workloadDecisionPointIdentity,
      decisionPointIdentitiesByControlledState: groupResults.map(row => ({
        controlledStateKey: row.groupKey,
        identity: row.decisionPointIdentity
      })),
      policyIdentities: selectedPolicies.map(policy => ({ id: policy.id, version: policy.version,
        configSha256: policy.configSha256, ...(policyMetadataById.get(policy.id) || {}) }))
    },
    pairedDecisionStability,
    mechanicsWorldCount: mechanicsWorlds.length,
    actorStateWorldCountPerMechanics: selectedWorlds.length / 2,
    totalActorStateWorlds: selectedWorlds.length,
    opponentPolicyCount: selectedPolicies.length,
    expectedCellCount,
    completedCellCount: allCells.length,
    omittedCellCount: 0,
    worldPolicyDecisionCellCount: allCells.length,
    pairedChoiceComparisonCount: pairedDecisionStability.policyComparisons.reduce(
      (total, row) => total + row.decisionChoice.compared, 0
    ),
    pairedChoiceTieWithheldCount: pairedDecisionStability.policyComparisons.reduce(
      (total, row) => total + row.decisionChoice.tieWithheld, 0
    ),
    candidateCountByMechanicsWorld: Object.fromEntries(mechanicsWorlds.map(mechanics => [mechanics.id, mechanics.rootCandidateCount])),
    candidateOutcomeCount,
    reusePrevalidatedRootActionSet,
    rootPreflightCalls: providerCalls.rootPreflight,
    forcedRootSimulationEnumerationCalls: providerCalls.forcedRootSimulation,
    otherSimulationEnumerationCalls: providerCalls.otherSimulation,
    terminalSemanticsSha256: semanticOutcomeSha256,
    completedPlies: {
      min: Math.min(...completedPlies),
      p50: percentile(completedPlies, 0.50),
      p95: percentile(completedPlies, 0.95),
      p99: percentile(completedPlies, 0.99),
      max: Math.max(...completedPlies),
      maxHorizonUtilization: Math.max(...completedPlies) / horizonPlies
    },
    expectedContinuationReceiptCount: expectedCandidateOutcomes - expectedUnavailableReceiptCount,
    expectedUnavailableContinuationReceiptCount: expectedUnavailableReceiptCount,
    unavailableContinuationReceiptReason: unavailableReceiptReason,
    issuedContinuationReceiptCount: issuedReceipts.length,
    unavailableContinuationReceiptCount: unavailableReceipts.length,
    rolloutHorizonPlies: horizonPlies,
    pageCount,
    maxCellsPerPage: maxCells,
    maxBranchesPerPage: maxTotalBranches,
    branchBudgetUsedByPage: pageStats.map(row => row.branchBudgetUsed),
    totalBranchBudgetUsed,
    wallLatencyMs: elapsedMs,
    cellLatencyMs: {
      p50: percentile(cellDurations, 0.50),
      p95: percentile(cellDurations, 0.95),
      p99: percentile(cellDurations, 0.99)
    },
    throughput: {
      completedCellsPerSecond: allCells.length / (elapsedMs / 1000),
      candidateOutcomesPerSecond: candidateOutcomeCount / (elapsedMs / 1000)
    },
    resources: {
      cpuUserMs: totalCpuUserMs,
      cpuSystemMs: totalCpuSystemMs,
      cpuTotalMs: totalCpuUserMs + totalCpuSystemMs,
      maxPerPageRssDeltaBytes
    },
    candidateSetCountsVary: distinctCandidateCounts.length > 1
  };
  process.stdout.write('R824 full-dimension ' + label + ' capacity profile: '
    + JSON.stringify(metrics) + '\n');
  return metrics;
}

// The supported two-ply cap cannot terminalize this fixture after only two
// actions. The producer must omit that incomplete cell, preserve its exact error code,
// and issue no partial/fabricated continuation receipt.
function runHorizonBoundaryProbe() {
  const result = Ensemble.runOpponentPolicyEnsemble({
    worlds: worlds.slice(0, 2),
    opponentPolicies: policies.slice(0, 2),
    legalActionsProvider,
    verifiedRootLegalActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    verifiedRootCandidateSetsByWorld: verifiedRootCandidateSetsByWorld.slice(0, 2),
    baselineWorldId: worlds[0].worldId,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 2,
    maxCandidates: 32,
    maxCells: 1,
    maxTotalBranches: 800,
    enableCellResultCache: false
  });
  assert.equal(result.diagnostics.cells.length, 1);
  assert.equal(result.diagnostics.cells[0].status, 'omitted');
  assert.equal(result.diagnostics.cells[0].errorCode, 'COUNTERFACTUAL_BRANCH_INCOMPLETE');
  assert.equal(result.evaluation.worldCells.length, 0);
  assert.deepEqual({
    expectedReceiptCount: result.evaluation.continuationReceiptCoverage.expectedReceiptCount,
    scheduledReceiptCount: result.evaluation.continuationReceiptCoverage.scheduledReceiptCount,
    completedCellReceiptCount: result.evaluation.continuationReceiptCoverage.completedCellReceiptCount,
    issuedReceiptCount: result.evaluation.continuationReceiptCoverage.issuedReceiptCount,
    unavailableReceiptCount: result.evaluation.continuationReceiptCoverage.unavailableReceiptCount,
    omittedCellReceiptCount: result.evaluation.continuationReceiptCoverage.omittedCellReceiptCount,
    notScheduledReceiptCount: result.evaluation.continuationReceiptCoverage.notScheduledReceiptCount,
    missingReceiptKeys: result.evaluation.continuationReceiptCoverage.missingReceiptKeys,
    complete: result.evaluation.continuationReceiptCoverage.complete
  }, {
    expectedReceiptCount: 18,
    scheduledReceiptCount: 3,
    completedCellReceiptCount: 0,
    issuedReceiptCount: 0,
    unavailableReceiptCount: 0,
    omittedCellReceiptCount: 3,
    notScheduledReceiptCount: 15,
    missingReceiptKeys: [],
    complete: false
  }, 'a horizon-truncated cell must be omitted, not classified as receipt-unavailable or partially published');
  assert.equal(result.diagnostics.performance.schedule.nextCursor.nextIndex, 1);
  assert.deepEqual(result.diagnostics.performance.schedule.nextCursor.pendingCellKeys,
    [result.diagnostics.cells[0].cellKey],
    'only the exact horizon-truncated cell must remain pending for retry');

  const metrics = {
    label: 'two-ply-incomplete-boundary',
    configuredHorizonPlies: 2,
    omittedCellCount: 1,
    errorCode: result.diagnostics.cells[0].errorCode,
    expectedReceiptCount: result.evaluation.continuationReceiptCoverage.expectedReceiptCount,
    issuedReceiptCount: result.evaluation.continuationReceiptCoverage.issuedReceiptCount,
    omittedCellReceiptCount: result.evaluation.continuationReceiptCoverage.omittedCellReceiptCount,
    resumeCursorPreserved: true
  };
  process.stdout.write('R824 horizon-boundary probe: ' + JSON.stringify(metrics) + '\n');
  return metrics;
}


function runUniqueTopDecisionChoiceProbe() {
  const definition = BENCHMARK_MANIFEST.decisionChoiceProbe;
  const scenario = makeStateScenario(0, 'baseline');
  scenario.scenarioId = 'r824-scale-mechanics-baseline-decision-choice-probe';
  scenario.sourceMatchId = 'r824-full-dimension-decision-choice-probe';
  scenario.initialStateCluster = 'r824-full-dimension-decision-choice-probe-cluster';
  const controlledActor = scenario.initialState.find(unit => String(unit.id) === ACTOR_ID);
  assert.ok(controlledActor);
  controlledActor.hp = definition.controlledActorHp;
  controlledActor.maxHP = definition.controlledActorHp;

  for (const unit of scenario.initialState) {
    if (unit.side === 'ally' && String(unit.id) !== ACTOR_ID) {
      unit.hp = 0;
      unit.alive = false;
    } else if (unit.side === 'enemy') {
      unit.attackCore = unit.position === definition.highThreatTargetPosition
        ? definition.highThreatAttackCore : definition.otherOpponentAttackCore;
    }
  }

  function bindProbeWorld(probeScenario, evidenceSuffix) {
    const worldId = probeScenario.scenarioId;
    const provided = legalActionsProvider(structuredClone(probeScenario.initialState), ACTOR_ID, {
      scenarioId: worldId, phase: 'r824_full_dimension_non_tied_choice_probe'
    });
    assert.equal(provided.complete, true);
    assert.equal(provided.actions.length, 3);
    const legalActions = Runner.validateActionSet(probeScenario.initialState, ACTOR_ID, provided);
    assert.equal(legalActions.length, 3);
    const candidateSet = {
      worldId,
      legalActions,
      candidateSetSha256: Runner.hashJson(legalActions),
      hypothesisTrace: []
    };
    const world = {
      worldId,
      scenario: probeScenario,
      evidenceClass: 'simulator_assumption',
      evidenceRef: 'fixture://r824/full-dimension/non-tied-choice-probe/' + evidenceSuffix,
      evidenceSha256: Runner.hashJson(probeScenario.initialState)
    };
    return { world, candidateSet };
  }
  const { world, candidateSet } = bindProbeWorld(scenario, 'primary');
  const comparisonScenario = structuredClone(scenario);
  comparisonScenario.scenarioId = scenario.scenarioId + '-paired-replica';
  comparisonScenario.sourceMatchId = scenario.sourceMatchId + '-paired-replica';
  const { world: comparisonWorld, candidateSet: comparisonCandidateSet } =
    bindProbeWorld(comparisonScenario, 'paired-replica');
  assert.deepEqual(comparisonScenario.initialState, scenario.initialState,
    'the paired decision-choice replicas must preserve the exact same root state');
  assert.equal(comparisonScenario.randomSeed, scenario.randomSeed);
  assert.equal(comparisonCandidateSet.candidateSetSha256, candidateSet.candidateSetSha256,
    'same-root paired replicas must expose identical ordered candidate payloads');
  const probeWorlds = [world, comparisonWorld];
  const probeCandidateSets = [candidateSet, comparisonCandidateSet];
  // Both replica worlds have the same validated ordered candidate payload and
  // digest. Use that exact candidate-set binding for the outcome/target join;
  // the local variable inside bindProbeWorld() is not visible in this scope.
  const probeLegalActions = candidateSet.legalActions;
  const probeDecisionPointIdentity = createDecisionPointIdentity(world, candidateSet);
  // This isolated decision-choice canary pins a maintained R376 Slash
  // response profile. The benchmark-wide R376 profile uses Judgment Bash,
  // whose defensive-family damage consumes defenseCore rather than the
  // attackCore threat channel configured in this probe. The paired R377
  // Engine policy independently selects the same zero-cost Slash action.
  const responsePolicyDefinition = definition.responsePolicy;
  assert.equal(responsePolicyDefinition.family, 'r376_game_managed');
  assert.deepEqual(responsePolicyDefinition.defaultProfile.rotationSlots, ['Slash']);
  const probeR376Policy = Ensemble.createR376OpponentPolicyDescriptor({
    id: responsePolicyDefinition.id,
    version: responsePolicyDefinition.version,
    seed: responsePolicyDefinition.seed,
    defaultProfile: responsePolicyDefinition.defaultProfile
  });
  const probePolicies = [probeR376Policy, policies[1]];
  const result = Ensemble.runOpponentPolicyEnsemble({
    worlds: probeWorlds,
    opponentPolicies: probePolicies,
    legalActionsProvider,
    verifiedRootLegalActions: candidateSet.legalActions,
    verifiedRootCandidateSetSha256: candidateSet.candidateSetSha256,
    verifiedRootCandidateSetsByWorld: probeCandidateSets,
    baselineWorldId: world.worldId,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity: probeDecisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 8,
    maxCells: probePolicies.length * probeWorlds.length,
    maxTotalBranches: 100,
    enableCellResultCache: false
  });
  assert.equal(result.evaluation.worldCells.length, probePolicies.length * probeWorlds.length);
  assert.ok(result.diagnostics.cells.every(cell => cell.status === 'complete'));
  const expectedUtilities = definition.expectedTerminalUtilities.slice().sort((a, b) => a - b);
  const uniqueTopRows = result.evaluation.worldCells.map(cell => {
    assert.equal(cell.candidateOutcomes.length, probeLegalActions.length);
    const observedUtilities = cell.candidateOutcomes.map(row => row.utility).sort((a, b) => a - b);
    assert.deepEqual(observedUtilities, expectedUtilities,
      'the retained terminal evaluator must produce two losses and one win for this same-root candidate set');
    const top = summarizeUniqueTopCandidate(cell);
    assert.equal(top.tied, false,
      'the decision-choice probe must expose one unique maximum terminal utility');
    assert.ok(top.candidateHandle);
    const topIndex = cell.candidateOutcomes.findIndex(row => row.candidateHandle === top.candidateHandle);
    assert.equal(probeLegalActions[topIndex].targetId,
      'enemy-paladin-' + definition.highThreatTargetPosition,
      'the unique win must come from removing the lethal opponent before its first reply');
    return {
      worldId: cell.worldId,
      policyId: cell.opponentPolicyIdentity.id,
      utilities: observedUtilities,
      uniqueTopCandidateHandle: top.candidateHandle,
      uniqueTopTargetId: probeLegalActions[topIndex].targetId
    };
  });
  const pairedDecisionStability = buildPairedDecisionStabilityReport({
    allCells: result.evaluation.worldCells,
    selectedWorlds: probeWorlds,
    selectedPolicies: probePolicies
  });
  const comparison = pairedDecisionStability.policyComparisons[0];
  assert.equal(comparison.decisionChoice.compared, definition.pairedWorldCount,
    'the unique-top probe must produce one non-tied paired policy-choice comparison per same-root replica');
  assert.equal(comparison.decisionChoice.agreed, definition.pairedWorldCount,
    'the two policies must agree on the unique terminal-utility maximum in both replicas');
  assert.equal(comparison.decisionChoice.disagreed, 0);
  assert.equal(comparison.decisionChoice.tieWithheld, 0,
    'the unique-top probe must not hide its choice behind a tie');
  process.stdout.write('R824 non-tied terminal-utility decision probe: ' + JSON.stringify({
    evidenceClass: 'synthetic_assumption',
    syntheticOnly: true,
    rootCandidateCount: probeLegalActions.length,
    utilityScale: { loss: 0, confirmedDraw: 0.5, win: 1 },
    uniqueTopRows,
    pairedDecisionChoice: comparison.decisionChoice,
    expectedContinuationReceipts: result.evaluation.continuationReceiptCoverage.expectedReceiptCount,
    issuedContinuationReceipts: result.evaluation.continuationReceiptCoverage.issuedReceiptCount,
    unavailableContinuationReceipts: result.evaluation.continuationReceiptCoverage.unavailableReceiptCount,
    qualification: 'synthetic terminal-outcome comparison only; not optimal-action ground truth or calibrated WPR'
  }) + '\n');
  return pairedDecisionStability;
}

// Measure the maintained prepared-root reuse optimization over paired
// mechanics worlds and actor states. Each cell still performs its own exact
// root preflight; only duplicate forced-root enumeration is reused. The
// semantic fingerprint excludes horizon/config identity but retains every
// branch, terminal result and continuation observation.
const candidateSetsByWorldId = new Map(verifiedRootCandidateSetsByWorld.map(row => [row.worldId, row]));
function selectBalancedMechanicsWorlds(stateWorldsPerMechanics, stateWorldIndices = null) {
  const indices = stateWorldIndices == null
    ? Array.from({ length: stateWorldsPerMechanics }, (_unused, index) => index)
    : stateWorldIndices.slice();
  assert.equal(indices.length, stateWorldsPerMechanics,
    'the selected benchmark indices must match the requested state count');
  assert.equal(new Set(indices).size, indices.length,
    'the selected benchmark indices must be unique');
  assert.ok(indices.every(index => Number.isSafeInteger(index)
    && index >= 0 && index < BENCHMARK_MANIFEST.actorStateWorldsPerMechanics),
  'the selected benchmark indices must be within the pinned actor-state inventory');

  return mechanicsWorlds.flatMap(mechanics => {
    const prefix = 'r824-scale-mechanics-' + mechanics.id + '-state-';
    const selected = indices.map(index => {
      const suffix = String(index + 1).padStart(2, '0');
      const world = worlds.find(candidate => candidate.worldId === prefix + suffix);
      assert.ok(world, mechanics.id + ' must supply every explicitly selected benchmark state');
      return world;
    });
    assert.equal(selected.length, stateWorldsPerMechanics,
      mechanics.id + ' must supply the requested paired benchmark state count');
    return selected;
  });
}
function candidateSetsForWorlds(selectedWorlds) {
  return selectedWorlds.map(world => {
    const candidateSet = candidateSetsByWorldId.get(world.worldId);
    assert.ok(candidateSet, 'every selected mechanics world must retain its exact root candidate identity');
    return candidateSet;
  });
}

function createPreparedRootReuseProbeWorlds(primaryWorlds) {
  const probeWorlds = [];
  const probeCandidateSets = [];
  const probeHp = BENCHMARK_MANIFEST.preparedRootReuseProbe.controlledActorHp;
  const probeOpponentHp = BENCHMARK_MANIFEST.preparedRootReuseProbe.opponentHp;
  assert.ok(Number.isSafeInteger(probeOpponentHp) && probeOpponentHp > 0,
    'prepared-root reuse probe must declare a positive opponent HP');
  for (const primaryWorld of primaryWorlds) {
    const scenario = structuredClone(primaryWorld.scenario);
    scenario.scenarioId = primaryWorld.worldId + '-prepared-root-reuse';
    scenario.sourceMatchId = scenario.sourceMatchId + '-prepared-root-reuse';
    scenario.initialStateCluster = scenario.initialStateCluster + '-prepared-root-reuse';
    const controlledActor = scenario.initialState.find(unit => String(unit.id) === ACTOR_ID);
    assert.ok(controlledActor, 'prepared-root reuse probe must retain its controlled actor');
    controlledActor.hp = probeHp;
    controlledActor.maxHP = probeHp;
    // Each opponent must survive one ordinary Slash so the forced-root
    // branch reaches a later controlled-actor decision, but remain defeatable
    // before the fixed 32-ply horizon. A probe HP above three base attack
    // cores can make ordinary Slash branches non-terminal within that horizon.
    assert.ok(probeOpponentHp > controlledActor.attackCore,
      'prepared-root reuse opponents must survive one ordinary Slash');
    assert.ok(probeOpponentHp < controlledActor.attackCore * 3,
      'prepared-root reuse opponents must remain terminalizable within 32 plies');
    for (let unitIndex = 0; unitIndex < scenario.initialState.length; unitIndex += 1) {
      const unit = scenario.initialState[unitIndex];
      if (unit.side === 'enemy' && unit.hp > 0) {
        unit.hp = probeOpponentHp;
        unit.maxHP = probeOpponentHp;
      }
    }
    scenario.benchmarkControlledActorHp = probeHp;
    scenario.benchmarkPreparedRootOpponentHp = probeOpponentHp;
    scenario.benchmarkControlledActorHpBand = 'prepared_root_reuse_probe';

    const mechanics = mechanicsWorlds.find(row =>
      primaryWorld.worldId.includes('-mechanics-' + row.id + '-'));
    assert.ok(mechanics, 'prepared-root reuse probe must retain its exact mechanics hypothesis');
    const worldId = scenario.scenarioId;
    const provided = legalActionsProvider(structuredClone(scenario.initialState), ACTOR_ID, {
      scenarioId: worldId, phase: 'r824_prepared_root_reuse_probe_preflight'
    });
    assert.equal(provided.complete, true);
    assert.equal(provided.actions.length, mechanics.rootCandidateCount);
    const legalActions = Runner.validateActionSet(scenario.initialState, ACTOR_ID, provided);
    probeWorlds.push({
      ...primaryWorld,
      worldId,
      scenario,
      evidenceRef: 'fixture://r824/prepared-root-reuse/' + worldId,
      evidenceSha256: Runner.hashJson(scenario.initialState)
    });
    probeCandidateSets.push({
      worldId,
      legalActions,
      candidateSetSha256: Runner.hashJson(legalActions),
      hypothesisTrace: mechanics.hypothesisTrace
    });
  }
  assert.equal(probeWorlds.length, primaryWorlds.length);
  return { worlds: probeWorlds, candidateSets: probeCandidateSets };
}

const reuseProbeManifest = BENCHMARK_MANIFEST.preparedRootReuseProbe;
const primaryReuseProbeWorlds = selectBalancedMechanicsWorlds(
  reuseProbeManifest.stateWorldIndices.length, reuseProbeManifest.stateWorldIndices
);
const { worlds: reuseProbeWorlds, candidateSets: reuseProbeCandidateSets } =
  createPreparedRootReuseProbeWorlds(primaryReuseProbeWorlds);
const reuseProbePolicies = policies.slice(0, 2);
const preparedRootReuseOff = runWorkload({
  label: 'prepared-root-reuse-off',
  selectedWorlds: reuseProbeWorlds,
  selectedCandidateSets: reuseProbeCandidateSets,
  selectedPolicies: reuseProbePolicies,
  maxCells: 16,
  horizonPlies: 32,
  reusePrevalidatedRootActionSet: false
});
const preparedRootReuseOn = runWorkload({
  label: 'prepared-root-reuse-on',
  selectedWorlds: reuseProbeWorlds,
  selectedCandidateSets: reuseProbeCandidateSets,
  selectedPolicies: reuseProbePolicies,
  maxCells: 16,
  horizonPlies: 32,
  reusePrevalidatedRootActionSet: true
});
assert.equal(preparedRootReuseOff.expectedCellCount, 16);
assert.equal(preparedRootReuseOff.candidateOutcomeCount, 72);
assert.equal(preparedRootReuseOn.expectedCellCount, preparedRootReuseOff.expectedCellCount);
assert.equal(preparedRootReuseOn.candidateOutcomeCount, preparedRootReuseOff.candidateOutcomeCount);
assert.equal(preparedRootReuseOff.rootPreflightCalls, 16);
assert.equal(preparedRootReuseOn.rootPreflightCalls, 16);
assert.equal(preparedRootReuseOff.forcedRootSimulationEnumerationCalls, 72);
assert.equal(preparedRootReuseOn.forcedRootSimulationEnumerationCalls, 0);
assert.equal(preparedRootReuseOn.otherSimulationEnumerationCalls,
  preparedRootReuseOff.otherSimulationEnumerationCalls,
  'prepared-root reuse must not skip opponent or subsequent simulation action enumeration');
assert.ok(preparedRootReuseOff.otherSimulationEnumerationCalls > 0,
  'the paired workload must exercise non-root simulation action enumeration');
assert.equal(preparedRootReuseOn.terminalSemanticsSha256,
  preparedRootReuseOff.terminalSemanticsSha256,
  'prepared-root reuse must preserve exact world, candidate, trajectory, terminal and continuation semantics');

const typicalWorkload = BENCHMARK_MANIFEST.workloads.typical;
const typicalWorldCount = typicalWorkload.stateWorldsPerMechanics * mechanicsWorlds.length;
const typicalWorlds = selectBalancedMechanicsWorlds(
  typicalWorkload.stateWorldsPerMechanics, typicalWorkload.stateWorldIndices
);
const typicalCandidateSets = candidateSetsForWorlds(typicalWorlds);
const typicalStateWorlds = typicalWorlds.filter(world =>
  world.worldId.includes('-mechanics-baseline-'));
assert.deepEqual([...new Set(typicalStateWorlds.map(world =>
  world.scenario.benchmarkHpBand))].sort((left, right) => left - right), [0, 1, 2, 3],
'typical workload must cover all four intended HP bands');
assert.deepEqual([...new Set(typicalStateWorlds.map(world =>
  world.scenario.benchmarkEquipmentLevel))].sort((left, right) => left - right), [0, 350],
'typical workload must cover both equipment extremes in every HP band');
assert.deepEqual(typicalStateWorlds.map(world => world.scenario.benchmarkStateIndex),
  typicalWorkload.stateWorldIndices,
'typical workload must use the exact manifest-pinned stratified indices');
assert.equal(new Set(typicalWorlds.map(world =>
  world.worldId.includes('-mechanics-baseline-') ? 'baseline' : 'power-slash')).size,
  mechanicsWorlds.length,
  'typical benchmark must cover every manifest mechanics world');
const typicalPolicies = policies.slice(0, typicalWorkload.policyCount);
const horizonBoundaryProbe = runHorizonBoundaryProbe();
const uniqueTopDecisionChoiceProbe = runUniqueTopDecisionChoiceProbe();
const typical = runWorkload({
  label: 'typical', selectedWorlds: typicalWorlds, selectedCandidateSets: typicalCandidateSets,
  selectedPolicies: typicalPolicies, maxCells: typicalWorkload.maxCells,
  horizonPlies: typicalWorkload.horizonPlies, maxTotalBranches: typicalWorkload.maxTotalBranches,
  expectedUnavailableReceiptCount: typicalWorkload.expectedUnavailableContinuationReceiptCount,
  unavailableReceiptReason: typicalWorkload.unavailableContinuationReceiptReason
});
assert.equal(typical.mechanicsWorldCount, mechanicsWorlds.length);
assert.equal(typical.rolloutHorizonPlies, typicalWorkload.horizonPlies);
assert.equal(typical.actorStateWorldCountPerMechanics, typicalWorkload.stateWorldsPerMechanics);
assert.equal(typical.opponentPolicyCount, typicalWorkload.policyCount);
assert.equal(typical.expectedCellCount, typicalWorldCount * typicalWorkload.policyCount);
const meanCandidateCount = mechanicsWorlds.reduce((sum,row)=>sum+row.rootCandidateCount,0)/mechanicsWorlds.length;
assert.equal(typical.candidateOutcomeCount, typical.expectedCellCount * meanCandidateCount);
assert.ok(typical.pairedDecisionStability.policyComparisons.some(row=>row.policyFamily==='r377_engine_plus_game_managed'));
assert.ok(typical.pairedDecisionStability.policyComparisons.some(row=>row.policyFamily==='r378_synthetic_timeout_trace_hypothesis'));

// Compare the same typical workload at the full 32-ply horizon. Keeping the
// worlds, candidate sets, policy identities and paging limit fixed isolates
// the rollout-horizon dimension without changing scenario semantics.
const typicalFullHorizonWorkload = BENCHMARK_MANIFEST.workloads.typicalFullHorizon;
assert.equal(typicalFullHorizonWorkload.stateWorldsPerMechanics, typicalWorkload.stateWorldsPerMechanics);
assert.equal(typicalFullHorizonWorkload.policyCount, typicalWorkload.policyCount);
const typicalFullHorizonWorlds = selectBalancedMechanicsWorlds(
  typicalFullHorizonWorkload.stateWorldsPerMechanics, typicalFullHorizonWorkload.stateWorldIndices
);
assert.deepEqual(typicalFullHorizonWorlds.map(world => world.worldId),
  typicalWorlds.map(world => world.worldId),
  'typical and full-horizon comparisons must use identical state/mechanics worlds');
const typicalFullHorizon = runWorkload({
  label: 'typical-full-horizon', selectedWorlds: typicalFullHorizonWorlds,
  selectedCandidateSets: candidateSetsForWorlds(typicalFullHorizonWorlds),
  selectedPolicies: typicalPolicies, maxCells: typicalFullHorizonWorkload.maxCells,
  horizonPlies: typicalFullHorizonWorkload.horizonPlies,
  maxTotalBranches: typicalFullHorizonWorkload.maxTotalBranches,
  expectedUnavailableReceiptCount: typicalFullHorizonWorkload.expectedUnavailableContinuationReceiptCount,
  unavailableReceiptReason: typicalFullHorizonWorkload.unavailableContinuationReceiptReason
});
assert.equal(typicalFullHorizon.rolloutHorizonPlies, typicalFullHorizonWorkload.horizonPlies);
assert.equal(typicalFullHorizon.expectedCellCount, typical.expectedCellCount);
assert.equal(typicalFullHorizon.completedCellCount, typical.completedCellCount);
assert.equal(typicalFullHorizon.candidateOutcomeCount, typical.candidateOutcomeCount);
assert.equal(typicalFullHorizon.terminalSemanticsSha256, typical.terminalSemanticsSha256,
  'raising the cap from 16 to 32 plies must not alter completed branches that terminalize by ply 8');
assert.equal(typicalFullHorizon.expectedContinuationReceiptCount, typical.expectedContinuationReceiptCount);
assert.equal(typicalFullHorizon.expectedUnavailableContinuationReceiptCount, typical.expectedUnavailableContinuationReceiptCount);
assert.equal(typicalFullHorizon.issuedContinuationReceiptCount, typical.issuedContinuationReceiptCount);
assert.equal(typicalFullHorizon.unavailableContinuationReceiptCount, typical.unavailableContinuationReceiptCount);

const stressWorkload = BENCHMARK_MANIFEST.workloads.stress;
assert.equal(stressWorkload.stateWorldsPerMechanics, stateWorldCountPerMechanics);
assert.equal(stressWorkload.policyCount, policies.length);
// The full stress grid contains completed terminal branches where no later
// same-actor decision exists. Pin those dispositions instead of requiring
// fictitious continuation receipts; runWorkload verifies each row is a known
// terminal outcome with the exact manifest-pinned reason.
const stress = runWorkload({
  label: 'stress', selectedWorlds: worlds, selectedCandidateSets: verifiedRootCandidateSetsByWorld,
  selectedPolicies: policies.slice(0, stressWorkload.policyCount), maxCells: stressWorkload.maxCells,
  horizonPlies: stressWorkload.horizonPlies, maxTotalBranches: stressWorkload.maxTotalBranches,
  expectedUnavailableReceiptCount: stressWorkload.expectedUnavailableContinuationReceiptCount,
  unavailableReceiptReason: stressWorkload.unavailableContinuationReceiptReason
});
assert.equal(stress.mechanicsWorldCount, mechanicsWorlds.length);
assert.equal(stress.rolloutHorizonPlies, stressWorkload.horizonPlies);
assert.equal(stress.actorStateWorldCountPerMechanics, stressWorkload.stateWorldsPerMechanics);
assert.equal(stress.opponentPolicyCount, stressWorkload.policyCount);
assert.equal(stress.expectedCellCount, worlds.length * stressWorkload.policyCount);
assert.equal(stress.completedCellCount, stress.expectedCellCount);
assert.equal(stress.candidateOutcomeCount, 2304);
assert.equal(stress.expectedContinuationReceiptCount,
  stress.candidateOutcomeCount - stressWorkload.expectedUnavailableContinuationReceiptCount);
assert.equal(stress.issuedContinuationReceiptCount, stress.expectedContinuationReceiptCount);
assert.equal(stress.unavailableContinuationReceiptCount,
  stressWorkload.expectedUnavailableContinuationReceiptCount);
assert.equal(stress.unavailableContinuationReceiptReason,
  stressWorkload.unavailableContinuationReceiptReason);
assert.ok(stress.cellLatencyMs.p50 >= 0
  && stress.cellLatencyMs.p95 >= stress.cellLatencyMs.p50
  && stress.cellLatencyMs.p99 >= stress.cellLatencyMs.p95);



// Unvisited world/policy cells must receive a first attempt before persistent
// failures are retried. Otherwise maxCells: 1 can retry the same failing cell
// forever and never cover the remainder of the grid.
{
  const resumeWorlds = worlds.slice(0, 2);
  const resumeCandidateSets = verifiedRootCandidateSetsByWorld.slice(0, 2);
  const resumePolicies = policies.slice(0, 2);
  const resumeSettings = {
    worlds: resumeWorlds,
    opponentPolicies: resumePolicies,
    legalActionsProvider: null,
    verifiedRootLegalActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    verifiedRootCandidateSetsByWorld: resumeCandidateSets,
    baselineWorldId: worlds[0].worldId,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 32,
    maxCells: 1,
    maxTotalBranches: 6,
    enableCellResultCache: false
  };
  let holdFirstWorldFailures = true;
  let firstWorldFailureCount = 0;
  let providerCalls = 0;
  const retryableProvider = (roster, currentActorId, context = {}) => {
    providerCalls += 1;
    if (holdFirstWorldFailures && context.scenarioId === resumeWorlds[0].scenario.scenarioId) {
      firstWorldFailureCount += 1;
      throw new Error('R824 synthetic persistent schedule-cell failure');
    }
    return legalActionsProvider(roster, currentActorId, context);
  };
  const settings = { ...resumeSettings, legalActionsProvider: retryableProvider };
  const failedPage = Ensemble.runOpponentPolicyEnsemble(settings);
  assert.equal(firstWorldFailureCount, 1,
    'the first world/policy cell must encounter the persistent provider failure');
  assert.equal(failedPage.evaluation.worldCells.length, 0);
  assert.equal(failedPage.diagnostics.cells.length, 1);
  assert.equal(failedPage.diagnostics.cells[0].status, 'omitted');
  assert.equal(failedPage.evaluation.continuationReceiptCoverage.issuedReceiptCount, 0);
  assert.equal(failedPage.evaluation.continuationReceiptCoverage.omittedCellReceiptCount,
    resumeCandidateSets[0].legalActions.length);
  const failedCellKey = failedPage.diagnostics.cells[0].cellKey;
  const failedCursor = failedPage.diagnostics.performance.schedule.nextCursor;
  assert.ok(failedCursor, 'a failed cell must produce a resumable cursor');
  assert.equal(failedCursor.nextIndex, 1);
  assert.deepEqual(failedCursor.pendingCellKeys, [failedCellKey]);
  assert.equal(failedPage.diagnostics.performance.schedule.retryCellCount, 0);
  assert.equal(failedPage.diagnostics.performance.schedule.newCellCount, 1);

  const badCheckpoint = { ...failedCursor, checkpointSha256: DIGEST('f') };
  const callsBeforeRejectedCursors = providerCalls;
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    ...settings,
    resumeCursor: badCheckpoint
  }), error => error?.code === 'R824_SCHEDULE_CURSOR_INVALID',
  'a cursor with a modified checkpoint digest must fail before any retry work');

  const duplicatePending = {
    ...failedCursor,
    pendingCellKeys: [...failedCursor.pendingCellKeys, ...failedCursor.pendingCellKeys]
  };
  duplicatePending.checkpointSha256 = Runner.hashJson({
    schema: duplicatePending.schema,
    scheduleSha256: duplicatePending.scheduleSha256,
    nextIndex: duplicatePending.nextIndex,
    pendingCellKeys: duplicatePending.pendingCellKeys
  });
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    ...settings,
    resumeCursor: duplicatePending
  }), error => error?.code === 'R824_SCHEDULE_CURSOR_INVALID',
  'a recomputed checkpoint must still reject duplicate pending cell identities');

  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    ...settings,
    horizonPlies: 31,
    resumeCursor: failedCursor
  }), error => error?.code === 'R824_SCHEDULE_CURSOR_INPUT_MISMATCH',
  'a cursor from a 32-ply schedule must not resume under a different rollout horizon');

  const alteredPolicy = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-resume-cursor-altered-policy',
    version: 'r376-resume-cursor-altered-policy-v1',
    seed: 82991,
    defaultProfile: { rotationSlots: [RESPONSE_SKILL], targetType: 'st_low' }
  });
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    ...settings,
    opponentPolicies: [alteredPolicy, resumePolicies[1]],
    resumeCursor: failedCursor
  }), error => error?.code === 'R824_SCHEDULE_CURSOR_INPUT_MISMATCH',
  'a cursor must not resume against a different policy/candidate/world schedule');
  assert.equal(providerCalls, callsBeforeRejectedCursors,
    'invalid or foreign resume cursors must be rejected before invoking the response provider');

  function resumePage(resumeCursor = failedCursor) {
    return Ensemble.runOpponentPolicyEnsemble({
      ...settings,
      resumeCursor
    });
  }

  const advancePageA = resumePage();
  const advancePageB = resumePage();
  for (const page of [advancePageA, advancePageB]) {
    assert.equal(page.diagnostics.performance.schedule.retryCellCount, 0,
      'fresh unvisited work must take the page before the persistently failing retry');
    assert.equal(page.diagnostics.performance.schedule.newCellCount, 1);
    assert.equal(page.evaluation.worldCells.length, 1);
    assert.equal(page.diagnostics.cells[0].status, 'complete');
    const cell = page.evaluation.worldCells[0];
    const cellCandidateSet = resumeCandidateSets.find(row => row.worldId === cell.worldId);
    assert.ok(cellCandidateSet);
    assert.equal(page.evaluation.continuationReceiptCoverage.scheduledReceiptCount,
      cellCandidateSet.legalActions.length);
    assert.equal(page.evaluation.continuationReceiptCoverage.issuedReceiptCount,
      cellCandidateSet.legalActions.length);
    assert.equal(page.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
    assert.equal(cell.candidateOutcomes.length, cellCandidateSet.legalActions.length);
    for (const row of cell.candidateOutcomes) {
      const receipt = row.continuationReceipt;
      assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(receipt),
        'every fresh-cell candidate must receive a branded continuation receipt');
      assert.strictEqual(Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
        rootDecisionPointSha256: Runner.hashJson(receipt.rootDecisionPointIdentity),
        sourceWorldIdentity: receipt.sourceWorldIdentity,
        opponentPolicyIdentity: receipt.opponentPolicyIdentity,
        simulatorIdentity: receipt.simulatorIdentity,
        rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
        trajectorySha256: receipt.trajectorySha256,
        terminalStateSha256: receipt.terminalStateSha256,
        continuationStateSha256: receipt.continuation.stateSha256,
        continuationObservationSha256: receipt.continuation.observationSha256,
        continuationCursor: receipt.continuation.cursor,
        featureCutoff: 'pre_action_exclusive',
        postDecisionOutcomeIncluded: false
      }), receipt);
    }
  }
  assert.deepEqual(advancePageA.evaluation.worldCells, advancePageB.evaluation.worldCells,
    'replaying the same valid cursor must reproduce identical cell and receipt identities');
  assert.deepEqual(advancePageA.diagnostics.performance.schedule.nextCursor,
    advancePageB.diagnostics.performance.schedule.nextCursor,
    'deterministic cursor replay must yield the same next checkpoint');
  assert.equal(advancePageA.diagnostics.performance.schedule.nextCursor.nextIndex, 2);
  assert.deepEqual(advancePageA.diagnostics.performance.schedule.nextCursor.pendingCellKeys,
    [failedCellKey],
    'the old failed cell remains pending while a later world/policy cell is attempted');

  const resumedCells = [...advancePageA.evaluation.worldCells];
  let nextCursor = advancePageA.diagnostics.performance.schedule.nextCursor;
  let resumedPageCount = 1;
  let secondFailedCellKey = null;
  const expectedCellCount = resumeWorlds.length * resumePolicies.length;
  while (nextCursor && nextCursor.nextIndex < expectedCellCount) {
    const page = resumePage(nextCursor);
    assert.equal(page.diagnostics.performance.schedule.retryCellCount, 0,
      'unvisited schedule entries must continue to advance ahead of pending retries');
    assert.equal(page.diagnostics.performance.schedule.newCellCount, 1);
    assert.equal(page.diagnostics.cells.length, 1);
    if (page.diagnostics.cells[0].status === 'omitted') {
      assert.equal(page.diagnostics.cells[0].errorCode, 'R824_CELL_FAILED');
      assert.equal(JSON.parse(page.diagnostics.cells[0].cellKey)[0], resumeWorlds[0].worldId,
        'the second policy cell in the persistently failing world must also remain explicitly pending');
      secondFailedCellKey = page.diagnostics.cells[0].cellKey;
    } else {
      assert.equal(page.diagnostics.cells[0].status, 'complete');
      assert.equal(page.evaluation.worldCells.length, 1);
      resumedCells.push(...page.evaluation.worldCells);
    }
    nextCursor = page.diagnostics.performance.schedule.nextCursor;
    resumedPageCount += 1;
    assert.ok(resumedPageCount < 9,
      'a persistent pending failure must not prevent first attempts of later world-policy cells');
  }

  assert.ok(nextCursor, 'the two persistent failures must remain pending after the first full schedule pass');
  assert.equal(nextCursor.nextIndex, expectedCellCount);
  assert.equal(nextCursor.pendingCellKeys.length, 2);
  assert.equal(firstWorldFailureCount, 2);
  assert.equal(secondFailedCellKey !== null, true);
  assert.deepEqual(nextCursor.pendingCellKeys, [failedCellKey, secondFailedCellKey]);
  const pendingQueueBeforeTamper = providerCalls;
  const reorderedQueue = {
    ...nextCursor,
    pendingCellKeys: nextCursor.pendingCellKeys.slice().reverse()
  };
  assert.throws(() => Ensemble.runOpponentPolicyEnsemble({
    ...settings,
    resumeCursor: reorderedQueue
  }), error => error?.code === 'R824_SCHEDULE_CURSOR_INVALID',
  'pending retry order is checkpoint-bound and cannot be reordered without a matching digest');
  assert.equal(providerCalls, pendingQueueBeforeTamper,
    'a reordered retry queue must be rejected before invoking the response provider');
  assert.equal(resumedCells.length, 2,
    'both cells in the healthy world must complete before either persistent failure is retried');

  // Repeated failures rotate behind other pending work instead of owning every
  // retry page. Both failed cells must receive another attempt in turn.
  const persistentRetryPageA = resumePage(nextCursor);
  assert.equal(persistentRetryPageA.diagnostics.performance.schedule.retryCellCount, 1);
  assert.equal(persistentRetryPageA.diagnostics.performance.schedule.newCellCount, 0);
  assert.equal(persistentRetryPageA.diagnostics.cells[0].status, 'omitted');
  assert.equal(firstWorldFailureCount, 3);
  resumedPageCount += 1;
  nextCursor = persistentRetryPageA.diagnostics.performance.schedule.nextCursor;
  assert.deepEqual(nextCursor.pendingCellKeys, [secondFailedCellKey, failedCellKey],
    'the failed head entry must rotate behind other pending cells');

  const persistentRetryPageB = resumePage(nextCursor);
  assert.equal(persistentRetryPageB.diagnostics.performance.schedule.retryCellCount, 1);
  assert.equal(persistentRetryPageB.diagnostics.performance.schedule.newCellCount, 0);
  assert.equal(persistentRetryPageB.diagnostics.cells[0].status, 'omitted');
  assert.equal(firstWorldFailureCount, 4);
  resumedPageCount += 1;
  nextCursor = persistentRetryPageB.diagnostics.performance.schedule.nextCursor;
  assert.deepEqual(nextCursor.pendingCellKeys, [failedCellKey, secondFailedCellKey],
    'the retry queue must continue rotating after every failed attempt');

  // Once the provider recovers, the exact pending entries are retried with
  // their original identities and can complete without restarting the grid.
  holdFirstWorldFailures = false;
  while (nextCursor) {
    const page = resumePage(nextCursor);
    assert.equal(page.diagnostics.performance.schedule.retryCellCount, 1);
    assert.equal(page.diagnostics.performance.schedule.newCellCount, 0);
    assert.equal(page.diagnostics.cells.length, 1);
    assert.equal(page.diagnostics.cells[0].status, 'complete');
    assert.equal(page.evaluation.worldCells.length, 1);
    resumedCells.push(...page.evaluation.worldCells);
    nextCursor = page.diagnostics.performance.schedule.nextCursor;
    resumedPageCount += 1;
    assert.ok(resumedPageCount < 9, 'each pending cell must be retried exactly once after recovery');
  }
  assert.equal(resumedPageCount, 7,
    'the first sweep covers four world/policy cells, two failed retry turns rotate, and recovery completes both');
  assert.equal(resumedCells.length, 4);
  assert.equal(new Set(resumedCells.map(cell => cell.worldId + '|' + cell.opponentPolicyIdentity.id)).size, 4,
    'resuming after persistent failures must produce every world-policy cell exactly once');
  const resumedReceiptRows = resumedCells.flatMap(cell => cell.candidateOutcomes);
  assert.equal(resumedReceiptRows.length, 18);
  assert.ok(resumedReceiptRows.every(row => row.complete && row.terminal
    && row.continuationReceiptStatus === 'issued'
    && Ensemble.isSimulatorCreatedContinuationReceipt(row.continuationReceipt)),
  'the recovered schedule must preserve every candidate-specific continuation receipt');
  for (const row of resumedReceiptRows) {
    const receipt = row.continuationReceipt;
    assert.strictEqual(Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
      rootDecisionPointSha256: Runner.hashJson(receipt.rootDecisionPointIdentity),
      sourceWorldIdentity: receipt.sourceWorldIdentity,
      opponentPolicyIdentity: receipt.opponentPolicyIdentity,
      simulatorIdentity: receipt.simulatorIdentity,
      rolloutConfigurationSha256: receipt.rolloutConfigurationSha256,
      trajectorySha256: receipt.trajectorySha256,
      terminalStateSha256: receipt.terminalStateSha256,
      continuationStateSha256: receipt.continuation.stateSha256,
      continuationObservationSha256: receipt.continuation.observationSha256,
      continuationCursor: receipt.continuation.cursor,
      featureCutoff: 'pre_action_exclusive',
      postDecisionOutcomeIncluded: false
    }), receipt,
    'every candidate across all resumed pages must pass the producer-owned receipt validator');
  }
}

// Fresh cells that cannot fit after an earlier whole-cell reservation remain
// ahead of older failures. A complete schedule requires at least two distinct
// response policies; the fixture covers the diagonal and remainder cell order.
{
  const fairWorlds = worlds.slice(0, 3);
  const fairCandidateSets = verifiedRootCandidateSetsByWorld.slice(0, 3);
  const fairPolicies = policies.slice(0, 2);
  let holdFairFailure = true;
  let fairFirstWorldFailureCount = 0;
  const fairProvider = (roster, currentActorId, context = {}) => {
    if (holdFairFailure
        && context.scenarioId === fairWorlds[0].scenario.scenarioId) {
      fairFirstWorldFailureCount += 1;
      throw new Error('R824 synthetic fair-queue persistent failure');
    }
    return legalActionsProvider(roster, currentActorId, context);
  };
  const fairSettings = {
    worlds: fairWorlds,
    opponentPolicies: fairPolicies,
    legalActionsProvider: fairProvider,
    verifiedRootLegalActions,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    verifiedRootCandidateSetsByWorld: fairCandidateSets,
    baselineWorldId: worlds[0].worldId,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 32,
    maxCells: 2,
    maxTotalBranches: 6,
    enableCellResultCache: false
  };
  const firstPage = Ensemble.runOpponentPolicyEnsemble(fairSettings);
  assert.equal(firstPage.diagnostics.performance.schedule.newCellCount, 2);
  assert.equal(firstPage.diagnostics.performance.schedule.retryCellCount, 0);
  assert.equal(firstPage.diagnostics.performance.schedule.branchBudgetDeferredCellCount, 1);
  assert.equal(firstPage.diagnostics.cells.length, 1);
  assert.equal(firstPage.diagnostics.cells[0].status, 'omitted');
  assert.equal(JSON.parse(firstPage.diagnostics.cells[0].cellKey)[0], fairWorlds[0].worldId);
  assert.equal(fairFirstWorldFailureCount, 1);
  const firstCursor = firstPage.diagnostics.performance.schedule.nextCursor;
  assert.ok(firstCursor);
  const failedKey = firstPage.diagnostics.cells[0].cellKey;
  const firstDeferredKey = firstCursor.pendingCellKeys[0];
  assert.equal(JSON.parse(firstDeferredKey)[0], fairWorlds[1].worldId);
  assert.deepEqual(firstCursor.pendingCellKeys, [firstDeferredKey, failedKey],
    'the first unattempted branch-budget deferral takes priority over the older failure');

  // The diagonal schedule's third world gets both policy first attempts before
  // either the unattempted six-candidate cell or the old failed cell is retried.
  const secondPage = Ensemble.runOpponentPolicyEnsemble({
    ...fairSettings,
    resumeCursor: firstCursor
  });
  assert.equal(secondPage.diagnostics.performance.schedule.newCellCount, 2);
  assert.equal(secondPage.diagnostics.performance.schedule.retryCellCount, 0);
  assert.equal(secondPage.diagnostics.performance.schedule.branchBudgetDeferredCellCount, 0);
  assert.equal(secondPage.evaluation.worldCells.length, 2);
  assert.ok(secondPage.evaluation.worldCells.every(cell => cell.worldId === fairWorlds[2].worldId));
  assert.equal(new Set(secondPage.evaluation.worldCells.map(cell =>
    cell.opponentPolicyIdentity.id)).size, 2);
  const secondCursor = secondPage.diagnostics.performance.schedule.nextCursor;
  assert.ok(secondCursor);
  assert.deepEqual(secondCursor.pendingCellKeys, [firstDeferredKey, failedKey]);

  // The remainder introduces another fresh six-candidate deferral and a
  // second failed policy cell. The never-executed deferral is again put first.
  const thirdPage = Ensemble.runOpponentPolicyEnsemble({
    ...fairSettings,
    resumeCursor: secondCursor
  });
  assert.equal(thirdPage.diagnostics.performance.schedule.newCellCount, 2);
  assert.equal(thirdPage.diagnostics.performance.schedule.retryCellCount, 0);
  assert.equal(thirdPage.diagnostics.performance.schedule.branchBudgetDeferredCellCount, 1);
  assert.equal(thirdPage.diagnostics.cells.length, 1);
  assert.equal(thirdPage.diagnostics.cells[0].status, 'omitted');
  assert.equal(JSON.parse(thirdPage.diagnostics.cells[0].cellKey)[0], fairWorlds[0].worldId);
  assert.equal(fairFirstWorldFailureCount, 2);
  const secondFailedKey = thirdPage.diagnostics.cells[0].cellKey;
  const secondDeferredKey = thirdPage.diagnostics.performance.schedule.nextCursor.pendingCellKeys[0];
  assert.equal(JSON.parse(secondDeferredKey)[0], fairWorlds[1].worldId);
  const thirdCursor = thirdPage.diagnostics.performance.schedule.nextCursor;
  assert.ok(thirdCursor);
  assert.deepEqual(thirdCursor.pendingCellKeys,
    [secondDeferredKey, firstDeferredKey, failedKey, secondFailedKey],
    'new budget deferrals stay ahead of earlier deferrals and attempted failures');

  // After the first sweep, pending deferrals are retried before failed cells.
  // A whole six-candidate cell owns the page budget, so the next deferral stays
  // at the queue head rather than being partially evaluated or silently dropped.
  const fourthPage = Ensemble.runOpponentPolicyEnsemble({
    ...fairSettings,
    resumeCursor: thirdCursor
  });
  assert.equal(fourthPage.diagnostics.performance.schedule.newCellCount, 0);
  assert.equal(fourthPage.diagnostics.performance.schedule.retryCellCount, 2);
  assert.equal(fourthPage.diagnostics.performance.schedule.branchBudgetDeferredCellCount, 1);
  assert.equal(fourthPage.evaluation.worldCells.length, 1);
  assert.equal(fourthPage.evaluation.worldCells[0].worldId, fairWorlds[1].worldId);
  const fourthCursor = fourthPage.diagnostics.performance.schedule.nextCursor;
  assert.ok(fourthCursor);
  assert.deepEqual(fourthCursor.pendingCellKeys, [firstDeferredKey, failedKey, secondFailedKey]);

  const fifthPage = Ensemble.runOpponentPolicyEnsemble({
    ...fairSettings,
    resumeCursor: fourthCursor
  });
  assert.equal(fifthPage.diagnostics.performance.schedule.newCellCount, 0);
  assert.equal(fifthPage.diagnostics.performance.schedule.retryCellCount, 2);
  assert.equal(fifthPage.diagnostics.performance.schedule.branchBudgetDeferredCellCount, 1);
  assert.equal(fifthPage.evaluation.worldCells.length, 1);
  assert.equal(fifthPage.evaluation.worldCells[0].worldId, fairWorlds[1].worldId);
  const fifthCursor = fifthPage.diagnostics.performance.schedule.nextCursor;
  assert.ok(fifthCursor);
  assert.deepEqual(fifthCursor.pendingCellKeys, [failedKey, secondFailedKey],
    'the older attempted failures remain pending after both unattempted deferrals complete');

  // Recovery clears both original failures without restarting the grid.
  holdFairFailure = false;
  const recoveredPage = Ensemble.runOpponentPolicyEnsemble({
    ...fairSettings,
    resumeCursor: fifthCursor
  });
  assert.equal(recoveredPage.diagnostics.performance.schedule.retryCellCount, 2);
  assert.equal(recoveredPage.diagnostics.performance.schedule.branchBudgetDeferredCellCount, 0);
  assert.equal(recoveredPage.evaluation.worldCells.length, 2);
  assert.ok(recoveredPage.evaluation.worldCells.every(cell => cell.worldId === fairWorlds[0].worldId));
  assert.equal(recoveredPage.diagnostics.performance.schedule.nextCursor, null);
  assert.equal(fairFirstWorldFailureCount, 2,
    'both policy cells in the failing world receive one attempt before their recovery');

  const completedFairCells = [
    ...secondPage.evaluation.worldCells,
    ...fourthPage.evaluation.worldCells,
    ...fifthPage.evaluation.worldCells,
    ...recoveredPage.evaluation.worldCells
  ];
  assert.equal(completedFairCells.length, 6);
  const fairCellIdentities = completedFairCells.map(cell =>
    cell.worldId + '|' + cell.opponentPolicyIdentity.id);
  assert.equal(new Set(fairCellIdentities).size, 6,
    'all six world-policy cells complete exactly once');
  const expectedFairCandidateOutcomes = fairCandidateSets.reduce(
    (total, row) => total + row.legalActions.length * fairPolicies.length, 0
  );
  assert.equal(completedFairCells.reduce(
    (total, cell) => total + cell.candidateOutcomes.length, 0
  ), expectedFairCandidateOutcomes);
  for (let worldIndex = 0; worldIndex < fairCandidateSets.length; worldIndex += 1) {
    const expected = fairCandidateSets[worldIndex];
    for (let policyIndex = 0; policyIndex < fairPolicies.length; policyIndex += 1) {
      const policy = fairPolicies[policyIndex];
      const cell = completedFairCells.find(row => row.worldId === expected.worldId
        && row.opponentPolicyIdentity.id === policy.id);
      assert.ok(cell, 'each exact world-policy pair must complete');
      assert.equal(cell.candidateOutcomes.length, expected.legalActions.length);
      assert.ok(cell.candidateOutcomes.every(row => row.complete && row.terminal
        && row.continuationReceiptStatus === 'issued'
        && Ensemble.isSimulatorCreatedContinuationReceipt(row.continuationReceipt)));
    }
  }
}

// R824 prepared-root reuse remains explicit and default-off in v4 per-world
// candidate mode. Each world-policy cell still performs its own exact root
// preflight; only repeated branch-local enumeration for the first forced
// action may be skipped, and only on the exact prepared-state digest.
const reuseWorlds = reuseProbeWorlds.filter(world => world.scenario.benchmarkStateIndex < 2);
const reuseCandidateSetByWorldId = new Map(reuseProbeCandidateSets.map(row => [row.worldId, row]));
const reuseCandidateSets = reuseWorlds.map(world => reuseCandidateSetByWorldId.get(world.worldId));
assert.equal(reuseWorlds.length, 4);
assert.ok(reuseCandidateSets.every(Boolean));
const reuseDecisionPointIdentity = createDecisionPointIdentity(reuseWorlds[0], reuseCandidateSets[0]);
const reusePolicies = policies.slice(0, 2);
const expectedReuseCandidateOutcomes = reuseCandidateSets.reduce(
  (total, row) => total + row.legalActions.length * reusePolicies.length, 0
);
assert.equal(expectedReuseCandidateOutcomes, 36);
function createReuseAuditProvider() {
  const calls = { rootPreflight: 0, forcedRootSimulation: 0, otherSimulation: 0 };
  const provider = (roster, currentActorId, context = {}) => {
    if (context.phase === 'counterfactual_root_preflight') calls.rootPreflight += 1;
    else if (context.phase === 'simulation' && context.ply === 0
        && String(currentActorId) === ACTOR_ID) calls.forcedRootSimulation += 1;
    else if (context.phase === 'simulation') calls.otherSimulation += 1;
    return legalActionsProvider(roster, currentActorId, context);
  };
  return { provider, calls };
}
function makeReuseSettings(provider, reusePrevalidatedRootActionSet) {
  return {
    worlds: reuseWorlds,
    opponentPolicies: reusePolicies,
    legalActionsProvider: provider,
    verifiedRootLegalActions: reuseCandidateSets[0].legalActions,
    verifiedRootCandidateSetSha256: reuseDecisionPointIdentity.candidateSetSha256,
    verifiedRootCandidateSetsByWorld: reuseCandidateSets,
    baselineWorldId: reuseWorlds[0].worldId,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity: reuseDecisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 32,
    maxCells: 8,
    maxTotalBranches: 800,
    enableCellResultCache: true,
    cellResultCacheMaxEntries: 16,
    cellResultCacheMaxBytes: 67108864,
    reusePrevalidatedRootActionSet
  };
}
const defaultReuseAudit = createReuseAuditProvider();
const defaultReuseResult = Ensemble.runOpponentPolicyEnsemble(makeReuseSettings(defaultReuseAudit.provider, false));
assert.equal(defaultReuseResult.diagnostics.rolloutConfiguration.reusePrevalidatedRootActionSet, false);
assert.equal(defaultReuseResult.evaluation.worldCells.length, 8);
assert.equal(defaultReuseResult.diagnostics.performance.workload.completedCellCount, 8);
assert.equal(defaultReuseResult.evaluation.continuationReceiptCoverage.expectedReceiptCount, expectedReuseCandidateOutcomes);
assert.equal(defaultReuseResult.evaluation.continuationReceiptCoverage.issuedReceiptCount, expectedReuseCandidateOutcomes);
assert.equal(defaultReuseResult.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
assert.equal(defaultReuseAudit.calls.rootPreflight, 8);
assert.equal(defaultReuseAudit.calls.forcedRootSimulation, expectedReuseCandidateOutcomes);
assert.equal(defaultReuseResult.diagnostics.performance.cellResultCache.misses, 8);
const enabledReuseAudit = createReuseAuditProvider();
const enabledReuseResult = Ensemble.runOpponentPolicyEnsemble(makeReuseSettings(enabledReuseAudit.provider, true));
assert.equal(enabledReuseResult.diagnostics.rolloutConfiguration.reusePrevalidatedRootActionSet, true);
assert.notEqual(enabledReuseResult.diagnostics.rolloutConfigurationSha256, defaultReuseResult.diagnostics.rolloutConfigurationSha256);
assert.equal(enabledReuseResult.evaluation.worldCells.length, 8);
assert.equal(enabledReuseResult.diagnostics.performance.workload.completedCellCount, 8);
assert.equal(enabledReuseResult.evaluation.continuationReceiptCoverage.expectedReceiptCount, expectedReuseCandidateOutcomes);
assert.equal(enabledReuseResult.evaluation.continuationReceiptCoverage.issuedReceiptCount, expectedReuseCandidateOutcomes);
assert.equal(enabledReuseResult.evaluation.continuationReceiptCoverage.unavailableReceiptCount, 0);
assert.equal(enabledReuseAudit.calls.rootPreflight, 8);
assert.equal(enabledReuseAudit.calls.forcedRootSimulation, 0);
assert.equal(enabledReuseResult.diagnostics.performance.cellResultCache.misses, 8);
function reuseSemanticFingerprint(result) {
  return result.evaluation.worldCells.map(cell => ({
    worldId: cell.worldId,
    policyIdentity: cell.opponentPolicyIdentity,
    rootCandidateSetSha256: cell.rootCandidateSetSha256,
    rootCandidateCount: cell.rootCandidateCount,
    candidateOutcomes: cell.candidateOutcomes.map(row => ({
      candidateExecutionKey: row.candidateExecutionKey,
      trajectorySha256: row.trajectorySha256,
      finalStateSha256: row.finalStateSha256,
      terminalOutcome: row.terminalOutcome,
      continuationReceiptStatus: row.continuationReceiptStatus,
      continuationReceipt: row.continuationReceipt ? {
        rootDecisionPointIdentity: row.continuationReceipt.rootDecisionPointIdentity,
        rootCandidateSetIdentity: row.continuationReceipt.rootCandidateSetIdentity,
        rootCandidate: row.continuationReceipt.rootCandidate,
        sourceWorldIdentity: row.continuationReceipt.sourceWorldIdentity,
        opponentPolicyIdentity: row.continuationReceipt.opponentPolicyIdentity,
        simulatorIdentity: row.continuationReceipt.simulatorIdentity,
        trajectorySha256: row.continuationReceipt.trajectorySha256,
        terminalStateSha256: row.continuationReceipt.terminalStateSha256,
        terminalOutcome: row.continuationReceipt.terminalOutcome,
        continuation: row.continuationReceipt.continuation
      } : null
    }))
  }));
}
assert.deepEqual(reuseSemanticFingerprint(enabledReuseResult), reuseSemanticFingerprint(defaultReuseResult));
const enabledReplayAudit = createReuseAuditProvider();
const enabledReplay = Ensemble.runOpponentPolicyEnsemble(makeReuseSettings(enabledReplayAudit.provider, true));
assert.equal(enabledReplay.diagnostics.performance.cellResultCache.hits, 8);
assert.equal(enabledReplay.diagnostics.performance.cellResultCache.misses, 0);
assert.equal(enabledReplay.diagnostics.performance.workload.cachedCellCount, 8);
assert.equal(enabledReplayAudit.calls.rootPreflight, 0);
assert.equal(enabledReplayAudit.calls.forcedRootSimulation, 0);

// The same cell key under a different horizon is a different computation.
// Reusing a prepared-root mode must not let the 32-ply cache answer a 31-ply
// request merely because the world, policy and candidate identities match.
const changedHorizonAudit = createReuseAuditProvider();
const changedHorizonSettings = {
  ...makeReuseSettings(changedHorizonAudit.provider, true),
  horizonPlies: 31
};
const changedHorizonResult = Ensemble.runOpponentPolicyEnsemble(changedHorizonSettings);
assert.equal(changedHorizonResult.diagnostics.rolloutConfiguration.horizonPlies, 31);
assert.equal(changedHorizonResult.diagnostics.performance.cellResultCache.hits, 0,
  'a 31-ply schedule must not reuse 32-ply world-policy cells');
assert.equal(changedHorizonResult.diagnostics.performance.cellResultCache.misses, 8);
assert.equal(changedHorizonResult.evaluation.worldCells.length, 8);
assert.ok(changedHorizonResult.evaluation.worldCells.every(cell =>
  cell.horizonPlies === 31
    && cell.candidateOutcomes.every(row =>
      Number.isSafeInteger(row.completedPlies) && row.completedPlies <= 31)
));
assert.equal(changedHorizonResult.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  expectedReuseCandidateOutcomes);
assert.equal(changedHorizonAudit.calls.rootPreflight, 8,
  'different-horizon cache misses must rerun exact root preflight');
assert.equal(changedHorizonAudit.calls.forcedRootSimulation, 0,
  'prepared-root reuse remains independent of full-cell cache identity');

const invalidReuseAudit = createReuseAuditProvider();
assert.throws(() => Ensemble.runOpponentPolicyEnsemble(makeReuseSettings(invalidReuseAudit.provider, 'true')),
  error => error instanceof TypeError && error.message.includes('reusePrevalidatedRootActionSet must be a boolean'));
assert.deepEqual(invalidReuseAudit.calls, { rootPreflight: 0, forcedRootSimulation: 0, otherSimulation: 0 });

console.log('R824 full mechanics × unique actor-state × R376/R377/R378 response-policy benchmark passed (synthetic capacity evidence only).');
