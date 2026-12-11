'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));
const {
  buildHypothesisCompletionSetR267,
  summarizeHypothesisResearchR267,
  validateHiddenStateCompletionContext
} = require('../src/strategy/strategic_observable_counterfactual_research267.js');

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
assert.ok(built.scenarios.every(row => row.syntheticOnly === true && row.hypothesisOnly === true));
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
  status: 'exploratory_hypothesis_comparison',
  bestExploratoryCandidateHandle: 'candidate:0',
  terminalUtilityRange: { min: 0, max: 1 },
  scenarioCount: 3,
  hypothesisSetComplete: false,
  probabilitiesAssigned: false,
  qualification: 'not_qualified',
  liveSubmissionAuthorized: false
});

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
  const R267 = require('../src/strategy/strategic_observable_counterfactual_research267.js');
  const { createR173LegalActionsProvider } = require('../scripts/plan07_candidate_coverage_bridge_r550.js');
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
  assert.equal(result.recommendation.status, 'withheld_synthetic_evidence');
  assert.equal(result.recommendation.candidateHandle, null);
  assert.equal(result.researchAssessment.probabilitiesAssigned, false);
  assert.equal(result.researchAssessment.qualification, 'not_qualified');
  assert.equal(result.researchAssessment.liveSubmissionAuthorized, false);
  assert.equal(result.metadata.qualification.serverLegalActionParityAuthenticated, false);
  assert.equal(result.metadata.qualification.humanFacingRecommendationQualified, false);

  console.log('R267 Engine hypothesis comparison passed: explicit recipient worlds simulated independently under a shared actor-visible root; absent ledger preserved and excluded; result remains synthetic, incomplete and unqualified');
}
