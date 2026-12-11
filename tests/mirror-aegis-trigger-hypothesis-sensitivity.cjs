'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
const skillRiders = require('../data/skill_riders.json');

const sourceRule = skillRiders.nonSkillEffects['Mirror Aegis counter'];
assert.equal(sourceRule.formulaStatus, 'formula_observed');
assert.equal(sourceRule.triggerStatus, 'unknown',
  'the maintained source transcription must continue to expose trigger eligibility as unknown');

const initialState = {
  schema: 'veyra.mirror_aegis.trigger_hypothesis_fixture.v1',
  actor: api.effects.makeCombatant({
    id: 'hypothesis-attacker',
    side: 'ally',
    class: 'Magic Knight',
    maxHP: 5000,
    hp: 5000,
    shield: 0,
    resource: 100,
    resourceMax: 100
  }),
  mirror: api.effects.makeCombatant({
    id: 'hypothesis-mirror-user',
    side: 'enemy',
    class: 'Magic Knight',
    maxHP: 5000,
    hp: 5000,
    shield: 25,
    resource: 100,
    resourceMax: 100
  })
};
const initialStateSnapshot = structuredClone(initialState);
const initialStateText = JSON.stringify(initialState);

const actions = Object.freeze([
  Object.freeze({
    id: 'shield_contact',
    description: 'A 25-point attack is entirely absorbed by the target shield.',
    incomingDamage: 25,
    ignoreShield: false
  }),
  Object.freeze({
    id: 'hp_contact',
    description: 'A 25-point piercing attack bypasses the same target shield.',
    incomingDamage: 25,
    ignoreShield: true
  })
]);

// The approved current-client receipt retains generic effects[] shapes but no
// named Mirror Aegis trigger/activation event. R542's maintained test also says
// the production attack Engine does not call mirrorAegisCounter. These transforms
// are therefore local research assumptions, not Engine behavior or live rules.
const sourceContext = Object.freeze({
  currentClientReceipt: 'docs/evidence/current-client/manual-devtools-2026-12-08.json',
  receiptDisposition: 'generic effects[] only; no named Mirror Aegis trigger/activation relation',
  formulaSource: 'data/skill_riders.json :: nonSkillEffects["Mirror Aegis counter"]',
  formulaStatus: 'formula_observed',
  triggerStatus: 'unknown_trigger_eligibility',
  existingImplementation: 'src/core/effects.js :: mirrorAegisCounter (amount helper only)',
  existingBoundaryTest: 'tests/independent-sibling-audit-mirror-aegis-r182-r542.cjs'
});

// Keep the unknown baseline as an unknown record. In particular, do not turn
// triggerStatus=unknown into "never triggers" and do not score it as a zero.
const unknownBaseline = Object.freeze({
  worldId: 'unknown_observed_baseline',
  disposition: 'unresolved',
  hypothesisOnly: false,
  triggerRule: null,
  actionScores: null,
  ranking: null,
  scoreStatus: 'not_scored_trigger_semantics_unresolved',
  sourceContext
});
assert.equal(unknownBaseline.actionScores, null);
assert.equal(unknownBaseline.ranking, null);
assert.equal(unknownBaseline.triggerRule, null);

const triggerHypotheses = Object.freeze([
  Object.freeze({
    worldId: 'trigger_on_any_received_attack',
    triggerRule: 'any_positive_incoming_attack',
    assumption: 'Mirror Aegis counters any positive attack input, even when the target shield absorbs all HP damage.',
    shouldTrigger: hit => hit.input > 0,
    expectedRanking: ['hp_contact', 'shield_contact']
  }),
  Object.freeze({
    worldId: 'trigger_on_shield_absorption',
    triggerRule: 'positive_shield_absorption',
    assumption: 'Mirror Aegis counters only when the incoming attack is absorbed by the target shield.',
    shouldTrigger: hit => hit.blocked > 0,
    expectedRanking: ['hp_contact', 'shield_contact']
  }),
  Object.freeze({
    worldId: 'trigger_on_hp_damage',
    triggerRule: 'positive_hp_damage',
    assumption: 'Mirror Aegis counters only when the incoming attack reduces target HP.',
    shouldTrigger: hit => hit.dealt > 0,
    expectedRanking: ['shield_contact', 'hp_contact']
  })
]);

function runActionInClonedWorld(hypothesis, action) {
  const world = structuredClone(initialState);
  const beforeActorHp = world.actor.hp;
  const beforeMirrorHp = world.mirror.hp;
  const beforeMirrorShield = world.mirror.shield;

  // This direct synthetic attack input is only a bounded sensitivity probe.
  // It is not a candidate emitted by R423/R553 and does not establish legality.
  const hit = api.effects.applyDamage(world.mirror, action.incomingDamage, {
    ignoreShield: action.ignoreShield,
    source: 'hypothesis_only_mirror_aegis_probe',
    tag: action.id
  });
  const counterTriggered = hypothesis.shouldTrigger(hit);
  const counter = counterTriggered
    ? api.effects.mirrorAegisCounter({
      balancedDamageBase: 25,
      counterMultiplier: 10,
      outgoingMultiplier: 1,
      targetDamageTakenMultiplier: 1,
      globalDamageMultiplier: 0.5,
      target: world.actor
    })
    : null;

  const targetHpLoss = beforeMirrorHp - world.mirror.hp;
  const actorHpLoss = beforeActorHp - world.actor.hp;
  return Object.freeze({
    worldId: hypothesis.worldId,
    actionId: action.id,
    hypothesisOnly: true,
    disposition: 'inferred_hypothesis',
    triggerRule: hypothesis.triggerRule,
    counterTriggered,
    incoming: {
      input: hit.input,
      blocked: hit.blocked,
      dealt: hit.dealt,
      targetShieldBefore: beforeMirrorShield,
      targetShieldAfter: world.mirror.shield
    },
    counter: counter ? {
      source: counter.source,
      tag: counter.tag,
      input: counter.input,
      dealt: counter.dealt
    } : null,
    outcome: {
      targetHpLoss,
      actorHpLoss,
      // This is deliberately a local direct-HP-delta comparator, not the
      // maintained decision policy, a win probability or a qualification metric.
      syntheticNetHpDelta: targetHpLoss - actorHpLoss
    }
  });
}

function runHypothesisWorld(hypothesis) {
  const rows = actions.map(action => runActionInClonedWorld(hypothesis, action));
  const ranked = rows.slice().sort((left, right) =>
    right.outcome.syntheticNetHpDelta - left.outcome.syntheticNetHpDelta
    || left.actionId.localeCompare(right.actionId));
  return Object.freeze({
    worldId: hypothesis.worldId,
    hypothesisOnly: true,
    disposition: 'inferred_hypothesis',
    confidence: 'unqualified',
    triggerRule: hypothesis.triggerRule,
    assumption: hypothesis.assumption,
    probability: null,
    actionScores: Object.freeze(rows),
    ranking: Object.freeze(ranked.map(row => row.actionId)),
    sourceContext,
    unmodeledAlternatives: Object.freeze([
      'counter cooldown/charge and per-match limits',
      'multi-hit and multi-target trigger granularity',
      'whether shield-only contact, HP damage, or both qualify on the actual server',
      'attacker eligibility, timing, ownership and counter ordering',
      'counter damage modifiers and target-specific exceptions beyond this formula probe'
    ])
  });
}

const worlds = triggerHypotheses.map(runHypothesisWorld);
assert.equal(worlds.length, 3);
for (const world of worlds) {
  assert.equal(world.hypothesisOnly, true);
  assert.equal(world.probability, null,
    'scenario count must not be converted into a trigger probability');
  assert.deepEqual(world.actionScores.map(row => row.actionId), ['shield_contact', 'hp_contact']);
  assert.ok(world.actionScores.every(row => row.hypothesisOnly === true
    && row.disposition === 'inferred_hypothesis'));
}

const byWorld = Object.fromEntries(worlds.map(world => [world.worldId, world]));
assert.deepEqual(byWorld.trigger_on_any_received_attack.ranking, ['hp_contact', 'shield_contact']);
assert.deepEqual(byWorld.trigger_on_shield_absorption.ranking, ['hp_contact', 'shield_contact']);
assert.deepEqual(byWorld.trigger_on_hp_damage.ranking, ['shield_contact', 'hp_contact']);

// Check that each transform exercised the expected, distinct event class.
assert.equal(byWorld.trigger_on_any_received_attack.actionScores[0].counterTriggered, true);
assert.equal(byWorld.trigger_on_any_received_attack.actionScores[1].counterTriggered, true);
assert.equal(byWorld.trigger_on_shield_absorption.actionScores[0].counterTriggered, true);
assert.equal(byWorld.trigger_on_shield_absorption.actionScores[1].counterTriggered, false);
assert.equal(byWorld.trigger_on_hp_damage.actionScores[0].counterTriggered, false);
assert.equal(byWorld.trigger_on_hp_damage.actionScores[1].counterTriggered, true);

// The known formula is exercised only after each world-local trigger transform
// decides to apply it. A trigger hit causes 10 × 25 × 1 × 1 × 0.5 = 125 damage.
for (const world of worlds) {
  for (const row of world.actionScores) {
    assert.equal(row.counter?.dealt ?? 0, row.counterTriggered ? 125 : 0);
  }
}

// Each candidate/hypothesis pair started from a fresh clone. The observed
// fixture, and hence the unknown baseline, remains untouched by all alternatives.
assert.equal(JSON.stringify(initialState), initialStateText);
assert.deepEqual(initialState, initialStateSnapshot);
assert.equal(sourceRule.triggerStatus, 'unknown');
assert.equal(unknownBaseline.scoreStatus, 'not_scored_trigger_semantics_unresolved');

// The experiment cannot authorize a current-viewer Aegis target or action.
assert.equal(worlds.every(world => world.hypothesisOnly), true);
assert.equal(worlds.every(world => world.disposition !== 'supported_and_corroborated'), true);
assert.equal(worlds.every(world => world.liveEligible !== true), true);
assert.equal(worlds.every(world => world.trainingEligible !== true), true);

const report = {
  schema: 'veyra.mirror_aegis.trigger_hypothesis_sensitivity.v1',
  scenarioId: 'mirror-aegis-shield-vs-hp-contact',
  baseline: unknownBaseline,
  worlds: worlds.map(world => ({
    worldId: world.worldId,
    triggerRule: world.triggerRule,
    ranking: world.ranking,
    actionScores: world.actionScores.map(row => ({
      actionId: row.actionId,
      counterTriggered: row.counterTriggered,
      targetHpLoss: row.outcome.targetHpLoss,
      actorHpLoss: row.outcome.actorHpLoss,
      syntheticNetHpDelta: row.outcome.syntheticNetHpDelta
    }))
  })),
  invariant: 'source fixture unchanged; every world independently cloned from the same initial state',
  qualification: 'hypothesis_only_not_eligible_for_live_candidates_R509_training_WPR_or_qualification',
  probabilities: null,
  sourceContext,
  unmodeledAlternatives: worlds[0].unmodeledAlternatives
};

console.log('Mirror Aegis trigger sensitivity passed:');
console.log(JSON.stringify(report, null, 2));
