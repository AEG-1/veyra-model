'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

global.nativeRequire = require;
global.__nativeRequire = require;
global.__require = moduleId => require(path.resolve(__dirname, '..', moduleId));

const effects = require('../src/core/effects.js');
const runner = require('../src/strategy/strategic_counterfactual_runner.js');
const R267 = require('../src/strategy/strategic_observable_counterfactual.js');

function combatant(id, side) {
  return effects.makeCombatant({
    id,
    side,
    class: 'Warrior',
    maxHP: 100,
    hp: 100,
    shield: 0,
    resource: 0,
    resourceMax: 100,
    advancedResourceName: 'Rage',
    tokens: 40,
    tokensMax: 40,
    attackCore: 100,
    attackEquipment: 0,
    petAttackContribution: 0,
    defenseCore: 100,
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
    oathShieldCooldown: 0
  });
}

const baselineScenario = {
  scenarioId: 'r267-selfplay-hypothesis-boundary',
  sourceMatchId: 'r267-selfplay-hypothesis-fixture',
  sourceMatchStartedAtMs: 100,
  sourceMatchFinalAtMs: 200,
  scenarioStartedAtMs: 110,
  randomSeed: 267601,
  initialActorId: 'hypothesis-actor',
  initiativeOrder: ['hypothesis-actor', 'hypothesis-target'],
  syntheticOnly: true,
  initialState: [
    combatant('hypothesis-actor', 'ally'),
    combatant('hypothesis-target', 'enemy')
  ]
};

// Ordinary source/synthetic root scenarios remain admissible to the canonical
// self-play runner. The first post-validation requirement is the legal-action
// provider, so this assertion proves the boundary does not reject plain roots.
assert.throws(
  () => runner.runEngineSelfPlayMatch({ scenario: baselineScenario }),
  /legalActionsProvider is required/
);

const built = R267.buildHypothesisCompletionSetR267({
  hypothesisSetId: 'r267-patch-only-selfplay-exclusion',
  baselineScenario,
  hypothesisGroups: [{
    id: 'actor-stat-completion',
    rationale: 'A hidden actor-stat alternative is a state-patch hypothesis without an Engine transition callback.',
    evidenceRefs: ['fixture://r267/selfplay/actor-stat-completion'],
    options: [{
      id: 'higher-attack-core',
      assumption: 'Synthetic alternative with higher actor attackCore; not an observed or corroborated source field.',
      evidenceClass: 'simulator_assumption',
      patches: [{
        unitId: 'hypothesis-actor',
        path: ['attackCore'],
        op: 'set',
        value: 120
      }]
    }]
  }]
});
assert.equal(built.scenarios.length, 1);
const hypothesisWorld = built.scenarios[0];
assert.equal(hypothesisWorld.hypothesisOnly, true);
assert.equal(hypothesisWorld.engineTransitions.length, 0,
  'the regression specifically exercises a patch-only hypothesis world');
assert.equal(hypothesisWorld.initialState[0].attackCore, 120);
assert.equal(baselineScenario.initialState[0].attackCore, 100,
  'hypothesis materialization must not mutate the baseline root');

assert.throws(
  () => runner.runEngineSelfPlayMatch({ scenario: hypothesisWorld }),
  error => error?.code === 'R267_HYPOTHESIS_SCENARIO_UNSUPPORTED_BY_ENGINE_SELF_PLAY',
  'canonical R557 self-play must reject state-patch hypothesis worlds until the assumption trace is retained in its receipt'
);

// The explicit marker is not the only protection: if a caller drops it while
// retaining the builder's provenance trace, the world is still hypothesis-only.
const markerDroppedWorld = {
  ...hypothesisWorld,
  hypothesisOnly: false
};
assert.throws(
  () => runner.runEngineSelfPlayMatch({ scenario: markerDroppedWorld }),
  error => error?.code === 'R267_HYPOTHESIS_SCENARIO_UNSUPPORTED_BY_ENGINE_SELF_PLAY',
  'hypothesisTrace must keep a patch-only scenario outside canonical self-play when the convenience flag is lost'
);

console.log('R267 patch-only hypothesis self-play boundary passed: canonical roots remain admissible; hypothesisOnly and retained hypothesisTrace worlds are rejected before candidate enumeration.');
