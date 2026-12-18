'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { TextEncoder } = require('node:util');
const bundle = fs.readFileSync(require('node:path').join(__dirname, '../dist/veyra-player-decision-kernel-r508.js'), 'utf8');
// Mirror the browser structured-clone global used by the actor-observation projection.
const context = vm.createContext({ TextEncoder, structuredClone });
vm.runInContext(bundle, context, { timeout: 15000 });
const api = context.VEYRA_DECISION_KERNEL_R508;
assert.ok(api);
assert.doesNotMatch(bundle, /\b__nativeRequire\s*\(/);
assert.doesNotMatch(bundle, /\brequire\s*\(/);
assert.doesNotMatch(bundle, /node:crypto|training\/pipeline\/engine_selfplay_learning|training\/receipts|qualification\/receipts/);
assert.equal(api.buildInfo.target, 'browser-decision-kernel');
assert.equal(api.strategicHypothesisPolicy?.RESULT_SCHEMA,
  'veyra.strategic_mechanics_hypothesis_policy_decision.v1');
assert.equal(typeof api.strategicHypothesisPolicy?.scoreStrategicMovesAcrossMechanicsHypotheses, 'function',
  'the browser bundle exports the same source-backed per-world policy consumer as the source kernel');
assert.equal(api.buildInfo.includesTrainingPipeline, false);
assert.equal(api.buildInfo.includesTrainingReceipt, false);
assert.equal(api.buildInfo.includesWprReceipt, false);
assert.equal(api.production.submissionEnabled, false);
assert.equal(api.production.modelAccepted, false);
assert.equal(Object.hasOwn(api.production, 'activationAuthorized'), false,
  'the final owner model ACCEPT/RETURN decision is the only owner gate; there is no separate activation approval');
assert.equal(typeof api.engine.resolveAttack, 'function');
assert.equal(typeof api.nativeActions.createNativeLegalActionProvider, 'function');
assert.equal(typeof api.availability.createCurrentViewerAvailabilityEvidenceProviderR385, 'function');
assert.equal(typeof api.targetProvider.createCurrentViewerR244TargetProviderR423, 'function');
assert.equal(typeof api.actionEnvelope.createCurrentViewerActionEnvelopeProvider, 'function');
assert.equal(api.policy.modelInfo.featureCount, 66);
assert.equal(api.modelInference.validateActionValueModel(api.policy.model), true);
assert.equal(typeof api.wprModelInference?.createPopulationBoundWprEvaluator, 'function');
assert.equal(typeof api.wprModelInference?.evaluateWprConditionalWorldMatrix, 'function');
const modelFeatures = Object.fromEntries(api.policy.model.featureNames.map((name, index) => [name, (index - 22) / 19]));
assert.equal(api.modelInference.predictActionValue(api.policy.model, modelFeatures), -0.5043815544167276);
assert.equal(api.policy.modelInfo.status, 'frozen_synthetic_research_policy');
assert.equal(api.sha256.sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
const completeActor = {
  id: 'actor', class: 'Warrior',
  hp: 80, maxHP: 100, shield: 0,
  resource: 0, resourceMax: 100, tokens: 0, tokensMax: 100
};
assert.doesNotThrow(() => api.policy.assertActorKnownness({
  actorId: 'actor', state: { combatants: [completeActor] }
}));
for (const field of ['hp', 'maxHP', 'shield', 'resource', 'resourceMax', 'tokens', 'tokensMax']) {
  for (const state of ['missing', 'explicit_null', 'malformed']) {
    const actor = { ...completeActor };
    if (state === 'missing') delete actor[field];
    else actor[field] = state === 'explicit_null' ? null : 'not-a-number';
    assert.throws(() => api.policy.assertActorKnownness({
      actorId: 'actor', state: { combatants: [actor] }
    }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
      && error.unknownInputs.some(row => row.field === field));
  }
}
for (const field of ['maxHP', 'resourceMax', 'tokensMax']) {
  assert.throws(() => api.policy.assertActorKnownness({
    actorId: 'actor', state: { combatants: [{ ...completeActor, [field]: 0 }] }
  }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
    && error.unknownInputs.some(row => row.field === field && row.state === 'nonpositive_maximum'));
}
assert.throws(() => api.policy.assertActorKnownness({
  actorId: 'actor', state: { combatants: [{ ...completeActor, class: 'Unlisted Future Class' }] }
}), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  && error.unknownInputs.some(row => row.field === 'class' && row.state === 'not_in_model_vocabulary'));
assert.throws(() => api.policy.assertActorKnownness({
  actorId: 'actor', state: { combatants: [completeActor, completeActor] }
}), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  && error.unknownInputs.some(row => row.field === 'actor' && row.state === 'ambiguous_actor_id'));
assert.throws(() => api.policy.assertActorKnownness({
  actorId: 'actor', state: { combatants: [{ ...completeActor, tokens: 101 }] }
}), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  && error.unknownInputs.some(row => row.field === 'tokens' && row.state === 'exceeds_maximum'));

const featureObservation = {
  perspective: { actorRef: 'self:1' },
  units: [{
    ref: 'self:1', side: 'self',
    public: {
      class: 'Warrior', hp: 80, maxHP: 100, alive: true, shield: 0,
      resource: 0, resourceMax: 100, tokens: 0, tokensMax: 100
    }
  }]
};
const livingFeatureObservation = {
  perspective: { actorRef: 'self:1' },
  units: [
    { ref: 'self:1', side: 'self', public: { ...featureObservation.units[0].public, alive: true } },
    { ref: 'self:2', side: 'self', public: { alive: false } },
    { ref: 'opponent:1', side: 'opponent', public: { alive: true } },
    { ref: 'opponent:2', side: 'opponent', public: { alive: false } }
  ]
};
const livingFeatures = api.policy.buildFeatures(livingFeatureObservation, {
  kind: 'attack', skill: 'Slash', target: 'opponent:1'
});
assert.equal(livingFeatures.ownLivingFraction, 0.5,
  'explicit false is a known defeated unit, not an unknown life state');
assert.equal(livingFeatures.opponentLivingFraction, 0.5,
  'opponent living fraction counts only explicit true life states');

for (const invalidAliveCase of [
  { side: 'self', value: undefined, state: 'missing' },
  { side: 'opponent', value: null, state: 'explicit_null' },
  { side: 'opponent', value: 'false', state: 'malformed' },
  { side: 'self', value: 0, state: 'malformed' }
]) {
  const invalidObservation = {
    ...livingFeatureObservation,
    units: livingFeatureObservation.units.map(unit => ({ ...unit, public: { ...unit.public } }))
  };
  const invalidUnit = invalidObservation.units.find(unit => unit.side === invalidAliveCase.side && unit.ref !== 'self:1');
  if (invalidAliveCase.state === 'missing') delete invalidUnit.public.alive;
  else invalidUnit.public.alive = invalidAliveCase.value;
  assert.throws(() => api.policy.buildFeatures(invalidObservation, {
    kind: 'attack', skill: 'Slash', target: 'opponent:1'
  }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
    && error.unknownInputs.some(row => row.field === 'alive' && row.state === invalidAliveCase.state),
    `unknown ${invalidAliveCase.state} life state must stop learned scoring`);
}

const oneTargetFeatures = api.policy.buildFeatures(featureObservation, {
  kind: 'attack', skill: 'Slash', target: 'opponent:1'
});
assert.equal(oneTargetFeatures.actorHpFraction, 0.8);
assert.equal(oneTargetFeatures.actorShieldFraction, 0);
assert.equal(oneTargetFeatures.actorResourceFraction, 0);
assert.equal(oneTargetFeatures.actorTokenFraction, 0);
const nativeCatalogAttackFeatures = api.policy.buildFeatures(featureObservation, {
  kind: 'atk', skill: 'Slash', target: 'opponent:1'
});
assert.equal(nativeCatalogAttackFeatures.isAttack, 1,
  'native legal-action kind "atk" is encoded as a learned attack');
assert.equal(nativeCatalogAttackFeatures.isNative, 0,
  'native legal-action attacks are not misclassified as non-attack actions');
assert.equal(oneTargetFeatures.targetCount, 1,
  'a singular candidate target contributes one target to the learned feature vector');
assert.equal(oneTargetFeatures.targetIndex, 1,
  'a structural single target retains its one-based target slot feature');
const twoTargetFeatures = api.policy.buildFeatures(featureObservation, {
  kind: 'attack', skill: 'Slash', targets: ['opponent:1', 'opponent:2']
});
assert.equal(twoTargetFeatures.targetCount, 2);
assert.throws(() => api.policy.buildFeatures({
  perspective: { actorRef: 'self:1' },
  units: [{ ...featureObservation.units[0], public: { ...featureObservation.units[0].public, shield: null } }]
}, { kind: 'attack', skill: 'Slash', target: 'opponent:1' }),
error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  && error.unknownInputs.some(row => row.field === 'shield' && row.state === 'explicit_null'));
assert.throws(() => api.policy.buildFeatures({
  perspective: { actorRef: 'self:1' },
  units: [{ ...featureObservation.units[0], public: { ...featureObservation.units[0].public, class: 'Unlisted Future Class' } }]
}, { kind: 'attack', skill: 'Slash', target: 'opponent:1' }),
error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  && error.unknownInputs.some(row => row.field === 'class' && row.state === 'not_in_model_vocabulary'));
assert.throws(() => api.policy.buildFeatures(featureObservation, {
  kind: 'attack', skill: 'Unlisted Future Skill', target: 'opponent:1'
}), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  && error.unknownInputs.some(row => row.field === 'skill' && row.state === 'not_in_model_vocabulary'));
assert.throws(() => api.policy.buildFeatures({
  perspective: { actorRef: 'missing:actor' }, units: featureObservation.units
}, { kind: 'attack', skill: 'Slash', target: 'opponent:1' }),
error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  && error.unknownInputs.some(row => row.field === 'actorRef' && row.state === 'missing_actor_reference'));
assert.throws(() => api.policy.buildFeatures({
  perspective: {},
  units: [{ public: { ...featureObservation.units[0].public } }]
}, { kind: 'attack', skill: 'Slash', target: 'opponent:1' }),
error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  && error.unknownInputs.some(row => row.field === 'actorRef' && row.state === 'missing_actor_reference'));
assert.throws(() => api.policy.buildFeatures({
  perspective: { actorRef: '   ' },
  units: [{ ref: '   ', public: { ...featureObservation.units[0].public } }]
}, { kind: 'attack', skill: 'Slash', target: 'opponent:1' }),
error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE'
  && error.unknownInputs.some(row => row.field === 'actorRef' && row.state === 'missing_actor_reference'));

const emptyTargetsFallback = api.policy.buildFeatures(featureObservation, {
  kind: 'attack', skill: 'Slash', target: 'opponent:1', targets: []
});
assert.equal(emptyTargetsFallback.targetCount, 1,
  'an empty targets projection must not mask a valid singular target');
const explicitTargetCountFallback = api.policy.buildFeatures(featureObservation, {
  kind: 'attack', skill: 'Slash', target: 'opponent:1', targets: [], targetCount: 3
});
assert.equal(explicitTargetCountFallback.targetCount, 3,
  'an explicit targetCount must remain visible when the target list is empty');

// Exercise the real public chooser and its one-object actionFeatureProvider
// contract. The Heal resolver is a deterministic identity transition; no live
// action, transport or browser submission path is invoked.
const chooserActor = {
  id: 'actor', side: 'self', class: 'Warrior', alive: true,
  hp: 80, maxHP: 100, shield: 0, resource: 0, resourceMax: 100,
  tokens: 0, tokensMax: 100, chaosMarks: 0,
  attackCore: 50, attackEquipment: 0, petAttackContribution: 0,
  defenseCore: 10, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
};
const chooserTarget = {
  id: 'target', side: 'opponent', class: 'Archer', alive: true,
  hp: 100, maxHP: 100, shield: 0, resource: 0, resourceMax: 100,
  tokens: 0, tokensMax: 100, chaosMarks: 0,
  attackCore: 40, attackEquipment: 0, petAttackContribution: 0,
  defenseCore: 10, defenseEquipment: 0, petDefenseContribution: 0, petDefenseRaw: 0
};
const chooserResult = api.policy.chooseStrategicMove({
  state: { combatants: [chooserActor, chooserTarget] },
  actorId: 'actor',
  legalActions: [{ actorId: 'actor', skill: 'Heal', targetId: 'target' }],
  actionResolvers: {
    Heal: ({ state }) => ({ afterState: state.map(unit => ({ ...unit })) })
  },
  luckSamples: 0
});
assert.ok(chooserResult && typeof chooserResult === 'object');
assert.equal(chooserResult.chosenAction.skill, 'Heal');
assert.equal(chooserResult.rankedActions.length, 1);
assert.equal(chooserResult.chosenDecisionBasis, 'engine_self_play_action_value_model');
assert.equal(Number.isFinite(chooserResult.chosenScore), true,
  'the public chooser must complete learned scoring through its one-object feature-provider callback');

console.log('browser decision kernel smoke passed; R455 feature knownness is fail-closed; no Node built-ins; production remains locked');
