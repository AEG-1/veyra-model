'use strict';
const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');
assert.equal(typeof api.createVeyraHeadlessAutomator, 'function');
assert.equal(typeof api.createVeyraCurrentViewerRuntimeHeadlessAutomator, 'function');
assert.equal(typeof api.strategicPolicy?.chooseStrategicMove, 'function');
assert.equal(api.productionSubmissionStatus?.enabled, false);
const info = api.getCompactPolicyInfo();
assert.equal(info.version, 'R455');
assert.equal(info.featureCount, 66);
assert.equal(info.featureNames.length, 66);
assert.equal(new Set(info.featureNames).size, 66);
assert.equal(info.productionSubmissionEligible, false);
const observation = { perspective: { actorRef: 'self-1' }, units: [
  { ref: 'self-1', side: 'self', public: { class: 'Archer', alive: true, hp: 100, maxHP: 100, shield: 0, resource: 25, resourceMax: 100, tokens: 0, tokensMax: 100 } },
  { ref: 'opp-1', side: 'opponent', public: { alive: true, hp: 100, maxHP: 100 } }
] };
const features = api.r455RuntimeActionFeatures(observation, { kind: 'attack', skill: 'Slash', target: 'enemy:1' });
assert.equal(Object.keys(features).length, 66);
assert.equal(Object.values(features).every(Number.isFinite), true);
const completeKnownActor = {
  id: 'actor', class: 'Archer', hp: 100, maxHP: 100, shield: 0,
  resource: 0, resourceMax: 100, tokens: 0, tokensMax: 100
};
assert.doesNotThrow(() => api.assertR455ActorTokenKnownness({
  actorId: 'actor', state: { combatants: [completeKnownActor] }
}));
const missingTokens = { ...completeKnownActor };
delete missingTokens.tokens;
const invalidTokenActors = [
  missingTokens,
  { ...completeKnownActor, tokens: null },
  { ...completeKnownActor, tokensMax: null },
  { ...completeKnownActor, tokens: -1 },
  { ...completeKnownActor, tokens: 101 },
  { ...completeKnownActor, tokensMax: 0 }
];
for (const bad of invalidTokenActors) {
  assert.throws(() => api.assertR455ActorTokenKnownness({
    actorId: 'actor', state: { combatants: [bad] }
  }), error => error.code === 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE');
}
let caught = null;
try { api.chooseStrategicMoveR455Runtime({ actorId: 'actor', state: { combatants: [{ id: 'actor' }] } }); }
catch (error) { caught = error; }
assert.equal(caught?.code, 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE');
console.log('modular runtime smoke passed; production remains locked');
