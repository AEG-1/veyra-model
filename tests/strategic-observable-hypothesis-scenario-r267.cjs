'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.__nativeRequire = require;
global.nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const {
  buildHypothesisCompletionSetR267,
  summarizeHypothesisResearchR267,
  scoreLiveCandidatesAcrossHypotheses,
  validateHiddenStateCompletionContext
} = require('../src/strategy/strategic_observable_counterfactual.js');
const effects = require('../src/core/effects.js');
const policyRuntime = require('../src/strategy/policy_runtime.js');
const LiveHypothesisDecision = require('../src/strategy/live_hypothesis_decision.js');
const StrategicObservation = require('../src/strategy/strategic_observation.js');
const StrategicPolicy = require('../src/strategy/strategic_policy.js');
const WprInference = global.__require('src/strategy/wpr_model_inference.js');

// Actor-observable roster construction must not execute enumerable
// mechanic-state accessors or promote inherited values into current knowledge.
// R246 typed fields are captured from own data descriptors only; fields that
// are not in the public observation allowlist remain private.
{
  const actor = {
    id: 'actor',
    side: 'ally',
    position: 1,
    hp: 100,
    maxHP: 100,
    alive: true
  };
  const typedMechanicFields = [
    'chaosMarks', 'stunTurns', 'burnTurns',
    'burnDamagePenaltyActive', 'burnActionPending'
  ];
  let getterCalls = 0;
  const accessorTarget = {
    id: 'target-accessor',
    side: 'enemy',
    position: 1,
    hp: 75,
    maxHP: 100,
    alive: true
  };
  for (const field of typedMechanicFields) {
    Object.defineProperty(accessorTarget, field, {
      enumerable: true,
      configurable: true,
      get() {
        getterCalls += 1;
        return field === 'burnDamagePenaltyActive' || field === 'burnActionPending' ? true : 3;
      }
    });
  }
  const buildSelector = target => StrategicObservation.buildActorObservableSelectorInput({
    roster: [actor, target],
    actorId: 'actor',
    legalActions: [{
      actorId: 'actor',
      skill: 'Slash',
      kind: 'attack',
      targetId: target.id
    }],
    perspectiveSide: 'ally',
    ply: 1
  });
  const accessorInput = buildSelector(accessorTarget);
  const accessorPublic = accessorInput.observation.units.find(unit => unit.ref === 'opponent:1').public;
  assert.equal(getterCalls, 0,
    'all five own accessor-backed R246 mechanic fields must remain uninvoked at the actor-observation boundary');
  for (const field of typedMechanicFields) {
    assert.equal(Object.hasOwn(accessorPublic, field), false,
      field + ' must not be promoted from an accessor-backed status');
  }

  const inheritedTarget = {
    id: 'target-inherited',
    side: 'enemy',
    position: 1,
    hp: 75,
    maxHP: 100,
    alive: true
  };
  Object.setPrototypeOf(inheritedTarget, {
    stunTurns: 4,
    burnTurns: 2,
    chaosMarks: 3,
    burnDamagePenaltyActive: true,
    burnActionPending: true
  });
  const inheritedInput = buildSelector(inheritedTarget);
  const inheritedPublic = inheritedInput.observation.units.find(unit => unit.ref === 'opponent:1').public;
  for (const field of typedMechanicFields) {
    assert.equal(Object.hasOwn(inheritedPublic, field), false,
      field + ' must not be promoted from an inherited mechanic status');
  }

  const validTarget = {
    id: 'target-data',
    side: 'enemy',
    position: 1,
    hp: 75,
    maxHP: 100,
    alive: true,
    stunTurns: 2,
    burnTurns: 1,
    chaosMarks: 0,
    burnDamagePenaltyActive: false,
    burnActionPending: true,
    effects: [{ kind: 'Burn', stacks: 2, turns: 3 }],
    frostfireEffects: [{ remainingDamage: 12 }]
  };
  const validInput = buildSelector(validTarget);
  const validPublic = validInput.observation.units.find(unit => unit.ref === 'opponent:1').public;
  assert.equal(validPublic.stunTurns, 2,
    'a valid own-data positive stun counter remains available to R376/R382');
  assert.equal(validPublic.burnTurns, 1);
  assert.deepEqual(validPublic.effects, [{ kind: 'Burn', stacks: 2, turns: 3 }],
    'descriptor snapshots must preserve valid nested public effect rows');
  assert.equal(validPublic.frostfireRemaining, 12,
    'descriptor snapshots must preserve valid nested Frostfire remaining-damage rows');
  assert.equal(Object.hasOwn(validPublic, 'chaosMarks'), false);
  assert.equal(Object.hasOwn(validPublic, 'burnDamagePenaltyActive'), false);
  assert.equal(Object.hasOwn(validPublic, 'burnActionPending'), false);

  let nestedGetterCalls = 0;
  const unsafeEffect = {};
  Object.defineProperty(unsafeEffect, 'kind', {
    enumerable: true,
    get() { nestedGetterCalls += 1; return 'Burn'; }
  });
  const unsafeFrostfire = {};
  Object.defineProperty(unsafeFrostfire, 'remainingDamage', {
    enumerable: true,
    get() { nestedGetterCalls += 1; return 12; }
  });
  const nestedAccessorTarget = {
    id: 'target-nested-accessor',
    side: 'enemy',
    position: 1,
    hp: 75,
    maxHP: 100,
    alive: true,
    effects: [unsafeEffect],
    frostfireEffects: [unsafeFrostfire]
  };
  const nestedAccessorInput = buildSelector(nestedAccessorTarget);
  const nestedAccessorPublic = nestedAccessorInput.observation.units.find(unit => unit.ref === 'opponent:1').public;
  assert.equal(nestedGetterCalls, 0,
    'nested effect/frostfire accessors must remain uninvoked while taking the selector snapshot');
  assert.deepEqual(nestedAccessorPublic.effects, []);
  assert.equal(Object.hasOwn(nestedAccessorPublic, 'frostfireRemaining'), false,
    'an accessor-backed Frostfire amount is unknown rather than zero');

  const malformedTarget = {
    id: 'target-malformed',
    side: 'enemy',
    position: 1,
    hp: 75,
    maxHP: 100,
    alive: true,
    stunTurns: 1.5,
    burnTurns: '2'
  };
  const malformedInput = buildSelector(malformedTarget);
  const malformedPublic = malformedInput.observation.units.find(unit => unit.ref === 'opponent:1').public;
  assert.equal(Object.hasOwn(malformedPublic, 'stunTurns'), false,
    'fractional mechanic counters are unknown at the actor-observation boundary');
  assert.equal(Object.hasOwn(malformedPublic, 'burnTurns'), false,
    'coercible string mechanic counters are unknown at the actor-observation boundary');
}

const baseline = {
  scenarioId: 'observed-aegis-decision',
  sourceMatchId: 'match-private-local-fixture',
  sourceMatchStartedAtMs: 100,
  sourceMatchFinalAtMs: 200,
  scenarioStartedAtMs: 110,
  randomSeed: 17,
  initialActorId: 'paladin-1',
  initiativeOrder: ['paladin-1', 'ally-2', 'ally-3', 'enemy-1', 'enemy-2'],
  syntheticOnly: false,
  sourceEvidenceRef: 'fixture://observed-action-sequence',
  initialStateEvidenceRef: 'fixture://observed-roster-context',
  sourceEvidenceSha256: 'a'.repeat(64),
  initialState: [
    { id: 'paladin-1', side: 'ally', class: 'Paladin', hp: 100, alive: true },
    { id: 'ally-2', side: 'ally', class: 'Warrior', hp: 60, alive: true },
    { id: 'ally-3', side: 'ally', class: 'Mage', hp: 80, alive: true },
    { id: 'enemy-1', side: 'enemy', class: 'Rogue', hp: 45, alive: true },
    { id: 'enemy-2', side: 'enemy', class: 'Cleric', hp: 90, alive: true }
  ]
};

const built = buildHypothesisCompletionSetR267({
  hypothesisSetId: 'aegis-recipient-candidates',
  baselineScenario: baseline,
  hypothesisGroups: [{
    id: 'aegis-recipient-ledger',
    rationale: 'Aegis damage-share behavior is represented in the maintained Engine, but the observed source response did not emit the recipient/protector ledger.',
    evidenceRefs: ['docs/PLAN07_MECHANICS_TO_ENGINE_GAP_MAP.md#aegis-completeness-boundary'],
    options: [
      {
        id: 'field-remains-unobserved',
        assumption: 'Retain the missing ledger; do not convert it into an explicit empty array.',
        evidenceClass: 'observed_context',
        patches: []
      },
      {
        id: 'ally-2-is-recipient',
        assumption: 'Explore a world where the actor protects ally-2 for one protector action.',
        evidenceClass: 'cross_source_inference',
        confidenceBand: 'low',
        patches: [{
          unitId: 'ally-2',
          path: ['aegisProtections'],
          op: 'set',
          value: [{
            protectorId: 'paladin-1',
            actionsRemaining: 1,
            sacredOathExtended: false,
            source: 'Aegis Intervention'
          }]
        }]
      },
      {
        id: 'ally-3-is-recipient',
        assumption: 'Explore a world where the actor protects ally-3 for one protector action.',
        evidenceClass: 'simulator_assumption',
        confidenceBand: 'unrated',
        patches: [{
          unitId: 'ally-3',
          path: ['aegisProtections'],
          op: 'set',
          value: [{
            protectorId: 'paladin-1',
            actionsRemaining: 1,
            sacredOathExtended: false,
            source: 'Aegis Intervention'
          }]
        }]
      }
    ]
  }]
});

assert.equal(built.schema, 'veyra.research.mechanics_hypothesis_scenario_set.r267.v1');
assert.equal(built.hiddenStateSet.complete, false,
  'a caller must not mark a bounded hypothesis set exhaustive without a separate completeness receipt');
assert.equal(built.coverage.generatedScenarioCount, 3);
assert.equal(built.coverage.probabilitiesAssigned, false);
assert.equal(built.scenarios.length, 3);
assert.ok(built.scenarios.every(row => row.syntheticOnly === false && row.hypothesisOnly === true),
  'hypothesis clones retain the observed baseline provenance instead of being mislabeled synthetic');
assert.ok(built.scenarios.every(row => row.hypothesisTrace.length === 1));
const unobservedScenario = built.scenarios.find(row =>
  row.hypothesisTrace[0].optionId === 'field-remains-unobserved');
assert.ok(unobservedScenario, 'the explicit unobserved alternative is present');
assert.equal(unobservedScenario.initialState.find(row => row.id === 'ally-2').aegisProtections, undefined,
  'the observed missing field remains missing in the explicit unobserved baseline');
assert.equal(baseline.initialState.find(row => row.id === 'ally-2').aegisProtections, undefined,
  'hypothesis generation must never mutate observed baseline state');
assert.deepEqual(
  built.scenarios.find(row => row.hypothesisTrace[0].optionId === 'ally-2-is-recipient')
    .initialState.find(row => row.id === 'ally-2').aegisProtections,
  [{
    protectorId: 'paladin-1',
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  }]
);

const context = validateHiddenStateCompletionContext({
  informationSetId: 'same-visible-decision',
  hiddenStateSet: built.hiddenStateSet,
  scenarios: built.scenarios,
  perspectiveSide: 'ally'
});
assert.equal(context.hiddenStateSet.complete, false);
assert.equal(context.scenarioCount, 3,
  'an incomplete hypothesis set is still a valid research comparison input');

const assessment = summarizeHypothesisResearchR267({
  rankedActions: [{
    handle: 'candidate:0',
    terminalUtilityRange: { min: 0, max: 1 }
  }],
  hiddenStateSet: built.hiddenStateSet,
  scenarioCount: built.scenarios.length
});
assert.deepEqual(assessment, {
  status: 'hypothesis_conditioned_decision_analysis',
  bestExploratoryCandidateHandle: 'candidate:0',
  terminalUtilityRange: { min: 0, max: 1 },
  scenarioCount: 3,
  hypothesisSetComplete: false,
  probabilitiesAssigned: false,
  qualification: 'not_qualified',
  liveSubmissionAuthorized: false
});

// Live hypothesis ranking scores the exact same current-viewer legal candidate
// set in every world. An incomplete scenario inventory may still change the
// preferred action and produce a conditional recommendation, but never
// supplies legal candidates or write authorization.
{
  const liveSet = buildHypothesisCompletionSetR267({
    hypothesisSetId: 'live-candidate-world-comparison',
    baselineScenario: baseline,
    hypothesisGroups: [{
      id: 'unobserved-protector-rule',
      rationale: 'The event sequence permits two plausible recipient interpretations.',
      evidenceRefs: ['fixture://live-hypothesis/log-12'],
      options: [
        {
          id: 'recipient-a',
          assumption: 'The observed actor is the recipient owner.',
          evidenceClass: 'cross_source_inference',
          patches: [{ unitId: 'ally-2', path: ['recipientRule'], op: 'set', value: 'actor' }]
        },
        {
          id: 'recipient-b',
          assumption: 'The adjacent ally is the recipient owner.',
          evidenceClass: 'simulator_assumption',
          patches: [{ unitId: 'ally-2', path: ['recipientRule'], op: 'set', value: 'adjacent_ally' }]
        }
      ]
    }]
  });
  const legalActions = [
    { actionId: 'slash-1', actorId: 'paladin-1', skill: { name: 'Slash' }, kind: 'atk', targetId: 'enemy-1' },
    { actionId: 'power-slash-1', actorId: 'paladin-1', skill: { name: 'Power Slash' }, kind: 'atk', targetId: 'enemy-1' }
  ];
  let calls = 0;
  const analysis = scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: liveSet,
    legalActions,
    scoreScenario({ scenario, legalActions: worldActions }) {
      calls += 1;
      assert.deepEqual(worldActions, legalActions,
        'each world receives the exact same verified live candidates');
      const scores = scenario.hypothesisTrace[0].optionId === 'recipient-a'
        ? [1, 0.5] : [0.2, 0.8];
      return {
        rankedActions: worldActions.map((action, index) => ({
          action,
          decisionScore: scores[index]
        }))
      };
    }
  });
  assert.equal(calls, 2);
  assert.equal(analysis.status, 'conditional_live_analysis');
  assert.equal(analysis.candidateSetUnchangedAcrossWorlds, true);
  assert.equal(analysis.worldCount, 2);
  assert.equal(analysis.hiddenStateSet.complete, false);
  assert.equal(analysis.probabilitiesAssigned, false);
  assert.equal(analysis.recommendation.status, 'conditional_live_candidate_in_incomplete_hypothesis_set');
  assert.equal(analysis.recommendation.candidateHandle, 'candidate:1',
    'the robust choice is allowed to change under the live hypotheses despite an incomplete set');
  assert.equal(analysis.recommendation.liveSubmissionAuthorized, false);
  assert.deepEqual(analysis.rankedCandidates.find(row => row.candidateHandle === 'candidate:0').scoreRange,
    { min: 0.2, max: 1 });
  assert.deepEqual(analysis.rankedCandidates.find(row => row.candidateHandle === 'candidate:1').scoreRange,
    { min: 0.5, max: 0.8 });

  assert.throws(() => scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: liveSet,
    legalActions,
    scoreScenario({ scenario, legalActions: worldActions }) {
      return { rankedActions: worldActions.slice(0, scenario.hypothesisTrace[0].optionId === 'recipient-a' ? 2 : 1)
        .map((action, index) => ({ action, decisionScore: 1 - index })) };
    }
  }), /complete current candidate set of outcome-resolvable actions/,
  'a scenario may not silently remove candidates from the verified scoreable live set');

  assert.throws(() => scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: {
      ...liveSet,
      scenarios: liveSet.scenarios.map((scenario, index) => ({
        ...scenario,
        initialState: scenario.initialState.map(unit => unit.id === 'paladin-1'
          ? { ...unit, side: index ? 'enemy' : 'ally' } : unit)
      }))
    },
    legalActions,
    scoreScenario({ legalActions: worldActions }) {
      return { rankedActions: worldActions.map(action => ({ action, decisionScore: 1 })) };
    }
  }), /actor identity, side or roster position/,
  'hypotheses cannot alter the decision actor identity or team');

  // A legally enumerated action with an unknown effect magnitude remains in
  // every world, but it is never assigned a score or allowed to produce a
  // conditional recommendation from the remaining scored subset.
  const legalActionsWithUnresolvedHeal = [
    ...legalActions,
    {
      actionId: 'heal-unknown-outcome',
      actorId: 'paladin-1',
      skill: { name: 'Heal' },
      kind: 'heal',
      targetId: 'ally-2',
      outcomeStatus: 'unresolved',
      outcomeReasonCode: 'heal_multiplier_incomplete',
      outcomeUnresolvedInputs: ['eventTimeHealMultiplier'],
      outcomeEvidence: 'synthetic fixture: pre-Poison multiplier intentionally absent'
    }
  ];
  let unresolvedWorldCalls = 0;
  const unresolvedAnalysis = scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: liveSet,
    legalActions: legalActionsWithUnresolvedHeal,
    scoreScenario(context) {
      unresolvedWorldCalls += 1;
      const worldActions = context.legalActions;
      assert.equal(Object.hasOwn(context, 'candidateSet'), false,
        'the scorer cannot access the unresolved raw candidate set');
      assert.equal(Object.hasOwn(context, 'unresolvedActions'), false,
        'the scorer receives no side-channel unresolved action objects');
      assert.equal(worldActions.length, legalActionsWithUnresolvedHeal.length - 1,
        'the world scorer receives only candidates with modeled outcomes');
      assert.equal(worldActions.some(action => action.skill.name === 'Heal'), false,
        'the unresolved Heal action must never cross the score/simulation callback boundary');
      return {
        rankedActions: worldActions.map((action, index) =>
          ({ action, decisionScore: index === 0 ? 1 : 0.5 }))
      };
    }
  });
  assert.equal(unresolvedWorldCalls, liveSet.scenarios.length);
  assert.equal(unresolvedAnalysis.candidateSetUnchangedAcrossWorlds, true);
  assert.equal(unresolvedAnalysis.rankedCandidates.length, legalActionsWithUnresolvedHeal.length);
  const unresolvedHealRank = unresolvedAnalysis.rankedCandidates.find(row =>
    row.status === 'outcome_unresolved');
  assert.ok(unresolvedHealRank);
  assert.equal(unresolvedHealRank.candidateHandle, 'candidate:2');
  assert.equal(unresolvedHealRank.scoreRange, null);
  assert.equal(unresolvedHealRank.rankRange, null);
  assert.equal(unresolvedHealRank.worldCount, 0);
  assert.equal(unresolvedAnalysis.recommendation.status, 'withheld_unresolved_action_outcomes');
  assert.equal(unresolvedAnalysis.recommendation.candidateHandle, null);
  assert.equal(unresolvedAnalysis.recommendation.unresolvedCandidates.length, 1);
  assert.equal(unresolvedAnalysis.recommendation.liveSubmissionAuthorized, false);

  const allUnresolvedActions = legalActions.map((action, index) => ({
    ...action,
    outcomeStatus: 'unresolved',
    outcomeReasonCode: 'fixture_outcome_unresolved',
    outcomeUnresolvedInputs: ['fixtureUnknownInput' + String(index)],
    outcomeEvidence: 'synthetic test fixture: outcome deliberately unmodeled'
  }));
  let allUnresolvedScorerCalls = 0;
  const allUnresolvedAnalysis = scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: liveSet,
    legalActions: allUnresolvedActions,
    scoreScenario() {
      allUnresolvedScorerCalls += 1;
      throw new Error('an all-unresolved set must not invoke the generic scorer');
    }
  });
  assert.equal(allUnresolvedScorerCalls, 0,
    'all-unresolved legal candidates must not cross the score/simulation callback boundary');
  assert.equal(allUnresolvedAnalysis.candidateCount, allUnresolvedActions.length);
  assert.equal(allUnresolvedAnalysis.scoredCandidateCount, 0);
  assert.equal(allUnresolvedAnalysis.unresolvedOutcomeCandidateCount, allUnresolvedActions.length);
  assert.ok(allUnresolvedAnalysis.rankedCandidates.every(row =>
    row.status === 'outcome_unresolved' && row.scoreRange === null
      && row.rankRange === null && row.worldCount === 0));
  assert.equal(allUnresolvedAnalysis.recommendation.status, 'withheld_unresolved_action_outcomes');
  assert.equal(allUnresolvedAnalysis.recommendation.candidateHandle, null);
  assert.equal(allUnresolvedAnalysis.liveSubmissionAuthorized, false);

  let unsupportedStatusScorerCalls = 0;
  assert.throws(() => scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: liveSet,
    legalActions: [
      { ...legalActions[0], outcomeStatus: 'partially_resolved' },
      legalActions[1]
    ],
    scoreScenario() {
      unsupportedStatusScorerCalls += 1;
      throw new Error('unsupported status must fail before scoring');
    }
  }), /legal action has an unsupported outcome status/);
  assert.equal(unsupportedStatusScorerCalls, 0,
    'unsupported non-null outcome statuses fail before entering the generic scorer');

  let malformedMetadataScorerCalls = 0;
  assert.throws(() => scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: liveSet,
    legalActions: [
      {
        ...legalActions[0],
        outcomeStatus: 'unresolved',
        outcomeReasonCode: 'heal_multiplier_incomplete',
        outcomeUnresolvedInputs: ['eventTimeHealMultiplier'],
        // outcomeEvidence intentionally absent
      },
      legalActions[1]
    ],
    scoreScenario() {
      malformedMetadataScorerCalls += 1;
      throw new Error('malformed unresolved metadata must fail before scoring');
    }
  }), /malformed unresolved-outcome metadata/);
  assert.equal(malformedMetadataScorerCalls, 0,
    'unresolved candidates require complete reason/input/evidence metadata before any world scorer can run');

  assert.throws(() => scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: liveSet,
    legalActions: legalActionsWithUnresolvedHeal,
    scoreScenario({ legalActions: worldActions }) {
      return {
        rankedActions: [
          ...worldActions.map(action => ({ action, decisionScore: 1 })),
          { action: legalActionsWithUnresolvedHeal[2], decisionScore: 1 }
        ]
      };
    }
  }), /did not score the complete current candidate set of outcome-resolvable actions/,
  'the scorer cannot assign a score to an unresolved action or smuggle it through the scoreable result rows');
}

const truncated = buildHypothesisCompletionSetR267({
  hypothesisSetId: 'bounded-variant-set',
  baselineScenario: baseline,
  maxScenarioCount: 2,
  hypothesisGroups: [{
    id: 'recipient',
    rationale: 'Three modeled alternatives for the same unobserved recipient link.',
    evidenceRefs: ['fixture://aegis-observation'],
    options: [
      { id: 'one', assumption: 'one', patches: [] },
      { id: 'two', assumption: 'two', patches: [] },
      { id: 'three', assumption: 'three', patches: [] }
    ]
  }]
});
assert.equal(truncated.scenarios.length, 2);
assert.equal(truncated.coverage.truncated, true);
assert.equal(truncated.hiddenStateSet.complete, false,
  'truncation must lower completeness, not discard the scenarios already generated');

const empty = buildHypothesisCompletionSetR267({
  hypothesisSetId: 'no-hypotheses-yet',
  baselineScenario: baseline,
  hypothesisGroups: [{
    id: 'not-yet-modeled',
    rationale: 'The field is still under discovery and no plausible value alternatives have been authored.',
    evidenceRefs: ['fixture://no-hypothesis-yet'],
    options: []
  }]
});
assert.equal(empty.scenarios.length, 0);
assert.equal(empty.coverage.unmodeledGroups[0].disposition, 'not_modeled_no_valid_options');
assert.equal(baseline.initialState.find(row => row.id === 'ally-2').aegisProtections, undefined);

// R267 retains a generic, future-facing atomic Bleed-pair patch contract.
// This fixture is not produced by the current R246 application/refresh adapter.
{
  const bleedWorlds = buildHypothesisCompletionSetR267({
    hypothesisSetId: 'bleed-paired-state',
    baselineScenario: baseline,
    hypothesisGroups: [{
      id: 'bleed-recipient',
      rationale: 'Current Bleed stack and duration are not observed by the baseline.',
      evidenceRefs: ['fixture://r267-bleed-paired-state'],
      options: [
        {
          id: 'baseline-unresolved',
          assumption: 'Preserve both missing Bleed fields in the source baseline.',
          evidenceClass: 'observed_context',
          patches: []
        },
        {
          id: 'expired',
          assumption: 'Simulator alternative: both Bleed fields are zero.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'ally-2',
            path: ['bleedStacks', 'bleedTurns'],
            op: 'set',
            value: { bleedStacks: 0, bleedTurns: 0 }
          }]
        },
        {
          id: 'active',
          assumption: 'Simulator alternative: two stacks and one remaining owner turn.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'ally-2',
            path: ['bleedStacks', 'bleedTurns'],
            op: 'set',
            value: { bleedStacks: 2, bleedTurns: 1 }
          }]
        }
      ]
    }]
  });
  assert.equal(bleedWorlds.coverage.generatedScenarioCount, 3);
  assert.equal(bleedWorlds.hiddenStateSet.complete, false);
  assert.equal(bleedWorlds.coverage.probabilitiesAssigned, false);
  const bleedStateInventory = bleedWorlds.scenarios.map(world => {
    const unit = world.initialState.find(row => row.id === 'ally-2');
    return Object.hasOwn(unit, 'bleedStacks') ? [unit.bleedStacks, unit.bleedTurns] : 'baseline';
  });
  assert.deepEqual(
    bleedStateInventory.map(state => JSON.stringify(state)).sort(),
    ['baseline', [0, 0], [2, 1]].map(state => JSON.stringify(state)).sort(),
    'baseline, expired and active Bleed worlds must all be present; R267 option sorting is deterministic but not semantically ordered'
  );
  assert.equal(Object.hasOwn(baseline.initialState.find(row => row.id === 'ally-2'), 'bleedStacks'), false);
  assert.equal(Object.hasOwn(baseline.initialState.find(row => row.id === 'ally-2'), 'bleedTurns'), false);
}

// R267 must reject independent Bleed-field writes and any attempt to
// overwrite one source-present member of the pair.
{
  const baselineOption = {
    id: 'baseline',
    assumption: 'Leave the source baseline unchanged.',
    evidenceClass: 'observed_context',
    patches: []
  };
  const invalidPairOptions = [
    {
      id: 'single-stack',
      assumption: 'Invalid one-field Bleed mutation.',
      evidenceClass: 'simulator_assumption',
      patches: [{ unitId: 'ally-2', path: ['bleedStacks'], op: 'set', value: 2 }]
    },
    {
      id: 'single-clock',
      assumption: 'Invalid one-field Bleed mutation.',
      evidenceClass: 'simulator_assumption',
      patches: [{ unitId: 'ally-2', path: ['bleedTurns'], op: 'set', value: 1 }]
    },
    {
      id: 'reversed-pair',
      assumption: 'Invalid path order.',
      evidenceClass: 'simulator_assumption',
      patches: [{
        unitId: 'ally-2', path: ['bleedTurns', 'bleedStacks'], op: 'set',
        value: { bleedStacks: 2, bleedTurns: 1 }
      }]
    },
    {
      id: 'incoherent-pair',
      assumption: 'Invalid zero-stack positive-clock pair.',
      evidenceClass: 'simulator_assumption',
      patches: [{
        unitId: 'ally-2', path: ['bleedStacks', 'bleedTurns'], op: 'set',
        value: { bleedStacks: 0, bleedTurns: 1 }
      }]
    }
  ];
  const rejectedBleed = buildHypothesisCompletionSetR267({
    hypothesisSetId: 'bleed-pair-rejections',
    baselineScenario: baseline,
    hypothesisGroups: [{
      id: 'invalid-bleed-patches',
      rationale: 'Bleed state must remain one bounded paired Engine value.',
      evidenceRefs: ['fixture://r267-bleed-paired-state'],
      options: [baselineOption, ...invalidPairOptions]
    }]
  });
  assert.equal(rejectedBleed.coverage.generatedScenarioCount, 1);
  assert.equal(rejectedBleed.coverage.rejectedCombinations.length, 4);
  assert.equal(rejectedBleed.hiddenStateSet.complete, false);

  const observedBleedBaseline = structuredClone(baseline);
  observedBleedBaseline.initialState.find(row => row.id === 'ally-2').bleedStacks = 0;
  const rejectedSourcePair = buildHypothesisCompletionSetR267({
    hypothesisSetId: 'bleed-pair-source-presence',
    baselineScenario: observedBleedBaseline,
    hypothesisGroups: [{
      id: 'source-present-bleed',
      rationale: 'A source-present stack field blocks both values.',
      evidenceRefs: ['fixture://r267-bleed-paired-state'],
      options: [
        baselineOption,
        {
          id: 'attempt-overwrite',
          assumption: 'Must be rejected.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'ally-2', path: ['bleedStacks', 'bleedTurns'], op: 'set',
            value: { bleedStacks: 2, bleedTurns: 1 }
          }]
        }
      ]
    }]
  });
  assert.equal(rejectedSourcePair.coverage.generatedScenarioCount, 1);
  assert.equal(rejectedSourcePair.coverage.rejectedCombinations.length, 1);
  assert.equal(rejectedSourcePair.hiddenStateSet.complete, false);
}

console.log('R267 hypothesis scenario contract passed');


// A rejected alternative means the declared hypothesis inventory was not
// fully modeled. Even an otherwise valid evidence receipt cannot make the
// remaining scenario set exhaustive.
const incompleteOptions = buildHypothesisCompletionSetR267({
  hypothesisSetId: 'partially-rejected-options',
  baselineScenario: baseline,
  completenessEvidence: {
    complete: true,
    evidenceRef: 'fixture://hypothesis-inventory',
    sha256: 'b'.repeat(64)
  },
  hypothesisGroups: [{
    id: 'recipient',
    rationale: 'A deliberately malformed sibling alternative must not make the remaining set exhaustive.',
    evidenceRefs: ['fixture://aegis-observation'],
    options: [
      { id: 'valid', assumption: 'retain the missing field', patches: [] },
      { id: 'invalid', assumption: '', patches: [] }
    ]
  }]
});
assert.equal(incompleteOptions.scenarios.length, 1,
  'the valid alternative is still produced when a sibling option is malformed');
assert.equal(incompleteOptions.coverage.rejectedOptionCount, 1);
assert.equal(incompleteOptions.hiddenStateSet.complete, false,
  'a rejected option must prevent an exhaustiveness claim even when a receipt was supplied');

// Identity/permission fields cannot be fabricated as mechanics hypotheses.
const identityPatch = buildHypothesisCompletionSetR267({
  hypothesisSetId: 'identity-field-is-not-a-mechanic-hypothesis',
  baselineScenario: baseline,
  hypothesisGroups: [{
    id: 'forbidden-identity-override',
    rationale: 'Identity and permission are not mechanic hypotheses.',
    evidenceRefs: ['fixture://actor-identity'],
    options: [{
      id: 'swap-actor-side',
      assumption: 'an invalid hypothesis that changes actor identity/side',
      patches: [{
        unitId: 'paladin-1',
        path: ['side'],
        op: 'set',
        value: 'enemy'
      }]
    }]
  }]
});
assert.equal(identityPatch.scenarios.length, 0);
assert.equal(identityPatch.coverage.rejectedCombinations.length, 1);
assert.equal(identityPatch.hiddenStateSet.complete, false);
assert.equal(baseline.initialState[0].side, 'ally',
  'identity/permission boundaries cannot be modified and the observed baseline is immutable');


// End-to-end synthetic mechanics comparison: the recipient ledger is absent
// in the observed-context baseline. Preserve that unmodeled state, and only
// send the two explicit simulator-assumption completions through R173. The
// actor-visible projection deliberately excludes aegisProtections, while the
// R501/R550 candidate provider and Engine validate each completed roster.
{
  const api = require('../dist/veyra-headless-runtime-r508.cjs');
  const R267 = require('../src/strategy/strategic_observable_counterfactual.js');
  const { createR173LegalActionsProvider } = require('../scripts/candidate_coverage_bridge.js');
  const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
  const runner = api.strategicCounterfactualRunnerResearch173;
  assert.ok(api.effects && typeof api.effects.makeCombatant === 'function');
  assert.ok(runner && typeof runner.validateScenario === 'function');

  const roster = [];
  for (const side of ['ally', 'enemy']) {
    for (let position = 1; position <= 5; position += 1) {
      const unit = api.effects.makeCombatant({
        id: side + '-paladin-' + position,
        side,
        class: 'Paladin',
        position,
        hp: 100,
        maxHP: 100,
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
        attackCore: 10000,
        attackEquipment: 0,
        petAttackContribution: 0,
        defenseCore: 5,
        defenseEquipment: 0,
        petDefenseContribution: 0,
        petDefenseRaw: 0
      });
      unit.position = position;
      unit.aegisProtections = [];
      // Isolate this fixture to one explicit own-data Judgment Seal row;
      // unrelated constructor effect defaults must not enter the hypothesis.
      unit.effects = [];
      roster.push(unit);
    }
  }
  const livingScenarioIds = new Set([
    'ally-paladin-1', 'ally-paladin-2', 'ally-paladin-3', 'enemy-paladin-1'
  ]);
  for (const unit of roster) {
    if (!livingScenarioIds.has(String(unit.id))) {
      unit.hp = 0;
      unit.alive = false;
    }
  }

  delete roster.find(unit => unit.id === 'ally-paladin-2').aegisProtections;

  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    initiativeOrder.push('ally-paladin-' + position, 'enemy-paladin-' + position);
  }
  const baselineScenario = {
    scenarioId: 'r267-aegis-recipient-hidden-ledger',
    sourceMatchId: 'r267-synthetic-aegis-decision',
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 200,
    scenarioStartedAtMs: 110,
    randomSeed: 267001,
    initialStateCluster: 'r267-synthetic-aegis-cluster',
    initialActorId: 'enemy-paladin-1',
    initiativeOrder,
    syntheticOnly: true,
    initialState: roster
  };
  const linkFor = protectorId => [{
    protectorId,
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  }];
  const hypotheses = R267.buildHypothesisCompletionSetR267({
    hypothesisSetId: 'r267-aegis-recipient-ledger-sensitivity',
    baselineScenario,
    hypothesisGroups: [{
      id: 'recipient-ledger',
      rationale: 'The baseline recipient ledger is absent. The alternatives below are synthetic recipient hypotheses, not observations or authenticated live state.',
      evidenceRefs: [
        'docs/PLAN07_MECHANICS_TO_ENGINE_GAP_MAP.md',
        'tests/independent-sibling-audit-aegis-intervention-r524.cjs'
      ],
      options: [
        {
          id: 'field-remains-unobserved',
          assumption: 'Keep the recipient ledger absent; this world is intentionally not submitted to the Engine simulator.',
          evidenceClass: 'observed_context',
          confidenceBand: 'unrated',
          patches: []
        },
        {
          id: 'ally-2-is-recipient',
          assumption: 'Synthetic world: ally-paladin-1 protects ally-paladin-2 for one protector action.',
          evidenceClass: 'simulator_assumption',
          confidenceBand: 'unrated',
          patches: [{
            unitId: 'ally-paladin-2',
            path: ['aegisProtections'],
            op: 'set',
            value: linkFor('ally-paladin-1')
          }]
        },
        {
          id: 'ally-3-is-recipient',
          assumption: 'Synthetic world: ally-paladin-1 protects ally-paladin-3 for one protector action, and separately assume ally-paladin-2 has an empty ledger in this completion; this empty state is not observed in the baseline.',
          evidenceClass: 'simulator_assumption',
          confidenceBand: 'unrated',
          patches: [
            {
              unitId: 'ally-paladin-2',
              path: ['aegisProtections'],
              op: 'set',
              value: []
            },
            {
              unitId: 'ally-paladin-3',
              path: ['aegisProtections'],
              op: 'set',
              value: linkFor('ally-paladin-1')
            }
          ]
        }
      ]
    }]
  });

  assert.equal(hypotheses.hiddenStateSet.complete, false);
  assert.equal(hypotheses.coverage.probabilitiesAssigned, false);
  const unknownWorld = hypotheses.scenarios.find(world =>
    world.hypothesisTrace[0].optionId === 'field-remains-unobserved');
  assert.ok(unknownWorld);
  assert.equal(Object.prototype.hasOwnProperty.call(
    unknownWorld.initialState.find(unit => unit.id === 'ally-paladin-2'),
    'aegisProtections'
  ), false, 'the unknown baseline must retain absence, not become an empty ledger');
  assert.equal(Object.prototype.hasOwnProperty.call(
    baselineScenario.initialState.find(unit => unit.id === 'ally-paladin-2'),
    'aegisProtections'
  ), false, 'building hypotheses must not mutate the baseline');

  const modeledWorlds = hypotheses.scenarios.filter(world =>
    world.hypothesisTrace[0].optionId !== 'field-remains-unobserved');
  assert.equal(modeledWorlds.length, 2);
  for (const world of modeledWorlds) {
    const recipient = world.initialState.find(unit =>
      unit.aegisProtections.length > 0);
    assert.ok(recipient, 'each simulator world must contain one explicit recipient ledger');
    assert.deepEqual(recipient.aegisProtections, linkFor('ally-paladin-1'));
    assert.equal(
      world.hypothesisTrace[0].assumption.includes('ally-paladin-2 has an empty ledger'),
      world.hypothesisTrace[0].optionId === 'ally-3-is-recipient',
      'the ally-3 completion discloses its additional empty-ally-2-ledger assumption'
    );
    assert.equal(runner.validateScenario(world, 0), world,
      'each explicit recipient completion must satisfy the maintained Engine scenario contract');
  }

  const scenarioBindings = {};
  for (const world of modeledWorlds) {
    const identity = {
      scenarioId: world.scenarioId,
      initialStateCluster: world.initialStateCluster,
      seed: world.randomSeed
    };
    const manifests = world.initialState.map(unit => offlineProvider.actorLoadoutManifestFactory({
      actorId: String(unit.id),
      className: unit.class,
      side: unit.side,
      mode: '5v5',
      ...identity,
      skillNames: ['Judgment Bash'],
      assumption: 'Tier 1 synthetic R267 mechanics fixture; not an authenticated actor loadout'
    }));
    scenarioBindings[world.scenarioId] = {
      ...identity,
      mode: '5v5',
      sideOrder: ['ally', 'enemy'],
      initialCycleEligibleActorIds: world.initialState.map(unit => String(unit.id)),
      positionField: 'position',
      offlineActorLoadoutManifests: manifests
    };
  }
  const legalActionsProvider = createR173LegalActionsProvider({
    runtimeApi: api,
    offlineProvider,
    scenarioBindings
  });
  const result = R267.runActorObservableCounterfactualRobustness({
    informationSetId: 'r267-synthetic-aegis-hidden-ledger',
    hiddenStateSet: hypotheses.hiddenStateSet,
    scenarios: modeledWorlds,
    legalActionsProvider,
    perspectiveSide: 'enemy',
    opponentPolicy: actions => actions[0],
    opponentPolicyId: 'r267-synthetic-first-legal-opponent',
    opponentPolicyVersion: '1',
    opponentPolicyConfigHash: runner.hashJson({ selection: 'first-legal-action' }),
    legalActionProviderId: 'r550-r267-synthetic-judgment-bash',
    legalActionProviderConfigHash: runner.hashJson({
      mode: '5v5',
      manifests: 'one-explicit-Judgment-Bash-entry-per-combatant'
    }),
    continuationPolicy: 'actor_observable_policy',
    informationMode: 'full_information_diagnostic',
    actorObservablePolicy: input => {
      // Candidate targets are side-local structural refs, not native IDs.
      // Select ally slot 2 in both worlds so the only changing input is the
      // hidden Aegis recipient ledger, never the actor-visible root choice.
      const targetIndex = input.candidates.findIndex(candidate => candidate.target === 'opponent:2');
      if (targetIndex < 0) throw new Error('synthetic actor view did not expose the declared opponent:2 target');
      return 'candidate:' + targetIndex;
    },
    actorObservablePolicyId: 'r267-synthetic-opponent-slot-two',
    actorObservablePolicyVersion: '1',
    actorObservablePolicyConfigHash: runner.hashJson({ selection: 'candidate-target:opponent:2' }),
    searchPlies: 2,
    nodeBudget: 100,
    maxPlies: 32,
    maxCandidates: 64,
    maxTotalBranches: 128
  });

  assert.equal(result.metadata.scenarioCount, 2);
  assert.equal(result.metadata.allScenariosSynthetic, true);
  assert.equal(result.metadata.rootActionProviderContractValidatedForEveryCompletion, true);
  assert.equal(result.metadata.sameActorVisibleObservationAndActionViewsAcrossCompletions, true,
    'hidden recipient-ledger variants share the same projected actor view and root attack alternatives');
  assert.equal(result.metadata.hiddenStateSetCompleteClaim, 'incomplete');
  assert.equal(result.metadata.noHiddenStateOrBranchTraceReturned, true);
  assert.ok(result.rankedActions.length > 0);
  assert.ok(result.rankedActions.every(row => row.worldCount === 2
    && row.terminalUtilityRange
    && row.terminalUtilityRange.min >= 0
    && row.terminalUtilityRange.max <= 1));
  assert.equal(result.recommendation.status, 'withheld_synthetic_baseline');
  assert.equal(result.recommendation.candidateHandle, null);
  assert.equal(result.researchAssessment.probabilitiesAssigned, false);
  assert.equal(result.researchAssessment.qualification, 'not_qualified');
  assert.equal(result.researchAssessment.liveSubmissionAuthorized, false);
  assert.equal(result.metadata.qualification.serverLegalActionParityAuthenticated, false);
  assert.equal(result.metadata.qualification.humanFacingRecommendationQualified, false);

  console.log('R267 Engine hypothesis comparison passed: explicit recipient worlds simulated independently under a shared actor-visible root; absent ledger preserved and excluded; result remains synthetic, incomplete and unqualified');
}

// Judgment Seal applier-death sensitivity: preserve the dead-source owner as
// unresolved, and compare only two explicit live clock-owner completions whose
// actor-visible effect icon/count/turns are identical. The clear-on-death
// alternative is validated separately because its public effect display differs.
{
  const api = require('../dist/veyra-headless-runtime-r508.cjs');
  const R267 = require('../src/strategy/strategic_observable_counterfactual.js');
  const { createR173LegalActionsProvider } = require('../scripts/candidate_coverage_bridge.js');
  const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
  const runner = api.strategicCounterfactualRunnerResearch173;
  assert.ok(api.effects && typeof api.effects.makeCombatant === 'function');
  assert.ok(runner && typeof runner.validateScenario === 'function');

  const roster = [];
  for (const side of ['ally', 'enemy']) {
    for (let position = 1; position <= 5; position += 1) {
      const unit = api.effects.makeCombatant({
        id: side + '-inquisitor-' + position,
        side,
        class: 'Inquisitor',
        position,
        hp: 1400,
        maxHP: 1400,
        shield: 0,
        tokens: 40,
        tokensMax: 40,
        advancedResourceName: 'Zeal',
        resource: 0,
        resourceMax: 100,
        armorPenBuff: 0,
        critChance: 0,
        critMultiplier: 1,
        retaliationCritChance: 0,
        retaliationCritMultiplier: 1,
        evadeChance: 0,
        attackCore: 800,
        attackEquipment: 0,
        petAttackContribution: 0,
        defenseCore: 5,
        defenseEquipment: 0,
        petDefenseContribution: 0,
        petDefenseRaw: 0,
        chaosMarks: 0,
        chaosRecoveryTurns: 0,
        chaosRecoveryChains: [],
        chaosRecoveryRate: null
      });
      unit.position = position;
      unit.aegisProtections = [];
      roster.push(unit);
    }
  }

  const livingIds = new Set([
    'ally-inquisitor-2',
    'ally-inquisitor-3',
    'enemy-inquisitor-1'
  ]);
  for (const unit of roster) {
    if (!livingIds.has(String(unit.id))) {
      unit.hp = 0;
      unit.alive = false;
    }
  }

  const originalApplier = roster.find(unit => unit.id === 'ally-inquisitor-1');
  const recipient = roster.find(unit => unit.id === 'enemy-inquisitor-1');
  originalApplier.hp = 0;
  originalApplier.alive = false;
  recipient.effects = [{
    key: 'damage_taken',
    multiplier: 1.32,
    turns: 1,
    source: 'Judgment Seal',
    applierId: originalApplier.id
  }];

  const initiativeOrder = [];
  for (let position = 1; position <= 5; position += 1) {
    initiativeOrder.push('ally-inquisitor-' + position, 'enemy-inquisitor-' + position);
  }
  const baselineScenario = {
    scenarioId: 'r267-judgment-seal-dead-applier-clock',
    sourceMatchId: 'r267-synthetic-judgment-seal-death',
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 200,
    scenarioStartedAtMs: 110,
    randomSeed: 267551,
    initialStateCluster: 'r267-synthetic-judgment-seal-cluster',
    initialActorId: 'ally-inquisitor-3',
    initiativeOrder,
    syntheticOnly: true,
    initialState: roster
  };

  const hypotheses = R267.buildHypothesisCompletionSetR267({
    hypothesisSetId: 'r267-judgment-seal-applier-death-clock-sensitivity',
    baselineScenario,
    hypothesisGroups: [{
      id: 'judgment-seal-clock-owner-after-applier-death',
      rationale: 'The pinned corpus does not provide an authenticated application → applier-death → recipient-action sequence. These separate simulator worlds test how a source-owned damage-taken modifier behaves if its clock owner is instead the recipient or a surviving same-class actor; neither completion is an observed live rule.',
      evidenceRefs: [
        'docs/PLAN07_MECHANICS_TO_ENGINE_GAP_MAP.md#judgment-seal-applier-death-lifecycle',
        'docs/PLAN07_SINGLE_MATCH_BASELINE_MECHANICS_CENSUS.md#worked-lifecycle-trace-judgment-seal-and-applier-death',
        'tests/judgment-seal-source-action-clock-r551.cjs'
      ],
      options: [
        {
          id: 'dead-applier-remains-unresolved',
          assumption: 'Retain the dead original applier reference. This is the unresolved baseline and must remain quarantined from R173 simulation.',
          evidenceClass: 'simulator_assumption',
          patches: []
        },
        {
          id: 'clear-on-applier-death',
          assumption: 'Alternative hypothesis: the effect is cleared immediately when its applier is defeated. This changes the public effect display and is validated separately, not compared as the same information set.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'enemy-inquisitor-1',
            path: ['effects'],
            op: 'set',
            value: []
          }]
        },
        {
          id: 'recipient-next-action-clock',
          assumption: 'Alternative hypothesis: after the original applier is defeated, the recipient becomes the clock owner and the displayed modifier lasts until the recipient acts.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'enemy-inquisitor-1',
            path: ['effects', '0', 'applierId'],
            op: 'set',
            value: 'enemy-inquisitor-1'
          }]
        },
        {
          id: 'surviving-source-action-clock',
          assumption: 'Alternative hypothesis: a surviving same-class ally who acts after the recipient owns the remaining action clock after the original applier is defeated.',
          evidenceClass: 'simulator_assumption',
          patches: [{
            unitId: 'enemy-inquisitor-1',
            path: ['effects', '0', 'applierId'],
            op: 'set',
            value: 'ally-inquisitor-2'
          }]
        }
      ]
    }]
  });

  assert.equal(hypotheses.hiddenStateSet.complete, false,
    'the undeclared live expiry rule keeps the hypothesis set explicitly incomplete');
  assert.equal(hypotheses.coverage.probabilitiesAssigned, false);
  assert.equal(hypotheses.scenarios.length, 4);
  assert.equal(recipient.effects[0].applierId, 'ally-inquisitor-1',
    'hypothesis generation must never mutate the synthetic source-state baseline');

  const unknownWorld = hypotheses.scenarios.find(world =>
    world.hypothesisTrace[0].optionId === 'dead-applier-remains-unresolved');
  assert.ok(unknownWorld);
  assert.equal(unknownWorld.initialState.find(unit => unit.id === 'enemy-inquisitor-1')
    .effects[0].applierId, 'ally-inquisitor-1');
  assert.throws(
    () => runner.validateScenario(unknownWorld, 0),
    /timed effect Judgment Seal remains on another unit after its applier is defeated; owner-expiry is unresolved/,
    'the unchanged dead-applier state remains excluded by the existing R173 quarantine'
  );

  const clearWorld = hypotheses.scenarios.find(world =>
    world.hypothesisTrace[0].optionId === 'clear-on-applier-death');
  assert.ok(clearWorld);
  assert.deepEqual(clearWorld.initialState.find(unit => unit.id === 'enemy-inquisitor-1').effects, []);
  assert.equal(runner.validateScenario(clearWorld, 0), clearWorld,
    'the explicit clear-on-death completion is a valid separate simulator world');

  const clockWorlds = hypotheses.scenarios.filter(world =>
    ['recipient-next-action-clock', 'surviving-source-action-clock']
      .includes(world.hypothesisTrace[0].optionId));
  assert.equal(clockWorlds.length, 2);
  for (const world of clockWorlds) {
    assert.equal(runner.validateScenario(world, 0), world,
      'each explicit live clock-owner completion satisfies the maintained Engine contract');
    const worldRecipient = world.initialState.find(unit => unit.id === 'enemy-inquisitor-1');
    assert.deepEqual(worldRecipient.effects.map(effect => ({
      key: effect.key, multiplier: effect.multiplier, turns: effect.turns, source: effect.source
    })), [{
      key: 'damage_taken',
      multiplier: 1.32,
      turns: 1,
      source: 'Judgment Seal'
    }], 'clock-owner alternatives retain the same displayed effect kind/value/duration');
  }

  // Directly exercise the source-owned clock transition used by the Engine.
  // The recipient acts before Ally-2, the hypothesized surviving clock owner.
  const recipientClockProbe = structuredClone(clockWorlds.find(world =>
    world.hypothesisTrace[0].optionId === 'recipient-next-action-clock').initialState);
  const recipientExpiry = api.effects.advanceApplierAction(
    recipientClockProbe, 'enemy-inquisitor-1');
  assert.equal(recipientExpiry.length, 1,
    'the recipient-clock completion expires at the recipient own-action boundary');
  assert.equal(recipientClockProbe.find(unit => unit.id === 'enemy-inquisitor-1').effects.length, 0);

  const survivingSourceClockProbe = structuredClone(clockWorlds.find(world =>
    world.hypothesisTrace[0].optionId === 'surviving-source-action-clock').initialState);
  assert.deepEqual(api.effects.advanceApplierAction(
    survivingSourceClockProbe, 'enemy-inquisitor-1'), [],
  'the recipient action must not expire an effect owned by the surviving source actor');
  assert.equal(survivingSourceClockProbe.find(unit => unit.id === 'enemy-inquisitor-1').effects.length, 1);
  const sourceExpiry = api.effects.advanceApplierAction(
    survivingSourceClockProbe, 'ally-inquisitor-2');
  assert.equal(sourceExpiry.length, 1,
    'the surviving-source completion expires only after the source actor finalizes its own action');
  assert.equal(survivingSourceClockProbe.find(unit => unit.id === 'enemy-inquisitor-1').effects.length, 0);

  const scenarioBindings = {};
  for (const world of clockWorlds) {
    const identity = {
      scenarioId: world.scenarioId,
      initialStateCluster: world.initialStateCluster,
      seed: world.randomSeed
    };
    const manifests = world.initialState.map(unit => offlineProvider.actorLoadoutManifestFactory({
      actorId: String(unit.id),
      className: unit.class,
      side: unit.side,
      mode: '5v5',
      ...identity,
      skillNames: ['Slash'],
      assumption: 'Tier 1 synthetic R267 Judgment Seal clock fixture; not an authenticated actor loadout'
    }));
    scenarioBindings[world.scenarioId] = {
      ...identity,
      mode: '5v5',
      sideOrder: ['ally', 'enemy'],
      initialCycleEligibleActorIds: world.initialState.map(unit => String(unit.id)),
      positionField: 'position',
      offlineActorLoadoutManifests: manifests
    };
  }

  const legalActionsProvider = createR173LegalActionsProvider({
    runtimeApi: api,
    offlineProvider,
    scenarioBindings
  });
  const result = R267.runActorObservableCounterfactualRobustness({
    informationSetId: 'r267-synthetic-judgment-seal-applier-death',
    hiddenStateSet: hypotheses.hiddenStateSet,
    scenarios: clockWorlds,
    legalActionsProvider,
    perspectiveSide: 'ally',
    opponentPolicy: actions => actions[0],
    opponentPolicyId: 'r267-synthetic-first-legal-opponent',
    opponentPolicyVersion: '1',
    opponentPolicyConfigHash: runner.hashJson({ selection: 'first-legal-action' }),
    legalActionProviderId: 'r550-r267-synthetic-slash',
    legalActionProviderConfigHash: runner.hashJson({
      mode: '5v5',
      manifests: 'one-explicit-Slash-entry-per-Inquisitor'
    }),
    continuationPolicy: 'actor_observable_policy',
    informationMode: 'full_information_diagnostic',
    actorObservablePolicy: input => {
      const targetIndex = input.candidates.findIndex(candidate =>
        candidate.target === 'opponent:1');
      if (targetIndex < 0) {
        throw new Error('synthetic actor view did not expose the declared opponent:1 target');
      }
      return 'candidate:' + targetIndex;
    },
    actorObservablePolicyId: 'r267-synthetic-judgment-seal-opponent-one',
    actorObservablePolicyVersion: '1',
    actorObservablePolicyConfigHash: runner.hashJson({ selection: 'candidate-target:opponent:1' }),
    searchPlies: 4,
    nodeBudget: 200,
    // Six plies allow the recipient to act before the surviving source, then
    // reach terminal in both worlds without approaching the Chaos threshold.
    maxPlies: 6,
    maxCandidates: 64,
    maxTotalBranches: 128
  });

  assert.equal(result.metadata.scenarioCount, 2);
  assert.equal(result.metadata.allScenariosSynthetic, true);
  assert.equal(result.metadata.rootActionProviderContractValidatedForEveryCompletion, true);
  assert.equal(result.metadata.sameActorVisibleObservationAndActionViewsAcrossCompletions, true,
    'the effect owner is not exposed in the current actor-visible effect projection');
  assert.equal(result.metadata.hiddenStateSetCompleteClaim, 'incomplete');
  assert.equal(result.metadata.noHiddenStateOrBranchTraceReturned, true);
  assert.ok(result.rankedActions.length > 0);
  assert.ok(result.rankedActions.every(row => row.worldCount === 2
    && row.terminalUtilityRange
    && row.terminalUtilityRange.min >= 0
    && row.terminalUtilityRange.max <= 1));
  assert.equal(result.recommendation.status, 'withheld_synthetic_baseline');
  assert.equal(result.recommendation.candidateHandle, null);
  assert.equal(result.researchAssessment.probabilitiesAssigned, false);
  assert.equal(result.researchAssessment.qualification, 'not_qualified');
  assert.equal(result.researchAssessment.liveSubmissionAuthorized, false);
  assert.equal(result.metadata.qualification.serverLegalActionParityAuthenticated, false);
  assert.equal(result.metadata.qualification.humanFacingRecommendationQualified, false);

  console.log('R267 Judgment Seal expiry comparison passed: dead-applier baseline remains R173-quarantined; clearing is a separate visible hypothesis; two hidden clock-owner alternatives share an actor-visible root and remain incomplete, probability-free, synthetic and unqualified');
}


// Same-start Judgment Seal applier-death alternatives exercise the maintained
// branch transition, not an initial-state patch. The existing source-action-clock
// behavior remains the baseline; expiry-on-death is a labelled simulator assumption.
{
  const api = require('../dist/veyra-headless-runtime-r508.cjs');
  const R267 = require('../src/strategy/strategic_observable_counterfactual.js');
  const { createR173LegalActionsProvider } = require('../scripts/candidate_coverage_bridge.js');
  const offlineProvider = api.createVeyraOfflineSelfPlayNativeLegalActionProviderR501();
  const runner = api.strategicCounterfactualRunnerResearch173;
  const schema = 'veyra.r267.scenario_engine_transition.v1';
  const roster = [];
  for (const side of ['ally', 'enemy']) {
    for (let position = 1; position <= 5; position += 1) {
      const unit = api.effects.makeCombatant({
        id: side + '-inquisitor-' + position,
        side,
        class: 'Inquisitor',
        position,
        hp: 1400,
        maxHP: 1400,
        shield: 0,
        tokens: 40,
        tokensMax: 40,
        advancedResourceName: 'Zeal',
        resource: 0,
        resourceMax: 100,
        armorPenBuff: 0,
        critChance: 0,
        critMultiplier: 1,
        retaliationCritChance: 0,
        retaliationCritMultiplier: 1,
        evadeChance: 0,
        attackCore: 100,
        attackEquipment: 0,
        petAttackContribution: 0,
        defenseCore: 5,
        defenseEquipment: 0,
        petDefenseContribution: 0,
        petDefenseRaw: 0,
        chaosMarks: 0,
        chaosRecoveryTurns: 0,
        chaosRecoveryChains: [],
        chaosRecoveryRate: null
      });
      unit.position = position;
      unit.aegisProtections = [];
      roster.push(unit);
    }
  }
  const livingIds = new Set([
    'ally-inquisitor-2',
    'ally-inquisitor-3',
    'enemy-inquisitor-1',
    'enemy-inquisitor-2'
  ]);
  for (const unit of roster) {
    if (!livingIds.has(String(unit.id))) {
      unit.hp = 0;
      unit.alive = false;
    }
  }

  const recipient = roster.find(unit => unit.id === 'ally-inquisitor-2');
  const rootActor = roster.find(unit => unit.id === 'ally-inquisitor-3');
  const applier = roster.find(unit => unit.id === 'enemy-inquisitor-1');
  const continuationAttacker = roster.find(unit => unit.id === 'enemy-inquisitor-2');
  recipient.hp = 1400;
  recipient.alive = true;
  recipient.attackCore = 800;
  rootActor.attackCore = 75;
  applier.hp = 200;
  applier.alive = true;
  continuationAttacker.hp = 200;
  continuationAttacker.alive = true;
  continuationAttacker.attackCore = 75;
  recipient.effects = [{
    key: 'damage_taken',
    multiplier: 1.32,
    turns: 1,
    source: 'Judgment Seal',
    applierId: applier.id
  }];

  const initiativeOrder = [
    rootActor.id,
    recipient.id,
    continuationAttacker.id,
    applier.id,
    ...roster.map(unit => String(unit.id)).filter(id =>
      ![String(rootActor.id), String(recipient.id), String(continuationAttacker.id), String(applier.id)].includes(id))
  ];
  const baselineScenario = {
    scenarioId: 'r267-judgment-seal-expiry-on-death-same-root',
    sourceMatchId: 'r267-synthetic-judgment-seal-expiry-transition',
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 200,
    scenarioStartedAtMs: 110,
    randomSeed: 267552,
    initialStateCluster: 'r267-synthetic-judgment-seal-expiry-transition',
    initialActorId: rootActor.id,
    initiativeOrder,
    syntheticOnly: true,
    initialState: roster
  };
  const evidenceRefs = [
    'docs/PLAN07_MECHANICS_TO_ENGINE_GAP_MAP.md#judgment-seal-applier-death-lifecycle',
    'docs/PLAN07_SINGLE_MATCH_BASELINE_MECHANICS_CENSUS.md#worked-lifecycle-trace-judgment-seal-and-applier-death',
    'tests/judgment-seal-source-action-clock-r551.cjs'
  ];
  const built = R267.buildHypothesisCompletionSetR267({
    hypothesisSetId: 'r267-judgment-seal-applier-death-engine-transition',
    baselineScenario,
    hypothesisGroups: [{
      id: 'judgment-seal-applier-death-expiry',
      rationale: 'The source-owned action clock is the maintained baseline. A separate simulator-only alternative clears this exact Judgment Seal when its applier transitions from alive to dead; it is not a live source rule or calibrated likelihood.',
      evidenceRefs,
      options: [
        {
          id: 'preserve-applier-action-clock',
          assumption: 'Keep the existing Engine rule: the Judgment Seal remains attached to its original applier action clock; the recipient taking an action does not expire it.',
          evidenceClass: 'simulator_assumption',
          patches: [],
          engineTransitions: [{
            schema,
            mechanic: 'Judgment Seal',
            transition: 'preserve_applier_action_clock_after_death'
          }]
        },
        {
          id: 'expire-on-applier-death',
          assumption: 'Alternative hypothesis: immediately after an action defeats the Judgment Seal applier, the matching recipient modifier expires before the next scheduled actor is prepared.',
          evidenceClass: 'simulator_assumption',
          patches: [],
          engineTransitions: [{
            schema,
            mechanic: 'Judgment Seal',
            transition: 'expire_on_applier_death'
          }]
        }
      ]
    }]
  });
  assert.equal(built.hiddenStateSet.complete, false);
  assert.equal(built.coverage.probabilitiesAssigned, false);
  assert.equal(built.scenarios.length, 2,
    'both Judgment Seal engine-transition alternatives must be modeled: '
      + JSON.stringify(built.coverage));
  const baselineWorld = built.scenarios.find(world =>
    world.hypothesisTrace[0].optionId === 'preserve-applier-action-clock');
  const expiryWorld = built.scenarios.find(world =>
    world.hypothesisTrace[0].optionId === 'expire-on-applier-death');
  assert.ok(baselineWorld && expiryWorld);
  assert.equal(runner.hashJson(baselineWorld.initialState), runner.hashJson(expiryWorld.initialState),
    'both mechanics worlds start from the exact same active effect and living applier');
  assert.equal(baselineWorld.engineTransitions.length, 1);
  assert.equal(baselineWorld.engineTransitions[0].transition, 'preserve_applier_action_clock_after_death');
  assert.deepEqual(baselineWorld.engineTransitions[0].applierIds, [applier.id]);
  assert.equal(expiryWorld.engineTransitions.length, 1);
  assert.equal(expiryWorld.engineTransitions[0].transition, 'expire_on_applier_death');
  assert.equal(expiryWorld.engineTransitions[0].evidenceClass, 'simulator_assumption');
  assert.deepEqual(expiryWorld.engineTransitions[0].evidenceRefs, evidenceRefs);
  for (const world of [baselineWorld, expiryWorld]) {
    assert.throws(
      () => runner.runEngineSelfPlayMatch({ scenario: world }),
      error => error?.code === 'R267_SCENARIO_TRANSITIONS_UNSUPPORTED_BY_ENGINE_SELF_PLAY',
      'R557 self-play must reject transition worlds until it records their typed transition/evidence provenance'
    );
  }
  const unsupportedTransition = R267.buildHypothesisCompletionSetR267({
    hypothesisSetId: 'r267-unsupported-engine-transition',
    baselineScenario,
    hypothesisGroups: [{
      id: 'unsupported-engine-transition',
      rationale: 'Negative control for the narrow scenario transition boundary.',
      evidenceRefs,
      options: [{
        id: 'arbitrary-rule',
        assumption: 'An arbitrary transition must not be executable.',
        evidenceClass: 'simulator_assumption',
        patches: [],
        engineTransitions: [{
          schema,
          mechanic: 'Poison',
          transition: 'clear_everything'
        }]
      }]
    }]
  });
  assert.equal(unsupportedTransition.scenarios.length, 0);
  assert.equal(unsupportedTransition.coverage.unmodeledGroups[0].disposition,
    'not_modeled_no_valid_options');
  assert.equal(unsupportedTransition.coverage.unmodeledGroups[0].rejectedOptions[0].disposition,
    'not_modeled_invalid_engine_transition',
    'the scenario builder rejects arbitrary transition callbacks or mechanics');

  const scenarioBindings = {};
  for (const world of built.scenarios) {
    const identity = {
      scenarioId: world.scenarioId,
      initialStateCluster: world.initialStateCluster,
      seed: world.randomSeed
    };
    const manifests = world.initialState.map(unit => offlineProvider.actorLoadoutManifestFactory({
      actorId: String(unit.id),
      className: unit.class,
      side: unit.side,
      mode: '5v5',
      ...identity,
      skillNames: ['Slash'],
      assumption: 'Tier-1 synthetic Inquisitor Slash entry; not a source-backed current loadout'
    }));
    scenarioBindings[world.scenarioId] = {
      ...identity,
      mode: '5v5',
      sideOrder: ['ally', 'enemy'],
      initialCycleEligibleActorIds: world.initialState.map(unit => String(unit.id)),
      positionField: 'position',
      offlineActorLoadoutManifests: manifests
    };
  }
  const legalActionsProvider = createR173LegalActionsProvider({
    runtimeApi: api,
    offlineProvider,
    scenarioBindings
  });
  const comparisonOptions = {
    legalActionsProvider,
    perspectiveSide: 'ally',
    opponentPolicy: (actions, context) => context?.actorId === continuationAttacker.id
      ? actions.find(action => String(action.targetId) === String(recipient.id)) || actions[0]
      : actions[0],
    opponentPolicyId: 'r267-synthetic-Judgment-Seal-continuation-target',
    opponentPolicyVersion: '1',
    opponentPolicyConfigHash: runner.hashJson({ actor: continuationAttacker.id, target: recipient.id }),
    legalActionProviderId: 'r550-r267-synthetic-Judgment-Seal-same-root',
    legalActionProviderConfigHash: runner.hashJson({ skillNames: ['Slash'], mode: '5v5' }),
    continuationPolicy: 'actor_observable_policy',
    informationMode: 'full_information_diagnostic',
    actorObservablePolicy: input => {
      const index = input.candidates.findIndex(candidate => candidate.target === 'opponent:1');
      return 'candidate:' + (index >= 0 ? index : 0);
    },
    actorObservablePolicyId: 'r267-synthetic-Judgment-Seal-observable-policy',
    actorObservablePolicyVersion: '1',
    actorObservablePolicyConfigHash: runner.hashJson({ target: 'opponent:1' }),
    searchPlies: 4,
    nodeBudget: 200,
    maxPlies: 6,
    maxCandidates: 64,
    maxTotalBranches: 128
  };

  const robustness = R267.runActorObservableCounterfactualRobustness({
    informationSetId: 'r267-judgment-seal-applier-death-world-transition',
    hiddenStateSet: built.hiddenStateSet,
    scenarios: built.scenarios,
    ...comparisonOptions
  });
  assert.equal(robustness.metadata.scenarioCount, 2);
  assert.equal(robustness.metadata.sameActorVisibleObservationAndActionViewsAcrossCompletions, true,
    'expiry hypotheses preserve the same visible effect and root candidate set');
  assert.equal(robustness.metadata.allScenariosSynthetic, true);
  assert.equal(robustness.metadata.hiddenStateSetCompleteClaim, 'incomplete');
  assert.equal(robustness.recommendation.status, 'withheld_synthetic_baseline');
  assert.equal(robustness.recommendation.candidateHandle, null);
  assert.equal(robustness.researchAssessment.probabilitiesAssigned, false);
  assert.equal(robustness.recommendation.liveSubmissionAuthorized, false);
  assert.ok(robustness.rankedActions.length > 0);

  const comparison = runner.runCounterfactualActionComparison({
    scenarios: built.scenarios,
    ...comparisonOptions
  });
  assert.equal(comparison.metadata.scenarioProvenance.length, 2);
  const baselineReceipt = comparison.metadata.scenarioProvenance.find(row =>
    row.scenarioId === baselineWorld.scenarioId);
  const expiryReceipt = comparison.metadata.scenarioProvenance.find(row =>
    row.scenarioId === expiryWorld.scenarioId);
  assert.equal(baselineReceipt.engineTransitions[0].transition,
    'preserve_applier_action_clock_after_death');
  assert.deepEqual(baselineReceipt.engineTransitions[0].applierIds, [applier.id]);
  assert.equal(expiryReceipt.engineTransitions[0].transition, 'expire_on_applier_death');
  assert.deepEqual(expiryReceipt.engineTransitions[0].applierIds, [applier.id]);
  assert.equal(expiryReceipt.engineTransitions[0].evidenceClass, 'simulator_assumption');
  assert.deepEqual(expiryReceipt.engineTransitions[0].evidenceRefs, evidenceRefs);
  const baselineTraces = comparison.traces.filter(trace =>
    trace.scenarioId === baselineWorld.scenarioId);
  const expiryTraces = comparison.traces.filter(trace =>
    trace.scenarioId === expiryWorld.scenarioId);
  assert.ok(baselineTraces.length > 0 && expiryTraces.length > 0);
  const baselineRetentionEvents = baselineTraces.flatMap(trace => trace.events.filter(event =>
    event.type === 'mechanic_hypothesis_transition'
      && event.mechanic === 'Judgment Seal'
      && event.transition === 'preserve_applier_action_clock_after_death'));
  assert.ok(baselineRetentionEvents.length > 0
    && baselineRetentionEvents.every(event => event.removedEffectCount === 0
      && event.applierId === applier.id
      && event.recipientIds.includes(recipient.id)
      && event.evidenceClass === 'simulator_assumption'
      && JSON.stringify(event.evidenceRefs) === JSON.stringify(evidenceRefs)),
  'the baseline explicitly retains the exact source-owned effect after its applier dies');
  const expiryEvents = expiryTraces.flatMap(trace => trace.events.filter(event =>
    event.type === 'mechanic_hypothesis_transition'
      && event.mechanic === 'Judgment Seal'
      && event.transition === 'expire_on_applier_death'));
  assert.ok(expiryEvents.length > 0,
    'the alternative emits a distinct transition event when the applier dies during play');
  assert.ok(expiryEvents.every(event => event.evidenceClass === 'simulator_assumption'
    && JSON.stringify(event.evidenceRefs) === JSON.stringify(evidenceRefs)
    && event.hypothesisGroupId === 'judgment-seal-applier-death-expiry'
    && event.hypothesisOptionId === 'expire-on-applier-death'
    && event.applierId === applier.id
    && event.removedEffectCount > 0
    && event.recipientIds.includes(recipient.id)
    && event.triggerEventId),
  'transition evidence remains attached to the exact death-triggering action and recipient');

  // The same transition rule must also execute inside deterministic minimax
  // continuations, while remaining separate from the outer realized branch trace.
  const searchComparisonOptions = { ...comparisonOptions, continuationPolicy: 'search_policy' };
  delete searchComparisonOptions.actorObservablePolicy;
  delete searchComparisonOptions.actorObservablePolicyId;
  delete searchComparisonOptions.actorObservablePolicyVersion;
  delete searchComparisonOptions.actorObservablePolicyConfigHash;
  const searchComparison = runner.runCounterfactualActionComparison({
    scenarios: built.scenarios,
    ...searchComparisonOptions
  });
  const baselineSearchAudit = searchComparison.traces
    .filter(trace => trace.scenarioId === baselineWorld.scenarioId)
    .flatMap(trace => trace.searchTransitionAudit || []);
  const expirySearchAudit = searchComparison.traces
    .filter(trace => trace.scenarioId === expiryWorld.scenarioId)
    .flatMap(trace => trace.searchTransitionAudit || []);
  assert.ok(baselineSearchAudit.some(event =>
    event.transition === 'preserve_applier_action_clock_after_death'
      && event.applierId === applier.id
      && event.removedEffectCount === 0),
  'search continuations preserve the source-clock baseline when the declared applier dies');
  assert.ok(expirySearchAudit.some(event =>
    event.transition === 'expire_on_applier_death'
      && event.evidenceClass === 'simulator_assumption'
      && event.applierId === applier.id
      && event.removedEffectCount > 0
      && event.recipientIds.includes(recipient.id)),
  'search continuations apply the declared death-expiry rule and expose a separate audit event');

  function applierDeathTrace(traces) {
    return traces.find(trace => trace.events.some(event =>
      event.type === 'attack_action'
        && String(event.actorId) === String(recipient.id)
        && String(event.targetId) === String(applier.id)
        && Number(event.targetHpAfter) <= 0));
  }
  const baselineDeathTrace = applierDeathTrace(baselineTraces);
  const expiryDeathTrace = applierDeathTrace(expiryTraces);
  assert.ok(baselineDeathTrace && expiryDeathTrace,
    'the paired continuations both defeat the same live Judgment Seal applier at the root');
  function recipientAttack(trace) {
    return trace.events.find(event => event.type === 'attack_action'
      && String(event.actorId) === String(continuationAttacker.id)
      && String(event.targetId) === String(recipient.id));
  }
  const baselineRecipientAttack = recipientAttack(baselineDeathTrace);
  const expiryRecipientAttack = recipientAttack(expiryDeathTrace);
  assert.ok(baselineRecipientAttack && expiryRecipientAttack,
    'the same follow-up actor must attack the same recipient in both worlds');
  function recipientAfter(event) {
    return event.stateAfterSnapshot.find(unit => String(unit.id) === String(recipient.id));
  }
  const baselineRecipientAfter = recipientAfter(baselineRecipientAttack);
  const expiryRecipientAfter = recipientAfter(expiryRecipientAttack);
  assert.ok(baselineRecipientAfter && expiryRecipientAfter);
  const baselineRetainedSeal = baselineRecipientAfter.effects.some(effect =>
    effect.source === 'Judgment Seal' && String(effect.applierId) === String(applier.id));
  const expiryRetainedSeal = expiryRecipientAfter.effects.some(effect =>
    effect.source === 'Judgment Seal' && String(effect.applierId) === String(applier.id));
  assert.equal(baselineRetainedSeal, true,
    'the maintained source-action-clock baseline retains the modifier while its dead applier never acts again');
  assert.equal(expiryRetainedSeal, false,
    'the hypothesis removes the exact modifier before the next scheduled actor acts');
  assert.ok(baselineRecipientAfter.hp < expiryRecipientAfter.hp,
    'the death-expiry alternative must change the recipient damage/health result versus the action-clock baseline');
  const baselineTriggerIndex = baselineDeathTrace.events.findIndex(event =>
    event.type === 'attack_action' && String(event.actorId) === String(recipient.id)
      && String(event.targetId) === String(applier.id));
  const expiryTriggerIndex = expiryDeathTrace.events.findIndex(event =>
    event.type === 'attack_action' && String(event.actorId) === String(recipient.id)
      && String(event.targetId) === String(applier.id));
  const expiryTransitionIndex = expiryDeathTrace.events.findIndex(event =>
    event.type === 'mechanic_hypothesis_transition');
  const expiryContinuationIndex = expiryDeathTrace.events.indexOf(expiryRecipientAttack);
  assert.ok(baselineTriggerIndex >= 0 && expiryTriggerIndex >= 0
    && expiryTriggerIndex < expiryTransitionIndex
    && expiryTransitionIndex < expiryContinuationIndex,
  'the hypothesis expiry event is ordered after the applier-death action and before the next actor continuation');
  // The merged R824 multi-policy consumer must execute the exact same
  // hypothesis-bearing scenarios through its maintained per-world R173 path.
  // This is deliberately a synthetic consumer contract, not source-world or
  // WPR qualification evidence.
  {
    const R824 = require('../src/strategy/opponent_policy_ensemble.js');
    const rootDecisionState = structuredClone(baselineWorld.initialState);
    // Match the R173 preflight boundary: verified candidate identity is taken
    // after native owner-start preparation, never from the raw pre-turn roster.
    const rootLifecycle = require('../src/core/native_turn_preparation.js')
      .createNativeTurnLifecycle();
    const preparedRoot = rootLifecycle.prepareActorTurn(rootDecisionState, String(rootActor.id), {
      eventPrefix: baselineWorld.scenarioId + ':counterfactual:root-preflight:schedule',
      visit: 0
    });
    assert.equal(preparedRoot.skip, false,
      'the declared common root actor must be actionable after the same owner-start preparation used by R173');
    const rootStateSha256 = runner.hashJson(rootDecisionState);
    const rootActionSet = legalActionsProvider(
      structuredClone(rootDecisionState),
      String(rootActor.id),
      {
        scenarioId: baselineWorld.scenarioId,
        phase: 'counterfactual_root_preflight',
        ply: 0,
        branchId: baselineWorld.scenarioId + ':counterfactual:root-preflight',
        decisionStateSha256: rootStateSha256
      }
    );
    assert.equal(rootActionSet.complete, true);
    const verifiedRootActions = rootActionSet.actions;
    assert.ok(verifiedRootActions.length >= 2,
      'R824 fixture needs the exact Slash target alternatives for the root actor');
    const candidateSetSha256 = runner.hashJson(verifiedRootActions);
    const applierCandidateIndex = verifiedRootActions.findIndex(action =>
      String(action.targetId) === String(applier.id));
    assert.ok(applierCandidateIndex >= 0,
      'the fixed R824 root candidate set must include the living Judgment Seal applier');
    assert.equal(verifiedRootActions.some(action =>
      Object.keys(action).some(key => key === 'actionId')), true,
    'the independently verified candidate set binds its preflight action IDs');

    const decisionPointIdentity = {
      schema: R824.DECISION_POINT_SCHEMA,
      actorId: String(rootActor.id),
      side: 'ally',
      decisionCursor: {
        turnNo: 1,
        actionIndex: 0,
        eventOrder: 0
      },
      rootStateSha256,
      candidateSetSha256,
      candidateCount: verifiedRootActions.length
    };
    const beliefProviderIdentity = {
      id: 'r267-r824-synthetic-hypothesis-world-provider',
      version: '1',
      configSha256: runner.hashJson({ fixture: 'R267 Judgment Seal', belief: 'scenario-only' }),
      sourceSha256: runner.hashJson({ source: 'synthetic R267 contract fixture' })
    };
    const legalActionProviderIdentity = {
      id: 'r267-r824-synthetic-slash-sibling-provider',
      version: '1',
      configSha256: runner.hashJson({ mode: '5v5', skillNames: ['Slash'] })
    };
    const selectorDescriptor = (id, target) => {
      const version = '1';
      const configSha256 = runner.hashJson({ id, target });
      return {
        id,
        version,
        configSha256,
        createPolicy() {
          return {
            id,
            version,
            configSha256,
            selectAction(input) {
              const index = input.candidates.findIndex(candidate => candidate.target === target);
              return 'candidate:' + (index >= 0 ? index : 0);
            }
          };
        }
      };
    };
    const r824Worlds = [
      {
        worldId: 'r267-judgment-seal-preserve-clock',
        scenario: baselineWorld,
        evidenceClass: 'simulator_assumption',
        evidenceRef: 'fixture://r267/r824/judgment-seal-preserve-clock',
        evidenceSha256: runner.hashJson({ hypothesis: 'preserve-applier-action-clock' })
      },
      {
        worldId: 'r267-judgment-seal-expire-on-death',
        scenario: expiryWorld,
        evidenceClass: 'simulator_assumption',
        evidenceRef: 'fixture://r267/r824/judgment-seal-expire-on-death',
        evidenceSha256: runner.hashJson({ hypothesis: 'expire-on-applier-death' })
      }
    ];
    const r824 = R824.runOpponentPolicyEnsemble({
      worlds: r824Worlds,
      opponentPolicies: [
        selectorDescriptor('r267-r824-opponent-target-recipient', 'opponent:2'),
        selectorDescriptor('r267-r824-opponent-target-root-actor', 'opponent:3')
      ],
      legalActionsProvider,
      verifiedRootLegalActions: verifiedRootActions,
      verifiedRootCandidateSetSha256: candidateSetSha256,
      legalActionProviderIdentity,
      beliefProviderIdentity,
      decisionPointIdentity,
      worldInventory: { complete: false },
      continuationPolicy: 'actor_observable_policy',
      actorObservableContinuationPolicy: selectorDescriptor(
        'r267-r824-controlled-continuation-target-applier', 'opponent:1'),
      perspectiveSide: 'ally',
      searchPlies: 4,
      nodeBudget: 200,
      horizonPlies: 6,
      maxCandidates: 64,
      maxCells: 4,
      // The R824 page budget is aggregate across all four indivisible cells.
      // Give each fixed root candidate one branch slot per world/policy cell;
      // the independent nodeBudget above still bounds search expansions.
      maxTotalBranches: 10000
    });

    assert.equal(r824.evaluation.coverage.expectedCellCount, 4);
    assert.equal(r824.evaluation.coverage.completedCellCount, 4,
      'R824 omitted one or more Judgment Seal world-policy cells: '
        + JSON.stringify({
          coverage: r824.evaluation.coverage,
          cells: r824.diagnostics.cells
        }));
    assert.equal(r824.evaluation.coverage.gridComplete, true,
      'the exact two-world × two-policy R824 grid must complete all root candidates');
    assert.equal(r824.evaluation.worldCells.length, 4);
    const provenance = r824.diagnostics.worldProvenance;
    const baselineProvenance = provenance.find(row =>
      row.worldId === 'r267-judgment-seal-preserve-clock');
    const expiryProvenance = provenance.find(row =>
      row.worldId === 'r267-judgment-seal-expire-on-death');
    assert.ok(baselineProvenance && expiryProvenance);
    assert.equal(baselineProvenance.worldStateSha256, expiryProvenance.worldStateSha256,
      'R824 must preserve same-starting-state identity rather than counting rule labels as different state worlds');
    assert.notEqual(baselineProvenance.scenarioSha256, expiryProvenance.scenarioSha256,
      'R824 must bind each alternative Engine transition into the scenario materialization digest');

    for (const policyId of [
      'r267-r824-opponent-target-recipient',
      'r267-r824-opponent-target-root-actor'
    ]) {
      const baselineCell = r824.evaluation.worldCells.find(cell =>
        cell.worldId === 'r267-judgment-seal-preserve-clock'
          && cell.opponentPolicyIdentity.id === policyId);
      const expiryCell = r824.evaluation.worldCells.find(cell =>
        cell.worldId === 'r267-judgment-seal-expire-on-death'
          && cell.opponentPolicyIdentity.id === policyId);
      assert.ok(baselineCell && expiryCell,
        'R824 must materialize both hypothesis worlds for each independently identified opponent policy');
      assert.equal(baselineCell.worldStateSha256, expiryCell.worldStateSha256);
      assert.equal(baselineCell.candidateOutcomes.length, verifiedRootActions.length);
      assert.equal(expiryCell.candidateOutcomes.length, verifiedRootActions.length);
      const baselineOutcome = baselineCell.candidateOutcomes[applierCandidateIndex];
      const expiryOutcome = expiryCell.candidateOutcomes[applierCandidateIndex];
      assert.equal(baselineOutcome.complete, true);
      assert.equal(expiryOutcome.complete, true);
      assert.notEqual(baselineOutcome.trajectorySha256, expiryOutcome.trajectorySha256,
        'R824 must consume the distinct transition event path, not collapse both scenarios to the same rollout');
      assert.notEqual(baselineOutcome.finalStateSha256, expiryOutcome.finalStateSha256,
        'the per-world terminal state must reflect retained versus expired Judgment Seal state');
    }
    console.log('R824 Judgment Seal integration passed: same semantic start state, distinct scenario provenance, complete two-policy grid, and different per-world terminal trajectories; synthetic and unqualified');
  }

  console.log('R267 Judgment Seal applier-death Engine alternative passed: same-start worlds, source-clock baseline, typed simulator-only death transition, changed continuation damage; incomplete, synthetic and probability-free');
}

// Heal remains source-unresolved when the current-viewer GET response supplies no
// same-decision pre-Poison multiplier/provenance or typed recipient Poison state.
// Keep those fields missing in the baseline, then evaluate explicit synthetic
// completions through the maintained native Engine transition. These values are
// not evidence of a live formula or current action eligibility.
{
  const api = require('../dist/veyra-headless-runtime-r508.cjs');
  const { createNativeActionTransition } = global.__require('src/core/native_transition.js');
  const { RandomStream } = global.__require('src/core/random_triggers.js');
  const transition = createNativeActionTransition({
    publicEventProjector: ({ result }) => [{ heal: structuredClone(result.heal) }]
  });

  function makeHealFixtureUnit(id, className, hp, tokens) {
    const unit = api.effects.makeCombatant({
      id,
      side: 'ally',
      class: className,
      position: id === 'r267-heal-cleric' ? 1 : 2,
      hp,
      maxHP: 1000,
      shield: 0,
      tokens,
      tokensMax: 40,
      advancedResourceName: 'Grace',
      resource: 100,
      resourceMax: 100,
      armorPenBuff: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0,
      attackCore: 100,
      attackEquipment: 0,
      petAttackContribution: 0,
      defenseCore: 5,
      defenseEquipment: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0
    });
    unit.tokensMax = 40;
    unit.miracleThreadHealCut = 0;
    return unit;
  }

  const actor = makeHealFixtureUnit('r267-heal-cleric', 'Cleric', 1000, 40);
  const target = makeHealFixtureUnit('r267-heal-recipient', 'Paladin', 500, 0);
  // The accepted GET evidence does not type-map these recipient status fields.
  // Delete the fixture defaults so missing remains missing in the baseline.
  delete target.poisonTurns;
  delete target.poisoned;
  assert.equal(Object.hasOwn(target, 'poisonTurns'), false);
  assert.equal(Object.hasOwn(target, 'poisoned'), false);
  assert.equal(target.miracleThreadHealCut, 0,
    'Miracle Thread is an explicit synthetic zero held constant to isolate the earlier stages');

  const baselineScenario = {
    scenarioId: 'r267-heal-pre-poison-multiplier',
    sourceMatchId: 'r267-synthetic-heal-context',
    sourceMatchStartedAtMs: 100,
    sourceMatchFinalAtMs: 200,
    scenarioStartedAtMs: 110,
    randomSeed: 267040,
    initialActorId: actor.id,
    initiativeOrder: [actor.id, target.id],
    syntheticOnly: true,
    initialState: [actor, target]
  };
  const multiplierField = 'r267HypothesisPrePoisonHealMultiplier';
  const hypotheses = buildHypothesisCompletionSetR267({
    hypothesisSetId: 'r267-heal-pre-poison-multiplier-and-poison-state',
    baselineScenario,
    hypothesisGroups: [
      {
        id: 'pre-poison-composite-multiplier',
        rationale: 'The accepted current-viewer GET receipt retains skill descriptor/effect shapes but no same-decision pre-Poison Heal multiplier or provenance. The maintained Engine describes a complete pre-Poison composite multiplier and gives 1.30x and 1.5625x only as illustrative values; neither value is promoted to an observed or universal rule.',
        evidenceRefs: [
          'docs/evidence/current-client/manual-devtools-2026-12-08.json',
          'src/core/native_transition.js',
          'src/core/effects.js',
          'PLAN.md'
        ],
        options: [
          {
            id: 'multiplier-remains-unobserved',
            assumption: 'Keep the pre-Poison composite multiplier absent; the Engine must reject Heal rather than assume 1.0.',
            evidenceClass: 'observed_context',
            patches: []
          },
          {
            id: 'illustrative-composite-1-30',
            assumption: 'Synthetic sensitivity value 1.30, matching one illustrative Engine example only; not a live observation or universal class factor.',
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            patches: [{
              unitId: target.id,
              path: [multiplierField],
              op: 'set',
              value: 1.30
            }]
          },
          {
            id: 'illustrative-composite-1-5625',
            assumption: 'Synthetic sensitivity value 1.5625, matching another illustrative Engine example only; not a live observation or universal class factor.',
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            patches: [{
              unitId: target.id,
              path: [multiplierField],
              op: 'set',
              value: 1.5625
            }]
          }
        ]
      },
      {
        id: 'recipient-poison-state',
        rationale: 'The accepted GET receipt does not expose a typed recipient Poison ledger. Aggregate poison_healing_reduction_active co-occurrence lacks a proven actor/recipient mapping; the Engine applies its separate Poison reduction after the pre-Poison Heal multiplier.',
        evidenceRefs: [
          'docs/evidence/current-client/manual-devtools-2026-12-08.json',
          'src/core/effects.js',
          'src/core/native_transition.js',
          'PLAN.md'
        ],
        options: [
          {
            id: 'recipient-poison-remains-unobserved',
            assumption: 'Keep recipient Poison state absent; a multiplier hypothesis alone does not complete the Heal input.',
            evidenceClass: 'observed_context',
            patches: []
          },
          {
            id: 'recipient-explicitly-unpoisoned',
            assumption: 'Synthetic comparison where the target has an explicit zero Poison-turn counter.',
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            patches: [{
              unitId: target.id,
              path: ['poisonTurns'],
              op: 'set',
              value: 0
            }]
          },
          {
            id: 'recipient-explicitly-poisoned',
            assumption: 'Synthetic comparison where the target has one active Poison turn.',
            evidenceClass: 'simulator_assumption',
            confidenceBand: 'unrated',
            patches: [{
              unitId: target.id,
              path: ['poisonTurns'],
              op: 'set',
              value: 1
            }]
          }
        ]
      }
    ]
  });

  assert.equal(hypotheses.coverage.theoreticalScenarioCount, 9);
  assert.equal(hypotheses.coverage.generatedScenarioCount, 9);
  assert.equal(hypotheses.coverage.complete, false,
    'the authored alternatives are a bounded hypothesis set, not proof of exhaustiveness');
  assert.equal(hypotheses.hiddenStateSet.complete, false);
  assert.equal(hypotheses.coverage.probabilitiesAssigned, false);
  assert.equal(hypotheses.scenarios.every(world => world.hypothesisOnly === true
    && world.syntheticOnly === true), true);
  assert.equal(Object.hasOwn(target, multiplierField), false,
    'hypothesis patches must not mutate the observed baseline');
  assert.equal(Object.hasOwn(target, 'poisonTurns'), false);
  assert.equal(Object.hasOwn(target, 'poisoned'), false);

  function runHeal(world) {
    const worldActor = world.initialState.find(unit => unit.id === actor.id);
    const worldTarget = world.initialState.find(unit => unit.id === target.id);
    const hasMultiplier = Object.hasOwn(worldTarget, multiplierField);
    const action = {
      actionId: 'r267-heal:' + world.scenarioId,
      actorId: worldActor.id,
      targetId: worldTarget.id,
      targetIds: [],
      skill: { name: 'Heal', kind: 'heal', cost: 5, ultimate: false },
      tokenTransition: {
        cost: 5,
        gain: 0,
        max: 40,
        costPhase: 'before_action',
        gainPhase: 'after_action',
        gainOnlyIfActorAlive: false
      },
      resourceTransition: null,
      resourceTransitionDeclared: true,
      turnBonus: 1,
      turnBonusDeclared: true,
      healMultiplier: hasMultiplier ? worldTarget[multiplierField] : undefined,
      healMultiplierComplete: hasMultiplier,
      healMultiplierStage: 'pre_poison'
    };
    return transition(world.initialState, action, {
      rng: new RandomStream(267040),
      eventKey: world.scenarioId
    });
  }

  const completed = [];
  const rejected = [];
  for (const world of hypotheses.scenarios) {
    const worldTarget = world.initialState.find(unit => unit.id === target.id);
    const hasMultiplier = Object.hasOwn(worldTarget, multiplierField);
    const hasPoisonState = Object.hasOwn(worldTarget, 'poisonTurns')
      || Object.hasOwn(worldTarget, 'poisoned');

    if (!hasMultiplier) {
      let error;
      try {
        runHeal(world);
      } catch (caught) {
        error = caught;
      }
      assert.ok(error, 'a missing pre-Poison multiplier must reject the Heal transition');
      assert.equal(error.code, 'STRATEGY_HEAL_MULTIPLIER_INCOMPLETE');
      rejected.push({ scenarioId: world.scenarioId, code: error.code });
      continue;
    }
    if (!hasPoisonState) {
      let error;
      try {
        runHeal(world);
      } catch (caught) {
        error = caught;
      }
      assert.ok(error, 'a missing recipient Poison ledger must reject the Heal transition');
      assert.equal(error.code, 'STRATEGY_HEAL_STATUS_STATE_INCOMPLETE');
      rejected.push({ scenarioId: world.scenarioId, code: error.code });
      continue;
    }

    const result = runHeal(world);
    assert.deepEqual(result.uncertainty, []);
    assert.equal(result.events.length, 1);
    const heal = result.events[0].heal;
    assert.ok(heal);
    assert.equal(heal.rawHeal, 50, 'the captured base remains 5% of target max HP');
    assert.equal(heal.healMultiplier, worldTarget[multiplierField]);
    assert.equal(heal.healMultiplierStage, 'pre_poison');
    assert.equal(heal.miracleThreadReduced, false,
      'the separate Miracle Thread stage remains explicitly zero in this fixture');
    assert.equal(heal.appliedInput, heal.afterPoison);
    assert.equal(result.afterState.find(unit => unit.id === target.id).hp, 500 + heal.appliedInput);
    assert.equal(result.afterState.find(unit => unit.id === actor.id).tokens, 35);
    completed.push({
      multiplier: heal.healMultiplier,
      poisonTurns: worldTarget.poisonTurns,
      rawHeal: heal.rawHeal,
      amplifiedHeal: heal.amplifiedHeal,
      afterPoison: heal.afterPoison,
      appliedHeal: heal.appliedInput
    });
  }

  assert.equal(rejected.length, 5,
    'all combinations with an unknown multiplier or unknown recipient Poison state remain unscored');
  assert.equal(completed.length, 4);
  const values = new Map(completed.map(row =>
    [String(row.multiplier) + ':' + String(row.poisonTurns), row]));
  assert.equal(values.get('1.3:0')?.amplifiedHeal, 65);
  assert.equal(values.get('1.3:0')?.afterPoison, 65);
  assert.equal(values.get('1.3:1')?.amplifiedHeal, 65);
  assert.equal(values.get('1.3:1')?.afterPoison, 33,
    'the 50% Poison reduction is rounded after the composite multiplier');
  assert.equal(values.get('1.5625:0')?.amplifiedHeal, 78);
  assert.equal(values.get('1.5625:0')?.afterPoison, 78);
  assert.equal(values.get('1.5625:1')?.amplifiedHeal, 78);
  assert.equal(values.get('1.5625:1')?.afterPoison, 39);
  assert.equal(Math.min(...completed.map(row => row.appliedHeal)), 33);
  assert.equal(Math.max(...completed.map(row => row.appliedHeal)), 78);

  console.log('R267 Heal sensitivity passed: 9 bounded cloned worlds; 4 fully specified Engine transitions yield 33–78 applied HP, 5 incomplete worlds remain fail-closed; multiplier → Poison ordering preserved, Miracle Thread fixed at synthetic zero; no probabilities or qualification.');
}


// The live baseline uses the frozen R455 candidate value model, whose
// actor/candidate-only features intentionally do not encode opponent Poison.
// Hypothesis worlds therefore use a separate deterministic Engine scorer:
// Venom Rend's maintained poisoned-target rider changes the actual ranking
// against Slash without mixing incompatible model/heuristic score scales.
{
  const makeAttackUnit = ({ id, side, className, attackCore = 0, poisonTurns = 0 }) =>
    effects.makeCombatant({
      id,
      side,
      maxHP: 1000,
      hp: 1000,
      shield: 0,
      resource: 50,
      resourceMax: 100,
      class: className,
      advancedResourceName: className === 'Assassin' ? 'Focus' : 'Oath',
      attackCore,
      attackEquipment: 0,
      petAttackContribution: 0,
      defenseCore: 0,
      defenseEquipment: 0,
      petDefenseContribution: 0,
      petDefenseRaw: 0,
      tokens: 100,
      tokensMax: 100,
      chaosMarks: 0,
      critChance: 0,
      critMultiplier: 1,
      retaliationCritChance: 0,
      retaliationCritMultiplier: 1,
      evadeChance: 0,
      backStabPenetration: 0,
      poisonTurns
    });
  const actorId = 'assassin-1';
  const targetId = 'paladin-1';
  const legalActions = [
    { actionId: 'venom-rend', actorId, skill: { name: 'Venom Rend' }, kind: 'atk', targetId },
    { actionId: 'slash', actorId, skill: { name: 'Slash' }, kind: 'atk', targetId }
  ];
  const rosterForPoison = turns => [
    makeAttackUnit({ id: actorId, side: 'ally', className: 'Assassin', attackCore: 50 }),
    makeAttackUnit({ id: targetId, side: 'enemy', className: 'Paladin', poisonTurns: turns })
  ];
  const baselineState = rosterForPoison(0);
  const poisonedState = rosterForPoison(1);
  const baselineInput = {
    state: { combatants: baselineState },
    actorId,
    legalActions,
    luckSamples: 0
  };
  const poisonedInput = {
    ...baselineInput,
    state: { combatants: poisonedState }
  };

  const learnedBaseline = policyRuntime.chooseStrategicMove(baselineInput);
  const learnedPoisoned = policyRuntime.chooseStrategicMove(poisonedInput);
  const scoresByAction = result => Object.fromEntries(result.rankedActions.map(row => [
    row.action.actionId, row.decisionScore
  ]));
  assert.deepEqual(scoresByAction(learnedPoisoned), scoresByAction(learnedBaseline),
    'R455 action features do not include target Poison state, so its learned scores remain invariant across these worlds');

  const mechanicsBaseline = policyRuntime.chooseMechanicsMove(baselineInput);
  const mechanicsPoisoned = policyRuntime.chooseMechanicsMove(poisonedInput);
  assert.equal(mechanicsBaseline.evaluatorQualification, 'heuristic_reference_only_not_win_probability');
  assert.equal(mechanicsBaseline.rankedActions[0].action.actionId, 'slash',
    'unpoisoned Venom Rend uses its 3% max-HP rider and loses to the ordinary 50 attack-core Slash');
  assert.equal(mechanicsPoisoned.rankedActions[0].action.actionId, 'venom-rend',
    'the Engine 6% poisoned-target Venom Rend rider changes the actual candidate ordering');
  assert.equal(mechanicsPoisoned.rankedActions[0].decisionBasis, 'deterministic_state_utility',
    'the hypothesis scorer uses the maintained deterministic Engine reference utility, not an unqualified R455/model blend');
  assert.equal(mechanicsPoisoned.rankedActions.every(row => legalActions.includes(row.action)), true,
    'the mechanics chooser restores the exact original verified candidate objects after normalization');
  assert.equal(legalActions.includes(mechanicsPoisoned.chosenAction), true,
    'the mechanics chooser selected action is the original caller-supplied candidate reference');

  const configured = policyRuntime.withPolicySelector({});
  assert.equal(configured.chooseMove, policyRuntime.chooseStrategicMove,
    'the ordinary live baseline still uses the frozen R455 policy');
  assert.equal(configured.hypothesisChooseMove, policyRuntime.chooseMechanicsMove,
    'hypothesis worlds use the separate Engine-mechanics scorer');
  assert.equal(configured.hypothesisScoreBasis, 'deterministic_engine_state_utility_reference');
  const liveBaselineState = structuredClone(baselineState);
  delete liveBaselineState.find(unit => unit.id === targetId).poisonTurns;
  const liveSet = LiveHypothesisDecision.buildLiveHypothesisSet({
    matchId: 7001,
    turnNo: 4,
    actorId,
    baselineState: liveBaselineState,
    sourceCursor: {
      sinceLogId: 40,
      lastLogId: 41,
      status: 'contiguous_response_batch_only'
    },
    hypothesisGroups: [{
      id: 'poison-target-current-clock',
      rationale: 'The target Poison clock is varied without changing the live candidate set.',
      evidenceRefs: ['live-response:7001:log:41'],
      options: [
        {
          id: 'source-baseline',
          assumption: 'Preserve the explicit current baseline Poison counter.',
          evidenceClass: 'observed_context',
          patches: []
        },
        {
          id: 'expired',
          assumption: 'Simulator alternative: the Poison clock has expired.',
          evidenceClass: 'simulator_assumption',
          patches: [{ unitId: targetId, path: ['poisonTurns'], op: 'set', value: 0 }]
        },
        {
          id: 'active',
          assumption: 'Simulator alternative: one Poison owner turn remains.',
          evidenceClass: 'simulator_assumption',
          patches: [{ unitId: targetId, path: ['poisonTurns'], op: 'set', value: 1 }]
        }
      ]
    }]
  });
  const worldOrders = [];
  const liveRanking = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: liveSet,
    actorId,
    legalActions,
    scoreScenario: ({ initialState, legalActions: worldActions }) => {
      const scored = policyRuntime.chooseMechanicsMove({
        state: { combatants: initialState },
        actorId,
        legalActions: worldActions,
        luckSamples: 0
      });
      worldOrders.push(scored.rankedActions[0].action.actionId);
      assert.equal(scored.rankedActions.every(row => worldActions.includes(row.action)), true,
        'the live ranker receives the exact verified candidate references, not normalized Engine copies');
      assert.equal(worldActions.includes(scored.chosenAction), true,
        'the per-world policy choice remains a member of the unchanged legal candidate array');
      return scored;
    }
  });
  assert.deepEqual(worldOrders, ['slash', 'slash', 'venom-rend'],
    'the actual deterministic Engine chooser must run for each whole world and change its candidate order under Poison');
  assert.equal(liveRanking.worldCount, 3);
  assert.equal(liveRanking.candidateSetUnchangedAcrossWorlds, true);
  assert.equal(liveRanking.probabilitiesAssigned, false);
  assert.equal(liveRanking.liveSubmissionAuthorized, false);
  assert.equal(liveRanking.recommendation.status,
    'conditional_live_candidate_in_incomplete_hypothesis_set');
  // A mechanics alternative can create an additional supported action in one
  // world without mutating the caller-verified current action set. The union
  // reports its presence and score range, but does not claim absence means
  // server illegality or allow a derived-only action to become the live choice.
  const worldSpecificOrders = [];
  const rootVerifiedActions = [legalActions[1]];
  const providerIdentity = {
    schema: 'veyra.live_mechanics_world_candidate_provider_identity.r267.v1',
    id: 'r267-test-engine-world-candidate-provider',
    version: '1.0.0',
    configSha256: 'f'.repeat(64)
  };
  const worldSpecific = policyRuntime.chooseMechanicsMoveAcrossHypotheses({
    hypothesisSet: liveSet,
    state: { combatants: baselineState },
    actorId,
    legalActions: rootVerifiedActions,
    luckSamples: 0,
    worldLegalActionsProvider: ({ initialState, actorId: worldActorId, scenario }) => {
      assert.equal(worldActorId, actorId);
      assert.deepEqual(initialState.map(unit => unit.id).sort(), ['assassin-1', 'paladin-1']);
      const activePoisonWorld = scenario.hypothesisTrace.some(row => row.optionId === 'active');
      const actions = activePoisonWorld
        ? [legalActions[1], legalActions[0]]
        : [legalActions[1]];
      return {
        schema: 'veyra.live_mechanics_world_candidate_set.r267.v1',
        candidateDomain: 'maintained_engine_supported_subset',
        complete: true,
        evidence: 'Synthetic contract fixture: complete enumeration of the declared supported candidate subset only.',
        evidenceClass: activePoisonWorld ? 'simulator_assumption' : 'observed_context',
        evidenceRefs: ['fixture://r267/world-specific-candidate-set'],
        providerIdentity,
        coverage: {
          completenessScope: 'maintained_engine_supported_subset',
          enumerationStatus: 'complete',
          unresolvedMechanics: []
        },
        actions
      };
    }
  });
  worldSpecificOrders.push(...worldSpecific.worldCandidateSets.map(row => row.candidateCount));
  assert.deepEqual(worldSpecificOrders, [1, 1, 2],
    'the maintained Engine consumer must enumerate one candidate in two worlds and an additional candidate in the active-Poison world');
  assert.equal(worldSpecific.rootCandidateSetUnchanged, true);
  assert.equal(worldSpecific.candidateSetUnchangedAcrossWorlds, false);
  assert.equal(worldSpecific.rootCandidateCount, 1);
  assert.equal(worldSpecific.candidateUnionCount, 2);
  assert.equal(worldSpecific.worldCandidateSetsComplete, true);
  assert.equal(worldSpecific.probabilitiesAssigned, false);
  assert.equal(worldSpecific.liveSubmissionAuthorized, false);
  assert.equal(worldSpecific.sourceDecisionBinding.actorId, actorId);
  assert.equal(worldSpecific.sourceDecisionBinding.rootCandidateCount, 1);
  assert.match(worldSpecific.sourceDecisionBinding.rootStateSha256, /^[a-f0-9]{64}$/);
  assert.match(worldSpecific.sourceDecisionBinding.rootCandidateSetSha256, /^[a-f0-9]{64}$/);
  const derivedVenom = worldSpecific.rankedCandidates.find(row => row.action.skill === 'Venom Rend');
  const sourceSlash = worldSpecific.rankedCandidates.find(row => row.action.skill === 'Slash');
  assert.ok(derivedVenom);
  assert.equal(derivedVenom.rootVerified, false,
    'a world-derived candidate cannot be promoted into the caller-verified root set');
  assert.equal(derivedVenom.presentWorldCount, 1);
  assert.equal(derivedVenom.scoredWorldCount, 1);
  assert.equal(derivedVenom.worstCaseScore, null,
    'a score from only one of three worlds is not a global worst case');
  assert.deepEqual(
    derivedVenom.presenceByWorld.map(row => row.availabilityStatus),
    [
      'not_returned_in_supported_engine_subset',
      'not_returned_in_supported_engine_subset',
      'present_in_maintained_engine_supported_subset'
    ]
  );
  assert.ok(sourceSlash.rootVerified);
  assert.equal(sourceSlash.robustlyAvailableAndScoredInEveryWorld, true);
  assert.equal(worldSpecific.recommendation.candidateHandle, 'candidate:0',
    'only the robust union leader that is already in the root verified action set can be conditionally recommended');
  assert.equal(worldSpecific.recommendation.liveSubmissionAuthorized, false);

  // Incomplete per-world candidate enumeration converts absence into unknown
  // and suppresses any robust recommendation, even when a known subset scores.
  const incompleteWorldSpecific = policyRuntime.chooseMechanicsMoveAcrossHypotheses({
    hypothesisSet: liveSet,
    state: { combatants: baselineState },
    actorId,
    legalActions: rootVerifiedActions,
    luckSamples: 0,
    worldLegalActionsProvider: ({ scenario }) => {
      const incomplete = scenario.hypothesisTrace.some(row => row.optionId === 'expired');
      return {
        schema: 'veyra.live_mechanics_world_candidate_set.r267.v1',
        candidateDomain: 'maintained_engine_supported_subset',
        complete: !incomplete,
        evidence: 'Synthetic contract fixture with one deliberately incomplete world enumeration.',
        evidenceClass: 'simulator_assumption',
        evidenceRefs: ['fixture://r267/incomplete-world-candidate-set'],
        providerIdentity,
        coverage: {
          completenessScope: 'maintained_engine_supported_subset',
          enumerationStatus: incomplete ? 'incomplete' : 'complete',
          unresolvedMechanics: incomplete ? ['candidate-enumeration-tail'] : []
        },
        actions: [legalActions[1]]
      };
    }
  });
  assert.equal(incompleteWorldSpecific.worldCandidateSetsComplete, false);
  assert.equal(incompleteWorldSpecific.recommendation.status,
    'withheld_incomplete_world_candidate_enumeration');
  assert.equal(incompleteWorldSpecific.recommendation.candidateHandle, null);
  assert.equal(incompleteWorldSpecific.rankedCandidates[0].worstCaseScore, null);
  assert.equal(incompleteWorldSpecific.liveSubmissionAuthorized, false);

  assert.throws(() => LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: liveSet,
    actorId,
    legalActions: rootVerifiedActions,
    scoreScenario: ({ legalActions: worldActions }) => policyRuntime.chooseMechanicsMove({
      state: { combatants: baselineState }, actorId, legalActions: worldActions, luckSamples: 0
    }),
    worldLegalActionsProvider: ({ initialState, actorId: worldActorId }) => ({
      schema: 'veyra.live_mechanics_world_candidate_set.r267.v1',
      candidateDomain: 'maintained_engine_supported_subset',
      complete: true,
      evidence: 'Wrong-actor negative control.',
      evidenceClass: 'simulator_assumption',
      evidenceRefs: ['fixture://r267/wrong-actor'],
      providerIdentity,
      coverage: { completenessScope: 'maintained_engine_supported_subset',
        enumerationStatus: 'complete', unresolvedMechanics: [] },
      actions: [{ ...legalActions[1], actorId: 'different-actor' }]
    })
  }), error => error.code === 'LIVE_HYPOTHESIS_WORLD_CANDIDATE_ACTOR_MISMATCH',
  'the per-world enumerator must not substitute another actor or account');
  assert.equal(liveSet.scenarios[0].initialState.find(unit => unit.id === actorId).hp,
    baselineState.find(unit => unit.id === actorId).hp,
    'world candidate enumeration must not mutate the source hypothesis set or root state');
}



// Plan 07: every mechanics world may derive its own Native candidate set.
// Keep the union and per-world availability visible; a candidate absent from a
// world is not scoreable there and cannot become a robust recommendation.
{
  const actorId = 'paladin-1';
  const makeRoster = () => structuredClone(baseline.initialState);
  const worldSet = {
    schema: 'veyra.live_mechanics_hypothesis_set.v1',
    hypothesisSetId: 'per-world-candidate-union',
    hiddenStateSet: {
      schema: 'veyra.research.hidden_state_completion_set.r267.v1',
      setId: 'per-world-candidate-union',
      complete: false,
      probabilitiesAssigned: false,
      evidenceRefs: ['fixture://per-world-candidate-union']
    },
    coverage: {
      generatedScenarioCount: 2,
      theoreticalScenarioCount: 2,
      truncated: false,
      optionCoverageComplete: true,
      mechanicCoverageComplete: true,
      probabilitiesAssigned: false,
      unmodeledMechanics: []
    },
    scenarios: [
      {
        scenarioId: 'world-a',
        initialState: makeRoster(),
        hypothesisTrace: [{ groupId: 'candidate-rule', optionId: 'world-a', assumption: 'candidate B is available', evidenceClass: 'simulator_assumption' }]
      },
      {
        scenarioId: 'world-b',
        initialState: makeRoster(),
        hypothesisTrace: [{ groupId: 'candidate-rule', optionId: 'world-b', assumption: 'candidate C is available instead of B', evidenceClass: 'simulator_assumption' }]
      }
    ]
  };
  const candidateA = { actorId, skill: { name: 'Slash', cost: 1 }, targetId: 'enemy-1', actionId: 'world-a-slash' };
  const candidateB = { actorId, skill: { name: 'Venom Rend', cost: 2 }, targetId: 'enemy-1', actionId: 'world-a-venom' };
  const candidateC = { actorId, skill: { name: 'Poison Bloom', cost: 2 }, targetId: 'enemy-2', actionId: 'world-b-poison' };
  const scoredCandidateWorlds = [];
  const union = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: worldSet,
    actorId,
    legalActions: [candidateA, candidateB],
    candidateSetProvider({ worldIndex }) {
      return {
        legalActions: worldIndex === 0
          ? [candidateA, candidateB]
          : [candidateA, candidateC],
        complete: true
      };
    },
    scoreScenario({ legalActions, worldIndex }) {
      scoredCandidateWorlds.push(legalActions.map(LiveHypothesisDecision.candidateExecutionIdentity));
      const scores = worldIndex === 0
        ? new Map([[LiveHypothesisDecision.candidateExecutionIdentity(candidateA), 10],
          [LiveHypothesisDecision.candidateExecutionIdentity(candidateB), 8]])
        : new Map([[LiveHypothesisDecision.candidateExecutionIdentity(candidateA), 7],
          [LiveHypothesisDecision.candidateExecutionIdentity(candidateC), 6]]);
      return {
        rankedActions: legalActions.map(action => ({
          action,
          decisionScore: scores.get(LiveHypothesisDecision.candidateExecutionIdentity(action))
        }))
      };
    }
  });
  assert.equal(union.candidateSetSource, 'source_bound_native_provider_per_mechanics_world');
  assert.equal(union.candidateSetUnchangedAcrossWorlds, false);
  assert.equal(union.candidateSetCoverage.complete, true);
  assert.equal(union.candidateSetCoverage.variesAcrossWorlds, true);
  assert.equal(scoredCandidateWorlds.length, 2);
  assert.deepEqual(scoredCandidateWorlds[0], [
    LiveHypothesisDecision.candidateExecutionIdentity(candidateA),
    LiveHypothesisDecision.candidateExecutionIdentity(candidateB)
  ]);
  assert.deepEqual(scoredCandidateWorlds[1], [
    LiveHypothesisDecision.candidateExecutionIdentity(candidateA),
    LiveHypothesisDecision.candidateExecutionIdentity(candidateC)
  ]);
  assert.equal(union.rankedCandidates.length, 3,
    'the union contains candidates contributed by either mechanics world');
  const candidateARow = union.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesisDecision.candidateExecutionIdentity(candidateA));
  const candidateBRow = union.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesisDecision.candidateExecutionIdentity(candidateB));
  const candidateCRow = union.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesisDecision.candidateExecutionIdentity(candidateC));
  assert.equal(candidateARow.status, 'ranked');
  assert.equal(candidateARow.availability.presentWorldCount, 2);
  assert.equal(candidateARow.worstCaseScore, 7);
  assert.equal(candidateBRow.status, 'conditionally_available_or_unscored');
  assert.deepEqual(candidateBRow.availability.absentWorldIndexes, [1]);
  assert.equal(candidateBRow.worstCaseScore, null);
  assert.equal(candidateCRow.status, 'conditionally_available_or_unscored');
  assert.deepEqual(candidateCRow.availability.absentWorldIndexes, [0]);
  assert.equal(candidateCRow.worstCaseScore, null);
  assert.equal(union.recommendation.candidateHandle, 'candidate:0',
    'the unique common candidate is robustly best even though alternative candidates differ by world');
  assert.equal(union.recommendation.liveSubmissionAuthorized, false);
  assert.equal(union.probabilitiesAssigned, false);

  const incompleteUnion = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: worldSet,
    actorId,
    legalActions: [candidateA, candidateB],
    candidateSetProvider({ worldIndex }) {
      return {
        legalActions: worldIndex === 0 ? [candidateA, candidateB] : [candidateA, candidateC],
        complete: worldIndex === 0
      };
    },
    scoreScenario({ legalActions, worldIndex }) {
      const scores = worldIndex === 0 ? [10, 8] : [7, 6];
      return { rankedActions: legalActions.map((action, index) => ({
        action, decisionScore: scores[index]
      })) };
    }
  });
  assert.equal(incompleteUnion.candidateSetCoverage.complete, false);
  assert.equal(incompleteUnion.recommendation.status, 'withheld_incomplete_world_candidate_coverage');
  assert.equal(incompleteUnion.recommendation.candidateHandle, null,
    'an incomplete per-world enumeration must never produce a robust choice');

  const noCommonCandidateUnion = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: worldSet,
    actorId,
    legalActions: [candidateB],
    candidateSetProvider({ worldIndex }) {
      return { legalActions: worldIndex === 0 ? [candidateB] : [candidateC], complete: true };
    },
    scoreScenario({ legalActions, worldIndex }) {
      return { rankedActions: legalActions.map(action => ({
        action, decisionScore: worldIndex === 0 ? 10 : 9
      })) };
    }
  });
  assert.equal(noCommonCandidateUnion.recommendation.status, 'withheld_world_specific_candidate_availability');
  assert.equal(noCommonCandidateUnion.recommendation.candidateHandle, null,
    'no candidate may be selected when the union has no candidate present in every plausible world');
}


// Per-world Native receipts keep actionable eligibility and excluded-target
// reasons attached to the candidate union rather than reducing absence to false.
{
  const actorId = 'paladin-1';
  const actions = [
    { actorId, actionId: 'slash', skill: { name: 'Slash' }, targetId: 'enemy-1' },
    { actorId, actionId: 'venom', skill: { name: 'Venom Rend' }, targetId: 'enemy-1' }
  ];
  const dispositionSet = {
    schema: 'veyra.live_mechanics_hypothesis_set.v1',
    hypothesisSetId: 'per-world-disposition',
    hiddenStateSet: {
      schema: 'veyra.research.hidden_state_completion_set.r267.v1',
      setId: 'per-world-disposition',
      complete: false,
      probabilitiesAssigned: false,
      evidenceRefs: ['fixture://per-world-disposition']
    },
    coverage: {
      generatedScenarioCount: 2,
      theoreticalScenarioCount: 2,
      truncated: false,
      optionCoverageComplete: true,
      mechanicCoverageComplete: true,
      probabilitiesAssigned: false,
      unmodeledMechanics: []
    },
    scenarios: [
      { scenarioId: 'eligible-world', initialState: structuredClone(baseline.initialState), hypothesisTrace: [] },
      { scenarioId: 'excluded-world', initialState: structuredClone(baseline.initialState), hypothesisTrace: [] }
    ]
  };
  const nativeMetadata = worldIndex => ({
    skillDispositionReport: [
      {
        skillName: 'Slash',
        status: 'legal_candidates',
        reasonCode: null,
        targetCoverage: {
          eligibleUnitIds: ['enemy-1'],
          excludedUnits: []
        }
      },
      {
        skillName: 'Venom Rend',
        status: worldIndex === 0 ? 'legal_candidates' : 'excluded',
        reasonCode: worldIndex === 0 ? null : 'TARGET_EXCLUDED_BY_MECHANICS',
        reason: worldIndex === 0 ? null : 'world-specific target restriction',
        unresolvedGates: [],
        targetCoverage: {
          eligibleUnitIds: worldIndex === 0 ? ['enemy-1'] : [],
          excludedUnits: worldIndex === 0 ? [] : [{
            unitId: 'enemy-1',
            reasonCode: 'TARGET_EXCLUDED_BY_MECHANICS',
            reason: 'world-specific target restriction'
          }]
        }
      }
    ]
  });
  const result = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: dispositionSet,
    actorId,
    legalActions: actions,
    candidateSetProvider({ worldIndex }) {
      const legalActions = worldIndex === 0 ? actions : [actions[0]];
      return { legalActions, complete: true, metadata: nativeMetadata(worldIndex) };
    },
    scoreScenario({ legalActions }) {
      return { rankedActions: legalActions.map((action, index) => ({
        action, decisionScore: index === 0 ? 0.9 : 0.5
      })) };
    }
  });
  const venom = result.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesisDecision.candidateExecutionIdentity(actions[1]));
  assert.ok(venom);
  assert.equal(venom.availabilityByWorld[0].status, 'available');
  assert.equal(venom.availabilityByWorld[0].candidateDisposition.legalityStatus,
    'verified_current_viewer_provider');
  assert.equal(venom.availabilityByWorld[1].status, 'not_available');
  assert.equal(venom.availabilityByWorld[1].candidateDisposition.status, 'not_available');
  assert.equal(venom.availabilityByWorld[1].candidateDisposition.targetDisposition.status, 'excluded');
  assert.equal(venom.availabilityByWorld[1].candidateDisposition.targetDisposition.reasonCode,
    'TARGET_EXCLUDED_BY_MECHANICS');
  assert.equal(venom.availabilityByWorld[1].candidateDisposition.skillStatus, 'excluded');
}

// A candidate can be enumerated and legal in a world while the Engine outcome
// is not rankable because a required mechanic input is unknown. Keep its
// availability and diagnostic row; never turn a null score into a numeric rank.
{
  const actorId = 'paladin-1';
  const actions = [
    { actorId, actionId: 'slash', skill: { name: 'Slash' }, targetId: 'enemy-1' },
    { actorId, actionId: 'shield', skill: { name: 'Shield Ward' }, targetId: 'ally-2' }
  ];
  const unscorableSet = {
    schema: 'veyra.live_mechanics_hypothesis_set.v1',
    hypothesisSetId: 'engine-unscorable',
    hiddenStateSet: {
      schema: 'veyra.research.hidden_state_completion_set.r267.v1',
      setId: 'engine-unscorable',
      complete: false,
      probabilitiesAssigned: false,
      evidenceRefs: ['fixture://engine-unscorable']
    },
    coverage: {
      generatedScenarioCount: 2,
      theoreticalScenarioCount: 2,
      truncated: false,
      optionCoverageComplete: true,
      mechanicCoverageComplete: true,
      probabilitiesAssigned: false,
      unmodeledMechanics: []
    },
    scenarios: [
      { scenarioId: 'world-0', initialState: structuredClone(baseline.initialState), hypothesisTrace: [] },
      { scenarioId: 'world-1', initialState: structuredClone(baseline.initialState), hypothesisTrace: [] }
    ]
  };
  const result = LiveHypothesisDecision.scoreLiveCandidatesAcrossHypotheses({
    hypothesisSet: unscorableSet,
    actorId,
    legalActions: actions,
    candidateSetProvider: () => ({ legalActions: actions, complete: true }),
    scoreScenario({ legalActions, worldIndex }) {
      return {
        rankedActions: legalActions.map((action, index) => {
          const unscorable = worldIndex === 1 && index === 0;
          return {
            action,
            rankingEligible: !unscorable,
            decisionScore: unscorable ? null : (index === 0 ? 0.8 : 0.4),
            ...(unscorable ? {
              decisionBasis: 'incomplete_mechanic_state_abstention',
              procResolutionUncertainty: ['target.poisonTurns']
            } : {})
          };
        })
      };
    }
  });
  const slash = result.rankedCandidates.find(row =>
    row.executionKey === LiveHypothesisDecision.candidateExecutionIdentity(actions[0]));
  assert.equal(slash.status, 'outcome_unresolved');
  assert.equal(slash.availability.presentWorldCount, 2);
  assert.equal(slash.availabilityByWorld[0].status, 'available');
  assert.equal(slash.availabilityByWorld[1].status, 'outcome_unresolved');
  assert.equal(slash.availabilityByWorld[1].reasonCode, 'incomplete_mechanic_state_abstention');
  assert.deepEqual(slash.availabilityByWorld[1].unresolvedInputs, ['target.poisonTurns']);
  assert.equal(slash.worldCount, 1,
    'the Engine-unscorable world is not counted as a finite score');
  assert.equal(slash.worstCaseScore, null);
  assert.equal(result.recommendation.status, 'withheld_unresolved_action_outcomes');
  assert.equal(result.recommendation.candidateHandle, null);
  assert.equal(result.probabilitiesAssigned, false);
  assert.equal(result.liveSubmissionAuthorized, false);
}


console.log('Live hypothesis scorer integration passed: same legal actions, Poison-sensitive maintained Engine ranks, R455 baseline remains separate and deterministic heuristic remains unqualified.');

// R558: consume a complete candidate set across state-world × opponent-policy
// cells. These are synthetic contract fixtures, not observed opponent worlds,
// training examples, calibrated probabilities, or accepted performance evidence.
{
  const makeR558Combatant = ({ id, side, className }) => effects.makeCombatant({
    id, side, maxHP: 1000, hp: 1000, shield: 0, resource: 50, resourceMax: 100,
    class: className, advancedResourceName: className === 'Assassin' ? 'Focus' : 'Oath',
    attackCore: 50, attackEquipment: 0, petAttackContribution: 0,
    defenseCore: 0, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0,
    tokens: 100, tokensMax: 100, chaosMarks: 0, critChance: 0, critMultiplier: 1,
    retaliationCritChance: 0, retaliationCritMultiplier: 1, evadeChance: 0,
    backStabPenetration: 0, poisonTurns: 0
  });
  const rootState = {
    combatants: [
      makeR558Combatant({ id: 'r558-actor', side: 'ally', className: 'Assassin' }),
      makeR558Combatant({ id: 'r558-opponent', side: 'enemy', className: 'Paladin' })
    ]
  };
  const legalActions = [
    { actionId: 'r558-candidate-a', actorId: 'r558-actor', targetId: 'r558-opponent',
      skill: { name: 'Venom Rend' } },
    { actionId: 'r558-candidate-b', actorId: 'r558-actor', targetId: 'r558-opponent',
      skill: { name: 'Slash' } }
  ];
  const decisionCursor = { turnNo: 4, actionIndex: 0, eventOrder: 12 };
  const decisionPoint = StrategicPolicy.buildStrategicMoveDecisionPointIdentity({
    state: rootState, actorId: 'r558-actor', legalActions, decisionCursor
  });
  const identity = (id, version, configSha256, sourceSha256) => ({
    id, version, configSha256, sourceSha256
  });
  const policyIdentity = (id, configSha256) => ({ id, version: '1.0.0', configSha256 });
  const evidenceSha = '2'.repeat(64);
  const beliefIdentity = identity('r558-actor-belief-fixture', '1.0.0', '3'.repeat(64), '4'.repeat(64));
  const simulatorIdentity = identity('r558-simulator-fixture', 'r558.1', '6'.repeat(64), '7'.repeat(64));
  const evaluatorIdentity = policyIdentity('r558-terminal-utility-fixture', '8'.repeat(64));
  const knownnessByWorld = {
    'r558-world-a': null,
    'r558-world-b': null
  };
  const cell = (worldId, worldStateSha, evidenceRef, policy, utilities, reverse = false) => {
    const candidateOutcomes = utilities.map((utility, index) => ({
      candidateHandle: 'candidate:' + index,
      utility,
      complete: true,
      completedPlies: 2,
      terminal: false,
      finalStateSha256: (index === 0 ? 'a' : 'b').repeat(64),
      trajectorySha256: (index === 0 ? 'c' : 'd').repeat(64)
    }));
    if (reverse) candidateOutcomes.reverse();
    return {
      worldId,
      worldStateSha256: worldStateSha,
      evidenceClass: 'simulator_assumption',
      evidenceRef,
      evidenceSha256: evidenceSha,
      knownnessSha256: knownnessByWorld[worldId],
      beliefProviderIdentity: beliefIdentity,
      decisionCursor,
      opponentPolicyIdentity: policy,
      simulatorIdentity,
      utilityEvaluatorIdentity: evaluatorIdentity,
      horizonPlies: 2,
      candidateOutcomes
    };
  };
  const aggressive = policyIdentity('r558-aggressive-policy', '5'.repeat(64));
  const defensive = policyIdentity('r558-defensive-policy', '9'.repeat(64));
  const worldCells = [
    cell('r558-world-a', '1'.repeat(64), 'fixture://r558/world-a', aggressive, [0.9, 0.2]),
    cell('r558-world-a', '1'.repeat(64), 'fixture://r558/world-a', defensive, [0.8, 0.3], true),
    cell('r558-world-b', 'f'.repeat(64), 'fixture://r558/world-b', aggressive, [0.7, 0.4]),
    cell('r558-world-b', 'f'.repeat(64), 'fixture://r558/world-b', defensive, [0.6, 0.5])
  ];
  const makeEvaluation = (cells = worldCells, overrides = {}) => ({
    schema: StrategicPolicy.STRATEGIC_MULTI_WORLD_EVALUATION_SCHEMA,
    decisionPoint: {
      schema: decisionPoint.schema,
      actorId: decisionPoint.actorId,
      side: decisionPoint.side,
      decisionCursor: decisionPoint.decisionCursor,
      rootStateSha256: decisionPoint.rootStateSha256,
      candidateSetSha256: decisionPoint.candidateSetSha256,
      candidateCount: decisionPoint.candidateCount
    },
    worldInventory: { complete: false },
    coverage: {
      expectedCellCount: 4,
      completedCellCount: cells.length,
      missingCellKeys: [],
      gridComplete: true
    },
    worldCells: cells,
    ...overrides
  });
  const evaluated = StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(), decisionPointIdentity: decisionPoint
  });
  assert.equal(evaluated.summary.stateWorldCount, 2);
  assert.deepEqual(evaluated.summary.worldKnownness, makeEvaluation().worldCells
    .filter((cell, index, rows) => rows.findIndex(candidate => candidate.worldId === cell.worldId) === index)
    .map(cell => ({
      worldId: cell.worldId,
      worldStateSha256: cell.worldStateSha256,
      knownnessSha256: null
    })));
  assert.equal(evaluated.summary.opponentPolicyCount, 2);
  assert.equal(evaluated.summary.gridComplete, true);
  assert.equal(evaluated.summary.worldInventoryComplete, false);
  assert.equal(evaluated.summary.probabilitiesAssigned, false);
  assert.equal(evaluated.summary.recommendation.liveSubmissionAuthorized, false);
  assert.equal(evaluated.chosenCandidateHandle, 'candidate:0');
  assert.equal(evaluated.rankedCandidates[0].worstCaseUtility, 0.6);
  assert.equal(evaluated.rankedCandidates[0].bestCaseUtility, 0.9);
  assert.equal(evaluated.rankedCandidates[0].worstCaseRegret, 0);
  assert.deepEqual(evaluated.rankedCandidates[0].rankRange, { best: 1, worst: 1 });
  assert.equal(evaluated.rankedCandidates[1].worstCaseRegret, 0.7);
  assert.equal(evaluated.summary.candidateOutcomeCount, 8);
  assert.deepEqual(evaluated.summary.workBudget,
    { maxCells: 256, maxCandidateOutcomes: 131072, maxRootCandidates: 512 });

  // R558 v3 carries one simulator-issued continuation receipt or an explicit
  // unavailable disposition for every candidate × world × policy outcome.
  // This fixture keeps receipts unavailable while proving the planner consumes
  // the v3 terminal utility grid without inventing a continuation forecast.
  const v3UnavailableReason = 'NO_LATER_SAME_ACTOR_DECISION_WITHIN_HORIZON';
  const v3UnavailableCells = worldCells.map(item => ({
    ...item,
    candidateOutcomes: item.candidateOutcomes.map(row => ({
      ...row,
      terminal: true,
      continuationReceipt: null,
      continuationReceiptStatus: 'unavailable',
      continuationReceiptUnavailableReason: v3UnavailableReason
    }))
  }));
  const v3MissingReceiptKeys = v3UnavailableCells.flatMap(item =>
    item.candidateOutcomes.map(row => JSON.stringify([
      item.worldId, item.opponentPolicyIdentity.id, item.opponentPolicyIdentity.version,
      item.opponentPolicyIdentity.configSha256, row.candidateHandle, v3UnavailableReason
    ]))).sort();
  const v3Evaluation = makeEvaluation(v3UnavailableCells, {
    schema: StrategicPolicy.STRATEGIC_MULTI_WORLD_EVALUATION_V3_SCHEMA,
    continuationReceiptCoverage: {
      expectedReceiptCount: 8,
      scheduledReceiptCount: 8,
      completedCellReceiptCount: 8,
      issuedReceiptCount: 0,
      unavailableReceiptCount: 8,
      omittedCellReceiptCount: 0,
      notScheduledReceiptCount: 0,
      missingReceiptKeys: v3MissingReceiptKeys,
      complete: false
    }
  });
  const R173ForR558Test = global.__require('src/strategy/strategic_counterfactual_runner.js');
  const v3RolloutConfiguration = { horizonPlies: 2, fixture: 'synthetic-r558-v3-consumer-contract' };
  const v3WorldProvenance = [...new Map(v3UnavailableCells.map(cell => [cell.worldId, cell])).values()]
    .map(cell => ({
      source: 'synthetic_r173_test_scenario',
      worldId: cell.worldId,
      worldStateSha256: cell.worldStateSha256,
      knownnessSha256: null,
      evidenceClass: cell.evidenceClass,
      evidenceRef: cell.evidenceRef,
      evidenceSha256: cell.evidenceSha256,
      beliefProviderIdentity: cell.beliefProviderIdentity,
      decisionPointIdentity: decisionPoint,
      scenarioMaterializationIdentity: null,
      scenarioSha256: R173ForR558Test.hashJson({ fixture: cell.worldId }),
      status: 'synthetic_test_only'
    }));
  const v3ProducerDiagnostics = {
    simulatorIdentity,
    rolloutConfiguration: v3RolloutConfiguration,
    rolloutConfigurationSha256: R173ForR558Test.hashJson(v3RolloutConfiguration),
    utilityEvaluatorIdentity: evaluatorIdentity,
    legalActionProviderIdentity: policyIdentity('r558-synthetic-test-legal-actions', '1'.repeat(64)),
    beliefProviderIdentity: beliefIdentity,
    worldProvenance: v3WorldProvenance,
    performance: {},
    cells: []
  };
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: v3Evaluation,
    producerDiagnostics: v3ProducerDiagnostics,
    decisionPointIdentity: decisionPoint,
    verifiedRootActions: legalActions
  }), error => error.code === 'R824_CANDIDATE_SET_BINDING_REQUIRED',
  'a manually assembled synthetic R558 v3 grid cannot rank without the producer-issued candidate-row/cell binding sidecar');
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: rootState,
    actorId: 'r558-actor',
    legalActions,
    luckSamples: 0,
    multiWorldEvaluation: {
      evaluation: v3Evaluation,
      diagnostics: v3ProducerDiagnostics,
    }
  }), error => error.code === 'R824_CANDIDATE_SET_BINDING_REQUIRED',
  'the public planner also rejects unbound synthetic v3 output before candidate ranking');


  // The real strategic planner consumes the same exact root state, actor and
  // ordered legal candidate list and returns its actual candidate only when
  // the cross-world ranking has a unique robust leader.
  let rootStateWprCalls = 0;
  const rootStateWpr = {
    type: 'observable_win_probability',
    id: 'r558-root-state-wpr-fixture',
    version: '1.0.0',
    calibrationStatus: 'uncalibrated',
    evaluate(observation, context) {
      rootStateWprCalls += 1;
      assert.equal(context.target, 'probability_of_eventual_match_win');
      assert.equal(context.perspectiveSide, 'self');
      assert.ok(observation && typeof observation.schema === 'string');
      return 0.61;
    }
  };
  const planned = StrategicPolicy.chooseStrategicMove({
    state: rootState,
    actorId: 'r558-actor',
    legalActions,
    outcomeEvaluator: rootStateWpr,
    luckSamples: 0,
    multiWorldEvaluation: makeEvaluation()
  });
  assert.equal(planned.scope, 'multi_world_minimax_over_actor_state_and_opponent_policy_cells');
  assert.equal(planned.chosenAction.actionId, 'r558-candidate-a');
  assert.equal(planned.chosenDecisionBasis, 'robust_maximin_across_state_policy_worlds');
  assert.equal(planned.multiWorldPlanner.completedCellCount, 4);
  assert.equal(planned.rankedActions.every(row => row.multiWorld), true);
  assert.deepEqual(planned.chosenAction, planned.rankedActions.find(row =>
    row.multiWorld.candidateHandle === planned.multiWorldPlanner.chosenCandidateHandle).action,
  'chosenAction is the exact action attached to the report selected by multi-world candidate identity');
  assert.equal(planned.rankedActions[0].localDecisionScoreBeforeMultiWorld, null);
  assert.equal(planned.rankedActions[0].search.status, 'consumed_precomputed_multi_world_rollout_cells');
  assert.equal(rootStateWprCalls, 1);
  assert.equal(planned.stateWpr.status, 'decision_point_state_probability_candidate');
  assert.equal(planned.stateWpr.probability, 0.61);
  assert.equal(planned.stateWpr.calibrationStatus, 'uncalibrated');
  assert.equal(planned.stateWpr.scope, 'root_decision_point_before_candidate_action');

  const tieCells = worldCells.map(item => ({
    ...item,
    candidateOutcomes: item.candidateOutcomes.map(row => ({ ...row, utility: 0.5 }))
  }));
  const tied = StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(tieCells), decisionPointIdentity: decisionPoint
  });
  assert.equal(tied.chosenCandidateHandle, null,
    'equivalent worst-case utility, regret and rank must withhold a Strategic Move');

  const wrongDecision = { ...decisionPoint, candidateSetSha256: 'e'.repeat(64) };
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(), decisionPointIdentity: wrongDecision
  }), error => error.code === 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH');

  const cursorMismatch = worldCells.map((item, index) => index === 1
    ? { ...item, decisionCursor: { ...item.decisionCursor, actionIndex: 1 } }
    : item);
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(cursorMismatch), decisionPointIdentity: decisionPoint
  }), /different decision-time cutoff/);

  const realKnownnessByWorld = {
    'r558-world-a': 'd'.repeat(64),
    'r558-world-b': 'e'.repeat(64)
  };
  const realWorldCells = worldCells.map(item => ({
    ...item,
    evidenceClass: 'cross_source_inference',
    evidenceRef: 'source://r558/' + item.worldId,
    knownnessSha256: realKnownnessByWorld[item.worldId]
  }));
  const realWorldEvaluation = StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(realWorldCells), decisionPointIdentity: decisionPoint
  });
  assert.deepEqual(realWorldEvaluation.summary.worldKnownness, realWorldCells
    .filter((cell, index, rows) => rows.findIndex(candidate => candidate.worldId === cell.worldId) === index)
    .map(cell => ({
      worldId: cell.worldId,
      worldStateSha256: cell.worldStateSha256,
      knownnessSha256: cell.knownnessSha256
    })), 'source-backed world identities retain exact state and knownness digests');

  // Caller-shaped probability matrices are not an evaluator capability.
  // The trusted R558 session path (including the genuine same-realm result,
  // privacy gates and alias-world abstention) is covered by the dedicated
  // strategic-multiworld-quality-r558 contract. Keep the R267 Engine consumer
  // focused on preserving action choice when no trusted WPR artifact exists.
  const callerShapedStateWprEvaluation = {
    schema: 'veyra.wpr.conditional_world_matrix.r558.v2',
    status: 'complete_conditional_world_matrix',
    decisionPointIdentity: decisionPoint,
    probabilitiesAssigned: false,
    probabilityRange: { min: 0.38, max: 0.74 }
  };
  assert.equal(WprInference.isTrustedWprBeliefProjectionResult(callerShapedStateWprEvaluation), false);
  assert.throws(() => StrategicPolicy.chooseStrategicMove({
    state: rootState,
    actorId: 'r558-actor',
    legalActions,
    luckSamples: 0,
    multiWorldEvaluation: makeEvaluation(realWorldCells),
    stateWprEvaluation: callerShapedStateWprEvaluation
  }), error => error.code === 'WPR_RUNTIME_TRUSTED_EVALUATION_REQUIRED',
  'a caller-assembled WPR matrix cannot enter the maintained Strategic Move consumer');

  const withoutWprDecision = StrategicPolicy.chooseStrategicMove({
    state: rootState,
    actorId: 'r558-actor',
    legalActions,
    luckSamples: 0,
    multiWorldEvaluation: makeEvaluation(realWorldCells)
  });
  assert.equal(withoutWprDecision.chosenAction.actionId, 'r558-candidate-a');
  assert.equal(withoutWprDecision.multiWorldPlanner.chosenCandidateHandle, 'candidate:0');
  assert.equal(withoutWprDecision.multiWorldPlanner.probabilitiesAssigned, false);
  assert.equal(withoutWprDecision.stateWpr.status, 'not_supplied',
    'conditional action selection remains available while no trusted source-bound WPR artifact is supplied');

  const worldKnownnessMismatch = realWorldCells.map((item, index) => index === 1
    ? { ...item, knownnessSha256: 'f'.repeat(64) }
    : item);
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(worldKnownnessMismatch), decisionPointIdentity: decisionPoint
  }), /changes state\/evidence identity across opponent policies/,
  'the same state world must carry one unchanged #823 knownness digest across every opponent policy');

  const missingKnownness = realWorldCells.map((item, index) => {
    if (index !== 0) return item;
    const { knownnessSha256, ...withoutKnownness } = item;
    return withoutKnownness;
  });
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(missingKnownness), decisionPointIdentity: decisionPoint
  }), /must contain exactly/);

  const malformedKnownness = realWorldCells.map((item, index) => index === 0
    ? { ...item, knownnessSha256: 'not-a-digest' }
    : item);
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(malformedKnownness), decisionPointIdentity: decisionPoint
  }), /must be a SHA-256 digest/);

  const nullKnownnessOnSourceWorld = realWorldCells.map((item, index) => index === 0
    ? { ...item, knownnessSha256: null }
    : item);
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(nullKnownnessOnSourceWorld), decisionPointIdentity: decisionPoint
  }), /may be null only for an explicitly synthetic fixture cell/);

  const syntheticWorldClaimsKnownness = worldCells.map((item, index) => index === 0
    ? { ...item, knownnessSha256: 'd'.repeat(64) }
    : item);
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(syntheticWorldClaimsKnownness), decisionPointIdentity: decisionPoint
  }), /synthetic fixture must not claim an upstream knownnessSha256/);


  const uncalibratedWeights = worldCells.map((item, index) => index === 0
    ? { ...item, worldProbability: 0.75 }
    : item);
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(uncalibratedWeights), decisionPointIdentity: decisionPoint
  }), /must contain exactly/);

  const incompleteOutcomes = worldCells.map((item, index) => index === 0
    ? { ...item, candidateOutcomes: item.candidateOutcomes.slice(1) }
    : item);
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: makeEvaluation(incompleteOutcomes), decisionPointIdentity: decisionPoint
  }), /does not cover every root candidate/);

  const partialCells = worldCells.slice(0, 3);
  const missingKey = JSON.stringify([
    'r558-world-b', 'r558-defensive-policy', '1.0.0', '9'.repeat(64)
  ]);
  const partial = makeEvaluation(partialCells, {
    coverage: {
      expectedCellCount: 4,
      completedCellCount: 3,
      missingCellKeys: [missingKey],
      gridComplete: false
    }
  });
  const partialResult = StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: partial, decisionPointIdentity: decisionPoint
  });
  assert.equal(partialResult.summary.gridComplete, false);
  assert.equal(partialResult.summary.missingCellKeys.length, 1);
  assert.equal(partialResult.summary.worldInventoryComplete, false,
    'a populated but incomplete grid must not be relabeled as a complete world inventory');

  // Exercise the consumer at its declared maximum workload: 32 state
  // worlds × 8 opponent policies × 512 verified root candidates. All inputs
  // are explicitly synthetic fixtures; this is a development-host consumer
  // benchmark, not simulator, live-match, or model-quality qualification.
  const scaleCandidateCount = 512;
  const scaleLegalActions = Array.from({ length: scaleCandidateCount }, (_, index) => ({
    ...legalActions[index % legalActions.length],
    actionId: 'r558-scale-candidate-' + index
  }));
  const scaleDecisionPoint = StrategicPolicy.buildStrategicMoveDecisionPointIdentity({
    state: rootState,
    actorId: 'r558-actor',
    legalActions: scaleLegalActions,
    decisionCursor
  });
  const scalePolicies = Array.from({ length: 8 }, (_, index) => policyIdentity(
    'r558-scale-opponent-policy-' + index,
    (index + 1).toString(16).repeat(64)
  ));
  const scaleWorldCount = 32;
  const scaleCellRows = [];
  for (let worldIndex = 0; worldIndex < scaleWorldCount; worldIndex += 1) {
    const worldId = 'r558-scale-world-' + String(worldIndex).padStart(2, '0');
    const worldStateSha256 = worldIndex.toString(16).padStart(2, '0').repeat(32);
    const evidenceRef = 'fixture://r558/scale/' + worldId;
    for (let policyIndex = 0; policyIndex < scalePolicies.length; policyIndex += 1) {
      const utilities = Array.from({ length: scaleCandidateCount }, (_, candidateIndex) =>
        0.95 - candidateIndex * 0.0008 + worldIndex * 0.00001 + policyIndex * 0.000001);
      const row = cell(
        worldId, worldStateSha256, evidenceRef, scalePolicies[policyIndex], utilities
      );
      scaleCellRows.push({ ...row, knownnessSha256: null });
    }
  }
  const scaleEvaluation = {
    schema: StrategicPolicy.STRATEGIC_MULTI_WORLD_EVALUATION_SCHEMA,
    decisionPoint: {
      schema: scaleDecisionPoint.schema,
      actorId: scaleDecisionPoint.actorId,
      side: scaleDecisionPoint.side,
      decisionCursor: scaleDecisionPoint.decisionCursor,
      rootStateSha256: scaleDecisionPoint.rootStateSha256,
      candidateSetSha256: scaleDecisionPoint.candidateSetSha256,
      candidateCount: scaleDecisionPoint.candidateCount
    },
    worldInventory: { complete: false },
    coverage: {
      expectedCellCount: scaleWorldCount * scalePolicies.length,
      completedCellCount: scaleCellRows.length,
      missingCellKeys: [],
      gridComplete: true
    },
    worldCells: scaleCellRows
  };
  const scaleWorkBudget = {
    cells: scaleCellRows.length,
    rootCandidates: scaleCandidateCount,
    candidateOutcomes: scaleCellRows.length * scaleCandidateCount
  };
  assert.deepEqual(scaleWorkBudget, {
    cells: 256,
    rootCandidates: 512,
    candidateOutcomes: 131072
  });
  const scaleLatencyMs = [];
  const scaleCpuStart = process.cpuUsage();
  const scaleMemoryStart = process.memoryUsage();
  const scaleWallStart = process.hrtime.bigint();
  let scaleResult = null;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const started = process.hrtime.bigint();
    scaleResult = StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
      evaluation: scaleEvaluation,
      decisionPointIdentity: scaleDecisionPoint
    });
    const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
    assert.equal(scaleResult.summary.stateWorldCount, 32);
    assert.equal(scaleResult.summary.opponentPolicyCount, 8);
    assert.equal(scaleResult.summary.completedCellCount, 256);
    assert.equal(scaleResult.summary.candidateOutcomeCount, 131072);
    assert.equal(scaleResult.summary.expectedCellCount, 256);
    assert.equal(scaleResult.summary.gridComplete, true);
    assert.equal(scaleResult.summary.probabilitiesAssigned, false);
    assert.equal(scaleResult.summary.worldKnownness.every(row => row.knownnessSha256 === null), true);
    assert.equal(scaleResult.rankedCandidates.length, 512);
    assert.equal(scaleResult.chosenCandidateHandle, 'candidate:0');
    if (attempt >= 2) scaleLatencyMs.push(elapsedMs);
  }
  const scaleTotalWallMs = Number(process.hrtime.bigint() - scaleWallStart) / 1e6;
  const scaleCpu = process.cpuUsage(scaleCpuStart);
  const scaleMemoryEnd = process.memoryUsage();
  const scaleNearestRank = (values, fraction) => {
    const sorted = values.slice().sort((left, right) => left - right);
    return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)];
  };
  const scaleMeasuredMs = scaleLatencyMs.reduce((sum, value) => sum + value, 0);
  const scaleBenchmark = {
    evidenceClass: 'synthetic_development_host_only',
    qualification: 'not_qualified',
    stateWorlds: 32,
    opponentPolicies: 8,
    cellsPerEvaluation: 256,
    rootCandidates: 512,
    candidateOutcomesPerEvaluation: 131072,
    warmupRepetitions: 2,
    measuredRepetitions: scaleLatencyMs.length,
    latencyMs: {
      p50: scaleNearestRank(scaleLatencyMs, 0.50),
      p95: scaleNearestRank(scaleLatencyMs, 0.95),
      p99: scaleNearestRank(scaleLatencyMs, 0.99),
      mean: scaleMeasuredMs / scaleLatencyMs.length
    },
    candidateOutcomesPerSecond: (131072 * scaleLatencyMs.length) / (scaleMeasuredMs / 1000),
    cpuMsIncludingWarmup: (scaleCpu.user + scaleCpu.system) / 1000,
    rssBytesAfter: scaleMemoryEnd.rss,
    heapUsedDeltaBytes: scaleMemoryEnd.heapUsed - scaleMemoryStart.heapUsed,
    totalHarnessWallMs: scaleTotalWallMs,
    simulatorSourceTrainingBound: false,
    worldProbabilitiesAssigned: false,
    liveSubmissionAuthorized: false
  };
  assert.ok(scaleLatencyMs.every(value => Number.isFinite(value) && value > 0));
  console.log('Strategic Move synthetic max-grid development benchmark: ' + JSON.stringify(scaleBenchmark));

  const overBudget = makeEvaluation(Array.from({ length: 257 }, (_, i) =>
    ({ ...worldCells[i % worldCells.length], worldId: 'over-budget-' + i })));
  assert.throws(() => StrategicPolicy.evaluateStrategicMoveAcrossPolicyWorlds({
    evaluation: overBudget, decisionPointIdentity: decisionPoint
  }), error => error.code === 'STRATEGIC_MULTI_WORLD_WORK_BUDGET_EXCEEDED');
}

console.log('R558 multi-world Strategic Move consumer contract passed (synthetic fixtures only; no source qualification or live submission).');
