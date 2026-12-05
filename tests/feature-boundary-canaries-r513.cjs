'use strict';

const assert = require('node:assert/strict');
const api = require('../dist/veyra-headless-runtime-r508.cjs');

const actorId = 'raw-player-id-CANARY-actor';
const opponentId = 'raw-player-id-CANARY-opponent';
const secretValues = [
  'CANARY_PRIVATE_PROFILE_7f42',
  'CANARY_FUTURE_MODEL_FIELD_91bd',
  'CANARY_BACKEND_ACTION_ID_6a30',
  'CANARY_SCHEDULER_QUEUE_33de',
  'CANARY_PRIVATE_LOG_PAYLOAD_c44f',
  'CANARY_SECRET_BUILD_EQUIPMENT_2b08'
];

const roster = [
  {
    id: actorId, side: 'ally', position: 1, class: 'Paladin', role: 'tank',
    alive: true, hp: 100, maxHP: 100, shield: 10, tokens: 100, tokensMax: 100,
    resource: 100, resourceMax: 100, damageDealt: 0, stunTurns: 0, attackCore: 17,
    username: secretValues[0], futureModelInput: secretValues[1],
    staticEquipmentBuild: secretValues[5], accountProfile: { secret: secretValues[0] }
  },
  {
    id: opponentId, side: 'enemy', position: 1, class: 'Paladin', role: 'tank',
    alive: true, hp: 100, maxHP: 100, shield: 0, tokens: 100, tokensMax: 100,
    resource: 100, resourceMax: 100, damageDealt: 0, stunTurns: 0, attackCore: 9999,
    username: secretValues[0], futureModelInput: secretValues[1],
    hiddenSkillInventory: [secretValues[5]], privateProfile: { secret: secretValues[0] }
  }
];

const schedulerState = {
  schema: 'veyra.turn-cycle.v1', order: [actorId, opponentId], currentIndex: 0,
  currentActorId: actorId, cycleNumber: 3, eligibleActorIds: [actorId, opponentId],
  pendingTurnGrant: null, serverQueue: secretValues[3], futureSchedulerField: secretValues[1]
};
const legalActions = [{
  actorId,
  skill: { name: 'Judgment Bash', kind: 'atk', privateSkillMetadata: secretValues[1] },
  kind: 'attack', targetId: opponentId, tokenCost: 50, resourceCost: 0,
  backendActionId: secretValues[2], privateActionPayload: secretValues[2],
  futureActionField: secretValues[1]
}];

const selectorInput = api.strategicObservation.buildActorObservableSelectorInput({
  roster, actorId, legalActions, perspectiveSide: 'ally', ply: 4, schedulerState
});
const selectorJson = JSON.stringify(selectorInput);
for (const secret of secretValues) assert.equal(selectorJson.includes(secret), false);
assert.equal(selectorInput.observation.units[0].ref, 'self:1');
assert.equal(selectorInput.observation.units[1].ref, 'opponent:1');
assert.equal(selectorInput.observation.units[0].actorPrivate.attackCore, 17);
assert.equal(Object.hasOwn(selectorInput.observation.units[1], 'actorPrivate'), false);
assert.equal(selectorInput.candidates[0].handle, 'candidate:0');
assert.equal(selectorInput.candidates[0].skill, 'Judgment Bash');
assert.equal(selectorInput.candidates[0].target, 'opponent:1');
assert.equal(Object.hasOwn(selectorInput.candidates[0], 'backendActionId'), false);
assert.equal(Object.hasOwn(selectorInput.observation.turn.scheduler, 'serverQueue'), false);
assert.equal(Object.hasOwn(selectorInput.observation.turn.scheduler, 'futureSchedulerField'), false);
assert.equal(selectorInput.observation.turn.scheduler.currentActorRef, 'self:1');

const valueObservation = api.strategicValueObservation.buildPublicStateValueObservation(
  roster, 'ally',
  {
    turnNo: 8, actionIndex: 2, eventOrder: 3, remainingActions: 1,
    phase: secretValues[1], activeActorId: actorId, scheduledActorIds: [actorId, opponentId],
    rngSeed: secretValues[3], privateTurnQueue: secretValues[3]
  },
  {
    complete: true, actorId, evidence: 'synthetic public legal action fixture',
    legalActions: [{
      actorId, skill: { name: 'Judgment Bash', kind: 'atk' }, kind: 'attack',
      targetId: opponentId, tokenCost: 50, resourceCost: 0,
      backendActionId: secretValues[2], futureDecisionInput: secretValues[1]
    }],
    actorKnownSkills: [{
      skillName: 'Judgment Bash', available: true,
      privateSkillInventoryRecord: secretValues[5], futureSkillField: secretValues[1]
    }],
    hiddenBackendPolicy: secretValues[2]
  },
  {
    complete: true, visibility: 'public', evidence: 'synthetic public history fixture',
    asOf: { turnNo: 8, actionIndex: 2, eventOrder: 3 },
    events: [{
      turnNo: 8, actionIndex: 1, eventOrder: 2, type: 'attack', actorId, targetId: opponentId,
      skillName: 'Judgment Bash', damage: 12,
      privateServerLog: secretValues[4], futureEventField: secretValues[1]
    }],
    privateHistoryCursor: secretValues[4]
  }
);

const valueObservationJson = JSON.stringify(valueObservation);
for (const secret of secretValues) assert.equal(valueObservationJson.includes(secret), false);
assert.equal(valueObservation.turn.phase, 'other');
assert.equal(valueObservation.turn.activeActorRef, 'self:1');
assert.equal(valueObservation.turn.scheduledActors[1].ref, 'opponent:1');
assert.equal(valueObservation.decision.actions[0].target, 'opponent:1');
assert.equal(valueObservation.history.events[0].actorSide, 'self');
assert.equal(valueObservation.history.events[0].targetSide, 'opponent');
assert.equal(Object.hasOwn(valueObservation.units[0], 'attackCore'), false);
assert.equal(Object.hasOwn(valueObservation.units[1], 'attackCore'), false);

const valueFeatures = api.strategicValueFeatures.buildStrategicValueFeatures(valueObservation);
const valueFeatureJson = JSON.stringify(valueFeatures);
for (const secret of secretValues) assert.equal(valueFeatureJson.includes(secret), false);
assert.equal(valueFeatures['context.phase.other'], 1);
assert.equal(Object.keys(valueFeatures).some(key => key.includes('CANARY')), false);

assert.throws(() => api.strategicObservation.projectVeyraDecisionObservation({
  roster, actorId, legalActions, publicUnitFields: ['class', 'futureModelInput']
}), error => error.code === 'STRATEGIC_OBSERVATION_FIELD_NOT_ALLOWLISTED'
  && error.unsupportedFields.includes('futureModelInput'));
assert.throws(() => api.strategicObservation.projectVeyraDecisionObservation({
  roster, actorId, legalActions, actorPrivateFields: ['attackCore', 'futurePrivateFormula']
}), error => error.code === 'STRATEGIC_OBSERVATION_FIELD_NOT_ALLOWLISTED'
  && error.unsupportedFields.includes('futurePrivateFormula'));
assert.throws(() => api.strategicObservation.projectVeyraDecisionObservation({
  roster, actorId, legalActions, publicUnitFields: ['username']
}), error => error.code === 'STRATEGIC_OBSERVATION_FORBIDDEN_FIELD');

console.log('feature-boundary canaries passed; unknown/private/future fields excluded from policy and value features');
