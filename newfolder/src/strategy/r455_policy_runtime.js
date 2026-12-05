'use strict';
const strategicPolicy = __require("src/strategy/strategic_policy.js");
const model = __require("training/models/r455/model.json");
const MODEL_ID = 'R455';
const MODEL_SHA256 = 'ea79917ba91fd1bbecfb6921f70308d716b4b776c29d1bec251cace00a8790e9';
if (!model || model.modelSha256 !== MODEL_SHA256 || model.featureNames?.length !== 66) {
  const error = new Error('R455 compact model artifact identity mismatch');
  error.code = 'VEYRA_RUNTIME_MODEL_IDENTITY_MISMATCH';
  throw error;
}
const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
const actorClassFeatures = model.featureNames.filter(name => name.startsWith('actorClass_'));
const skillFeatures = model.featureNames.filter(name => name.startsWith('skill_'));
function r455RuntimeActionFeatures(observation, candidate) {
  const units = Array.isArray(observation?.units) ? observation.units : [];
  const actor = units.find(unit => unit.ref === observation?.perspective?.actorRef) || units[0] || {};
  const actorPublic = actor.public || {};
  const opponents = units.filter(unit => unit.side === 'opponent' && unit.public?.alive);
  const own = units.filter(unit => unit.side === 'self' && unit.public?.alive);
  const skill = typeof candidate?.skill === 'string' ? candidate.skill : (candidate?.skill?.name || candidate?.skillName || '');
  const target = String(candidate?.target || '');
  const features = {
    isAttack: candidate?.kind === 'attack' ? 1 : 0,
    isNative: candidate?.kind === 'attack' ? 0 : 1,
    actorHpFraction: Number(actorPublic.maxHP) > 0 ? Number(actorPublic.hp) / Number(actorPublic.maxHP) : 0,
    actorShieldFraction: Number(actorPublic.maxHP) > 0 ? Number(actorPublic.shield || 0) / Number(actorPublic.maxHP) : 0,
    actorResourceFraction: Number(actorPublic.resourceMax) > 0 ? Number(actorPublic.resource || 0) / Number(actorPublic.resourceMax) : 0,
    actorTokenFraction: Number(actorPublic.tokensMax) > 0 ? Number(actorPublic.tokens || 0) / Number(actorPublic.tokensMax) : 0,
    ownLivingFraction: own.length / Math.max(1, units.filter(unit => unit.side === 'self').length),
    opponentLivingFraction: opponents.length / Math.max(1, units.filter(unit => unit.side === 'opponent').length),
    targetIndex: Number((target.match(/:(\d+)$/) || [])[1] || 0),
    targetCount: Array.isArray(candidate?.targets) ? candidate.targets.length : 0,
    is5v5: units.length === 10 ? 1 : 0
  };
  for (const feature of actorClassFeatures) features[feature] = feature === 'actorClass_' + slug(actorPublic.class) ? 1 : 0;
  for (const feature of skillFeatures) features[feature] = feature === 'skill_' + slug(skill) ? 1 : 0;
  return features;
}
function assertR455ActorTokenKnownness(input) {
  const roster = input.state?.combatants;
  const actorId = input.actorId == null ? '' : String(input.actorId);
  const actor = Array.isArray(roster) ? roster.find(unit => unit && String(unit.id) === actorId) : null;
  const unknownInputs = [];
  if (!actor) unknownInputs.push({ field: 'actor', state: 'missing_actor' });
  else {
    for (const field of ['tokens', 'tokensMax']) {
      if (!Object.prototype.hasOwnProperty.call(actor, field)) unknownInputs.push({ field, state: 'missing' });
      else if (actor[field] === null) unknownInputs.push({ field, state: 'explicit_null' });
      else if (typeof actor[field] !== 'number' || !Number.isFinite(actor[field]) || actor[field] < 0) unknownInputs.push({ field, state: 'malformed' });
    }
    if (typeof actor.tokensMax === 'number' && Number.isFinite(actor.tokensMax) && actor.tokensMax <= 0) unknownInputs.push({ field: 'tokensMax', state: 'nonpositive_maximum' });
    if (typeof actor.tokens === 'number' && Number.isFinite(actor.tokens) && typeof actor.tokensMax === 'number' && Number.isFinite(actor.tokensMax) && actor.tokens > actor.tokensMax) unknownInputs.push({ field: 'tokens', state: 'exceeds_maximum' });
  }
  if (unknownInputs.length) {
    const error = new TypeError('R455 action-value selection requires explicit, valid actor token state');
    error.code = 'R455_RUNTIME_FEATURE_KNOWNNESS_INCOMPLETE';
    error.unknownInputs = unknownInputs;
    throw error;
  }
}
function chooseStrategicMoveR455Runtime(input = {}) {
  assertR455ActorTokenKnownness(input);
  return strategicPolicy.chooseStrategicMove({
    ...input,
    actionValueModel: model,
    actionFeatureProvider: (observation, candidate) => r455RuntimeActionFeatures(observation, candidate)
  });
}
function withR455Selector(options = {}) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw new TypeError('runtime factory options must be an object');
  return { ...options, chooseMove: typeof options.chooseMove === 'function' ? options.chooseMove : chooseStrategicMoveR455Runtime };
}
function getCompactPolicyInfo() {
  return Object.freeze({ id: model.policyVersion, version: MODEL_ID, modelSha256: MODEL_SHA256,
    featureCount: model.featureNames.length, featureNames: [...model.featureNames], status: 'frozen_synthetic_research_policy',
    sourceDomainAuthenticated: false, productionSubmissionEligible: false, productionSubmissionEnabled: false, activationAuthorized: false });
}
module.exports = Object.freeze({ MODEL_ID, MODEL_SHA256, model, r455RuntimeActionFeatures,
  assertR455ActorTokenKnownness, chooseStrategicMoveR455Runtime, withR455Selector, getCompactPolicyInfo });
