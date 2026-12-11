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
