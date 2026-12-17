'use strict';

require('../scripts/test-support/register-source-loader.cjs');
global.__nativeRequire = require;
global.nativeRequire = require;
const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const SkillRules = global.__require('src/core/skill_rules.js');
const GameAI = global.__require('training/opponents/game_ai_behavior_policy_r376.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const SkillRules = global.__require('src/core/skill_rules.js');
const StrategicObservation = global.__require('src/strategy/strategic_observation.js');

const OWNER_ID = 'r386-shield-synergy-owner';
const POLICY_SEED = 38601;
const BASELINE_VERSION = 'r376-r386-shield-control-v1';
const SHIELDED_ROWS = [
  { id: 'r386-low-hp-unshielded', hp: 100, shield: 0 },
  { id: 'r386-high-hp-shielded', hp: 800, shield: 500 }
];

function makeInput(skillName, rows, actorClass = 'Grand Mage') {
  const actor = {
    id: OWNER_ID, side: 'ally', class: actorClass, position: 1,
    hp: 100000, maxHP: 100000, shield: 0, alive: true,
    tokens: 100, tokensMax: 100, resource: 100, resourceMax: 100, effects: []
  };
  const roster = [actor];
  const legalActions = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const target = {
      id: row.id, side: 'enemy', class: 'Warrior', position: index + 1,
      hp: row.hp, maxHP: 1000, alive: true
    };
    if (Object.prototype.hasOwnProperty.call(row, 'shield')) target.shield = row.shield;
    else if (row.shieldNonEnumerable === true) Object.defineProperty(target, 'shield', {
      value: row.shieldValue, enumerable: false, configurable: true
    });
    else if (row.shieldAccessor === true) Object.defineProperty(target, 'shield', {
      enumerable: true, configurable: true, get() {
        row.shieldGetterCalls = (row.shieldGetterCalls || 0) + 1;
        return row.shieldValue;
      }
    });
    roster.push(target);
    legalActions.push({
      actionId: 'r386:' + skillName + ':' + row.id,
      actorId: OWNER_ID,
      skill: skillName,
      kind: 'atk',
      targetId: row.id
    });
  }
  return StrategicObservation.buildActorObservableSelectorInput({
    roster, actorId: OWNER_ID, legalActions, perspectiveSide: 'ally', ply: 6
  });
}

function makeR376Control(skillName) {
  return GameAI.createGameAiBehaviorPolicy({
    id: 'r386-r376-control-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    version: BASELINE_VERSION,
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: [skillName], targetType: 'st_low' }
  });
}

function makeR386Policy(skillName) {
  const descriptor = Ensemble.createR386ShieldSynergyPolicyDescriptor({
    id: 'r386-shield-synergy-' + skillName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: [skillName], targetType: 'st_low' }
  });
  assert.equal(descriptor.version, GameAI.R386_SHIELD_SYNERGY_POLICY_VERSION);
  assert.match(descriptor.configSha256, /^[a-f0-9]{64}$/);
  return descriptor.createPolicy();
}

function assertSelected(policy, input, expectedHandle, message) {
  const selectedHandle = policy.selectAction(input);
  assert.ok(input.candidates.some(candidate => candidate.handle === selectedHandle),
    'R386 must return a handle from the exact Engine-projected legal candidate set');
  assert.equal(selectedHandle, expectedHandle, message);
  return input.candidates[Number(selectedHandle.slice('candidate:'.length))];
}

// Mana Collapse has a canonical target-conditional shield damage rider.
// R376 retains its existing low-HP preference; R386 uses the known shielded
// target without changing legal candidates or the Engine mechanic.
{
  const baselineInput = makeInput('Mana Collapse', SHIELDED_ROWS);
  const shieldInput = makeInput('Mana Collapse', SHIELDED_ROWS);
  const baselineTarget = assertSelected(
    makeR376Control('Mana Collapse'), baselineInput, 'candidate:0',
    'R376 baseline retains its low-HP target choice'
  );
  const shieldTarget = assertSelected(
    makeR386Policy('Mana Collapse'), shieldInput, 'candidate:1',
    'R386 prefers the known-shielded legal target for Mana Collapse'
  );
  assert.equal(shieldTarget.target, shieldInput.observation.units[2].ref);
  assert.notEqual(shieldTarget.target, baselineTarget.target);
  assert.equal(GameAI.getSkill('Mana Collapse')?.riders?.damageVsShieldMultiplier, 1.35,
    'the policy is qualified by the canonical Engine rider');
}

// Skills without the selected-defender shield rider preserve R376 targeting.
{
  const input = makeInput('Slash', SHIELDED_ROWS);
  assertSelected(makeR386Policy('Slash'), input, 'candidate:0',
    'shield state does not change target choice for a skill without the Engine rider');
}

// An unknown shield on any current legal target disables this decision's
// preference. Unknown, malformed and non-enumerable are not treated as zero.
for (const [label, rows] of [
  ['missing shield', [
    { id: 'r386-unknown-shield', hp: 10 },
    { id: 'r386-known-shield-a', hp: 800, shield: 500 }
  ]],
  ['malformed shield', [
    { id: 'r386-malformed-shield', hp: 10, shield: '500' },
    { id: 'r386-known-shield-b', hp: 800, shield: 500 }
  ]],
  ['non-enumerable shield', [
    { id: 'r386-hidden-shield', hp: 10, shieldNonEnumerable: true, shieldValue: 0 },
    { id: 'r386-known-shield-c', hp: 800, shield: 500 }
  ]]
]) {
  const input = makeInput('Mana Collapse', rows);
  assertSelected(makeR386Policy('Mana Collapse'), input, 'candidate:0',
    label + ': unresolved legal-target shield state preserves baseline targeting');
}

// Accessor-backed shield is not read by the projection or selector.
{
  const rows = [
    { id: 'r386-accessor-shield', hp: 10, shieldAccessor: true, shieldValue: 0 },
    { id: 'r386-known-shield-d', hp: 800, shield: 500 }
  ];
  const input = makeInput('Mana Collapse', rows);
  assertSelected(makeR386Policy('Mana Collapse'), input, 'candidate:0',
    'accessor-backed shield cannot establish a target preference');
  assert.equal(rows[0].shieldGetterCalls || 0, 0, 'the shield getter must never execute');
}

function resolveManaCollapse(targetShield, seed) {
  const attacker = api.effects.makeCombatant({
    id: 'r386-mana-collapse-actor-' + seed, side: 'ally', class: 'Grand Mage',
    position: 1, hp: 100000, maxHP: 100000, shield: 0,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Mana',
    resource: 100, resourceMax: 100, attackCore: 1200, attackEquipment: 0,
    defenseCore: 100, defenseEquipment: 0, critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0
  });
  const defender = api.effects.makeCombatant({
    id: 'r386-mana-collapse-target-' + seed, side: 'enemy', class: 'Warrior',
    position: 1, hp: 100000, maxHP: 100000, shield: targetShield,
    tokens: 100, tokensMax: 100, advancedResourceName: 'Oath',
    resource: 100, resourceMax: 100, attackCore: 100, attackEquipment: 0,
    defenseCore: 100, defenseEquipment: 0, critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0
  });
  return api.engine.resolveAttack({
    attacker, defender, skill: { name: 'Mana Collapse' },
    eventKey: 'r386-mana-collapse-' + seed, rng: new api.triggers.RandomStream(seed),
    combatants: [attacker, defender], procConfig: [], riderOutcomes: {},
    resourceTransition: null
  });
}

const unshieldedEngine = resolveManaCollapse(0, 38641);
const shieldedEngine = resolveManaCollapse(80000, 38642);
assert.equal(unshieldedEngine.skillRiders.skillRiderMultiplier, 1);
assert.equal(shieldedEngine.skillRiders.skillRiderMultiplier, 1.35,
  'the Engine applies Mana Collapse 1.35 only against a shielded selected defender');

// R386 remains an independently pinned simulator policy, not a generic R376
// configuration switch.
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r376-unversioned-shield-synergy',
  configuration: { shieldAwareTargetPreference: true }
}), error => error?.code === 'R386_POLICY_VERSION_MISMATCH');
assert.throws(() => GameAI.createGameAiBehaviorPolicy({
  id: 'r386-version-disabled',
  version: GameAI.R386_SHIELD_SYNERGY_POLICY_VERSION,
  configuration: { shieldAwareTargetPreference: false }
}), error => error?.code === 'R386_POLICY_VERSION_MISMATCH');


// End-to-end R824 integration: R376 and R386 receive the same verified
// controlled-side root candidate and the same paired synthetic worlds. Only
// the simulator policy preference changes the selected Mana Collapse target.
{
  const ROOT_ID = 'r824-r386-owner-root';
  const ENEMY_ID = 'r824-r386-mage-responder';
  const SHIELDED_ID = 'r824-r386-shielded-defender';
  const FIXTURE_EVIDENCE =
    'TEST-ONLY synthetic R824 R386 shield-synergy world; not observed opponent behavior or source-backed legality evidence';
  const DIGEST = value => String(value).repeat(64);

  function makeR386Combatant({
    id, side, className, position, hp, maxHP, shield = 0,
    attackCore, attackEquipment = 0
  }) {
    const unit = api.effects.makeCombatant({
      id, side, class: className, position, hp, maxHP, shield,
      tokens: 100, tokensMax: 100,
      advancedResourceName: className === 'Grand Mage' ? 'Mana' : 'Oath',
      resource: 100, resourceMax: 100,
      armorPenBuff: 0, attackCore, attackEquipment,
      petAttackContribution: 0, defenseCore: 5, defenseEquipment: 0,
      petDefenseContribution: 0, petDefenseRaw: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1,
      evadeChance: 0, poisonTurns: 0, poisoned: false
    });
    unit.position = position;
    unit.poisonTurns = 0;
    unit.poisoned = false;
    return unit;
  }

  function makeR386Scenario(scenarioId, enemyAttackEquipment) {
    const initialState = [
      makeR386Combatant({
        id: ROOT_ID, side: 'ally', className: 'Paladin', position: 1,
        hp: 100, maxHP: 1000, shield: 0, attackCore: 100
      }),
      makeR386Combatant({
        id: ENEMY_ID, side: 'enemy', className: 'Grand Mage', position: 1,
        hp: 100000, maxHP: 100000, shield: 0,
        attackCore: 3000, attackEquipment: enemyAttackEquipment
      }),
      makeR386Combatant({
        id: SHIELDED_ID, side: 'ally', className: 'Paladin', position: 2,
        hp: 800, maxHP: 1000, shield: 500, attackCore: 100
      })
    ];
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 82601 + enemyAttackEquipment,
      initialActorId: ROOT_ID,
      initiativeOrder: [ROOT_ID, ENEMY_ID, SHIELDED_ID],
      initialStateCluster: 'r824-r386-shield-synergy',
      syntheticOnly: true,
      initialState
    };
  }

  const scenarios = [
    makeR386Scenario('r824-r386-shield-standard', 0),
    makeR386Scenario('r824-r386-shield-equipped-world', 200)
  ];

  function legalActionsProvider(roster, currentActorId) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R386 fixture received an unknown Engine actor');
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
        ? ['Mana Collapse']
        : ['Slash'];
    const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
    const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
    const excludedSkills = declaredSkillNames
      .filter(skillName => !activeSkills.includes(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: 'r824_r386_fixture_inventory_exclusion',
        reason: 'The synthetic fixture exposes only its explicitly declared response slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_r386_fixture_native_action_exclusion',
      reason: 'This focused fixture declares attack actions only.',
      evidence: FIXTURE_EVIDENCE
    }));
    const actions = [];
    for (const skillName of activeSkills) {
      const skill = SkillRules.getSkill(skillName);
      for (const targetId of eligibleTargetIds) {
        const action = {
          actionId: 'r824-r386:' + currentActorId + ':' + skillName + ':' + targetId,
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
    id: 'r824-r386-synthetic-legal-action-provider',
    version: 'v1',
    configSha256: runner.hashJson({
      root: 'Slash',
      opponent: 'Mana Collapse',
      opponentCost: SkillRules.getSkill('Mana Collapse').cost,
      targetIds: [ROOT_ID, SHIELDED_ID]
    })
  };
  const beliefProviderIdentity = {
    id: 'r824-r386-synthetic-shield-state-worlds',
    version: 'v1',
    configSha256: DIGEST('c'),
    sourceSha256: DIGEST('d')
  };
  const baseline = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-mana-collapse-target-control',
    version: 'r376-r386-control-v1',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Mana Collapse'], targetType: 'st_low' }
  });
  const synergy = Ensemble.createR386ShieldSynergyPolicyDescriptor({
    id: 'r824-r386-mana-collapse-shield-synergy',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Mana Collapse'], targetType: 'st_low' }
  });

  const comparisons = [];
  const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
  let evaluation;
  try {
    runner.runCounterfactualActionComparison = function captureR386Comparison(args) {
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
        evidenceRef: 'fixture://r824-r386/world-' + String(index + 1),
        evidenceSha256: DIGEST(index === 0 ? 'e' : 'f')
      })),
      opponentPolicies: [baseline, synergy],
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
    runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
  }

  assert.deepEqual(evaluation.evaluation.coverage, {
    expectedCellCount: 4,
    completedCellCount: 4,
    missingCellKeys: [],
    gridComplete: true
  }, 'R824 R386 Engine cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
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
    assert.ok(scenario, 'each R386 world-policy cell must retain its exact starting scenario');
    const comparison = comparisonByCell.get(
      scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id
    );
    assert.ok(comparison, 'every R386 world-policy cell must retain its Engine trace');
    assert.equal(comparison.metadata.syntheticOnly, true);
    assert.equal(comparison.traces.length, 1);
    const firstResponse = comparison.traces[0].events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_ID
    );
    assert.ok(firstResponse, 'the simulated Grand Mage must execute its legal Mana Collapse response');
    assert.equal(firstResponse.skill, 'Mana Collapse');
    const selectedByR386 = cell.opponentPolicyIdentity.id === synergy.id;
    const expectedTarget = selectedByR386 ? SHIELDED_ID : ROOT_ID;
    assert.equal(firstResponse.targetId, expectedTarget,
      'R376 retains low-HP targeting while R386 prefers the known-shielded legal defender');
    const before = firstResponse.stateBeforeSnapshot.find(unit =>
      String(unit.id) === expectedTarget
    );
    assert.ok(before, 'the selected defender must be present in the same-event state snapshot');
    assert.equal(Number(before.shield || 0) > 0, selectedByR386,
      'the chosen defender shield state must match the active policy preference');
    assert.equal(firstResponse.skillRiders.skillRiderMultiplier,
      selectedByR386 ? 1.35 : 1,
      'the Engine trace must apply the canonical 1.35 rider only when R386 selects the shielded defender');
    assert.equal(cell.candidateOutcomes[0].candidateHandle, 'candidate:0');
    assert.equal(cell.candidateOutcomes[0].complete, true);
    assert.equal(cell.candidateOutcomes[0].terminal, true);
    const receipt = cell.candidateOutcomes[0].continuationReceipt;
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(receipt));
    assert.equal(receipt.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.id);
  }
}

// End-to-end R824 integration: the same controlled-side state and verified
// root candidate are compared under R376 and R386 in two opponent-mechanics
// worlds. Only the opponent Mage's equipment differs; each cell must carry a
// complete Engine continuation and the exact selected-target shield rider.
{
  const ROOT_ID = 'r824-r386-owner-root';
  const ENEMY_ID = 'r824-r386-grand-mage-responder';
  const LOW_ID = 'r824-r386-low-hp-unshielded';
  const SHIELDED_ID = 'r824-r386-high-hp-shielded';
  const FIXTURE_EVIDENCE =
    'TEST-ONLY synthetic R824 R386 shield-synergy world; not observed opponent behavior or source-backed legality evidence';
  const DIGEST = value => String(value).repeat(64);

  function makeR386Combatant({
    id, side, className, position, hp, maxHP = hp, shield = 0,
    attackCore, attackEquipment = 0
  }) {
    const unit = api.effects.makeCombatant({
      id, side, class: className, position, hp, maxHP, shield,
      tokens: 100, tokensMax: 100,
      advancedResourceName: className === 'Grand Mage' ? 'Mana' : 'Oath',
      resource: 100, resourceMax: 100,
      armorPenBuff: 0, attackCore, attackEquipment,
      petAttackContribution: 0, defenseCore: 5, defenseEquipment: 0,
      petDefenseContribution: 0, petDefenseRaw: 0,
      critChance: 0, critMultiplier: 1,
      retaliationCritChance: 0, retaliationCritMultiplier: 1,
      evadeChance: 0, poisonTurns: 0, poisoned: false
    });
    unit.position = position;
    return unit;
  }

  function makeR386Scenario(scenarioId, enemyAttackEquipment) {
    const initialState = [
      makeR386Combatant({
        id: ROOT_ID, side: 'ally', className: 'Paladin', position: 2,
        hp: 100000, attackCore: 8000
      }),
      makeR386Combatant({
        id: ENEMY_ID, side: 'enemy', className: 'Grand Mage', position: 1,
        hp: 26000, attackCore: 3000, attackEquipment: enemyAttackEquipment
      }),
      makeR386Combatant({
        id: LOW_ID, side: 'ally', className: 'Paladin', position: 1,
        hp: 1, maxHP: 100000, attackCore: 100
      }),
      makeR386Combatant({
        id: SHIELDED_ID, side: 'ally', className: 'Paladin', position: 3,
        hp: 80000, maxHP: 100000, shield: 500, attackCore: 100
      })
    ];
    return {
      scenarioId,
      sourceMatchId: 'synthetic-' + scenarioId,
      sourceMatchStartedAtMs: 100,
      sourceMatchFinalAtMs: 3000,
      scenarioStartedAtMs: 110,
      randomSeed: 38671 + enemyAttackEquipment,
      initialActorId: ROOT_ID,
      initiativeOrder: [ROOT_ID, ENEMY_ID, LOW_ID, SHIELDED_ID],
      initialStateCluster: 'r824-r386-shield-synergy',
      syntheticOnly: true,
      initialState
    };
  }

  const scenarios = [
    makeR386Scenario('r824-r386-shield-standard', 0),
    makeR386Scenario('r824-r386-shield-equipped-world', 200)
  ];

  function legalActionsProvider(roster, currentActorId) {
    const actor = roster.find(unit => String(unit.id) === String(currentActorId));
    if (!actor) throw new Error('R386 fixture received an unknown Engine actor');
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
        ? ['Mana Collapse']
        : ['Slash'];
    const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
    const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
    const excludedSkills = declaredSkillNames
      .filter(skillName => !activeSkills.includes(skillName))
      .map(skillName => ({
        skillName,
        status: 'excluded',
        reasonCode: 'r824_r386_fixture_inventory_exclusion',
        reason: 'The synthetic fixture exposes only its explicitly declared response slot.',
        evidence: FIXTURE_EVIDENCE
      }));
    const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_r386_fixture_native_action_exclusion',
      reason: 'This focused fixture declares attack actions only.',
      evidence: FIXTURE_EVIDENCE
    }));
    const actions = [];
    for (const skillName of activeSkills) {
      const skill = SkillRules.getSkill(skillName);
      for (const targetId of eligibleTargetIds) {
        const action = {
          actionId: 'r824-r386:' + currentActorId + ':' + skillName + ':' + targetId,
          actorId: String(currentActorId),
          skill: skillName,
          kind: 'atk',
          targetId,
          turnBonus: 1,
          procConfig: []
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

  // R824 must receive byte-identical controlled-side state and root candidate
  // bindings in both worlds; only the opponent-side Mage equipment varies.
  assert.equal(
    runner.hashJson(scenarios[0].initialState.filter(unit => unit.side === 'ally')),
    runner.hashJson(scenarios[1].initialState.filter(unit => unit.side === 'ally'))
  );
  assert.deepEqual(scenarios[0].initiativeOrder, scenarios[1].initiativeOrder);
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
    id: 'r824-r386-synthetic-legal-action-provider',
    version: 'v1',
    configSha256: runner.hashJson({
      root: 'Slash',
      opponent: 'Mana Collapse',
      opponentCost: SkillRules.getSkill('Mana Collapse').cost,
      targetIds: [ROOT_ID, LOW_ID, SHIELDED_ID]
    })
  };
  const beliefProviderIdentity = {
    id: 'r824-r386-synthetic-shield-state-worlds',
    version: 'v1',
    configSha256: DIGEST('8'),
    sourceSha256: DIGEST('9')
  };
  const baseline = Ensemble.createR376OpponentPolicyDescriptor({
    id: 'r824-r376-mana-collapse-shield-control',
    version: 'r376-r386-shield-control-v1',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Mana Collapse'], targetType: 'st_low' }
  });
  const synergy = Ensemble.createR386ShieldSynergyPolicyDescriptor({
    id: 'r824-r386-mana-collapse-shield-synergy',
    seed: POLICY_SEED,
    defaultProfile: { rotationSlots: ['Mana Collapse'], targetType: 'st_low' }
  });

  const comparisons = [];
  const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
  let evaluation;
  try {
    runner.runCounterfactualActionComparison = function captureR386Comparison(args) {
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
        evidenceRef: 'fixture://r824-r386/world-' + String(index + 1),
        evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
      })),
      opponentPolicies: [baseline, synergy],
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
    runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
  }

  assert.deepEqual(evaluation.evaluation.coverage, {
    expectedCellCount: 4,
    completedCellCount: 4,
    missingCellKeys: [],
    gridComplete: true
  }, 'R824 R386 Engine cell diagnostics: ' + JSON.stringify(evaluation.diagnostics.cells));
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
    const scenario = scenarios.find(row => row.scenarioId === cell.worldId);
    assert.ok(scenario, 'each R386 world-policy cell must retain its exact starting scenario');
    const comparison = comparisonByCell.get(
      scenario.scenarioId + '|' + cell.opponentPolicyIdentity.id
    );
    assert.ok(comparison, 'every R386 world-policy cell must retain its Engine trace');
    assert.equal(comparison.metadata.syntheticOnly, true);
    assert.equal(comparison.traces.length, 1);
    const decision = comparison.decisions[0];
    assert.ok(decision, 'each R386 cell must retain its root decision');
    assert.equal(decision.rootActionSet.completeUnderProviderContract, true);
    assert.deepEqual(decision.rootLegalActions, rootCandidates,
      'each policy/world cell must use the exact same verified root candidate set');
    const firstResponse = comparison.traces[0].events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_ID
    );
    assert.ok(firstResponse, 'the simulated Grand Mage must execute its legal Mana Collapse response');
    assert.equal(firstResponse.skill, 'Mana Collapse');
    const expectedTarget = cell.opponentPolicyIdentity.id === synergy.id ? SHIELDED_ID : LOW_ID;
    assert.equal(firstResponse.targetId, expectedTarget,
      'R376 retains the low-HP unshielded target while R386 prefers the currently shielded legal target');
    const selectedBefore = firstResponse.stateBeforeSnapshot.find(unit =>
      String(unit.id) === expectedTarget
    );
    assert.ok(selectedBefore, 'the selected defender must be present in the Engine trace pre-action snapshot');
    assert.equal(selectedBefore.shield, expectedTarget === SHIELDED_ID ? 500 : 0);
    assert.equal(cell.candidateOutcomes[0].candidateHandle, 'candidate:0');
    assert.equal(cell.candidateOutcomes[0].complete, true);
    assert.equal(cell.candidateOutcomes[0].terminal, true);
    const receipt = cell.candidateOutcomes[0].continuationReceipt;
    assert.ok(Ensemble.isSimulatorCreatedContinuationReceipt(receipt));
    assert.equal(receipt.opponentPolicyIdentity.id, cell.opponentPolicyIdentity.id);

    // Replay the exact pre-action Engine snapshot with the canonical skill.
    // The trace's recorded damage stages must match the Engine result, and
    // the result must apply 1.35 only when the selected defender is shielded.
    const replayRoster = structuredClone(firstResponse.stateBeforeSnapshot);
    const replayAttacker = replayRoster.find(unit => String(unit.id) === ENEMY_ID);
    const replayDefender = replayRoster.find(unit => String(unit.id) === expectedTarget);
    const engineReplay = api.engine.resolveAttack({
      attacker: replayAttacker,
      defender: replayDefender,
      skill: { name: 'Mana Collapse' },
      eventKey: firstResponse.eventId,
      rng: new api.triggers.RandomStream(scenario.randomSeed),
      turnBonus: 1,
      combatants: replayRoster,
      procConfig: [],
      modifiers: {},
      resourceTransition: null,
      riderOutcomes: {}
    });
    const expectedMultiplier = expectedTarget === SHIELDED_ID ? 1.35 : 1;
    assert.equal(engineReplay.skillRiders.skillRiderMultiplier, expectedMultiplier);
    assert.deepEqual(firstResponse.damageStages, engineReplay.damage.stages,
      'the R824 Engine trace must carry the same damage stages as replaying this exact selected defender');
  }
}

console.log('R386 shield-aware target synergy passed; simulator assumption only.');
