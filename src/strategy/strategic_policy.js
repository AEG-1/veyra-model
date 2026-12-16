
'use strict';

// Strategic move policy v4. The move engine is separate from WPR.
// It ranks caller-certified legal actions using the combat kernel for attacks
// and explicit injected resolvers for non-attack action kinds.

const { resolveAttack, collectProcResolutionUncertainty } = __require("src/core/engine.js");
const { resolveDeterministicAttackPreview } = __require("src/strategy/deterministic_forecast.js");
const { RandomStream } = __require("src/core/random_triggers.js");
const { getSkill, skillBook } = __require("src/core/skill_rules.js");
const { resolveCombatClass } = __require("src/core/effects.js");
const { buildPublicStateValueObservation, terminalWinProbability, validateObservableOutcomeEvaluator } = __require("src/strategy/strategic_value_observation.js");
const { buildStrategicValueFeatures, FEATURE_SCHEMA: STRATEGIC_VALUE_FEATURE_SCHEMA } = __require("src/strategy/strategic_value_features.js");
const { createBranchPublicHistoryState, advanceBranchPublicHistoryState, resolveBranchValueContext } = __require("src/strategy/strategic_public_history_branch.js");
const ModelInference = __require("src/strategy/model_inference.js");
const WprInference = __require("src/strategy/wpr_model_inference.js");
const { predictActionValue } = ModelInference;
const { buildActorObservableSelectorInput } = __require("src/strategy/strategic_observation.js");
const { sha256Hex } = __require("src/core/sha256.js");
const ReceiptVerifier = __require('src/strategy/candidate_continuation_receipt_verifier.js');


const DEFAULT_WEIGHTS = Object.freeze({
  hpFraction: 1.0,
  shieldFraction: 0.30,
  aliveBonus: 0.15,
  resourceFraction: 0.0,
  dotDamageFraction: 0.0,
  poisonTurnPenalty: 0.0,
  bleedStackTurnPenalty: 0.0,
  burnTurnPenalty: 0.0,
  stunTurnPenalty: 0.0,
  debuffCountPenalty: 0.0,
  terminalWinBonus: 1000.0
});

function finite(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${label} must be finite`);
  return value;
}

function idKey(value) {
  if (value == null || String(value).trim() === '') throw new TypeError('combatant/action ID is required');
  return String(value);
}

function normalizeRoster(roster) {
  if (!Array.isArray(roster) || roster.length < 2) throw new TypeError('state.combatants must contain at least two combatants');
  const ids = new Set();
  const sides = new Set();
  for (const unit of roster) {
    if (!unit || typeof unit !== 'object' || Array.isArray(unit)) throw new TypeError('each combatant must be an object');
    const key = idKey(unit.id);
    if (ids.has(key)) throw new TypeError(`duplicate combatant id: ${key}`);
    ids.add(key);
    if (unit.side == null || String(unit.side).trim() === '') throw new TypeError(`combatant ${key} is missing side`);
    sides.add(String(unit.side));
    if (typeof unit.alive !== 'boolean') throw new TypeError(`combatant ${key} needs explicit alive state`);
  }
  if (sides.size !== 2) throw new TypeError(`strategic move policy requires exactly two sides; received ${sides.size}`);
  return roster;
}

function findUnit(roster, id, label) {
  const key = idKey(id);
  const unit = roster.find(row => String(row.id) === key);
  if (!unit) throw new RangeError(`${label} ${key} is not in the supplied roster`);
  return unit;
}

function unitStatusLoad(unit) {
  const num = value => Number.isFinite(Number(value)) ? Math.max(0, Number(value)) : 0;
  const dotOwnerStartTicksApplied = unit.dotOwnerStartTicksApplied === true;
  const ownerStartConsumed = dotOwnerStartTicksApplied ? 1 : 0;
  return {
    poisonTurns: num(unit.poisonTurns),
    poisonTicksRemaining: Math.max(0, num(unit.poisonTurns) - ownerStartConsumed),
    bleedStackTurns: num(unit.bleedStacks) * num(unit.bleedTurns),
    bleedTicksRemaining: Math.max(0, num(unit.bleedTurns) - ownerStartConsumed),
    burnTurns: num(unit.burnTurns),
    burnTicksRemaining: Math.max(0, num(unit.burnTurns) - ownerStartConsumed),
    dotOwnerStartTicksApplied,
    stunTurns: (() => {
      let descriptor;
      try {
        descriptor = Object.getOwnPropertyDescriptor(unit, 'stunTurns');
      } catch (_reflectionError) {
        const error = new TypeError('Stun status state is not inspectable by the material evaluator');
        error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
        error.field = 'stunTurns';
        error.reason = 'reflection_failure';
        throw error;
      }
      return descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value')
        && Number.isSafeInteger(descriptor.value) && descriptor.value >= 0
        ? descriptor.value : null;
    })(),
    debuffCount: Number.isFinite(unit.debuffCount)
      ? Math.max(0, unit.debuffCount)
      : (Array.isArray(unit.debuffs) ? unit.debuffs.length : 0)
      + (Array.isArray(unit.effects) ? unit.effects.filter(effect => effect && (effect.debuff === true || effect.kind === 'debuff')).length : 0),
    frostfireDamageRemaining: Array.isArray(unit.frostfireEffects)
      ? unit.frostfireEffects.reduce((sum, effect) => sum + (Number.isFinite(effect?.remainingDamage) ? Math.max(0, effect.remainingDamage) : 0), 0)
      : 0,
    timedModifierCount: Array.isArray(unit.effects) ? unit.effects.filter(effect => effect && Number(effect.turns) > 0).length : 0,
    targetMarkCount: Array.isArray(unit.targetMarks) ? unit.targetMarks.filter(mark => mark && Number(mark.turns) > 0).length : 0
  };
}

function validateMaterialWeights(weightOverrides = {}) {
  if (weightOverrides == null || typeof weightOverrides !== 'object' || Array.isArray(weightOverrides)) {
    const error = new TypeError('weightOverrides must be an object');
    error.code = 'STRATEGY_MATERIAL_WEIGHTS_INVALID';
    throw error;
  }
  const unknownWeights = Object.keys(weightOverrides).filter(key => !Object.hasOwn(DEFAULT_WEIGHTS, key));
  if (unknownWeights.length) {
    const error = new TypeError(`unknown material evaluator weights: ${unknownWeights.sort().join(', ')}`);
    error.code = 'STRATEGY_MATERIAL_WEIGHT_UNKNOWN';
    error.unknownWeights = unknownWeights.sort();
    throw error;
  }
  const weights = { ...DEFAULT_WEIGHTS, ...weightOverrides };
  for (const [name, value] of Object.entries(weights)) {
    finite(value, `weights.${name}`);
    if (value < 0) throw new RangeError(`weights.${name} cannot be negative`);
  }
  return weights;
}

function validateWeightedStatusInputs(unit, weights) {
  const required = new Set();
  if (weights.poisonTurnPenalty > 0 || weights.dotDamageFraction > 0) required.add('poisonTurns');
  if (weights.bleedStackTurnPenalty > 0 || weights.dotDamageFraction > 0) {
    required.add('bleedStacks');
    required.add('bleedTurns');
  }
  if (weights.burnTurnPenalty > 0 || weights.dotDamageFraction > 0) required.add('burnTurns');
  if (weights.stunTurnPenalty > 0) required.add('stunTurns');
  if (weights.dotDamageFraction > 0) {
    required.add('frostfireEffects');
    required.add('dotOwnerStartTicksApplied');
  }

  const missingFields = [];
  const invalidFields = [];
  for (const field of required) {
    let descriptor;
    try {
      descriptor = Object.getOwnPropertyDescriptor(unit, field);
    } catch (_reflectionError) {
      if (field === 'stunTurns') {
        const error = new TypeError('Stun status state is not inspectable by the material evaluator');
        error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
        error.field = 'stunTurns';
        error.reason = 'reflection_failure';
        throw error;
      }
      invalidFields.push(field + '.reflection_failure');
      continue;
    }
    if (!descriptor) {
      if (field === 'stunTurns') {
        const error = new TypeError('Stun status state requires an own data counter');
        error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
        error.field = 'stunTurns';
        error.reason = 'missing_own_data';
        throw error;
      }
      missingFields.push(field);
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(descriptor, 'value')) {
      if (field === 'stunTurns') {
        const error = new TypeError('Stun status state requires an own data counter');
        error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
        error.field = 'stunTurns';
        error.reason = 'accessor';
        throw error;
      }
      invalidFields.push(field);
      continue;
    }
    const value = descriptor.value;
    if (field === 'stunTurns' && (!Number.isSafeInteger(value) || value < 0)) {
      const error = new TypeError('Stun status state requires a nonnegative safe-integer counter');
      error.code = 'STRATEGY_STUN_STATUS_STATE_INVALID';
      error.field = 'stunTurns';
      error.reason = 'invalid_value';
      throw error;
    }
    if (field === 'frostfireEffects') {
      if (!Array.isArray(value)) invalidFields.push(field);
      else value.forEach((effect, index) => {
        if (!effect || typeof effect !== 'object' || !Number.isFinite(effect.remainingDamage)
            || effect.remainingDamage < 0) invalidFields.push(field + '[' + index + '].remainingDamage');
      });
    } else if (field === 'dotOwnerStartTicksApplied') {
      if (typeof value !== 'boolean') invalidFields.push(field);
    } else if (!Number.isFinite(value) || value < 0) {
      invalidFields.push(field);
    }
  }

  if (weights.debuffCountPenalty > 0) {
    const explicitCount = Object.hasOwn(unit, 'debuffCount');
    const arraysComplete = Array.isArray(unit.debuffs) && Array.isArray(unit.effects);
    if (!explicitCount && !arraysComplete) missingFields.push('debuffCount (or both debuffs and effects arrays)');
    else if (explicitCount && (!Number.isFinite(unit.debuffCount) || unit.debuffCount < 0)) invalidFields.push('debuffCount');
    else if (!explicitCount && (!unit.debuffs.every(row => row && typeof row === 'object')
        || !unit.effects.every(row => row && typeof row === 'object'))) invalidFields.push('debuffs/effects');
  }

  if (missingFields.length || invalidFields.length) {
    const error = new TypeError(`material evaluator has incomplete weighted status inputs for ${unit.id}`);
    error.code = 'STRATEGY_MATERIAL_STATUS_INPUT_INCOMPLETE';
    error.unitId = String(unit.id);
    error.missingFields = missingFields;
    error.invalidFields = invalidFields;
    throw error;
  }
}

function evaluateMaterialState(roster, perspectiveSide, weightOverrides = {}) {
  const weights = validateMaterialWeights(weightOverrides);
  const rows = roster.map(unit => {
    if (weights.poisonTurnPenalty > 0 || weights.bleedStackTurnPenalty > 0
        || weights.burnTurnPenalty > 0 || weights.stunTurnPenalty > 0
        || weights.debuffCountPenalty > 0 || weights.dotDamageFraction > 0) {
      validateWeightedStatusInputs(unit, weights);
    }
    const maxHP = finite(unit.maxHP, `unit ${unit.id}.maxHP`);
    const hp = finite(unit.hp, `unit ${unit.id}.hp`);
    const shield = finite(unit.shield ?? 0, `unit ${unit.id}.shield`);
    if (maxHP <= 0 || hp < 0 || hp > maxHP || shield < 0 || unit.alive !== (hp > 0)) {
      throw new RangeError(`invalid material state for unit ${unit.id}`);
    }
    const resourceMax = Number.isFinite(unit.resourceMax) && unit.resourceMax > 0 ? unit.resourceMax : 100;
    const rawResource = unit.resource == null ? 0 : finite(unit.resource, `unit ${unit.id}.resource`);
    if (rawResource < 0 || rawResource > resourceMax) throw new RangeError(`invalid resource state for unit ${unit.id}`);
    const status = unitStatusLoad(unit);
    // Potential amount only: this is not a guarantee that every future tick occurs.
    // It uses the established 1%-maxHP Poison/Burn/Bleed amount formulas and
    // exact remaining Frostfire ledger, but not an unvalidated global scheduler.
    status.dotDamagePotential = unit.alive
      ? Math.round(maxHP * 0.01) * (status.poisonTicksRemaining + status.burnTicksRemaining)
        + Math.round(maxHP * 0.01 * Math.max(0, Number(unit.bleedStacks) || 0)) * status.bleedTicksRemaining
        + status.frostfireDamageRemaining
      : 0;
    const components = {
      hp: (hp / maxHP) * weights.hpFraction,
      shield: (shield / maxHP) * weights.shieldFraction,
      alive: unit.alive ? weights.aliveBonus : 0,
      resource: (rawResource / resourceMax) * weights.resourceFraction,
      statusPenalty: status.poisonTurns * weights.poisonTurnPenalty
        + status.bleedStackTurns * weights.bleedStackTurnPenalty
        + status.burnTurns * weights.burnTurnPenalty
        + status.stunTurns * weights.stunTurnPenalty
        + status.debuffCount * weights.debuffCountPenalty
        + (status.dotDamagePotential / maxHP) * weights.dotDamageFraction
    };
    const value = components.hp + components.shield + components.alive + components.resource - components.statusPenalty;
    const sign = String(unit.side) === String(perspectiveSide) ? 1 : -1;
    return {
      id: unit.id,
      side: unit.side,
      class: resolveCombatClass(unit) || unit.class || null,
      alive: unit.alive,
      hpFraction: hp / maxHP,
      shieldFraction: shield / maxHP,
      resourceFraction: rawResource / resourceMax,
      status,
      components,
      signedValue: sign * value
    };
  });
  const livingSides = new Set(roster.filter(unit => unit.alive && unit.hp > 0).map(unit => String(unit.side)));
  let terminal = null;
  let terminalValue = 0;
  if (livingSides.size === 1) {
    const winningSide = [...livingSides][0];
    terminal = { status: 'side_eliminated', winningSide };
    terminalValue = winningSide === String(perspectiveSide) ? weights.terminalWinBonus : -weights.terminalWinBonus;
  } else if (livingSides.size === 0) {
    terminal = { status: 'simultaneous_elimination', winner: null };
  }
  const materialValue = rows.reduce((sum, row) => sum + row.signedValue, 0);
  return { score: materialValue + terminalValue, materialValue, terminalValue, terminal, weights, units: rows };
}

function scoreRoster(roster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, publicTurnContext = null) {
  if (outcomeEvaluator != null) {
    const evaluator = validateObservableOutcomeEvaluator(outcomeEvaluator);
    const terminalProbability = terminalWinProbability(roster, perspectiveSide);
    if (terminalProbability != null) {
      return {
        score: terminalProbability,
        evaluator: 'observable_win_probability_candidate',
        qualification: 'candidate_value_model_not_competitive_validated',
        breakdown: {
          modelId: evaluator.id,
          modelVersion: evaluator.version,
          terminal: true,
          exactTerminalProbability: terminalProbability
        }
      };
    }
    const combinedContext = publicTurnContext && typeof publicTurnContext === 'object'
      && (Object.hasOwn(publicTurnContext, 'turnContext')
        || Object.hasOwn(publicTurnContext, 'decisionContext')
        || Object.hasOwn(publicTurnContext, 'publicHistoryContext'));
    const turnContext = combinedContext ? (publicTurnContext.turnContext ?? null) : publicTurnContext;
    const decisionContext = combinedContext ? (publicTurnContext.decisionContext ?? null) : null;
    const publicHistoryContext = combinedContext ? (publicTurnContext.publicHistoryContext ?? null) : null;
    const observation = buildPublicStateValueObservation(roster, perspectiveSide, turnContext, decisionContext, publicHistoryContext);
    const features = buildStrategicValueFeatures(observation);
    const probability = finite(evaluator.evaluate(structuredClone(observation), {
      perspectiveSide: 'self',
      target: 'probability_of_eventual_match_win',
      observationSchema: observation.schema,
      featureSchema: STRATEGIC_VALUE_FEATURE_SCHEMA,
      features: structuredClone(features)
    }), 'outcome evaluator probability');
    if (probability < 0 || probability > 1) {
      const error = new RangeError('observable outcome evaluator must return a probability in [0,1]');
      error.code = 'STRATEGIC_OUTCOME_PROBABILITY_OUT_OF_RANGE';
      error.probability = probability;
      throw error;
    }
    return {
      score: probability,
      evaluator: 'observable_win_probability_candidate',
      qualification: 'candidate_value_model_not_competitive_validated',
      breakdown: {
        modelId: evaluator.id,
        modelVersion: evaluator.version,
        terminal: false,
        probability,
        calibrationStatus: evaluator.calibrationStatus || 'uncalibrated'
      }
    };
  }
  if (typeof stateEvaluator === 'function') {
    // Legacy compatibility only. This callback receives full simulator state,
    // so it is not an actor-safe/public-state value-model contract.
    const score = finite(stateEvaluator(structuredClone(roster), perspectiveSide), 'stateEvaluator result');
    return {
      score,
      evaluator: 'legacy_full_state_callback',
      qualification: 'unqualified_legacy_full_state_callback',
      breakdown: null
    };
  }
  const breakdown = evaluateMaterialState(roster, perspectiveSide, weights);
  return {
    score: breakdown.score,
    evaluator: 'material_heuristic_v2_reference',
    qualification: 'heuristic_reference_only_not_win_probability',
    breakdown
  };
}

function describeEvaluator(stateEvaluator, outcomeEvaluator) {
  if (outcomeEvaluator != null) {
    const evaluator = validateObservableOutcomeEvaluator(outcomeEvaluator);
    return {
      name: 'observable_win_probability_candidate',
      qualification: 'candidate_value_model_not_competitive_validated',
      id: evaluator.id,
      version: evaluator.version,
      calibrationStatus: evaluator.calibrationStatus || 'uncalibrated'
    };
  }
  if (typeof stateEvaluator === 'function') {
    return {
      name: 'legacy_full_state_callback',
      qualification: 'unqualified_legacy_full_state_callback',
      id: null,
      version: null
    };
  }
  return {
    name: 'material_heuristic_v2_reference',
    qualification: 'heuristic_reference_only_not_win_probability',
    id: null,
    version: null
  };
}

function resolvePublicValueContext(provider, roster, metadata = {}) {
  if (provider == null) return null;
  if (typeof provider !== 'function') throw new TypeError('valueContextProvider must be a function');
  const supplied = provider(structuredClone(roster), structuredClone(metadata));
  if (supplied == null) return null;
  if (typeof supplied !== 'object' || Array.isArray(supplied)) {
    throw new TypeError('valueContextProvider must return a public turn/decision/history context object or null');
  }
  return supplied;
}

function normalizeAction(action, expectedActorId = null) {
  if (!action || typeof action !== 'object' || Array.isArray(action)) throw new TypeError('each legal action must be an object');
  const actorId = idKey(action.actorId ?? expectedActorId);
  if (expectedActorId != null && actorId !== idKey(expectedActorId)) {
    throw new TypeError(`legal action actor ${actorId} does not match requested actor ${expectedActorId}`);
  }
  const targetId = action.targetId == null ? null : idKey(action.targetId);
  const targetIds = action.targetIds == null ? [] : action.targetIds.map(id => idKey(id));
  const skillInput = typeof action.skill === 'string' ? { name: action.skill } : action.skill;
  if (!skillInput || typeof skillInput !== 'object' || typeof skillInput.name !== 'string' || !skillInput.name.trim()) {
    throw new TypeError(`action ${actorId} requires skill.name`);
  }
  if (!skillBook().skills[skillInput.name]) {
    const error = new TypeError(`unknown skill ${skillInput.name}; strategic policy will not invent a generic attack formula`);
    error.code = 'UNKNOWN_SKILL';
    throw error;
  }
  const skill = getSkill(skillInput.name, skillInput);
  if (!skill.kind) throw new TypeError(`action ${actorId} skill ${skill.name} has no modeled action kind`);
  if (skill.kind === 'atk' && targetId == null) throw new TypeError(`attack action ${actorId}:${skill.name} requires targetId`);
  const turnBonus = action.turnBonus == null ? 1 : finite(action.turnBonus, 'action.turnBonus');
  if (turnBonus < 0) throw new RangeError('action.turnBonus cannot be negative');
  const procConfig = action.procConfig == null ? [] : action.procConfig;
  if (!Array.isArray(procConfig)) throw new TypeError('action.procConfig must be an array');
  if (action.outcomeStatus != null) {
    if (action.outcomeStatus !== 'unresolved'
        || typeof action.outcomeReasonCode !== 'string' || !action.outcomeReasonCode.trim()
        || !Array.isArray(action.outcomeUnresolvedInputs) || action.outcomeUnresolvedInputs.length === 0
        || action.outcomeUnresolvedInputs.some(value => typeof value !== 'string' || !value.trim())
        || new Set(action.outcomeUnresolvedInputs).size !== action.outcomeUnresolvedInputs.length
        || typeof action.outcomeEvidence !== 'string' || !action.outcomeEvidence.trim()) {
      throw new TypeError('action outcomeStatus requires a complete unresolved-outcome reason, input list and evidence');
    }
  }
  return {
    ...action,
    actorId,
    targetId,
    targetIds,
    skill,
    turnBonusDeclared: Object.prototype.hasOwnProperty.call(action, 'turnBonus'),
    turnBonus,
    modifiers: action.modifiers || {},
    procConfig,
    // A resource transition is explicit: not every action is assumed to emit +25.
    resourceTransitionDeclared: Object.prototype.hasOwnProperty.call(action, 'resourceTransition'),
    resourceTransition: Object.prototype.hasOwnProperty.call(action, 'resourceTransition') ? action.resourceTransition : null,
    eventKey: action.eventKey || `strategic-policy:${actorId}:${skill.name}:${targetId ?? 'self'}`
  };
}

function validateResolverState(beforeRoster, afterRoster, action) {
  normalizeRoster(afterRoster);
  if (afterRoster.length !== beforeRoster.length) throw new TypeError(`resolver for ${action.skill.name} changed roster size`);
  const beforeById = new Map(beforeRoster.map(unit => [String(unit.id), unit]));
  for (const after of afterRoster) {
    const before = beforeById.get(String(after.id));
    if (!before) throw new TypeError(`resolver for ${action.skill.name} introduced combatant ${after.id}`);
    if (String(before.side) !== String(after.side)) throw new TypeError(`resolver for ${action.skill.name} changed side ownership for ${after.id}`);
    if (!Number.isFinite(after.hp) || !Number.isFinite(after.maxHP) || after.maxHP <= 0
        || after.hp < 0 || after.hp > after.maxHP || after.alive !== (after.hp > 0)) {
      throw new TypeError(`resolver for ${action.skill.name} returned invalid HP/alive state for ${after.id}`);
    }
  }
  if (beforeById.size !== afterRoster.length) throw new TypeError(`resolver for ${action.skill.name} omitted a combatant`);
  return afterRoster;
}

function prepareDeterministicTokenTransition(roster, action) {
  const transition = action.tokenTransition;
  if (transition == null) return null;
  if (!transition || typeof transition !== 'object' || Array.isArray(transition)) {
    throw new TypeError(`action ${action.skill.name} tokenTransition must be an object`);
  }
  const required = ['cost', 'gain', 'max', 'costPhase', 'gainPhase', 'gainOnlyIfActorAlive'];
  const missing = required.filter(key => !Object.hasOwn(transition, key));
  if (missing.length) throw new TypeError(`action ${action.skill.name} tokenTransition missing ${missing.join(', ')}`);
  for (const key of ['cost', 'gain', 'max']) {
    if (!Number.isSafeInteger(transition[key]) || transition[key] < 0) {
      throw new TypeError(`action ${action.skill.name} tokenTransition.${key} must be a nonnegative safe integer`);
    }
  }
  if (transition.max <= 0 || !['before_action', 'after_action'].includes(transition.costPhase)
      || transition.gainPhase !== 'after_action' || typeof transition.gainOnlyIfActorAlive !== 'boolean') {
    throw new TypeError(`action ${action.skill.name} tokenTransition phases, cap or survival policy are invalid`);
  }
  if (transition.cost !== Number(action.skill.cost || 0)) {
    throw new TypeError(`action ${action.skill.name} tokenTransition cost does not match its canonical skill cost`);
  }
  const beforeActor = findUnit(roster, action.actorId, 'token-ledger actor');
  if (!Number.isSafeInteger(beforeActor.tokens) || !Number.isSafeInteger(beforeActor.tokensMax)
      || beforeActor.tokensMax !== transition.max || beforeActor.tokens < transition.cost
      || beforeActor.tokens > transition.max) {
    throw new RangeError(`actor ${action.actorId} has invalid or unaffordable token state for ${action.skill.name}`);
  }
  const executionRoster = structuredClone(roster);
  const executionActor = findUnit(executionRoster, action.actorId, 'token-ledger execution actor');
  const afterCost = beforeActor.tokens - transition.cost;
  if (transition.costPhase === 'before_action') executionActor.tokens = afterCost;
  return {
    executionRoster,
    ledger: {
      actorId: String(action.actorId),
      skillName: action.skill.name,
      before: beforeActor.tokens,
      afterCost,
      cost: transition.cost,
      gain: transition.gain,
      max: transition.max,
      costPhase: transition.costPhase,
      gainPhase: transition.gainPhase,
      gainOnlyIfActorAlive: transition.gainOnlyIfActorAlive,
      evidence: action.tokenTransitionEvidence ?? null
    }
  };
}

function settleDeterministicTokenTransition(afterState, ledger) {
  if (!ledger) return null;
  const afterActor = findUnit(afterState, ledger.actorId, 'post-action token-ledger actor');
  const expectedAtSettlement = ledger.costPhase === 'before_action' ? ledger.afterCost : ledger.before;
  if (afterActor.tokens !== expectedAtSettlement) {
    const error = new Error(`${ledger.skillName} resolver changed the actor token ledger outside its declared ${ledger.costPhase} transition`);
    error.code = 'STRATEGY_DETERMINISTIC_TOKEN_LEDGER_CONFLICT';
    error.expected = expectedAtSettlement;
    error.actual = afterActor.tokens;
    throw error;
  }
  const gainAllowed = !ledger.gainOnlyIfActorAlive || afterActor.alive === true;
  const requestedGain = gainAllowed ? ledger.gain : 0;
  const unclamped = ledger.afterCost + requestedGain;
  const finalTokens = Math.min(ledger.max, unclamped);
  afterActor.tokens = finalTokens;
  return {
    settled: true,
    actorId: ledger.actorId,
    skillName: ledger.skillName,
    before: ledger.before,
    cost: ledger.cost,
    costPhase: ledger.costPhase,
    gainPhase: ledger.gainPhase,
    afterCost: ledger.afterCost,
    requestedGain: ledger.gain,
    gainAllowed,
    appliedGain: finalTokens - ledger.afterCost,
    overflow: Math.max(0, unclamped - ledger.max),
    after: finalTokens,
    max: ledger.max,
    evidence: ledger.evidence
  };
}

function resolveDeterministicAction(roster, actionInput, actionResolvers = {}, ply = 0) {
  const action = normalizeAction(actionInput);
  if (action.outcomeStatus === 'unresolved') {
    const error = new Error(`cannot simulate ${action.skill.name}: its action legality is known but its outcome mechanics are unresolved`);
    error.code = 'STRATEGY_ACTION_OUTCOME_UNRESOLVED';
    error.skillName = action.skill.name;
    error.reasonCode = action.outcomeReasonCode;
    error.unresolvedInputs = action.outcomeUnresolvedInputs.slice();
    throw error;
  }
  const tokenContext = prepareDeterministicTokenTransition(roster, action);
  const executionRoster = tokenContext ? tokenContext.executionRoster : roster;
  const attacker = findUnit(executionRoster, action.actorId, 'actor');
  if (!attacker.alive || attacker.hp <= 0) throw new RangeError(`actor ${action.actorId} is not alive`);

  if (action.skill.kind === 'atk') {
    const defender = findUnit(executionRoster, action.targetId, 'target');
    if (!defender.alive || defender.hp <= 0) throw new RangeError(`target ${action.targetId} is not alive`);
    if (String(attacker.side) === String(defender.side)) throw new TypeError('attack target must be on the opposing side');
    let preview;
    try {
      preview = resolveDeterministicAttackPreview({
        attacker,
        defender,
        skill: action.skill,
        turnBonus: action.turnBonus,
        modifiers: action.modifiers,
        procConfig: action.procConfig,
        combatants: executionRoster,
        resourceTransition: action.resourceTransition,
        riderOutcomes: action.riderOutcomes || {},
        eventKey: action.eventKey
      });
    } catch (error) {
      // Keep the public deterministic-forecast validator strict. Strategic
      // Move may preserve a missing/accessor Stun counter as a typed candidate
      // blocker instead of leaking the validator error through the decision UI.
      if (error?.code !== 'STRATEGY_MECHANIC_STATE_INVALID'
          || error.field !== 'stunTurns') throw error;
      const unitRole = String(error.unitId) === String(action.actorId) ? 'attacker'
        : String(error.unitId) === String(action.targetId) ? 'defender' : 'combatant';
      const unavailable = new Error('deterministic attack forecast is unavailable because current Stun state is not inspectable');
      unavailable.code = 'STRATEGY_MECHANICS_INPUT_UNAVAILABLE';
      unavailable.reasonCode = 'stun_status_state_unknown';
      unavailable.unresolvedInputs = [unitRole + '.stunTurns'];
      unavailable.inputValidation = {
        status: 'unavailable',
        code: error.code,
        field: error.field,
        reason: error.reason || 'unknown',
        unitRole,
        unitId: error.unitId ?? null
      };
      throw unavailable;
    }
    if (preview.status === 'unavailable') {
      const error = new Error('deterministic attack forecast is unavailable because current Stun state is not inspectable');
      error.code = 'STRATEGY_MECHANICS_INPUT_UNAVAILABLE';
      error.reasonCode = preview.reasonCode;
      error.unresolvedInputs = preview.unresolvedInputs.slice();
      error.inputValidation = preview.inputValidation;
      throw error;
    }
    const afterState = preview.afterState.combatants;
    const tokenTransition = settleDeterministicTokenTransition(afterState, tokenContext?.ledger);
    const procResolutionUncertainty = collectProcResolutionUncertainty(preview.result?.procs);
    return { action, preview, afterState, kind: 'attack', tokenTransition, procResolutionUncertainty };
  }

  const resolver = actionResolvers[action.skill.name] || actionResolvers[action.skill.kind];
  if (typeof resolver !== 'function') {
    const error = new TypeError(`no validated action resolver supplied for ${action.skill.kind} skill ${action.skill.name}`);
    error.code = 'UNSUPPORTED_ACTION_KIND';
    error.actionKind = action.skill.kind;
    error.skillName = action.skill.name;
    throw error;
  }
  const inputState = tokenContext ? executionRoster : structuredClone(roster);
  const output = resolver({
    state: inputState,
    action: structuredClone(action),
    actor: findUnit(inputState, action.actorId, 'resolver actor'),
    target: action.targetId == null ? null : findUnit(inputState, action.targetId, 'resolver target'),
    targetIds: action.targetIds == null ? [] : action.targetIds.map(id => idKey(id)),
    ply
  });
  if (!output || typeof output !== 'object' || !Array.isArray(output.afterState)) {
    throw new TypeError(`resolver for ${action.skill.name} must return { afterState: fullCombatantRoster }`);
  }
  const afterState = validateResolverState(executionRoster, output.afterState, action);
  const tokenTransition = settleDeterministicTokenTransition(afterState, tokenContext?.ledger);
  const resolverOutput = { events: output.events ?? null, uncertainty: output.uncertainty ?? [] };
  if (!Array.isArray(resolverOutput.uncertainty)) throw new TypeError(`resolver for ${action.skill.name} uncertainty must be an array`);
  return {
    action,
    preview: { result: null, luckInputs: null },
    afterState,
    kind: action.skill.kind,
    resolverOutput,
    tokenTransition,
    procResolutionUncertainty: []
  };
}

function knownLuckContract(action, roster) {
  const actor = findUnit(roster, action.actorId, 'actor');
  const defender = findUnit(roster, action.targetId, 'target');
  const skill = getSkill(action.skill.name, action.skill);
  const critKnown = Boolean(skill.riders?.forceCrit) || actor.critChance != null;
  const retaliationCritKnown = defender.retaliationCritChance != null;
  const resolvedClass = resolveCombatClass(defender);
  const evadeKnown = resolvedClass === 'Assassin'
    ? (defender.evadeChance != null || Number.isFinite(defender.resource))
    : (resolvedClass != null || defender.evadeChance != null);
  const procKnown = action.procCatalogComplete === true
    && action.procConfig.every(proc => proc && typeof proc === 'object' && proc.chance != null && Number.isFinite(Number(proc.chance)));
  return {
    complete: critKnown && retaliationCritKnown && evadeKnown && procKnown,
    channels: { critical: critKnown, retaliationCritical: retaliationCritKnown, evasion: evadeKnown, procInventory: procKnown },
    reason: [
      ...(!critKnown ? ['attacker critical probability missing'] : []),
      ...(!retaliationCritKnown ? ['retaliation-critical probability missing'] : []),
      ...(!evadeKnown ? ['evasion probability missing'] : []),
      ...(!procKnown ? ['complete eligible-proc inventory/probabilities not supplied'] : [])
    ]
  };
}

function sampleLuck({ roster, action, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, valueContextProvider, rootValueContext, publicHistoryBranchProjector, samples, seed }) {
  if (samples <= 0) return { status: 'not_requested', samples: 0, rankingEligible: false };
  const contract = knownLuckContract(action, roster);
  const values = [];
  let targetKills = 0;
  let actorDeaths = 0;
  const unknown = new Set();
  for (let i = 0; i < samples; i += 1) {
    // Sampled attack branches must use the same token timing as the
    // deterministic branch and full-match runner. Otherwise an after_action
    // cost/gain can be absent from the sampled utility even though the report
    // presents it as a comparable counterfactual outcome.
    const rootScenario = structuredClone(roster);
    const tokenContext = prepareDeterministicTokenTransition(rootScenario, action);
    const scenario = tokenContext ? tokenContext.executionRoster : rootScenario;
    const attacker = findUnit(scenario, action.actorId, 'actor');
    const defender = findUnit(scenario, action.targetId, 'target');
    const result = resolveAttack({
      attacker,
      defender,
      skill: action.skill,
      turnBonus: action.turnBonus,
      rng: new RandomStream((seed + i) >>> 0),
      eventKey: 'strategic-policy-common-random-numbers',
      modifiers: action.modifiers,
      procConfig: action.procConfig,
      combatants: scenario,
      resourceTransition: action.resourceTransition,
      riderOutcomes: action.riderOutcomes || {}
    });
    settleDeterministicTokenTransition(scenario, tokenContext?.ledger);
    for (const label of result.uncertainty || []) unknown.add(label);
    for (const label of collectProcResolutionUncertainty(result.procs)) unknown.add(label);
    const branchHistoryState = advanceBranchPublicHistoryState(createBranchPublicHistoryState(rootValueContext),
      publicHistoryBranchProjector, branchHistoryTransition({
        stage: 'sampled_action_outcome', beforeState: roster, afterState: scenario,
        action, resolved: { kind: 'attack', preview: { result }, events: [] },
        schedulerEvents: [], scenarioIndex: i, ply: 0
      }));
    const publicTurnContext = resolveBranchValueContext(valueContextProvider, scenario, {
      stage: 'sampled_action_outcome', action: actionLineItem(action), scenarioIndex: i, perspectiveSide
    }, branchHistoryState);
    values.push(scoreRoster(scenario, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, publicTurnContext).score);
    if (defender.alive === false || defender.hp <= 0) targetKills += 1;
    if (attacker.alive === false || attacker.hp <= 0) actorDeaths += 1;
  }
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.length > 1
    ? values.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / (values.length - 1)
    : 0;
  const sd = Math.sqrt(variance);
  const se = sd / Math.sqrt(values.length);
  return {
    status: contract.complete ? 'complete_for_declared_luck_channels' : 'partial_luck_contract',
    samples,
    channels: contract.channels,
    missing: contract.reason,
    unknownObservedAtRuntime: [...unknown],
    expectedUtility: contract.complete && unknown.size === 0 ? mean : null,
    conditionalMeanAssumingUnknownChannelsInactive: !contract.complete || unknown.size > 0 ? mean : null,
    standardDeviation: sd,
    standardError: se,
    normal95Interval: [mean - 1.96 * se, mean + 1.96 * se],
    targetKillRate: targetKills / samples,
    actorDeathRate: actorDeaths / samples,
    rankingEligible: contract.complete && unknown.size === 0,
    randomization: 'common_random_numbers_by_sample_index'
  };
}

function buildUnitDeltas(beforeRoster, afterRoster) {
  const afterById = new Map(afterRoster.map(unit => [String(unit.id), unit]));
  return beforeRoster.map(before => {
    const after = afterById.get(String(before.id));
    return {
      id: before.id,
      side: before.side,
      class: resolveCombatClass(before) || before.class || null,
      hpDelta: after.hp - before.hp,
      shieldDelta: (after.shield || 0) - (before.shield || 0),
      resourceDelta: (after.resource || 0) - (before.resource || 0),
      aliveBefore: before.alive,
      aliveAfter: after.alive,
      killed: before.alive && !after.alive,
      revived: !before.alive && after.alive,
      statusBefore: {
        poisonTurns: before.poisonTurns || 0,
        burnTurns: before.burnTurns || 0,
        bleedStacks: before.bleedStacks || 0,
        bleedTurns: before.bleedTurns || 0,
        stunTurns: before.stunTurns || 0,
        targetMarks: Array.isArray(before.targetMarks) ? before.targetMarks.length : 0,
        timedEffects: Array.isArray(before.effects) ? before.effects.length : 0,
        frostfireDamageRemaining: Array.isArray(before.frostfireEffects) ? before.frostfireEffects.reduce((sum, effect) => sum + (Number(effect.remainingDamage) || 0), 0) : 0
      },
      statusAfter: {
        poisonTurns: after.poisonTurns || 0,
        burnTurns: after.burnTurns || 0,
        bleedStacks: after.bleedStacks || 0,
        bleedTurns: after.bleedTurns || 0,
        stunTurns: after.stunTurns || 0,
        targetMarks: Array.isArray(after.targetMarks) ? after.targetMarks.length : 0,
        timedEffects: Array.isArray(after.effects) ? after.effects.length : 0,
        frostfireDamageRemaining: Array.isArray(after.frostfireEffects) ? after.frostfireEffects.reduce((sum, effect) => sum + (Number(effect.remainingDamage) || 0), 0) : 0
      }
    };
  });
}

function branchHistoryTransition({ stage, beforeState, afterState, action, resolved, schedulerEvents = [], scenarioIndex = null, ply = 0 }) {
  return {
    stage,
    ply,
    scenarioIndex,
    action: actionLineItem(action),
    kind: resolved?.kind ?? action?.skill?.kind ?? 'unknown',
    // These are internal simulator outputs passed only to the trusted history
    // projector. The outcome model receives only its separately sanitized view.
    resolverEvents: structuredClone(resolved?.events ?? resolved?.resolverOutput?.events ?? []),
    attackResult: resolved?.preview?.result == null ? null : structuredClone(resolved.preview.result),
    schedulerEvents: structuredClone(schedulerEvents ?? []),
    beforeState: structuredClone(beforeState),
    afterState: structuredClone(afterState)
  };
}

function buildActionReport(roster, perspectiveSide, action, resolved, weights, stateEvaluator, outcomeEvaluator, valueContextProvider, luckSamples, seed, rootLegalActions = [], rootValueContext = null, publicHistoryBranchProjector = null) {
  const beforeContext = rootValueContext ?? resolvePublicValueContext(valueContextProvider, roster, {
    stage: 'before_action', action: actionLineItem(action), ply: 0, activeActorId: action.actorId,
    legalActionCount: rootLegalActions.length, legalActions: rootLegalActions, perspectiveSide
  });
  const rootHistoryState = createBranchPublicHistoryState(beforeContext);
  const afterHistoryState = advanceBranchPublicHistoryState(rootHistoryState, publicHistoryBranchProjector,
    branchHistoryTransition({ stage: 'after_action_before_scheduler', beforeState: roster,
      afterState: resolved.afterState, action, resolved, schedulerEvents: [], ply: 1 }));
  const afterContext = resolveBranchValueContext(valueContextProvider, resolved.afterState, {
    stage: 'after_action_before_scheduler', action: actionLineItem(action), ply: 1,
    activeActorId: action.actorId, perspectiveSide
  }, afterHistoryState);
  const before = scoreRoster(roster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, beforeContext);
  const after = scoreRoster(resolved.afterState, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, afterContext);
  const actorBefore = findUnit(roster, action.actorId, 'actor');
  const actorAfter = findUnit(resolved.afterState, action.actorId, 'actor');
  const targetBefore = action.targetId == null ? null : findUnit(roster, action.targetId, 'target');
  const targetAfter = targetBefore == null ? null : findUnit(resolved.afterState, action.targetId, 'target');
  const unitDeltas = buildUnitDeltas(roster, resolved.afterState);
  const deterministicDelta = after.score - before.score;

  if (resolved.kind === 'attack') {
    const { preview } = resolved;
    const result = preview.result;
    const luck = sampleLuck({ roster, action, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, valueContextProvider, rootValueContext, publicHistoryBranchProjector, samples: luckSamples, seed });
    const classMatchup = {
      actorClass: resolveCombatClass(actorBefore) || actorBefore.class,
      targetClass: resolveCombatClass(targetBefore) || targetBefore.class,
      skillFamily: action.skill.family,
      actorSide: actorBefore.side,
      targetSide: targetBefore.side,
      interpretation: 'Class-specific rules are applied by the deterministic combat kernel; no generic class-only bonus is invented.'
    };
    const attackValue = Number(actorBefore.attackCore || 0) + Number(actorBefore.attackEquipment || 0) + Number(actorBefore.petAttackContribution || 0);
    const defenseValue = Number(targetBefore.defenseCore || 0) + Number(targetBefore.defenseEquipment || 0) + Number(targetBefore.petDefenseContribution || 0);
    const statMatchup = {
      attacker: {
        attackCore: actorBefore.attackCore,
        attackEquipment: actorBefore.attackEquipment,
        petAttackContribution: actorBefore.petAttackContribution,
        aggregateListedAttack: attackValue,
        clashScore: result.clash.attackerScore
      },
      defender: {
        defenseCore: targetBefore.defenseCore,
        defenseEquipment: targetBefore.defenseEquipment,
        petDefenseContribution: targetBefore.petDefenseContribution,
        aggregateListedDefense: defenseValue,
        clashScore: result.clash.defenderScore
      },
      attackerWonClash: result.clash.attackerWins,
      defenseWonClash: result.clash.defenseWins,
      clashMargin: result.clash.attackerScore - result.clash.defenderScore,
      listedAttackToDefenseRatio: defenseValue > 0 ? attackValue / defenseValue : null,
      armorPenetration: result.armor.penetration,
      defenderArmorChannelsAfterPenetration: result.armor.defenderChannels.used
    };
    const luckMatchup = {
      attackerCriticalChance: preview.luckInputs.attackerCritChanceEffective,
      targetEvasionChance: preview.luckInputs.defenderEvadeChanceEffective,
      targetRetaliationCriticalChance: preview.luckInputs.defenderRetaliationCritChanceEffective,
      attackerCriticalDamageMultiplier: preview.luckInputs.attackerCritMultiplierEffective,
      targetRetaliationCriticalDamageMultiplier: preview.luckInputs.defenderRetaliationCritMultiplierEffective,
      comparison: 'Offensive critical opportunity is distinct from target evasion and retaliation critical risk.'
    };
    const stateDelta = {
      targetHpLost: Math.max(0, targetBefore.hp - targetAfter.hp),
      targetShieldDelta: (targetAfter.shield || 0) - (targetBefore.shield || 0),
      actorHpLost: Math.max(0, actorBefore.hp - actorAfter.hp),
      actorShieldDelta: (actorAfter.shield || 0) - (actorBefore.shield || 0),
      targetKilled: targetBefore.alive && !targetAfter.alive,
      actorDied: actorBefore.alive && !actorAfter.alive,
      actorResourceBefore: actorBefore.resource,
      actorResourceAfter: actorAfter.resource,
      resourceEvent: result.resourceEvent,
      riderEvents: result.riderEvents,
      procEvents: result.procs,
      expiredSourceEffects: result.expiredSourceEffects,
      unitDeltas
    };
    const procResolutionUncertainty = collectProcResolutionUncertainty(result.procs);
    const ignoredFutureMechanics = [];
    if ((result.riderEvents || []).length) ignoredFutureMechanics.push('Some rider effects may require future scheduler turns to realize their full value.');
    ignoredFutureMechanics.push(...procResolutionUncertainty);
    return {
      action: { actionId: action.actionId ?? action.id ?? null, actorId: action.actorId, targetId: action.targetId,
        skill: action.skill.name, kind: action.skill.kind, turnBonus: action.turnBonus,
        mode: action.mode ?? null, variant: action.variant ?? null },
      deterministic: {
        utilityBefore: before.score,
        utilityAfter: after.score,
        utilityDelta: deterministicDelta,
        evaluator: after.evaluator,
        targetDamage: result.damage.target,
        retaliationDamage: result.damage.retaliation,
        classMatchup,
        statMatchup,
        stateDelta,
        tokenTransition: resolved.tokenTransition ?? null,
        rankingEligible: procResolutionUncertainty.length === 0,
        procResolutionUncertainty,
        unpricedFutureEffects: ignoredFutureMechanics
      },
      luck: {
        inputs: preview.luckInputs,
        matchup: luckMatchup,
        sampling: luck,
        separatedFromDeterministicUtility: true
      },
      _afterState: resolved.afterState
    };
  }

  return {
    action: {
      actorId: action.actorId,
      targetId: action.targetId,
      targetIds: action.targetIds || [],
      skill: action.skill.name,
      kind: action.skill.kind,
      actionId: action.actionId ?? action.id ?? null,
      mode: action.mode ?? null,
      variant: action.variant ?? null
    },
    deterministic: {
      utilityBefore: before.score,
      utilityAfter: after.score,
      utilityDelta: deterministicDelta,
      evaluator: after.evaluator,
      classMatchup: {
        actorClass: resolveCombatClass(actorBefore) || actorBefore.class || null,
        targetClasses: (action.targetIds.length ? action.targetIds : (action.targetId == null ? [] : [action.targetId]))
          .map(id => findUnit(roster, id, 'target')).map(unit => resolveCombatClass(unit) || unit.class || null),
        actionKind: action.skill.kind,
        interpretation: 'Resolved by the caller-supplied action resolver; no attack-class formula is assumed.'
      },
      statMatchup: null,
      stateDelta: {
        actorHpDelta: actorAfter.hp - actorBefore.hp,
        unitDeltas,
        resolverEvents: resolved.resolverOutput?.events ?? null
      },
      tokenTransition: resolved.tokenTransition ?? null,
      unpricedFutureEffects: resolved.resolverOutput?.uncertainty || []
    },
    luck: {
      inputs: null,
      matchup: null,
      sampling: { status: 'not_applicable_to_deterministic_non_attack_resolver', samples: 0, rankingEligible: false },
      separatedFromDeterministicUtility: true
    },
    _afterState: resolved.afterState
  };
}

function assertDeterministicProcOutcomesResolved(resolved, label) {
  const uncertainty = Array.isArray(resolved?.procResolutionUncertainty)
    ? resolved.procResolutionUncertainty : [];
  if (!uncertainty.length) return;
  const error = new Error(label + ' contains unresolved proc outcomes: ' + uncertainty.join(', '));
  error.code = 'STRATEGY_UNRESOLVED_MECHANICS';
  error.uncertainty = uncertainty.slice();
  throw error;
}

function hasTerminalSideOutcome(roster) {
  const living = new Set(roster.filter(unit => unit.alive && unit.hp > 0).map(unit => String(unit.side)));
  return living.size <= 1;
}

function validateScheduledState(beforeRoster, afterRoster, action) {
  const checked = validateResolverState(beforeRoster, afterRoster, action);
  for (const unit of checked) {
    if (unit.shield != null && (!Number.isFinite(unit.shield) || unit.shield < 0)) {
      throw new TypeError(`scheduler returned invalid shield for ${unit.id}`);
    }
    if (unit.resource != null) {
      const max = Number.isFinite(unit.resourceMax) && unit.resourceMax > 0 ? unit.resourceMax : 100;
      if (!Number.isFinite(unit.resource) || unit.resource < 0 || unit.resource > max) {
        throw new TypeError(`scheduler returned invalid resource for ${unit.id}`);
      }
    }
    if (unit.tokens != null) {
      const max = Number.isFinite(unit.tokensMax) && unit.tokensMax > 0 ? unit.tokensMax : null;
      if (typeof unit.tokens !== 'number' || !Number.isFinite(unit.tokens) || unit.tokens < 0
          || (max != null && unit.tokens > max)) {
        throw new TypeError(`scheduler returned invalid tokens for ${unit.id}`);
      }
    }
  }
  return checked;
}

function actionLineItem(action) {
  return {
    actionId: action.actionId ?? action.id ?? null,
    actorId: action.actorId,
    targetId: action.targetId,
    targetIds: action.targetIds || [],
    skill: action.skill.name,
    kind: action.skill.kind,
    mode: action.mode ?? null,
    variant: action.variant ?? null
  };
}

function structuralUnitRef(roster, id) {
  const index = roster.findIndex(unit => String(unit.id) === String(id));
  if (index < 0) return null;
  const unit = roster[index];
  const position = Number.isInteger(unit.position) ? unit.position
    : Number.isInteger(unit.slot) ? unit.slot : index + 1;
  return `${String(unit.side)}:${position}`;
}

// In partial-observation mode, event history and action handles must not leak
// hidden formula fields, sampled RNG, or persistent participant identifiers.
function projectPartialEvent(event, roster) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) return null;
  const publicFields = [
    'type', 'phase', 'turnNo', 'actorSide', 'actorPosition', 'actorClass',
    'skillName', 'targetSide', 'targetPosition', 'targetClass', 'resultType',
    'result', 'amount', 'damage', 'heal', 'effectName', 'stacks', 'turns'
  ];
  const projected = {};
  for (const field of publicFields) {
    const value = event[field];
    if (typeof value === 'string' || typeof value === 'boolean'
        || (typeof value === 'number' && Number.isFinite(value))) projected[field] = value;
  }
  const actorRef = structuralUnitRef(roster, event.actorId);
  const targetRef = structuralUnitRef(roster, event.targetId);
  if (actorRef) projected.actorRef = actorRef;
  if (targetRef) projected.targetRef = targetRef;
  if (!projected.skillName && typeof event.skill === 'string') projected.skillName = event.skill;
  else if (!projected.skillName && typeof event.skill?.name === 'string') projected.skillName = event.skill.name;
  if (!projected.effectName && typeof event.effect === 'string') projected.effectName = event.effect;
  return Object.keys(projected).length ? projected : null;
}

function projectPartialEvents(events, roster) {
  return Array.isArray(events) ? events.map(event => projectPartialEvent(event, roster)).filter(Boolean) : [];
}

function projectPartialTurnObservation(turnObservation, roster) {
  const turn = turnObservation && typeof turnObservation === 'object' ? turnObservation : {};
  return {
    events: projectPartialEvents(turn.events, roster),
    skippedActorRefs: Array.isArray(turn.skippedActorIds)
      ? turn.skippedActorIds.map(id => structuralUnitRef(roster, id)).filter(Boolean)
      : []
  };
}

function isForbiddenPartialObservationKey(key) {
  const compact = String(key).replace(/[^a-z0-9]/gi, '').toLowerCase();
  const deliberateVisibleNames = new Set([
    'skill', 'skillname', 'effectname', 'actorknownskills', 'publichistory',
    'attackcore', 'attackequipment', 'petattackcontribution', 'petattackraw',
    'defensecore', 'defenseequipment', 'petdefensecontribution', 'petdefenseraw',
    'critchance', 'critmultiplier', 'retaliationcritchance', 'retaliationcritmultiplier',
    'evadechance', 'backstabpenetration', 'outgoingmultiplier', 'damagetakenmultiplier'
  ]);
  if (deliberateVisibleNames.has(compact)) return false;
  const tokens = String(key).replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const forbidden = new Set([
    'id', 'player', 'playerid', 'userid', 'username', 'displayname', 'name',
    'level', 'rank', 'profile', 'elo', 'rating', 'skills', 'skillinventory',
    'equippedskills', 'loadout', 'build', 'signature', 'equipment', 'gear',
    'pet', 'pets', 'inventory', 'history'
  ]);
  return tokens.some(token => forbidden.has(token))
    || ['id', 'actorid', 'targetid', 'playerid', 'userid'].includes(compact);
}

function assertSafePartialObservation(value, label = 'observation', seen = new WeakSet()) {
  if (!value || typeof value !== 'object') return;
  if (seen.has(value)) throw new TypeError(`${label} must not contain circular references`);
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertSafePartialObservation(item, `${label}[${index}]`, seen));
  } else {
    for (const [key, item] of Object.entries(value)) {
      if (isForbiddenPartialObservationKey(key)) {
        const error = new TypeError(`${label} contains forbidden partial-observation field ${key}`);
        error.code = 'STRATEGY_OBSERVATION_LEAK';
        error.field = key;
        throw error;
      }
      assertSafePartialObservation(item, `${label}.${key}`, seen);
    }
  }
  seen.delete(value);
}

function projectPartialAction(action, index, roster) {
  const skillName = typeof action.skill === 'string' ? action.skill : action.skill?.name;
  const projected = {
    handle: `candidate:${index}`,
    skill: typeof skillName === 'string' ? skillName : null,
    kind: action.kind ?? action.skill?.kind ?? 'attack',
    targetRef: structuralUnitRef(roster, action.targetId),
    targetRefs: Array.isArray(action.targetIds)
      ? action.targetIds.map(id => structuralUnitRef(roster, id)).filter(Boolean)
      : []
  };
  for (const field of ['mode', 'variant', 'targetCount', 'cost', 'tokenCost', 'resourceCost']) {
    const value = action[field] ?? action.skill?.[field];
    if (typeof value === 'string' || typeof value === 'boolean'
        || (typeof value === 'number' && Number.isFinite(value))) projected[field] = value;
  }
  return projected;
}

function scenarioSeed(baseSeed, scenarioIndex) {
  let x = (baseSeed ^ Math.imul(scenarioIndex + 1, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

function stableSerialize(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stableSerialize(value[key])}`).join(',')}}`;
  }
  if (value === undefined) return '"<undefined>"';
  const encoded = JSON.stringify(value);
  return encoded === undefined ? JSON.stringify(String(value)) : encoded;
}

function normalizeTransitionOutput(output, label) {
  const afterState = Array.isArray(output) ? output : output?.afterState;
  if (!Array.isArray(afterState)) throw new TypeError(`${label} must return a combatant roster or { afterState: roster }`);
  const uncertainty = Array.isArray(output) ? [] : (output?.uncertainty ?? []);
  if (!Array.isArray(uncertainty)) throw new TypeError(`${label}.uncertainty must be an array`);
  return { afterState, events: Array.isArray(output) ? null : (output?.events ?? null), uncertainty };
}

function rejectUnresolvedMechanics(uncertainty, label) {
  if (!uncertainty.length) return;
  const error = new Error(`${label} contains unresolved mechanics: ${uncertainty.join(', ')}`);
  error.code = 'STRATEGY_UNRESOLVED_MECHANICS';
  error.uncertainty = uncertainty.slice();
  throw error;
}

function pairedDifference(candidateValues, leaderValues) {
  const count = Math.min(candidateValues.length, leaderValues.length);
  if (count === 0) return { count: 0, mean: null, standardError: null, upper95: null };
  const differences = [];
  for (let index = 0; index < count; index += 1) differences.push(candidateValues[index] - leaderValues[index]);
  const mean = differences.reduce((sum, value) => sum + value, 0) / count;
  const variance = count > 1
    ? differences.reduce((sum, value) => sum + ((value - mean) ** 2), 0) / (count - 1)
    : 0;
  const standardError = Math.sqrt(variance / count);
  return { count, mean, standardError, upper95: mean + 1.96 * standardError };
}

/**
 * Sampled stochastic multi-ply move selection with non-anticipating decisions.
 *
 * Every root candidate is evaluated on the same scenario seeds. Crucially,
 * future decision nodes are grouped by public state + public history. A single
 * action is selected for all scenarios in an information set using their
 * average continuation value; future random draws are never exposed to the
 * chooser before the action is selected. This avoids scenario-wise clairvoyant
 * minimax, which would overstate the value of moves that exploit future luck.
 *
 * transitionAction must resolve the complete action, including all sampled
 * chance events and state costs. advanceState owns exact between-action
 * scheduling. `events` returned by either callback must contain only outcomes
 * observable to the combatants; do not put hidden RNG draws in public events.
 * turnProvider must be deterministic from the supplied public state/history.
 *
 * If an information set has fewer than minimumInfoSetScenarios samples, this
 * implementation fails closed. It does not choose a move using one lucky
 * continuation sample. The caller can increase maxScenarios or later supply a
 * separately validated continuation policy for low-support states.
 */
async function chooseStrategicMoveStochastic({
  state,
  actorId,
  legalActions,
  transitionAction,
  turnProvider,
  advanceState,
  weights = {},
  stateEvaluator = null,
  outcomeEvaluator = null,
  valueContextProvider = null,
  publicHistoryBranchProjector = null,
  maxPlies = 4,
  maxScenarios = 256,
  minimumInfoSetScenarios = 4,
  informationMode = null,
  observationKeyProvider = null,
  decisionModeProvider = null,
  policyActionProvider = null,
  nodeBudget = 250000,
  randomSeed = 20261105,
  yieldEvery = 8,
  yieldControl = () => new Promise(resolve => setTimeout(resolve, 0))
}) {
  const roster = normalizeRoster(state && state.combatants);
  const actor = findUnit(roster, actorId, 'actor');
  if (!actor.alive || actor.hp <= 0) throw new RangeError(`actor ${actorId} is not alive`);
  if (!Array.isArray(legalActions) || legalActions.length === 0) throw new TypeError('legalActions must be a nonempty array');
  if (typeof transitionAction !== 'function') throw new TypeError('transitionAction is required for stochastic search');
  if (!Number.isInteger(maxPlies) || maxPlies < 1 || maxPlies > 16) throw new RangeError('maxPlies must be an integer in [1,16]');
  if (maxPlies > 1 && (typeof turnProvider !== 'function' || typeof advanceState !== 'function')) {
    throw new TypeError('multi-ply stochastic search requires turnProvider and advanceState callbacks');
  }
  if (!Number.isInteger(maxScenarios) || maxScenarios < 2 || maxScenarios > 100000) throw new RangeError('maxScenarios must be in [2,100000]');
  if (!Number.isInteger(minimumInfoSetScenarios) || minimumInfoSetScenarios < 2 || minimumInfoSetScenarios > maxScenarios) {
    throw new RangeError('minimumInfoSetScenarios must be in [2,maxScenarios]');
  }
  if (!['full_information', 'partial_observation'].includes(informationMode)) {
    throw new TypeError('informationMode must be explicitly set to full_information or partial_observation');
  }
  if (stateEvaluator != null && outcomeEvaluator != null) {
    throw new TypeError('use either legacy stateEvaluator or public outcomeEvaluator, not both');
  }
  if (outcomeEvaluator != null) validateObservableOutcomeEvaluator(outcomeEvaluator);
  if (valueContextProvider != null && typeof valueContextProvider !== 'function') throw new TypeError('valueContextProvider must be a function');
  if (publicHistoryBranchProjector != null && typeof publicHistoryBranchProjector !== 'function') throw new TypeError('publicHistoryBranchProjector must be a function');
  if (observationKeyProvider != null && typeof observationKeyProvider !== 'function') throw new TypeError('observationKeyProvider must be a function');
  if (informationMode === 'partial_observation' && typeof observationKeyProvider !== 'function') {
    throw new TypeError('partial_observation mode requires observationKeyProvider');
  }
  if (informationMode === 'full_information' && observationKeyProvider != null) {
    throw new TypeError('full_information mode must not supply an observationKeyProvider; use partial_observation instead');
  }
  if (decisionModeProvider != null && typeof decisionModeProvider !== 'function') throw new TypeError('decisionModeProvider must be a function');
  if (policyActionProvider != null && typeof policyActionProvider !== 'function') throw new TypeError('policyActionProvider must be a function');
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1) throw new RangeError('nodeBudget must be a positive integer');
  if (!Number.isInteger(randomSeed)) throw new TypeError('randomSeed must be an integer');
  if (!Number.isInteger(yieldEvery) || yieldEvery < 1) throw new RangeError('yieldEvery must be a positive integer');
  if (typeof yieldControl !== 'function') throw new TypeError('yieldControl must be a function');

  const actions = legalActions.map(action => normalizeAction(action, actorId));
  const unresolvedActions = actions.filter(action => action.outcomeStatus === 'unresolved');
  if (unresolvedActions.length) {
    const error = new Error('stochastic search cannot rank candidates with unresolved action outcomes');
    error.code = 'STRATEGY_ACTION_OUTCOME_UNRESOLVED';
    error.unresolvedSkillNames = [...new Set(unresolvedActions.map(action => action.skill.name))];
    throw error;
  }
  const perspectiveSide = String(actor.side);
  const rootValueContext = resolvePublicValueContext(valueContextProvider, roster, {
    stage: 'stochastic_root_before_action', ply: 0, activeActorId: actorId,
    legalActionCount: actions.length, legalActions: actions, perspectiveSide
  });
  const rootBranchHistoryState = createBranchPublicHistoryState(rootValueContext);
  const branchHistoryStats = { projected: 0, invalidated: 0, unavailable: 0 };
  const candidates = actions.map((action, index) => ({ index, action, samples: [], nodes: 0, continuationDecisions: [] }));
  const scenarioIndices = Array.from({ length: maxScenarios }, (_, index) => index);
  // Scheduler state is initialized once from the pre-root-action state and then
  // cloned into every paired scenario/candidate branch. This is essential for
  // cycle-frozen eligibility: a root Revive must not retroactively add its
  // target to the already-open turn cycle.
  const initialSchedulerState = (maxPlies > 1 && typeof turnProvider === 'function'
      && typeof turnProvider.initializeState === 'function')
    ? turnProvider.initializeState(structuredClone(roster), {
      rootActorId: String(actorId), currentTurnActorId: String(actorId),
      state: structuredClone(state), perspectiveSide
    })
    : null;
  let nodesUsed = 0;
  let transitionsSinceYield = 0;
  let yieldCount = 0;
  let informationSets = 0;
  let minimumObservedInfoSet = Infinity;

  async function cooperativeYield() {
    transitionsSinceYield += 1;
    if (transitionsSinceYield >= yieldEvery) {
      transitionsSinceYield = 0;
      yieldCount += 1;
      await yieldControl();
    }
  }

  async function applyAction(currentRoster, action, scenario, ply, lastAction) {
    nodesUsed += 1;
    if (nodesUsed > nodeBudget) {
      const error = new Error(`stochastic strategic search exceeded node budget ${nodeBudget}`);
      error.code = 'STRATEGY_NODE_BUDGET_EXCEEDED';
      throw error;
    }
    const actorKey = String(action.actorId);
    const scenarioStream = new RandomStream(scenarioSeed(randomSeed >>> 0, scenario));
    const rng = scenarioStream.fork(`action:${ply}:${actorKey}`);
    const eventKey = `paired-scenario:${scenario}:ply:${ply}:actor:${actorKey}`;
    const output = transitionAction(structuredClone(currentRoster), structuredClone(action), {
      rng, eventKey, scenarioIndex: scenario, ply,
      lastAction: lastAction ? structuredClone(lastAction) : null
    });
    const normalized = normalizeTransitionOutput(output, `transitionAction for ${action.skill.name}`);
    rejectUnresolvedMechanics(normalized.uncertainty, `transitionAction for ${action.skill.name}`);
    const afterState = validateScheduledState(currentRoster, normalized.afterState, action);
    await cooperativeYield();
    return { afterState, events: normalized.events };
  }

  async function advance(currentRoster, action, resolved, scenario, ply, schedulerState = null) {
    const scenarioStream = new RandomStream(scenarioSeed(randomSeed >>> 0, scenario));
    const rng = scenarioStream.fork(`advance:${ply}:${String(action.actorId)}`);
    const output = advanceState(structuredClone(currentRoster), {
      action: structuredClone(action),
      resolution: { events: resolved.events },
      schedulerState: schedulerState == null ? null : structuredClone(schedulerState),
      scenarioIndex: scenario, ply, nextPly: ply + 1,
      rng, eventKey: `paired-scenario:${scenario}:advance:${ply}:${String(action.actorId)}`
    });
    const normalized = normalizeTransitionOutput(output, 'advanceState');
    rejectUnresolvedMechanics(normalized.uncertainty, 'advanceState');
    const afterState = validateScheduledState(currentRoster, normalized.afterState, { skill: { name: 'stochastic scheduler transition' } });
    return { afterState, events: normalized.events };
  }

  async function evaluateDecisionBatch(entries, remainingPlies, ply, decisionTrace) {
    const results = new Map();
    const groups = new Map();

    for (const entry of entries) {
      if (hasTerminalSideOutcome(entry.roster) || remainingPlies <= 0) {
        results.set(entry.scenarioIndex, scoreRoster(entry.roster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
          resolveBranchValueContext(valueContextProvider, entry.roster, { stage: 'stochastic_leaf', ply, remainingPlies, lastAction: entry.lastAction, schedulerState: entry.schedulerState, scenarioIndex: entry.scenarioIndex, perspectiveSide }, entry.branchHistoryState)).score);
        continue;
      }
      const turn = turnProvider(structuredClone(entry.roster), {
        ply, remainingPlies,
        lastAction: entry.lastAction ? structuredClone(entry.lastAction) : null,
        schedulerState: entry.schedulerState == null ? null : structuredClone(entry.schedulerState),
        publicHistoryKey: entry.historyKey,
        branchPublicHistoryContext: entry.branchHistoryState?.context == null ? null : structuredClone(entry.branchHistoryState.context),
        branchHistoryStatus: entry.branchHistoryState?.status ?? 'not_tracked'
      });
      if (!turn || typeof turn !== 'object') throw new TypeError('turnProvider must return { actorId, legalActions }, optionally preparedState, or { done: true }');
      let workingRoster = entry.roster;
      const workingSchedulerState = turn.schedulerState == null
        ? entry.schedulerState : structuredClone(turn.schedulerState);
      if (turn.preparedState != null) {
        if (!Array.isArray(turn.preparedState)) throw new TypeError('turnProvider.preparedState must be a roster array');
        workingRoster = validateScheduledState(entry.roster, turn.preparedState, { skill: { name: 'turn preparation' } });
      }
      if (turn.done === true) {
        results.set(entry.scenarioIndex, scoreRoster(workingRoster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
          resolveBranchValueContext(valueContextProvider, workingRoster, { stage: 'stochastic_done', ply, remainingPlies, lastAction: entry.lastAction, schedulerState: workingSchedulerState, scenarioIndex: entry.scenarioIndex, perspectiveSide }, entry.branchHistoryState)).score);
        continue;
      }
      const nextActorId = idKey(turn.actorId);
      const nextActor = findUnit(workingRoster, nextActorId, 'scheduled actor');
      if (!nextActor.alive || nextActor.hp <= 0) throw new RangeError(`turnProvider selected nonliving actor ${nextActorId}`);
      if (!Array.isArray(turn.legalActions) || turn.legalActions.length === 0) {
        const error = new Error(`turnProvider supplied no legal actions for ${nextActorId}; forced-pass/skip handling belongs in the scheduler`);
        error.code = 'SCHEDULED_TURN_HAS_NO_ACTIONS';
        throw error;
      }
      const nextActions = turn.legalActions.map(action => normalizeAction(action, nextActorId));
      const rawTurnObservation = {
        events: turn.events ?? null,
        skippedActorIds: turn.skippedActorIds ?? []
      };
      const partialObservation = informationMode === 'partial_observation';
      const turnObservation = partialObservation
        ? projectPartialTurnObservation(rawTurnObservation, workingRoster)
        : rawTurnObservation;
      const actionViews = partialObservation
        ? nextActions.map((action, index) => projectPartialAction(action, index, workingRoster))
        : nextActions;
      // Build the acting player's information view before asking for decision
      // mode or policy choice. The environment keeps the full hidden state for
      // outcome simulation; policies receive only the caller's observation
      // projection, public event projection and actor-visible legal-action view.
      const observation = observationKeyProvider
        ? observationKeyProvider({
          roster: structuredClone(workingRoster), actorId: nextActorId,
          legalActions: structuredClone(nextActions), publicHistoryKey: entry.historyKey,
          turnObservation: structuredClone(turnObservation)
        })
        : workingRoster;
      if (partialObservation) assertSafePartialObservation(observation);
      const actorRef = partialObservation ? structuralUnitRef(workingRoster, nextActorId) : nextActorId;
      const isRootActor = nextActorId === String(actorId);
      const decisionMode = decisionModeProvider
        ? decisionModeProvider({
          observation: structuredClone(observation),
          ...(partialObservation ? { actorRef, isRootActor } : { actorId: nextActorId }),
          side: String(nextActor.side), perspectiveSide,
          legalActions: structuredClone(actionViews), publicHistoryKey: entry.historyKey,
          turnObservation: structuredClone(turnObservation)
        })
        : (String(nextActor.side) === perspectiveSide ? 'maximize' : 'minimize');
      if (!['maximize', 'minimize', 'policy'].includes(decisionMode)) {
        throw new TypeError(`decisionModeProvider returned unsupported mode ${String(decisionMode)} for actor ${nextActorId}`);
      }
      if (decisionMode === 'policy' && typeof policyActionProvider !== 'function') {
        throw new TypeError(`actor ${nextActorId} uses policy mode but policyActionProvider was not supplied`);
      }
      const informationKey = partialObservation
        ? stableSerialize({
          observation,
          publicHistoryKey: entry.historyKey,
          legalActions: actionViews,
          decisionMode,
          turnObservation
        })
        : stableSerialize({
          observation,
          history: entry.historyKey,
          actorId: nextActorId,
          legalActions: nextActions,
          decisionMode,
          turnObservation
        });
      if (!groups.has(informationKey)) {
        groups.set(informationKey, {
          actorId: nextActorId,
          actorRef,
          isRootActor,
          actorSide: String(nextActor.side),
          actions: nextActions,
          actionViews,
          partialObservation,
          decisionMode,
          observation: structuredClone(observation),
          turnObservation,
          entries: []
        });
      }
      groups.get(informationKey).entries.push({
        ...entry, roster: workingRoster, actorId: nextActorId,
        actions: nextActions,
        schedulerState: workingSchedulerState
      });
    }

    for (const [informationKey, group] of groups) {
      const sampleCount = group.entries.length;
      informationSets += 1;
      minimumObservedInfoSet = Math.min(minimumObservedInfoSet, sampleCount);
      if (sampleCount < minimumInfoSetScenarios) {
        const error = new Error(`information set at ply ${ply} has ${sampleCount} paired scenarios; requires ${minimumInfoSetScenarios} to avoid future-luck clairvoyance`);
        error.code = 'STRATEGY_INFOSET_SAMPLE_SHORTAGE';
        error.actorId = group.actorId;
        error.ply = ply;
        error.sampleCount = sampleCount;
        error.requiredSamples = minimumInfoSetScenarios;
        throw error;
      }

      const maximize = group.decisionMode === 'maximize';
      let bestExpected = maximize ? -Infinity : Infinity;
      let bestScenarioValues = null;
      let bestAction = null;
      let bestCandidateIndex = null;
      const candidateValues = [];
      let candidateIndices = group.actions.map((_, index) => index);
      if (group.decisionMode === 'policy') {
        const selected = policyActionProvider({
          // In partial-observation mode, no participant ID or sampled hidden
          // action object is exposed. A structural candidate handle is mapped
          // back to each scenario's private native action only after selection.
          observation: structuredClone(group.observation),
          ...(group.partialObservation ? { actorRef: group.actorRef, isRootActor: group.isRootActor }
            : { actorId: group.actorId }),
          side: group.actorSide, perspectiveSide,
          legalActions: structuredClone(group.actionViews),
          publicHistoryKey: group.entries[0].historyKey,
          turnObservation: structuredClone(group.turnObservation)
        });
        let selectedIndex = -1;
        if (group.partialObservation) {
          const handle = typeof selected === 'string' ? selected
            : (selected && typeof selected === 'object' ? selected.handle : null);
          const match = typeof handle === 'string' ? /^candidate:(\d+)$/.exec(handle) : null;
          selectedIndex = match ? Number(match[1]) : -1;
        } else {
          const selectedAction = typeof selected === 'string' || typeof selected === 'number'
            ? group.actions.find(action => String(action.actionId ?? action.id ?? '') === String(selected))
            : group.actions.find(action => stableSerialize(actionLineItem(action))
              === stableSerialize(actionLineItem(normalizeAction(selected, group.actorId))));
          selectedIndex = group.actions.indexOf(selectedAction);
        }
        if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= group.actions.length) {
          throw new RangeError(`policyActionProvider selected an action not present in legalActions for ${group.actorRef ?? group.actorId}`);
        }
        candidateIndices = [selectedIndex];
      }

      for (const candidateIndex of candidateIndices) {
        const representativeAction = group.actions[candidateIndex];
        const childEntries = [];
        const scenarioActions = [];
        for (const entry of group.entries) {
          // The information-set key compares structural action views, not raw
          // IDs. Use the matching scenario-local action so different internal
          // participant IDs cannot cause the first scenario's action to be
          // applied to another scenario's roster.
          const action = entry.actions?.[candidateIndex] ?? representativeAction;
          scenarioActions.push(action);
          const resolved = await applyAction(entry.roster, action, entry.scenarioIndex, ply, entry.lastAction);
          const advanced = await advance(
            resolved.afterState, action, resolved, entry.scenarioIndex, ply, entry.schedulerState
          );
          const nextHistory = group.partialObservation
            ? stableSerialize({
              previous: entry.historyKey,
              turn: group.turnObservation,
              action: projectPartialAction(action, candidateIndex, entry.roster),
              actionEvents: projectPartialEvents(resolved.events, advanced.afterState),
              advanceEvents: projectPartialEvents(advanced.events, advanced.afterState)
            })
            : stableSerialize({
              previous: entry.historyKey,
              turn: group.turnObservation,
              action: actionLineItem(action),
              actionEvents: resolved.events,
              advanceEvents: advanced.events
            });
          const nextBranchHistoryState = advanceBranchPublicHistoryState(entry.branchHistoryState,
            publicHistoryBranchProjector, branchHistoryTransition({
              stage: 'stochastic_branch_transition', beforeState: entry.roster,
              afterState: advanced.afterState, action, resolved,
              schedulerEvents: advanced.events, scenarioIndex: entry.scenarioIndex, ply
            }));
          if (nextBranchHistoryState.status === 'branch_history_projected') branchHistoryStats.projected += 1;
          else if (nextBranchHistoryState.status === 'invalidated_no_branch_projector') branchHistoryStats.invalidated += 1;
          else if (nextBranchHistoryState.status === 'projector_declined_branch' || nextBranchHistoryState.status === 'no_history_available' || nextBranchHistoryState.status === 'history_continuity_lost') branchHistoryStats.unavailable += 1;
          childEntries.push({
            scenarioIndex: entry.scenarioIndex,
            roster: advanced.afterState,
            lastAction: actionLineItem(action),
            schedulerState: entry.schedulerState == null ? null : structuredClone(entry.schedulerState),
            historyKey: nextHistory,
            branchHistoryState: nextBranchHistoryState
          });
        }
        const childValues = await evaluateDecisionBatch(childEntries, remainingPlies - 1, ply + 1, decisionTrace);
        const values = group.entries.map(entry => childValues.get(entry.scenarioIndex));
        const expected = values.reduce((sum, value) => sum + finite(value, 'continuation utility'), 0) / values.length;
        candidateValues.push({
          action: group.partialObservation
            ? projectPartialAction(representativeAction, candidateIndex, group.entries[0].roster)
            : actionLineItem(representativeAction),
          expectedUtility: expected
        });
        if (bestScenarioValues == null || (maximize ? expected > bestExpected : expected < bestExpected)) {
          bestExpected = expected;
          bestScenarioValues = values;
          bestAction = representativeAction;
          bestCandidateIndex = candidateIndex;
        }
      }

      decisionTrace.push({
        ply,
        ...(group.partialObservation ? { actorRef: group.actorRef } : { actorId: group.actorId }),
        side: group.actorSide, decisionMode: group.decisionMode,
        scenarioCount: sampleCount,
        chosenAction: group.partialObservation
          ? projectPartialAction(bestAction, bestCandidateIndex, group.entries[0].roster)
          : actionLineItem(bestAction),
        candidateValues,
        informationKey
      });
      group.entries.forEach((entry, index) => results.set(entry.scenarioIndex, bestScenarioValues[index]));
    }

    return results;
  }

  async function evaluateCandidateBatch(candidate) {
    const entries = [];
    const leafValues = new Map();
    const decisionTrace = [];
    for (const scenario of scenarioIndices) {
      const resolved = await applyAction(roster, candidate.action, scenario, 0, null);
      const branchSchedulerState = initialSchedulerState == null
        ? null : structuredClone(initialSchedulerState);
      if (maxPlies === 1 || hasTerminalSideOutcome(resolved.afterState)) {
        const branchHistoryState = advanceBranchPublicHistoryState(rootBranchHistoryState,
          publicHistoryBranchProjector, branchHistoryTransition({
            stage: 'stochastic_root_action', beforeState: roster, afterState: resolved.afterState,
            action: candidate.action, resolved, schedulerEvents: [], scenarioIndex: scenario, ply: 0
          }));
        if (branchHistoryState.status === 'branch_history_projected') branchHistoryStats.projected += 1;
        else if (branchHistoryState.status === 'invalidated_no_branch_projector') branchHistoryStats.invalidated += 1;
        else if (branchHistoryState.status === 'projector_declined_branch' || branchHistoryState.status === 'no_history_available' || branchHistoryState.status === 'history_continuity_lost') branchHistoryStats.unavailable += 1;
        leafValues.set(scenario, scoreRoster(resolved.afterState, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
          resolveBranchValueContext(valueContextProvider, resolved.afterState, { stage: 'stochastic_root_after_action', ply: 1, lastAction: actionLineItem(candidate.action), scenarioIndex: scenario, perspectiveSide }, branchHistoryState)).score);
      } else {
        const advanced = await advance(
          resolved.afterState, candidate.action, resolved, scenario, 0, branchSchedulerState
        );
        const branchHistoryState = advanceBranchPublicHistoryState(rootBranchHistoryState,
          publicHistoryBranchProjector, branchHistoryTransition({
            stage: 'stochastic_root_action_and_scheduler', beforeState: roster,
            afterState: advanced.afterState, action: candidate.action, resolved,
            schedulerEvents: advanced.events, scenarioIndex: scenario, ply: 0
          }));
        if (branchHistoryState.status === 'branch_history_projected') branchHistoryStats.projected += 1;
        else if (branchHistoryState.status === 'invalidated_no_branch_projector') branchHistoryStats.invalidated += 1;
        else if (branchHistoryState.status === 'projector_declined_branch' || branchHistoryState.status === 'no_history_available' || branchHistoryState.status === 'history_continuity_lost') branchHistoryStats.unavailable += 1;
        entries.push({
          scenarioIndex: scenario,
          roster: advanced.afterState,
          lastAction: actionLineItem(candidate.action),
          schedulerState: branchSchedulerState,
          branchHistoryState,
          historyKey: informationMode === 'partial_observation'
            ? stableSerialize({
              rootAction: projectPartialAction(candidate.action, candidate.index, roster),
              actionEvents: projectPartialEvents(resolved.events, advanced.afterState),
              advanceEvents: projectPartialEvents(advanced.events, advanced.afterState)
            })
            : stableSerialize({
              rootAction: actionLineItem(candidate.action),
              actionEvents: resolved.events,
              advanceEvents: advanced.events
            })
        });
      }
    }
    const continuationValues = entries.length
      ? await evaluateDecisionBatch(entries, maxPlies - 1, 1, decisionTrace)
      : new Map();
    const values = scenarioIndices.map(scenario => {
      const value = leafValues.has(scenario) ? leafValues.get(scenario) : continuationValues.get(scenario);
      return finite(value, `scenario utility for ${candidate.action.skill.name}`);
    });
    return { values, decisionTrace };
  }

  // Fixed, paired scenario suite: every root action sees the exact same draws.
  // A later adaptive extension must use independent policy-selection and
  // evaluation scenarios; re-optimizing continuation actions on each small
  // batch would leak sample luck into the policy itself.
  for (const candidate of candidates) {
    const beforeNodes = nodesUsed;
    const evaluated = await evaluateCandidateBatch(candidate);
    candidate.samples = evaluated.values;
    candidate.nodes = nodesUsed - beforeNodes;
    candidate.continuationDecisions = evaluated.decisionTrace;
  }

  const mean = candidate => candidate.samples.reduce((sum, value) => sum + value, 0) / candidate.samples.length;
  const chosen = candidates.reduce((best, item) => mean(item) > mean(best) ? item : best, candidates[0]);
  const ranked = candidates.slice().sort((a, b) => mean(b) - mean(a));
  const reports = ranked.map(candidate => {
    const values = candidate.samples;
    const average = mean(candidate);
    const variance = values.length > 1
      ? values.reduce((sum, value) => sum + ((value - average) ** 2), 0) / (values.length - 1)
      : 0;
    const sd = Math.sqrt(variance);
    return {
      action: actionLineItem(candidate.action),
      expectedUtility: average,
      standardDeviation: sd,
      standardError: sd / Math.sqrt(values.length),
      scenarios: values.length,
      nodes: candidate.nodes,
      pairedVsChosen: candidate === chosen ? { count: values.length, mean: 0, standardError: 0, upper95: 0 }
        : pairedDifference(values, chosen.samples)
    };
  });

  return {
    task: 'strategic_move_selection',
    modelVersion: 'strategic_move_policy_v6_observation_safe_nonanticipating_search',
    scope: 'paired_nonanticipating_stochastic_multi_ply_search',
    perspective: { actorId, side: actor.side },
    search: {
      status: 'completed', mode: 'information_set_sampled_expectiminimax_with_common_random_numbers',
      maxPlies, scenariosBudget: maxScenarios, scenariosCompleted: maxScenarios,
      minimumInfoSetScenarios, minimumObservedInfoSetScenarios: Number.isFinite(minimumObservedInfoSet) ? minimumObservedInfoSet : null,
      informationSets, nodesUsed, nodeBudget, yieldCount,
      adaptiveAllocation: 'fixed paired scenario suite; adaptive continuation fitting deferred until independent policy/evaluation samples are implemented',
      randomization: 'common random numbers by scenario, ply and actor; future decisions share one action per observable state/history information set',
      informationModel: informationMode === 'partial_observation'
        ? 'caller_supplied_observation_projection' : 'explicit_full_information_opt_in',
      actorModels: decisionModeProvider ? 'caller_supplied_maximize_minimize_or_policy' : 'same_side_cooperative_opponent_adversarial',
      nonAnticipation: 'future random draws are not exposed to a decision node before action selection'
    },
    evaluator: describeEvaluator(stateEvaluator, outcomeEvaluator).name,
    evaluatorQualification: describeEvaluator(stateEvaluator, outcomeEvaluator).qualification,
    evaluatorModel: describeEvaluator(stateEvaluator, outcomeEvaluator),
    valueContext: valueContextProvider ? 'caller_supplied_public_turn_context' : 'not_supplied',
    publicHistoryBranching: {
      rootHistorySupplied: rootBranchHistoryState.rootHistorySupplied,
      projectorSupplied: publicHistoryBranchProjector != null,
      projectedTransitions: branchHistoryStats.projected,
      invalidatedTransitions: branchHistoryStats.invalidated,
      unavailableTransitions: branchHistoryStats.unavailable,
      rule: 'a supplied root history is never reused after a simulated transition; it must be reprojected per branch or becomes unavailable'
    },
    rankedActions: reports,
    chosenAction: chosen.action,
    chosenScore: mean(chosen),
    continuationPolicy: chosen.continuationDecisions.map(({ informationKey, ...decision }) => decision),
    chosenDecisionBasis: 'paired_nonanticipating_stochastic_multi_ply_expectiminimax'
  };
}

/**
 * Search a continuation from one already-resolved root action. The caller
 * supplies the authoritative turn/legal-action provider and the exact
 * between-action scheduler. No initiative, status tick, expiry, or pass rule
 * is inferred by this module.
 */
function searchScheduledContinuation({
  rootRoster,
  rootAction,
  rootResolved,
  perspectiveSide,
  actionResolvers,
  weights,
  stateEvaluator,
  outcomeEvaluator,
  valueContextProvider,
  rootValueContext,
  publicHistoryBranchProjector,
  turnProvider,
  advanceState,
  maxPlies,
  budget
}) {
  const startNodes = budget.nodes;
  const rootLine = [actionLineItem(rootAction)];

  function advance(roster, action, resolved, ply, schedulerState = null) {
    const schedulerInput = structuredClone(roster);
    const schedulerOutput = advanceState(schedulerInput, {
      action: structuredClone(action),
      schedulerState: schedulerState == null ? null : structuredClone(schedulerState),
      resolution: {
        kind: resolved.kind,
        result: resolved.preview?.result ? structuredClone(resolved.preview.result) : null,
        resolverOutput: resolved.resolverOutput ? structuredClone(resolved.resolverOutput) : null
      },
      ply,
      nextPly: ply + 1
    });
    const after = Array.isArray(schedulerOutput) ? schedulerOutput : schedulerOutput?.afterState;
    if (!Array.isArray(after)) {
      throw new TypeError('advanceState must return a combatant roster or { afterState: roster }');
    }
    return {
      afterState: validateScheduledState(roster, after, action),
      events: Array.isArray(schedulerOutput) ? [] : structuredClone(schedulerOutput?.events ?? [])
    };
  }

  function branchValueContext(roster, metadata, branchHistoryState) {
    return resolveBranchValueContext(valueContextProvider, roster, metadata, branchHistoryState);
  }

  function recurse(currentRoster, remainingPlies, ply, alpha, beta, line, lastAction, schedulerState, branchHistoryState) {
    if (hasTerminalSideOutcome(currentRoster) || remainingPlies <= 0) {
      const currentEval = scoreRoster(currentRoster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
        branchValueContext(currentRoster, { stage: 'scheduled_leaf', ply, remainingPlies, lastAction, schedulerState, perspectiveSide }, branchHistoryState));
      return { score: currentEval.score, line, leaves: 1, cutoffs: 0 };
    }

    const turn = turnProvider(structuredClone(currentRoster), {
      ply,
      remainingPlies,
      lastAction: lastAction ? structuredClone(lastAction) : null,
      schedulerState: schedulerState == null ? null : structuredClone(schedulerState)
    });
    if (!turn || typeof turn !== 'object') throw new TypeError('turnProvider must return { actorId, legalActions }, optionally preparedState, or { done: true }');
    let workingRoster = currentRoster;
    const workingSchedulerState = turn.schedulerState == null
      ? schedulerState : structuredClone(turn.schedulerState);
    if (turn.preparedState != null) {
      if (!Array.isArray(turn.preparedState)) throw new TypeError('turnProvider.preparedState must be a roster array');
      workingRoster = validateScheduledState(currentRoster, turn.preparedState, { skill: { name: 'turn preparation' } });
    }
    const currentEval = scoreRoster(workingRoster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
      branchValueContext(workingRoster, { stage: 'scheduled_decision', ply, remainingPlies, lastAction, schedulerState: workingSchedulerState, activeActorId: turn.actorId ?? null, legalActionCount: Array.isArray(turn.legalActions) ? turn.legalActions.length : null, legalActions: Array.isArray(turn.legalActions) ? turn.legalActions : null, perspectiveSide }, branchHistoryState));
    if (turn.done === true) return { score: currentEval.score, line, leaves: 1, cutoffs: 0 };

    const actorId = idKey(turn.actorId);
    const actor = findUnit(workingRoster, actorId, 'scheduled actor');
    if (!actor.alive || actor.hp <= 0) throw new RangeError(`turnProvider selected nonliving actor ${actorId}`);
    if (!Array.isArray(turn.legalActions) || turn.legalActions.length === 0) {
      const error = new Error(`turnProvider supplied no legal actions for ${actorId}; forced-pass/skip handling belongs in the scheduler`);
      error.code = 'SCHEDULED_TURN_HAS_NO_ACTIONS';
      throw error;
    }

    const actions = turn.legalActions.map(action => normalizeAction(action, actorId));
    const maximize = String(actor.side) === String(perspectiveSide);
    let bestScore = maximize ? -Infinity : Infinity;
    let bestLine = line;
    let leaves = 0;
    let cutoffs = 0;

    for (const action of actions) {
      budget.nodes += 1;
      if (budget.nodes > budget.limit) {
        const error = new Error(`scheduled strategic search exceeded node budget ${budget.limit}`);
        error.code = 'STRATEGY_NODE_BUDGET_EXCEEDED';
        throw error;
      }
      const resolved = resolveDeterministicAction(workingRoster, action, actionResolvers, ply);
      assertDeterministicProcOutcomesResolved(resolved, 'scheduled search action ' + action.skill.name);
      const advanced = advance(resolved.afterState, action, resolved, ply, workingSchedulerState);
      const nextHistoryState = advanceBranchPublicHistoryState(branchHistoryState,
        publicHistoryBranchProjector, branchHistoryTransition({
          stage: 'scheduled_branch_transition', beforeState: workingRoster,
          afterState: advanced.afterState, action, resolved, schedulerEvents: advanced.events, ply
        }));
      const nextLine = [...line, actionLineItem(action)];
      const child = recurse(advanced.afterState, remainingPlies - 1, ply + 1, alpha, beta,
        nextLine, actionLineItem(action), workingSchedulerState, nextHistoryState);
      leaves += child.leaves;
      cutoffs += child.cutoffs;

      if ((maximize && child.score > bestScore) || (!maximize && child.score < bestScore)) {
        bestScore = child.score;
        bestLine = child.line;
      }
      if (maximize) alpha = Math.max(alpha, bestScore);
      else beta = Math.min(beta, bestScore);
      if (beta <= alpha) {
        cutoffs += 1;
        break;
      }
    }
    return { score: bestScore, line: bestLine, leaves, cutoffs };
  }

  // The root action itself is ply zero. Only advance the scheduler when a
  // later decision is inside the requested horizon; one-ply evaluation ends
  // immediately after the resolved root action.
  const initialSchedulerState = maxPlies > 1 && typeof turnProvider.initializeState === 'function'
    ? turnProvider.initializeState(structuredClone(rootRoster), {
      rootActorId: String(rootAction.actorId), currentTurnActorId: String(rootAction.actorId),
      state: { combatants: structuredClone(rootRoster) }, perspectiveSide
    })
    : null;
  const rootAdvanced = maxPlies === 1 ? null : advance(rootResolved.afterState, rootAction, rootResolved, 0, initialSchedulerState);
  const rootHistoryState = advanceBranchPublicHistoryState(createBranchPublicHistoryState(rootValueContext),
    publicHistoryBranchProjector, branchHistoryTransition({
      stage: 'scheduled_root_transition', beforeState: rootRoster,
      afterState: rootAdvanced?.afterState ?? rootResolved.afterState, action: rootAction,
      resolved: rootResolved, schedulerEvents: rootAdvanced?.events ?? [], ply: 0
    }));
  const continuation = maxPlies === 1
    ? { score: scoreRoster(rootResolved.afterState, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
        resolveBranchValueContext(valueContextProvider, rootResolved.afterState,
          { stage: 'scheduled_root_after_action', ply: 1, lastAction: rootLine[0], perspectiveSide }, rootHistoryState)).score,
        line: rootLine, leaves: 1, cutoffs: 0 }
    : recurse(rootAdvanced.afterState,
      maxPlies - 1, 1, -Infinity, Infinity, rootLine, rootLine[0], initialSchedulerState, rootHistoryState);
  return {
    ...continuation,
    nodes: budget.nodes - startNodes,
    totalNodes: budget.nodes,
    depth: maxPlies,
    status: 'deterministic_minimax_with_caller_scheduler'
  };
}

function searchReplies({ rootRoster, rootAction, rootResolved, perspectiveSide, replyActorIds, legalActionsProvider, actionResolvers, weights, stateEvaluator, outcomeEvaluator, valueContextProvider, rootValueContext, publicHistoryBranchProjector, nodeBudget }) {
  let nodes = 0;
  function recurse(currentRoster, ply, alpha, beta, line, branchHistoryState) {
    const currentActorId = replyActorIds[ply] ?? null;
    const currentEval = scoreRoster(currentRoster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator,
      resolveBranchValueContext(valueContextProvider, currentRoster, { stage: 'reply_search_node', ply, activeActorId: currentActorId, perspectiveSide }, branchHistoryState));
    if (hasTerminalSideOutcome(currentRoster) || ply >= replyActorIds.length) return { score: currentEval.score, line, nodes };
    const actorId = replyActorIds[ply];
    const actor = findUnit(currentRoster, actorId, 'reply actor');
    if (!actor.alive || actor.hp <= 0) return recurse(currentRoster, ply + 1, alpha, beta, line, branchHistoryState);
    const rawActions = legalActionsProvider(structuredClone(currentRoster), actorId, ply);
    if (!Array.isArray(rawActions)) throw new TypeError('legalActionsProvider must return an array');
    const actions = rawActions.map(action => normalizeAction(action, actorId));
    if (!actions.length) return recurse(currentRoster, ply + 1, alpha, beta, line, branchHistoryState);
    const maximize = String(actor.side) === String(perspectiveSide);
    let bestScore = maximize ? -Infinity : Infinity;
    let bestLine = line;
    for (const reply of actions) {
      nodes += 1;
      if (nodes > nodeBudget) {
        const error = new Error(`strategic search exceeded node budget ${nodeBudget}`);
        error.code = 'STRATEGY_NODE_BUDGET_EXCEEDED';
        throw error;
      }
      const resolved = resolveDeterministicAction(currentRoster, reply, actionResolvers, ply);
      assertDeterministicProcOutcomesResolved(resolved, 'reply search action ' + reply.skill.name);
      const nextHistoryState = advanceBranchPublicHistoryState(branchHistoryState,
        publicHistoryBranchProjector, branchHistoryTransition({
          stage: 'reply_branch_transition', beforeState: currentRoster,
          afterState: resolved.afterState, action: reply, resolved, schedulerEvents: [], ply
        }));
      const nextLine = [...line, {
        actorId: reply.actorId,
        targetId: reply.targetId,
        skill: reply.skill.name,
        kind: reply.skill.kind
      }];
      const child = recurse(resolved.afterState, ply + 1, alpha, beta, nextLine, nextHistoryState);
      if ((maximize && child.score > bestScore) || (!maximize && child.score < bestScore)) {
        bestScore = child.score;
        bestLine = child.line;
      }
      if (maximize) alpha = Math.max(alpha, bestScore);
      else beta = Math.min(beta, bestScore);
      if (beta <= alpha) break;
    }
    return { score: bestScore, line: bestLine, nodes };
  }
  const rootHistoryState = advanceBranchPublicHistoryState(createBranchPublicHistoryState(rootValueContext),
    publicHistoryBranchProjector, branchHistoryTransition({
      stage: 'reply_search_root_action', beforeState: rootRoster, afterState: rootResolved.afterState,
      action: rootAction, resolved: rootResolved, schedulerEvents: [], ply: 0
    }));
  const result = recurse(rootResolved.afterState, 0, -Infinity, Infinity, [], rootHistoryState);
  return { ...result, status: 'deterministic_reply_search', depth: replyActorIds.length };
}

/**
 * Rank caller-certified legal moves for one actor. Attack mechanics use the
 * shared deterministic kernel. Heal/revive/support kinds require injected,
 * independently validated action resolvers keyed by skill name or action kind.
 */
const STRATEGIC_MULTI_WORLD_EVALUATION_SCHEMA = 'veyra.strategic_move.multi_world_policy_evaluation.r558.v2';
const STRATEGIC_MULTI_WORLD_EVALUATION_V3_SCHEMA = 'veyra.strategic_move.multi_world_policy_evaluation.r558.v3';
const STRATEGIC_R824_CONTINUATION_RECEIPT_SCHEMA =
  'veyra.strategic_move.candidate_continuation_receipt.r824.v3';
const STRATEGIC_DECISION_POINT_IDENTITY_SCHEMA = 'veyra.strategic_move.decision_point_identity.r558.v1';
const STRATEGIC_WORLD_EVIDENCE_CLASSES = new Set([
  'observed_context', 'cross_source_inference', 'historical_inference', 'simulator_assumption'
]);

function strategicExactKeys(value, expected, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).sort().join('|') !== expected.slice().sort().join('|')) {
    throw new TypeError(`${label} must contain exactly: ${expected.join(', ')}`);
  }
}
function strategicText(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${label} must be a nonempty string`);
  return value.trim();
}
function strategicDigest(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/i.test(value)) {
    throw new TypeError(`${label} must be a SHA-256 digest`);
  }
  return value.toLowerCase();
}
function strategicDecisionCursor(cursor, label = 'decisionCursor') {
  strategicExactKeys(cursor, ['turnNo', 'actionIndex', 'eventOrder'], label);
  for (const field of ['turnNo', 'actionIndex', 'eventOrder']) {
    if (!Number.isSafeInteger(cursor[field]) || cursor[field] < 0) {
      throw new TypeError(`${label}.${field} must be a nonnegative safe integer`);
    }
  }
  return { turnNo: cursor.turnNo, actionIndex: cursor.actionIndex, eventOrder: cursor.eventOrder };
}
function strategicIdentity(identity, fields, label) {
  strategicExactKeys(identity, fields, label);
  const result = { id: strategicText(identity.id, `${label}.id`),
    version: strategicText(identity.version, `${label}.version`) };
  if (fields.includes('configSha256')) {
    result.configSha256 = strategicDigest(identity.configSha256, `${label}.configSha256`);
  }
  if (fields.includes('sourceSha256')) {
    result.sourceSha256 = strategicDigest(identity.sourceSha256, `${label}.sourceSha256`);
  }
  return result;
}
function strategicIdentityKey(identity) {
  return stableSerialize(identity);
}
function strategicWorldCellKey(worldId, policyIdentity) {
  return stableSerialize([worldId, policyIdentity.id, policyIdentity.version, policyIdentity.configSha256]);
}

function validateStrategicMoveRawProducerDecisionPoint(
  producerPoint, verifiedRootActions, label = 'R824 producer decision point'
) {
  strategicExactKeys(producerPoint, [
    'schema', 'actorId', 'side', 'decisionCursor',
    'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ], label);
  if (producerPoint.schema !== STRATEGIC_DECISION_POINT_IDENTITY_SCHEMA
      || !['ally', 'enemy'].includes(producerPoint.side)
      || typeof producerPoint.actorId !== 'string' || !producerPoint.actorId.trim()
      || !Number.isSafeInteger(producerPoint.candidateCount)
      || producerPoint.candidateCount < 1 || producerPoint.candidateCount > 256
      || !Array.isArray(verifiedRootActions)
      || verifiedRootActions.length !== producerPoint.candidateCount) {
    failStrategicR824CandidateSetBinding(label + ' does not describe the supplied verified root actions');
  }
  strategicDecisionCursor(producerPoint.decisionCursor, label + '.decisionCursor');
  if (strategicR173HashJson(verifiedRootActions) !== producerPoint.candidateSetSha256) {
    failStrategicR824CandidateSetBinding(label + ' raw candidate digest does not reproduce the exact ordered verified root actions');
  }
  return producerPoint;
}

function validateStrategicMoveProducerDecisionPointPair(
  plannerPoint, producerPoint, verifiedRootActions, label = 'R824 candidate binding'
) {
  const pointKeys = [
    'schema', 'actorId', 'side', 'decisionCursor',
    'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ];
  strategicExactKeys(plannerPoint, pointKeys, label + '.plannerDecisionPointIdentity');
  strategicExactKeys(producerPoint, pointKeys, label + '.producerDecisionPointIdentity');
  if (!Array.isArray(verifiedRootActions)
      || verifiedRootActions.length !== plannerPoint.candidateCount
      || plannerPoint.candidateCount !== producerPoint.candidateCount) {
    throw new TypeError(label + ' requires the exact ordered root candidate array');
  }
  const sameDecision = plannerPoint.schema === STRATEGIC_DECISION_POINT_IDENTITY_SCHEMA
    && producerPoint.schema === STRATEGIC_DECISION_POINT_IDENTITY_SCHEMA
    && plannerPoint.actorId === producerPoint.actorId
    && plannerPoint.side === producerPoint.side
    && plannerPoint.rootStateSha256 === producerPoint.rootStateSha256
    && plannerPoint.candidateCount === producerPoint.candidateCount
    && stableSerialize(strategicDecisionCursor(plannerPoint.decisionCursor,
      label + '.plannerDecisionPointIdentity.decisionCursor'))
      === stableSerialize(strategicDecisionCursor(producerPoint.decisionCursor,
        label + '.producerDecisionPointIdentity.decisionCursor'));
  if (!sameDecision) {
    const error = new Error(label + ' producer/planner identities do not describe the same actor, root state, exclusive cursor and candidate count');
    error.code = 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH';
    throw error;
  }
  const normalizedCandidateSetSha256 = sha256Hex(
    verifiedRootActions.map(action => normalizeAction(action, plannerPoint.actorId))
  );
  const rawCandidateSetSha256 = strategicR173HashJson(verifiedRootActions);
  if (normalizedCandidateSetSha256 !== plannerPoint.candidateSetSha256
      || rawCandidateSetSha256 !== producerPoint.candidateSetSha256) {
    const error = new Error(label + ' raw producer and normalized planner digests must independently reproduce the same exact ordered root candidate array');
    error.code = 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH';
    error.expectedPlannerCandidateSetSha256 = plannerPoint.candidateSetSha256;
    error.actualPlannerCandidateSetSha256 = normalizedCandidateSetSha256;
    error.expectedProducerCandidateSetSha256 = producerPoint.candidateSetSha256;
    error.actualProducerCandidateSetSha256 = rawCandidateSetSha256;
    throw error;
  }
  return producerPoint;
}

function buildStrategicMoveR824ProducerDecisionPointIdentity({
  plannerDecisionPointIdentity, verifiedRootActions
} = {}) {
  if (!plannerDecisionPointIdentity || typeof plannerDecisionPointIdentity !== 'object'
      || !Array.isArray(verifiedRootActions) || verifiedRootActions.length < 1
      || verifiedRootActions.length > 256) {
    throw new TypeError('R824 producer decision identity requires the planner identity and 1..256 verified root actions');
  }
  const producerPoint = {
    ...plannerDecisionPointIdentity,
    candidateSetSha256: strategicR173HashJson(verifiedRootActions)
  };
  validateStrategicMoveProducerDecisionPointPair(
    plannerDecisionPointIdentity, producerPoint, verifiedRootActions
  );
  return Object.freeze({
    ...producerPoint,
    decisionCursor: Object.freeze({ ...producerPoint.decisionCursor })
  });
}

const STRATEGIC_R824_ROOT_CANDIDATE_SET_BINDING_SCHEMA =
  'veyra.r824.verified_root_candidate_set_binding.v1';
const STRATEGIC_R824_ROOT_CANDIDATE_EXECUTION_IDENTITY_SCHEMA =
  'veyra.r824.root_candidate_execution_identity.v1';
const STRATEGIC_R824_CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA =
  'veyra.r824.root_candidate_set_binding_envelope.v1';

function failStrategicR824CandidateSetBinding(message) {
  const error = new Error(message);
  error.code = 'R824_CANDIDATE_SET_BINDING_MISMATCH';
  throw error;
}

function validateStrategicR824CandidateSetBindingEnvelope(envelope, {
  verifiedRootLegalActions, decisionPointIdentity
} = {}) {
  try {
    strategicExactKeys(envelope, ['schema', 'output', 'receipt'], 'candidateSetBindingEnvelope');
    if (envelope.schema !== STRATEGIC_R824_CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA
        || !envelope.output || typeof envelope.output !== 'object' || Array.isArray(envelope.output)) {
      failStrategicR824CandidateSetBinding('candidate-binding envelope schema is invalid');
    }
    strategicExactKeys(envelope.output, ['evaluation', 'diagnostics'],
      'candidateSetBindingEnvelope.output');
    const evaluation = envelope.output.evaluation;
    strategicExactKeys(evaluation, [
      'schema', 'decisionPoint', 'worldInventory', 'coverage',
      'continuationReceiptCoverage', 'worldCells'
    ], 'candidateSetBindingEnvelope.output.evaluation');
    if (evaluation.schema !== STRATEGIC_MULTI_WORLD_EVALUATION_V3_SCHEMA
        || !Array.isArray(evaluation.worldCells)) {
      failStrategicR824CandidateSetBinding('candidate-binding envelope must wrap an unchanged R558 v3 evaluation');
    }
    const producerPoint = evaluation.decisionPoint;
    const expectedPoint = validateStrategicMoveRawProducerDecisionPoint(
      producerPoint, verifiedRootLegalActions
    );
    if (stableSerialize(producerPoint) !== stableSerialize(decisionPointIdentity)
        || stableSerialize(producerPoint) !== stableSerialize(expectedPoint)) {
      failStrategicR824CandidateSetBinding('wrapped evaluation does not match the caller decision point');
    }
    if (!Array.isArray(verifiedRootLegalActions)
        || verifiedRootLegalActions.length !== producerPoint.candidateCount) {
      failStrategicR824CandidateSetBinding('caller must supply the exact independently verified root candidate array');
    }
    const expectedExecutionKeys = verifiedRootLegalActions.map(action =>
      strategicR173ActionExecutionKey(action));
    const orderedCandidateExecutionIdentitySha256s = expectedExecutionKeys.map(executionKey =>
      strategicR173HashJson({
        schema: STRATEGIC_R824_ROOT_CANDIDATE_EXECUTION_IDENTITY_SCHEMA,
        executionKey
      }));
    if (new Set(orderedCandidateExecutionIdentitySha256s).size
        !== orderedCandidateExecutionIdentitySha256s.length) {
      failStrategicR824CandidateSetBinding('verified root candidate execution identities are not unique');
    }
    const bindingPayload = {
      schema: STRATEGIC_R824_ROOT_CANDIDATE_SET_BINDING_SCHEMA,
      decisionPointSha256: strategicR173HashJson(producerPoint),
      candidateSetSha256: producerPoint.candidateSetSha256,
      candidateCount: producerPoint.candidateCount,
      orderedCandidateExecutionIdentitySha256s
    };
    const expectedBinding = {
      ...bindingPayload,
      bindingSha256: strategicR173HashJson(bindingPayload)
    };
    const receipt = envelope.receipt;
    strategicExactKeys(receipt, [
      'schema', 'evaluationSchema', 'decisionPointSha256',
      'candidateSetBinding', 'cells', 'envelopeSha256'
    ], 'candidateSetBindingEnvelope.receipt');
    if (receipt.schema !== STRATEGIC_R824_CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA
        || receipt.evaluationSchema !== STRATEGIC_MULTI_WORLD_EVALUATION_V3_SCHEMA
        || receipt.decisionPointSha256 !== expectedBinding.decisionPointSha256
        || stableSerialize(receipt.candidateSetBinding) !== stableSerialize(expectedBinding)
        || !Array.isArray(receipt.cells)
        || receipt.cells.length !== evaluation.worldCells.length) {
      failStrategicR824CandidateSetBinding('candidate-binding receipt does not match the caller candidate set and wrapped evaluation');
    }
    const receiptPayload = {
      schema: receipt.schema,
      evaluationSchema: receipt.evaluationSchema,
      decisionPointSha256: receipt.decisionPointSha256,
      candidateSetBinding: receipt.candidateSetBinding,
      cells: receipt.cells
    };
    if (receipt.envelopeSha256 !== strategicR173HashJson(receiptPayload)) {
      failStrategicR824CandidateSetBinding('candidate-binding receipt envelope digest is invalid');
    }
    const worldCellKeys = [
      'worldId', 'worldStateSha256', 'knownnessSha256', 'evidenceClass',
      'evidenceRef', 'evidenceSha256', 'beliefProviderIdentity', 'decisionCursor',
      'opponentPolicyIdentity', 'simulatorIdentity', 'utilityEvaluatorIdentity',
      'horizonPlies', 'candidateOutcomes'
    ];
    const candidateOutcomeKeys = [
      'candidateHandle', 'utility', 'complete', 'completedPlies', 'terminal',
      'finalStateSha256', 'trajectorySha256', 'terminalOutcome', 'continuationReceipt',
      'continuationReceiptStatus', 'continuationReceiptUnavailableReason'
    ];
    const seenCells = new Set();
    for (let cellIndex = 0; cellIndex < evaluation.worldCells.length; cellIndex += 1) {
      const cell = evaluation.worldCells[cellIndex];
      const cellBinding = receipt.cells[cellIndex];
      strategicExactKeys(cell, worldCellKeys, 'evaluation.worldCells[' + cellIndex + ']');
      if (!Array.isArray(cell.candidateOutcomes)
          || cell.candidateOutcomes.length !== producerPoint.candidateCount) {
        failStrategicR824CandidateSetBinding('completed world/policy cell does not contain one row per root candidate');
      }
      for (let rowIndex = 0; rowIndex < cell.candidateOutcomes.length; rowIndex += 1) {
        const outcome = cell.candidateOutcomes[rowIndex];
        strategicExactKeys(outcome, candidateOutcomeKeys,
          'evaluation.worldCells[' + cellIndex + '].candidateOutcomes[' + rowIndex + ']');
        if (outcome.candidateHandle !== 'candidate:' + String(rowIndex)) {
          failStrategicR824CandidateSetBinding('completed world/policy candidate rows are missing or reordered');
        }
      }
      strategicExactKeys(cellBinding, [
        'worldId', 'opponentPolicyIdentity', 'cellSha256',
        'candidateSetBindingSha256', 'candidateRows'
      ], 'candidateSetBindingEnvelope.receipt.cells[' + cellIndex + ']');
      const cellKey = stableSerialize([cell.worldId, cell.opponentPolicyIdentity]);
      if (seenCells.has(cellKey)
          || cellBinding.worldId !== cell.worldId
          || stableSerialize(cellBinding.opponentPolicyIdentity) !== stableSerialize(cell.opponentPolicyIdentity)
          || cellBinding.cellSha256 !== strategicR173HashJson(cell)
          || cellBinding.candidateSetBindingSha256 !== expectedBinding.bindingSha256
          || !Array.isArray(cellBinding.candidateRows)
          || cellBinding.candidateRows.length !== producerPoint.candidateCount) {
        failStrategicR824CandidateSetBinding('candidate-binding receipt cell identity or coverage does not match the wrapped evaluation');
      }
      seenCells.add(cellKey);
      for (let rowIndex = 0; rowIndex < producerPoint.candidateCount; rowIndex += 1) {
        const rowBinding = cellBinding.candidateRows[rowIndex];
        const outputRow = cell.candidateOutcomes[rowIndex];
        strategicExactKeys(rowBinding, [
          'candidateIndex', 'candidateHandle', 'candidateExecutionIdentitySha256',
          'candidateOutcomeSha256'
        ], 'candidateSetBindingEnvelope.receipt.cells[' + cellIndex
          + '].candidateRows[' + rowIndex + ']');
        if (rowBinding.candidateIndex !== rowIndex
            || rowBinding.candidateHandle !== 'candidate:' + String(rowIndex)
            || rowBinding.candidateHandle !== outputRow.candidateHandle
            || rowBinding.candidateExecutionIdentitySha256
              !== expectedBinding.orderedCandidateExecutionIdentitySha256s[rowIndex]
            || rowBinding.candidateOutcomeSha256 !== strategicR173HashJson(outputRow)) {
          failStrategicR824CandidateSetBinding(
            'candidate-binding receipt row identity does not match the exact ordered v3 outcome at index '
              + String(rowIndex)
          );
        }
      }
    }
    ReceiptVerifier.assertSimulatorCreatedCandidateSetBindingReceipt(receipt);
    return expectedBinding;
  } catch (error) {
    if (error?.code === 'R824_CANDIDATE_SET_BINDING_MISMATCH'
        || error?.code === 'R824_CANDIDATE_SET_BINDING_NOT_SIMULATOR_CREATED'
        || error?.code === 'R824_CANDIDATE_SET_BINDING_INTEGRITY_FAILURE') {
      throw error;
    }
    failStrategicR824CandidateSetBinding(String(error?.message || error));
  }
}

function validateStrategicMoveCandidateSetBindingEnvelopes({
  candidateSetBindingEnvelopes, evaluation, plannerDecisionPointIdentity,
  verifiedRootActions, producerDiagnostics = null
}) {
  if (evaluation?.schema !== STRATEGIC_MULTI_WORLD_EVALUATION_V3_SCHEMA
      || !Array.isArray(candidateSetBindingEnvelopes)
      || candidateSetBindingEnvelopes.length < 1
      || candidateSetBindingEnvelopes.length > 1024
      || !Array.isArray(evaluation.worldCells)) {
    throw new TypeError('R824 candidate-set binding requires one or more opt-in v3 producer envelopes');
  }
  const producerPoint = evaluation.decisionPoint;
  validateStrategicMoveProducerDecisionPointPair(
    plannerDecisionPointIdentity, producerPoint, verifiedRootActions
  );
  const boundCells = new Map();
  for (let envelopeIndex = 0; envelopeIndex < candidateSetBindingEnvelopes.length; envelopeIndex += 1) {
    const envelope = candidateSetBindingEnvelopes[envelopeIndex];
    if (envelope?.schema !== STRATEGIC_R824_CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA
        || !envelope.output || !envelope.output.evaluation) {
      throw new TypeError('R824 candidate-set binding envelope[' + envelopeIndex + '] has an unsupported schema');
    }
    validateStrategicR824CandidateSetBindingEnvelope(envelope, {
      verifiedRootLegalActions: verifiedRootActions,
      decisionPointIdentity: producerPoint
    });
    if (stableSerialize(envelope.output.evaluation.decisionPoint) !== stableSerialize(producerPoint)) {
      throw new Error('R824 candidate-set binding page does not share the producer decision point');
    }
    for (const cell of envelope.output.evaluation.worldCells) {
      const key = stableSerialize([cell.worldId, cell.opponentPolicyIdentity]);
      if (boundCells.has(key)) {
        const error = new Error('R824 candidate-set binding pages contain a duplicate world/policy cell');
        error.code = 'R824_CANDIDATE_SET_BINDING_MISMATCH';
        throw error;
      }
      boundCells.set(key, stableSerialize(cell));
    }
  }
  if (boundCells.size !== evaluation.worldCells.length) {
    const error = new Error('R824 candidate-set binding pages do not cover every assembled world/policy cell exactly once');
    error.code = 'R824_CANDIDATE_SET_BINDING_MISMATCH';
    throw error;
  }
  for (const cell of evaluation.worldCells) {
    const key = stableSerialize([cell.worldId, cell.opponentPolicyIdentity]);
    const boundCell = boundCells.get(key);
    if (boundCell === undefined || boundCell !== stableSerialize(cell)) {
      const error = new Error('assembled v3 world/policy cell differs from its independently bound producer page');
      error.code = 'R824_CANDIDATE_SET_BINDING_MISMATCH';
      throw error;
    }
    boundCells.delete(key);
  }
  if (boundCells.size !== 0) {
    throw new Error('R824 candidate-set binding contains cells not present in the assembled v3 evaluation');
  }
  if (candidateSetBindingEnvelopes.length === 1) {
    const output = candidateSetBindingEnvelopes[0].output;
    if (stableSerialize(output.evaluation) !== stableSerialize(evaluation)
        || (producerDiagnostics != null
          && stableSerialize(output.diagnostics) !== stableSerialize(producerDiagnostics))) {
      const error = new Error('single-page candidate-set binding output differs from the evaluated producer result');
      error.code = 'R824_CANDIDATE_SET_BINDING_MISMATCH';
      throw error;
    }
  }
  return Object.freeze({
    schema: 'veyra.r824.strategic_move_candidate_set_binding_validation.v1',
    status: 'validated',
    envelopeCount: candidateSetBindingEnvelopes.length,
    worldPolicyCellCount: evaluation.worldCells.length,
    candidateCount: producerPoint.candidateCount,
    rawCandidateSetSha256: producerPoint.candidateSetSha256,
    plannerCandidateSetSha256: plannerDecisionPointIdentity.candidateSetSha256
  });
}

/**
 * Bind a live decision to its exact actor state, exclusive cursor and ordered
 * legal candidate set. #824 must carry this identity unchanged into every
 * state-world/opponent-policy cell; the planner verifies it before ranking.
 */
function buildStrategicMoveDecisionPointIdentity({ state, actorId, legalActions, decisionCursor } = {}) {
  const roster = normalizeRoster(state && state.combatants);
  const actor = findUnit(roster, actorId, 'actor');
  if (!actor.alive || actor.hp <= 0) throw new RangeError(`actor ${actorId} is not alive`);
  if (!Array.isArray(legalActions) || legalActions.length === 0) {
    throw new TypeError('legalActions must be the nonempty trusted root candidate set');
  }
  const cursor = strategicDecisionCursor(decisionCursor);
  const normalizedActions = legalActions.map(action => normalizeAction(action, actorId));
  return {
    schema: STRATEGIC_DECISION_POINT_IDENTITY_SCHEMA,
    actorId: String(actorId),
    side: String(actor.side),
    decisionCursor: cursor,
    rootStateSha256: sha256Hex(roster),
    candidateSetSha256: sha256Hex(normalizedActions),
    candidateCount: normalizedActions.length
  };
}

function strategicR173HashJson(value) {
  // Matches R173 hashJson: SHA-256 over recursively key-sorted JSON.
  // Use the browser-safe maintained SHA module so this consumer does not
  // statically pull the Node-only simulator/training dependency graph.
  return sha256Hex(value);
}

function strategicR173ActionExecutionKey(action) {
  if (!action || typeof action !== 'object' || Array.isArray(action)) {
    throw new TypeError('R824 candidate binding requires an action object');
  }
  const material = structuredClone(action);
  delete material.actionId;
  delete material.legalityEvidence;
  delete material.tokenTransitionEvidence;
  const skillName = typeof material.skill === 'string' ? material.skill : material.skill?.name;
  if (typeof skillName !== 'string' || !skillName.trim()) {
    throw new TypeError('R824 candidate binding requires a skill name');
  }
  material.skill = skillName;
  return strategicR173HashJson(material);
}

function failStrategicR824ReceiptBinding(message) {
  const error = new Error(message);
  error.code = 'R824_CONTINUATION_RECEIPT_BINDING_MISMATCH';
  throw error;
}

function validateStrategicR824ProducerDiagnostics(diagnostics, decisionPointIdentity) {
  const label = 'multiWorldEvaluation.diagnostics';
  strategicExactKeys(diagnostics, [
    'simulatorIdentity', 'rolloutConfiguration', 'rolloutConfigurationSha256',
    'utilityEvaluatorIdentity', 'legalActionProviderIdentity', 'beliefProviderIdentity',
    'worldProvenance', 'performance', 'cells'
  ], label);
  const simulatorIdentity = strategicIdentity(diagnostics.simulatorIdentity,
    ['id', 'version', 'configSha256', 'sourceSha256'], label + '.simulatorIdentity');
  const utilityEvaluatorIdentity = strategicIdentity(diagnostics.utilityEvaluatorIdentity,
    ['id', 'version', 'configSha256'], label + '.utilityEvaluatorIdentity');
  const beliefProviderIdentity = strategicIdentity(diagnostics.beliefProviderIdentity,
    ['id', 'version', 'configSha256', 'sourceSha256'], label + '.beliefProviderIdentity');
  strategicIdentity(diagnostics.legalActionProviderIdentity,
    ['id', 'version', 'configSha256'], label + '.legalActionProviderIdentity');
  if (!diagnostics.rolloutConfiguration || typeof diagnostics.rolloutConfiguration !== 'object'
      || Array.isArray(diagnostics.rolloutConfiguration)) {
    throw new TypeError(label + '.rolloutConfiguration must be the exact producer configuration object');
  }
  const rolloutConfigurationSha256 = strategicDigest(
    diagnostics.rolloutConfigurationSha256, label + '.rolloutConfigurationSha256'
  );
  if (strategicR173HashJson(diagnostics.rolloutConfiguration) !== rolloutConfigurationSha256) {
    throw new Error(label + ' rollout configuration digest does not match the producer configuration');
  }
  if (!Array.isArray(diagnostics.worldProvenance)
      || diagnostics.worldProvenance.length < 2
      || diagnostics.worldProvenance.length > 32
      || !diagnostics.performance || typeof diagnostics.performance !== 'object'
      || Array.isArray(diagnostics.performance)
      || !Array.isArray(diagnostics.cells)) {
    throw new TypeError(label + ' must retain world provenance and producer performance/cell diagnostics');
  }
  const worldProvenance = new Map();
  for (let index = 0; index < diagnostics.worldProvenance.length; index += 1) {
    const row = diagnostics.worldProvenance[index];
    strategicExactKeys(row, [
      'source', 'worldId', 'worldStateSha256', 'knownnessSha256',
      'evidenceClass', 'evidenceRef', 'evidenceSha256', 'beliefProviderIdentity',
      'decisionPointIdentity', 'scenarioMaterializationIdentity', 'scenarioSha256', 'status'
    ], label + '.worldProvenance[' + index + ']');
    const worldId = strategicText(row.worldId, label + '.worldProvenance.worldId');
    if (worldProvenance.has(worldId)) {
      throw new Error(label + ' worldProvenance contains a duplicate source world');
    }
    const worldStateSha256 = strategicDigest(row.worldStateSha256,
      label + '.worldProvenance.worldStateSha256');
    const evidenceSha256 = strategicDigest(row.evidenceSha256,
      label + '.worldProvenance.evidenceSha256');
    if (!STRATEGIC_WORLD_EVIDENCE_CLASSES.has(row.evidenceClass)) {
      throw new TypeError(label + '.worldProvenance.evidenceClass is unsupported');
    }
    const evidenceRef = strategicText(row.evidenceRef, label + '.worldProvenance.evidenceRef');
    const knownnessSha256 = row.knownnessSha256 === null
      ? null : strategicDigest(row.knownnessSha256, label + '.worldProvenance.knownnessSha256');
    const provider = strategicIdentity(row.beliefProviderIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'],
      label + '.worldProvenance.beliefProviderIdentity');
    const sourcePoint = row.decisionPointIdentity;
    strategicExactKeys(sourcePoint, [
      'schema', 'actorId', 'side', 'decisionCursor',
      'rootStateSha256', 'candidateSetSha256', 'candidateCount'
    ], label + '.worldProvenance.decisionPointIdentity');
    if (stableSerialize(sourcePoint) !== stableSerialize(decisionPointIdentity)
        || stableSerialize(strategicDecisionCursor(sourcePoint.decisionCursor,
          label + '.worldProvenance.decisionPointIdentity.decisionCursor'))
          !== stableSerialize(decisionPointIdentity.decisionCursor)) {
      failStrategicR824ReceiptBinding(label + ' source world provenance does not bind the active root decision/cursor');
    }
    strategicDigest(row.scenarioSha256, label + '.worldProvenance.scenarioSha256');
    if (row.source === 'synthetic_r173_test_scenario') {
      if (row.status !== 'synthetic_test_only'
          || row.knownnessSha256 !== null
          || row.evidenceClass !== 'simulator_assumption'
          || !evidenceRef.startsWith('fixture://')
          || row.scenarioMaterializationIdentity !== null) {
        failStrategicR824ReceiptBinding(label + ' synthetic world provenance must remain explicitly fixture-only without source knownness/materialization');
      }
    } else if (row.source === 'opponent_runtime_state_belief_r823') {
      if (row.status !== 'source_world_materialized_for_r173' || knownnessSha256 === null) {
        failStrategicR824ReceiptBinding(label + ' source-backed world provenance lacks an authenticated source-knownness/materialization status');
      }
      const materialization = row.scenarioMaterializationIdentity;
      strategicExactKeys(materialization, [
        'schema', 'id', 'version', 'configSha256', 'sourceSha256',
        'matchId', 'worldId', 'inputWorldStateSha256', 'scenarioSha256'
      ], label + '.worldProvenance.scenarioMaterializationIdentity');
      if (materialization.schema !== 'veyra.opponent_runtime_state.engine_scenario_materialization.r824.v1'
          || String(materialization.matchId).trim() === ''
          || materialization.worldId !== worldId
          || strategicDigest(materialization.inputWorldStateSha256,
            label + '.worldProvenance.scenarioMaterializationIdentity.inputWorldStateSha256')
            !== worldStateSha256
          || strategicDigest(materialization.scenarioSha256,
            label + '.worldProvenance.scenarioMaterializationIdentity.scenarioSha256')
            !== row.scenarioSha256) {
        failStrategicR824ReceiptBinding(label + ' scenario materialization identity is not bound to this source world');
      }
      strategicText(materialization.id, label + '.worldProvenance.scenarioMaterializationIdentity.id');
      strategicText(materialization.version, label + '.worldProvenance.scenarioMaterializationIdentity.version');
      strategicDigest(materialization.configSha256, label + '.worldProvenance.scenarioMaterializationIdentity.configSha256');
      strategicDigest(materialization.sourceSha256, label + '.worldProvenance.scenarioMaterializationIdentity.sourceSha256');
    } else {
      throw new TypeError(label + '.worldProvenance source kind is unsupported');
    }
    if (strategicIdentityKey(provider) !== strategicIdentityKey(beliefProviderIdentity)) {
      failStrategicR824ReceiptBinding(label + ' world belief provider differs from the producer-level provider identity');
    }
    worldProvenance.set(worldId, Object.freeze({
      source: row.source,
      worldId,
      worldStateSha256,
      knownnessSha256,
      evidenceClass: row.evidenceClass,
      evidenceRef,
      evidenceSha256,
      beliefProviderIdentity: Object.freeze(provider),
      decisionPointIdentity: sourcePoint,
      decisionCursor: sourcePoint.decisionCursor,
      scenarioMaterializationIdentity: row.scenarioMaterializationIdentity
    }));
  }
  return Object.freeze({
    simulatorIdentity: Object.freeze(simulatorIdentity),
    utilityEvaluatorIdentity: Object.freeze(utilityEvaluatorIdentity),
    beliefProviderIdentity: Object.freeze(beliefProviderIdentity),
    rolloutConfiguration: diagnostics.rolloutConfiguration,
    rolloutConfigurationSha256,
    worldProvenance
  });
}

function failStrategicR824Schedule(message) {
  const error = new Error(message);
  error.code = 'STRATEGIC_MULTI_WORLD_SCHEDULE_INVALID';
  throw error;
}

/**
 * Assemble the original in-process R824 page results into one complete
 * world × policy evaluation. Receipt objects are never cloned or serialized:
 * their WeakMap issuance capability must survive from the producer module to
 * the final Strategic Move planner call.
 */
function assembleStrategicMovePolicyWorldEvaluationPages(input = {}) {
  if ((!input || typeof input !== 'object' || Array.isArray(input)) || Object.hasOwn(input, 'receiptIssuer')) {
    const error = new TypeError('Strategic Move page assembly does not accept caller-supplied receipt validators');
    error.code = 'STRATEGIC_MULTI_WORLD_RECEIPT_VALIDATOR_INJECTION_REJECTED';
    throw error;
  }
  const hasCandidateBindings = Object.hasOwn(input, 'candidateSetBindingEnvelopes');
  strategicExactKeys(input, hasCandidateBindings
    ? ['pages', 'decisionPointIdentity', 'verifiedRootActions', 'candidateSetBindingEnvelopes']
    : ['pages', 'decisionPointIdentity', 'verifiedRootActions'],
  'R824 page assembly input');
  const {
    pages, decisionPointIdentity, verifiedRootActions,
    candidateSetBindingEnvelopes = null
  } = input;
  if (!Array.isArray(pages) || pages.length < 1 || pages.length > 1024) {
    throw new TypeError('R824 pages must contain from 1 through 1024 producer results');
  }
  // R824 page assembly accepts the v3 producer contract only; every page must
  // carry its separately versioned candidate-row/cell binding envelope.
  if (!hasCandidateBindings) {
    const error = new Error(
      'R558 v3 page assembly requires one versioned R824 candidate-set binding envelope per producer page'
    );
    error.code = 'R824_CANDIDATE_SET_BINDING_REQUIRED';
    throw error;
  }
  const plannerPoint = decisionPointIdentity;
  strategicExactKeys(plannerPoint, [
    'schema', 'actorId', 'side', 'decisionCursor',
    'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ], 'decisionPointIdentity');
  if (!Array.isArray(verifiedRootActions)
      || verifiedRootActions.length !== plannerPoint.candidateCount) {
    throw new TypeError('verifiedRootActions must be the exact ordered root candidate set');
  }
  const verifiedCandidateSetSha256 = sha256Hex(
    verifiedRootActions.map(action => normalizeAction(action, plannerPoint.actorId))
  );
  if (verifiedCandidateSetSha256 !== plannerPoint.candidateSetSha256) {
    const error = new Error('verified root candidate actions do not reproduce the supplied decision-point candidate-set digest');
    error.code = 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH';
    throw error;
  }
  let point = plannerPoint;
  if (hasCandidateBindings) {
    if (!Array.isArray(candidateSetBindingEnvelopes)
        || candidateSetBindingEnvelopes.length !== pages.length) {
      throw new TypeError('R824 candidate-set binding requires exactly one envelope for every producer page');
    }
    const producerPoint = candidateSetBindingEnvelopes[0]?.output?.evaluation?.decisionPoint;
    validateStrategicMoveProducerDecisionPointPair(
      plannerPoint, producerPoint, verifiedRootActions, 'R824 page assembly'
    );
    for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
      const envelope = candidateSetBindingEnvelopes[pageIndex];
      validateStrategicR824CandidateSetBindingEnvelope(envelope, {
        verifiedRootLegalActions: verifiedRootActions,
        decisionPointIdentity: producerPoint
      });
      if (stableSerialize(envelope.output) !== stableSerialize(pages[pageIndex])) {
        const error = new Error('R824 candidate-set binding envelope[' + pageIndex + '] does not wrap the corresponding original producer page');
        error.code = 'R824_CANDIDATE_SET_BINDING_MISMATCH';
        throw error;
      }
    }
    point = producerPoint;
  } else if (candidateSetBindingEnvelopes !== null) {
    throw new TypeError('candidateSetBindingEnvelopes must be omitted unless producer pages are bound');
  }
  const pointKey = stableSerialize(point);
  let expectedCellCount = null;
  let scheduleSha256 = null;
  let expectedStartIndex = 0;
  let previousCursor = null;
  let finalScheduleExhausted = false;
  let previousInventoryKey = null;
  let producerIdentityKey = null;
  let baseDiagnostics = null;
  let baseProducerContext = null;
  const allCells = [];
  const allPageDiagnostics = [];
  const seenCellKeys = new Set();
  const policyByKey = new Map();
  let worldInventory = null;
  let globalWorldProvenance = null;

  const scheduleSchema = 'veyra.r824.opponent_policy_ensemble_schedule_cursor.v1';
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
    const page = pages[pageIndex];
    strategicExactKeys(page, ['evaluation', 'diagnostics'],
      'pages[' + pageIndex + ']');
    const evaluation = page.evaluation;
    const diagnostics = page.diagnostics;
    strategicExactKeys(evaluation, [
      'schema', 'decisionPoint', 'worldInventory', 'coverage',
      'continuationReceiptCoverage', 'worldCells'
    ], 'pages[' + pageIndex + '].evaluation');
    if (evaluation.schema !== STRATEGIC_MULTI_WORLD_EVALUATION_V3_SCHEMA
        || stableSerialize(evaluation.decisionPoint) !== pointKey) {
      failStrategicR824Schedule('every R824 page must use the exact same R558 v3 root decision point');
    }
    if (!Array.isArray(evaluation.worldCells)
        || !Array.isArray(diagnostics?.performance?.schedule)
          && (!diagnostics?.performance || typeof diagnostics.performance !== 'object')) {
      failStrategicR824Schedule('each R824 page must retain its world cells and scheduler diagnostics');
    }
    const schedule = diagnostics.performance.schedule;
    strategicExactKeys(schedule, [
      'schema', 'scheduleSha256', 'startIndex', 'nextIndex',
      'expectedCellCount', 'scheduledCellCount', 'attemptedCellCount',
      'retryCellCount', 'newCellCount', 'branchBudgetLimit', 'branchBudgetUsed',
      'branchBudgetDeferredCellCount', 'pendingCellKeys', 'nextCursor', 'exhausted'
    ], 'pages[' + pageIndex + '].diagnostics.performance.schedule');
    if (schedule.schema !== scheduleSchema
        || !/^[a-f0-9]{64}$/i.test(schedule.scheduleSha256 || '')
        || !Number.isSafeInteger(schedule.startIndex) || schedule.startIndex < 0
        || !Number.isSafeInteger(schedule.nextIndex) || schedule.nextIndex < schedule.startIndex
        || !Number.isSafeInteger(schedule.expectedCellCount) || schedule.expectedCellCount < 4
        || !Number.isSafeInteger(schedule.scheduledCellCount) || schedule.scheduledCellCount < 0
        || !Number.isSafeInteger(schedule.attemptedCellCount) || schedule.attemptedCellCount < 0
        || !Number.isSafeInteger(schedule.retryCellCount) || schedule.retryCellCount < 0
        || !Number.isSafeInteger(schedule.newCellCount) || schedule.newCellCount < 0
        || !Number.isSafeInteger(schedule.branchBudgetLimit) || schedule.branchBudgetLimit < 0
        || !Number.isSafeInteger(schedule.branchBudgetUsed) || schedule.branchBudgetUsed < 0
        || !Number.isSafeInteger(schedule.branchBudgetDeferredCellCount) || schedule.branchBudgetDeferredCellCount < 0
        || schedule.scheduledCellCount !== schedule.retryCellCount + schedule.newCellCount
        || schedule.attemptedCellCount + schedule.branchBudgetDeferredCellCount !== schedule.scheduledCellCount
        || schedule.nextIndex - schedule.startIndex !== schedule.newCellCount
        || schedule.branchBudgetUsed !== schedule.attemptedCellCount * point.candidateCount
        || schedule.branchBudgetUsed > schedule.branchBudgetLimit
        || !Array.isArray(schedule.pendingCellKeys)
        || schedule.pendingCellKeys.some(key => typeof key !== 'string' || !key.trim())
        || new Set(schedule.pendingCellKeys).size !== schedule.pendingCellKeys.length
        || schedule.branchBudgetDeferredCellCount > schedule.pendingCellKeys.length
        || typeof schedule.exhausted !== 'boolean') {
      failStrategicR824Schedule('page ' + pageIndex + ' has invalid R824 scheduler counters or cursor metadata');
    }
    const workload = diagnostics.performance.workload;
    if (!workload || typeof workload !== 'object'
        || workload.expectedCellCount !== schedule.expectedCellCount
        || workload.scheduledCellCount !== schedule.scheduledCellCount
        || workload.completedCellCount + workload.omittedCellCount !== schedule.attemptedCellCount
        || workload.branchBudgetLimit !== schedule.branchBudgetLimit
        || workload.branchBudgetUsed !== schedule.branchBudgetUsed
        || workload.branchBudgetDeferredCellCount !== schedule.branchBudgetDeferredCellCount) {
      failStrategicR824Schedule('page ' + pageIndex + ' schedule counters do not reconcile with producer workload diagnostics');
    }
    if (pageIndex === 0) {
      if (schedule.startIndex !== 0 || schedule.retryCellCount !== 0) {
        failStrategicR824Schedule('the first R824 page must start at schedule index zero without retries');
      }
      scheduleSha256 = schedule.scheduleSha256;
      expectedCellCount = schedule.expectedCellCount;
      worldInventory = evaluation.worldInventory;
      previousInventoryKey = stableSerialize(worldInventory);
      baseDiagnostics = diagnostics;
      const checkedDiagnostics = validateStrategicR824ProducerDiagnostics(
        diagnostics, point
      );
      globalWorldProvenance = checkedDiagnostics.worldProvenance;
      baseProducerContext = {
        simulatorIdentity: checkedDiagnostics.simulatorIdentity,
        utilityEvaluatorIdentity: checkedDiagnostics.utilityEvaluatorIdentity,
        beliefProviderIdentity: checkedDiagnostics.beliefProviderIdentity,
        rolloutConfiguration: checkedDiagnostics.rolloutConfiguration,
        rolloutConfigurationSha256: checkedDiagnostics.rolloutConfigurationSha256,
        legalActionProviderIdentity: diagnostics.legalActionProviderIdentity,
        worldProvenance: diagnostics.worldProvenance
      };
      producerIdentityKey = stableSerialize(baseProducerContext);
    } else {
      if (schedule.scheduleSha256 !== scheduleSha256
          || schedule.expectedCellCount !== expectedCellCount
          || schedule.startIndex !== expectedStartIndex
          || stableSerialize(evaluation.worldInventory) !== previousInventoryKey) {
        failStrategicR824Schedule('R824 page ' + pageIndex + ' does not resume the exact preceding schedule/inventory checkpoint');
      }
      const checkedDiagnostics = validateStrategicR824ProducerDiagnostics(
        diagnostics, point
      );
      const context = {
        simulatorIdentity: checkedDiagnostics.simulatorIdentity,
        utilityEvaluatorIdentity: checkedDiagnostics.utilityEvaluatorIdentity,
        beliefProviderIdentity: checkedDiagnostics.beliefProviderIdentity,
        rolloutConfiguration: checkedDiagnostics.rolloutConfiguration,
        rolloutConfigurationSha256: checkedDiagnostics.rolloutConfigurationSha256,
        legalActionProviderIdentity: diagnostics.legalActionProviderIdentity,
        worldProvenance: diagnostics.worldProvenance
      };
      if (stableSerialize(context) !== producerIdentityKey) {
        failStrategicR824Schedule('R824 pages do not share one exact producer, world provenance and rollout configuration');
      }
    }
    if (schedule.startIndex !== expectedStartIndex) {
      failStrategicR824Schedule('R824 scheduler pages are out of order or skip a checkpoint');
    }
    if (previousCursor) {
      if (previousCursor.schema !== scheduleSchema
          || previousCursor.scheduleSha256 !== scheduleSha256
          || previousCursor.nextIndex !== schedule.startIndex
          || schedule.retryCellCount > previousCursor.pendingCellKeys.length
          || (previousCursor.pendingCellKeys.length > 0 && schedule.retryCellCount === 0)
          || (previousCursor.pendingCellKeys.length === 0 && schedule.retryCellCount !== 0)) {
        failStrategicR824Schedule('R824 page ' + pageIndex + ' does not consume the exact preceding resume cursor');
      }
    }
    strategicExactKeys(evaluation.coverage, [
      'expectedCellCount', 'completedCellCount', 'missingCellKeys', 'gridComplete'
    ], 'pages[' + pageIndex + '].evaluation.coverage');
    if (evaluation.coverage.expectedCellCount !== expectedCellCount
        || evaluation.coverage.completedCellCount !== evaluation.worldCells.length
        || !Array.isArray(evaluation.coverage.missingCellKeys)
        || evaluation.coverage.missingCellKeys.some(key => typeof key !== 'string')
        || new Set(evaluation.coverage.missingCellKeys).size !== evaluation.coverage.missingCellKeys.length
        || stableSerialize(evaluation.coverage.missingCellKeys.slice().sort())
          !== stableSerialize(evaluation.coverage.missingCellKeys)
        || evaluation.coverage.gridComplete !== (evaluation.coverage.missingCellKeys.length === 0)) {
      failStrategicR824Schedule('R824 page ' + pageIndex + ' has inconsistent grid coverage metadata');
    }
    if (evaluation.worldCells.length > schedule.scheduledCellCount) {
      failStrategicR824Schedule('R824 page ' + pageIndex + ' completed more cells than it scheduled');
    }
    for (const cell of evaluation.worldCells) {
      const policy = strategicIdentity(cell.opponentPolicyIdentity,
        ['id', 'version', 'configSha256'], 'pages[' + pageIndex + '].worldCell.opponentPolicyIdentity');
      const cellKey = strategicWorldCellKey(cell.worldId, policy);
      if (seenCellKeys.has(cellKey)) {
        failStrategicR824Schedule('R824 page assembly contains a duplicate completed world-policy cell');
      }
      seenCellKeys.add(cellKey);
      policyByKey.set(strategicIdentityKey(policy), policy);
      allCells.push(cell);
    }

    strategicExactKeys(evaluation.continuationReceiptCoverage, [
      'expectedReceiptCount', 'scheduledReceiptCount', 'completedCellReceiptCount',
      'issuedReceiptCount', 'unavailableReceiptCount', 'omittedCellReceiptCount',
      'notScheduledReceiptCount', 'missingReceiptKeys', 'complete'
    ], 'pages[' + pageIndex + '].evaluation.continuationReceiptCoverage');
    const receiptPage = evaluation.continuationReceiptCoverage;
    const candidateCount = point.candidateCount;
    const completedReceipts = evaluation.worldCells.length * candidateCount;
    const omittedPageCells = diagnostics.cells.filter(row => row.status === 'omitted').length;
    for (const field of [
      'expectedReceiptCount', 'scheduledReceiptCount', 'completedCellReceiptCount',
      'issuedReceiptCount', 'unavailableReceiptCount', 'omittedCellReceiptCount',
      'notScheduledReceiptCount'
    ]) {
      if (!Number.isSafeInteger(receiptPage[field]) || receiptPage[field] < 0) {
        failStrategicR824Schedule('R824 page ' + pageIndex + ' has invalid continuation receipt counters');
      }
    }
    if (receiptPage.expectedReceiptCount !== expectedCellCount * candidateCount
        || receiptPage.completedCellReceiptCount !== completedReceipts
        || receiptPage.scheduledReceiptCount !== schedule.scheduledCellCount * candidateCount
        || receiptPage.omittedCellReceiptCount !== omittedPageCells * candidateCount
        || receiptPage.scheduledReceiptCount
          !== receiptPage.completedCellReceiptCount + receiptPage.omittedCellReceiptCount
        || receiptPage.notScheduledReceiptCount
          !== (expectedCellCount - schedule.scheduledCellCount) * candidateCount
        || receiptPage.issuedReceiptCount + receiptPage.unavailableReceiptCount !== completedReceipts
        || !Array.isArray(receiptPage.missingReceiptKeys)
        || receiptPage.missingReceiptKeys.length !== receiptPage.unavailableReceiptCount
        || new Set(receiptPage.missingReceiptKeys).size !== receiptPage.missingReceiptKeys.length
        || stableSerialize(receiptPage.missingReceiptKeys.slice().sort())
          !== stableSerialize(receiptPage.missingReceiptKeys)
        || receiptPage.complete !== (receiptPage.issuedReceiptCount === receiptPage.expectedReceiptCount)) {
      failStrategicR824Schedule('R824 page ' + pageIndex + ' continuation receipt coverage does not reconcile');
    }
    if (!Array.isArray(diagnostics.cells)
        || diagnostics.cells.length !== schedule.scheduledCellCount
        || diagnostics.cells.filter(row => row.status === 'complete').length
          !== evaluation.worldCells.length
        || omittedPageCells !== schedule.scheduledCellCount - evaluation.worldCells.length) {
      failStrategicR824Schedule('R824 page ' + pageIndex + ' scheduler diagnostics do not reconcile to completed/omitted cells');
    }
    allPageDiagnostics.push({
      schedule,
      workload: diagnostics.performance.workload ?? null,
      latencyMs: diagnostics.performance.latencyMs ?? null,
      throughput: diagnostics.performance.throughput ?? null,
      resources: diagnostics.performance.resources ?? null,
      cells: diagnostics.cells
    });
    expectedStartIndex = schedule.nextIndex;
    previousCursor = schedule.nextCursor;
    if (schedule.nextCursor == null) {
      if (schedule.exhausted !== true
          || schedule.pendingCellKeys.length !== 0
          || schedule.nextIndex !== expectedCellCount
          || pageIndex !== pages.length - 1) {
        failStrategicR824Schedule('R824 schedule ended early or contains pages after exhaustion');
      }
      finalScheduleExhausted = true;
    } else {
      if (schedule.exhausted !== false) {
        failStrategicR824Schedule('R824 page with a resume cursor cannot be marked exhausted');
      }
      strategicExactKeys(schedule.nextCursor, [
        'schema', 'scheduleSha256', 'nextIndex', 'pendingCellKeys', 'checkpointSha256'
      ], 'pages[' + pageIndex + '].diagnostics.performance.schedule.nextCursor');
      const cursorPayload = {
        schema: scheduleSchema,
        scheduleSha256: schedule.nextCursor.scheduleSha256,
        nextIndex: schedule.nextCursor.nextIndex,
        pendingCellKeys: schedule.nextCursor.pendingCellKeys
      };
      if (schedule.nextCursor.schema !== scheduleSchema
          || schedule.nextCursor.scheduleSha256 !== scheduleSha256
          || schedule.nextCursor.nextIndex !== schedule.nextIndex
          || !Array.isArray(schedule.nextCursor.pendingCellKeys)
          || stableSerialize(schedule.nextCursor.pendingCellKeys) !== stableSerialize(schedule.pendingCellKeys)
          || schedule.nextCursor.checkpointSha256 !== strategicR173HashJson(cursorPayload)) {
        failStrategicR824Schedule('R824 page ' + pageIndex + ' contains an invalid resume checkpoint');
      }
    }
  }
  if (!finalScheduleExhausted || previousCursor !== null
      || expectedStartIndex !== expectedCellCount) {
    failStrategicR824Schedule('R824 page sequence ended before the scheduler exhausted its complete world-policy inventory');
  }

  const worlds = [...globalWorldProvenance.values()];
  const policies = [...policyByKey.values()];
  const computedCellKeys = new Set();
  for (const world of worlds) {
    for (const policy of policies) computedCellKeys.add(strategicWorldCellKey(world.worldId, policy));
  }
  if (computedCellKeys.size !== expectedCellCount || allCells.length !== expectedCellCount
      || [...computedCellKeys].some(key => !seenCellKeys.has(key))) {
    failStrategicR824Schedule('R824 pages did not assemble a complete, duplicate-free state-world × policy grid');
  }
  const candidateCount = point.candidateCount;
  const missingReceiptKeys = [];
  let issuedReceiptCount = 0;
  let unavailableReceiptCount = 0;
  for (const cell of allCells) {
    const policy = cell.opponentPolicyIdentity;
    for (const outcome of cell.candidateOutcomes) {
      if (outcome.continuationReceiptStatus === 'issued') {
        if (!ReceiptVerifier.isSimulatorCreatedContinuationReceipt(outcome.continuationReceipt)) {
          const error = new Error('assembled R824 pages contain a copied or non-issued receipt object');
          error.code = 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED';
          throw error;
        }
        issuedReceiptCount += 1;
      } else if (outcome.continuationReceiptStatus === 'unavailable') {
        if (outcome.continuationReceipt != null
            || typeof outcome.continuationReceiptUnavailableReason !== 'string'
            || !outcome.continuationReceiptUnavailableReason.trim()) {
          failStrategicR824Schedule('assembled R824 page has malformed unavailable receipt disposition');
        }
        unavailableReceiptCount += 1;
        missingReceiptKeys.push(JSON.stringify([
          cell.worldId, policy.id, policy.version, policy.configSha256,
          outcome.candidateHandle, outcome.continuationReceiptUnavailableReason
        ]));
      } else {
        failStrategicR824Schedule('assembled R824 candidate outcome has no explicit receipt disposition');
      }
    }
  }
  missingReceiptKeys.sort();
  const totalReceiptCount = expectedCellCount * candidateCount;
  if (issuedReceiptCount + unavailableReceiptCount !== totalReceiptCount) {
    failStrategicR824Schedule('assembled R824 receipt dispositions do not cover every world-policy candidate');
  }
  const evaluation = {
    schema: STRATEGIC_MULTI_WORLD_EVALUATION_V3_SCHEMA,
    decisionPoint: pages[0].evaluation.decisionPoint,
    worldInventory,
    coverage: {
      expectedCellCount,
      completedCellCount: allCells.length,
      missingCellKeys: [],
      gridComplete: true
    },
    continuationReceiptCoverage: {
      expectedReceiptCount: totalReceiptCount,
      scheduledReceiptCount: totalReceiptCount,
      completedCellReceiptCount: totalReceiptCount,
      issuedReceiptCount,
      unavailableReceiptCount,
      omittedCellReceiptCount: 0,
      notScheduledReceiptCount: 0,
      missingReceiptKeys,
      complete: issuedReceiptCount === totalReceiptCount
    },
    worldCells: allCells
  };
  const diagnostics = {
    ...baseDiagnostics,
    performance: {
      schedule: allPageDiagnostics[allPageDiagnostics.length - 1].schedule,
      pageCount: allPageDiagnostics.length,
      pageWorkloads: allPageDiagnostics.map(page => ({
        schedule: page.schedule,
        workload: page.workload,
        latencyMs: page.latencyMs,
        throughput: page.throughput,
        resources: page.resources
      }))
    },
    cells: allPageDiagnostics.flatMap(page => page.cells)
  };
  const assembled = {
    evaluation,
    diagnostics,
    ...(hasCandidateBindings ? { candidateSetBindingEnvelopes } : {})
  };
  // Full source/evidence/receipt binding and candidate ranking run once in
  // chooseStrategicMove/evaluateStrategicMoveAcrossPolicyWorlds. Running the
  // planner here and discarding its result would repeat the O(cells × candidates)
  // receipt validation and ranking work immediately before the decision.
  return assembled;
}

function evaluateStrategicMoveAcrossPolicyWorlds(input = {}) {
  if ((!input || typeof input !== 'object' || Array.isArray(input)) || Object.hasOwn(input, 'receiptIssuer')) {
    const error = new TypeError('Strategic Move evaluation does not accept caller-supplied receipt validators');
    error.code = 'STRATEGIC_MULTI_WORLD_RECEIPT_VALIDATOR_INJECTION_REJECTED';
    throw error;
  }
  const {
    evaluation, producerDiagnostics = null, decisionPointIdentity, verifiedRootActions,
    candidateSetBindingEnvelopes = null,
    candidateContinuationWprEvaluator = null
  } = input;
  if (candidateContinuationWprEvaluator !== null
      && typeof candidateContinuationWprEvaluator !== 'function') {
    throw new TypeError('candidateContinuationWprEvaluator must be an injected synchronous WPR evaluator function');
  }
  const isReceiptV3 = evaluation?.schema === STRATEGIC_MULTI_WORLD_EVALUATION_V3_SCHEMA;
  strategicExactKeys(evaluation,
    isReceiptV3
      ? ['schema', 'decisionPoint', 'worldInventory', 'coverage',
        'continuationReceiptCoverage', 'worldCells']
      : ['schema', 'decisionPoint', 'worldInventory', 'coverage', 'worldCells'],
    'multiWorldEvaluation');
  if (evaluation.schema !== STRATEGIC_MULTI_WORLD_EVALUATION_SCHEMA
      && !isReceiptV3) {
    throw new TypeError('multiWorldEvaluation schema is unsupported');
  }
  if (!decisionPointIdentity || typeof decisionPointIdentity !== 'object') {
    throw new TypeError('the verified live decision-point identity is required');
  }
  strategicExactKeys(evaluation.decisionPoint,
    ['schema', 'actorId', 'side', 'decisionCursor', 'rootStateSha256', 'candidateSetSha256', 'candidateCount'],
    'multiWorldEvaluation.decisionPoint');
  const point = evaluation.decisionPoint;
  const hasCandidateBindings = candidateSetBindingEnvelopes !== null;
  if (isReceiptV3 && !hasCandidateBindings) {
    const error = new Error(
      'R558 v3 multi-world ranking requires the versioned R824 candidate-set binding envelope'
    );
    error.code = 'R824_CANDIDATE_SET_BINDING_REQUIRED';
    throw error;
  }
  let candidateSetBindingValidation = null;
  if (hasCandidateBindings) {
    candidateSetBindingValidation = validateStrategicMoveCandidateSetBindingEnvelopes({
      candidateSetBindingEnvelopes,
      evaluation,
      plannerDecisionPointIdentity: decisionPointIdentity,
      verifiedRootActions,
      producerDiagnostics
    });
  } else if (point.schema !== STRATEGIC_DECISION_POINT_IDENTITY_SCHEMA
      || point.actorId !== decisionPointIdentity.actorId
      || point.side !== decisionPointIdentity.side
      || point.rootStateSha256 !== decisionPointIdentity.rootStateSha256
      || point.candidateSetSha256 !== decisionPointIdentity.candidateSetSha256
      || point.candidateCount !== decisionPointIdentity.candidateCount
      || stableSerialize(strategicDecisionCursor(point.decisionCursor, 'multiWorldEvaluation.decisionPoint.decisionCursor'))
        !== stableSerialize(decisionPointIdentity.decisionCursor)) {
    const error = new Error('multi-world evaluation does not bind the exact live actor, root state, exclusive cursor and ordered legal candidate set');
    error.code = 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH';
    throw error;
  }
  if (!Number.isSafeInteger(point.candidateCount) || point.candidateCount < 1 || point.candidateCount > 512) {
    throw new TypeError('multiWorldEvaluation.decisionPoint.candidateCount must be an integer in [1,512]');
  }
  const v3ClaimsIssuedContinuationReceipts = isReceiptV3
    && Number.isSafeInteger(evaluation.continuationReceiptCoverage?.issuedReceiptCount)
    && evaluation.continuationReceiptCoverage.issuedReceiptCount > 0;
  const v3CarriesContinuationReceipt = isReceiptV3
    && Array.isArray(evaluation.worldCells)
    && evaluation.worldCells.some(cell => Array.isArray(cell?.candidateOutcomes)
      && cell.candidateOutcomes.some(outcome =>
        outcome?.continuationReceipt !== null && outcome?.continuationReceipt !== undefined));
  // Diagnostic v3 grids can legitimately report only unavailable receipts and
  // remain useful for terminal-utility ranking. Bind the exact candidate array
  // whenever a real receipt is present or the coverage envelope claims one.
  if (isReceiptV3 && (v3ClaimsIssuedContinuationReceipts || v3CarriesContinuationReceipt)) {
    if (!Array.isArray(verifiedRootActions)
        || verifiedRootActions.length !== point.candidateCount) {
      const error = new Error('R558 v3 receipt validation requires the exact caller-supplied ordered root candidate set');
      error.code = 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH';
      throw error;
    }
    const verifiedCandidateSetSha256 = sha256Hex(
      verifiedRootActions.map(action => normalizeAction(action, point.actorId))
    );
    const expectedPlannerCandidateSetSha256 = hasCandidateBindings
      ? decisionPointIdentity.candidateSetSha256 : point.candidateSetSha256;
    if (verifiedCandidateSetSha256 !== expectedPlannerCandidateSetSha256) {
      const error = new Error('verified root candidate actions do not reproduce the supplied decision-point candidate-set digest');
      error.code = 'STRATEGIC_MULTI_WORLD_DECISION_POINT_MISMATCH';
      throw error;
    }
  }

  strategicExactKeys(evaluation.worldInventory,
    evaluation.worldInventory?.complete === true
      ? ['complete', 'completenessEvidenceRef', 'completenessEvidenceSha256'] : ['complete'],
    'multiWorldEvaluation.worldInventory');
  if (typeof evaluation.worldInventory.complete !== 'boolean') {
    throw new TypeError('multiWorldEvaluation.worldInventory.complete must be explicit');
  }
  if (evaluation.worldInventory.complete) {
    strategicText(evaluation.worldInventory.completenessEvidenceRef,
      'multiWorldEvaluation.worldInventory.completenessEvidenceRef');
    strategicDigest(evaluation.worldInventory.completenessEvidenceSha256,
      'multiWorldEvaluation.worldInventory.completenessEvidenceSha256');
  }

  strategicExactKeys(evaluation.coverage,
    ['expectedCellCount', 'completedCellCount', 'missingCellKeys', 'gridComplete'],
    'multiWorldEvaluation.coverage');
  if (!Array.isArray(evaluation.worldCells) || evaluation.worldCells.length < 1) {
    throw new TypeError('multiWorldEvaluation.worldCells must contain at least one evaluated cell');
  }
  let receiptCoverage = null;
  const receiptContext = isReceiptV3
    ? validateStrategicR824ProducerDiagnostics(producerDiagnostics, point)
    : null;
  if (isReceiptV3) {
    strategicExactKeys(evaluation.continuationReceiptCoverage, [
      'expectedReceiptCount', 'scheduledReceiptCount', 'completedCellReceiptCount',
      'issuedReceiptCount', 'unavailableReceiptCount', 'omittedCellReceiptCount',
      'notScheduledReceiptCount', 'missingReceiptKeys', 'complete'
    ], 'multiWorldEvaluation.continuationReceiptCoverage');
    receiptCoverage = evaluation.continuationReceiptCoverage;
    for (const field of [
      'expectedReceiptCount', 'scheduledReceiptCount', 'completedCellReceiptCount',
      'issuedReceiptCount', 'unavailableReceiptCount', 'omittedCellReceiptCount',
      'notScheduledReceiptCount'
    ]) {
      if (!Number.isSafeInteger(receiptCoverage[field]) || receiptCoverage[field] < 0) {
        throw new TypeError(`multiWorldEvaluation.continuationReceiptCoverage.${field} must be a nonnegative safe integer`);
      }
    }
    if (typeof receiptCoverage.complete !== 'boolean'
        || !Array.isArray(receiptCoverage.missingReceiptKeys)
        || receiptCoverage.missingReceiptKeys.some(value => typeof value !== 'string' || !value.trim())
        || new Set(receiptCoverage.missingReceiptKeys).size !== receiptCoverage.missingReceiptKeys.length
        || stableSerialize(receiptCoverage.missingReceiptKeys.slice().sort())
          !== stableSerialize(receiptCoverage.missingReceiptKeys)) {
      throw new TypeError('multiWorldEvaluation continuation receipt coverage keys/status are malformed');
    }
    const expectedReceiptCount = evaluation.coverage.expectedCellCount * evaluation.decisionPoint.candidateCount;
    const completedCellReceiptCount = evaluation.coverage.completedCellCount
      * evaluation.decisionPoint.candidateCount;
    if (receiptCoverage.expectedReceiptCount !== expectedReceiptCount
        || receiptCoverage.completedCellReceiptCount !== completedCellReceiptCount
        || receiptCoverage.scheduledReceiptCount
          !== receiptCoverage.completedCellReceiptCount + receiptCoverage.omittedCellReceiptCount
        || receiptCoverage.expectedReceiptCount
          !== receiptCoverage.scheduledReceiptCount + receiptCoverage.notScheduledReceiptCount
        || receiptCoverage.issuedReceiptCount + receiptCoverage.unavailableReceiptCount
          !== receiptCoverage.completedCellReceiptCount
        || receiptCoverage.missingReceiptKeys.length !== receiptCoverage.unavailableReceiptCount
        || receiptCoverage.complete
          !== (receiptCoverage.issuedReceiptCount === receiptCoverage.expectedReceiptCount)) {
      throw new Error('multiWorldEvaluation continuation receipt coverage does not reconcile to the world-policy candidate grid');
    }
  }
  if (evaluation.worldCells.length > 256
      || evaluation.worldCells.length * point.candidateCount > 131072) {
    const error = new RangeError('multi-world planner work exceeds the 256-cell / 131072 candidate-outcome bound');
    error.code = 'STRATEGIC_MULTI_WORLD_WORK_BUDGET_EXCEEDED';
    throw error;
  }
  const cursorKey = stableSerialize(point.decisionCursor);
  const cells = [];
  const observedMissingReceiptKeys = [];
  const candidateContinuationWprRows = [];
  const cellKeys = new Set();
  const worldById = new Map();
  const stateWorldIdentityKeys = new Set();
  const policies = new Map();
  let simulatorIdentity = null;
  let beliefProviderIdentity = null;
  let utilityEvaluatorIdentity = null;
  let horizonPlies = null;

  for (let index = 0; index < evaluation.worldCells.length; index += 1) {
    const cell = evaluation.worldCells[index];
    strategicExactKeys(cell, [
      'worldId', 'worldStateSha256', 'evidenceClass', 'evidenceRef', 'evidenceSha256', 'knownnessSha256',
      'beliefProviderIdentity', 'decisionCursor', 'opponentPolicyIdentity',
      'simulatorIdentity', 'utilityEvaluatorIdentity', 'horizonPlies', 'candidateOutcomes'
    ], `multiWorldEvaluation.worldCells[${index}]`);
    const worldId = strategicText(cell.worldId, `worldCells[${index}].worldId`);
    const worldStateSha256 = strategicDigest(cell.worldStateSha256, `worldCells[${index}].worldStateSha256`);
    if (!STRATEGIC_WORLD_EVIDENCE_CLASSES.has(cell.evidenceClass)) {
      throw new TypeError(`worldCells[${index}].evidenceClass is unsupported`);
    }
    const evidenceRef = strategicText(cell.evidenceRef, `worldCells[${index}].evidenceRef`);
    const evidenceSha256 = strategicDigest(cell.evidenceSha256, `worldCells[${index}].evidenceSha256`);
    const syntheticFixture = cell.evidenceClass === 'simulator_assumption'
      && evidenceRef.startsWith('fixture://');
    let knownnessSha256;
    if (cell.knownnessSha256 === null) {
      if (!syntheticFixture) {
        throw new TypeError(`worldCells[${index}].knownnessSha256 may be null only for an explicitly synthetic fixture cell`);
      }
      knownnessSha256 = null;
    } else {
      if (syntheticFixture) {
        throw new TypeError(`worldCells[${index}] synthetic fixture must not claim an upstream knownnessSha256`);
      }
      knownnessSha256 = strategicDigest(cell.knownnessSha256, `worldCells[${index}].knownnessSha256`);
    }
    // World IDs are receipt/cell join keys, not proof of distinct state.
    // Count the canonical state + knownness materialization instead so aliased
    // IDs cannot satisfy the planner's multi-world recommendation gate.
    stateWorldIdentityKeys.add(stableSerialize({ worldStateSha256, knownnessSha256 }));
    const cellCursor = strategicDecisionCursor(cell.decisionCursor, `worldCells[${index}].decisionCursor`);
    if (stableSerialize(cellCursor) !== cursorKey) {
      throw new Error(`worldCells[${index}] uses a different decision-time cutoff`);
    }
    const belief = strategicIdentity(cell.beliefProviderIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'], `worldCells[${index}].beliefProviderIdentity`);
    const policy = strategicIdentity(cell.opponentPolicyIdentity,
      ['id', 'version', 'configSha256'], `worldCells[${index}].opponentPolicyIdentity`);
    const simulator = strategicIdentity(cell.simulatorIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'], `worldCells[${index}].simulatorIdentity`);
    const evaluator = strategicIdentity(cell.utilityEvaluatorIdentity,
      ['id', 'version', 'configSha256'], `worldCells[${index}].utilityEvaluatorIdentity`);
    let sourceWorldProvenance = null;
    if (isReceiptV3) {
      sourceWorldProvenance = receiptContext.worldProvenance.get(worldId);
      if (!sourceWorldProvenance
          || sourceWorldProvenance.worldStateSha256 !== worldStateSha256
          || sourceWorldProvenance.knownnessSha256 !== knownnessSha256
          || sourceWorldProvenance.evidenceClass !== cell.evidenceClass
          || sourceWorldProvenance.evidenceRef !== evidenceRef
          || sourceWorldProvenance.evidenceSha256 !== evidenceSha256
          || strategicIdentityKey(sourceWorldProvenance.beliefProviderIdentity)
            !== strategicIdentityKey(belief)) {
        failStrategicR824ReceiptBinding(`worldCells[${index}] evidence/materialization provenance differs from the same R824 producer evaluation`);
      }
      if (strategicIdentityKey(receiptContext.simulatorIdentity) !== strategicIdentityKey(simulator)
          || strategicIdentityKey(receiptContext.utilityEvaluatorIdentity) !== strategicIdentityKey(evaluator)
          || strategicIdentityKey(receiptContext.beliefProviderIdentity) !== strategicIdentityKey(belief)) {
        failStrategicR824ReceiptBinding(`worldCells[${index}] simulator/evaluator/belief identity differs from the producer evaluation diagnostics`);
      }
    }
    if (!Number.isSafeInteger(cell.horizonPlies) || cell.horizonPlies < 2 || cell.horizonPlies > 32) {
      throw new TypeError(`worldCells[${index}].horizonPlies must be an integer in [2,32]`);
    }
    if (horizonPlies == null) horizonPlies = cell.horizonPlies;
    else if (horizonPlies !== cell.horizonPlies) throw new Error('all world-policy cells must use the same continuation horizon');
    if (simulatorIdentity == null) simulatorIdentity = simulator;
    else if (strategicIdentityKey(simulatorIdentity) !== strategicIdentityKey(simulator)) {
      throw new Error('world-policy cells must use one exact simulator identity');
    }
    if (beliefProviderIdentity == null) beliefProviderIdentity = belief;
    else if (strategicIdentityKey(beliefProviderIdentity) !== strategicIdentityKey(belief)) {
      throw new Error('world-policy cells must use one exact actor-belief provider identity');
    }
    if (utilityEvaluatorIdentity == null) utilityEvaluatorIdentity = evaluator;
    else if (strategicIdentityKey(utilityEvaluatorIdentity) !== strategicIdentityKey(evaluator)) {
      throw new Error('world-policy cells must use one exact utility-evaluator identity and scale');
    }

    const previousWorld = worldById.get(worldId);
    const worldIdentity = { worldStateSha256, evidenceClass: cell.evidenceClass, evidenceRef,
      evidenceSha256, knownnessSha256, beliefProviderIdentity: belief };
    if (previousWorld && strategicIdentityKey(previousWorld) !== strategicIdentityKey(worldIdentity)) {
      throw new Error(`world ${worldId} changes state/evidence identity across opponent policies`);
    }
    worldById.set(worldId, worldIdentity);
    const policyKey = strategicIdentityKey(policy);
    policies.set(policyKey, policy);
    const cellKey = strategicWorldCellKey(worldId, policy);
    if (cellKeys.has(cellKey)) throw new Error(`duplicate world-policy cell: ${worldId}/${policy.id}`);
    cellKeys.add(cellKey);

    if (!Array.isArray(cell.candidateOutcomes) || cell.candidateOutcomes.length !== point.candidateCount) {
      throw new Error(`world-policy cell ${worldId}/${policy.id} does not cover every root candidate`);
    }
    // Candidate handles are the stable numeric indices from the verified root
    // set. Store only the utility after validating the complete terminal receipt;
    // a Map of objects per cell is unnecessary for downstream aggregation.
    const candidateUtilities = new Float64Array(point.candidateCount);
    const candidateSeen = new Uint8Array(point.candidateCount);
    for (let rowIndex = 0; rowIndex < cell.candidateOutcomes.length; rowIndex += 1) {
      const outcome = cell.candidateOutcomes[rowIndex];
      if (isReceiptV3) {
        const receiptOutcomeFields = [
          'candidateHandle', 'utility', 'complete', 'completedPlies', 'terminal',
          'finalStateSha256', 'trajectorySha256', 'continuationReceipt',
          'continuationReceiptStatus', 'continuationReceiptUnavailableReason'
        ];
        const receiptOutcomeFieldsWithTerminal = receiptOutcomeFields.concat('terminalOutcome');
        const actualOutcomeFields = Object.keys(outcome).sort().join('|');
        if (actualOutcomeFields !== receiptOutcomeFields.slice().sort().join('|')
            && actualOutcomeFields !== receiptOutcomeFieldsWithTerminal.slice().sort().join('|')) {
          throw new TypeError(`worldCells[${index}].candidateOutcomes[${rowIndex}] has an unsupported R824 outcome shape`);
        }
      } else {
        strategicExactKeys(outcome, [
          'candidateHandle', 'utility', 'complete', 'completedPlies', 'terminal',
          'finalStateSha256', 'trajectorySha256'
        ], `worldCells[${index}].candidateOutcomes[${rowIndex}]`);
      }
      const handle = strategicText(outcome.candidateHandle, 'candidateOutcomes.candidateHandle');
      const handleMatch = /^candidate:(0|[1-9][0-9]*)$/.exec(handle);
      const candidateIndex = handleMatch ? Number(handleMatch[1]) : -1;
      if (!Number.isSafeInteger(candidateIndex) || candidateIndex < 0
          || candidateIndex >= point.candidateCount || candidateSeen[candidateIndex]) {
        throw new Error(`world-policy cell ${worldId}/${policy.id} has an unknown or duplicate candidate handle`);
      }
      if (typeof outcome.utility !== 'number' || !Number.isFinite(outcome.utility)
          || (isReceiptV3 && (outcome.utility < 0 || outcome.utility > 1))) {
        throw new TypeError(`candidate outcome ${handle} utility must be finite${isReceiptV3 ? ' and within [0,1]' : ''}`);
      }
      if (outcome.complete !== true || typeof outcome.terminal !== 'boolean'
          || (isReceiptV3 && outcome.terminal !== true)
          || !Number.isSafeInteger(outcome.completedPlies) || outcome.completedPlies < 1
          || outcome.completedPlies > cell.horizonPlies
          || (!outcome.terminal && outcome.completedPlies !== cell.horizonPlies)) {
        throw new Error(`candidate outcome ${handle} is incomplete for its declared horizon`);
      }
      strategicDigest(outcome.finalStateSha256, `candidate outcome ${handle}.finalStateSha256`);
      strategicDigest(outcome.trajectorySha256, `candidate outcome ${handle}.trajectorySha256`);
      if (isReceiptV3) {
        if (outcome.continuationReceiptStatus === 'issued' && !outcome.terminalOutcome) {
          throw new TypeError(`candidate outcome ${handle} is missing the terminal outcome identity required by its R824 receipt`);
        }
        if (outcome.terminalOutcome !== undefined) {
          strategicExactKeys(outcome.terminalOutcome,
            ['schema', 'rootActorSide', 'winnerSide', 'outcome', 'terminalStateSha256'],
            `candidate outcome ${handle}.terminalOutcome`);
          const expectedTerminalClass = outcome.terminalOutcome.winnerSide === 'draw' ? 'draw'
            : outcome.terminalOutcome.winnerSide === point.side ? 'policy_side_win' : 'opponent_side_win';
          if (outcome.terminalOutcome.schema !== 'veyra.strategic_move.candidate_continuation_terminal_outcome.r824.v1'
              || outcome.terminalOutcome.rootActorSide !== point.side
              || !['ally', 'enemy', 'draw'].includes(outcome.terminalOutcome.winnerSide)
              || outcome.terminalOutcome.outcome !== expectedTerminalClass
              || outcome.terminalOutcome.terminalStateSha256 !== outcome.finalStateSha256) {
            throw new TypeError(`candidate outcome ${handle} has a malformed or root-unbound terminal outcome identity`);
          }
        }
      }
      if (isReceiptV3) {
        if (outcome.continuationReceiptStatus === 'issued') {
          if (!outcome.continuationReceipt || typeof outcome.continuationReceipt !== 'object'
              || Array.isArray(outcome.continuationReceipt)
              || outcome.continuationReceiptUnavailableReason !== null
              || outcome.continuationReceipt.schema !== STRATEGIC_R824_CONTINUATION_RECEIPT_SCHEMA) {
            throw new TypeError(`candidate outcome ${handle} has an invalid issued R824 receipt disposition`);
          }
          if (!Array.isArray(verifiedRootActions)
              || verifiedRootActions.length !== point.candidateCount
              || !verifiedRootActions[candidateIndex]
              || typeof verifiedRootActions[candidateIndex] !== 'object') {
            throw new TypeError('R558 v3 receipt validation requires the exact caller-supplied ordered root candidate set');
          }
          const rootAction = verifiedRootActions[candidateIndex];
          const rootActionExecutionKey = strategicR173ActionExecutionKey(rootAction);
          // This digest is computed from the caller-owned, ordered verified
          // candidate array. Never source the expected value from the receipt.
          const verifiedRootActionSha256 = strategicR173HashJson(rootAction);
          const receipt = outcome.continuationReceipt;
          const continuation = receipt.continuation;
          const rootCandidate = receipt.rootCandidate;
          const receiptRootAction = rootCandidate?.action;
          const rootExecutionEvent = rootCandidate?.executionEvent;
          const receiptRootActionSha256 = receiptRootAction
            ? strategicR173HashJson(receiptRootAction) : null;
          const receiptRootActionExecutionKey = receiptRootAction
            ? strategicR173ActionExecutionKey(receiptRootAction) : null;
          if (!ReceiptVerifier.isSimulatorCreatedContinuationReceipt(receipt)) {
            const error = new Error('candidate continuation receipt is not the original object issued by this loaded R824 module instance');
            error.code = 'R824_CONTINUATION_RECEIPT_NOT_SIMULATOR_CREATED';
            throw error;
          }
          const expectedSourceWorldIdentity = {
            worldId,
            worldStateSha256,
            knownnessSha256,
            evidenceClass: cell.evidenceClass,
            evidenceRef,
            evidenceSha256,
            beliefProviderIdentity: belief,
            scenarioMaterializationIdentity: sourceWorldProvenance.scenarioMaterializationIdentity
          };
          const receiptRootActionSkill = typeof receiptRootAction?.skill === 'string'
            ? receiptRootAction.skill : receiptRootAction?.skill?.name;
          const rootReceiptBindingChecks = {
            rootCandidatePresent: Boolean(rootCandidate && receiptRootAction),
            executionEventPresent: Boolean(rootExecutionEvent),
            actionDigestMatches: receiptRootActionSha256 !== null
              && rootCandidate.actionSha256 === receiptRootActionSha256,
            executionKeyMatchesVerifiedCandidate: receiptRootActionExecutionKey !== null
              && receiptRootActionExecutionKey === rootActionExecutionKey
              && rootCandidate.executionKey === rootActionExecutionKey,
            verifiedCandidateDigestMatches: Boolean(rootCandidate?.verifiedRootAction)
              && rootCandidate.verifiedRootActionSha256 === verifiedRootActionSha256
              && strategicR173HashJson(rootCandidate.verifiedRootAction) === verifiedRootActionSha256,
            eventActorMatches: Boolean(rootExecutionEvent)
              && rootExecutionEvent.actorId === point.actorId,
            eventActionIdMatchesReceiptAction: Boolean(rootExecutionEvent)
              && rootExecutionEvent.actionId === String(receiptRootAction?.actionId),
            eventSkillMatchesReceiptAction: Boolean(rootExecutionEvent)
              && rootExecutionEvent.skill === String(receiptRootActionSkill),
            eventTargetMatchesReceiptAction: Boolean(rootExecutionEvent)
              && rootExecutionEvent.targetId === (receiptRootAction?.targetId == null
                ? null : String(receiptRootAction.targetId)),
            eventTypeSupported: Boolean(rootExecutionEvent)
              && ['attack_action', 'native_action'].includes(rootExecutionEvent.eventType),
            eventDigestValid: Boolean(rootExecutionEvent)
              && /^[a-f0-9]{64}$/i.test(rootExecutionEvent.eventSha256 || ''),
            syntheticScopeMatches: receipt.syntheticOnly
              === (sourceWorldProvenance.source === 'synthetic_r173_test_scenario'),
            sameProcessCapabilityOnly: receipt.transferability === 'same_process_capability_only',
            receiptFrozen: Object.isFrozen(receipt),
            rootCandidateFrozen: Boolean(rootCandidate) && Object.isFrozen(rootCandidate),
            sourceWorldFrozen: Object.isFrozen(receipt.sourceWorldIdentity)
          };
          const failedRootReceiptChecks = Object.keys(rootReceiptBindingChecks)
            .filter(key => rootReceiptBindingChecks[key] !== true);
          if (failedRootReceiptChecks.length) {
            failStrategicR824ReceiptBinding(
              `candidate outcome ${handle} root receipt context mismatch: ${failedRootReceiptChecks.join(', ')}`
            );
          }
          if (receipt.rolloutConfigurationSha256 !== receiptContext.rolloutConfigurationSha256
              || strategicR173HashJson(receipt.rolloutConfiguration) !== receiptContext.rolloutConfigurationSha256
              || stableSerialize(receipt.rolloutConfiguration)
                !== stableSerialize(receiptContext.rolloutConfiguration)) {
            failStrategicR824ReceiptBinding(`candidate outcome ${handle} rollout configuration differs from the same R824 producer evaluation`);
          }
          if (!continuation || typeof continuation !== 'object'
              || continuation.featureCutoff !== 'pre_action_exclusive'
              || continuation.postDecisionOutcomeIncluded !== false
              || !continuation.observation || typeof continuation.observation !== 'object'
              || Array.isArray(continuation.observation)
              || receipt.rolloutConfigurationSha256 !== strategicR173HashJson(receipt.rolloutConfiguration)
              || continuation.observationSha256 !== strategicR173HashJson(continuation.observation)
              || !continuation.cursor || typeof continuation.cursor !== 'object'
              || stableSerialize(continuation.cursor.rootDecisionCursor)
                !== stableSerialize(point.decisionCursor)
              || continuation.cursor.actorId !== point.actorId
              || continuation.cursor.side !== point.side
              || !Number.isSafeInteger(continuation.cursor.simulatedActionIndex)
              || continuation.cursor.simulatedActionIndex < 1
              || !Number.isSafeInteger(continuation.cursor.exclusiveEventOrder)
              || continuation.cursor.exclusiveEventOrder < 1
              || !Number.isSafeInteger(continuation.cursor.sameActorDecisionIndex)
              || continuation.cursor.sameActorDecisionIndex < 1
              || !/^[a-f0-9]{64}$/i.test(continuation.stateSha256 || '')
              || !/^[a-f0-9]{64}$/i.test(continuation.legalCandidateSetSha256 || '')
              || !Number.isSafeInteger(continuation.legalCandidateCount)
              || continuation.legalCandidateCount < 1
              || !Number.isSafeInteger(continuation.prefixEventCount)
              || continuation.prefixEventCount < 2
              || continuation.prefixEventCount !== continuation.cursor.exclusiveEventOrder
              || !/^[a-f0-9]{64}$/i.test(continuation.prefixSha256 || '')) {
            throw new Error(`candidate outcome ${handle} has an invalid or non-exclusive R824 continuation observation/cursor`);
          }
          const continuationCursor = continuation.cursor;
          strategicExactKeys(continuation, [
            'decisionPointIdentity', 'cursor', 'stateSha256', 'observationSha256',
            'observation', 'legalCandidateSetSha256', 'legalCandidateCount',
            'prefixEventCount', 'prefixSha256', 'featureCutoff', 'postDecisionOutcomeIncluded'
          ], `candidate outcome ${handle}.continuation`);
          const continuationPoint = continuation.decisionPointIdentity;
          strategicExactKeys(continuationPoint, [
            'schema', 'rootDecisionPointSha256', 'actorId', 'side', 'cursor',
            'stateSha256', 'observationSha256', 'candidateSetSha256', 'candidateCount'
          ], `candidate outcome ${handle}.continuation.decisionPointIdentity`);
          if (continuationPoint.schema !== 'veyra.r824.simulated_continuation_decision_point.v1'
              || continuationPoint.rootDecisionPointSha256 !== strategicR173HashJson(point)
              || continuationPoint.actorId !== point.actorId
              || continuationPoint.side !== point.side
              || stableSerialize(continuationPoint.cursor) !== stableSerialize(continuationCursor)
              || continuationPoint.stateSha256 !== continuation.stateSha256
              || continuationPoint.observationSha256 !== continuation.observationSha256
              || continuationPoint.candidateSetSha256 !== continuation.legalCandidateSetSha256
              || continuationPoint.candidateCount !== continuation.legalCandidateCount) {
            throw new Error(`candidate outcome ${handle} continuation decision identity does not match its state/observation/cursor/candidate-set receipt`);
          }
          strategicDecisionCursor(continuationPoint.cursor.rootDecisionCursor,
            `candidate outcome ${handle}.continuation.rootDecisionCursor`);
          const expectedContinuationBindings = {
            candidateHandle: handle,
            rootActionSha256: receiptRootActionSha256,
            verifiedRootActionSha256,
            rootActionExecutionKey,
            rootCandidateSetIdentity: {
              candidateSetSha256: point.candidateSetSha256,
              candidateCount: point.candidateCount
            },
            rootDecisionPointIdentity: point,
            rootDecisionPointSha256: strategicR173HashJson(point),
            sourceWorldIdentity: expectedSourceWorldIdentity,
            opponentPolicyIdentity: policy,
            simulatorIdentity: simulator,
            rolloutConfiguration: receiptContext.rolloutConfiguration,
            rolloutConfigurationSha256: receiptContext.rolloutConfigurationSha256,
            utilityEvaluatorIdentity: evaluator
          };
          ReceiptVerifier.validateSimulatorCreatedContinuationReceipt(receipt, {
            ...expectedContinuationBindings,
            rootActionExecutionEventSha256: rootExecutionEvent.eventSha256,
            sourceWorldId: worldId,
            sourceWorldStateSha256: worldStateSha256,
            knownnessSha256,
            beliefProviderIdentity: belief,
            scenarioMaterializationIdentity: sourceWorldProvenance.scenarioMaterializationIdentity,
            trajectorySha256: outcome.trajectorySha256,
            trajectoryEventCount: receipt.trajectoryEventCount,
            terminalStateSha256: outcome.finalStateSha256,
            continuationDecisionPointIdentity: continuationPoint,
            continuationCursor,
            continuationStateSha256: continuation.stateSha256,
            continuationObservationSha256: continuation.observationSha256,
            continuationObservation: continuation.observation,
            continuationLegalCandidateSetSha256: continuation.legalCandidateSetSha256,
            continuationLegalCandidateCount: continuation.legalCandidateCount,
            continuationPrefixEventCount: continuation.prefixEventCount,
            continuationPrefixSha256: continuation.prefixSha256,
            featureCutoff: 'pre_action_exclusive',
            postDecisionOutcomeIncluded: false
          });
          if (strategicR173HashJson(outcome.terminalOutcome)
              !== strategicR173HashJson(receipt.terminalOutcome)) {
            failStrategicR824ReceiptBinding(
              `candidate outcome ${handle} terminalOutcome mirror differs from the authenticated R824 receipt`
            );
          }
          if (candidateContinuationWprEvaluator) {
            // Do not execute caller-injected evaluator code in the strategy consumer.
            // It shares the caller's realm and cannot establish forecast authenticity.
            // A future browser-safe trusted adapter must own both model validation and
            // capability issuance before any candidate-continuation forecast is read.
            candidateContinuationWprRows.push({
              candidateHandle: handle,
              worldId,
              opponentPolicyIdentity: policy,
              status: 'untrusted_evaluator_not_invoked',
              reasonCode: 'WPR_RUNTIME_CANDIDATE_CONTINUATION_EVALUATOR_NOT_TRUSTED'
            });
          }
        } else if (outcome.continuationReceiptStatus === 'unavailable') {
          if (outcome.continuationReceipt !== null
              || typeof outcome.continuationReceiptUnavailableReason !== 'string'
              || !outcome.continuationReceiptUnavailableReason.trim()) {
            throw new TypeError(`candidate outcome ${handle} has an invalid unavailable R824 receipt disposition`);
          }
          observedMissingReceiptKeys.push(JSON.stringify([
            worldId, policy.id, policy.version, policy.configSha256,
            handle, outcome.continuationReceiptUnavailableReason
          ]));
          if (candidateContinuationWprEvaluator) {
            candidateContinuationWprRows.push({
              candidateHandle: handle,
              worldId,
              opponentPolicyIdentity: policy,
              status: 'receipt_unavailable',
              reasonCode: outcome.continuationReceiptUnavailableReason
            });
          }
        } else {
          throw new TypeError(`candidate outcome ${handle} has an unsupported R824 receipt status`);
        }
      }
      candidateUtilities[candidateIndex] = outcome.utility;
      candidateSeen[candidateIndex] = 1;
    }
    for (let candidateIndex = 0; candidateIndex < point.candidateCount; candidateIndex += 1) {
      if (candidateSeen[candidateIndex] !== 1) {
        throw new Error(`world-policy cell ${worldId}/${policy.id} is missing candidate:${candidateIndex}`);
      }
    }
    cells.push({ worldId, policy, candidateUtilities, cellKey });
  }

  // An incomplete but well-formed grid can still provide conditional
  // candidate diagnostics, but cannot support an action recommendation. Keep
  // the observed utility/rank ranges visible while withholding selection until
  // every expected world-policy cell has been evaluated.
  if (worldById.size < 1 || policies.size < 1) {
    throw new Error('multi-world Strategic Move evaluation requires at least one state world and one opponent policy');
  }
  const expectedCellCount = worldById.size * policies.size;
  const missingCellKeys = [];
  for (const worldId of worldById.keys()) {
    for (const policy of policies.values()) {
      const key = strategicWorldCellKey(worldId, policy);
      if (!cellKeys.has(key)) missingCellKeys.push(key);
    }
  }
  missingCellKeys.sort();
  const suppliedMissing = evaluation.coverage.missingCellKeys;
  if (!Array.isArray(suppliedMissing) || suppliedMissing.some(value => typeof value !== 'string')
      || stableSerialize(suppliedMissing.slice().sort()) !== stableSerialize(missingCellKeys)
      || evaluation.coverage.expectedCellCount !== expectedCellCount
      || evaluation.coverage.completedCellCount !== cells.length
      || evaluation.coverage.gridComplete !== (missingCellKeys.length === 0)) {
    throw new Error('multiWorldEvaluation coverage receipt does not match the supplied state-world × opponent-policy grid');
  }

  if (isReceiptV3) {
    const issued = evaluation.worldCells.reduce((sum, cell) =>
      sum + cell.candidateOutcomes.filter(row => row.continuationReceiptStatus === 'issued').length, 0);
    const unavailable = evaluation.worldCells.reduce((sum, cell) =>
      sum + cell.candidateOutcomes.filter(row => row.continuationReceiptStatus === 'unavailable').length, 0);
    observedMissingReceiptKeys.sort();
    if (issued !== receiptCoverage.issuedReceiptCount
        || unavailable !== receiptCoverage.unavailableReceiptCount
        || stableSerialize(observedMissingReceiptKeys)
          !== stableSerialize(receiptCoverage.missingReceiptKeys)) {
      throw new Error('multiWorldEvaluation continuation receipt dispositions/missing keys do not match the declared coverage');
    }
  }

  const cellCount = cells.length;
  const candidateCount = point.candidateCount;
  // Flat numeric buffers replace per-candidate JS arrays and per-cell maps of
  // objects. The layout is candidate-major so each candidate's summary column
  // is contiguous when calculating its median across the enumerated cells.
  const utilityByCandidate = new Float64Array(candidateCount * cellCount);
  const regretByCandidate = new Float64Array(candidateCount * cellCount);
  const rankByCandidate = new Uint16Array(candidateCount * cellCount);
  const candidateOrder = new Uint16Array(candidateCount);
  for (let cellIndex = 0; cellIndex < cellCount; cellIndex += 1) {
    const values = cells[cellIndex].candidateUtilities;
    let bestUtility = -Infinity;
    for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
      if (values[candidateIndex] > bestUtility) bestUtility = values[candidateIndex];
    }
    // Reuse one typed index buffer across cells. Native typed-array sorting
    // avoids allocating a fresh JS index array for each world-policy cell.
    for (let candidateIndex = 0; candidateIndex < candidateCount; candidateIndex += 1) {
      candidateOrder[candidateIndex] = candidateIndex;
    }
    const ordered = candidateOrder.sort((left, right) =>
      values[right] - values[left] || left - right);
    let aheadCount = 0;
    let previousUtility = null;
    let competitionRank = 1;
    for (const candidateIndex of ordered) {
      const utility = values[candidateIndex];
      if (previousUtility === null || utility !== previousUtility) competitionRank = aheadCount + 1;
      const offset = candidateIndex * cellCount + cellIndex;
      utilityByCandidate[offset] = utility;
      regretByCandidate[offset] = bestUtility - utility;
      rankByCandidate[offset] = competitionRank;
      aheadCount += 1;
      previousUtility = utility;
    }
  }
  // Median utility and rank are scalar summaries, so reuse one scratch
  // buffer rather than allocating two typed arrays for every root candidate.
  // Index the receipt dispositions once. Scanning the full receipt list for
  // each root candidate is O(candidateCount × receiptCount) at the declared
  // 512-candidate / 256-cell ceiling; candidate-local arrays keep it linear.
  const continuationWprRowsByCandidate = Array.from(
    { length: point.candidateCount }, () => []
  );
  for (const row of candidateContinuationWprRows) {
    const candidateIndex = Number(row.candidateHandle.slice('candidate:'.length));
    if (!row.candidateHandle.startsWith('candidate:')
        || !Number.isSafeInteger(candidateIndex) || candidateIndex < 0
        || candidateIndex >= point.candidateCount
        || row.candidateHandle !== 'candidate:' + candidateIndex) {
      throw new Error('candidate-continuation receipt disposition has an invalid candidate handle');
    }
    continuationWprRowsByCandidate[candidateIndex].push(row);
  }
  // Each call overwrites every cell before sorting; no sorted data is retained.
  const medianScratch = new Float64Array(cellCount);
  const medianColumn = (buffer, candidateIndex) => {
    const offset = candidateIndex * cellCount;
    for (let cellIndex = 0; cellIndex < cellCount; cellIndex += 1) {
      medianScratch[cellIndex] = buffer[offset + cellIndex];
    }
    medianScratch.sort();
    const middle = Math.floor(cellCount / 2);
    return cellCount % 2
      ? medianScratch[middle] : (medianScratch[middle - 1] + medianScratch[middle]) / 2;
  };
  const rankedCandidates = Array.from({ length: candidateCount }, (_, candidateIndex) => {
    const offset = candidateIndex * cellCount;
    let worstCaseUtility = Infinity;
    let bestCaseUtility = -Infinity;
    let worstCaseRegret = -Infinity;
    let bestRank = Infinity;
    let worstRank = -Infinity;
    for (let cellIndex = 0; cellIndex < cellCount; cellIndex += 1) {
      const utility = utilityByCandidate[offset + cellIndex];
      const regret = regretByCandidate[offset + cellIndex];
      const rank = rankByCandidate[offset + cellIndex];
      if (utility < worstCaseUtility) worstCaseUtility = utility;
      if (utility > bestCaseUtility) bestCaseUtility = utility;
      if (regret > worstCaseRegret) worstCaseRegret = regret;
      if (rank < bestRank) bestRank = rank;
      if (rank > worstRank) worstRank = rank;
    }
    const continuationWprRows = continuationWprRowsByCandidate[candidateIndex];
    const candidateContinuationWpr = candidateContinuationWprEvaluator === null
      ? { status: 'not_requested', evaluatedReceiptCount: 0, decisionInfluenceAuthorized: false }
      : {
        status: continuationWprRows.some(row => row.status === 'untrusted_evaluator_not_invoked')
          ? 'untrusted_evaluator_not_invoked'
          : 'no_authentic_receipts_available',
        evaluatorSupplied: true,
        evaluatorInvoked: false,
        evaluatedReceiptCount: 0,
        expectedReceiptCount: cells.length,
        calibratedDiagnosticCount: 0,
        availableForecastCount: 0,
        modelUnavailableCount: 0,
        untrustedEvaluatorCallbackCount: continuationWprRows.filter(row =>
          row.status === 'untrusted_evaluator_not_invoked').length,
        receiptUnavailableCount: continuationWprRows.filter(row =>
          row.status === 'receipt_unavailable').length,
        decisionInfluenceAuthorized: false,
        dispositions: continuationWprRows
      };
    return {
      candidateHandle: `candidate:${candidateIndex}`,
      candidateIndex,
      worstCaseUtility,
      bestCaseUtility,
      medianUtilityAcrossEnumeratedCells: medianColumn(utilityByCandidate, candidateIndex),
      utilityRange: { min: worstCaseUtility, max: bestCaseUtility },
      worstCaseRegret,
      rankRange: { best: bestRank, worst: worstRank },
      medianRankAcrossEnumeratedCells: medianColumn(rankByCandidate, candidateIndex),
      candidateContinuationWpr
    };
  }).sort((a, b) => b.worstCaseUtility - a.worstCaseUtility
    || a.worstCaseRegret - b.worstCaseRegret
    || a.rankRange.worst - b.rankRange.worst
    || a.candidateIndex - b.candidateIndex);
  const first = rankedCandidates[0];
  const second = rankedCandidates[1];
  const stateWorldDiversitySufficient = stateWorldIdentityKeys.size >= 2;
  const opponentPolicyDiversitySufficient = policies.size >= 2;
  const uniqueRobustLeader = !second || first.worstCaseUtility !== second.worstCaseUtility
    || first.worstCaseRegret !== second.worstCaseRegret
    || first.rankRange.worst !== second.rankRange.worst;
  let recommendationWithheldReasonCode = null;
  if (missingCellKeys.length > 0) {
    recommendationWithheldReasonCode = 'INCOMPLETE_WORLD_POLICY_GRID';
  } else if (!stateWorldDiversitySufficient && !opponentPolicyDiversitySufficient) {
    recommendationWithheldReasonCode = 'INSUFFICIENT_STATE_AND_POLICY_DIVERSITY';
  } else if (!stateWorldDiversitySufficient) {
    recommendationWithheldReasonCode = 'INSUFFICIENT_STATE_WORLD_DIVERSITY';
  } else if (!opponentPolicyDiversitySufficient) {
    recommendationWithheldReasonCode = 'INSUFFICIENT_OPPONENT_POLICY_DIVERSITY';
  } else if (!uniqueRobustLeader) {
    recommendationWithheldReasonCode = 'ROBUST_LEADER_TIE';
  }
  const uniqueLeader = recommendationWithheldReasonCode === null;
  return {
    rankedCandidates,
    chosenCandidateHandle: uniqueLeader ? first.candidateHandle : null,
    summary: {
      schema: STRATEGIC_MULTI_WORLD_EVALUATION_SCHEMA,
      inputEvaluationSchema: evaluation.schema,
      ...(candidateSetBindingValidation ? { candidateSetBindingValidation } : {}),
      continuationReceiptCoverage: isReceiptV3 ? {
        expectedReceiptCount: receiptCoverage.expectedReceiptCount,
        issuedReceiptCount: receiptCoverage.issuedReceiptCount,
        unavailableReceiptCount: receiptCoverage.unavailableReceiptCount,
        omittedCellReceiptCount: receiptCoverage.omittedCellReceiptCount,
        notScheduledReceiptCount: receiptCoverage.notScheduledReceiptCount,
        complete: receiptCoverage.complete
      } : null,
      chosenCandidateHandle: uniqueLeader ? first.candidateHandle : null,
      aggregation: 'maximin_utility_then_worst_case_regret_then_worst_case_rank_over_enumerated_cells',
      continuationWprUse: candidateContinuationWprEvaluator === null ? 'not_requested'
        : (candidateContinuationWprRows.some(row => row.status === 'untrusted_evaluator_not_invoked')
          ? 'untrusted_evaluator_callback_ignored_no_decision_influence'
          : (candidateContinuationWprRows.some(row => row.status === 'calibrated_diagnostic_only_unqualified')
            ? 'development_calibrated_diagnostic_only_until_independent_wpr_confirmation_qualification'
            : (candidateContinuationWprRows.some(row => row.status === 'model_unavailable')
              ? 'model_unavailable_no_decision_influence' : 'no_authentic_receipts_available'))),
      continuationWprDecisionInfluenceAuthorized: false,
      probabilitiesAssigned: false,
      worldInventoryComplete: evaluation.worldInventory.complete,
      stateWorldCount: stateWorldIdentityKeys.size,
      worldIdCount: worldById.size,
      worldKnownness: [...worldById.entries()].map(([worldId, identity]) => ({
        worldId, worldStateSha256: identity.worldStateSha256, knownnessSha256: identity.knownnessSha256
      })),
      opponentPolicyCount: policies.size,
      worldPolicyDiversity: {
        minimumStateWorldCount: 2,
        minimumOpponentPolicyCount: 2,
        stateWorldDiversitySufficient,
        opponentPolicyDiversitySufficient,
        recommendationWithheldReasonCode
      },
      completedCellCount: cells.length,
      expectedCellCount,
      candidateOutcomeCount: cells.length * point.candidateCount,
      workBudget: { maxCells: 256, maxCandidateOutcomes: 131072, maxRootCandidates: 512 },
      gridComplete: missingCellKeys.length === 0,
      missingCellKeys,
      horizonPlies,
      beliefProviderIdentity,
      simulatorIdentity,
      utilityEvaluatorIdentity,
      candidateContinuationWpr: {
        status: candidateContinuationWprEvaluator === null ? 'not_requested'
          : (candidateContinuationWprRows.some(row => row.status === 'untrusted_evaluator_not_invoked')
            ? 'untrusted_evaluator_not_invoked' : 'no_authentic_receipts_available'),
        evaluatorSupplied: candidateContinuationWprEvaluator !== null,
        evaluatorInvoked: false,
        expectedForecastCount: point.candidateCount * cells.length,
        evaluatedReceiptCount: 0,
        calibratedDiagnosticCount: 0,
        availableForecastCount: 0,
        modelUnavailableCount: 0,
        untrustedEvaluatorCallbackCount: candidateContinuationWprRows.filter(row =>
          row.status === 'untrusted_evaluator_not_invoked').length,
        receiptUnavailableCount: candidateContinuationWprRows.filter(row => row.status === 'receipt_unavailable').length,
        decisionInfluenceAuthorized: false
      },
      recommendation: {
        status: uniqueLeader ? 'conditional_robust_candidate_over_enumerated_cells'
          : (recommendationWithheldReasonCode === 'INCOMPLETE_WORLD_POLICY_GRID'
            ? 'withheld_incomplete_world_policy_grid'
            : (recommendationWithheldReasonCode === 'ROBUST_LEADER_TIE' ? 'withheld_robust_tie'
              : 'withheld_insufficient_state_policy_diversity')),
        reasonCode: recommendationWithheldReasonCode,
        candidateHandle: uniqueLeader ? first.candidateHandle : null,
        liveSubmissionAuthorized: false,
        qualification: 'research_consumer_unqualified_until_independent_source_legality_calibration_and_competitive_validation'
      }
    }
  };
}

function bindStrategicStateWprEvaluation({
  stateWprEvaluation, multiWorldEvaluation, decisionPointIdentity, multiWorldResult
}) {
  WprInference.assertTrustedWprBeliefProjectionResult(stateWprEvaluation);
  const label = 'stateWprEvaluation';
  strategicExactKeys(stateWprEvaluation, [
    'schema', 'status', 'decisionPointIdentity', 'ownPolicyIdentity',
    'simulatorIdentity', 'featureProviderIdentity', 'stateWorldCount', 'worldIdCount',
    'opponentPolicyCount', 'expectedCellCount', 'completedCellCount',
    'probabilitiesAssigned', 'worldLikelihoodsAssigned', 'weightedProbability',
    'aggregation', 'probabilityRange', 'worldKnownness', 'perWorld', 'predictions',
    'liveSubmissionAuthorized', 'qualification', 'worldPolicyGridComplete',
    'beliefProviderIdentity', 'worldInventory', 'decisionEligibility',
    'simulatorTrainingBinding'
  ], label);
  if (stateWprEvaluation.schema !== 'veyra.wpr.conditional_world_matrix.r558.v2'
      || stateWprEvaluation.status !== 'complete_conditional_world_matrix') {
    throw new TypeError(label + ' must be a completed R558 conditional WPR world matrix');
  }
  const point = stateWprEvaluation.decisionPointIdentity;
  strategicExactKeys(point, [
    'schema', 'actorId', 'side', 'decisionCursor',
    'rootStateSha256', 'candidateSetSha256', 'candidateCount'
  ], label + '.decisionPointIdentity');
  if (point.schema !== STRATEGIC_DECISION_POINT_IDENTITY_SCHEMA
      || point.actorId !== decisionPointIdentity.actorId
      || point.side !== decisionPointIdentity.side
      || point.rootStateSha256 !== decisionPointIdentity.rootStateSha256
      || point.candidateSetSha256 !== decisionPointIdentity.candidateSetSha256
      || point.candidateCount !== decisionPointIdentity.candidateCount
      || stableSerialize(strategicDecisionCursor(point.decisionCursor, label + '.decisionPointIdentity.decisionCursor'))
        !== stableSerialize(decisionPointIdentity.decisionCursor)) {
    const error = new Error(label + ' is not bound to the same actor, root, exclusive cursor and ordered legal candidate set as Strategic Move');
    error.code = 'STRATEGIC_STATE_WPR_DECISION_POINT_MISMATCH';
    throw error;
  }

  if (multiWorldResult.summary.gridComplete !== true
      || multiWorldEvaluation.coverage.gridComplete !== true) {
    throw new Error(label + ' can be joined only to a complete Strategic Move world-policy rollout grid');
  }
  const expectedCellCount = multiWorldResult.summary.expectedCellCount;
  if (stateWprEvaluation.worldPolicyGridComplete !== true
      || stateWprEvaluation.stateWorldCount !== multiWorldResult.summary.stateWorldCount
      || stateWprEvaluation.worldIdCount !== multiWorldResult.summary.worldIdCount
      || stateWprEvaluation.opponentPolicyCount !== multiWorldResult.summary.opponentPolicyCount
      || stateWprEvaluation.expectedCellCount !== expectedCellCount
      || stateWprEvaluation.completedCellCount !== expectedCellCount
      || expectedCellCount !== multiWorldResult.summary.completedCellCount
      || stateWprEvaluation.probabilitiesAssigned !== false
      || stateWprEvaluation.worldLikelihoodsAssigned !== false
      || stateWprEvaluation.weightedProbability !== null
      || stateWprEvaluation.aggregation
        !== 'unweighted_conditional_min_max_over_enumerated_state_worlds_and_opponent_policies'
      || stateWprEvaluation.liveSubmissionAuthorized !== false) {
    throw new Error(label + ' coverage or probability semantics do not match the complete unweighted Strategic Move grid');
  }

  strategicExactKeys(stateWprEvaluation.probabilityRange, ['min', 'max'], label + '.probabilityRange');
  const rangeMin = stateWprEvaluation.probabilityRange.min;
  const rangeMax = stateWprEvaluation.probabilityRange.max;
  if (typeof rangeMin !== 'number' || !Number.isFinite(rangeMin) || rangeMin < 0 || rangeMin > 1
      || typeof rangeMax !== 'number' || !Number.isFinite(rangeMax)
      || rangeMax < rangeMin || rangeMax > 1) {
    throw new TypeError(label + '.probabilityRange must be an ordered probability range in [0,1]');
  }

  const ownPolicyIdentity = strategicIdentity(
    stateWprEvaluation.ownPolicyIdentity,
    ['id', 'version', 'configSha256'],
    label + '.ownPolicyIdentity'
  );
  const simulatorIdentity = strategicIdentity(
    stateWprEvaluation.simulatorIdentity,
    ['id', 'version', 'configSha256', 'sourceSha256'],
    label + '.simulatorIdentity'
  );
  if (strategicIdentityKey(simulatorIdentity)
      !== strategicIdentityKey(multiWorldResult.summary.simulatorIdentity)) {
    throw new Error(label + ' simulator identity differs from the Strategic Move rollout simulator');
  }
  const beliefProviderIdentity = strategicIdentity(
    stateWprEvaluation.beliefProviderIdentity,
    ['id', 'version', 'configSha256', 'sourceSha256'],
    label + '.beliefProviderIdentity'
  );
  if (strategicIdentityKey(beliefProviderIdentity)
      !== strategicIdentityKey(multiWorldResult.summary.beliefProviderIdentity)) {
    throw new Error(label + ' actor-belief provider differs from the Strategic Move world grid');
  }
  strategicExactKeys(stateWprEvaluation.featureProviderIdentity,
    ['schema', 'id', 'version', 'configSha256', 'sourceSha256'],
    label + '.featureProviderIdentity');
  const featureProviderIdentity = Object.freeze({
    schema: strategicText(stateWprEvaluation.featureProviderIdentity.schema,
      label + '.featureProviderIdentity.schema'),
    id: strategicText(stateWprEvaluation.featureProviderIdentity.id,
      label + '.featureProviderIdentity.id'),
    version: strategicText(stateWprEvaluation.featureProviderIdentity.version,
      label + '.featureProviderIdentity.version'),
    configSha256: strategicDigest(stateWprEvaluation.featureProviderIdentity.configSha256,
      label + '.featureProviderIdentity.configSha256'),
    sourceSha256: strategicDigest(stateWprEvaluation.featureProviderIdentity.sourceSha256,
      label + '.featureProviderIdentity.sourceSha256')
  });

  strategicExactKeys(stateWprEvaluation.worldInventory, [
    'status', 'generatedWorldCount', 'theoreticalWorldCount',
    'omittedWorldCount', 'complete', 'likelihoodsAssigned'
  ], label + '.worldInventory');
  const inventory = stateWprEvaluation.worldInventory;
  if (typeof inventory.status !== 'string' || !inventory.status.trim()
      || !Number.isSafeInteger(inventory.generatedWorldCount)
      || inventory.generatedWorldCount !== stateWprEvaluation.worldIdCount
      || !Number.isSafeInteger(inventory.theoreticalWorldCount)
      || inventory.theoreticalWorldCount < inventory.generatedWorldCount
      || !Number.isSafeInteger(inventory.omittedWorldCount) || inventory.omittedWorldCount < 0
      || inventory.omittedWorldCount !== inventory.theoreticalWorldCount - inventory.generatedWorldCount
      || typeof inventory.complete !== 'boolean'
      || inventory.complete !== multiWorldEvaluation.worldInventory.complete
      || inventory.likelihoodsAssigned !== false
      || (inventory.complete && inventory.omittedWorldCount !== 0)
      || (!inventory.complete && inventory.omittedWorldCount === 0)) {
    throw new Error(label + ' world-inventory coverage is inconsistent or differs from Strategic Move');
  }

  strategicExactKeys(stateWprEvaluation.decisionEligibility, [
    'eventCursorBindingsAccepted', 'exchangeScopedFeatureRowsExcluded',
    'exchangeScopedFeatureRowsIncludedInPredictions',
    'decisionIneligibleFeatureRowsExcluded',
    'decisionIneligibleFeatureRowsIncludedInPredictions'
  ], label + '.decisionEligibility');
  const eligibility = stateWprEvaluation.decisionEligibility;
  if (eligibility.eventCursorBindingsAccepted !== false
      || !Number.isSafeInteger(eligibility.exchangeScopedFeatureRowsExcluded)
      || eligibility.exchangeScopedFeatureRowsExcluded < 0
      || eligibility.exchangeScopedFeatureRowsIncludedInPredictions !== false
      || !Number.isSafeInteger(eligibility.decisionIneligibleFeatureRowsExcluded)
      || eligibility.decisionIneligibleFeatureRowsExcluded < 0
      || eligibility.decisionIneligibleFeatureRowsIncludedInPredictions !== false) {
    throw new Error(label + ' contains unsupported decision eligibility, exchange-scoped features or decision-ineligible hypotheses');
  }
  strategicExactKeys(stateWprEvaluation.simulatorTrainingBinding, [
    'modelVersion', 'trainingBoundField', 'runtimeDescriptorFieldsCompared',
    'exactSimulatorSourceIdentityBoundToTraining'
  ], label + '.simulatorTrainingBinding');
  const trainingBinding = stateWprEvaluation.simulatorTrainingBinding;
  const fullSimulatorIdentityBound = trainingBinding.modelVersion === 7;
  if (![6, 7].includes(trainingBinding.modelVersion)
      || trainingBinding.trainingBoundField !== (fullSimulatorIdentityBound
        ? 'full_r173_semantic_identity_v1' : 'simulatorVersion')
      || stableSerialize(trainingBinding.runtimeDescriptorFieldsCompared)
        !== stableSerialize(['id', 'version', 'configSha256', 'sourceSha256'])
      || trainingBinding.exactSimulatorSourceIdentityBoundToTraining !== fullSimulatorIdentityBound) {
    throw new Error(label + ' simulator training-binding declaration is unsupported');
  }
  if (fullSimulatorIdentityBound) {
    const trainedSimulator = strategicIdentity(
      stateWprEvaluation.simulatorIdentity,
      ['id', 'version', 'configSha256', 'sourceSha256'],
      label + '.simulatorIdentity'
    );
    if (strategicIdentityKey(trainedSimulator)
        !== strategicIdentityKey(multiWorldResult.summary.simulatorIdentity)) {
      throw new Error(label + ' WPR v7 training identity differs from the exact Strategic Move R173 simulator');
    }
  }

  const expectedWorldIdentity = new Map(multiWorldResult.summary.worldKnownness.map(row => {
    if (!row || typeof row.worldId !== 'string'
        || typeof row.worldStateSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(row.worldStateSha256)
        || typeof row.knownnessSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(row.knownnessSha256)) {
      throw new Error(label + ' requires state and knownness digests for every joined source world');
    }
    return [row.worldId, {
      worldStateSha256: row.worldStateSha256.toLowerCase(),
      knownnessSha256: row.knownnessSha256.toLowerCase()
    }];
  }));
  if (!Array.isArray(stateWprEvaluation.worldKnownness)
      || stateWprEvaluation.worldKnownness.length !== expectedWorldIdentity.size) {
    throw new Error(label + ' world-knownness inventory differs from the Strategic Move worlds');
  }
  const seenWorldKnownness = new Map();
  for (let index = 0; index < stateWprEvaluation.worldKnownness.length; index += 1) {
    const row = stateWprEvaluation.worldKnownness[index];
    strategicExactKeys(row, ['worldId', 'worldStateSha256', 'knownnessSha256'],
      label + '.worldKnownness[' + index + ']');
    const worldId = strategicText(row.worldId, label + '.worldKnownness[' + index + '].worldId');
    const worldStateSha256 = strategicDigest(row.worldStateSha256,
      label + '.worldKnownness[' + index + '].worldStateSha256');
    const knownnessSha256 = strategicDigest(row.knownnessSha256,
      label + '.worldKnownness[' + index + '].knownnessSha256');
    const expectedIdentity = expectedWorldIdentity.get(worldId);
    if (seenWorldKnownness.has(worldId) || !expectedIdentity
        || expectedIdentity.worldStateSha256 !== worldStateSha256
        || expectedIdentity.knownnessSha256 !== knownnessSha256) {
      throw new Error(label + ' state-world identity differs from the Strategic Move rollout grid');
    }
    seenWorldKnownness.set(worldId, { worldStateSha256, knownnessSha256 });
  }

  const policyByKey = new Map();
  for (let index = 0; index < multiWorldEvaluation.worldCells.length; index += 1) {
    const policy = strategicIdentity(
      multiWorldEvaluation.worldCells[index].opponentPolicyIdentity,
      ['id', 'version', 'configSha256'],
      'multiWorldEvaluation.worldCells[' + index + '].opponentPolicyIdentity'
    );
    policyByKey.set(strategicWorldCellKey(multiWorldEvaluation.worldCells[index].worldId, policy), policy);
  }
  const seenCells = new Set();
  const probabilityByWorld = new Map();
  let minimumProbability = Infinity;
  let maximumProbability = -Infinity;
  const calibrationKinds = new Set();
  const modelSha256s = new Set();
  const calibrationSha256s = new Set();
  const populationContractSha256s = new Set();
  if (!Array.isArray(stateWprEvaluation.predictions)
      || stateWprEvaluation.predictions.length !== expectedCellCount) {
    throw new Error(label + ' predictions must cover every Strategic Move world-policy cell exactly once');
  }
  for (let index = 0; index < stateWprEvaluation.predictions.length; index += 1) {
    const row = stateWprEvaluation.predictions[index];
    strategicExactKeys(row, [
      'worldId', 'worldStateSha256', 'knownnessSha256', 'opponentPolicyIdentity', 'probability',
      'rawProbability', 'calibrationKind', 'modelSha256', 'calibrationSha256',
      'populationContractSha256'
    ], label + '.predictions[' + index + ']');
    const worldId = strategicText(row.worldId, label + '.predictions[' + index + '].worldId');
    const worldStateSha256 = strategicDigest(row.worldStateSha256,
      label + '.predictions[' + index + '].worldStateSha256');
    const knownnessSha256 = strategicDigest(row.knownnessSha256,
      label + '.predictions[' + index + '].knownnessSha256');
    const expectedIdentity = expectedWorldIdentity.get(worldId);
    if (!expectedIdentity || expectedIdentity.worldStateSha256 !== worldStateSha256
        || expectedIdentity.knownnessSha256 !== knownnessSha256) {
      throw new Error(label + ' prediction state-world identity differs from the matching Strategic Move world');
    }
    const policy = strategicIdentity(row.opponentPolicyIdentity,
      ['id', 'version', 'configSha256'], label + '.predictions[' + index + '].opponentPolicyIdentity');
    const cellKey = strategicWorldCellKey(worldId, policy);
    if (!policyByKey.has(cellKey) || seenCells.has(cellKey)) {
      throw new Error(label + ' predictions contain an undeclared or duplicate world-policy cell');
    }
    seenCells.add(cellKey);
    const probability = row.probability;
    const rawProbability = row.rawProbability;
    if (typeof probability !== 'number' || !Number.isFinite(probability) || probability < 0 || probability > 1
        || typeof rawProbability !== 'number' || !Number.isFinite(rawProbability)
        || rawProbability < 0 || rawProbability > 1) {
      throw new TypeError(label + ' prediction probabilities must be in [0,1]');
    }
    const calibrationKind = strategicText(row.calibrationKind,
      label + '.predictions[' + index + '].calibrationKind');
    if (!['cluster_cross_fitted_identity_fallback', 'cluster_cross_fitted_platt',
      'cluster_cross_fitted_isotonic'].includes(calibrationKind)) {
      throw new TypeError(label + ' prediction calibrationKind is unsupported');
    }
    const modelSha256 = strategicDigest(row.modelSha256, label + '.predictions[' + index + '].modelSha256');
    const calibrationSha256 = strategicDigest(row.calibrationSha256,
      label + '.predictions[' + index + '].calibrationSha256');
    const populationContractSha256 = strategicDigest(row.populationContractSha256,
      label + '.predictions[' + index + '].populationContractSha256');
    const worldSummary = probabilityByWorld.get(worldId) || {
      worldStateSha256, knownnessSha256, probabilities: []
    };
    if (worldSummary.worldStateSha256 !== worldStateSha256
        || worldSummary.knownnessSha256 !== knownnessSha256) {
      throw new Error(label + ' prediction cells mix state identities for one source world ID');
    }
    worldSummary.probabilities.push(probability);
    probabilityByWorld.set(worldId, worldSummary);
    calibrationKinds.add(calibrationKind);
    modelSha256s.add(modelSha256);
    calibrationSha256s.add(calibrationSha256);
    populationContractSha256s.add(populationContractSha256);
    minimumProbability = Math.min(minimumProbability, probability);
    maximumProbability = Math.max(maximumProbability, probability);
  }
  if (seenCells.size !== expectedCellCount
      || minimumProbability !== rangeMin || maximumProbability !== rangeMax) {
    throw new Error(label + ' probability range or world-policy coverage does not match its predictions');
  }

  if (!Array.isArray(stateWprEvaluation.perWorld)
      || stateWprEvaluation.perWorld.length !== expectedWorldIdentity.size) {
    throw new Error(label + ' perWorld summaries do not cover the declared state worlds');
  }
  const perWorld = [];
  const seenPerWorld = new Set();
  for (let index = 0; index < stateWprEvaluation.perWorld.length; index += 1) {
    const row = stateWprEvaluation.perWorld[index];
    strategicExactKeys(row, [
      'worldId', 'worldStateSha256', 'knownnessSha256', 'minProbability', 'maxProbability', 'cellCount'
    ], label + '.perWorld[' + index + ']');
    const worldId = strategicText(row.worldId, label + '.perWorld[' + index + '].worldId');
    const worldStateSha256 = strategicDigest(row.worldStateSha256,
      label + '.perWorld[' + index + '].worldStateSha256');
    const knownnessSha256 = strategicDigest(row.knownnessSha256,
      label + '.perWorld[' + index + '].knownnessSha256');
    const summary = probabilityByWorld.get(worldId);
    const expectedIdentity = expectedWorldIdentity.get(worldId);
    if (!summary || seenPerWorld.has(worldId) || !expectedIdentity
        || expectedIdentity.worldStateSha256 !== worldStateSha256
        || expectedIdentity.knownnessSha256 !== knownnessSha256
        || summary.worldStateSha256 !== worldStateSha256
        || summary.knownnessSha256 !== knownnessSha256
        || row.cellCount !== stateWprEvaluation.opponentPolicyCount) {
      throw new Error(label + ' perWorld identity or policy coverage is inconsistent');
    }
    const minProbability = Math.min(...summary.probabilities);
    const maxProbability = Math.max(...summary.probabilities);
    if (row.minProbability !== minProbability || row.maxProbability !== maxProbability) {
      throw new Error(label + ' perWorld probability summary does not match its cells');
    }
    seenPerWorld.add(worldId);
    perWorld.push(Object.freeze({
      worldId, worldStateSha256, knownnessSha256, minProbability, maxProbability, cellCount: row.cellCount
    }));
  }
  if (seenPerWorld.size !== expectedWorldIdentity.size) {
    throw new Error(label + ' perWorld summary omitted one or more joined worlds');
  }

  return Object.freeze({
    schema: stateWprEvaluation.schema,
    status: 'aligned_conditional_world_wpr',
    decisionPointIdentity,
    probability: null,
    probabilityRange: Object.freeze({ min: minimumProbability, max: maximumProbability }),
    stateWorldCount: stateWprEvaluation.stateWorldCount,
    worldIdCount: stateWprEvaluation.worldIdCount,
    opponentPolicyCount: stateWprEvaluation.opponentPolicyCount,
    expectedCellCount,
    completedCellCount: seenCells.size,
    probabilitiesAssigned: false,
    worldLikelihoodsAssigned: false,
    weightedProbability: null,
    worldInventory: Object.freeze({ ...inventory }),
    worldKnownness: Object.freeze([...seenWorldKnownness.entries()].map(([worldId, identity]) =>
      Object.freeze({ worldId, ...identity }))),
    perWorld: Object.freeze(perWorld),
    ownPolicyIdentity: Object.freeze(ownPolicyIdentity),
    simulatorIdentity: Object.freeze(simulatorIdentity),
    beliefProviderIdentity: Object.freeze(beliefProviderIdentity),
    featureProviderIdentity,
    calibrationKinds: Object.freeze([...calibrationKinds].sort()),
    modelSha256s: Object.freeze([...modelSha256s].sort()),
    calibrationSha256s: Object.freeze([...calibrationSha256s].sort()),
    populationContractSha256s: Object.freeze([...populationContractSha256s].sort()),
    decisionEligibility: Object.freeze({ ...eligibility }),
    simulatorTrainingBinding: Object.freeze({ ...trainingBinding }),
    predictions: Object.freeze(stateWprEvaluation.predictions.map(row => Object.freeze({ ...row }))),
    liveSubmissionAuthorized: false,
    qualification: stateWprEvaluation.qualification
  });
}

function buildUnresolvedActionOutcomeDecision({
  normalizedActions,
  unresolvedOutcomeActions,
  outcomeHypothesesByCandidateIndex,
  actorId,
  actor,
  evaluatorDescriptor
}) {
  const unresolvedSet = new Set(unresolvedOutcomeActions);
  const rankedActions = normalizedActions.map((action, candidateIndex) => {
    const unresolved = unresolvedSet.has(action);
    const row = {
      action: { ...actionLineItem(action), actionId: action.actionId ?? action.id ?? null },
      deterministic: {
        status: unresolved ? 'outcome_unresolved' : 'not_scored_unresolved_candidate_set',
        rankingEligible: false,
        utilityBefore: null,
        utilityAfter: null,
        utilityDelta: null,
        evaluator: evaluatorDescriptor,
        reasonCode: unresolved ? action.outcomeReasonCode : null,
        unresolvedInputs: unresolved ? action.outcomeUnresolvedInputs.slice() : []
      },
      luck: {
        inputs: null,
        matchup: null,
        sampling: { status: 'not_evaluated_unresolved_action_outcome', samples: 0, rankingEligible: false },
        separatedFromDeterministicUtility: true
      },
      search: { status: 'withheld_unresolved_action_outcomes' },
      learnedActionValue: null,
      multiWorld: null,
      outcomeStatus: unresolved ? 'unresolved' : 'not_evaluated',
      outcomeReasonCode: unresolved ? action.outcomeReasonCode : null,
      outcomeUnresolvedInputs: unresolved ? action.outcomeUnresolvedInputs.slice() : [],
      outcomeEvidence: unresolved ? action.outcomeEvidence : null,
      outcomeHypothesis: unresolved
        ? (outcomeHypothesesByCandidateIndex.get(candidateIndex) ?? null) : null,
      rankingEligible: false,
      decisionScore: null,
      decisionBasis: 'unresolved_action_outcome',
      _afterState: undefined
    };
    Object.defineProperty(row, '_sourceCandidateIndex', {
      value: candidateIndex, enumerable: false, configurable: false, writable: false
    });
    return row;
  });
  return {
    task: 'strategic_move_selection',
    modelVersion: 'strategic_move_policy_v4_public_value_boundary',
    scope: 'multi_world_minimax_over_actor_state_and_opponent_policy_cells',
    perspective: { actorId, side: actor.side },
    initialUtility: null,
    evaluator: evaluatorDescriptor,
    evaluatorQualification: null,
    evaluatorDetails: null,
    evaluatorModel: evaluatorDescriptor,
    actionValueModel: null,
    decisionPointIdentity: null,
    valueContext: 'not_supplied',
    assumptions: [
      'The complete caller-supplied legal candidate set is retained for diagnostics.',
      'A legally enumerated action with unresolved outcome mechanics is never sent to a simulator, feature provider, WPR evaluator or ranking callback.',
      'An unresolved outcome in the complete root set withholds the candidate-set recommendation; no score from a resolvable subset is promoted.'
    ],
    search: { status: 'withheld_unresolved_action_outcomes' },
    rankedActions,
    stateWpr: {
      status: 'withheld_unresolved_action_outcomes',
      probability: null,
      qualification: 'incomplete_candidate_outcome_set'
    },
    multiWorldPlanner: null,
    selectionStatus: 'abstain_unresolved_action_outcomes',
    selectionBlockers: unresolvedOutcomeActions.map(action => ({
      skillName: action.skill.name,
      reasonCode: action.outcomeReasonCode,
      unresolvedInputs: action.outcomeUnresolvedInputs.slice()
    })),
    chosenAction: null,
    chosenScore: null,
    chosenDecisionBasis: 'unresolved_action_outcome'
  };
}

function projectUnresolvedActionHypothesis(action) {
  const outcome = action.legalityEvidence?.outcome;
  if (outcome == null) return null;
  if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome)
      || outcome.status !== 'unresolved'
      || outcome.reasonCode !== action.outcomeReasonCode
      || !Array.isArray(outcome.unresolvedInputs)
      || outcome.unresolvedInputs.length !== action.outcomeUnresolvedInputs.length
      || outcome.unresolvedInputs.some(value => typeof value !== 'string')
      || new Set(outcome.unresolvedInputs).size !== outcome.unresolvedInputs.length
      || outcome.unresolvedInputs.slice().sort().join('|')
        !== action.outcomeUnresolvedInputs.slice().sort().join('|')
      || outcome.evidence !== action.outcomeEvidence) {
    throw new TypeError('action legalityEvidence.outcome must match its unresolved action metadata');
  }
  // Hypotheses are optional metadata, and must never be read through the
  // prototype chain. The ordinary unresolved Heal record intentionally has
  // no hypothesis field; accepting an inherited value here could inject an
  // unrelated attack hypothesis into a legally retained Heal candidate.
  let hypothesisDescriptor;
  try {
    hypothesisDescriptor = Object.getOwnPropertyDescriptor(outcome, 'hypotheses');
  } catch {
    throw new TypeError('unresolved action hypothesis descriptor could not be inspected');
  }
  if (!hypothesisDescriptor) return null;
  if (!Object.prototype.hasOwnProperty.call(hypothesisDescriptor, 'value')) {
    throw new TypeError('unresolved action hypothesis must be an own data property when present');
  }
  const hypothesis = hypothesisDescriptor.value;
  if (hypothesis == null) return null;
  if (typeof hypothesis !== 'object' || Array.isArray(hypothesis)
      || hypothesis.schema !== 'veyra.r445.conditional_attack_outcome_hypotheses.v1'
      || typeof hypothesis.hypothesisId !== 'string' || !hypothesis.hypothesisId.trim()
      || !['bounded_symbolic_not_scored', 'symbolic_numeric_outcome_unbounded', 'numeric_outcome_unbounded']
        .includes(hypothesis.status)
      || hypothesis.probabilitiesAssigned !== false
      || Object.keys(hypothesis).some(key => key !== 'probabilitiesAssigned'
        && /(?:probab|weight|likelihood|confidence)/i.test(key))
      || !Array.isArray(hypothesis.unresolvedInputs)
      || hypothesis.unresolvedInputs.length !== action.outcomeUnresolvedInputs.length
      || hypothesis.unresolvedInputs.some(value => typeof value !== 'string')
      || new Set(hypothesis.unresolvedInputs).size !== hypothesis.unresolvedInputs.length
      || hypothesis.unresolvedInputs.slice().sort().join('|')
        !== action.outcomeUnresolvedInputs.slice().sort().join('|')
      || !Array.isArray(hypothesis.options) || hypothesis.options.length !== 2) {
    throw new TypeError('unresolved action hypothesis must be a bounded, probability-free two-option contract');
  }
  const optionIds = new Set();
  const options = hypothesis.options.map(option => {
    if (!option || typeof option !== 'object' || Array.isArray(option)
        || typeof option.id !== 'string' || !option.id.trim() || optionIds.has(option.id)) {
      throw new TypeError('unresolved action hypothesis options require unique non-empty IDs');
    }
    optionIds.add(option.id);
    const projected = {};
    for (const [key, value] of Object.entries(option)) {
      if (/(?:probab|weight|likelihood|confidence)/i.test(key)) {
        throw new TypeError('unresolved action hypothesis options must not assign probabilities or weights');
      }
      if (value === null || typeof value === 'string' || typeof value === 'boolean'
          || (typeof value === 'number' && Number.isFinite(value))
          || (Array.isArray(value) && value.every(item => item === null
            || typeof item === 'string' || typeof item === 'boolean'
            || (typeof item === 'number' && Number.isFinite(item))))) {
        projected[key] = Array.isArray(value) ? value.slice() : value;
      } else {
        throw new TypeError('unresolved action hypothesis option values must be scalar or flat primitive arrays');
      }
    }
    return projected;
  });
  return {
    classification: 'hypothesis_only',
    schema: hypothesis.schema,
    hypothesisId: hypothesis.hypothesisId,
    hypothesisStatus: hypothesis.status,
    probabilitiesAssigned: false,
    rankingInfluence: 'none',
    unresolvedInputs: hypothesis.unresolvedInputs.slice(),
    options
  };
}

function chooseStrategicMove({
  state,
  actorId,
  legalActions,
  actionResolvers = {},
  weights = {},
  stateEvaluator = null,
  outcomeEvaluator = null,
  valueContextProvider = null,
  publicHistoryBranchProjector = null,
  luckSamples = 512,
  randomSeed = 20261105,
  replyActorIds = [],
  legalActionsProvider = null,
  turnProvider = null,
  advanceState = null,
  maxPlies = 4,
  nodeBudget = 2500,
  actionValueModel = null,
  actionFeatureProvider = null,
  multiWorldEvaluation = null,
  stateWprEvaluation = null,
  stateWprEvaluatorSession = null,
  stateWprFeatureProjection = null,
  candidateSetBindingEnvelopes: suppliedCandidateSetBindingEnvelopes = null,
  candidateContinuationWprEvaluator = null
}) {
  const roster = normalizeRoster(state && state.combatants);
  const actor = findUnit(roster, actorId, 'actor');
  if (!actor.alive || actor.hp <= 0) throw new RangeError(`actor ${actorId} is not alive`);
  if (!Array.isArray(legalActions) || legalActions.length === 0) throw new TypeError('legalActions must be a nonempty array');
  if (!actionResolvers || typeof actionResolvers !== 'object' || Array.isArray(actionResolvers)) throw new TypeError('actionResolvers must be an object');
  if (stateEvaluator != null && outcomeEvaluator != null) {
    throw new TypeError('use either legacy stateEvaluator or public outcomeEvaluator, not both');
  }
  if (valueContextProvider != null && typeof valueContextProvider !== 'function') throw new TypeError('valueContextProvider must be a function');
  if (publicHistoryBranchProjector != null && typeof publicHistoryBranchProjector !== 'function') throw new TypeError('publicHistoryBranchProjector must be a function');
  const evaluatorDescriptor = describeEvaluator(stateEvaluator, outcomeEvaluator);
  if (!Array.isArray(replyActorIds)) throw new TypeError('replyActorIds must be an array');
  if (replyActorIds.length && typeof legalActionsProvider !== 'function') throw new TypeError('legalActionsProvider is required for reply search');
  const scheduledSearchRequested = turnProvider != null || advanceState != null;
  if (scheduledSearchRequested && (typeof turnProvider !== 'function' || typeof advanceState !== 'function')) {
    throw new TypeError('scheduled search requires both turnProvider and advanceState callbacks');
  }
  if (scheduledSearchRequested && replyActorIds.length) throw new TypeError('use either replyActorIds or scheduled search, not both');
  if (scheduledSearchRequested && (!Number.isInteger(maxPlies) || maxPlies < 1 || maxPlies > 32)) {
    throw new RangeError('maxPlies must be an integer in [1,32]');
  }
  if (!Number.isInteger(luckSamples) || luckSamples < 0 || luckSamples > 10000) throw new RangeError('luckSamples must be an integer in [0,10000]');
  if (!Number.isInteger(nodeBudget) || nodeBudget < 1) throw new RangeError('nodeBudget must be a positive integer');
  if (!Number.isInteger(randomSeed)) throw new TypeError('randomSeed must be an integer');
  if (actionValueModel != null && typeof actionFeatureProvider !== 'function') throw new TypeError('actionFeatureProvider is required with actionValueModel');
  if (actionValueModel == null && actionFeatureProvider != null) throw new TypeError('actionFeatureProvider requires actionValueModel');
  if (candidateContinuationWprEvaluator !== null
      && typeof candidateContinuationWprEvaluator !== 'function') {
    throw new TypeError('candidateContinuationWprEvaluator must be an injected synchronous WPR evaluator function');
  }
  const normalizedActions = legalActions.map(action => normalizeAction(action, actorId));
  const perspectiveSide = String(actor.side);
  const unresolvedOutcomeHypotheses = new Map();
  normalizedActions.forEach((action, index) => {
    if (action.outcomeStatus === 'unresolved') {
      unresolvedOutcomeHypotheses.set(index, projectUnresolvedActionHypothesis(action));
    }
  });
  const unresolvedOutcomeActions = normalizedActions
    .filter(action => action.outcomeStatus === 'unresolved');
  const scoreableCandidateIndices = [];
  const scoreableActions = normalizedActions.filter((action, index) => {
    if (action.outcomeStatus === 'unresolved') return false;
    scoreableCandidateIndices.push(index);
    return true;
  });
  const scoreableIndexByCandidateIndex = new Map(
    scoreableCandidateIndices.map((candidateIndex, scoreIndex) => [candidateIndex, scoreIndex])
  );
  const hasScoreableActions = scoreableActions.length > 0;
  if (multiWorldEvaluation != null && actionValueModel != null) {
    throw new TypeError('multiWorldEvaluation supplies candidate-conditioned rollout utility; do not silently combine a second local action-value model');
  }
  if (multiWorldEvaluation != null && stateEvaluator != null) {
    throw new TypeError('multiWorldEvaluation requires the public outcomeEvaluator or material reference; legacy full-state evaluation is not actor-safe');
  }
  if (multiWorldEvaluation != null && (scheduledSearchRequested || replyActorIds.length)) {
    throw new TypeError('multiWorldEvaluation already contains the continuation search; do not combine it with a second local reply/scheduler search');
  }
  const stateWprSessionRequested = stateWprEvaluatorSession != null || stateWprFeatureProjection != null;
  if ((stateWprEvaluatorSession == null) !== (stateWprFeatureProjection == null)) {
    throw new TypeError('stateWprEvaluatorSession and stateWprFeatureProjection must be supplied together');
  }
  if (stateWprSessionRequested && stateWprEvaluation != null) {
    throw new TypeError('supply either a trusted stateWprEvaluatorSession + projection or one stateWprEvaluation, not both');
  }
  if (stateWprSessionRequested && multiWorldEvaluation == null) {
    throw new TypeError('trusted state WPR evaluation requires the matching multiWorldEvaluation');
  }
  if (stateWprEvaluatorSession != null) {
    WprInference.assertTrustedWprBeliefProjectionEvaluatorSession(stateWprEvaluatorSession);
  }
  if (stateWprEvaluation != null && multiWorldEvaluation == null) {
    throw new TypeError('stateWprEvaluation requires the matching multiWorldEvaluation');
  }
  if ((stateWprEvaluation != null || stateWprSessionRequested) && outcomeEvaluator != null) {
    throw new TypeError('supply the aligned multi-world stateWprEvaluation or a single root outcomeEvaluator, not both');
  }
  if (multiWorldEvaluation != null && unresolvedOutcomeActions.length) {
    return buildUnresolvedActionOutcomeDecision({
      normalizedActions,
      unresolvedOutcomeActions,
      outcomeHypothesesByCandidateIndex: unresolvedOutcomeHypotheses,
      actorId,
      actor,
      evaluatorDescriptor
    });
  }
  let multiWorldResult = null;
  let multiWorldDecisionPointIdentity = null;
  let multiWorldEvaluationPayload = multiWorldEvaluation;
  let multiWorldProducerDiagnostics = null;
  let multiWorldCandidateSetBindingEnvelopes = suppliedCandidateSetBindingEnvelopes;
  if (multiWorldEvaluation != null
      && typeof multiWorldEvaluation === 'object'
      && !Array.isArray(multiWorldEvaluation)
      && multiWorldEvaluation.schema === STRATEGIC_R824_CANDIDATE_SET_BINDING_ENVELOPE_SCHEMA) {
    multiWorldCandidateSetBindingEnvelopes = [multiWorldEvaluation];
    multiWorldEvaluationPayload = multiWorldEvaluation.output?.evaluation;
    multiWorldProducerDiagnostics = multiWorldEvaluation.output?.diagnostics ?? null;
  } else if (multiWorldEvaluation != null
      && typeof multiWorldEvaluation === 'object'
      && !Array.isArray(multiWorldEvaluation)
      && Object.hasOwn(multiWorldEvaluation, 'evaluation')) {
    const hasPageBindings = Object.hasOwn(multiWorldEvaluation, 'candidateSetBindingEnvelopes');
    strategicExactKeys(multiWorldEvaluation, hasPageBindings
      ? ['evaluation', 'diagnostics', 'candidateSetBindingEnvelopes']
      : ['evaluation', 'diagnostics'],
    'multiWorldEvaluation.producerResult');
    if (hasPageBindings) {
      if (multiWorldCandidateSetBindingEnvelopes !== null) {
        throw new TypeError('supply candidate-set binding envelopes either on the page result or at the planner input, not both');
      }
      multiWorldCandidateSetBindingEnvelopes = multiWorldEvaluation.candidateSetBindingEnvelopes;
    }
    multiWorldEvaluationPayload = multiWorldEvaluation.evaluation;
    multiWorldProducerDiagnostics = multiWorldEvaluation.diagnostics;
  }
  if (multiWorldEvaluationPayload?.schema === STRATEGIC_MULTI_WORLD_EVALUATION_V3_SCHEMA
      && multiWorldProducerDiagnostics == null) {
    throw new TypeError('R558 v3 must be passed as the original R824 producer result { evaluation, diagnostics }; the evaluation alone omits source materialization and rollout identity');
  }
  if (multiWorldEvaluation != null) {
    multiWorldDecisionPointIdentity = {
      schema: STRATEGIC_DECISION_POINT_IDENTITY_SCHEMA,
      actorId: String(actorId),
      side: perspectiveSide,
      decisionCursor: strategicDecisionCursor(multiWorldEvaluationPayload?.decisionPoint?.decisionCursor,
        'multiWorldEvaluation.decisionPoint.decisionCursor'),
      rootStateSha256: sha256Hex(roster),
      candidateSetSha256: sha256Hex(normalizedActions),
      candidateCount: normalizedActions.length
    };
    multiWorldResult = evaluateStrategicMoveAcrossPolicyWorlds({
      evaluation: multiWorldEvaluationPayload,
      producerDiagnostics: multiWorldProducerDiagnostics,
      decisionPointIdentity: multiWorldDecisionPointIdentity,
      verifiedRootActions: legalActions,
      ...(multiWorldCandidateSetBindingEnvelopes !== null
        ? { candidateSetBindingEnvelopes: multiWorldCandidateSetBindingEnvelopes } : {}),
      candidateContinuationWprEvaluator
    });
  }
  if (stateWprEvaluatorSession != null
      && (!multiWorldResult || multiWorldResult.summary?.gridComplete !== true)) {
    throw new TypeError('trusted WPR inference requires a complete Strategic Move world-policy rollout grid');
  }
  const resolvedStateWprEvaluation = stateWprEvaluatorSession == null
    ? stateWprEvaluation
    : stateWprEvaluatorSession.evaluate(stateWprFeatureProjection);
  const stateWprResult = resolvedStateWprEvaluation == null ? null : bindStrategicStateWprEvaluation({
    stateWprEvaluation: resolvedStateWprEvaluation,
    multiWorldEvaluation,
    decisionPointIdentity: multiWorldDecisionPointIdentity,
    multiWorldResult
  });
  const actorObservableInput = actionValueModel && hasScoreableActions
    ? buildActorObservableSelectorInput({
      roster, actorId, legalActions: scoreableActions, perspectiveSide, ply: 0
    }) : null;
  const rootValueContext = hasScoreableActions
    ? resolvePublicValueContext(valueContextProvider, roster, {
      stage: 'root_before_action', ply: 0, activeActorId: actorId,
      legalActionCount: scoreableActions.length, legalActions: scoreableActions, perspectiveSide
    }) : null;
  let initial = null;
  if (hasScoreableActions) {
    try {
      initial = scoreRoster(roster, perspectiveSide, weights, stateEvaluator, outcomeEvaluator, rootValueContext);
    } catch (error) {
      // An unavailable Stun status must not abort the whole move decision.
      // Individual deterministic previews will preserve the affected actions
      // as unresolved and unranked below.
      if (error?.code !== 'STRATEGY_STUN_STATUS_STATE_INVALID') throw error;
    }
  }
  const scheduledBudget = scheduledSearchRequested ? { nodes: 0, limit: nodeBudget } : null;
  // Supplied world cells already contain candidate-conditioned continuation
  // utilities. Do not resolve the root action again against a single local
  // Engine baseline: incomplete proc/lifecycle previews must not become a
  // hidden second objective or gate on the multi-turn rollout result.
  // The planner returns its ranked candidates in robust-score order, while
  // the public action report must be materialized in the caller's source order.
  // Index once instead of scanning the ranked list for every root action.
  const multiWorldRankedByCandidateIndex = multiWorldResult
    ? new Map(multiWorldResult.rankedCandidates.map(row => [row.candidateIndex, row]))
    : null;
  const reports = multiWorldResult
    ? normalizedActions.map((action, candidateIndex) => {
      const aggregate = multiWorldRankedByCandidateIndex.get(candidateIndex);
      if (!aggregate) throw new Error(`multi-world result omitted root candidate index ${candidateIndex}`);
      const report = {
        action: { ...actionLineItem(action), actionId: action.actionId ?? action.id ?? null },
        deterministic: null,
        luck: null,
        search: { status: 'consumed_precomputed_multi_world_rollout_cells' },
        learnedActionValue: null,
        multiWorld: aggregate,
        localDecisionScoreBeforeMultiWorld: null,
        decisionScore: aggregate.worstCaseUtility,
        decisionBasis: multiWorldResult.chosenCandidateHandle
          ? 'robust_maximin_across_state_policy_worlds' : 'multi_world_recommendation_withheld'
      };
      Object.defineProperty(report, '_sourceCandidateIndex', {
        value: candidateIndex, enumerable: false, configurable: false, writable: false
      });
      return report;
    })
    : (() => {
    return normalizedActions.map((action, candidateIndex) => {
    const unresolvedOutcome = action.outcomeStatus === 'unresolved';
    let resolved = null;
    let report;
    if (unresolvedOutcome) {
      report = {
        action: actionLineItem(action),
        deterministic: {
          status: 'outcome_unresolved',
          rankingEligible: false,
          utilityBefore: initial ? initial.score : null,
          utilityAfter: null,
          utilityDelta: null,
          evaluator: initial ? initial.evaluator : evaluatorDescriptor,
          reasonCode: action.outcomeReasonCode,
          unresolvedInputs: action.outcomeUnresolvedInputs.slice()
        },
        luck: {
          inputs: null,
          matchup: null,
          sampling: { status: 'not_evaluated_unresolved_action_outcome', samples: 0, rankingEligible: false },
          separatedFromDeterministicUtility: true
        },
        outcomeStatus: 'unresolved',
        outcomeReasonCode: action.outcomeReasonCode,
        outcomeUnresolvedInputs: action.outcomeUnresolvedInputs.slice(),
        outcomeEvidence: action.outcomeEvidence,
        outcomeHypothesis: unresolvedOutcomeHypotheses.get(candidateIndex) ?? null,
        _afterState: undefined
      };
    } else {
      try {
        resolved = resolveDeterministicAction(roster, action, actionResolvers, 0);
      } catch (error) {
        if (error?.code === 'STRATEGY_MECHANICS_INPUT_UNAVAILABLE') {
          const reasonCode = typeof error.reasonCode === 'string'
            ? error.reasonCode : 'deterministic_mechanics_input_unavailable';
          const unresolvedInputs = Array.isArray(error.unresolvedInputs)
            ? error.unresolvedInputs.slice() : ['unknown_current_mechanics_input'];
          unresolvedOutcomeActions.push({
            ...action,
            outcomeStatus: 'unresolved',
            outcomeReasonCode: reasonCode,
            outcomeUnresolvedInputs: unresolvedInputs,
            outcomeEvidence: 'deterministic Engine forecast unavailable: current Stun state is absent or uninspectable'
          });
          const unavailable = {
            action: actionLineItem(action),
            deterministic: {
              status: 'outcome_unresolved',
              rankingEligible: false,
              utilityBefore: initial ? initial.score : null,
              utilityAfter: null,
              utilityDelta: null,
              evaluator: initial ? initial.evaluator : evaluatorDescriptor,
              reasonCode,
              unresolvedInputs
            },
            luck: {
              inputs: null,
              matchup: null,
              sampling: {
                status: 'not_evaluated_unresolved_action_outcome',
                samples: 0,
                rankingEligible: false
              },
              separatedFromDeterministicUtility: true
            },
            outcomeStatus: 'unresolved',
            outcomeReasonCode: reasonCode,
            outcomeUnresolvedInputs: unresolvedInputs,
            outcomeEvidence: 'deterministic Engine forecast unavailable: current Stun state is absent or uninspectable',
            inputValidation: {
              status: 'unavailable',
              code: error.code,
              details: error.inputValidation || null
            },
            search: null,
            learnedActionValue: null,
            rankingEligible: false,
            procResolutionUncertainty: [],
            decisionScore: null,
            decisionBasis: 'unresolved_action_outcome'
          };
          Object.defineProperty(unavailable, '_sourceCandidateIndex', {
            value: candidateIndex,
            enumerable: false,
            configurable: false,
            writable: false
          });
          return unavailable;
        }
      // Invalid caller-supplied proc records are rejected by the shared
      // descriptor-safe Engine snapshot. At the public decision boundary that
      // rejection must become an explicit no-score abstention, not escape as
      // an exception or permit a sibling candidate to win from a partial set.
      if (error?.code !== 'STRATEGY_PROC_CONFIG_INVALID') throw error;
      const field = typeof error.field === 'string' ? error.field : 'unknown';
      const uncertainty = ['invalid caller proc configuration field: ' + field];
      const rejected = {
        action: actionLineItem(action),
        deterministic: {
          rankingEligible: false,
          procResolutionUncertainty: uncertainty,
          unpricedFutureEffects: uncertainty
        },
        luck: {
          inputs: null,
          matchup: null,
          sampling: {
            status: 'not_sampled_invalid_proc_config',
            samples: 0,
            rankingEligible: false
          },
          separatedFromDeterministicUtility: true
        },
        inputValidation: {
          status: 'rejected',
          code: error.code,
          field
        },
        search: null,
        learnedActionValue: null,
        rankingEligible: false,
        procResolutionUncertainty: uncertainty,
        decisionScore: null,
        decisionBasis: 'invalid_proc_configuration_abstention'
      };
      Object.defineProperty(rejected, '_sourceCandidateIndex', {
        value: candidateIndex,
        enumerable: false,
        configurable: false,
        writable: false
      });
      return rejected;
      }
      report = buildActionReport(roster, perspectiveSide, action, resolved, weights, stateEvaluator, outcomeEvaluator,
        valueContextProvider, luckSamples, randomSeed >>> 0, scoreableActions, rootValueContext, publicHistoryBranchProjector);
    }
    let search = null;
    let rankingEligible = !unresolvedOutcome && report.deterministic.rankingEligible !== false;
    let procResolutionUncertainty = Array.isArray(report.deterministic.procResolutionUncertainty)
      ? report.deterministic.procResolutionUncertainty.slice() : [];
    let decisionScore = unresolvedOutcome ? null : (rankingEligible ? report.deterministic.utilityAfter : null);
    let decisionBasis = unresolvedOutcome ? 'unresolved_action_outcome'
      : (rankingEligible ? 'deterministic_state_utility' : 'unresolved_proc_outcome_abstention');
    let learnedActionValue = null;

    if (rankingEligible && actionValueModel) {
      // A learned live policy receives only the allow-listed actor view and a
      // structural candidate handle; raw roster, actor stats, native IDs and
      // opponent-private fields are never passed to the feature callback.
      const features = actionFeatureProvider({
        observation: actorObservableInput.observation,
        candidate: actorObservableInput.candidates[scoreableIndexByCandidateIndex.get(candidateIndex)]
      });
      learnedActionValue = predictActionValue(actionValueModel, features);
      decisionScore = learnedActionValue;
      decisionBasis = 'engine_self_play_action_value_model';
    }
    if (rankingEligible && scheduledSearchRequested) {
      try {
        search = searchScheduledContinuation({
          rootRoster: roster,
          rootAction: action,
          rootResolved: resolved,
          perspectiveSide,
          actionResolvers,
          weights,
          stateEvaluator,
          outcomeEvaluator,
          valueContextProvider,
          rootValueContext,
          publicHistoryBranchProjector,
          turnProvider,
          advanceState,
          maxPlies,
          budget: scheduledBudget
        });
        decisionScore = search.score;
        decisionBasis = 'minimax_with_explicit_turn_and_transition_providers';
      } catch (error) {
        if (error?.code !== 'STRATEGY_UNRESOLVED_MECHANICS') throw error;
        rankingEligible = false;
        procResolutionUncertainty = Array.isArray(error.uncertainty)
          ? error.uncertainty.slice() : [String(error.message || 'unresolved proc outcome')];
      }
    } else if (rankingEligible && replyActorIds.length) {
      try {
        search = searchReplies({
          rootRoster: roster,
          rootAction: action,
          rootResolved: resolved,
          perspectiveSide,
          replyActorIds,
          legalActionsProvider,
          actionResolvers,
          weights,
          stateEvaluator,
          outcomeEvaluator,
          valueContextProvider,
          rootValueContext,
          publicHistoryBranchProjector,
          nodeBudget
        });
        decisionScore = search.score;
        decisionBasis = 'minimax_after_explicit_reply_sequence';
      } catch (error) {
        if (error?.code !== 'STRATEGY_UNRESOLVED_MECHANICS') throw error;
        rankingEligible = false;
        procResolutionUncertainty = Array.isArray(error.uncertainty)
          ? error.uncertainty.slice() : [String(error.message || 'unresolved proc outcome')];
      }
    } else if (rankingEligible && !actionValueModel && report.luck.sampling.rankingEligible) {
      decisionScore = report.luck.sampling.expectedUtility;
      decisionBasis = 'sampled_expected_utility_complete_declared_luck';
    }

    if (!rankingEligible) {
      decisionScore = null;
      decisionBasis = unresolvedOutcome
        ? 'unresolved_action_outcome' : 'unresolved_proc_outcome_abstention';
      report.deterministic.rankingEligible = false;
      if (!unresolvedOutcome) {
        report.deterministic.procResolutionUncertainty = procResolutionUncertainty;
        report.deterministic.unpricedFutureEffects = [
          ...(report.deterministic.unpricedFutureEffects || []),
          ...procResolutionUncertainty
        ];
      }
    }
    const ranked = {
      ...report,
      search,
      learnedActionValue,
      rankingEligible,
      procResolutionUncertainty,
      decisionScore,
      decisionBasis,
      _afterState: undefined
    };
    // Keep an internal route back to the exact caller-supplied candidate.
    // The normalized action adds Engine defaults and is not itself a legal
    // current-viewer candidate; hypothesis scoring must return the original
    // candidate reference after using the normalized action for simulation.
    Object.defineProperty(ranked, '_sourceCandidateIndex', {
      value: candidateIndex,
      enumerable: false,
      configurable: false,
      writable: false
    });
    return ranked;
  });

    })();
  const hasExcluded = !multiWorldResult && reports.some(report => report.rankingEligible === false);
  const hasUnresolvedActionOutcomes = unresolvedOutcomeActions.length > 0;
  reports.sort((a, b) => {
    if (multiWorldResult) {
      const left = Number.isFinite(a.decisionScore) ? a.decisionScore : -Infinity;
      const right = Number.isFinite(b.decisionScore) ? b.decisionScore : -Infinity;
      return right - left || a._sourceCandidateIndex - b._sourceCandidateIndex;
    }
    if (a.rankingEligible !== b.rankingEligible) return a.rankingEligible ? -1 : 1;
    if (!a.rankingEligible) return a._sourceCandidateIndex - b._sourceCandidateIndex;
    return b.decisionScore - a.decisionScore;
  });
  const multiWorldChosen = multiWorldResult?.chosenCandidateHandle
    ? reports.find(report => report._sourceCandidateIndex === Number(
      multiWorldResult.chosenCandidateHandle.slice('candidate:'.length)))
    : null;
  const singleWorldChosen = !multiWorldResult && !hasExcluded
    ? (reports.find(report => report.rankingEligible) || null)
    : null;
  return {
    task: 'strategic_move_selection',
    modelVersion: 'strategic_move_policy_v4_public_value_boundary',
    scope: multiWorldResult ? 'multi_world_minimax_over_actor_state_and_opponent_policy_cells'
      : (scheduledSearchRequested ? 'deterministic_multi_ply_search_with_caller_scheduler'
        : (replyActorIds.length ? 'deterministic_move_search_with_explicit_reply_order' : 'one_ply_move_policy')),
    perspective: { actorId, side: actor.side },
    initialUtility: initial ? initial.score : null,
    evaluator: initial ? initial.evaluator : evaluatorDescriptor,
    evaluatorQualification: initial ? initial.qualification : null,
    // Expose the complete material-weight breakdown as well as candidate-model
    // diagnostics. Callers must be able to see the heuristic assumptions that
    // produced a ranking instead of mistaking the ranking for win probability.
    evaluatorDetails: initial ? (initial.breakdown ?? null) : null,
    evaluatorModel: evaluatorDescriptor,
    actionValueModel: actionValueModel ? { kind: actionValueModel.kind, version: actionValueModel.version, policyVersion: actionValueModel.policyVersion, modelSha256: actionValueModel.modelSha256 } : null,
    decisionPointIdentity: multiWorldDecisionPointIdentity,
    valueContext: valueContextProvider ? 'caller_supplied_public_turn_context' : 'not_supplied',
    assumptions: [
      'legalActions are supplied by a trusted legality source; this module does not infer skill availability, costs, cooldowns, or targets.',
      'Attack actions use the shared deterministic combat kernel. Non-attack actions require an explicit resolver keyed by skill name or action kind.',
      'Resource transitions are applied only when explicitly present on a legal-action record; no action is presumed to grant +25.',
      'The default material evaluator is a transparent reference heuristic, not a win-probability model and not a qualified strategic objective.',
      'The outcomeEvaluator object receives only a side-normalized public state observation plus unweighted descriptive features; optional complete own-side legal actions and bounded public event history are included only with explicit completeness evidence and an exclusive decision cursor. Opponent private action inventories and current/future history events are excluded. Its probability output remains an unvalidated candidate until independent chronological and competitive evaluation.',
      'The legacy function-form stateEvaluator remains backward compatible but receives full simulator state and is not actor-safe.',
      'Public history is unavailable unless a caller supplies a complete, chronologically ordered event window strictly before its exclusive as-of cursor; no log-ID deduplication is performed by the value observation projector.',
      'Every simulated transition requires publicHistoryBranchProjector to return only newly revealed player-public events plus a strictly advanced exclusive cursor; events are accumulated on that branch only, and any skipped/declined transition permanently invalidates incremental continuity. The projector is a trusted caller callback, not proof that live log rows are player-public.',
      'Future status/effect value is not priced by default because universal scheduler and effect-tick order are not certified.',
      'Luck is reported separately and influences ranking only when critical, retaliation-critical, evasion and proc inputs are complete.',
      ...(scheduledSearchRequested ? ['Multi-ply search uses caller-supplied turnProvider and advanceState callbacks; no universal Veyra scheduler is inferred.'] : []),
      ...(multiWorldResult ? [
        'Multi-world Strategic Move consumes precomputed actor-state × opponent-policy continuation cells for the exact ordered legal candidate set; it does not run a second one-ply Engine preview.',
        'The root decision-point WPR candidate, when supplied, is reported separately and is never used to weight uncalibrated state/policy worlds.'
      ] : []),
      ...(stateWprResult ? [
        'The R558 state-WPR grid is joined to the exact same actor/root/cursor/candidate set, belief worlds, knownness digests, opponent policies and simulator as Strategic Move.',
        'The WPR range remains an unweighted conditional forecast; it does not assign world likelihoods or change candidate utilities/rankings.'
      ] : [])
    ],
    search: scheduledSearchRequested ? {
      status: 'enabled', mode: 'deterministic_minimax_with_caller_scheduler', maxPlies, nodeBudget,
      nodesUsed: scheduledBudget.nodes,
      interpretation: 'All action selection, turn order, skipped-turn behavior, effect ticks and expiry between plies are supplied by the caller.'
    } : (replyActorIds.length ? {
      status: 'enabled', replyActorIds, nodeBudget,
      interpretation: 'Caller-supplied actor order and legal-action provider; no hidden turn scheduler is assumed.'
    } : { status: 'not_requested' }),
    rankedActions: reports,
    stateWpr: stateWprResult ?? (outcomeEvaluator == null ? {
      status: 'not_supplied', probability: null,
      qualification: 'no_public_state_outcome_evaluator_supplied'
    } : {
      status: initial?.breakdown?.terminal === true
        ? 'terminal_state_outcome' : (initial
          ? 'decision_point_state_probability_candidate' : 'not_evaluated_unresolved_action_outcomes'),
      probability: initial ? initial.score : null,
      evaluator: { id: evaluatorDescriptor.id, version: evaluatorDescriptor.version },
      calibrationStatus: initial?.breakdown?.calibrationStatus ?? evaluatorDescriptor.calibrationStatus ?? 'uncalibrated',
      qualification: initial ? initial.qualification : 'incomplete_candidate_outcome_set',
      scope: 'root_decision_point_before_candidate_action'
    }),
    multiWorldPlanner: multiWorldResult?.summary ?? null,
    ...(multiWorldResult ? {} : {
      selectionStatus: hasUnresolvedActionOutcomes ? 'abstain_unresolved_action_outcomes'
        : (hasExcluded || !singleWorldChosen ? 'abstained_unresolved_proc_outcomes' : 'ranked'),
      selectionBlockers: hasUnresolvedActionOutcomes ? unresolvedOutcomeActions.map(action => ({
        skillName: action.skill.name,
        reasonCode: action.outcomeReasonCode,
        unresolvedInputs: action.outcomeUnresolvedInputs.slice()
      })) : []
    }),
    chosenAction: multiWorldResult ? (multiWorldChosen?.action ?? null) : (singleWorldChosen?.action ?? null),
    chosenScore: multiWorldResult ? (multiWorldChosen?.decisionScore ?? null) : (singleWorldChosen?.decisionScore ?? null),
    chosenDecisionBasis: multiWorldResult ? (multiWorldChosen?.decisionBasis
      ?? (multiWorldResult.summary?.worldPolicyDiversity?.recommendationWithheldReasonCode === 'INCOMPLETE_WORLD_POLICY_GRID'
        ? 'multi_world_incomplete_grid_withheld'
        : (multiWorldResult.summary?.worldPolicyDiversity?.recommendationWithheldReasonCode === 'ROBUST_LEADER_TIE'
          ? 'multi_world_robust_tie_withheld' : 'multi_world_recommendation_withheld')))
      : (singleWorldChosen?.decisionBasis ?? (hasUnresolvedActionOutcomes
        ? 'unresolved_action_outcome' : 'unresolved_proc_outcome_abstention'))
  };
}


// Backwards-compatible API name; returns the generalized move-policy schema.
const chooseStrategicAttack = chooseStrategicMove;

module.exports = { DEFAULT_WEIGHTS, evaluateMaterialState, chooseStrategicMove, chooseStrategicAttack, chooseStrategicMoveStochastic,
  buildStrategicMoveDecisionPointIdentity, buildStrategicMoveR824ProducerDecisionPointIdentity,
  evaluateStrategicMoveAcrossPolicyWorlds,
  assembleStrategicMovePolicyWorldEvaluationPages,
  STRATEGIC_MULTI_WORLD_EVALUATION_SCHEMA, STRATEGIC_MULTI_WORLD_EVALUATION_V3_SCHEMA,
  STRATEGIC_DECISION_POINT_IDENTITY_SCHEMA,
 };

