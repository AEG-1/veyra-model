'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');

const DIGEST = value => String(value).repeat(64);
const ROOT_ACTOR_ID = 'ally-archer-1';
const ENEMY_IDS = Array.from({ length: 5 }, (_unused, index) =>
  'enemy-paladin-' + String(index + 1)
);
const ALLY_IDS = [
  ROOT_ACTOR_ID,
  ...Array.from({ length: 4 }, (_unused, index) => 'ally-paladin-' + String(index + 2))
];
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic 5v5 action envelope; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';

const poisonBloomRules = skillRules.getSkill('Poison Bloom');
assert.equal(poisonBloomRules.cost, 12);
assert.equal(poisonBloomRules.riders.poisonAllEnemiesTurns, 3);
assert.ok(skillRules.classesForSkill('Poison Bloom').includes('Archer'));
assert.equal(poisonBloomRules.costEvidence.effectiveCost, 12);

function makeCombatant({
  id,
  side,
  className,
  position,
  hp,
  maxHP,
  attackCore,
  attackEquipment = 0,
  defenseCore,
  defenseEquipment = 0
}) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: className,
    position,
    hp,
    maxHP,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: className === 'Archer' ? 'Focus' : 'Oath',
    resource: 0,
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
    defenseEquipment,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}

function makeScenario(scenarioId, enemyAttackEquipment) {
  const initialState = [];
  for (let position = 1; position <= 5; position += 1) {
    const allyId = position === 1 ? ROOT_ACTOR_ID : 'ally-paladin-' + String(position);
    const allyClass = position === 1 ? 'Archer' : 'Paladin';
    initialState.push(makeCombatant({
      id: allyId,
      side: 'ally',
      className: allyClass,
      position,
      hp: 500000,
      maxHP: 500000,
      attackCore: position === 1 ? 100 : 1,
      // This fixture isolates the recipient-owned Poison clock: opposing
      // responses do not kill their caster through ally-side retaliation.
      defenseCore: 0
    }));
  }
  for (let position = 1; position <= 5; position += 1) {
    initialState.push(makeCombatant({
      id: ENEMY_IDS[position - 1],
      side: 'enemy',
      className: 'Paladin',
      position,
      hp: 3000,
      maxHP: 100000,
      attackCore: 20,
      attackEquipment: enemyAttackEquipment,
      defenseCore: 20
    }));
  }

  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    initiativeOrder.push(position === 1 ? ROOT_ACTOR_ID : 'ally-paladin-' + String(position));
    initiativeOrder.push(ENEMY_IDS[position - 1]);
  }

  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82451 + enemyAttackEquipment,
    initialActorId: ROOT_ACTOR_ID,
    initiativeOrder,
    initialStateCluster: 'r824-poison-bloom-owner-turn',
    syntheticOnly: true,
    initialState
  };
}

const scenarios = [
  makeScenario('r824-poison-bloom-standard-opponent', 0),
  makeScenario('r824-poison-bloom-higher-opponent-attack-equipment', 200)
];
const worlds = scenarios.map((scenario, index) => ({
  worldId: index === 0 ? 'r824-poison-bloom-world-standard' : 'r824-poison-bloom-world-equipped',
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://r824-poison-bloom-world-' + String(index + 1),
  evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
}));

function legalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R824 Poison Bloom fixture received an unknown scheduled actor');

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
      reason: unit.side === actor.side ? 'same_side_not_attackable' : 'defeated_target',
      evidence: FIXTURE_EVIDENCE
    }));

  let activeSkills;
  if (String(currentActorId) === ROOT_ACTOR_ID) {
    activeSkills = Number(context.ply || 0) === 0 ? ['Poison Bloom'] : ['Slash'];
  } else if (String(actor.side) === 'enemy') {
    activeSkills = ['Judgment Bash', 'Slash'];
  } else {
    activeSkills = ['Slash'];
  }

  const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
  const excludedSkills = declaredSkillNames
    .filter(skillName => !activeSkills.includes(skillName))
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_poison_fixture_inventory_exclusion',
      reason: 'This synthetic actor fixture exposes only its declared test action slot(s).',
      evidence: FIXTURE_EVIDENCE
    }));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'r824_poison_fixture_native_action_exclusion',
    reason: 'This focused fixture does not declare native support actions.',
    evidence: FIXTURE_EVIDENCE
  }));

  const actions = [];
  for (const skillName of activeSkills) {
    const skill = skillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r824-poison-fixture:' + currentActorId + ':' + skillName + ':' + targetId,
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
      if (skillName === 'Poison Bloom' && String(currentActorId) === ROOT_ACTOR_ID) {
        // R182's Focus transition is used only as a labelled offline fixture.
        // It does not assert authenticated readiness or #489 receipt coverage.
        action.resourceTransition = {
          gain: 25,
          max: 100,
          consumeAtMax: false,
          gainOnlyIfAlive: true
        };
        action.resourceTransitionEvidence = FIXTURE_EVIDENCE;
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
      excludedUnits,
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
  structuredClone(scenarios[0].initialState),
  ROOT_ACTOR_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'root_candidate_preflight', ply: 0 }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
const rootCandidates = runner.validateActionSet(
  scenarios[0].initialState,
  ROOT_ACTOR_ID,
  rootProvided
);
assert.equal(rootCandidates.length, 5);
assert.ok(rootCandidates.every(action => action.skill === 'Poison Bloom'));
assert.deepEqual(
  rootCandidates.map(action => String(action.targetId)).sort(),
  ENEMY_IDS.slice().sort()
);
assert.ok(rootCandidates.every(action =>
  action.resourceTransition?.gain === 25
    && action.tokenTransition?.cost === 12
));

const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: ROOT_ACTOR_ID,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: runner.hashJson(scenarios[0].initialState),
  candidateSetSha256: runner.hashJson(rootCandidates),
  candidateCount: rootCandidates.length
};
const legalActionProviderIdentity = {
  id: 'r824-poison-bloom-synthetic-action-provider',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-poison-bloom-synthetic-action-provider',
    skills: {
      archerRoot: 'Poison Bloom',
      archerContinuation: 'Slash',
      paladinResponses: ['Judgment Bash', 'Slash']
    },
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-poison-bloom-synthetic-opponent-worlds',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};
const judgmentBashPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-poison-response-judgment-bash',
  version: 'r376-poison-response-policy-v1',
  seed: 82452,
  defaultProfile: {
    rotationSlots: ['Judgment Bash'],
    targetType: 'st_low'
  }
});
const slashPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-poison-response-slash',
  version: 'r376-poison-response-policy-v1',
  seed: 82453,
  defaultProfile: {
    rotationSlots: ['Slash'],
    targetType: 'st_low'
  }
});
assert.notEqual(judgmentBashPolicy.configSha256, slashPolicy.configSha256);

const capturedComparisons = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  // Capture the exact maintained R173 traces produced inside the R824 cells.
  // This lets the regression verify the DOT lifecycle itself, not just the
  // terminal utility or a test-only replay of the effects helper.
  runner.runCounterfactualActionComparison = function captureR824Comparison(args) {
    const result = originalRunCounterfactualActionComparison(args);
    capturedComparisons.push(result);
    return result;
  };
  evaluation = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: [judgmentBashPolicy, slashPolicy],
    legalActionsProvider,
    verifiedRootLegalActions: rootCandidates,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 5,
    maxCells: 4,
    maxTotalBranches: 20
  });
} finally {
  runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
}

assert.deepEqual(evaluation.evaluation.coverage, {
  expectedCellCount: 4,
  completedCellCount: 4,
  missingCellKeys: [],
  gridComplete: true
});
assert.equal(evaluation.evaluation.worldCells.length, 4);
assert.ok(evaluation.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === 5
    && cell.candidateOutcomes.every(row =>
      row.complete === true && row.terminal === true
        && Number.isSafeInteger(row.completedPlies)
        && row.completedPlies <= 32
        && /^[a-f0-9]{64}$/.test(row.trajectorySha256)
    )
), 'every world-policy cell must complete the same five controlled-actor root candidates');

for (const cell of evaluation.evaluation.worldCells) {
  assert.deepEqual(
    cell.candidateOutcomes.map(row => row.candidateHandle),
    rootCandidates.map((_action, index) => 'candidate:' + index),
    'every opponent world/policy cell must preserve the exact controlled-actor candidate identity and order'
  );
}

assert.equal(capturedComparisons.length, 4,
  'R824 must invoke the maintained R173 simulator once for every declared world-policy cell');
const observedResponseSkills = new Set();
for (const comparison of capturedComparisons) {
  assert.equal(comparison.metadata.syntheticOnly, true);
  assert.equal(comparison.traces.length, 5);
  for (const trace of comparison.traces) {
    const events = trace.events;
    const rootEvent = events.find(event =>
      event.type === 'attack_action'
        && event.actorId === ROOT_ACTOR_ID
        && event.skill === 'Poison Bloom'
    );
    assert.ok(rootEvent, 'every forced root branch must execute the exact Poison Bloom action');
    const poisonApplicationEvents = rootEvent.ancillaryEvents.filter(event =>
      event.effect === 'poison_bloom'
    );
    assert.deepEqual(
      poisonApplicationEvents.map(event => String(event.targetId)).sort(),
      ENEMY_IDS.slice().sort(),
      'Poison Bloom must attach its source-owned duration to every living enemy and no ally'
    );
    assert.ok(poisonApplicationEvents.every(event => event.turns === 3));
    for (const enemyId of ENEMY_IDS) {
      const enemyAfterBloom = rootEvent.stateAfterSnapshot.find(unit => String(unit.id) === enemyId);
      assert.equal(enemyAfterBloom.poisonTurns, 3,
        'all five enemy recipients must begin with the same three-owner-turn poison duration');

      const poisonOwnerStarts = events.filter(event =>
        event.type === 'owner_turn_start'
          && event.actorId === enemyId
          && event.statusEvents.some(status => status.source === 'poison' && status.tag === 'poison_tick')
      );
      const actorActions = events.filter(event =>
        event.type === 'attack_action' && event.actorId === enemyId
      );
      const ownerEnds = events.filter(event =>
        event.type === 'owner_turn_end' && event.actorId === enemyId
      );
      assert.equal(poisonOwnerStarts.length, 3,
        enemyId + ' must remain alive until its third recipient-owned Poison tick');
      assert.equal(actorActions.length, 2,
        enemyId + ' must complete the first two response actions but be skipped before a third action');
      assert.equal(ownerEnds.length, 2,
        enemyId + ' must finalize exactly two nonlethal recipient turns');
      assert.deepEqual(
        ownerEnds.map(event => [
          event.ownerTurnEnd.dotDurationBefore.poisonTurns,
          event.ownerTurnEnd.dotDurationAfter.poisonTurns
        ]),
        [[3, 2], [2, 1]],
        enemyId + ' Poison duration must decrement exactly 3→2→1 at the two completed recipient owner-turn ends'
      );

      const poisonTicks = poisonOwnerStarts.map(event =>
        event.statusEvents.find(status => status.source === 'poison' && status.tag === 'poison_tick')
      );
      assert.ok(poisonTicks.every(tick => tick.input === 1000),
        enemyId + ' Poison tick input must remain exactly one percent of its same-world maxHP');
      assert.ok(poisonTicks.every(tick =>
        tick.hpAfter === Math.max(0, tick.hpBefore - tick.input)
          && tick.dealt === Math.min(tick.hpBefore, tick.input)
      ), enemyId + ' tick damage and HP reconciliation must match the same-event transaction');

      const lethalOwnerStart = poisonOwnerStarts[2];
      const lethalTick = poisonTicks[2];
      assert.equal(lethalOwnerStart.skip, true);
      assert.equal(lethalOwnerStart.skipReason, 'killed_by_owner_turn_dot');
      assert.equal(lethalOwnerStart.ownerTurnFinalized, false);
      assert.equal(lethalTick.killed, true);
      assert.equal(lethalTick.hpAfter, 0);
      const lethalState = lethalOwnerStart.stateAfterSnapshot.find(unit => String(unit.id) === enemyId);
      assert.equal(lethalState.alive, false);
      assert.equal(lethalState.hp, 0);
      for (let turnIndex = 0; turnIndex < 2; turnIndex += 1) {
        const poisonStartIndex = events.indexOf(poisonOwnerStarts[turnIndex]);
        const actionIndex = events.indexOf(actorActions[turnIndex]);
        const ownerEndIndex = events.indexOf(ownerEnds[turnIndex]);
        const nextPoisonStartIndex = events.indexOf(poisonOwnerStarts[turnIndex + 1]);
        assert.ok(poisonStartIndex < actionIndex
          && actionIndex < ownerEndIndex
          && ownerEndIndex < nextPoisonStartIndex,
        enemyId + ' must execute its response and complete the owner-end decrement between Poison ticks');
      }
    }

    const firstEnemyResponse = events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_IDS[0]
    );
    assert.ok(firstEnemyResponse,
      'the poisoned responder must receive its owner-start tick and still execute a response before the lethal turn');
    observedResponseSkills.add(firstEnemyResponse.skill);
    const terminalEvent = events.filter(event => event.type === 'terminal').at(-1);
    assert.ok(terminalEvent, 'the R173 branch must reconcile a terminal match after the final owner-start Poison ticks');
    assert.equal(terminalEvent.winnerSide, 'ally');
  }
}
assert.deepEqual([...observedResponseSkills].sort(), ['Judgment Bash', 'Slash'],
  'the two immutable R376 response policies must drive distinct real Engine response actions');

const receipts = evaluation.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean)
);
assert.ok(receipts.length > 0,
  'multi-turn Poison Bloom branches must emit a later same-controlled-actor continuation receipt');
for (const receipt of receipts) {
  assert.equal(Ensemble.isSimulatorCreatedContinuationReceipt(receipt), true);
  assert.strictEqual(Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
    rootDecisionPointSha256: runner.hashJson(receipt.rootDecisionPointIdentity),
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

assert.equal(
  evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  receipts.length
);
console.log(
  'R824 Poison Bloom Engine integration passed: 2 opponent-state worlds × 2 R376 response policies × 5 unchanged own candidates; all five enemies receive three owner-start Poison ticks, two owner-end countdowns (3→2→1), and a lethal third-tick skip; synthetic-only.'
);
'use strict';

require('../scripts/test-support/register-source-loader.cjs');

global.__nativeRequire = require;
global.nativeRequire = require;

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const Ensemble = require('../src/strategy/opponent_policy_ensemble.js');
const runner = global.__require('src/strategy/strategic_counterfactual_runner.js');
const skillRules = global.__require('src/core/skill_rules.js');

const DIGEST = value => String(value).repeat(64);
const ROOT_ACTOR_ID = 'ally-archer-1';
const ENEMY_IDS = Array.from({ length: 5 }, (_unused, index) =>
  'enemy-paladin-' + String(index + 1)
);
const ALLY_IDS = [
  ROOT_ACTOR_ID,
  ...Array.from({ length: 4 }, (_unused, index) => 'ally-paladin-' + String(index + 2))
];
const FIXTURE_EVIDENCE =
  'TEST-ONLY synthetic 5v5 action envelope; not a R550/R514 receipt, not a #489 receipt, and not source legality evidence';

const poisonBloomRules = skillRules.getSkill('Poison Bloom');
assert.equal(poisonBloomRules.cost, 12);
assert.equal(poisonBloomRules.riders.poisonAllEnemiesTurns, 3);
assert.ok(skillRules.classesForSkill('Poison Bloom').includes('Archer'));
assert.equal(poisonBloomRules.costEvidence.effectiveCost, 12);

function makeCombatant({
  id,
  side,
  className,
  position,
  hp,
  maxHP,
  attackCore,
  attackEquipment = 0,
  defenseCore,
  defenseEquipment = 0
}) {
  const unit = api.effects.makeCombatant({
    id,
    side,
    class: className,
    position,
    hp,
    maxHP,
    shield: 0,
    tokens: 100,
    tokensMax: 100,
    advancedResourceName: className === 'Archer' ? 'Focus' : 'Oath',
    resource: 0,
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
    defenseEquipment,
    petDefenseContribution: 0,
    petDefenseRaw: 0
  });
  unit.position = position;
  return unit;
}

function makeScenario(scenarioId, enemyAttackEquipment) {
  const initialState = [];
  for (let position = 1; position <= 5; position += 1) {
    const allyId = position === 1 ? ROOT_ACTOR_ID : 'ally-paladin-' + String(position);
    const allyClass = position === 1 ? 'Archer' : 'Paladin';
    initialState.push(makeCombatant({
      id: allyId,
      side: 'ally',
      className: allyClass,
      position,
      hp: 500000,
      maxHP: 500000,
      attackCore: position === 1 ? 100 : 1,
      // This fixture isolates the recipient-owned Poison clock: opposing
      // responses do not kill their caster through ally-side retaliation.
      defenseCore: 0
    }));
  }
  for (let position = 1; position <= 5; position += 1) {
    initialState.push(makeCombatant({
      id: ENEMY_IDS[position - 1],
      side: 'enemy',
      className: 'Paladin',
      position,
      hp: 3000,
      maxHP: 100000,
      attackCore: 20,
      attackEquipment: enemyAttackEquipment,
      defenseCore: 20
    }));
  }

  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    initiativeOrder.push(position === 1 ? ROOT_ACTOR_ID : 'ally-paladin-' + String(position));
    initiativeOrder.push(ENEMY_IDS[position - 1]);
  }

  return {
    scenarioId,
    sourceMatchId: 'synthetic-' + scenarioId,
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 3000,
    scenarioStartedAtMs: 110,
    randomSeed: 82451 + enemyAttackEquipment,
    initialActorId: ROOT_ACTOR_ID,
    initiativeOrder,
    initialStateCluster: 'r824-poison-bloom-owner-turn',
    syntheticOnly: true,
    initialState
  };
}

const scenarios = [
  makeScenario('r824-poison-bloom-standard-opponent', 0),
  makeScenario('r824-poison-bloom-higher-opponent-attack-equipment', 200)
];
const worlds = scenarios.map((scenario, index) => ({
  worldId: index === 0 ? 'r824-poison-bloom-world-standard' : 'r824-poison-bloom-world-equipped',
  scenario,
  evidenceClass: 'simulator_assumption',
  evidenceRef: 'fixture://r824-poison-bloom-world-' + String(index + 1),
  evidenceSha256: DIGEST(index === 0 ? 'a' : 'b')
}));

function legalActionsProvider(roster, currentActorId, context = {}) {
  const actor = roster.find(unit => String(unit.id) === String(currentActorId));
  if (!actor) throw new Error('R824 Poison Bloom fixture received an unknown scheduled actor');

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
      reason: unit.side === actor.side ? 'same_side_not_attackable' : 'defeated_target',
      evidence: FIXTURE_EVIDENCE
    }));

  let activeSkills;
  if (String(currentActorId) === ROOT_ACTOR_ID) {
    activeSkills = Number(context.ply || 0) === 0 ? ['Poison Bloom'] : ['Slash'];
  } else if (String(actor.side) === 'enemy') {
    activeSkills = ['Judgment Bash', 'Slash'];
  } else {
    activeSkills = ['Slash'];
  }

  const declaredSkillNames = runner.listCatalogAttackSkills(actor.class);
  const declaredNativeActionNames = runner.listCatalogNativeActionSkills(actor.class);
  const excludedSkills = declaredSkillNames
    .filter(skillName => !activeSkills.includes(skillName))
    .map(skillName => ({
      skillName,
      status: 'excluded',
      reasonCode: 'r824_poison_fixture_inventory_exclusion',
      reason: 'This synthetic actor fixture exposes only its declared test action slot(s).',
      evidence: FIXTURE_EVIDENCE
    }));
  const excludedNativeActions = declaredNativeActionNames.map(skillName => ({
    skillName,
    status: 'excluded',
    reasonCode: 'r824_poison_fixture_native_action_exclusion',
    reason: 'This focused fixture does not declare native support actions.',
    evidence: FIXTURE_EVIDENCE
  }));

  const actions = [];
  for (const skillName of activeSkills) {
    const skill = skillRules.getSkill(skillName);
    for (const targetId of eligibleTargetIds) {
      const action = {
        actionId: 'r824-poison-fixture:' + currentActorId + ':' + skillName + ':' + targetId,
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
      if (skillName === 'Poison Bloom' && String(currentActorId) === ROOT_ACTOR_ID) {
        // R182's Focus transition is used only as a labelled offline fixture.
        // It does not assert authenticated readiness or #489 receipt coverage.
        action.resourceTransition = {
          gain: 25,
          max: 100,
          consumeAtMax: false,
          gainOnlyIfAlive: true
        };
        action.resourceTransitionEvidence = FIXTURE_EVIDENCE;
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
      excludedUnits,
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
  structuredClone(scenarios[0].initialState),
  ROOT_ACTOR_ID,
  { scenarioId: scenarios[0].scenarioId, phase: 'root_candidate_preflight', ply: 0 }
);
assert.equal(rootProvided.complete, true);
assert.equal(rootProvided.coverage.fixtureQualification, 'synthetic_test_only');
const rootCandidates = runner.validateActionSet(
  scenarios[0].initialState,
  ROOT_ACTOR_ID,
  rootProvided
);
assert.equal(rootCandidates.length, 5);
assert.ok(rootCandidates.every(action => action.skill === 'Poison Bloom'));
assert.deepEqual(
  rootCandidates.map(action => String(action.targetId)).sort(),
  ENEMY_IDS.slice().sort()
);
assert.ok(rootCandidates.every(action =>
  action.resourceTransition?.gain === 25
    && action.tokenTransition?.cost === 12
));

const decisionPointIdentity = {
  schema: Ensemble.DECISION_POINT_SCHEMA,
  actorId: ROOT_ACTOR_ID,
  side: 'ally',
  decisionCursor: { turnNo: 1, actionIndex: 0, eventOrder: 0 },
  rootStateSha256: runner.hashJson(scenarios[0].initialState),
  candidateSetSha256: runner.hashJson(rootCandidates),
  candidateCount: rootCandidates.length
};
const legalActionProviderIdentity = {
  id: 'r824-poison-bloom-synthetic-action-provider',
  version: 'v1',
  configSha256: runner.hashJson({
    id: 'r824-poison-bloom-synthetic-action-provider',
    skills: {
      archerRoot: 'Poison Bloom',
      archerContinuation: 'Slash',
      paladinResponses: ['Judgment Bash', 'Slash']
    },
    fixtureEvidence: FIXTURE_EVIDENCE
  })
};
const beliefProviderIdentity = {
  id: 'r824-poison-bloom-synthetic-opponent-worlds',
  version: 'v1',
  configSha256: DIGEST('c'),
  sourceSha256: DIGEST('d')
};
const judgmentBashPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-poison-response-judgment-bash',
  version: 'r376-poison-response-policy-v1',
  seed: 82452,
  defaultProfile: {
    rotationSlots: ['Judgment Bash'],
    targetType: 'st_low'
  }
});
const slashPolicy = Ensemble.createR376OpponentPolicyDescriptor({
  id: 'r824-poison-response-slash',
  version: 'r376-poison-response-policy-v1',
  seed: 82453,
  defaultProfile: {
    rotationSlots: ['Slash'],
    targetType: 'st_low'
  }
});
assert.notEqual(judgmentBashPolicy.configSha256, slashPolicy.configSha256);

const capturedComparisons = [];
const originalRunCounterfactualActionComparison = runner.runCounterfactualActionComparison;
let evaluation;
try {
  // Capture the exact maintained R173 traces produced inside the R824 cells.
  // This lets the regression verify the DOT lifecycle itself, not just the
  // terminal utility or a test-only replay of the effects helper.
  runner.runCounterfactualActionComparison = function captureR824Comparison(args) {
    const result = originalRunCounterfactualActionComparison(args);
    capturedComparisons.push(result);
    return result;
  };
  evaluation = Ensemble.runOpponentPolicyEnsemble({
    worlds,
    opponentPolicies: [judgmentBashPolicy, slashPolicy],
    legalActionsProvider,
    verifiedRootLegalActions: rootCandidates,
    verifiedRootCandidateSetSha256: decisionPointIdentity.candidateSetSha256,
    legalActionProviderIdentity,
    beliefProviderIdentity,
    decisionPointIdentity,
    worldInventory: { complete: false },
    continuationPolicy: 'material_baseline',
    horizonPlies: 32,
    maxCandidates: 5,
    maxCells: 4,
    maxTotalBranches: 20
  });
} finally {
  runner.runCounterfactualActionComparison = originalRunCounterfactualActionComparison;
}

assert.deepEqual(evaluation.evaluation.coverage, {
  expectedCellCount: 4,
  completedCellCount: 4,
  missingCellKeys: [],
  gridComplete: true
});
assert.equal(evaluation.evaluation.worldCells.length, 4);
assert.ok(evaluation.evaluation.worldCells.every(cell =>
  cell.candidateOutcomes.length === 5
    && cell.candidateOutcomes.every(row =>
      row.complete === true && row.terminal === true
        && Number.isSafeInteger(row.completedPlies)
        && row.completedPlies <= 32
        && /^[a-f0-9]{64}$/.test(row.trajectorySha256)
    )
), 'every world-policy cell must complete the same five controlled-actor root candidates');

for (const cell of evaluation.evaluation.worldCells) {
  assert.deepEqual(
    cell.candidateOutcomes.map(row => row.candidateHandle),
    rootCandidates.map((_action, index) => 'candidate:' + index),
    'every opponent world/policy cell must preserve the exact controlled-actor candidate identity and order'
  );
}

assert.equal(capturedComparisons.length, 4,
  'R824 must invoke the maintained R173 simulator once for every declared world-policy cell');
const observedResponseSkills = new Set();
for (const comparison of capturedComparisons) {
  assert.equal(comparison.metadata.syntheticOnly, true);
  assert.equal(comparison.traces.length, 5);
  for (const trace of comparison.traces) {
    const events = trace.events;
    const rootEvent = events.find(event =>
      event.type === 'attack_action'
        && event.actorId === ROOT_ACTOR_ID
        && event.skill === 'Poison Bloom'
    );
    assert.ok(rootEvent, 'every forced root branch must execute the exact Poison Bloom action');
    const poisonApplicationEvents = rootEvent.ancillaryEvents.filter(event =>
      event.effect === 'poison_bloom'
    );
    assert.deepEqual(
      poisonApplicationEvents.map(event => String(event.targetId)).sort(),
      ENEMY_IDS.slice().sort(),
      'Poison Bloom must attach its source-owned duration to every living enemy and no ally'
    );
    assert.ok(poisonApplicationEvents.every(event => event.turns === 3));
    for (const enemyId of ENEMY_IDS) {
      const enemyAfterBloom = rootEvent.stateAfterSnapshot.find(unit => String(unit.id) === enemyId);
      assert.equal(enemyAfterBloom.poisonTurns, 3,
        'all five enemy recipients must begin with the same three-owner-turn poison duration');

      const poisonOwnerStarts = events.filter(event =>
        event.type === 'owner_turn_start'
          && event.actorId === enemyId
          && event.statusEvents.some(status => status.source === 'poison' && status.tag === 'poison_tick')
      );
      const actorActions = events.filter(event =>
        event.type === 'attack_action' && event.actorId === enemyId
      );
      const ownerEnds = events.filter(event =>
        event.type === 'owner_turn_end' && event.actorId === enemyId
      );
      assert.equal(poisonOwnerStarts.length, 3,
        enemyId + ' must remain alive until its third recipient-owned Poison tick');
      assert.equal(actorActions.length, 2,
        enemyId + ' must complete the first two response actions but be skipped before a third action');
      assert.equal(ownerEnds.length, 2,
        enemyId + ' must finalize exactly two nonlethal recipient turns');
      assert.deepEqual(
        ownerEnds.map(event => [
          event.ownerTurnEnd.dotDurationBefore.poisonTurns,
          event.ownerTurnEnd.dotDurationAfter.poisonTurns
        ]),
        [[3, 2], [2, 1]],
        enemyId + ' Poison duration must decrement exactly 3→2→1 at the two completed recipient owner-turn ends'
      );

      const poisonTicks = poisonOwnerStarts.map(event =>
        event.statusEvents.find(status => status.source === 'poison' && status.tag === 'poison_tick')
      );
      assert.ok(poisonTicks.every(tick => tick.input === 1000),
        enemyId + ' Poison tick input must remain exactly one percent of its same-world maxHP');
      assert.ok(poisonTicks.every(tick =>
        tick.hpAfter === Math.max(0, tick.hpBefore - tick.input)
          && tick.dealt === Math.min(tick.hpBefore, tick.input)
      ), enemyId + ' tick damage and HP reconciliation must match the same-event transaction');

      const lethalOwnerStart = poisonOwnerStarts[2];
      const lethalTick = poisonTicks[2];
      assert.equal(lethalOwnerStart.skip, true);
      assert.equal(lethalOwnerStart.skipReason, 'killed_by_owner_turn_dot');
      assert.equal(lethalOwnerStart.ownerTurnFinalized, false);
      assert.equal(lethalTick.killed, true);
      assert.equal(lethalTick.hpAfter, 0);
      const lethalState = lethalOwnerStart.stateAfterSnapshot.find(unit => String(unit.id) === enemyId);
      assert.equal(lethalState.alive, false);
      assert.equal(lethalState.hp, 0);
      for (let turnIndex = 0; turnIndex < 2; turnIndex += 1) {
        const poisonStartIndex = events.indexOf(poisonOwnerStarts[turnIndex]);
        const actionIndex = events.indexOf(actorActions[turnIndex]);
        const ownerEndIndex = events.indexOf(ownerEnds[turnIndex]);
        const nextPoisonStartIndex = events.indexOf(poisonOwnerStarts[turnIndex + 1]);
        assert.ok(poisonStartIndex < actionIndex
          && actionIndex < ownerEndIndex
          && ownerEndIndex < nextPoisonStartIndex,
        enemyId + ' must execute its response and complete the owner-end decrement between Poison ticks');
      }
    }

    const firstEnemyResponse = events.find(event =>
      event.type === 'attack_action' && event.actorId === ENEMY_IDS[0]
    );
    assert.ok(firstEnemyResponse,
      'the poisoned responder must receive its owner-start tick and still execute a response before the lethal turn');
    observedResponseSkills.add(firstEnemyResponse.skill);
    const terminalEvent = events.filter(event => event.type === 'terminal').at(-1);
    assert.ok(terminalEvent, 'the R173 branch must reconcile a terminal match after the final owner-start Poison ticks');
    assert.equal(terminalEvent.winnerSide, 'ally');
  }
}
assert.deepEqual([...observedResponseSkills].sort(), ['Judgment Bash', 'Slash'],
  'the two immutable R376 response policies must drive distinct real Engine response actions');

const receipts = evaluation.evaluation.worldCells.flatMap(cell =>
  cell.candidateOutcomes.map(row => row.continuationReceipt).filter(Boolean)
);
assert.ok(receipts.length > 0,
  'multi-turn Poison Bloom branches must emit a later same-controlled-actor continuation receipt');
for (const receipt of receipts) {
  assert.equal(Ensemble.isSimulatorCreatedContinuationReceipt(receipt), true);
  assert.strictEqual(Ensemble.validateSimulatorCreatedContinuationReceipt(receipt, {
    rootDecisionPointSha256: runner.hashJson(receipt.rootDecisionPointIdentity),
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

assert.equal(
  evaluation.evaluation.continuationReceiptCoverage.issuedReceiptCount,
  receipts.length
);
console.log(
  'R824 Poison Bloom Engine integration passed: 2 opponent-state worlds × 2 R376 response policies × 5 unchanged own candidates; all five enemies receive three owner-start Poison ticks, two owner-end countdowns (3→2→1), and a lethal third-tick skip; synthetic-only.'
);
