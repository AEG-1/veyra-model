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
    resourceMax: 100,
    attackCore: 100,
    attackEquipment: 20,
    defenseCore: 100,
    defenseEquipment: 20,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    chaosMarks: 0,
    stunTurns: 0
  }),
  mirror: api.effects.makeCombatant({
    id: 'hypothesis-mirror-user',
    side: 'enemy',
    class: 'Magic Knight',
    maxHP: 5000,
    hp: 5000,
    shield: 0,
    resource: 100,
    resourceMax: 100,
    attackCore: 100,
    attackEquipment: 20,
    defenseCore: 100,
    defenseEquipment: 20,
    critChance: 0,
    critMultiplier: 1,
    retaliationCritChance: 0,
    retaliationCritMultiplier: 1,
    evadeChance: 0,
    chaosMarks: 0,
    stunTurns: 0
  })
};
const initialStateSnapshot = structuredClone(initialState);
const initialStateText = JSON.stringify(initialState);

const actions = Object.freeze([
  Object.freeze({
    id: 'shield_contact',
    description: 'A normal attack is fully absorbed by the target shield.',
    targetShield: 1000000
  }),
  Object.freeze({
    id: 'hp_contact',
    description: 'A normal attack reaches target HP with no target shield.',
    targetShield: 0
  })
]);

// The approved current-client receipt retains generic effects[] shapes but no
// named Mirror Aegis trigger/activation event. The maintained Engine now accepts
// a caller-labelled counter hypothesis and executes it at an explicit phase;
// the selected trigger/timing remain simulator assumptions, not live rules.
const sourceContext = Object.freeze({
  currentClientReceipt: 'docs/evidence/current-client/manual-devtools-2026-12-08.json',
  receiptDisposition: 'generic effects[] only; no named Mirror Aegis trigger/activation relation',
  formulaSource: 'data/skill_riders.json :: nonSkillEffects["Mirror Aegis counter"]',
  formulaStatus: 'formula_observed',
  triggerStatus: 'unknown_trigger_eligibility',
  existingImplementation: 'src/core/effects.js :: mirrorAegisCounter plus src/core/engine.js :: explicit conditional hypothesis transition',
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
    expectedRanking: ['hp_contact', 'shield_contact']
  }),
  Object.freeze({
    worldId: 'trigger_on_shield_absorption',
    triggerRule: 'positive_shield_absorption',
    assumption: 'Mirror Aegis counters only when the incoming attack is absorbed by the target shield.',
    expectedRanking: ['hp_contact', 'shield_contact']
  }),
  Object.freeze({
    worldId: 'trigger_on_hp_damage',
    triggerRule: 'positive_hp_damage',
    assumption: 'Mirror Aegis counters only when the incoming attack reduces target HP.',
    expectedRanking: ['shield_contact', 'hp_contact']
  })
]);

function runActionInClonedWorld(hypothesis, action, applicationPhase) {
  const world = structuredClone(initialState);
  world.mirror.shield = action.targetShield;
  const beforeActorHp = world.actor.hp;
  const beforeMirrorHp = world.mirror.hp;
  const beforeMirrorShield = world.mirror.shield;
  const policy = {
    schema: 'veyra.mirror_aegis.counter_hypothesis.v1',
    hypothesisId: hypothesis.worldId + ':' + applicationPhase,
    evidenceClass: 'simulator_assumption',
    assumption: hypothesis.assumption + ' Counter application phase: ' + applicationPhase + '.',
    triggerRule: hypothesis.triggerRule,
    applicationPhase,
    counterOwnerId: world.mirror.id,
    counterRecipientId: world.actor.id,
    balancedDamageBase: 25,
    outgoingMultiplier: 1,
    targetDamageTakenMultiplier: 1
  };

  // Use the maintained attack Engine, not a parallel local damage transform.
  // The exact source trigger and phase are supplied as unweighted alternatives.
  const result = api.engine.resolveAttack({
    attacker: world.actor,
    defender: world.mirror,
    skill: { name: 'Slash' },
    turnBonus: 1,
    rng: new api.triggers.RandomStream(54201),
    eventKey: 'mirror-aegis-' + hypothesis.worldId + '-' + applicationPhase + '-' + action.id,
    procConfig: [],
    combatants: [world.actor, world.mirror],
    resourceTransition: null,
    riderOutcomes: { mirrorAegisCounter: policy }
  });
  const event = result.riderEvents.find(row => row.effect === 'mirror_aegis_counter_hypothesis');
  assert.ok(event, 'the Engine must emit a receipt for each explicitly selected trigger hypothesis');
  assert.equal(event.hypothesisOnly, true);
  assert.equal(event.evidenceClass, 'simulator_assumption');
  assert.equal(event.probability, null);
  assert.equal(event.formulaSourceRef, 'data/skill_riders.json#nonSkillEffects.Mirror Aegis counter');
  const hit = result.damage.target;
  const counter = event.counter;

  const targetHpLoss = beforeMirrorHp - world.mirror.hp;
  const actorHpLoss = beforeActorHp - world.actor.hp;
  return Object.freeze({
    worldId: hypothesis.worldId + ':' + applicationPhase,
    applicationPhase,
    actionId: action.id,
    hypothesisOnly: true,
    disposition: 'inferred_hypothesis',
    triggerRule: hypothesis.triggerRule,
    counterTriggered: event.triggered,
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
      blocked: counter.blocked,
      postShieldDamage: counter.postShieldDamage,
      dealt: counter.dealt,
      hpBefore: counter.hpBefore,
      hpAfter: counter.hpAfter,
      hpDelta: counter.hpDelta,
      killed: counter.killed,
      revived: counter.revived,
      revivedHP: counter.revivedHP,
      ignored: counter.ignored
    } : null,
    uncertainty: result.uncertainty,
    outcome: {
      targetHpLoss,
      actorHpLoss,
      // This remains a bounded direct-HP-delta comparator, not a win
      // probability, policy score, model qualification, or live permission.
      syntheticNetHpDelta: targetHpLoss - actorHpLoss
    }
  });
}

function runHypothesisWorld(hypothesis, applicationPhase) {
  const rows = actions.map(action => runActionInClonedWorld(hypothesis, action, applicationPhase));
  const ranked = rows.slice().sort((left, right) =>
    right.outcome.syntheticNetHpDelta - left.outcome.syntheticNetHpDelta
    || left.actionId.localeCompare(right.actionId));
  return Object.freeze({
    worldId: hypothesis.worldId + ':' + applicationPhase,
    hypothesisOnly: true,
    disposition: 'inferred_hypothesis',
    confidence: 'unqualified',
    triggerRule: hypothesis.triggerRule,
    applicationPhase,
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

const applicationPhases = Object.freeze(['after_primary_hit', 'after_retaliation']);
const worlds = triggerHypotheses.flatMap(hypothesis =>
  applicationPhases.map(applicationPhase => runHypothesisWorld(hypothesis, applicationPhase)));
assert.equal(worlds.length, 6);

// A resolved evade is a known zero-contact outcome, not an unknown trigger.
// Every source-trigger and application-phase hypothesis emits an explicit
// non-trigger receipt; the exchange retaliation still proceeds normally.
for (const hypothesis of triggerHypotheses) {
  for (const applicationPhase of applicationPhases) {
    const actor = structuredClone(initialState.actor);
    const mirror = structuredClone(initialState.mirror);
    mirror.class = null; // unclassified target uses its captured evadeChance.
    mirror.evadeChance = 1;
    const policy = {
      schema: 'veyra.mirror_aegis.counter_hypothesis.v1',
      hypothesisId: 'known-evade:' + hypothesis.worldId + ':' + applicationPhase,
      evidenceClass: 'simulator_assumption',
      assumption: 'Known evade is a zero-contact control for the selected trigger and timing assumptions.',
      triggerRule: hypothesis.triggerRule,
      applicationPhase,
      counterOwnerId: mirror.id,
      counterRecipientId: actor.id,
      balancedDamageBase: 25,
      outgoingMultiplier: 1,
      targetDamageTakenMultiplier: 1
    };
    const result = api.engine.resolveAttack({
      attacker: actor,
      defender: mirror,
      skill: { name: 'Slash' },
      turnBonus: 1,
      rng: new api.triggers.RandomStream(54201),
      eventKey: 'mirror-aegis-known-evade-' + hypothesis.worldId + '-' + applicationPhase,
      procConfig: [],
      combatants: [actor, mirror],
      resourceTransition: null,
      riderOutcomes: { mirrorAegisCounter: policy }
    });
    assert.equal(result.damage.evasion.triggered, true,
      'the known-evade fixture must resolve an actual evade');
    assert.equal(result.damage.target.input, 0);
    assert.equal(result.damage.target.blocked, 0);
    assert.equal(result.damage.target.dealt, 0);
    const event = result.riderEvents.find(row => row.effect === 'mirror_aegis_counter_hypothesis');
    assert.ok(event, 'known evade retains the explicit hypothesis receipt');
    assert.equal(event.hypothesisId, policy.hypothesisId);
    assert.equal(event.triggered, false,
      hypothesis.triggerRule + ' must not fire without resolved contact');
    assert.deepEqual(event.triggerObservation, { input: 0, blocked: 0, dealt: 0 });
    assert.equal(event.counter, null,
      'a known evade must not apply Mirror Aegis counter damage');
    assert.notEqual(result.damage.retaliation.ignored, true,
      'known evasion cancels only the attack, not the exchange retaliation');
    assert.ok(result.damage.retaliation.dealt > 0,
      'the defender retaliation must still deal its ordinary positive damage');
  }
}
// An active Aegis link on the counter recipient only constrains worlds
// that actually apply a counter. No-trigger controls must preserve the ordinary
// attack/retaliation, while a true-trigger control still fails closed.
function makeRecipientAegisCase(label, {
  triggerRule,
  evaded = false,
  targetShield = 0,
  shouldTrigger = false
}) {
  const actor = structuredClone(initialState.actor);
  const mirror = structuredClone(initialState.mirror);
  const protector = structuredClone(initialState.actor);
  protector.id = 'recipient-aegis-protector:' + label;
  protector.class = 'Paladin';
  actor.aegisProtections = [{
    protectorId: protector.id,
    actionsRemaining: 1,
    sacredOathExtended: false,
    source: 'Aegis Intervention'
  }];
  if (evaded) {
    mirror.class = null;
    mirror.evadeChance = 1;
  }
  mirror.shield = targetShield;
  return { actor, mirror, protector, triggerRule, evaded, shouldTrigger };
}
function runRecipientAegisNoTrigger(label, fixture) {
  const { actor, mirror, protector, triggerRule, evaded, shouldTrigger } = fixture;
  assert.equal(shouldTrigger, false);
  const activeLinkBefore = structuredClone(actor.aegisProtections);
  const result = api.engine.resolveAttack({
    attacker: actor,
    defender: mirror,
    skill: { name: 'Slash' },
    turnBonus: 1,
    rng: new api.triggers.RandomStream(54201),
    eventKey: 'mirror-aegis-recipient-link-no-trigger-' + label,
    procConfig: [],
    combatants: [actor, mirror, protector],
    resourceTransition: null,
    riderOutcomes: {
      mirrorAegisCounter: {
        schema: 'veyra.mirror_aegis.counter_hypothesis.v1',
        hypothesisId: 'recipient-link-no-trigger:' + label,
        evidenceClass: 'simulator_assumption',
        assumption: 'An active recipient Aegis link is irrelevant when the selected trigger observation is zero.',
        triggerRule,
        applicationPhase: 'after_primary_hit',
        counterOwnerId: mirror.id,
        counterRecipientId: actor.id,
        balancedDamageBase: 25,
        outgoingMultiplier: 1,
        targetDamageTakenMultiplier: 1
      }
    }
  });
  assert.equal(result.damage.evasion.triggered, evaded);
  const event = result.riderEvents.find(row => row.effect === 'mirror_aegis_counter_hypothesis');
  assert.ok(event, label + ': preserve the explicit no-trigger hypothesis receipt');
  assert.equal(event.triggered, false);
  assert.equal(event.counter, null);
  assert.equal(result.damage.target.dealt, 0,
    label + ': no target HP damage is expected in this no-trigger fixture');
  if (evaded) {
    assert.deepEqual(event.triggerObservation, { input: 0, blocked: 0, dealt: 0 });
  } else {
    assert.ok(event.triggerObservation.input > 0);
    assert.ok(event.triggerObservation.blocked > 0);
    assert.equal(event.triggerObservation.dealt, 0,
      'the HP-only hypothesis must not fire on fully shield-absorbed contact');
  }
  assert.ok(result.damage.retaliation.dealt > 0,
    label + ': normal defender retaliation must remain available');
  assert.notEqual(result.damage.retaliation.ignored, true);
  assert.deepEqual(actor.aegisProtections, activeLinkBefore,
    'the unrelated recipient Aegis link must remain unchanged');
}
runRecipientAegisNoTrigger('known-evade', makeRecipientAegisCase('known-evade', {
  triggerRule: 'positive_hp_damage',
  evaded: true
}));
runRecipientAegisNoTrigger('fully-absorbed-hp-only', makeRecipientAegisCase('fully-absorbed-hp-only', {
  triggerRule: 'positive_hp_damage',
  targetShield: 1000000
}));
{
  const fixture = makeRecipientAegisCase('triggered-overlap', {
    triggerRule: 'positive_hp_damage',
    shouldTrigger: true
  });
  const before = structuredClone([fixture.actor, fixture.mirror, fixture.protector]);
  assert.throws(() => api.engine.resolveAttack({
    attacker: fixture.actor,
    defender: fixture.mirror,
    skill: { name: 'Slash' },
    turnBonus: 1,
    rng: new api.triggers.RandomStream(54201),
    eventKey: 'mirror-aegis-recipient-link-triggered-overlap',
    procConfig: [],
    combatants: [fixture.actor, fixture.mirror, fixture.protector],
    resourceTransition: null,
    riderOutcomes: {
      mirrorAegisCounter: {
        schema: 'veyra.mirror_aegis.counter_hypothesis.v1',
        hypothesisId: 'recipient-link-triggered-overlap',
        evidenceClass: 'simulator_assumption',
        assumption: 'A true counter may not overlap an existing recipient Aegis link.',
        triggerRule: 'positive_hp_damage',
        applicationPhase: 'after_primary_hit',
        counterOwnerId: fixture.mirror.id,
        counterRecipientId: fixture.actor.id,
        balancedDamageBase: 25,
        outgoingMultiplier: 1,
        targetDamageTakenMultiplier: 1
      }
    }
  }), error => error.code === 'STRATEGY_MIRROR_AEGIS_COUNTER_AEGIS_OVERLAP_UNRESOLVED');
  assert.deepEqual([fixture.actor, fixture.mirror, fixture.protector], before,
    'a true-trigger recipient Aegis overlap must still fail atomically');
}

for (const world of worlds) {
  assert.equal(world.hypothesisOnly, true);
  assert.equal(world.probability, null,
    'scenario count must not be converted into a trigger probability');
  assert.deepEqual(world.actionScores.map(row => row.actionId), ['shield_contact', 'hp_contact']);
  assert.ok(world.actionScores.every(row => row.hypothesisOnly === true
    && row.disposition === 'inferred_hypothesis'));
}

const byWorld = Object.fromEntries(worlds.map(world => [world.worldId, world]));
for (const phase of applicationPhases) {
  assert.deepEqual(byWorld['trigger_on_any_received_attack:' + phase].ranking, ['hp_contact', 'shield_contact']);
  assert.deepEqual(byWorld['trigger_on_shield_absorption:' + phase].ranking, ['hp_contact', 'shield_contact']);
  assert.deepEqual(byWorld['trigger_on_hp_damage:' + phase].ranking, ['shield_contact', 'hp_contact']);

  // Check that each explicit Engine policy exercises the expected event class.
  assert.equal(byWorld['trigger_on_any_received_attack:' + phase].actionScores[0].counterTriggered, true);
  assert.equal(byWorld['trigger_on_any_received_attack:' + phase].actionScores[1].counterTriggered, true);
  assert.equal(byWorld['trigger_on_shield_absorption:' + phase].actionScores[0].counterTriggered, true);
  assert.equal(byWorld['trigger_on_shield_absorption:' + phase].actionScores[1].counterTriggered, false);
  assert.equal(byWorld['trigger_on_hp_damage:' + phase].actionScores[0].counterTriggered, false);
  assert.equal(byWorld['trigger_on_hp_damage:' + phase].actionScores[1].counterTriggered, true);
}

// The known formula is invoked only after each world-local trigger hypothesis
// fires. A trigger applies 10 × 25 × 1 × 1 × 0.5 = 125 damage.
for (const world of worlds) {
  for (const row of world.actionScores) {
    assert.equal(row.counter?.dealt ?? 0, row.counterTriggered ? 125 : 0);
    assert.ok(row.uncertainty.includes(
      'mirror_aegis_trigger_and_application_timing_are_simulator_assumptions'));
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

// A hypothesis is not allowed to change a different owner or combine with
// unrelated rider outcomes whose ordering has not been captured.
function assertMirrorAegisPolicyRejected(label, policy, extraOutcomes = {}) {
  const actor = structuredClone(initialState.actor);
  const mirror = structuredClone(initialState.mirror);
  const before = structuredClone([actor, mirror]);
  assert.throws(() => api.engine.resolveAttack({
    attacker: actor,
    defender: mirror,
    skill: { name: 'Slash' },
    turnBonus: 1,
    rng: new api.triggers.RandomStream(54201),
    eventKey: 'mirror-aegis-invalid-' + label,
    procConfig: [],
    combatants: [actor, mirror],
    resourceTransition: null,
    riderOutcomes: { mirrorAegisCounter: policy, ...extraOutcomes }
  }), error => error.code === 'STRATEGY_MIRROR_AEGIS_COUNTER_HYPOTHESIS_INVALID',
  label + ': invalid policies must be rejected with the stable contract code');
  assert.deepEqual([actor, mirror], before,
    label + ': policy rejection must precede all combatant mutation');
}
const validPolicy = {
  schema: 'veyra.mirror_aegis.counter_hypothesis.v1',
  hypothesisId: 'invalid-test-policy',
  evidenceClass: 'simulator_assumption',
  assumption: 'explicit test-only assumption',
  triggerRule: 'any_positive_incoming_attack',
  applicationPhase: 'after_primary_hit',
  counterOwnerId: initialState.mirror.id,
  counterRecipientId: initialState.actor.id,
  balancedDamageBase: 25,
  outgoingMultiplier: 1,
  targetDamageTakenMultiplier: 1
};
assertMirrorAegisPolicyRejected('unknown-trigger', {
  ...validPolicy, triggerRule: 'always'
});
assertMirrorAegisPolicyRejected('wrong-owner', {
  ...validPolicy, counterOwnerId: initialState.actor.id
});
assertMirrorAegisPolicyRejected('missing-application-phase', (() => {
  const incomplete = { ...validPolicy };
  delete incomplete.applicationPhase;
  return incomplete;
})());
assertMirrorAegisPolicyRejected('mixed-outcomes', validPolicy, { radiantGuardReduction: null });
assertMirrorAegisPolicyRejected('unknown-probability-field', {
  ...validPolicy, triggerProbability: 0.5
});

// An after-primary counter may kill its attacker before the defender's
// retaliation is committed. Preserve the complete damage receipt and pin the
// subsequent retaliation's ignored disposition.
{
  const actor = structuredClone(initialState.actor);
  actor.hp = 50;
  actor.alive = true;
  Object.defineProperty(actor, 'stunTurns', {
    value: 0, enumerable: true, writable: false, configurable: true
  });
  const mirror = structuredClone(initialState.mirror);
  const policy = {
    ...validPolicy,
    hypothesisId: 'after-primary-lethal-counter',
    assumption: 'test-only after-primary counter kills a low-HP attacker',
    applicationPhase: 'after_primary_hit',
    counterOwnerId: mirror.id,
    counterRecipientId: actor.id
  };
  const result = api.engine.resolveAttack({
    attacker: actor,
    defender: mirror,
    skill: { name: 'Slash' },
    turnBonus: 1,
    rng: new api.triggers.RandomStream(54201),
    eventKey: 'mirror-aegis-after-primary-lethal-counter',
    procConfig: [{
      name: 'counter-killed-attacker-stun',
      effect: 'stun',
      chance: 1,
      recipient: 'attacker',
      duration: 1
    }],
    combatants: [actor, mirror],
    resourceTransition: null,
    riderOutcomes: { mirrorAegisCounter: policy }
  });
  const event = result.riderEvents.find(row => row.effect === 'mirror_aegis_counter_hypothesis');
  assert.ok(event);
  assert.equal(event.triggered, true);
  assert.equal(event.applicationPhase, 'after_primary_hit');
  assert.equal(event.counter.input, 125);
  assert.equal(event.counter.dealt, 50);
  assert.equal(event.counter.hpBefore, 50);
  assert.equal(event.counter.hpAfter, 0);
  assert.equal(event.counter.hpDelta, -50);
  assert.equal(event.counter.killed, true);
  assert.equal(event.counter.revived, false);
  assert.equal(event.counter.revivedHP, 0);
  assert.equal(event.counter.ignored, false);
  assert.equal(actor.alive, false);
  assert.equal(result.damage.retaliation.ignored, true,
    'the defender retaliation must be recorded as ignored after the counter kills its recipient');
  assert.equal(result.damage.retaliation.dealt, 0);
  assert.equal(result.procs[0].applied.status, 'not_applied_recipient_unavailable',
    'an attacker-targeted Stun proc is unavailable after the counter kills its recipient');
}

// The same receipt must preserve a Saint's Miracle Thread revival rather than
// flattening it into an ordinary lethal counter.
{
  const saint = structuredClone(initialState.actor);
  saint.class = 'Saint';
  saint.hp = 50;
  saint.alive = true;
  const mirror = structuredClone(initialState.mirror);
  const policy = {
    ...validPolicy,
    hypothesisId: 'after-primary-miracle-thread-revival',
    assumption: 'test-only after-primary counter exercises the Saint revival boundary',
    applicationPhase: 'after_primary_hit',
    counterOwnerId: mirror.id,
    counterRecipientId: saint.id
  };
  const result = api.engine.resolveAttack({
    attacker: saint,
    defender: mirror,
    skill: { name: 'Slash' },
    turnBonus: 1,
    rng: new api.triggers.RandomStream(54201),
    eventKey: 'mirror-aegis-after-primary-miracle-thread-revival',
    procConfig: [],
    combatants: [saint, mirror],
    resourceTransition: null,
    riderOutcomes: { mirrorAegisCounter: policy }
  });
  const event = result.riderEvents.find(row => row.effect === 'mirror_aegis_counter_hypothesis');
  assert.ok(event);
  assert.equal(event.triggered, true);
  assert.equal(event.counter.hpBefore, 50);
  assert.equal(event.counter.revived, true);
  assert.equal(event.counter.revivedHP, Math.round(saint.maxHP * 0.20));
  assert.equal(event.counter.hpAfter, event.counter.revivedHP);
  assert.equal(event.counter.killed, false);
  assert.equal(event.counter.ignored, false);
  assert.equal(saint.alive, true);
  assert.notEqual(result.damage.retaliation.ignored, true,
    'the defender retaliation proceeds against the revived attacker');
}

const report = {
  schema: 'veyra.mirror_aegis.trigger_hypothesis_sensitivity.v2',
  scenarioId: 'mirror-aegis-shield-vs-hp-contact',
  baseline: unknownBaseline,
  worlds: worlds.map(world => ({
    worldId: world.worldId,
    triggerRule: world.triggerRule,
    applicationPhase: world.applicationPhase,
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

console.log('Mirror Aegis Engine trigger/phase sensitivity passed:');
console.log(JSON.stringify(report, null, 2));
